import { publicPage } from "./publicPage";

// Acepta solo proyectos públicos de Behance y descarta parámetros de seguimiento.
export function projectURL(input?: string) {
  if (!input || input.length > 2048) return null;
  try {
    const url = new URL(input.trim());
    const path = url.pathname.match(/^\/gallery\/(\d{1,18})(?:\/([^/]+))?\/?$/);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !["www.behance.net", "behance.net"].includes(url.hostname) ||
      !path
    )
      return null;
    const slug = path[2] ? decodeURIComponent(path[2]) : "";
    if (slug && !/^[\p{L}\p{N}\p{M}_.~&+()!'-]+$/u.test(slug)) return null;
    const result =
      "https://www.behance.net/gallery/" +
      path[1] +
      (slug ? "/" + encodeURIComponent(slug) : "");
    return result.length <= 2048 ? result : null;
  } catch {
    return null;
  }
}

// La galería y el servidor comparten el mismo formato de enlace. Validar la
// dirección es local, sin abrir el sitio ni descargar miniaturas.
export function referenceLink(input?: string | null) {
  const url = publicPage(input?.trim());
  if (!url) return null;
  const { hostname } = new URL(url);
  if (hostname === "www.behance.net" || hostname === "behance.net") {
    const project = projectURL(url);
    return project ? { kind: "behance" as const, url: project } : null;
  }
  if (/^(?:www\.)?behance\.net\./.test(hostname)) return null;
  return { kind: "web" as const, url };
}
