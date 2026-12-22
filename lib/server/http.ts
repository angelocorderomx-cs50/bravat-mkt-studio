import { NextResponse } from "next/server";
import { isDemo } from "../mode";
import type { ZodType } from "zod";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/** El navegador de demostración usa exclusivamente su propia copia de datos. */
export async function endpoint(
  request: Request,
  work: () => Promise<unknown>,
  fromWebhook = false,
) {
  try {
    if (isDemo()) {
      throw new ApiError(
        409,
        "El modo de demostración usa datos locales y no ejecuta integraciones.",
      );
    }
    if (!fromWebhook && request.method !== "GET") {
      const origin = request.headers.get("origin");
      const site = request.headers.get("sec-fetch-site");
      if (
        (site && site !== "same-origin") ||
        (origin && !sameHost(origin, request))
      ) {
        throw new ApiError(403, "La solicitud debe provenir de este sitio.");
      }
    }
    return NextResponse.json(await work(), { headers });
  } catch (error) {
    const known = error instanceof ApiError;
    return NextResponse.json(
      {
        error: known
          ? error.message
          : "No se pudo completar la operación. Vuelve a intentarlo.",
      },
      { status: known ? error.status : 500, headers },
    );
  }
}

function sameHost(origin: string, request: Request) {
  try {
    const url = new URL(origin);
    const current = new URL(request.url);
    return (
      url.host === (request.headers.get("host") ?? current.host) &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" && current.protocol === "http:"))
    );
  } catch {
    return false;
  }
}

export async function readBody<T>(
  request: Request,
  schema: ZodType<T>,
  limit = 128 * 1024,
): Promise<T> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  ) {
    throw new ApiError(415, "Envía el contenido como JSON.");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "Faltan datos en la solicitud.");
  const decoder = new TextDecoder();
  let raw = "";
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new ApiError(
        413,
        "El contenido excede el tamaño permitido. Usa enlaces para los archivos.",
      );
    }
    raw += decoder.decode(value, { stream: true });
  }
  let data: unknown;
  try {
    data = JSON.parse(raw + decoder.decode());
  } catch {
    throw new ApiError(400, "El formato JSON es incorrecto.");
  }
  const result = schema.safeParse(data);
  if (!result.success) {
    const field = result.error.issues[0]?.path.join(".");
    throw new ApiError(
      400,
      field
        ? `Revisa el campo «${field}».`
        : "Revisa los datos de la solicitud.",
    );
  }
  return result.data;
}
