"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  ExternalLink,
  Filter,
  GripVertical,
  MoveRight,
  MessagesSquare,
  Search,
  TrendingUp,
} from "lucide-react";
import {
  Cover,
  Empty,
  Heading,
  Logo,
  Modal,
  Networks,
  Social,
  StatusPill,
  useStudio,
  isTestPiece,
  type PieceIntent,
  type State,
} from "./ui";
import {
  add,
  channels,
  colors,
  dateLabel,
  formats,
  keys,
  link,
  monday,
  pieceDay,
  roles,
  stages,
  timeOf,
  tz,
} from "../lib/studio";
import type { Channel, Format, Piece, Status, Trend } from "../lib/types";
import { Dropdown } from "./Dropdown";
import "./planning.css";

type FilterValue = Channel | "";
function ChannelFilter({
  value,
  change,
}: {
  value: FilterValue;
  change: (v: FilterValue) => void;
}) {
  return (
    <Dropdown
      className="pl-filter"
      leading={<Filter size={15} />}
      label="Filtrar por canal"
      value={value}
      onChange={(v) => change(v as FilterValue)}
      options={[
        { value: "", label: "Todos los canales" },
        ...keys.map((key) => ({ value: key, label: channels[key] })),
      ]}
    />
  );
}

const columns: [Status, string][] = [
  ["idea", "#6a9ec6"],
  ["brief_ready", "#798bc5"],
  ["script_ready", "#927cc1"],
  ["copy_ready", "#ab78aa"],
  ["design_ready", "#499cbd"],
  ["video_ready", "#658eae"],
  ["pending_approval", "#dc9133"],
  ["changes_requested", "#bb5762"],
  ["approved", "#3bae94"],
  ["scheduled", "#388ac0"],
  ["published", "#21826c"],
  ["rejected", "#8594a3"],
];

type Move = { to: Status; label: string; intent?: PieceIntent };
const reviewMove = (to: PieceIntent, label: string): Move => ({
  to,
  label,
  intent: to,
});

// La tarjeta nunca cambia un estado por su cuenta. Cada destino representa una
// acción permitida del servidor o abre la confirmación de la decisión humana.
function movesFor(piece: Piece, state: State): Move[] {
  const { brand, db, demo, runs } = state;
  if (
    piece.is_sample ||
    !brand.active ||
    piece.brand_id !== brand.id ||
    runs.some(
      (r) =>
        r.piece_id === piece.id &&
        r.status === "running" &&
        r.output_stage !== "learning",
    )
  )
    return [];
  if (isTestPiece(piece, db))
    return piece.status === "pending_approval"
      ? [reviewMove("rejected", "Rechazar")]
      : [];
  if (
    demo &&
    brand.slug === "bravat" &&
    piece.status === "approved" &&
    piece.assigned_agent_key === "smm" &&
    db.agents.some((a) => a.key === "smm" && a.is_active)
  ) {
    return [reviewMove("scheduled", "Simular programación")];
  }
  const delivery =
    brand.slug === "bravat" &&
    !demo &&
    (piece.format !== "reel_video" || !!link(piece.video_url)) &&
    !Object.keys(piece.buffer_post_ids ?? {}).length &&
    !piece.buffer_selected_channels?.length
      ? [
          reviewMove("scheduled", "Programar"),
          reviewMove("published", "Publicar ahora"),
        ]
      : [];
  if (piece.status === "pending_approval")
    return [
      reviewMove("approved", "Aprobar"),
      reviewMove("changes_requested", "Pedir cambios"),
      ...delivery,
      reviewMove("rejected", "Rechazar"),
    ];
  if (piece.status === "approved") return delivery;
  const owner = piece.assigned_agent_key;
  if (
    !owner ||
    owner === "smm" ||
    owner === "researcher" ||
    !db.agents.some((a) => a.key === owner && a.is_active)
  )
    return [];
  if (!demo) {
    if (piece.status === "changes_requested")
      return [
        { to: "pending_approval", label: "Corregir con " + roles[owner] },
      ];
    if (piece.status === "idea" && owner === "director")
      return [
        { to: "brief_ready", label: "Generar desde brief" },
        { to: "pending_approval", label: "Generar y revisar" },
      ];
    return [];
  }
  const next: Status =
    owner === "director"
      ? "brief_ready"
      : owner === "creator"
        ? "script_ready"
        : owner === "copy" &&
            !["text_post", "gbp_update"].includes(piece.format)
          ? "copy_ready"
          : owner === "designer" && piece.format === "reel_video"
            ? "design_ready"
            : "pending_approval";
  return [{ to: next, label: "Simular " + stages[next].toLowerCase() }];
}

