import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  X,
  Layers,
  Check,
  Clock,
  FileText,
  Video,
  Image as Picture,
  CalendarClock,
  Archive,
  MessageSquareText,
} from "lucide-react";
import {
  channels,
  stages,
  artwork,
  formats,
  dateLabel,
  type scope,
} from "../lib/studio";
import type {
  Action,
  Brand,
  Channel,
  Connections,
  Piece,
  StudioData,
  User,
  Status,
} from "../lib/types";
export type PieceIntent =
  "approved" | "rejected" | "changes_requested" | "scheduled" | "published";
export type State = ReturnType<typeof scope> & {
  db: StudioData;
  brand: Brand;
  demo: boolean;
  user: User;
  connections: Connections;
  busy: boolean;
  bufferHealth?: "unconfigured" | "offline" | "connected" | "unknown";
  act: (action: Action, success: string) => Promise<boolean>;
  go: (page: string) => void;
  open: (piece: Piece, intent?: PieceIntent) => void;
  pieceIntent?: PieceIntent;
  notify: (s: string, bad?: boolean) => void;
  reset: () => void;
  switchBrand: (id: string) => void;
  refresh: () => void;
};
export function isTestPiece(p: Piece, db: StudioData): boolean {
  const trend = db.trends.find(
    (t) => t.id === p.trend_id && t.brand_id === p.brand_id,
  );
  // Misma identificación que studio_n8n_test en la migración 002.
  return (
    /\[PRUEBA N8N\]/i.test(
      JSON.stringify([
        p.title,
        p.goal,
        p.pillar,
        p.brief,
        p.script,
        p.copy_by_channel,
        p.hooks_ab,
        p.cta,
        p.design_assets,
        trend?.title,
      ]),
    ) || /#prueba-n8n$/i.test(trend?.source_url ?? "")
  );
}
export const Context = createContext<State | null>(null);
export const useStudio = () => useContext(Context)!;
export function Logo({
  small = false,
  corca = false,
}: {
  small?: boolean;
  corca?: boolean;
}) {
  if (!small && !corca) {
    return (
      // El archivo de Bravat se sirve sin convertirlo ni recortarlo.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/assets/bravat-logo.png"
        className="brandWordmark"
        alt="Bravat"
        width={2522}
        height={708}
        fetchPriority="high"
      />
    );
  }
  return (
    <span
      className={
        "brandLogo" + (small ? " smallLogo" : "") + (corca ? " corca" : "")
      }
      aria-hidden="true"
    >
      {corca && "C"}
    </span>
  );
}
export function Social({ c }: { c: Channel }) {
  return (
    <span
      aria-label={channels[c]}
      data-hint={channels[c]}
      className={"network " + c}
    >
      {c === "instagram" ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
        >
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4.2" />
          <circle cx="17.6" cy="6.5" r=".55" />
        </svg>
      ) : c === "tiktok" ? (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M13 2h4c0 3 2 5 5 5v4a10 10 0 0 1-5-1.5v6a7 7 0 1 1-8-7V13a2.6 2.6 0 1 0 4 2.3Z" />
        </svg>
      ) : c === "facebook" ? (
        "f"
      ) : (
        "G"
      )}
    </span>
  );
}
export function Networks({ list }: { list: Channel[] }) {
  return (
    <span className="networks gap-1.5">
      {list.map((c) => (
        <Social c={c} key={c} />
      ))}
    </span>
  );
}
export function StatusPill({ status: s }: { status: Status }) {
  const Icon =
    s === "published" || s === "approved"
      ? Check
      : s === "rejected"
        ? Archive
        : s === "scheduled"
          ? CalendarClock
          : s === "changes_requested"
            ? MessageSquareText
            : Clock;
  return (
    <span className={"pill " + s}>
      <Icon size={13} />
      {stages[s]}
    </span>
  );
}
export function Cover({ p }: { p: Piece }) {
  const url = artwork(p.video_thumbnail_url || p.design_assets?.[0]?.url);
  const Icon =
    p.format === "reel_video"
      ? Video
      : p.format === "carousel"
        ? Layers
        : p.format === "single_image"
          ? Picture
          : FileText;
  return (
    <span
      role="img"
      aria-label={formats[p.format]}
      className="cover"
      style={url ? { backgroundImage: 'url("' + encodeURI(url) + '")' } : {}}
    >
      {!url && <Icon size={21} />}
    </span>
  );
}
export function Heading({
  title,
  sub,
  children,
}: {
  title: string;
  sub: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">{children}</div>
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export const ClosingContext = createContext(false);
export function Modal({
  title,
  children,
  close,
  wide = false,
  locked = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [leaving, leave] = useState(false);
  const drawerClosing = useContext(ClosingContext);
  const closing = leaving || drawerClosing;
  function dismiss() {
    if (closing || locked) return;
    if (wide || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      close();
      return;
    }
    leave(true);
    timer.current = setTimeout(close, 220);
  }
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => {
      clearTimeout(timer.current);
      el.close();
    };
  }, []);
  return (
    <dialog
      className={(wide ? "wide " : "") + (closing ? "leaving" : "")}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss();
      }}
    >
      <div className="dialogShell">
        <div className="modalHead">
          <h2>{title}</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Cerrar"
            disabled={locked}
            onClick={dismiss}
          >
            <X size={20} />
          </button>
        </div>
        <div className="modalBody">{children}</div>
      </div>
    </dialog>
  );
}
export function TargetDate({ p }: { p: Piece }) {
  const { today } = useStudio();
  return (
    <span className={p.target_date === today ? "due" : ""}>
      {p.target_date === today ? "Hoy" : dateLabel(p.target_date)}
    </span>
  );
}
