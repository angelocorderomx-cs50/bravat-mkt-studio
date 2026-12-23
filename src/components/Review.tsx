import { ResearchSources } from "./ResearchSources";
import { ReferencesButton, VisualReferences } from "./VisualReferences";
import { BrandedArt } from "./BrandedArt";
import { DeliveryStatus, ScheduleOptions } from "./ScheduleOptions";
import { postText } from "../lib/postText";
import { logoUrl } from "../lib/logos";
import { brandIssues } from "../lib/brandRules";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Dropdown } from "./Dropdown";
import styles from "./Review.module.css";
import {
  Check,
  CircleCheckBig,
  MessageSquareText,
  Archive,
  ExternalLink,
  History,
  BookOpen,
  ChevronDown,
  Play,
  CalendarDays,
  SlidersHorizontal,
  Inbox,
  CalendarCheck,
  ChevronRight,
  Image as Picture,
  ImagePlus,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import {
  useStudio,
  isTestPiece,
  Heading,
  Modal,
  Social,
  Networks,
  StatusPill,
  Cover,
  Logo,
} from "./ui";
import {
  artwork,
  channels,
  dateLabel,
  formats,
  instant,
  keys,
  link,
  roles,
  stages,
  timeOf,
  pieceDay,
  validAgent,
} from "../lib/studio";
import type { AgentKey, Channel, Piece, Status } from "../lib/types";

const internalBriefFields = new Set([
  "Variación visual",
  "Diseños previos",
  "Plano visual",
  "Fuentes consultadas",
  "Consulta en línea",
]);

const filters = [
  "pending_approval",
  "changes_requested",
  "approved",
  "scheduled",
  "rejected",
  "all",
] as const satisfies readonly (Status | "all")[];

type Filter = (typeof filters)[number];

function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const tabs = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ];
  const index = tabs.findIndex((button) => button === event.target);
  if (index < 0) return;
  event.preventDefault();
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
          tabs.length;
  tabs[next].focus({ preventScroll: true });
  tabs[next].click();
}

function StatusTabs({
  status,
  filter,
  counts,
  id,
}: {
  status: Filter;
  filter: (status: Filter) => void;
  counts: Record<Filter, number>;
  id: string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const rail = strip.current;
    const line = marker.current;
    if (!rail || !line) return;
    const selected = rail.querySelector<HTMLButtonElement>(
      '[aria-selected="true"]',
    );
    if (!selected) return;
    function position() {
      if (!line || !selected || !rail) return;
      const start = selected.offsetLeft;
      const width = selected.offsetWidth;
      line.style.transform = `translate3d(${start}px,0,0) scaleX(${width / 100})`;
      // Solo desplazar la tira local, sin mover el resto de la página.
      if (start < rail.scrollLeft) rail.scrollLeft = start;
      else if (start + width > rail.scrollLeft + rail.clientWidth)
        rail.scrollLeft = start + width - rail.clientWidth;
    }
    position();
    const resize = new ResizeObserver(position);
    resize.observe(rail);
    rail.querySelectorAll("button").forEach((node) => resize.observe(node));
    return () => resize.disconnect();
  }, [status]);
  return (
    <div
      className={styles.filters}
      ref={strip}
      aria-label="Estado"
      role="tablist"
      onKeyDown={navigateTabs}
    >
      {filters.map((s) => (
        <button
          type="button"
          key={s}
          id={id + "-" + s}
          role="tab"
          aria-controls={id}
          aria-selected={s === status}
          tabIndex={s === status ? 0 : -1}
          onClick={() => filter(s)}
        >
          {s === "all" ? "Todas" : stages[s]}
          <span>{counts[s]}</span>
        </button>
      ))}
      <span ref={marker} className={styles.indicator} aria-hidden />
    </div>
  );
}

