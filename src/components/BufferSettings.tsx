"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, CircleCheck, LoaderCircle, RefreshCw } from "lucide-react";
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
      ? "Conexión con Buffer verificada."
      : "No se pudo verificar la conexión con Buffer.";
  }
  if (body.action === "assign") {
    if (!body.channelId)
      return "Cuenta desvinculada. Puedes publicar el contenido manualmente.";
    return body.enabled
      ? "Publicación activada. Solo se enviarán piezas que se aprueben y programen."
      : "Cuenta vinculada en pausa. Activa la publicación cuando esté lista.";
  }
  return result.connections.some((c) => c.status === "connected")
    ? "Canales sincronizados. Selecciona únicamente las cuentas de Bravat."
    : "No hay canales compatibles activos. Conecta una cuenta en Buffer y vuelve a sincronizar.";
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
            <select
              aria-label={"Cuenta de Buffer para " + name}
              className={styles.select}
              disabled={disabled || !data.configured || !choices.length}
              value={selected?.channel_id ?? ""}
              onChange={(e) => assign(e.target.value || null, false)}
              title={selected ? accountLabel(selected) : undefined}
            >
              <option value="">
                {selected
                  ? "Desvincular cuenta"
                  : choices.length
                    ? "Elegir cuenta de Buffer"
                    : "Sin cuenta vinculada"}
              </option>
              {choices.map((item) => (
                <option
                  key={item.channel_id}
                  value={item.channel_id}
                  disabled={item.status !== "connected"}
                >
                  {accountLabel(item)}
                  {item.status !== "connected" && " · Desconectada"}
                </option>
              ))}
            </select>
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

const scopeNotice =
  "Buffer es exclusivo de Bravat. Grupo Corca queda fuera de la publicación en Buffer.";

export function BufferSettings() {
  const { brand, db, switchBrand } = useStudio();
  const bravat = db.brands.find((b) => b.slug === "bravat" && b.active);
  if (!bravat || brand.id !== bravat.id) {
    return (
      <section
        className={"card stack " + styles.panel}
        aria-labelledby="buffer-settings"
      >
        <div className={styles.top}>
          <div>
            <h2 id="buffer-settings">Canales y Conexiones</h2>
            <p className={styles.scope}>{scopeNotice}</p>
          </div>
          {bravat && (
            <button
              className="btn"
              type="button"
              onClick={() => switchBrand(bravat.id)}
            >
              Ver canales de Bravat
            </button>
          )}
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
      ? pending
        ? "Consultando…"
        : "Sin verificar"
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
          <h2 id="buffer-settings">Canales y Conexiones</h2>
          <span
            className={"mg-tag " + (verified ? "mg-succeeded" : "mg-paused")}
          >
            Buffer · {status}
          </span>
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
            {data || pending ? "Probar conexión" : "Volver a cargar"}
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
            {pending === "sync"
              ? "Sincronizando…"
              : "Sincronizar canales de Buffer"}
          </button>
        </div>
      </div>
      <p className={styles.scope}>{scopeNotice}</p>
      {demo ? (
        <p>
          En esta demostración puedes revisar los canales de Bravat. Los canales
          reales se administran en la versión privada.
        </p>
      ) : data && !data.configured ? (
        <p>
          Configura <code>BUFFER_API_KEY</code> en Vercel y vuelve a desplegar
          Studio. Mientras tanto puedes copiar el texto de cada canal en
          Aprobaciones.
        </p>
      ) : data && !admin ? (
        <p>
          Como Director Creativo puedes probar la conexión y programar las
          piezas que apruebes. Administración gestiona las cuentas.
        </p>
      ) : data ? (
        <p>
          Sincroniza y elige la cuenta de Bravat para cada red. Las cuentas
          nuevas quedan en pausa hasta que las actives.
        </p>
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
            Si un canal queda fuera de tu plan o está en pausa, usa «Copiar copy
            del canal» en Aprobaciones. Pausarlo aquí no cancela las
            publicaciones ya programadas en Buffer.
          </small>
        </>
      )}
    </section>
  );
}
