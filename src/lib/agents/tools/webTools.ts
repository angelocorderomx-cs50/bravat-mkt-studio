import type { SupabaseClient } from "@supabase/supabase-js";
import { publicPage } from "../../publicPage";
import type { CompetitorIntel, WebGroundingSource } from "../../types";

export type ScrapedPage = {
  url: string;
  title: string;
  markdown: string;
  provider: "firecrawl" | "fetch_fallback";
  scrapedAt: string;
  error?: string;
};

export type MarketTrendResult = {
  query: string;
  industry: string;
  answer: string;
  angles: string[];
  visualTrends: string[];
  sources: WebGroundingSource[];
  provider: "tavily" | "google_search" | "unavailable";
  searchedAt: string;
};

export type GroundingExtraction = {
  sources: WebGroundingSource[];
  queries: string[];
};

const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Devuelve la configuración nativa de Google Search Grounding para Gemini API
 * compatible tanto con :generateContent como con Interactions API.
 */
export function geminiGroundingTools(interactions: boolean) {
  return interactions
    ? [{ type: "google_search" }]
    : [{ googleSearch: {} }];
}

/**
 * Declaraciones de herramientas (Function Calling) inyectables en cualquier agente
 * para scraping profundo y búsqueda de tendencias de mercado.
 */
