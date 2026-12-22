"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, CircleCheck, LoaderCircle, RefreshCw } from "lucide-react";
import { Dropdown } from "./Dropdown";
import { Social, useStudio } from "./ui";
import { logoUrl } from "../lib/logos";
import type { Brand, BufferConnection, BufferNetwork } from "../lib/types";
import styles from "./BufferSettings.module.css";

type Channels = {
  configured: boolean;
  verified: boolean;
  connections: BufferConnection[];
  message?: string;
};
type RequestBody =
  | { action: "test" | "sync" }
  | {
      action: "assign";
      brandId: string;
      channelId: string | null;
      network: BufferNetwork;
      enabled: boolean;
    };

const networks = [
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["google_business", "Google Business Profile"],
  ["tiktok", "TikTok"],
] as const;

async function requestChannels(
  body?: RequestBody,
  signal?: AbortSignal,
): Promise<Channels> {
  const response = await fetch("/api/channels/buffer/sync", {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body && JSON.stringify(body),
    signal,
    cache: "no-store",
  }).catch(() => {
    throw new Error("No se pudo contactar con Studio. Revisa tu conexión.");
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data?.connections)) {
    throw new Error(
      typeof data?.error === "string"
        ? data.error
        : "No se pudo consultar la conexión de Buffer. Intenta de nuevo.",
    );
  }
  return data;
}

function confirmation(body: RequestBody, result: Channels) {
  if (result.message) return result.message;
  if (body.action === "test") {
    return result.verified
      ? "Conexión verificada."
      : "No se pudo verificar la conexión con Buffer.";
  }
  if (body.action === "assign") {
    if (!body.channelId) return "Cuenta desvinculada.";
    return body.enabled
      ? "Canal activo. Requiere aprobación."
      : "Cuenta vinculada en pausa.";
  }
  return result.connections.some((c) => c.status === "connected")
    ? "Canales sincronizados."
    : "Conecta un canal en Buffer y sincroniza.";
}

function accountLabel(channel: BufferConnection) {
  return [channel.display_name, channel.organization_name]
    .filter(Boolean)
    .join(" · ");
}

function BrandChannels({
  brand,
  data,
  disabled,
  save,
}: {
  brand: Brand;
  data: Channels;
  disabled: boolean;
  save: (action: RequestBody) => void;
}) {
  const logo = logoUrl(brand);
  const linked = data.connections.filter((c) => c.brand_id === brand.id);
  const active = linked.filter(
    (c) => c.enabled && c.status === "connected",
  ).length;
  return (
    <article className={styles.brand} aria-label={"Canales de " + brand.name}>
      <div className={styles.brandTitle}>
        {logo && (
          // Un logo privado recibe una URL temporal. La caché de imágenes de Next es pública.
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="" src={logo} className={styles.logo} />
        )}
        <h3>{brand.name}</h3>
        <small>{data.configured ? active : 0} de 4 redes activas</small>
      </div>
      {networks.map(([network, label]) => {
        const selected = linked.find((c) => c.network === network);
        const choices = data.connections.filter(
          (c) =>
            c.network === network &&
            (c.brand_id === brand.id ||
              (!c.brand_id && c.status === "connected")),
        );
        const connected = selected?.status === "connected" && data.configured;
        const enabled = connected && !!selected?.enabled;
        const name = label + " de " + brand.name;
        function assign(channelId: string | null, publish: boolean) {
          save({
            action: "assign",
            brandId: brand.id,
            network,
            channelId,
            enabled: publish,
          });
        }
        return (
          <div key={network} className={styles.channel}>
            <div className={styles.name}>
              <Social c={network === "google_business" ? "gbp" : network} />
              <strong>{label}</strong>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={
                (enabled
                  ? "Pausar publicación en "
                  : "Activar publicación en ") + name
              }
              title={enabled ? "Pausar publicación" : "Activar publicación"}
              className={styles.toggle}
              disabled={disabled || !connected}
              onClick={() => selected && assign(selected.channel_id, !enabled)}
            >
              <span aria-hidden="true" className={styles.track} />
              <span>
                {enabled ? "Activa" : connected ? "En pausa" : "Inactiva"}
              </span>
            </button>
            <Dropdown
              label={"Cuenta de Buffer para " + name}
              className={styles.account}
              disabled={disabled || !data.configured || !choices.length}
              value={selected?.channel_id ?? ""}
              onChange={(value) => assign(value || null, false)}
              options={[
                {
                  value: "",
                  label: selected
                    ? "Desvincular cuenta"
                    : choices.length
                      ? "Elegir cuenta"
                      : "Sin cuenta vinculada",
                },
                ...choices.map((item) => ({
                  value: item.channel_id,
                  disabled: item.status !== "connected",
                  label:
                    accountLabel(item) +
                    (item.status !== "connected" ? " · Desconectada" : ""),
                })),
              ]}
            />
            <div className={styles.labels}>
              {connected && (
                <small className={styles.connected}>
                  <CircleCheck size={13} aria-hidden /> Vinculado a Buffer
                </small>
              )}
              {selected?.status === "disconnected" && (
                <small className="red">Reconecta esta cuenta en Buffer.</small>
              )}
              {!enabled && (
                <small className={styles.manual}>
                  Publicación manual (copiar en 1 clic)
                </small>
              )}
            </div>
          </div>
        );
      })}
    </article>
  );
}

