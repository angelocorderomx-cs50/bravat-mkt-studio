import { compositions, type Composition } from "./artDirection";
import type { Piece } from "./types";

type History = Partial<
  Pick<Piece, "id" | "brief" | "title" | "hooks_ab" | "format" | "status">
>;

// Son disparadores, no guiones obligatorios. La elección editorial final pertenece al agente.
const sparks = [
  "Empieza por una consecuencia inesperada y encuentra el instante en que se pudo evitar.",
  "Explora una metáfora visual tangible. ¿Qué objeto cotidiano podría explicar la idea sin texto?",
  "Cuenta la escena desde el punto de vista de quien normalmente no tiene voz en ella.",
  "Usa humor de observación. Busca un detalle que el equipo reconocería en el chat del viernes.",
  "Convierte una decisión en un pequeño dilema con dos respuestas razonables.",
  "Haz visible algo invisible con una demostración de producto o un contraste de escala.",
  "Explora una historia en tiempo real con un cambio de rumbo en el último momento.",
  "Parte de un detalle sensorial u objeto de trabajo y revela cómo cambia el resultado.",
  "Desmonta una creencia habitual con un contraejemplo verificable, sin inventar estadísticas.",
  "Invita al lector a detectar un error o una pista antes de revelar la explicación.",
  "Explora una pieza de alta tecnología con textura, luz realista y una frase que deje espacio a la imagen.",
  "Imagina la portada de una revista de cultura, con un hallazgo preciso y una imagen memorable.",
];
export const isComposition = (value?: string): value is Composition =>
  compositions.some((x) => x === value);
export function currentStyle(piece: History) {
  const style = piece.brief?.["Composición"];
  return isComposition(style) ? style : "Editorial";
}
export function pastStyles(piece?: History): Composition[] {
  if (!piece || piece.status === "idea") return [];
  return [
    ...new Set([
      currentStyle(piece),
      ...(piece.brief?.["Diseños previos"] ?? "")
        .split("|")
        .filter(isComposition),
    ]),
  ].slice(0, 5);
}
export function creativePlan(
  records: History[],
  piece: History | undefined,
  seed: string,
) {
  const previous = records.filter(
    (p) => p.status !== "idea" && (!piece?.id || p.id !== piece.id),
  );
  const history = [
    ...new Set([
      ...pastStyles(piece).slice(0, 2),
      ...previous.slice(0, 4).map(currentStyle),
      ...pastStyles(piece).slice(2),
    ]),
  ].slice(0, Math.min(compositions.length - 2, 5));
  const used = new Set(
    [piece, ...previous.slice(0, 7)].map((p) => p?.brief?.["Enfoque creativo"]),
  );
  const options = sparks.filter((s) => !used.has(s));
  const pool = options.length ? options : sparks;
  const offset = Array.from(seed).reduce(
    (a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0,
    3,
  );
  const direction = pool[offset % pool.length];
  const avoid = previous
    .slice(0, 6)
    .flatMap((row) =>
      [row.title, row.brief?.["Titular visual"], row.hooks_ab?.a].filter(
        (x): x is string => !!x,
      ),
    )
    .slice(0, 12);
  // Ofrecer todas las rutas distintas, empezando por la menos usada en la ventana de trabajo.
  const styles = previous.map(currentStyle);
  const picks = compositions.filter((c) => !history.includes(c));
  const ranked = picks
    .slice(offset % picks.length)
    .concat(picks.slice(0, offset % picks.length))
    .sort(
      (a, b) =>
        styles.filter((s) => s === a).length -
        styles.filter((s) => s === b).length,
    );
  return { history, options: { direction, avoid, compositions: ranked } };
}

export function proposalStyles(
  current: History,
  recent: History[] = [],
): Composition[] {
  const old = pastStyles(current);
  const preferred = creativePlan(recent, current, current.id ?? "vista").options
    .compositions;
  const used = recent.slice(0, 4).map(currentStyle);
  return [...new Set([...preferred, ...compositions])]
    .filter((mode) => mode !== currentStyle(current))
    .sort(
      (a, b) =>
        Number(old.includes(a) || used.includes(a)) -
        Number(old.includes(b) || used.includes(b)),
    );
}
export function chooseBrief(
  piece: History,
  composition: Composition,
  variation: string,
  headline: string,
) {
  return {
    Composición: composition,
    "Variación visual": variation,
    "Diseños previos": pastStyles(piece).join("|"),
    "Titular visual": headline.trim(),
    "Plano visual": "",
    "Enfoque visual": "Selección del equipo · " + composition,
    "Adaptación de marca":
      "Composición elegida en la vista previa de la marca.",
  };
}
