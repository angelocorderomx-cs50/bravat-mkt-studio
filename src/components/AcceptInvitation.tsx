"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CircleCheck,
  Clock3,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  MailWarning,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "./ui";
import styles from "./AcceptInvitation.module.css";

type Invite = {
  email: string;
  name?: string;
  role: "director" | "admin";
  expires_at: string;
};

type Step =
  | { state: "checking" }
  | { state: "ready"; invite: Invite; preview: boolean }
  | { state: "saved" }
  | { state: "error"; retry: boolean; message: string };

const invalid =
  "Solicita a un Admin una invitación nueva y abre el enlace más reciente.";
const offline = "Revisa tu conexión y vuelve a intentarlo.";
const date = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Tijuana",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function post(
  payload:
    | { action: "check"; token: string }
    | {
        action: "accept";
        token: string;
        password: string;
      },
  signal?: AbortSignal,
) {
  return fetch("/api/auth?invitation=1", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal,
  });
}

function PasswordField({
  repeat = false,
  disabled,
}: {
  repeat?: boolean;
  disabled: boolean;
}) {
  const [visible, show] = useState(false);
  const field = repeat ? "repeat" : "password";
  return (
    <div>
      <label htmlFor={field}>
        {repeat ? "Confirma tu contraseña" : "Nueva contraseña"}
      </label>
      <div className={"loginField " + styles.entry}>
        <KeyRound size={17} aria-hidden />
        <input
          id={field}
          name={field}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          required
          disabled={disabled}
          autoCapitalize="none"
          spellCheck={false}
          placeholder={repeat ? "Escríbela otra vez" : "Mínimo 12 caracteres"}
        />
        <button
          className="iconbtn"
          type="button"
          disabled={disabled}
          aria-label={
            (visible ? "Ocultar" : "Mostrar") +
            (repeat ? " confirmación" : " contraseña")
          }
          aria-controls={field}
          onClick={() => show(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  );
}

export function AcceptInvitation() {
  const token = useRef<string | null>(null);
  const submitting = useRef(false);
  const [step, setStep] = useState<Step>({ state: "checking" });
  const [attempt, retry] = useState(0);
  const [saving, save] = useState(false);
  const [error, report] = useState("");

  useLayoutEffect(() => {
    // StrictMode vuelve a ejecutar el efecto. No se vuelve a leer el fragmento ya retirado.
    if (token.current === null) {
      const fragment = window.location.hash.slice(1);
      const raw =
        fragment === "preview"
          ? "preview"
          : (new URLSearchParams(fragment).get("token") ?? "");
      token.current = raw === "preview" || /^[\w-]{43}$/.test(raw) ? raw : "";
      if (fragment)
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname + window.location.search,
        );
    }
    const code = token.current;
    const controller = new AbortController();
    async function check(): Promise<Step> {
      if (code === "preview") {
        return {
          state: "ready",
          preview: true,
          invite: {
            email: "andrea@example.com",
            name: "Andrea López",
            role: "director",
            expires_at: new Date(
              Date.now() + 48 * 60 * 60 * 1000,
            ).toISOString(),
          },
        };
      }
      if (!code) return { state: "error", retry: false, message: invalid };
      const response = await post(
        { action: "check", token: code },
        controller.signal,
      );
      const data = await response.json();
      if (!response.ok)
        return {
          state: "error",
          retry: response.status >= 500 || response.status === 429,
          message: data?.error || invalid,
        };
      if (
        !data?.email ||
        !["admin", "director"].includes(data.role) ||
        !Number.isFinite(Date.parse(data.expires_at))
      )
        return { state: "error", retry: false, message: invalid };
      return { state: "ready", invite: data, preview: false };
    }
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const next = await check();
        if (!controller.signal.aborted) {
          if (next.state === "error" && !next.retry) token.current = "";
          setStep(next);
        }
      } catch {
        if (!controller.signal.aborted)
          setStep({ state: "error", retry: true, message: offline });
      }
    });
    return () => controller.abort();
  }, [attempt]);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      submitting.current ||
      step.state !== "ready" ||
      step.preview ||
      !token.current
    )
      return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password") ?? "");
    const problem = (message: string, field: string) => {
      report(message);
      form.querySelector<HTMLInputElement>("#" + field)?.focus();
    };
    if (password.trim().length < 12)
      return problem(
        "Usa al menos 12 caracteres sin contar los espacios al inicio o al final.",
        "password",
      );
    if (new TextEncoder().encode(password).byteLength > 72)
      return problem(
        "Acorta la contraseña. El límite es de 72 bytes.",
        "password",
      );
    if (password !== data.get("repeat"))
      return problem("Las contraseñas deben coincidir.", "repeat");
    submitting.current = true;
    save(true);
    report("");
    try {
      const response = await post({
        action: "accept",
        token: token.current,
        password,
      });
      const result = await response.json();
      if (response.status === 410) {
        token.current = "";
        form.reset();
        setStep({
          state: "error",
          retry: false,
          message: result?.error || invalid,
        });
      } else if (!response.ok || !result?.ok) {
        report(
          result?.error || "No se pudo activar la cuenta. Inténtalo de nuevo.",
        );
      } else {
        token.current = "";
        form.reset();
        setStep({ state: "saved" });
        if (result.signedIn === true)
          window.location.replace(
            step.invite.role === "director" ? "/aprobaciones" : "/ajustes",
          );
      }
    } catch {
      report(offline);
    } finally {
      submitting.current = false;
      save(false);
    }
  }

  return (
    <main className={styles.page}>
      <section
        className={"card " + styles.panel}
        aria-busy={step.state === "checking" || saving}
      >
        <div className={styles.brand}>
          <Logo />
          <span>MKT Studio</span>
        </div>
        {step.state === "checking" && (
          <div className={styles.pending} role="status">
            <span className="sr-only">Verificando invitación</span>
            <div className="shimmer" />
            <div className="shimmer" />
            <div className="shimmer" />
          </div>
        )}
        {step.state === "ready" && (
          <form
            onSubmit={accept}
            method="post"
            noValidate
            className={styles.form}
          >
            {step.preview && (
              <p className={"notice " + styles.preview}>
                Vista previa · No se creará ninguna cuenta.
              </p>
            )}
            <div className={styles.intro}>
              <h1>Activa tu cuenta</h1>
              <p>Crea una contraseña para entrar al estudio.</p>
            </div>
            <div className={styles.account}>
              <div>
                {step.invite.name && <strong>{step.invite.name}</strong>}
                <span>{step.invite.email}</span>
              </div>
              <span className={styles.role}>
                {step.invite.role === "director" ? "Director" : "Admin"}
              </span>
            </div>
            <input
              type="hidden"
              name="username"
              autoComplete="username"
              value={step.invite.email}
            />
            <PasswordField disabled={saving || step.preview} />
            <PasswordField repeat disabled={saving || step.preview} />
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <button
              className="primary"
              type="submit"
              disabled={saving || step.preview}
            >
              {saving ? (
                <>
                  <LoaderCircle size={17} className="animate-spin" />
                  Activando…
                </>
              ) : (
                <>
                  Activar cuenta
                  <ArrowRight size={17} />
                </>
              )}
            </button>
            <small className={styles.expiry}>
              <Clock3 size={14} aria-hidden />
              <span>
                Vence el{" "}
                <time dateTime={step.invite.expires_at}>
                  {date.format(new Date(step.invite.expires_at))}
                </time>{" "}
                · Tijuana
              </span>
            </small>
          </form>
        )}
        {step.state === "saved" && (
          <div className={styles.result} role="status">
            <CircleCheck size={38} aria-hidden />
            <h1>Tu cuenta está lista</h1>
            <p>Entra con tu correo y la contraseña que acabas de crear.</p>
            <Link className="primary" prefetch={false} href="/">
              Iniciar sesión <ArrowRight size={17} />
            </Link>
          </div>
        )}
        {step.state === "error" && (
          <div className={styles.result}>
            <MailWarning size={38} aria-hidden />
            <h1>
              {step.retry
                ? "No pudimos verificar el enlace"
                : "Invitación no disponible"}
            </h1>
            <p role="alert">{step.message}</p>
            {step.retry && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setStep({ state: "checking" });
                  retry((n) => n + 1);
                }}
              >
                <RefreshCw size={16} /> Reintentar
              </button>
            )}
            <Link
              className={step.retry ? "textBtn" : "primary"}
              prefetch={false}
              href="/"
            >
              Iniciar sesión <ArrowRight size={17} />
            </Link>
          </div>
        )}
      </section>
      <small className={styles.private}>
        <ShieldCheck size={15} aria-hidden /> Acceso privado de Bravat
      </small>
    </main>
  );
}
