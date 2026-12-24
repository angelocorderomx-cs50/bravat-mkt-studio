import { randomUUID } from "node:crypto";
import { creativePlan, pastStyles } from "../creative";
import { compositionDescriptions } from "../artDirection";
import { webResearch, sourceBrief } from "./webResearch";
import { visualReferences } from "./references";
import { productionGrades, stageGrade, visualBrief } from "./quality";
import { readMemory } from "./memory";
import type { SupabaseClient } from "@supabase/supabase-js";
import { day } from "../studio";
import { editorialDay } from "../editorial";
import { brandIssues } from "../brandRules";
import type { Agent, AgentKey, Brand, Channel, Piece, Trend } from "../types";
import { sendReviewEmail } from "../email";
import {
  generateStage,
  GeminiError,
  GeminiOutputError,
  modelFor,
  type Idea,
} from "./gemini";
import {
  loadBrandDesignTokens,
  runArtDirector,
} from "../agents/artDirector";
import {
  evaluateWithCritic,
  runWithCriticLoop,
} from "../agents/criticAgent";
import { ApiError } from "./http";
import { serviceDatabase } from "./session";

type Input = Parameters<typeof generateStage>[2];
type Context = {
  db: SupabaseClient;
  agents: Agent[];
  brand: Brand;
  user: string | null;
  date: string;
  lease?: string;
  deadline: number;
  invoked?: boolean;
  applied?: Set<string>;
  trends?: Input["trends"];
  visualHistory?: string[];
  creative?: ReturnType<typeof creativePlan>["options"];
  refs?: Input["references"];
  web?: Awaited<ReturnType<typeof webResearch>>;
  groundingSources?: Set<string>;
  lastRunId?: string;
  recent?: string[];
  variation?: string;
};
const media: Channel[] = ["gbp", "facebook", "instagram", "tiktok"];
const dailyStages: AgentKey[] = ["researcher", "director", "creator", "copy"];
const budgetMs = 285_000;
const stagePauseMs = 4500;
const stage = {
  researcher: "idea",
  director: "brief_ready",
  creator: "script_ready",
  copy: "pending_approval",
  designer: "pending_approval",
  video: "pending_approval",
  smm: "approved",
};
const safe = (e: unknown) =>
  e instanceof ApiError ? e.message : "No se pudo completar la generación.";
function check(
  error: { code?: string; message?: string } | null,
  message: string,
) {
  if (error?.code === "23505")
    throw new ApiError(409, "Ya hay una ejecución en curso.");
  if (error) throw new ApiError(503, message);
}

export function needModel() {
  if (!process.env.GEMINI_API_KEY?.trim())
    throw new ApiError(
      503,
      "Configura la clave de Gemini en Vercel para generar contenido.",
    );
}
async function team(db: SupabaseClient) {
  const { data, error } = await db.from("agents").select("*");
  check(error, "No se pudieron consultar los agentes.");
  return (data ?? []) as Agent[];
}
function getAgent(agents: Agent[], key: AgentKey) {
  const agent = agents.find((a) => a.key === key);
  if (!agent?.is_active)
    throw new ApiError(
      409,
      agent
        ? "El agente " + agent.name + " está en pausa."
        : "Falta configurar un agente.",
    );
  return agent;
}

