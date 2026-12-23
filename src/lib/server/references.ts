import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { z } from "zod";
import type { User } from "../types";
import { referenceLink } from "../behance";
import { ApiError, readBody } from "./http";
import { serviceDatabase } from "./session";

export type VisualReference = {
  note: string;
  mimeType: "image/jpeg";
  data: string;
  accent?: string;
};

const table = "visual_references";
const bucket = "studio-art";
const countPerPage = 3;
const fileLimit = 4 * 1024 * 1024;
const noteText = z
  .string()
  .trim()
  .max(240)
  .refine((s) => !s.includes("\0"));
const uuid = z.uuid();
const action = z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("link"),url:z.string().trim().max(2048),note:noteText.default("")}),
  z.strictObject({ action: z.literal("remove"), id: uuid }),
  z.strictObject({ action: z.literal("promote"), id: uuid }),
  z.strictObject({
    action: z.literal("edit"),
    id: uuid,
    note: noteText,
    updated_at: z.iso.datetime({ offset: true }),
  }),
]);
type Reference = {
  project_url?:string|null;
  id: string;
  brand_id: string;
  note: string;
  updated_at: string;
};
// La ruta es derivada, jamás elegida por el cliente. Su carpeta tampoco
// coincide con el patrón de archivos publicables de Studio.
const key = (brand: string, id: string) =>
  "design.refs/" + brand + "/" + id + ".jpg";
const invalid = () =>
  new ApiError(400, "Elige una imagen fija en PNG, JPG o WebP.");
const tooLarge = () => new ApiError(413, "Elige una imagen de hasta 4 MB.");
const changed = () =>
  new ApiError(409, "La referencia cambió. Actualiza la galería.");

async function brandAccess(brand: string, role: User["role"]) {
  if (role !== "admin" && role !== "supervisor")
    throw new ApiError(403, "Acceso restringido.");
  if (!uuid.safeParse(brand).success)
    throw new ApiError(400, "Elige una marca.");
  const db = serviceDatabase();
  const { data, error } = await db
    .from("brands")
    .select("id")
    .eq("id", brand)
    .eq("active", true)
    .maybeSingle();
  if (error) throw new ApiError(503, "No se pudo verificar la marca.");
  if (!data || data.id !== brand)
    throw new ApiError(404, "La marca no está disponible.");
  return db;
}

function recent(db: SupabaseClient, brand: string) {
  return db
    .from(table)
    .select("id,brand_id,note,updated_at,project_url", { count: "exact" })
    .eq("brand_id", brand)
    .order("updated_at", { ascending: false })
    .order("id");
}

function owned(rows: Reference[], brand: string) {
  return rows
    .filter(
      (row) =>
        row.brand_id === brand &&
        uuid.safeParse(row.id).success &&
        typeof row.note === "string",
    )
    ;
}

export async function referenceGallery(
  brand: string,
  role: User["role"],
  page: string | null,
) {
  const index = z.coerce
    .number()
    .int()
    .min(0)
    .max(10000)
    .safeParse(page ?? 0);
  if (!index.success) throw new ApiError(400, "Página no válida.");
  const db = await brandAccess(brand, role);
  const start = index.data * countPerPage;
  const { data, error, count } = await recent(db, brand).range(
    start,
    start + countPerPage - 1,
  );
  if (error || !data)
    throw new ApiError(503, "No se pudieron cargar las referencias.");
  const rows = owned(data, brand).slice(0,countPerPage);
  const images=rows.filter(r=>!r.project_url);
  const urls = new Map<string, string>();
  if (images.length) {
    const signed = await db.storage.from(bucket).createSignedUrls(
      images.map((r) => key(brand, r.id)),
      1800,
    );
    if (signed.error)
      throw new ApiError(502, "No se pudieron abrir las imágenes.");
    for (const item of signed.data ?? [])
      if (item.path && item.signedUrl && !item.error)
        urls.set(item.path, item.signedUrl);
  }
  return {
    total: count ?? rows.length,
    items: rows.map(({ id, note, updated_at,project_url }) => ({
      ...(project_url
        ? referenceLink(project_url) ?? { kind: "web", url: null }
        : { kind: "image" }),
      id,
      note,
      updated_at,
      src: urls.get(key(brand, id)) ?? null,
    })),
  };
}

