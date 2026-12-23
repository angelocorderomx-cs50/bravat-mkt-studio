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
export const compositions = [
  "Editorial",
  "Ventana",
  "Contraste",
  "Manifiesto",
  "Diagonal",
  "Díptico",
  "Foco",
  "Portada",
  "Libre",
] as const;
export type Composition = (typeof compositions)[number];

// El director y el diseñador eligen entre las mismas composiciones que se dibujan.
export const compositionDescriptions: Record<Composition, string> = {
  Libre:
    "Dirección de arte abierta. Decide punto focal, escala, composición y tratamiento de fondo.",
  Editorial: "Lectura de arriba abajo, una explicación y una escena de uso.",
  Ventana:
    "Demostración del producto enmarcada, ideal para explicar cómo se hace algo.",
  Contraste: "Una banda de color separa el problema de la solución visual.",
  Manifiesto:
    "Frase contundente en tipografía gigante con énfasis de color y marca al pie.",
  Diagonal:
    "Imagen a sangre con corte oblicuo para urgencia, cambio o movimiento.",
  Díptico:
    "Dos mitades asimétricas. Compara una frase breve con una imagen de apoyo.",
  Foco: "Detalle ampliado en un círculo, útil para señalar una función o un objeto.",
  Portada:
    "Imagen protagonista al estilo de revista con titular centrado y amplio espacio.",
};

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
export type VisualPlan = {
  x: number;
  y: number;
  escala: number;
  alineacion: "izquierda" | "centro" | "derecha";
  fondo: "claro" | "marca" | "foto";
  detalle: "halo" | "plano" | "lineas" | "ninguno";
};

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
  kind: "screen" | "photo" | "custom" | "concept";
  variation?: number;
  plan?: VisualPlan;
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

// Una pieza lleva su propia variación, independiente de la hora, del canal y
// del orden de la bandeja. Al descargar o reabrir se recupera la misma escena.
function variationNumber(value: string) {
  let n = 5381;
  for (const letter of value)
    n = (Math.imul(n, 33) + letter.charCodeAt(0)) >>> 0;
  return n;
}

// Los primeros motivos por tema son específicos, los siguientes dan una
// segunda lectura válida. Las referencias privadas no forman parte del banco.
const motifs: Record<keyof typeof screens, number[]> = {
  crm: [0, 2],
  finanzas: [5],
  contratos: [1, 0],
  comisiones: [5, 1],
  cotizador: [5, 1],
  inventario: [4, 1],
  revision: [2, 0, 3],
  portal: [2, 4],
  asistente: [3, 0],
  rentas: [1, 4],
};
const operation =
  /\bopera(?:r|ci[oó]n|tiv[oa]|s|mos|n)?\b|centraliz|software inmobiliario|gesti[oó]n integral|sistema (?:operativo|integral|inmobiliario|[uú]nico)|capas de cristal/iu;
const primaryMotifs: [RegExp, number][] = [
  [/laberinto|list[oó]n azul|ruta azul/iu, 3],
  [/monedas?|escalera de dinero/iu, 5],
  [/llave|casa de cristal/iu, 1],
  [/asesora|coordinadora|tableta|tablet|mujer/iu, 2],
  [/tel[eé]fono|celular|papeles|hojas sueltas/iu, 0],
  [/edificio|torre|maqueta de desarrollo/iu, 4],
  [operation, 6],
];
const subjects: [RegExp, number[]][] = [
  [/automatiz|inteligencia artificial|\bia\b|proceso/iu, [3, 0]],
  [/comisi[oó]n|ingresos?|finanzas|costos?|utilidad|gastos?/iu, [5]],
  [/equipo|coordin|colabor/iu, [2, 3]],
  [/caos|whats\s*app|mensajes?|chats?|seguimiento/iu, [0, 2]],
  [/inventario|desarrollo|catálogo/iu, [4, 1]],
  [/entrega|cierre|vender|comprar/iu, [1, 2]],
];
function conceptFor(
  topic: keyof typeof screens,
  text: string,
  variant: number,
  used: number[],
  direction?: string,
) {
  // El motivo concreto que describe el diseñador pesa más que palabras
  // incidentales en el titular. No se interpreta la indicación como una URL.
  if (direction) {
    if (/capas de cristal|sistema operativo/iu.test(direction)) return 6;
    const explicit = primaryMotifs.find(([name]) => name.test(direction));
    if (explicit) return explicit[1];
  }
  if (operation.test(text) && !used.includes(6)) return 6;
  const explicit = primaryMotifs.find(([name]) => name.test(text));
  if (explicit && !used.includes(explicit[1])) return explicit[1];
  const options =
    subjects.find(([name]) => name.test(text))?.[1] ?? motifs[topic];
  const fresh = options.filter((id) => !used.includes(id));
  const choices = fresh.length ? fresh : options;
  return choices[variant % 3 === 0 && choices.length > 1 ? 1 : 0];
}

