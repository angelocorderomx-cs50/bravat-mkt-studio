"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCheck,
  ChevronRight,
  Inbox,
  TriangleAlert,
  X,
} from "lucide-react";
import { dailyNotifications, type Issue } from "../lib/notifications";
import { useStudio } from "./ui";
import styles from "./Notifications.module.css";

export function Notifications() {
  const { user, brand } = useStudio();
  const identity = ["studio.read.v1", user.email, brand.id].join(":");
  return <InboxBell key={identity} identity={identity} />;
}

function readIds(key: string): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function InboxBell({ identity }: { identity: string }) {
  const state = useStudio();
  const { go, open } = state;
  const groups = dailyNotifications(state);
  const all = groups.flatMap((group) => group.items.map((item) => item.id));
  const [read, setRead] = useState(() => readIds(identity));
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const count = all.filter((item) => !read.has(item)).length;
  function mark(ids: string[]) {
    // Se guardan identificadores de esta marca, nunca los títulos o errores.
    const next = new Set(
      all.filter((key) => ids.includes(key) || read.has(key)),
    );
    setRead(next);
    try {
      localStorage.setItem(identity, JSON.stringify([...next]));
    } catch {
      // El estado en memoria sigue disponible en navegación privada.
    }
  }

  function visit(item: Issue) {
    mark([item.id]);
    setExpanded(false);
    trigger.current?.focus({ preventScroll: true });
    if (item.piece) open(item.piece);
    else go(item.target);
  }

  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === identity || e.key === null) setRead(readIds(identity));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [identity]);

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setExpanded(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setExpanded(false);
        trigger.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);

  return (
    <div className={styles.wrap} ref={root}>
      <button
        type="button"
        ref={trigger}
        aria-label="Notificaciones"
        title="Notificaciones"
        aria-describedby={id + "-status"}
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        aria-haspopup="dialog"
        className={"iconbtn " + styles.bell}
        onClick={() => setExpanded(!expanded)}
      >
        <Bell aria-hidden />
        {count > 0 && <span className={styles.dot} aria-hidden />}
      </button>
      <span className="sr-only" id={id + "-status"}>
        {count ? count + " sin leer" : "Sin notificaciones nuevas"}
      </span>
      {expanded && (
        <div
          role="dialog"
          id={id}
          aria-label="Notificaciones"
          className={styles.panel}
        >
          <div className={styles.heading}>
            <h2>Notificaciones</h2>
            <button
              type="button"
              className="iconbtn"
              aria-label="Cerrar notificaciones"
              onClick={() => {
                setExpanded(false);
                trigger.current?.focus();
              }}
            >
              <X />
            </button>
          </div>
          {groups.length ? (
            <div className={styles.list}>
              {groups.map(({ title, items, kind }) => {
                const Icon =
                  kind === "review"
                    ? Inbox
                    : kind === "error"
                      ? TriangleAlert
                      : CalendarClock;
                return (
                  <section key={kind}>
                    <h3>
                      <Icon size={15} aria-hidden /> {title}{" "}
                      <span>{items.length}</span>
                    </h3>
                    {items.map((item) => (
                      <button
                        type="button"
                        className={styles.entry}
                        key={item.id}
                        onClick={() => visit(item)}
                      >
                        <span
                          className={styles.flag}
                          data-unread={!read.has(item.id)}
                        >
                          {!read.has(item.id) && (
                            <span className="sr-only">Sin leer</span>
                          )}
                        </span>
                        <span>
                          <strong>{item.title}</strong>
                          <small>{item.detail}</small>
                        </span>
                        <ChevronRight size={15} aria-hidden />
                      </button>
                    ))}
                  </section>
                );
              })}
            </div>
          ) : (
            <div className={styles.clear}>
              <BellRing size={22} aria-hidden />
              Todo al día
            </div>
          )}
          {all.length > 0 && (
            <div className={styles.foot}>
              <button
                type="button"
                className="textBtn"
                onClick={() => mark(all)}
                disabled={!count}
              >
                <CheckCheck aria-hidden />{" "}
                {count ? "Marcar como leídas" : "Todo leído"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
