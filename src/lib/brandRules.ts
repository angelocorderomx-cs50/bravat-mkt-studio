import type { Brand, Piece } from "./types";

const normalize = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/[\u200b-\u200d\ufeff]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const complete = (pattern: string) =>
  new RegExp("(?<![\\p{L}\\p{N}])(?:" + pattern + ")(?![\\p{L}\\p{N}])", "gu");

const jargon = ["SEO", "SaaS", "API", "funnel", "backend", "prompt", "webhook"];

// «API» y «SEO» son términos independientes. APIT, capital y paseo son válidos.
export function prohibitedTerms(brand: Brand, texts: string[]): string[] {
  const terms = [...brand.banned_words, "agencia", "agencias"];
  const values = texts.map(normalize);
  if (brand.slug === "bravat") terms.push(...jargon);
  const found = new Map<string, string>();
  for (const term of terms) {
    const key = normalize(term);
    if (!key || found.has(key)) continue;
    const plural = ["api", "funnel", "backend", "prompt", "webhook"].includes(
      key,
    );
    const pattern = complete(escape(key) + (plural ? "s?" : ""));
    for (const original of values) {
      const text =
        brand.slug === "bravat" && key === "agencia"
          ? original.replace(complete("bravat agencia total"), " ")
          : original;
      pattern.lastIndex = 0;
      if (pattern.test(text)) {
        found.set(key, term.trim());
        break;
      }
    }
  }
  return [...found.values()];
}

// Reconoce cantidades monetarias sin convertir días, tasas de IVA o número de usuarios en precios.
const amounts =
  /(?:(?:\b(?:us|mx)?\$|[$€]|\b(?:mxn|usd|eur)\b\s*\$?)\s*\d+(?:[,.]\d+)*(?:\s*(?:mxn|usd|eur|pesos?|dólares?)\b)?|(?<![\p{L}\p{N}])\d+(?:[,.]\d+)*\s*(?:mxn|usd|eur|pesos?|dólares?|(?:al|por|\/)\s*mes|mensuales?)\b)/gu;

