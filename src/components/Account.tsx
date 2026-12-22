"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, Mail, PenLine, ShieldCheck } from "lucide-react";
import { Modal, useStudio } from "./ui";

const titles = {
  password: "Establecer contraseña",
  email: "Cambiar correo de acceso",
  notifications: "Correo para avisos",
};
const actions = {
  password: "Guardar contraseña",
  email: "Solicitar cambio",
  notifications: "Guardar correo",
};
const messages = {
  password: "Contraseña guardada. Úsala la próxima vez que entres.",
  email:
    "Revisa ambos buzones y confirma el cambio en los enlaces que recibas.",
  notifications: "Correo para avisos guardado.",
};
type Field = keyof typeof titles;

export function Account() {
  const { user, notify, refresh } = useStudio();
  const [field, edit] = useState<Field | null>(null);
  const [saving, save] = useState(false);
  const [error, setError] = useState("");
  const notificationEmail =
    "notificationEmail" in user && typeof user.notificationEmail === "string"
      ? user.notificationEmail
      : user.email;

  function close() {
    if (saving) return;
    edit(null);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!field || saving) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (field === "password") {
      if (password !== form.get("repeat"))
        return setError("Las contraseñas deben coincidir.");
      if (
        password.trim().length < 12 ||
        new TextEncoder().encode(password).length > 72
      )
        return setError("Usa al menos 12 caracteres y un máximo de 72 bytes.");
    }
    const body =
      field === "password"
        ? { type: field, password }
        : field === "email"
          ? {
              type: field,
              email: form.get("email"),
              currentPassword: form.get("currentPassword"),
            }
          : { type: field, email: form.get("email") };
    save(true);
    try {
      const response = await fetch("/api/auth", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result.ok)
        return setError(result.error || "No se pudo realizar el cambio.");
      edit(null);
      notify(messages[field]);
      refresh();
    } catch {
      setError("Revisa tu conexión y vuelve a intentarlo.");
    } finally {
      save(false);
    }
  }

  return (
    <section className="card stack">
      <div className="mg-line">
        <h2>Mi cuenta</h2>
        <ShieldCheck size={20} />
      </div>
      <div className="mg-line">
        <strong className="mg-account">{user.email}</strong>
        <span className="mg-tag mg-running">
          {user.role === "supervisor" ? "Director Creativo" : "Administrador"}
        </span>
      </div>
      <div className="mg-account-actions">
        <button className="btn" onClick={() => edit("password")}>
          <KeyRound size={16} />
          {titles.password}
        </button>
        <button className="btn" onClick={() => edit("email")}>
          <Mail size={16} />
          {titles.email}
        </button>
      </div>
      <div className="mg-line mg-notifications">
        <div>
          <h3>{titles.notifications}</h3>
          <p className="mg-account">{notificationEmail}</p>
        </div>
        <button
          className="textBtn"
          aria-label="Editar correo para avisos"
          onClick={() => edit("notifications")}
        >
          <PenLine /> Editar
        </button>
      </div>
      <small>
        Solo el Director Creativo puede aprobar contenido para su publicación.
      </small>
      {field && (
        <Modal title={titles[field]} close={close}>
          <form onSubmit={submit} className="stack mg-account-form">
            {field === "password" ? (
              <>
                <p>
                  Puedes establecer una nueva contraseña durante los primeros 30
                  minutos después de iniciar sesión.
                </p>
                <label>
                  Nueva contraseña
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={72}
                    placeholder="Al menos 12 caracteres"
                  />
                </label>
                <label>
                  Repite la contraseña
                  <input
                    name="repeat"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={72}
                  />
                </label>
              </>
            ) : (
              <>
                <p>
                  {field === "email"
                    ? "Confirma el cambio desde tu correo actual y el nuevo. Conservas tu rol y tu historial."
                    : user.role === "supervisor"
                      ? "Las nuevas piezas se avisarán a este correo cuando Resend esté activo. Tu correo de acceso seguirá igual."
                      : "Esta preferencia personal no modifica el destino del Director Creativo ni el correo de acceso."}
                </p>
                <label>
                  {field === "email"
                    ? "Nuevo correo de acceso"
                    : titles.notifications}
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={320}
                    required
                    defaultValue={
                      field === "notifications" ? notificationEmail : ""
                    }
                  />
                </label>
                {field === "email" && (
                  <label>
                    Contraseña actual
                    <input
                      name="currentPassword"
                      type="password"
                      autoComplete="current-password"
                      required
                      maxLength={1024}
                    />
                  </label>
                )}
              </>
            )}
            {error && (
              <p className="red" role="alert">
                {error}
              </p>
            )}
            <div className="mg-buttons">
              <button
                type="button"
                className="btn"
                onClick={close}
                disabled={saving}
              >
                Cancelar
              </button>
              <button className="primary" type="submit" disabled={saving}>
                {saving ? "Guardando…" : actions[field]}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
