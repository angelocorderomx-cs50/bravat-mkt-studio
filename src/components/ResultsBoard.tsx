"use client";

import { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  ResponsiveContainer,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Eye,
  MousePointerClick,
  ShieldCheck,
  Globe,
  Sparkles,
  Download,
  Code2,
  CheckCircle2,
  XCircle,
  ExternalLink,
  LoaderCircle,
  Palette,
  Radar,
} from "lucide-react";
import { Heading, Social, useStudio } from "./ui";
import { Dropdown } from "./Dropdown";
import {
  channels,
  colors,
  dateLabel,
  keys,
  roles,
} from "../lib/studio";
import type {
  AgentKey,
  ArtDirectorSpec,
  ArtLayoutType,
  CriticRole,
} from "../lib/types";
import styles from "./ResultsBoard.module.css";

const n = (v: number) => v.toLocaleString("es-MX");

const roleLabel = (role: CriticRole) => {
  if (role === "art_director") return "Director de Arte";
  if (role === "layout_coder") return "Maquetador HTML";
  if (role === "critic") return "Agente Crítico";
  return roles[role as AgentKey] ?? role;
};

const formatOptions = [
  { value: "4:5", label: "Instagram / Feed (4:5 · 1080×1350)" },
  { value: "1:1", label: "Anuncio cuadrado (1:1 · 1080×1080)" },
  { value: "9:16", label: "Reel / Story (9:16 · 1080×1920)" },
  { value: "1200x627", label: "LinkedIn / Meta Ad (1200×627)" },
];

const layoutOptions: { value: ArtLayoutType; label: string }[] = [
  { value: "editorial_split", label: "Editorial dividido" },
  { value: "bold_typography_card", label: "Tarjeta tipográfica bold" },
  { value: "ui_mockup_overlay", label: "Mockup UI + overlay" },
  { value: "minimalist_photo_hero", label: "Hero fotográfico minimalista" },
];

const statusFilterOptions = [
  { value: "all", label: "Todas las evaluaciones" },
  { value: "passed", label: "Aprobadas (≥ 8.5)" },
  { value: "rejected", label: "Rechazadas (< 8.5)" },
];

type RenderResult = {
  pngDataUrl: string;
  width: number;
  height: number;
  provider: string;
  html: string;
  spec: ArtDirectorSpec;
};

