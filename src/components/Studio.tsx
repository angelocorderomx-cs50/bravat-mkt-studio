"use client";
import {
  useEffect,
  useEffectEvent,
  useState,
  useRef,
  type FormEvent,
} from "react";
import {
  LayoutDashboard,
  Inbox,
  Columns3,
  CalendarDays,
  TrendingUp,
  Bot,
  SwatchBook,
  Settings2,
  Search,
  Bell,
  ChevronDown,
  Check,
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
  FlaskConical,
} from "lucide-react";
import { Context, Logo, Modal, Cover, Empty, StatusPill, Alerts } from "./ui";
import { Dashboard } from "./Dashboard";
import { InboxPage, PieceModal } from "./Review";
import { Pipeline, Calendar, Ideas } from "./Planning";
import { Agents, BrandPage, Settings } from "./Manage";
import { scope } from "../lib/studio";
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
  return {
    data,
    user: { role: "supervisor", email: "Director Creativo" },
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
  const lock = useRef(false),
    loadNumber = useRef(0);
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
    } catch {}
    window.scrollTo(0, 0);
  }
  function open(p: Piece) {
    close();
    setSelected(p);
  }
  function switchBrand(id: string) {
    close();
    setBrand(id);
    try {
      sessionStorage.setItem("studio-brand", id);
    } catch {}
  }
  async function refresh() {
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
      setInfo(json);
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
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        close();
        pop("search");
      }
      if (e.key === "Escape") show(false);
    };
    const start = window.setTimeout(() => {
      sync();
      try {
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
      window.removeEventListener("popstate", sync);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("storage", update);
    };
  }, []);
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
  const { data: db, user, connections } = info,
    brands = db.brands.filter((b) => b.active),
    brand = brands.find((b) => b.id === brandId) || brands[0];
  const scoped = scope(db, brand.id);
  async function act(a: Action, success: string) {
    if (lock.current) return false;
    lock.current = true;
    busySet(true);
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
        if (!(await refresh()))
          msg = "Se recibió el cambio. Actualiza para comprobar el estado.";
        else msg = body.warning || "";
      }
      notify(msg || success, Boolean(msg));
      return true;
    } catch (e) {
      notify(
        e instanceof Error ? e.message : "No se pudo completar la operación.",
        true,
      );
      return false;
    } finally {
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
    db,
    brand,
    demo,
    user,
    connections,
    busy,
    act,
    go,
    open,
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
    demo || user.role === "supervisor"
      ? "Director Creativo"
      : user.email.split("@")[0];
  return (
    <Context.Provider value={state}>
      <div
        className={"studio " + (mobile ? "mobile " : "") + (slim ? "slim" : "")}
      >
        {mobile && (
          <button
            className="scrim"
            aria-label="Cerrar navegación"
            onClick={() => show(false)}
          />
        )}
        <aside id="studio-menu" aria-label="Navegación de Studio">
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
              <h4>{title}</h4>
              {menu
                .slice(i ? 5 : 0, i ? 8 : 5)
                .map(({ name, icon: Icon, id }) => (
                  <button
                    key={id}
                    className={page === id ? "chosen" : ""}
                    aria-current={page === id ? "page" : undefined}
                    onClick={() => go(id)}
                    title={name}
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
            className="mobileCommand"
            onClick={() => {
              show(false);
              pop("alerts");
            }}
          >
            <Bell size={18} /> Alertas
          </button>
          <button
            aria-label="Ayuda y guía rápida"
            className="sideInfo"
            onClick={() => pop("help")}
          >
            <CircleHelp size={19} />
            <span>Ayuda y guía rápida</span>
          </button>
          <button
            className="mode"
            aria-label={demo ? "Modo demo" : "Acceso privado"}
            onClick={() => go("ajustes")}
          >
            {demo ? <FlaskConical size={18} /> : <ShieldCheck size={18} />}
            <span>
              <strong>{demo ? "Modo demo" : "Acceso privado"}</strong>
              <small>
                {demo ? "Sin publicación real" : "Sesión protegida"}
              </small>
            </span>
          </button>
        </aside>
        <header>
          <button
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
          <button
            className="iconbtn fold"
            aria-expanded={!slim}
            aria-controls="studio-menu"
            aria-label="Alternar barra lateral"
            onClick={() => collapse(!slim)}
          >
            {slim ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <div className="divider fold" />
          <button
            className="brandSwitch"
            aria-label={"Cambiar de marca, " + brand.name}
            onClick={() => pop("brand")}
          >
            <Logo small corca={brand.slug === "grupo-corca"} />
            {brand.name}
            <ChevronDown size={15} />
          </button>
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
          <button
            aria-label="Alertas"
            className="iconbtn bell"
            onClick={() => pop("alerts")}
          >
            <Bell />
            {scoped.alerts.length > 0 && <i />}
          </button>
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
        <div className="workspace">
          <main className="main" key={page + brand.id}>
            <View />
          </main>
        </div>
        {panel === "brand" && (
          <Modal title="Cambiar de marca" close={close}>
            {brands.map((b) => (
              <button
                className="listRow"
                key={b.id}
                onClick={() => switchBrand(b.id)}
              >
                <Logo small corca={b.slug === "grupo-corca"} />
                {b.name}
                {b.id === brand.id && <Check size={18} className="ml-auto" />}
              </button>
            ))}
          </Modal>
        )}
        {panel === "alerts" && (
          <Modal title="Alertas rápidas" close={close}>
            <Alerts />
          </Modal>
        )}
        {panel === "user" && (
          <Modal title="Mi cuenta" close={close}>
            <div className="stack">
              <strong>{user.email}</strong>
              <p>
                {user.role === "supervisor"
                  ? "Director Creativo · Puede aprobar, pedir cambios y rechazar piezas."
                  : "Administrador · Puede gestionar marcas, agentes y producción."}
              </p>
              <button className="btn" onClick={() => go("ajustes")}>
                <Settings2 size={17} />
                {demo ? "Configurar demostración" : "Ajustes de mi cuenta"}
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
          <Modal title="Cómo supervisar el contenido" close={close}>
            <div className="stack">
              <p>
                1. Elige una marca en la barra superior. Convierte una tendencia
                en una pieza y define para quién es.
              </p>
              <p>
                2. Sigue el avance en Pipeline. Abre una tarjeta para ver su
                guion y ejecutar el siguiente paso.
              </p>
              <p>
                3. En Aprobaciones revisa el texto y el arte de cada canal. Solo
                el Director Creativo puede autorizar la entrega al responsable
                de redes.
              </p>
              <p>
                4. Si algo no está bien, pide cambios y señala quién debe
                corregirlo. Cada decisión queda en el historial.
              </p>
              {demo && (
                <p className="notice">
                  En esta demo los cambios se guardan en este navegador. Todas
                  las ejecuciones son simuladas.
                </p>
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
        {selected && (
          <PieceModal key={selected.id} p={selected} close={close} />
        )}
        {toast.text && (
          <div className={"toast " + (toast.bad ? "bad" : "")} role="status">
            {toast.text}
            <button
              aria-label="Cerrar aviso"
              onClick={() => setToast({ text: "", bad: false })}
            >
              <X size={18} />
            </button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