const scopeNotice = "Buffer solo publica para Bravat.";

export function BufferSettings() {
  const { brand, db } = useStudio();
  const bravat = db.brands.find((b) => b.slug === "bravat" && b.active);
  if (!bravat || brand.id !== bravat.id) {
    return (
      <section
        className={"card stack " + styles.panel}
        aria-labelledby="buffer-settings"
      >
        <div className={styles.top}>
          <div>
            <h2 id="buffer-settings">Canales y conexiones</h2>
            <p className={styles.scope}>{scopeNotice}</p>
          </div>
        </div>
      </section>
    );
  }
  return <BravatSettings key={bravat.id} bravat={bravat} />;
}

function BravatSettings({ bravat }: { bravat: Brand }) {
  const { user, demo, busy } = useStudio();
  const admin = user.role === "admin";
  const [data, setData] = useState<Channels | null>(
    demo ? { configured: false, verified: false, connections: [] } : null,
  );
  const [pending, setPending] = useState<RequestBody["action"] | "load" | null>(
    demo ? null : "load",
  );
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const saving = useRef(false);

  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    requestChannels(undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : "No se pudieron cargar los canales.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(null);
      });
    return () => controller.abort();
  }, [demo]);

  const disabled = busy || demo || !!pending;
  async function run(body?: RequestBody) {
    if (
      disabled ||
      saving.current ||
      (body?.action === "assign" && body.brandId !== bravat.id) ||
      (body && body.action !== "test" && !admin)
    )
      return;
    saving.current = true;
    setPending(body?.action ?? "load");
    setError("");
    setMessage("");
    try {
      const result = await requestChannels(body);
      setData(result);
      if (body) setMessage(confirmation(body, result));
    } catch (reason) {
      if (body?.action === "test" || body?.action === "sync")
        setData((last) => last && { ...last, verified: false });
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo confirmar el cambio.",
      );
    } finally {
      saving.current = false;
      setPending(null);
    }
  }
  const verified = data?.configured && data.verified;
  const status = demo
    ? "Demostración"
    : !data
      ? "Sin verificar"
      : !data.configured
        ? "Falta llave en Vercel"
        : verified
          ? "Conectado"
          : "Llave guardada · Sin verificar";

  return (
    <section
      className={"card stack " + styles.panel}
      aria-labelledby="buffer-settings"
    >
      <div className={styles.top}>
        <div className={styles.title}>
          <h2 id="buffer-settings">Canales y conexiones</h2>
          {pending === "load" ? (
            <span className={styles.loadingTag + " shimmer"} aria-hidden />
          ) : (
            <span
              className={"mg-tag " + (verified ? "mg-succeeded" : "mg-paused")}
            >
              Buffer · {status}
            </span>
          )}
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className="btn"
            disabled={disabled || (data !== null && !data.configured)}
            onClick={() => run(data ? { action: "test" } : undefined)}
          >
            {pending === "test" || pending === "load" ? (
              <LoaderCircle size={16} className="animate-spin" />
            ) : (
              <Activity size={16} />
            )}
            {data || pending ? "Probar conexión" : "Reintentar"}
          </button>
          <button
            type="button"
            className="primary"
            disabled={disabled || !admin || !data?.configured}
            onClick={() => run({ action: "sync" })}
          >
            <RefreshCw
              size={16}
              className={pending === "sync" ? "animate-spin" : undefined}
            />
            {pending === "sync" ? "Sincronizando…" : "Sincronizar canales"}
          </button>
        </div>
      </div>
      {demo ? (
        <p>Solo lectura en demostración.</p>
      ) : data && !data.configured ? (
        <p>
          Agrega <code>BUFFER_API_KEY</code> en Vercel. Mientras tanto, copia el
          texto en Aprobaciones.
        </p>
      ) : data && !admin ? (
        <p>
          Administración vincula las cuentas. El Director Creativo aprueba y
          programa.
        </p>
      ) : data ? (
        <p>Solo Bravat. Las cuentas nuevas quedan en pausa.</p>
      ) : null}
      <div className={styles.feedback} aria-live="polite">
        {error ? (
          <p className="notice red" role="alert">
            {error}
          </p>
        ) : pending === "assign" ? (
          <p>Guardando canal…</p>
        ) : message ? (
          <p className="notice">{message}</p>
        ) : null}
      </div>
      {pending === "load" && (
        <div
          className={styles.brand}
          role="group"
          aria-label="Cuentas de Buffer"
          aria-busy
        >
          <div className={styles.brandTitle + " shimmer"} />
          {networks.map(([key]) => (
            <div key={key} className={styles.channel}>
              <span className={styles.loadingChannel + " shimmer"} />
            </div>
          ))}
        </div>
      )}
      {data && (
        <>
          <div aria-busy={!!pending}>
            <BrandChannels
              brand={bravat}
              data={data}
              disabled={disabled || !admin}
              save={run}
            />
          </div>
          <small>
            Pausar un canal no cancela publicaciones ya programadas.
          </small>
        </>
      )}
    </section>
  );
}
