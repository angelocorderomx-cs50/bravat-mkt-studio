import {
  activateInvitation,
  manageUsers,
} from "../../../lib/server/invitations";
import { z } from "zod";
import { endpoint, readBody } from "../../../lib/server/http";
import {
  accountChange,
  login,
  logout,
  updateAccount,
} from "../../../lib/server/session";

const credentials = z.strictObject({
  email: z.email().max(320),
  password: z.string().min(1).max(1024),
});

export function GET(request: Request) {
  return endpoint(request, () => manageUsers(request));
}

export function POST(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.has("invitation"))
    return endpoint(request, () => activateInvitation(request));
  if (params.has("users") || params.has("preview"))
    return endpoint(request, () => manageUsers(request));
  return endpoint(request, async () =>
    login(await readBody(request, credentials, 4096)),
  );
}

export function DELETE(request: Request) {
  return endpoint(request, logout);
}

export function PATCH(request: Request) {
  return endpoint(request, async () =>
    updateAccount(await readBody(request, accountChange, 8192)),
  );
}
