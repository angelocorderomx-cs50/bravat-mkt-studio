"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { useStudio } from "./ui";
import { ChevronLeft, ChevronRight, Download, ImageOff } from "lucide-react";
import type { Brand, Channel, Piece } from "../lib/types";
import { logoUrl } from "../lib/logos";
import { slideTexts } from "../lib/slideText";
import styles from "./BrandedArt.module.css";

type Props = {
  piece: Piece;
  brand: Brand;
  channel: Channel;
  source?: string;
  onReady: (ready: boolean) => void;
};
type Drawing = CanvasRenderingContext2D;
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

function contain(
  ctx: Drawing,
  pic: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const scale = Math.min(w / pic.naturalWidth, h / pic.naturalHeight);
  const dw = pic.naturalWidth * scale;
  const dh = pic.naturalHeight * scale;
  ctx.drawImage(pic, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function box(
  ctx: Drawing,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

function setType(
  ctx: Drawing,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  maxHeight: number,
) {
  for (let size = 92; size >= 32; size -= 2) {
    ctx.font = "700 " + size + 'px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.letterSpacing = -0.03 * size + "px";
    const rows: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/u)) {
      const next = line ? line + " " + word : word;
      if (line && ctx.measureText(next).width > maxWidth) {
        rows.push(line);
        line = "";
      }
      line = line ? line + " " + word : word;
    }
    rows.push(line);
    const leading = size * 1.28;
    if (
      rows.length * leading > maxHeight ||
      rows.some((row) => ctx.measureText(row).width > maxWidth)
    )
      continue;
    ctx.fillStyle = "#17324b";
    ctx.textBaseline = "middle";
    const top = y + (maxHeight - rows.length * leading) / 2;
    rows.forEach((row, i) => ctx.fillText(row, x, top + (i + 0.5) * leading));
    return;
  }
  // No recortar un precio, una condición de la oferta ni ninguna parte del texto.
  throw new RangeError();
}

function render(
  ctx: Drawing,
  logo: HTMLImageElement,
  image: HTMLImageElement | undefined,
  text: string,
  page: number,
  count: number,
) {
  const height = ctx.canvas.height;
  const vertical = height === 1920;
  const top = vertical ? 244 : 64;
  const bottom = height - (vertical ? 360 : 64);
  const right = vertical ? 930 : 1016;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#f6fafe";
  ctx.fillRect(0, 0, width, height);
  for (const [x, y] of [
    [1050, 0],
    [40, height],
  ]) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, 890);
    light.addColorStop(0, "#c9e2f2");
    light.addColorStop(1, "rgba(201,226,242,0)");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = "rgba(48,137,186,0.18)";
  ctx.beginPath();
  for (let x = 18; x < width; x += 36)
    for (let y = 18; y < height; y += 36) {
      ctx.moveTo(x + 2, y);
      ctx.arc(x, y, 2, 0, Math.PI * 2);
    }
  ctx.fill();
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 12;
  ctx.shadowColor = "rgba(23,50,75,.1)";
  box(ctx, "rgba(255,255,255,0.94)", 64, top, right - 64, bottom - top, 52);
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.stroke();
  // Reservar un fondo blanco independiente para el logo, incluso en fotografías.
  box(ctx, "#ffffff", 96, top + 28, 350, 132, 26);
  contain(ctx, logo, 116, top + 38, 310, 112);
  if (count > 1) {
    ctx.fillStyle = "#2474a1";
    ctx.font = "600 32px Inter, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.fillText(
      String(page + 1).padStart(2, "0") +
        " / " +
        String(count).padStart(2, "0"),
      right - 64,
      top + 96,
    );
    ctx.textAlign = "left";
  }
  if (image) {
    contain(ctx, image, 92, top + 188, right - 120, bottom - top - 228);
  } else {
    const line = right - 192;
    const start = top + 200;
    box(ctx, "#3089ba", 128, start, 92, 12, 6);
    setType(ctx, text, 128, start + 48, line, bottom - start - 140);
    if (count > 1) {
      box(ctx, "#e6f3fa", 128, bottom - 66, line, 10, 5);
      box(ctx, "#3089ba", 128, bottom - 66, (line * (page + 1)) / count, 10, 5);
    }
  }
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
  const pages = source ? [piece.title] : slideTexts(piece);
  const height =
    piece.format === "reel_video" || channel === "tiktok"
      ? 1920
      : channel === "instagram"
        ? 1350
        : 1080;
  const title = pages[page];
  const count = pages.length;
  const report = useEffectEvent((ready: boolean) => onReady(ready));
  const canvas = useRef<HTMLCanvasElement>(null);
  const [png, setPng] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    let objectUrl = "";
    report(false);
    async function paint() {
      if (!logo || !title) return;
      const [badge, original] = await Promise.all([
        loadPicture(logo),
        source ? loadPicture(source) : undefined,
        document.fonts.load('700 64px "Plus Jakarta Sans"').catch(() => null),
        document.fonts.load("600 32px Inter").catch(() => null),
      ]);
      if (!current) return;
      const context = canvas.current?.getContext("2d");
      if (!context) throw Error();
      render(context, badge, original, title, page, count);
      const blob = await new Promise<Blob | null>((resolve) =>
        context.canvas.toBlob(resolve, "image/png"),
      );
      if (!current) return;
      if (!blob) throw Error();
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
  }, [logo, source, page, count, title]);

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
          aria-label={brand.name + " · " + title}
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