// Comprobar la firma antes de invocar el decodificador evita procesar SVG,
// incluso si el archivo trae otra extensión o un encabezado MIME falso.
function stillImage(bytes: Buffer, mime: string) {
  if (mime === "image/jpeg")
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === "image/webp")
    return (
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP" &&
      !(bytes.toString("ascii", 12, 16) === "VP8X" && bytes[20] & 2)
    );
  if (
    mime !== "image/png" ||
    bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a"
  )
    return false;
  for (let pos = 8; pos + 12 <= bytes.length;) {
    const kind = bytes.toString("ascii", pos + 4, pos + 8);
    if (kind === "acTL") return false;
    pos += bytes.readUInt32BE(pos) + 12;
    if (kind === "IEND") return pos === bytes.length;
  }
  return false;
}

async function normalize(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new ApiError(415, "Usa PNG, JPG o WebP.");
  if (file.size > fileLimit) throw tooLarge();
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!stillImage(bytes, file.type)) throw invalid();
  try {
    const source = sharp(bytes, {
      limitInputPixels: 24_000_000,
      failOn: "warning",
    });
    const info = await source.metadata();
    if (file.type !== "image/" + info.format || (info.pages ?? 1) !== 1)
      throw invalid();
    return await source
      .autoOrient()
      .resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb")
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    throw invalid();
  }
}

async function uploadData(request: Request) {
  // Limitar el flujo antes de procesar multipart, incluso sin Content-Length.
  const limit = fileLimit + 16 * 1024;
  if (Number(request.headers.get("content-length")) > limit) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw invalid();
  let length = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const form = await new Response(Buffer.concat(chunks, length), {
    headers: { "Content-Type": request.headers.get("content-type") ?? "" },
  })
    .formData()
    .catch(() => {
      throw invalid();
    });
  const image = form.get("image");
  if (!image || typeof image === "string" || form.getAll("image").length !== 1)
    throw invalid();
  const note = noteText.safeParse(form.get("note") ?? "");
  if (!note.success)
    throw new ApiError(400, "Escribe una nota de hasta 240 caracteres.");
  return { note: note.data, bytes: await normalize(image) };
}

export async function changeReference(
  request: Request,
  brand: string,
  role: User["role"],
) {
  const db = await brandAccess(brand, role);
  const storage = db.storage.from(bucket);
  if (
    request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("multipart/form-data;")
  ) {
    const { bytes, note } = await uploadData(request);
    const id = randomUUID();
    const path = key(brand, id);
    const file = await storage.upload(path, bytes, {
      contentType: "image/jpeg",
      upsert: false,
      cacheControl: "0",
    });
    if (file.error) throw new ApiError(502, "No se pudo subir la imagen.");
    const { error } = await db.from(table).insert({
      id,
      brand_id: brand,
      note,
      fingerprint: createHash("sha256").update(bytes).digest("hex"),
    });
    if (error) {
      // SQL rechazó la inserción. Si se perdió la respuesta, no eliminar a ciegas.
      if (/^[0-9A-Z]{5}$/.test(error.code))
        await storage.remove([path]).catch(() => undefined);
      if (error.code === "23505")
        throw new ApiError(
          409,
          "Esta imagen ya está en las referencias de la marca.",
        );
      throw new ApiError(
        503,
        "No se pudo confirmar la referencia. Actualiza la galería.",
      );
    }
  } else {
    const input = await readBody(request, action, 4096);
    if (input.action === "link") {
      const link = referenceLink(input.url);
      if (!link)
        throw new ApiError(400, "Pega un enlace HTTPS público o un proyecto de Behance.");
      // Un proyecto conserva su ID aunque cambie el título. En otras páginas,
      // tanto la ruta completa como la consulta pueden identificar el contenido.
      const unique = link.kind === "behance"
        ? link.url.split("/").slice(0, 5).join("/")
        : link.url;
      const { error } = await db.from(table).insert({
        id: randomUUID(),
        brand_id: brand,
        project_url: link.url,
        note: input.note,
        fingerprint: createHash("sha256").update(unique).digest("hex"),
      });
      if (error?.code === "23505")
        throw new ApiError(409, "Este enlace ya está en las referencias de la marca.");
      if (error) throw new ApiError(503, "No se pudo guardar el enlace.");
    } else if (input.action === "remove") {
      const { data, error } = await db
        .from(table)
        .select("id,project_url")
        .eq("brand_id", brand)
        .eq("id", input.id)
        .maybeSingle();
      if (error) throw new ApiError(503, "No se pudo verificar la referencia.");
      if (!data) throw changed();
      // Si Storage falla, la fila sigue disponible para volver a intentarlo.
      const removed = data.project_url?{error:null}:await storage.remove([key(brand, input.id)]);
      if (removed.error)
        throw new ApiError(
          502,
          "No se pudo retirar la imagen. Intenta de nuevo.",
        );
      const result = await db
        .from(table)
        .delete()
        .eq("brand_id", brand)
        .eq("id", input.id);
      if (result.error)
        throw new ApiError(503, "Vuelve a quitar la referencia para terminar.");
    } else {
      const patch =
        input.action === "edit"
          ? { note: input.note }
          : { updated_at: new Date().toISOString() };
      const update = db
        .from(table)
        .update(patch)
        .eq("brand_id", brand)
        .eq("id", input.id);
      if (input.action === "edit") update.eq("updated_at", input.updated_at);
      const { data, error } = await update.select("id").maybeSingle();
      if (error) throw new ApiError(503, "No se pudo guardar el cambio.");
      if (!data) throw changed();
    }
  }
  return { ok: true };
}

