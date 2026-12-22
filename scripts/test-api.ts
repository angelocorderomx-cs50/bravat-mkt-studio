import { GET as cron } from "../src/app/api/cron/daily-pipeline/route";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { POST as receive } from "../src/app/api/webhooks/agent-update/route";
import { POST as artwork } from "../src/app/api/webhooks/artwork/route";
import { POST as dispatch } from "../src/app/api/actions/dispatch-agent/route";
import { POST as auth } from "../src/app/api/auth/route";
import { GET as studio } from "../src/app/api/studio/route";
import { actionBody, updateBody } from "../src/lib/server/contracts";
import { mutate } from "../src/lib/server/workflow";
import { isDemo } from "../src/lib/mode";

const secret = randomUUID();
const user = randomUUID();
const run = randomUUID();
const brand = randomUUID();
const piece = randomUUID();
const callback = {
  run_id: run,
  status: "succeeded",
  output: { script: "Una escena breve." },
};
const review = {
  type: "review",
  action: "approved",
  piece_id: piece,
  comment: "",
  expected_updated_at: "2026-11-09T21:30:08.370018+00:00",
} as const;
const instruction = {
  type: "dispatch",
  brand_id: brand,
  piece_id: piece,
  agent_key: "smm",
} as const;
const request = (data: unknown, token = secret) =>
  new Request("https://studio.invalid/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-webhook-secret": token },
    body: JSON.stringify(data),
  });

