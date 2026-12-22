import assert from "node:assert/strict";
import { slideTexts } from "../src/lib/slideText";

const slides = (script: string) =>
  slideTexts({ format: "carousel", title: "Mi título", script });

assert.deepEqual(
  slides(
    "Lámina 1. Texto: ¿Qué pasó con cada cliente? Indicación visual: Fondo claro. Lámina 2. Texto: Prueba Bravat 14 días gratis · $0 hoy en bravat.app Indicación visual: Pantalla final.",
  ),
  [
    "¿Qué pasó con cada cliente?",
    "Prueba Bravat 14 días gratis · $0 hoy en bravat.app",
  ],
);
assert.deepEqual(
  slides(
    "### Lámina 1: **Texto:** 1. Consulta la ficha completa.\n**Visual:** Solo instrucciones.\n\nLámina 2 · MXN / USD",
  ),
  ["1. Consulta la ficha completa.", "MXN / USD"],
);
assert.deepEqual(
  slides("Lámina 1. Texto: Ventas.\nLámina 2. Indicación visual: una casa"),
  [],
);
assert.deepEqual(slides("Lámina 1. Texto: Hola. Lámina 3. Texto: Adiós."), []);
assert.deepEqual(slides("Solo notas de diseño"), []);
assert.deepEqual(
  slideTexts({
    format: "reel_video",
    title: "Visita en Tijuana",
    script: "Escena 1. Plano abierto",
  }),
  ["Visita en Tijuana"],
);
console.log("✓ Láminas, portadas y separación de las indicaciones de diseño.");
