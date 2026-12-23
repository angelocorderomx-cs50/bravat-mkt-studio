"use client";

import { Dropdown } from "./Dropdown";
import { Learning } from "./Learning";
import { BufferSettings } from "./BufferSettings";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Database,
  FileText,
  Film,
  ImagePlus,
  Mail,
  LoaderCircle,
  Paintbrush,
  Pause,
  PenLine,
  Play,
  Plus,
  Sparkles,
  RotateCcw,
  Save,
  ScanSearch,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  X,
} from "lucide-react";
import { dateLabel, dollars, rate, roles } from "../lib/studio";
import type { Agent, AgentKey, Run } from "../lib/types";
import { Empty, Heading, Modal, useStudio } from "./ui";
import { Account } from "./Account";
import { Users } from "./Users";
import { WebExplorer } from "./WebExplorer";
import { ReferencesButton, VisualReferences } from "./VisualReferences";
import { editorialDay } from "../lib/editorial";
import { logoUrl } from "../lib/logos";
import logoStyles from "./LogoUpload.module.css";
import { day } from "../lib/studio";
import { GenerateToday } from "./GenerateToday";
import "./manage.css";

const agentIcons = {
  researcher: ScanSearch,
  director: Target,
  creator: FileText,
  copy: PenLine,
  designer: Paintbrush,
  video: Film,
  smm: Send,
};
const runState = {
  succeeded: "Completada",
  failed: "Fallida",
  running: "En curso",
};
const peso = (usd: number) => dollars(usd * rate);
const total = (runs: Run[]) =>
  runs.reduce((sum, r) => sum + Number(r.cost_usd), 0);
const duration = (run: Run) =>
  run.status === "running"
    ? "En curso"
    : (run.duration_ms / 1000).toLocaleString("es-MX", {
        maximumFractionDigits: 2,
      }) + " s";
const perPage = 10;
const defaultModel = "gemini-3.5-flash-lite";
const geminiModel = /^gemini-[a-z0-9][a-z0-9.-]{0,125}$/;
function activeModel(agent: Agent, configured: string) {
  if (agent.key === "smm") return agent.model_name;
  return agent.model_name !== "gemini-2.5-flash" &&
    agent.model_name !== defaultModel &&
    geminiModel.test(agent.model_name)
    ? agent.model_name
    : configured || defaultModel;
}

function Status({ run }: { run: Run }) {
  return (
    <span className={"mg-tag mg-" + run.status}>
      {run.status === "failed" &&
      run.agent_key !== "smm" &&
      /HTTP 429/.test(run.error_message || "")
        ? "Límite de Gemini"
        : runState[run.status]}
    </span>
  );
}

