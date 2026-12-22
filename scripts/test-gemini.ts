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
    assert.match(
      requested,
      /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-[a-z0-9.-]+:generateContent$/,
    );
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), key);
    assert.equal(init?.redirect, "error");
    const raw = String(init?.body);
    assert.ok(!raw.includes(key) && !raw.includes("privado.invalid"));
    request = JSON.parse(raw);
    assert.equal(
      request?.generationConfig.responseMimeType,
      "application/json",
    );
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
    console.log(
      "✓ Gemini simulado. Seis agentes, cuatro canales, correcciones, marcas, restricciones, cuota y costos.",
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
