import sharp, { type OverlayOptions, type Sharp } from "sharp";
import {
  dimensionsForFormat,
  pickReadableTextColor,
  renderHtmlTailwindLayout,
} from "../agents/layoutCoder";
import type { ArtDirectorSpec, BrandDesignTokens } from "../types";

export type RenderedArtwork = {
  png: Buffer;
  width: number;
  height: number;
  html: string;
  engine: "sharp-svg";
  contrastRatio: number;
};

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && candidate.length > maxCharsPerLine) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

/**
 * Motor server-side de renderizado PNG de alta resolución compatible con Vercel Free Tier.
 * Compone Capa 1 (fondo fotográfico/editorial) + scrim de contraste calculado +
 * Capa 2 (tipografía vectorial nítida y logo real) en un PNG exacto listo para publicar.
 */
export async function renderArtworkToPng(params: {
  spec: ArtDirectorSpec;
  tokens: BrandDesignTokens;
  brandName: string;
  backgroundBuffer?: Buffer | null;
  logoBuffer?: Buffer | null;
}): Promise<RenderedArtwork> {
  const { spec, tokens, brandName, backgroundBuffer, logoBuffer } = params;
  const { width, height } = dimensionsForFormat(spec.format);

  const backgroundDataUrl = backgroundBuffer
    ? `data:image/png;base64,${backgroundBuffer.toString("base64")}`
    : null;
  const logoDataUrl = logoBuffer
    ? `data:image/png;base64,${logoBuffer.toString("base64")}`
    : null;

  const { html, contrast } = renderHtmlTailwindLayout(spec, tokens, {
    backgroundDataUrl,
    logoDataUrl,
    brandName,
  });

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
  const { textColor } = pickReadableTextColor(baseBg, ink);

  const contentX = safe.left;
  const contentW = width - safe.left - safe.right;
  const isWide = spec.format === "1200x627";

  const headlineFontSize = isWide
    ? 50
    : spec.layout_type === "bold_typography_card"
      ? 72
      : 60;
  const subFontSize = isWide ? 24 : 28;
  const headlineLines = wrapLines(
    spec.copy_slots.headline,
    isWide ? 32 : 22,
    4,
  );
  const subLines = wrapLines(spec.copy_slots.subheadline, isWide ? 56 : 40, 3);

  const eyebrowY = Math.round(height * (isWide ? 0.28 : 0.3));
  const headlineStartY = eyebrowY + (isWide ? 56 : 74);
  const headlineLineHeight = Math.round(headlineFontSize * 1.14);
  const subStartY =
    headlineStartY + headlineLines.length * headlineLineHeight + 28;
  const subLineHeight = Math.round(subFontSize * 1.38);

  const ctaY = height - safe.bottom - 76;
  const ctaText = spec.copy_slots.cta;
  const ctaWidth = Math.min(contentW, Math.max(260, ctaText.length * 15 + 88));

  const overlaySvg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${baseBg}" stop-opacity="${backgroundBuffer ? (isDarkHero ? 0.78 : 0.86) : 1}" />
      <stop offset="65%" stop-color="${isDarkHero ? primaryDark : "#ffffff"}" stop-opacity="${backgroundBuffer ? 0.72 : 1}" />
      <stop offset="100%" stop-color="${primary}" stop-opacity="${backgroundBuffer ? 0.35 : 0.16}" />
    </linearGradient>
    <radialGradient id="halo" cx="86%" cy="14%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.28" />
      <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="ctaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${primary}" />
      <stop offset="100%" stop-color="${primaryDark}" />
    </linearGradient>
  </defs>

  <rect width="${width}" height="${height}" fill="url(#bgGrad)" />
  <rect width="${width}" height="${height}" fill="url(#halo)" />

  ${
    spec.layout_type === "editorial_split"
      ? `<rect x="${contentX}" y="${eyebrowY - 40}" width="96" height="8" rx="4" fill="${primary}" />`
      : ""
  }

  ${
    !logoBuffer
      ? `<text x="${contentX}" y="${safe.top + 38}" font-family="${escapeXml(displayFont)}, Arial, sans-serif" font-size="30" font-weight="800" fill="${isDarkHero ? "#ffffff" : ink}">${escapeXml(brandName)}</text>`
      : ""
  }

  <text x="${width - safe.right}" y="${safe.top + 34}" text-anchor="end" font-family="${escapeXml(bodyFont)}, Arial, sans-serif" font-size="16" font-weight="600" letter-spacing="3" fill="${textColor}" opacity="0.55">${escapeXml(spec.format)}</text>

  <text x="${contentX}" y="${eyebrowY}" font-family="${escapeXml(bodyFont)}, Arial, sans-serif" font-size="19" font-weight="700" letter-spacing="3.2" fill="${isDarkHero ? accent : primary}">${escapeXml(spec.copy_slots.eyebrow.toUpperCase())}</text>

  ${headlineLines
    .map(
      (line, idx) =>
        `<text x="${contentX}" y="${headlineStartY + idx * headlineLineHeight}" font-family="${escapeXml(displayFont)}, Arial, sans-serif" font-size="${headlineFontSize}" font-weight="800" fill="${textColor}">${escapeXml(line)}</text>`,
    )
    .join("\n  ")}

  ${subLines
    .map(
      (line, idx) =>
        `<text x="${contentX}" y="${subStartY + idx * subLineHeight}" font-family="${escapeXml(bodyFont)}, Arial, sans-serif" font-size="${subFontSize}" font-weight="500" fill="${textColor}" opacity="0.86">${escapeXml(line)}</text>`,
    )
    .join("\n  ")}

  <line x1="${contentX}" y1="${ctaY - 28}" x2="${width - safe.right}" y2="${ctaY - 28}" stroke="${isDarkHero ? "#ffffff" : primary}" stroke-opacity="0.22" stroke-width="2" />

  <rect x="${contentX}" y="${ctaY}" width="${ctaWidth}" height="68" rx="18" fill="url(#ctaGrad)" />
  <text x="${contentX + 32}" y="${ctaY + 42}" font-family="${escapeXml(bodyFont)}, Arial, sans-serif" font-size="22" font-weight="700" fill="#ffffff">${escapeXml(ctaText)} →</text>

  <text x="${width - safe.right}" y="${ctaY + 42}" text-anchor="end" font-family="${escapeXml(bodyFont)}, Arial, sans-serif" font-size="18" font-weight="600" fill="${textColor}" opacity="0.7">${escapeXml(brandName)}</text>
</svg>`.trim();

  const composites: OverlayOptions[] = [
    { input: Buffer.from(overlaySvg, "utf8"), top: 0, left: 0 },
  ];

  if (logoBuffer) {
    const resizedLogo = await sharp(logoBuffer)
      .resize({ width: 220, height: 64, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    composites.push({
      input: resizedLogo,
      top: safe.top,
      left: safe.left,
    });
  }

  let basePipeline: Sharp;
  if (backgroundBuffer) {
    basePipeline = sharp(backgroundBuffer).resize(width, height, {
      fit: "cover",
      position: "centre",
    });
  } else {
    basePipeline = sharp({
      create: {
        width,
        height,
        channels: 4,
        background: baseBg,
      },
    });
  }

  const png = await basePipeline.composite(composites).png({ compressionLevel: 9 }).toBuffer();

  return {
    png,
    width,
    height,
    html,
    engine: "sharp-svg",
    contrastRatio: contrast,
  };
}