function BoardCard({
  piece: p,
  moves,
  begin,
  finish,
  move,
  dragging,
}: {
  piece: Piece;
  moves: Move[];
  begin: (event: DragEvent, piece: Piece) => void;
  finish: () => void;
  move: (piece: Piece, to: Status) => void;
  dragging: boolean;
}) {
  const { brand, today, open, runs, busy } = useStudio();
  const active = runs.find(
    (r) =>
      r.piece_id === p.id &&
      r.agent_key === p.assigned_agent_key &&
      r.output_stage !== "learning",
  );
  const overdue =
    p.target_date &&
    p.target_date < today &&
    !["published", "rejected"].includes(p.status);
  const movable = moves.length > 0 && !busy;
  return (
    <article
      className="pl-tile"
      draggable={movable}
      data-dragging={dragging || undefined}
      onDragStart={(e) => (movable ? begin(e, p) : e.preventDefault())}
      onDragEnd={finish}
    >
      <button
        type="button"
        className="pl-open"
        onClick={() => open(p)}
        aria-label={"Revisar " + p.title}
      >
        <span className="pl-row pl-spread">
          <span className="pl-row pl-brand">
            {movable ? (
              <GripVertical size={16} aria-hidden />
            ) : (
              <Logo small corca={brand.slug === "grupo-corca"} />
            )}
            {brand.name}
          </span>
          <Networks list={p.channels} />
        </span>
        <span className="pl-row pl-lead">
          <Cover p={p} />
          <span>
            <small>{formats[p.format]}</small>
            <strong>{p.title}</strong>
          </span>
        </span>
        {p.assigned_agent_key && (
          <span
            className={
              "pl-owner" + (active?.status === "failed" ? " pl-warn" : "")
            }
          >
            {roles[p.assigned_agent_key]}
            {active?.status === "failed"
              ? " · Error"
              : active?.status === "running"
                ? " · En curso"
                : ""}
          </span>
        )}
        <span className="pl-row pl-spread pl-meta">
          <span
            className={"pl-row" + (overdue ? " pl-warn" : "")}
            title="Fecha objetivo"
          >
            <CalendarDays size={14} />
            {p.target_date === today ? "Hoy" : dateLabel(p.target_date)}
          </span>
          {p.revision_count > 0 && (
            <span className="pl-row">
              <MessagesSquare size={14} /> {p.revision_count} rev.
            </span>
          )}
        </span>
      </button>
      {moves.length > 0 && (
        <div className="pl-row pl-tile-actions">
          {moves.some((m) => m.to === "approved") && (
            <button
              type="button"
              className="primary"
              disabled={!movable}
              aria-label={"Aprobar " + p.title}
              onClick={() => move(p, "approved")}
            >
              <CircleCheck size={15} />
              Aprobar
            </button>
          )}
          {moves.length === 1 ? (
            <button
              type="button"
              className="btn"
              disabled={!movable}
              onClick={() => move(p, moves[0].to)}
            >
              <MoveRight size={15} />
              {moves[0].label}
            </button>
          ) : (
            <Dropdown
              label={"Mover " + p.title}
              className="pl-move"
              value=""
              disabled={!movable}
              options={[
                { label: "Mover", value: "", disabled: true },
                ...moves.map((m) => ({ label: m.label, value: m.to })),
              ]}
              onChange={(target) => move(p, target as Status)}
            />
          )}
        </div>
      )}
    </article>
  );
}

