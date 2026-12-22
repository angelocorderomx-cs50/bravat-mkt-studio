import { randomBytes, randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { invitationOrigin, invitationTemplate, sendInvitation } from "../email";
import { ApiError, readBody } from "./http";
import { authorized, login, serviceDatabase } from "./session";

const inviteFields = {
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  name: z
    .string()
    .trim()
    .max(80)
    .regex(/^[^\p{Cc}\p{Cf}]*$/u)
    .default(""),
  role: z.enum(["admin", "director"]),
};
const preview = z.strictObject(inviteFields);
const management = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("invite"), ...inviteFields }),
  z.strictObject({ action: z.literal("resend"), id: z.uuid() }),
  z.strictObject({ action: z.literal("cancel"), id: z.uuid() }),
]);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const activation = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("check"), token }),
  z.strictObject({
    action: z.literal("accept"),
    token,
    password: z
      .string()
      .min(12)
      .max(72)
      .refine((s) => s.trim().length >= 12 && Buffer.byteLength(s) <= 72),
  }),
]);
type Payload = Record<string, unknown>;

async function run(actor: string | null, input: Payload) {
  const { error, data } = await serviceDatabase().rpc("studio_manage_invite", {
    p_actor: actor,
    p_input: input,
  });
  if (error) {
    if (actor && error.code === "P0001")
      throw new ApiError(
        error.message.startsWith("Espera") ? 429 : 409,
        error.message,
      );
    throw new ApiError(
      503,
      "No se pudo consultar la invitación. Inténtalo de nuevo.",
    );
  }
  if (!data)
    throw new ApiError(
      410,
      "El enlace venció, se canceló o ya se usó. Pide una invitación nueva.",
    );
  return data;
}
function deliveryProblem() {
  if (!process.env.RESEND_API_KEY?.trim())
    return "Configura RESEND_API_KEY en Vercel para enviar invitaciones.";
  const from = process.env.EMAIL_FROM?.trim() || "";
  const address = from.match(/^[^<>,\r\n]+<([^<>]+)>$/)?.[1] ?? from;
  if (!z.email().safeParse(address).success || /@resend\.dev$/i.test(address))
    return "Configura EMAIL_FROM con un remitente verificado en Resend.";
  try {
    invitationOrigin();
  } catch {
    return "Revisa NEXT_PUBLIC_APP_URL en Vercel.";
  }
  return "";
}
export async function manageUsers(request: Request) {
  const { id, user } = await authorized();
  if (user.role !== "admin")
    throw new ApiError(403, "Solo un Admin puede gestionar usuarios.");
  const deliveryMessage = deliveryProblem();
  if (request.method === "GET") {
    const rows = await run(id, { op: "list" });
    return {
      members: rows.members,
      invites: rows.invites,
      deliveryMessage,
      deliveryReady: !deliveryMessage,
    };
  }
  if (new URL(request.url).searchParams.has("preview")) {
    const example = await readBody(request, preview, 2048);
    let origin: string;
    try {
      origin = invitationOrigin();
    } catch {
      origin = "https://bravat-mkt-studio.vercel.app";
    }
    const { html, subject } = invitationTemplate({
      ...example,
      origin,
      url: origin + "/invitacion#preview",
    });
    return { html, subject };
  }
  const input = await readBody(request, management, 2048);
  if (input.action === "cancel") {
    await run(id, { op: "cancel", id: input.id });
    return { ok: true, message: "Invitación cancelada." };
  }
  if (deliveryMessage) throw new ApiError(503, deliveryMessage);
  const raw = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(raw).digest("hex");
  const row = preview.parse(
    await run(id, { ...input, op: input.action, hash }),
  );
  const delivery = await sendInvitation({
    ...row,
    token: raw,
    deliveryId: randomUUID(),
  }).catch(() => ({
    status: "failed",
    message: "No se pudo enviar la invitación.",
  }));
  const sent = delivery.status === "sent";
  await run(id, { op: sent ? "delivered" : "failed", hash });
  if (!sent) throw new ApiError(502, delivery.message);
  return {
    ok: true,
    message:
      input.action === "resend"
        ? "Invitación reenviada."
        : "Invitación enviada.",
  };
}

// Ni el correo ni el permiso provienen de la petición de activación. Un GET, un
// escáner de correo o la vista previa nunca consumen la invitación.
export async function activateInvitation(request: Request) {
  const input = await readBody(request, activation, 2048);
  const hash = createHash("sha256").update(input.token).digest("hex");
  const reserved = await run(null, {
    op: input.action === "check" ? "check" : "claim",
    hash,
  });
  const details = preview
    .extend({ expires_at: z.string() })
    .strip()
    .parse(reserved);
  if (input.action === "check") return details;
  const claim = z.uuid().parse(reserved.claim);
  const db = serviceDatabase();
  const release = () =>
    run(null, { op: "release", hash, claim }).catch(() => undefined);
  // Auth y la pertenencia al estudio se confirman en la misma transacción.
  // La contraseña no se envía por correo ni se guarda en las tablas de Studio.
  const { data, error } = await db.auth.admin
    .createUser({
      id: claim,
      email: details.email,
      password: input.password,
      email_confirm: true,
      user_metadata: details.name ? { full_name: details.name } : {},
    })
    .catch(() => ({ data: { user: null }, error: { status: 503 } }));
  if (error || data.user?.id !== claim) {
    await release();
    if (error?.status === 429)
      throw new ApiError(429, "Espera un momento para volver a intentar.");
    if (error?.status === 422 || error?.status === 400)
      throw new ApiError(
        422,
        "Revisa tu contraseña. Si ya creaste una cuenta, inicia sesión.",
      );
    throw new ApiError(
      503,
      "No pudimos confirmar el alta. Prueba iniciar sesión o vuelve a abrir el enlace.",
    );
  }
  let signedIn = false;
  try {
    await login({ email: details.email, password: input.password });
    signedIn = true;
  } catch {
    // Recuperar el acceso con la contraseña elegida si el inicio automático se interrumpió.
  }
  return { ok: true, signedIn };
}
