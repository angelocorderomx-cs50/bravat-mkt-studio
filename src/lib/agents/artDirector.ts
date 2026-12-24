import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { searchMarketTrends } from "./tools/webTools";
import { requestGeneration, interactionsModel } from "../server/gemini";
import type {
  ArtDirectorSpec,
  Brand,
  BrandDesignTokens,
  Piece,
} from "../types";

const text = (max: number) => z.string().trim().min(1).max(max);

export const artDirectorSpecSchema = z.strictObject({
  layout_type: z.enum([
    "editorial_split",
    "bold_typography_card",
    "ui_mockup_overlay",
    "minimalist_photo_hero",
  ]),
  format: z.enum(["1:1", "4:5", "9:16", "1200x627"]),
  visual_hierarchy: z.strictObject({
    second_1: text(180),
    second_2: text(180),
    second_3: text(180),
  }),
  composition_grid: z.strictObject({
    margins_px: z.number().int().min(40).max(160),
    whitespace_percent: z.number().min(30).max(75),
    alignment: z.enum(["left", "center", "right", "asymmetric"]),
  }),
  background_asset_prompt: text(1200),
  copy_slots: z.strictObject({
    eyebrow: text(48),
    headline: text(96),
    subheadline: text(160),
    cta: text(64),
  }),
});

export function defaultDesignTokens(brand: Brand): BrandDesignTokens {
  const isCorca = brand.slug === "grupo-corca";
  const primary =
    brand.palette?.[0] ?? (isCorca ? "#1a7a67" : "#3089ba");
  return {
    id: `fallback-${brand.id}`,
    brand_id: brand.id,
    primary_colors: isCorca
      ? {
          primary: "#1a7a67",
          primary_dark: "#135c4e",
          ink: "#17324b",
          surface: "#f6fafe",
          surface_alt: "#ffffff",
          accent: "#2474a1",
        }
      : {
          primary,
          primary_dark: "#2474a1",
          ink: "#17324b",
          surface: "#f6fafe",
          surface_alt: "#f8fbfd",
          accent: "#50bbdf",
        },
    typography: {
      display_font: "Plus Jakarta Sans",
      body_font: "Inter",
      weights: [400, 500, 600, 700, 800],
      hierarchy: {
        eyebrow: "18px/1.2 uppercase tracking-widest 700",
        headline: "64px/1.08 tracking-tight 800",
        subheadline: "28px/1.35 500",
        cta: "22px/1.2 700",
      },
    },
    logo_url: brand.logo_url ?? brand.logo_path ?? null,
    visual_rules:
      "Mantener mínimo 30% de espacio negativo, alto contraste tipográfico y el logo en zona despejada. Sin clichés visuales de IA.",
    safe_zones: {
      "1:1": { top: 64, right: 64, bottom: 64, left: 64 },
      "4:5": { top: 72, right: 68, bottom: 84, left: 68 },
      "9:16": { top: 220, right: 72, bottom: 340, left: 72 },
      "1200x627": { top: 48, right: 56, bottom: 48, left: 56 },
    },
    created_at: brand.created_at,
    updated_at: brand.created_at,
  };
}

export async function loadBrandDesignTokens(
  db: SupabaseClient,
  brand: Brand,
): Promise<BrandDesignTokens> {
  try {
    const { data, error } = await db
      .from("brand_design_tokens")
      .select("*")
      .eq("brand_id", brand.id)
      .maybeSingle();
    if (!error && data) {
      return data as BrandDesignTokens;
    }
  } catch {
    // Fallback limpio si la tabla aún no fue migrada en entornos locales antiguos.
  }
  return defaultDesignTokens(brand);
}

