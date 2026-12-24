import type { ArtDirectorSpec, BrandDesignTokens } from "../types";

export type CanvasDimensions = { width: number; height: number };

export function dimensionsForFormat(
  format: ArtDirectorSpec["format"],
): CanvasDimensions {
  switch (format) {
    case "4:5":
      return { width: 1080, height: 1350 };
    case "9:16":
      return { width: 1080, height: 1920 };
    case "1200x627":
      return { width: 1200, height: 627 };
    case "1:1":
    default:
      return { width: 1080, height: 1080 };
  }
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return [23, 50, 75];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Calcula ratio de contraste WCAG 2.1 entre dos colores hex.
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function pickReadableTextColor(
  backgroundHex: string,
  inkHex = "#17324b",
): { textColor: string; ratio: number } {
  const darkRatio = contrastRatio(backgroundHex, inkHex);
  const lightRatio = contrastRatio(backgroundHex, "#ffffff");
  return darkRatio >= lightRatio
    ? { textColor: inkHex, ratio: darkRatio }
    : { textColor: "#ffffff", ratio: lightRatio };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export type LayoutRenderOptions = {
  backgroundDataUrl?: string | null;
  logoDataUrl?: string | null;
  brandName: string;
};

/**
 * Paso B (Capa 2 — Agente Maquetador UI/Graphic Coder):
 * Genera un documento HTML + Tailwind CSS autocontenido pixel-perfect con dimensiones exactas,
 * fuentes reales de brand_design_tokens, logo real y overlays de contraste calculados.
 */
export function renderHtmlTailwindLayout(
  spec: ArtDirectorSpec,
  tokens: BrandDesignTokens,
  options: LayoutRenderOptions,
): {
  html: string;
  width: number;
  height: number;
  contrast: number;
  overlayOpacity: number;
} {
  const { width, height } = dimensionsForFormat(spec.format);
  const primary = tokens.primary_colors.primary ?? "#3089ba";
  const primaryDark = tokens.primary_colors.primary_dark ?? "#2474a1";
  const ink = tokens.primary_colors.ink ?? "#17324b";
  const surface = tokens.primary_colors.surface ?? "#f6fafe";
  const accent = tokens.primary_colors.accent ?? "#50bbdf";

  const displayFont = tokens.typography.display_font ?? "Plus Jakarta Sans";
  const bodyFont = tokens.typography.body_font ?? "Inter";
  const safe = tokens.safe_zones[spec.format] ?? {
    top: spec.composition_grid.margins_px,
    right: spec.composition_grid.margins_px,
    bottom: spec.composition_grid.margins_px,
    left: spec.composition_grid.margins_px,
  };

  const isDarkHero = spec.layout_type === "minimalist_photo_hero";
  const baseBg = isDarkHero ? ink : surface;
  const { textColor, ratio } = pickReadableTextColor(baseBg, ink);
  const overlayOpacity = isDarkHero ? 0.72 : options.backgroundDataUrl ? 0.84 : 0;

  const alignClass =
    spec.composition_grid.alignment === "center"
      ? "items-center text-center"
      : spec.composition_grid.alignment === "right"
        ? "items-end text-right"
        : "items-start text-left";

  const googleFontsUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(displayFont)}:wght@600;700;800&family=${encodeURIComponent(bodyFont)}:wght@400;500;600;700&display=swap`;
  const logoSrc = options.logoDataUrl || tokens.logo_url || "";
  const logoMarkup = logoSrc
    ? `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(options.brandName)}" class="h-14 w-auto object-contain" />`
    : `<span class="text-2xl font-extrabold tracking-tight" style="color:${isDarkHero ? "#ffffff" : ink}">${escapeHtml(options.brandName)}</span>`;

  const bgLayer = options.backgroundDataUrl
    ? `<img src="${escapeHtml(options.backgroundDataUrl)}" alt="" class="absolute inset-0 h-full w-full object-cover" />
       <div class="absolute inset-0" style="background: linear-gradient(135deg, ${baseBg}${Math.round(overlayOpacity * 255).toString(16).padStart(2, "0")} 0%, ${baseBg}cc 55%, ${primary}33 100%);"></div>`
    : `<div class="absolute inset-0" style="background: radial-gradient(circle at 85% 15%, ${accent}33 0%, transparent 55%), linear-gradient(160deg, ${baseBg} 0%, ${isDarkHero ? primaryDark : "#ffffff"} 100%);"></div>`;

  const headlineSize =
    spec.format === "1200x627"
      ? "text-[52px] leading-[1.06]"
      : spec.layout_type === "bold_typography_card"
        ? "text-[76px] leading-[1.04]"
        : "text-[64px] leading-[1.08]";

  const splitAccentBlock =
    spec.layout_type === "editorial_split"
      ? `<div class="w-24 h-2 rounded-full mb-8" style="background:${primary}"></div>`
      : spec.layout_type === "ui_mockup_overlay"
        ? `<div class="inline-flex items-center gap-3 px-5 py-2.5 rounded-full text-lg font-semibold mb-8 border" style="background:#ffffff;border-color:${primary}33;color:${ink}">
             <span class="w-2.5 h-2.5 rounded-full" style="background:${primary}"></span>
             ${escapeHtml(spec.copy_slots.eyebrow)}
           </div>`
        : "";

  const eyebrowMarkup =
    spec.layout_type === "ui_mockup_overlay"
      ? ""
      : `<p class="text-[20px] font-bold uppercase tracking-[0.18em] mb-6" style="color:${isDarkHero ? accent : primary}">
           ${escapeHtml(spec.copy_slots.eyebrow)}
         </p>`;

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=${width}, initial-scale=1" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${googleFontsUrl}" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; width: ${width}px; height: ${height}px; overflow: hidden; font-family: '${bodyFont}', system-ui, sans-serif; }
    h1 { font-family: '${displayFont}', system-ui, sans-serif; }
  </style>
