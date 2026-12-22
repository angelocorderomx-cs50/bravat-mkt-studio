import { updateBody } from "../../../../lib/server/contracts";
import { endpoint, readBody } from "../../../../lib/server/http";
import { authenticateHook, updateAgent } from "../../../../lib/server/workflow";

export function POST(request: Request) {
  return endpoint(
    request,
    async () => {
      authenticateHook(request);
      return updateAgent(await readBody(request, updateBody));
    },
    true,
  );
}
