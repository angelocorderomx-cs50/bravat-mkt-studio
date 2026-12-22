import { slideTexts } from "./slideText";
import type { Brand, Channel, Piece } from "./types";

const screens = {
  crm: /whats\s*app|chats?|prospect|clientes?|seguimiento|conversaci|contact|mensaj|\bcrm\b/giu,
  finanzas:
    /flujo de (?:caja|efectivo)|finanz|financier|gastos?|utilidad|ingresos?|egresos?|margen|saldo|rentabilidad|gananci|resultados/giu,
  contratos: /contrat|firma|expedientes?|documentaci[oó]n/giu,
  comisiones: /comisi[oó]n|factur|cfdi|honorarios|impuestos?|\biva\b/giu,
  cotizador: /cotiza|simula|descuento|enganche|presupuesto|mensualidad/giu,
  inventario:
    /inventario|publicar|portal(?:es)? de anuncios|cat[aá]logo|propiedad|anuncios?|inmuebles?/giu,
  revision:
    /revisi[oó]n|equipo|tareas?|pendientes?|operaci[oó]n|gesti[oó]n|agenda/giu,
  portal: /propietari|reporte|portal privado|exclusiva/giu,
  asistente: /inteligencia artificial|\bia\b|asistente|automatiza/giu,
  rentas: /arrenda|rentas?|alquiler|inquilin/giu,
};
const photos = [
  /visit|recorr|\bcitas?\b|agenda|primera vez|conocer/giu,
  /requisit|contrato|document|plano|costo|presupuesto|pesos|d[oó]lares|mxn|usd|ficha|pago|cr[eé]dito|escritura/giu,
  /fachada|zona|ubicaci[oó]n|colonia|comprar|superficie|distribuci[oó]n|espacio|casa|rec[aá]mara|playas|inmueble/giu,
  /consult|propietari|conversar|report|asesor|familia|confianza|acompa[nñ]|vender|exclusiva/giu,
];

const keys = Object.keys(screens) as (keyof typeof screens)[];
export const compositions = ["Editorial", "Ventana", "Contraste"] as const;
export type Composition = (typeof compositions)[number];

// El archivo de referencia nunca se dibuja. Solo se permite un color de
// la paleta de la marca, elegido por cercanía al acento observado.
export function brandAccent(
  brand: Pick<Brand, "slug"> & Partial<Pick<Brand, "palette">>,
  target?: string,
) {
  const valid = (s: string) => /^#[0-9a-f]{6}$/i.test(s);
  const rgb = (s: string) =>
    [1, 3, 5].map((start) => parseInt(s.slice(start, start + 2), 16));
  const candidates = brand.palette?.filter(valid) ?? [];
  const colors = candidates.filter((s) => {
    const [r, g, b] = rgb(s);
    return (
      Math.max(r, g, b) - Math.min(r, g, b) >= 28 &&
      r * 0.21 + g * 0.72 + b * 0.07 < 175
    );
  });
  const fallback =
    colors[0] ??
    candidates[0] ??
    (brand.slug === "grupo-corca" ? "#1a7a67" : "#3089ba");
  if (!target || !valid(target) || colors.length < 2) return fallback;
  const ref = rgb(target);
  const distance = (value: string) =>
    rgb(value).reduce((sum, n, i) => sum + (n - ref[i]) ** 2, 0);
  return colors.sort((a, b) => distance(a) - distance(b))[0];
}
export type Scene = {
  composition: Composition;
  accent: string;
  planned: boolean;
  index: number;
  count: number;
  text: string;
  closing: string;
  chapter: "cover" | "inside" | "end";
  image: string;
  photoIndex?: number;
  kind: "screen" | "photo" | "custom";
  corca: boolean;
};

export const artHeight = (format: Piece["format"], channel: Channel) =>
  channel === "tiktok" || format === "reel_video"
    ? 1920
    : channel === "instagram"
      ? 1350
      : 1080;

