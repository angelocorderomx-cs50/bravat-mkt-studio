import type {
  Action,
  AgentKey,
  Brand,
  Channel,
  Learning,
  Piece,
  StudioData,
} from "./types";
import { validAgent } from "./studio";

export type MemoryEdit = Extract<Action, { type: "learning" }>;
export type ReviewChoice = Extract<Action, { type: "review" }>;
const limit = (value: string, max: number) => {
  const clean = value.replace(/\s+/gu, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1).replace(/\s+\S*$/u, "") + "…";
};

export function learningContext(
  rows: Learning[],
  brandId: string,
  key: AgentKey,
  channels: Channel[],
  excludePieceId?: string,
) {
  // El agente de redes cuida la adaptación antes de la revisión. Buffer recibe el texto sin cambiarlo.
  const matches = rows.filter(
    (r) =>
      r.brand_id === brandId &&
      r.is_active &&
      (r.agent_key === "all" ||
        r.agent_key === key ||
        (key === "copy" && r.agent_key === "smm")) &&
      (!r.channel || channels.includes(r.channel)) &&
      !(
        r.learning_type === "golden_example" &&
        excludePieceId &&
        r.source_piece_id === excludePieceId
      ),
  );
  const sort = (a: Learning, b: Learning) =>
    Number(b.is_promoted) - Number(a.is_promoted) ||
    b.confidence - a.confidence ||
    b.occurrences - a.occurrences ||
    b.created_at.localeCompare(a.created_at) ||
    a.id.localeCompare(b.id);
  const rules = matches
    .filter((r) => r.learning_type !== "golden_example")
    .sort(sort)
    .slice(0, 10);
  const recent = matches
    .filter((r) => r.learning_type === "golden_example")
    .sort(
      (a, b) =>
        Number(b.is_promoted) - Number(a.is_promoted) ||
        b.created_at.localeCompare(a.created_at) ||
        a.id.localeCompare(b.id),
    );
  // Con varias adaptaciones se incluyen dos referencias breves por canal. En una sola, hasta tres.
  const examples = Array.from(new Set(channels)).flatMap((c) =>
    recent
      .filter((r) => r.channel === c)
      .slice(0, channels.length === 1 ? 3 : 2),
  );
  const ids = [...new Set([...rules, ...examples].map((r) => r.id))];
  const memory = {
    reglas: rules.map((r) => ({
      tipo: r.learning_type,
      canal: r.channel ?? "todos",
      obligatoria: r.is_promoted,
      texto: limit(r.rule_text, 320),
    })),
    ejemplos: examples.map((r) => ({
      canal: r.channel,
      ejemplo: limit(r.rule_text, channels.length === 1 ? 630 : 335),
    })),
  };
  return { ids, memory };
}
export type MemoryContext = ReturnType<typeof learningContext>["memory"];

export function learningPatch(row: Learning, action: MemoryEdit) {
  if (
    row.brand_id !== action.brand_id ||
    row.id !== action.id ||
    row.updated_at !== action.expected_updated_at
  )
    throw Error("La regla cambió. Actualiza la lista.");
  if (action.op === "pin")
    return {
      is_promoted: !row.is_promoted,
      ...(!row.is_promoted ? { is_active: true } : {}),
    };
  if (action.op === "toggle") return { is_active: !row.is_active };
  if (action.op === "delete") return null;
  const rule_text = action.rule_text?.trim();
  if (
    !rule_text ||
    rule_text.length > (row.learning_type === "golden_example" ? 2000 : 400)
  )
    throw Error("Revisa el texto de la regla.");
  return { rule_text };
}

export function reviewPreview(
  db: StudioData,
  action: ReviewChoice,
): StudioData {
  const piece = db.pieces.find((p) => p.id === action.piece_id);
  if (
    !piece ||
    piece.status !== "pending_approval" ||
    piece.is_sample ||
    piece.updated_at !== action.expected_updated_at
  )
    return db;
  const correction = action.action === "changes_requested";
  if (
    correction &&
    (!action.target_agent_key ||
      !validAgent(action.target_agent_key, piece.format))
  )
    return db;
  const changed: Piece = {
    ...piece,
    status: action.action,
    reviewer_notes: action.comment,
    assigned_agent_key: correction
      ? (action.target_agent_key ?? null)
      : action.action === "approved"
        ? "smm"
        : null,
    revision_count: piece.revision_count + Number(correction),
  };
  // No inventar IDs ni confirmar una fecha hasta que responda Buffer.
  return {
    ...db,
    pieces: db.pieces.map((p) => (p.id === piece.id ? changed : p)),
  };
}

export function demoMemory(brand: Brand): Learning[] {
  if (brand.slug !== "bravat") return [];
  const rows = [
    ["do", "Usa inmobiliaria", "Usa «inmobiliaria» para hablar del negocio."],
    [
      "do",
      "Abre con un gancho",
      "Capta la atención en los primeros dos segundos con una pregunta concreta.",
    ],
    [
      "avoid",
      "Evita precios imprecisos",
      "No redondees precios. Respeta los importes exactos en MXN de la guía.",
    ],
    [
      "avoid",
      "Evita tecnicismos",
      "No uses jerga técnica. Explica el beneficio con un ejemplo sencillo.",
    ],
  ] as const;
  return rows.map(([learning_type, title, rule_text], i) => ({
    id: "demo-" + i,
    brand_id: brand.id,
    agent_key: "all",
    channel: null,
    learning_type,
    title,
    rule_text,
    source_piece_id: null,
    source_event_id: null,
    occurrences: 1,
    confidence: 50,
    is_promoted: false,
    is_active: true,
    times_applied: 0,
    successes: 0,
    created_at: brand.created_at,
    updated_at: brand.created_at,
  }));
}
