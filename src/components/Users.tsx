"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  CircleCheck,
  Clock3,
  Eye,
  LoaderCircle,
  Mail,
  RotateCcw,
  Send,
  ShieldCheck,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { dateLabel } from "../lib/studio";
import { Dropdown } from "./Dropdown";
import { Modal, useStudio } from "./ui";
import styles from "./Users.module.css";

type Role = "director" | "admin";
type Recipient = { email: string; name: string; role: Role };
type Member = Recipient & { id: string; created_at: string };
type Invite = Recipient & {
  id: string;
  expires_at: string;
  status: "pending" | "failed" | "expired" | "sending" | "accepting";
};
type Directory = {
  members: Member[];
  invites: Invite[];
  deliveryReady: boolean;
  deliveryMessage: string;
};
type Operation =
  { action: "invite" } | { action: "resend" | "cancel"; invite: Invite };
type Submission =
  | ({ action: "invite" } & Recipient)
  | { action: "resend" | "cancel"; id: string };
type Preview = { html: string; subject: string };

const roles = { admin: "Admin", director: "Director" };
const descriptions = {
  director: "Revisa piezas, pide cambios y autoriza publicaciones.",
  admin:
    "Puede aprobar publicaciones, invitar usuarios y administrar marcas y canales.",
};
const statuses = {
  pending: "Pendiente",
  expired: "Vencida",
  failed: "Falló el envío",
  sending: "En envío",
  accepting: "En activación",
};

const examples: Directory = {
  members: [
    {
      id: "1",
      name: "Cuenta de ejemplo",
      email: "admin@example.com",
      role: "admin",
      created_at: "",
    },
    {
      id: "2",
      name: "Revisión de contenido",
      email: "director@example.com",
      role: "director",
      created_at: "",
    },
  ],
  invites: [],
  deliveryReady: true,
  deliveryMessage: "",
};

function simulate(data: Directory, payload: Submission): Directory {
  if (
    payload.action === "invite" &&
    [...data.members, ...data.invites].some((p) => p.email === payload.email)
  ) {
    throw Error("Este correo ya tiene acceso o una invitación.");
  }
  const recipient =
    payload.action === "invite"
      ? { ...payload, id: crypto.randomUUID() }
      : data.invites.find((i) => i.id === payload.id);
  if (!recipient) throw Error("Esta invitación ya no está disponible.");
  const invites = data.invites.filter((i) => i.id !== recipient.id);
  if (payload.action !== "cancel") {
    invites.unshift({
      ...recipient,
      status: "pending",
      expires_at: new Date(Date.now() + 48 * 3600000).toISOString(),
    });
  }
  return { ...data, invites };
}

