import { ExternalLink, Globe2 } from "lucide-react";
import type { Piece } from "../lib/types";
import { z } from "zod";
import styles from "./ResearchSources.module.css";

import { publicPage } from "../lib/publicPage";
const url = z.string().refine((s) => publicPage(s) === s);
const receipt = z.object({
  sources: z.array(url),
  unread: z.array(url),
  theme: z.string(),
  missedAt: z.string().optional(),
});
function label(raw: string) {
  const u = new URL(raw);
  if (u.hostname !== "www.behance.net") return u.hostname.replace(/^www\./, "");
  const tag = u.pathname.split("/").at(-1) || "Proyecto";
  try {
    return "Behance · " + decodeURIComponent(tag).replace(/-/g, " ");
  } catch {
    return "Behance";
  }
}
export function ResearchSources({ piece }: { piece: Piece }) {
  const field = piece.brief?.["Fuentes consultadas"];
  const date = piece.brief?.["Consulta en línea"];
  if (!field || !date || !Number.isFinite(Date.parse(date))) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(field);
  } catch {
    return null;
  }
  const data = receipt.safeParse(raw);
  if (!data.success) return null;
  const { sources, unread, theme, missedAt } = data.data;
  const stamp = new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Tijuana",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
  return (
    <details className={styles.sources}>
      <summary>
        <Globe2 size={16} />
        {sources.length
          ? "Fuentes en línea (" + sources.length + ")"
          : "Sin fuentes confirmadas"}
      </summary>
      <small>{stamp} · Tijuana</small>
      {missedAt && (
        <p>
          La última corrección no confirmó nuevas fuentes. Se muestran las
          anteriores.
        </p>
      )}
      {sources.length > 0 && theme && <p>{theme}</p>}
      {!!sources.length && (
        <ul>
          {sources.map((link) => (
            <li key={link}>
              <a href={link} target="_blank" rel="noopener noreferrer">
                {label(link)} <ExternalLink size={13} />
              </a>
            </li>
          ))}
        </ul>
      )}
      {!!unread.length && (
        <p>Sin lectura confirmada · {unread.map(label).join(", ")}</p>
      )}
      {!sources.length && (
        <p>La propuesta se basó en los recursos disponibles en Studio.</p>
      )}
    </details>
  );
}
