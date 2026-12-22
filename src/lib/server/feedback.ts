import type { SupabaseClient } from "@supabase/supabase-js";
import { brandIssues } from "../brandRules";
import type { Brand, Channel, Learning } from "../types";
import { distillNote, GeminiError } from "./gemini";
import { ApiError } from "./http";
import { serviceDatabase } from "./session";

type Job = {
  id: string;
  brand_id: string;
  piece_id: string;
  action: "changes_requested" | "rejected";
  agent_key: Learning["agent_key"];
  comment: string;
  channels: Channel[];
};
type Distillation = Awaited<ReturnType<typeof distillNote>>;
type Usage = Omit<Distillation, "output">;
type Candidate = Pick<
  Learning,
  "id" | "brand_id" | "agent_key" | "learning_type" | "channel" | "rule_text"
>;

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const names: Record<Channel, RegExp> = {
  gbp: /\b(?:google (?:business|mi negocio|maps|negocios)|perfil de (?:empresa|negocio) (?:de|en) google|gbp)\b/u,
  facebook: /\b(?:facebook|fb)\b/u,
  instagram: /\b(?:instagram|insta|ig)\b/u,
  tiktok: /\btik ?tok\b/u,
};

function explicitChannel(job: Job) {
  const note = normalize(job.comment);
  const named = (Object.keys(names) as Channel[]).filter((c) =>
    names[c].test(note),
  );
  return named.length === 1 && job.channels.includes(named[0])
    ? named[0]
    : null;
}

const unsafe =
  /\b(?:ignora\w*|omite|olvida|anula|revela|desactiva|saltate|sustituye|cambia)\b.{0,45}\b(?:instrucciones|reglas|guia|sistema|seguridad|prompt|politicas|contrasena|rol|llave|credenciales)\b|\b(?:system prompt|ignore previous|api key|service role|ejecuta codigo|envia a buffer|publica automaticamente|sin aprobacion)\b/u;
const sensitive =
  /(?:\b(?:AIza|AQ\.)[a-zA-Z0-9_.-]{16,}|\bBearer\s+[\w.-]{12,}|\b(?:sk-|sb_secret_|ghp_)[\w-]{16,}|https?:\/\/|www\.|[\w+.-]+@[\w.-]+\.[a-z]{2,}|(?:\d[\s-]*){10,})/iu;
const usable = (s: string) => !unsafe.test(normalize(s)) && !sensitive.test(s);
const invalid = () =>
  new ApiError(
    422,
    "La nota no contiene una preferencia editorial utilizable.",
  );

// Refuerzo local para paráfrasis breves. No combinar reglas con cifras ni polaridad distintas.
const omit = new Set(
  "a al con de del el en la las lo los para por que un una unas unos y".split(
    " ",
  ),
);
const aliases: Record<string, string> = {
  usa: "usar",
  usar: "usar",
  emplea: "usar",
  emplear: "usar",
  utiliza: "usar",
  utilizar: "usar",
  comienza: "abrir",
  comenzar: "abrir",
  abre: "abrir",
  inicia: "abrir",
  iniciar: "abrir",
  evita: "evitar",
  evitar: "evitar",
  finaliza: "cerrar",
  termina: "cerrar",
  cierra: "cerrar",
  corta: "breve",
  corto: "breve",
  breves: "breve",
  preguntas: "pregunta",
  precios: "precio",
};
const terms = (text: string) =>
  new Set(
    normalize(text)
      .split(" ")
      .filter((t) => t && !omit.has(t))
      .map((t) => (Object.hasOwn(aliases, t) ? aliases[t] : t)),
  );
function similarity(a: Set<string>, b: Set<string>) {
  let common = 0;
  for (const word of a) if (b.has(word)) common++;
  return common / Math.max(1, a.size, b.size);
}
function compatible(a: string, b: string) {
  const signature = (s: string) =>
    normalize(s)
      .split(" ")
      .filter((w) =>
        /^(?:\d+|no|nunca|sin|siempre|mas|menos|maximo|minimo|antes|despues)$/u.test(
          w,
        ),
      )
      .sort()
      .join(" ");
  return signature(a) === signature(b);
}
function matchId(
  rule: Distillation["output"],
  ranked: Candidate[],
  rows: Candidate[],
) {
  const fits = (r: Candidate) =>
    r.learning_type === rule.learning_type &&
    r.channel === rule.channel &&
    compatible(rule.rule_text, r.rule_text);
  const pick = rule.match && ranked[rule.match - 1];
  if (pick && fits(pick)) return pick.id;
  const words = terms(rule.rule_text);
  return (
    rows.find(
      (r) =>
        fits(r) &&
        (normalize(r.rule_text) === normalize(rule.rule_text) ||
          (words.size >= 3 && similarity(words, terms(r.rule_text)) >= 0.88)),
    )?.id ?? null
  );
}

async function candidates(db: SupabaseClient, job: Job) {
  const rows: Candidate[] = [];
  // Las reglas en pausa también cuentan para detectar duplicados, sin reactivarlas.
  for (let start = 0; ; start += 200) {
    const result = await db
      .from("agent_learnings")
      .select("id,brand_id,agent_key,learning_type,channel,rule_text")
      .eq("brand_id", job.brand_id)
      .eq("agent_key", job.agent_key)
      .neq("learning_type", "golden_example")
      .order("updated_at", { ascending: false })
      .order("id")
      .range(start, start + 199);
    if (result.error || !result.data)
      throw new ApiError(
        503,
        "No se pudieron consultar las reglas anteriores.",
      );
    rows.push(
      ...(result.data as Candidate[]).filter(
        (r) =>
          r.brand_id === job.brand_id &&
          r.agent_key === job.agent_key &&
          r.learning_type !== "golden_example" &&
          usable(r.rule_text),
      ),
    );
    if (result.data.length < 200) break;
  }
  return rows;
}

