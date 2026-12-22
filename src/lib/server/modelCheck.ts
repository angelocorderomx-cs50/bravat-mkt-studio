import { ApiError } from "./http";
import { z } from "zod";

const catalog = z.object({
  models: z.array(
    z.object({
      name: z.string(),
      supportedGenerationMethods: z.array(z.string()).optional(),
    }),
  ),
  nextPageToken: z.string().optional(),
});

// Consulta de catálogo sin enviar material editorial ni consumir una generación.
export async function checkModels() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new ApiError(409, "Falta la llave de Gemini en Vercel.");
  const selected = [
    process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    process.env.GEMINI_FALLBACK_MODEL?.trim(),
  ].filter((s): s is string => Boolean(s));
  if (selected.some((s) => !/^gemini-[a-z0-9][a-z0-9.-]{0,125}$/.test(s)))
    throw new ApiError(409, "Revisa los nombres de los modelos en Vercel.");
  const found = new Set<string>();
  let token: string | undefined;
  const timeout = AbortSignal.timeout(15000);
  do {
    const url = new URL(
      "https://generativelanguage.googleapis.com/v1beta/models",
    );
    url.searchParams.set("pageSize", "1000");
    if (token) url.searchParams.set("pageToken", token);
    const res = await fetch(url, {
      headers: { "x-goog-api-key": key },
      signal: timeout,
      redirect: "error",
      cache: "no-store",
    }).catch(() => null);
    if (!res?.ok)
      throw new ApiError(
        502,
        res?.status === 429
          ? "Google alcanzó el límite de consultas. Inténtalo más tarde."
          : "No se pudo consultar el catálogo de Gemini. Revisa la llave del proyecto de marketing en Google AI Studio." +
              (res ? " HTTP " + res.status + "." : ""),
      );
    const page = catalog.safeParse(await res.json().catch(() => null));
    if (!page.success)
      throw new ApiError(502, "Google devolvió un catálogo inesperado.");
    for (const item of page.data.models)
      if (
        !item.supportedGenerationMethods ||
        item.supportedGenerationMethods.includes("generateContent")
      )
        found.add(item.name);
    token = page.data.nextPageToken;
  } while (token && selected.some((model) => !found.has("models/" + model)));
  const missing = selected.filter((model) => !found.has("models/" + model));
  if (missing.length)
    throw new ApiError(
      409,
      "Sin acceso confirmado en el catálogo de Google para " +
        missing.join(", ") +
        ".",
    );
  return {
    message:
      "Google reconoce los modelos configurados para esta llave. " +
      selected.join(" · "),
  };
}
