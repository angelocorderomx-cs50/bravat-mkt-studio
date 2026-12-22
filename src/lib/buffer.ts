import { isIP } from "node:net";
import { z } from "zod";
import { ApiError } from "./server/http";
import type { Channel } from "./types";

const endpoint = "https://api.buffer.com";
const id = z.string().trim().min(1).max(512);
const account = z.object({
  id,
  name: z.string().nullable(),
  organizations: z.array(z.object({ id, name: z.string() })),
});
const channel = z.object({
  id,
  organizationId: id,
  service: z.string(),
  type: z.string(),
  displayName: z.string().nullable(),
  name: z.string(),
  isLocked: z.boolean(),
  isDisconnected: z.boolean(),
  isQueuePaused: z.boolean(),
  allowedActions: z.array(z.string()),
});
const networks = {
  facebook: "facebook",
  instagram: "instagram",
  googlebusiness: "google_business",
  tiktok: "tiktok",
} as const;

export type BufferChannel = {
  channel_id: string;
  organization_id: string;
  display_name: string;
  network: (typeof networks)[keyof typeof networks];
  status: "connected" | "disconnected";
};
export type BufferPostInput = {
  channelId: string;
  channel: Channel;
  text: string;
  scheduledFor: string | null;
  publishNow?: boolean;
  images: string[];
  video?: string;
};

const envelope = z.object({
  data: z.unknown().optional(),
  errors: z
    .array(
      z.object({
        extensions: z.object({ code: z.string().optional() }).optional(),
      }),
    )
    .optional(),
});

function providerError(code: string | number, mutation: boolean): ApiError {
  switch (code) {
    case 401:
    case 403:
    case "UNAUTHENTICATED":
    case "UNAUTHORIZED":
    case "FORBIDDEN":
    case "UnauthorizedError":
      return new ApiError(
        502,
        "Buffer rechazó el acceso. Revisa la llave y los permisos del canal.",
      );
    case 429:
    case "RATE_LIMITED":
    case "LimitReachedError":
      return new ApiError(
        429,
        "Se alcanzó un límite de Buffer. Revisa la cola y los límites del plan.",
      );
    case "NotFoundError":
      return new ApiError(
        409,
        "Buffer no encontró el canal. Sincroniza los canales en Ajustes.",
      );
    case "InvalidInputError":
      return new ApiError(
        422,
        "Buffer rechazó el contenido. Revisa el formato, la fecha y los archivos del canal.",
      );
    default:
      return new ApiError(
        502,
        mutation
          ? "Buffer no confirmó la programación. Verifica la cola antes de intentar publicar de nuevo."
          : "No se pudo consultar Buffer. Revisa la conexión e inténtalo de nuevo.",
      );
  }
}

// Las respuestas de error pueden reproducir datos de la solicitud. No se guardan ni se reenvían.
async function graphql<T>(
  query: string,
  variables: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  const key = process.env.BUFFER_API_KEY?.trim();
  if (!key) throw new ApiError(503, "Falta la llave de Buffer en Vercel.");
  const mutation = query.startsWith("mutation");
  // Una sola solicitud, también en caso de timeout. No se puede deducir si Buffer creó el post.
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(mutation ? 24000 : 10000),
  }).catch(() => null);
  if (!response?.ok) throw providerError(response?.status ?? 0, mutation);
  const json = envelope.safeParse(await response.json().catch(() => null));
  if (!json.success) throw providerError(0, mutation);
  const errors = json.data.errors;
  if (errors?.length)
    throw providerError(errors[0].extensions?.code ?? 0, mutation);
  const result = schema.safeParse(json.data.data);
  if (!result.success) throw providerError(0, mutation);
  return result.data;
}

export async function bufferAccount() {
  const data = await graphql(
    "query StudioAccount { account { id name organizations { id name } } }",
    {},
    z.object({ account }),
  );
  return data.account;
}

