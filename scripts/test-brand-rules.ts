import assert from "node:assert/strict";
import { makeSeed } from "../src/data/seed";
import { brandIssues, prohibitedTerms } from "../src/lib/brandRules";
import type { Brand, Piece } from "../src/lib/types";

const seed = makeSeed();
const bravat: Brand = {
  ...seed.brands[0],
  brand_md: [
    "## Planes oficiales (usar precios exactos)",
    "- **Bravat Afiliados (APIT / AMPI):** $749.90 MXN/mes · 10 facturas CFDI 4.0 · 5 usuarios.",
    "- **Bravat Pro (Más popular):** $990.90 MXN/mes · 30 facturas CFDI 4.0 · 9 usuarios + 1 director.",
    "- **Bravat Agencia Total:** $1,249.90 MXN/mes · 50 facturas CFDI 4.0 · Usuarios, propietarios y propiedades ilimitadas.",
    "- **Oferta de entrada:** 14 días gratis · $0 hoy · Cancela antes del día 14 sin cargo.",
  ].join("\n"),
  banned_words: [
    "agencia",
    "agencias",
    "API",
    "SEO",
    "ventas garantizadas",
    "C++",
  ],
  approved_ctas: [
    "Prueba Bravat 14 días gratis · $0 hoy en bravat.app",
    "¿Afiliado APIT o AMPI? Activa tu tarifa preferencial de $749.90 MXN/mes.",
    "Lee la guía completa en bravat.app/guias/",
  ],
};
const corca: Brand = {
  ...seed.brands[1],
  approved_ctas: [
    "Agenda tu visita o pide la ficha completa en grupocorca.com",
    "¿Tienes una propiedad en Tijuana? Escríbenos para conocer cómo trabajamos tu exclusiva con transparencia.",
    "Conoce todas nuestras propiedades disponibles en grupocorca.com",
  ],
};

function ok(b: Brand, draft: Partial<Piece>) {
  assert.deepEqual(brandIssues(b, draft), [], JSON.stringify(draft));
}
function reject(b: Brand, draft: Partial<Piece>) {
  assert.ok(
    brandIssues(b, draft).length,
    "Se esperaba una alerta para " + JSON.stringify(draft),
  );
}

assert.deepEqual(
  prohibitedTerms(bravat, [
    "APIT / AMPI, capital, paseo, deseo, BRAVAT Agencia Total",
  ]),
  [],
);
assert.deepEqual(prohibitedTerms(bravat, ["API, Seo, APIs, seO", "C++"]), [
  "API",
  "SEO",
  "C++",
]);
assert.deepEqual(
  prohibitedTerms(bravat, ["#agencia", "Agencias", "Ventas  garantizadas"]),
  ["agencia", "agencias", "ventas garantizadas"],
);
assert.deepEqual(prohibitedTerms(corca, ["Bravat Agencia Total"]), ["agencia"]);
assert.deepEqual(
  prohibitedTerms(bravat, ["Bravat Agencia Total y otra agencia"]),
  ["agencia"],
);

for (const brand of [bravat, corca]) {
  for (const cta of brand.approved_ctas)
    ok(brand, { cta, copy_by_channel: { instagram: cta } });
  reject(brand, { cta: "Contacta al vendedor ahora" });
  reject(brand, { cta: "", status: "pending_approval" });
}
for (const title of [
  "Bravat Pro $990.90 MXN/mes · Bravat Agencia Total $1,249.90 MXN/mes",
  "Bravat Afiliados (APIT / AMPI) desde $749.90 MXN/mes.",
  "Con Bravat Agencia Total pagas $1249.90 MXN/mes.",
  "14 días gratis · $0 hoy · Cancela antes del día 14 sin cargo.",
  "Cómo organizar 15 días de visitas, 10 facturas CFDI 4.0, IVA 8% o 16%, 5 usuarios y 9 asesores",
  "Prueba Bravat por catorce días, paga $0 hoy.",
  "https://bravat.app/guias/ para el seguimiento a 7 días",
])
  ok(bravat, { title });

