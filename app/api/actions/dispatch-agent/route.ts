import { dispatchBody } from "../../../../lib/server/contracts";
import { endpoint, readBody } from "../../../../lib/server/http";
import { authorized } from "../../../../lib/server/session";
import {
  authenticateHook,
  continueScheduled,
  mutate,
} from "../../../../lib/server/workflow";

export function POST(request: Request) {
  const machine = request.headers.has("x-webhook-secret");
  return endpoint(
    request,
    async () => {
      if (machine) {
        authenticateHook(request);
        return continueScheduled(await readBody(request, dispatchBody, 4096));
      }
      const { id, user } = await authorized();
      return mutate(id, user.role, await readBody(request, dispatchBody, 4096));
    },
    machine,
  );
}