// Usa la misma selección al revisar y al enviar. La frase de la lámina pesa
// más que el tema general. En los empates favorece una imagen aún sin usar.
function chooseVisual(
  patterns: RegExp[],
  slide: string,
  topic: string,
  used: number[],
  start: number,
) {
  const rank = patterns.map((p, i) => {
    const local = slide.match(p)?.length ?? 0;
    const context = topic.match(p)?.length ?? 0;
    const score =
      local * 6 +
      Math.min(context, 3) * 2 -
      (used.at(-1) === i ? 9 : 0) -
      Math.min(3, used.filter((id) => id === i).length) * 3;
    return {
      i,
      score,
      sort: (i + patterns.length - (start % patterns.length)) % patterns.length,
    };
  });
  return rank.sort((a, b) => b.score - a.score || a.sort - b.sort)[0].i;
}

export function directArt(
  piece: Pick<Piece, "format" | "script" | "title" | "cta" | "brand_id"> &
    Partial<Pick<Piece, "brief">>,
  brand: Pick<Brand, "id" | "slug"> & Partial<Pick<Brand, "palette">>,
  source?: string,
): Scene[] {
  if (
    piece.brand_id !== brand.id ||
    !["bravat", "grupo-corca"].includes(brand.slug)
  )
    return [];
  const corca = brand.slug === "grupo-corca";
  const composition =
    compositions.find((mode) => mode === piece.brief?.["Composición"]) ??
    "Editorial";
  const accent = brandAccent(brand, piece.brief?.["Acento"]);
  const topics = corca ? photos : keys.map((name) => screens[name]);
  const used: number[] = [];
  const lines = slideTexts(piece);
  if (!lines.length && source && piece.title.trim())
    lines.push(piece.title.trim());
  return lines.map((text, index) => {
    const count = lines.length;
    const chapter =
      index === 0 ? "cover" : index === count - 1 ? "end" : "inside";
    const closing =
      chapter === "end" &&
      piece.cta &&
      text.endsWith(piece.cta) &&
      text !== piece.cta
        ? piece.cta
        : "";
    const selection = chooseVisual(topics, text, piece.title, used, index);
    used.push(selection);
    return {
      composition,
      accent,
      planned: !!piece.brief?.["Composición"],
      index,
      count,
      text,
      chapter,
      closing,
      corca,
      image:
        source ||
        (corca
          ? "/assets/corca-editorial.webp"
          : "/assets/ui-" + keys[selection] + ".webp"),
      kind: source ? "custom" : corca ? "photo" : "screen",
      photoIndex: corca && !source ? selection : undefined,
    };
  });
}

type Pen = CanvasRenderingContext2D;
type Image = HTMLImageElement;
type Rect = { x: number; y: number; w: number; h: number };
const ink = "#17324b",
  blue = "#2474a1";
function rounded(c: Pen, r: Rect, radius: number) {
  c.beginPath();
  c.roundRect(r.x, r.y, r.w, r.h, radius);
}
function panel(
  c: Pen,
  r: Rect,
  radius: number,
  paint: string | CanvasGradient,
) {
  rounded(c, r, radius);
  c.fillStyle = paint;
  c.fill();
}
function font(c: Pen, size: number, weight = 700, heading = false) {
  c.font =
    weight +
    " " +
    size +
    "px " +
    (heading ? '"Plus Jakarta Sans",' : "") +
    "Inter, Arial, sans-serif";
  c.letterSpacing = (heading ? -0.032 : -0.015) * size + "px";
  c.textBaseline = "middle";
  c.textAlign = "left";
}
function fit(
  pic: Pick<Image, "naturalWidth" | "naturalHeight">,
  r: Rect,
): Rect {
  const f = Math.min(r.w / pic.naturalWidth, r.h / pic.naturalHeight);
  const w = pic.naturalWidth * f,
    h = pic.naturalHeight * f;
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}
function draw(c: Pen, img: Image, r: Rect) {
  c.drawImage(img, r.x, r.y, r.w, r.h);
}
function lift(c: Pen, r: Rect, radius: number) {
  c.save();
  c.shadowBlur = 45;
  c.shadowOffsetY = 17;
  c.shadowColor = "rgba(19,65,97,.19)";
  panel(c, r, radius, "#fff");
  c.restore();
}

