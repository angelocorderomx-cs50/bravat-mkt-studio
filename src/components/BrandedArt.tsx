"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useStudio } from "./ui";
import { ChevronLeft, ChevronRight, Download, ImageOff } from "lucide-react";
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

  if (!logo || !title || error) {
    return (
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
    );
  }
  function move(index: number) {
    onReady(false);
    setPng("");
    setPage(index);
  }
  return (
    <div className={styles.art}>
      <div className={styles.stage} aria-busy={!png}>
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
          hidden={!png}
        />
        {!png && <span role="status">Preparando imagen con logo…</span>}
      </div>
      <div className={styles.controls}>
        {count > 1 && (
          <div className={styles.pager}>
            <button
              type="button"
              onClick={() => move(page - 1)}
              disabled={!page}
              aria-label="Lámina anterior"
            >
              <ChevronLeft size={18} />
            </button>
            <span aria-live="polite">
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
        )}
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
