"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  ExternalLink,
  Filter,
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
} from "./ui";
import {
  add,
  channels,
  colors,
  dateLabel,
  formats,
  keys,
  monday,
  pieceDay,
  roles,
  stages,
  timeOf,
  tz,
} from "../lib/studio";
import type { Channel, Format, Piece, Status, Trend } from "../lib/types";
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
    <label className="pl-select">
      <Filter size={15} />
      <select
        value={value}
        onChange={(e) => change(e.target.value as FilterValue)}
        aria-label="Filtrar por canal"
      >
        <option value="">Todos los canales</option>
        {keys.map((key) => (
          <option key={key} value={key}>
            {channels[key]}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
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

function BoardCard({ piece: p }: { piece: Piece }) {
  const { brand, today, open, runs } = useStudio();
  const active = runs.find(
    (r) => r.piece_id === p.id && r.agent_key === p.assigned_agent_key,
  );
  const overdue =
    p.target_date &&
    p.target_date < today &&
    !["published", "rejected"].includes(p.status);
  return (
    <button className="pl-tile" onClick={() => open(p)}>
      <span className="pl-row pl-spread">
        <span className="pl-row pl-brand">
          <Logo small corca={brand.slug === "grupo-corca"} />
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
        <span className="pl-row">
          <MessagesSquare size={14} />
          {p.revision_count}{" "}
          {p.revision_count === 1 ? "revisión" : "revisiones"}
        </span>
      </span>
    </button>
  );
}

export function Pipeline() {
  const { pieces, brand, go } = useStudio();
  const [channel, filter] = useState<FilterValue>("");
  const board = useRef<HTMLDivElement>(null);
  const filtered = pieces
    .filter((p) => !channel || p.channels.includes(channel))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const lanes = columns.map(([status, color]) => ({
    status,
    color,
    items: filtered.filter((p) => p.status === status),
  }));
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
  return (
    <>
      <Heading
        title="Pipeline de agentes"
        sub={
          brand.name +
          " · " +
          filtered.length +
          " " +
          (filtered.length === 1 ? "pieza" : "piezas") +
          " en el flujo editorial"
        }
      >
        <ChannelFilter value={channel} change={filter} />
        <button className="primary" onClick={() => go("tendencias")}>
          <TrendingUp size={17} />
          Ver tendencias
        </button>
      </Heading>
      <div className="pl-row pl-spread pl-controls">
        <label className="pl-select">
          <select
            aria-label="Ir a una etapa"
            value=""
            onChange={(e) => jump(Number(e.target.value))}
          >
            <option value="" disabled>
              Ir a una etapa
            </option>
            {lanes.map(({ status, items }, i) => (
              <option key={status} value={i}>
                {stages[status]} ({items.length})
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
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
        >
          {lanes.map(({ status, color, items }) => (
            <section
              key={status}
              className="pl-lane"
              tabIndex={-1}
              aria-label={stages[status]}
            >
              <h3 className="pl-row">
                <i className="pl-dot" style={{ backgroundColor: color }} />
                {stages[status]}
                <span>{items.length}</span>
              </h3>
              {items.length ? (
                items.map((p) => <BoardCard key={p.id} piece={p} />)
              ) : (
                <div className="pl-blank">Sin piezas</div>
              )}
            </section>
          ))}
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
            Toca una fecha para ver todas sus piezas.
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
      "Pieza asignada al director de marketing.",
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
            <select
              value={format}
              onChange={(e) => choose(e.target.value as Format)}
            >
              {(Object.keys(formats) as Format[]).map((f) => (
                <option key={f} value={f}>
                  {formats[f]}
                </option>
              ))}
            </select>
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
        <p>El director de marketing recibirá la idea para preparar el brief.</p>
        {error && (
          <p className="red" role="alert">
            No se confirmó la creación. Cierra esta ventana y revisa si la idea
            sigue disponible.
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
      <Heading
        title="Tendencias e ideas"
        sub={
          "Temas sugeridos para " +
          brand.name +
          " por el agente de investigación."
        }
      >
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
              : "Hay una investigación en curso. Las ideas aparecerán al terminar."}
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
          <label className="pl-select">
            <select
              aria-label="Orden de las tendencias"
              value={recent ? "recent" : "score"}
              onChange={(e) => sort(e.target.value === "recent")}
            >
              <option value="score">Mayor impacto</option>
              <option value="recent">Más recientes</option>
            </select>
            <ChevronDown size={15} />
          </label>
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
                        {t.is_sample ? " · Ejemplo" : !url ? " · Propuesta de IA" : ""}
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
              ? "Todavía no has convertido ninguna idea."
              : "Solicita una investigación para recibir ideas nuevas."}
        </Empty>
      )}
      {picked && <Convert trend={picked} close={() => show(null)} />}
    </>
  );
}