// Tono de referencia para escoger el matiz oficial más cercano en la guía.
// Los blancos, negros y grises de fondos y textos no participan.
async function accent(input: Buffer) {
  const rgb = await sharp(input)
    .resize(40, 40, { fit: "fill" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
  const bins = new Map<
    number,
    { r: number; g: number; b: number; n: number }
  >();
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i],
      g = rgb[i + 1],
      b = rgb[i + 2],
      hi = Math.max(r, g, b),
      lo = Math.min(r, g, b);
    if (hi - lo < 36 || hi < 55 || lo > 210) continue;
    const bin = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const sum = bins.get(bin) ?? { r: 0, g: 0, b: 0, n: 0 };
    sum.r += r;
    sum.g += g;
    sum.b += b;
    sum.n++;
    bins.set(bin, sum);
  }
  const top = [...bins.values()].sort((a, b) => b.n - a.n)[0];
  if (!top || top.n < 4) return;
  return (
    "#" +
    [top.r, top.g, top.b]
      .map((v) =>
        Math.round(v / top.n)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

export async function referenceLinks(db:SupabaseClient,brandId:string) {
  const {data,error}=await recent(db,brandId).not("project_url","is",null).limit(20);
  if(error)throw new ApiError(503,"No se pudieron consultar los enlaces de referencia.");
  return owned(data??[],brandId).flatMap(row=>{
    const link = referenceLink(row.project_url);
    return link ? [{ url: link.url, note: row.note.slice(0, 240) }] : [];
  });
}
// Límite técnico por petición, independiente del número de adjuntos guardados en la galería.
// El equipo recibe imágenes reducidas y notas, nunca rutas ni permisos.
export async function visualReferences(
  db: SupabaseClient,
  brandId: string,
): Promise<VisualReference[]> {
  if (!uuid.safeParse(brandId).success) return [];
  const { data, error } = await recent(db, brandId).is("project_url",null).limit(12);
  if (error || !data) {
    console.warn("Studio · Referencias visuales no disponibles.");
    return [];
  }
  const results = await Promise.all(
    owned(data, brandId).filter(row=>!row.project_url).slice(0,12).map(async (row): Promise<VisualReference | null> => {
      try {
        const file = await db.storage
          .from(bucket)
          .download(
            key(brandId, row.id),
            {},
            { signal: AbortSignal.timeout(8000) },
          );
        if (file.error || !file.data || file.data.size > fileLimit) return null;
        const bytes = Buffer.from(await file.data.arrayBuffer());
        if (!stillImage(bytes, "image/jpeg")) return null;
        const jpg = await sharp(bytes, {
          limitInputPixels: 1200 * 1200,
          failOn: "warning",
        })
          .resize(768, 768, { fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 82 })
          .toBuffer();
        return {
          note: row.note.slice(0, 240),
          mimeType: "image/jpeg",
          data: jpg.toString("base64"),
          accent: await accent(jpg),
        };
      } catch {
        console.warn("Studio · Se omitió una referencia que no pudo abrirse.");
        return null;
      }
    }),
  );
  return results.filter((r): r is VisualReference => r !== null);
}
