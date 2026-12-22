import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { z } from "zod";
import { bufferAccount, bufferChannels, createBufferPost } from "../buffer";
import { postText } from "../postText";
import { slideTexts } from "../slideText";
import { channels } from "../studio";
import type {
  Action,
  Brand,
  BufferConnection,
  Channel,
  Piece,
  User,
} from "../types";
import { ApiError, readBody } from "./http";
import { serviceDatabase } from "./session";

const settingsBody = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("test") }),
  z.strictObject({ action: z.literal("sync") }),
  z.strictObject({
    action: z.literal("assign"),
    brandId: z.uuid(),
    network: z.enum(["google_business", "facebook", "instagram", "tiktok"]),
    channelId: z.string().trim().min(1).max(512).nullable(),
    enabled: z.boolean(),
  }),
]);
const configured = () => Boolean(process.env.BUFFER_API_KEY?.trim());
const restricted = () =>
  new ApiError(403, "Buffer solo está habilitado para Bravat.");
type Review = Extract<Action, { type: "review" }>;

export async function bufferSettings(request: Request, role: User["role"]) {
  const action =
    request.method === "GET" ? null : await readBody(request, settingsBody);
  if (action && action.action !== "test" && role !== "admin")
    throw new ApiError(
      403,
      "Solo administración puede modificar las conexiones.",
    );
  const db = serviceDatabase();
  let verified = false;
  let message: string | undefined;
  if (action?.action === "assign") {
    if (action.enabled && !configured())
      throw new ApiError(409, "Falta la llave en Vercel.");
    const { error } = await db.rpc("studio_buffer_assign", {
      p_brand_id: action.brandId,
      p_channel_id: action.channelId,
      p_network: action.network,
      p_enabled: action.enabled,
    });
    if (error)
      throw new ApiError(
        409,
        error.code === "P0001"
          ? error.message
          : "No se guardó la conexión. Sincroniza los canales y vuelve a intentarlo.",
      );
  } else if (action) {
    const account = await bufferAccount();
    verified = true;
    if (action.action === "sync") {
      // Nunca interpretar una falla parcial como una lista vacía de canales.
      const rows = (
        await Promise.all(
          account.organizations.map(async (org) =>
            (await bufferChannels(org.id)).map((channel) => ({
              ...channel,
              organization_name: org.name,
            })),
          ),
        )
      ).flat();
      const { error } = await db.rpc("studio_buffer_sync", {
        p_channels: rows,
      });
      if (error)
        throw new ApiError(
          503,
          "No se pudo guardar la sincronización de Buffer.",
        );
      if (!rows.length)
        message =
          "La conexión funciona. No encontramos canales compatibles en la cuenta de Buffer.";
    }
  }
  const { data, error } = await db
    .from("channel_connections")
    .select(
      "channel_id,organization_id,organization_name,network,display_name,status,brand_id,enabled",
    )
    .order("display_name");
  if (error || !data)
    throw new ApiError(503, "No fue posible consultar los canales de Buffer.");
  const connections = data as BufferConnection[];
  return {
    configured: configured(),
    verified:
      configured() &&
      (verified || connections.some((c) => c.status === "connected")),
    connections,
    message,
  };
}

const network = (channel: Channel) =>
  channel === "gbp" ? "google_business" : channel;
const assetPath = (
  piece: Piece,
  version: string,
  channel: Channel,
  id: string,
) =>
  [
    piece.brand_id,
    piece.id,
    "buffer",
    version.replace(/\D/g, ""),
    channel,
    id + ".jpg",
  ].join("/");

