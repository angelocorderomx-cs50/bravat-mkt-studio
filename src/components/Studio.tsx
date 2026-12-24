"use client";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  useRef,
  type FormEvent,
} from "react";
import {
  LayoutDashboard,
  BarChart3,
  Inbox,
  Columns3,
  CalendarDays,
  TrendingUp,
  Bot,
  SwatchBook,
  Settings2,
  Search,
  ChevronDown,
  Menu,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  CircleHelp,
  LoaderCircle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  X,
  ShieldCheck,
} from "lucide-react";
import { flushSync } from "react-dom";
import {
  Context,
  Logo,
  Modal,
  Cover,
  Empty,
  StatusPill,
  type PieceIntent,
} from "./ui";
import {
  GlassToast,
  PieceLayer,
  TooltipLayer,
  ShimmerShell,
  motion,
  reduced,
} from "./StudioMotion";
import { Dropdown } from "./Dropdown";
import { Notifications } from "./Notifications";
import { demoMemory, reviewPreview, type ReviewChoice } from "../lib/learning";
import { Dashboard } from "./Dashboard";
import { ResultsBoard } from "./ResultsBoard";
import { InboxPage } from "./Review";
import { Pipeline, Calendar, Ideas } from "./Planning";
import { Agents, BrandPage, Settings } from "./Manage";
import { scope, roles } from "../lib/studio";
import type {
  StudioData,
  User,
  Connections,
  Action,
  Piece,
} from "../lib/types";
import { isDemo } from "../lib/mode";
import { simulate } from "../lib/demo";
import { makeSeed } from "../data/seed";
const menu = [
  { id: "", name: "Resumen", icon: LayoutDashboard, View: Dashboard },
  { id: "resultados", name: "Resultados", icon: BarChart3, View: ResultsBoard },
  { id: "aprobaciones", name: "Aprobaciones", icon: Inbox, View: InboxPage },
  { id: "pipeline", name: "Pipeline", icon: Columns3, View: Pipeline },
  { id: "calendario", name: "Calendario", icon: CalendarDays, View: Calendar },
  { id: "tendencias", name: "Tendencias", icon: TrendingUp, View: Ideas },
  { id: "agentes", name: "Agentes y costos", icon: Bot, View: Agents },
  { id: "marca", name: "Guía de marca", icon: SwatchBook, View: BrandPage },
  { id: "ajustes", name: "Ajustes", icon: Settings2, View: Settings },
];
const cacheKey = "bravat.studio.v1";
const localFile = () =>
  !!(globalThis as typeof globalThis & { studioArt?: unknown }).studioArt ||
  location.protocol === "file:";
const route = () =>
  localFile() || location.hash.startsWith("#/")
    ? location.hash.slice(2)
    : location.pathname.slice(1).replace(/\/$/, "");