// El plano de Gemini es un conjunto de valores, nunca HTML, CSS o código.
// Los artes manuales emplean la semilla de la pieza si no se especificó plano.
function visualPlan(raw: unknown, seed: number): VisualPlan {
  if (typeof raw === "string" && raw.length < 1200) {
    try {
      const p = JSON.parse(raw);
      if (
        p &&
        [p.x, p.y, p.escala].every(
          (n) => typeof n === "number" && n >= 0 && n <= 100,
        ) &&
        ["izquierda", "centro", "derecha"].includes(p.alineacion) &&
        ["claro", "marca", "foto"].includes(p.fondo) &&
        ["halo", "plano", "lineas", "ninguno"].includes(p.detalle)
      ) {
        const { x, y, escala, alineacion, fondo, detalle } = p;
        return { x, y, escala, alineacion, fondo, detalle };
      }
    } catch {
      /* Una versión incompleta se sustituye por un plano reproducible. */
    }
  }
  return {
    x: seed % 101,
    y: (seed >>> 7) % 101,
    escala: (seed >>> 14) % 101,
    alineacion: (["izquierda", "centro", "derecha"] as const)[
      (seed >>> 20) % 3
    ],
    fondo: (["claro", "marca", "foto"] as const)[(seed >>> 23) % 3],
    detalle: (["halo", "plano", "lineas", "ninguno"] as const)[
      (seed >>> 26) % 4
    ],
  };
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
  const pictured: number[] = [];
  const value = piece.brief?.["Variación visual"];
  const seed = typeof value === "string" ? value.trim() : "";
  const variation = seed ? variationNumber(seed) : undefined;
  const lines = slideTexts(piece);
  if (!lines.length && source && piece.title.trim())
    lines.push(piece.title.trim());
  const title = piece.brief?.["Titular visual"];
  if (
    seed &&
    lines.length &&
    typeof title === "string" &&
    title.trim() &&
    title.trim().length <= 72
  )
    lines[0] = title.trim();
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
    const variant =
      variation === undefined ? undefined : (variation + 7 * index) >>> 0;
    const topicText = !index && seed ? text + " " + piece.title : text;
    const selection = chooseVisual(
      topics,
      topicText,
      piece.title,
      used,
      variant ?? index,
    );
    // Una demostración siempre abre con la pantalla real. Las otras familias
    // alternan metáforas visuales con capturas de la función correspondiente.
    const illustrationFirst =
      composition !== "Ventana" &&
      !(
        composition === "Contraste" &&
        variation !== undefined &&
        variation % 2 === 0
      );
    const concept =
      !source &&
      !corca &&
      variant !== undefined &&
      (index % 2 === 0) === illustrationFirst
        ? conceptFor(
            keys[selection],
            topicText,
            variant,
            pictured,
            index === 0 ? piece.brief?.["Enfoque visual"] : undefined,
          )
        : undefined;
    if (concept !== undefined) pictured.push(concept);
    used.push(selection);
    return {
      composition,
      accent,
      planned: !!piece.brief?.["Composición"],
      variation: variant,
      plan:
        composition === "Libre"
          ? visualPlan(
              piece.brief?.["Plano visual"],
              variant ?? variationNumber(text),
            )
          : undefined,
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
          : concept !== undefined
            ? "/assets/concepto-" + concept + ".webp"
            : "/assets/ui-" + keys[selection] + ".webp"),
      kind: source
        ? "custom"
        : corca
          ? "photo"
          : concept !== undefined
            ? "concept"
            : "screen",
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
  centerWidth = 0,
  highlight?: string,
) {
  font(c, b.size, b.heading ? 800 : 500, b.heading);
  for (const [i, row] of b.rows.entries()) {
    const last = i === b.rows.length - 1;
    const w = c.measureText(row).width;
    const left =
      centerWidth < 0
        ? x - centerWidth - w
        : centerWidth
          ? x + (centerWidth - w) / 2
          : x;
    const middle = y + (i + 0.47) * b.leading;
    if (highlight && last) {
      // Una pincelada bajo la línea de base conserva el contraste del titular.
      panel(
        c,
        { x: left - 8, y: middle + b.size * 0.16, w: w + 16, h: b.size * 0.26 },
        2,
        highlight + "36",
      );
    }
    c.fillStyle = emphasis && last && i > 0 ? blue : color;
    c.fillText(row, left, middle);
  }
}
type Voice = "plain" | "center" | "marker" | "classic" | "right";
function copy(
  c: Pen,
  scene: Scene,
  r: Rect,
  max: number,
  voice: Voice = "classic",
): void {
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
      return copy(c, { ...scene, closing: "" }, r, max, voice);
    throw e;
  }
  const y = r.y + (r.h - flow.h - cardH) / 2;
  const center = voice === "right" ? -r.w : voice === "center" ? r.w : 0;
  print(
    c,
    flow.a,
    r.x,
    y,
    ink,
    voice === "classic" && scene.chapter === "cover" && !flow.b,
    center,
    voice === "marker" ? scene.accent : undefined,
  );
  if (flow.b)
    print(c, flow.b, r.x, y + height(flow.a) + flow.gap, ink, false, center);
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
  if (
    scene.variation !== undefined &&
    (area.w < 570 ||
      scene.composition === "Foco" ||
      (scene.variation % 3 === 1 && scene.composition !== "Ventana")) &&
    screenDetail(c, img, scene, area)
  )
    return;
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
// Conserva la geometría de los artes previos para que no cambien al descargarlos.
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
  } else
    visual(
      c,
      img,
      scene,
      scene.kind === "concept" && side ? fit(img, area) : area,
      28,
    );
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
  const display = scene.kind === "concept" && narrow ? fit(img, area) : area;
  visual(c, img, scene, display, 32);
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