async function execute(
  ctx: Context,
  key: AgentKey,
  input: Omit<Input, "date"> = {},
) {
  const { db, brand, agents, user, lease, date } = ctx;
  const baseAgent = getAgent(agents, key);
  const { ids, memory } = await readMemory(
    db,
    brand.id,
    key,
    input.piece?.channels?.length ? input.piece.channels : media,
    input.piece?.id,
  );
  ctx.applied ??= new Set<string>();
  for (const id of ids) ctx.applied.add(id);
  if (!ctx.trends) {
    const result = await db
      .from("trends")
      .select("title,summary,created_at,brand_id,status,is_sample")
      .eq("brand_id", brand.id)
      .eq("is_sample", false)
      .neq("status", "discarded")
      .order("created_at", { ascending: false })
      .limit(6);
    check(result.error, "No se pudieron consultar las tendencias de la marca.");
    ctx.trends = (result.data ?? [])
      .filter(
        (t) =>
          t.brand_id === brand.id && !t.is_sample && t.status !== "discarded",
      )
      .map((t) => ({
        title: t.title.slice(0, 140),
        summary: t.summary.slice(0, 200),
        date: t.created_at.slice(0, 10),
      }));
  }
  const references = ctx.refs ?? [];
  const support =
    key === "director"
      ? "designer"
      : key === "creator" && input.piece?.format === "reel_video"
        ? "video"
        : key === "copy"
          ? "smm"
          : null;
  const helper = support
    ? agents.find((a) => a.key === support && a.is_active)
    : null;
  let collaborator: Input["collaborator"];
  if (helper) {
    const extra =
      helper.key === "smm"
        ? undefined
        : await readMemory(
            db,
            brand.id,
            helper.key,
            input.piece?.channels?.length ? input.piece.channels : media,
            input.piece?.id,
          );
    const additional =
      extra?.memory.reglas.filter((_, i) => !ids.includes(extra.ids[i])) ?? [];
    if (extra)
      for (const r of additional)
        ctx.applied.add(extra.ids[extra.memory.reglas.indexOf(r)]);
    collaborator = {
      role: helper.name,
      instructions: helper.system_prompt.slice(0, 1200),
      rules: additional,
    };
  }
  const focus = lease ? editorialDay(brand, date) : null;
  const agent = !focus
    ? baseAgent
    : {
        ...baseAgent,
        system_prompt: [
          baseAgent.system_prompt,
          "Sugerencia de enfoque para hoy: " + focus.name + ". " + focus.advice,
          "Puedes proponer otros caminos de la guía. Sorprende en la forma de contar y elige por utilidad e impacto, no por una fórmula.",
          focus.noListing
            ? "No hay ficha de propiedad ni evidencia de disponibilidad. Sustituye el anuncio por orientación local, sin prometer una oferta."
            : "",
          focus.preferred
            ? "Cierre sugerido para la rotación, solo si es pertinente: " +
              focus.preferred
            : "",
          "Selecciona solo un cierre autorizado y devuélvelo completo en cta. Evita duplicarlo en los textos por canal.",
        ]
          .filter(Boolean)
          .join("\n"),
      };
  if (Date.now() + (ctx.invoked ? stagePauseMs : 0) >= ctx.deadline)
    throw new ApiError(504, "Se agotó el tiempo para completar la generación.");
  const identity = {
    brand_id: brand.id,
    piece_id: input.piece?.id ?? null,
    daily_lease: lease ?? null,
    agent_key: key,
    requested_by: user,
    input_status: input.piece?.status ?? null,
  };
  let currentModel = modelFor(agent);
  const { data: run, error } = await db
    .from("agent_runs")
    .insert({ ...identity, status: "running", model_used: currentModel })
    .select("id")
    .single();
  check(error, "No se pudo iniciar el registro del agente.");
  if (!run) throw new ApiError(503, "Falta el registro del agente.");
  let started = Date.now();
  let retried = false;
  try {
    // La fila activa conserva el bloqueo durante las pausas y los reintentos.
    if (ctx.invoked)
      await new Promise<void>((resolve) => setTimeout(resolve, stagePauseMs));
    ctx.invoked = true;
    started = Date.now();
    const {
      model,
      output,
      revision,
      visual,
      groundingSources,
      duration_ms,
      tokens_input,
      tokens_output,
      cost_usd,
    } = await generateStage(
      agent,
      brand,
      {
        ...input,
        date,
        memory,
        trends: ctx.trends,
        collaborator,
        references,
        creative: ctx.creative,
        web: ctx.web,
        visualHistory: ctx.visualHistory,
        piece: input.piece
          ? {
              ...input.piece,
              brief: Object.fromEntries(
                Object.entries(input.piece.brief ?? {}).filter(
                  ([k]) =>
                    ![
                      "Variación visual",
                      "Fuentes consultadas",
                      "Consulta en línea",
                      "Diseños previos",
                      "Plano visual",
                    ].includes(k),
                ),
              ),
            }
          : undefined,
      },
      async ({ model, duration_ms, error_message, nextModel }) => {
        const { error: attemptError } = await db.from("agent_runs").insert({
          ...identity,
          status: "failed",
          model_used: model,
          duration_ms,
          error_message,
          output_preview: "Reintento con " + nextModel,
        });
        check(attemptError, "No se pudo registrar el intento de Gemini.");
        currentModel = nextModel;
        retried = true;
      },
      ctx.deadline,
    );
    const grade = stageGrade(key, brand, output, input.piece, revision, visual);
    const art = visual ? visualBrief(brand, visual, references) : undefined;
    if (art && visual && ctx.creative) {
      const permitted = ctx.creative.compositions;
      // El proveedor puede ignorar el enum. Se conserva un diseño distinto también en esa situación.
      if (!permitted.includes(visual.composicion)) {
        const chosen = permitted[0];
        art.Composición = chosen;
        art["Plano visual"] = "";
        art["Enfoque visual"] = compositionDescriptions[chosen];
        art["Adaptación de marca"] =
          "Se cambió el encuadre para distinguirlo del trabajo reciente.";
      }
      Object.assign(art, {
        "Variación visual": ctx.variation,
        "Diseños previos": pastStyles(input.piece).join("|"),
        "Enfoque creativo": ctx.creative.direction,
        ...sourceBrief(ctx.web),
      });
    }
    const { error: writeError } = await db
      .from("agent_runs")
      .update({
        duration_ms,
        tokens_input,
        tokens_output,
        cost_usd,
        // El último intento debe aparecer después de los fallidos en el historial.
        ...(retried
          ? { created_at: new Date(Date.now() - duration_ms).toISOString() }
          : {}),
        model_used: model,
        output: {
          ...output,
          revision,
          evaluacion: grade,
          ...(art ? { visual: art } : {}),
          ...(groundingSources?.length
            ? { web_sources_used: groundingSources.map((s) => s.url) }
            : {}),
        },
        status: "succeeded",
        output_stage: input.note ? "pending_approval" : stage[key],
        output_preview: grade.preview,
      })
      .eq("id", run.id)
      .eq("status", "running");
    check(writeError, "No se pudo registrar el resultado de Gemini.");
    ctx.lastRunId = String(run.id);
    if (groundingSources?.length) {
      ctx.groundingSources ??= new Set<string>();
      for (const s of groundingSources) ctx.groundingSources.add(s.url);
    }
    if (art && key === "director")
      output.brief = { ...(output.brief as Record<string, string>), ...art };
    if (art && key === "designer") output.visual = art;
    return output;
  } catch (problem) {
    const usage =
      problem instanceof GeminiOutputError ? problem.usage : undefined;
    const failure = problem instanceof GeminiError ? problem : undefined;
    const duration_ms = failure?.duration_ms ?? Date.now() - started;
    const { error: failureError } = await db
      .from("agent_runs")
      .update({
        status: "failed",
        error_message: safe(problem),
        duration_ms,
        model_used: failure?.model ?? currentModel,
        ...(retried
          ? { created_at: new Date(Date.now() - duration_ms).toISOString() }
          : {}),
        ...(usage
          ? {
              tokens_input: usage.tokens_input,
              tokens_output: usage.tokens_output,
              cost_usd: usage.cost_usd,
            }
          : {}),
      })
      .eq("id", run.id)
      .eq("status", "running");
    check(failureError, "No se pudo registrar el error de Gemini.");
    throw problem;
  }
}

