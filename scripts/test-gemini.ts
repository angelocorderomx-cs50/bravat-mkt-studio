import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makeSeed } from "../src/data/seed";
import {
  generateStage,
  GeminiOutputError,
  type Idea,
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
  let calls = 0,
    status = 200;
  let output: unknown = { ideas };
  let httpStatus = 200;
  let pendingFlashFailures = 0;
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
  const original = globalThis.fetch;
  const env = { ...process.env };
  globalThis.fetch = async (url, init) => {
    ++calls;
    requested = String(url);
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("x-goog-api-key"), key);
    assert.equal(init?.redirect, "error");
    const raw = String(init?.body);
    assert.ok(!raw.includes(key) && !raw.includes("privado.invalid"));
    if (
      requested ===
      "https://generativelanguage.googleapis.com/v1beta/interactions"
    ) {
      ++interacted;
      assert.equal(headers.get("Api-Revision"), "2026-05-20");
      const body = JSON.parse(raw);
      if (httpStatus !== 200 && body.model === "gemini-4-hydrogen")
        return new Response(null, { status: httpStatus });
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
      assert.equal(JSON.parse(body.input).guia, expectedBrand.brand_md);
      assert.match(
        body.system_instruction,
        expectedBrand.slug === "bravat"
          ? /única fuente permitida para precios/
          : /captación de propietarios/,
      );
      const text = JSON.stringify(output);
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
    if (pendingFlashFailures > 0) {
      pendingFlashFailures--;
      return new Response(null, { status: 503 });
    }
    if (status !== 200) return Response.json({ error: key }, { status });
    return Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { thought: true, text: "Ignorar razonamiento interno" },
              {
                text:
                  typeof output === "string" ? output : JSON.stringify(output),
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
    assert.match(requested, /gemini-2\.5-flash:/);
    assert.equal(result.model, "gemini-3.5-flash-lite");
    assert.equal(result.tokens_input, 1000);
    assert.equal(result.tokens_output, 600);
    assert.equal(result.cost_usd, 0.0018);
    assert.ok(request?.generationConfig.responseJsonSchema.properties.ideas);
    assert.equal(
      JSON.parse(request.contents[0].parts[0].text).guia,
      brand.brand_md,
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
          .correccion_de_la_supervisora,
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
    status = 429;
    await assert.rejects(
      generateStage(agent("creator"), brand, { date, piece }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 429 &&
        !error.message.includes(key),
    );
    status = 200;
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
    httpStatus = 429;
    await assert.rejects(
      generateStage(agent("creator"), corca, { date }),
      /cuota/,
    );
    assert.equal(interacted, 10);
    httpStatus = 503;
    pendingFlashFailures = 1;
    const beforeBackup = calls;
    const backup = await generateStage(agent("creator"), corca, { date });
    assert.equal(backup.model, "gemini-3.5-flash-lite");
    assert.match(requested, /gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(
      JSON.parse(request.contents[0].parts[0].text).guia,
      corca.brand_md,
    );
    assert.equal(backup.fallbackStatus, 503);
    assert.equal(calls - beforeBackup, 3);
    assert.deepEqual(backup.output, output);
    assert.equal(interacted, 11);
    console.log(
      "✓ Gemini simulado. Interactions de Hydrogen, modelos anteriores, seis agentes, cuatro canales, correcciones, marcas, restricciones, cuota y costos.",
    );
  } finally {
    globalThis.fetch = original;
    for (const name of ["GEMINI_API_KEY", "GEMINI_MODEL"]) {
      if (env[name] === undefined) delete process.env[name];
      else process.env[name] = env[name];
    }
  }
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