</head>
<body>
  <main
    data-layout="${spec.layout_type}"
    data-format="${spec.format}"
    class="relative flex flex-col justify-between overflow-hidden"
    style="width:${width}px;height:${height}px;padding:${safe.top}px ${safe.right}px ${safe.bottom}px ${safe.left}px;color:${textColor};"
  >
    ${bgLayer}
    <header class="relative z-10 flex items-center justify-between w-full">
      <div class="inline-flex items-center px-5 py-3 rounded-2xl" style="background:${isDarkHero ? "rgba(255,255,255,0.92)" : "transparent"}">
        ${logoMarkup}
      </div>
      <span class="text-sm font-semibold uppercase tracking-[0.2em] opacity-65">${escapeHtml(spec.format)}</span>
    </header>

    <section class="relative z-10 flex flex-col ${alignClass} max-w-[88%] my-auto">
      ${splitAccentBlock}
      ${eyebrowMarkup}
      <h1 class="${headlineSize} font-extrabold tracking-tight mb-7" style="color:${textColor}">
        ${escapeHtml(spec.copy_slots.headline)}
      </h1>
      <p class="text-[28px] leading-[1.38] font-medium max-w-[92%] opacity-85" style="color:${textColor}">
        ${escapeHtml(spec.copy_slots.subheadline)}
      </p>
    </section>

    <footer class="relative z-10 flex items-center justify-between w-full pt-8 border-t" style="border-color:${isDarkHero ? "rgba(255,255,255,0.2)" : `${primary}29`}">
      <div class="inline-flex items-center gap-3 px-7 py-4 rounded-2xl text-[22px] font-bold text-white shadow-lg" style="background:linear-gradient(135deg, ${primary} 0%, ${primaryDark} 100%)">
        <span>${escapeHtml(spec.copy_slots.cta)}</span>
        <span aria-hidden="true">→</span>
      </div>
      <span class="text-[18px] font-semibold opacity-70">${escapeHtml(options.brandName)}</span>
    </footer>
  </main>
</body>
</html>`;

  return { html, width, height, contrast: ratio, overlayOpacity };
}
