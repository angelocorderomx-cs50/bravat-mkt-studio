import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import {
  invitationOrigin,
  invitationTemplate,
  sendInvitation,
  sendReviewEmail,
} from "../src/lib/email";
import { POST } from "../src/app/api/actions/test-email/route";

async function test() {
  const apiKey = randomUUID();
  const reviewer = randomUUID();
  const pieces = [
    {
      id: "a",
      brand: "Bravat",
      title: "Visitas y <script>alert(1)</script> & cierres",
      channels: ["gbp", "tiktok"],
    },
    {
      id: "b",
      brand: "Grupo Corca",
      title: "La primera visita",
      channels: ["facebook", "instagram"],
    },
    {
      id: "c",
      brand: "Bravat",
      title: "Preguntas para compradores",
      channels: ["instagram"],
    },
  ];
  const requests: { body: string; key: string }[] = [];
  const profile = "revisiones@example.com";
  const fallback = "prueba@example.com";
  let email = profile;
  let hasReviewer = true;
  const extraReviewers = new Map<string, string | undefined>();
  let serviceStatus = 200;
  let lookups = 0;
  globalThis.fetch = async (input, init) => {
    // La prueba nunca utiliza la red, aun en computadoras con llaves reales.
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === "db.invalid") {
      lookups++;
      if (url.pathname === "/rest/v1/studio_members") {
        assert.equal(url.searchParams.get("role"), "eq.supervisor");
        return Response.json([
          ...(hasReviewer ? [{ user_id: reviewer }] : []),
          ...[...extraReviewers.keys()].map((user_id) => ({ user_id })),
        ]);
      }
      const id = url.pathname.slice("/auth/v1/admin/users/".length);
      assert.ok(id === reviewer || extraReviewers.has(id));
      return Response.json({
        id,
        user_metadata: {
          studio_notification_email:
            id === reviewer ? email : extraReviewers.get(id),
        },
      });
    }
    assert.equal(url.href, "https://api.resend.com/emails");
    const headers = new Headers(init?.headers);
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    assert.equal(headers.get("authorization"), "Bearer " + apiKey);
    requests.push({
      body: String(init?.body),
      key: headers.get("idempotency-key") ?? "",
    });
    if (!serviceStatus) throw new Error("simulación");
    return Response.json(
      serviceStatus === 200 ? { id: randomUUID() } : { error: apiKey },
      { status: serviceStatus },
    );
  };
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid",
    SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
    RESEND_API_KEY: "",
    REVIEWER_EMAIL: fallback,
    NEXT_PUBLIC_APP_URL: "https://studio.invalid/",
    EMAIL_FROM: "Bravat MKT Studio <avisos@example.com>",
    DEMO_MODE: "false",
    NEXT_PUBLIC_DEMO_MODE: "false",
  });
  assert.equal((await sendReviewEmail(pieces)).status, "demo");
  assert.equal(lookups, 0);
  process.env.RESEND_API_KEY = apiKey;
  assert.equal((await sendReviewEmail([])).status, "demo");
  assert.equal(requests.length, 0);

  const delivery = await sendReviewEmail(pieces);
  assert.equal(delivery.status, "sent", delivery.message);
  assert.equal(lookups, 2);
  const first = JSON.parse(requests[0].body);
  assert.deepEqual(first.to, [profile]);
  assert.match(first.subject, /3 piezas nuevas por aprobar/);
  assert.match(first.text, /Bravat · 2 piezas/);
  assert.match(first.text, /Grupo Corca · 1 pieza/);
  assert.match(first.html, /Google Business Profile · TikTok/);
  assert.match(first.html, /Facebook · Instagram/);
  assert.match(first.html, /&lt;script&gt;/);
  assert.doesNotMatch(first.html, /<script>/);
  assert.ok(first.html.includes('href="https://studio.invalid/aprobaciones"'));
  assert.ok(first.html.includes("Revisar y aprobar ahora"));
  assert.ok(
    first.html.includes("https://studio.invalid/assets/bravat-logo.png"),
  );
  assert.match(requests[0].key, /^studio\/revision\/[a-f0-9]{64}$/);
  assert.equal((await sendReviewEmail([...pieces].reverse())).status, "sent");
  assert.deepEqual(requests[1], requests[0]);

  const previous = lookups;
  assert.equal((await sendReviewEmail(pieces, true)).status, "sent");
  assert.equal(lookups, previous);
  const sample = JSON.parse(requests[2].body);
  assert.deepEqual(sample.to, [fallback]);
  assert.doesNotMatch(sample.html, /Preguntas para compradores/);
  assert.match(sample.subject, /Correo de prueba/);
  assert.notEqual(requests[2].key, requests[0].key);
  hasReviewer = false;
  assert.equal((await sendReviewEmail([pieces[0]])).status, "sent");
  assert.deepEqual(JSON.parse(requests[3].body).to, [fallback]);
  hasReviewer = true;
  email = "inválido";
  assert.equal((await sendReviewEmail(pieces)).status, "failed");
  email = profile;
  process.env.REVIEWER_EMAIL = "otro@example.com,prueba@example.com";
  assert.equal((await sendReviewEmail([], true)).status, "failed");
  process.env.REVIEWER_EMAIL = fallback;
  process.env.NEXT_PUBLIC_APP_URL = "javascript:alert(1)";
  assert.equal((await sendReviewEmail(pieces)).status, "failed");
  process.env.NEXT_PUBLIC_APP_URL = "https://studio.invalid";
  assert.equal(requests.length, 4);
  for (serviceStatus of [403, 429, 500, 0]) {
    const error = await sendReviewEmail(pieces);
    assert.equal(error.status, "failed");
    assert.ok(!error.message.includes(apiKey));
  }
  const crossSite = new Request(
    "https://studio.invalid/api/actions/test-email",
    {
      method: "POST",
      headers: { origin: "https://otro.invalid" },
    },
  );
  assert.equal((await POST(crossSite)).status, 403);
  assert.equal(requests.length, 8);
  serviceStatus = 200;
  const second = "otra-persona@example.com";
  extraReviewers.set(randomUUID(), second);
  extraReviewers.set(randomUUID(), profile.toUpperCase());
  extraReviewers.set(randomUUID(), undefined);
  assert.equal((await sendReviewEmail(pieces)).status, "sent");
  const separate = requests.slice(8);
  assert.equal(separate.length, 2);
  assert.deepEqual(
    separate.map((r) => JSON.parse(r.body).to),
    [[profile], [second]],
  );
  assert.notEqual(separate[0].key, separate[1].key);
  assert.ok(!separate[0].body.includes(second));
  assert.ok(!separate[1].body.includes(profile));
  assert.ok(!separate[1].body.includes(fallback));

  extraReviewers.clear();
  extraReviewers.set(randomUUID(), undefined);
  hasReviewer = false;
  assert.equal((await sendReviewEmail(pieces)).status, "sent");
  assert.deepEqual(JSON.parse(requests.at(-1)!.body).to, [fallback]);

  const beforeInvites = lookups;
  const origin = "https://studio.invalid";
  const invitation = {
    email: "directora@example.com",
    name: 'Renée & <img src="X" onerror="alert(1)">',
    role: "director" as const,
    token: randomBytes(32).toString("base64url"),
    deliveryId: randomUUID(),
  };
  const link = origin + "/invitacion#token=" + invitation.token;
  const preview = invitationTemplate({ ...invitation, origin, url: link });
  assert.equal(invitationOrigin(), origin);
  assert.match(preview.subject, /Bravat MKT Studio/);
  assert.match(preview.html, /Renée &amp; &lt;img/);
  assert.doesNotMatch(preview.html, /<img src="X"/);
  assert.match(preview.html, /<meta name="viewport"/);
  assert.ok(preview.html.includes(origin + "/assets/bravat-logo.png"));
  for (const version of [preview.text, preview.html]) {
    assert.ok(version.includes(invitation.email));
    assert.ok(version.includes(link));
    assert.ok(version.includes("Director"));
    assert.ok(version.includes("aprobar publicaciones"));
    assert.ok(version.includes("Crear mi contraseña"));
    assert.ok(version.includes("48 horas"));
    assert.ok(version.includes("una vez"));
  }
  const success = await sendInvitation(invitation);
  assert.equal(success.status, "sent", success.message);
  assert.ok(!success.message.includes(invitation.token));
  const post = requests.at(-1)!;
  assert.equal(post.key, "studio/invitacion/" + invitation.deliveryId);
  assert.ok(!post.key.includes(invitation.token));
  assert.deepEqual(JSON.parse(post.body), {
    from: process.env.EMAIL_FROM,
    to: [invitation.email],
    ...preview,
  });
  assert.ok(preview.html.includes('href="' + link + '"'));
  assert.equal((await sendInvitation(invitation)).status, "sent");
  assert.deepEqual(requests.at(-1), post);

  const admin = {
    ...invitation,
    role: "admin" as const,
    name: " ",
    deliveryId: randomUUID(),
  };
  assert.equal((await sendInvitation(admin)).status, "sent");
  const next = requests.at(-1)!;
  assert.notEqual(next.key, post.key);
  const adminContent = JSON.parse(next.body);
  assert.match(adminContent.text, /Te damos la bienvenida/);
  assert.match(adminContent.html, /Admin/);
  assert.match(adminContent.text, /invitar al equipo/);
  assert.match(adminContent.text, /aprobar publicaciones/);
  assert.equal(beforeInvites, lookups);

  const validFrom = process.env.EMAIL_FROM;
  const initial = requests.length;
  for (const url of [
    "http://studio.invalid",
    "https://name:pass@studio.invalid",
    "https://studio.invalid/ajustes",
    origin + "/?url=evil",
    origin + "/#test",
    "",
  ]) {
    process.env.NEXT_PUBLIC_APP_URL = url;
    assert.throws(invitationOrigin, /NEXT_PUBLIC_APP_URL/);
    assert.equal((await sendInvitation(invitation)).status, "failed");
  }
  process.env.NEXT_PUBLIC_APP_URL = origin;
  for (const from of [
    "",
    "sin-correo",
    "prueba@example.com\r\nBcc:otro@example.com",
    "Bravat <onboarding@resend.dev>",
  ]) {
    process.env.EMAIL_FROM = from;
    assert.equal((await sendInvitation(invitation)).status, "failed");
  }
  process.env.EMAIL_FROM = validFrom;
  process.env.RESEND_API_KEY = "";
  assert.equal((await sendInvitation(invitation)).status, "failed");
  process.env.RESEND_API_KEY = apiKey;
  for (const override of [
    { email: "a@example.com,b@example.com" },
    { token: "mal#token" },
    { deliveryId: invitation.token },
  ]) {
    assert.equal(
      (await sendInvitation({ ...invitation, ...override })).status,
      "failed",
    );
  }
  assert.equal(initial, requests.length);
  for (serviceStatus of [403, 429, 500, 0]) {
    const failure = await sendInvitation(invitation);
    assert.equal(failure.status, "failed");
    assert.ok(!failure.message.includes(apiKey));
    assert.ok(!failure.message.includes(invitation.token));
  }
  console.log(
    "Correo verificado en simulación. Invitaciones por rol, privacidad, destinatarios únicos, reintentos y errores.",
  );
}

test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