async function request<T>(
  url: string,
  body?: Submission | Recipient,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body && JSON.stringify(body),
  }).catch(() => {
    throw Error(
      "No se pudo confirmar la operación. Revisa la lista antes de reintentar.",
    );
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw Error(
      typeof data?.error === "string"
        ? data.error
        : "No se obtuvo una respuesta de Studio.",
    );
  return data;
}

function Person({
  person,
  current,
}: {
  person: Member | Invite;
  current: boolean;
}) {
  const pending = "status" in person;
  return (
    <div className={styles.identity}>
      <span className={styles.avatar} aria-hidden>
        {pending ? (
          <Mail size={17} />
        ) : (
          (person.name || person.email).slice(0, 1).toLocaleUpperCase("es-MX")
        )}
      </span>
      <div>
        <strong>
          {person.name || person.email}
          {current && <span className={styles.you}>Tú</span>}
        </strong>
        {person.name && <small>{person.email}</small>}
      </div>
    </div>
  );
}

function InviteDialog({
  data,
  operation,
  close,
  submit,
  saving,
  error,
  clearError,
}: {
  data: Directory;
  operation: Operation;
  close: () => void;
  submit: (payload: Submission) => void;
  saving: boolean;
  error: string;
  clearError: () => void;
}) {
  const { demo } = useStudio();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("director");
  const [preview, showPreview] = useState<Preview | null>(null);
  const [viewing, loadPreview] = useState(false);
  const [problem, setProblem] = useState("");
  const creating = operation.action === "invite";
  const canceling = operation.action === "cancel";
  const title = creating
    ? "Invitar usuario"
    : canceling
      ? "¿Cancelar invitación?"
      : "Reenviar invitación";
  const canSend = canceling || data.deliveryReady;
  const busy = saving || viewing;
  const details = {
    email: email.trim().toLowerCase(),
    name: name.trim(),
    role,
  };
  const sendLabel = canceling
    ? "Cancelar invitación"
    : demo
      ? "Simular envío"
      : creating
        ? "Enviar invitación"
        : "Reenviar invitación";

  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSend || busy) return;
    submit(
      operation.action === "invite"
        ? { action: "invite", ...details }
        : { action: operation.action, id: operation.invite.id },
    );
  }

  async function previewEmail() {
    if (busy || demo) return;
    clearError();
    setProblem("");
    loadPreview(true);
    try {
      const result = await request<Preview>("/api/auth?preview=1", {
        ...details,
        email: details.email || "equipo@example.com",
      });
      if (!result.html || !result.subject)
        throw Error("No hay una vista previa disponible.");
      showPreview(result);
    } catch (e) {
      setProblem(
        e instanceof Error ? e.message : "No se pudo preparar el correo.",
      );
    } finally {
      loadPreview(false);
    }
  }

  function changed() {
    setProblem("");
    clearError();
  }

  return (
    <Modal title={preview ? "Vista previa" : title} close={close}>
      {preview ? (
        <div className={"stack " + styles.preview}>
          <div>
            <small>Asunto</small>
            <strong>{preview.subject}</strong>
            <small>
              Para {details.email || "equipo@example.com"} · {roles[role]}
            </small>
          </div>
          <iframe
            title="Correo de invitación"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={preview.html}
          />
          <div className={styles.bottom}>
            <small>El enlace de muestra no da acceso.</small>
            <button
              type="button"
              className="btn"
              onClick={() => showPreview(null)}
            >
              <ArrowLeft size={16} /> Volver
            </button>
          </div>
        </div>
      ) : (
        <form
          className={"stack " + styles.form}
          onSubmit={send}
          aria-busy={busy}
        >
          {creating ? (
            <fieldset disabled={busy} className="stack">
              <label>
                Nombre <span>(opcional)</span>
                <input
                  type="text"
                  autoComplete="off"
                  value={name}
                  maxLength={80}
                  onChange={(e) => {
                    changed();
                    setName(e.target.value);
                  }}
                />
              </label>
              <label>
                Correo electrónico
                <input
                  type="email"
                  required
                  maxLength={254}
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="none"
                  placeholder="nombre@empresa.com"
                  value={email}
                  onChange={(e) => {
                    changed();
                    setEmail(e.target.value);
                  }}
                />
              </label>
              <label>
                Rol
                <Dropdown
                  label="Rol"
                  value={role}
                  disabled={busy}
                  onChange={(v) => {
                    changed();
                    setRole(v === "admin" ? "admin" : "director");
                  }}
                  options={[
                    {
                      value: "director",
                      label: "Director",
                      icon: <CircleCheck size={17} />,
                    },
                    {
                      value: "admin",
                      label: "Admin",
                      icon: <ShieldCheck size={17} />,
                    },
                  ]}
                />
              </label>
              <small className={styles.help}>{descriptions[role]}</small>
            </fieldset>
          ) : (
            <>
              <div className={styles.recipient}>
                <Person person={operation.invite} current={false} />
                <span className={styles.role}>
                  {roles[operation.invite.role]}
                </span>
              </div>
              <p>
                {canceling
                  ? "El enlace dejará de funcionar. Puedes invitar a esta persona de nuevo."
                  : "Enviaremos un nuevo enlace. El anterior dejará de funcionar."}
              </p>
            </>
          )}
          {demo ? (
            <small className="notice">
              Demostración sin envíos ni accesos reales.
            </small>
          ) : !canSend ? (
            <p role="status" className="notice">
              {data.deliveryMessage ||
                "Configura el envío de invitaciones en Vercel."}
            </p>
          ) : (
            !canceling && (
              <small className={styles.expiry}>
                <Clock3 size={15} /> El enlace es de un solo uso y vence en 48
                horas.
              </small>
            )
          )}
          {(error || problem) && (
            <p className="red" role="alert">
              {error || problem}
            </p>
          )}
          <div className={styles.footer}>
            {creating && !demo ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={previewEmail}
              >
                {viewing ? (
                  <LoaderCircle className="animate-spin" size={16} />
                ) : (
                  <Eye size={16} />
                )}{" "}
                Vista previa
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={close}
              >
                {canceling ? "Conservar" : "Volver"}
              </button>
            )}
            <button
              className={canceling ? "danger" : "primary"}
              type="submit"
              disabled={busy || !canSend}
            >
              {saving ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                !canceling && <Send size={16} />
              )}
              {saving ? "Procesando…" : sendLabel}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function Users() {
  const { user, demo, notify } = useStudio();
  const [directory, setDirectory] = useState<Directory | null>(
    demo ? examples : null,
  );
  const [operation, setOperation] = useState<Operation | null>(null);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [version, reload] = useState(0);
  const pending = useRef(false);

  useEffect(() => {
    if (demo || user.role !== "admin") return;
    const controller = new AbortController();
    const { signal } = controller;
    request<Directory>("/api/auth?users=1", undefined, signal)
      .then((data) => {
        if (signal.aborted) return;
        if (!Array.isArray(data.members) || !Array.isArray(data.invites))
          throw Error("No se pudo consultar la lista de usuarios.");
        setDirectory(data);
        setLoadError("");
      })
      .catch((e) => {
        if (!signal.aborted)
          setLoadError(e instanceof Error ? e.message : "Revisa tu conexión.");
      });
    return () => controller.abort();
  }, [user, demo, version]);

  function edit(next: Operation | null) {
    setError("");
    setOperation(next);
  }

  async function submit(payload: Submission) {
    if (pending.current || !directory || (!demo && user.role !== "admin"))
      return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      let message;
      if (demo) {
        setDirectory(simulate(directory, payload));
        message =
          payload.action === "cancel"
            ? "Simulación cancelada."
            : "Simulación completada. No se envió correo.";
      } else {
        const result = await request<{ ok: boolean; message?: string }>(
          "/api/auth?users=1",
          payload,
        );
        if (!result.ok) throw Error("No se pudo confirmar el cambio.");
        message =
          result.message ||
          (payload.action === "cancel"
            ? "Invitación cancelada."
            : "Invitación enviada.");
      }
      edit(null);
      notify(message);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "No se pudo realizar el cambio.";
      setError(message);
      notify(message, true);
    } finally {
      if (!demo) reload((v) => v + 1);
      pending.current = false;
      setSaving(false);
    }
  }

  if (!demo && user.role !== "admin") return null;
  return (
    <section className={"card " + styles.panel} aria-label="Usuarios">
      <div className={styles.top}>
        <div className={styles.title}>
          <span className="mg-icon">
            <UsersRound aria-hidden size={20} />
          </span>
          <div>
            <h2>Usuarios</h2>
            {demo ? (
              <small>Demostración sin envíos</small>
            ) : (
              directory && (
                <small>
                  {directory.members.length === 1
                    ? "1 cuenta activa"
                    : directory.members.length + " cuentas activas"}
                  {directory.invites.length > 0 &&
                    " · " +
                      directory.invites.length +
                      (directory.invites.length === 1
                        ? " invitación"
                        : " invitaciones")}
                </small>
              )
            )}
          </div>
        </div>
        <button
          type="button"
          className="primary"
          disabled={saving || !directory}
          onClick={() => edit({ action: "invite" })}
        >
          <UserPlus size={16} /> Invitar usuario
        </button>
      </div>
      {loadError && (
        <div className={styles.bottom} role="alert">
          <p className="red">{loadError}</p>
          <button className="textBtn" onClick={() => reload((v) => v + 1)}>
            <RotateCcw /> Reintentar
          </button>
        </div>
      )}
      {!directory && !loadError && (
        <div
          aria-label="Consultando usuarios"
          aria-busy="true"
          className={"shimmer " + styles.loading}
        />
      )}
      {directory && (
        <>
          {!directory.deliveryReady && (
            <p className="notice" role="status">
              {directory.deliveryMessage ||
                "Configura el envío de invitaciones en Vercel."}
            </p>
          )}
          <ul className={styles.rows} aria-label="Cuentas e invitaciones">
            {directory.invites.map((item) => {
              const waiting =
                item.status === "sending" || item.status === "accepting";
              return (
                <li className={styles.row} key={item.id}>
                  <Person person={item} current={false} />
                  <span className={styles.role}>{roles[item.role]}</span>
                  <div className={styles.state}>
                    <span
                      className={
                        "mg-tag " +
                        (item.status === "failed" ? "mg-failed" : "mg-running")
                      }
                    >
                      {statuses[item.status]}
                    </span>
                    {item.status === "pending" && (
                      <small>
                        Vence el {dateLabel(item.expires_at, false, true)} ·
                        Tijuana
                      </small>
                    )}
                  </div>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className="textBtn"
                      disabled={saving || waiting || !directory.deliveryReady}
                      aria-label={"Reenviar invitación a " + item.email}
                      onClick={() => edit({ action: "resend", invite: item })}
                    >
                      <Send /> Reenviar
                    </button>
                    <button
                      type="button"
                      className={"textBtn " + styles.cancel}
                      disabled={saving || waiting}
                      aria-label={"Cancelar invitación a " + item.email}
                      onClick={() => edit({ action: "cancel", invite: item })}
                    >
                      Cancelar
                    </button>
                  </div>
                </li>
              );
            })}
            {directory.members.map((member) => (
              <li className={styles.row} key={member.id}>
                <Person
                  person={member}
                  current={
                    member.email?.toLowerCase() === user.email.toLowerCase()
                  }
                />
                <span className={styles.role}>{roles[member.role]}</span>
                <span className="mg-tag mg-succeeded">Activa</span>
              </li>
            ))}
          </ul>
          {operation && (
            <InviteDialog
              data={directory}
              operation={operation}
              close={() => edit(null)}
              submit={submit}
              saving={saving}
              error={error}
              clearError={() => setError("")}
            />
          )}
        </>
      )}
    </section>
  );
}
