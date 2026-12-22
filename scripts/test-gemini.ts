import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makeSeed } from "../src/data/seed";
import {
  generateStage,
  GeminiError,
  GeminiOutputError,
  modelFor,
  type Idea,
  type RetryAttempt,
} from "../src/lib/server/gemini";
import { ApiError } from "../src/lib/server/http";
import type { AgentKey, Piece } from "../src/lib/types";

const { agents, brands } = makeSeed();
const [brand, corca] = brands;
const agent = (key: AgentKey) => agents.find((a) => a.key === key)!;
const date = "2026-12-22";
const ideas: Idea[] = ["Guardias", "Visitas", "Seguimiento"].map(
  (title, i) => ({
    title,
    summary: "Una pregunta para inmobiliarias mexicanas",
    hook_suggestion: "¿Quién tiene el siguiente turno?",
    impact_score: 90 - i,
  }),
);
const brief = {
  audiencia: "Asesores",
  mensaje: "Organiza tu día",
  tono: "Directo",
  estructura: "Tres láminas",
  cierre: "Agenda una demostración",
};
const direction = {
  idea_index: 0,
  title: ideas[0].title,
  pillar: "Productividad",
  goal: "Agendar citas",
  format: "carousel",
  brief,
};
const piece: Partial<Piece> = {
  brand_id: brand.id,
  format: "carousel",
  brief,
  title: "Guardias",
  script: "Guion anterior",
  design_assets: [
    { url: "https://privado.invalid/firmada", ratio: "4:5", label: "Portada" },
  ],
};
const copy = {
  copy_by_channel: {
    gbp: "Visítanos",
    facebook: "Agencias",
    instagram: "Bravat Agencia Total",
    tiktok: "Para tu agencia.",
  },
  hooks_ab: { a: "Una visita", b: "Dos llamadas" },
  cta: brand.approved_ctas[1],
  hashtags: ["#Ventas", "#México"],
};