const demo = isDemo();
type Payload = { data: StudioData; user: User; connections: Connections };
function DemoPayload(data: StudioData): Payload {
  const now = new Date().toISOString();
  const demoCritic = data.brands.flatMap((b) => [
    {
      id: `demo-critic-${b.slug}-1`,
      run_id: null,
      brand_id: b.id,
      agent_role: "copy" as const,
      iteration: 1,
      score: 7.4,
      passed: false,
      feedback: {
        score: 7.4,
        passed: false,
        uses_real_web_data: true,
        design_audit: {
          contrast: "Correcto",
          visual_hierarchy: "Gancho inicial largo",
          text_density: "Reducir 20% en primer bloque",
          ai_cliches_detected: ["revoluciona tu negocio"],
        },
        brand_alignment: {
          follows_editorial_memory: true,
          follows_design_tokens: true,
          notes: "Reemplazar cliché por beneficio medible en WhatsApp.",
        },
        fix_instructions: [
          "Eliminar frase genérica y abrir con dolor concreto del asesor inmobiliario.",
          "Incluir fuente real de mercado en el segundo bloque.",
        ],
      },
      web_sources_used: ["https://example.org/datos"],
      created_at: now,
    },
    {
      id: `demo-critic-${b.slug}-2`,
      run_id: null,
      brand_id: b.id,
      agent_role: "art_director" as const,
      iteration: 2,
      score: 9.1,
      passed: true,
      feedback: {
        score: 9.1,
        passed: true,
        uses_real_web_data: true,
        design_audit: {
          contrast: "AA/AAA verificado",
          visual_hierarchy: "Titular > Subtítulo > CTA claro",
          text_density: "Óptima (36% whitespace)",
          ai_cliches_detected: [],
        },
        brand_alignment: {
          follows_editorial_memory: true,
          follows_design_tokens: true,
          notes: "Cumple paleta oficial y zona segura sin texto en foto base.",
        },
        fix_instructions: [],
      },
      web_sources_used: ["https://example.org/datos"],
      created_at: now,
    },
  ]);
  return {
    data: {
      ...data,
      learnings: data.learnings ?? data.brands.flatMap(demoMemory),
      critic_logs: data.critic_logs ?? demoCritic,
    },
    user: { role: "supervisor", email: "Director" },
    connections: {
      gemini: false,
      resend: false,
      cron: false,
      model: "gemini-3.5-flash-lite",
      emailReady: false,
      publisher: "",
      storage: "",
    },
  };
}
function cached() {
  try {
    const s = localStorage.getItem(cacheKey);
    if (s) return JSON.parse(s) as StudioData;
  } catch {}
  return makeSeed();
}
function storage(d: StudioData) {
  try {
    localStorage.setItem(cacheKey, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}
export default function Studio() {
  const [page, setPage] = useState(""),
    [info, setInfo] = useState<Payload | null>(null),
    [brandId, setBrand] = useState("");
  const [busy, busySet] = useState(false),
    [login, setLogin] = useState(false),
    [reveal, revealPassword] = useState(false),
    [error, setError] = useState("");
  const [toast, setToast] = useState({ text: "", bad: false }),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [panel, pop] = useState(""),
    [selected, setSelected] = useState<Piece | null>(null),
    [search, query] = useState(""),
    [mobile, show] = useState(false),
    [slim, collapse] = useState(false);
  const [pieceIntent, setPieceIntent] = useState<PieceIntent>();
  const [optimistic, preview] = useState<ReviewChoice | null>(null);
  const [buffer, health] = useState<"offline" | "connected" | "unknown">(
    "unknown",
  );
  const [narrow, setNarrow] = useState(false);
  const sidebar = useRef<HTMLElement>(null),
    workspace = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const trackedNotes = useRef(new Set<string>());
  const lock = useRef(false),
    loadNumber = useRef(0);
  function toggleSidebar() {
    const el = workspace.current;
    const next = !slim;
    const before = el?.getBoundingClientRect();
    flushSync(() => collapse(next));
    try {
      localStorage.setItem("studio.sidebar", next ? "slim" : "full");
    } catch {}
    if (!el || !before || reduced()) return;
    el.getAnimations().forEach((animation) => animation.cancel());
    const after = el.getBoundingClientRect();
    if (after.width > 0)
      el.animate(
        [
          {
            transform:
              "translateX(" +
              (before.left - after.left) +
              "px) scaleX(" +
              before.width / after.width +
              ")",
          },
          { transform: "none" },
        ],
        motion,
      );
  }
  function notify(text: string, bad = false) {
    setToast({ text, bad });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast({ text: "", bad: false }), 5200);
  }
  function close() {
    pop("");
    setSelected(null);
    show(false);
    query("");
  }
  function go(target: string) {
    close();
    setPage(target);
    try {
      history.pushState(null, "", (localFile() ? "#" : "") + "/" + target);
      if (page === "agentes" && target === "agentes")
        window.dispatchEvent(new PopStateEvent("popstate"));
    } catch {}
    window.scrollTo(0, 0);
  }
  function open(p: Piece, intent?: PieceIntent) {
    close();
    setPieceIntent(intent);
    setSelected(p);
  }
  function switchBrand(id: string) {
    close();
    setBrand(id);
    try {
      sessionStorage.setItem("studio-brand", id);
    } catch {}
  }
  async function refresh(reviewed?: string) {
    const ticket = ++loadNumber.current;
    try {
      if (demo) {
        setInfo(DemoPayload(cached()));
        return true;
      }
      const r = await fetch("/api/studio", { cache: "no-store" });
      if (ticket !== loadNumber.current) return false;
      if (r.status === 401 || r.status === 403) {
        close();
        setLogin(true);
        setInfo(null);
        setError(
          r.status === 403 ? "Esta cuenta no tiene acceso al estudio." : "",
        );
        return false;
      }
      const json = await r.json();
      if (!r.ok) throw Error(json.error);
      if (!json.data?.brands.some((b: { active: boolean }) => b.active))
        throw Error(
          "No hay marcas activas. Carga la configuración inicial en Supabase.",
        );
      const fresh = json as Payload;
      if (reviewed) {
        const latest = fresh.data.events.find(
          (e) => e.piece_id === reviewed && e.action === "changes_requested",
        );
        if (latest && fresh.data.pending_learning_events?.includes(latest.id))
          trackedNotes.current.add(latest.id);
      }
      for (const eventId of trackedNotes.current) {
        if (fresh.data.pending_learning_events?.includes(eventId)) continue;
        trackedNotes.current.delete(eventId);
        if (!fresh.data.learned_events?.includes(eventId)) continue;
        const event = fresh.data.events.find((e) => e.id === eventId);
        if (event?.target_agent_key)
          notify("Guardado en la memoria de " + roles[event.target_agent_key]);
      }
      setInfo(fresh);
      setLogin(false);
      setError("");
      return true;
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "No pudimos actualizar el estudio.";
      setError(msg);
      notify(msg, true);
      return false;
    }
  }
  const updateStudio = useEffectEvent(() => void refresh());
  useEffect(() => {
    const sync = () => {
      setPage(route());
      close();
    };
    const media = matchMedia("(max-width: 1000px)");
    function resize() {
      setNarrow(media.matches);
      if (!media.matches) show(false);
    }
    media.addEventListener("change", resize);
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        close();
        pop("search");
      }
      if (e.key === "Escape" && !e.defaultPrevented) show(false);
      if (
        e.key === "Tab" &&
        sidebar.current?.classList.contains("mobileOpen")
      ) {
        const buttons = [...sidebar.current.querySelectorAll("button")].filter(
          (b) => b.offsetWidth > 0 && !b.disabled,
        );
        if (e.shiftKey && document.activeElement === buttons[0]) {
          e.preventDefault();
          buttons.at(-1)?.focus();
        }
        if (!e.shiftKey && document.activeElement === buttons.at(-1)) {
          e.preventDefault();
          buttons[0]?.focus();
        }
      }
    };
    const start = window.setTimeout(() => {
      sync();
      resize();
      try {
        collapse(localStorage.getItem("studio.sidebar") === "slim");
        setBrand(sessionStorage.getItem("studio-brand") || "");
      } catch {}
      updateStudio();
    }, 0);
    window.addEventListener("popstate", sync);
    window.addEventListener("keydown", keys);
    const update = (e: StorageEvent) => {
      if (demo && e.key === cacheKey) setInfo(DemoPayload(cached()));
    };
    window.addEventListener("storage", update);
    return () => {
      clearTimeout(start);
      clearTimeout(timer.current);
      media.removeEventListener("change", resize);
      window.removeEventListener("popstate", sync);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("storage", update);
    };
  }, []);
  useLayoutEffect(() => {
    if (!mobile) return;
    const trigger = menuTrigger.current;
    sidebar.current
      ?.querySelector<HTMLButtonElement>(".mobileMenuTitle button")
      ?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (!document.querySelector("dialog[open]"))
          trigger?.focus({ preventScroll: true });
      });
    };
  }, [mobile]);

  const activeBrand =
    info?.data.brands.find((b) => b.active && b.id === brandId) ??
    info?.data.brands.find((b) => b.active);
  useEffect(() => {
    if (demo || !info?.connections.publisher || activeBrand?.slug !== "bravat")
      return;
    const controller = new AbortController();
    void fetch("/api/channels/buffer/sync", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(result?.connections)) return health("unknown");
        const rows = result.connections as {
          brand_id: string | null;
          status: string;
        }[];
        health(
          rows.some(
            (row) =>
              row.brand_id === activeBrand.id && row.status === "connected",
          )
            ? "connected"
            : "offline",
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) health("unknown");
      });
    return () => controller.abort();
  }, [info?.connections.publisher, activeBrand?.id, activeBrand?.slug, page]);
  useEffect(() => {
    if (!info || demo || !info.data.pending_learning_events?.length) return;
    const wait = setTimeout(
      () => {
        if (!document.hidden && !lock.current && !panel) updateStudio();
      },
      trackedNotes.current.size ? 8500 : 45000,
    );
    return () => clearTimeout(wait);
  }, [info, selected, panel]);
  useEffect(() => {
    if (!info || demo) return;
    const handle = setInterval(() => {
      if (!document.hidden && !lock.current && !selected && !panel)
        updateStudio();
    }, 60000);
    return () => clearInterval(handle);
  }, [info, selected, panel]);
  async function auth(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    revealPassword(false);
    busySet(true);
    setError("");
    try {
      const r = await fetch("/api/auth", {
        method: e ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: e
          ? JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))
          : undefined,
      });
      if (!r.ok) {
        if (!e) {
          close();
          setInfo(null);
          setLogin(true);
        }
        throw Error((await r.json()).error);
      }
      if (e) await refresh();
      else {
        ++loadNumber.current;
        close();
        setInfo(null);
        setLogin(true);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Revisa la conexión.";
      setError(message);
      notify(message, true);
    } finally {
      busySet(false);
    }
  }
  if (!info && !login && !error) return <ShimmerShell />;
  if (!info)
    return (
      <main className="access" aria-busy={busy}>
        <div className="card">
          <Logo />
          <h1>
            <span className="sr-only">Bravat </span>MKT Studio
          </h1>
          {login ? (
            <form className="stack" onSubmit={auth}>
              <p>Inicia sesión para entrar al estudio.</p>
              <div>
                <label htmlFor="studio-email">Correo electrónico</label>
                <div className="loginField">
                  <Mail size={17} aria-hidden />
                  <input
                    id="studio-email"
                    type="email"
                    name="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                </div>
              </div>
              <div>
                <label htmlFor="studio-password">Contraseña</label>
                <div className="loginField">
                  <KeyRound size={17} aria-hidden />
                  <input
                    id="studio-password"
                    name="password"
                    type={reveal ? "text" : "password"}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    className="iconbtn"
                    type="button"
                    aria-label={
                      reveal ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    aria-pressed={reveal}
                    onClick={() => revealPassword(!reveal)}
                  >
                    {reveal ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </div>
              {error && (
                <p className="red" role="alert">
                  {error}
                </p>
              )}
              <button className="primary" disabled={busy}>
                {busy ? (
                  <>
                    Iniciando sesión{" "}
                    <LoaderCircle size={16} className="animate-spin" />
                  </>
                ) : (
                  <>
                    Entrar <ArrowRight size={16} />
                  </>
                )}
              </button>
              <small className="privateAccess">
                <ShieldCheck size={15} /> Acceso privado
              </small>
            </form>
          ) : error ? (
            <>
              <p>{error}</p>
              <button className="btn" onClick={() => void refresh()}>
                Reintentar
              </button>
            </>
          ) : (
            <LoaderCircle className="animate-spin mx-auto" />
          )}
        </div>
      </main>
    );
  const { user, connections } = info;
  const db = optimistic ? reviewPreview(info.data, optimistic) : info.data,
    brands = db.brands.filter((b) => b.active),
    brand = brands.find((b) => b.id === brandId) || brands[0];
  const scoped = scope(db, brand.id);
  async function act(a: Action, success: string) {
    if (lock.current) return false;
    lock.current = true;
    busySet(true);
    const reviewing = a.type === "review" && !demo && !a.already_approved;
    if (reviewing) {
      ++loadNumber.current;
      preview(a);
      close();
    }
    let committed = false;
    try {
      let msg = "";
      if (demo) {
        const d = simulate(db, a);
        setInfo(DemoPayload(d));
        if (!storage(d))
          msg =
            "El navegador no permite guardar los cambios después de cerrar.";
      } else {
        const r = await fetch(
          a.type === "review"
            ? "/api/actions/review-piece"
            : a.type === "dispatch"
              ? "/api/actions/dispatch-agent"
              : "/api/studio",
          {
            method: "POST",
            body: JSON.stringify(a),
            headers: { "Content-Type": "application/json" },
          },
        );
        const body = await r.json();
        if (!r.ok) {
          if (r.status === 401 || r.status === 409) await refresh();
          throw Error(body.error);
        }
        committed = true;
        if (
          !(await refresh(
            reviewing && a.action === "changes_requested"
              ? a.piece_id
              : undefined,
          ))
        )
          msg = "Se recibió el cambio. Actualiza para comprobar el estado.";
        else msg = body.warning || "";
      }
      notify(
        msg ||
          (a.type === "review" &&
          a.action === "changes_requested" &&
          a.target_agent_key
            ? (demo ? "Guardado en la memoria de " : "Cambios guardados · ") +
              roles[a.target_agent_key]
            : success),
        Boolean(msg),
      );
      return true;
    } catch (e) {
      if (reviewing && e instanceof TypeError) void refresh();
      notify(
        reviewing && e instanceof TypeError
          ? "Sin confirmación. Comprueba el estado antes de reintentar."
          : e instanceof Error
            ? e.message
            : "No se pudo completar la operación.",
        true,
      );
      return false;
    } finally {
      if (reviewing) {
        if (committed)
          setInfo((current) =>
            current && current === info
              ? { ...current, data: reviewPreview(current.data, a) }
              : current,
          );
        preview(null);
      }
      lock.current = false;
      busySet(false);
    }
  }
  function reset() {
    const fresh = makeSeed();
    storage(fresh);
    setInfo(DemoPayload(fresh));
    go("");
    notify("Se restauraron los datos de ejemplo.");
  }
  const state = {
    ...scoped,
    bufferHealth:
      demo || brand.slug !== "bravat"
        ? ("unknown" as const)
        : !connections.publisher
          ? ("unconfigured" as const)
          : buffer,
    db,
    brand,
    demo,
    user,
    connections,
    busy,
    act,
    go,
    open,
    pieceIntent,
    notify,
    reset,
    switchBrand,
    refresh,
  };
  const current = menu.find((m) => m.id === page) || menu[0],
    View = current.View;
  const results = scoped.pieces.filter((p) =>
    [p.title, p.pillar, p.script]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const name =
    demo || user.role === "supervisor" ? "Director" : user.email.split("@")[0];
  return (
    <Context.Provider value={state}>
      <div
        className={"studio " + (mobile ? "mobile " : "") + (slim ? "slim" : "")}
      >
        <div className="scrim" aria-hidden="true" onClick={() => show(false)} />
        <div className="sidebarGlass" aria-hidden="true" />
        <aside
          id="studio-menu"
          aria-label="Navegación de Studio"
          ref={sidebar}
          inert={narrow && !mobile}
          className={mobile ? "mobileOpen" : ""}
          role={mobile ? "dialog" : undefined}
          aria-modal={mobile || undefined}
        >
          <div className="sideBarTop">
            <h4>Espacio de trabajo</h4>
            <button
              className="iconbtn fold"
              aria-expanded={!slim}
              aria-controls="studio-menu"
              aria-label={slim ? "Expandir menú" : "Contraer menú"}
              data-hint={slim ? "Expandir menú" : "Contraer menú"}
              onClick={toggleSidebar}
            >
              {slim ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
          </div>
          <div className="mobileMenuTitle">
            <strong>MKT Studio</strong>
            <button
              className="iconbtn"
              aria-label="Cerrar menú"
              onClick={() => show(false)}
            >
              <X />
            </button>
          </div>
          {["Espacio de trabajo", "Administración"].map((title, i) => (
            <nav key={i} aria-label={title}>
              {i === 1 && <h4>{title}</h4>}
              {menu
                .slice(i ? 6 : 0, i ? 9 : 6)
                .map(({ name, icon: Icon, id }) => (
                  <button
                    key={id}
                    className={page === id ? "chosen" : ""}
                    aria-current={page === id ? "page" : undefined}
                    onClick={() => go(id)}
                    aria-label={name}
                    data-hint={slim ? name : undefined}
                  >
                    <Icon />
                    <span>{name}</span>
                    {id === "aprobaciones" && scoped.pending.length > 0 && (
                      <b>{scoped.pending.length}</b>
                    )}
                  </button>
                ))}
            </nav>
          ))}
          <div className="spacer" />
          <button
            className="mobileCommand"
            onClick={() => {
              show(false);
              pop("search");
            }}
          >
            <Search size={18} /> Buscar piezas
          </button>
          <button
            aria-label="Guía rápida"
            className="sideInfo"
            data-hint={slim ? "Guía rápida" : undefined}
            onClick={() => {
              show(false);
              pop("help");
            }}
          >
            <CircleHelp size={19} />
            <span>Guía rápida</span>
          </button>
        </aside>
        <header inert={mobile}>
          <button
            ref={menuTrigger}
            className="iconbtn drawer"
            aria-label="Abrir menú"
            aria-expanded={mobile}
            aria-controls="studio-menu"
            onClick={() => show(true)}
          >
            <Menu />
          </button>
          <button
            className="wordmark"
            onClick={() => go("")}
            aria-label="Bravat MKT Studio, ir al resumen"
          >
            <Logo />
            <span>MKT Studio</span>
          </button>
          <Dropdown
            className="brandSwitch"
            label="Marca"
            value={brand.id}
            onChange={switchBrand}
            options={brands.map((b) => ({
              label: b.name,
              value: b.id,
              icon: <Logo small corca={b.slug === "grupo-corca"} />,
            }))}
          />
          <div className="spacer" />
          <button
            className="searchBtn"
            aria-label="Buscar piezas"
            onClick={() => pop("search")}
          >
            <Search size={17} />
            <span>Buscar piezas…</span>
            <kbd>⌘ K</kbd>
          </button>
          <Notifications />
          <div className="divider" />
          <button
            className="profile"
            aria-label={"Mi cuenta, " + name}
            onClick={() => pop("user")}
          >
            <b>{name.slice(0, 1).toUpperCase()}</b>
            <span>{name}</span>
            <ChevronDown size={15} />
          </button>
        </header>
        <div className="workspace" inert={mobile} ref={workspace}>
          <main className="main" key={page + brand.id}>
            <View />
          </main>
        </div>
        {panel === "user" && (
          <Modal title="Mi cuenta" close={close}>
            <div className="stack">
              <strong>{user.email}</strong>
              <small className="sessionLine">
                <ShieldCheck size={14} />{" "}
                {demo ? "Demostración local" : "Sesión protegida"}
              </small>
              <p>
                {user.role === "supervisor"
                  ? "Director · Revisión y aprobación"
                  : "Admin · Usuarios, producción y aprobación"}
              </p>
              <button className="btn" onClick={() => go("ajustes")}>
                <Settings2 size={17} />
                Ajustes de cuenta
              </button>
              {!demo && (
                <button className="btn" onClick={() => void auth()}>
                  <LogOut size={17} />
                  Cerrar sesión
                </button>
              )}
            </div>
          </Modal>
        )}
        {panel === "help" && (
          <Modal title="Guía rápida" close={close}>
            <div className="stack">
              <p>
                <strong>1. Elige la marca</strong> en la barra superior.
              </p>
              <p>
                <strong>2. Abre Tendencias</strong> y convierte una idea en
                pieza.
              </p>
              <p>
                <strong>3. Revisa cada canal.</strong> Admin y Director aprueban
                o pide cambios.
              </p>
              <p>
                <strong>4. Consulta Aprendizaje</strong> en Agentes para ajustar
                las reglas.
              </p>
              {demo && (
                <p className="notice">Demostración sin envíos reales.</p>
              )}
              <button className="primary" onClick={() => go("aprobaciones")}>
                Ir a aprobaciones
              </button>
            </div>
          </Modal>
        )}
        {panel === "search" && (
          <Modal title={"Buscar en " + brand.name} close={close}>
            <input
              placeholder="Título, pilar o guion"
              autoFocus
              value={search}
              onChange={(e) => query(e.target.value)}
            />
            {results.map((p) => (
              <button className="listRow" key={p.id} onClick={() => open(p)}>
                <Cover p={p} />
                <span className="flex-1">{p.title}</span>
                <StatusPill status={p.status} />
              </button>
            ))}
            {!results.length && <Empty>No hay coincidencias.</Empty>}
          </Modal>
        )}
        <PieceLayer
          piece={
            selected
              ? (db.pieces.find((item) => item.id === selected.id) ?? selected)
              : null
          }
          close={close}
        />
        <TooltipLayer />
        {toast.text && (
          <GlassToast
            text={toast.text}
            bad={toast.bad}
            close={() => setToast({ text: "", bad: false })}
          />
        )}
      </div>
    </Context.Provider>
  );
}
