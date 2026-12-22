import assert from "node:assert/strict";
import {
  brandAccent,
  artHeight,
  directArt,
  drawScene,
  photoCrop,
  type Scene,
} from "../src/lib/artDirection";
import type { Channel } from "../src/lib/types";

const software = { id: "os", slug: "bravat" };
const homes = { id: "casa", slug: "grupo-corca" };
const call = "Prueba Bravat 14 días gratis · $0 hoy en bravat.app";
function carousel(brand_id: string, pages: string[], cta = "") {
  return {
    brand_id,
    format: "carousel" as const,
    cta,
    title: pages[0],
    script: pages
      .map(
        (p, i) =>
          "Lámina " +
          (i + 1) +
          ". Texto: " +
          p +
          " Indicación visual: Evita imprimir esta instrucción.",
      )
      .join(" "),
  };
}
const campaign = carousel(
  software.id,
  [
    "¿Tu inmobiliaria depende de que estés pegado al WhatsApp para saber qué pasó con cada cliente?",
    "¿Conoces tus gastos? Conoce las finanzas de tu inmobiliaria.",
    "Organiza los documentos para la firma del contrato.",
    "Centraliza tu operación. " + call,
  ],
  call,
);
const scenes = directArt(campaign, software);
const palette = ["#3089ba", "#17324b", "#ffffff"];
const inspired = directArt(
  { ...campaign, brief: { Composición: "Contraste", Acento: "#000000" } },
  { ...software, palette },
);
assert.ok(
  inspired.every(
    (s) => s.composition === "Contraste" && s.accent === "#17324b",
  ),
);
assert.equal(brandAccent({ ...software, palette }, "#62a5e0"), "#3089ba");
assert.equal(brandAccent({ ...software, palette }, "url(x)"), "#3089ba");
assert.deepEqual(
  scenes.map((s) => s.chapter),
  ["cover", "inside", "inside", "end"],
);
assert.deepEqual(
  scenes.slice(0, 3).map((s) => s.image),
  [
    "/assets/ui-crm.webp",
    "/assets/ui-finanzas.webp",
    "/assets/ui-contratos.webp",
  ],
);
assert.ok(
  scenes.every(
    (s) => !s.text.includes("imprimir") && !s.image.includes("corca"),
  ),
);
assert.equal(scenes.at(-1)?.closing, call);
assert.deepEqual(directArt(campaign, homes), []);
const custom = directArt(
  campaign,
  software,
  "https://images.invalid/propia.jpg",
);
assert.ok(
  custom.every((s) => s.kind === "custom" && s.image.endsWith("/propia.jpg")),
);
assert.deepEqual(
  custom.map((s) => s.text),
  scenes.map((s) => s.text),
);
const listing = carousel(homes.id, [
  "¿Qué necesitas saber antes de una visita?",
  "Revisa los documentos y pide la ficha.",
  "Explora la zona y la colonia.",
  "Conoce al asesor que acompañará a tu familia.",
]);
const images = directArt(listing, homes);
assert.deepEqual(
  images.map((s) => s.photoIndex),
  [0, 1, 2, 3],
);
assert.ok(images.every((s) => s.image === "/assets/corca-editorial.webp"));
for (let i = 0; i < 4; i++) {
  const crop = photoCrop({ naturalWidth: 1536, naturalHeight: 1024 }, i, {
    w: 1080,
    h: 414,
  });
  assert.ok(crop.x > (i % 2) * 768 && crop.y > Math.floor(i / 2) * 512);
  assert.ok(
    crop.x + crop.w < ((i % 2) + 1) * 768 &&
      crop.y + crop.h < (Math.floor(i / 2) + 1) * 512,
  );
  assert.ok(Math.abs(crop.w / crop.h - 1080 / 414) < 1e-8);
}
assert.equal(artHeight("text_post", "facebook"), 1080);
assert.equal(artHeight("carousel", "gbp"), 1080);
assert.equal(artHeight("carousel", "instagram"), 1350);
assert.equal(artHeight("carousel", "tiktok"), 1920);
assert.equal(artHeight("reel_video", "instagram"), 1920);