function AgentEditor({ agent, close }: { agent: Agent; close: () => void }) {
  const { act, busy, runs, brand, db, connections } = useStudio();
  const [active, setActive] = useState(agent.is_active);
  const [model, setModel] = useState(
    agent.key !== "smm" &&
      (agent.model_name === "gemini-2.5-flash" ||
        !geminiModel.test(agent.model_name))
      ? defaultModel
      : agent.model_name,
  );
  const [prompt, setPrompt] = useState(agent.system_prompt);
  const [error, setError] = useState("");
  const recent = runs.filter((r) => r.agent_key === agent.key).slice(0, 3);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (agent.key !== "smm" && !geminiModel.test(model.trim())) {
      setError(
        "Usa un identificador de Gemini que empiece con gemini- y esté en minúsculas.",
      );
      return;
    }
    const current = db.agents.find((a) => a.key === agent.key);
    if (
      !current ||
      current.is_active !== agent.is_active ||
      current.system_prompt !== agent.system_prompt ||
      current.model_name !== agent.model_name
    ) {
      setError(
        "La configuración cambió. Cierra esta ventana y vuelve a abrir el agente.",
      );
      return;
    }
    const saved = await act(
      {
        type: "agent",
        key: agent.key,
        is_active: active,
        model_name: model.trim(),
        system_prompt: prompt.trim(),
      },
      "Se actualizó el agente para todas las marcas.",
    );
    if (saved) close();
    else
      setError(
        "No pudimos guardar los cambios. Revisa la configuración e intenta de nuevo.",
      );
  }
  return (
    <Modal title={agent.name} close={close}>
      <form className="stack" onSubmit={save}>
        <p>{agent.role_description}</p>
        <div className="flex flex-wrap gap-2">
          <ReferencesButton />
          <WebExplorer initialAgent={agent.key} />
        </div>
        <div className="mg-line">
          <span className="mg-sub">
            <strong>{active ? "Activo" : "En pausa"}</strong>
            <small>Aplica a todas las marcas.</small>
          </span>
          <button
            className="btn"
            type="button"
            onClick={() => setActive(!active)}
          >
            {active ? <Pause size={15} /> : <Play size={15} />}
            {active ? "Pausar" : "Activar"}
          </button>
        </div>
        <label>
          {agent.key === "smm"
            ? "Herramienta de publicación"
            : "Modelo de Gemini"}
          <input
            value={model}
            required
            maxLength={agent.key === "smm" ? 200 : 133}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setModel(e.target.value)}
          />
          {agent.key !== "smm" && (
            <small className="mg-model">
              {defaultModel} usa el modelo de Vercel (
              {connections.model || defaultModel}).
            </small>
          )}
        </label>
        <label>
          Instrucciones del sistema
          <textarea
            className="mg-text"
            rows={7}
            value={prompt}
            required
            maxLength={50000}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>
        {agent.key === "smm" && (
          <p className="notice">
            Admin y Director pueden aprobar la programación.
          </p>
        )}
        <div>
          <h3>Últimas ejecuciones de {brand.name}</h3>
          {recent.length ? (
            recent.map((r) => (
              <div className="mg-recent" key={r.id}>
                <small>{dateLabel(r.created_at, false, true)}</small>
                <Status run={r} />
                <strong>{dollars(r.cost_usd, 4)}</strong>
              </div>
            ))
          ) : (
            <small>Todavía no hay ejecuciones.</small>
          )}
        </div>
        {error && (
          <p className="red" role="alert">
            {error}
          </p>
        )}
        <div className="mg-buttons">
          <button type="button" className="btn" onClick={close}>
            Cancelar
          </button>
          <button
            className="primary"
            disabled={busy || !model.trim() || !prompt.trim()}
          >
            <Save size={16} />
            Guardar cambios
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RunDetails({ run, close }: { run: Run; close: () => void }) {
  const { pieces, open } = useStudio();
  const piece = pieces.find((p) => p.id === run.piece_id);
  return (
    <Modal
      title={"Ejecución de " + roles[run.agent_key].toLowerCase()}
      close={close}
    >
      <div className="stack">
        <div className="mg-line">
          <span>{dateLabel(run.created_at, true, true)}</span>
          <Status run={run} />
        </div>
        <dl className="mg-data">
          {[
            ["Modelo", run.model_used],
            ["Duración", duration(run)],
            ["Tokens de entrada", run.tokens_input],
            ["Tokens de salida", run.tokens_output],
            ["Costo estimado en USD", dollars(run.cost_usd, 4)],
          ].map(([label, value]) => (
            <div className="mg-line" key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          {run.error_message && (
            <>
              <h3>Motivo del error</h3>
              <p className="mg-detail red">{run.error_message}</p>
            </>
          )}
          {(run.output_preview || !run.error_message) && (
            <>
              <h3>
                {/^Calidad /i.test(run.output_preview || "")
                  ? "Evaluación y resultado"
                  : "Resultado"}
              </h3>
              <p className="mg-detail">
                {run.output_preview || "Todavía no se recibe la respuesta."}
              </p>
            </>
          )}
        </div>
        {piece && (
          <button
            className="btn mg-piece"
            onClick={() => {
              close();
              open(piece);
            }}
          >
            {piece.title}
            <ArrowRight size={16} />
          </button>
        )}
      </div>
    </Modal>
  );
}

function learningTab() {
  return (
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("tab") === "aprendizaje"
  );
}
export function Agents() {
  const [learning, setLearning] = useState(learningTab);
  useEffect(() => {
    const changed = () => setLearning(learningTab());
    window.addEventListener("popstate", changed);
    return () => window.removeEventListener("popstate", changed);
  }, []);
  function choose(next: boolean) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("tab", "aprendizaje");
    else url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url);
    setLearning(next);
  }
  return (
    <>
      <div
        className="mg-tabs mg-switch"
        role="group"
        aria-label="Vista de agentes"
      >
        <button
          type="button"
          aria-pressed={!learning}
          onClick={() => choose(false)}
        >
          Agentes
        </button>
        <button
          type="button"
          aria-pressed={learning}
          onClick={() => choose(true)}
        >
          Aprendizaje
        </button>
      </div>
      {learning ? <Learning /> : <AgentList />}
    </>
  );
}

function AgentList() {
  const { db, runs, brand, connections } = useStudio();
  const [editing, edit] = useState<Agent | null>(null);
  const [selected, inspect] = useState<Run | null>(null);
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const log = useRef<HTMLElement>(null);
  const filtered = runs.filter(
    (r) =>
      (!agent || agent === r.agent_key) && (!status || status === r.status),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / perPage)),
    offset = Math.min(page, pages - 1) * perPage;
  const cost = total(runs);
  function seeLog(key: AgentKey) {
    setAgent(key);
    setStatus("");
    setPage(0);
    log.current?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <>
      <Heading
        title="Agentes y costos"
        sub={brand.name + " · Costos estimados en USD"}
      >
        <ReferencesButton />
        <WebExplorer />
      </Heading>
      <div className="mg-grid">
        {db.agents.map((a) => {
          const Icon = agentIcons[a.key];
          const own = runs.filter((r) => r.agent_key === a.key);
          const complete = own.filter((r) => r.status !== "running");
          const mistakes = complete.filter((r) => r.status === "failed").length;
          return (
            <article className="card mg-agent" key={a.key}>
              <div className="mg-line">
                <span className={"mg-icon mg-" + a.key}>
                  <Icon size={20} />
                </span>
                <span
                  className={
                    "mg-tag " + (a.is_active ? "mg-succeeded" : "mg-paused")
                  }
                >
                  {a.is_active ? "Activo" : "En pausa"}
                </span>
              </div>
              <div>
                <h3>{a.name}</h3>
                <small className="mg-model">
                  {activeModel(a, connections.model)}
                </small>
              </div>
              <p>{a.role_description}</p>
              <dl className="mg-stats">
                <div>
                  <dt>Ejecuciones</dt>
                  <dd>{own.length}</dd>
                </div>
                <div>
                  <dt>Error</dt>
                  <dd className={mistakes ? "red" : ""}>
                    {complete.length
                      ? (mistakes / complete.length).toLocaleString("es-MX", {
                          style: "percent",
                          maximumFractionDigits: 1,
                        })
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Costo estimado</dt>
                  <dd>{dollars(total(own), 4)}</dd>
                </div>
              </dl>
              <small>
                {own.length
                  ? "Última · " + dateLabel(own[0].created_at, false, true)
                  : "Sin actividad"}
              </small>
              <div className="mg-line">
                <button
                  className="btn"
                  onClick={() => edit(a)}
                  aria-label={"Configurar " + a.name}
                >
                  <SlidersHorizontal size={15} />
                  Configurar
                </button>
                <button
                  className="mg-link"
                  onClick={() => seeLog(a.key)}
                  aria-label={"Ver registro de " + a.name}
                >
                  Registro
                  <ChevronRight size={14} />
                </button>
              </div>
            </article>
          );
        })}
        <article className="card mg-total">
          <ChartNoAxesCombined size={26} />
          <h3>Costo estimado acumulado</h3>
          <div>
            <strong>{dollars(cost, cost > 0 && cost < 0.01 ? 4 : 2)}</strong>{" "}
            USD<p>≈ {peso(cost)} MXN</p>
          </div>
          <small>1 USD ≈ {rate.toLocaleString("es-MX")} MXN</small>
          <div className="mg-line">
            <span>
              {db.agents.filter((a) => a.is_active).length} de{" "}
              {db.agents.length} activos
            </span>
            <span>{runs.length} ejecuciones</span>
          </div>
        </article>
      </div>
      <section className="card mg-log" ref={log}>
        <div className="mg-line">
          <div>
            <h2>Registro de ejecuciones</h2>
            <small>Horario de Tijuana · Costos estimados en USD</small>
          </div>
          <div className="mg-controls">
            <Dropdown
              label="Filtrar por agente"
              value={agent}
              onChange={(value) => {
                setAgent(value);
                setPage(0);
              }}
              options={[
                { value: "", label: "Todos los agentes" },
                ...db.agents.map((a) => ({
                  value: a.key,
                  label: roles[a.key],
                })),
              ]}
            />
            <Dropdown
              label="Filtrar por resultado"
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPage(0);
              }}
              options={[
                { value: "", label: "Todos los estados" },
                ...Object.entries(runState).map(([value, label]) => ({
                  value,
                  label,
                })),
              ]}
              align="end"
            />
          </div>
        </div>
        {filtered.length ? (
          <>
            <div className="mg-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Fecha y hora",
                      "Agente",
                      "Resultado",
                      "Modelo",
                      "Duración",
                      "Costo estimado",
                      "Detalle",
                    ].map((name) => (
                      <th key={name}>{name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(offset, offset + perPage).map((r) => (
                    <tr key={r.id}>
                      <td>{dateLabel(r.created_at, true, true)}</td>
                      <td>{roles[r.agent_key]}</td>
                      <td>
                        <Status run={r} />
                        {/^Calidad \d{1,3}\/100\b/i.test(
                          r.output_preview || "",
                        ) && (
                          <small>
                            {
                              r.output_preview.match(
                                /^Calidad \d{1,3}\/100/i,
                              )?.[0]
                            }
                          </small>
                        )}
                      </td>
                      <td className="mg-model-cell" title={r.model_used}>
                        {r.model_used}
                      </td>
                      <td>{duration(r)}</td>
                      <td>{dollars(r.cost_usd, 4)}</td>
                      <td>
                        <button className="mg-link" onClick={() => inspect(r)}>
                          Ver
                          <ChevronRight size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mg-line">
              <small>
                {offset + 1}–{Math.min(offset + perPage, filtered.length)} de{" "}
                {filtered.length} registros
              </small>
              <div className="mg-buttons">
                <button
                  className="iconbtn"
                  disabled={!offset}
                  aria-label="Página anterior"
                  onClick={() => setPage(offset / perPage - 1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  className="iconbtn"
                  disabled={offset + perPage >= filtered.length}
                  aria-label="Página siguiente"
                  onClick={() => setPage(offset / perPage + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <Empty>No hay ejecuciones para estos filtros.</Empty>
        )}
      </section>
      {editing && <AgentEditor agent={editing} close={() => edit(null)} />}
      {selected && <RunDetails run={selected} close={() => inspect(null)} />}
    </>
  );
}

const hex = /^#[0-9a-f]{6}$/i;
function ListEditor({
  label,
  items,
  setItems,
  placeholder,
  max,
}: {
  label: string;
  items: string[];
  setItems: (items: string[]) => void;
  placeholder: string;
  max: number;
}) {
  return (
    <div className="mg-items">
      <h3>{label}</h3>
      {items.map((value, i) => (
        <div className="mg-field" key={i}>
          <input
            aria-label={label + " " + (i + 1)}
            maxLength={max}
            value={value}
            placeholder={placeholder}
            onChange={(e) =>
              setItems(items.map((x, j) => (j === i ? e.target.value : x)))
            }
          />
          <button
            className="iconbtn"
            type="button"
            aria-label={"Quitar " + (value || "campo")}
            onClick={() => setItems(items.filter((_, j) => j !== i))}
          >
            <X size={15} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="mg-link"
        disabled={items.length >= 200}
        onClick={() => setItems([...items, ""])}
      >
        <Plus size={14} />
        Agregar {max === 200 ? "palabra" : "llamado"}
      </button>
    </div>
  );
}

function guideBlocks(value: string) {
  return value.split(/\n\n?(?=#{1,3}[ \t])/).map((block) => {
    const heading = block.match(/^(#{1,3})[ \t]+([^\n]*)\n?/);
    return {
      level: heading?.[1] || "",
      title: heading?.[2] || "",
      text: block.slice(heading?.[0].length || 0),
    };
  });
}

const logoTypes = ["image/png", "image/jpeg", "image/webp"];

function BrandLogo() {
  const { brand, user, demo, busy, refresh, notify } = useStudio();
  const picker = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ file: File; url: string } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [decoded, setDecoded] = useState("");
  const [broken, setBroken] = useState("");
  const current = logoUrl(brand);
  const source = pending?.url ?? current;
  const failed = Boolean(source && broken === source);
  const editable = user.role === "admin" && !demo;
  const ready = pending && decoded === pending.url;

  useEffect(() => {
    if (pending) return () => URL.revokeObjectURL(pending.url);
  }, [pending]);

  function select(file?: File) {
    if (!editable || saving) return;
    setPending(null);
    setError("");
    if (!file) return;
    if (!logoTypes.includes(file.type))
      return setError("Elige una imagen PNG, JPG o WebP.");
    if (!file.size || file.size > 2 * 1024 * 1024)
      return setError("Elige una imagen que no esté vacía y pese hasta 2 MB.");
    setPending({ file, url: URL.createObjectURL(file) });
  }

  async function upload() {
    if (!editable || !pending || !ready || busy || saving || failed) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(
        "/api/studio?logo=" + encodeURIComponent(brand.id),
        {
          method: "POST",
          headers: { "Content-Type": pending.file.type },
          body: pending.file,
        },
      );
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(
          result.error || "No se pudo guardar el logo. Intenta de nuevo.",
        );
        if (response.status === 401 || response.status === 409) await refresh();
        return;
      }
      await refresh();
      setPending(null);
      notify("Se guardó el logo de " + brand.name + ".");
    } catch {
      setError(
        "No pudimos confirmar la carga. Revisa tu conexión y el logo guardado.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className={"card " + logoStyles.panel}
      aria-labelledby="logo-heading"
    >
      <div className={logoStyles.preview}>
        {source && !failed ? (
          // Vista local o privada. No enviar el archivo a un optimizador externo.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={source}
            alt={
              (pending ? "Vista previa del logo de " : "Logo de ") + brand.name
            }
            src={source}
            onLoad={() => setDecoded(source)}
            onError={() => setBroken(source)}
          />
        ) : (
          <ImagePlus aria-hidden size={32} />
        )}
      </div>
      <div className={logoStyles.details}>
        <div className={logoStyles.row}>
          <h2 id="logo-heading">Logo de {brand.name}</h2>
          <span
            aria-live="polite"
            className={
              "mg-tag " +
              (failed || !source
                ? "mg-failed"
                : pending
                  ? "mg-running"
                  : "mg-succeeded")
            }
          >
            {failed
              ? "Revisar archivo"
              : pending
                ? "Vista previa"
                : current
                  ? "Activo"
                  : "Pendiente"}
          </span>
        </div>
        <p>
          {pending
            ? "Se aplicará a piezas nuevas y pendientes."
            : current
              ? "Las piezas aprobadas conservan su logo original."
              : "Sube un logo antes de aprobar."}
        </p>
        {editable ? (
          <>
            <input
              hidden
              ref={picker}
              type="file"
              accept={logoTypes.join(",")}
              aria-label={"Archivo del logo de " + brand.name}
              onChange={(e) => {
                select(e.currentTarget.files?.[0]);
                e.currentTarget.value = "";
              }}
            />
            <div className={logoStyles.row}>
              <button
                type="button"
                className={pending || current ? "btn" : "primary"}
                disabled={saving || busy}
                onClick={() => picker.current?.click()}
              >
                <ImagePlus size={16} />
                {pending
                  ? "Elegir otro archivo"
                  : current
                    ? "Cambiar logo"
                    : "Subir logo"}
              </button>
              {pending ? (
                <>
                  <button
                    type="button"
                    className="primary"
                    disabled={!ready || failed || busy || saving}
                    onClick={upload}
                  >
                    {saving ? (
                      <LoaderCircle size={16} className="animate-spin" />
                    ) : (
                      <Save size={16} />
                    )}
                    {saving ? "Guardando…" : "Guardar logo"}
                  </button>
                  <button
                    type="button"
                    className="mg-link"
                    disabled={saving}
                    onClick={() => select()}
                  >
                    Cancelar
                  </button>
                </>
              ) : (
                <small>PNG, JPG o WebP · Máximo 2 MB</small>
              )}
            </div>
            {pending && (
              <small>
                {pending.file.name} · {Math.ceil(pending.file.size / 1024)} KB
              </small>
            )}
          </>
        ) : (
          <small>
            {demo
              ? "Logo de demostración."
              : "Un Admin puede actualizar el logo."}
          </small>
        )}
        {(error || failed) && (
          <p role="alert" className={logoStyles.error}>
            {error ||
              (pending
                ? "No se pudo abrir la imagen. Elige otro archivo."
                : "No se pudo mostrar el logo guardado. Actualiza la página.")}
          </p>
        )}
      </div>
    </section>
  );
}

export function BrandPage() {
  const { brand, act, busy, notify } = useStudio();
  const [initial, setInitial] = useState(brand);
  const [md, setMd] = useState(brand.brand_md);
  const focus = editorialDay(brand, day());
  const [palette, setPalette] = useState(brand.palette);
  const [words, setWords] = useState(brand.banned_words);
  const [ctas, setCtas] = useState(brand.approved_ctas);
  const [view, setView] = useState("Secciones");
  const blocks = guideBlocks(md);
  const join = (list: typeof blocks) =>
    setMd(
      list
        .map((b) => (b.level ? b.level + " " + b.title + "\n" : "") + b.text)
        .join("\n\n"),
    );
  const changed =
    md !== initial.brand_md ||
    [palette, words, ctas].some(
      (list, i) =>
        JSON.stringify(list) !==
        JSON.stringify(
          [initial.palette, initial.banned_words, initial.approved_ctas][i],
        ),
    );
  function undo() {
    setInitial(brand);
    setMd(brand.brand_md);
    setPalette(brand.palette);
    setWords(brand.banned_words);
    setCtas(brand.approved_ctas);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!md.trim() || md.length > 50000)
      return notify("La guía debe tener entre 1 y 50,000 caracteres.", true);
    if (!palette.every((c) => hex.test(c)))
      return notify("Usa seis dígitos hexadecimales para cada color.", true);
    if (
      brand.brand_md !== initial.brand_md ||
      JSON.stringify([
        brand.palette,
        brand.banned_words,
        brand.approved_ctas,
      ]) !==
        JSON.stringify([
          initial.palette,
          initial.banned_words,
          initial.approved_ctas,
        ])
    ) {
      return notify(
        "La guía se actualizó en otra sesión. Usa Descartar para cargar la última versión.",
        true,
      );
    }
    const clean = (list: string[]) => [
      ...new Set(list.map((s) => s.trim()).filter(Boolean)),
    ];
    const data = {
      id: brand.id,
      brand_md: md.trim(),
      palette,
      banned_words: clean(words),
      approved_ctas: clean(ctas),
    };
    if (
      await act(
        { type: "brand", ...data },
        "Se guardó la guía de " + brand.name + ".",
      )
    ) {
      setInitial({ ...brand, ...data });
      setMd(data.brand_md);
      setWords(data.banned_words);
      setCtas(data.approved_ctas);
    }
  }
  return (
    <>
      <Heading
        title="Guía de marca"
        sub={brand.name + " · Identidad y redacción"}
      >
        {changed && (
          <button type="button" className="btn" onClick={undo}>
            Descartar
          </button>
        )}
        <button
          form="studio-brand-guide"
          type="submit"
          className="primary"
          disabled={busy || !changed}
        >
          <Save size={16} />
          Guardar cambios
        </button>
      </Heading>
      <div style={{ marginBottom: 18 }}>
        <VisualReferences />
      </div>
      <BrandLogo />
      <form id="studio-brand-guide" onSubmit={save}>
        {focus && (
          <section className="card stack" style={{ marginBottom: 18 }}>
            <div className="mg-line">
              <h2>Enfoque de hoy · {focus.name}</h2>
              <span className="mg-tag mg-succeeded">
                {brand.approved_ctas.length} llamados a la acción
              </span>
            </div>
            <p>{focus.advice}</p>
            {brand.slug === "grupo-corca" && !focus.noListing && (
              <small>Los datos de inmuebles requieren ficha oficial.</small>
            )}
          </section>
        )}
        <div className="mg-guide">
          <section className="card stack">
            <div className="mg-line">
              <h2>Identidad y voz</h2>
              <div className="mg-tabs">
                {["Secciones", "Markdown", "Vista previa"].map((tab) => (
                  <button
                    type="button"
                    key={tab}
                    aria-pressed={view === tab}
                    onClick={() => setView(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
            {view === "Markdown" ? (
              <label>
                BRAND.md
                <textarea
                  rows={20}
                  className="mg-text mg-markdown"
                  maxLength={50000}
                  value={md}
                  onChange={(e) => setMd(e.target.value)}
                />
              </label>
            ) : view === "Vista previa" ? (
              <div className="mg-preview">
                {blocks.map((b, i) => (
                  <div key={i}>
                    {b.level === "#" ? <h2>{b.title}</h2> : <h3>{b.title}</h3>}
                    <p>{b.text}</p>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {blocks.map((b, i) => (
                  <div className="mg-block" key={i}>
                    <div className="mg-field">
                      {b.level ? (
                        <input
                          value={b.title}
                          aria-label={"Título de sección " + (i + 1)}
                          placeholder="Título de sección"
                          onChange={(e) =>
                            join(
                              blocks.map((x, j) =>
                                i === j ? { ...x, title: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      ) : (
                        <h3>Introducción</h3>
                      )}
                      {blocks.length > 1 && (
                        <button
                          className="iconbtn"
                          type="button"
                          aria-label={"Quitar sección " + (b.title || i + 1)}
                          onClick={() => join(blocks.filter((_, j) => j !== i))}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                    <textarea
                      className="mg-text"
                      rows={Math.max(
                        3,
                        Math.min(10, Math.ceil(b.text.length / 65) + 1),
                      )}
                      aria-label={
                        "Contenido de " + (b.title || "la sección " + (i + 1))
                      }
                      value={b.text}
                      onChange={(e) =>
                        join(
                          blocks.map((x, j) =>
                            i === j ? { ...x, text: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
                <button
                  type="button"
                  className="mg-link"
                  onClick={() =>
                    join([
                      ...blocks,
                      { level: "##", title: "Nueva sección", text: "" },
                    ])
                  }
                >
                  <Plus size={15} />
                  Agregar sección
                </button>
              </>
            )}
          </section>
          <div className="stack">
            <section className="card stack">
              <h2>Paleta de colores</h2>
              <div className="mg-palette">
                {palette.map((color, i) => (
                  <div key={i} className="mg-swatch">
                    <input
                      type="color"
                      aria-label={"Elegir color " + (i + 1)}
                      value={hex.test(color) ? color : "#ffffff"}
                      onChange={(e) =>
                        setPalette(
                          palette.map((x, j) => (i === j ? e.target.value : x)),
                        )
                      }
                    />
                    <div className="mg-field">
                      <input
                        aria-label={"Código de color " + (i + 1)}
                        maxLength={7}
                        value={color}
                        onChange={(e) =>
                          setPalette(
                            palette.map((x, j) =>
                              i === j ? e.target.value : x,
                            ),
                          )
                        }
                      />
                      <button
                        type="button"
                        disabled={palette.length === 1}
                        className="iconbtn"
                        aria-label={"Eliminar color " + (i + 1)}
                        onClick={() =>
                          setPalette(palette.filter((_, j) => i !== j))
                        }
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="mg-link"
                disabled={palette.length >= 50}
                onClick={() => setPalette([...palette, "#3089ba"])}
              >
                <Plus size={15} />
                Agregar color
              </button>
            </section>
            <section className="card stack">
              <h2>Reglas de redacción</h2>
              <ListEditor
                label="Palabras prohibidas"
                items={words}
                setItems={setWords}
                placeholder="Palabra o frase"
                max={200}
              />
              <ListEditor
                label="Llamados a la acción aprobados"
                items={ctas}
                setItems={setCtas}
                placeholder="Llamado a la acción"
                max={500}
              />
            </section>
          </div>
        </div>
        {changed && (
          <div className="mg-save">
            <small>Cambios sin guardar en {brand.name}</small>
            <button className="primary" disabled={busy}>
              <Save size={16} />
              Guardar cambios
            </button>
          </div>
        )}
      </form>
    </>
  );
}

function TestEmail() {
  const { busy, demo, connections, refresh } = useStudio();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ text: string; error: boolean } | null>(
    null,
  );

  async function send() {
    if (busy || demo || sending) return;
    setSending(true);
    setResult(null);
    try {
      const response = await fetch("/api/actions/test-email", {
        method: "POST",
      });
      const data = await response.json();
      if (response.status === 401) refresh();
      setResult({
        text: data.error || data.message || "No se pudo confirmar el envío.",
        error: !response.ok || data.status === "failed",
      });
    } catch {
      setResult({
        text: "No se pudo confirmar el envío. Revisa tu conexión.",
        error: true,
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card stack mg-automation">
      <div className="mg-line">
        <h2>Avisos de revisión</h2>
        <Mail size={20} />
      </div>
      <p>Avisa por correo cuando hay piezas por aprobar.</p>
      <small>
        Las pruebas se envían a <code>REVIEWER_EMAIL</code>.
      </small>
      <button
        className="btn"
        type="button"
        aria-busy={sending}
        disabled={busy || sending || demo}
        onClick={send}
      >
        {sending ? (
          <LoaderCircle size={16} className="animate-spin" />
        ) : (
          <Send size={16} />
        )}
        {sending ? "Enviando prueba…" : "Enviar prueba"}
      </button>
      {result ? (
        <p
          className={result.error ? "notice red" : "notice"}
          role={result.error ? "alert" : "status"}
        >
          {result.text}
        </p>
      ) : demo ? (
        <small>La simulación no envía correos.</small>
      ) : !connections.resend ? (
        <small>
          Configura RESEND_API_KEY en Vercel para activar los envíos.
        </small>
      ) : !connections.emailReady ? (
        <small>
          Revisa EMAIL_FROM, REVIEWER_EMAIL y NEXT_PUBLIC_APP_URL en Vercel.
        </small>
      ) : null}
    </section>
  );
}

function VerifyGemini() {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ message: string; ok: boolean } | null>(
    null,
  );
  async function verify() {
    if (pending) return;
    setPending(true);
    try {
      const r = await fetch("/api/studio?check=gemini", { method: "POST" });
      const b = await r.json();
      setResult({
        message: b.message || b.error || "Sin respuesta de Google.",
        ok: r.ok,
      });
    } catch {
      setResult({
        message: "No se pudo comprobar la conexión. Vuelve a intentarlo.",
        ok: false,
      });
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="stack">
      <button type="button" className="btn" disabled={pending} onClick={verify}>
        {pending ? "Consultando Google…" : "Verificar modelos"}
      </button>
      {result && (
        <p className={result.ok ? "notice" : "notice red"} role="status">
          {result.message}
        </p>
      )}
    </div>
  );
}
export function Settings() {
  const { connections, demo, reset, user, refresh } = useStudio();
  const [confirm, ask] = useState(false);
  const integrations = [
    {
      icon: Sparkles,
      name: "Gemini API",
      text: connections.gemini
        ? "Modelo general · " + connections.model
        : "Genera ideas, guiones y textos por canal.",
      value: connections.gemini ? "Configurada" : "",
    },
    {
      icon: Database,
      name: "Supabase",
      text: "Acceso privado, contenido y registro de aprobaciones.",
      value: demo ? "" : "Conectado",
    },
    {
      icon: Clock3,
      name: "Vercel Cron",
      text: "Ejecución diaria a las 15:00 UTC.",
      value: connections.cron ? "Configurado" : "",
    },
    {
      icon: Mail,
      name: "Resend",
      text: "Invitaciones y avisos de revisión.",
      value: connections.resend && connections.emailReady ? "Configurado" : "",
      pending: connections.resend ? "Faltan datos" : "Modo demo",
    },
  ];
  return (
    <>
      <Heading title="Ajustes" sub="Acceso y automatización.">
        {!demo && (
          <button className="btn" onClick={refresh}>
            <RotateCcw size={16} />
            Actualizar
          </button>
        )}
      </Heading>
      {(user.role === "admin" || demo) && <Users />}
      <BufferSettings />
      <div className="mg-settings">
        <div className="stack">
          <section className="card stack mg-automation">
            <div className="mg-line">
              <h2>Generación diaria</h2>
              <Clock3 size={20} />
            </div>
            <p>Una pieza diaria para Bravat. Grupo Corca en pausa.</p>
            <div className="mg-schedule">
              <strong>15:00 UTC</strong>
              <span>Tijuana · 7 a. m. en invierno y 8 a. m. en verano</span>
            </div>
            <GenerateToday />
            {!demo && !connections.cron && (
              <small>Configura CRON_SECRET en Vercel.</small>
            )}
          </section>
          <TestEmail />
          {demo && (
            <section className="card stack">
              <div className="mg-line">
                <h2>Acceso y aprobación</h2>
                <ShieldCheck size={20} />
              </div>
              <div className="mg-line">
                <strong className="mg-account">{user.email}</strong>
                <span className="mg-tag mg-running">
                  {user.role === "supervisor" ? "Director" : "Admin"}
                </span>
              </div>
              <p>Director y Admin pueden aprobar publicaciones.</p>
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card stack">
            <div className="mg-line">
              <h2>Conexiones</h2>
              <span
                className={"mg-tag " + (demo ? "mg-paused" : "mg-succeeded")}
              >
                {demo ? "Demostración" : "Entorno privado"}
              </span>
            </div>
            {integrations.map(({ icon: Icon, name, text, value, pending }) => (
              <div className="mg-service" key={name}>
                <span className="mg-icon">
                  <Icon size={20} />
                </span>
                <div>
                  <h3>{name}</h3>
                  <small>{text}</small>
                </div>
                <span
                  className={
                    "mg-tag " + (value && !demo ? "mg-succeeded" : "mg-paused")
                  }
                >
                  {demo ? "Simulado" : value || pending || "Sin configurar"}
                </span>
              </div>
            ))}
            {!demo && connections.gemini && <VerifyGemini />}
            {demo && <small>Los cambios se guardan en este navegador.</small>}
          </section>
          {!demo && <Account />}
          {demo && (
            <section className="card stack">
              <h2>Datos de demostración</h2>
              <p>Restaura ambas marcas. Se perderán los cambios locales.</p>
              <button className="btn mg-reset" onClick={() => ask(true)}>
                <RotateCcw size={15} />
                Restaurar ejemplos
              </button>
            </section>
          )}
        </div>
      </div>
      {confirm && (
        <Modal
          title="¿Restaurar los datos de ejemplo?"
          close={() => ask(false)}
        >
          <div className="stack">
            <p>
              Se borrarán los cambios locales de ambas marcas. Es irreversible.
            </p>
            <div className="mg-buttons">
              <button className="btn" onClick={() => ask(false)}>
                Cancelar
              </button>
              <button className="danger" onClick={reset}>
                Restaurar ejemplos
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