async function prepare(ctx: Context, agent: Agent, piece?: Piece) {
  const { data, error } = await ctx.db
    .from("content_pieces")
    .select("id,brand_id,title,brief,hooks_ab,format,status,is_sample")
    .eq("brand_id", ctx.brand.id)
    .eq("is_sample", false)
    .order("updated_at", { ascending: false })
    .limit(14);
  check(error, "No se pudo consultar el historial de la marca.");
  const previous = (data ?? []).filter(
    (p) =>
      p.brand_id === ctx.brand.id &&
      !p.is_sample &&
      p.status !== "idea" &&
      p.id !== piece?.id,
  );
  ctx.variation = randomUUID();
  const plan = creativePlan(previous, piece, ctx.variation);
  ctx.visualHistory = plan.history;
  ctx.creative = plan.options;
  ctx.recent = previous.map((p) => p.title);
  ctx.refs = await visualReferences(ctx.db, ctx.brand.id);
  if (process.env.STUDIO_ONLINE_RESEARCH !== "false") {
    ctx.web = await webResearch({
      db: ctx.db,
      agent,
      user: ctx.user,
      brand: ctx.brand,
      date: ctx.date,
      deadline: ctx.deadline,
      lease: ctx.lease,
      pieceId: piece?.id,
    });
    ctx.invoked = true;
  }
}
async function research(ctx: Context) {
  await prepare(ctx, getAgent(ctx.agents, "researcher"));
  const output = await execute(ctx, "researcher", { recent: ctx.recent });
  return output.ideas as Idea[];
}
function direction(output: Record<string, unknown>) {
  const { title, goal, pillar, brief, format } = output;
  return { title, goal, pillar, brief, format } as Pick<
    Piece,
    "title" | "goal" | "pillar" | "brief" | "format"
  >;
}
async function expand(ctx: Context, base: Partial<Piece>) {
  const agencyEngineEnabled =
    process.env.STUDIO_ONLINE_RESEARCH !== "false" &&
    process.env.STUDIO_AGENCY_ENGINE !== "false";
  const { script } = await execute(ctx, "creator", { piece: base });
  const collectedWebSources = [
    ...new Set([
      ...(ctx.web?.sources ?? []),
      ...(ctx.groundingSources ?? []),
    ]),
  ];

  let copy: Record<string, unknown>;
  let briefWithArt = base.brief;

  if (agencyEngineEnabled) {
    const tokens = await loadBrandDesignTokens(ctx.db, ctx.brand);
    const copyLoop = await runWithCriticLoop({
      db: ctx.db,
      brandId: ctx.brand.id,
      agentRole: "copy",
      webSourcesUsed: collectedWebSources,
      produce: async (_iteration, fixInstructions) => {
        const result = await execute(ctx, "copy", {
          piece: { ...base, script: String(script) },
          criticFeedback: fixInstructions.length ? fixInstructions : undefined,
        });
        return {
          deliverable: result,
          runId: ctx.lastRunId ?? null,
          webSources: [...(ctx.groundingSources ?? [])],
        };
      },
      evaluate: async (candidate, _iteration, sources) =>
        evaluateWithCritic({
          brand: ctx.brand,
          role: "copy",
          deliverable: { ...base, script: String(script), ...candidate } as Partial<Piece>,
          tokens,
          webSourcesUsed: sources,
          requireWebData: collectedWebSources.length > 0,
          deadline: ctx.deadline,
        }),
    });
    copy = copyLoop.deliverable;

    const artLoop = await runWithCriticLoop({
      db: ctx.db,
      brandId: ctx.brand.id,
      agentRole: "art_director",
      webSourcesUsed: collectedWebSources,
      produce: async (_iteration, fixInstructions) => {
        const spec = await runArtDirector({
          brand: ctx.brand,
          tokens,
          piece: { ...base, script: String(script), ...copy } as Partial<Piece>,
          criticFeedback: fixInstructions.length ? fixInstructions : undefined,
          deadline: ctx.deadline,
        });
        return {
          deliverable: spec,
          runId: ctx.lastRunId ?? null,
          webSources: spec.web_sources_used ?? [],
        };
      },
      evaluate: async (spec, _iteration, sources) =>
        evaluateWithCritic({
          brand: ctx.brand,
          role: "art_director",
          deliverable: spec,
          tokens,
          webSourcesUsed: sources,
          requireWebData: false,
          deadline: ctx.deadline,
        }),
    });
    briefWithArt = {
      ...(base.brief ?? {}),
      "Plano agencia": JSON.stringify(artLoop.deliverable),
      "Calificación crítico": `${copyLoop.evaluation.score}/10 (copy) · ${artLoop.evaluation.score}/10 (arte)`,
    };
  } else {
    copy = await execute(ctx, "copy", {
      piece: { ...base, script: String(script) },
    });
  }

  const draft = {
    ...base,
    brief: briefWithArt,
    script: String(script),
    ...copy,
  } as Piece;
  const grades = productionGrades(ctx.brand, draft);
  const blockers = {
    designer: grades.designer.pending.includes("estructura de carrusel")
      ? "El carrusel no tiene láminas completas y legibles. Ajusta el guion antes de continuar."
      : null,
    video: null,
    smm: grades.smm.pending.length
      ? "Los textos requieren ajustes antes de revisión. " +
        grades.smm.pending.join(", ") +
        "."
      : null,
  };
  const scores = (["designer", "video", "smm"] as const).flatMap((key) =>
    ctx.agents.some((a) => a.key === key && a.is_active)
      ? [
          {
            brand_id: ctx.brand.id,
            piece_id: base.id ?? null,
            requested_by: ctx.user,
            daily_lease: ctx.lease ?? null,
            status: blockers[key] ? "failed" : "succeeded",
            error_message: blockers[key],
            agent_key: key,
            model_used: "Control local",
            input_status: "copy_ready",
            output_stage: "quality",
            duration_ms: 0,
            tokens_input: 0,
            tokens_output: 0,
            cost_usd: 0,
            output: { evaluacion: grades[key] },
            output_preview: grades[key].preview,
          },
        ]
      : [],
  );
  if (scores.length) {
    const { error } = await ctx.db.from("agent_runs").insert(scores);
    check(error, "No se pudieron registrar los controles de producción.");
  }
  const blocked = blockers.designer ?? blockers.smm;
  if (blocked) throw new ApiError(409, blocked);
  return {
    ...(briefWithArt ? { brief: briefWithArt } : {}),
    script: String(script),
    ...copy,
  };
}

