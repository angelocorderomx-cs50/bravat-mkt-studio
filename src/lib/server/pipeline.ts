import type { SupabaseClient } from "@supabase/supabase-js";
import { day } from "../studio";
import { editorialDay } from "../editorial";
import { brandIssues } from "../brandRules";
import type { Agent, AgentKey, Brand, Channel, Piece, Trend } from "../types";
import { sendReviewEmail } from "../email";
import { generateStage, GeminiOutputError, type Idea } from "./gemini";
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
};
const media: Channel[] = ["gbp", "facebook", "instagram", "tiktok"];
const dailyStages: AgentKey[] = ["researcher", "director", "creator", "copy"];
const configuredModel = () =>
  process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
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
  const focus = lease ? editorialDay(brand, date) : null;
  const agent = !focus
    ? baseAgent
    : {
        ...baseAgent,
        system_prompt: [
          baseAgent.system_prompt,
          "Pilar editorial para hoy: " + focus.name + ". " + focus.advice,
          "Usa esa línea editorial en las tres ideas y conserva el pilar elegido en el brief y las adaptaciones.",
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
  const started = Date.now();
  const { data: run, error } = await db
    .from("agent_runs")
    .insert({
      brand_id: brand.id,
      piece_id: input.piece?.id ?? null,
      daily_lease: lease ?? null,
      agent_key: key,
      requested_by: user,
      status: "running",
      input_status: input.piece?.status ?? null,
      model_used:
        agent.model_name.startsWith("gemini-") &&
        agent.model_name !== "gemini-2.5-flash"
          ? agent.model_name
          : configuredModel(),
    })
    .select("id")
    .single();
  check(error, "No se pudo iniciar el registro del agente.");
  if (!run) throw new ApiError(503, "Falta el registro del agente.");
  try {
    const { model, output, fallbackStatus, ...usage } = await generateStage(
      agent,
      brand,
      {
        ...input,
        date,
      },
    );
    const { error: writeError } = await db
      .from("agent_runs")
      .update({
        ...usage,
        model_used: model,
        output,
        status: "succeeded",
        output_stage: input.note ? "pending_approval" : stage[key],
        output_preview: (
          (fallbackStatus
            ? `Hydrogen HTTP ${fallbackStatus} · Respaldo Flash-Lite · `
            : "") +
          String(
            output.title ??
              output.script ??
              output.cta ??
              output.design_notes ??
              "Ideas de contenido",
          )
        ).slice(0, 240),
      })
      .eq("id", run.id)
      .eq("status", "running");
    check(writeError, "No se pudo registrar el resultado de Gemini.");
    return output;
  } catch (problem) {
    const usage =
      problem instanceof GeminiOutputError ? problem.usage : undefined;
    await db
      .from("agent_runs")
      .update({
        status: "failed",
        error_message: safe(problem),
        duration_ms: Date.now() - started,
        ...(usage
          ? {
              model_used: usage.model,
              tokens_input: usage.tokens_input,
              tokens_output: usage.tokens_output,
              cost_usd: usage.cost_usd,
            }
          : {}),
      })
      .eq("id", run.id)
      .eq("status", "running");
    throw problem;
  }
}

async function research(ctx: Context) {
  const { data, error } = await ctx.db
    .from("content_pieces")
    .select("title")
    .eq("brand_id", ctx.brand.id)
    .order("created_at", { ascending: false })
    .limit(14);
  check(error, "No se pudo consultar el historial de la marca.");
  const output = await execute(ctx, "researcher", {
    recent: (data ?? []).map((p) => p.title),
  });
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
  const { script } = await execute(ctx, "creator", { piece: base });
  const copy = await execute(ctx, "copy", {
    piece: { ...base, script: String(script) },
  });
  return { script: String(script), ...copy };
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
      p_draft: { ...brief, ...copy },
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

export async function runDaily(user: string | null) {
  needModel();
  const db = serviceDatabase();
  const date = day();
  const [agents, { data, error }] = await Promise.all([
    team(db),
    db
      .from("brands")
      .select("*")
      .eq("active", true)
      .in("slug", ["bravat", "grupo-corca"]),
  ]);
  check(error, "No se pudieron consultar las marcas.");
  const brands = (data ?? []) as Brand[];
  if (!brands.length)
    throw new ApiError(409, "No hay marcas activas para generar piezas.");
  for (const key of dailyStages) getAgent(agents, key);
  // Los dos recorridos son independientes. Dentro de cada marca el orden es estricto.
  const results = await Promise.allSettled(
    brands.map((brand) => draft({ db, brand, user, date, agents })),
  );
  const pieces = results.flatMap((r) =>
    r.status === "fulfilled" && r.value ? [r.value] : [],
  );
  const errors = results.flatMap((r, i) =>
    r.status === "rejected" ? [brands[i].name + " · " + safe(r.reason)] : [],
  );
  const message = pieces.length
    ? "Piezas nuevas para revisión en " +
      pieces.map((p) => p.brand).join(" y ") +
      "."
    : errors.length
      ? ""
      : "Las piezas de hoy ya se generaron o están en curso.";
  const email = pieces.length ? await sendReviewEmail(pieces) : null;
  if (email?.status === "failed")
    console.warn("Studio · Falló el aviso de revisión.");
  if (errors.length)
    console.warn("Studio · Generación diaria incompleta", errors);
  if (errors.length === brands.length)
    throw new ApiError(502, errors.join(" "));
  return {
    ok: true,
    created: pieces.length,
    failed: errors.length,
    message: [message, ...errors, email?.message].filter(Boolean).join(" "),
  };
}

export async function runSelected(
  db: SupabaseClient,
  user: string,
  brandId: string,
  key: AgentKey,
  pieceId?: string,
) {
  needModel();
  if (key === "smm")
    throw new ApiError(409, "La publicación automática está desactivada.");
  const [agents, brandRow] = await Promise.all([
    team(db),
    db.from("brands").select("*").eq("id", brandId).eq("active", true).single(),
  ]);
  if (brandRow.error || !brandRow.data)
    throw new ApiError(409, "La marca no está disponible.");
  const ctx: Context = { db, user, agents, brand: brandRow.data, date: day() };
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
  const updated = await db
    .from("content_pieces")
    .update({ ...patch, status: "pending_approval", assigned_agent_key: null })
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
