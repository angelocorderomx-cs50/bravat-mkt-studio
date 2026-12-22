"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarCheck,
  Check,
  Clipboard,
  LoaderCircle,
  Send,
} from "lucide-react";
import { channels, dateLabel, instant, link } from "../lib/studio";
import { postText } from "../lib/postText";
import type { BufferConnection, Channel, Piece } from "../lib/types";
import { Modal, Social, useStudio } from "./ui";
import { BrandedArt, renderSlides } from "./BrandedArt";
import styles from "./ScheduleOptions.module.css";

type PerChannel<T> = Partial<Record<Channel, T>>;

type Lookup = {
  configured: boolean;
  verified: boolean;
  connections: BufferConnection[];
};

function expired(utc: string) {
  return Date.parse(utc) <= Date.now();
}

function manualReason(piece: Piece, c: Channel, info: Lookup) {
  if (!info.configured) return "Falta la llave de Buffer";
  if (!info.verified) return "Conexión sin verificar";
  if (piece.format === "reel_video" && !piece.video_url)
    return "Falta el video final";
  if (piece.video_url && c === "gbp")
    return "El canal no admite videos en Buffer";
  if (!piece.copy_by_channel[c]?.trim()) return "Falta texto para el canal";
  const connection = info.connections.find(
    (account) =>
      account.brand_id === piece.brand_id &&
      account.network === (c === "gbp" ? "google_business" : c),
  );
  if (!connection) return "Sin cuenta vinculada";
  if (connection.status !== "connected") return "Cuenta desconectada";
  if (!connection.enabled) return "Publicación en pausa";
  return connection;
}

async function upload(
  piece: Piece,
  channel: Channel,
  blob: Blob,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({
    asset: piece.id,
    version: piece.updated_at,
    channel,
  });
  const r = await fetch("/api/actions/review-piece?" + query, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: blob,
    signal,
  });
  const result = await r.json().catch(() => null);
  if (!r.ok || typeof result?.id !== "string" || !result.id)
    throw new Error(result?.error || "No se pudo guardar la imagen.");
  return result.id as string;
}

type Mode = "now" | "date";
type Props = {
  piece: Piece;
  source: (channel: Channel) => string | undefined;
  close: () => void;
  artReady: boolean;
  initialMode: Mode;
};