async function draft(ctx: Context) {
  const { brand, db, date } = ctx;
  const { data: lease, error } = await db.rpc("claim_studio_day", {
    p_brand: brand.id,
    p_day: date,
  });
  check(error, "No se pudo reservar la generación diaria.");
  if (!lease) return null;
  ctx.lease = lease;
  try {
    const ideas = await research(ctx);
    const answer = await execute(ctx, "director", { ideas });
    const brief = direction(answer);
    const copy = await expand(ctx, {
      ...brief,
      brand_id: brand.id,
      channels: media,
    });
    const issues = brandIssues(brand, { ...brief, ...copy });
    if (issues.length) throw new ApiError(409, issues.join(" "));
    const { data: id, error: commit } = await db.rpc("finish_studio_day", {
      p_brand: brand.id,
      p_day: date,
      p_lease: lease,
      p_ideas: ideas,
      p_index: answer.idea_index,
      p_draft: {
        ...brief,
        ...copy,
        applied_learning_ids: [...(ctx.applied ?? [])],
      },
    });
    check(commit, "No se pudo guardar la pieza para revisión.");
    if (!id) throw new ApiError(503, "No se confirmó la pieza.");
    return {
      id: String(id),
      brand: brand.name,
      title: brief.title,
      channels: media,
    };
  } catch (e) {
    await db
      .from("daily_jobs")
      .update({ state: "failed" })
      .eq("brand_id", brand.id)
      .eq("work_day", date)
      .eq("lease", lease)
      .eq("state", "running");
    throw e;
  }
}

