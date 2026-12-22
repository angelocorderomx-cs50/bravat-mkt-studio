import { reconcileDaily } from "./bufferStudio";
import { after } from "next/server";
import { processFeedback } from "./feedback";

// La decisión ya está guardada. Si se agota la ventana, el cron retoma el trabajo pendiente.
export function queueFeedback(started: number, pieceId?: string) {
  if (!pieceId && process.env.BUFFER_API_KEY?.trim()) {
    try {
      after(async () => {
        try {
          await reconcileDaily();
        } catch {
          console.warn("Studio · Sigue pendiente la confirmación de Buffer.");
        }
      });
    } catch {
      console.warn(
        "Studio · La próxima consulta del tablero verificará los envíos.",
      );
    }
  }
  if (!process.env.GEMINI_API_KEY?.trim()) return;
  try {
    after(async () => {
      const remaining = () => started + 285_000 - Date.now();
      if (remaining() < 12000) return;
      try {
        await new Promise<void>((resolve) => setTimeout(resolve, 4500));
        await processFeedback(pieceId, Math.min(115_000, remaining()));
      } catch {
        console.warn("Studio · Memoria pendiente de procesamiento.");
      }
    });
  } catch {
    // Si el contexto de ejecución se cerró, la siguiente corrida recupera la tarea.
    console.warn("Studio · Memoria en espera del programador.");
  }
}
