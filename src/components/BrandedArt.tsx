"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { isTestPiece, Modal, useStudio } from "./ui";
import { chooseBrief, currentStyle, proposalStyles } from "../lib/creative";
import { channels } from "../lib/studio";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  PanelsTopLeft,
  Shuffle,
} from "lucide-react";
import type { Brand, Channel, Piece } from "../lib/types";
import { logoUrl } from "../lib/logos";
import {
  artHeight,
  directArt,
  drawScene,
  type Scene,
} from "../lib/artDirection";
import styles from "./BrandedArt.module.css";

type Props = {
  piece: Piece;
  brand: Brand;
  channel: Channel;
  source?: string;
  onReady: (ready: boolean) => void;
};

const width = 1080;

async function loadPicture(url: string) {
  const pic = new Image();
  pic.crossOrigin = "anonymous";
  pic.referrerPolicy = "no-referrer";
  pic.src = url;
  await pic.decode();
  if (!pic.naturalWidth || !pic.naturalHeight) throw Error();
  return pic;
}

async function prepare(logo: string) {
  const [badge] = await Promise.all([
    loadPicture(logo),
    document.fonts.load('800 72px "Plus Jakarta Sans"').catch(() => null),
    ...[500, 600, 700].map((w) =>
      document.fonts.load(w + " 32px Inter").catch(() => null),
    ),
  ]);
  return badge;
}

function compose(
  canvas: HTMLCanvasElement,
  scene: Scene,
  badge: HTMLImageElement,
  img: HTMLImageElement,
  mime: "image/png" | "image/jpeg",
) {
  const context = canvas.getContext("2d");
  if (!context) throw Error("No se pudo iniciar la composición.");
  drawScene(context, img, badge, scene);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.type === mime) resolve(blob);
        else reject(new Error("No se pudo generar la imagen."));
      },
      mime,
      0.92,
    );
  });
}

// No publicar una lámina parcial si una captura, foto o el logo no está disponible.
// Cada canal usa la misma selección, geometría y tipografía que se revisó en pantalla.
export async function renderSlides(
  piece: Piece,
  brand: Brand,
  channel: Channel,
  source?: string,
): Promise<Blob[]> {
  const logo = logoUrl(brand, piece);
  const scenes = directArt(piece, brand, source);
  if (!logo || !scenes.length)
    throw Error("Falta el logo o el texto de las láminas.");
  const badge = await prepare(logo);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = artHeight(piece.format, channel);
  const images = new Map<string, HTMLImageElement>();
  const slides: Blob[] = [];
  for (const scene of scenes) {
    const photo = images.get(scene.image) ?? (await loadPicture(scene.image));
    images.set(scene.image, photo);
    slides.push(await compose(canvas, scene, badge, photo, "image/jpeg"));
  }
  return slides;
}

export function BrandedArt(props: Props) {
  const { piece, brand, channel, source } = props;
  const logo = logoUrl(brand, piece);
  // Al cambiar de pieza, marca o versión descartar el arte anterior y su enlace.
  return (
    <Artwork
      key={[piece.id, piece.updated_at, brand.id, channel, source, logo].join(
        "|",
      )}
      {...props}
      logo={logo}
    />
  );
}

type PickerProps = Omit<Props, "onReady"> & {
  logo: string;
  initialSeed: string;
  close: () => void;
};