export function InboxPage() {
  const { pending, pieces, open, today } = useStudio();
  const [status, filter] = useState<Filter>("pending_approval"),
    [channel, filterChannel] = useState<Channel | "">("");
  const panel = useId();
  const byChannel = (p: Piece) => !channel || p.channels.includes(channel);
  const available = pieces.filter(byChannel);
  const counts: Record<Filter, number> = {
    all: available.length,
    pending_approval: 0,
    approved: 0,
    rejected: 0,
    changes_requested: 0,
    scheduled: 0,
  };
  for (const p of available) {
    if (Object.hasOwn(counts, p.status)) counts[p.status as Filter]++;
  }
  const list =
    status === "pending_approval"
      ? pending.filter(byChannel)
      : available.filter((p) => status === "all" || p.status === status);
  return (
    <>
      <Heading title="Aprobaciones" sub="Aprueba, pide cambios o programa.">
        <Dropdown
          label="Canal"
          align="end"
          className={styles.channelFilter}
          leading={
            channel ? <Social c={channel} /> : <SlidersHorizontal size={16} />
          }
          value={channel}
          onChange={(value) => filterChannel(value as Channel | "")}
          options={[
            { value: "", label: "Todos los canales" },
            ...keys.map((c) => ({
              value: c,
              label: channels[c],
              icon: <Social c={c} />,
            })),
          ]}
        />
        <ReferencesButton />
      </Heading>
      <StatusTabs status={status} filter={filter} counts={counts} id={panel} />
      <section
        id={panel}
        className={"card " + styles.inbox}
        role="tabpanel"
        aria-labelledby={panel + "-" + status}
      >
        {list.map((p) => (
          <button className={styles.row} key={p.id} onClick={() => open(p)}>
            <Cover p={p} />
            <span className={styles.headline}>
              <strong>{p.title}</strong>
              <small>
                {formats[p.format]}
                {p.pillar && <span> · {p.pillar}</span>}
                {p.revision_count > 0 && (
                  <span> · {p.revision_count} rev.</span>
                )}
              </small>
            </span>
            <Networks list={p.channels} />
            <span className={styles.date}>
              <CalendarDays size={15} />
              {pieceDay(p) === today ? "Hoy" : dateLabel(timeOf(p))}
            </span>
            <span className={styles.intent}>
              <StatusPill status={p.status} />
              <span className={styles.action} aria-hidden>
                {p.status === "pending_approval" ? "Revisar" : "Ver pieza"}
              </span>
            </span>
            <ChevronRight className={styles.chevron} size={17} />
          </button>
        ))}
        {!list.length && (
          <div className={styles.empty} role="status">
            <Inbox size={24} aria-hidden />
            {channel ? (
              <>
                <strong>Sin piezas en {channels[channel]}</strong>
                <button className="textBtn" onClick={() => filterChannel("")}>
                  Quitar filtro
                </button>
              </>
            ) : (
              <strong>
                {status === "pending_approval"
                  ? "Todo al día"
                  : "Sin piezas en este estado"}
              </strong>
            )}
          </div>
        )}
      </section>
    </>
  );
}
function defaultAsset(p: Piece, c: Channel) {
  const ratio =
    p.format === "reel_video" || c === "tiktok"
      ? "9:16"
      : c === "instagram"
        ? "4:5"
        : "1:1";
  return Math.max(
    0,
    (p.design_assets || []).findIndex((a) => a.ratio === ratio),
  );
}

