import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Agent,
  AgentCriticLog,
  Brand,
  BrandDesignTokens,
  CompetitorIntel,
  Metric,
  Learning,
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

async function readOptionalRows<T>(
  db: SupabaseClient,
  table: string,
  fields = "*",
): Promise<T[]> {
  try {
    const { data, error } = await db
      .from(table)
      .select(fields)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error || !data) return [];
    return data as unknown as T[];
  } catch {
    return [];
  }
}

// El logo de una pieza aprobada puede ser una versión anterior al de su marca.
// Un archivo ausente impide usar ese logo, pero deja entrar al editor para reponerlo.
async function signLogos(db: SupabaseClient, brands: Brand[], pieces: Piece[]) {
  const owners = new Map<string, (Brand | Piece)[]>();
  for (const row of [...brands, ...pieces]) {
    const id = "brand_id" in row ? row.brand_id : row.id;
    const prefix = "storage://studio-art/" + id + "/logos/";
    if (!row.logo_path?.startsWith(prefix)) continue;
    const file = row.logo_path.slice(prefix.length);
    if (!/^[0-9a-f-]{36}\.png$/i.test(file)) continue;
    const path = id + "/logos/" + file;
    const group = owners.get(path) ?? [];
    group.push(row);
    owners.set(path, group);
  }
  const queue = [...owners.keys()];
  while (queue.length) {
    const { data, error } = await db.storage
      .from("studio-art")
      .createSignedUrls(queue.splice(0, 100), 3600);
    if (error || !data) continue;
    for (const item of data) {
      if (item.error || !item.path || !item.signedUrl) continue;
      for (const row of owners.get(item.path) ?? [])
        row.logo_url = item.signedUrl;
    }
  }
}

export async function studioData(db: SupabaseClient): Promise<StudioData> {
  const [
    brands,
    agents,
    pieces,
    trends,
    runs,
    events,
    metrics,
    learnings,
    jobs,
    criticLogs,
    competitorIntel,
    designTokens,
  ] = await Promise.all([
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
    readRows<Learning>(db, "agent_learnings"),
    readRows<{ id: string; status: string }>(db, "learning_jobs", "id,status"),
    readOptionalRows<AgentCriticLog>(db, "agent_critic_logs"),
    readOptionalRows<CompetitorIntel>(db, "competitor_intel"),
    readOptionalRows<BrandDesignTokens>(db, "brand_design_tokens"),
  ]);
  await Promise.all([signArtwork(db, pieces), signLogos(db, brands, pieces)]);
  brands.sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
  agents.sort((a, b) => a.sort_order - b.sort_order);
  pieces.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  trends.sort((a, b) => b.impact_score - a.impact_score);
  runs.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  events.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return {
    brands,
    agents,
    pieces,
    trends,
    runs,
    events,
    metrics,
    learnings,
    critic_logs: criticLogs,
    competitor_intel: competitorIntel,
    design_tokens: designTokens,
    pending_learning_events: jobs
      .filter((j) => ["pending", "processing"].includes(j.status))
      .map((j) => j.id),
    learned_events: jobs.filter((j) => j.status === "done").map((j) => j.id),
  };
}
