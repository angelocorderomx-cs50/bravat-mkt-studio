import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import type { User } from "../types";
import { ApiError } from "./http";
import { serviceDatabase } from "./session";

const maxBytes = 2 * 1024 * 1024;
const maxPixels = 20_000_000;
const tooLarge = () => new ApiError(413, "El logo debe pesar hasta 2 MB.");
const invalid = () =>
  new ApiError(400, "Elige una imagen PNG, JPG o WebP válida y sin animación.");

async function readLogo(request: Request) {
  if (Number(request.headers.get("content-length")) > maxBytes)
    throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw invalid();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw invalid();
  return Buffer.concat(chunks, size);
}

// Algunos lectores decodifican solo la primera imagen de un PNG animado.
function isStillImage(bytes: Buffer, mime: string) {
  if (mime === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216;
  if (mime === "image/webp")
    return (
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP" &&
      !(bytes.toString("ascii", 12, 16) === "VP8X" && bytes[20] & 2)
    );
  if (bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a") return false;
  for (let pos = 8; pos + 12 <= bytes.length;) {
    const kind = bytes.toString("ascii", pos + 4, pos + 8);
    pos += bytes.readUInt32BE(pos) + 12;
    if (kind === "acTL") return false;
    if (kind === "IEND") return pos === bytes.length;
  }
  return false;
}

async function normalizeLogo(bytes: Buffer, mime: string) {
  if (!isStillImage(bytes, mime)) throw invalid();
  try {
    const image = sharp(bytes, {
      limitInputPixels: maxPixels,
      failOn: "warning",
    });
    const metadata = await image.metadata();
    if (mime !== "image/" + metadata.format || (metadata.pages ?? 1) !== 1)
      throw invalid();
    // Quita metadatos y cualquier dato añadido. Se conserva la proporción y el alfa.
    const png = await image
      .autoOrient()
      .resize(1400, 700, { fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb")
      .png()
      .toBuffer();
    const pixels = await sharp(png)
      .flatten({ background: "#fff" })
      .raw()
      .toBuffer();
    if (!pixels.some((channel) => channel < 235))
      throw new ApiError(
        400,
        "El logo no se distingue sobre blanco. Usa una versión a color u oscura.",
      );
    return png;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw invalid();
  }
}

export async function uploadLogo(
  request: Request,
  role: User["role"],
  id: string,
) {
  if (role !== "admin")
    throw new ApiError(403, "Solo administración puede cambiar los logos.");
  if (!z.uuid().safeParse(id).success)
    throw new ApiError(400, "Elige la marca del logo.");
  const mime = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (!mime || !["image/png", "image/jpeg", "image/webp"].includes(mime))
    throw new ApiError(415, "Usa un archivo PNG, JPG o WebP.");
  const db = serviceDatabase();
  const { data: brand, error } = await db
    .from("brands")
    .select("id,updated_at")
    .eq("id", id)
    .eq("active", true)
    .maybeSingle();
  if (error) throw new ApiError(503, "No se pudo verificar la marca.");
  if (!brand) throw new ApiError(404, "La marca no está disponible.");
  const png = await normalizeLogo(await readLogo(request), mime);
  const path = brand.id + "/logos/" + randomUUID() + ".png";
  const bucket = db.storage.from("studio-art");
  const uploaded = await bucket.upload(path, png, {
    contentType: "image/png",
    upsert: false,
  });
  if (uploaded.error) throw new ApiError(502, "No se pudo subir el logo.");
  const result = await db
    .from("brands")
    .update({ logo_path: "storage://studio-art/" + path })
    .eq("id", brand.id)
    .eq("active", true)
    .eq("updated_at", brand.updated_at)
    .select("id")
    .maybeSingle();
  if (result.error)
    throw new ApiError(503, "No se pudo confirmar el cambio de logo.");
  if (!result.data) {
    // Solo retiramos el archivo recién subido si se confirmó que perdió la carrera.
    // Los logos históricos siguen disponibles para las piezas ya aprobadas.
    await bucket.remove([path]).catch(() => undefined);
    throw new ApiError(
      409,
      "La marca cambió. Actualiza la página e intenta de nuevo.",
    );
  }
  return { ok: true };
}
