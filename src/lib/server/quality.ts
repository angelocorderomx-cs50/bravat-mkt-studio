import {
  artHeight,
  brandAccent,
  compositions,
  directArt,
} from "../artDirection";
import { brandIssues } from "../brandRules";
import { logoReference } from "../logos";
import { postText } from "../postText";
import { slideTexts } from "../slideText";
import type { AgentKey, Brand, Piece } from "../types";
import type { ArtPlan, Idea } from "./gemini";
import type { VisualReference } from "./references";

type Control = [boolean, string];
type Grade = { score: number | null; preview: string; pending: string[] };
function grade(checks: Control[], comment: string): Grade {
  const pending = checks
    .filter(([ok]) => !ok)
    .map(([, criterion]) => criterion);
  const score = Math.round(
    ((checks.length - pending.length) * 100) / checks.length,
  );
  const confirmed = checks
    .filter(([ok]) => ok)
    .map(([, criterion]) => criterion);
  const summary = [
    confirmed.length ? "Se verificó " + confirmed.join(", ") + "." : "",
    pending.length ? "Revisar " + pending.join(", ") + "." : "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    score,
    pending,
    preview:
      "Calidad " +
      score +
      "/100 · " +
      (checks.length - pending.length) +
      " de " +
      checks.length +
      " controles. " +
      summary +
      " " +
      comment,
  };
}
const clean = (s: string) =>
  s.toLocaleLowerCase("es-MX").replace(/[^\p{L}\p{N}]/gu, "");
const varied = (s: string[]) =>
  s.length > 0 && new Set(s.map(clean)).size === s.length;
function sceneChecks(script: string): Control[] {
  return [
    [/(?:\d+\s*(?:s\b|seg)|\d+:\d{2})/iu.test(script), "tiempos"],
    [/escena|plano|encuadre/iu.test(script), "encuadres"],
    [/subt[ií]tulo|texto en pantalla/iu.test(script), "subtítulos"],
    [/logo|marca de agua/iu.test(script), "logo en pantalla"],
  ];
}

export function visualBrief(
  brand: Brand,
  plan: ArtPlan,
  refs: VisualReference[],
) {
  return {
    Composición: plan.composicion,
    ...(plan.titular ? { "Titular visual": plan.titular } : {}),
    "Plano visual":
      plan.composicion === "Libre" && plan.plano
        ? JSON.stringify(plan.plano)
        : "",
    Acento: brandAccent(brand, refs.find((r) => r.accent)?.accent),
    "Enfoque visual": plan.enfoque,
    "Adaptación de marca": plan.adaptacion,
    "Referencias consultadas": String(refs.length),
  };
}