async function readJPEG(
  request: Request,
  channel: Channel,
  format: Piece["format"],
) {
  const reader = request.body?.getReader();
  if (!reader || request.headers.get("content-type") !== "image/jpeg")
    throw new ApiError(415, "El arte final debe ser JPEG.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 3500000) {
      await reader.cancel();
      throw new ApiError(413, "La imagen excede 3.5 MB.");
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  const expectedHeight =
    channel === "tiktok" || format === "reel_video"
      ? 1920
      : channel === "instagram"
        ? 1350
        : 1080;
  try {
    const image = sharp(bytes, {
      limitInputPixels: 1080 * 1920,
      failOn: "error",
    });
    const meta = await image.metadata();
    if (
      meta.format !== "jpeg" ||
      meta.width !== 1080 ||
      meta.height !== expectedHeight ||
      !bytes.subarray(-2).equals(Buffer.from([255, 217]))
    )
      throw Error();
    await image.stats();
    return bytes;
  } catch {
    throw new ApiError(422, "Revisa el tamaño y el formato del arte final.");
  }
}

// Solo el Director Creativo puede preparar imágenes privadas para la versión que está viendo.
export async function stageBufferArt(request: Request) {
  const params = new URL(request.url).searchParams;
  const parsed = z
    .object({
      asset: z.uuid(),
      version: z.iso.datetime({ offset: true }),
      channel: z.enum(["facebook", "instagram", "gbp", "tiktok"]),
    })
    .safeParse(Object.fromEntries(params));
  if (!parsed.success)
    throw new ApiError(400, "Revisa el canal y la versión de la pieza.");
  const { asset, version, channel } = parsed.data;
  const db = serviceDatabase();
  const { data, error } = await db
    .from("content_pieces")
    .select("*, brands!inner(slug,active)")
    .eq("brands.slug", "bravat")
    .eq("brands.active", true)
    .eq("id", asset)
    .eq("status", "pending_approval")
    .eq("is_sample", false)
    .eq("updated_at", version)
    .maybeSingle();
  if (
    error ||
    !data ||
    data.brands?.slug !== "bravat" ||
    !data.channels.includes(channel)
  )
    throw new ApiError(
      409,
      "No hay una pieza vigente de Bravat para este canal.",
    );
  const piece = data as Piece;
  const bytes = await readJPEG(request, channel, piece.format);
  const id = randomUUID();
  const result = await db.storage
    .from("studio-art")
    .upload(assetPath(piece, version, channel, id), bytes, {
      contentType: "image/jpeg",
      upsert: false,
    });
  if (result.error) throw new ApiError(503, "No se guardó la imagen privada.");
  return { id };
}

export function checkProgram(brand: Brand, piece: Piece, action: Review) {
  if (brand.slug !== "bravat" || !brand.active || brand.id !== piece.brand_id)
    throw restricted();
  if (
    action.action !== "approved" ||
    !action.channels?.length ||
    action.channels.some((c) => !piece.channels.includes(c)) ||
    piece.is_sample ||
    piece.status !== "pending_approval" ||
    Object.keys(piece.buffer_post_ids ?? {}).length
  )
    throw new ApiError(
      409,
      "Revisa los canales seleccionados y la versión de la pieza.",
    );
  if (action.scheduled_for && !(Date.parse(action.scheduled_for) > Date.now()))
    throw new ApiError(400, "Elige una fecha futura en el horario de Tijuana.");
}

async function publishArt(
  db: SupabaseClient,
  piece: Piece,
  channel: Channel,
  action: Review,
) {
  if (piece.video_url) return [];
  if (piece.format === "reel_video")
    throw new ApiError(
      409,
      "Falta el video final con el logo. La portada y el guion no sustituyen el video.",
    );
  const ids = action.buffer_assets?.[channel] ?? [];
  const count =
    channel === "gbp"
      ? 1
      : slideTexts(piece).length || Number(Boolean(piece.design_assets.length));
  if (!count || ids.length !== count || new Set(ids).size !== count)
    throw new ApiError(409, "Faltan láminas del arte aprobado.");
  const bucket = db.storage.from("studio-published");
  const urls: string[] = [];
  for (let i = 0; i < ids.length; i += 4) {
    const batch = await Promise.all(
      ids.slice(i, i + 4).map(async (id) => {
        const path = assetPath(piece, action.expected_updated_at, channel, id);
        const { data, error } = await db.storage
          .from("studio-art")
          .download(path);
        if (error || !data)
          throw new ApiError(
            409,
            "El arte de esta versión ya no está disponible.",
          );
        const uploaded = await bucket.upload(path, data, {
          contentType: "image/jpeg",
          upsert: false,
          cacheControl: "31536000",
        });
        if (uploaded.error)
          throw new ApiError(
            503,
            "No fue posible preparar los enlaces públicos del arte aprobado.",
          );
        return bucket.getPublicUrl(path).data.publicUrl;
      }),
    );
    urls.push(...batch);
  }
  return urls;
}

// Se llama una sola vez y después de la decisión transaccional de studio_action.
// No hay reintentos automáticos de createPost, incluso ante una respuesta incierta.
export async function scheduleApproved(
  db: SupabaseClient,
  userId: string,
  piece: Piece,
  brand: Brand,
  action: Review,
) {
  if (
    !action.program ||
    action.action !== "approved" ||
    piece.id !== action.piece_id ||
    piece.status !== "approved" ||
    brand.slug !== "bravat" ||
    !brand.active ||
    brand.id !== piece.brand_id ||
    piece.is_sample
  )
    throw restricted();
  const chosen = action.channels ?? [];
  const date = action.scheduled_for ?? null;
  const ids: NonNullable<Piece["buffer_post_ids"]> = {};
  const due: NonNullable<Piece["buffer_due_at"]> = {};
  const warnings: string[] = [];
  const uncertain =
    "Pieza aprobada. Verifica la cola de Buffer y el historial antes de publicar manualmente para evitar duplicados.";
  const saved = await db
    .from("content_pieces")
    .update({ buffer_selected_channels: chosen })
    .eq("id", piece.id)
    .eq("status", "approved")
    .eq("updated_at", piece.updated_at)
    .select("id")
    .maybeSingle();
  if (saved.error || !saved.data)
    return { ok: true as const, warning: uncertain };
  for (const c of chosen) {
    const start = Date.now();
    const run = await db
      .from("agent_runs")
      .insert({
        brand_id: piece.brand_id,
        piece_id: piece.id,
        agent_key: "smm",
        status: "running",
        requested_by: userId,
        requested_schedule: date,
        input_status: "approved",
        model_used: "Buffer GraphQL",
        output_preview: channels[c],
      })
      .select("id")
      .single();
    if (run.error || !run.data) {
      warnings.push(
        channels[c] + " sin enviar. No se pudo iniciar el registro.",
      );
      continue;
    }
    let problem = "";
    try {
      if (!configured()) throw new ApiError(409, "Falta la llave de Buffer.");
      const target = action.buffer_targets?.[c];
      if (!target) throw new ApiError(409, "Canal manual o en pausa.");
      const [links, agent] = await Promise.all([
        db
          .from("channel_connections")
          .select("*")
          .eq("network", network(c))
          .eq("brand_id", brand.id)
          .eq("channel_id", target)
          .eq("enabled", true)
          .eq("status", "connected")
          .maybeSingle(),
        db.from("agents").select("is_active").eq("key", "smm").single(),
      ]);
      if (!agent.data?.is_active)
        throw new ApiError(409, "El responsable de redes está en pausa.");
      if (
        links.error ||
        !links.data ||
        links.data.channel_id !== target ||
        links.data.brand_id !== brand.id
      )
        throw new ApiError(409, "Canal desconectado, en pausa o modificado.");
      const images = await publishArt(db, piece, c, action);
      const result = await createBufferPost({
        channelId: target,
        channel: c,
        text: postText(piece, c),
        scheduledFor: date,
        images,
        video: piece.video_url ?? undefined,
      });
      ids[c] = result.id;
      due[c] = result.dueAt ?? date;
    } catch (e) {
      problem =
        e instanceof ApiError
          ? e.message
          : "No se confirmó el envío. Revisa la cola de Buffer.";
      warnings.push(channels[c] + " · " + problem);
    }
    const recorded = await db
      .from("agent_runs")
      .update({
        status: problem ? "failed" : "succeeded",
        duration_ms: Date.now() - start,
        error_message: problem ? channels[c] + " · " + problem : null,
        output_preview:
          channels[c] + (problem ? " · " + problem : " · Programada en Buffer"),
        output: { channel: c, post_id: ids[c], due_at: due[c] },
        output_stage: problem ? "approved" : "scheduled",
      })
      .eq("id", run.data.id);
    if (ids[c]) {
      const stored = await db
        .from("content_pieces")
        .update({ buffer_post_ids: ids, buffer_due_at: due })
        .eq("id", piece.id)
        .eq("status", "approved")
        .select("id")
        .maybeSingle();
      if (stored.error || !stored.data)
        return { ok: true as const, warning: uncertain };
    }
    if (recorded.error) return { ok: true as const, warning: uncertain };
  }
  if (warnings.length) {
    const sent = chosen.filter((c) => ids[c]).map((c) => channels[c]);
    return {
      ok: true as const,
      warning: [
        "Pieza aprobada.",
        sent.length ? "Ya programada en " + sent.join(", ") + "." : "",
        ...warnings,
        "Revisa la cola antes de usar «Copiar copy del canal».",
      ]
        .filter(Boolean)
        .join(" "),
    };
  }
  const first = Object.values(due)
    .filter((d): d is string => Boolean(d))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const final = await db
    .from("content_pieces")
    .update({ status: "scheduled", scheduled_for: date ?? first ?? null })
    .eq("id", piece.id)
    .eq("status", "approved")
    .select("id")
    .maybeSingle();
  if (final.error || !final.data)
    return { ok: true as const, warning: uncertain };
  const event = await db
    .from("approval_events")
    .insert({
      piece_id: piece.id,
      reviewer_id: userId,
      action: "scheduled",
      comment: "Buffer · " + chosen.map((c) => channels[c]).join(", "),
    });
  return {
    ok: true as const,
    warning: event.error
      ? "Programada en Buffer. El detalle está en Agentes."
      : undefined,
  };
}
