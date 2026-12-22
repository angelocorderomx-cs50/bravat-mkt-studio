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

// La prueba siempre va al buzón de Vercel. Para los avisos reales, solo la
// preferencia explícita del Director Creativo puede sustituir ese destino.
async function reviewAddress(test: boolean) {
  const fallback = process.env.REVIEWER_EMAIL?.trim();
  if (
    test ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  )
    return fallback;
  const db = serviceDatabase();
  const member = await db
    .from("studio_members")
    .select("user_id")
    .eq("role", "supervisor")
    .maybeSingle();
  if (member.error) throw new Error();
  if (!member.data) return fallback;
  const account = await db.auth.admin.getUserById(member.data.user_id);
  if (account.error || !account.data.user) throw new Error();
  return account.data.user.user_metadata?.studio_notification_email ?? fallback;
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
    : "Revisa el contenido de cada canal. Solo tú puedes aprobar una publicación.";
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

  const from = process.env.EMAIL_FROM?.trim() ?? "";
  const mailbox = from.match(/^[^<>,\r\n]+<([^<>]+)>$/)?.[1] ?? from;
  if (!address.safeParse(mailbox).success)
    return failed(
      "Configura EMAIL_FROM con un remitente verificado en Resend.",
    );
  let origin: string;
  try {
    const site = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "");
    if (
      site.protocol !== "https:" ||
      site.username ||
      site.password ||
      site.pathname !== "/" ||
      site.search ||
      site.hash
    )
      throw new Error();
    origin = site.origin;
  } catch {
    return failed(
      "Configura NEXT_PUBLIC_APP_URL con la dirección HTTPS de Studio.",
    );
  }

  let destination: unknown;
  try {
    destination = await reviewAddress(test);
  } catch {
    return failed(
      "No se pudo verificar el correo del Director Creativo en Supabase.",
    );
  }
  const to = address.safeParse(destination);
  if (!to.success)
    return failed(
      test
        ? "Configura REVIEWER_EMAIL con el correo de prueba."
        : "Revisa el correo para avisos del Director Creativo o configura REVIEWER_EMAIL.",
    );

  // Un mismo lote debe producir el mismo cuerpo y la misma clave al reintentar.
  const ordered = test
    ? []
    : [...pieces].sort((a, b) => a.id.localeCompare(b.id));
  const body = JSON.stringify({
    from,
    to: [to.data],
    ...compose(ordered, origin, test),
  });
  const event = test
    ? Math.floor(Date.now() / 60000)
    : ordered.map(({ id }) => id);
  const hash = createHash("sha256")
    .update(JSON.stringify([event, body]))
    .digest("hex");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "Idempotency-Key": "studio/" + (test ? "prueba/" : "revision/") + hash,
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
    return {
      status: "sent",
      message: test
        ? "Resend aceptó el correo de prueba. Revisa el buzón configurado."
        : "Resend aceptó el aviso de revisión.",
    };
  } catch {
    return failed("No se pudo confirmar el envío con Resend.");
  }
}
