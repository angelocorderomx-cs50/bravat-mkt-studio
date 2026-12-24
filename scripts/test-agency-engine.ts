import assert from "node:assert/strict";
import sharp from "sharp";
import { makeSeed } from "../src/data/seed";
import {
  extractGroundingMetadata,
  htmlToCleanMarkdown,
  scrapeUrl,
  searchMarketTrends,
  webToolDeclarations,
} from "../src/lib/agents/tools/webTools";
import {
  defaultDesignTokens,
  runArtDirector,
} from "../src/lib/agents/artDirector";
import {
  contrastRatio,
  dimensionsForFormat,
  renderHtmlTailwindLayout,
} from "../src/lib/agents/layoutCoder";
import { renderArtworkToPng } from "../src/lib/server/renderPng";
import {
  evaluateWithCritic,
  runWithCriticLoop,
} from "../src/lib/agents/criticAgent";
import type { ArtDirectorSpec } from "../src/lib/types";

const { brands } = makeSeed();
const bravat = brands[0];
const sampleUrl = "https://example.org/datos";

async function testWebTools() {
  const decls = webToolDeclarations();
  assert.deepEqual(
    decls.map((d) => d.name),
    ["scrape_url", "search_market_trends"],
  );

  // Extracción de groundingMetadata en formato clásico de Gemini
  const classicRaw = {
    candidates: [
      {
        groundingMetadata: {
          webSearchQueries: ["diseño editorial SaaS 2026"],
          groundingChunks: [
            { web: { uri: sampleUrl, title: "Trend 1" } },
          ],
        },
      },
    ],
  };
  const extracted = extractGroundingMetadata(classicRaw);
  assert.equal(extracted.sources.length, 1);
  assert.equal(extracted.sources[0].url, sampleUrl);
  assert.deepEqual(extracted.queries, ["diseño editorial SaaS 2026"]);

  const md = htmlToCleanMarkdown(
    "<html><head><title>Agencia Top</title><script>bad()</script></head><body><h1>Hola</h1><p>Texto limpio</p></body></html>",
  );
  assert.equal(md.title, "Agencia Top");
  assert.match(md.markdown, /# Hola/);
  assert.doesNotMatch(md.markdown, /bad\(\)/);

  // Protección SSRF en scrapeUrl (rechaza entradas sin HTTPS público)
  const blocked = await scrapeUrl("sin-protocolo-valido");
  assert.ok(blocked.error);

  // Simulación de Firecrawl y Tavily sin red real
  const originalFetch = globalThis.fetch;
  const prevFirecrawl = process.env.FIRECRAWL_API_KEY;
  const prevTavily = process.env.TAVILY_API_KEY;
  process.env.FIRECRAWL_API_KEY = "fc-test-key";
  process.env.TAVILY_API_KEY = "tvly-test-key";

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("api.firecrawl.dev")) {
      return Response.json({
        data: {
          markdown: "# Competidor CRM\nPrecios claros y flujo visual.",
          metadata: { title: "Competidor CRM" },
        },
      });
    }
    if (url.includes("api.tavily.com")) {
      return Response.json({
        answer: "Los carruseles editoriales con alto espacio negativo lideran el CTR.",
        results: [
          {
            url: sampleUrl,
            title: "Editorial Trends",
            content: "Tipografía audaz y fotografía minimalista sin texto incrustado.",
          },
        ],
      });
    }
    return new Response("Not found", { status: 404 });
  }) as typeof fetch;

  try {
    const scraped = await scrapeUrl(sampleUrl);
    assert.equal(scraped.provider, "firecrawl");
    assert.match(scraped.markdown, /Competidor CRM/);

    const trends = await searchMarketTrends("carrusel editorial", "SaaS inmobiliario");
    assert.equal(trends.provider, "tavily");
    assert.equal(trends.sources.length, 1);
    assert.equal(trends.sources[0].url, sampleUrl);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevFirecrawl === undefined) delete process.env.FIRECRAWL_API_KEY;
    else process.env.FIRECRAWL_API_KEY = prevFirecrawl;
    if (prevTavily === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = prevTavily;
  }

  console.log("✓ Fase 2: webTools (Google Search Grounding, Firecrawl, Tavily y protección SSRF).");
}

