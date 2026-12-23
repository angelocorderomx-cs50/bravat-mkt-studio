import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { explore } from "../src/lib/server/explore";
import { roles } from "../src/lib/studio";
import { ApiError } from "../src/lib/server/http";
import type { AgentKey } from "../src/lib/types";

async function test() {
  const original = globalThis.fetch,
    timer = globalThis.setTimeout,
    env = { ...process.env };
  const brand = randomUUID(),
    account = randomUUID(),
    key = randomUUID();
  const query = "Iluminación teatral en desfiles internacionales";
  const answer = "Iluminación escénica. Consulta de ejemplo.";
  const source = "https://example.invalid/proyecto";
  const suggestions =
    '<a href="https://www.google.com/search?q=example">Explorar</a>';
  let role = "admin",
    active = true,
    running = false,
    recent = false,
    noMetadata = false,
    providerError = 0,
    requests = 0;
  let agent: AgentKey = "designer",
    behance = false;
  const logs: Record<string, unknown>[] = [];
  const wire: string[] = [];
  const waits: number[] = [];
  const id = randomUUID();
  const input = (patch = {}) =>
    new Request("https://example.invalid/api/studio?explore=1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        brand_id: brand,
        agent_key: agent,
        behance,
        ...patch,
      }),
    });
  const reject = (status: number, patch = {}) =>
    assert.rejects(
      explore(input(patch), account),
      (e: unknown) =>
        e instanceof ApiError &&
        e.status === status &&
        ![query, key, source].some((s) => e.message.includes(s)),
    );
  try {
    Object.assign(process.env, {
      NEXT_PUBLIC_SUPABASE_URL: "https://studio.invalid",
      SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
      GEMINI_API_KEY: key,
      GEMINI_MODEL: "gemini-3.5-flash-lite",
    });
    delete process.env.GEMINI_FALLBACK_MODEL;
    globalThis.setTimeout = ((fn: () => void, ms: number) => {
      waits.push(ms);
      fn();
    }) as unknown as typeof setTimeout;
    globalThis.fetch = async (url, init) => {
      const u = new URL(String(url));
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (u.host === "studio.invalid") {
        if (u.pathname.endsWith("/studio_members")) {
          assert.equal(u.searchParams.get("user_id"), "eq." + account);
          return Response.json({ role });
        }
        if (u.pathname.endsWith("/agents")) {
          assert.equal(u.searchParams.get("key"), "eq." + agent);
          return Response.json({ key: agent, model_name: "", is_active: true });
        }
        if (u.pathname.endsWith("/brands")) {
          assert.equal(u.searchParams.get("id"), "eq." + brand);
          return Response.json({ id: brand, name: "Marca privada", active });
        }
        assert.ok(u.pathname.endsWith("/agent_runs"));
        if (init?.method === "GET")
          return Response.json(recent ? [{ id }] : []);
        if (init?.method === "POST" && running)
          return Response.json(
            { code: "23505", message: "Conflicto" },
            { status: 409 },
          );
        if (u.searchParams.has("created_at")) return Response.json([]);
        logs.push(body);
        return Response.json({ id });
      }
      if (u.host === "api.gdeltproject.org") {
        assert.equal(u.searchParams.get("query"), "ballet");
        return Response.json({
          articles: [{ url: "https://www.npr.org/arts/" }],
        });
      }
      assert.equal(u.host, "generativelanguage.googleapis.com");
      if (body.generationConfig?.responseMimeType === "application/json") {
        assert.ok(body.contents[0].parts[0].text.includes(query));
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      queries: ["ballet"],
                      urls: ["https://www.moma.org/"],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }
      if (body.tools?.[0]?.url_context) {
        assert.ok(body.contents[0].parts[0].text.includes("behance.net"));
        assert.ok(body.contents[0].parts[0].text.includes("npr.org"));
        return Response.json({
          candidates: [
            {
              content: { parts: [{ text: answer }] },
              urlContextMetadata: {
                urlMetadata: [
                  {
                    retrievedUrl: "https://www.moma.org/",
                    urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS",
                  },
                ],
              },
            },
          ],
        });
      }
      requests++;
      wire.push(JSON.stringify(body));
      assert.equal(new Headers(init?.headers).get("x-goog-api-key"), key);
      assert.equal(init?.cache, "no-store");
      assert.equal(init?.redirect, "error");
      if (providerError) {
        const status = providerError;
        providerError = 0;
        return Response.json(
          { error: { message: query + source + key } },
          { status },
        );
      }
      const interaction = process.env.GEMINI_MODEL === "gemini-4-hydrogen";
      if (interaction) {
        assert.equal(u.pathname, "/v1beta/interactions");
        assert.equal(body.store, false);
        assert.deepEqual(body.tools, [{ type: "google_search" }]);
      } else {
        assert.match(u.pathname, /:generateContent$/);
        assert.deepEqual(body.tools, [{ google_search: {} }]);
      }
      const json = JSON.parse(
        interaction ? body.input : body.contents[0].parts[0].text,
      );
      assert.deepEqual(json, { consulta: query });
      const sys = interaction
        ? body.system_instruction
        : body.systemInstruction.parts[0].text;
      assert.match(sys, /web abierta/);
      assert.equal(sys.includes("Behance"), behance);
      assert.doesNotMatch(sys, /site:|inmobiliari/iu);
      if (interaction)
        return Response.json({
          model: body.model,
          status: "completed",
          steps: [
            { type: "google_search_call", arguments: { queries: [query] } },
            {
              type: "google_search_result",
              result: [{ search_suggestions: suggestions }],
            },
            {
              type: "model_output",
              content: [
                {
                  type: "text",
                  text: answer,
                  annotations: [
                    { type: "url_citation", url: source, title: "Cartel" },
                  ],
                },
              ],
            },
          ],
          usage: { total_input_tokens: 1000, total_output_tokens: 500 },
        });
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: answer }] },
            ...(noMetadata
              ? {}
              : {
                  groundingMetadata: {
                    groundingChunks: [
                      { web: { uri: source, title: "Cartel" } },
                      { web: { uri: "javascript:invalid" } },
                      {
                        web: {
                          uri: "https://someone:example@example.invalid/",
                        },
                      },
                    ],
                    searchEntryPoint: { renderedContent: suggestions },
                  },
                }),
          },
        ],
        usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 500 },
      });
    };
    await reject(400, { query: " " });
    await reject(400, { query: key });
    await reject(400, { query: "api_key=example" });
    await reject(400, { agent_key: "all" });
    await reject(400, { query: "a".repeat(751) });
    role = "other";
    await reject(403);
    role = "supervisor";
    active = false;
    await reject(404);
    active = true;
    recent = true;
    await reject(429);
    recent = false;
    running = true;
    await reject(409);
    running = false;
    assert.equal(requests, 0);
    const result = {
      answer,
      sources: [{ url: source, title: "Cartel" }],
      suggestions: [suggestions],
    };
    for (agent of Object.keys(roles) as AgentKey[]) {
      assert.deepEqual(await explore(input(), account), result);
      assert.equal(logs.at(-2)?.agent_key, agent);
      assert.equal(logs.at(-2)?.output_stage, "web_search");
      assert.equal(logs.at(-1)?.status, "succeeded");
      assert.equal(logs.at(-1)?.tokens_input, 1000);
      assert.equal(logs.at(-1)?.cost_usd, 0.00155);
    }
    assert.equal(new Set(wire).size, 7);
    role = "admin";
    behance = true;
    process.env.GEMINI_MODEL = "gemini-4-hydrogen";
    providerError = 429;
    assert.deepEqual(await explore(input(), account), result);
    assert.equal(logs.at(-2)?.status, "failed");
    assert.equal(logs.at(-1)?.status, "succeeded");
    assert.equal(logs.at(-1)?.cost_usd, 0.00525);
    assert.ok(waits.includes(8000));
    process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
    noMetadata = true;
    await reject(422);
    assert.equal(logs.at(-1)?.status, "failed");
    assert.equal(logs.at(-1)?.tokens_input, 1000);
    providerError = 403;
    await reject(502);
    assert.equal(logs.at(-1)?.status, "failed");
    const openView = await explore(input({ engine: "open" }), account);
    assert.equal(openView.answer, answer);
    assert.deepEqual(openView.sources, [
      { url: "https://www.moma.org/", title: "moma.org" },
    ]);
    assert.deepEqual(openView.suggestions, []);
    assert.ok(!JSON.stringify(logs).includes("moma.org"));
    assert.equal(logs.at(-1)?.status, "succeeded");
    for (const term of [
      key,
      query,
      source,
      answer,
      "Cartel",
      "https://www.google.com",
      "google_search_result",
    ]) {
      assert.ok(!JSON.stringify(logs).includes(term));
    }
    for (const term of [brand, account, key, "Marca privada"]) {
      assert.ok(!wire.some((payload) => payload.includes(term)));
    }
    console.log(
      "✓ Búsqueda abierta en los siete agentes. Ambos formatos de Gemini, fuentes HTTPS, sugerencias, privacidad, límites, reintentos y costos.",
    );
  } finally {
    globalThis.fetch = original;
    globalThis.setTimeout = timer;
    for (const field of [
      "NEXT_PUBLIC_SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "GEMINI_API_KEY",
      "GEMINI_MODEL",
      "GEMINI_FALLBACK_MODEL",
    ]) {
      if (env[field] === undefined) delete process.env[field];
      else process.env[field] = env[field];
    }
  }
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