export async function bufferChannels(
  organizationId: string,
): Promise<BufferChannel[]> {
  if (!id.safeParse(organizationId).success)
    throw new ApiError(400, "Indica la organización de Buffer.");
  const data = await graphql(
    `
      query StudioChannels($organizationId: OrganizationId!) {
        channels(input: { organizationId: $organizationId }) {
          id
          organizationId
          service
          type
          name
          displayName
          isDisconnected
          isLocked
          isQueuePaused
          allowedActions
        }
      }
    `,
    { organizationId },
    z.object({ channels: z.array(channel) }),
  );
  const rows: BufferChannel[] = [];
  for (const item of data.channels) {
    if (item.organizationId !== organizationId)
      throw new ApiError(
        502,
        "Buffer devolvió un canal de otra organización. No se actualizó la selección.",
      );
    if (!Object.hasOwn(networks, item.service)) continue;
    // Los grupos de Facebook y los perfiles personales de Instagram solo aceptan recordatorios.
    const manual =
      (item.service === "facebook" && item.type === "group") ||
      (item.service === "instagram" && item.type === "profile");
    const blocked =
      manual ||
      item.isDisconnected ||
      item.isLocked ||
      item.isQueuePaused ||
      !item.allowedActions.includes("scheduleUpdates");
    rows.push({
      channel_id: item.id,
      organization_id: organizationId,
      network: networks[item.service as keyof typeof networks],
      display_name: item.displayName?.trim() || item.name.trim() || item.id,
      status: blocked ? "disconnected" : "connected",
    });
  }
  return rows;
}

// No hacemos solicitudes a los enlaces de archivos. Buffer descarga las URL públicas directamente.
function publicMedia(input: string, kind: "image" | "video") {
  const invalid = () =>
    new ApiError(
      422,
      "Usa un enlace HTTPS público directo al archivo, sin credenciales ni enlaces de vista previa.",
    );
  if (
    typeof input !== "string" ||
    input.length > 4096 ||
    !/^https:\/\//i.test(input) ||
    /[\s\\]/u.test(input)
  )
    throw invalid();
  const url = URL.parse(input);
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash ||
    url.port
  )
    throw invalid();
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !host.includes(".") ||
    isIP(host) ||
    host.includes(":") ||
    /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid)$/i.test(host)
  )
    throw invalid();
  for (const name of url.searchParams.keys()) {
    if (
      /^(?:token|access_token|key|api_key|password|signature|auth|authorization|x-amz-signature|x-goog-signature)$/i.test(
        name,
      )
    )
      throw invalid();
  }
  const extension =
    kind === "image"
      ? /\.(?:jpe?g|png|webp|gif)$/i
      : /\.(?:mp4|mov|webm|m4v)$/i;
  if (!extension.test(url.pathname)) throw invalid();
  return url.href;
}

function validateContent(input: BufferPostInput) {
  const { channel: network, text, images, video } = input;
  if (
    !id.safeParse(input.channelId).success ||
    !["gbp", "facebook", "instagram", "tiktok"].includes(network)
  )
    throw new ApiError(400, "Indica el canal de Buffer.");
  if (!text?.trim())
    throw new ApiError(422, "Falta el texto aprobado para este canal.");
  if (!Array.isArray(images) || (video !== undefined && images.length))
    throw new ApiError(422, "Usa imágenes o un video para este formato.");
  const imageLimit = { gbp: 1, facebook: 10, instagram: 20, tiktok: 35 }[
    network
  ];
  if (images.length > imageLimit)
    throw new ApiError(
      422,
      "El canal admite hasta " +
        imageLimit +
        (imageLimit === 1 ? " imagen." : " imágenes."),
    );
  if (video !== undefined && network === "gbp")
    throw new ApiError(
      422,
      "Google Business Profile admite una imagen, sin video.",
    );
  if (
    (network === "instagram" || network === "tiktok") &&
    video === undefined &&
    !images.length
  )
    throw new ApiError(422, "El canal requiere una imagen o un video.");
  const max = {
    gbp: 1500,
    facebook: 5000,
    instagram: 2200,
    tiktok: video ? 2200 : 4000,
  }[network];
  const length =
    network === "gbp"
      ? Array.from(text).length
      : network === "instagram"
        ? text.replace(/\r?\n/g, "\r\n").length
        : text.length;
  if (length > max)
    throw new ApiError(
      422,
      "El texto supera los " + max + " caracteres permitidos para este canal.",
    );
}

