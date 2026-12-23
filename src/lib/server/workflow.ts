import { chooseBrief } from "../creative";
import { editMemory } from "./memory";
import { checkProgram, scheduleApproved } from "./bufferStudio";
import { logoReference } from "../logos";
import { timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import type { Action, Brand, Connections, Piece } from "../types";
import { brandIssues } from "../brandRules";
import type { updateBody } from "./contracts";
import { signReferences } from "./files";
import { ApiError } from "./http";
import { serviceDatabase } from "./session";
import { needModel, runSelected } from "./pipeline";

type Result = { ok: true; warning?: string };
export function configuration(): Connections {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    resend: Boolean(process.env.RESEND_API_KEY?.trim()),
    emailReady: Boolean(
      process.env.EMAIL_FROM?.trim() &&
      process.env.REVIEWER_EMAIL?.trim() &&
      process.env.NEXT_PUBLIC_APP_URL?.trim(),
    ),
    cron: Boolean(process.env.CRON_SECRET?.trim()),
    storage: "Supabase",
    publisher: process.env.BUFFER_API_KEY?.trim() ? "Buffer · Bravat" : "",
  };
}

export function authenticateHook(request: Request) {
  const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
  if (!/^[!-~]{32,256}$/.test(secret))
    throw new ApiError(503, "El webhook opcional está desactivado.");
  const value = Buffer.from(request.headers.get("x-webhook-secret") ?? "");
  const expected = Buffer.from(secret);
  if (value.length !== expected.length || !timingSafeEqual(value, expected))
    throw new ApiError(401, "Credencial de webhook inválida.");
}

