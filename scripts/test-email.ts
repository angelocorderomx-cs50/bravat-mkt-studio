import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sendReviewEmail } from "../src/lib/email";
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
  let serviceStatus = 200;
  let lookups = 0;
  globalThis.fetch = async (input, init) => {
    // La prueba nunca utiliza la red, aun en computadoras con llaves reales.
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === "db.invalid") {
      lookups++;
      if (url.pathname === "/rest/v1/studio_members") {
        assert.equal(url.searchParams.get("role"), "eq.supervisor");
        return Response.json(hasReviewer ? [{ user_id: reviewer }] : []);
      }
      assert.equal(url.pathname, "/auth/v1/admin/users/" + reviewer);
      return Response.json({
        id: reviewer,
        user_metadata: { studio_notification_email: email },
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
  console.log(
    "Correo verificado en simulación. Marcas, canales, destinatarios, reintentos y errores.",
  );
}

test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
