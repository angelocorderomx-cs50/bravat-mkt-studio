"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Link2,
  ImageOff,
  ImagePlus,
  Images,
  LoaderCircle,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { referenceLink } from "../lib/behance";
import { WebExplorer } from "./WebExplorer";
import { Modal, useStudio } from "./ui";
import styles from "./VisualReferences.module.css";

type Sample = {
  id: string;
  src?: string | null;
  kind?: "image" | "behance" | "web";
  url?: string | null;
  updated_at: string;
  note: string;
};
type Selection =
  | { file: File; src: string }
  | { kind: "link"; url: string; src: null }
  | Sample;
type Gallery = { items: Sample[]; total: number };
type Action = "remove" | "promote" | "edit" | "upload" | "link";
const pageSize = 3;

function linkName(value?: string | null) {
  const link = referenceLink(value);
  if (!link) return "Enlace no disponible";
  if (link.kind === "web") return new URL(link.url).hostname;
  const slug = link.url.split("/")[5];
  return slug
    ? decodeURIComponent(slug).replace(/[-_]+/g, " ").slice(0, 100)
    : "Proyecto de Behance";
}

function sampleTitle(row: Sample) {
  if (row.note) return row.note;
  if (row.kind === "behance") return linkName(row.url);
  if (row.kind !== "web") return "Sin nota";
  const link = referenceLink(row.url);
  if (!link) return "Enlace no disponible";
  const { pathname, search } = new URL(link.url);
  return decodeURIComponent(pathname.slice(1) + search) || "Página web";
}
const formats = ["image/png", "image/jpeg", "image/webp"];

type PanelProps = {
  mode?: "guide" | "dialog" | "correction";
  onReferenceNote?: (note: string) => void;
};

export function ReferencesButton() {
  return <VisualReferences mode="dialog" />;
}

export function VisualReferences(props: PanelProps = {}) {
  const { brand, user } = useStudio();
  if (user.role !== "admin" && user.role !== "supervisor") return null;
  // Al cambiar de marca, desmontar la galería completa junto con sus vistas previas.
  return <GalleryPanel key={brand.id} {...props} />;
}

