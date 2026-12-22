import { add, channels, day, formats, keys, monday, roles, tz } from "./studio";
import type { Channel, Piece, Run, Review } from "./types";

export type Issue = {
  id: string;
  title: string;
  detail: string;
  piece?: Piece;
  target: "agentes" | "ajustes";
};

type Inputs = {
  pieces: Piece[];
  runs: Run[];
  brand: { slug: string };
  connections: { gemini: boolean };
  demo: boolean;
  bufferHealth?: "unconfigured" | "offline" | "connected" | "unknown";
};

function runChannel(run: Run) {
  if (run.agent_key !== "smm") return;
  const preview = run.output_preview || run.error_message || "";
  return keys.find(
    (c) => run.output?.channel === c || preview.split(" · ")[0] === channels[c],
  );
}

// Las ejecuciones llegan ordenadas de la más reciente a la más antigua.
// Una recuperación de Gemini puede terminar con pieza aunque el error previo
// aún no tuviera ID. En Buffer se resuelve cada canal de forma independiente.
export function issuesFor({
  pieces,
  runs,
  brand,
  demo,
  connections,
  bufferHealth,
}: Inputs): Issue[] {
  const issues: Issue[] = [];
  if (!demo && !connections.gemini)
    issues.push({
      id: "gemini-key",
      title: "Falta la llave de Gemini",
      detail: "Configura la generación de piezas.",
      target: "ajustes",
    });
  if (
    !demo &&
    brand.slug === "bravat" &&
    (bufferHealth === "unconfigured" || bufferHealth === "offline")
  )
    issues.push({
      id: "buffer-" + bufferHealth,
      title:
        bufferHealth === "offline"
          ? "Buffer desconectado"
          : "Falta la llave de Buffer",
      detail: "Revisa tus conexiones.",
      target: "ajustes",
    });

  const index = new Map(pieces.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const recovered = new Set<string>();
  const signature = (r: Run) =>
    [r.piece_id, r.agent_key, runChannel(r)].join("/");
  const running = new Set(
    runs.filter((r) => r.status === "running").map(signature),
  );
  for (const run of runs) {
    const key = signature(run);
    if (seen.has(key)) continue;
    seen.add(key);
    if (run.status !== "failed") {
      recovered.add(run.agent_key);
      continue;
    }
    if (running.has(key) || (!run.piece_id && recovered.has(run.agent_key)))
      continue;
    const piece = run.piece_id ? index.get(run.piece_id) : undefined;
    const network = runChannel(run);
    const isBuffer = run.agent_key === "smm";
    if (
      piece &&
      (piece.status === "published" ||
        piece.status === "rejected" ||
        piece.is_sample)
    )
      continue;
    if (isBuffer) {
      // Un canal manual elegido por el usuario no es una falla de conexión.
      if (/canal manual o en pausa/i.test(run.error_message || "")) continue;
      if (
        piece?.status === "scheduled" ||
        (network && piece?.buffer_post_ids?.[network])
      )
        continue;
    } else if (piece && piece.assigned_agent_key !== run.agent_key) continue;

    const limited =
      /\b429\b|resource_exhausted|limite de solicitudes|quota exceeded|cuota/i.test(
        run.error_message || "",
      );
    const title = isBuffer
      ? "Fallo en Buffer" + (network ? " · " + channels[network] : "")
      : limited
        ? "Límite de Gemini (429)"
        : "Falló " + roles[run.agent_key].toLowerCase();
    issues.push({
      id: "error-" + run.id,
      title,
      detail:
        piece?.title ||
        (limited ? "Ver consumo e intentos" : "Ver registro del agente"),
      piece,
      target: "agentes",
    });
  }
  return issues;
}

const localTime = new Intl.DateTimeFormat("es-MX", {
  timeZone: tz,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// Una pieza puede tener distintas fechas por canal. Si la programación es
// parcial, su estado general sigue siendo «Aprobada» aunque sí haya envíos.
export function scheduledToday(pieces: Piece[], today: string) {
  return pieces
    .flatMap((piece) => {
      if (piece.status !== "scheduled" && piece.status !== "approved")
        return [];
      const times = keys.flatMap((channel) => {
        const date = piece.buffer_due_at?.[channel];
        return date && piece.buffer_post_ids?.[channel] && day(date) === today
          ? [{ channel, date }]
          : [];
      });
      const fallback =
        piece.status === "scheduled" &&
        piece.scheduled_for &&
        day(piece.scheduled_for) === today;
      if (!times.length && !fallback) return [];
      times.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
      const time = times[0]?.date ?? piece.scheduled_for!;
      const targets: Channel[] = times.length
        ? times.map((row) => row.channel)
        : piece.channels;
      return [{ piece, time, targets }];
    })
    .sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
}

export function dailyNotifications(
  input: Inputs & { today: string; pending: Piece[] },
) {
  const { today, pending, pieces } = input;
  const due = pending.filter(
    (p) => (p.target_date || day(p.updated_at)) === today,
  );
  return [
    {
      title: "Por aprobar hoy",
      kind: "review",
      items: due.map((piece) => ({
        id: "review-" + piece.id + "-" + piece.updated_at,
        title: piece.title,
        detail: formats[piece.format],
        piece,
        target: "agentes" as const,
      })),
    },
    { title: "Incidencias", kind: "error", items: issuesFor(input) },
    {
      title: "Programadas hoy",
      kind: "schedule",
      items: scheduledToday(pieces, today).map(({ piece, time, targets }) => ({
        id: "schedule-" + piece.id + "-" + time,
        title: piece.title,
        detail: [
          localTime.format(new Date(time)),
          ...targets.map((c) => channels[c]),
        ].join(" · "),
        piece,
        target: "agentes" as const,
      })),
    },
  ].filter((group) => group.items.length);
}

// Se agrupa por la fecha de la primera decisión, no la de creación ni la
// aprobación definitiva. Una solicitud de cambios cuenta como primer intento.
export function firstPassRate(
  pieces: Piece[],
  events: Review[],
  today: string,
) {
  const ids = new Set(pieces.filter((p) => !p.is_sample).map((p) => p.id));
  const first = new Map<string, Review>();
  for (const event of events) {
    if (event.action === "scheduled" || !ids.has(event.piece_id)) continue;
    const former = first.get(event.piece_id);
    if (!former || Date.parse(event.created_at) < Date.parse(former.created_at))
      first.set(event.piece_id, event);
  }
  const start = monday(today);
  const previousStart = add(start, -7);
  const now = { total: 0, approved: 0 },
    previous = { total: 0, approved: 0 };
  for (const decision of first.values()) {
    const date = day(decision.created_at);
    if (date < previousStart || date > today) continue;
    const week = date >= start ? now : previous;
    week.total++;
    if (decision.action === "approved") week.approved++;
  }
  const summarize = (week: typeof now) => ({
    ...week,
    rate: week.total ? (100 * week.approved) / week.total : null,
  });
  const current = summarize(now),
    prior = summarize(previous);
  return {
    current,
    previous: prior,
    delta:
      current.rate !== null && prior.rate !== null
        ? current.rate - prior.rate
        : null,
  };
}