function Preview({
  p,
  c,
  selected,
  choose,
  image,
  onReady,
}: {
  p: Piece;
  c: Channel;
  selected: number;
  choose: (index: number) => void;
  image?: string;
  onReady: (ready: boolean) => void;
}) {
  const { brand } = useStudio();
  const assets = p.design_assets || [];
  const mark = logoUrl(brand, p);
  const media = link(p.video_url);
  const player = media && /\.(mp4|mov|webm)(\?|$)/i.test(media);
  const content = (
    <div className="caption">
      <p>{postText(p, c) || "Texto en preparación."}</p>
    </div>
  );
  const first = c === "facebook" || c === "gbp";
  return (
    <div className={"preview feed-" + c}>
      <div className="profileBar">
        {mark ? (
          // La dirección privada del logo se entrega firmada y no se almacena en caché pública.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mark}
            alt={"Logo de " + brand.name}
            style={{ height: 30, maxWidth: 106, objectFit: "contain" }}
          />
        ) : (
          <Logo small corca={brand.slug === "grupo-corca"} />
        )}
        {!mark && <strong>{brand.name}</strong>}
        <Social c={c} />
      </div>
      {first && content}
      <BrandedArt
        piece={p}
        brand={brand}
        channel={c}
        source={image}
        onReady={onReady}
      />
      {player && <video controls preload="metadata" src={media} />}
      {media && (
        <a
          className="textBtn mediaLink"
          target="_blank"
          rel="noreferrer"
          href={media}
        >
          <Play />
          Ver video original <ExternalLink />
        </a>
      )}
      {p.format === "reel_video" && !media && (
        <small className="mediaLink">Portada · Video pendiente</small>
      )}
      {!first && content}
      <DeliveryStatus piece={p} channel={c} />
      {assets.length > 0 && (
        <div className="artChoices">
          <Picture size={16} />
          {assets.map((a, i) => (
            <button
              className={selected === i ? "on" : ""}
              key={i}
              onClick={() => choose(i)}
              title={a.label}
            >
              {a.ratio}
              {assets.length > 3 ? " · " + (i + 1) : ""}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
type Decision = "approved" | "rejected" | "changes_requested";
export function PieceModal({ p, close }: { p: Piece; close: () => void }) {
  const {
    db,
    brand,
    events,
    busy,
    act,
    demo,
    user,
    pieceIntent,
    runs,
    metrics,
    connections,
  } = useStudio();
  const [artReady, setArtReady] = useState(false);
  const channelPanel = useId();
  const [programming, setProgramming] = useState(false);
  const [initialIntent] = useState(pieceIntent);
  const canReview = user.role === "admin" || user.role === "supervisor";
  const [choices, chooseArt] = useState<Partial<Record<Channel, number>>>({});
  const assetIndex = (c: Channel) => choices[c] ?? defaultAsset(p, c);
  const source = (c: Channel) =>
    artwork(p.design_assets?.[assetIndex(c)]?.url ?? p.video_thumbnail_url);
  const incompleteVideo = p.format === "reel_video" && !link(p.video_url);
  const allowBuffer =
    brand.slug === "bravat" &&
    p.brand_id === brand.id &&
    brand.active &&
    !demo &&
    !incompleteVideo &&
    !Object.keys(p.buffer_post_ids ?? {}).length &&
    !p.buffer_selected_channels?.length;
  const [videoChecked, checkVideo] = useState(false);
  const [channel, tab] = useState<Channel>(p.channels[0]),
    [decision, decide] = useState<Decision | null>(null);
  const eligibleAgents = db.agents.filter((a) =>
    demo ? validAgent(a.key, p.format) : !["researcher", "smm"].includes(a.key),
  );
  const designAvailable = eligibleAgents.some(
    (a) => a.key === "designer" && a.is_active,
  );
  const [agent, assign] = useState<AgentKey>(
      () =>
        eligibleAgents.find((a) => a.is_active && a.key === "copy")?.key ??
        eligibleAgents.find((a) => a.is_active)?.key ??
        "copy",
    ),
    [comment, write] = useState(""),
    [date, schedule] = useState(""),
    [error, problem] = useState("");
  const reviews = events
    .filter((e) => e.piece_id === p.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const jobs = runs.filter((r) => r.piece_id === p.id);
  const rules = (db.learnings ?? []).filter(
    (rule) => rule.brand_id === p.brand_id,
  );
  const applied = p.applied_learning_ids ?? [];
  const correction = reviews.find(
    (e) =>
      e.action === "changes_requested" &&
      e.target_agent_key &&
      e.comment.trim(),
  );
  const learned =
    correction &&
    (rules.some((rule) => rule.source_event_id === correction.id) ||
      db.learned_events?.includes(correction.id));

  const owner =
    p.assigned_agent_key || (p.status === "published" ? "smm" : null);
  const assigned = db.agents.find((a) => a.key === owner);
  const pending = p.status === "pending_approval";
  const n8nTest = isTestPiece(p, db);
  const simulatedSchedule =
    demo &&
    canReview &&
    !p.is_sample &&
    !n8nTest &&
    brand.slug === "bravat" &&
    p.status === "approved" &&
    owner === "smm";
  const [viewedAt] = useState(() => Date.now());
  const scheduleDue =
    p.status === "scheduled" &&
    p.scheduled_for &&
    Date.parse(p.scheduled_for) > viewedAt;
  const running = jobs.some(
    (j) => j.status === "running" && j.output_stage !== "learning",
  );
  const message = (s: string) => problem(s);
  function redesign() {
    problem("");
    assign("designer");
    decide("changes_requested");
  }
  async function review() {
    if (!decision || !pending || !canReview || p.is_sample || busy) return;
    if (
      decision === "approved" &&
      (!artReady || warning.length || (p.video_url && !videoChecked))
    )
      return message("Verifica el logo en la pieza antes de aprobar.");
    if (n8nTest && decision !== "rejected")
      return message("Solo puedes rechazar y archivar esta prueba.");
    if (decision !== "approved" && !comment.trim())
      return message("Agrega una nota para continuar.");
    const saved = await act(
      {
        type: "review",
        action: decision,
        piece_id: p.id,
        comment: comment.trim(),
        expected_updated_at: p.updated_at,
        ...(decision === "approved" && p.video_url
          ? { video_logo_confirmed: videoChecked }
          : {}),
        ...(decision === "changes_requested"
          ? { target_agent_key: agent }
          : {}),
      },
      decision === "approved"
        ? "Aprobada sin programar."
        : decision === "rejected"
          ? "Pieza archivada."
          : "Cambios solicitados a " + roles[agent].toLowerCase() + ".",
    );
    if (saved && !demo) return;
    if (saved) close();
    else message("No se guardó. Revisa el estado de la pieza.");
  }
  async function execute() {
    if (!owner || p.status === "scheduled" || p.status === "published") return;
    if (owner === "smm" && (n8nTest || !demo || brand.slug !== "bravat"))
      return;
    const scheduled_for = date ? instant(date) : null;
    if (
      p.status === "approved" &&
      (!scheduled_for || Date.parse(scheduled_for) <= Date.now())
    )
      return message("Elige una hora futura de Tijuana.");
    const result = await act(
      {
        type: "dispatch",
        agent_key: owner,
        brand_id: p.brand_id,
        piece_id: p.id,
        ...(scheduled_for ? { scheduled_for } : {}),
      },
      demo ? "Simulación completada." : "Tarea completada con Gemini.",
    );
    if (result) close();
    else
      message(
        "Revisa si el agente está activo y si la conexión está disponible.",
      );
  }
  const brief = Object.entries(p.brief ?? {}).filter(
    ([key, value]) =>
      !internalBriefFields.has(key) &&
      typeof value === "string" &&
      value.trim(),
  );
  const warning = brandIssues(brand, p);
  if (!logoUrl(brand, p))
    warning.push(
      "La pieza necesita el logo de " + brand.name + ". Revisa Guía de marca.",
    );
  // El diálogo de decisión se abre después de que el panel tomó el foco.
  // Un arrastre solo abre esta confirmación. Ningún envío se activa al montar.
  const consumed = useRef(false);
  const canPublish = !!(
    allowBuffer &&
    canReview &&
    !p.is_sample &&
    !n8nTest &&
    (pending || p.status === "approved")
  );
  const blocked = warning.length > 0;
  useLayoutEffect(() => {
    if (!initialIntent || consumed.current || !canReview || p.is_sample) return;
    const handle = requestAnimationFrame(() => {
      consumed.current = true;
      if (
        initialIntent === "rejected" ||
        initialIntent === "changes_requested"
      ) {
        if (pending && (!n8nTest || initialIntent === "rejected"))
          decide(initialIntent);
      } else if (!blocked && !n8nTest) {
        if (canPublish || (simulatedSchedule && initialIntent === "scheduled"))
          setProgramming(true);
        else if (pending && initialIntent === "approved") decide("approved");
      }
    });
    return () => cancelAnimationFrame(handle);
  }, [
    initialIntent,
    canReview,
    p.is_sample,
    pending,
    n8nTest,
    blocked,
    canPublish,
    simulatedSchedule,
  ]);
  return (
    <Modal wide title={p.title} close={close}>
      <div className={"reviewGrid " + styles.layout}>
        <section className={styles.previewColumn}>
          <div
            className={styles.channels}
            role="tablist"
            aria-label="Vista por canal"
            onKeyDown={navigateTabs}
          >
            {p.channels.map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                id={channelPanel + "-" + c}
                aria-controls={channelPanel}
                aria-selected={channel === c}
                aria-label={channels[c]}
                tabIndex={channel === c ? 0 : -1}
                onClick={() => {
                  if (c !== channel) setArtReady(false);
                  tab(c);
                }}
              >
                <span aria-hidden="true">
                  <Social c={c} />
                </span>
                <span className={styles.channelName}>{channels[c]}</span>
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={channelPanel}
            aria-labelledby={channelPanel + "-" + channel}
          >
            <Preview
              key={channel}
              p={p}
              c={channel}
              onReady={setArtReady}
              selected={assetIndex(channel)}
              choose={(i) => {
                if (i !== assetIndex(channel)) {
                  setArtReady(false);
                  chooseArt({ ...choices, [channel]: i });
                }
              }}
              image={source(channel)}
            />
          </div>
        </section>
        <section className={styles.summary}>
          <div className="between">
            <StatusPill status={p.status} />
            <small>
              {brand.name} · {formats[p.format]}
            </small>
          </div>
          <div className="infoGrid">
            <div>
              <small>Pilar</small>
              {p.pillar || "Por definir"}
            </div>
            <div>
              <small>
                {p.published_at
                  ? "Publicación"
                  : p.scheduled_for
                    ? "Programación"
                    : "Fecha objetivo"}
              </small>
              {dateLabel(
                timeOf(p),
                true,
                !!(p.scheduled_for || p.published_at),
              )}
            </div>
          </div>
          {pending &&
            canReview &&
            designAvailable &&
            !n8nTest &&
            !p.is_sample && (
              <button
                type="button"
                className={"btn " + styles.redesign}
                onClick={redesign}
                disabled={busy || running}
                aria-haspopup="dialog"
              >
                <ImagePlus size={17} aria-hidden />
                Rediseñar con referencias
              </button>
            )}
          {!!applied.length && (
            <details className={styles.applied}>
              <summary>
                <BookOpen size={14} aria-hidden />
                {applied.length === 1
                  ? "1 regla aplicada"
                  : applied.length + " reglas aplicadas"}
                <ChevronDown size={14} aria-hidden />
              </summary>
              <ul>
                {applied.map((id) => {
                  const rule = rules.find((r) => r.id === id);
                  if (!rule) return <li key={id}>Regla eliminada</li>;
                  return (
                    <li key={id}>
                      <strong>
                        {rule.learning_type === "do"
                          ? "Aplicar"
                          : rule.learning_type === "avoid"
                            ? "Evitar"
                            : "Ejemplo de referencia"}
                        {!rule.is_active && " · En pausa"}
                      </strong>
                      <p>{rule.rule_text}</p>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
          {warning.length > 0 && (
            <div className="notice red">
              <strong>Revisa la guía de {brand.name} antes de aprobar.</strong>
              {warning.map((issue) => (
                <p key={issue}>{issue}</p>
              ))}
            </div>
          )}
          {n8nTest && (
            <div className="notice">
              Pieza de prueba. Solo se puede archivar.
            </div>
          )}
          {incompleteVideo && pending && !n8nTest && !p.is_sample && (
            <p className="notice">
              Solo se aprueban guion y portada. Falta el video final con logo.
            </p>
          )}
        </section>
        <section
          className={
            styles.actions +
            ((pending || canPublish) && canReview && !p.is_sample
              ? " " + styles.sticky
              : "")
          }
        >
          {p.is_sample ? (
            <p className="notice">Ejemplo de solo lectura.</p>
          ) : pending ? (
            canReview ? (
              <div className="stack decisions">
                {!n8nTest && (
                  <div className={styles.accept}>
                    <button
                      className="primary approve"
                      type="button"
                      disabled={busy || blocked || !artReady || running}
                      onClick={() => {
                        problem("");
                        if (canPublish) setProgramming(true);
                        else decide("approved");
                      }}
                    >
                      <CircleCheckBig size={19} />
                      Aprobar
                    </button>
                  </div>
                )}
                <div className={styles.revise}>
                  {!n8nTest && (
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        problem("");
                        decide("changes_requested");
                      }}
                    >
                      <MessageSquareText size={16} />
                      Pedir cambios
                    </button>
                  )}
                  <button
                    className="danger"
                    disabled={busy}
                    onClick={() => {
                      problem("");
                      decide("rejected");
                    }}
                  >
                    <Archive size={16} />
                    Rechazar
                  </button>
                </div>
              </div>
            ) : (
              <div className="notice">
                Se requiere acceso de Admin o Director.
              </div>
            )
          ) : canPublish || simulatedSchedule ? (
            <div className="stack decisions">
              <button
                type="button"
                className="primary"
                disabled={busy || blocked || !artReady || running}
                onClick={() => setProgramming(true)}
              >
                <CalendarCheck size={18} />{" "}
                {simulatedSchedule
                  ? "Simular programación"
                  : "Publicar o programar"}
              </button>
            </div>
          ) : (
            owner &&
            !(n8nTest && owner === "smm") && (
              <div className="stack decisions">
                <h3>
                  {assigned?.name}
                  {!assigned?.is_active && " · En pausa"}
                </h3>
                {owner === "smm" && (!demo || brand.slug !== "bravat") ? (
                  <p>
                    {p.status === "published"
                      ? "Resultados por canal."
                      : brand.slug !== "bravat"
                        ? "Publicación manual. Copia el texto por canal."
                        : running
                          ? "Confirmación en curso. Verifica antes de publicar."
                          : Object.keys(p.buffer_post_ids ?? {}).length
                            ? "Consulta la programación en cada canal."
                            : p.buffer_selected_channels?.length
                              ? "Verifica los envíos antes de publicar."
                              : "Aprobada sin programar."}
                  </p>
                ) : p.status === "scheduled" || p.status === "published" ? (
                  <p>
                    {p.status === "published"
                      ? "Resultados por canal."
                      : demo
                        ? "Programación simulada. Sin envío a redes."
                        : scheduleDue
                          ? "En espera de la hora programada."
                          : "Verifica el estado en Buffer."}
                  </p>
                ) : running ? (
                  <p>Ejecución en curso.</p>
                ) : !demo && !connections.gemini ? (
                  <p>Falta la llave de Gemini.</p>
                ) : (
                  <button
                    className="primary"
                    disabled={busy || !assigned?.is_active}
                    onClick={execute}
                  >
                    <RefreshCw size={16} />
                    {demo ? "Simular siguiente paso" : "Ejecutar agente"}
                  </button>
                )}
                {error && !decision && <p className="red">{error}</p>}
              </div>
            )
          )}
        </section>
        <section className={styles.notes}>
          {p.status === "published" && (
            <div>
              {p.channels.map((c) => {
                const stats = metrics.filter(
                  (m) => m.piece_id === p.id && m.channel === c,
                );
                return (
                  <div className="listRow" key={c}>
                    <Social c={c} />
                    {channels[c]}
                    <small>
                      {stats.reduce((s, m) => s + m.clicks, 0)} clics
                    </small>
                    {link(p.published_urls?.[c]) && (
                      <a
                        aria-label="Abrir publicación"
                        target="_blank"
                        rel="noreferrer"
                        href={link(p.published_urls[c])}
                      >
                        <ExternalLink size={16} />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {(p.goal || p.cta || p.hooks_ab?.a) && (
            <details>
              <summary>
                Objetivo y mensaje <ChevronDown size={16} aria-hidden />
              </summary>
              {p.goal && <p>{p.goal}</p>}
              {p.cta && (
                <div>
                  <p>
                    <strong>Llamado a la acción</strong> · {p.cta}
                  </p>
                </div>
              )}
              {p.hooks_ab?.a && (
                <div>
                  <p>
                    <strong>Ganchos A/B</strong>
                  </p>
                  <p>A · {p.hooks_ab.a}</p>
                  <p>B · {p.hooks_ab.b}</p>
                </div>
              )}
            </details>
          )}
          <ResearchSources piece={p} />
          <details open={p.format === "reel_video"}>
            <summary>
              Guion <ChevronDown size={16} aria-hidden />
            </summary>
            <p className="whitespace-pre-line">
              {p.script || "Guion pendiente."}
            </p>
          </details>
          {brief.length > 0 && (
            <details>
              <summary>
                Brief <ChevronDown size={16} aria-hidden />
              </summary>
              {brief.map(([k, v]) => (
                <p key={k}>
                  <strong>{k}</strong> · {v}
                </p>
              ))}
            </details>
          )}
          <details open={!!reviews.length}>
            <summary>
              <History size={15} aria-hidden /> Historial ({reviews.length}){" "}
              <ChevronDown size={16} aria-hidden />
            </summary>
            <div className={styles.timeline}>
              {reviews.length ? (
                reviews.map((e) => (
                  <div key={e.id}>
                    <strong>
                      {stages[e.action]}{" "}
                      {e.target_agent_key
                        ? " · " + roles[e.target_agent_key]
                        : ""}
                    </strong>
                    <small>
                      {dateLabel(e.created_at, true, true)} ·{" "}
                      {demo || p.is_sample
                        ? "Ejemplo"
                        : e.reviewer_id
                          ? "Revisión del equipo"
                          : "Sistema"}
                    </small>
                    {e.comment && <p>{e.comment}</p>}
                    {e.id === correction?.id &&
                      e.target_agent_key &&
                      (learned || db.pending_learning_events?.includes(e.id)) &&
                      !p.is_sample && (
                        <small className={styles.memory} role="status">
                          <BookOpen size={14} aria-hidden />
                          {learned
                            ? "Guardado en la memoria de " +
                              roles[e.target_agent_key]
                            : "Aprendizaje pendiente"}
                        </small>
                      )}
                  </div>
                ))
              ) : (
                <p>Sin decisiones previas.</p>
              )}
            </div>
          </details>
          {jobs.length > 0 && (
            <details>
              <summary>
                Actividad de agentes ({jobs.length}){" "}
                <ChevronDown size={16} aria-hidden />
              </summary>
              {jobs.map((r) => (
                <div key={r.id} className="logEntry">
                  <strong>
                    {roles[r.agent_key]} ·{" "}
                    {dateLabel(r.created_at, false, true)}
                  </strong>
                  <p>{r.error_message || r.output_preview}</p>
                </div>
              ))}
            </details>
          )}
        </section>
      </div>
      {programming && simulatedSchedule && (
        <Modal title="Simular programación" close={() => setProgramming(false)}>
          <div className="stack">
            <strong>{p.title}</strong>
            <p>Esta prueba no publica en redes.</p>
            <label>
              Fecha y hora de Tijuana
              <input
                type="datetime-local"
                value={date}
                onChange={(e) => {
                  problem("");
                  schedule(e.target.value);
                }}
              />
            </label>
            {error && (
              <p role="alert" className="red">
                {error}
              </p>
            )}
            <div className={styles.confirm}>
              <button
                type="button"
                className="btn"
                onClick={() => setProgramming(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="primary"
                disabled={
                  busy ||
                  !date ||
                  !assigned?.is_active ||
                  !artReady ||
                  blocked ||
                  running
                }
                onClick={execute}
              >
                <CalendarCheck size={17} />
                Simular programación
              </button>
            </div>
          </div>
        </Modal>
      )}
      {programming && canPublish && (
        <ScheduleOptions
          piece={p}
          source={source}
          artReady={artReady && !blocked && !running}
          initialMode={initialIntent === "scheduled" ? "date" : "now"}
          close={() => setProgramming(false)}
        />
      )}
      {decision &&
        pending &&
        canReview &&
        !p.is_sample &&
        (!n8nTest || decision === "rejected") && (
          <Modal
            title={
              decision === "approved"
                ? "Confirmar aprobación"
                : decision === "rejected"
                  ? "Rechazar pieza"
                  : "Pedir cambios"
            }
            close={() => {
              problem("");
              write("");
              decide(null);
            }}
          >
            <div className="stack">
              <strong>{p.title}</strong>
              {decision === "changes_requested" ? (
                <label>
                  Agente responsable
                  <Dropdown
                    label="Agente responsable"
                    value={agent}
                    onChange={(value) => assign(value as AgentKey)}
                    options={eligibleAgents.map((a) => ({
                      value: a.key,
                      label: a.name + (a.is_active ? "" : " · En pausa"),
                      disabled: !a.is_active,
                    }))}
                  />
                </label>
              ) : decision === "approved" ? (
                <div className="notice">
                  <ShieldCheck size={19} />
                  {demo
                    ? "Simulación sin envío a redes."
                    : "La pieza quedará aprobada sin programar."}
                </div>
              ) : (
                <p>La pieza se archivará con tu motivo.</p>
              )}
              {decision === "changes_requested" && (
                <VisualReferences
                  mode="correction"
                  onReferenceNote={(note) => {
                    if (!comment.trim()) {
                      write(note);
                      problem("");
                    }
                  }}
                />
              )}
              {decision === "approved" && !artReady && (
                <p role="status">
                  Verifica la vista previa y el logo antes de continuar.
                </p>
              )}
              {decision === "approved" && p.video_url && (
                <label
                  style={{ display: "flex", alignItems: "center", gap: 10 }}
                >
                  <input
                    type="checkbox"
                    checked={videoChecked}
                    style={{ width: 18, height: 18 }}
                    onChange={(event) => checkVideo(event.target.checked)}
                  />
                  Confirmo el logo de {brand.name} en todas las escenas.
                </label>
              )}
              <label>
                {decision === "approved"
                  ? "Nota opcional"
                  : decision === "rejected"
                    ? "Motivo del rechazo"
                    : "Indica qué debe cambiar"}
                <textarea
                  rows={decision === "changes_requested" ? 3 : 4}
                  placeholder={
                    decision === "changes_requested" && agent === "designer"
                      ? "Prueba una portada con una foto a toda página y un título corto."
                      : undefined
                  }
                  value={comment}
                  maxLength={5000}
                  required={decision !== "approved"}
                  onChange={(e) => {
                    problem("");
                    write(e.target.value);
                  }}
                />
              </label>
              {error && <p className="red">{error}</p>}
              <div className={styles.confirm}>
                <button
                  className="btn"
                  onClick={() => {
                    problem("");
                    write("");
                    decide(null);
                  }}
                >
                  Cancelar
                </button>
                <button
                  disabled={
                    busy ||
                    (decision !== "approved" && !comment.trim()) ||
                    (decision === "changes_requested" &&
                      !eligibleAgents.some(
                        (a) => a.key === agent && a.is_active,
                      )) ||
                    (decision === "approved" &&
                      (warning.length > 0 ||
                        !artReady ||
                        (!!p.video_url && !videoChecked)))
                  }
                  className={decision === "rejected" ? "danger" : "primary"}
                  onClick={review}
                >
                  <Check size={17} />
                  {decision === "approved"
                    ? "Confirmar aprobación"
                    : decision === "rejected"
                      ? "Rechazar y archivar"
                      : "Enviar solicitud"}
                </button>
              </div>
            </div>
          </Modal>
        )}
    </Modal>
  );
}