export async function runDaily(user: string | null, brandSlug = "bravat") {
  const deadline = Date.now() + budgetMs;
  needModel();
  const db = serviceDatabase();
  const date = day();
  const [agents, { data, error }] = await Promise.all([
    team(db),
    db.from("brands").select("*").eq("active", true).eq("slug", brandSlug),
  ]);
  check(error, "No se pudieron consultar las marcas.");
  const brand = ((data ?? []) as Brand[]).find((b) => b.slug === brandSlug);
  if (!brand)
    throw new ApiError(
      409,
      `${brandSlug} no está disponible para generar piezas.`,
    );
  for (const key of dailyStages) getAgent(agents, key);
  let piece;
  try {
    piece = await draft({ db, brand, user, date, agents, deadline });
  } catch (error) {
    const message = brand.name + " · " + safe(error);
    console.warn("Studio · Generación diaria incompleta", message);
    throw new ApiError(502, message);
  }
  const message = piece
    ? "Pieza nueva para revisión en " + piece.brand + "."
    : "Las piezas de hoy ya se generaron o están en curso.";
  const email = piece ? await sendReviewEmail([piece]) : null;
  if (email?.status === "failed")
    console.warn("Studio · Falló el aviso de revisión.");
  return {
    ok: true,
    created: piece ? 1 : 0,
    failed: 0,
    message: [message, email?.message].filter(Boolean).join(" "),
  };
}

