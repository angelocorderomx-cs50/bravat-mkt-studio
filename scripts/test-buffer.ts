import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  bufferAccount,
  bufferPostStates,
  bufferChannels,
  createBufferPost,
  type BufferPostInput,
} from "../src/lib/buffer";
import { ApiError } from "../src/lib/server/http";

async function test() {
  const originalFetch = globalThis.fetch;
  const previous = process.env.BUFFER_API_KEY;
  const key = randomUUID();
  const account = {
    id: "me",
    name: null,
    organizations: [{ id: "org", name: "Estudio" }],
  };
  const channel = {
    organizationId: "org",
    service: "facebook",
    type: "page",
    name: "@pagina",
    displayName: "Página",
    isDisconnected: false,
    isLocked: false,
    isQueuePaused: false,
    allowedActions: ["scheduleUpdates"],
  };
  const linked = [
    { ...channel, id: "fb" },
    {
      ...channel,
      id: "ig",
      service: "instagram",
      type: "business",
      displayName: null,
      name: "@instagram",
    },
    { ...channel, id: "tt", service: "tiktok", type: "account" },
    { ...channel, id: "gbp", service: "googlebusiness" },
    { ...channel, id: "x", service: "twitter" },
    { ...channel, id: "detached", isDisconnected: true },
    { ...channel, id: "paused", isQueuePaused: true },
    { ...channel, id: "locked", isLocked: true },
    { ...channel, id: "viewer", allowedActions: ["readUpdates"] },
    { ...channel, id: "insta", service: "instagram", type: "profile" },
    { ...channel, id: "fb-group", type: "group" },
  ];
  const raw = "https://example.com/marca/1.jpg";
  const media = "https://example.com/marca/2.png";
  const movie = "https://example.com/marca/3.mp4";
  const future = new Date(Date.now() + 3600000).toISOString();
  const base: BufferPostInput = {
    channelId: "fb",
    channel: "facebook",
    text: "Un ejemplo con acento. ¿Revisamos?",
    scheduledFor: null,
    images: [raw, media],
  };
  const post = (edit: Partial<BufferPostInput> = {}) =>
    createBufferPost({ ...base, ...edit });
  const result = {
    __typename: "PostActionSuccess",
    post: { id: "created", dueAt: future, status: "scheduled" },
  };
  const outbound: { query: string; variables: Record<string, unknown> }[] = [];
  let reply: unknown = { data: { account } };
  let status = 200;
  let badNetwork = false;
  const lastInput = () =>
    outbound.at(-1)?.variables.input as Record<string, unknown>;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, "https://api.buffer.com");
    assert.equal(init?.method, "POST");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    const headers = new Headers(init.headers);
    assert.equal(headers.get("authorization"), "Bearer " + key);
    assert.equal(headers.get("content-type"), "application/json");
    const body = String(init.body);
    assert.ok(!body.includes(key));
    outbound.push(JSON.parse(body));
    if (badNetwork) throw new Error(key);
    return Response.json(reply, { status });
  };
  try {
    delete process.env.BUFFER_API_KEY;
    await assert.rejects(bufferAccount, /Falta la llave/);
    assert.equal(outbound.length, 0);
    process.env.BUFFER_API_KEY = key;
    assert.deepEqual(await bufferAccount(), account);
    assert.match(
      outbound.at(-1)!.query,
      /account \{ id name organizations \{ id name/,
    );
    reply = { data: { channels: linked } };
    const rows = await bufferChannels("org");
    assert.deepEqual(outbound.at(-1)?.variables, { organizationId: "org" });
    assert.match(outbound.at(-1)!.query, /\$organizationId: OrganizationId!/);
    assert.deepEqual(
      rows.slice(0, 4).map((r) => r.network),
      ["facebook", "instagram", "tiktok", "google_business"],
    );
    assert.equal(rows[1].display_name, "@instagram");
    assert.equal(rows.length, linked.length - 1);
    assert.ok(
      rows
        .slice(0, 4)
        .every((r) => r.status === "connected" && r.organization_id === "org"),
    );
    assert.ok(rows.slice(4).every((r) => r.status === "disconnected"));
    await assert.rejects(
      () => bufferChannels("diferente"),
      /otra organización/,
    );
    reply = {
      data: {
        p0: { id: "uno", status: "sent" },
        p1: { id: "dos", status: "failed" },
        p2: null,
      },
    };
    const checks = await bufferPostStates(["uno", "uno", "dos", "tres"]);
    assert.equal(checks.get("uno"), "sent");
    assert.equal(checks.get("dos"), "failed");
    assert.equal(checks.size, 2);
    assert.doesNotMatch(outbound.at(-1)!.query, /mutation|createPost/);
    reply = { data: { createPost: result } };
    assert.deepEqual(await post(), {
      id: "created",
      dueAt: future,
      status: "scheduled",
    });
    assert.match(outbound.at(-1)!.query, /createPost\(input: \$input\)/);
    assert.match(outbound.at(-1)!.query, /on MutationError/);
    const expected = {
      channelId: "fb",
      text: base.text,
      mode: "addToQueue",
      schedulingType: "automatic",
      assets: [{ image: { url: raw } }, { image: { url: media } }],
      aiAssisted: true,
    };
    assert.deepEqual(lastInput(), {
      ...expected,
      metadata: { facebook: { type: "post" } },
    });
    await post({ publishNow: true });
    assert.equal(lastInput().mode, "shareNow");
    assert.equal(lastInput().dueAt, undefined);
    await assert.rejects(
      post({ publishNow: true, scheduledFor: future }),
      /futura/,
    );
    await post({ channel: "instagram", channelId: "ig", scheduledFor: future });
    assert.deepEqual(lastInput(), {
      ...expected,
      channelId: "ig",
      mode: "customScheduled",
      dueAt: future,
      metadata: { instagram: { type: "post", shouldShareToFeed: true } },
    });
    await post({
      channel: "tiktok",
      channelId: "tt",
      video: movie,
      images: [],
    });
    assert.deepEqual(lastInput(), {
      ...expected,
      channelId: "tt",
      assets: [{ video: { url: movie } }],
      metadata: { tiktok: { isBrandOrganic: true } },
    });
    await post({
      channel: "instagram",
      channelId: "ig",
      video: movie,
      images: [],
    });
    assert.deepEqual(lastInput(), {
      ...expected,
      channelId: "ig",
      assets: [{ video: { url: movie } }],
      metadata: { instagram: { type: "reel", shouldShareToFeed: true } },
    });
    await post({ channel: "gbp", channelId: "gbp", images: [raw] });
    assert.deepEqual(lastInput(), {
      ...expected,
      channelId: "gbp",
      assets: [{ image: { url: raw } }],
      metadata: { google: { type: "whats_new" } },
    });
    reply = {
      data: {
        createPost: { ...result, post: { ...result.post, dueAt: null } },
      },
    };
    assert.equal((await post({ images: [] })).dueAt, null);
    const before = outbound.length;
    for (const url of [
      "http://example.com/1.jpg",
      "storage://studio-art/1.jpg",
      "data:image/png;base64,abc",
      "https://127.0.0.1/1.jpg",
      "https://localhost/1.jpg",
      "https://[::1]/1.jpg",
      "https://intranet.lan/1.jpg",
      "https://169.254.169.254/1.jpg",
      "https://usuario:clave@example.com/1.jpg",
      raw + "?token=clave",
      "https://example.com/preview",
      movie,
    ]) {
      await assert.rejects(() => post({ images: [url] }), /HTTPS público/);
    }
    const invalid: Partial<BufferPostInput>[] = [
      { channel: "gbp" },
      { channel: "gbp", video: movie, images: [] },
      { channel: "instagram", images: [] },
      { channel: "tiktok", images: [] },
      { video: movie },
      { channel: "instagram", images: Array(21).fill(raw) },
      { scheduledFor: "2000-06-01T13:00:00Z" },
      { scheduledFor: "fecha" },
      { text: "" },
      { text: "a".repeat(5001) },
      { channel: "instagram", text: "a\n".repeat(750) },
    ];
    for (const it of invalid) await assert.rejects(() => post(it), ApiError);
    assert.equal(outbound.length, before);
    const safe = (reason: unknown) =>
      reason instanceof ApiError && !reason.message.includes(key);
    for (const code of [
      "InvalidInputError",
      "UnauthorizedError",
      "LimitReachedError",
      "NotFoundError",
      "UnexpectedError",
    ]) {
      reply = { data: { createPost: { __typename: code, message: key } } };
      await assert.rejects(post(), safe);
    }
    reply = { data: { createPost: result }, errors: [{ message: key }] };
    await assert.rejects(post(), safe);
    reply = {
      data: {
        createPost: { ...result, post: { ...result.post, status: "draft" } },
      },
    };
    await assert.rejects(post(), safe);
    reply = { data: null };
    await assert.rejects(post(), safe);
    status = 429;
    await assert.rejects(post(), /límite de Buffer/);
    status = 401;
    await assert.rejects(bufferAccount, /rechazó el acceso/);
    badNetwork = true;
    const attempts = outbound.length;
    await assert.rejects(post(), safe);
    assert.equal(outbound.length, attempts + 1);
    console.log(
      "✓ Buffer GraphQL sin red. Organizaciones, cuatro redes, cola y fecha, restricciones de medios, errores sin llaves y sin reintentos de publicación.",
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (previous === undefined) delete process.env.BUFFER_API_KEY;
    else process.env.BUFFER_API_KEY = previous;
  }
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