const dragType = "application/x-bravat-studio-piece";

export function Pipeline() {
  const studio = useStudio();
  const { pieces, brand, go, busy, act, open, notify, connections, demo } =
    studio;
  const [channel, filter] = useState<FilterValue>("");
  const board = useRef<HTMLDivElement>(null);
  const [dragged, drag] = useState<Piece | null>(null);
  const [over, hover] = useState<Status | null>(null);
  const scrolling = useRef({ frame: 0, amount: 0 });
  const filtered = pieces
    .filter((p) => !channel || p.channels.includes(channel))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const lanes = columns.map(([status, color]) => ({
    status,
    color,
    items: filtered.filter((p) => p.status === status),
  }));
  const moves = new Map(filtered.map((p) => [p.id, movesFor(p, studio)]));
  const restored = useRef(false);
  const firstAvailable = lanes.findIndex((lane) => lane.items.length > 0);
  const firstReview = lanes.findIndex(
    (lane) => lane.status === "pending_approval" && lane.items.length > 0,
  );

  useLayoutEffect(() => {
    if (restored.current || !board.current || firstAvailable < 0) return;
    restored.current = true;
    const col = board.current.children.item(
      firstReview >= 0 ? firstReview : firstAvailable,
    ) as HTMLElement | null;
    if (col) board.current.scrollLeft = col.offsetLeft - 4;
  }, [firstReview, firstAvailable, channel]);

  function jump(index: number) {
    const strip = board.current;
    const column = strip?.children.item(index) as HTMLElement | null;
    if (!strip || !column) return;
    column.focus({ preventScroll: true });
    strip.scrollTo({ left: column.offsetLeft - 4, behavior: "instant" });
  }
  function step(delta: number) {
    const strip = board.current;
    if (!strip) return;
    const first = strip.children[0] as HTMLElement;
    const second = strip.children[1] as HTMLElement;
    strip.scrollBy({
      left: delta * (second.offsetLeft - first.offsetLeft),
      behavior: "auto",
    });
  }
  function stopScroll() {
    cancelAnimationFrame(scrolling.current.frame);
    scrolling.current.frame = 0;
    scrolling.current.amount = 0;
  }
  function autoScroll(x: number) {
    const strip = board.current;
    if (!strip) return;
    const { left, right } = strip.getBoundingClientRect();
    const edge = Math.min(70, (right - left) / 5);
    const direction = x < left + edge ? -1 : x > right - edge ? 1 : 0;
    if (!direction) return stopScroll();
    scrolling.current.amount = direction * 12;
    if (scrolling.current.frame) return;
    const tick = () => {
      if (!board.current || !scrolling.current.amount) return;
      board.current.scrollLeft += scrolling.current.amount;
      scrolling.current.frame = requestAnimationFrame(tick);
    };
    scrolling.current.frame = requestAnimationFrame(tick);
  }
  useEffect(() => () => stopScroll(), []);
  function finish() {
    stopScroll();
    drag(null);
    hover(null);
  }
  function begin(event: DragEvent, piece: Piece) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(dragType, piece.id);
    drag(piece);
  }
  function move(piece: Piece, to: Status) {
    if (busy || piece.status === to) return;
    const live = filtered.find((p) => p.id === piece.id);
    if (
      !live ||
      live.status !== piece.status ||
      live.updated_at !== piece.updated_at
    ) {
      notify("La pieza cambió. Vuelve a abrirla antes de continuar.", true);
      return;
    }
    const target = moves.get(piece.id)?.find((m) => m.to === to);
    if (!target) {
      notify("Esa etapa no está disponible para esta pieza.", true);
      return;
    }
    if (target.intent) {
      open(live, target.intent);
      return;
    }
    if (!live.assigned_agent_key) return;
    if (!demo && !connections.gemini) {
      notify("Configura Gemini en Ajustes para ejecutar al agente.", true);
      return;
    }
    void act(
      {
        type: "dispatch",
        agent_key: live.assigned_agent_key,
        brand_id: brand.id,
        piece_id: live.id,
      },
      demo ? "Paso simulado." : "Pieza lista para revisar.",
    );
  }

  return (
    <>
      <Heading
        title="Pipeline de agentes"
        sub={
          brand.name +
          " · " +
          filtered.length +
          (filtered.length === 1 ? " pieza" : " piezas")
        }
      >
        <ChannelFilter
          value={channel}
          change={(c) => {
            restored.current = false;
            filter(c);
          }}
        />
        <button className="primary" onClick={() => go("tendencias")}>
          <TrendingUp size={17} />
          Ver tendencias
        </button>
      </Heading>
      <div className="pl-row pl-spread pl-controls">
        <Dropdown
          label="Ir a una etapa"
          value=""
          disabled={!filtered.length}
          onChange={(v) => jump(Number(v))}
          options={[
            { value: "", label: "Ir a etapa", disabled: true },
            ...lanes.map(({ status, items }, i) => ({
              value: String(i),
              label: stages[status] + " (" + items.length + ")",
            })),
          ]}
        />
        <small className="pl-guidance" role="status">
          {dragged
            ? "Suelta en una etapa resaltada."
            : "Arrastra una pieza o usa Mover."}
        </small>
        <div className="pl-row">
          <button
            className="btn pl-square"
            aria-label="Etapa anterior"
            onClick={() => step(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="btn pl-square"
            aria-label="Etapa siguiente"
            onClick={() => step(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      {filtered.length ? (
        <div
          className="pl-board"
          ref={board}
          aria-label="Etapas de producción"
          role="region"
          tabIndex={0}
          data-moving={!!dragged || undefined}
          onDragOver={(e) => {
            if (dragged) autoScroll(e.clientX);
          }}
          onDragLeave={(e) => {
            if (
              !(e.relatedTarget instanceof Node) ||
              !e.currentTarget.contains(e.relatedTarget)
            ) {
              stopScroll();
              hover(null);
            }
          }}
          onDrop={finish}
        >
          {lanes.map(({ status, color, items }) => {
            const valid =
              dragged && moves.get(dragged.id)?.some((m) => m.to === status);
            return (
              <section
                key={status}
                className="pl-lane"
                tabIndex={-1}
                aria-label={stages[status]}
                data-stage={status}
                data-target={
                  valid ? (over === status ? "active" : "ready") : undefined
                }
                onDragOver={(e) => {
                  if (!dragged) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = valid ? "move" : "none";
                  hover(valid ? status : null);
                }}
                onDrop={(e) => {
                  if (!dragged) return;
                  e.preventDefault();
                  if (e.dataTransfer.getData(dragType) === dragged.id)
                    move(dragged, status);
                }}
              >
                <h3 className="pl-row">
                  <i className="pl-dot" style={{ backgroundColor: color }} />
                  {stages[status]}
                  <span>{items.length}</span>
                </h3>
                {items.length ? (
                  items.map((p) => (
                    <BoardCard
                      key={p.id}
                      piece={p}
                      moves={moves.get(p.id) ?? []}
                      begin={begin}
                      finish={finish}
                      move={move}
                      dragging={p.id === dragged?.id}
                    />
                  ))
                ) : (
                  <div className="pl-blank">
                    {valid ? "Soltar aquí" : "Sin piezas"}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <Empty>
          {channel
            ? "No hay piezas en este canal."
            : "Crea tu primera pieza desde Tendencias."}
        </Empty>
      )}
    </>
  );
}

const labels = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const weekdays = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];
const fullMonth = new Intl.DateTimeFormat("es-MX", {
  month: "long",
  year: "numeric",
  timeZone: tz,
});
const hour = new Intl.DateTimeFormat("es-MX", {
  timeZone: tz,
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});
const atNoon = (d: string) => new Date(d + "T12:00Z");
const firstDay = (d: string) => d.slice(0, 7) + "-01";
const moveMonth = (d: string, dir: number) =>
  firstDay(add(firstDay(d), dir > 0 ? 32 : -1));
const stage = (p: Piece) =>
  [
    "idea",
    "brief_ready",
    "script_ready",
    "copy_ready",
    "design_ready",
    "video_ready",
  ].includes(p.status)
    ? "Borrador"
    : stages[p.status];
const timeLabel = (p: Piece) => {
  const time = timeOf(p);
  return time && time.length > 10 ? hour.format(new Date(time)) : "";
};
const eventTitle = (p: Piece) =>
  [p.title, stage(p), timeLabel(p), ...p.channels.map((key) => channels[key])]
    .filter(Boolean)
    .join(" · ");

function Agenda({ items, close }: { items: Piece[]; close?: () => void }) {
  const { open } = useStudio();
  return (
    <div className="pl-agenda">
      {items.length ? (
        items.map((p) => (
          <button
            className="pl-event"
            key={p.id}
            title={eventTitle(p)}
            onClick={() => {
              close?.();
              open(p);
            }}
          >
            <span className="pl-row pl-time">
              <Clock3 size={14} />
              {timeLabel(p) || "Sin hora"}
            </span>
            <strong>{p.title}</strong>
            <Networks list={p.channels} />
            <StatusPill status={p.status} />
          </button>
        ))
      ) : (
        <span className="pl-free">Sin piezas</span>
      )}
    </div>
  );
}

export function Calendar() {
  const { pieces, today, open, brand } = useStudio();
  const [anchor, setAnchor] = useState(today);
  const [weekly, setWeekly] = useState(false);
  const [detail, expand] = useState("");
  const [channel, filter] = useState<FilterValue>("");
  const first = firstDay(anchor);
  const start = monday(weekly ? anchor : first);
  const end = weekly
    ? add(start, 6)
    : add(monday(add(moveMonth(anchor, 1), -1)), 6);
  const days = Array.from(
    { length: 1 + Math.round((+atNoon(end) - +atNoon(start)) / 86400000) },
    (_, i) => add(start, i),
  );
  const dates = new Map<string, Piece[]>();
  for (const p of pieces) {
    const d = pieceDay(p);
    if (
      !d ||
      d < start ||
      d > end ||
      p.status === "rejected" ||
      (channel && !p.channels.includes(channel))
    )
      continue;
    if (!dates.has(d)) dates.set(d, []);
    dates.get(d)!.push(p);
  }
  for (const list of dates.values())
    list.sort(
      (a, b) =>
        (timeLabel(a) || "99").localeCompare(timeLabel(b) || "99") ||
        a.title.localeCompare(b.title, "es"),
    );
  const month = fullMonth.format(atNoon(anchor));
  const caption = weekly
    ? dateLabel(start) +
      (start.slice(0, 4) !== end.slice(0, 4) ? " " + start.slice(0, 4) : "") +
      " – " +
      dateLabel(end) +
      " " +
      end.slice(0, 4)
    : month[0].toUpperCase() + month.slice(1);
  const move = (by: number) =>
    setAnchor(weekly ? add(anchor, 7 * by) : moveMonth(anchor, by));
  return (
    <>
      <Heading
        title="Calendario editorial"
        sub={brand.name + " · Hora de Tijuana"}
      >
        <ChannelFilter value={channel} change={filter} />
        <div
          className="pl-segments"
          role="group"
          aria-label="Vista del calendario"
        >
          <button aria-pressed={!weekly} onClick={() => setWeekly(false)}>
            Mes
          </button>
          <button aria-pressed={weekly} onClick={() => setWeekly(true)}>
            Semana
          </button>
        </div>
      </Heading>
      <div className="card pl-calendar">
        <div className="pl-row pl-spread pl-calnav">
          <div className="pl-row">
            <button
              className="btn pl-square"
              aria-label={weekly ? "Semana anterior" : "Mes anterior"}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              className="btn pl-square"
              aria-label={weekly ? "Semana siguiente" : "Mes siguiente"}
              onClick={() => move(1)}
            >
              <ChevronRight size={17} />
            </button>
            <h2 aria-live="polite">{caption}</h2>
          </div>
          <button className="btn" onClick={() => setAnchor(today)}>
            Hoy
          </button>
        </div>
        <div className="pl-row pl-legend">
          {keys.map((c) => (
            <span key={c} className="pl-row">
              <i className="pl-dot" style={{ backgroundColor: colors[c] }} />
              {channels[c]}
            </span>
          ))}
        </div>
        {weekly ? (
          <div className="pl-week">
            {days.map((d, i) => (
              <section
                className={"pl-weekday" + (d === today ? " pl-today" : "")}
                key={d}
              >
                <h3>
                  {weekdays[i]}
                  <small>
                    {dateLabel(d)}
                    {d === today ? " · Hoy" : ""}
                  </small>
                </h3>
                <Agenda items={dates.get(d) || []} />
              </section>
            ))}
          </div>
        ) : (
          <div className="pl-month">
            {labels.map((d) => (
              <div key={d} className="pl-dow">
                {d}
              </div>
            ))}
            {days.map((d) => {
              const items = dates.get(d) || [];
              const label =
                dateLabel(d, true) +
                " · " +
                items.length +
                " " +
                (items.length === 1 ? "pieza" : "piezas");
              return (
                <div
                  key={d}
                  className={
                    "pl-day" +
                    (firstDay(d) !== first ? " pl-adjacent" : "") +
                    (d === today ? " pl-today" : "")
                  }
                >
                  <button
                    className="pl-date"
                    aria-label={label}
                    onClick={() => expand(d)}
                  >
                    <span>{Number(d.slice(8))}</span>
                    <span className="pl-mini">
                      {keys
                        .filter((c) =>
                          items.some((p) => p.channels.includes(c)),
                        )
                        .map((c) => (
                          <i
                            className="pl-dot"
                            key={c}
                            style={{ backgroundColor: colors[c] }}
                          />
                        ))}
                    </span>
                  </button>
                  {items.slice(0, 2).map((p) => {
                    const tint = colors[channel || p.channels[0]];
                    return (
                      <button
                        className="pl-chip"
                        key={p.id}
                        style={{
                          borderColor: tint,
                          backgroundColor: tint + "18",
                        }}
                        title={eventTitle(p)}
                        aria-label={eventTitle(p)}
                        onClick={() => open(p)}
                      >
                        <span className="pl-chip-state">
                          {stage(p)}
                          {timeLabel(p) && " · " + timeLabel(p)}
                        </span>
                        <strong>{p.title}</strong>
                        <span className="pl-row pl-dots">
                          {p.channels.map((c) => (
                            <i
                              className="pl-dot"
                              key={c}
                              style={{ backgroundColor: colors[c] }}
                            />
                          ))}
                        </span>
                      </button>
                    );
                  })}
                  {items.length > 2 && (
                    <button className="pl-more" onClick={() => expand(d)}>
                      +{items.length - 2} más
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!weekly && (
          <small className="pl-hint">
            Selecciona un día para ver sus piezas.
          </small>
        )}
      </div>
      {detail && (
        <Modal
          title={dateLabel(detail, true) + " de " + detail.slice(0, 4)}
          close={() => expand("")}
        >
          <Agenda items={dates.get(detail) || []} close={() => expand("")} />
        </Modal>
      )}
    </>
  );
}

function Convert({ trend, close }: { trend: Trend; close: () => void }) {
  const { act, busy, go, today, brand } = useStudio();
  const [target, date] = useState(add(today, 3));
  const [goal, edit] = useState("");
  const [format, choose] = useState<Format>(
    trend.channel_fit.includes("tiktok")
      ? "reel_video"
      : trend.channel_fit.length === 1 && trend.channel_fit[0] === "gbp"
        ? "gbp_update"
        : trend.channel_fit.includes("gbp")
          ? "single_image"
          : "carousel",
  );
  const [selected, set] = useState<Channel[]>(trend.channel_fit);
  const google = format === "gbp_update";
  const chosen: Channel[] = google ? ["gbp"] : selected;
  const [error, setError] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      !goal.trim() ||
      !chosen.length ||
      target < today ||
      busy ||
      trend.is_sample
    )
      return;
    const ok = await act(
      {
        type: "convert",
        trend_id: trend.id,
        format,
        channels: chosen,
        goal: goal.trim(),
        target_date: target,
      },
      "Pieza asignada.",
    );
    if (ok) {
      close();
      go("pipeline");
    } else setError(true);
  }
  return (
    <Modal title="Convertir en pieza" close={close}>
      <form className="stack pl-form" onSubmit={submit}>
        <div>
          <small>{brand.name}</small>
          <h3>{trend.title}</h3>
        </div>
        <label>
          Objetivo
          <textarea
            required
            maxLength={2000}
            rows={2}
            value={goal}
            onChange={(e) => edit(e.target.value)}
            placeholder="Ej. Conseguir citas para una demostración"
          />
        </label>
        <div className="pl-fields">
          <label>
            Formato
            <Dropdown
              label="Formato"
              value={format}
              onChange={(v) => choose(v as Format)}
              options={(Object.keys(formats) as Format[]).map((f) => ({
                label: formats[f],
                value: f,
              }))}
            />
          </label>
          <label>
            Fecha objetivo
            <input
              type="date"
              required
              min={today}
              value={target}
              onChange={(e) => date(e.target.value)}
            />
          </label>
        </div>
        <fieldset>
          <legend>Canales</legend>
          <div className="pl-fields">
            {keys.map((c) => (
              <label
                key={c}
                className={
                  "pl-choice" + (chosen.includes(c) ? " pl-picked" : "")
                }
              >
                <input
                  type="checkbox"
                  checked={chosen.includes(c)}
                  disabled={google}
                  onChange={(e) =>
                    set(
                      e.target.checked
                        ? [...selected, c]
                        : selected.filter((x) => x !== c),
                    )
                  }
                />
                <Social c={c} />
                {channels[c]}
              </label>
            ))}
          </div>
          {!chosen.length && (
            <small className="red">Selecciona al menos un canal.</small>
          )}
        </fieldset>
        {error && (
          <p className="red" role="alert">
            No se confirmó la creación. Revisa el tablero.
          </p>
        )}
        <div className="pl-row pl-actions">
          <button className="btn" type="button" onClick={close}>
            Cancelar
          </button>
          <button
            className="primary"
            disabled={
              busy ||
              !chosen.length ||
              !goal.trim() ||
              !target ||
              target < today
            }
          >
            Crear pieza <ArrowRight size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Score({ value }: { value: number }) {
  return (
    <div className="pl-score" aria-label={"Impacto de " + value + " sobre 100"}>
      <svg viewBox="0 0 54 54" aria-hidden="true">
        <circle
          cx="27"
          cy="27"
          r="23"
          fill="none"
          stroke="var(--blue-soft)"
          strokeWidth="4"
        />
        <circle
          cx="27"
          cy="27"
          r="23"
          fill="none"
          stroke={value >= 90 ? "var(--teal)" : "var(--blue)"}
          pathLength={100}
          strokeDasharray={value + " 100"}
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      <strong>{value}</strong>
      <small>Impacto</small>
    </div>
  );
}

function source(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:") return parsed;
  } catch {}
}

export function Ideas() {
  const {
    trends,
    brand,
    pieces,
    db,
    runs,
    open,
    busy,
    act,
    demo,
    connections,
  } = useStudio();
  const [channel, filter] = useState<FilterValue>("");
  const [picked, show] = useState<Trend | null>(null);
  const [recent, sort] = useState(false);
  const [used, toggle] = useState(false);
  const running = runs.some(
    (r) =>
      r.agent_key === "researcher" && !r.piece_id && r.status === "running",
  );
  const paused = !db.agents.find((a) => a.key === "researcher")?.is_active;
  const offline = !connections.gemini && !demo;
  const available = trends.filter((t) => t.status === "new");
  const converted = trends.filter((t) => t.status === "selected");
  const shown = (used ? converted : available)
    .filter((t) => !channel || t.channel_fit.includes(channel))
    .sort((a, b) =>
      recent
        ? Date.parse(b.created_at) - Date.parse(a.created_at)
        : b.impact_score - a.impact_score,
    );
  async function research() {
    const success = await act(
      { type: "dispatch", brand_id: brand.id, agent_key: "researcher" },
      demo ? "Se agregó una idea de ejemplo." : "Investigación solicitada.",
    );
    if (success) {
      sort(true);
      toggle(false);
      filter("");
    }
  }
  return (
    <>
      <Heading title="Tendencias" sub={"Ideas para " + brand.name}>
        <button
          className="primary"
          onClick={research}
          disabled={busy || running || paused || offline}
        >
          <Search size={17} />
          {running ? "Investigando…" : "Solicitar investigación"}
        </button>
      </Heading>
      {(paused || offline || running) && (
        <p className="notice pl-notice">
          {paused
            ? "Activa al investigador desde Agentes y costos."
            : offline
              ? "Configura la clave de Gemini para generar ideas."
              : "Buscando ideas…"}
        </p>
      )}
      <div className="pl-row pl-controls pl-spread">
        <div
          className="pl-segments"
          role="group"
          aria-label="Estado de las ideas"
        >
          <button aria-pressed={!used} onClick={() => toggle(false)}>
            Nuevas ({available.length})
          </button>
          <button aria-pressed={used} onClick={() => toggle(true)}>
            Convertidas ({converted.length})
          </button>
        </div>
        <div className="pl-row pl-filters">
          <ChannelFilter value={channel} change={filter} />
          <Dropdown
            className="pl-filter"
            label="Orden de las tendencias"
            value={recent ? "recent" : "score"}
            onChange={(v) => sort(v === "recent")}
            options={[
              { value: "score", label: "Mayor impacto" },
              { value: "recent", label: "Más recientes" },
            ]}
            align="end"
          />
        </div>
      </div>
      {shown.length ? (
        <div className="pl-feed">
          {shown.map((t) => {
            const url = source(t.source_url);
            const linked = pieces.find((p) => p.trend_id === t.id);
            return (
              <article key={t.id} className="card pl-idea">
                <div className="pl-row pl-idea-top">
                  <div>
                    <div className="pl-row">
                      <Networks list={t.channel_fit} />
                      <small>
                        {dateLabel(t.created_at)}
                        {t.is_sample
                          ? " · Ejemplo"
                          : !url
                            ? " · Propuesta de IA"
                            : ""}
                      </small>
                    </div>
                    <h2>{t.title}</h2>
                  </div>
                  <Score value={t.impact_score} />
                </div>
                <p>{t.summary}</p>
                <blockquote>{t.hook_suggestion}</blockquote>
                <div className="pl-row pl-spread pl-idea-end">
                  {url && (
                    <a
                      href={url.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pl-row"
                      title={url.href}
                    >
                      <ExternalLink size={14} />
                      {url.hostname.replace(/^www\./, "")}
                    </a>
                  )}
                  {used ? (
                    linked ? (
                      <button className="btn" onClick={() => open(linked)}>
                        Ver pieza <ArrowUpRight size={15} />
                      </button>
                    ) : (
                      <span className="pl-row">
                        <CircleCheck size={16} />
                        Convertida
                      </span>
                    )
                  ) : (
                    <button
                      className="btn"
                      disabled={busy || t.is_sample}
                      onClick={() => show(t)}
                    >
                      {t.is_sample ? "Solo lectura" : "Convertir en pieza"}
                      {!t.is_sample && <ArrowRight size={15} />}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty>
          {channel
            ? "No hay ideas de este canal."
            : used
              ? "Sin ideas convertidas."
              : "Solicita una investigación."}
        </Empty>
      )}
      {picked && <Convert trend={picked} close={() => show(null)} />}
    </>
  );
}
