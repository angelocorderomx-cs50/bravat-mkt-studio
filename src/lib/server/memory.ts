import type { SupabaseClient } from "@supabase/supabase-js";
import { learningContext, learningPatch, type MemoryEdit } from "../learning";
import type { AgentKey, Channel, Learning } from "../types";
import { ApiError } from "./http";

export async function readMemory(
  db: SupabaseClient,
  brandId: string,
  agent: AgentKey,
  channels: Channel[],
  pieceId?: string,
) {
  const rows: Learning[] = [];
  const agentKeys = agent === "copy" ? ["all", agent, "smm"] : ["all", agent];
  for (let start = 0; ; start += 200) {
    const result = await db
      .from("agent_learnings")
      .select(
        "id,brand_id,agent_key,channel,learning_type,rule_text,is_active,is_promoted,occurrences,confidence,created_at,source_piece_id",
      )
      .eq("brand_id", brandId)
      .eq("is_active", true)
      .in("agent_key", agentKeys)
      .order("id")
      .range(start, start + 199);
    if (result.error || !result.data)
      throw new ApiError(503, "No se pudo leer la memoria editorial.");
    rows.push(...(result.data as Learning[]));
    if (result.data.length < 200) break;
  }
  return learningContext(rows, brandId, agent, channels, pieceId);
}
export async function editMemory(db: SupabaseClient, action: MemoryEdit) {
  const query = await db
    .from("agent_learnings")
    .select("*")
    .eq("brand_id", action.brand_id)
    .eq("id", action.id)
    .eq("updated_at", action.expected_updated_at)
    .maybeSingle();
  if (query.error || !query.data)
    throw new ApiError(409, "La regla cambió. Actualiza la lista.");
  const row = query.data as Learning;
  let patch;
  try {
    patch = learningPatch(row, action);
  } catch {
    throw new ApiError(400, "Revisa la regla y su longitud.");
  }
  if (
    patch &&
    (("is_promoted" in patch && patch.is_promoted) ||
      (row.is_promoted && "is_active" in patch && patch.is_active))
  ) {
    const result = await db
      .from("agent_learnings")
      .select("agent_key,channel")
      .eq("brand_id", action.brand_id)
      .eq("is_active", true)
      .eq("is_promoted", true)
      .neq("learning_type", "golden_example")
      .neq("id", row.id);
    if (result.error || !result.data)
      throw new ApiError(503, "No se pudieron verificar las reglas fijas.");
    const agents = [
      "researcher",
      "director",
      "creator",
      "copy",
      "designer",
      "video",
      "smm",
    ];
    if (
      row.learning_type !== "golden_example" &&
      agents.some((a) => {
        const fits = (k: string) =>
          k === "all" || k === a || (a === "copy" && k === "smm");
        return (
          fits(row.agent_key) &&
          result.data.filter((r) => fits(r.agent_key)).length >= 10
        );
      })
    )
      throw new ApiError(
        409,
        "Ya hay diez reglas obligatorias para ese agente. Desfija una para continuar.",
      );
  }
  const table = db.from("agent_learnings");
  const saved = await (patch ? table.update(patch) : table.delete())
    .eq("brand_id", action.brand_id)
    .eq("id", action.id)
    .eq("updated_at", action.expected_updated_at)
    .select("id")
    .maybeSingle();
  if (saved.error || !saved.data)
    throw new ApiError(409, "No se guardó el cambio. Actualiza la lista.");
  return { ok: true as const };
}
