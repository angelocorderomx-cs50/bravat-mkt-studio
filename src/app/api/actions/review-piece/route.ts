import { actionBody } from "../../../../lib/server/contracts";
import { ApiError, endpoint, readBody } from "../../../../lib/server/http";
import { authorized } from "../../../../lib/server/session";
import { mutate } from "../../../../lib/server/workflow";
export const maxDuration = 120;

export function POST(request: Request) {
  return endpoint(request, async () => {
    const { id, user } = await authorized();
    if (user.role !== "supervisor")
      throw new ApiError(403, "Solo la supervisora puede revisar piezas.");
    const action = await readBody(request, actionBody);
    if (action.type !== "review")
      throw new ApiError(400, "Indica una decisión de revisión.");
    return mutate(id, user.role, action);
  });
}