export function webToolDeclarations() {
  return [
    {
      name: "scrape_url",
      description:
        "Lee y convierte a Markdown limpio una página pública HTTPS (landing page, blog, precios, Awwwards, Dribbble o competidor).",
      parameters: {
        type: "OBJECT",
        properties: {
          url: {
            type: "STRING",
            description: "URL pública HTTPS completa a inspeccionar.",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "search_market_trends",
      description:
        "Busca tendencias actuales de mercado, ángulos ganadores, ganchos y estilos visuales en tendencia para una industria.",
      parameters: {
        type: "OBJECT",
        properties: {
          query: {
            type: "STRING",
            description: "Consulta específica de tendencia, formato o competidor.",
          },
          industry: {
            type: "STRING",
            description: "Industria o vertical (ej. SaaS inmobiliario, real estate México).",
          },
        },
        required: ["query", "industry"],
      },
    },
  ];
}

/**
 * Extrae URLs verificadas y consultas reales de groundingMetadata (Gemini REST o Interactions).
 */
export function extractGroundingMetadata(raw: unknown): GroundingExtraction {
  const seen = new Set<string>();
  const sources: WebGroundingSource[] = [];
  const queries = new Set<string>();

  const pushSource = (urlValue: unknown, titleValue: unknown) => {
    if (typeof urlValue !== "string") return;
    const safeUrl = publicPage(urlValue);
    if (!safeUrl || seen.has(safeUrl)) return;
    seen.add(safeUrl);
    const host = new URL(safeUrl).hostname.replace(/^www\./, "");
    const title =
      typeof titleValue === "string" && titleValue.trim()
        ? titleValue.trim().slice(0, 160)
        : host;
    sources.push({ url: safeUrl, title, provider: "google_search" });
  };

  // Formato clásico :generateContent
  const candidates = list(record(raw).candidates);
  for (const item of candidates) {
    const meta = record(
      record(item).groundingMetadata ?? record(item).grounding_metadata,
    );
    for (const q of list(meta.webSearchQueries ?? meta.web_search_queries)) {
      if (typeof q === "string" && q.trim()) queries.add(q.trim());
    }
    for (const chunk of list(meta.groundingChunks ?? meta.grounding_chunks)) {
      const web = record(record(chunk).web);
      pushSource(web.uri ?? web.url, web.title);
    }
  }

  // Formato Interactions API
  for (const stepItem of list(record(raw).steps)) {
    const step = record(stepItem);
    if (step.type === "model_output") {
      for (const block of list(step.content)) {
        for (const ann of list(record(block).annotations)) {
          const a = record(ann);
          if (a.type === "url_citation") pushSource(a.url ?? a.uri, a.title);
        }
      }
    }
    if (step.type === "google_search_result") {
      for (const res of list(step.result)) {
        const r = record(res);
        pushSource(r.url ?? r.uri, r.title);
        if (typeof r.query === "string" && r.query.trim()) {
          queries.add(r.query.trim());
        }
      }
    }
  }

  return { sources, queries: [...queries] };
}

/**
 * Convierte HTML crudo a Markdown legible sin dependencias pesadas (fallback de Firecrawl).
 */
export function htmlToCleanMarkdown(html: string): {
  title: string;
  markdown: string;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1")
    .replace(/<(p|div|section|article|br|tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  return { title, markdown: cleaned.slice(0, 12000) };
}

/**
 * Deep Web Scraper: intenta Firecrawl API primero y cae automáticamente a fetch + limpieza Markdown.
 */
export async function scrapeUrl(
  rawUrl: string,
  options: { timeoutMs?: number } = {},
): Promise<ScrapedPage> {
  const scrapedAt = new Date().toISOString();
  const safeUrl = publicPage(rawUrl);
  if (!safeUrl) {
    return {
      url: rawUrl,
      title: "",
      markdown: "",
      provider: "fetch_fallback",
      scrapedAt,
      error: "URL inválida o bloqueada por política de seguridad HTTPS.",
    };
  }

  const timeoutMs = options.timeoutMs ?? 12_000;
  const firecrawlKey = process.env.FIRECRAWL_API_KEY?.trim();

  if (firecrawlKey) {
    try {
      const response = await fetch("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${firecrawlKey}`,
        },
        body: JSON.stringify({
          url: safeUrl,
          formats: ["markdown"],
          onlyMainContent: true,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) {
        const payload = record(await response.json());
        const data = record(payload.data);
        const markdown =
          typeof data.markdown === "string" ? data.markdown.trim() : "";
        const meta = record(data.metadata);
        const title =
          typeof meta.title === "string"
            ? meta.title.trim().slice(0, 180)
            : new URL(safeUrl).hostname;
        if (markdown) {
          return {
            url: safeUrl,
            title,
            markdown: markdown.slice(0, 12000),
            provider: "firecrawl",
            scrapedAt,
          };
        }
      }
    } catch {
      // Fallback limpio a fetch nativo si Firecrawl falla o agota cuota gratuita.
    }
  }

  try {
    const response = await fetch(safeUrl, {
      method: "GET",
      headers: {
        "User-Agent": "BravatStudioBot/2.0 (+https://bravat.app)",
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
      },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return {
        url: safeUrl,
        title: "",
        markdown: "",
        provider: "fetch_fallback",
        scrapedAt,
        error: `HTTP ${response.status}`,
      };
    }
    const contentType = response.headers.get("content-type") ?? "";
    const text = await response.text();
    if (contentType.includes("text/plain") || contentType.includes("markdown")) {
      return {
        url: safeUrl,
        title: new URL(safeUrl).hostname,
        markdown: text.trim().slice(0, 12000),
        provider: "fetch_fallback",
        scrapedAt,
      };
    }
    const { title, markdown } = htmlToCleanMarkdown(text);
    return {
      url: safeUrl,
      title: title || new URL(safeUrl).hostname,
      markdown,
      provider: "fetch_fallback",
      scrapedAt,
    };
  } catch (err) {
    return {
      url: safeUrl,
      title: "",
      markdown: "",
      provider: "fetch_fallback",
      scrapedAt,
      error: err instanceof Error ? err.message : "Error al leer URL.",
    };
  }
}

/**
 * Busca tendencias de mercado y competidores usando Tavily API (free tier)
 * con fallback automático a Gemini Google Search Grounding.
 */
export async function searchMarketTrends(
  query: string,
  industry: string,
  options: { timeoutMs?: number; maxResults?: number } = {},
): Promise<MarketTrendResult> {
  const searchedAt = new Date().toISOString();
  const cleanQuery = query.trim().slice(0, 300);
  const cleanIndustry = industry.trim().slice(0, 120);
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxResults = options.maxResults ?? 5;

  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (tavilyKey) {
    try {
      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query: `${cleanQuery} ${cleanIndustry}`.trim(),
          search_depth: "basic",
          include_answer: true,
          max_results: maxResults,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) {
        const data = record(await response.json());
        const results = list(data.results);
        const sources: WebGroundingSource[] = [];
        const angles: string[] = [];
        for (const item of results) {
          const r = record(item);
          const safeUrl =
            typeof r.url === "string" ? publicPage(r.url) : null;
          if (safeUrl) {
            sources.push({
              url: safeUrl,
              title:
                typeof r.title === "string" && r.title.trim()
                  ? r.title.trim().slice(0, 160)
                  : new URL(safeUrl).hostname,
              provider: "tavily",
            });
          }
          if (typeof r.content === "string" && r.content.trim()) {
            angles.push(r.content.trim().slice(0, 220));
          }
        }
        const answer =
          typeof data.answer === "string" && data.answer.trim()
            ? data.answer.trim()
            : angles.join(" ");
        if (sources.length || answer) {
          return {
            query: cleanQuery,
            industry: cleanIndustry,
            answer: answer.slice(0, 2000),
            angles: angles.slice(0, 5),
            visualTrends: [],
            sources,
            provider: "tavily",
            searchedAt,
          };
        }
      }
    } catch {
      // Fallback a Gemini Google Search Grounding.
    }
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const model =
      process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiKey,
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: [
                    "Investiga tendencias actuales en tiempo real usando Google Search.",
                    "Responde en español de México con hallazgos concretos: 1) ángulos ganadores y ganchos actuales, 2) estilos visuales o formatos en tendencia para la industria indicada.",
                    "No inventes cifras ni enlaces; básate exclusivamente en fuentes reales recuperadas.",
                  ].join(" "),
                },
              ],
            },
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `Consulta: ${cleanQuery}\nIndustria: ${cleanIndustry}`,
                  },
                ],
              },
            ],
            tools: geminiGroundingTools(false),
            generationConfig: { maxOutputTokens: 1500 },
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      if (response.ok) {
        const raw = await response.json();
        const { sources } = extractGroundingMetadata(raw);
        const first = record(list(record(raw).candidates)[0]);
        const parts = list(record(first.content).parts);
        const answer = parts
          .map((p) => (typeof record(p).text === "string" ? record(p).text : ""))
          .join("")
          .trim();
        if (answer || sources.length) {
          const lines = answer
            .split(/\n+/)
            .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
            .filter((l) => l.length > 20);
          return {
            query: cleanQuery,
            industry: cleanIndustry,
            answer: answer.slice(0, 2000),
            angles: lines.slice(0, 4),
            visualTrends: lines.slice(4, 7),
            sources,
            provider: "google_search",
            searchedAt,
          };
        }
      }
    } catch {
      // Silencioso: devuelve estado unavailable para degradación elegante.
    }
  }

  return {
    query: cleanQuery,
    industry: cleanIndustry,
    answer: "",
    angles: [],
    visualTrends: [],
    sources: [],
    provider: "unavailable",
    searchedAt,
  };
}

