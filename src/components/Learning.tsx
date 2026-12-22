"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  Pencil,
  Pin,
  PinOff,
  Trash2,
  BookCheck,
  Star,
  ArrowRight,
} from "lucide-react";
import { Dropdown } from "./Dropdown";
import { Empty, Heading, Modal, useStudio } from "./ui";
import { channels, roles } from "../lib/studio";
import { firstPassRate } from "../lib/notifications";
import type { Action, Learning as Rule } from "../lib/types";
import styles from "./Learning.module.css";

const types = {
  do: "Haz esto",
  avoid: "Evita esto",
  golden_example: "Ejemplo ganador",
};
const typeOptions = [
  { value: "", label: "Todos los tipos" },
  ...Object.entries(types).map(([value, label]) => ({ value, label })),
];
const number = (value: number) =>
  value.toLocaleString("es-MX", { maximumFractionDigits: 1 });
const percent = (value: number | null) =>
  value === null ? "—" : number(value) + "%";
const byAgent = (rule: Rule) =>
  rule.agent_key === "all" ? "Todos los agentes" : roles[rule.agent_key];
const isExample = (rule: Rule) => rule.learning_type === "golden_example";
type Operation = Extract<Action, { type: "learning" }>["op"];
type ManageDialog = { op: "edit" | "delete"; rule: Rule };

function Metrics({ rows }: { rows: Rule[] }) {
  const { pieces, events, today } = useStudio();
  const { current, previous, delta } = firstPassRate(pieces, events, today);
  const active = rows.filter((r) => !isExample(r) && r.is_active);
  const fixed = active.filter((r) => r.is_promoted);
  const examples = rows.filter(isExample);
  const Trend =
    delta !== null && delta > 0
      ? ArrowUpRight
      : delta !== null && delta < 0
        ? ArrowDownRight
        : Minus;
  return (
    <section className={styles.stats} aria-label="Resultados del aprendizaje">
      <div className={"card " + styles.stat}>
        <span>Aprobación al 1.er intento</span>
        <div>
          <strong>{percent(current.rate)}</strong>
          {delta !== null && (
            <span
              data-sign={Math.sign(delta)}
              className={styles.trend}
              title="Cambio en puntos porcentuales"
            >
              <Trend size={16} aria-hidden />
              {delta > 0 ? "+" : ""}
              {number(delta)} pp
            </span>
          )}
        </div>
        <small>
          {current.total
            ? current.approved + " de " + current.total + " esta semana"
            : "Sin decisiones esta semana"}
          {previous.total > 0 &&
            " · Anterior " +
              percent(previous.rate) +
              " (" +
              previous.approved +
              "/" +
              previous.total +
              ")"}
        </small>
      </div>
      <div className={"card " + styles.stat}>
        <span>Reglas activas</span>
        <div>
          <strong>{number(active.length)}</strong>
          <BookCheck size={19} aria-hidden />
        </div>
        <small>
          {fixed.length} {fixed.length === 1 ? "obligatoria" : "obligatorias"}
        </small>
      </div>
      <div className={"card " + styles.stat}>
        <span>Ejemplos dorados</span>
        <div>
          <strong>{number(examples.length)}</strong>
          <Star size={19} aria-hidden />
        </div>
        <small>
          {number(examples.filter((r) => r.is_active).length)} en uso
        </small>
      </div>
    </section>
  );
}

