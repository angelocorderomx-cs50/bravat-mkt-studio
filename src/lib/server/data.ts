import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Agent,
  Brand,
  Metric,
  Piece,
  Review,
  Run,
  StudioData,
  Trend,
} from "../types";
import { signArtwork } from "./files";
import { ApiError } from "./http";

async function readRows<T>(
  db: SupabaseClient,
  table: string,
  fields = "*",
): Promise<T[]> {
  const rows: T[] = [];
  let total = 0;
  do {
    const { data, count, error } = await db
      .from(table)
      .select(fields, rows.length ? {} : { count: "exact" })
      .order("id")
      .range(rows.length, rows.length + 499);
    if (error || !data)
      throw new ApiError(
        503,
        "No se pudieron cargar los registros del estudio.",
      );
    if (!data.length) break;
    rows.push(...(data as unknown as T[]));
    if (count !== null) total = count;
  } while (rows.length < total);
  return rows;
}

export async function studioData(db: SupabaseClient): Promise<StudioData> {
  const [brands, agents, pieces, trends, runs, events, metrics] =
    await Promise.all([
      readRows<Brand>(db, "brands"),
      readRows<Agent>(db, "agents"),
      readRows<Piece>(db, "content_pieces"),
      readRows<Trend>(db, "trends"),
      readRows<Run>(
        db,
        "agent_runs",
        "id,piece_id,brand_id,agent_key,status,model_used,tokens_input,tokens_output,cost_usd,duration_ms,error_message,output_preview,output_stage,created_at",
      ),
      readRows<Review>(
        db,
        "approval_events",
        "id,piece_id,reviewer_id,action,target_agent_key,comment,created_at",
      ),
      readRows<Metric>(db, "channel_metrics"),
    ]);
  await signArtwork(db, pieces);
  brands.sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
  agents.sort((a, b) => a.sort_order - b.sort_order);
  pieces.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  trends.sort((a, b) => b.impact_score - a.impact_score);
  runs.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  events.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return { brands, agents, pieces, trends, runs, events, metrics };
}