// El porcentaje describe controles observables. Una puntuación alta no
// predice alcance, conversión ni autorización de publicación.
export function stageGrade(
  key: AgentKey,
  brand: Brand,
  output: Record<string, unknown>,
  initial: Partial<Piece> | undefined,
  revision: { criterio: string; mejora: string },
  plan?: ArtPlan,
) {
  const piece = { ...initial, ...output } as Partial<Piece>;
  const script = piece.script ?? "";
  const checks: Control[] = [
    [!brandIssues(brand, output as Partial<Piece>).length, "guía de marca"],
  ];
  if (key === "researcher") {
    const ideas = output.ideas as Idea[];
    checks.push(
      [varied(ideas.map((i) => i.title)), "variedad de títulos"],
      [varied(ideas.map((i) => i.hook_suggestion)), "ganchos distintos"],
      [ideas.every((i) => i.summary.length >= 28), "contexto por idea"],
    );
  } else if (key === "director") {
    checks.push(
      [
        Boolean(piece.brief?.audiencia && piece.brief?.mensaje),
        "audiencia y mensaje",
      ],
      [
        Boolean(piece.brief?.estructura && piece.brief?.cierre),
        "estructura y cierre",
      ],
      [Boolean(plan), "dirección visual"],
      [(piece.title ?? "").split(/\s+/u).length <= 12, "brevedad del título"],
    );
  } else if (
    key === "video" ||
    (key === "creator" && piece.format === "reel_video")
  ) {
    checks.push(...sceneChecks(script));
  } else if (key === "creator") {
    const slides = slideTexts({
      script,
      format: piece.format ?? "single_image",
      title: piece.title ?? "",
    });
    checks.push(
      [
        slides.length >= (piece.format === "carousel" ? 2 : 1),
        "estructura de láminas",
      ],
      [
        (slides[0]?.split(/\s+/u).length ?? 999) <= 9,
        "gancho de hasta nueve palabras",
      ],
      [
        slides.every((t) => t.length <= 120),
        "texto de hasta 120 caracteres por lámina",
      ],
    );
  } else if (key === "copy") {
    checks.push(
      [varied(Object.values(piece.copy_by_channel ?? {})), "textos distintos"],
      [varied(Object.values(piece.hooks_ab ?? {})), "ganchos A/B"],
      [Boolean(piece.cta?.trim()), "cierre"],
      [varied(piece.hashtags ?? []), "etiquetas únicas"],
    );
  } else if (key === "designer") {
    checks.push(
      [Boolean(plan), "composición"],
      [Boolean(logoReference(brand)), "logo de marca"],
      [
        /contraste|legibilidad|tipograf/iu.test(String(output.design_notes)),
        "legibilidad",
      ],
    );
  }
  const title = String(
    output.title ??
      output.script ??
      output.cta ??
      output.design_notes ??
      "Tres ideas propuestas",
  ).slice(0, 140);
  return grade(
    checks,
    [revision.criterio, revision.mejora, plan?.adaptacion, title]
      .filter(Boolean)
      .join(" · "),
  );
}

type Draft = Pick<
  Piece,
  | "brief"
  | "title"
  | "brand_id"
  | "script"
  | "channels"
  | "format"
  | "cta"
  | "copy_by_channel"
  | "hashtags"
>;
export function productionGrades(brand: Brand, p: Draft) {
  const slides = directArt(p, brand);
  const visual = grade(
    [
      [Boolean(logoReference(brand)), "logo de la marca"],
      [compositions.some((c) => c === p.brief["Composición"]), "composición"],
      [
        Boolean(slides.length) &&
          slides.every((s) => s.image.startsWith("/assets/")),
        "imágenes propias",
      ],
      [
        p.format !== "carousel" ||
          (slides.length >= 2 && slides.every((s) => s.text.length <= 120)),
        "estructura de carrusel",
      ],
      [
        p.channels.every((c) =>
          [1080, 1350, 1920].includes(artHeight(p.format, c)),
        ),
        "formatos por canal",
      ],
    ],
    [
      p.brief["Composición"],
      p.brief["Adaptación de marca"],
      (p.brief["Referencias consultadas"] ?? 0) +
        " referencias. Revisión del plan visual, pendiente de vista previa.",
    ]
      .filter(Boolean)
      .join(" · "),
  );
  const video =
    p.format === "reel_video"
      ? grade(
          sceneChecks(p.script),
          "Se revisó el guion. El archivo de video requiere revisión humana.",
        )
      : {
          score: null,
          pending: [],
          preview: "No aplica · La pieza no requiere guion de video.",
        };
  const texts = p.channels.map((c) => postText(p as Piece, c));
  const smm = grade(
    [
      [texts.every((t) => !!t.trim()), "texto de cada canal"],
      [varied(texts), "adaptación por canal"],
      [
        texts.every(
          (t, i) => t.length <= (p.channels[i] === "gbp" ? 1500 : 2200),
        ),
        "longitud del texto final",
      ],
      [!brandIssues(brand, p).length, "guía de marca"],
      [
        Boolean(p.cta) &&
          texts.every((t) => t.toLowerCase().includes(p.cta.toLowerCase())),
        "llamado a la acción",
      ],
    ],
    "Verificación previa de " +
      texts.length +
      " canales. No se envió ninguna publicación.",
  );
  return { designer: visual, video, smm };
}
