import { dispatchBody } from "../../../../lib/server/contracts";
import { ApiError, endpoint, readBody } from "../../../../lib/server/http";
import { authorized } from "../../../../lib/server/session";
import { mutate } from "../../../../lib/server/workflow";
export const maxDuration = 300;

export function POST(request: Request) {
  return endpoint(request, async () => {
    if (request.headers.has("x-webhook-secret"))
      throw new ApiError(
        403,
        "Solo un usuario del estudio puede iniciar una tarea.",
      );
    const { id, user } = await authorized();
    return mutate(id, user.role, await readBody(request, dispatchBody, 4096));
  });
}
