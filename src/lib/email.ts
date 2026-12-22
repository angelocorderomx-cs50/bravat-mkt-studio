import { createHash } from "node:crypto";
import { z } from "zod";
import { serviceDatabase } from "./server/session";

type ReviewItem = {
  id: string;
  brand: string;
  title: string;
  channels: string[];
};
type Delivery = { status: "sent" | "demo" | "failed"; message: string };
const address = z.email().max(320);
const names = new Map([
  ["gbp", "Google Business Profile"],
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["tiktok", "TikTok"],
]);

// Solo las preferencias explícitas de los directores sustituyen el buzón
// predeterminado. Cada dirección recibe su propio correo.
async function reviewAddresses(test: boolean) {
  const fallback = [process.env.REVIEWER_EMAIL?.trim()];
  if (
    test ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  )
    return fallback;
  const db = serviceDatabase();
  const members = await db
    .from("studio_members")
    .select("user_id")
    .eq("role", "supervisor");
  if (members.error || !members.data) throw new Error();
  const recipients = new Set<string>();
  for (const member of members.data) {
    const account = await db.auth.admin.getUserById(member.user_id);
    if (account.error || !account.data.user) throw new Error();
    const preference =
      account.data.user.user_metadata?.studio_notification_email;
    if (preference == null) continue;
    if (!address.safeParse(preference).success) throw new Error();
    recipients.add(preference.toLowerCase());
  }
  return recipients.size ? [...recipients] : fallback;
}

function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function compose(pieces: ReviewItem[], origin: string, test: boolean) {
  const url = origin + "/aprobaciones";
  const title = test
    ? "Correo de prueba"
    : pieces.length === 1
      ? "1 pieza nueva por aprobar"
      : `${pieces.length} piezas nuevas por aprobar`;
  const intro = test
    ? "Tu correo de prueba llegó correctamente. Puedes abrir la bandeja para consultar las piezas pendientes."
    : "Revisa el contenido de cada canal antes de aprobar o pedir cambios.";
  const groups = new Map<string, ReviewItem[]>([
    ["Bravat", []],
    ["Grupo Corca", []],
  ]);
  for (const item of pieces) {
    if (!groups.has(item.brand)) groups.set(item.brand, []);
    groups.get(item.brand)!.push(item);
  }
  const text = [title, intro];
  const sections = test
    ? ""
    : [...groups]
        .map(([brand, entries]) => {
          const count =
            entries.length === 1 ? "1 pieza" : entries.length + " piezas";
          text.push(`${brand} · ${count}`);
          const rows = entries
            .map((entry) => {
              const channels = entry.channels
                .map((key) => names.get(key) ?? key)
                .join(" · ");
              text.push(`${entry.title}\n${channels}`);
              return `<p style="margin:12px 0 0;font-size:16px;line-height:1.5;overflow-wrap:anywhere;color:#17324b">
        <strong>${escape(entry.title)}</strong><br><span style="font-size:14px;color:#4d677e">${escape(channels)}</span></p>`;
            })
            .join("");
          return `<div style="border-top:1px solid #dde9f2;margin-top:22px;padding-top:18px">
      <h2 style="margin:0;font:700 18px/1.4 'Plus Jakarta Sans',Inter,Arial,sans-serif;letter-spacing:-.03em;color:#17324b">
        ${escape(brand)} &nbsp;<span style="font:600 13px Inter,Arial,sans-serif;color:#2474a1;background:#e6f3fa;padding:4px 9px;border-radius:12px">${count}</span>
      </h2>${rows}</div>`;
        })
        .join("");
  const cta = "Revisar y aprobar ahora";
  const footer = "Abrir la bandeja no aprueba ni publica contenido.";
  text.push(cta, url, footer);
  const html = `<!doctype html><html lang="es-MX"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head>
    <body style="margin:0;background:#f6fafe;color:#17324b;font-family:Inter,Arial,sans-serif">
    <div style="padding:28px 12px;background-color:#f6fafe;background-image:radial-gradient(rgba(48,137,186,.16) 1px,transparent 1px),radial-gradient(ellipse at 28% 0%,#dceffb,transparent 70%);background-size:30px 30px,100% 100%">
    <table role="presentation" width="100%" align="center" cellspacing="0" cellpadding="0" style="max-width:560px;margin:auto">
    <tr><td bgcolor="#ffffff" style="padding:26px;border-radius:20px;background:#ffffff;background:rgba(255,255,255,.90);backdrop-filter:blur(20px) saturate(165%);border:1px solid #ffffff;box-shadow:0 0 0 1px rgba(23,50,75,.10),0 16px 40px -16px rgba(48,137,186,.20)">
    <div style="color:#4d677e;font-size:14px;font-weight:600">
      <img width="100" height="28" alt="Bravat" src="${escape(origin)}/assets/bravat-logo.png" style="vertical-align:middle"> &nbsp; MKT Studio
    </div>
    <h1 style="margin:26px 0 10px;font:800 26px/1.24 'Plus Jakarta Sans',Inter,Arial,sans-serif;letter-spacing:-.03em;color:#17324b">${title}</h1>
    <p style="margin:0;color:#4d677e;font-size:15px;line-height:1.6">${intro}</p>${sections}
    <div style="margin:26px 0 14px"><a href="${escape(url)}" style="display:inline-block;padding:14px 20px;background-color:#2474a1;background-image:linear-gradient(135deg,#3a95c7,#2474a1);border-radius:12px;color:#ffffff;font-size:15px;text-decoration:none;font-weight:700">${cta}</a></div>
    <p style="margin:0;color:#4d677e;font-size:13px;line-height:1.5">${footer}</p>
    </td></tr></table></div></body></html>`;
  return {
    subject: "Bravat MKT Studio · " + title,
    html,
    text: text.join("\n\n"),
  };
}