/**
 * Ejecutor unificado para llamadas Function Calling de Gemini (scrape_url / search_market_trends).
 */
export async function executeWebToolCall(
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  if (name === "scrape_url" && typeof args.url === "string") {
    return scrapeUrl(args.url);
  }
  if (
    name === "search_market_trends" &&
    typeof args.query === "string" &&
    typeof args.industry === "string"
  ) {
    return searchMarketTrends(args.query, args.industry);
  }
  return { error: `Herramienta web desconocida o parámetros inválidos: ${name}` };
}

/**
 * Persiste inteligencia de competidores en Supabase aislada por brand_id.
 */
export async function saveCompetitorIntel(
  db: SupabaseClient,
  brandId: string,
  intel: {
    competitor_name: string;
    url: string;
    scraped_summary: CompetitorIntel["scraped_summary"];
    visual_references: CompetitorIntel["visual_references"];
    sources: string[];
  },
): Promise<{ id: string } | null> {
  const safeUrl = publicPage(intel.url);
  if (!safeUrl) return null;
  const safeSources = [
    ...new Set(
      intel.sources
        .map((s) => publicPage(s))
        .filter((s): s is string => Boolean(s)),
    ),
  ];
  const { data, error } = await db
    .from("competitor_intel")
    .insert({
      brand_id: brandId,
      competitor_name: intel.competitor_name.trim().slice(0, 160),
      url: safeUrl,
      scraped_summary: intel.scraped_summary,
      visual_references: intel.visual_references,
      sources: safeSources.length ? safeSources : [safeUrl],
    })
    .select("id")
    .single();
  if (error || !data) return null;
  return { id: String(data.id) };
}
