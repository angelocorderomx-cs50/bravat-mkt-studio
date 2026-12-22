import { checkModels } from "../../../lib/server/modelCheck";
import { actionBody } from "../../../lib/server/contracts";
import { studioData } from "../../../lib/server/data";
import { endpoint, readBody } from "../../../lib/server/http";
import { uploadLogo } from "../../../lib/server/logos";
import { authorized } from "../../../lib/server/session";
import { configuration, mutate } from "../../../lib/server/workflow";

export const maxDuration = 300;

export function GET(request: Request) {
  return endpoint(request, async () => {
    const { db, user } = await authorized();
    return { data: await studioData(db), user, connections: configuration() };
  });
}

export function POST(request: Request) {
  return endpoint(request, async () => {
    const { id, user } = await authorized();
    if (new URL(request.url).searchParams.get("check") === "gemini")
      return checkModels();
    const logo = new URL(request.url).searchParams.get("logo");
    if (logo !== null) return uploadLogo(request, user.role, logo);
    return mutate(id, user.role, await readBody(request, actionBody));
  });
}
