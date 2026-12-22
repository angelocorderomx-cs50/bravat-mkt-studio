import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, endpoint, readBody } from "../../../../lib/server/http";
import { serviceDatabase } from "../../../../lib/server/session";
import { authenticateHook } from "../../../../lib/server/workflow";

const upload = z.strictObject({
  run_id: z.uuid(),
  content_type: z.enum(["image/jpeg", "image/png", "image/webp", "image/avif"]),
});

export function POST(request: Request) {
  return endpoint(
    request,
    async () => {
      authenticateHook(request);
      const { run_id, content_type } = await readBody(request, upload, 4096);
      const db = serviceDatabase();
      const { data: run, error } = await db
        .from("agent_runs")
        .select("brand_id,piece_id")
        .eq("id", run_id)
        .eq("status", "running")
        .in("agent_key", ["designer", "video"])
        .maybeSingle();
      if (error)
        throw new ApiError(503, "No se pudo verificar la tarea de producción.");
      if (!run?.piece_id)
        throw new ApiError(
          403,
          "Se necesita una tarea de diseño o video en curso.",
        );
      const path = [
        run.brand_id,
        run.piece_id,
        run_id,
        randomUUID() + "." + content_type.slice(6),
      ].join("/");
      const { data, error: failed } = await db.storage
        .from("studio-art")
        .createSignedUploadUrl(path);
      if (failed || !data)
        throw new ApiError(502, "No se pudo preparar la carga del archivo.");
      return {
        upload_url: data.signedUrl,
        reference: "storage://studio-art/" + path,
      };
    },
    true,
  );
}