export async function mutate(
  userId: string,
  role: string,
  action: Action,
): Promise<Result> {
  if (action.type === "review" && role !== "supervisor" && role !== "admin")
    throw new ApiError(403, "Se requiere el perfil de Admin o Director.");
  const db = serviceDatabase();
  if (action.type === "design") {
    if (role !== "admin" && role !== "supervisor")
      throw new ApiError(403, "Acceso restringido.");
    const [original, config] = await Promise.all([
      db
        .from("content_pieces")
        .select("brief,status")
        .eq("id", action.piece_id)
        .eq("brand_id", action.brand_id)
        .eq("status", "pending_approval")
        .eq("updated_at", action.expected_updated_at)
        .eq("is_sample", false)
        .maybeSingle(),
      db
        .from("brands")
        .select("*")
        .eq("id", action.brand_id)
        .eq("active", true)
        .maybeSingle(),
    ]);
    if (!original.data || !config.data || config.error || original.error)
      throw new ApiError(409, "Actualiza la pieza para elegir un diseño.");
    const patch = chooseBrief(
      original.data,
      action.composition,
      action.variation,
      action.headline,
    );
    const issues = brandIssues(config.data as Brand, { brief: patch });
    if (issues.length) throw new ApiError(400, issues.join(" "));
    const { data, error } = await db.rpc("studio_choose_design", {
      p_user_id: userId,
      p_brand_id: action.brand_id,
      p_piece_id: action.piece_id,
      p_version: action.expected_updated_at,
      p_patch: patch,
    });
    if (error || data !== true)
      throw new ApiError(
        409,
        error?.code === "P0001"
          ? error.message
          : "La pieza cambió. Actualiza y vuelve a elegir.",
      );
    return { ok: true };
  }
  if (action.type === "learning") {
    if (role !== "admin" && role !== "supervisor")
      throw new ApiError(403, "Acceso restringido.");
    return editMemory(db, action);
  }
  if (action.type === "dispatch")
    return runSelected(
      db,
      userId,
      action.brand_id,
      action.agent_key,
      action.piece_id,
    );
  const producing =
    action.type === "convert" ||
    (action.type === "review" && action.action === "changes_requested");
  if (action.type === "convert") needModel();
  if (
    action.type === "agent" &&
    action.key !== "smm" &&
    !/^gemini-[a-z0-9][a-z0-9.-]{0,125}$/.test(action.model_name)
  )
    throw new ApiError(400, "Indica un modelo válido de Gemini.");
  let reviewedBrand: Brand | undefined;
  if (action.type === "review" && action.action === "approved") {
    const current = await db
      .from("content_pieces")
      .select("*")
      .eq("id", action.piece_id)
      .eq("status", action.already_approved ? "approved" : "pending_approval")
      .eq("updated_at", action.expected_updated_at)
      .maybeSingle();
    if (current.error || !current.data)
      throw new ApiError(
        409,
        "La pieza cambió. Actualiza la bandeja antes de decidir.",
      );
    const piece = current.data as Piece;
    const config = await db
      .from("brands")
      .select("*")
      .eq("id", piece.brand_id)
      .eq("active", true)
      .single();
    if (config.error || !config.data)
      throw new ApiError(
        409,
        "No se pudo verificar la guía vigente de la marca.",
      );
    const currentBrand = config.data as Brand;
    reviewedBrand = currentBrand;
    if (action.program) checkProgram(currentBrand, piece, action);
    const issues = brandIssues(currentBrand, piece);
    const ref = logoReference(currentBrand, piece);
    if (!ref) issues.push("Falta el logo de la marca en Guía de marca.");
    if (piece.video_url && !action.video_logo_confirmed)
      issues.push("Confirma que el video final ya incluye el logo.");
    if (ref?.startsWith("storage://")) await signReferences(db, [ref]);
    if (issues.length)
      throw new ApiError(
        409,
        "Corrige la pieza antes de aprobarla. " + issues.join(" "),
      );
    if (action.already_approved) {
      if (!action.program)
        throw new ApiError(400, "Selecciona la forma de envío.");
      const checked = await db.rpc("studio_can_publish", {
        p_id: piece.id,
        p_version: action.expected_updated_at,
      });
      if (checked.error || checked.data !== true)
        throw new ApiError(
          409,
          "Verifica la aprobación y los envíos existentes antes de publicar.",
        );
      // Una segunda persona puede programar la versión aprobada sin volver a acreditarse la decisión.
      return scheduleApproved(db, userId, piece, currentBrand, action);
    }
  }
  const { data, error } = await db.rpc("studio_action", {
    p_user_id: userId,
    p_action: action,
  });
  if (error?.code === "P0001") throw new ApiError(409, error.message);
  if (error || !data)
    throw new ApiError(503, "No se pudo guardar la operación en Supabase.");
  if (
    action.type === "review" &&
    action.action === "approved" &&
    action.program &&
    reviewedBrand
  ) {
    try {
      return await scheduleApproved(
        db,
        userId,
        data as Piece,
        reviewedBrand,
        action,
      );
    } catch {
      return {
        ok: true,
        warning:
          "Aprobación guardada. Verifica la cola de Buffer antes de realizar un envío manual.",
      };
    }
  }
  if (producing) {
    const p = data as Piece;
    if (!p.assigned_agent_key)
      throw new ApiError(409, "La pieza no tiene responsable.");
    try {
      return await runSelected(
        db,
        userId,
        p.brand_id,
        p.assigned_agent_key,
        p.id,
      );
    } catch (error) {
      const reason =
        error instanceof ApiError
          ? error.message
          : "No se pudo completar la tarea.";
      return {
        ok: true,
        warning:
          "Solicitud guardada. " +
          reason +
          " Puedes reintentar desde el tablero.",
      };
    }
  }

  return { ok: true };
}

// Interfaz opcional para aceptar el resultado de una tarea externa previamente autorizada.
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
  const { data, error } = await db.rpc("agent_update", { p_payload: payload });
  if (error?.code === "P0001") throw new ApiError(409, error.message);
  if (error || !data)
    throw new ApiError(503, "No se pudo registrar el resultado del agente.");
  return { ok: true };
}