function SlidePager({
  page,
  count,
  move,
}: {
  page: number;
  count: number;
  move: (index: number) => void;
}) {
  if (count < 2) return null;
  return (
    <div className={styles.pager}>
      <button
        type="button"
        onClick={() => move(page - 1)}
        disabled={!page}
        aria-label="Lámina anterior"
      >
        <ChevronLeft size={18} />
      </button>
      <span aria-live="polite" aria-atomic="true">
        Lámina {page + 1} de {count}
      </span>
      <button
        type="button"
        onClick={() => move(page + 1)}
        disabled={page + 1 === count}
        aria-label="Lámina siguiente"
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

function DesignPicker({
  piece,
  brand,
  channel,
  source,
  logo,
  initialSeed,
  close,
}: PickerProps) {
  const studio = useStudio();
  const [headline, setHeadline] = useState(
    piece.brief?.["Titular visual"] ?? "",
  );
  const [batch, changeBatch] = useState({ offset: 0, variation: initialSeed });
  const [selection, select] = useState(0);
  const [page, setPage] = useState(0);
  const [issue, reportIssue] = useState("");
  const thumbnails = useRef<(HTMLCanvasElement | null)[]>([]);
  const detail = useRef<HTMLCanvasElement>(null);
  const height = artHeight(piece.format, channel);
  const options = useMemo(() => {
    const recent = studio.db.pieces
      .filter(
        (p) =>
          p.brand_id === piece.brand_id &&
          p.id !== piece.id &&
          !p.is_sample &&
          p.status !== "idea" &&
          !isTestPiece(p, studio.db),
      )
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
      .slice(0, 14);
    return [...proposalStyles(piece, recent), currentStyle(piece)];
  }, [piece, studio.db]);
  const proposals = useMemo(
    () =>
      Array.from({ length: 3 }, (_, i) => {
        const composition = options[(batch.offset + i) % options.length];
        const brief = {
          ...piece.brief,
          ...chooseBrief(piece, composition, batch.variation, headline),
        };
        const scenes = directArt({ ...piece, brief }, brand, source);
        return { composition, scenes };
      }),
    [piece, brand, source, batch, headline, options],
  );
  const [painted, setPainted] = useState<{
    proposals: typeof proposals;
    ready: boolean[];
    variation: string;
    page: number;
  }>();
  const count = proposals[0].scenes.length;
  const loading = painted?.proposals !== proposals || painted.page !== page;
  const waiting = painted?.variation !== batch.variation || painted.page !== page;
  const valid = !loading && painted.ready[selection];
  const hint = [piece.hooks_ab?.a, piece.hooks_ab?.b].find(
    (s) => s?.trim() && s.length <= 72,
  );
  // El lienzo de cada alternativa usa las mismas medidas y la misma función
  // que la descarga. Nunca se guarda la selección solo por abrir una tarjeta.
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(async () => {
      const badge = await prepare(logo).catch(() => null);
      if (!current) return;
      const images = new Map<string, Promise<HTMLImageElement>>();
      const ready = await Promise.all(
        proposals.map(async ({ scenes }, index) => {
          const scene = scenes[page];
          if (!badge || !scene) return false;
          try {
            const picture = images.get(scene.image) ?? loadPicture(scene.image);
            images.set(scene.image, picture);
            const image = await picture;
            if (!current) return false;
            const ctx = thumbnails.current[index]?.getContext("2d");
            if (!ctx) return false;
            drawScene(ctx, image, badge, scene);
            return true;
          } catch {
            return false;
          }
        }),
      );
      if (current)
        setPainted({ proposals, ready, variation: batch.variation, page });
    }, 110);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [proposals, logo, batch.variation, page]);
  useEffect(() => {
    const src = thumbnails.current[selection];
    const canvas = detail.current;
    if (!src || !canvas || !valid) return;
    canvas.getContext("2d")?.drawImage(src, 0, 0, canvas.width, canvas.height);
  }, [selection, valid, painted]);

  function more() {
    select(0);
    reportIssue("");
    changeBatch({
      offset: (batch.offset + 3) % options.length,
      variation: crypto.randomUUID(),
    });
  }
  async function save() {
    if (!valid || studio.busy || headline.length > 72) return;
    reportIssue("");
    const done = await studio.act(
      {
        type: "design",
        piece_id: piece.id,
        brand_id: brand.id,
        expected_updated_at: piece.updated_at,
        composition: proposals[selection].composition,
        variation: batch.variation,
        headline: headline.trim(),
      },
      "Diseño actualizado.",
    );
    if (done) close();
    else
      reportIssue(
        "No se guardó el diseño. Revisa la pieza e inténtalo de nuevo.",
      );
  }

  return (
    <Modal title="Probar diseños" close={close} locked={studio.busy}>
      <div className={styles.picker}>
        <label className={styles.titleInput}>
          <span>
            Titular de portada <small>Opcional · {headline.length}/72</small>
          </span>
          <input
            type="text"
            value={headline}
            aria-label="Titular de portada"
            maxLength={72}
            disabled={studio.busy}
            placeholder={hint || "Conservar el titular actual"}
            onChange={(e) => {
              setPage(0);
              setHeadline(e.target.value);
              reportIssue("");
            }}
          />
        </label>
        <div
          className={styles.compare}
          role="group"
          aria-label={count > 1 ? "Diseños del carrusel" : "Diseños de portada"}
          aria-busy={loading}
        >
          {proposals.map(({ composition }, i) => {
            const failed = !loading && !painted.ready[i];
            return (
              <button
                key={composition}
                type="button"
                className={styles.option}
                aria-pressed={selection === i}
                disabled={studio.busy || failed}
                onClick={() => {
                  select(i);
                  reportIssue("");
                }}
              >
                <span
                  className={styles.thumbnail + (waiting ? " shimmer" : "")}
                >
                  <canvas
                    ref={(el) => {
                      thumbnails.current[i] = el;
                    }}
                    width={width}
                    height={height}
                    aria-hidden="true"
                    style={{ opacity: waiting || failed ? 0 : 1 }}
                  />
                  {failed && <span>Sin vista previa</span>}
                </span>
                <span className={styles.optionName}>
                  {composition}
                  {selection === i && <Check size={16} aria-hidden />}
                </span>
              </button>
            );
          })}
        </div>
        <div className={styles.enlarged + (waiting ? " shimmer" : "")}>
          <canvas
            ref={detail}
            width={width / 2}
            height={height / 2}
            aria-hidden="true"
            style={{ opacity: waiting || (!loading && !valid) ? 0 : 1 }}
          />
        </div>
        <SlidePager page={page} count={count} move={setPage} />
        <div className={styles.confirm}>
          <small aria-live="polite">
            {issue ||
              (!loading && !valid
                ? page
                  ? "Prueba otro diseño o revisa la lámina."
                  : "Prueba otro diseño o acorta el titular."
                : channels[channel] + " · Se aplicará a todos los canales.")}
          </small>
          <div className={styles.actions}>
            <button
              type="button"
              className="btn"
              onClick={more}
              disabled={studio.busy}
            >
              <Shuffle size={16} aria-hidden />
              Ver más
            </button>
            <button
              type="button"
              className="primary"
              disabled={!valid || studio.busy || headline.length > 72}
              onClick={() => void save()}
            >
              <Check size={16} aria-hidden />
              Usar diseño
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function Artwork({
  piece,
  brand,
  channel,
  source,
  logo,
  onReady,
}: Props & { logo?: string }) {
  const studio = useStudio();
  const [page, setPage] = useState(0);
  const [designSeed, tryDesign] = useState("");
  const editable =
    piece.status === "pending_approval" &&
    !piece.is_sample &&
    !isTestPiece(piece, studio.db) &&
    piece.brand_id === brand.id;
  const pages = useMemo(
    () => directArt(piece, brand, source),
    [piece, brand, source],
  );
  const scene = pages[page];
  const title = scene?.text;
  const count = pages.length;
  const height = artHeight(piece.format, channel);
  const report = useEffectEvent((ready: boolean) => onReady(ready));
  const canvas = useRef<HTMLCanvasElement>(null);
  const [png, setPng] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    let objectUrl = "";
    report(false);
    async function paint() {
      if (!logo || !scene || !canvas.current) return;
      const [badge, photo] = await Promise.all([
        prepare(logo),
        loadPicture(scene.image),
      ]);
      if (!current || !canvas.current) return;
      const blob = await compose(
        canvas.current,
        scene,
        badge,
        photo,
        "image/png",
      );
      if (!current) return;
      objectUrl = URL.createObjectURL(blob);
      setPng(objectUrl);
      report(true);
    }
    paint().catch((cause: unknown) => {
      if (current)
        setError(
          cause instanceof RangeError
            ? "El texto no cabe en la lámina. Pide al agente de contenido que lo divida."
            : "No se pudo preparar la imagen con el logo. Revisa los archivos de la marca o vuelve a abrir la pieza.",
        );
    });
    return () => {
      current = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [logo, scene]);

  const designTools =
    editable && logo && pages.length > 0 ? (
      <div className={styles.designTools}>
        <span>{currentStyle(piece)}</span>
        <button
          type="button"
          className="btn"
          disabled={studio.busy}
          onClick={() => tryDesign(crypto.randomUUID())}
        >
          <PanelsTopLeft size={16} aria-hidden />
          Probar diseños
        </button>
        {designSeed && (
          <DesignPicker
            piece={piece}
            brand={brand}
            channel={channel}
            source={source}
            logo={logo}
            initialSeed={designSeed}
            close={() => tryDesign("")}
          />
        )}
      </div>
    ) : null;
  if (!logo || !title || error) {
    return (
      <>
        {designTools}
        <div className={styles.warning} role="alert">
          <ImageOff size={20} aria-hidden />
          {!logo ? (
            <p>
              Falta el logo de {brand.name}.{" "}
              <Link
                href="/marca"
                prefetch={false}
                onNavigate={(event) => {
                  event.preventDefault();
                  studio.go("marca");
                }}
              >
                Subir en Guía de marca
              </Link>
            </p>
          ) : (
            <p>
              {error ||
                "Separa el texto de cada lámina de las indicaciones visuales para preparar el carrusel."}
            </p>
          )}
        </div>
      </>
    );
  }
  function move(index: number) {
    onReady(false);
    setPng("");
    setPage(index);
  }
  return (
    <div className={styles.art}>
      {designTools}
      <div className={styles.stage + (!png ? " shimmer" : "")} aria-busy={!png}>
        <canvas
          ref={canvas}
          key={page}
          width={width}
          height={height}
          role="img"
          aria-label={
            brand.name +
            " · " +
            title +
            (scene.kind === "photo" ? " · Imagen ilustrativa" : "")
          }
          style={{ opacity: png ? 1 : 0 }}
        />
      </div>
      <div className={styles.controls}>
        <SlidePager page={page} count={count} move={move} />
        {png && (
          <a
            href={png}
            download={
              brand.slug +
              "-" +
              channel +
              "-" +
              piece.id.slice(0, 8) +
              "-" +
              (page + 1) +
              ".png"
            }
            className={styles.download}
          >
            <Download size={16} aria-hidden /> Descargar PNG
          </a>
        )}
      </div>
    </div>
  );
}
