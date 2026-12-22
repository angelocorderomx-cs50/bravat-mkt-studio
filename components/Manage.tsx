"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Database,
  FileText,
  Film,
  Link as LinkIcon,
  Network,
  Paintbrush,
  Pause,
  PenLine,
  Play,
  Plus,
  Radio,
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

function Status({ run }: { run: Run }) {
  return (
    <span className={"mg-tag mg-" + run.status}>{runState[run.status]}</span>
  );
}

function AgentEditor({ agent, close }: { agent: Agent; close: () => void }) {
  const { act, busy, runs, brand, db } = useStudio();
  const [active, setActive] = useState(agent.is_active);
  const [model, setModel] = useState(agent.model_name);
  const [prompt, setPrompt] = useState(agent.system_prompt);
  const [error, setError] = useState("");
  const recent = runs.filter((r) => r.agent_key === agent.key).slice(0, 3);
  async function save(e: FormEvent) {
    e.preventDefault();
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
          Modelo o herramienta
          <input
            value={model}
            required
            maxLength={200}
            onChange={(e) => setModel(e.target.value)}
          />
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
            Solo se puede programar una pieza con la aprobación vigente de la
            supervisora.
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
            ["Costo en USD", dollars(run.cost_usd, 4)],
          ].map(([label, value]) => (
            <div className="mg-line" key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <h3>{run.error_message ? "Motivo del error" : "Resultado"}</h3>
          <p className={"mg-detail " + (run.error_message ? "red" : "")}>
            {run.error_message ||
              run.output_preview ||
              "Todavía no se recibe la respuesta."}
          </p>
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

export function Agents() {
  const { db, runs, brand } = useStudio();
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
    log.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  return (
    <>
      <Heading
        title="Agentes y costos"
        sub={
          "Actividad de " +
          brand.name +
          " · Historial completo en dólares estadounidenses."
        }
      />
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
                <small className="mg-model">{a.model_name}</small>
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
                  <dt>Costo total</dt>
                  <dd>{dollars(total(own))}</dd>
                </div>
              </dl>
              <small>
                {own.length
                  ? "Última · " + dateLabel(own[0].created_at, false, true)
                  : "Sin actividad registrada"}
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
          <h3>Gasto acumulado</h3>
          <div>
            <strong>{dollars(cost)}</strong> USD<p>≈ {peso(cost)} MXN</p>
          </div>
          <small>
            Tipo de cambio de referencia de {rate.toLocaleString("es-MX")} MXN
            por dólar.
          </small>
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
            <small>Horario de Tijuana · Costos en USD</small>
          </div>
          <div className="mg-controls">
            <select
              aria-label="Filtrar por agente"
              value={agent}
              onChange={(e) => {
                setAgent(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Todos los agentes</option>
              {db.agents.map((a) => (
                <option key={a.key} value={a.key}>
                  {roles[a.key]}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por resultado"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Todos los estados</option>
              {Object.entries(runState).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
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
                      "Costo",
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

export function BrandPage() {
  const { brand, act, busy, notify } = useStudio();
  const [initial, setInitial] = useState(brand);
  const [md, setMd] = useState(brand.brand_md);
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
    <form onSubmit={save}>
      <Heading
        title="Guía de marca"
        sub={"Reglas de " + brand.name + " para el equipo de marketing."}
      >
        {changed && (
          <button type="button" className="btn" onClick={undo}>
            Descartar
          </button>
        )}
        <button className="primary" disabled={busy || !changed}>
          <Save size={16} />
          Guardar cambios
        </button>
      </Heading>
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
                          palette.map((x, j) => (i === j ? e.target.value : x)),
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
  );
}

function host(value: string) {
  const clean = value.trim();
  if (!clean) return "";
  try {
    const url = new URL(clean.includes("://") ? clean : "https://" + clean);
    if (
      url.protocol !== "https:" ||
      !url.hostname.includes(".") ||
      url.hostname.endsWith(".") ||
      url.search ||
      url.hash ||
      url.username ||
      url.password ||
      url.pathname !== "/"
    )
      return "";
    return url.origin;
  } catch {
    return "";
  }
}

function Webhook({
  base,
  path,
  title,
  detail,
}: {
  base: string;
  path: string;
  title: string;
  detail: string;
}) {
  const { notify } = useStudio();
  const input = useRef<HTMLInputElement>(null);
  async function copy() {
    if (!base) return;
    try {
      await navigator.clipboard.writeText(base + path);
      notify("Se copió la dirección.");
    } catch {
      input.current?.select();
      notify("Se seleccionó la dirección. Usa ⌘ C o Ctrl+C para copiarla.");
    }
  }
  return (
    <div className="mg-items">
      <h3>{title}</h3>
      <p>{detail}</p>
      <div className="mg-field">
        <input
          className="mg-markdown"
          aria-label={title}
          ref={input}
          readOnly
          value={base ? base + path : ""}
          placeholder={path}
          onFocus={(e) => e.target.select()}
        />
        <button
          type="button"
          className="btn"
          disabled={!base}
          onClick={copy}
          aria-label={"Copiar dirección de " + title.toLowerCase()}
        >
          <Copy size={15} />
          Copiar
        </button>
      </div>
    </div>
  );
}

export function Settings() {
  const { connections, demo, reset, user, refresh } = useStudio();
  const [confirm, ask] = useState(false);
  const [domain, setDomain] = useState(() =>
    !demo && typeof window !== "undefined" && location.protocol === "https:"
      ? location.origin
      : "",
  );
  const base = host(domain);
  const integrations = [
    {
      icon: Database,
      name: "Supabase",
      text: "Acceso privado, piezas, historial y artes ligeros.",
      value: demo ? "" : "Conectado",
    },
    {
      icon: Network,
      name: "n8n",
      text: "Envía tareas y recibe los resultados de cada agente.",
      value: connections.n8n ? "Configurado" : "",
    },
    {
      icon: Radio,
      name: "Publicación en redes",
      text: "Buffer, Metricool o Postiz a través de n8n.",
      value: connections.publisher,
    },
    {
      icon: Cloud,
      name: "Archivos de video",
      text: "Enlaces externos de Google Drive o Cloudflare R2.",
      value: connections.storage,
    },
  ];
  return (
    <>
      <Heading
        title="Ajustes e integraciones"
        sub="Acceso y servicios compartidos por todas las marcas."
      >
        {!demo && (
          <button className="btn" onClick={refresh}>
            <RotateCcw size={16} />
            Actualizar
          </button>
        )}
      </Heading>
      <div className="mg-settings">
        <div className="stack">
          {!demo && <Account />}
          <section className="card stack">
            <div className="mg-line">
              <h2>Integraciones</h2>
              <span
                className={"mg-tag " + (demo ? "mg-paused" : "mg-succeeded")}
              >
                {demo ? "Demostración" : "Entorno privado"}
              </span>
            </div>
            {integrations.map(({ icon: Icon, name, text, value }) => (
              <div className="mg-service" key={name}>
                <span className="mg-icon">
                  <Icon size={20} />
                </span>
                <div>
                  <h3>{name}</h3>
                  <small>{text}</small>
                </div>
                <span
                  className={"mg-tag " + (value ? "mg-succeeded" : "mg-paused")}
                >
                  {value || (demo ? "Simulado" : "Sin configurar")}
                </span>
              </div>
            ))}
            <p className="notice">
              {demo
                ? "En la demostración todas las tareas son locales. Ninguna pieza se envía a redes sociales."
                : "Los proveedores se definen en el servidor. El estado de configuración de n8n y sus servicios externos no prueba que estén disponibles."}
            </p>
          </section>
          {demo && (
            <section className="card stack">
              <div className="mg-line">
                <h2>Acceso y aprobación</h2>
                <ShieldCheck size={20} />
              </div>
              <div className="mg-line">
                <strong className="mg-account">{user.email}</strong>
                <span className="mg-tag mg-running">
                  {user.role === "supervisor" ? "Supervisora" : "Administrador"}
                </span>
              </div>
              <p>
                La supervisora tiene la decisión final. El gestor de redes solo
                recibe piezas que ella aprueba.
              </p>
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card stack">
            <div className="mg-line">
              <h2>Direcciones para n8n</h2>
              <LinkIcon size={20} />
            </div>
            <p>
              Indica el dominio HTTPS del estudio para obtener las dos
              direcciones. Copiarlas no activa ninguna integración.
            </p>
            <label>
              Dominio del estudio
              <input
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={domain}
                placeholder="https://studio.ejemplo.com"
                onChange={(e) => setDomain(e.target.value)}
              />
            </label>
            {domain && !base && (
              <small className="red" role="alert">
                Escribe un dominio HTTPS sin rutas ni parámetros.
              </small>
            )}
            <Webhook
              base={base}
              path="/api/actions/dispatch-agent"
              title="Envío de tareas"
              detail="Inicia tareas desde el estudio. n8n puede continuar una programación autorizada."
            />
            <Webhook
              base={base}
              path="/api/webhooks/agent-update"
              title="Resultado del agente"
              detail="Recibe el resultado, el consumo y el costo de cada ejecución."
            />
            <Webhook
              base={base}
              path="/api/webhooks/artwork"
              title="Carga privada de artes"
              detail="Genera un enlace temporal para subir un arte o una miniatura de hasta 5 MiB durante una ejecución."
            />
            <details className="mg-help">
              <summary>Indicaciones para la conexión</summary>
              <p>
                Envía solicitudes POST en JSON. En n8n guarda el valor de{" "}
                <code>N8N_WEBHOOK_SECRET</code> como credencial del encabezado{" "}
                <code>x-webhook-secret</code>. Configura{" "}
                <code>N8N_DISPATCH_URL</code> con la dirección de entrada de tu
                flujo de n8n.
              </p>
            </details>
          </section>
          {demo && (
            <section className="card stack">
              <h2>Datos de demostración</h2>
              <p>
                Restaura los ejemplos de las dos marcas en este navegador. Se
                perderán las modificaciones locales.
              </p>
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
              Se reemplazarán todas las piezas, decisiones, guías y ajustes
              locales de ambas marcas. Este cambio no se puede deshacer.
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
