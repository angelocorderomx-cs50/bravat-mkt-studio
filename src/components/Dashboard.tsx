import { useState } from "react";
import { GenerateToday } from "./GenerateToday";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  Inbox,
  CalendarCheck2,
  Send,
  MousePointerClick,
  CircleCheckBig,
  Wallet,
  ArrowRight,
  ChevronRight,
  CalendarDays,
  ChevronDown,
  TriangleAlert,
  Clock3,
  ChartNoAxesColumn,
  ArrowUpRight,
} from "lucide-react";
import {
  Alerts,
  Cover,
  Empty,
  Heading,
  Networks,
  Social,
  TargetDate,
  useStudio,
} from "./ui";
import {
  keys,
  channels,
  colors,
  day,
  add,
  monday,
  roles,
  dollars,
  dateLabel,
  formats,
  rate,
} from "../lib/studio";
const accents = [
  "#338cbd",
  "#60c2bd",
  "#f4b462",
  "#ae95d4",
  "#9dc9e7",
  "#546e9b",
  "#d87a92",
];
const label = {
  clicks: "Clics",
  leads_generated: "Prospectos",
  impressions: "Impresiones",
};
const n = (v: number) => v.toLocaleString("es-MX");
const money = (v: number) => dollars(v, v > 0 && v < .01 ? 4 : 2);
export function Dashboard() {
  const {
    runs,
    metrics,
    pieces,
    today,
    pending,
    brand,
    go,
    open,
    alerts,
    db,
    events,
  } = useStudio();
  const [days, period] = useState(30),
    [field, view] = useState<keyof typeof label>("clicks"),
    [network, setNetwork] = useState("all");
  const start = add(today, -days + 1),
    week = monday(today);
  const published = pieces.filter(
    (p) =>
      p.published_at &&
      day(p.published_at) >= start &&
      day(p.published_at) <= today &&
      p.status === "published",
  );
  const scheduled = pieces.filter(
    (p) =>
      p.scheduled_for &&
      day(p.scheduled_for) >= week &&
      day(p.scheduled_for) < add(week, 7) &&
      p.status === "scheduled",
  );
  const due = pending.filter((p) => p.target_date && p.target_date <= today);
  const stats = metrics.filter(
    (m) => m.recorded_at >= start && m.recorded_at <= today,
  );
  const chartStats = stats.filter((m) => network === "all" || m.channel === network);
  const counts = keys
    .map((c) => ({
      c,
      value: published.filter((p) => p.channels.includes(c)).length,
    }))
    .sort((a, b) => b.value - a.value);
  const total = counts.reduce((a, b) => a + b.value, 0);
  const pillars = Array.from(new Set(pieces.map((p) => p.pillar)))
    .map((name) => {
      const ids = new Set(
        pieces.filter((p) => p.pillar === name).map((p) => p.id),
      );
      const rows = stats.filter((m) => ids.has(m.piece_id));
      return {
        name,
        leads: rows.reduce((s, m) => s + m.leads_generated, 0),
        clicks: rows.reduce((s, m) => s + m.clicks, 0),
      };
    })
    .filter((x) => x.clicks || x.leads)
    .sort((a, b) => b.leads - a.leads);
  const spent = db.agents
    .map((a, i) => ({
      name: roles[a.key],
      value: runs
        .filter((r) => r.agent_key === a.key && day(r.created_at) >= start)
        .reduce((s, r) => s + Number(r.cost_usd), 0),
      fill: accents[i],
    }))
    .sort((a, b) => b.value - a.value);
  const cost = spent.reduce((s, r) => s + r.value, 0);
  const decisions = pieces
    .map(
      (p) =>
        events
          .filter((e) => e.piece_id === p.id &&
            (e.action === "approved" || e.action === "rejected"))
          .sort(
            (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
          )[0],
    )
    .filter((e) => e && day(e.created_at) >= start);
  const ok = decisions.filter((e) => e.action === "approved").length;
  const clicks = stats.reduce((s, m) => s + m.clicks, 0),
    leads = stats.reduce((s, m) => s + m.leads_generated, 0);
  const points = Array.from(
    { length: days === 7 ? 7 : days === 30 ? 10 : 15 },
    (_, i) => {
      const step = days === 7 ? 1 : days === 30 ? 3 : 6,
        from = add(start, step * i),
        end = add(from, step - 1);
      const group = chartStats.filter(
        (m) => m.recorded_at >= from && m.recorded_at <= end,
      );
      return {
        date: dateLabel(from),
        value: group.reduce((s, m) => s + m[field], 0),
        range:
          from === end
            ? dateLabel(from)
            : dateLabel(from) + " – " + dateLabel(end),
      };
    },
  );
  const kpis = [
    {
      title: "Por aprobar",
      v: pending.length,
      detail: due.length ? due.length + " con fecha límite hoy o antes" : "En la bandeja",
      Icon: Inbox,
      color: "orange",
      page: "aprobaciones",
    },
    {
      title: "Programadas",
      v: scheduled.length,
      detail: "Esta semana",
      Icon: CalendarCheck2,
      color: "purple",
      page: "calendario",
    },
    {
      title: "Publicadas",
      v: published.length,
      detail: "Últimos " + days + " días",
      Icon: Send,
      color: "blue",
      page: "pipeline",
    },
    {
      title: "Prospectos",
      v: n(leads),
      detail: n(clicks) + " clics",
      Icon: MousePointerClick,
      color: "green",
      page: "calendario",
    },
    {
      title: "Tasa de aprobación",
      v: decisions.length ? Math.round((ok * 100) / decisions.length) + "%" : "—",
      detail: decisions.length ? ok + " de " + decisions.length + " resueltas" : "Sin decisiones",
      Icon: CircleCheckBig,
      color: "green",
      page: "aprobaciones",
    },
    {
      title: "Costo de agentes",
      v: money(cost),
      detail: money(cost * rate) + " MXN",
      Icon: Wallet,
      color: "blue",
      page: "agentes",
    },
  ];
  return (
    <>
      <Heading
        title="Resumen ejecutivo"
        sub={"Actividad de marketing de " + brand.name}
      >
        <label className="pick">
          <CalendarDays size={16} />
          <select
            aria-label="Periodo de análisis"
            value={days}
            onChange={(e) => period(+e.target.value)}
          >
            {[7, 30, 90].map((d) => (
              <option key={d} value={d}>
                Últimos {d} días
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <GenerateToday />
      </Heading>
      <div className="kpis">
        {kpis.map(({ title, v, detail, Icon, color, page }, i) => (
          <button
            onClick={() => {
              if (i !== 3) return go(page);
              view("leads_generated");
              setNetwork("all");
              document.getElementById("rendimiento")?.scrollIntoView({ block: "nearest" });
            }}
            key={title}
            className="card kpi"
            title={
              i === 5
                ? "Tipo de cambio de referencia · " + rate + " MXN por USD"
                : undefined
            }
          >
            <div>
              <span className={"tile " + color}>
                <Icon />
              </span>
              {title}
            </div>
            <strong>
              {v}
              {i === 5 && <small> USD</small>}
            </strong>
            <span>{detail}</span>
          </button>
        ))}
      </div>
      <div className="overview">
        <section className="card graph" id="rendimiento">
          <div className="between graphHead">
            <h2>Rendimiento</h2>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="pick compact">
                <select
                  aria-label="Canal de rendimiento"
                  value={network}
                  onChange={(e) => setNetwork(e.target.value)}
                >
                  <option value="all">Todos los canales</option>
                  {keys.map(c => (
                    <option key={c} value={c}>{channels[c]}</option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </label>
              <label className="pick compact">
                <select
                  aria-label="Indicador de rendimiento"
                  value={field}
                  onChange={(e) => view(e.target.value as keyof typeof label)}
                >
                  {Object.entries(label).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </label>
            </div>
          </div>
          <div className="total">
            {n(points.reduce((s, p) => s + p.value, 0))}
            <span>
              {label[field].toLowerCase()} en {days} días
            </span>
          </div>
          <div className="chart" aria-label={"Evolución de " + label[field].toLowerCase()}>
            {chartStats.length === 0 ? (
              <div className="chartBlank">
                <ChartNoAxesColumn size={30} aria-hidden />
                <p>Aún no hay métricas para este periodo y canal.</p>
              </div>
            ) : (
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                initialDimension={{ width: 480, height: 190 }}
              >
                <AreaChart
                  data={points}
                  margin={{ top: 12, right: 18, bottom: 2, left: -15 }}
                >
                  <defs>
                    <linearGradient id="ocean" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#38a1d9" stopOpacity={0.28} />
                      <stop offset="98%" stopColor="#64b9e0" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke="#e2edf4"
                    strokeDasharray="4 4"
                  />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={11}
                    minTickGap={22}
                    tick={{ fontSize: 11, fill: "#4d677e" }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    tickMargin={9}
                    tick={{ fontSize: 11, fill: "#4d677e" }}
                  />
                  <Tooltip
                    cursor={{ stroke: "#92c9e7", strokeDasharray: "4 3" }}
                    content={({ active, payload }) =>
                      active && payload?.length ? (
                        <div className="chartBubble">
                          {payload[0].payload.range}
                          <strong>
                            {n(Number(payload[0].value))}{" "}
                            {label[field].toLowerCase()}
                          </strong>
                        </div>
                      ) : null
                    }
                  />
                  <Area
                    name={label[field]}
                    dataKey="value"
                    fill="url(#ocean)"
                    type="monotone"
                    stroke="#3089ba"
                    strokeWidth={3}
                    dot={{ r: 3.5, fill: "#fff", strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        <section className="card priority">
          <div className="between">
            <h2>
              Por aprobar <b className="bubble">{pending.length}</b>
            </h2>
            <button className="textBtn" onClick={() => go("aprobaciones")}>
              Ver todas <ArrowRight />
            </button>
          </div>
          {pending.length ? (
            pending.slice(0, 3).map((p) => (
              <button key={p.id} className="pieceLink" onClick={() => open(p)}>
                <Cover p={p} />
                <div>
                  <strong>{p.title}</strong>
                  <small>
                    <Networks list={p.channels} />
                    <span>{formats[p.format]}</span>
                    <i />
                    <TargetDate p={p} />
                  </small>
                </div>
                <ChevronRight size={16} />
              </button>
            ))
          ) : (
            <div className="empty pendingBlank">
              <Inbox size={28} aria-hidden />
              <p>No hay piezas pendientes de revisión.</p>
              <button className="textBtn" onClick={() => go("tendencias")}>
                Ver tendencias <ArrowRight />
              </button>
            </div>
          )}
        </section>
      </div>
      <div className="lower">
        <section className="card">
          <h2>Publicaciones por canal</h2>
          <div className="distribution">
            <div className="ring">
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                initialDimension={{ width: 130, height: 130 }}
              >
                <PieChart>
                  <Pie
                    data={total ? counts : [{ value: 1, c: "gbp" as const }]}
                    dataKey="value"
                    innerRadius="72%"
                    outerRadius="98%"
                    strokeWidth={1.5}
                    paddingAngle={total ? 2 : 0}
                    cornerRadius={3}
                    startAngle={90}
                    endAngle={-270}
                    isAnimationActive={false}
                  >
                    {counts.map((x) => (
                      <Cell key={x.c} fill={total ? colors[x.c] : "#e3ecf2"} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div>
                <strong>{total}</strong>
                <small>Envíos</small>
              </div>
            </div>
            <div className="legend">
              {counts.map(({ c, value }) => (
                <div key={c}>
                  <i
                    className="h-2 w-2 rounded-full"
                    style={{ background: colors[c] }}
                  />
                  <Social c={c} />
                  <span>{c === "gbp" ? "Google" : channels[c]}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="card">
          <div className="between">
            <h2>Rendimiento por pilar</h2>
            <ChartNoAxesColumn size={18} />
          </div>
          {pillars.length ? (
            <div className="pillar">
              {pillars.map((p, i) => (
                <div key={i} title={n(p.clicks) + " clics"}>
                  <div className="between">
                    <span>{p.name}</span>
                    <strong>{p.leads} {p.leads === 1 ? "prospecto" : "prospectos"}</strong>
                  </div>
                  <div className="track">
                    <i
                      style={{
                        backgroundColor: accents[i % 7],
                        width:
                          (p.leads * 100) / Math.max(1, pillars[0].leads) + "%",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Aún no hay métricas.</Empty>
          )}
        </section>
        <section className="card">
          <div className="between">
            <h2>Gasto por agente</h2>
            <button className="textBtn" onClick={() => go("agentes")}>
              USD <ArrowUpRight />
            </button>
          </div>
          <div className="spending">
            {spent.map((x) => (
              <div key={x.name}>
                <span>{x.name}</span>
                <div className="track">
                  <i
                    style={{
                      width: (x.value * 100) / (spent[0].value || 1) + "%",
                    }}
                  />
                </div>
                <strong>{money(x.value)}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="card quick">
        <div className="between">
          <h2>
            <TriangleAlert size={18} /> Alertas rápidas{" "}
            <b className="bubble">{alerts.length}</b>
          </h2>
          <span className="muted flex items-center gap-2">
            <Clock3 size={14} /> {dateLabel(today, true)}
          </span>
        </div>
        <Alerts limit={3} />
      </section>
    </>
  );
}
