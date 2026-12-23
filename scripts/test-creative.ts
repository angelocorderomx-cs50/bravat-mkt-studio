import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makeSeed } from "../src/data/seed";
import { serviceDatabase } from "../src/lib/server/session";
import {
  creativePlan,
  proposalStyles,
  currentStyle,
} from "../src/lib/creative";
import { publicPage } from "../src/lib/publicPage";
import {
  parseExploration,
  publicSources,
  retrievedSources,
  sourceBrief,
  webResearch,
} from "../src/lib/server/webResearch";

const example = "https://www.moma.org/collection/";
const gallery = "https://www.behance.net/gallery/12345/Print";
const news = "https://www.theguardian.com/music";
const missed = "https://www.nasa.gov/";
const plan = {
  queries: ["kinetic sculpture", "opera"],
  urls: [example, missed],
};
assert.deepEqual(
  parseExploration(
    JSON.stringify({
      ...plan,
      queries: [...plan.queries, "site:example.net", "opera"],
    }),
  ),
  plan,
);
assert.deepEqual(parseExploration("incompleto"), { queries: [], urls: [] });
const mix = publicSources(plan, [news], [gallery, gallery]);
assert.equal(mix.length, 5);
assert.ok([example, news, gallery, missed].every((u) => mix.includes(u)));
assert.equal(
  publicSources(
    plan,
    [news],
    Array.from({ length: 30 }, (_, i) => gallery + i),
  ).length,
  20,
);
for (const item of [
  "http://unsafe.com/",
  "https://127.1",
  "https://[::1]",
  "https://localhost",
  "https://metadata.google.internal",
  "https://name:pw@cnn.com",
  "javascript:alert()",
  "https://cnn.com/?token=private",
  "https://0x7f000001/",
  "https://x.co/%ff",
]) {
  assert.equal(publicPage(item), null);
}
assert.equal(publicPage(example + "?utm_source=ref#title"), example);
const confirmed = (u: string) => ({
  retrievedUrl: u,
  urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS",
});
const meta = {
  urlMetadata: [
    confirmed(example),
    confirmed(example),
    confirmed(news),
    confirmed("https://not-requested.org/"),
    { retrievedUrl: missed, urlRetrievalStatus: "URL_RETRIEVAL_STATUS_ERROR" },
  ],
};
const result = {
  candidates: [
    { urlContextMetadata: meta, content: { parts: [{ text: gallery }] } },
  ],
};
assert.deepEqual(
  new Set(retrievedSources(result, mix)),
  new Set([news, example]),
);
assert.deepEqual(
  retrievedSources(
    {
      steps: [
        {
          type: "url_context_result",
          result: [
            {
              retrieved_url: gallery,
              url_retrieval_status: "URL_RETRIEVAL_STATUS_SUCCESS",
            },
          ],
        },
      ],
    },
    mix,
  ),
  [gallery],
);
assert.deepEqual(
  retrievedSources(
    { candidates: [{ content: { parts: [{ text: news }] } }] },
    mix,
  ),
  [],
);
const history = ["Manifiesto", "Foco", "Ventana", "Díptico", "Libre"].map(
  (x) => ({ id: randomUUID(), brief: { Composición: x }, title: "Idea " + x }),
);
for (let i = 0; i < 100; i++) {
  const item = history[i % 5];
  const recent = creativePlan(history, item, randomUUID());
  assert.ok(!recent.options.compositions.includes(currentStyle(item)));
  assert.ok(
    recent.options.compositions.every((x) => !recent.history.includes(x)),
  );
  assert.ok(recent.options.avoid.length > 0);
  assert.ok(!proposalStyles(item).includes(currentStyle(item)));
}
assert.ok(
  !creativePlan([{}], undefined, randomUUID()).options.compositions.includes(
    "Editorial",
  ),
);
async function test() {
  const original = globalThis.fetch,
    timer = globalThis.setTimeout,
    env = { ...process.env };
  const logs: Record<string, unknown>[] = [],
    pauses: number[] = [],
    requests: string[] = [];
  const { brands, agents } = makeSeed();
  const key = randomUUID();
  let noSources = false,
    withHeadlines = false;
  try {
    Object.assign(process.env, {
      NEXT_PUBLIC_SUPABASE_URL: "https://studio.invalid",
      SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
      GEMINI_API_KEY: key,
      GEMINI_MODEL: "gemini-3.5-flash-lite",
    });
    delete process.env.GEMINI_FALLBACK_MODEL;
    globalThis.setTimeout = ((fn: () => void, ms: number) => {
      pauses.push(ms);
      fn();
    }) as unknown as typeof setTimeout;
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (url.hostname === "studio.invalid") {
        if (url.pathname.endsWith("visual_references"))
          return Response.json([
            {
              id: randomUUID(),
              brand_id: brands[0].id,
              project_url: gallery,
              note: "Nota privada",
            },
          ]);
        logs.push(body);
        return Response.json({});
      }
      if (url.hostname === "api.gdeltproject.org") {
        requests.push(url.href);
        return Response.json({
          articles: [
            { url: news, title: withHeadlines ? "Ballet and theater" : "" },
            { url: "http://localhost/" },
            { url: news },
          ],
        });
      }
      assert.equal(url.hostname, "generativelanguage.googleapis.com");
      assert.equal(new Headers(init?.headers).get("x-goog-api-key"), key);
      const reading = !!body.tools;
      if (!reading)
        assert.deepEqual(body.generationConfig.responseJsonSchema.required, [
          "queries",
          "urls",
        ]);
      requests.push(JSON.stringify(body));
      return Response.json({
        candidates: [
          {
            ...(reading && !noSources ? { urlContextMetadata: meta } : {}),
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: reading
                    ? "Ritmo de una obra en movimiento."
                    : JSON.stringify(plan),
                },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 16 },
      });
    };
    const options = {
      db: serviceDatabase(),
      brand: brands[0],
      agent: agents[0],
      user: null,
      date: "2026-12-22",
      deadline: Date.now() + 120000,
    };
    const output = await webResearch(options);
    assert.equal(requests.length, 3);
    assert.doesNotMatch(
      requests.join(" "),
      /Inmobiliaria|Bravat|Corca|Nota privada|SaaS|real estate|site:/i,
    );
    assert.ok(requests[1].includes("gdeltproject.org"));
    assert.ok(
      requests[2].includes("url_context") &&
        requests[2].includes(gallery) &&
        requests[2].includes(news),
    );
    assert.deepEqual(new Set(output.sources), new Set([example, news]));
    assert.match(output.findings, /Ritmo/);
    assert.doesNotMatch(output.findings, /Nota privada/);
    assert.equal(output.notRead.length, 3);
    assert.deepEqual(pauses, [4500]);
    assert.equal(logs.length, 2);
    assert.ok(
      logs.every((r) => r.status === "succeeded" && r.tokens_input === 8),
    );
    const receipt = JSON.parse(sourceBrief(output)["Fuentes consultadas"]);
    assert.deepEqual(receipt.sources, output.sources);
    noSources = true;
    const failed = await webResearch(options);
    assert.deepEqual(failed.sources, []);
    assert.equal(failed.findings, "");
    const retained = JSON.parse(
      sourceBrief(failed, sourceBrief(output))["Fuentes consultadas"],
    );
    assert.deepEqual(retained.sources, output.sources);
    assert.equal(retained.missedAt, failed.searchedAt);
    assert.equal(logs.at(-1)?.status, "failed");
    withHeadlines = true;
    const headlines = await webResearch(options);
    assert.ok(headlines.findings.startsWith("Solo titulares"));
    assert.deepEqual(headlines.sources, [news]);
    assert.ok(!JSON.stringify(logs).includes(key));
    console.log(
      "Exploración sin sector, referencias entre disciplinas, recuperación confirmada, composición y privacidad verificadas.",
    );
  } finally {
    globalThis.fetch = original;
    globalThis.setTimeout = timer;
    process.env = env;
  }
}
void test();
