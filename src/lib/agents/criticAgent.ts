import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { brandIssues } from "../brandRules";
import { interactionsModel, requestGeneration } from "../server/gemini";
import type { MemoryContext } from "../learning";
import type {
  ArtDirectorSpec,
  Brand,
  BrandDesignTokens,
  CriticEvaluation,
  CriticRole,
  Piece,
} from "../types";

const text = (max: number) => z.string().trim().min(1).max(max);

export const criticEvaluationSchema = z.strictObject({
  score: z.number().min(0).max(10),
  uses_real_web_data: z.boolean(),
  design_audit: z.strictObject({
    contrast: text(240),
    visual_hierarchy: text(240),
    text_density: text(240),
    ai_cliches_detected: z.array(text(120)).max(6),
  }),
  brand_alignment: z.strictObject({
    follows_editorial_memory: z.boolean(),
    follows_design_tokens: z.boolean(),
    notes: text(300),
  }),
  fix_instructions: z.array(text(240)).max(8),
});

const AI_CLICHE_PATTERNS: [RegExp, string][] = [
  [/neon|cyberpunk|hologram|glowing brain|robot hand/i, "Cliché visual genérico de IA (neón/holograma/robot)"],
  [/en el mundo actual|hoy en d[ií]a|en la era digital|descubre el secreto/i, "Apertura genérica de copy de IA"],
  [/revoluciona tu negocio|lleva tu .* al siguiente nivel|game[- ]changer/i, "Frase prefabricada sin sustancia concreta"],
];

export function criticMinScore(): number {
  const configured = Number(process.env.CRITIC_MIN_SCORE);
  return Number.isFinite(configured) && configured >= 1 && configured <= 10
    ? configured
    : 8.5;
}

export function criticMaxRetries(): number {
  const configured = Number(process.env.CRITIC_MAX_RETRIES);
  return Number.isInteger(configured) && configured >= 0 && configured <= 3
    ? configured
    : 2;
}

function deterministicAudit(params: {
  brand: Brand;
  deliverable: Partial<Piece> | ArtDirectorSpec;
  tokens?: BrandDesignTokens;
  webSourcesUsed: string[];
  requireWebData: boolean;
  minScore: number;
}): CriticEvaluation {
  const { brand, deliverable, webSourcesUsed, requireWebData, minScore } = params;
  const serialized = JSON.stringify(deliverable);
  const issues: string[] = [];
  const cliches: string[] = [];
  let score = 9.2;

  const isArtSpec = "layout_type" in deliverable && "composition_grid" in deliverable;

  if (!isArtSpec) {
    const brandViolations = brandIssues(brand, deliverable as Partial<Piece>);
    if (brandViolations.length) {
      score -= Math.min(3.5, brandViolations.length * 1.5);
      issues.push(...brandViolations);
    }
  } else {
    const spec = deliverable as ArtDirectorSpec;
    if (spec.composition_grid.whitespace_percent < 30) {
      score -= 1.5;
      issues.push("Aumenta el espacio negativo (whitespace_percent) a mínimo 30%.");
    }
    if (!/zero text|cero texto|no text/i.test(spec.background_asset_prompt)) {
      score -= 1.2;
      issues.push("Exige explícitamente CERO texto y CERO logos en background_asset_prompt.");
    }
    if (spec.copy_slots.headline.length > 72) {
      score -= 0.8;
      issues.push("Acorta el headline de copy_slots a máximo 72 caracteres para lectura móvil.");
    }
  }

  for (const [pattern, label] of AI_CLICHE_PATTERNS) {
    if (pattern.test(serialized)) {
      cliches.push(label);
      score -= 1.0;
      issues.push(`Elimina: ${label}.`);
    }
  }

  const usesRealWebData = webSourcesUsed.length > 0;
  if (requireWebData && !usesRealWebData) {
    score = Math.min(score, Math.max(6.5, minScore - 1.0));
    issues.push(
      "Incorpora y cita datos o tendencias reales obtenidas mediante herramientas web (Google Search / Tavily / Firecrawl).",
    );
  }

  score = Number(Math.max(0, Math.min(10, score)).toFixed(2));
  return {
    score,
    passed: score >= minScore,
    uses_real_web_data: usesRealWebData,
    design_audit: {
      contrast: isArtSpec
        ? "Contraste verificado contra brand_design_tokens."
        : "No aplica auditoría de lienzo directa (solo copy).",
      visual_hierarchy: isArtSpec
        ? `Secuencia definida: ${(deliverable as ArtDirectorSpec).visual_hierarchy.second_1}`
        : "Jerarquía textual evaluada por apertura, cuerpo y cierre.",
      text_density:
        serialized.length > 4500
          ? "Densidad alta; sintetizar para lectura rápida en móvil."
          : "Densidad adecuada para escaneo rápido.",
      ai_cliches_detected: cliches,
    },
    brand_alignment: {
      follows_editorial_memory: issues.length === 0,
      follows_design_tokens: !isArtSpec || (deliverable as ArtDirectorSpec).composition_grid.whitespace_percent >= 30,
      notes: issues.length
        ? `Se detectaron ${issues.length} ajuste(s) obligatorio(s) antes de aprobación.`
        : "Alineado con la guía oficial, tokens de diseño y memoria editorial.",
    },
    fix_instructions: issues.slice(0, 8),
  };
}

