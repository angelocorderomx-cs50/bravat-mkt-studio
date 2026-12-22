import { z } from "zod";
import { endpoint, readBody } from "../../../lib/server/http";
import { login, logout } from "../../../lib/server/session";

const credentials = z.strictObject({
  email: z.email().max(320),
  password: z.string().min(1).max(1024),
});

export function POST(request: Request) {
  return endpoint(request, async () =>
    login(await readBody(request, credentials, 4096)),
  );
}

export function DELETE(request: Request) {
  return endpoint(request, logout);
}
