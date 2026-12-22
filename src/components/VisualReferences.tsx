"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  ImagePlus,
  Images,
  LoaderCircle,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { Modal, useStudio } from "./ui";
import styles from "./VisualReferences.module.css";

type Sample = {
  id: string;
  src: string | null;
  updated_at: string;
  note: string;
};
type Selection = { file: File; src: string } | Sample;
type Gallery = { items: Sample[]; total: number };
type Action = "remove" | "promote" | "edit" | "upload";
const formats = ["image/png", "image/jpeg", "image/webp"];

export function VisualReferences() {
  const { brand, user } = useStudio();
  if (user.role !== "admin" && user.role !== "supervisor") return null;
  // Al cambiar de marca, desmontar la galería completa junto con sus vistas previas.
  return <GalleryPanel key={brand.id} />;
}

function GalleryPanel() {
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
    ? { items: local.slice(page * 3, page * 3 + 3), total: local.length }
    : gallery;

  useEffect(() => {
    const active = urls.current;
    return () => active.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    if (demo) return;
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
            data.error || "No se pudieron cargar las imágenes.",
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
  }, [demo, endpoint, page, revision]);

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

  function release(src: string | null) {
    if (src && urls.current.delete(src)) URL.revokeObjectURL(src);
  }

  function close() {
    if (requests.current) return;
    if (editing && "file" in editing) release(editing.src);
    choose(null);
  }

  function select(file?: File) {
    if (!file || saving) return;
    if (
      !formats.includes(file.type) ||
      !file.size ||
      file.size > 4 * 1024 * 1024
    )
      return notify("Elige una imagen PNG, JPG o WebP de hasta 4 MB.", true);
    const src = URL.createObjectURL(file);
    urls.current.add(src);
    choose({ file, src });
  }

  async function submit(action: Action) {
    if (!editing || requests.current || busy) return;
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
              note: note.trim(),
              updated_at: new Date().toISOString(),
            },
            ...rest,
          ]);
        }
      } else {
        const upload = new FormData();
        if ("file" in editing) {
          upload.set("image", editing.file);
          upload.set("note", note.trim());
        }
        const response = await fetch(endpoint, {
          method: "POST",
          ...(row
            ? {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action,
                  id: row.id,
                  ...(action === "edit"
                    ? { note: note.trim(), updated_at: row.updated_at }
                    : {}),
                }),
              }
            : { body: upload }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok) {
          if (response.status === 409) navigate(0);
          return report(data.error || "No se pudo actualizar la galería.");
        }
        if (!row) release(editing.src);
      }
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
  return (
    <section
      className={"card " + styles.panel}
      aria-labelledby="references-title"
    >
      <div className={styles.head}>
        <div className={styles.title}>
          <span>
            <Images size={21} aria-hidden />
          </span>
          <div>
            <h2 id="references-title">Referencias visuales</h2>
            <p>
              El diseñador adapta las tres más recientes al estilo de{" "}
              {brand.name}.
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
        <button
          type="button"
          className="btn"
          onClick={() => picker.current?.click()}
          disabled={saving || busy}
        >
          <ImagePlus size={17} />
          Agregar imagen
        </button>
      </div>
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
                  onClick={() => choose(row)}
                >
                  <span className={styles.thumb}>
                    {row.src ? (
                      // La imagen es una URL privada temporal de la marca o una vista local.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={row.src}
                        alt={"Referencia " + (3 * page + index + 1)}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <ImageOff size={24} />
                    )}
                  </span>
                  <span className={styles.caption}>
                    <span>{row.note || "Sin nota"}</span>
                    <Pencil size={15} aria-hidden />
                  </span>
                </button>
              ))}
            </div>
            <div className={styles.pages}>
              <span>
                {page ? "Referencias anteriores" : "En uso"} ·{" "}
                {value.items.length} de {value.total}
              </span>
              {value.total > 3 && (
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
                    disabled={3 * (page + 1) >= value.total}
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
      <small>
        {demo
          ? "Vista previa local. Los cambios se borran al salir."
          : "PNG, JPG o WebP · Hasta 4 MB · Solo para inspiración"}
      </small>
      {editing && (
        <Modal
          title={
            removing
              ? "Quitar referencia"
              : upload
                ? "Nueva referencia"
                : "Referencia visual"
          }
          close={close}
        >
          <div className={"stack " + styles.editor}>
            {editing.src && (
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
              <p>Se eliminará la imagen de las referencias de {brand.name}.</p>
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
                    : "La imagen y tu nota se comparten con Gemini para diseñar piezas originales de " +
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
              {!upload && !removing && (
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
                  (!removing && (!decoded || (!upload && !changed && !page)))
                }
                onClick={() =>
                  void submit(
                    removing
                      ? "remove"
                      : upload
                        ? "upload"
                        : changed
                          ? "edit"
                          : "promote",
                  )
                }
              >
                {saving ? (
                  <LoaderCircle className="animate-spin" size={16} />
                ) : removing ? (
                  <X size={16} />
                ) : null}
                {removing
                  ? "Quitar imagen"
                  : upload
                    ? "Guardar imagen"
                    : changed
                      ? "Guardar nota"
                      : page
                        ? "Usar referencia"
                        : "Guardar nota"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
