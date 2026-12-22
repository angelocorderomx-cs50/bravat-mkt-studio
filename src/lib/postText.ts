import type { Channel, Piece } from "./types";

// El mismo texto se copia al portapapeles y se envía al canal.
export function postText(piece: Piece, channel: Channel) {
  const copy = piece.copy_by_channel[channel]?.trim();
  if (!copy) return "";
  const cta = piece.cta.trim();
  const parts = [copy];
  if (
    cta &&
    !copy.toLocaleLowerCase("es-MX").includes(cta.toLocaleLowerCase("es-MX"))
  )
    parts.push(cta);
  const used = new Set(
    parts
      .join(" ")
      .toLowerCase()
      .match(/#[\p{L}\p{N}_]+/gu),
  );
  const tags = piece.hashtags
    .map((s) => s.trim())
    .filter((tag) => {
      const key = tag.toLowerCase();
      if (!tag || used.has(key)) return false;
      used.add(key);
      return true;
    });
  if (tags.length) parts.push(tags.join(" "));
  return parts.join("\n\n");
}