async function test() {
  // Ninguna petición debe salir del proceso, incluso si el desarrollador tiene credenciales configuradas.
  const sent: string[] = [];
  let currentStage = "script_ready";
  let queued = false;
  globalThis.fetch = async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : input.toString(),
    );
    assert.ok(["db.invalid", "n8n.invalid"].includes(url.hostname));
    sent.push(url.pathname);
    if (url.hostname === "n8n.invalid") {
      assert.equal(new Headers(init?.headers).get("x-webhook-secret"), secret);
      assert.equal(new Headers(init?.headers).get("Idempotency-Key"), run);
      assert.equal(init?.redirect, "error");
      queued = true;
      return Response.json({ ok: true });
    }
    if (url.pathname.endsWith("/rpc/agent_update")) {
      return Response.json({
        status: "succeeded",
        agent_key: "creator",
        piece_id: piece,
        brand_id: brand,
        requested_by: user,
      });
    }
    if (url.pathname.endsWith("/content_pieces")) {
      return Response.json({
        id: piece,
        brand_id: brand,
        status: currentStage,
        assigned_agent_key: "copy",
      });
    }
    if (url.pathname.endsWith("/rpc/dispatch_agent")) {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.p_user_id, user);
      assert.equal(body.p_agent_key, "copy");
      assert.equal(body.p_piece_id, piece);
      return Response.json({
        run_id: run,
        agent: { key: "copy" },
        brand: { id: brand },
        piece: { id: piece, design_assets: [] },
      });
    }
    if (
      url.pathname.endsWith("/agent_runs") &&
      url.searchParams.get("status") === "eq.running"
    ) {
      assert.equal(url.searchParams.get("agent_key"), "in.(designer,video)");
      return Response.json([{ brand_id: brand, piece_id: piece }]);
    }
    if (url.pathname.endsWith("/agent_runs")) return Response.json([]);
    if (url.pathname.includes("/object/upload/sign/studio-art/")) {
      return Response.json({
        url:
          url.pathname.slice("/storage/v1".length) + "?token=" + randomUUID(),
      });
    }
    throw new Error("Solicitud inesperada durante la prueba.");
  };
  process.env.NEXT_PUBLIC_DEMO_MODE = "true";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = randomUUID();
  process.env.SUPABASE_SERVICE_ROLE_KEY = randomUUID();

  process.env.N8N_WEBHOOK_SECRET = secret;
  assert.equal(isDemo(), true);
  assert.equal(
    (await studio(new Request("https://studio.invalid/api/studio"))).status,
    409,
  );
  assert.equal((await receive(request(callback))).status, 409);
  assert.equal((await dispatch(request(instruction))).status, 409);

  process.env.NEXT_PUBLIC_DEMO_MODE = "false";
  assert.equal(isDemo(), false);
  assert.equal(
    (
      await auth(
        new Request("https://studio.invalid/api/auth", {
          method: "POST",
          headers: { Origin: "https://otro.invalid" },
        }),
      )
    ).status,
    403,
  );
  assert.equal((await receive(request(callback, randomUUID()))).status, 401);
  assert.equal(
    (await artwork(request({ run_id: run, content_type: "video/mp4" }))).status,
    400,
  );
  assert.equal(
    (await receive(request({ ...callback, action: "approved" }))).status,
    400,
  );
  assert.equal(
    (
      await receive(
        request({ ...callback, output: { script: "0".repeat(140000) } }),
      )
    ).status,
    413,
  );
  assert.equal(
    (await dispatch(request({ ...instruction, agent_key: "designer" }))).status,
    403,
  );
  assert.equal(
    (
      await dispatch(
        request({ ...instruction, scheduled_for: new Date().toISOString() }),
      )
    ).status,
    403,
  );
  await assert.rejects(
    () => mutate(user, "outsider", review),
    /Admin o Director/,
  );
  assert.equal(actionBody.safeParse(review).success, true);
  assert.equal(
    actionBody.safeParse({ ...review, action: "rejected" }).success,
    false,
  );
  assert.equal(
    actionBody.safeParse({
      ...review,
      action: "changes_requested",
      comment: "Corregir.",
      target_agent_key: "smm",
    }).success,
    false,
  );
  const image = (url: string) => ({
    ...callback,
    output: { design_assets: [{ url, label: "Portada", ratio: "4:5" }] },
  });
  assert.equal(
    updateBody.safeParse(image("storage://studio-art/bravat/portada-v1.png"))
      .success,
    true,
  );
  assert.equal(
    updateBody.safeParse(image("storage://studio-art/../otracarpeta.png"))
      .success,
    false,
  );
  assert.equal(
    updateBody.safeParse(image("http://imagenes.invalid/portada.png")).success,
    false,
  );
  assert.equal(
    updateBody.safeParse({
      ...callback,
      output: { scheduled_for: "2031-12-11T12:45" },
    }).success,
    false,
  );
  assert.equal(sent.length, 0);

  process.env.CRON_SECRET = randomUUID();
  process.env.GEMINI_API_KEY = "";
  const job = (key: string) =>
    cron(
      new Request("https://studio.invalid/api/cron/daily-pipeline", {
        headers: { Authorization: "Bearer " + key },
      }),
    );
  assert.equal((await job("incorrecta")).status, 401);
  assert.equal((await job(process.env.CRON_SECRET)).status, 503);
  assert.equal(
    (await job(process.env.CRON_SECRET)).headers.get("cache-control"),
    "private, no-store",
  );
  const signed = await artwork(
    request({ run_id: run, content_type: "image/webp" }),
  );
  assert.equal(signed.status, 200);
  const { upload_url, reference } = await signed.json();
  assert.ok(
    upload_url.startsWith(
      "https://db.invalid/storage/v1/object/upload/sign/studio-art/",
    ),
  );
  assert.ok(
    reference.startsWith(`storage://studio-art/${brand}/${piece}/${run}/`),
  );
  assert.ok(reference.endsWith(".webp"));
  assert.equal((await dispatch(request(instruction))).status, 403);
  assert.equal((await receive(request(callback))).status, 200);
  assert.equal(queued, false);
  queued = false;
  currentStage = "pending_approval";
  assert.equal((await receive(request(callback))).status, 200);
  assert.equal(queued, false);
  assert.equal(sent.filter((path) => path === "/recibir").length, 0);
  console.log(
    "API verificada con datos simulados. Acceso, esquema, límites, webhooks y pausa de aprobación.",
  );
}

test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