// Espía del dibujo. Comprueba que se preservan las frases, se pinta cada
// imagen y se incluye el logo aun al cambiar de formato o usar fotos propias.
function composition(scene: Scene, channel: Channel, tall: boolean) {
  const h = artHeight("carousel", channel);
  const logo = {
    naturalWidth: scene.corca ? 600 : 2522,
    naturalHeight: scene.corca ? 600 : 708,
  } as HTMLImageElement;
  const panoramic =
    !tall &&
    scene.kind === "screen" &&
    /ui-(crm|revision)\.webp$/.test(scene.image);
  const pic = {
    naturalWidth: tall ? 900 : 1536,
    naturalHeight: panoramic ? 185 : 1024,
  } as HTMLImageElement;
  const gradient = () => ({ addColorStop() {} });
  const words: string[] = [];
  const files: HTMLImageElement[] = [];
  const pen = {
    canvas: { width: 1080, height: h },
    font: "",
    textAlign: "left",
    save() {},
    restore() {},
    beginPath() {},
    clip() {},
    roundRect() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    fillRect() {},
    stroke() {},
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    measureText(value: string) {
      return {
        width: Number.parseFloat(this.font.split(" ")[1]) * 0.54 * value.length,
      };
    },
    fillText(value: string, x: number, y: number) {
      const w = this.measureText(value).width;
      assert.ok(x >= 0 && y >= 0 && y < h);
      assert.ok(this.textAlign === "right" ? x - w >= 0 : x + w <= 1080);
      if (
        !/^\d{2}$/.test(value) &&
        value !== "Grupo Corca" &&
        value !== "Imagen ilustrativa" &&
        value !== "Datos de ejemplo"
      )
        words.push(value);
    },
    drawImage(file: HTMLImageElement, ...args: number[]) {
      const [x, y, w, height] = args.slice(-4);
      assert.ok(x >= 0 && y >= 0 && x + w <= 1080.01 && y + height <= h + 0.01);
      if (args.length === 8) {
        const [sx, sy, sw, sh] = args;
        assert.ok(
          sx >= 0 &&
            sy >= 0 &&
            sx + sw <= file.naturalWidth + 0.01 &&
            sy + sh <= file.naturalHeight + 0.01,
        );
        assert.ok(Math.abs(sw / sh - w / height) < 1e-8);
      }
      files.push(file);
    },
  };
  drawScene(pen as unknown as CanvasRenderingContext2D, pic, logo, scene);
  assert.ok(files.includes(pic) && files.includes(logo));
  assert.equal(files.filter((file) => file === pic).length, panoramic ? 2 : 1);
  assert.equal(words.join(" "), scene.text);
}
for (const channel of ["facebook", "gbp", "instagram", "tiktok"] as const) {
  for (const scene of [
    ...images,
    ...custom,
    ...scenes,
    ...["revision", "rentas"].map((name) => ({
      ...scenes[0],
      image: "/assets/ui-" + name + ".webp",
    })),
  ]) {
    for (const compositionName of [
      "Ventana",
      "Contraste",
      "Editorial",
    ] as const) {
      composition({ ...scene, composition: compositionName }, channel, false);
      composition({ ...scene, composition: compositionName }, channel, true);
    }
    composition(
      {
        ...scene,
        text: "Pregunta por las condiciones y confirma los detalles antes de agendar. "
          .repeat(3)
          .trim(),
        closing: "",
      },
      channel,
      true,
    );
  }
}
assert.throws(
  () => composition({ ...scenes[0], text: "m".repeat(300) }, "gbp", false),
  RangeError,
);
console.log(
  "✓ Composición por tema, recortes independientes, altura por canal, logo y texto íntegro en las láminas.",
);
