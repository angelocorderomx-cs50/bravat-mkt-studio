"use client";

import { useId, useState } from "react";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Inbox,
  CalendarCheck2,
  Send,
  Wallet,
  ArrowRight,
  ChevronRight,
  CalendarDays,
  TriangleAlert,
  ChartNoAxesColumn,
  ArrowUpRight,
} from "lucide-react";
import { Cover, Heading, Networks, Social, TargetDate, useStudio } from "./ui";
import {
  keys,
  channels,
  colors,
  tz,
  add,
  roles,
  dollars,
  dateLabel,
  formats,
  rate,
} from "../lib/studio";
import { issuesFor, scheduledToday } from "../lib/notifications";
import { ReferencesButton } from "./VisualReferences";
import { GenerateToday } from "./GenerateToday";
import { Dropdown } from "./Dropdown";
import styles from "./Dashboard.module.css";

// El historial de costos puede incluir miles de intentos. Comparte el
// formateador entre filas y cambios de filtro.
const tij = new Intl.DateTimeFormat("sv-SE", { timeZone: tz });
const day = (timestamp: string) => tij.format(new Date(timestamp));
const fields = {
  created: "Piezas creadas",
  clicks: "Clics",
  leads_generated: "Prospectos",
  impressions: "Impresiones",
};
const n = (v: number) => v.toLocaleString("es-MX");
const money = (v: number) => dollars(v, v > 0 && v < 0.01 ? 4 : 2);
const periodOptions = [7, 30, 90].map((days) => ({
  value: String(days),
  label: days + " días",
}));
const channelOptions = [
  { label: "Todos", value: "all" },
  ...keys.map((c) => ({ value: c, label: channels[c] })),
];
const measureOptions = Object.entries(fields).map(([value, label]) => ({
  value,
  label,
}));

