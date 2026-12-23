// Una URL de inspiración es una página pública. No se utiliza para descargar
// recursos desde Studio. Únicamente la herramienta URL Context puede abrirla.
export function publicPage(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    /[\u0000-\u001f\\]/u.test(value)
  )
    return null;
  try {
    const page = new URL(value);
    if (
      page.protocol !== "https:" ||
      page.username ||
      page.password ||
      page.port
    )
      return null;
    const name = page.hostname;
    if (
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(
        name,
      ) ||
      /(?:^|\.)(?:localhost|home|internal|corp|local|invalid|test|lan|arpa|onion|example)$/i.test(
        name,
      )
    )
      return null;
    if (/(?:%00|%0[ad]|%5c)/i.test(page.pathname)) return null;
    for (const k of Array.from(page.searchParams.keys())) {
      if (
        /(?:token|key|pass|sig|secret|session|credential|auth|code|redirect|callback|destination|email|^url$)/i.test(
          k,
        )
      )
        return null;
      if (/^(utm_|fbclid|gclid|mc_)/i.test(k)) page.searchParams.delete(k);
    }
    if (
      /@|https?:\/\/|(?:AQ\.|AIza|ya29\.|ghp_)[\w.-]{15,}/i.test(
        decodeURIComponent(page.pathname + page.search),
      )
    )
      return null;
    page.hash = "";
    return page.href.length <= 2048 ? page.href : null;
  } catch {
    return null;
  }
}
