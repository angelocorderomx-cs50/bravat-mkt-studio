"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import styles from "./Dropdown.module.css";

type Choice = {
  value: string;
  label: string;
  disabled?: boolean;
  icon?: ReactNode;
};
type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly Choice[];
  disabled?: boolean;
  className?: string;
  leading?: ReactNode;
  align?: "start" | "end";
};

// El control conserva el foco. La lista vive dentro del diálogo activo, pero en
// la capa superior del navegador para evitar recortes por los contenedores.
export function Dropdown({
  label,
  value,
  onChange,
  options,
  disabled = false,
  className = "",
  leading,
  align = "start",
}: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef({ text: "", at: 0 });
  const [host, mount] = useState<HTMLElement | null>(null);
  const [focused, highlight] = useState(-1);
  const selected = options.findIndex((option) => option.value === value);
  const current = options[selected];
  const first = options.findIndex((option) => !option.disabled);
  const last = options.findLastIndex((option) => !option.disabled);
  const inactive = disabled || first < 0;
  const open = host !== null && !inactive;
  const active =
    focused >= 0 && options[focused] && !options[focused].disabled
      ? focused
      : first;

  function show(index = current && !current.disabled ? selected : first) {
    if (inactive || !trigger.current) return;
    trigger.current.focus({ preventScroll: true });
    mount(trigger.current.closest("dialog") ?? document.body);
    highlight(index);
  }
  function dismiss() {
    mount(null);
    search.current.text = "";
  }
  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    dismiss();
    trigger.current?.focus({ preventScroll: true });
    if (index !== selected) onChange(option.value);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const menu = list.current!;
    menu.showPopover?.();
    const viewport = window.visualViewport;
    function position() {
      const rect = button.getBoundingClientRect();
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const w = viewport?.width ?? document.documentElement.clientWidth;
      const h = viewport?.height ?? document.documentElement.clientHeight;
      const edge = 10;
      const gap = 6;
      const above = rect.top - y - edge - gap;
      const below = h + y - rect.bottom - edge - gap;
      if (
        rect.bottom < y ||
        rect.top > h + y ||
        rect.right < x ||
        rect.left > w + x
      ) {
        dismiss();
        return;
      }
      const width = Math.max(0, w - edge * 2);
      menu.style.minWidth = Math.min(width, Math.max(180, rect.width)) + "px";
      menu.style.maxWidth = Math.min(width, Math.max(360, rect.width)) + "px";
      const needed = Math.min(320, menu.scrollHeight + 2);
      const up = below < needed && above > below;
      menu.style.maxHeight =
        Math.min(320, Math.max(0, up ? above : below)) + "px";
      const left = align === "end" ? rect.right - menu.offsetWidth : rect.left;
      menu.style.left =
        Math.max(x + edge, Math.min(left, x + w - edge - menu.offsetWidth)) +
        "px";
      menu.style.top =
        (up ? rect.top - gap - menu.offsetHeight : rect.bottom + gap) + "px";
      menu.style.transformOrigin = up ? "bottom" : "top";
    }
    function outside(event: Event) {
      if (
        event.target instanceof Node &&
        !button.contains(event.target) &&
        !menu.contains(event.target)
      )
        dismiss();
    }
    function reposition(event: Event) {
      if (event.target !== menu) position();
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
      button.focus({ preventScroll: true });
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(button);
    observer.observe(menu);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      if (menu.hidePopover && menu.matches(":popover-open")) menu.hidePopover();
    };
  }, [open, align]);

  useLayoutEffect(() => {
    if (!open) return;
    const menu = list.current!;
    const row = menu.children.item(active) as HTMLElement | null;
    if (!row) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < menu.scrollTop) menu.scrollTop = top;
    else if (bottom > menu.scrollTop + menu.clientHeight)
      menu.scrollTop = bottom - menu.clientHeight;
  }, [open, active]);

  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event;
    if (key === "Tab") {
      dismiss();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (!event.repeat) {
        if (open) choose(active);
        else show();
      }
      return;
    }
    if (key === "Home" || key === "End") {
      event.preventDefault();
      show(key === "Home" ? first : last);
      return;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        show(
          current && !current.disabled
            ? selected
            : key === "ArrowDown"
              ? first
              : last,
        );
        return;
      }
      const delta = key === "ArrowDown" ? 1 : -1;
      let index = active;
      do {
        index = (index + delta + options.length) % options.length;
      } while (options[index].disabled);
      highlight(index);
      return;
    }
    if (key.length !== 1) return;
    event.preventDefault();
    const now = Date.now();
    const prefix =
      (now - search.current.at > 650 ? "" : search.current.text) +
      key.toLocaleLowerCase("es-MX");
    search.current = { text: prefix, at: now };
    const index = options.findIndex(
      (option) =>
        !option.disabled &&
        option.label.toLocaleLowerCase("es-MX").startsWith(prefix),
    );
    if (index !== -1) show(index);
  }

  return (
    <>
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + "-" + active : undefined}
        disabled={inactive}
        title={current?.label ?? label}
        className={styles.trigger + " " + className}
        ref={trigger}
        onClick={() => (open ? dismiss() : show())}
        onKeyDown={keyboard}
      >
        {leading ?? current?.icon}
        <span className={styles.text}>{current?.label ?? label}</span>
        <ChevronDown size={16} aria-hidden className={styles.arrow} />
      </button>
      {open &&
        createPortal(
          <div
            id={id}
            ref={list}
            role="listbox"
            aria-label={label}
            className={styles.menu}
            popover="manual"
          >
            {options.map((option, index) => (
              <div
                key={option.value}
                id={id + "-" + index}
                role="option"
                aria-selected={index === selected}
                aria-disabled={option.disabled || undefined}
                className={styles.option}
                data-focused={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => {
                  if (!option.disabled && index !== active) highlight(index);
                }}
                onClick={() => choose(index)}
              >
                {option.icon}
                <span>{option.label}</span>
                {index === selected && <Check size={16} aria-hidden />}
              </div>
            ))}
          </div>,
          host,
        )}
    </>
  );
}
