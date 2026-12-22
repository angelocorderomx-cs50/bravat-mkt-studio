import type { SupabaseClient } from "@supabase/supabase-js";
import type { Piece } from "../types";
import { ApiError } from "./http";

export const artworkPath =
  /^storage:\/\/studio-art\/(?:[\w-]+\/)*[\w-]+\.(?:jpe?g|png|webp|avif)$/i;
const prefix = "storage://studio-art/";

export async function signReferences(db: SupabaseClient, references: string[]) {
  const paths = new Set(
    references
      .filter((url) => url.startsWith(prefix) && artworkPath.test(url))
      .map((url) => url.slice(prefix.length)),
  );
  const signed = new Map<string, string>();
  const queue = [...paths];
  while (queue.length) {
    const { data, error } = await db.storage
      .from("studio-art")
      .createSignedUrls(queue.splice(0, 100), 3600);
    if (error || !data)
      throw new ApiError(
        502,
        "No se pudieron obtener los enlaces de las imágenes privadas.",
      );
    for (const item of data) {
      if (!item.error && item.path && item.signedUrl)
        signed.set(prefix + item.path, item.signedUrl);
    }
  }
  if (signed.size !== paths.size)
    throw new ApiError(
      502,
      "Hay archivos faltantes en el almacenamiento privado.",
    );
  return signed;
}

/** Conservamos las referencias privadas en PostgreSQL. Las firmas solo viven en la respuesta. */
export async function signArtwork(db: SupabaseClient, pieces: Piece[]) {
  const references: string[] = [];
  for (const piece of pieces) {
    references.push(...piece.design_assets.map((asset) => asset.url));
    if (piece.video_thumbnail_url) references.push(piece.video_thumbnail_url);
  }
  const signed = await signReferences(db, references);
  for (const piece of pieces) {
    for (const asset of piece.design_assets)
      asset.url = signed.get(asset.url) ?? asset.url;
    if (piece.video_thumbnail_url) {
      piece.video_thumbnail_url =
        signed.get(piece.video_thumbnail_url) ?? piece.video_thumbnail_url;
    }
  }
}