function buildFallbackSpec(
  brand: Brand,
  piece: Partial<Piece>,
  format: ArtDirectorSpec["format"],
  tokens: BrandDesignTokens,
  sources: string[],
): ArtDirectorSpec {
  const headline = (
    piece.brief?.["Titular visual"] ||
    piece.title ||
    brand.name
  )
    .trim()
    .slice(0, 96);
  const subheadline = (
    piece.brief?.mensaje ||
    piece.goal ||
    "Claridad operativa diseñada para equipos inmobiliarios modernos."
  )
    .trim()
    .slice(0, 160);
  const cta = (piece.cta || brand.approved_ctas[0] || "Conoce más")
    .trim()
    .slice(0, 64);
  const primary = tokens.primary_colors.primary ?? "#3089ba";
  const surface = tokens.primary_colors.surface ?? "#f6fafe";

  return {
    layout_type:
      format === "1200x627"
        ? "editorial_split"
        : format === "9:16"
          ? "minimalist_photo_hero"
          : "bold_typography_card",
    format,
    visual_hierarchy: {
      second_1: `Titular principal en alto contraste: "${headline}"`,
      second_2: "Fondo editorial limpio con espacio negativo amplio (>= 35%)",
      second_3: `Llamado a la acción claro ("${cta}") junto al logo de ${brand.name}`,
    },
    composition_grid: {
      margins_px: format === "1200x627" ? 56 : 72,
      whitespace_percent: 38,
      alignment: "left",
    },
    background_asset_prompt: [
      `Editorial architectural photography for ${brand.name}, natural daylight through floor-to-ceiling glass, soft ocean-blue accents (${primary}) against clean warm alabaster surfaces (${surface}).`,
      "Shot on 50mm f/2.8 lens, crisp depth of field, minimalist magazine composition with clean negative space on the left for typography.",
      "STRICT: ZERO text, ZERO letters, ZERO numbers, ZERO logos, ZERO watermarks, ZERO UI overlays.",
    ].join(" "),
    copy_slots: {
      eyebrow: (piece.pillar || brand.name).toUpperCase().slice(0, 48),
      headline,
      subheadline,
      cta,
    },
    web_sources_used: sources,
  };
}

/**
 * Paso A del Pipeline de Diseño Nivel Agencia:
 * Combina brief + brand_design_tokens + búsqueda web en vivo de tendencias visuales
 * para producir un JSON estricto de Dirección de Arte (nunca texto->imagen directo).
 */
