import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { POST } from "../src/app/api/auth/route";
import { activateInvitation } from "../src/lib/server/invitations";

const origin = "https://studio.invalid";
const request = (payload: object, from = origin) =>
  new Request(origin + "/api/auth?invitation=1", {
    method: "POST",
    headers: { "content-type": "application/json", origin: from },
    body: JSON.stringify(payload),
  });

async function test() {
  const originalFetch = globalThis.fetch;
  const before = { ...process.env };
  const settings = {
    DEMO_MODE: "false",
    NEXT_PUBLIC_DEMO_MODE: "false",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: randomUUID(),
    SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
  };
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  const password = randomUUID();
  const fields = {
    name: "Lucía Díaz",
    email: "lucia@example.com",
    role: "director",
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
  };
  const check = { action: "check", token };
  const accept = { action: "accept", token, password };
  const calls: string[] = [];
  const failures: unknown[] = [];
  const secrets = [
    token,
    hash,
    password,
    settings.SUPABASE_SERVICE_ROLE_KEY,
    settings.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ];
  let claim: string | null = null;
  let consumed = false;
  let authStatus = 200;
  let mismatch = false;

  Object.assign(process.env, settings);
  // Se prueba el SDK real contra respuestas simuladas. Nunca se contactan Supabase ni Resend.
  globalThis.fetch = async (input, options) => {
    try {
      const url = new URL(input instanceof Request ? input.url : String(input));
      assert.equal(url.origin, settings.NEXT_PUBLIC_SUPABASE_URL);
      assert.equal(options?.method, "POST");
      const headers = new Headers(options?.headers);
      const body = JSON.parse(String(options?.body));
      const login = url.pathname === "/auth/v1/token";
      assert.equal(
        headers.get("apikey"),
        login
          ? settings.NEXT_PUBLIC_SUPABASE_ANON_KEY
          : settings.SUPABASE_SERVICE_ROLE_KEY,
      );
      if (url.pathname === "/rest/v1/rpc/studio_manage_invite") {
        const { op } = body.p_input;
        calls.push(op);
        // La invitación solo se busca por su huella, sin usuario ni contraseña.
        assert.equal(body.p_actor, null);
        if (op === "release") {
          assert.ok(claim);
          assert.deepEqual(body.p_input, { op, hash, claim });
          claim = null;
          return Response.json({});
        }
        assert.ok(op === "check" || op === "claim");
        assert.deepEqual(Object.keys(body.p_input).sort(), ["hash", "op"]);
        assert.match(body.p_input.hash, /^[0-9a-f]{64}$/);
        if (body.p_input.hash !== hash || consumed || claim)
          return Response.json(null);
        if (op === "claim") {
          claim = randomUUID();
          secrets.push(claim);
        }
        // Ni campos adicionales de la consulta ni identificadores privados llegan al cliente.
        return Response.json({
          ...fields,
          claim,
          token_hash: hash,
          invited_by: randomUUID(),
        });
      }
      if (url.pathname === "/auth/v1/admin/users") {
        calls.push("create");
        assert.ok(claim);
        assert.deepEqual(body, {
          id: claim,
          email: fields.email,
          email_confirm: true,
          password,
          user_metadata: { full_name: fields.name },
        });
        if (authStatus !== 200)
          return Response.json(
            { message: secrets.join(" ") },
            { status: authStatus },
          );
        if (mismatch)
          return Response.json({ id: randomUUID(), email: fields.email });
        const id = claim;
        consumed = true;
        claim = null;
        return Response.json({ id, email: fields.email });
      }
      assert.ok(
        login,
        "Solo se permite la activación y el acceso por contraseña.",
      );
      calls.push("login");
      assert.equal(url.searchParams.get("grant_type"), "password");
      assert.equal(body.email, fields.email);
      assert.equal(body.password, password);
      assert.ok(consumed);
      // La cuenta ya existe cuando falla el inicio automático.
      return Response.json({ message: secrets.join(" ") }, { status: 400 });
    } catch (error) {
      failures.push(error);
      throw error;
    }
  };
  const send = async (body: object, status: number, from = origin) => {
    const res = await POST(request(body, from));
    assert.deepEqual(failures, []);
    assert.equal(res.status, status);
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    const raw = await res.text();
    for (const secret of secrets)
      assert.ok(!raw.includes(secret), "Se expuso una credencial o reserva.");
    const result = JSON.parse(raw);
    if (status >= 400) assert.deepEqual(Object.keys(result), ["error"]);
    return result;
  };
  try {
    await send(accept, 403, "https://other.invalid");
    for (const bad of ["", token.slice(1), token + "x", "!" + token.slice(1)]) {
      await send({ ...check, token: bad }, 400);
      await send({ ...accept, token: bad }, 400);
    }
    for (const invalid of [
      "x".repeat(11),
      " ".repeat(12),
      "á".repeat(37),
      "x".repeat(73),
    ])
      await send({ ...accept, password: invalid }, 400);
    for (const forged of [
      { role: "admin" },
      { email: "otro@example.com" },
      { claim: randomUUID() },
      { user_metadata: { role: "admin" } },
    ]) {
      await send({ ...check, ...forged }, 400);
      await send({ ...accept, ...forged }, 400);
    }
    assert.deepEqual(calls, []);
    const missing = randomBytes(32).toString("base64url");
    await send({ ...check, token: missing }, 410);
    await send({ ...accept, token: missing }, 410);
    assert.deepEqual(calls.splice(0), ["check", "claim"]);
    assert.deepEqual(await activateInvitation(request(check)), fields);
    assert.deepEqual(await send(check, 200), fields);
    assert.deepEqual(calls.splice(0), ["check", "check"]);
    // La reserva se libera incluso si Auth devuelve una identidad inesperada.
    for (const status of [400, 422, 429, 500, 200]) {
      authStatus = status;
      mismatch = status === 200;
      await send(
        accept,
        status === 429 ? 429 : status === 400 || status === 422 ? 422 : 503,
      );
      assert.equal(claim, null);
      assert.deepEqual(calls.splice(0), ["claim", "create", "release"]);
    }
    mismatch = false;
    assert.deepEqual(await send(accept, 200), { ok: true, signedIn: false });
    assert.deepEqual(calls.splice(0), ["claim", "create", "login"]);
    await send(check, 410);
    await send(accept, 410);
    assert.deepEqual(calls, ["check", "claim"]);
    console.log(
      "✓ Invitaciones. Validación, reserva, identidad, contraseña, reintentos y acceso manual tras el alta.",
    );
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(settings)) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
}

test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
