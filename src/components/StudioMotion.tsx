"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CircleCheck, TriangleAlert, X } from "lucide-react";
import { PieceModal } from "./Review";
import type { Piece } from "../lib/types";
import { ClosingContext } from "./ui";

export const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const motion = {
  duration: 220,
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
};

export function PieceLayer({
  piece,
  close,
}: {
  piece: Piece | null;
  close: () => void;
}) {
  // Durante la salida se conserva la última versión vista. No intercepta una nueva selección.
  const [held, hold] = useState(piece);
  if (piece && piece !== held) hold(piece);
  useEffect(() => {
    if (piece || !held) return;
    const wait = setTimeout(() => hold(null), reduced() ? 0 : 220);
    return () => clearTimeout(wait);
  }, [piece, held]);
  const current = piece ?? held;
  if (!current) return null;
  return (
    <ClosingContext.Provider value={!piece}>
      <PieceModal key={current.id} p={current} close={close} />
    </ClosingContext.Provider>
  );
}

export function ShimmerShell() {
  return (
    <main
      aria-label="Abriendo Studio"
      aria-busy="true"
      className="studio skeletonShell"
    >
      <div className="skBar shimmer" />
      <div className="skContent">
        <div className="shimmer skMenu" />
        <div className="skView">
          <span className="shimmer skTitle" />
          <div className="skRow">
            {[0, 1, 2, 3].map((n) => (
              <span key={n} className="shimmer" />
            ))}
          </div>
          <div className="shimmer skPanel" />
        </div>
      </div>
    </main>
  );
}

export function GlassToast({
  text,
  bad,
  close,
}: {
  text: string;
  bad: boolean;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el?.showPopover && !el.matches(":popover-open")) el.showPopover();
    return () => {
      if (el?.hidePopover && el.matches(":popover-open")) el.hidePopover();
    };
  }, [text]);
  return (
    <div
      ref={ref}
      popover="manual"
      className={"toast " + (bad ? "bad" : "")}
      role={bad ? "alert" : "status"}
    >
      {bad ? <TriangleAlert size={18} /> : <CircleCheck size={18} />}
      <span>{text}</span>
      <button className="iconbtn" aria-label="Cerrar aviso" onClick={close}>
        <X size={17} />
      </button>
    </div>
  );
}

// Un único tooltip compartido evita recortes por los paneles con desplazamiento.
export function TooltipLayer() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = ref.current!;
    let source: Element | null = null;
    function hide() {
      if (!source) return;
      source = null;
      tip.classList.remove("active");
      if (tip.hidePopover && tip.matches(":popover-open")) tip.hidePopover();
    }
    function show(e: Event) {
      const target =
        e.target instanceof Element ? e.target.closest("[data-hint]") : null;
      if (!target || target === source || !target.isConnected) return;
      const label = target.getAttribute("data-hint");
      if (
        !label ||
        (target.closest("aside") && !matchMedia("(min-width: 1001px)").matches)
      )
        return;
      if (e instanceof PointerEvent && e.pointerType === "touch") return;
      source = target;
      tip.textContent = label;
      tip.classList.add("active");
      if (tip.showPopover && !tip.matches(":popover-open")) tip.showPopover();
      const rect = target.getBoundingClientRect(),
        side = Boolean(target.closest("aside"));
      const x = side
        ? rect.right + 14
        : rect.left + rect.width / 2 - tip.offsetWidth / 2;
      const y = side
        ? rect.top + (rect.height - tip.offsetHeight) / 2
        : rect.top > tip.offsetHeight + 10
          ? rect.top - tip.offsetHeight - 8
          : rect.bottom + 8;
      tip.style.left =
        Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, x)) + "px";
      tip.style.top =
        Math.max(6, Math.min(innerHeight - tip.offsetHeight - 6, y)) + "px";
    }
    function leave(e: Event) {
      const dest = (e as FocusEvent).relatedTarget;
      if (source && (!(dest instanceof Node) || !source.contains(dest))) hide();
    }
    document.addEventListener("pointerover", show);
    document.addEventListener("focusin", show);
    document.addEventListener("pointerout", leave);
    document.addEventListener("focusout", leave);
    document.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", hide);
    document.addEventListener("pointerdown", hide);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("pointerover", show);
      document.removeEventListener("focusin", show);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("focusout", leave);
      document.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", hide);
      document.removeEventListener("pointerdown", hide);
      window.removeEventListener("resize", hide);
    };
  }, []);
  return (
    <div ref={ref} className="hintLayer" popover="manual" role="tooltip" />
  );
}
