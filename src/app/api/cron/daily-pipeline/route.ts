import { queueFeedback } from "../../../../lib/server/queueFeedback";
import { timingSafeEqual } from "node:crypto";
import { ApiError, endpoint } from "../../../../lib/server/http";
import { authorized } from "../../../../lib/server/session";
import { runDaily } from "../../../../lib/server/pipeline";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return endpoint(request, async () => {
    const secret = process.env.CRON_SECRET;
    if (!secret?.trim())
      throw new ApiError(503, "No se configuró el acceso del programador.");
    const expected = Buffer.from("Bearer " + secret);
    const supplied = Buffer.from(request.headers.get("authorization") ?? "");
    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    )
      throw new ApiError(401, "Acceso no autorizado.");
    queueFeedback(Date.now());
    return runDaily(null);
  });
}

// El botón usa la sesión de Studio. El navegador nunca recibe CRON_SECRET.
export function POST(request: Request) {
  return endpoint(request, async () => {
    const { id } = await authorized();
    return runDaily(id);
  });
}