// Recortes funcionales de las capturas originales. Las coordenadas fraccionales
// conservan columnas y cifras completas. Nunca se aplican a archivos externos.
type Shot = [number, number, number, number];
const details: Partial<Record<keyof typeof screens, Shot[]>> = {
  crm: [
    [0, 0, 0.4, 1],
    [0.6, 0, 0.4, 1],
  ],
  revision: [
    [0, 0, 0.25, 1],
    [0.25, 0, 0.25, 1],
    [0.5, 0, 0.25, 1],
    [0.75, 0, 0.25, 1],
  ],
  finanzas: [
    [0, 0.093, 0.25, 0.38],
    [0.249, 0.093, 0.25, 0.38],
    [0, 0.09, 0.5, 0.39],
  ],
  inventario: [
    [0, 0.32, 0.333, 0.68],
    [0.333, 0.32, 0.334, 0.68],
    [0.667, 0.32, 0.333, 0.68],
  ],
  contratos: [
    [0, 0, 1, 0.77],
    [0, 0, 1, 0.382],
  ],
  portal: [
    [0, 0.265, 0.51, 0.285],
    [0, 0.58, 0.64, 0.42],
  ],
  rentas: [[0, 0, 0.5, 1]],
  cotizador: [
    [0, 0, 1, 0.35],
    [0, 0.35, 1, 0.65],
  ],
};
function screenDetail(c: Pen, img: Image, scene: Scene, area: Rect) {
  const key = scene.image.match(
    /\/ui-([a-z]+)\.webp$/,
  )?.[1] as keyof typeof screens;
  const options = details[key];
  if (!options || scene.kind !== "screen") return false;
  const n = scene.variation ?? scene.index;
  const [x, y, w, h] = options[n % options.length];
  const crop = {
    x: x * img.naturalWidth,
    y: y * img.naturalHeight,
    w: w * img.naturalWidth,
    h: h * img.naturalHeight,
  };
  const size = fit({ naturalWidth: crop.w, naturalHeight: crop.h }, area);
  frameImage(c, img, size, crop);
  return true;
}