export async function runSelected(
  db: SupabaseClient,
  user: string,
  brandId: string,
  key: AgentKey,
  pieceId?: string,
) {
  const deadline = Date.now() + budgetMs;
  needModel();
  if (key === "smm")
    throw new ApiError(409, "La publicación automática está desactivada.");
  const [agents, brandRow] = await Promise.all([
    team(db),
    db.from("brands").select("*").eq("id", brandId).eq("active", true).single(),
  ]);
  if (brandRow.error || !brandRow.data)
    throw new ApiError(409, "La marca no está disponible.");
  const ctx: Context = {
    db,
    user,
    agents,
    brand: brandRow.data,
    date: day(),
    deadline,
  };
  if (key === "researcher" && !pieceId) {
    const ideas = await research(ctx);
    const { error } = await db.from("trends").insert(
      ideas.map((i) => ({
        ...i,
        source_url: "",
        channel_fit: media,
        brand_id: brandId,
      })),
    );
    check(error, "No se pudieron guardar las ideas.");
    return { ok: true as const };
  }
  if (!pieceId) throw new ApiError(400, "Selecciona una pieza.");
  const row = await db
    .from("content_pieces")
    .select("*")
    .eq("id", pieceId)
    .eq("brand_id", brandId)
    .single();
  const piece = row.data as Piece;
  if (
    row.error ||
    !piece ||
    piece.is_sample ||
    piece.assigned_agent_key !== key ||
    !(
      piece.status === "changes_requested" ||
      (piece.status === "idea" && key === "director")
    ) ||
    !["director", "creator", "copy", "designer", "video"].includes(key)
  )
    throw new ApiError(
      409,
      "La etapa actual de esta pieza no admite esa tarea.",
    );
  const isEdit = piece.status === "changes_requested";
  const input: Omit<Input, "date"> = {
    piece,
    note: isEdit ? piece.reviewer_notes : undefined,
  };
  if (key === "director" && piece.trend_id) {
    const trend = await db
      .from("trends")
      .select("title,summary,hook_suggestion,impact_score")
      .eq("id", piece.trend_id)
      .eq("brand_id", brandId)
      .single();
    if (trend.data) input.ideas = [trend.data as Trend];
  }
  await prepare(ctx, getAgent(ctx.agents, key), piece);
  const result = await execute(ctx, key, input);
  let patch: Partial<Piece>;
  if (key === "director") {
    patch = direction(result);
    if (!isEdit)
      patch = { ...patch, ...(await expand(ctx, { ...piece, ...patch })) };
  } else if (key === "designer") {
    patch = {
      brief: {
        ...piece.brief,
        "Indicaciones de diseño": String(result.design_notes),
        ...(result.visual as Record<string, string>),
      },
    };
  } else if (key === "video" && piece.format !== "reel_video") {
    patch = {
      brief: {
        ...piece.brief,
        "Guion de video complementario": String(result.script),
      },
    };
  } else {
    patch = result as Partial<Piece>;
  }
  if (ctx.web)
    patch.brief = {
      ...(patch.brief ?? piece.brief),
      ...sourceBrief(ctx.web, piece.brief),
    };
  const updated = await db
    .from("content_pieces")
    .update({
      ...patch,
      applied_learning_ids: [
        ...new Set([
          ...(piece.applied_learning_ids ?? []),
          ...(ctx.applied ?? []),
        ]),
      ],
      status: "pending_approval",
      assigned_agent_key: null,
    })
    .eq("id", piece.id)
    .eq("brand_id", brandId)
    .eq("status", piece.status)
    .eq("updated_at", piece.updated_at)
    .select("id")
    .maybeSingle();
  if (updated.error || !updated.data)
    throw new ApiError(
      409,
      "La pieza cambió o no se pudo guardar. Actualiza la bandeja.",
    );
  const email = await sendReviewEmail([
    {
      id: piece.id,
      brand: ctx.brand.name,
      title: patch.title ?? piece.title,
      channels: piece.channels,
    },
  ]);
  return {
    ok: true as const,
    warning: email.status === "failed" ? email.message : undefined,
  };
}