function failed(message: string): Delivery {
  return { status: "failed", message };
}

const originError =
  "Configura NEXT_PUBLIC_APP_URL con la dirección HTTPS de Studio.";
const senderError =
  "Configura EMAIL_FROM con un remitente verificado en Resend.";
const sandboxError =
  "Resend está en modo de prueba. Verifica tu dominio y configura EMAIL_FROM para invitar a otras personas.";

export function invitationOrigin(): string {
  try {
    const site = new URL(process.env.NEXT_PUBLIC_APP_URL?.trim() || "");
    if (
      site.protocol !== "https:" ||
      site.username ||
      site.password ||
      site.pathname !== "/" ||
      site.search ||
      site.hash
    )
      throw new Error();
    return site.origin;
  } catch {
    throw new Error(originError);
  }
}

function sender() {
  const from = process.env.EMAIL_FROM?.trim() ?? "";
  const mailbox = from.match(/^[^<>,\r\n]+<([^<>]+)>$/)?.[1] ?? from;
  return address.safeParse(mailbox).success ? { from, mailbox } : null;
}

type Invitee = {
  name: string;
  email: string;
  role: "director" | "admin";
};

export function invitationTemplate({
  email,
  name,
  role,
  origin,
  url,
}: Invitee & { origin: string; url: string }) {
  const label = role === "director" ? "Director" : "Admin";
  const displayName = name.replace(/\s+/g, " ").trim();
  const greeting = displayName
    ? "Hola, " + displayName
    : "Te damos la bienvenida";
  const intro = "Te invitaron a formar parte del equipo de Bravat MKT Studio.";
  const permissions =
    role === "director"
      ? "Podrás revisar las piezas de cada marca, pedir cambios y aprobar publicaciones."
      : "Podrás invitar al equipo, configurar las marcas, gestionar el contenido y aprobar publicaciones.";
  const cta = "Crear mi contraseña";
  const expiry =
    "Este enlace es personal, vence en 48 horas y solo se puede usar una vez.";
  const safety =
    "Si no esperabas esta invitación, ignora el correo. No compartas el enlace.";
  const subject = "Tu invitación a Bravat MKT Studio";
  const text = [
    greeting,
    intro,
    "Tu perfil de " + label + "\n" + email,
    permissions,
    cta + "\n" + url,
    expiry,
    safety,
    "Bravat MKT Studio",
  ].join("\n\n");
  const html = `<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${subject}</title>
  <style>
    @media only screen and (max-width:480px) {
      .outer {padding:16px 10px!important}
      .panel {padding:24px 20px!important}
      .greeting {font-size:26px!important}
      .cta {width:100%!important}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f6fafe;color:#17324b;font-family:Inter,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">Activa tu cuenta de ${label} en las próximas 48 horas.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f6fafe" style="width:100%;background-color:#f6fafe;background-image:radial-gradient(rgba(48,137,186,.13) 1px,transparent 1px),radial-gradient(ellipse at 35% 0%,#dceffb,transparent 72%);background-size:28px 28px,100% 100%">
<tr><td align="center" class="outer" style="padding:38px 14px">
<!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" align="center" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;margin:auto">
<tr><td class="panel" bgcolor="#ffffff" style="padding:34px 36px;border:1px solid #dde9f2;border-radius:22px;background-color:#ffffff;box-shadow:0 12px 34px -14px rgba(23,50,75,.14);font-family:Inter,Arial,sans-serif;text-align:left">
  <table role="presentation" cellspacing="0" cellpadding="0" border="0">
    <tr><td style="padding-right:14px"><img alt="Bravat" src="${escape(origin)}/assets/bravat-logo.png" width="100" height="28" style="display:block;border:0;color:#2474a1;font-weight:700;font-size:20px"></td>
    <td style="border-left:1px solid #c6dceb;padding-left:14px;font:700 15px/20px 'Plus Jakarta Sans',Inter,Arial,sans-serif;color:#17324b;letter-spacing:-.03em">MKT Studio</td></tr>
  </table>
  <h1 class="greeting" style="margin:32px 0 12px;color:#17324b;font:800 30px/1.28 'Plus Jakarta Sans',Inter,Arial,sans-serif;letter-spacing:-.03em;overflow-wrap:anywhere">${escape(greeting)}</h1>
  <p style="margin:0 0 22px;font-size:16px;line-height:1.55;color:#4d677e">${intro}</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f8fbfd" style="border:1px solid #dde9f2;border-radius:14px;background-color:#f8fbfd">
    <tr><td style="padding:18px 20px;font-family:Inter,Arial,sans-serif;text-align:left">
      <span style="display:inline-block;color:#2474a1;background:#e6f3fa;border-radius:20px;font-size:13px;line-height:18px;font-weight:700;padding:4px 11px">${label}</span>
      <p style="margin:10px 0 4px;color:#17324b;font-size:15px;line-height:1.5;word-break:break-word;overflow-wrap:anywhere"><strong>${escape(email)}</strong></p>
      <p style="margin:0;color:#4d677e;font-size:14px;line-height:1.55">${permissions}</p>
    </td></tr>
  </table>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr><td align="left" style="padding:24px 0 14px">
      <table role="presentation" class="cta" cellspacing="0" cellpadding="0" border="0">
        <tr><td align="center" bgcolor="#2474a1" style="border-radius:12px;background-color:#2474a1;background-image:linear-gradient(135deg,#3a95c7,#2474a1);mso-padding-alt:15px 24px">
          <a href="${escape(url)}" style="display:block;padding:15px 24px;color:#ffffff;text-decoration:none;font:700 15px/20px Inter,Arial,sans-serif;border-radius:12px">${cta}</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
  <p style="margin:0;color:#4d677e;font-size:13px;line-height:1.6">${expiry}</p>
</td></tr>
<tr><td align="center" style="padding:18px 16px 0;color:#4d677e;font:400 12px/1.6 Inter,Arial,sans-serif">${safety}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
  return { subject, html, text };
}

async function deliver(
  key: string,
  body: string,
  idempotencyKey: string,
  confirmation: string,
): Promise<Delivery> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 429)
      return failed(
        "Resend alcanzó su límite de envíos. Vuelve a intentarlo más tarde.",
      );
    if (
      !response.ok ||
      !z.object({ id: z.string().min(1) }).safeParse(await response.json())
        .success
    )
      return failed(
        "Resend no confirmó el envío. Verifica la clave y el dominio del remitente.",
      );
    return { status: "sent", message: confirmation };
  } catch {
    return failed("No se pudo confirmar el envío con Resend.");
  }
}

export async function sendInvitation(
  input: Invitee & { token: string; deliveryId: string },
): Promise<Delivery> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return failed("Configura RESEND_API_KEY para enviar invitaciones.");
  const identity = sender();
  if (!identity) return failed(senderError);
  if (/@resend\.dev$/i.test(identity.mailbox)) return failed(sandboxError);
  let origin: string;
  try {
    origin = invitationOrigin();
  } catch {
    return failed(originError);
  }
  if (
    !address.safeParse(input.email).success ||
    !["admin", "director"].includes(input.role) ||
    !/^[a-zA-Z0-9_-]{32,256}$/.test(input.token) ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(input.deliveryId) ||
    input.deliveryId.includes(input.token)
  )
    return failed("Revisa los datos de la invitación.");
  const content = invitationTemplate({
    ...input,
    origin,
    url: origin + "/invitacion#token=" + input.token,
  });
  return deliver(
    key,
    JSON.stringify({ from: identity.from, to: [input.email], ...content }),
    "studio/invitacion/" + input.deliveryId,
    "Resend aceptó la invitación.",
  );
}

export async function sendReviewEmail(
  pieces: ReviewItem[],
  test = false,
): Promise<Delivery> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    const message = "Correo en modo demo. Falta configurar RESEND_API_KEY.";
    console.info(message);
    return { status: "demo", message };
  }
  if (!test && !pieces.length)
    return { status: "demo", message: "No hay piezas nuevas para notificar." };

  const identity = sender();
  if (!identity) return failed(senderError);
  let origin: string;
  try {
    origin = invitationOrigin();
  } catch {
    return failed(originError);
  }

  let destinations: (string | undefined)[];
  try {
    destinations = await reviewAddresses(test);
  } catch {
    return failed(
      "No se pudieron verificar los correos para avisos en Supabase.",
    );
  }
  const recipients = z.array(address).min(1).safeParse(destinations);
  if (!recipients.success)
    return failed(
      test
        ? "Configura REVIEWER_EMAIL con el correo de prueba."
        : "Revisa el correo para avisos o configura REVIEWER_EMAIL.",
    );

  // Un mismo lote debe producir el mismo cuerpo y la misma clave al reintentar.
  const ordered = test
    ? []
    : [...pieces].sort((a, b) => a.id.localeCompare(b.id));
  const content = compose(ordered, origin, test);
  const event = test
    ? Math.floor(Date.now() / 60000)
    : ordered.map(({ id }) => id);
  const confirmation = test
    ? "Resend aceptó el correo de prueba. Revisa el buzón configurado."
    : "Resend aceptó el aviso de revisión.";
  let failure: Delivery | undefined;
  for (const to of recipients.data) {
    const body = JSON.stringify({ from: identity.from, to: [to], ...content });
    const hash = createHash("sha256")
      .update(JSON.stringify([event, body]))
      .digest("hex");
    const result = await deliver(
      key,
      body,
      "studio/" + (test ? "prueba/" : "revision/") + hash,
      confirmation,
    );
    if (result.status !== "sent") failure = result;
  }
  return failure ?? { status: "sent", message: confirmation };
}