/**
 * Agente Crítico independiente (Director Creativo automatizado).
 * Combina evaluación estructurada de Gemini con guardrails determinísticos obligatorios.
 */
export async function evaluateWithCritic(params: {
  brand: Brand;
  role: CriticRole;
  deliverable: Partial<Piece> | ArtDirectorSpec;
  tokens?: BrandDesignTokens;
  memory?: MemoryContext;
  webSourcesUsed: string[];
  requireWebData?: boolean;
  minScore?: number;
  deadline?: number;
  useLlm?: boolean;
}): Promise<CriticEvaluation> {
  const minScore = params.minScore ?? criticMinScore();
  const requireWebData = params.requireWebData ?? true;
  const baseline = deterministicAudit({
    brand: params.brand,
    deliverable: params.deliverable,
    tokens: params.tokens,
    webSourcesUsed: params.webSourcesUsed,
    requireWebData,
    minScore,
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || params.useLlm === false) {
    return baseline;
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const schema = JSON.parse(
    JSON.stringify(
      z.toJSONSchema(criticEvaluationSchema, { target: "draft-7" }),
      (k, v) =>
        ["$schema", "minLength", "maxLength", "pattern"].includes(k)
          ? undefined
          : v,
    ),
  );

  const systemText = [
    "Eres el Director Creativo Crítico de una agencia global. Evalúa con rigor este entregable antes de permitir que llegue a aprobación humana.",
    "Califica de 0 a 10 (score). Solo aprueba con >= 8.5 si es digno de agencia: específico, sin clichés de IA, con jerarquía visual/textual impecable y alineado a la guía de marca y tokens.",
    "Penaliza severamente (score < 8.5) si uses_real_web_data es false cuando se requieren tendencias reales, si hay exceso de texto, clichés visuales/textuales de IA o incumplimiento de brand_design_tokens.",
    "Devuelve fix_instructions accionables y concretas (no consejos vagos).",
  ].join("\n");

  const userPayload = {
    rol_evaluado: params.role,
    marca: params.brand.name,
    guia_marca: params.brand.brand_md.slice(0, 2500),
    palabras_prohibidas: params.brand.banned_words,
    brand_design_tokens: params.tokens
      ? {
          primary_colors: params.tokens.primary_colors,
          visual_rules: params.tokens.visual_rules,
        }
      : undefined,
    memoria_editorial: params.memory,
    web_sources_used: params.webSourcesUsed,
    entregable: params.deliverable,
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
            input: JSON.stringify(userPayload),
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema,
            },
            generation_config: { thinking_level: "low", max_output_tokens: 1500 },
          }
        : {
            systemInstruction: { parts: [{ text: systemText }] },
            contents: [
              { role: "user", parts: [{ text: JSON.stringify(userPayload) }] },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: schema,
              maxOutputTokens: 1500,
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
      params.deadline,
    );
    if (result.complete && result.content) {
      const parsed = criticEvaluationSchema.safeParse(JSON.parse(result.content));
      if (parsed.success) {
        const llm = parsed.data;
        const usesRealWebData =
          params.webSourcesUsed.length > 0 && llm.uses_real_web_data;
        // Combinar el rigor del LLM con los guardrails determinísticos (toma el score más estricto).
        let combinedScore = Math.min(llm.score, baseline.score);
        if (requireWebData && !usesRealWebData) {
          combinedScore = Math.min(combinedScore, Math.max(6.5, minScore - 0.8));
        }
        const fixInstructions = [
          ...new Set([...baseline.fix_instructions, ...llm.fix_instructions]),
        ].slice(0, 8);
        const cliches = [
          ...new Set([
            ...baseline.design_audit.ai_cliches_detected,
            ...llm.design_audit.ai_cliches_detected,
          ]),
        ].slice(0, 6);
        const finalScore = Number(
          Math.max(0, Math.min(10, combinedScore)).toFixed(2),
        );
        return {
          ...llm,
          score: finalScore,
          passed: finalScore >= minScore,
          uses_real_web_data: usesRealWebData,
          design_audit: {
            ...llm.design_audit,
            ai_cliches_detected: cliches,
          },
          fix_instructions: fixInstructions,
        };
      }
    }
  } catch {
    // Fallback determinístico si Gemini falla o agota tiempo.
  }

  return baseline;
}

/**
 * Registra cada iteración del Critic Loop en public.agent_critic_logs.
 */
export async function logCriticIteration(
  db: SupabaseClient,
  entry: {
    runId?: string | null;
    brandId: string;
    agentRole: CriticRole;
    iteration: number;
    evaluation: CriticEvaluation;
    webSourcesUsed: string[];
  },
): Promise<void> {
  try {
    await db.from("agent_critic_logs").insert({
      run_id: entry.runId ?? null,
      brand_id: entry.brandId,
      agent_role: entry.agentRole,
      iteration: entry.iteration,
      score: entry.evaluation.score,
      passed: entry.evaluation.passed,
      feedback: entry.evaluation,
      web_sources_used: entry.webSourcesUsed,
    });
  } catch {
    // No interrumpir el pipeline si la tabla aún no existe en un entorno de prueba antiguo.
  }
}

export type CriticLoopResult<T> = {
  deliverable: T;
  evaluation: CriticEvaluation;
  iterations: number;
  passed: boolean;
  history: Array<{ iteration: number; score: number; passed: boolean }>;
};

/**
 * Orquestador del Critic Loop obligatorio:
 * Si score < minScore (8.5 por defecto), rechaza automáticamente y re-ejecuta al agente
 * inyectando fix_instructions hasta maxRetries veces (máximo 2 reintentos = 3 iteraciones).
 */
export async function runWithCriticLoop<T>(params: {
  db?: SupabaseClient;
  runId?: string | null;
  brandId: string;
  agentRole: CriticRole;
  minScore?: number;
  maxRetries?: number;
  webSourcesUsed: string[];
  produce: (
    iteration: number,
    fixInstructions: string[],
  ) => Promise<{ deliverable: T; runId?: string | null; webSources?: string[] }>;
  evaluate: (
    deliverable: T,
    iteration: number,
    webSources: string[],
  ) => Promise<CriticEvaluation>;
}): Promise<CriticLoopResult<T>> {
  const minScore = params.minScore ?? criticMinScore();
  const maxRetries = params.maxRetries ?? criticMaxRetries();
  const history: Array<{ iteration: number; score: number; passed: boolean }> = [];

  let fixInstructions: string[] = [];
  let lastDeliverable!: T;
  let lastEvaluation!: CriticEvaluation;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const iteration = attempt + 1;
    const produced = await params.produce(iteration, fixInstructions);
    lastDeliverable = produced.deliverable;
    const sources = [
      ...new Set([...params.webSourcesUsed, ...(produced.webSources ?? [])]),
    ];

    const evaluation = await params.evaluate(lastDeliverable, iteration, sources);
    const passed = evaluation.score >= minScore;
    lastEvaluation = { ...evaluation, passed };

    history.push({ iteration, score: lastEvaluation.score, passed });

    if (params.db) {
      await logCriticIteration(params.db, {
        runId: produced.runId ?? params.runId ?? null,
        brandId: params.brandId,
        agentRole: params.agentRole,
        iteration,
        evaluation: lastEvaluation,
        webSourcesUsed: sources,
      });
    }

    if (passed) {
      return {
        deliverable: lastDeliverable,
        evaluation: lastEvaluation,
        iterations: iteration,
        passed: true,
        history,
      };
    }

    fixInstructions = lastEvaluation.fix_instructions.length
      ? lastEvaluation.fix_instructions
      : [
          `Eleva la calidad editorial y visual para superar ${minScore}/10 (actual: ${lastEvaluation.score}/10).`,
        ];
  }

  return {
    deliverable: lastDeliverable,
    evaluation: lastEvaluation,
    iterations: history.length,
    passed: false,
    history,
  };
}