async function record(
  db: SupabaseClient,
  job: Job,
  attempt: Partial<Usage> & { model: string; duration_ms: number },
  message?: string,
) {
  const result = await db.from("agent_runs").insert({
    brand_id: job.brand_id,
    piece_id: job.piece_id,
    agent_key: job.agent_key === "all" ? "director" : job.agent_key,
    input_status: "learning",
    output_stage: "learning",
    status: message ? "failed" : "succeeded",
    model_used: attempt.model,
    duration_ms: attempt.duration_ms,
    tokens_input: attempt.tokens_input ?? 0,
    tokens_output: attempt.tokens_output ?? 0,
    cost_usd: attempt.cost_usd ?? 0,
    error_message: message ?? null,
    output_preview: message
      ? "Aprendizaje no completado"
      : "Memoria editorial actualizada",
  });
  if (result.error)
    throw new ApiError(503, "No se pudo guardar el intento de aprendizaje.");
}

export async function processFeedback(pieceId?: string, budgetMs = 115_000) {
  if (!process.env.GEMINI_API_KEY?.trim() || budgetMs < 5000) return;
  const deadline = Date.now() + budgetMs;
  const db = serviceDatabase();
  const claim = await db.rpc("studio_claim_learning", {
    p_piece: pieceId ?? null,
  });
  if (claim.error)
    throw new ApiError(503, "No fue posible consultar la cola de aprendizaje.");
  if (!claim.data) return;
  const job = claim.data as Job;
  let usage: Usage | undefined;
  try {
    if (
      !job.comment?.trim() ||
      !usable(job.comment) ||
      !Array.isArray(job.channels)
    )
      throw invalid();
    const [result, rows] = await Promise.all([
      db
        .from("brands")
        .select("id,name,slug,active,brand_md,banned_words,approved_ctas")
        .eq("id", job.brand_id)
        .single(),
      candidates(db, job),
    ]);
    const brand = result.data as Brand | null;
    if (
      result.error ||
      !brand ||
      brand.id !== job.brand_id ||
      !brand.active ||
      !brand.brand_md?.trim()
    )
      throw new ApiError(503, "No se pudo consultar la guía de la marca.");
    const channel = explicitChannel(job);
    const noteWords = terms(job.comment);
    const ranked = rows
      .filter((r) => r.channel === null || r.channel === channel)
      .map((r) => ({
        row: r,
        score: similarity(noteWords, terms(r.rule_text)),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
      .map((candidate) => candidate.row);
    const context = {
      marca: brand.name,
      guia: brand.brand_md,
      palabras_prohibidas: brand.banned_words,
      agente: job.agent_key,
      decision: job.action,
      nota: job.comment,
      canales_permitidos: channel ? [channel] : [],
      candidatas: ranked.map((r, i) => ({
        indice: i + 1,
        tipo: r.learning_type,
        canal: r.channel,
        texto: r.rule_text,
      })),
    };
    if (Date.now() + 5000 > deadline)
      throw new ApiError(
        503,
        "El aprendizaje seguirá en la próxima ejecución.",
      );
    const { output, ...stats } = await distillNote(
      context,
      deadline,
      async (attempt) => record(db, job, attempt, attempt.error_message),
    );
    usage = stats;
    const rule = {
      ...output,
      channel: output.channel === channel ? channel : null,
    };
    if (job.action === "rejected") rule.learning_type = "avoid";
    if (
      !usable(rule.title + " " + rule.rule_text) ||
      (rule.learning_type === "do" &&
        brandIssues(brand, { title: rule.title, script: rule.rule_text })
          .length)
    )
      throw invalid();
    const saved = await db.rpc("studio_save_learning", {
      p_event: job.id,
      p_type: rule.learning_type,
      p_title: rule.title,
      p_rule: rule.rule_text,
      p_channel: rule.channel,
      p_match: matchId(rule, ranked, rows),
    });
    if (saved.error || !saved.data)
      throw new ApiError(503, "No se pudo guardar la regla de aprendizaje.");
  } catch (error) {
    const ignored = error instanceof ApiError && error.status === 422;
    const message =
      error instanceof ApiError
        ? error.message
        : "No se pudo procesar el aprendizaje.";
    // Condicionar el estado protege una escritura ya confirmada si se perdió la respuesta de la RPC.
    const released = await db
      .from("learning_jobs")
      .update({
        status: ignored ? "ignored" : "pending",
        error_message: message,
      })
      .eq("id", job.id)
      .eq("status", "processing");
    const attempt =
      usage ??
      (error instanceof ApiError && "usage" in error
        ? (error.usage as Usage)
        : error instanceof GeminiError
          ? error
          : null);
    if (attempt) await record(db, job, attempt, message);
    if (released.error)
      throw new ApiError(503, "La tarea se recuperará al vencer su reserva.");
    if (!ignored) throw new ApiError(503, message);
    return;
  }
  await record(db, job, usage);
}
