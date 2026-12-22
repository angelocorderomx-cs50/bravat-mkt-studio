import type { Brand } from "./types";

export function contentMix(markdown: string) {
  const section =
    markdown.split(/^##\s+Mix semanal[^\n]*$/im)[1]?.split(/^##\s+/m)[0] ?? "";
  const mix = Array.from(
    section.matchAll(
      /^[ \t]*[-*]\s+\*{0,2}(\d{1,3})%\s+([^:*\n]{1,100}):\*{0,2}\s*([^\n]*)/gm,
    ),
    (m) => ({ weight: Number(m[1]), name: m[2].trim(), focus: m[3].trim() }),
  );
  return mix.length &&
    mix.every((item) => item.weight > 0) &&
    mix.reduce((n, x) => n + x.weight, 0) === 100
    ? mix
    : [];
}

// Reparte los porcentajes por día sin redondear a semanas enteras. Un reintento
// de la misma fecha recibe el mismo pilar. El contenido solo usa la guía activa.
export function editorialDay(brand: Brand, date: string) {
  const mix = contentMix(brand.brand_md);
  const dayNumber = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000);
  if (!mix.length || !Number.isFinite(dayNumber)) return null;
  const balance = mix.map(() => 0);
  let choice = 0;
  for (let n = 0; n <= ((dayNumber % 100) + 100) % 100; n++) {
    for (let i = 0; i < mix.length; i++) balance[i] += mix[i].weight;
    choice = balance.indexOf(Math.max(...balance));
    balance[choice] -= 100;
  }
  const pillar = mix[choice];
  const noListing =
    brand.slug === "grupo-corca" && /propiedades destacadas/i.test(pillar.name);
  const advice = noListing
    ? "Sin ficha oficial, prepara una guía práctica para pedir una ficha o evaluar una visita en Tijuana. No anuncies una propiedad ni atribuyas datos a un inmueble."
    : pillar.focus;
  const options = brand.approved_ctas;
  const offset = brand.slug === "grupo-corca" ? 1 : 0;
  const preferred = options.length
    ? options[(dayNumber + offset) % options.length]
    : "";
  return { name: pillar.name, advice, preferred, noListing };
}