function plansFromGuide(guide: string) {
  return guide.split(/\r?\n/).flatMap((line) => {
    const plan = normalize(line.replace(/[*_`]/g, "")).match(
      /^(?:[-•]\s*)?bravat\s+([^:]+):\s*\$\s*(\d[\d,]*(?:\.\d+)?)\s*mxn\s*\/\s*mes\b/u,
    );
    if (!plan) return [];
    const name = plan[1].split("(")[0].trim();
    const aliases = [name, ...(plan[1].match(/\b(?:apit|ampi)\b/g) ?? [])];
    return [
      {
        name,
        aliases,
        price: plan[2].replaceAll(",", ""),
        limits: new Map(
          benefits(normalize(line)).map((b) => [b.item, b.value]),
        ),
      },
    ];
  });
}

// Solo extrae cupos literales. No se interpretan usuarios, facturas ni otra
// prestación que la ficha del plan no mencione expresamente.
function benefits(text: string) {
  const re =
    /\b(?:(\d+)\s+(usuarios?|facturas?|cfdis?)|(usuarios?|facturas?|cfdis?)(?:, propietarios y propiedades)?\s+(?:ilimitad[oa]s?|sin límite))\b/gu;
  return Array.from(text.matchAll(re), (match) => ({
    item: (match[2] || match[3]).startsWith("usuario")
      ? "usuarios"
      : "facturas",
    value: match[1] || "ilimitados",
    index: match.index,
  }));
}

function contradictsPlan(
  text: string,
  plans: ReturnType<typeof plansFromGuide>,
) {
  if (!plans.length) return false;
  // Una oración puede comparar varios planes. Cada nombre inicia una nueva cláusula.
  const names = complete(plans.map((plan) => escape(plan.name)).join("|"));
  for (const sentence of text.split(/(?<!\d)\.|\.(?!\d)|[!?;|]/u)) {
    const labels = Array.from(sentence.matchAll(names));
    for (const [i, label] of labels.entries()) {
      const plan = plans.find((candidate) => candidate.name === label[0]);
      if (!plan) continue;
      const clause = sentence.slice(
        label.index + label[0].length,
        labels[i + 1]?.index,
      );
      for (const benefit of benefits(clause)) {
        const limit = plan.limits.get(benefit.item);
        if (!limit || benefit.value === limit) continue;
        const prefix = clause.slice(0, benefit.index).trim();
        if (/\b(?:no|sin|equipo de|inmobiliarias? de|ejemplo)\b/u.test(prefix))
          continue;
        if (
          !prefix ||
          /(?:[:·,+—-]|\b(?:incluye|ofrece|permite|admite|trae|hasta|con|son|tiene|para|y|mes))\s*$/u.test(
            prefix,
          )
        )
          return true;
      }
    }
  }
  return false;
}

function validPrices(text: string, plans: ReturnType<typeof plansFromGuide>) {
  const prices = Array.from(text.matchAll(amounts));
  const mentions = plans
    .flatMap((plan) =>
      Array.from(
        text.matchAll(complete(plan.aliases.map(escape).join("|"))),
        (m) => ({
          start: m.index,
          end: m.index + m[0].length,
          price: plan.price,
        }),
      ),
    )
    .sort((a, b) => a.start - b.start);
  return prices.every((match, i) => {
    const raw = match[0];
    const price = raw.match(/\d+(?:[,.]\d+)*/u)?.[0].replaceAll(",", "");
    const start = match.index,
      end = start + raw.length;
    const before = text.slice(0, start),
      after = text.slice(end);
    if (/usd|us\$|dólar|€|eur/u.test(raw)) return false;
    if (price === "0" || price === "0.00")
      return /^\s*hoy\b/u.test(after) || /\bhoy\s*:?\s*$/u.test(before);
    if (
      /(?:\bhoy\s*:?\s*|\bpor solo hoy\s*)$/u.test(before) ||
      /^\s*(?:hoy\b|(?:al|por|\/)\s*(?:año|semana|día)\b|anuales?\b)/u.test(
        after,
      )
    )
      return false;
    if (!plans.some((plan) => plan.price === price)) return false;
    const previous = prices[i - 1],
      next = prices[i + 1];
    const left = mentions
      .filter(
        (m) =>
          m.end <= start &&
          m.start >= (previous ? previous.index + previous[0].length : 0) &&
          start - m.end < 100 &&
          !/[.!?;|]/u.test(text.slice(m.end, start)),
      )
      .at(-1);
    const right = mentions.find(
      (m) =>
        m.start >= end &&
        m.end <= (next?.index ?? text.length) &&
        m.start - end < 45 &&
        !/[.!?;|,]/u.test(text.slice(end, m.start)),
    );
    const plan = left ?? right;
    return !plan || plan.price === price;
  });
}

function wrongTrial(text: string) {
  // Examina solo periodos ligados a la oferta, no los plazos de seguimiento de prospectos.
  const durations = text.matchAll(
    /\b(\d+|siete|catorce|quince|treinta|un|una|dos|cuatro)\s+(días?|dias?|semanas?|mes(?:es)?)\b/gu,
  );
  return Array.from(durations).some((match) => {
    const [full, count, unit] = match;
    const index = match.index;
    const before = text.slice(Math.max(0, index - 45), index);
    const after = text.slice(index + full.length);
    const offer =
      /\b(?:prueba|pruébalo|pruébala|pruébanos|gratis|gratuit[oa])\b[^\d.!?;,]{0,36}$/u.test(
        before,
      ) ||
      /^\s*(?:de\s+)?(?:prueba|gratis|gratuit[oa]s?|sin (?:costo|cargo|pagar))\b/u.test(
        after,
      );
    return (
      offer && !(["14", "catorce"].includes(count) && /^d[ií]as$/u.test(unit))
    );
  });
}

const feature =
  /\b(?:\d+(?:[.,]\d+)?|una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s*(?:m2|mts?2|metros cuadrados|recámaras?|recamaras?|habitaciones?|dormitorios?|baños?|cajones?|espacios? de estacionamiento|estacionamientos?|cocheras?|niveles?|pisos?)\b/u;
const address =
  /(?:\b(?:calle|avenida|av\.?|blvd\.?|bulevar|boulevard|paseo|privada|calzada|carretera|fraccionamiento)\s+[\p{L}\d .'-]{1,50}?\s+(?:#|n[uú]m(?:ero)?\.?|no\.?)?\s*\d{1,6}\b|#\s*\d{2,6}\b)/u;
const returns =
  /(?:\b(?:rendimiento|retorno|roi|rentabilidad|plusvalía|ganancia|cap rate)\b[^.!?;]{0,52}?(?:\d+(?:[.,]\d+)?\s*%|(?<!no )(?<!no está )(?<!no es )garantizad[oa])|\d+(?:[.,]\d+)?\s*%\s*(?:de\s+)?(?:retorno|roi|rentabilidad|rendimiento|plusvalía|anual|mensual)\b)/u;
const availability =
  /(?<![\p{L}\p{N}])(?:[uú]ltima oportunidad|[uú]ltima unidad|disponibilidad inmediata|disponible (?:ya|ahora|hoy|desde|a partir|para entrega)|entrega inmediata|(?:se vende|se renta|vendemos|rentamos) (?:una? |esta? )?(?:casa|departamento|local|terreno)|(?:esta|este|nuestra|nuestro) (?:casa|propiedad|departamento|inmueble|local|terreno) (?:cuenta con|incluye|tiene|está disponible|ofrece)|(?:casa|departamento|local|terreno|propiedad) (?:en (?:venta|renta) )?disponible)\b/u;
const listing =
  /(?:^|[.!;:]\s*)(?:hermos[ao] |ampli[ao] |nuev[ao] )?(?:casa|departamento|local|terreno|propiedad) (?:en (?:venta|renta)|con (?:alberca|terraza|vista|jardín))\b/u;

export function brandIssues(brand: Brand, p: Partial<Piece>): string[] {
  const issues = new Set<string>();
  if (p.brand_id && p.brand_id !== brand.id)
    issues.add("La pieza corresponde a otra marca.");
  const texts = [
    p.title,
    p.script,
    p.cta,
    ...Object.values(p.hooks_ab ?? {}),
    ...Object.values(p.copy_by_channel ?? {}),
    ...(p.hashtags ?? []),
    p.brief?.["Guion de video complementario"],
    p.brief?.["Indicaciones de diseño"],
    p.brief?.["Titular visual"],
  ].filter((t): t is string => typeof t === "string" && !!t.trim());
  const forbidden = prohibitedTerms(brand, texts);
  if (forbidden.length)
    issues.add(
      "Retira las expresiones restringidas de " +
        brand.name +
        " (" +
        forbidden.join(", ") +
        ").",
    );
  if (
    p.cta !== undefined &&
    (p.cta.trim() || p.status !== "idea") &&
    brand.approved_ctas.length &&
    !brand.approved_ctas.includes(p.cta.trim())
  )
    issues.add(
      "Elige un llamado a la acción aprobado para " + brand.name + ".",
    );
  const plans = plansFromGuide(brand.brand_md);
  for (const field of texts) {
    const text = normalize(field);
    if (brand.slug === "bravat") {
      if (/grupocorca\.com\b/u.test(text))
        issues.add("Usa enlaces de Bravat para esta pieza.");
      if (!validPrices(text, plans))
        issues.add(
          "Verifica el precio mensual en pesos y el plan correspondiente en la guía de Bravat. El pago de hoy es $0.",
        );
      if (contradictsPlan(text, plans))
        issues.add(
          "El límite de usuarios o facturas no corresponde al plan de Bravat. Revisa la guía vigente.",
        );
      if (wrongTrial(text))
        issues.add("La prueba de Bravat dura 14 días gratis con $0 hoy.");
    }
    if (brand.slug === "grupo-corca") {
      if (/(?:^|[^\p{L}\p{N}])bravat(?![\p{L}\p{N}])/u.test(text))
        issues.add(
          "Retira las menciones o enlaces de Bravat del contenido de Grupo Corca.",
        );
      if (
        text.match(amounts) ||
        feature.test(text) ||
        address.test(text) ||
        availability.test(text) ||
        listing.test(text) ||
        returns.test(text)
      )
        issues.add(
          "Grupo Corca necesita una ficha oficial para anunciar una propiedad, precio, domicilio, características, disponibilidad o rendimiento. Usa un tema general mientras no haya ficha.",
        );
    }
  }
  return [...issues];
}