export async function runArtDirector(params: {
  brand: Brand;
  tokens: BrandDesignTokens;
  piece: Partial<Piece>;
  format?: ArtDirectorSpec["format"];
  criticFeedback?: string[];
  deadline?: number;
}): Promise<ArtDirectorSpec> {
  const { brand, tokens, piece, criticFeedback, deadline } = params;
  const format: ArtDirectorSpec["format"] =
    params.format ??
    (piece.format === "reel_video"
      ? "9:16"
      : piece.format === "carousel"
        ? "4:5"
        : "1:1");

  const trendSearch = await searchMarketTrends(
    `editorial graphic design trends ${format} social media ad layout`,
    brand.slug === "bravat"
      ? "B2B SaaS real estate technology"
      : "real estate advisory luxury editorial",
  );
  const webSources = trendSearch.sources.map((s) => s.url);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return buildFallbackSpec(brand, piece, format, tokens, webSources);
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const schema = JSON.parse(
    JSON.stringify(
      z.toJSONSchema(artDirectorSpecSchema, { target: "draft-7" }),
      (k, v) =>
        ["$schema", "minLength", "maxLength", "pattern"].includes(k)
          ? undefined
          : v,
    ),
  );

  const systemText = [
    "Eres Director de Arte Senior en una agencia de diseño editorial y performance.",
    "Tu trabajo es diseñar el blueprint visual en JSON estricto para separar el arte de fondo (Capa 1) de la maquetación tipográfica pixel-perfect (Capa 2).",
    "Reglas obligatorias:",
    "1. composition_grid.whitespace_percent debe ser >= 30 (mínimo 30% espacio negativo).",
    "2. background_asset_prompt describe ÚNICAMENTE la fotografía o textura de fondo (lente, iluminación, ángulo, paleta de brand_design_tokens) y exige explícitamente CERO texto, CERO letras y CERO logos.",
    "3. copy_slots deben ser breves, de alto impacto y respetar brand_design_tokens.visual_rules.",
    "4. Evita clichés visuales genéricos de IA (neón morado, cerebros brillantes, robots, manos con hologramas).",
    criticFeedback?.length
      ? `5. Corrige obligatoriamente estas observaciones del Agente Crítico: ${criticFeedback.join(" | ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const payload = {
    marca: brand.name,
    formato_objetivo: format,
    brand_design_tokens: {
      primary_colors: tokens.primary_colors,
      typography: tokens.typography,
      visual_rules: tokens.visual_rules,
      safe_zones: tokens.safe_zones[format] ?? tokens.safe_zones["1:1"],
    },
    brief: piece.brief ?? {},
    titulo: piece.title ?? "",
    pilar: piece.pillar ?? "",
    cta_autorizado: piece.cta || brand.approved_ctas[0] || "",
    tendencias_visuales_web: {
      resumen: trendSearch.answer.slice(0, 900),
      fuentes: webSources.slice(0, 5),
    },
  };

  try {
    const send = (selected: string, timeout: number) => {
      const interactions = interactionsModel(selected);
      const path = interactions
        ? "interactions"
        : `models/${selected}:generateContent`;
      const body = interactions
        ? {
            model: selected,
            store: false,
            system_instruction: systemText,
            input: JSON.stringify(payload),
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema,
            },
            generation_config: { thinking_level: "low", max_output_tokens: 2048 },
          }
        : {
            systemInstruction: { parts: [{ text: systemText }] },
            contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: schema,
              maxOutputTokens: 2048,
            },
          };
      return fetch(`https://generativelanguage.googleapis.com/v1beta/${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
          ...(interactions ? { "Api-Revision": "2026-05-20" } : {}),
        },
        body: JSON.stringify(body),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(timeout),
      });
    };

    const { result } = await requestGeneration(
      send,
      model,
      apiKey,
      undefined,
      deadline,
    );
    if (result.complete && result.content) {
      const parsed = artDirectorSpecSchema.safeParse(JSON.parse(result.content));
      if (parsed.success) {
        // Garantizar siempre la cláusula anti-texto en Capa 1.
        const prompt = /zero text|cero texto|no text/i.test(
          parsed.data.background_asset_prompt,
        )
          ? parsed.data.background_asset_prompt
          : `${parsed.data.background_asset_prompt}. STRICT: ZERO text, ZERO letters, ZERO logos.`;
        return {
          ...parsed.data,
          background_asset_prompt: prompt.slice(0, 1200),
          web_sources_used: webSources,
        };
      }
    }
  } catch {
    // Fallback estructurado si Gemini falla o agota presupuesto.
  }

  return buildFallbackSpec(brand, piece, format, tokens, webSources);
}

/**
 * Capa 1 (Imagen/Fondo limpio sin texto):
 * Usa OpenAI Images API (gpt-image-1-mini / gpt-image-1) si OPENAI_API_KEY está configurada;
 * de lo contrario devuelve null para que el motor de composición genere un fondo editorial limpio con tokens.
 */
export async function generateBackgroundLayer(
  prompt: string,
  format: ArtDirectorSpec["format"],
): Promise<{ buffer: Buffer; provider: "openai" } | null> {
  const provider = (process.env.ART_IMAGE_PROVIDER ?? "auto").toLowerCase();
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (provider === "placeholder" || !openAiKey) return null;

  const model = process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-1-mini";
  const size =
    format === "9:16" || format === "4:5"
      ? "1024x1536"
      : format === "1200x627"
        ? "1536x1024"
        : "1024x1024";

  try {
    const response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openAiKey}`,
      },
      body: JSON.stringify({
        model,
        prompt: `${prompt}\nCRITICAL: Background photography or texture ONLY. NO text, NO typography, NO letters, NO numbers, NO logos, NO watermarks.`,
        size,
        quality: "medium",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>;
    };
    const item = json.data?.[0];
    if (item?.b64_json) {
      return {
        buffer: Buffer.from(item.b64_json, "base64"),
        provider: "openai",
      };
    }
    if (item?.url) {
      const imgResp = await fetch(item.url, {
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      if (imgResp.ok) {
        return {
          buffer: Buffer.from(await imgResp.arrayBuffer()),
          provider: "openai",
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}
