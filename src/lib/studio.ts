import type {
  AgentKey,
  Channel,
  Status,
  Format,
  Piece,
  StudioData,
} from "./types";
export const channels: Record<Channel, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  gbp: "Google Business",
};
export const keys = Object.keys(channels) as Channel[];
export const colors: Record<Channel, string> = {
  instagram: "#9b78d4",
  facebook: "#3a91cc",
  tiktok: "#25ae99",
  gbp: "#e8a14c",
};
export const stages: Record<Status, string> = {
  idea: "Idea",
  brief_ready: "Brief",
  script_ready: "Guion",
  copy_ready: "Copy",
  design_ready: "Diseño",
  video_ready: "Video",
  pending_approval: "Por aprobar",
  changes_requested: "En corrección",
  approved: "Aprobada",
  scheduled: "Programada",
  published: "Publicada",
  rejected: "Rechazada",
};
export const roles: Record<AgentKey, string> = {
  researcher: "Investigación",
  director: "Dirección",
  creator: "Contenido",
  copy: "Redacción",
  designer: "Diseño",
  video: "Video",
  smm: "Redes sociales",
};
export const formats: Record<Format, string> = {
  carousel: "Carrusel",
  single_image: "Imagen",
  reel_video: "Reel",
  text_post: "Texto",
  gbp_update: "Novedad de Google",
};
export const tz = "America/Tijuana";
export const day = (d: Date | string = new Date()) =>
  new Date(d).toLocaleDateString("sv-SE", { timeZone: tz });
export const add = (date: string, n: number) =>
  new Date(Date.parse(date + "T12:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export const monday = (d: string) =>
  add(d, -((new Date(d + "T12:00Z").getUTCDay() + 6) % 7));
export function dateLabel(date: string | null, long = false, clock = false) {
  if (!date) return "Sin fecha";
  const d = new Date(date.length === 10 ? date + "T12:00Z" : date);
  return d
    .toLocaleString("es-MX", {
      timeZone: tz,
      day: "numeric",
      month: long ? "long" : "short",
      ...(long ? { year: "numeric" } : {}),
      ...(clock
        ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
        : {}),
    })
    .replaceAll(".", "");
}
export function instant(local: string) {
  let v = Date.parse(local + "Z");
  const toLocal = (ms: number) =>
    day(new Date(ms)) +
    "T" +
    new Date(ms).toLocaleTimeString("en-GB", {
      timeZone: tz,
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
    });
  for (let i = 0; i < 3; i++)
    v += Date.parse(local + "Z") - Date.parse(toLocal(v) + "Z");
  return toLocal(v) === local ? new Date(v).toISOString() : null;
}
export const timeOf = (p: Piece) =>
  p.published_at || p.scheduled_for || p.target_date;
export const pieceDay = (p: Piece) => {
  const t = timeOf(p);
  return t && t.length > 10 ? day(t) : t;
};
export const dollars = (n: number, decimals = 2) =>
  "$" +
  n.toLocaleString("es-MX", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
export const rate =
  Number(process.env.NEXT_PUBLIC_USD_MXN) > 0
    ? Number(process.env.NEXT_PUBLIC_USD_MXN)
    : 18;
export const validAgent = (a: AgentKey, f: Format) =>
  a !== "smm" && a !== "researcher" &&
  (a !== "video" || f === "reel_video") &&
  (a !== "designer" || !["gbp_update", "text_post"].includes(f));
export const link = (s?: string | null) =>
  s && /^https:\/\//i.test(s) ? s : undefined;
export const artwork = (s?: string | null) =>
  s?.startsWith("/arte/")
    ? (globalThis as typeof globalThis & { studioArt?: Record<string, string> })
        .studioArt?.[s] || s
    : link(s);
export function scope(db: StudioData, id: string) {
  const pieces = db.pieces.filter((p) => p.brand_id === id);
  const ids = new Set(pieces.map((p) => p.id));
  const runs = db.runs
    .filter((r) => r.brand_id === id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const pending = pieces
    .filter((p) => p.status === "pending_approval")
    .sort((a, b) => (a.target_date || "z").localeCompare(b.target_date || "z"));
  const today = day();
  const alerts: {
    text: string;
    detail: string;
    id?: string;
    error?: boolean;
  }[] = [];
  const seen = new Set<string>();
  for (const r of runs) {
    const k = r.piece_id + "-" + r.agent_key;
    if (seen.has(k)) continue;
    seen.add(k);
    const p = pieces.find((p) => p.id === r.piece_id);
    if (r.status === "failed" && (!p || p.assigned_agent_key === r.agent_key))
      alerts.push({
        text: "Falló " + roles[r.agent_key].toLowerCase(),
        detail: r.error_message || p?.title || "Consulta el registro",
        id: p?.id,
        error: true,
      });
  }
  for (const p of pieces) {
    if (["published", "rejected"].includes(p.status)) continue;
    const d = pieceDay(p);
    if (d && d <= today)
      alerts.push({
        text:
          d < today
            ? "Fecha vencida"
            : p.status === "scheduled"
              ? "Programada para hoy"
              : "Vence hoy",
        detail: p.title,
        id: p.id,
      });
    else if (
      p.status === "changes_requested" ||
      (p.status !== "scheduled" && day(p.updated_at) < add(today, -2))
    )
      alerts.push({
        text:
          p.status === "changes_requested"
            ? "Cambios pendientes"
            : "Sin avance hace más de 48 h",
        detail: p.title,
        id: p.id,
      });
  }
  return {
    pieces,
    pending,
    alerts,
    runs,
    today,
    events: db.events.filter((e) => ids.has(e.piece_id)),
    metrics: db.metrics.filter((m) => ids.has(m.piece_id)),
    trends: db.trends.filter((t) => t.brand_id === id),
    criticLogs: (db.critic_logs ?? [])
      .filter((c) => c.brand_id === id)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    competitorIntel: (db.competitor_intel ?? []).filter(
      (c) => c.brand_id === id,
    ),
    designTokens:
      (db.design_tokens ?? []).find((t) => t.brand_id === id) ?? null,
  };
}
