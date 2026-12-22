import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type {
  Action,
  Agent,
  Brand,
  Connections,
  Piece,
  Run,
  Trend,
} from "../types";
import type { updateBody } from "./contracts";
import { signArtwork, signReferences } from "./files";
import { ApiError } from "./http";
import { serviceDatabase } from "./session";

type Dispatch = Extract<Action, { type: "dispatch" }>;
type Result = { ok: true; warning?: string };
type Job = {
  run_id: string;
  brand: Brand;
  agent: Agent;
  piece: Piece | null;
  trend: Trend | null;
  scheduled_for: string | null;
};

function webhookSecret() {
  const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
  return /^[!-~]{32,256}$/.test(secret) ? secret : null;
}

function n8nSettings() {
  const secret = webhookSecret();
  if (!secret || !process.env.N8N_DISPATCH_URL) return null;
  try {
    const url = new URL(process.env.N8N_DISPATCH_URL);
    if (url.protocol === "https:" && !url.username && !url.password)
      return { url, secret };
  } catch {
    return null;
  }
  return null;
}

export function configuration(): Connections {
  const publisher = process.env.PUBLISHER_PROVIDER ?? "";
  const storage = process.env.VIDEO_STORAGE_PROVIDER ?? "";
  return {
    n8n: Boolean(n8nSettings()),
    publisher: ["Buffer", "Metricool", "Postiz"].includes(publisher)
      ? publisher
      : "",
    storage: ["Google Drive", "Cloudflare R2"].includes(storage) ? storage : "",
  };
}

export function authenticateHook(request: Request) {
  const secret = webhookSecret();
  if (!secret) throw new ApiError(503, "El webhook no está configurado.");
  const value = Buffer.from(request.headers.get("x-webhook-secret") ?? "");
  const expected = Buffer.from(secret);
  if (value.length !== expected.length || !timingSafeEqual(value, expected)) {
    throw new ApiError(401, "Credencial de webhook inválida.");
  }
}

async function rpc<T>(
  db: SupabaseClient,
  name: "dispatch_agent" | "agent_update" | "studio_action",
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error?.code === "P0001") throw new ApiError(409, error.message);
  if (error || !data)
    throw new ApiError(503, "No se pudo guardar la operación en Supabase.");
  return data as T;
}

function idempotencyKey(job: Job) {
  // Una publicación por versión, incluso si n8n recibió la petición pero se perdió su respuesta.
  const piece = job.piece;
  if (job.agent.key !== "smm" || !piece || piece.status === "published")
    return job.run_id;
  return [piece.id, piece.revision_count, piece.status].join("/");
}

async function dispatch(
  db: SupabaseClient,
  userId: string,
  action: Dispatch,
): Promise<Result> {
  const settings = n8nSettings();
  if (!settings)
    throw new ApiError(503, "Configura n8n antes de enviar la tarea.");
  const job = await rpc<Job>(db, "dispatch_agent", {
    p_user_id: userId,
    p_brand_id: action.brand_id,
    p_piece_id: action.piece_id ?? null,
    p_agent_key: action.agent_key,
    p_scheduled_for: action.scheduled_for ?? null,
  });
  try {
    if (job.piece) await signArtwork(db, [job.piece]);
    const response = await fetch(settings.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-secret": settings.secret,
        "Idempotency-Key": idempotencyKey(job),
      },
      body: JSON.stringify(job),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    return { ok: true };
  } catch (error) {
    const message =
      error instanceof ApiError
        ? error.message
        : "n8n no confirmó la recepción. Verifica la ejecución antes de volver a enviarla.";
    await rpc(db, "agent_update", {
      p_payload: {
        run_id: job.run_id,
        status: "failed",
        error_message: message,
      },
    });
    throw new ApiError(502, message);
  }
}

async function continueProduction(
  db: SupabaseClient,
  userId: string,
  piece: Piece,
): Promise<Result> {
  if (!piece.assigned_agent_key) return { ok: true };
  if (!n8nSettings())
    return {
      ok: true,
      warning:
        "Se guardó la tarea. Queda en espera hasta que conectes n8n y la envíes.",
    };
  try {
    return await dispatch(db, userId, {
      type: "dispatch",
      brand_id: piece.brand_id,
      piece_id: piece.id,
      agent_key: piece.assigned_agent_key,
    });
  } catch (error) {
    const reason =
      error instanceof ApiError
        ? error.message
        : "No se pudo enviar la siguiente tarea.";
    return { ok: true, warning: "Los cambios quedaron guardados. " + reason };
  }
}

export async function mutate(
  userId: string,
  role: string,
  action: Action,
): Promise<Result> {
  if (action.type === "review" && role !== "supervisor") {
    throw new ApiError(
      403,
      "Solo la supervisora puede decidir sobre una pieza.",
    );
  }
  const db = serviceDatabase();
  if (action.type === "dispatch") return dispatch(db, userId, action);
  const result = await rpc<Piece | Agent | Brand>(db, "studio_action", {
    p_user_id: userId,
    p_action: action,
  });
  if (action.type === "review" || action.type === "convert") {
    return continueProduction(db, userId, result as Piece);
  }
  return { ok: true };
}

/** Credencial de n8n: solo continúa una programación existente, jamás inicia una aprobación. */
export async function continueScheduled(action: Dispatch) {
  if (!action.piece_id || action.agent_key !== "smm" || action.scheduled_for) {
    throw new ApiError(
      403,
      "El webhook solo puede continuar una programación autorizada.",
    );
  }
  const db = serviceDatabase();
  const { data, error } = await db
    .from("agent_runs")
    .select("requested_by")
    .eq("brand_id", action.brand_id)
    .eq("piece_id", action.piece_id)
    .eq("agent_key", "smm")
    .eq("status", "succeeded")
    .eq("output_stage", "scheduled")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ApiError(503, "No se pudo validar la programación.");
  if (!data?.requested_by)
    throw new ApiError(403, "No hay una programación autorizada.");
  return dispatch(db, data.requested_by, action);
}

export async function updateAgent(
  payload: z.infer<typeof updateBody>,
): Promise<Result> {
  const db = serviceDatabase();
  if (payload.status === "succeeded") {
    const output = payload.output;
    if ("design_assets" in output)
      await signReferences(
        db,
        output.design_assets.map((asset) => asset.url),
      );
    if ("video_thumbnail_url" in output)
      await signReferences(db, [output.video_thumbnail_url]);
  }
  const run = await rpc<Run & { requested_by: string | null }>(
    db,
    "agent_update",
    { p_payload: payload },
  );
  if (
    run.status !== "succeeded" ||
    !run.piece_id ||
    !run.requested_by ||
    run.agent_key === "smm"
  ) {
    return { ok: true };
  }
  const { data: piece, error } = await db
    .from("content_pieces")
    .select("*")
    .eq("id", run.piece_id)
    .eq("brand_id", run.brand_id)
    .single();
  if (error || !piece)
    return {
      ok: true,
      warning: "Se guardó la salida. Revisa la siguiente tarea en el tablero.",
    };
  // Solo el camino de revisión humana puede entregar una pieza al SMM.
  if (
    ![
      "idea",
      "brief_ready",
      "script_ready",
      "copy_ready",
      "design_ready",
    ].includes(piece.status) ||
    piece.assigned_agent_key === "smm"
  )
    return { ok: true };
  return continueProduction(db, run.requested_by, piece);
}