async function test() {
  const key = randomUUID();
  let calls = 0;
  let output: unknown = { ideas };
  const failures: { status: number; message?: string; retryAfter?: string }[] =
    [];
  const attempts: RetryAttempt[] = [];
  const delays: number[] = [];
  const timeline: string[] = [];
  let clock = Date.UTC(2026, 11, 22);
  const now = Date.now;
  const timer = globalThis.setTimeout;
  const registerRetry = async (attempt: RetryAttempt) => {
    await Promise.resolve();
    attempts.push(attempt);
    timeline.push("registrado");
  };
  const reset = () => {
    assert.equal(failures.length, 0);
    attempts.length = 0;
    delays.length = 0;
    timeline.length = 0;
  };
  let interactionStatus = "completed";
  let interacted = 0;
  let expectedBrand = brand;
  let request:
    | {
        generationConfig: {
          responseMimeType: string;
          responseJsonSchema: { properties: Record<string, unknown> };
        };
        contents: { parts: { text: string }[] }[];
      }
    | undefined;
  let requested = "";
  const revision = {
    criterio: "Gancho claro",
    mejora: "Abrí con una pregunta breve.",
  };
  const visual = {
    composicion: "Ventana",
    enfoque: "Dar prioridad a la captura",
    adaptacion: "Usar el azul de la marca y su tipografía.",
  };
  const withReview = (schema: { properties: Record<string, unknown> }) => {
    assert.ok(schema.properties.revision);
    return typeof output === "object" && output !== null
      ? { revision, ...(schema.properties.visual ? { visual } : {}), ...output }
      : output;
  };
  const reference = {
    mimeType: "image/jpeg" as const,
    data: "cmVmZXJlbmNpYQ==",
    note: "Me gusta la escala de la foto.",
  };
  const original = globalThis.fetch;
  const env = { ...process.env };
  Date.now = () => clock;
  globalThis.setTimeout = ((fn: () => void, ms: number) => {
    delays.push(ms);
    timeline.push("espera");
    clock += ms;
    fn();
  }) as unknown as typeof setTimeout;
  globalThis.fetch = async (url, init) => {
    ++calls;
    clock += 1000;
    timeline.push("solicitud");
    requested = String(url);
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("x-goog-api-key"), key);
    assert.equal(init?.redirect, "error");
    const raw = String(init?.body);
    assert.ok(!raw.includes(key) && !raw.includes("privado.invalid"));
    const failure = failures.shift();
    if (failure) {
      if (!failure.status) throw Error("Falla de red " + key);
      return Response.json(
        { error: { message: failure.message, details: [{ secret: key }] } },
        {
          status: failure.status,
          headers: failure.retryAfter
            ? { "Retry-After": failure.retryAfter }
            : {},
        },
      );
    }
    if (
      requested ===
      "https://generativelanguage.googleapis.com/v1beta/interactions"
    ) {
      ++interacted;
      assert.equal(headers.get("Api-Revision"), "2026-05-20");
      const body = JSON.parse(raw);
      assert.equal(body.model, "gemini-4-hydrogen");
      assert.equal(body.store, false);
      assert.equal(body.response_format.type, "text");
      assert.equal(body.response_format.mime_type, "application/json");
      assert.equal(body.response_format.schema.type, "object");
      assert.equal(body.response_format.schema.additionalProperties, false);
      assert.equal(body.generation_config.thinking_level, "low");
      assert.equal(body.generation_config.max_output_tokens, 4096);
      assert.equal(body.contents, undefined);
      assert.equal(body.tools, undefined);
      if (Array.isArray(body.input)) {
        assert.equal(
          JSON.parse(body.input[0].text).guia,
          expectedBrand.brand_md,
        );
        assert.deepEqual(body.input[1], {
          type: "image",
          mime_type: "image/jpeg",
          data: reference.data,
        });
      } else assert.equal(JSON.parse(body.input).guia, expectedBrand.brand_md);
      assert.match(
        body.system_instruction,
        expectedBrand.slug === "bravat"
          ? /única fuente permitida para precios/
          : /captación de propietarios/,
      );
      const text = JSON.stringify(withReview(body.response_format.schema));
      return Response.json({
        model: body.model,
        status: interactionStatus,
        steps: [
          {
            type: "model_output",
            content: [{ type: "text", text: "Paso anterior" }],
          },
          { type: "thought", summary: "Ignorar" },
          {
            type: "model_output",
            content: [
              { type: "text", text: text.slice(0, 7) },
              { type: "thought", text: "Ignorar" },
              { type: "text", text: text.slice(7) },
            ],
          },
        ],
        usage: {
          total_input_tokens: 1000,
          total_output_tokens: 500,
          total_thought_tokens: 100,
          total_tokens: 1600,
        },
      });
    }
    assert.match(
      requested,
      /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-[a-z0-9.-]+:generateContent$/,
    );
    assert.equal(headers.get("Api-Revision"), null);
    request = JSON.parse(raw);
    assert.equal(
      request?.generationConfig.responseMimeType,
      "application/json",
    );
    return Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { thought: true, text: "Ignorar razonamiento interno" },
              {
                text:
                  typeof output === "string"
                    ? output
                    : JSON.stringify(
                        withReview(
                          request!.generationConfig.responseJsonSchema,
                        ),
                      ),
              },
            ],
          },
        },
      ],
      modelVersion: "gemini-3.5-flash-lite",
      usageMetadata: {
        promptTokenCount: 1000,
        candidatesTokenCount: 500,
        thoughtsTokenCount: 100,
      },
    });
  };
  try {
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODEL;
    delete process.env.GEMINI_API_KEY;
    await assert.rejects(
      generateStage(agent("researcher"), brand, { date }),
      /Configura Gemini/,
    );
    process.env.GEMINI_API_KEY = key;
    await assert.rejects(
      generateStage(agent("smm"), brand, { date }),
      /publicación/,
    );
    await assert.rejects(
      generateStage(agent("creator"), corca, { date, piece }),
      /otra marca/,
    );
    await assert.rejects(
      generateStage({ ...agent("copy"), is_active: false }, brand, { date }),
      /Activa/,
    );
    assert.equal(calls, 0);
    const result = await generateStage(
      { ...agent("researcher"), model_name: "gemini-2.5-flash" },
      brand,
      { date },
    );
    assert.deepEqual(result.output, { ideas });
    assert.deepEqual(result.revision, revision);
    assert.match(requested, /gemini-3\.5-flash-lite:/);
    assert.equal(result.model, "gemini-3.5-flash-lite");
    assert.equal(result.tokens_input, 1000);
    assert.equal(result.tokens_output, 600);
    assert.equal(result.cost_usd, 0.0018);
    assert.ok(request?.generationConfig.responseJsonSchema.properties.ideas);
    assert.equal(
      JSON.parse(request.contents[0].parts[0].text).guia,
      brand.brand_md,
    );
    process.env.GEMINI_MODEL = "  gemini-3.1-flash-lite ";
    for (const model_name of [
      "",
      "gemini-2.5-flash",
      "gemini-3.5-flash-lite",
    ]) {
      assert.equal(
        modelFor({ ...agent("creator"), model_name }),
        "gemini-3.1-flash-lite",
      );
    }
    assert.equal(
      modelFor({ ...agent("creator"), model_name: "gemini-3.6-flash" }),
      "gemini-3.6-flash",
    );
    assert.throws(
      () => modelFor({ ...agent("creator"), model_name: "gemini-x?clave=1" }),
      ApiError,
    );
    process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
    output = direction;
    await generateStage(
      { ...agent("director"), model_name: "gemini-2.5-flash" },
      brand,
      { date, ideas },
    );
    assert.match(requested, /gemini-3\.5-flash-lite:/);
    await generateStage(
      { ...agent("director"), model_name: "gemini-3.6-flash" },
      brand,
      { date, ideas },
    );
    assert.match(requested, /gemini-3\.6-flash:/);
    const directed = await generateStage(agent("director"), brand, {
      date,
      ideas,
      references: [reference],
    });
    assert.deepEqual(directed.visual, visual);
    assert.deepEqual(request.contents[0].parts[1], {
      inlineData: { mimeType: "image/jpeg", data: reference.data },
    });
    assert.equal(
      JSON.parse(request.contents[0].parts[0].text).referencias_visuales[0]
        .nota,
      reference.note,
    );
    assert.ok(!JSON.stringify(directed).includes(reference.data));
    output = { ...direction, revision: { criterio: "", mejora: "" } };
    await assert.rejects(
      generateStage(agent("director"), brand, { date, ideas }),
      GeminiOutputError,
    );
    output = { ...direction, idea_index: ideas.length };
    await assert.rejects(
      generateStage(agent("director"), brand, { date, ideas }),
      GeminiOutputError,
    );
    output = { ...direction, format: "text_post" };
    await assert.rejects(
      generateStage(agent("director"), brand, { date, piece }),
      GeminiOutputError,
    );
    const note = "Haz el cierre más claro.";
    for (const task of ["creator", "designer", "video"] as const) {
      output =
        task === "designer"
          ? { design_notes: "Usa azul" }
          : { script: "Nuevo guion" };
      assert.deepEqual(
        (await generateStage(agent(task), brand, { date, piece, note })).output,
        output,
      );
      assert.equal(
        JSON.parse(request.contents[0].parts[0].text)
          .correccion_del_director_creativo,
        note,
      );
    }
    output = copy;
    const revised = await generateStage(agent("copy"), brand, { date, piece });
    assert.deepEqual(revised.output.copy_by_channel, {
      ...copy.copy_by_channel,
      facebook: "Inmobiliarias",
      tiktok: "Para tu inmobiliaria.",
    });
    output = { ...copy, copy_by_channel: { facebook: "Una idea" } };
    await assert.rejects(
      generateStage(agent("copy"), brand, { date, piece }),
      GeminiOutputError,
    );
    await generateStage(agent("copy"), brand, {
      date,
      piece: { ...piece, channels: ["facebook"] },
    });
    output = { ...copy, hooks_ab: { a: "Pregunta", b: "¡Pregunta!" } };
    await assert.rejects(
      generateStage(agent("copy"), brand, { date, piece }),
      /repiten/,
    );
    output = { ...copy, status: "approved" };
    await assert.rejects(
      generateStage(agent("copy"), brand, { date, piece }),
      GeminiOutputError,
    );
    output = { script: "Ventas garantizadas" };
    await assert.rejects(
      generateStage(agent("creator"), brand, { date, piece }),
      (error: unknown) =>
        error instanceof GeminiOutputError && error.usage.tokens_output === 600,
    );
    output = "JSON incompleto";
    await assert.rejects(
      generateStage(agent("creator"), brand, { date, piece }),
      GeminiOutputError,
    );
    process.env.GEMINI_MODEL = "gemini-4-hydrogen";
    output = { script: "El capital y el paseo de un asesor de APIT." };
    const hydrogen = await generateStage(agent("creator"), brand, {
      date,
      piece,
    });
    assert.equal(interacted, 1);
    assert.deepEqual(hydrogen.output, output);
    assert.equal(hydrogen.model, "gemini-4-hydrogen");
    assert.equal(hydrogen.tokens_input, 1000);
    assert.equal(hydrogen.tokens_output, 600);
    assert.equal(hydrogen.cost_usd, 0.006);
    interactionStatus = "incomplete";
    await assert.rejects(
      generateStage(agent("creator"), brand, { date, piece }),
      (error: unknown) =>
        error instanceof GeminiOutputError && error.usage.cost_usd === 0.006,
    );
    interactionStatus = "completed";
    output = copy;
    const branded = await generateStage(agent("copy"), brand, { date, piece });
    assert.equal(
      (branded.output.copy_by_channel as Record<string, string>).instagram,
      "Bravat Agencia Total",
    );
    output = { ...copy, hooks_ab: { a: "Prueba 30 días gratis", b: "Hoy" } };
    await assert.rejects(
      generateStage(agent("copy"), brand, { date, piece }),
      GeminiOutputError,
    );
    output = {
      ...direction,
      brief: { ...brief, mensaje: "Solo $87521 MXN al mes" },
    };
    await assert.rejects(
      generateStage(agent("director"), brand, { date, ideas }),
      (error: unknown) =>
        error instanceof GeminiOutputError && /precio/.test(error.message),
    );
    expectedBrand = corca;
    for (const script of [
      "Bravat Agencia Total",
      "Casa en venta con 2 recámaras",
      "Inversión por $870,000 MXN",
    ]) {
      output = { script };
      await assert.rejects(
        generateStage(agent("creator"), corca, {
          date,
          piece: { ...piece, brand_id: corca.id },
        }),
        GeminiOutputError,
      );
    }
    output = { script: "Qué revisar antes de poner tu propiedad en venta." };
    assert.deepEqual(
      (await generateStage(agent("creator"), corca, { date })).output,
      output,
    );
    assert.equal(interacted, 9);
    output = { design_notes: "Usa contraste y conserva el logo." };
    const designed = await generateStage(agent("designer"), corca, {
      date,
      references: [reference],
    });
    assert.deepEqual(designed.visual, visual);
    output = { script: "Qué revisar antes de poner tu propiedad en venta." };
    const hydrogenName = "gemini-4-hydrogen";
    const flashName = "gemini-3.5-flash-lite";
    const generate = (deadline?: number) =>
      generateStage(agent("creator"), corca, { date }, registerRetry, deadline);
    const rejectHttp = async (
      status: number,
      message: string,
      deadline?: number,
      model = hydrogenName,
    ) =>
      assert.rejects(
        generate(deadline),
        (error: unknown) =>
          error instanceof GeminiError &&
          error.model === model &&
          error.duration_ms === 1000 &&
          error.message === "HTTP " + status + ": " + message &&
          !error.message.includes(key),
      );
    const quota = { status: 429, message: "Resource exhausted, please retry." };
    const busy = { status: 503, message: "The model is overloaded." };
    // La misma solicitud inicial y tres reintentos sin respaldo implícito.
    reset();
    failures.push(quota, quota, quota, quota);
    await rejectHttp(429, quota.message);
    assert.deepEqual(delays, [8000, 16000, 32000]);
    assert.equal(attempts.length, 3);
    for (const attempt of attempts) {
      assert.deepEqual(attempt, {
        model: hydrogenName,
        nextModel: hydrogenName,
        duration_ms: 1000,
        error_message: "HTTP 429: " + quota.message,
      });
    }
    assert.deepEqual(timeline, [
      "solicitud",
      ...Array(3).fill(["registrado", "espera", "solicitud"]).flat(),
    ]);

    reset();
    process.env.GEMINI_FALLBACK_MODEL = flashName;
    failures.push(
      { ...busy, retryAfter: "13" },
      { ...busy, retryAfter: new Date(clock + 36000).toUTCString() },
      { ...busy, retryAfter: "1" },
      busy,
    );
    await rejectHttp(503, busy.message);
    assert.deepEqual(delays, [13000, 21000, 32000]);
    assert.equal(attempts.length, 3);
    assert.ok(
      attempts.every(
        (a) => a.model === hydrogenName && a.nextModel === hydrogenName,
      ),
    );

    reset();
    failures.push({ ...busy, retryAfter: "sin fecha" }, quota);
    const recovered = await generate();
    assert.equal(recovered.model, hydrogenName);
    assert.equal(recovered.duration_ms, 1000);
    assert.equal(recovered.fallbackStatus, undefined);
    assert.deepEqual(delays, [8000, 16000]);

    reset();
    failures.push(quota, quota, busy, quota);
    const beforeBackup = calls;
    const backup = await generate();
    assert.equal(backup.model, flashName);
    assert.match(requested, /gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(
      JSON.parse(request.contents[0].parts[0].text).guia,
      corca.brand_md,
    );
    assert.equal(backup.fallbackStatus, 429);
    assert.equal(backup.duration_ms, 1000);
    assert.deepEqual(delays, [8000, 16000, 32000, 4500]);
    assert.equal(attempts.at(-1)?.nextModel, flashName);
    assert.equal(calls - beforeBackup, 5);
    assert.deepEqual(backup.output, output);

    reset();
    failures.push(quota, quota, quota, { ...quota, retryAfter: "9" }, busy);
    await rejectHttp(503, busy.message, undefined, flashName);
    assert.deepEqual(delays, [8000, 16000, 32000, 9000]);
    assert.equal(attempts.length, 4);

    reset();
    process.env.GEMINI_FALLBACK_MODEL = hydrogenName;
    failures.push(quota, quota, quota, quota);
    await rejectHttp(429, quota.message);
    assert.deepEqual(delays, [8000, 16000, 32000]);
    assert.equal(attempts.length, 3);

    reset();
    failures.push(busy);
    await rejectHttp(503, busy.message, clock + 13999);
    assert.deepEqual(timeline, ["solicitud"]);
    reset();
    failures.push({ ...quota, retryAfter: "90" });
    await rejectHttp(429, quota.message, clock + 40000);
    assert.deepEqual(timeline, ["solicitud"]);
    reset();
    failures.push(busy);
    await assert.rejects(
      generateStage(
        agent("creator"),
        corca,
        { date },
        async (attempt) => {
          await registerRetry(attempt);
          clock += 2000;
        },
        clock + 15000,
      ),
      (error: unknown) =>
        error instanceof GeminiError &&
        error.status === 504 &&
        error.duration_ms === 0,
    );
    assert.deepEqual(timeline, ["solicitud", "registrado"]);
    reset();
    await assert.rejects(
      generate(clock - 100),
      (error: unknown) =>
        error instanceof GeminiError &&
        error.status === 504 &&
        error.duration_ms === 0,
    );
    assert.deepEqual(timeline, []);

    for (const status of [400, 401, 403, 404, 500, 502, 504]) {
      reset();
      const message =
        "Google detail " + status + ".\nPlease check your request.";
      failures.push({ status, message });
      await rejectHttp(status, message);
      assert.deepEqual(timeline, ["solicitud"]);
    }

    reset();
    failures.push({ status: 0 });
    await assert.rejects(
      generate(),
      (error: unknown) =>
        error instanceof GeminiError &&
        error.duration_ms === 1000 &&
        !error.message.includes(key),
    );
    assert.deepEqual(timeline, ["solicitud"]);

    reset();
    const sensitive =
      "Secret " +
      key +
      " Bearer private-token https://example.invalid/?key=another-secret&ok=yes.";
    const expected =
      "Secret [oculto] Bearer [oculto] https://example.invalid/?key=[oculto]&ok=yes.";
    failures.push(
      { ...quota, message: sensitive },
      { status: 403, message: sensitive },
    );
    await rejectHttp(403, expected);
    assert.equal(attempts[0].error_message, "HTTP 429: " + expected);
    assert.deepEqual(delays, [8000]);

    reset();
    process.env.GEMINI_FALLBACK_MODEL = "gemini-forbidden?key=secret";
    await assert.rejects(generate(), /modelo de respaldo/);
    assert.deepEqual(timeline, []);
    console.log(
      "✓ Gemini simulado. Modelos, seis agentes, cuatro canales, correcciones, guías, costos, reintentos, plazos, respaldo y mensajes sin credenciales.",
    );
  } finally {
    globalThis.fetch = original;
    globalThis.setTimeout = timer;
    Date.now = now;
    for (const name of [
      "GEMINI_API_KEY",
      "GEMINI_MODEL",
      "GEMINI_FALLBACK_MODEL",
    ]) {
      if (env[name] === undefined) delete process.env[name];
      else process.env[name] = env[name];
    }
  }
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