const isArtwork = (s: Scene) => s.kind === "photo" || s.kind === "concept";
function visual(c: Pen, img: Image, s: Scene, area: Rect, radius = 0) {
  if (s.photoIndex !== undefined)
    return photo(c, img, s.photoIndex, area, radius);
  if (s.kind !== "concept") return screen(c, img, s, area);
  // Centrar la metáfora incluso al cambiar la relación de aspecto. La pequeña
  // variación del encuadre no debe cortar el elemento principal ni las manos.
  const v = s.variation ?? 0;
  const focus = ((v % 3) - 1) * 0.065;
  const aim = (axis: "x" | "y", fraction: number) =>
    Math.max(
      0,
      Math.min(1, fraction + (s.plan ? (50 - s.plan[axis]) * 0.003 : 0)),
    );
  const scale = Math.min(img.naturalWidth / area.w, img.naturalHeight / area.h);
  const w = Math.min(img.naturalWidth, area.w * scale),
    h = Math.min(img.naturalHeight, area.h * scale);
  const portrait = s.image.endsWith("/concepto-2.webp");
  const coins = s.image.endsWith("/concepto-5.webp");
  const x =
    (img.naturalWidth - w) *
    aim("x", (portrait ? 0.34 : coins ? 0.77 : 0.5) + focus);
  const y =
    (img.naturalHeight - h) *
    aim("y", (portrait ? 0.035 : coins ? 0.43 : 0.5) + 0.5 * focus);
  c.save();
  rounded(c, area, radius);
  c.clip();
  if (s.image.endsWith("/concepto-6.webp") && area.w > area.h * 1.1) {
    // La casa y las tres placas deben permanecer íntegras. Solo se extiende
    // la luz del estudio desde ambos márgenes vacíos de la imagen original.
    const side = (area.w - area.h) / 2;
    for (const [i, stops] of [
      [
        [0, "#dee5ee"],
        [0.32, "#a9c5de"],
        [0.55, "#a3c2de"],
        [0.9, "#b5cee7"],
        [1, "#aecae5"],
      ],
      [
        [0, "#8aafce"],
        [0.4, "#97b9d7"],
        [0.7, "#a9c8e3"],
        [0.85, "#b6d2e9"],
        [0.92, "#8bb1cf"],
        [1, "#82a9ca"],
      ],
    ].entries()) {
      const glow = c.createLinearGradient(0, area.y, 0, area.y + area.h);
      for (const [at, color] of stops)
        glow.addColorStop(Number(at), String(color));
      c.fillStyle = glow;
      c.fillRect(
        i ? area.x + side + area.h - 1 : area.x,
        area.y,
        side + 1,
        area.h,
      );
    }
    draw(c, img, { x: area.x + side, y: area.y, w: area.h, h: area.h });
  } else {
    c.drawImage(img, x, y, w, h, area.x, area.y, area.w, area.h);
  }
  c.restore();
}

function paper(c: Pen, s: Scene, top = false) {
  const { width, height } = c.canvas;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, width, height);
  const glow = c.createRadialGradient(
    width * 0.7,
    top ? 0 : height,
    0,
    width * 0.7,
    top ? 0 : height,
    width * 1.1,
  );
  glow.addColorStop(0, s.accent + "38");
  glow.addColorStop(1, s.accent + "00");
  c.fillStyle = glow;
  c.fillRect(0, 0, width, height);
}
function inset(r: Rect, x: number, y = x): Rect {
  return { x: r.x + x, y: r.y + y, w: r.w - 2 * x, h: r.h - 2 * y };
}

function imageHeight(r: Rect, s: Scene, share: number) {
  // Reservar más altura al texto de una lámina interior extensa.
  return Math.round(
    r.h *
      (share - (s.text.length > 140 ? 0.1 : s.text.length > 85 ? 0.055 : 0)),
  );
}
function note(c: Pen, s: Scene, x: number, y: number) {
  if (s.kind === "photo") illustration(c, x, y);
}

// Cartel tipográfico. El titular abre la lámina, la imagen forma un corte
// panorámico y la firma de la marca cierra la composición.
function manifesto(c: Pen, img: Image, logo: Image, s: Scene, r: Rect) {
  const { width, height } = c.canvas;
  const mediaH = imageHeight(r, s, 0.415);
  const end = r.y + r.h - 128;
  const y = end - mediaH;
  paper(c, s, true);
  const cover = s.chapter === "cover";
  const bleed = (s.variation ?? 0) % 2 === 0;
  const area = { x: bleed ? 0 : r.x, y, w: bleed ? width : r.w, h: mediaH };
  if (isArtwork(s)) {
    visual(c, img, s, area, bleed ? 0 : 32);
    note(c, s, r.x + 20, end - 65);
  } else {
    // Los recortes de software siempre se muestran completos.
    panel(c, { ...area, x: 0, w: width }, 0, s.accent + "25");
    screen(c, img, s, inset({ ...r, y, h: mediaH }, 18, 28));
  }
  const column = { ...r, h: y - r.y - 36 };
  copy(c, s, column, cover ? 156 : 96, "marker");
  panel(c, { x: r.x, y: end + 16, w: r.w, h: 2 }, 1, s.accent + "55");
  masthead(c, logo, s, { ...r, y: end + 42 }, false);
  panel(c, { x: 0, y: height - 10, w: width, h: 10 }, 0, s.accent);
}