export function ScheduleOptions({
  piece,
  source,
  close,
  initialMode,
  artReady,
}: Props) {
  const { brand, user, demo, busy, act } = useStudio();
  const approved = piece.status === "approved";
  const permitted =
    brand.slug === "bravat" &&
    brand.id === piece.brand_id &&
    brand.active &&
    (piece.format !== "reel_video" || !!link(piece.video_url)) &&
    !Object.keys(piece.buffer_post_ids ?? {}).length &&
    !piece.buffer_selected_channels?.length &&
    (user.role === "admin" || user.role === "supervisor") &&
    !demo &&
    !piece.is_sample &&
    (approved || piece.status === "pending_approval");
  const [mode, setMode] = useState<Mode>(initialMode);
  const [preview, setPreview] = useState<Channel | null>(null);
  const [selected, choose] = useState<Channel[] | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [checked, check] = useState(false);
  const [progress, setProgress] = useState("");
  const [problem, setProblem] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);
  const uploadController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!permitted) return;
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch("/api/channels/buffer/sync", {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || !Array.isArray(data?.connections)) throw Error();
        if (!controller.signal.aborted) setLookup(data);
      } catch {
        if (!controller.signal.aborted)
          setProblem(
            "No pudimos verificar las cuentas de Buffer. Intenta de nuevo.",
          );
      }
    }
    void read();
    return () => {
      controller.abort();
      uploadController.current?.abort();
    };
  }, [permitted]);

  if (!permitted) return null;
  const waiting = busy || !!progress;
  const disabled = waiting || uncertain;
  const targets: PerChannel<string> = {};
  const rows = lookup
    ? piece.channels.map((c) => ({
        c,
        destination: manualReason(piece, c, lookup),
      }))
    : [];
  const chosen = rows.flatMap(({ c, destination }) => {
    if (typeof destination === "string" || (selected && !selected.includes(c)))
      return [];
    targets[c] = destination.channel_id;
    return [c];
  });
  const count = chosen.length;
  const connected = rows.some(
    ({ destination }) => typeof destination !== "string",
  );
  const ready = !disabled && artReady && (!piece.video_url || checked);

  async function submitApproval(program: boolean) {
    if (!permitted || !ready || lock.current || (program ? !count : approved))
      return;
    const scheduled = program && mode === "date" ? instant(date) : null;
    if (program && mode === "date" && (!scheduled || expired(scheduled))) {
      setProblem("Elige una hora futura de Tijuana.");
      return;
    }
    lock.current = true;
    setProblem("");
    const controller = new AbortController();
    uploadController.current = controller;
    const assets: PerChannel<string[]> = {};
    let submitted = false;
    let preparing = "";
    try {
      for (const c of program && !piece.video_url ? chosen : []) {
        preparing = channels[c];
        setProgress("Preparando imágenes de " + preparing + "…");
        const images = await renderSlides(piece, brand, c, source(c));
        if (!images.length) throw Error();
        const slides = c === "gbp" ? images.slice(0, 1) : images;
        const ids: string[] = [];
        for (const [i, blob] of slides.entries()) {
          if (controller.signal.aborted) return;
          setProgress(
            preparing + " · Imagen " + (i + 1) + " de " + slides.length,
          );
          ids.push(await upload(piece, c, blob, controller.signal));
        }
        assets[c] = ids;
      }
      if (controller.signal.aborted) return;
      if (scheduled && expired(scheduled)) {
        setProblem("La hora ya pasó. Elige otra para continuar.");
        return;
      }
      submitted = true;
      setProgress(program ? "Enviando a Buffer…" : "Guardando la aprobación…");
      const saved = await act(
        {
          type: "review",
          piece_id: piece.id,
          expected_updated_at: piece.updated_at,
          action: "approved",
          comment: note.trim(),
          ...(program
            ? {
                program: true,
                channels: chosen,
                scheduled_for: scheduled,
                buffer_targets: targets,
                buffer_assets: assets,
                ...(mode === "now" ? { publish_now: true } : {}),
                ...(approved ? { already_approved: true } : {}),
              }
            : {}),
          ...(piece.video_url ? { video_logo_confirmed: checked } : {}),
        },
        !program
          ? "Aprobada sin programar."
          : mode === "now"
            ? "Envío solicitado a Buffer."
            : "Programación guardada en Buffer.",
      );
      if (saved && approved) close();
      if (!saved && !controller.signal.aborted) setUncertain(true);
    } catch {
      if (!controller.signal.aborted) {
        if (submitted) setUncertain(true);
        else
          setProblem(
            "Falló la preparación de " +
              preparing +
              ". Revisa la vista previa e intenta de nuevo.",
          );
      }
    } finally {
      lock.current = false;
      if (!controller.signal.aborted) setProgress("");
    }
  }

  return (
    <Modal
      title="Confirmar canales"
      locked={waiting}
      close={() => {
        if (!lock.current) close();
      }}
    >
      <div className="stack" aria-busy={waiting}>
        <strong>{piece.title}</strong>
        {!lookup && !problem && (
          <div
            role="status"
            aria-label="Consultando cuentas"
            className={styles.skeleton}
          >
            {piece.channels.map((c) => (
              <span key={c} />
            ))}
          </div>
        )}
        {lookup && (
          <>
            <fieldset disabled={disabled} className={styles.group}>
              <legend>Canales de Bravat</legend>
              {rows.map(({ c, destination }) => (
                <div key={c} className={styles.destination}>
                  <label
                    className={styles.row}
                    data-manual={typeof destination === "string" || undefined}
                  >
                    <input
                      type="checkbox"
                      checked={chosen.includes(c)}
                      disabled={typeof destination === "string"}
                      onChange={(e) =>
                        choose(
                          e.target.checked
                            ? [...chosen, c]
                            : chosen.filter((x) => x !== c),
                        )
                      }
                    />
                    <Social c={c} />
                    <span>
                      <strong>{channels[c]}</strong>
                      {typeof destination === "string" ? (
                        <small>Manual · {destination}</small>
                      ) : (
                        <small className={styles.connected}>
                          {[
                            destination.display_name,
                            destination.organization_name,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          {c === "gbp" && piece.format === "carousel"
                            ? " · Solo portada"
                            : ""}
                        </small>
                      )}
                    </span>
                  </label>
                  <button
                    type="button"
                    className={styles.inspect}
                    aria-label={
                      (preview === c ? "Ocultar" : "Ver") +
                      " portada y texto de " +
                      channels[c]
                    }
                    aria-expanded={preview === c}
                    onClick={() => setPreview(preview === c ? null : c)}
                  >
                    {preview === c ? "Ocultar" : "Vista previa"}
                  </button>
                  {preview === c && (
                    <div className={styles.mini}>
                      <BrandedArt
                        piece={piece}
                        brand={brand}
                        channel={c}
                        source={source(c)}
                        onReady={() => {}}
                      />
                      <p>
                        {postText(piece, c) ||
                          "Falta el texto para este canal."}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </fieldset>
            {connected ? (
              <>
                <div
                  className={styles.mode}
                  role="group"
                  aria-label="Momento de publicación"
                >
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={mode === "now"}
                    onClick={() => {
                      setMode("now");
                      setProblem("");
                    }}
                  >
                    <Send size={16} /> Ahora
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={mode === "date"}
                    onClick={() => {
                      setMode("date");
                      setProblem("");
                    }}
                  >
                    <CalendarCheck size={16} /> Elegir fecha
                  </button>
                </div>
                {mode === "date" && (
                  <label>
                    Fecha y hora de Tijuana
                    <input
                      type="datetime-local"
                      disabled={disabled}
                      required
                      value={date}
                      onChange={(e) => {
                        setDate(e.target.value);
                        setProblem("");
                      }}
                    />
                  </label>
                )}
                <p className={styles.note} role="status">
                  {!count
                    ? "Selecciona al menos un canal para enviar a Buffer."
                    : (mode === "now"
                        ? "Al confirmar, Buffer publicará en "
                        : "Al confirmar, Buffer programará en ") +
                      (count === 1 ? "1 canal." : count + " canales.")}
                </p>
              </>
            ) : (
              <p className={styles.note}>
                Sin canales activos. Puedes copiar el texto para publicar
                manualmente.
              </p>
            )}
          </>
        )}
        {piece.video_url && (
          <label className={styles.verify}>
            <input
              type="checkbox"
              disabled={disabled}
              checked={checked}
              onChange={(e) => check(e.target.checked)}
            />
            Confirmo el logo de Bravat en todas las escenas.
          </label>
        )}
        {!artReady && (
          <p role="status">
            Verifica la vista previa y el logo antes de continuar.
          </p>
        )}
        {!approved && (
          <details className={styles.comment}>
            <summary>Nota opcional</summary>
            <textarea
              aria-label="Nota de aprobación"
              rows={2}
              maxLength={5000}
              value={note}
              disabled={disabled}
              onChange={(e) => setNote(e.target.value)}
            />
          </details>
        )}
        {problem && (
          <p role="alert" className="red">
            {problem}
          </p>
        )}
        {uncertain && (
          <p role="alert" className="red">
            Acción sin confirmar. Actualiza la pieza y revisa Buffer antes de
            reintentar.
          </p>
        )}
        {progress && (
          <p role="status" className={styles.progress}>
            <LoaderCircle size={17} className="animate-spin" />
            {progress}
          </p>
        )}
        <div className={styles.actions}>
          <button className="btn" onClick={close} disabled={waiting}>
            {uncertain ? "Cerrar" : "Cancelar"}
          </button>
          {!approved && !uncertain && (
            <button
              type="button"
              className={lookup && !connected ? "primary" : "btn"}
              disabled={!ready}
              onClick={() => void submitApproval(false)}
            >
              Solo aprobar
            </button>
          )}
          {connected && !uncertain && (
            <button
              className="primary"
              type="button"
              disabled={!ready || !count || (mode === "date" && !date)}
              onClick={() => void submitApproval(true)}
            >
              {mode === "now" ? (
                <Send size={17} />
              ) : (
                <CalendarCheck size={17} />
              )}
              {mode === "now"
                ? approved
                  ? "Publicar ahora"
                  : "Aprobar y publicar"
                : approved
                  ? "Programar"
                  : "Aprobar y programar"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function DeliveryStatus({
  piece,
  channel,
}: {
  piece: Piece;
  channel: Channel;
}) {
  const { brand } = useStudio();
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState(false);
  const id = piece.buffer_post_ids?.[channel];
  const due = piece.buffer_due_at?.[channel];
  const chosen = piece.buffer_selected_channels;
  const text = piece.copy_by_channel?.[channel]?.trim()
    ? postText(piece, channel)
    : "";
  const approved = ["approved", "scheduled", "published"].includes(
    piece.status,
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setFallback(false);
    } catch {
      setFallback(true);
    }
  }
  return (
    <div className={styles.delivery}>
      {id ? (
        <>
          <strong className={styles.connected}>
            {piece.status === "published"
              ? "Publicada en Buffer"
              : due
                ? "Programada en Buffer"
                : "Enviada a Buffer"}
          </strong>
          <small>
            {due
              ? dateLabel(due, true, true) + " · Tijuana"
              : "Sin fecha confirmada"}{" "}
            · ID {id}
          </small>
          <small>Evita duplicarla en este canal.</small>
        </>
      ) : (
        approved &&
        piece.status !== "published" && (
          <small>
            {chosen?.length && !chosen.includes(channel)
              ? "Canal fuera de la selección."
              : brand.slug === "bravat" && chosen?.includes(channel)
                ? "Sin envío confirmado. Verifica la cola de Buffer antes de publicar manualmente."
                : "Publicación manual."}
          </small>
        )
      )}
      {!id &&
        !!text &&
        piece.status !== "rejected" &&
        piece.status !== "published" && (
          <>
            <button
              type="button"
              className="btn"
              aria-label={copied ? "Texto copiado" : "Copiar copy del canal"}
              onClick={copy}
            >
              {copied ? <Check size={16} /> : <Clipboard size={16} />}
              {copied ? "Texto copiado" : "Copiar texto"}
            </button>
            {fallback && (
              <label>
                Selecciona el texto para copiarlo
                <textarea
                  rows={5}
                  readOnly
                  onFocus={(e) => e.currentTarget.select()}
                  value={text}
                />
              </label>
            )}
          </>
        )}
    </div>
  );
}