async function testDesignPipeline() {
  const prevGemini = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const tokens = defaultDesignTokens(bravat);

  try {
    const spec = await runArtDirector({
      brand: bravat,
      tokens,
      format: "4:5",
      piece: {
        title: "Cierra más exclusivas con seguimiento ordenado",
        pillar: "Operación inmobiliaria",
        cta: bravat.approved_ctas[0],
        brief: { mensaje: "Deja de perder prospectos en chats sueltos." },
      },
    });
    assert.equal(spec.format, "4:5");
    assert.ok(spec.composition_grid.whitespace_percent >= 30);
    assert.match(spec.background_asset_prompt, /ZERO text/i);

    const dims = dimensionsForFormat("4:5");
    assert.deepEqual(dims, { width: 1080, height: 1350 });
    assert.ok(contrastRatio("#f6fafe", "#17324b") >= 7);

    const layout = renderHtmlTailwindLayout(spec, tokens, {
      brandName: bravat.name,
    });
    assert.equal(layout.width, 1080);
    assert.equal(layout.height, 1350);
    assert.match(layout.html, /Plus Jakarta Sans/);
    assert.match(layout.html, /cdn\.tailwindcss\.com/);

    const rendered = await renderArtworkToPng({
      spec,
      tokens,
      brandName: bravat.name,
    });
    const meta = await sharp(rendered.png).metadata();
    assert.equal(meta.format, "png");
    assert.equal(meta.width, 1080);
    assert.equal(meta.height, 1350);
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
  }

  console.log("✓ Fase 3: Art Director 3 pasos, HTML+Tailwind pixel-perfect y renderizado server-side PNG (1080x1350).");
}

async function testCriticLoop() {
  const tokens = defaultDesignTokens(bravat);
  const weakSpec: ArtDirectorSpec = {
    layout_type: "editorial_split",
    format: "4:5",
    visual_hierarchy: {
      second_1: "Titular",
      second_2: "Fondo",
      second_3: "CTA",
    },
    composition_grid: {
      margins_px: 48,
      whitespace_percent: 15,
      alignment: "left",
    },
    background_asset_prompt: "Cyberpunk neon robot hand holding a house",
    copy_slots: {
      eyebrow: "BRAVAT",
      headline: "En el mundo actual revoluciona tu negocio",
      subheadline: "Texto de prueba",
      cta: "Conoce Bravat",
    },
  };

  const strongSpec: ArtDirectorSpec = {
    layout_type: "editorial_split",
    format: "4:5",
    visual_hierarchy: {
      second_1: "Titular directo en azul océano",
      second_2: "Fotografía arquitectónica limpia",
      second_3: "Botón CTA de alto contraste",
    },
    composition_grid: {
      margins_px: 72,
      whitespace_percent: 40,
      alignment: "left",
    },
    background_asset_prompt:
      "Minimalist sunlit architectural interior, 50mm lens, ocean blue accents. ZERO text, ZERO logos.",
    copy_slots: {
      eyebrow: "CONTROL OPERATIVO",
      headline: "Cada prospecto con dueño y fecha de seguimiento",
      subheadline: "Organiza tu inmobiliaria sin perder conversaciones.",
      cta: "Agenda una demostración",
    },
  };

  const loggedRows: unknown[] = [];
  const mockDb = {
    from: () => ({
      insert: async (row: unknown) => {
        loggedRows.push(row);
        return { error: null };
      },
    }),
  } as unknown as Parameters<typeof runWithCriticLoop>[0]["db"];

  let receivedFeedback: string[] = [];
  const loop = await runWithCriticLoop({
    db: mockDb,
    brandId: bravat.id,
    agentRole: "art_director",
    minScore: 8.5,
    maxRetries: 2,
    webSourcesUsed: [sampleUrl],
    produce: async (iteration, fixInstructions) => {
      if (iteration === 1) {
        return { deliverable: weakSpec };
      }
      receivedFeedback = fixInstructions;
      return { deliverable: strongSpec };
    },
    evaluate: async (spec, _iteration, sources) =>
      evaluateWithCritic({
        brand: bravat,
        role: "art_director",
        deliverable: spec,
        tokens,
        webSourcesUsed: sources,
        requireWebData: true,
        useLlm: false,
      }),
  });

  assert.equal(loop.passed, true);
  assert.equal(loop.iterations, 2);
  assert.ok(receivedFeedback.length >= 2);
  assert.equal(loggedRows.length, 2);
  assert.ok(loop.history[0].score < 8.5);
  assert.ok(loop.history[1].score >= 8.5);

  console.log("✓ Fase 4: Critic Loop obligatorio (rechaza < 8.5, inyecta fix_instructions, aprueba >= 8.5 y registra en agent_critic_logs).");
}

async function main() {
  await testWebTools();
  await testDesignPipeline();
  await testCriticLoop();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