function RuleDialog({
  dialog,
  close,
  save,
}: {
  dialog: ManageDialog;
  close: () => void;
  save: (text?: string) => Promise<boolean>;
}) {
  const { busy } = useStudio();
  const { rule, op } = dialog;
  const [text, setText] = useState(rule.rule_text);
  const [error, problem] = useState("");
  const editing = op === "edit";
  const limit = isExample(rule) ? 2000 : 400;
  const subject = isExample(rule) ? "ejemplo" : "regla";
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    problem("");
    const accepted = await save(editing ? text.trim() : undefined);
    if (accepted) close();
    else problem("No se guardó el cambio. Revisa la versión actual.");
  }
  return (
    <Modal title={(editing ? "Editar " : "Eliminar ") + subject} close={close}>
      <form className="stack" onSubmit={submit}>
        <div>
          <strong>{rule.title}</strong>
          <small>
            {byAgent(rule)} ·{" "}
            {rule.channel ? channels[rule.channel] : "Todos los canales"}
          </small>
        </div>
        {editing ? (
          <label>
            {isExample(rule) ? "Texto del ejemplo" : "Texto de la regla"}
            <textarea
              className={styles.editor}
              maxLength={limit}
              value={text}
              rows={isExample(rule) ? 9 : 5}
              onChange={(e) => setText(e.target.value)}
              required
            />
            <small className={styles.length}>
              {text.length} / {limit}
            </small>
          </label>
        ) : (
          <p>
            Se eliminará de la memoria de la marca. Esta acción no se puede
            deshacer.
          </p>
        )}
        {error && (
          <p className="red" role="alert">
            {error}
          </p>
        )}
        <div className={styles.buttons}>
          <button className="btn" type="button" onClick={close} disabled={busy}>
            Cancelar
          </button>
          <button
            className={editing ? "primary" : "danger"}
            type="submit"
            disabled={
              busy ||
              (editing &&
                (!text.trim() ||
                  text.trim() === rule.rule_text ||
                  text.length > limit))
            }
          >
            {editing ? "Guardar cambios" : "Eliminar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RuleText({ rule }: { rule: Rule }) {
  const [expanded, toggle] = useState(false);
  const long = rule.rule_text.length > 225;
  return (
    <>
      <p className={long && !expanded ? styles.short : undefined}>
        {rule.rule_text}
      </p>
      {long && (
        <button
          className="textBtn"
          type="button"
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {expanded ? "Ver menos" : "Ver más"}
        </button>
      )}
    </>
  );
}

export function Learning() {
  const { db, brand, busy, act, pieces, open } = useStudio();
  const [agent, setAgent] = useState("");
  const [kind, setKind] = useState("");
  const [dialog, show] = useState<ManageDialog | null>(null);
  const [limit, setLimit] = useState(12);
  const rows = (db.learnings ?? []).filter((r) => r.brand_id === brand.id);
  const sources = new Map(pieces.map((p) => [p.id, p]));
  const agentOptions = [
    { value: "", label: "Todos los agentes" },
    { value: "all", label: "Reglas generales" },
    ...db.agents.map((a) => ({ value: a.key, label: roles[a.key] })),
  ];
  const filtered = rows
    .filter(
      (r) =>
        (!agent || r.agent_key === agent) &&
        (!kind || r.learning_type === kind),
    )
    .sort(
      (a, b) =>
        Number(b.is_active) - Number(a.is_active) ||
        Number(b.is_promoted) - Number(a.is_promoted) ||
        b.updated_at.localeCompare(a.updated_at),
    );
  function change(rule: Rule, op: Operation, ruleText?: string) {
    const title = isExample(rule) ? "Ejemplo" : "Regla";
    const message = {
      edit: "Cambios guardados.",
      delete: isExample(rule) ? "Ejemplo eliminado." : "Regla eliminada.",
      pin: rule.is_promoted
        ? "Se quitó la prioridad."
        : isExample(rule)
          ? "Ejemplo fijado."
          : "Regla obligatoria.",
      toggle: title + (rule.is_active ? " en pausa." : " en uso."),
    };
    return act(
      {
        type: "learning",
        op,
        brand_id: brand.id,
        id: rule.id,
        expected_updated_at: rule.updated_at,
        ...(op === "edit" ? { rule_text: ruleText } : {}),
      },
      message[op],
    );
  }
  return (
    <>
      <Heading
        title="Aprendizaje"
        sub={"Memoria editorial de " + brand.name + "."}
      />
      <Metrics rows={rows} />
      <small className={styles.note}>
        Primera decisión por pieza · Lunes a domingo en Tijuana · Sin muestras
      </small>
      <section className={"card " + styles.library}>
        <div className={styles.head}>
          <h2>
            Reglas y ejemplos <span>{filtered.length}</span>
          </h2>
          <div className={styles.filters}>
            <Dropdown
              label="Agente"
              value={agent}
              options={agentOptions}
              onChange={(v) => {
                setAgent(v);
                setLimit(12);
              }}
            />
            <Dropdown
              label="Tipo"
              value={kind}
              options={typeOptions}
              onChange={(v) => {
                setKind(v);
                setLimit(12);
              }}
              align="end"
            />
          </div>
        </div>
        {filtered.length === 0 && (
          <Empty>
            {rows.length
              ? "Sin resultados para estos filtros."
              : "Aún no hay aprendizajes para esta marca."}
          </Empty>
        )}
        {filtered.slice(0, limit).map((rule) => {
          const PinIcon = rule.is_promoted ? PinOff : Pin;
          const pin = rule.is_promoted
            ? "Desfijar"
            : isExample(rule)
              ? "Fijar ejemplo"
              : "Fijar como obligatoria";
          const active = rule.is_active ? "Pausar" : "Activar";
          const source = rule.source_piece_id
            ? sources.get(rule.source_piece_id)
            : null;
          return (
            <article key={rule.id} className={styles.row}>
              <div className={styles.copy}>
                <div className={styles.tags}>
                  <span data-kind={rule.learning_type}>
                    {types[rule.learning_type]}
                  </span>
                  {rule.is_promoted && (
                    <span>
                      <Pin size={12} aria-hidden />
                      {isExample(rule) ? "Fijado" : "Obligatoria"}
                    </span>
                  )}
                  {!rule.is_active && <span>En pausa</span>}
                  <small>
                    {byAgent(rule)} ·{" "}
                    {rule.channel
                      ? channels[rule.channel]
                      : "Todos los canales"}
                  </small>
                </div>
                <h3>{rule.title}</h3>
                <RuleText rule={rule} />
                <div className={styles.meta}>
                  <small>
                    {number(rule.occurrences)}{" "}
                    {rule.occurrences === 1 ? "vez" : "veces"} ·{" "}
                    {number(rule.confidence)}% de confianza
                  </small>
                  {rule.times_applied > 0 && (
                    <small>
                      {number(rule.successes)} aciertos en{" "}
                      {number(rule.times_applied)} usos
                    </small>
                  )}
                  {source && (
                    <button
                      className="textBtn"
                      type="button"
                      onClick={() => open(source)}
                    >
                      Ver pieza <ArrowRight aria-hidden />
                    </button>
                  )}
                </div>
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.is_active}
                  disabled={busy}
                  aria-label={active + " " + rule.title}
                  title={active}
                  className={styles.switch}
                  onClick={() => void change(rule, "toggle")}
                >
                  <span aria-hidden />
                </button>
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={pin + " · " + rule.title}
                  aria-pressed={rule.is_promoted}
                  title={pin}
                  disabled={busy}
                  onClick={() => void change(rule, "pin")}
                >
                  <PinIcon aria-hidden />
                </button>
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={"Editar " + rule.title}
                  title="Editar"
                  disabled={busy}
                  onClick={() => show({ op: "edit", rule })}
                >
                  <Pencil aria-hidden />
                </button>
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={"Eliminar " + rule.title}
                  title="Eliminar"
                  disabled={busy}
                  onClick={() => show({ op: "delete", rule })}
                >
                  <Trash2 aria-hidden />
                </button>
              </div>
            </article>
          );
        })}
        {filtered.length > limit && (
          <button
            className="textBtn"
            type="button"
            onClick={() => setLimit(limit + 12)}
          >
            Mostrar más
          </button>
        )}
      </section>
      {dialog && (
        <RuleDialog
          dialog={dialog}
          close={() => show(null)}
          save={(text) => change(dialog.rule, dialog.op, text)}
        />
      )}
    </>
  );
}
