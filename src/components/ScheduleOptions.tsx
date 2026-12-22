"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarCheck, Check, Clipboard, LoaderCircle } from "lucide-react";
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

type Props = {
  piece: Piece;
  source: (channel: Channel) => string | undefined;
  close: () => void;
  accepted: () => void;
  approveOnly: () => void;
};

export function ScheduleOptions({
  piece,
  source,
  close,
  accepted,
  approveOnly,
}: Props) {
  const { brand, user, demo, busy, act } = useStudio();
  const permitted =
    brand.slug === "bravat" &&
    brand.id === piece.brand_id &&
    brand.active &&
    (piece.format !== "reel_video" || !!link(piece.video_url)) &&
    !Object.keys(piece.buffer_post_ids ?? {}).length &&
    user.role === "supervisor" &&
    !demo &&
    !piece.is_sample &&
    piece.status === "pending_approval";
  const available = piece.channels.filter((c) => !piece.buffer_post_ids?.[c]);
  const [preview, setPreview] = useState<Channel | null>(null);
  const [selected, choose] = useState<Channel[]>(available);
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
            "No se pudo consultar Buffer. Cierra esta ventana para reintentar o aprueba sin programar.",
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
    ? available.map((c) => {
        const destination = manualReason(piece, c, lookup);
        if (selected.includes(c) && typeof destination !== "string")
          targets[c] = destination.channel_id;
        return { c, destination };
      })
    : [];
  const count = Object.keys(targets).length;
  const manual = selected.length - count;
  const needsVideoCheck = !!piece.video_url;

  async function submitApproval() {
    if (
      !permitted ||
      !lookup ||
      disabled ||
      lock.current ||
      !selected.length ||
      (needsVideoCheck && !checked)
    )
      return;
    const scheduled = date && count ? instant(date) : null;
    if (date && count && (!scheduled || expired(scheduled))) {
      setProblem(
        "Elige una fecha y hora futuras de Tijuana o deja el campo vacío para usar la cola.",
      );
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
      for (const c of selected) {
        if (!targets[c] || piece.video_url) continue;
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
        setProblem(
          "La hora elegida ya pasó. Selecciona otra. La pieza sigue pendiente.",
        );
        return;
      }
      submitted = true;
      setProgress(
        count ? "Confirmando la programación…" : "Guardando la aprobación…",
      );
      const saved = await act(
        {
          type: "review",
          piece_id: piece.id,
          expected_updated_at: piece.updated_at,
          action: "approved",
          comment: note.trim(),
          program: true,
          channels: selected,
          scheduled_for: scheduled,
          buffer_targets: targets,
          buffer_assets: assets,
          ...(piece.video_url ? { video_logo_confirmed: checked } : {}),
        },
        count
          ? "Revisión guardada. Consulta el resultado por canal en Aprobaciones."
          : "Pieza aprobada para publicación manual. Copia el texto en Aprobaciones.",
      );
      if (saved) accepted();
      else setUncertain(true);
    } catch {
      if (!controller.signal.aborted) {
        if (submitted) setUncertain(true);
        else
          setProblem(
            "No se pudieron preparar las imágenes de " +
              preparing +
              ". La pieza sigue pendiente. Vuelve a intentarlo o aprueba sin programar.",
          );
      }
    } finally {
      lock.current = false;
      setProgress("");
    }
  }

  return (
    <Modal
      title="Aprobar y programar"
      close={() => {
        if (!lock.current) close();
      }}
    >
      <div className="stack" aria-busy={waiting}>
        <strong>{piece.title}</strong>
        {!lookup && !problem && (
          <p role="status">Consultando las cuentas de Bravat…</p>
        )}
        {lookup && (
          <>
            <fieldset disabled={disabled} className={styles.group}>
              <legend>Canales de Bravat</legend>
              {rows.map(({ c, destination }) => (
                <div key={c} className={styles.destination}>
                  <label className={styles.row}>
                    <input
                      type="checkbox"
                      checked={selected.includes(c)}
                      onChange={(e) =>
                        choose(
                          e.target.checked
                            ? [...selected, c]
                            : selected.filter((x) => x !== c),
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
                    {preview === c
                      ? "Ocultar vista previa"
                      : "Ver portada y texto"}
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
            {!available.length ? (
              <p>
                Estos canales ya tienen un envío registrado. Comprueba las
                fechas en Buffer.
              </p>
            ) : !selected.length ? (
              <p>Selecciona al menos un canal.</p>
            ) : (
              <>
                {count > 0 && (
                  <label>
                    Fecha y hora de Tijuana (opcional)
                    <input
                      type="datetime-local"
                      disabled={disabled}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                    <small>
                      Sin fecha, Buffer usará el siguiente espacio disponible de
                      cada cuenta.
                    </small>
                  </label>
                )}
                <div className={styles.note}>
                  {count > 0 && (
                    <p>
                      Al confirmar, Buffer recibirá{" "}
                      {count === 1
                        ? "una publicación"
                        : count + " publicaciones"}{" "}
                      para {date ? "la fecha elegida" : "su cola"}.
                    </p>
                  )}
                  {manual > 0 && (
                    <p>
                      {count
                        ? "Los canales manuales quedan fuera de Buffer."
                        : "La pieza se aprobará sin enviar nada a Buffer."}{" "}
                      Copia el texto de cada canal manual en Aprobaciones.
                    </p>
                  )}
                </div>
              </>
            )}
            {needsVideoCheck && (
              <label className={styles.verify}>
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={checked}
                  onChange={(e) => check(e.target.checked)}
                />
                Confirmo que el archivo de video muestra el logo de Bravat en
                todas las escenas.
              </label>
            )}
            <label>
              Nota opcional
              <textarea
                rows={2}
                maxLength={5000}
                value={note}
                disabled={disabled}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </>
        )}
        {problem && (
          <p role="alert" className="red">
            {problem}
          </p>
        )}
        {uncertain && (
          <p role="alert" className="red">
            No se pudo confirmar el resultado. Actualiza Studio y revisa el
            historial y la cola de Buffer antes de volver a enviar.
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
          {problem && !uncertain && (
            <button
              type="button"
              className="btn"
              disabled={waiting}
              onClick={approveOnly}
            >
              Solo aprobar
            </button>
          )}
          {lookup && !uncertain && (
            <button
              className="primary"
              disabled={
                disabled || !selected.length || (needsVideoCheck && !checked)
              }
              onClick={submitApproval}
            >
              <CalendarCheck size={17} />
              {count ? "Confirmar y programar" : "Confirmar aprobación manual"}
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
            {piece.status === "published" ? "Publicada" : "Programada"} en
            Buffer
          </strong>
          <small>
            {due
              ? dateLabel(due, true, true) + " · Tijuana"
              : "En la cola de Buffer"}{" "}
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
            <button type="button" className="btn" onClick={copy}>
              {copied ? <Check size={16} /> : <Clipboard size={16} />}
              {copied ? "Texto copiado" : "Copiar copy del canal"}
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