// La imagen llega a los bordes y un corte oblicuo deja el texto en un
// plano limpio. Invertir la pendiente cambia la dirección de lectura.
function diagonal(c: Pen, img: Image, logo: Image, s: Scene, r: Rect) {
  const { width } = c.canvas;
  const slope = (s.variation ?? s.index) % 2 ? 1 : -1;
  const y = r.y + imageHeight(r, s, 0.565);
  const angle = Math.round(r.h * 0.07);
  paper(c, s);
  if (isArtwork(s)) {
    visual(c, img, s, { x: 0, y: 0, w: width, h: y + angle + 8 });
    note(c, s, r.x, y - angle - 80);
  } else {
    const g = c.createLinearGradient(0, 0, width, y);
    g.addColorStop(0, "#fff");
    g.addColorStop(1, s.accent + "aa");
    panel(c, { x: 0, y: 0, w: width, h: y + angle + 8 }, 0, g);
    screen(
      c,
      img,
      s,
      inset({ ...r, y: r.y + 120, h: y - angle - r.y - 135 }, 28, 24),
    );
  }
  for (const [offset, color] of [
    [-13, s.accent],
    [0, "#fff"],
  ] as const) {
    c.beginPath();
    c.moveTo(0, y - angle * slope + offset);
    c.lineTo(width, y + angle * slope + offset);
    c.lineTo(width, y + angle + 20);
    c.lineTo(0, y + angle + 20);
    c.fillStyle = color;
    c.fill();
  }
  c.fillStyle = "#fff";
  c.fillRect(0, y + angle + 18, width, c.canvas.height - y - angle);
  masthead(c, logo, s, r, isArtwork(s));
  const top = y + angle + 26;
  copy(
    c,
    s,
    { ...r, y: top, h: r.y + r.h - top },
    s.chapter === "cover" ? 116 : 84,
    "plain",
  );
}

// Dos columnas deliberadamente desiguales. El lado de la imagen alterna
// al deslizar el carrusel. Un texto ancho se resuelve en dos bandas.
function diptych(c: Pen, img: Image, logo: Image, s: Scene, r: Rect) {
  const { width, height } = c.canvas;
  const left = (s.variation ?? s.index) % 2 === 1;
  const tall = height === 1920;
  const split = Math.round(r.w * (tall ? 0.61 : 0.505));
  const edge = left ? r.x + r.w - split : r.x + split;
  const gutter = tall ? 30 : 42;
  const area = {
    x: left ? 0 : edge + gutter,
    y: 0,
    w: left ? edge - gutter : width - edge - gutter,
    h: height,
  };
  const field = { x: left ? edge : r.x, y: r.y + 135, w: split, h: r.h - 158 };
  let canSplit = true;
  try {
    layoutCopy(c, s.text, s, field, 76);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    canSplit = false;
  }
  if (!canSplit || (tall && isArtwork(s))) {
    // 9:16 no admite una fotografía de medio ancho y altura completa sin
    // perder el sujeto. Conserva la asimetría y cambia el eje.
    paper(c, s, true);
    const photoH = imageHeight(r, s, 0.49),
      y = r.y + 123;
    const picture = { x: left ? 0 : 112, y, w: width - 112, h: photoH };
    if (isArtwork(s)) {
      visual(c, img, s, picture, 0);
      note(c, s, left ? r.x : picture.x + 24, y + photoH - 68);
    } else screen(c, img, s, inset({ ...r, y, h: photoH }, 18, 24));
    panel(c, { x: left ? width - 88 : 0, y, w: 88, h: photoH }, 0, s.accent);
    masthead(c, logo, s, r, false);
    const top = y + photoH + 30;
    copy(c, s, { ...r, y: top, h: r.y + r.h - top }, 104, "plain");
    return;
  }
  paper(c, s, true);
  if (isArtwork(s)) {
    const object =
      s.kind === "concept" &&
      !s.image.endsWith("concepto-2.webp") &&
      !s.image.endsWith("concepto-3.webp");
    if (object) {
      const g = c.createLinearGradient(area.x, 0, area.x + area.w, height);
      g.addColorStop(0, s.accent + "d8");
      g.addColorStop(1, s.accent + "36");
      panel(c, area, 0, g);
      const square = fit(img, area);
      visual(c, img, s, square);
    } else visual(c, img, s, area);
    note(c, s, left ? r.x : area.x + 20, r.y + r.h - 48);
  } else {
    panel(c, area, 0, s.accent + "37");
    const mid = area.x + area.w / 2;
    for (const radius of [220, 270, 320, 370]) {
      c.save();
      rounded(c, area, 0);
      c.clip();
      c.beginPath();
      c.arc(mid, height / 2, radius, 0, Math.PI * 2);
      c.strokeStyle = "#ffffffbd";
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    }
    const visualArea = inset(area, 32, 64);
    if (tall && !left) visualArea.w -= 110;
    screen(c, img, s, visualArea);
  }
  panel(
    c,
    { x: left ? area.w : area.x - 9, y: 0, w: 9, h: height },
    0,
    s.accent,
  );
  masthead(c, logo, s, r, isArtwork(s));
  copy(c, s, field, s.chapter === "cover" ? 88 : 66, "plain");
}