// El atlas se divide por su centro. Se descartan los bordes del recorte
// para impedir que aparezca un fragmento de otra fotografía al escalar.
export function photoCrop(
  pic: Pick<Image, "naturalWidth" | "naturalHeight">,
  cell: number,
  r: Pick<Rect, "w" | "h">,
) {
  const w = pic.naturalWidth / 2,
    h = pic.naturalHeight / 2;
  const scale = Math.min((w - 12) / r.w, (h - 12) / r.h);
  if (scale <= 0 || cell < 0 || cell > 3) throw Error("Fotografía inválida.");
  const sw = r.w * scale,
    sh = r.h * scale;
  const focus = [0.21, 0.53, 0.49, 0.22][cell];
  return {
    x: (cell % 2) * w + (w - sw) / 2,
    y: Math.floor(cell / 2) * h + 6 + (h - 12 - sh) * focus,
    w: sw,
    h: sh,
  };
}
function photo(c: Pen, img: Image, index: number, r: Rect, radius: number) {
  const b = photoCrop(img, index, r);
  c.save();
  rounded(c, r, radius);
  c.clip();
  c.drawImage(img, b.x, b.y, b.w, b.h, r.x, r.y, r.w, r.h);
  c.restore();
}
function masthead(
  c: Pen,
  logo: Image,
  scene: Scene,
  r: Rect,
  overlay: boolean,
) {
  const round = logo.naturalWidth / logo.naturalHeight < 1.6;
  const name = round && scene.corca;
  const plate = {
    x: r.x - 14,
    y: r.y - 11,
    w: name ? 346 : round ? 116 : 300,
    h: 108,
  };
  if (overlay) lift(c, plate, 54);
  const logoBox = {
    x: r.x + (overlay ? 4 : 0),
    y: r.y,
    w: round ? 82 : 258,
    h: 84,
  };
  const fitted = fit(logo, logoBox);
  draw(c, logo, { ...fitted, x: logoBox.x });
  if (name) {
    font(c, 32, 800, true);
    c.fillStyle = ink;
    c.fillText("Grupo Corca", logoBox.x + 98, r.y + 41);
  }
  if (scene.kind === "screen") {
    font(c, 24, 500);
    c.fillStyle = "#4d677e";
    c.textAlign = "right";
    c.fillText(
      "Datos de ejemplo",
      r.x + r.w - (scene.count > 1 ? 168 : 0),
      r.y + 42,
    );
    c.textAlign = "left";
  }
  if (scene.count < 2) return;
  const page = String(scene.index + 1).padStart(2, "0");
  const last = String(scene.count).padStart(2, "0");
  const x = r.x + r.w;
  const y = r.y + 42;
  if (overlay)
    panel(
      c,
      { x: x - 175, y: y - 37, w: 175, h: 74 },
      37,
      "rgba(255,255,255,.96)",
    );
  const edge = x - (overlay ? 24 : 0);
  font(c, 30, 700);
  c.fillStyle = ink;
  c.textAlign = "right";
  c.fillText(last, edge, y);
  c.fillStyle = blue;
  c.fillText(page, edge - 84, y);
  c.beginPath();
  c.moveTo(edge - 54, y - 16);
  c.lineTo(edge - 68, y + 16);
  c.lineWidth = 3;
  c.strokeStyle = "#8cb1c8";
  c.stroke();
  c.textAlign = "left";
}

