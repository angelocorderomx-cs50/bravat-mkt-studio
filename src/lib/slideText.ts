import type { Piece } from "./types";

// Excluir las instrucciones de producción del arte descargable.
export function slideTexts(
  piece: Pick<Piece, "format" | "script" | "title">,
): string[] {
  if (piece.format !== "carousel")
    return piece.title.trim() ? [piece.title.trim()] : [];
  const script = piece.script
    .replace(/\*\*|__|`/gu, "")
    .replace(/^\s*#{1,6}\s*/gmu, "")
    .trim();
  const labels = Array.from(
    script.matchAll(
      /(?:^|\s)(?:l[aá]mina|diapositiva|slide)\s*#?\s*(\d+)\s*(?:[.:)·–—\-]|(?=\s*texto\b))/giu,
    ),
  );
  if (!labels.length) return [];
  const pages: string[] = [];
  for (const [i, label] of labels.entries()) {
    if (Number(label[1]) !== i + 1) return [];
    const block = script.slice(
      label.index + label[0].length,
      labels[i + 1]?.index,
    );
    const copy = block
      .split(
        /(?:^|\s)(?:indicaci[oó]n(?:es)? visual(?:es)?|indicaci[oó]n(?:es)? de dise[nñ]o|descripci[oó]n visual|visual|imagen sugerida|dise[nñ]o|nota visual)\s*[:·–—-]/iu,
        1,
      )[0]
      .replace(
        /^\s*(?:texto(?: en (?:pantalla|la l[aá]mina|imagen)| visible)?|copy)\s*[:·–—-]\s*/iu,
        "",
      )
      .replace(/\s+/gu, " ")
      .trim();
    if (!copy) return [];
    pages.push(copy);
  }
  return pages;
}