// Lente de producto sobre fondo de luz. Un detalle se aísla en el círculo
// mientras el texto conserva el ancho disponible de la red.
function spotlight(c: Pen, img: Image, logo: Image, s: Scene, r: Rect) {
  const { width, height } = c.canvas;
  const top = r.y + 124;
  const size = Math.min(
    imageHeight(r, s, s.text.length <= 44 ? 0.56 : 0.51),
    r.w * 0.88,
  );
  const direction =
    s.chapter === "cover" ? 0 : (s.variation ?? 0) % 2 === 0 ? 1 : -1;
  const cx = r.x + r.w / 2 + direction * Math.min(85, (r.w - size) / 2);
  const cy = top + size / 2;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, width, height);
  const halo = c.createRadialGradient(cx, cy, size * 0.2, cx, cy, size * 0.98);
  halo.addColorStop(0, s.accent + "80");
  halo.addColorStop(0.55, s.accent + "25");
  halo.addColorStop(1, s.accent + "00");
  c.fillStyle = halo;
  c.fillRect(0, 0, width, height);
  for (const factor of [0.52, 0.58, 0.69]) {
    c.beginPath();
    c.arc(cx, cy, size * factor, 0, Math.PI * 2);
    c.lineWidth = factor === 0.52 ? 5 : 2;
    c.strokeStyle = factor === 0.52 ? s.accent + "b0" : "#ffffffeb";
    c.stroke();
  }
  const area = { x: cx - size / 2, y: top, w: size, h: size };
  if (isArtwork(s)) {
    visual(c, img, s, area, size / 2);
    note(c, s, cx - 110, top + size - 50);
  } else {
    panel(c, area, size / 2, s.accent + "44");
    screen(c, img, s, inset({ ...r, y: top, h: size }, 38, 38));
  }
  masthead(c, logo, s, r, false);
  const y = top + size + 32;
  copy(
    c,
    s,
    { ...r, y, h: r.y + r.h - y },
    s.chapter === "cover" ? 104 : 80,
    "center",
  );
}

// Portada de revista. La imagen pasa gradualmente a papel blanco para
// conservar contraste incluso si la fotografía original tiene zonas oscuras.
function cover(c: Pen, img: Image, logo: Image, s: Scene, r: Rect) {
  const { width, height } = c.canvas;
  const y = r.y + imageHeight(r, s, 0.605);
  const fade = Math.min(216, Math.round(y * 0.32));
  paper(c, s);
  if (isArtwork(s)) {
    visual(c, img, s, { x: 0, y: 0, w: width, h: y + 16 });
    note(c, s, r.x, y - fade - 52);
  } else {
    const g = c.createLinearGradient(0, 0, width, y);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(1, s.accent + "70");
    panel(c, { x: 0, y: 0, w: width, h: y + 16 }, 0, g);
  }
  const wash = c.createLinearGradient(0, y - fade, 0, y + 16);
  wash.addColorStop(0, "#ffffff00");
  wash.addColorStop(1, "#ffffff");
  panel(c, { x: 0, y: y - fade, w: width, h: fade + 16 }, 0, wash);
  c.fillStyle = "#fff";
  c.fillRect(0, y + 15, width, height - y);
  if (!isArtwork(s))
    screen(c, img, s, inset({ ...r, y: r.y + 112, h: y - r.y - 129 }, 16, 18));
  masthead(c, logo, s, r, isArtwork(s));
  copy(
    c,
    s,
    { ...r, y: y + 19, h: r.y + r.h - y - 19 },
    s.chapter === "cover" ? 114 : 82,
    "center",
  );
  const line = Math.min(116, r.w / 7);
  panel(
    c,
    { x: r.x + (r.w - line) / 2, y: r.y + r.h + 22, w: line, h: 7 },
    3.5,
    s.accent,
  );
}

