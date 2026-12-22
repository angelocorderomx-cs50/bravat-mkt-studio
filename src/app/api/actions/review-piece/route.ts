import { queueFeedback } from "../../../../lib/server/queueFeedback";
import { stageBufferArt } from "../../../../lib/server/bufferStudio";
import { actionBody } from "../../../../lib/server/contracts";
import { ApiError, endpoint, readBody } from "../../../../lib/server/http";
import { authorized } from "../../../../lib/server/session";
import { mutate } from "../../../../lib/server/workflow";
export const maxDuration = 300;

export function POST(request: Request) {
  const started = Date.now();
  return endpoint(request, async () => {
    const { id, user } = await authorized();
    if (user.role !== "supervisor")
      throw new ApiError(
        403,
        "Solo el Director Creativo puede revisar piezas.",
      );
    if (new URL(request.url).searchParams.has("asset"))
      return stageBufferArt(request);
    const action = await readBody(request, actionBody);
    if (action.type !== "review")
      throw new ApiError(400, "Indica una decisión de revisión.");
    const saved = await mutate(id, user.role, action);
    if (action.action !== "approved") queueFeedback(started, action.piece_id);
    return saved;
  });
}
