import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makeSeed } from "../src/data/seed";
import { serviceDatabase } from "../src/lib/server/session";
import { runDaily, runSelected } from "../src/lib/server/pipeline";
import { productionGrades, visualBrief } from "../src/lib/server/quality";
import { directArt } from "../src/lib/artDirection";
import type { Brand, Piece, Run } from "../src/lib/types";

const { brands, agents } = makeSeed();
const script =
  "Lámina 1. Texto: ¿Quién atiende tu próxima visita? Indicación visual: Agenda.\nLámina 2. Texto: Asigna la cita y confirma el horario. Indicación visual: Calendario.";
const steps = ["researcher", "director", "creator", "copy"];
const channels = ["gbp", "facebook", "instagram", "tiktok"];
const credentials = {
  STUDIO_ONLINE_RESEARCH: "false",
  NEXT_PUBLIC_DEMO_MODE: "false",
  DEMO_MODE: "false",
  NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: randomUUID(),
  SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
  GEMINI_API_KEY: randomUUID(),
  GEMINI_MODEL: "gemini-3.5-flash-lite",
  GEMINI_FALLBACK_MODEL: "gemini-2.5-flash-lite",
  RESEND_API_KEY: randomUUID(),
  EMAIL_FROM: "Bravat MKT Studio <studio@example.com>",
  REVIEWER_EMAIL: "revision@example.com",
  NEXT_PUBLIC_APP_URL: "https://studio.invalid",
};

function stageOutput(
  brand: Brand,
  fields: Record<string, unknown>,
  correction: boolean,
) {
  if ("ideas" in fields)
    return {
      ideas: [0, 1, 2].map((i) => ({
        title: "Idea " + i,
        summary: "Cómo organizar una visita",
        hook_suggestion: "¿Qué conviene preguntar?",
        impact_score: 70 + i,
      })),
    };
  if ("idea_index" in fields)
    return {
      idea_index: correction ? 0 : 1,
      title: brand.name + " <guía>",
      pillar: "Ventas",
      goal: "Agendar una visita",
      format: "carousel",
      brief: {
        audiencia: "Asesores",
        mensaje: "Organiza tu día",
        tono: "Directo",
        estructura: "Tres láminas",
        cierre: "Agenda una visita",
      },
    };
  if ("design_notes" in fields) return { design_notes: "Aumenta el contraste" };
  if ("script" in fields) return { script };
  assert.ok("copy_by_channel" in fields);
  return {
    copy_by_channel: Object.fromEntries(
      channels.map((c) => [c, brand.name + " en " + c]),
    ),
    hooks_ab: { a: "Una visita", b: "Dos llamadas" },
    cta: brand.approved_ctas[0],
    hashtags: ["#Ventas", "#México"],
  };
}