export function Dashboard() {
  const state = useStudio();
  const {
    runs,
    metrics,
    pieces,
    today,
    pending,
    brand,
    go,
    open,
    db,
    demo,
    connections,
  } = state;
  const issue = issuesFor(state)[0];
  const [days, setDays] = useState("30");
  const [network, setNetwork] = useState("all");
  const [field, setField] = useState<keyof typeof fields>(
    metrics.length ? "clicks" : "created",
  );
  const gradient = useId();
  const month = add(today, -29);
  const published = pieces.filter(
    (p) =>
      p.status === "published" &&
      p.published_at &&
      day(p.published_at) >= month &&
      day(p.published_at) <= today,
  );
  const scheduled = scheduledToday(pieces, today);
  const spent = new Map<string, number>();
  for (const run of runs) {
    const date = day(run.created_at);
    if (date >= month && date <= today)
      spent.set(
        run.agent_key,
        (spent.get(run.agent_key) ?? 0) + Number(run.cost_usd),
      );
  }
  const costs = db.agents
    .map((a) => ({ name: roles[a.key], value: spent.get(a.key) ?? 0 }))
    .filter((a) => a.value > 0)
    .sort((a, b) => b.value - a.value);
  const cost = costs.reduce((s, row) => s + row.value, 0);
  const kpis = [
    {
      label: "Por aprobar",
      value: n(pending.length),
      Icon: Inbox,
      page: "aprobaciones",
    },
    {
      label: "Programadas hoy",
      value: n(scheduled.length),
      Icon: CalendarCheck2,
      page: "calendario",
    },
    {
      label: "Publicadas (30d)",
      value: n(published.length),
      Icon: Send,
      page: "pipeline",
    },
    {
      label: "Costo agentes",
      value: money(cost),
      Icon: Wallet,
      page: "agentes",
    },
  ];

  const start = add(today, 1 - Number(days));
  const byDay = new Map<string, number>();
  const record = (date: string, value: number) => {
    if (date >= start && date <= today)
      byDay.set(date, (byDay.get(date) ?? 0) + value);
  };
  if (field === "created") {
    for (const p of pieces)
      if (network === "all" || p.channels.some((c) => c === network))
        record(day(p.created_at), 1);
  } else {
    for (const m of metrics)
      if (network === "all" || network === m.channel)
        record(m.recorded_at, m[field]);
  }
  const step = days === "7" ? 1 : days === "30" ? 3 : 6;
  const points = Array.from({ length: Number(days) / step }, (_, i) => {
    const from = add(start, i * step),
      end = add(from, step - 1);
    let value = 0;
    for (let j = 0; j < step; j++) value += byDay.get(add(from, j)) ?? 0;
    return {
      date: dateLabel(from),
      range:
        step === 1 ? dateLabel(from) : dateLabel(from) + " – " + dateLabel(end),
      value,
    };
  });
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const counts = keys.map((c) => ({
    c,
    value: published.filter((p) =>
      p.buffer_selected_channels?.length
        ? p.buffer_post_ids?.[c]
        : p.channels.includes(c),
    ).length,
  }));
  const max = Math.max(...counts.map((c) => c.value), 1);
  const byPillar = new Map<string, number>();
  const pillars = new Map(pieces.map((p) => [p.id, p.pillar]));
  for (const m of metrics) {
    const pillar = pillars.get(m.piece_id);
    if (
      pillar &&
      m.recorded_at >= month &&
      m.recorded_at <= today &&
      m.leads_generated > 0
    )
      byPillar.set(pillar, (byPillar.get(pillar) ?? 0) + m.leads_generated);
  }
  const leads = [...byPillar].sort((a, b) => b[1] - a[1]).slice(0, 4);
  return (
    <>
      <Heading title="Resumen ejecutivo" sub={dateLabel(today, true)}>
        <ReferencesButton />
        {brand.slug === "bravat" && !demo && connections.gemini && (
          <GenerateToday />
        )}
      </Heading>
      <div className={styles.kpis}>
        {kpis.map(({ label, value, Icon, page }) => (
          <button
            type="button"
            key={label}
            className={"card " + styles.kpi}
            onClick={() => go(page)}
            title={
              page === "agentes"
                ? "Últimos 30 días · " + money(cost * rate) + " MXN estimados"
                : undefined
            }
          >
            <span>{label}</span>
            <strong>
              {value}
              {page === "agentes" && <small> USD</small>}
            </strong>
            <span className={styles.tile}>
              <Icon size={19} aria-hidden />
            </span>
          </button>
        ))}
      </div>
      {issue && (
        <button
          type="button"
          className={styles.issue}
          onClick={() => (issue.piece ? open(issue.piece) : go(issue.target))}
        >
          <TriangleAlert size={17} aria-hidden />
          <strong>{issue.title}</strong>
          <span>
            {issue.piece
              ? "Ver pieza"
              : issue.target === "ajustes"
                ? "Configurar"
                : "Ver registro"}{" "}
            <ChevronRight size={15} aria-hidden />
          </span>
        </button>
      )}

      <div className={styles.grid}>
        <section className={"card " + styles.chartCard}>
          <div className={styles.bar}>
            <h2>Rendimiento</h2>
            <Dropdown
              label="Periodo de análisis"
              value={days}
              onChange={setDays}
              options={periodOptions}
              leading={<CalendarDays size={15} />}
              align="end"
            />
          </div>
          <div className={styles.filters}>
            <strong>{byDay.size ? n(total) : "—"}</strong>
            <div>
              <Dropdown
                label="Indicador de rendimiento"
                value={field}
                onChange={(v) => setField(v as keyof typeof fields)}
                options={measureOptions}
              />
              <Dropdown
                label="Canal de rendimiento"
                value={network}
                onChange={setNetwork}
                options={channelOptions}
                align="end"
              />
            </div>
          </div>
          <div
            className={styles.chart}
            aria-label={fields[field] + " por fecha"}
          >
            {!byDay.size ? (
              <div className={styles.empty}>
                <ChartNoAxesColumn aria-hidden size={23} />
                Sin datos en este periodo
              </div>
            ) : (
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                initialDimension={{ width: 440, height: 182 }}
              >
                <AreaChart
                  data={points}
                  margin={{ top: 8, right: 18, bottom: 0, left: -12 }}
                >
                  <defs>
                    <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="#3089ba"
                        stopOpacity={0.22}
                      />
                      <stop
                        offset="100%"
                        stopColor="#3089ba"
                        stopOpacity={0.01}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke="#e4eff7"
                    strokeDasharray="3 5"
                  />
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tickMargin={9}
                    minTickGap={25}
                    tick={{ fontSize: 11, fill: "#4d677e" }}
                  />
                  <YAxis
                    tickCount={3}
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tickMargin={8}
                    tick={{ fontSize: 11, fill: "#4d677e" }}
                    tickFormatter={(v: number) =>
                      v >= 1000
                        ? v.toLocaleString("es-MX", { notation: "compact" })
                        : n(v)
                    }
                  />
                  <Tooltip
                    isAnimationActive={false}
                    cursor={{ stroke: "#90c5e3", strokeDasharray: "3 4" }}
                    content={({ active, payload }) =>
                      active && payload?.length ? (
                        <div className={styles.tooltip}>
                          {payload[0].payload.range}
                          <strong>
                            {fields[field]} · {n(Number(payload[0].value))}
                          </strong>
                        </div>
                      ) : null
                    }
                  />
                  <Area
                    name={fields[field]}
                    dataKey="value"
                    isAnimationActive={false}
                    type="monotone"
                    fill={"url(#" + gradient + ")"}
                    stroke="#3089ba"
                    strokeWidth={2.5}
                    dot={false}
                    activeDot={{
                      r: 5,
                      fill: "#3089ba",
                      stroke: "#fff",
                      strokeWidth: 2,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        <section className={"card " + styles.queue}>
          <div className={styles.bar}>
            <h2>Por revisar</h2>
            <button
              type="button"
              className="textBtn"
              onClick={() => go("aprobaciones")}
            >
              Ver bandeja <ArrowRight aria-hidden />
            </button>
          </div>
          {pending.length ? (
            pending.slice(0, 3).map((p) => (
              <button
                type="button"
                className={styles.piece}
                title="Revisar"
                key={p.id}
                onClick={() => open(p)}
              >
                <Cover p={p} />
                <span>
                  <strong>{p.title}</strong>
                  <small>
                    <Networks list={p.channels} />
                    <span>{formats[p.format]}</span>
                    <TargetDate p={p} />
                  </small>
                </span>
                <ChevronRight size={16} aria-hidden />
              </button>
            ))
          ) : (
            <div className={styles.empty}>
              <Inbox size={22} aria-hidden />
              Bandeja al día
            </div>
          )}
        </section>
      </div>
      <div className={styles.breakdown}>
        <section className={"card " + styles.summary}>
          <div className={styles.bar}>
            <h2>Publicaciones por canal</h2>
            <small>30 días</small>
          </div>
          {counts.map(({ c, value }) => (
            <div
              key={c}
              className={styles.row}
              title={channels[c] + " · " + n(value)}
            >
              <span>
                <Social c={c} />
                {channels[c]}
              </span>
              <span className={styles.track}>
                <span
                  style={{
                    backgroundColor: colors[c],
                    width: (100 * value) / max + "%",
                  }}
                />
              </span>
              <strong>{n(value)}</strong>
            </div>
          ))}
        </section>
        {leads.length > 0 && (
          <section className={"card " + styles.summary}>
            <div className={styles.bar}>
              <h2>Prospectos por pilar</h2>
              <small>30 días</small>
            </div>
            {leads.map(([name, value]) => (
              <div
                className={styles.row}
                key={name}
                title={name + " · " + n(value)}
              >
                <span>{name}</span>
                <span className={styles.track}>
                  <span style={{ width: (100 * value) / leads[0][1] + "%" }} />
                </span>
                <strong>{n(value)}</strong>
              </div>
            ))}
          </section>
        )}
        <section className={"card " + styles.summary}>
          <div className={styles.bar}>
            <h2>Gasto por agente</h2>
            <button
              type="button"
              className="textBtn"
              onClick={() => go("agentes")}
              aria-label="Ver costos en Agentes"
            >
              USD · 30 días <ArrowUpRight aria-hidden />
            </button>
          </div>
          {costs.length ? (
            costs.map(({ name, value }) => (
              <div
                key={name}
                className={styles.row}
                title={name + " · " + money(value) + " USD"}
              >
                <span>{name}</span>
                <span className={styles.track}>
                  <span
                    style={{ width: (100 * value) / costs[0].value + "%" }}
                  />
                </span>
                <strong>{money(value)}</strong>
              </div>
            ))
          ) : (
            <div className={styles.empty}>Sin costos registrados</div>
          )}
        </section>
      </div>
    </>
  );
}