// Ajustar el ancho de las líneas sin quitar palabras. Equilibrar el último
// renglón para que el titular no termine en una sílaba o una preposición.
function lines(c: Pen, text: string, width: number) {
  const words = text.trim().split(/\s+/u);
  const wrap = (max: number) => {
    const rows: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? line + " " + word : word;
      if (line && c.measureText(next).width > max) {
        rows.push(line);
        line = word;
      } else line = next;
    }
    rows.push(line);
    return rows;
  };
  let rows = wrap(width);
  if (rows.some((s) => c.measureText(s).width > width)) return [];
  if (rows.length > 1 && rows.length < 8) {
    for (let ratio = 0.96; ratio > 0.72; ratio -= 0.04) {
      const trim = wrap(width * ratio);
      if (trim.length !== rows.length) break;
      if (c.measureText(trim.at(-1)!).width > c.measureText(rows.at(-1)!).width)
        rows = trim;
    }
  }
  return rows;
}
type Block = {
  rows: string[];
  size: number;
  leading: number;
  heading: boolean;
};
function textBlock(
  c: Pen,
  text: string,
  size: number,
  w: number,
  heading: boolean,
): Block {
  font(c, size, heading ? 800 : 500, heading);
  return {
    rows: lines(c, text, w),
    size,
    leading: size * (heading ? 1.17 : 1.29),
    heading,
  };
}
function height(block: Block) {
  return block.leading * block.rows.length;
}
function layoutCopy(c: Pen, text: string, scene: Scene, r: Rect, max: number) {
  // Cuando existe una frase introductoria, se distingue del resto del texto.
  // Se evita dividir abreviaciones, importes y enlaces.
  const match =
    scene.chapter !== "cover" && text.length > 80
      ? text.match(/^(.{10,82}?[.!?:])\s+(.+)$/u)
      : null;
  const lead = match ? match[1] : text;
  const detail = match ? match[2] : "";
  for (let size = max; size >= 32; size -= 2) {
    const a = textBlock(c, lead, size, r.w, true);
    const b = detail
      ? textBlock(c, detail, Math.max(32, Math.round(size * 0.67)), r.w, false)
      : undefined;
    const gap = 18;
    const h = height(a) + (b ? gap + height(b) : 0);
    if (!a.rows.length || (b && !b.rows.length) || h > r.h) continue;
    return { a, b, h, gap };
  }
  // En un formato estrecho, la versión de un solo bloque ocupa menos alto.
  const small = textBlock(c, text, 32, r.w, true);
  if (!small.rows.length || height(small) > r.h) throw new RangeError();
  return { a: small, b: undefined, h: height(small), gap: 0 };
}
function print(
  c: Pen,
  b: Block,
  x: number,
  y: number,
  color: string,
  emphasis = false,
) {
  font(c, b.size, b.heading ? 800 : 500, b.heading);
  for (const [i, row] of b.rows.entries()) {
    c.fillStyle = emphasis && i === b.rows.length - 1 && i > 0 ? blue : color;
    c.fillText(row, x, y + (i + 0.47) * b.leading);
  }
}
function copy(c: Pen, scene: Scene, r: Rect, max: number): void {
  const { closing, text } = scene;
  let card: Block | undefined;
  if (closing) {
    for (let size = 38; size >= 30; size -= 2) {
      const b = textBlock(c, closing, size, r.w - 142, true);
      if (b.rows.length && height(b) <= r.h * 0.4) {
        card = b;
        break;
      }
    }
  }
  const cardH = card ? height(card) + 51 : 0;
  const rest = card ? text.slice(0, -closing.length).trim() : text;
  let flow;
  try {
    flow = layoutCopy(c, rest, scene, { ...r, h: r.h - cardH }, max);
  } catch (e) {
    if (card && e instanceof RangeError)
      return copy(c, { ...scene, closing: "" }, r, max);
    throw e;
  }
  const y = r.y + (r.h - flow.h - cardH) / 2;
  print(c, flow.a, r.x, y, ink, scene.chapter === "cover" && !flow.b);
  if (flow.b) print(c, flow.b, r.x, y + height(flow.a) + flow.gap, ink);
  if (card) {
    const bar = { x: r.x, y: y + flow.h + 21, w: r.w, h: cardH - 21 };
    const g = c.createLinearGradient(
      bar.x,
      bar.y,
      bar.x + bar.w,
      bar.y + bar.h,
    );
    g.addColorStop(0, "#2474a1");
    g.addColorStop(1, "#226b94");
    panel(c, bar, 24, g);
    print(c, card, bar.x + 27, bar.y + 15, "#fff");
    const x = bar.x + bar.w - 59,
      cy = bar.y + bar.h / 2;
    c.strokeStyle = "#fff";
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(x - 15, cy + 15);
    c.lineTo(x + 15, cy - 15);
    c.lineTo(x - 12, cy - 15);
    c.moveTo(x + 15, cy - 15);
    c.lineTo(x + 15, cy + 12);
    c.stroke();
  }
}
function sky(c: Pen, scene: Scene) {
  const { width, height } = c.canvas;
  const high = scene.chapter === "inside" && scene.index % 2 === 1;
  const wash = c.createLinearGradient(
    0,
    high ? height : 0,
    width,
    high ? 0 : height,
  );
  wash.addColorStop(0, "#ffffff");
  wash.addColorStop(0.48, "#f6fafe");
  wash.addColorStop(1, "#d8edf9");
  c.fillStyle = wash;
  c.fillRect(0, 0, width, height);
  const x = scene.index % 2 ? 200 : 980,
    y = high ? 320 : height - 90;
  const glow = c.createRadialGradient(x, y, 0, x, y, 820);
  glow.addColorStop(0, "rgba(80,187,223,.38)");
  glow.addColorStop(1, "rgba(48,137,186,0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, width, height);
  c.strokeStyle = "rgba(255,255,255,.66)";
  c.lineWidth = 3;
  for (const radius of [280, 400, 540]) {
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.stroke();
  }
  c.fillStyle = "rgba(36,116,161,.17)";
  c.beginPath();
  const sy = high ? 160 : height - 450;
  for (let x = 15; x < width; x += 32)
    for (let y = sy; y < sy + 390; y += 32) {
      c.moveTo(x + 1.6, y);
      c.arc(x, y, 1.6, 0, Math.PI * 2);
    }
  c.fill();
}
function frameImage(c: Pen, img: Image, canvas: Rect, crop?: Rect) {
  const frame = {
    x: canvas.x - 14,
    y: canvas.y - 14,
    w: canvas.w + 28,
    h: canvas.h + 28,
  };
  lift(c, frame, 27);
  c.save();
  rounded(c, canvas, 15);
  c.clip();
  if (crop)
    c.drawImage(
      img,
      crop.x,
      crop.y,
      crop.w,
      crop.h,
      canvas.x,
      canvas.y,
      canvas.w,
      canvas.h,
    );
  else draw(c, img, canvas);
  c.restore();
  rounded(c, frame, 27);
  c.strokeStyle = "#d4e6ee";
  c.lineWidth = 1.5;
  c.stroke();
}
function screen(c: Pen, img: Image, scene: Scene, area: Rect) {
  const { naturalWidth: width, naturalHeight: height } = img;
  const panoramic = width / height > 6;
  // En lugar de comprimir un tablero en una sola línea, destacar dos pares
  // de columnas completas. Son recortes exclusivos de las capturas del sitio.
  if (
    scene.kind === "screen" &&
    panoramic &&
    /ui-(crm|revision)\.webp$/.test(scene.image)
  ) {
    const cropW = width * (scene.image.endsWith("ui-crm.webp") ? 0.4 : 0.5);
    const gap = 48;
    const scale = Math.min(
      (area.h - gap) / (2 * height),
      (area.w * 0.88) / cropW,
    );
    const w = scale * cropW,
      h = scale * height;
    const y = area.y + (area.h - 2 * h - gap) / 2;
    const shift = Math.min((area.w - w) / 2, area.w * 0.09);
    const left = area.x + (area.w - w) / 2;
    frameImage(
      c,
      img,
      { x: left - shift, y, w, h },
      { x: 0, y: 0, w: cropW, h: height },
    );
    frameImage(
      c,
      img,
      { x: left + shift, y: y + h + gap, w, h },
      { x: width - cropW, y: 0, w: cropW, h: height },
    );
    return;
  }
  if (scene.kind === "screen" && scene.image.endsWith("ui-rentas.webp")) {
    // Evitar que un precio de ejemplo se confunda con una oferta real.
    const crop = { x: 0, y: 0, w: width / 2, h: height };
    frameImage(
      c,
      img,
      fit({ naturalWidth: crop.w, naturalHeight: crop.h }, area),
      crop,
    );
    return;
  }
  frameImage(c, img, fit(img, area));
}
// Las tres composiciones comparten la misma zona segura, el logo y el
// texto íntegro. La elección queda en el brief que también usa la descarga.
function feature(c: Pen, img: Image, logo: Image, scene: Scene, r: Rect) {
  const contrast = scene.composition === "Contraste";
  const { width, height } = c.canvas;
  c.fillStyle = "#f8fbfd";
  c.fillRect(0, 0, width, height);
  const body = { ...r, y: r.y + 126, h: r.h - 126 };
  const top = contrast
    ? scene.chapter === "inside" && scene.index % 2 === 1
    : scene.chapter !== "inside" || scene.index % 2 === 0;
  const side =
    contrast &&
    height !== 1920 &&
    img.naturalWidth / img.naturalHeight < 1.28 &&
    scene.text.length <= 155;
  const gap = 56;
  const imageH = Math.round(
    body.h * (scene.text.length > 140 ? 0.4 : contrast ? 0.48 : 0.51),
  );
  const picture = side
    ? { ...body, w: body.w * 0.42, x: top ? body.x : body.x + body.w * 0.58 }
    : { ...body, h: imageH, y: top ? body.y : body.y + body.h - imageH };
  const field = side
    ? { ...body, w: body.w * 0.51, x: top ? body.x + body.w * 0.49 : body.x }
    : {
        ...body,
        h: body.h - imageH - gap,
        y: top ? body.y + imageH + gap : body.y,
      };
  const accent = scene.accent;
  if (contrast) {
    // Una banda que rebasa el margen de la imagen crea profundidad y
    // conserva suficiente espacio libre alrededor del texto.
    const band = side
      ? {
          x: top ? -130 : picture.x + picture.w * 0.22,
          y: picture.y - 28,
          w: picture.w + 150,
          h: picture.h + 120,
        }
      : {
          x: scene.index % 2 ? -100 : picture.x + 36,
          y: picture.y - 15,
          w: width + 10,
          h: picture.h + 30,
        };
    panel(c, band, 64, accent);
    c.save();
    rounded(c, band, 64);
    c.clip();
    c.strokeStyle = "rgba(255,255,255,.25)";
    c.lineWidth = 2;
    for (let radius = 100; radius < 820; radius += 72) {
      c.beginPath();
      c.arc(
        band.x + band.w * 0.82,
        band.y + band.h * 0.34,
        radius,
        0,
        Math.PI * 2,
      );
      c.stroke();
    }
    c.restore();
  } else {
    panel(
      c,
      {
        x: picture.x - 28,
        y: picture.y - 22,
        w: picture.w + 56,
        h: picture.h + 44,
      },
      48,
      accent + "18",
    );
    panel(c, { x: r.x, y: r.y + 101, w: r.w, h: 2 }, 1, accent + "45");
    panel(
      c,
      {
        x: r.x,
        y: r.y + 98,
        w: scene.count === 1 ? 114 : (r.w * (scene.index + 1)) / scene.count,
        h: 8,
      },
      4,
      accent,
    );
  }
  masthead(c, logo, scene, r, false);
  const area = {
    x: picture.x + 12,
    y: picture.y + 21,
    w: picture.w - 24,
    h: picture.h - 42,
  };
  if (scene.photoIndex !== undefined) {
    lift(c, area, 28);
    photo(c, img, scene.photoIndex, area, 28);
    illustration(c, area.x + 15, area.y + area.h - 63);
  } else screen(c, img, scene, area);
  copy(c, scene, field, side ? 74 : scene.chapter === "cover" ? 98 : 74);
}
function product(c: Pen, img: Image, logo: Image, scene: Scene, r: Rect) {
  sky(c, scene);
  masthead(c, logo, scene, r, false);
  if (scene.planned)
    panel(c, { x: r.x, y: r.y + 104, w: 92, h: 7 }, 3.5, scene.accent);
  const vertical = c.canvas.height === 1920;
  const inside = scene.chapter === "inside";
  const body = { ...r, y: r.y + 130, h: r.h - 130 };
  const narrow = !vertical && img.naturalWidth / img.naturalHeight < 1.18;
  const first = scene.chapter === "end" || (inside && scene.index % 2 === 1);
  const gap = inside ? 48 : 32;
  const mediaH = body.h * (scene.text.length > 150 ? 0.44 : 0.51);
  const area: Rect = narrow
    ? { x: r.x + r.w * 0.57, y: body.y, w: r.w * 0.43, h: body.h }
    : { ...body, y: first ? body.y : body.y + body.h - mediaH, h: mediaH };
  const field: Rect = narrow
    ? { ...body, w: r.w * 0.52 }
    : {
        ...body,
        y: first ? body.y + mediaH + gap : body.y,
        h: body.h - mediaH - gap,
      };
  screen(c, img, scene, area);
  copy(c, scene, field, narrow ? 72 : inside ? 70 : 94);
}
function illustration(c: Pen, x: number, y: number) {
  panel(c, { x, y, w: 220, h: 46 }, 23, "rgba(255,255,255,.96)");
  font(c, 23, 600);
  c.fillStyle = ink;
  c.fillText("Imagen ilustrativa", x + 16, y + 22);
}
function editorial(c: Pen, img: Image, logo: Image, scene: Scene, r: Rect) {
  const { width, height } = c.canvas;
  const { photoIndex } = scene;
  if (photoIndex === undefined) throw Error();
  c.fillStyle = "#f6fafe";
  c.fillRect(0, 0, width, height);
  const full = scene.chapter === "cover" || scene.chapter === "end";
  const h = r.h * (scene.text.length > 150 ? 0.46 : 0.52);
  if (full) {
    const y = r.y + h;
    photo(c, img, photoIndex, { x: 0, y: 0, w: width, h: y + 40 }, 0);
    masthead(c, logo, scene, r, true);
    illustration(c, r.x, y - 76);
    panel(c, { x: 0, y, w: width, h: height - y + 78 }, 58, "#f6fafe");
    panel(
      c,
      { x: r.x, y: y + 36, w: 90, h: 9 },
      5,
      scene.planned ? scene.accent : "#3089ba",
    );
    copy(c, scene, { ...r, y: y + 64, h: r.h - h - 64 }, 96);
  } else {
    masthead(c, logo, scene, r, false);
    const imageH = h - 100;
    const lower = scene.index % 2 === 0;
    const area = { ...r, y: lower ? r.y + r.h - imageH : r.y + 126, h: imageH };
    const field = {
      ...r,
      y: lower ? r.y + 126 : r.y + imageH + 172,
      h: r.h - imageH - 172,
    };
    lift(c, area, 35);
    photo(c, img, photoIndex, area, 35);
    illustration(c, area.x + 18, area.y + area.h - 64);
    copy(c, scene, field, 78);
  }
}

// La vista previa y los JPEG enviados a Buffer pasan por el mismo dibujo.
export function drawScene(c: Pen, img: Image, logo: Image, scene: Scene) {
  const h = c.canvas.height,
    vertical = h === 1920;
  const safe = vertical
    ? { x: 70, y: 224, w: 835, h: h - 580 }
    : { x: 68, y: 54, w: 944, h: h - 122 };
  c.save();
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  try {
    if (scene.composition === "Ventana" || scene.composition === "Contraste")
      feature(c, img, logo, scene, safe);
    else if (scene.kind === "photo") editorial(c, img, logo, scene, safe);
    else product(c, img, logo, scene, safe);
  } finally {
    c.restore();
  }
}
