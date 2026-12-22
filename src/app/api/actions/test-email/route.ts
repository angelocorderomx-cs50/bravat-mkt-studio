import { z } from "zod";
import { sendReviewEmail } from "../../../../lib/email";
import { endpoint, readBody } from "../../../../lib/server/http";
import { authorized } from "../../../../lib/server/session";

export function POST(request: Request) {
  return endpoint(request, async () => {
    await authorized();
    if (request.body) await readBody(request, z.strictObject({}), 256);
    return sendReviewEmail([], true);
  });
}