for (const script of [
  "Bravat Pro por $749.90 MXN/mes",
  "$990.90 MXN/mes en Bravat Agencia Total",
  "APIT a $990.90",
  "Bravat Afiliados por $1,249.90",
  "Bravat Pro por $990",
  "Bravat Pro 950 pesos",
  "Bravat Pro a 500 al mes",
  "La suscripción cuesta 990.90 USD",
  "Con Bravat, prueba 30 días gratis con $0 hoy",
  "Siete días de prueba",
  "Gratis por 1 mes",
  "14 días gratis, $90 hoy",
  "$0 al mes",
  "Cierra todas las operaciones con el funnel de ventas",
  "Conoce la API",
  "Prueba nuestro SaaS",
  "Mira el nuevo backend",
  "Un prompt de ejemplo",
  "Configura el webhook",
  "Más en https://www.grupocorca.com/",
])
  reject(bravat, { script });
for (const title of [
  "Bravat Afiliados permite usuarios ilimitados.",
  "Bravat Afiliados por $749.90 MXN/mes · 30 facturas CFDI 4.0.",
  "El plan Afiliados incluye 10 usuarios",
  "Bravat Pro con 5 usuarios",
  "Bravat Agencia Total ofrece 30 CFDI",
  "Bravat Pro incluye facturas ilimitadas",
  "Bravat Pro tiene 30 facturas y Bravat Afiliados tiene 50 facturas.",
])
  reject(bravat, { title });
for (const title of [
  "Bravat Afiliados (APIT / AMPI) por $749.90 MXN/mes · 10 facturas CFDI 4.0 · 5 usuarios.",
  "Bravat Pro con 9 usuarios + 1 director y 30 facturas CFDI 4.0",
  "Bravat Agencia Total ofrece 50 facturas y usuarios ilimitados",
  "Bravat Pro incluye 30 facturas y Bravat Afiliados incluye 10 facturas.",
  "Bravat Afiliados no ofrece usuarios ilimitados.",
  "10 días para trabajar con Bravat Pro. Conoce el caso de un equipo de 11 usuarios.",
  "Bravat Pro, consejos para un equipo de 15 usuarios.",
  "Bravat Pro para inmobiliarias de 10 usuarios. Cómo organizar 8 visitas.",
])
  ok(bravat, { title });
ok(
  {
    ...bravat,
    brand_md: bravat.brand_md.replace("10 facturas", "20 facturas"),
  },
  { title: "Bravat Afiliados incluye 20 facturas." },
);
const future = {
  ...bravat,
  brand_md: bravat.brand_md.replace("990.90", "1,050.50"),
};
ok(future, { script: "Bravat Pro por $1,050.50 MXN/mes." });
reject(future, { script: "Bravat Pro por $990.90 MXN/mes." });
for (const facebook of [
  "Compara el precio, la disponibilidad real, recámaras y superficie en la ficha antes de tu visita.",
  "¿Cómo elegir una casa en venta en Playas de Tijuana?",
  "Al vender tu propiedad, pide reportes semanales con el registro de las visitas.",
  "3 consejos de renta en Tijuana. Atención en MXN y USD.",
  "Conoce por qué la rentabilidad no está garantizada.",
  "Cómo preparar tu visita y 5 preguntas para la inmobiliaria",
])
  ok(corca, { copy_by_channel: { facebook } });
for (const tiktok of [
  "Departamento en venta en Tijuana",
  "Esta casa cuenta con alberca privada",
  "Se renta un departamento en la avenida",
  "El precio es de $3,500,000 MXN",
  "Rentas desde 1200 USD",
  "Propiedad disponible hoy",
  "Calle Pacífico #325, Playas de Tijuana",
  "Av. del Mar 2984",
  "2 baños y terraza",
  "Casa de 105 m²",
  "Cuenta con tres recámaras",
  "Rendimiento de 9% anual",
  "ROI garantizado",
  "Visita app.bravat.app",
  "Bravat Agencia Total",
  "Prueba Bravat gratis",
])
  reject(corca, { copy_by_channel: { tiktok } });
reject(corca, { hashtags: ["#Bravat"] });
reject(bravat, {
  hooks_ab: { a: "Visita grupocorca.com", b: "Ideas para tu operación" },
});
reject(corca, {
  brief: {
    "Guion de video complementario":
      "Esta propiedad tiene un terreno de 204 m²",
  },
});
reject(corca, { brand_id: bravat.id });
for (const piece of seed.pieces)
  ok(
    seed.brands.find((b) => b.id === piece.brand_id)!,
    piece,
  );
console.log(
  "✓ Reglas por marca, precios desde la guía, llamadas aprobadas, períodos y protección de inventario sin ficha.",
);