function buildDemoSvgDataUrl(
  brandName: string,
  headline: string,
  subheadline: string,
  cta: string,
  accent: string,
  format: "1:1" | "4:5" | "9:16" | "1200x627",
) {
  const dims =
    format === "4:5"
      ? { w: 1080, h: 1350 }
      : format === "9:16"
        ? { w: 1080, h: 1920 }
        : format === "1200x627"
          ? { w: 1200, h: 627 }
          : { w: 1080, h: 1080 };
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${dims.w}" height="${dims.h}" viewBox="0 0 ${dims.w} ${dims.h}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#17324b"/>
        <stop offset="100%" stop-color="${esc(accent)}"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <rect x="72" y="72" width="${dims.w - 144}" height="${dims.h - 144}" rx="32" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
    <text x="120" y="168" fill="#cce7f7" font-family="Inter, Arial, sans-serif" font-size="28" font-weight="700" letter-spacing="4">${esc(brandName.toUpperCase())}</text>
    <text x="120" y="${Math.round(dims.h * 0.42)}" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="64" font-weight="800">${esc(headline.slice(0, 38))}</text>
    <text x="120" y="${Math.round(dims.h * 0.52)}" fill="#e3f1fa" font-family="Inter, Arial, sans-serif" font-size="32" font-weight="400">${esc(subheadline.slice(0, 62))}</text>
    <rect x="120" y="${dims.h - 210}" width="360" height="78" rx="18" fill="#ffffff"/>
    <text x="300" y="${dims.h - 160}" text-anchor="middle" fill="#17324b" font-family="Inter, Arial, sans-serif" font-size="28" font-weight="700">${esc(cta.slice(0, 24))}</text>
  </svg>`;
  return {
    url: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg),
    width: dims.w,
    height: dims.h,
  };
}

export function ResultsBoard() {
  const {
    brand,
    pieces,
    metrics,
    criticLogs,
    competitorIntel,
    designTokens,
    demo,
    open,
    notify,
  } = useStudio();

  const [criticFilter, setCriticFilter] = useState("all");
  const [selectedPieceId, setSelectedPieceId] = useState(
    () => pieces[0]?.id ?? "",
  );
  const [format, setFormat] = useState<"1:1" | "4:5" | "9:16" | "1200x627">(
    "4:5",
  );
  const [layout, setLayout] = useState<ArtLayoutType>("editorial_split");
  const [generateBg, setGenerateBg] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [renderResult, setRenderResult] = useState<RenderResult | null>(null);
  const [showCode, setShowCode] = useState(false);

  const totals = useMemo(() => {
    let impressions = 0;
    let reach = 0;
    let clicks = 0;
    let leads = 0;
    let interactions = 0;
    for (const m of metrics) {
      impressions += m.impressions;
      reach += m.reach;
      clicks += m.clicks;
      leads += m.leads_generated;
      interactions += m.likes + m.comments + m.shares;
    }
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
    return { impressions, reach, clicks, leads, interactions, ctr };
  }, [metrics]);

  const criticStats = useMemo(() => {
    if (!criticLogs.length) {
      return { avg: 0, passRate: 0, webRatio: 0, total: 0 };
    }
    const total = criticLogs.length;
    const avg =
      criticLogs.reduce((acc, log) => acc + Number(log.score || 0), 0) / total;
    const passed = criticLogs.filter((l) => l.passed).length;
    const webGrounded = criticLogs.filter(
      (l) =>
        l.feedback?.uses_real_web_data || (l.web_sources_used?.length ?? 0) > 0,
    ).length;
    return {
      avg,
      passRate: (passed / total) * 100,
      webRatio: (webGrounded / total) * 100,
      total,
    };
  }, [criticLogs]);

  const channelChartData = useMemo(() => {
    return keys.map((c) => {
      const rows = metrics.filter((m) => m.channel === c);
      return {
        channel: channels[c],
        key: c,
        impresiones: rows.reduce((s, r) => s + r.impressions, 0),
        clics: rows.reduce((s, r) => s + r.clicks, 0),
        leads: rows.reduce((s, r) => s + r.leads_generated, 0),
        color: colors[c],
      };
    });
  }, [metrics]);

  const piecePerformance = useMemo(() => {
    const map = new Map<
      string,
      { impressions: number; clicks: number; leads: number; interactions: number }
    >();
    for (const m of metrics) {
      const prev = map.get(m.piece_id) ?? {
        impressions: 0,
        clicks: 0,
        leads: 0,
        interactions: 0,
      };
      prev.impressions += m.impressions;
      prev.clicks += m.clicks;
      prev.leads += m.leads_generated;
      prev.interactions += m.likes + m.comments + m.shares;
      map.set(m.piece_id, prev);
    }
    return pieces
      .map((p) => ({
        piece: p,
        stats: map.get(p.id) ?? {
          impressions: 0,
          clicks: 0,
          leads: 0,
          interactions: 0,
        },
      }))
      .sort((a, b) => b.stats.leads - a.stats.leads || b.stats.clicks - a.stats.clicks)
      .slice(0, 8);
  }, [pieces, metrics]);

  const filteredLogs = useMemo(() => {
    return criticLogs.filter((log) => {
      if (criticFilter === "passed") return log.passed;
      if (criticFilter === "rejected") return !log.passed;
      return true;
    });
  }, [criticLogs, criticFilter]);

  const activePiece =
    pieces.find((p) => p.id === selectedPieceId) ?? pieces[0] ?? null;

  const pieceOptions = useMemo(
    () =>
      pieces.map((p) => ({
        value: p.id,
        label: p.title.length > 52 ? p.title.slice(0, 52) + "…" : p.title,
      })),
    [pieces],
  );

  async function handleRenderArtwork() {
    if (!activePiece) {
      notify("No hay piezas disponibles para renderizar.", true);
      return;
    }
    setRendering(true);
    try {
      const headline = activePiece.title;
      const subheadline =
        activePiece.brief?.angle ||
        activePiece.goal ||
        "Operación inmobiliaria clara desde WhatsApp.";
      const cta = activePiece.cta || brand.approved_ctas[0] || "Solicita demo";

      if (demo) {
        const accent = brand.palette[0] || "#3089ba";
        const preview = buildDemoSvgDataUrl(
          brand.name,
          headline,
          subheadline,
          cta,
          accent,
          format,
        );
        setRenderResult({
          pngDataUrl: preview.url,
          width: preview.width,
          height: preview.height,
          provider: "Vista previa demo local",
          html: `<div class="w-[${preview.width}px] h-[${preview.height}px] bg-[#17324b] text-white p-16 flex flex-col justify-between">\n  <span class="uppercase tracking-widest text-sky-200">${brand.name}</span>\n  <h1 class="text-6xl font-bold">${headline}</h1>\n  <p class="text-2xl text-sky-100">${subheadline}</p>\n  <div class="inline-flex px-8 py-4 rounded-2xl bg-white text-[#17324b] font-bold">${cta}</div>\n</div>`,
          spec: {
            layout_type: layout,
            format,
            visual_hierarchy: {
              second_1: headline,
              second_2: subheadline,
              second_3: cta,
            },
            composition_grid: {
              margins_px: 72,
              whitespace_percent: 34,
              alignment: "left",
            },
            background_asset_prompt:
              "Clean editorial studio gradient with soft architectural depth, zero text, zero logos.",
            copy_slots: {
              eyebrow: brand.name,
              headline,
              subheadline,
              cta,
            },
          },
        });
        notify("Vista previa generada en modo demo.");
        return;
      }

      const res = await fetch("/api/render/artwork", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brand_id: brand.id,
          format,
          layout_type: layout,
          generate_background: generateBg,
          response_format: "json",
          brief: {
            title: headline,
            angle: subheadline,
            pillar: activePiece.pillar,
            cta,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Error al renderizar el arte.");
      setRenderResult({
        pngDataUrl: "data:image/png;base64," + json.png_base64,
        width: json.width,
        height: json.height,
        provider: json.background_provider || "sharp-svg",
        html: json.html || "",
        spec: json.spec,
      });
      notify("Arte PNG de alta resolución generado.");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "No se pudo generar el arte PNG.",
        true,
      );
    } finally {
      setRendering(false);
    }
  }

  function handleDownload() {
    if (!renderResult) return;
    const a = document.createElement("a");
    a.href = renderResult.pngDataUrl;
    const ext = renderResult.pngDataUrl.startsWith("data:image/svg+xml")
      ? "svg"
      : "png";
    a.download = `${brand.slug}-${format.replace(":", "x")}-${layout}.${ext}`;
    a.click();
  }

  const swatches = designTokens?.primary_colors
    ? Object.entries(designTokens.primary_colors)
    : brand.palette.map((hex, i) => [`Color ${i + 1}`, hex] as [string, string]);

  return (
    <>
      <Heading
        title="Resultados y Control de Calidad"
        sub={`Métricas de campaña, auditoría del Agente Crítico y estudio PNG · ${brand.name}`}
      />

      <div className={styles.kpis}>
        <div className={"card " + styles.kpi}>
          <span>Impresiones y alcance</span>
          <strong>{n(totals.impressions)}</strong>
          <small>Alcance: {n(totals.reach)}</small>
          <span className={styles.tile}>
            <Eye size={19} aria-hidden />
          </span>
        </div>

        <div className={"card " + styles.kpi}>
          <span>Clics y prospectos</span>
          <strong>{n(totals.leads)}</strong>
          <small>
            {n(totals.clicks)} clics · CTR {totals.ctr.toFixed(1)}%
          </small>
          <span className={styles.tile}>
            <MousePointerClick size={19} aria-hidden />
          </span>
        </div>

        <div className={"card " + styles.kpi}>
          <span>Score del Crítico</span>
          <strong>
            {criticStats.total ? criticStats.avg.toFixed(1) : "—"}
          </strong>
          <small>
            {criticStats.total
              ? `${Math.round(criticStats.passRate)}% aprobadas (≥ 8.5)`
              : "Sin auditorías aún"}
          </small>
          <span className={styles.tile}>
            <ShieldCheck size={19} aria-hidden />
          </span>
        </div>

        <div className={"card " + styles.kpi}>
          <span>Respaldo web real</span>
          <strong>
            {criticStats.total ? `${Math.round(criticStats.webRatio)}%` : "—"}
          </strong>
          <small>{criticStats.total} revisiones auditadas</small>
          <span className={styles.tile}>
            <Globe size={19} aria-hidden />
          </span>
        </div>
      </div>

      <div className={styles.grid}>
        <section className="card">
          <div className={styles.bar}>
            <h2>Desempeño por canal</h2>
            <small>Impresiones, clics y prospectos</small>
          </div>
          {metrics.length ? (
            <div className={styles.chartWrap}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={channelChartData}
                  margin={{ top: 8, right: 12, bottom: 0, left: -12 }}
                >
                  <CartesianGrid
                    vertical={false}
                    stroke="#e4eff7"
                    strokeDasharray="3 5"
                  />
                  <XAxis
                    dataKey="channel"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: "#4d677e" }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#4d677e" }}
                  />
                  <Tooltip
                    content={({ active, payload }) =>
                      active && payload?.length ? (
                        <div className={styles.tooltip}>
                          <strong>{payload[0].payload.channel}</strong>
                          <span>
                            Impresiones: {n(payload[0].payload.impresiones)}
                          </span>
                          <span>Clics: {n(payload[0].payload.clics)}</span>
                          <span>Prospectos: {n(payload[0].payload.leads)}</span>
                        </div>
                      ) : null
                    }
                  />
                  <Bar
                    dataKey="clics"
                    name="Clics"
                    fill="#3089ba"
                    radius={[8, 8, 0, 0]}
                  />
                  <Bar
                    dataKey="leads"
                    name="Prospectos"
                    fill="#1a7a67"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className={styles.empty}>
              Aún no hay métricas registradas por canal para esta marca.
            </div>
          )}
        </section>

        <section className="card">
          <div className={styles.bar}>
            <h2>Top piezas por resultados</h2>
            <small>{piecePerformance.length} recientes</small>
          </div>
          {piecePerformance.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Pieza</th>
                    <th>Canales</th>
                    <th className={styles.num}>Clics</th>
                    <th className={styles.num}>Leads</th>
                  </tr>
                </thead>
                <tbody>
                  {piecePerformance.map(({ piece, stats }) => (
                    <tr key={piece.id}>
                      <td>
                        <button
                          type="button"
                          className={styles.pieceBtn}
                          onClick={() => open(piece)}
                        >
                          {piece.title.length > 44
                            ? piece.title.slice(0, 44) + "…"
                            : piece.title}
                        </button>
                      </td>
                      <td>
                        <span className="networks gap-1">
                          {piece.channels.map((c) => (
                            <Social key={c} c={c} />
                          ))}
                        </span>
                      </td>
                      <td className={styles.num}>{n(stats.clicks)}</td>
                      <td className={styles.num}>
                        <strong>{n(stats.leads)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={styles.empty}>Sin piezas con resultados aún.</div>
          )}
        </section>
      </div>

      <section className="card" style={{ marginBottom: "var(--gap)" }}>
        <div className={styles.bar}>
          <h2>Estudio de Arte PNG (Pipeline 3 Pasos)</h2>
          <small>Director de Arte → Fondo limpio → Maquetación + Render PNG</small>
        </div>
        <div className={styles.studioGrid}>
          <div>
            <div className={styles.field}>
              <label>Pieza base</label>
              <Dropdown
                label="Seleccionar pieza"
                value={activePiece?.id ?? ""}
                onChange={setSelectedPieceId}
                options={
                  pieceOptions.length
                    ? pieceOptions
                    : [{ value: "", label: "Sin piezas disponibles" }]
                }
              />
            </div>

            <div className={styles.field}>
              <label>Formato de salida</label>
              <Dropdown
                label="Formato de salida"
                value={format}
                onChange={(v) =>
                  setFormat(v as "1:1" | "4:5" | "9:16" | "1200x627")
                }
                options={formatOptions}
              />
            </div>

            <div className={styles.field}>
              <label>Composición editorial</label>
              <Dropdown
                label="Composición editorial"
                value={layout}
                onChange={(v) => setLayout(v as ArtLayoutType)}
                options={layoutOptions}
              />
            </div>

            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={generateBg}
                onChange={(e) => setGenerateBg(e.target.checked)}
              />
              <span>
                Generar fondo fotográfico limpio en Capa 1 (OpenAI / Gemini)
              </span>
            </label>

            <div className={styles.actionsRow}>
              <button
                type="button"
                className="primary"
                disabled={rendering || !activePiece}
                onClick={() => void handleRenderArtwork()}
              >
                {rendering ? (
                  <>
                    <LoaderCircle size={16} className="animate-spin" />
                    Renderizando…
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    Generar arte PNG
                  </>
                )}
              </button>

              {renderResult && (
                <>
                  <button
                    type="button"
                    className="btn"
                    onClick={handleDownload}
                  >
                    <Download size={16} />
                    Descargar
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setShowCode((v) => !v)}
                  >
                    <Code2 size={16} />
                    {showCode ? "Ocultar HTML" : "Ver HTML"}
                  </button>
                </>
              )}
            </div>

            {renderResult && (
              <p style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 10 }}>
                Resolución: {renderResult.width}×{renderResult.height}px · Motor:{" "}
                <strong>{renderResult.provider}</strong>
              </p>
            )}
          </div>

          <div>
            <div className={styles.previewBox}>
              {renderResult ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={renderResult.pngDataUrl}
                  alt="Vista previa del arte generado"
                  className={styles.previewImg}
                />
              ) : (
                <div className={styles.empty}>
                  <Sparkles size={24} />
                  <span>
                    Elige una pieza, formato y composición para renderizar un
                    PNG listo para publicar.
                  </span>
                </div>
              )}
            </div>
            {showCode && renderResult?.html && (
              <pre className={styles.codeBox}>{renderResult.html}</pre>
            )}
          </div>
        </div>
      </section>

      <section className="card" style={{ marginBottom: "var(--gap)" }}>
        <div className={styles.bar}>
          <h2>Auditoría del Agente Crítico (Critic Loop)</h2>
          <div className={styles.controls}>
            <Dropdown
              label="Filtrar auditorías"
              value={criticFilter}
              onChange={setCriticFilter}
              options={statusFilterOptions}
              align="end"
            />
          </div>
        </div>

        {filteredLogs.length ? (
          <div className={styles.criticList}>
            {filteredLogs.slice(0, 12).map((log) => (
              <article key={log.id} className={styles.criticItem}>
                <div className={styles.criticTop}>
                  <div className={styles.criticMeta}>
                    <strong>{roleLabel(log.agent_role)}</strong>
                    <span>· Iteración {log.iteration}</span>
                    <span>· {dateLabel(log.created_at, false, true)}</span>
                  </div>
                  <span
                    className={log.passed ? styles.scorePass : styles.scoreFail}
                  >
                    {log.passed ? (
                      <CheckCircle2 size={14} />
                    ) : (
                      <XCircle size={14} />
                    )}
                    {Number(log.score).toFixed(1)} / 10{" "}
                    {log.passed ? "Aprobado" : "Reintento"}
                  </span>
                </div>

                {log.feedback?.design_audit && (
                  <div className={styles.auditGrid}>
                    <div className={styles.auditCell}>
                      <span>Contraste</span>
                      <strong>{log.feedback.design_audit.contrast}</strong>
                    </div>
                    <div className={styles.auditCell}>
                      <span>Jerarquía visual</span>
                      <strong>
                        {log.feedback.design_audit.visual_hierarchy}
                      </strong>
                    </div>
                    <div className={styles.auditCell}>
                      <span>Densidad de texto</span>
                      <strong>{log.feedback.design_audit.text_density}</strong>
                    </div>
                  </div>
                )}

                {log.feedback?.fix_instructions?.length > 0 && (
                  <ul className={styles.fixList}>
                    {log.feedback.fix_instructions.map((fix, idx) => (
                      <li key={idx}>{fix}</li>
                    ))}
                  </ul>
                )}

                {log.web_sources_used?.length > 0 && (
                  <div className={styles.sources}>
                    {log.web_sources_used.map((url, idx) => (
                      <a
                        key={idx}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.sourceChip}
                      >
                        <ExternalLink size={12} />
                        {url.replace(/^https?:\/\//, "")}
                      </a>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className={styles.empty}>
            No hay registros del Agente Crítico para este filtro todavía.
          </div>
        )}
      </section>

      <div className={styles.twoCol}>
        <section className="card">
          <div className={styles.bar}>
            <h2>
              <Palette
                size={16}
                style={{ display: "inline", marginRight: 6 }}
              />
              Tokens de diseño de marca
            </h2>
            <small>{brand.name}</small>
          </div>
          <div className={styles.swatches}>
            {swatches.map(([label, hex]) => (
              <div key={label} className={styles.swatch}>
                <span
                  className={styles.swatchDot}
                  style={{ backgroundColor: hex }}
                />
                <span>
                  <strong>{label}</strong> · {hex}
                </span>
              </div>
            ))}
          </div>
          {designTokens?.typography && (
            <p style={{ fontSize: 13, color: "var(--ink-soft)", margin: "0 0 8px" }}>
              Tipografía:{" "}
              <strong>
                {designTokens.typography.display_font || "Plus Jakarta Sans"}
              </strong>{" "}
              / {designTokens.typography.body_font || "Inter"}
            </p>
          )}
          <p style={{ fontSize: 13, color: "var(--ink)", margin: 0 }}>
            {designTokens?.visual_rules ||
              "Mínimo 30% de espacio negativo, sin texto incrustado en fotografías base y contraste WCAG AA."}
          </p>
        </section>

        <section className="card">
          <div className={styles.bar}>
            <h2>
              <Radar size={16} style={{ display: "inline", marginRight: 6 }} />
              Inteligencia de competidores
            </h2>
            <small>{competitorIntel.length} registros</small>
          </div>
          {competitorIntel.length ? (
            <div className={styles.criticList}>
              {competitorIntel.slice(0, 4).map((item) => (
                <div key={item.id} className={styles.intelCard}>
                  <strong>{item.competitor_name}</strong>
                  {item.scraped_summary?.value_proposition && (
                    <span>{item.scraped_summary.value_proposition}</span>
                  )}
                  {item.scraped_summary?.weaknesses?.length ? (
                    <span style={{ color: "var(--ink-soft)" }}>
                      Oportunidad:{" "}
                      {item.scraped_summary.weaknesses.slice(0, 2).join(" · ")}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.empty}>
              Ejecuta el pipeline con Firecrawl/Tavily para llenar referencias
              de competidores automáticamente.
            </div>
          )}
        </section>
      </div>
    </>
  );
}