type Attempt = Run & { daily_lease: string | null };
async function test() {
  const previous = { ...process.env };
  const original = globalThis.fetch;
  const realNow = Date.now;
  const realTimer = globalThis.setTimeout;
  Object.assign(process.env, credentials);
  const jobs = new Map<string, string>();
  const runs = new Map<string, Attempt>();
  const controls: Attempt[] = [];
  const drafts: Piece[] = [];
  const mail: { to: string[]; text: string; html: string; subject: string }[] =
    [];
  let correction: Partial<Piece> | undefined;
  let requests = 0;
  const failures: number[] = [];
  let clock = realNow();
  let agentLookupMs = 0;
  const waits: number[] = [];
  const models: string[] = [];
  const running = () =>
    [...runs.values()].filter((r) => r.status === "running");
  Date.now = () => clock;
  globalThis.setTimeout = ((fn: () => void, delay = 0, ...args: unknown[]) => {
    if (![4500, 8000, 16000, 32000].includes(delay))
      return realTimer(fn, delay, ...args);
    assert.equal(running().length, 1, "Bloqueo único durante cada espera");
    waits.push(delay);
    clock += delay;
    queueMicrotask(fn);
  }) as unknown as typeof setTimeout;
  const errors: unknown[] = [];
  globalThis.fetch = async (input, init) => {
    try {
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      const headers = new Headers(init?.headers);
      const method = init?.method ?? "GET";
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (url.hostname === "generativelanguage.googleapis.com") {
        ++requests;
        assert.equal(headers.get("x-goog-api-key"), credentials.GEMINI_API_KEY);
        const context = JSON.parse(body.contents[0].parts[0].text);
        const brand = brands.find((b) => b.name === context.marca);
        assert.ok(brand);
        const model = url.pathname.match(/models\/(.+):generateContent$/)?.[1];
        assert.ok(model);
        models.push(model);
        assert.equal(running().length, 1);
        assert.equal(running()[0].brand_id, brand.id);
        clock += 25;
        const status = failures.shift();
        if (status)
          return Response.json(
            { error: { message: "Aviso de prueba" } },
            { status },
          );
        assert.equal(context.memoria.reglas[0].texto, "Prueba de contexto");
        const fields = body.generationConfig.responseJsonSchema.properties;
        if (correction) {
          assert.equal(
            context.correccion_del_director_creativo,
            correction.reviewer_notes,
          );
        } else if ("idea_index" in fields)
          assert.equal(context.propuestas.length, 3);
        if ("script" in fields)
          assert.equal(context.pieza.brief.audiencia, "Asesores");
        if ("copy_by_channel" in fields)
          assert.equal(context.pieza.guion, script);
        assert.ok(fields.revision);
        assert.ok(context.creative.direction);
        if (correction?.status === "changes_requested" && fields.visual)
          assert.ok(!context.creative.compositions.includes("Contraste"));
        assert.deepEqual(
          context.tendencias_internas.map((t: { title: string }) => t.title),
          ["Seguimiento"],
        );
        if (fields.visual)
          assert.match(
            body.systemInstruction.parts[0].text,
            /No copies la distribución/,
          );
        const text = JSON.stringify({
          ...stageOutput(brand, fields, !!correction),
          revision: {
            criterio: "Claridad del mensaje",
            mejora: "Hice el beneficio más específico.",
          },
          ...(fields.visual
            ? {
                visual: {
                  composicion: "Contraste",
                  enfoque: "Tarjeta en primer plano",
                  adaptacion: "Acento de la paleta oficial.",
                },
              }
            : {}),
        });
        return Response.json({
          candidates: [
            { finishReason: "STOP", content: { parts: [{ text }] } },
          ],
          modelVersion: model,
          usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 900 },
        });
      }
      if (url.hostname === "api.resend.com") {
        assert.equal(url.pathname, "/emails");
        assert.equal(
          headers.get("authorization"),
          "Bearer " + credentials.RESEND_API_KEY,
        );
        assert.match(
          headers.get("idempotency-key") ?? "",
          /^studio\/revision\//,
        );
        mail.push(body);
        return Response.json({ id: randomUUID() });
      }
      assert.equal(url.hostname, "db.invalid");
      assert.equal(
        headers.get("apikey"),
        credentials.SUPABASE_SERVICE_ROLE_KEY,
      );
      const endpoint = url.pathname.replace(/^\/rest\/v1\//, "");
      if (method === "GET") {
        if (endpoint === "visual_references") return Response.json([]);
        if (endpoint === "trends") {
          assert.equal(url.searchParams.get("brand_id"), "eq." + brands[0].id);
          const trend = {
            title: "Seguimiento",
            summary: "Asignación de contactos",
            created_at: "2026-12-20T10:00:00Z",
            brand_id: brands[0].id,
            status: "new",
          };
          return Response.json([
            trend,
            { ...trend, brand_id: brands[1].id },
            { ...trend, is_sample: true },
            { ...trend, status: "discarded" },
          ]);
        }
        if (endpoint === "agent_learnings") {
          assert.equal(url.searchParams.get("brand_id"), "eq." + brands[0].id);
          return Response.json([
            {
              id: brands[0].id,
              brand_id: brands[0].id,
              is_active: true,
              agent_key: "all",
              learning_type: "do",
              rule_text: "Prueba de contexto",
              channel: null,
            },
          ]);
        }
        if (endpoint === "brands" && correction)
          return Response.json(brands[0]);
        if (
          endpoint === "content_pieces" &&
          url.searchParams.get("select")?.includes("hooks_ab")
        )
          return Response.json([]);
        if (endpoint === "content_pieces" && correction)
          return Response.json(correction);
        if (endpoint === "brands") {
          assert.equal(url.searchParams.get("slug"), "eq.bravat");
          return Response.json(brands.filter((b) => b.slug === "bravat"));
        }
        if (endpoint === "agents") {
          clock += agentLookupMs;
          return Response.json(agents);
        }
        if (endpoint === "content_pieces" || endpoint === "studio_members")
          return Response.json([]);
      }
      if (endpoint === "rpc/claim_studio_day" && method === "POST") {
        const key = body.p_brand + "/" + body.p_day;
        if (jobs.has(key)) return Response.json(null);
        const lease = randomUUID();
        jobs.set(key, lease);
        return Response.json(lease);
      }
      if (
        endpoint === "agent_runs" &&
        method === "POST" &&
        Array.isArray(body)
      ) {
        assert.equal(running().length, 0);
        assert.deepEqual(
          body.map((x: Attempt) => x.agent_key),
          ["designer", "video", "smm"],
        );
        for (const x of body) {
          assert.equal(x.cost_usd, 0);
          assert.equal(x.model_used, "Control local");
          assert.equal(x.status, "succeeded");
          assert.match(
            x.output_preview,
            x.agent_key === "video" ? /^No aplica/ : /^Calidad /,
          );
          controls.push(x);
        }
        return new Response(null, { status: 201 });
      }
      if (endpoint === "agent_runs" && method === "POST") {
        const id = randomUUID();
        if (body.status === "running") {
          assert.equal(running().length, 0);
          assert.equal(body.model_used, credentials.GEMINI_MODEL);
        } else {
          assert.equal(body.status, "failed");
          assert.equal(running().length, 1);
          for (const key of [
            "daily_lease",
            "agent_key",
            "piece_id",
            "brand_id",
          ] as const)
            assert.equal(body[key], running()[0][key]);
        }
        runs.set(id, { ...body, id });
        return Response.json({ id });
      }
      if (endpoint === "agent_runs" && method === "PATCH") {
        const id = url.searchParams.get("id")?.replace(/^eq\./, "") ?? "";
        const run = runs.get(id);
        assert.ok(run);
        assert.equal(run.status, "running");
        assert.equal(url.searchParams.get("status"), "eq.running");
        assert.ok(!("fallbackStatus" in body));
        Object.assign(run, body);
        return Response.json({ id });
      }
      if (endpoint === "content_pieces" && method === "PATCH" && correction) {
        assert.equal(url.searchParams.get("id"), "eq." + correction.id);
        assert.equal(
          url.searchParams.get("updated_at"),
          "eq." + correction.updated_at,
        );
        assert.equal(body.status, "pending_approval");
        assert.equal(body.assigned_agent_key, null);
        Object.assign(correction, body);
        return Response.json([{ id: correction.id }]);
      }
      if (endpoint === "daily_jobs" && method === "PATCH") {
        assert.equal(body.state, "failed");
        const lease = url.searchParams.get("lease")?.replace(/^eq\./, "");
        for (const [key, ticket] of jobs)
          if (ticket === lease) jobs.delete(key);
        return Response.json(null);
      }
      if (endpoint === "rpc/finish_studio_day" && method === "POST") {
        const batch = [...runs.values()].filter(
          (run) =>
            run.daily_lease === body.p_lease && run.status === "succeeded",
        );
        assert.equal(jobs.get(body.p_brand + "/" + body.p_day), body.p_lease);
        assert.deepEqual(
          batch.map((run) => run.agent_key),
          steps,
        );
        assert.ok(
          batch.every(
            (run) =>
              run.brand_id === body.p_brand && run.status === "succeeded",
          ),
        );
        assert.ok(
          batch.every(
            (run) =>
              run.tokens_input === 1200 &&
              run.tokens_output === 900 &&
              run.cost_usd > 0,
          ),
        );
        assert.ok(batch.every((r) => r.output_preview.startsWith("Calidad ")));
        assert.equal(
          controls.filter((c) => c.daily_lease === body.p_lease).length,
          3,
        );
        assert.equal(body.p_draft.brief["Composición"], "Contraste");
        assert.ok(brands[0].palette.includes(body.p_draft.brief.Acento));
        assert.equal(body.p_ideas.length, 3);
        assert.equal(body.p_index, 1);
        assert.deepEqual(
          Object.keys(body.p_draft.copy_by_channel).sort(),
          [...channels].sort(),
        );
        assert.deepEqual(body.p_draft.applied_learning_ids, [brands[0].id]);
        drafts.push(body.p_draft);
        return Response.json(randomUUID());
      }
      throw new Error("Solicitud inesperada. " + method + " " + url.pathname);
    } catch (error) {
      errors.push(error);
      return Response.json({ error: "Error en la prueba" }, { status: 400 });
    }
  };
  try {
    const cron = await runDaily(null);
    assert.deepEqual(errors, []);
    assert.equal(cron.created, 1);
    assert.equal(cron.failed, 0);
    assert.equal(drafts.length, 1);
    const brand = { ...brands[0], palette: ["#3089ba", "#17324b", "#ffffff"] };
    const reference = {
      note: "Imagen de inspiración",
      mimeType: "image/jpeg" as const,
      data: "bytes-privados",
      accent: "#193148",
    };
    const brief = visualBrief(
      brand,
      {
        composicion: "Ventana",
        enfoque: "Producto en primer plano",
        adaptacion: "Enmarca el detalle en azul.",
      },
      [reference],
    );
    assert.equal(brief.Acento, "#17324b");
    assert.ok(!JSON.stringify(brief).includes(reference.data));
    const piece: Piece = {
      ...drafts[0],
      brand_id: brand.id,
      channels: ["gbp", "facebook", "instagram", "tiktok"],
      brief,
    };
    assert.ok(
      directArt(piece, brand).every(
        (s) =>
          s.composition === "Ventana" &&
          s.accent === brief.Acento &&
          s.image.startsWith("/assets/ui-"),
      ),
    );
    const before = JSON.stringify(piece);
    const grades = productionGrades(brand, piece);
    assert.equal(grades.video.score, null);
    assert.equal(grades.smm.score, 100);
    assert.equal(JSON.stringify(piece), before);
    assert.ok(
      productionGrades(brand, {
        ...piece,
        script: "Sin láminas",
      }).designer.pending.includes("estructura de carrusel"),
    );
    assert.ok(
      productionGrades(brand, {
        ...piece,
        copy_by_channel: { ...piece.copy_by_channel, gbp: "x".repeat(1501) },
      }).smm.pending.includes("longitud del texto final"),
    );
    const reel = {
      ...piece,
      format: "reel_video" as const,
      script: "Escena 1. Plano general, 4 s, subtítulos y logo.",
    };
    assert.equal(productionGrades(brand, reel).video.score, 100);
    assert.ok(
      productionGrades(brand, {
        ...reel,
        script: "Primer plano",
      }).video.pending.includes("logo en pantalla"),
    );
    assert.equal(runs.size, 4);
    assert.deepEqual(waits.splice(0), [4500, 4500, 4500]);
    assert.deepEqual(models.splice(0), Array(4).fill(credentials.GEMINI_MODEL));
    assert.ok([...runs.values()].every((run) => run.duration_ms === 25));
    assert.equal(requests, 4);
    assert.equal(mail.length, 1);
    assert.deepEqual(mail[0].to, [credentials.REVIEWER_EMAIL]);
    assert.match(mail[0].subject, /1 pieza/);
    assert.ok(mail[0].html.includes(brands[0].name + " &lt;guía&gt;"));
    assert.ok(!mail[0].html.includes(brands[1].name + " &lt;guía&gt;"));
    for (const channel of [
      "Google Business Profile",
      "Facebook",
      "Instagram",
      "TikTok",
    ])
      assert.ok(mail[0].html.includes(channel));
    assert.ok(mail[0].html.includes("https://studio.invalid/aprobaciones"));
    assert.ok(mail[0].html.includes("Revisar y aprobar ahora"));
    const manual = await runDaily(randomUUID());
    assert.deepEqual(errors, []);
    assert.equal(manual.created, 0);
    assert.equal(requests, 4);
    assert.equal(mail.length, 1);
    jobs.clear();
    failures.push(503, 503, 503, 503);
    await assert.rejects(runDaily(null), /Bravat · HTTP 503: Aviso de prueba/);
    assert.deepEqual(errors, []);
    assert.equal(mail.length, 1);
    assert.equal(jobs.size, 0);
    assert.deepEqual(waits.splice(0), [8000, 16000, 32000]);
    assert.deepEqual(models.splice(0), Array(4).fill(credentials.GEMINI_MODEL));
    const exhausted = [...runs.values()].slice(4);
    assert.equal(exhausted.length, 4);
    assert.ok(
      exhausted.every(
        (run) =>
          run.status === "failed" &&
          run.duration_ms === 25 &&
          run.model_used === credentials.GEMINI_MODEL &&
          run.error_message === "HTTP 503: Aviso de prueba" &&
          run.daily_lease === exhausted[0].daily_lease,
      ),
    );
    delete process.env.RESEND_API_KEY;
    failures.push(429, 429, 429, 429);
    const retry = await runDaily(randomUUID());
    assert.deepEqual(errors, []);
    assert.equal(retry.created, 1);
    assert.equal(retry.failed, 0);
    assert.equal(mail.length, 1);
    assert.deepEqual(
      waits.splice(0),
      [8000, 16000, 32000, 4500, 4500, 4500, 4500],
    );
    assert.deepEqual(models.splice(0), [
      ...Array(4).fill(credentials.GEMINI_MODEL),
      credentials.GEMINI_FALLBACK_MODEL,
      ...Array(3).fill(credentials.GEMINI_MODEL),
    ]);
    const recovered = [...runs.values()].slice(8);
    assert.equal(recovered.length, 8);
    assert.ok(
      recovered.every(
        (run) =>
          run.daily_lease === recovered[0].daily_lease &&
          run.duration_ms === 25,
      ),
    );
    const fallback = recovered.filter(
      (run) => run.agent_key === "researcher" && run.status === "succeeded",
    );
    assert.equal(fallback.length, 1);
    assert.equal(fallback[0].model_used, credentials.GEMINI_FALLBACK_MODEL);
    const attempts = recovered.filter((run) => run.status === "failed");
    assert.equal(attempts.length, 4);
    assert.ok(
      attempts.every(
        (run) =>
          run.model_used === credentials.GEMINI_MODEL &&
          run.error_message === "HTTP 429: Aviso de prueba",
      ),
    );
    jobs.clear();
    // El plazo se mide desde la entrada, incluidos los accesos a la base de datos.
    agentLookupMs = 280_500;
    await assert.rejects(runDaily(null), /agotó el tiempo/);
    assert.deepEqual(models.splice(0), [credentials.GEMINI_MODEL]);
    assert.equal(jobs.size, 0);
    assert.equal(waits.length, 0);
    agentLookupMs = 0;
    // Con cada nota solo debe ejecutarse el agente solicitado, sin pasar al siguiente.
    const db = serviceDatabase();
    const user = randomUUID();
    for (const key of [
      "director",
      "creator",
      "copy",
      "designer",
      "video",
    ] as const) {
      const id = randomUUID();
      const before: number = requests;
      correction = {
        ...drafts.find((draft) => draft.title.startsWith(brands[0].name)),
        id,
        brand_id: brands[0].id,
        assigned_agent_key: key,
        status: "changes_requested",
        updated_at: new Date().toISOString(),
        channels: ["gbp", "instagram", "facebook", "tiktok"],
        reviewer_notes: "Ajusta solamente la parte de " + key,
      };
      await runSelected(db, user, brands[0].id, key, id);
      assert.deepEqual(errors, []);
      assert.equal(requests, before + 1);
      assert.equal([...runs.values()].at(-1)?.agent_key, key);
      assert.equal(correction.status, "pending_approval");
      if (key === "designer" || key === "director") {
        assert.notEqual(correction.brief?.["Composición"], "Contraste");
        assert.ok(correction.brief?.["Variación visual"]);
      }
      await assert.rejects(
        runSelected(db, user, brands[0].id, key, id),
        /etapa/,
      );
      assert.equal(requests, before + 1);
    }
    assert.equal(waits.length, 0);
    const id = randomUUID();
    correction = {
      id,
      brand_id: brands[0].id,
      assigned_agent_key: "director",
      status: "idea",
      updated_at: new Date().toISOString(),
      channels: ["gbp", "instagram", "facebook", "tiktok"],
    };
    // Los reintentos de una conversión también respetan el mismo límite global.
    agentLookupMs = 275_000;
    failures.push(429);
    await assert.rejects(
      runSelected(db, user, brands[0].id, "director", id),
      /HTTP 429/,
    );
    assert.equal(waits.length, 0);
    assert.equal(correction.status, "idea");
    agentLookupMs = 0;
    const beforeConversion = runs.size;
    await runSelected(db, user, brands[0].id, "director", id);
    assert.deepEqual(errors, []);
    assert.equal(correction.status, "pending_approval");
    assert.deepEqual(waits.splice(0), [4500, 4500]);
    assert.deepEqual(
      [...runs.values()].slice(beforeConversion).map((r) => r.agent_key),
      steps.slice(1),
    );
    assert.equal(running().length, 0);
    assert.equal(requests, runs.size);
    assert.equal(controls.length, 9);
    console.log(
      "✓ Secuencia de agentes, límites de tiempo y registro de cada intento de Gemini con reloj simulado.",
    );
    await assert.rejects(
      runSelected(db, user, brands[0].id, "smm", randomUUID()),
      /publicación/,
    );
    console.log(
      "✓ Cinco correcciones dirigidas. Sin dobles ejecuciones ni publicación automática.",
    );
    console.log(
      "✓ Flujo completo sin red. Solo Bravat, cuatro llamadas y siete controles, un aviso, bloqueo de duplicados y recuperación sin Resend.",
    );
  } finally {
    globalThis.fetch = original;
    globalThis.setTimeout = realTimer;
    Date.now = realNow;
    for (const key of Object.keys(credentials)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
