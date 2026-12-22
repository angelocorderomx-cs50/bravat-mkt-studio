"use client";

import { useId, useSyncExternalStore } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { useStudio } from "./ui";

// La misma operación puede verse desde Resumen o Ajustes durante la generación.
const listeners = new Set<() => void>();
let running = false;
function subscribe(update: () => void) {
  listeners.add(update);
  return () => {
    listeners.delete(update);
  };
}
function markRunning(value: boolean) {
  running = value;
  listeners.forEach((update) => update());
}

export function GenerateToday() {
  const { brand, demo, busy, connections, notify, refresh } = useStudio();
  const generating = useSyncExternalStore(
    subscribe,
    () => running,
    () => false,
  );
  const hintId = useId();
  const hint =
    brand.slug !== "bravat"
      ? "Generación diaria en pausa. Selecciona Bravat para generar."
      : demo
        ? "Simulación · La generación con IA está desactivada."
        : !connections.gemini
          ? "Agrega GEMINI_API_KEY en Vercel y vuelve a desplegar."
          : "";

  async function generate() {
    if (running || busy || hint) return;
    markRunning(true);
    try {
      const response = await fetch("/api/cron/daily-pipeline", {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        notify(
          result.error || "No se pudo completar la generación de hoy.",
          true,
        );
        return;
      }
      notify(
        result.message ||
          (result.created
            ? "Las nuevas piezas están en la bandeja de aprobación."
            : "No hay piezas nuevas para revisar."),
        result.failed > 0,
      );
    } catch {
      notify(
        "No pudimos confirmar el resultado. Revisa el registro de agentes antes de reintentar.",
        true,
      );
    } finally {
      refresh();
      markRunning(false);
    }
  }

  return (
    <div className="mg-generate">
      <button
        type="button"
        className="primary"
        disabled={busy || generating || Boolean(hint)}
        aria-busy={generating}
        aria-describedby={hint ? hintId : undefined}
        onClick={generate}
      >
        {generating ? (
          <LoaderCircle size={17} className="animate-spin" />
        ) : (
          <Sparkles size={17} />
        )}
        {generating ? "Generando para Bravat…" : "Generar piezas de hoy ahora"}
      </button>
      {hint && <small id={hintId}>{hint}</small>}
    </div>
  );
}