function metadata(channel: Channel, hasVideo: boolean) {
  switch (channel) {
    case "facebook":
      return { facebook: { type: hasVideo ? "reel" : "post" } };
    case "instagram":
      return {
        instagram: {
          type: hasVideo ? "reel" : "post",
          shouldShareToFeed: true,
        },
      };
    case "gbp":
      return { google: { type: "whats_new" } };
    case "tiktok":
      return { tiktok: { isBrandOrganic: true } };
  }
}

const created = z.object({
  __typename: z.literal("PostActionSuccess"),
  post: z.object({
    id,
    dueAt: z.iso.datetime({ offset: true }).nullable(),
    status: z.string(),
  }),
});
const failure = z.object({ __typename: z.string(), message: z.string() });

export async function createBufferPost(
  input: BufferPostInput,
): Promise<{ id: string; dueAt: string | null; status: string }> {
  validateContent(input);
  const { channelId, channel, text, scheduledFor, images, video } = input;
  if (
    scheduledFor !== null &&
    (input.publishNow ||
      !z.iso.datetime({ offset: true }).safeParse(scheduledFor).success ||
      Date.parse(scheduledFor) <= Date.now())
  ) {
    throw new ApiError(422, "Elige una fecha futura para la publicación.");
  }
  // Buffer retirará image.url y video.url el 14/04/2027. La migración a asset.id
  // requiere un servicio adicional de carga. https://developers.buffer.com/changelog.html
  const assets =
    video !== undefined
      ? [{ video: { url: publicMedia(video, "video") } }]
      : images.map((image) => ({
          image: { url: publicMedia(image, "image") },
        }));
  const data = await graphql(
    `
      mutation StudioCreatePost($input: CreatePostInput!) {
        createPost(input: $input) {
          __typename
          ... on PostActionSuccess {
            post {
              id
              dueAt
              status
            }
          }
          ... on MutationError {
            message
          }
        }
      }
    `,
    {
      input: {
        channelId,
        text,
        schedulingType: "automatic",
        ...(input.publishNow
          ? { mode: "shareNow" }
          : scheduledFor === null
            ? { mode: "addToQueue" }
            : {
                mode: "customScheduled",
                dueAt: new Date(scheduledFor).toISOString(),
              }),
        assets,
        metadata: metadata(channel, video !== undefined),
        aiAssisted: true,
      },
    },
    z.object({ createPost: z.union([created, failure]) }),
  );
  const response = data.createPost;
  if (!("post" in response)) throw providerError(response.__typename, true);
  const { id: postId, dueAt, status } = response.post;
  if (!["scheduled", "sending", "sent"].includes(status))
    throw providerError(0, true);
  return { id: postId, dueAt, status };
}

// Consulta de estado exclusivamente de lectura. Las claves provienen de las respuestas
// de createPost persistidas por Studio y se codifican como literales de texto GraphQL.
export async function bufferPostStates(ids: string[]) {
  const unique = [...new Set(ids)].filter((k) =>
    /^[A-Za-z0-9_.:-]{1,160}$/.test(k),
  );
  if (!unique.length) return new Map<string, string>();
  const states = new Map<string, string>();
  for (let start = 0; start < unique.length; start += 24) {
    const batch = unique.slice(start, start + 24);
    const fields = batch
      .map(
        (k, n) =>
          "p" + n + ":post(input:{id:" + JSON.stringify(k) + "}){id status}",
      )
      .join("\n");
    const results = await graphql(
      "query StudioPostStates {" + fields + "}",
      {},
      z.record(z.string(), z.object({ id, status: z.string() }).nullable()),
    );
    batch.forEach((key, index) => {
      const p = results["p" + index];
      if (p?.id === key) states.set(key, p.status);
    });
  }
  return states;
}
