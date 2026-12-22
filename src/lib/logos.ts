import type { Brand, Piece } from "./types";

const builtIn: Record<string, string> = {
  bravat: "/assets/bravat-logo.png",
  "grupo-corca": "/assets/grupo-corca-logo.png",
};
export function logoReference(brand: Brand, piece?: Piece): string | undefined {
  if (piece && piece.brand_id !== brand.id) return;
  const record =
    piece && ["approved", "scheduled", "published"].includes(piece.status)
      ? piece
      : brand;
  const fallback = builtIn[brand.slug];
  const path = record.logo_path === undefined ? fallback : record.logo_path;
  if (!path) return;
  if (path === fallback) return path;
  const prefix = "storage://studio-art/" + brand.id + "/logos/";
  if (
    path.startsWith(prefix) &&
    /^[a-f0-9-]{36}\.png$/i.test(path.slice(prefix.length))
  )
    return path;
}
export function logoUrl(brand: Brand, piece?: Piece) {
  const path = logoReference(brand, piece);
  if (!path?.startsWith("storage://")) return path;
  const record =
    piece && ["approved", "scheduled", "published"].includes(piece.status)
      ? piece
      : brand;
  return record.logo_url?.startsWith("https://") ? record.logo_url : undefined;
}
