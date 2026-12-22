import { BrandedArt } from "./BrandedArt";
import { DeliveryStatus, ScheduleOptions } from "./ScheduleOptions";
import { postText } from "../lib/postText";
import { logoUrl } from "../lib/logos";
import { brandIssues } from "../lib/brandRules";
import { useState } from "react";
import {
  Check,
  CircleCheckBig,
  MessageSquareText,
  Archive,
  ExternalLink,
  History,
  Play,
  CalendarDays,
  CalendarCheck,
  ChevronRight,
  Image as Picture,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import {
  useStudio,
  Heading,
  Modal,
  Social,
  Networks,
  StatusPill,
  Empty,
  Cover,
  TargetDate,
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
  validAgent,
} from "../lib/studio";
import type { AgentKey, Channel, Piece, Status } from "../lib/types";
export function InboxPage() {
  const { pending, pieces, open, brand, db, switchBrand } = useStudio();
  const [status, filter] = useState<Status | "all">("pending_approval"),
    [channel, filterChannel] = useState<Channel | "">("");
  const list = (
    status === "pending_approval"
      ? pending
      : pieces.filter((p) => status === "all" || p.status === status)
  ).filter((p) => !channel || p.channels.includes(channel));
  return (
    <>
      <Heading
        title="Aprobaciones"
        sub={
          brand.slug === "bravat"
            ? "Revisa el contenido y elige si quieres programarlo en Buffer."
            : "Revisa el contenido de Grupo Corca para su publicación manual."
        }
      >
        <select
          className="shrink"
          aria-label="Marca"
          value={brand.id}
          onChange={(e) => switchBrand(e.target.value)}
        >
          {db.brands
            .filter((b) => b.active)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </select>
        <select
          className="shrink"
          aria-label="Canal"
          value={channel}
          onChange={(e) => filterChannel(e.target.value as Channel | "")}
        >
          <option value="">Todos los canales</option>
          {keys.map((c) => (
            <option value={c} key={c}>
              {channels[c]}
            </option>
          ))}
        </select>
      </Heading>
      <div className="tabs">
        {(
          [
            "pending_approval",
            "changes_requested",
            "approved",
            "scheduled",
            "rejected",
            "all",
          ] as const
        ).map((s) => (
          <button
            key={s}
            className={s === status ? "on" : ""}
            onClick={() => filter(s)}
          >
            {s === "all" ? "Todas las piezas" : stages[s]}{" "}
            <span>
              {s === "all"
                ? pieces.length
                : pieces.filter((p) => p.status === s).length}
            </span>
          </button>
        ))}
      </div>
      <section className="card inbox">
        {list.map((p) => (
          <button className="listRow" key={p.id} onClick={() => open(p)}>
            <Cover p={p} />
            <div className="grow">
              <strong>{p.title}</strong>
              <small>
                {formats[p.format]} · {p.pillar} · {p.revision_count}{" "}
                {p.revision_count === 1 ? "revisión" : "revisiones"}
              </small>
            </div>
            <Networks list={p.channels} />
            <span className="inboxDate">
              <CalendarDays size={15} />
              <TargetDate p={p} />
            </span>
            <StatusPill status={p.status} />
            <ChevronRight size={18} />
          </button>
        ))}
        {!list.length && <Empty>No hay piezas con estos filtros.</Empty>}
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
      <p>
        {postText(p, c) || "El texto de este canal aún está en producción."}
      </p>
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
        <strong>{brand.name}</strong>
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
          Verificar logo en el video original <ExternalLink />
        </a>
      )}
      {p.format === "reel_video" && !media && (
        <small className="mediaLink">
          Vista de portada · Video no disponible
        </small>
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
    runs,
    metrics,
    connections,
  } = useStudio();
  const [artReady, setArtReady] = useState(false);
  const [programming, setProgramming] = useState(false);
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
    !Object.keys(p.buffer_post_ids ?? {}).length;
  const [videoChecked, checkVideo] = useState(false);
  const [channel, tab] = useState<Channel>(p.channels[0]),
    [decision, decide] = useState<Decision | null>(null);
  const [agent, assign] = useState<AgentKey>("copy"),
    [comment, write] = useState(""),
    [date, schedule] = useState(""),
    [error, problem] = useState("");
  const reviews = events
    .filter((e) => e.piece_id === p.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const jobs = runs.filter((r) => r.piece_id === p.id);
  const owner =
    p.assigned_agent_key || (p.status === "published" ? "smm" : null);
  const assigned = db.agents.find((a) => a.key === owner);
  const pending = p.status === "pending_approval";
  const trend = db.trends.find(
    (t) => t.id === p.trend_id && t.brand_id === p.brand_id,
  );
  // Misma identificación que studio_n8n_test en la migración 002.
  const n8nTest =
    /\[PRUEBA N8N\]/i.test(
      JSON.stringify([
        p.title,
        p.goal,
        p.pillar,
        p.brief,
        p.script,
        p.copy_by_channel,
        p.hooks_ab,
        p.cta,
        p.design_assets,
        trend?.title,
      ]),
    ) || /#prueba-n8n$/i.test(trend?.source_url ?? "");
  const [viewedAt] = useState(() => Date.now());
  const scheduleDue =
    p.status === "scheduled" &&
    p.scheduled_for &&
    Date.parse(p.scheduled_for) > viewedAt;
  const running = jobs.some((j) => j.status === "running");
  const message = (s: string) => problem(s);
  async function review() {
    if (!decision) return;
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
        ? "Pieza aprobada. No se ha publicado."
        : decision === "rejected"
          ? "Pieza archivada."
          : "Cambios solicitados a " + roles[agent].toLowerCase() + ".",
    );
    if (saved) close();
    else
      message(
        "No se pudo guardar la decisión. Cierra la pieza y revisa su estado antes de reintentar.",
      );
  }
  async function execute() {
    if (!owner) return;
    if (owner === "smm" && (n8nTest || !demo || brand.slug !== "bravat"))
      return;
    const scheduled_for = date ? instant(date) : null;
    if (
      p.status === "approved" &&
      (!scheduled_for || Date.parse(scheduled_for) <= Date.now())
    )
      return message("Elige una fecha y hora futuras válidas de Tijuana.");
    const result = await act(
      {
        type: "dispatch",
        agent_key: owner,
        brand_id: p.brand_id,
        piece_id: p.id,
        ...(scheduled_for ? { scheduled_for } : {}),
      },
      demo
        ? "Simulación completada. Revisa el nuevo estado en Pipeline."
        : "Tarea completada con Gemini.",
    );
    if (result) close();
    else
      message(
        "Revisa si el agente está activo y si la conexión está disponible.",
      );
  }
  const warning = brandIssues(brand, p);
  if (!logoUrl(brand, p))
    warning.push(
      "La pieza necesita el logo de " + brand.name + ". Revisa Guía de marca.",
    );
  return (
    <Modal wide title={p.title} close={close}>
      <div className="reviewGrid">
        <section>
          <div className="tabs mini">
            {p.channels.map((c) => (
              <button
                key={c}
                className={channel === c ? "on" : ""}
                onClick={() => {
                  if (c !== channel) setArtReady(false);
                  tab(c);
                }}
              >
                <span aria-hidden="true">
                  <Social c={c} />
                </span>
                {channels[c]}
              </button>
            ))}
          </div>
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
        </section>
        <section className="stack">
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
          <div>
            <h3>Objetivo</h3>
            <p>{p.goal}</p>
          </div>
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
              Pieza de prueba. La aprobación y la publicación están bloqueadas.
              {pending && " Rechaza la pieza para terminar el ensayo."}
            </div>
          )}
          {p.is_sample ? (
            <p className="notice">
              Ejemplo de consulta. Las acciones están bloqueadas para proteger
              las cuentas reales.
            </p>
          ) : pending ? (
            user.role === "supervisor" ? (
              <div className="stack decisions">
                {incompleteVideo && !n8nTest && (
                  <p className="notice">
                    Puedes aprobar el guion y la portada. Para programar se
                    necesita el archivo final de video con el logo.
                  </p>
                )}
                {!n8nTest && allowBuffer && (
                  <button
                    type="button"
                    className="primary approve"
                    disabled={busy || warning.length > 0 || !artReady}
                    onClick={() => {
                      problem("");
                      setProgramming(true);
                    }}
                  >
                    <CalendarCheck size={19} />
                    Aprobar y programar
                  </button>
                )}
                {!n8nTest && (
                  <button
                    className={allowBuffer ? "btn" : "primary approve"}
                    disabled={busy || warning.length > 0 || !artReady}
                    onClick={() => {
                      problem("");
                      decide("approved");
                    }}
                  >
                    <CircleCheckBig size={19} />
                    {incompleteVideo
                      ? "Aprobar guion y portada"
                      : allowBuffer
                        ? "Solo aprobar"
                        : "Aprobar pieza"}
                  </button>
                )}
                <div className="flex gap-2">
                  {!n8nTest && (
                    <button
                      className="btn flex-1"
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
                Solo el Director Creativo puede aprobar, pedir cambios o
                rechazar esta pieza.
              </div>
            )
          ) : (
            owner &&
            !(n8nTest && owner === "smm") && (
              <div className="stack decisions">
                <h3>
                  {assigned?.name}
                  {!assigned?.is_active && " · En pausa"}
                </h3>
                {demo && brand.slug === "bravat" && p.status === "approved" && (
                  <label>
                    Programar en horario de Tijuana
                    <input
                      type="datetime-local"
                      value={date}
                      onChange={(e) => schedule(e.target.value)}
                    />
                  </label>
                )}
                {owner === "smm" && (!demo || brand.slug !== "bravat") ? (
                  <p>
                    {p.status === "published"
                      ? "Consulta los resultados por canal."
                      : brand.slug !== "bravat"
                        ? "Grupo Corca se gestiona de forma manual. Copia el texto del canal desde la vista previa."
                        : running
                          ? "Se está confirmando el envío. Revisa el historial antes de publicar por tu cuenta."
                          : Object.keys(p.buffer_post_ids ?? {}).length
                            ? "Abre cada canal para consultar la fecha de Buffer o copiar el texto de los canales manuales."
                            : p.buffer_selected_channels?.length
                              ? "Consulta la actividad de agentes antes de publicar manualmente."
                              : "Aprobada sin programar. Puedes copiar el texto de cada canal."}
                  </p>
                ) : scheduleDue ? (
                  <p>En espera de la hora programada.</p>
                ) : running ? (
                  <p>Ejecución en curso.</p>
                ) : !demo && !connections.gemini ? (
                  <p>Configura la clave de Gemini para ejecutar la tarea.</p>
                ) : (
                  <button
                    className="primary"
                    disabled={busy || !assigned?.is_active}
                    onClick={execute}
                  >
                    <RefreshCw size={16} />
                    {p.status === "approved"
                      ? "Programar"
                      : p.status === "scheduled"
                        ? demo
                          ? "Simular publicación"
                          : "Enviar a publicar"
                        : p.status === "published"
                          ? "Actualizar métricas"
                          : demo
                            ? "Simular siguiente paso"
                            : "Ejecutar agente"}
                  </button>
                )}
                {error && !decision && <p className="red">{error}</p>}
              </div>
            )
          )}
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
          {p.cta && (
            <div>
              <h3>Llamado a la acción</h3>
              <p>{p.cta}</p>
            </div>
          )}
          {p.hooks_ab?.a && (
            <div>
              <h3>Ganchos A/B</h3>
              <p>A · {p.hooks_ab.a}</p>
              <p>B · {p.hooks_ab.b}</p>
            </div>
          )}
          <details open>
            <summary>Guion y estructura</summary>
            <p className="whitespace-pre-line">
              {p.script || "Aún no se ha redactado el guion."}
            </p>
          </details>
          {Object.keys(p.brief || {}).length > 0 && (
            <details>
              <summary>Brief de producción</summary>
              {Object.entries(p.brief).map(([k, v]) => (
                <p key={k}>
                  <strong>{k}</strong> · {v}
                </p>
              ))}
            </details>
          )}
          <div className="timeline">
            <h3>
              <History size={16} /> Historial de revisiones
            </h3>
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
                    {e.reviewer_id
                      ? "Director Creativo"
                      : demo || p.is_sample
                        ? "Ejemplo"
                        : "Sistema"}
                  </small>
                  <p>{e.comment}</p>
                </div>
              ))
            ) : (
              <p>Sin decisiones previas.</p>
            )}
          </div>
          {jobs.length > 0 && (
            <details>
              <summary>Actividad de agentes ({jobs.length})</summary>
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
      {programming &&
        allowBuffer &&
        !n8nTest &&
        pending &&
        !p.is_sample &&
        user.role === "supervisor" && (
          <ScheduleOptions
            piece={p}
            source={source}
            close={() => setProgramming(false)}
            accepted={close}
            approveOnly={() => {
              setProgramming(false);
              decide("approved");
            }}
          />
        )}
      {decision && (!n8nTest || decision === "rejected") && (
        <Modal
          title={
            decision === "approved"
              ? "Confirmar aprobación"
              : decision === "rejected"
                ? "Rechazar pieza"
                : "Pedir cambios"
          }
          close={() => decide(null)}
        >
          <div className="stack">
            <strong>{p.title}</strong>
            {decision === "changes_requested" ? (
              <label>
                ¿Qué agente debe corregirlo?
                <select
                  value={agent}
                  onChange={(e) => assign(e.target.value as AgentKey)}
                >
                  {db.agents
                    .filter((a) =>
                      demo
                        ? validAgent(a.key, p.format)
                        : !["researcher", "smm"].includes(a.key),
                    )
                    .map((a) => (
                      <option value={a.key} key={a.key} disabled={!a.is_active}>
                        {a.name}
                        {a.is_active ? "" : " · En pausa"}
                      </option>
                    ))}
                </select>
              </label>
            ) : decision === "approved" ? (
              <div className="notice">
                <ShieldCheck size={19} />
                {demo
                  ? "Esta aprobación es simulada. No se enviará nada a redes."
                  : "La pieza se guardará como aprobada. No se programará ni se enviará a ninguna red."}
              </div>
            ) : (
              <p>La pieza quedará archivada con el motivo que indiques.</p>
            )}
            {decision === "approved" && p.video_url && (
              <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <input
                  type="checkbox"
                  checked={videoChecked}
                  style={{ width: 18, height: 18 }}
                  onChange={(event) => checkVideo(event.target.checked)}
                />
                Verifiqué que el video original incluye el logo de {brand.name}{" "}
                durante todas las escenas.
              </label>
            )}
            <label>
              {decision === "approved"
                ? "Nota opcional"
                : decision === "rejected"
                  ? "Motivo del rechazo"
                  : "Indica qué debe cambiar"}
              <textarea
                rows={4}
                value={comment}
                maxLength={5000}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            {error && <p className="red">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className="btn" onClick={() => decide(null)}>
                Cancelar
              </button>
              <button
                disabled={
                  busy ||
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