// Resuelve espacio negativo para un titular a partir del foco pedido.
// No hay una plantilla de coordenadas. Se buscan las posiciones que conserven
// mejor el tamaño de la imagen y un cuerpo de texto cómodo en este canal.
function findSpace(c: Pen, s: Scene, stage: Rect, p: VisualPlan) {
  const x = stage.x + (stage.w * p.x) / 100,
    y = stage.y + (stage.h * p.y) / 100;
  const goal = Math.min(stage.w, stage.h) * (0.405 + (0.48 * p.escala) / 100);
  const ratio = s.kind === "screen" ? 1.32 : 1;
  const min = 320,
    gap = 46;
  let best: { media: Rect; field: Rect; score: number } | undefined;
  for (const horizontal of [true, false]) {
    // Evitar que el recorte de una columna vertical oculte la cara,
    // la casa o el objeto completo de un fondo fotográfico.
    if (
      !horizontal &&
      p.fondo === "foto" &&
      isArtwork(s) &&
      (stage.h > stage.w * 1.1 || /concepto-(1|4|5|6)\.webp$/.test(s.image))
    )
      continue;
    const span = horizontal ? stage.h : stage.w;
    const objective = Math.min(span * 0.68, horizontal ? goal : goal * ratio);
    for (const before of [true, false]) {
      const anchor = horizontal ? y - stage.y : x - stage.x;
      const max = span - (horizontal ? 222 : 396) - gap;
      const depth = Math.min(
        max,
        Math.max(
          objective,
          before ? anchor + goal * 0.35 : span - anchor + goal * 0.35,
        ),
      );
      if (depth < min) continue;
      const offset = before ? 0 : span - depth;
      const start = before ? depth + gap : 0;
      const remainder = span - depth - gap;
      const field = horizontal
        ? { ...stage, y: stage.y + start, h: remainder }
        : { ...stage, x: stage.x + start, w: remainder };
      const w = horizontal
        ? Math.min(stage.w, goal * ratio, depth * 1.45)
        : depth;
      const h = horizontal
        ? Math.min(depth, goal)
        : Math.min(stage.h, goal, w * 1.36);
      const left = stage.x + (horizontal ? 0 : offset);
      const top = stage.y + (horizontal ? offset : 0);
      const mx = Math.max(
        left,
        Math.min(x - w / 2, left + (horizontal ? stage.w : depth) - w),
      );
      const my = Math.max(
        top,
        Math.min(y - h / 2, top + (horizontal ? depth : stage.h) - h),
      );
      const media = { x: mx, y: my, w, h };
      let size;
      try {
        size = layoutCopy(c, s.text, s, field, 112).a.size;
      } catch (error) {
        if (error instanceof RangeError) continue;
        throw error;
      }
      const distance = Math.hypot(mx + w / 2 - x, my + h / 2 - y);
      const score =
        distance +
        0.35 * Math.abs(Math.min(w, h) - goal) +
        3.5 * Math.max(0, 80 - size);
      if (!best || score < best.score) best = { media, field, score };
    }
  }
  if (best) return best;
  // Texto excepcionalmente largo. Se cede altura al titular antes de recortar palabras.
  const h = Math.min(306, stage.h * 0.36);
  return {
    media: { ...stage, h },
    field: { ...stage, y: stage.y + h + gap, h: stage.h - h - gap },
  };
}
function free(c: Pen, img: Image, logo: Image, s: Scene, r: Rect) {
  const p =
    s.plan ?? visualPlan(undefined, s.variation ?? variationNumber(s.text));
  const { width, height } = c.canvas;
  const stage = { ...r, y: r.y + 125, h: r.h - 125 };
  const { media, field } = findSpace(c, s, stage, p);
  const x = media.x + media.w / 2,
    y = media.y + media.h / 2;
  const size = Math.min(media.w, media.h);
  const full = p.fondo === "foto" && isArtwork(s);
  c.fillStyle = "#fff";
  c.fillRect(0, 0, width, height);
  if (full) {
    // Con fondo fotográfico el gesto visual está en la imagen de borde a
    // borde. Solo las zonas del titular y de la firma llevan una reserva.
    const side = field.h === stage.h;
    const a = side
      ? {
          x: media.x < field.x ? 0 : field.x + field.w,
          y: 0,
          w: media.x < field.x ? field.x : width - field.x - field.w,
          h: height,
        }
      : {
          x: 0,
          y: media.y < field.y ? 0 : field.y + field.h,
          w: width,
          h: media.y < field.y ? field.y : height - field.y - field.h,
        };
    visual(c, img, s, a);
    const tint = c.createLinearGradient(
      side ? field.x : 0,
      side ? 0 : field.y,
      side ? field.x + field.w : 0,
      side ? 0 : field.y + field.h,
    );
    tint.addColorStop(0, "#f8fbfd");
    tint.addColorStop(1, s.accent + "17");
    panel(
      c,
      {
        x: side ? field.x - 36 : 0,
        y: side ? 0 : field.y - 24,
        w: side ? field.w + 72 : width,
        h: side ? height : field.h + 48,
      },
      26,
      tint,
    );
  } else if (p.fondo === "marca" || p.fondo === "foto") {
    const tint = c.createLinearGradient(0, 0, width, height);
    tint.addColorStop(0, s.accent + "38");
    tint.addColorStop(0.55, "#f6fafe");
    tint.addColorStop(1, s.accent + "24");
    panel(c, { x: 0, y: 0, w: width, h: height }, 0, tint);
  }
  if (p.detalle === "halo") {
    const light = c.createRadialGradient(x, y, 0, x, y, size * 0.91);
    light.addColorStop(0, s.accent + "88");
    light.addColorStop(1, s.accent + "00");
    c.fillStyle = light;
    c.fillRect(0, 0, width, height);
  } else if (p.detalle === "plano") {
    const plate = full
      ? { x: field.x, y: field.y - 19, w: Math.min(152, field.w / 2), h: 9 }
      : inset(media, -16);
    panel(c, plate, full ? 4 : 32, s.accent);
  } else if (p.detalle === "lineas") {
    c.save();
    rounded(c, inset(media, -22), 22);
    c.clip();
    c.lineWidth = 2;
    c.strokeStyle = full ? "#ffffff88" : s.accent + "60";
    for (let i = -media.w; i < media.w + media.h; i += 18) {
      c.beginPath();
      c.moveTo(media.x + i, media.y - 28);
      c.lineTo(media.x + i - media.h - 56, media.y + media.h + 28);
      c.stroke();
    }
    c.restore();
  }
  if (!full) {
    const radius =
      p.detalle === "halo"
        ? size * 0.5
        : p.detalle === "plano"
          ? 22
          : Math.min(56, size * 0.105);
    visual(c, img, s, media, radius);
  }
  note(c, s, x - 110, media.y + media.h - 54);
  masthead(c, logo, s, r, full);
  copy(
    c,
    s,
    field,
    112,
    p.alineacion === "centro"
      ? "center"
      : p.alineacion === "derecha"
        ? "right"
        : "plain",
  );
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
    if (scene.composition === "Libre") free(c, img, logo, scene, safe);
    else if (scene.composition === "Manifiesto")
      manifesto(c, img, logo, scene, safe);
    else if (scene.composition === "Diagonal")
      diagonal(c, img, logo, scene, safe);
    else if (scene.composition === "Díptico")
      diptych(c, img, logo, scene, safe);
    else if (scene.composition === "Foco") spotlight(c, img, logo, scene, safe);
    else if (scene.composition === "Portada") cover(c, img, logo, scene, safe);
    else if (
      scene.composition === "Ventana" ||
      scene.composition === "Contraste"
    )
      feature(c, img, logo, scene, safe);
    else if (scene.kind === "photo") editorial(c, img, logo, scene, safe);
    else product(c, img, logo, scene, safe);
  } finally {
    c.restore();
  }
}
