import { writeFileSync } from "node:fs";
import { makeSeed } from "../src/data/seed";

// Referencia de invierno al mediodía en Tijuana. Solo sirve para obtener los
// intervalos. El SQL usa la fecha de la transacción y calcula el horario local.
const base = new Date("2026-01-20T20:00:00.000Z");
const reference = Date.parse("2026-01-20T00:00:00.000Z");
const data = makeSeed(base);
const textArrays = new Set([
  "channels",
  "channel_fit",
  "hashtags",
  "banned_words",
  "approved_ctas",
]);

function literal(value: string) {
  return "'" + value.replaceAll("'", "''") + "'";
}

function localDate(value: string) {
  const delta = (Date.parse(value + "T00:00:00Z") - reference) / 86400000;
  return delta === 0
    ? "hoy"
    : "(hoy " + (delta > 0 ? "+ " : "- ") + Math.abs(delta) + ")";
}

function field(key: string, value: unknown, row: Record<string, unknown>) {
  if (value === null) return "null";
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  if (Array.isArray(value) && textArrays.has(key))
    return "array[" + value.map(literal).join(",") + "]::text[]";
  if (typeof value === "object")
    return literal(JSON.stringify(value)) + "::jsonb";
  if (typeof value !== "string")
    throw new Error("Dato de ejemplo inválido en " + key);
  if (key === "target_date" || key === "recorded_at") return localDate(value);
  if (key.endsWith("_at") || key === "scheduled_for") {
    if (
      key === "scheduled_for" ||
      key === "published_at" ||
      (key === "updated_at" && row.published_at === value) ||
      (key === "created_at" && row.output_stage === "published")
    ) {
      const local = new Date(Date.parse(value) - 8 * 3600000).toISOString();
      return (
        "(" +
        localDate(local.slice(0, 10)) +
        " + time '" +
        local.slice(11, 16) +
        "') at time zone 'America/Tijuana'"
      );
    }
    const hours = (base.getTime() - Date.parse(value)) / 3600000;
    return "now() - interval '" + hours + " hours'";
  }
  return literal(value);
}

function insert<T extends Record<string, unknown>>(table: string, rows: T[]) {
  const keys = Object.keys(rows[0]);
  const values = rows.map(
    (row) => "  (" + keys.map((k) => field(k, row[k], row)).join(", ") + ")",
  );
  return [
    "insert into public." + table + " (" + keys.join(", ") + ") values",
    values.join(",\n"),
    "on conflict do nothing;\n",
  ].join("\n");
}

const sql = [
  "-- Generado con npm run seed:sql a partir de data/seed.ts.",
  "-- En un proyecto nuevo, aplica todas las migraciones en orden. Esta semilla no crea usuarios.",
  "-- Para iniciar sin datos de demostración, cambia incluir_ejemplos a false antes de la primera ejecución.",
  "-- Ninguna aprobación de ejemplo proviene de una cuenta real. No se contactan servicios externos.",
  "begin;",
  "do $studio_seed$",
  "declare",
  "  incluir_ejemplos boolean := true;",
  "  hoy date := (now() at time zone 'America/Tijuana')::date;",
  "begin",
  insert("brands", data.brands),
  insert("agents", data.agents),
  "perform public.studio_seed_bravat_learnings();",
  "if incluir_ejemplos then",
  insert(
    "trends",
    data.trends.map((row) => ({ ...row, is_sample: true })),
  ),
  insert(
    "content_pieces",
    data.pieces.map((row) => ({ hooks_ab: {}, ...row, is_sample: true })),
  ),
  insert("approval_events", data.events),
  insert("agent_runs", data.runs),
  insert("channel_metrics", data.metrics),
  "end if;",
  "end;",
  "$studio_seed$;",
  "commit;",
  "",
].join("\n");
writeFileSync("supabase/seed.sql", sql, "utf8");