function GalleryPanel({ mode = "guide", onReferenceNote }: PanelProps) {
  const id = useId();
  const compact = mode === "correction";
  const [visible, show] = useState(mode !== "dialog");
  const [dragging, drag] = useState(false);
  const [fileError, setFileError] = useState("");
  const { brand, notify, demo, busy } = useStudio();
  const endpoint = "/api/studio?references=" + encodeURIComponent(brand.id);
  const [page, go] = useState(0);
  const [revision, reload] = useState(0);
  const [gallery, setGallery] = useState<Gallery | null>(null);
  const [local, simulate] = useState<Sample[]>([]);
  const [failure, setFailure] = useState("");
  const [editing, open] = useState<Selection | null>(null);
  const [error, report] = useState("");
  const [note, write] = useState("");
  const [removing, remove] = useState(false);
  const [saving, save] = useState(false);
  const [decoded, decode] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());
  const requests = useRef(false);
  const value = demo
    ? {
        items: local.slice(page * pageSize, page * pageSize + pageSize),
        total: local.length,
      }
    : gallery;

  useEffect(() => {
    const active = urls.current;
    return () => active.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    if (demo || !visible) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(endpoint + "&page=" + page, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok)
          return setFailure(
            data.error || "No se pudieron cargar las referencias.",
          );
        if (page && !data.items.length) return go(0);
        setGallery(data);
      } catch {
        if (!controller.signal.aborted)
          setFailure("Revisa tu conexión e intenta de nuevo.");
      }
    }
    void load();
    return () => controller.abort();
  }, [demo, endpoint, page, revision, visible]);

  // Si se corrige una pieza desde la guía, actualizar también la galería de fondo.
  useEffect(() => {
    if (demo || !visible) return;
    function onChange(e: Event) {
      const detail = (e as CustomEvent<{ brand: string; origin: string }>)
        .detail;
      if (detail?.brand === brand.id && detail.origin !== id) navigate(0);
    }
    window.addEventListener("studio:references", onChange);
    return () => window.removeEventListener("studio:references", onChange);
  }, [brand.id, demo, id, visible]);

  function navigate(index: number) {
    setGallery(null);
    setFailure("");
    go(index);
    reload((n) => n + 1);
  }

  function choose(selection: Selection | null) {
    if (requests.current) return;
    open(selection);
    remove(false);
    decode(false);
    report("");
    write(selection && "id" in selection ? selection.note : "");
  }

  function release(src?: string | null) {
    if (src && urls.current.delete(src)) URL.revokeObjectURL(src);
  }

  function close() {
    if (requests.current) return;
    if (editing && "file" in editing) release(editing.src);
    choose(null);
  }

  function select(file?: File) {
    if (!file || saving || busy || editing) return;
    setFileError("");
    if (
      !formats.includes(file.type) ||
      !file.size ||
      file.size > 4 * 1024 * 1024
    )
      return setFileError("Elige una imagen PNG, JPG o WebP de hasta 4 MB.");
    const src = URL.createObjectURL(file);
    urls.current.add(src);
    choose({ file, src });
  }

  const isLink = editing && "kind" in editing && editing.kind !== "image";
  const link = isLink ? referenceLink(editing.url) : null;
  const addingLink = isLink && editing.kind === "link";

  async function submit(action: Action) {
    if (!editing || requests.current || busy) return;
    if (action === "link" && !link)
      return report(
        "Usa una página pública HTTPS sin datos de acceso. En Behance, pega el enlace del proyecto con /gallery/ y su número.",
      );
    requests.current = true;
    save(true);
    report("");
    try {
      const row = "id" in editing ? editing : null;
      if (demo) {
        const rest = local.filter((sample) => sample.id !== row?.id);
        if (action === "remove") {
          release(editing.src);
          simulate(rest);
        } else {
          simulate([
            {
              id: row?.id ?? crypto.randomUUID(),
              src: editing.src,
              ...link,
              note: note.trim(),
              updated_at: new Date().toISOString(),
            },
            ...rest,
          ]);
        }
      } else {
        let body: FormData | string;
        if ("file" in editing) {
          body = new FormData();
          body.set("image", editing.file);
          body.set("note", note.trim());
        } else if (row) {
          body = JSON.stringify({
            action,
            id: row.id,
            ...(action === "edit"
              ? { note: note.trim(), updated_at: row.updated_at }
              : {}),
          });
        } else {
          body = JSON.stringify({
            action: "link",
            url: link?.url,
            note: note.trim(),
          });
        }
        const response = await fetch(endpoint, {
          method: "POST",
          headers:
            typeof body === "string"
              ? { "Content-Type": "application/json" }
              : undefined,
          body,
        });
        const data = await response.json();
        if (!response.ok || !data.ok) {
          if (response.status === 409) navigate(0);
          return report(data.error || "No se pudo actualizar la galería.");
        }
        if (!row) release(editing.src);
        window.dispatchEvent(
          new CustomEvent("studio:references", {
            detail: { brand: brand.id, origin: id },
          }),
        );
      }
      if (action !== "remove" && note.trim()) onReferenceNote?.(note.trim());
      open(null);
      navigate(0);
      notify(
        demo
          ? "Vista previa actualizada."
          : action === "remove"
            ? "Referencia eliminada."
            : "Referencia guardada para " + brand.name + ".",
      );
    } catch {
      report("Revisa la galería antes de volver a intentarlo.");
      navigate(0);
    } finally {
      requests.current = false;
      save(false);
    }
  }

  const upload = editing && "file" in editing;
  const changed = editing && "id" in editing && note.trim() !== editing.note;
  const saveAction: Action = removing
    ? "remove"
    : addingLink
      ? "link"
      : upload
        ? "upload"
        : changed
          ? "edit"
          : "promote";
  const launch = mode === "dialog" && (
    <button
      type="button"
      className={"btn " + styles.launch}
      aria-haspopup="dialog"
      onClick={() => {
        setFileError("");
        navigate(0);
        show(true);
      }}
    >
      <ImagePlus size={18} aria-hidden />
      Agregar referencias
    </button>
  );
  if (!visible) return <>{launch}</>;

  const panel = (
    <section
      className={[
        styles.panel,
        mode === "guide" ? "card" : "",
        compact ? styles.compact : "",
      ].join(" ")}
      aria-labelledby={id}
    >
      <div className={styles.head}>
        <div className={styles.title}>
          {mode === "guide" && (
            <span>
              <Images size={21} aria-hidden />
            </span>
          )}
          <div>
            {mode === "guide" && <h2 id={id}>Referencias visuales</h2>}
            {compact && <strong id={id}>Referencias de {brand.name}</strong>}
            <p id={mode === "dialog" ? id : undefined}>
              {compact
                ? "Las imágenes y los enlaces inspiran a todo el equipo."
                : "Las imágenes y los enlaces inspiran a todo el equipo de " +
                  brand.name +
                  "."}
            </p>
          </div>
        </div>
        <input
          type="file"
          hidden
          ref={picker}
          accept={formats.join(",")}
          aria-label={"Imagen de referencia de " + brand.name}
          onChange={(e) => {
            select(e.currentTarget.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
        <div className={styles.tools}>
          <button
            type="button"
            className={mode === "guide" ? "primary" : styles.add}
            onClick={() => picker.current?.click()}
            disabled={saving || busy}
            data-over={dragging || undefined}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              drag(true);
            }}
            onDragLeave={() => drag(false)}
            onDrop={(e) => {
              e.preventDefault();
              drag(false);
              if (e.dataTransfer.files.length !== 1)
                return setFileError("Agrega una imagen a la vez.");
              select(e.dataTransfer.files[0]);
            }}
          >
            <ImagePlus size={18} aria-hidden />
            {dragging ? "Suelta tu imagen" : "Agregar imagen"}
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            className="btn"
            disabled={saving || busy}
            onClick={() => {
              setFileError("");
              choose({ kind: "link", url: "", src: null });
            }}
          >
            <Link2 size={18} aria-hidden />
            Pegar enlace
          </button>
        </div>
      </div>
      {fileError && (
        <div role="alert" className={styles.message}>
          {fileError}
        </div>
      )}
      {failure ? (
        <div className={styles.message} role="alert">
          <span>{failure}</span>
          <button
            type="button"
            className="textBtn"
            onClick={() => navigate(page)}
          >
            Reintentar
          </button>
        </div>
      ) : !value ? (
        <div
          className={"shimmer " + styles.placeholder}
          role="status"
          aria-label="Consultando referencias"
        />
      ) : (
        value.total > 0 && (
          <>
            <div className={styles.grid}>
              {value.items.map((row, index) => (
                <button
                  key={row.id}
                  type="button"
                  className={styles.sample}
                  aria-label={
                    "Editar referencia " +
                    (page * pageSize + index + 1) +
                    (row.kind === "behance"
                      ? " de Behance"
                      : row.kind === "web"
                        ? " de " + linkName(row.url)
                        : "") +
                    (row.note ? " · " + row.note : "")
                  }
                  title={sampleTitle(row)}
                  onClick={() => choose(row)}
                >
                  <span className={styles.thumb}>
                    {row.kind === "behance" || row.kind === "web" ? (
                      <span className={styles.linkThumb}>
                        {row.kind === "behance" ? (
                          <>
                            <Link2 size={22} aria-hidden />
                            Behance
                          </>
                        ) : (
                          <>
                            <Globe size={22} aria-hidden />
                            <span>{linkName(row.url)}</span>
                          </>
                        )}
                      </span>
                    ) : row.src ? (
                      // La imagen es una URL privada temporal de la marca o una vista local.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={row.src}
                        alt={"Referencia " + (pageSize * page + index + 1)}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <ImageOff size={24} />
                    )}
                  </span>
                  <span className={styles.caption}>
                    <span>{sampleTitle(row)}</span>
                    <Pencil size={15} aria-hidden />
                  </span>
                </button>
              ))}
            </div>
            <div className={styles.pages} role="status">
              <span>
                {page ? "Anteriores" : "Recientes"} ·{" "}
                {page
                  ? page * pageSize +
                    1 +
                    "–" +
                    (page * pageSize + value.items.length)
                  : value.items.length}{" "}
                de {value.total}
              </span>
              {value.total > pageSize && (
                <div>
                  <button
                    type="button"
                    className="iconbtn"
                    disabled={!page}
                    onClick={() => navigate(page - 1)}
                    aria-label="Referencias más recientes"
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    type="button"
                    className="iconbtn"
                    disabled={pageSize * (page + 1) >= value.total}
                    onClick={() => navigate(page + 1)}
                    aria-label="Referencias anteriores"
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
            </div>
          </>
        )
      )}
      <div className={styles.footer}>
        <small className={styles.help}>
          {demo
            ? "Vista previa local. Los cambios se borran al salir."
            : "PNG, JPG o WebP hasta 4 MB · Behance y páginas públicas HTTPS"}
        </small>
        {mode === "guide" && <WebExplorer initialAgent="designer" />}
      </div>
      {editing && (
        <Modal
          title={
            removing
              ? "Quitar referencia"
              : addingLink
                ? "Agregar enlace"
                : isLink
                  ? link?.kind === "behance"
                    ? "Proyecto de Behance"
                    : "Página web"
                  : upload
                    ? "Nueva referencia"
                    : "Referencia visual"
          }
          close={close}
          locked={saving}
        >
          <div className={"stack " + styles.editor}>
            {addingLink && (
              <label>
                Página pública o proyecto de Behance
                <input
                  type="url"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  disabled={saving}
                  maxLength={2048}
                  placeholder="https://ejemplo.com/proyecto"
                  value={editing.url}
                  onChange={(e) => {
                    report("");
                    open({ kind: "link", url: e.target.value, src: null });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                />
              </label>
            )}
            {link && !addingLink && (
              <a
                className={styles.project}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {link.kind === "behance" ? (
                  <Link2 size={19} aria-hidden />
                ) : (
                  <Globe size={19} aria-hidden />
                )}
                <span>
                  <strong>{linkName(link.url)}</strong>
                  <small>
                    {link.kind === "behance" ? "Abrir en Behance" : link.url}
                  </small>
                </span>
                <ExternalLink size={16} aria-hidden />
              </a>
            )}
            {editing.src && !isLink && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={editing.src}
                alt={"Referencia de " + brand.name}
                referrerPolicy="no-referrer"
                onLoad={() => decode(true)}
                onError={() => {
                  decode(false);
                  report("No se pudo abrir la imagen. Vuelve a seleccionarla.");
                }}
              />
            )}
            {removing ? (
              <p>Se quitará esta referencia de {brand.name}.</p>
            ) : (
              <>
                <label>
                  ¿Qué te inspira? <span>Opcional</span>
                  <textarea
                    rows={3}
                    value={note}
                    maxLength={240}
                    disabled={saving}
                    placeholder="Me gusta el contraste del título y el espacio alrededor del producto."
                    onChange={(e) => write(e.currentTarget.value)}
                  />
                </label>
                <small>
                  {demo
                    ? "Ejemplo local sin envíos."
                    : "Tu referencia y tu nota se comparten con Gemini para crear contenido original de " +
                      brand.name +
                      "."}
                </small>
              </>
            )}
            {error && (
              <p className="red" role="alert">
                {error}
              </p>
            )}
            <div className={styles.controls}>
              {"id" in editing && !removing && (
                <button
                  type="button"
                  className="iconbtn red"
                  disabled={saving}
                  aria-label="Quitar referencia"
                  title="Quitar referencia"
                  onClick={() => remove(true)}
                >
                  <Trash2 />
                </button>
              )}
              <button
                type="button"
                className="btn"
                disabled={saving}
                onClick={removing ? () => remove(false) : close}
              >
                {removing ? "Volver" : "Cancelar"}
              </button>
              <button
                type="button"
                className={removing ? "danger" : "primary"}
                disabled={
                  saving ||
                  busy ||
                  (saveAction === "upload" && !decoded) ||
                  (saveAction === "link" &&
                    !("url" in editing && editing.url?.trim())) ||
                  (saveAction === "promote" && (isLink ? !link : !decoded))
                }
                onClick={() => void submit(saveAction)}
              >
                {saving ? (
                  <LoaderCircle className="animate-spin" size={16} />
                ) : removing ? (
                  <X size={16} />
                ) : null}
                {saveAction === "remove"
                  ? "Quitar referencia"
                  : saveAction === "link"
                    ? "Guardar enlace"
                    : saveAction === "upload"
                      ? "Guardar imagen"
                      : saveAction === "edit"
                        ? "Guardar nota"
                        : "Usar referencia"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
  if (mode !== "dialog") return panel;
  return (
    <>
      {launch}
      <Modal
        title="Referencias visuales"
        close={() => show(false)}
        locked={saving}
      >
        {panel}
        <div className={styles.done}>
          <WebExplorer initialAgent="designer" />
          <button type="button" className="primary" onClick={() => show(false)}>
            Listo
          </button>
        </div>
      </Modal>
    </>
  );
}
