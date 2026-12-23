"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Globe, Search } from "lucide-react";
import type { AgentKey } from "../lib/types";
import type { SearchView } from "../lib/server/explore";
import { roles } from "../lib/studio";
import { Modal, useStudio } from "./ui";
import { Dropdown } from "./Dropdown";
import styles from "./WebExplorer.module.css";

// La plantilla permanece inerte hasta verificar el bloque completo de Google.
// Si el proveedor devuelve código ejecutable, no se muestra el resultado.
function checkedWidget(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const unsafe = "Google no devolvió un formato seguro de sugerencias.";
  const allowed =
    /^(?:div|span|style|p|a|strong|b|small|label|br|svg|g|path|circle|rect|ellipse|clipPath|defs|title|desc|polygon|line|polyline|stop|linearGradient|radialGradient|mask)$/i;
  const unsafeCSS =
    /@import|:host|::slotted|url\s*\(|expression\s*\(|position\s*:\s*fixed|\\/i;
  for (const el of template.content.querySelectorAll("*")) {
    if (!allowed.test(el.localName)) throw Error(unsafe);
    if (el.localName === "style" && unsafeCSS.test(el.textContent ?? ""))
      throw Error(unsafe);
    for (const attr of el.attributes) {
      if (
        /^on|^src|^ping$|^is$|^xlink:/i.test(attr.name) ||
        (attr.name === "style" && unsafeCSS.test(attr.value))
      )
        throw Error(unsafe);
      if (attr.name === "href") {
        let link: URL;
        try {
          link = new URL(attr.value);
        } catch {
          throw Error(unsafe);
        }
        if (
          el.localName !== "a" ||
          link.protocol !== "https:" ||
          link.username ||
          link.password ||
          !/(^|\.)(?:google\.com|cloud\.google\.com|google\.com\.mx)$/.test(
            link.hostname,
          )
        )
          throw Error(unsafe);
      }
    }
  }
  return template.content;
}

function Suggestions({ fragment }: { fragment: DocumentFragment }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = host.current!;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    root.replaceChildren(fragment.cloneNode(true));
    return () => root.replaceChildren();
  }, [fragment]);
  return <div ref={host} className={styles.widget} />;
}

export function WebExplorer({
  initialAgent = "designer",
  className = "btn",
}: {
  initialAgent?: AgentKey;
  className?: string;
}) {
  const { brand, user } = useStudio();
  const [open, show] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => show(true)}>
        <Globe size={16} />
        Buscar en línea
      </button>
      {open &&
        createPortal(
          <SearchDialog
            key={brand.id + user.email}
            initial={initialAgent}
            close={() => show(false)}
          />,
          document.body,
        )}
    </>
  );
}

type View = Omit<SearchView, "suggestions"> & { widgets: DocumentFragment[] };
function SearchDialog({
  initial,
  close,
}: {
  initial: AgentKey;
  close: () => void;
}) {
  const { db, brand, connections, demo, refresh } = useStudio();
  const options = db.agents.map((agent) => ({
    value: agent.key,
    label: roles[agent.key],
    disabled: !agent.is_active,
  }));
  const [agent, choose] = useState<AgentKey>(initial);
  const [query, type] = useState("");
  const [behance, toggle] = useState(true);
  const [engine, setEngine] = useState("open");
  const [view, display] = useState<View | null>(null);
  const [error, report] = useState("");
  const [busy, work] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function reset() {
    display(null);
    report("");
  }
  const unavailable = demo
    ? "La búsqueda en línea está disponible al iniciar sesión en Studio."
    : !connections.gemini
      ? "Configura Gemini para buscar en línea."
      : !options.some((o) => o.value === agent && !o.disabled)
        ? "Selecciona un agente activo."
        : "";
  async function search(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (unavailable || request.current || query.trim().length < 2) return;
    const controller = new AbortController();
    request.current = controller;
    work(true);
    reset();
    try {
      const response = await fetch("/api/studio?explore=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          agent_key: agent,
          brand_id: brand.id,
          query,
          behance,
          engine,
        }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok || !data)
        throw Error(data?.error || "No se pudo completar la búsqueda.");
      const { answer, sources, suggestions } = data as SearchView;
      display({ answer, sources, widgets: suggestions.map(checkedWidget) });
    } catch (cause) {
      if (!controller.signal.aborted)
        report(
          cause instanceof Error && !(cause instanceof TypeError)
            ? cause.message
            : "Revisa tu conexión e intenta de nuevo.",
        );
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        work(false);
        refresh();
      }
    }
  }
  return (
    <Modal title="Buscar en línea" close={close}>
      <form onSubmit={search} className={styles.panel}>
        <div className={styles.context}>
          <label>
            Agente
            <Dropdown
              label="Agente de búsqueda"
              value={agent}
              disabled={busy}
              options={options}
              onChange={(key) => {
                choose(key as AgentKey);
                reset();
              }}
            />
          </label>
          <button
            className={styles.behance}
            type="button"
            aria-pressed={behance}
            disabled={busy}
            onClick={() => {
              toggle(!behance);
              reset();
            }}
          >
            <span aria-hidden="true">Bē</span>Incluir Behance
          </button>
        </div>
        <label>
          Fuentes
          <Dropdown
            label="Fuentes de búsqueda"
            value={engine}
            disabled={busy}
            options={[
              { value: "open", label: "Web abierta con Gemini" },
              { value: "google", label: "Google Search con Gemini" },
            ]}
            onChange={(v) => {
              setEngine(v);
              reset();
            }}
          />
        </label>
        <label>
          Consulta para {brand.name}
          <textarea
            rows={3}
            maxLength={750}
            value={query}
            placeholder="Explora cualquier idea, cultura o disciplina…"
            autoComplete="off"
            disabled={busy}
            onChange={(e) => {
              type(e.target.value);
              reset();
            }}
          />
        </label>
        <div className={styles.footer}>
          <small>
            {unavailable ||
              (engine === "open"
                ? "Gemini y prensa mundial de GDELT · Evita datos privados."
                : "Gemini y Google Search · Evita datos privados.")}
          </small>
          <button
            type="submit"
            className="primary"
            disabled={busy || Boolean(unavailable) || query.trim().length < 2}
          >
            <Search size={16} />
            {busy ? "Buscando…" : "Buscar"}
          </button>
        </div>
        {busy && (
          <div role="status" className={styles.loading}>
            Consultando fuentes públicas…
          </div>
        )}
        {error && (
          <div role="alert" className={styles.result}>
            <p>{error}</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setEngine(engine === "google" ? "open" : "google");
                reset();
              }}
            >
              {engine === "google"
                ? "Cambiar a web abierta"
                : "Cambiar a Google Search"}
            </button>
          </div>
        )}
      </form>
      {view && (
        <section
          className={styles.result}
          aria-label={
            engine === "open"
              ? "Resultado de la web abierta"
              : "Resultado de Google Search"
          }
          aria-live="polite"
        >
          <p>{view.answer}</p>
          <ul>
            {view.sources.map(({ url, title }, i) => (
              <li key={i}>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  {title}
                  <ArrowUpRight size={14} />
                </a>
              </li>
            ))}
          </ul>
          {view.widgets.map((fragment, i) => (
            <Suggestions key={i} fragment={fragment} />
          ))}
        </section>
      )}
    </Modal>
  );
}
