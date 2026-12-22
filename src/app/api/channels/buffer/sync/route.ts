import { bufferSettings } from "../../../../../lib/server/bufferStudio";
import { endpoint } from "../../../../../lib/server/http";
import { authorized } from "../../../../../lib/server/session";

export const maxDuration = 120;

async function handle(request: Request) {
  return endpoint(request, async () => {
    const { user } = await authorized();
    return bufferSettings(request, user.role);
  });
}

export { handle as GET, handle as POST };
