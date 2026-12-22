// Todo el tráfico se intercepta aquí, incluso las operaciones de Storage y los errores de red.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { makeSeed } from "../src/data/seed";
import {
  bufferSettings,
  checkProgram,
  scheduleApproved,
  stageBufferArt,
} from "../src/lib/server/bufferStudio";
import { serviceDatabase } from "../src/lib/server/session";
import { mutate } from "../src/lib/server/workflow";
import { actionBody } from "../src/lib/server/contracts";
import type {
  Action,
  BufferConnection,
  Channel,
  Piece,
  Run,
  User,
} from "../src/lib/types";
type Review = Extract<Action, { type: "review" }>;

const studio = "https://studio.example.com/api/channels/buffer/sync";
const dbUrl = "https://studio-db.example.com";
const { brands, pieces } = makeSeed();
const [bravat, corca] = brands;
const creative = randomUUID();
const version = new Date().toISOString();
const date = new Date(Date.now() + 3600000).toISOString();
const video = "https://cdn.example.com/bravat/logo.mp4";
const source: Piece = {
  ...pieces[0],
  id: randomUUID(),
  brand_id: bravat.id,
  status: "pending_approval",
  updated_at: version,
  is_sample: false,
  format: "reel_video",
  title: "Guía de seguimiento",
  script: "Un recorrido por Bravat.",
  channels: ["gbp", "instagram", "facebook", "tiktok"],
  design_assets: [],
  video_url: video,
  brief: {},
  copy_by_channel: {
    facebook: "Visita #Bravat",
    instagram: "Una guía",
    tiktok: "Una visita",
    gbp: "Guía en Tijuana",
  },
  hooks_ab: undefined,
  cta: "Conoce Bravat",
  hashtags: ["#Bravat", "#México"],
  scheduled_for: null,
};
const review: Review = {
  type: "review",
  action: "approved",
  comment: "",
  piece_id: source.id,
  expected_updated_at: version,
  program: true,
  channels: ["facebook"],
  buffer_targets: { facebook: "fb", instagram: "ig", gbp: "mapa" },
  video_logo_confirmed: true,
};
const settings = (data?: object, role: User["role"] = "admin") =>
  bufferSettings(
    new Request(
      studio,
      data
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    ),
    role,
  );

async function test() {
  const previous = globalThis.fetch;
  const env = process.env;
  const key = randomUUID();
  const credentials = {
    BUFFER_API_KEY: key,
    NEXT_PUBLIC_SUPABASE_URL: dbUrl,
    SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
  };
  process.env = { NODE_ENV: "test", ...credentials };
  type Input = {
    mode: string;
    channelId: string;
    text: string;
    dueAt?: string;
    assets: unknown[];
  };
  const requests: Input[] = [];
  const rows: BufferConnection[] = [];
  const runs: Partial<Run>[] = [];
  const events: unknown[] = [];
  const stored = new Map<string, Uint8Array>();
  const errors: unknown[] = [];
  let piece = { ...source },
    syncs = 0,
    approvals = 0;
  let mismatch = false,
    stale = false,
    syncFailure = false,
    orgFailure = false,
    postFailure = "";
  const db = serviceDatabase();
  const approve = (changes: Partial<Review> = {}) =>
    mutate(creative, "supervisor", { ...review, ...changes });
  const stage = (bytes: Uint8Array, channel: Channel) =>
    stageBufferArt(
      new Request(
        studio +
          "?" +
          new URLSearchParams({ asset: piece.id, version, channel }),
        {
          method: "POST",
          headers: { "content-type": "image/jpeg" },
          body: new Uint8Array(bytes),
        },
      ),
    );
  globalThis.fetch = async (input, init) => {
    try {
      const u = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      const method = init?.method ?? "GET";
      const headers = new Headers(init?.headers);
      const p = u.searchParams;
      if (u.origin === "https://api.buffer.com") {
        assert.equal(headers.get("authorization"), "Bearer " + key);
        const { query, variables } = JSON.parse(String(init?.body));
        if (query.includes("StudioAccount"))
          return Response.json({
            data: {
              account: {
                id: "me",
                name: "Director",
                organizations: [
                  { id: "a", name: "Principal" },
                  { id: "b", name: "Adicional" },
                ],
              },
            },
          });
        if (query.includes("StudioChannels")) {
          const org = variables.organizationId;
          if (orgFailure && org === "b")
            return Response.json({ errors: [{ message: key }] });
          const channel = {
            organizationId: org,
            displayName: null,
            name: "Bravat",
            type: "page",
            isDisconnected: false,
            isLocked: false,
            isQueuePaused: false,
            allowedActions: ["scheduleUpdates"],
          };
          return Response.json({
            data: {
              channels:
                org === "a"
                  ? [
                      { ...channel, id: "fb", service: "facebook" },
                      {
                        ...channel,
                        id: "ig",
                        service: "instagram",
                        type: "business",
                      },
                    ]
                  : [{ ...channel, id: "mapa", service: "googlebusiness" }],
            },
          });
        }
        assert.match(query, /createPost\(/);
        assert.equal(piece.status, "approved");
        assert.equal(piece.brand_id, bravat.id);
        const post: Input = variables.input;
        requests.push(post);
        return Response.json({
          data: {
            createPost:
              postFailure === post.channelId
                ? { __typename: "InvalidInputError", message: key }
                : {
                    __typename: "PostActionSuccess",
                    post: {
                      id: "ok-" + post.channelId,
                      dueAt: date,
                      status: post.mode === "shareNow" ? "sent" : "scheduled",
                    },
                  },
          },
        });
      }
      assert.equal(u.origin, dbUrl);
      assert.equal(
        headers.get("apikey"),
        credentials.SUPABASE_SERVICE_ROLE_KEY,
      );
      if (u.pathname.startsWith("/storage/v1/object/")) {
        const path = u.pathname.slice("/storage/v1/object/".length);
        assert.ok(
          path.includes(
            "/" +
              bravat.id +
              "/" +
              piece.id +
              "/buffer/" +
              version.replace(/\D/g, "") +
              "/",
          ),
        );
        if (method === "GET") {
          assert.ok(path.startsWith("studio-art/"));
          const data = stored.get(path);
          return data
            ? new Response(new Uint8Array(data))
            : Response.json({ message: "Sin archivo" }, { status: 404 });
        }
        assert.equal(method, "POST");
        assert.equal(headers.get("x-upsert"), "false");
        assert.equal(
          piece.status,
          path.startsWith("studio-art/") ? "pending_approval" : "approved",
        );
        assert.ok(!stored.has(path));
        let blob = init?.body;
        if (blob instanceof FormData) blob = blob.get("") as Blob;
        const bytes =
          blob instanceof Blob
            ? new Uint8Array(await blob.arrayBuffer())
            : blob;
        assert.ok(bytes instanceof Uint8Array);
        stored.set(path, bytes);
        return Response.json({ Key: path, Id: randomUUID() });
      }
      const body = JSON.parse(String(init?.body ?? "{}"));
      const path = u.pathname.slice("/rest/v1/".length);
      if (path === "rpc/studio_buffer_sync") {
        syncs++;
        if (syncFailure)
          return Response.json(
            { code: "XX000", message: key },
            { status: 400 },
          );
        for (const row of body.p_channels)
          rows.push({ ...row, enabled: false, brand_id: null });
        return new Response(null, { status: 204 });
      }
      if (path === "rpc/studio_buffer_assign") {
        const row = rows.find((r) => r.channel_id === body.p_channel_id);
        if (
          !row ||
          row.network !== body.p_network ||
          body.p_brand_id !== bravat.id
        )
          return Response.json(
            { code: "P0001", message: "Solo Bravat." },
            { status: 400 },
          );
        Object.assign(row, { brand_id: bravat.id, enabled: body.p_enabled });
        return new Response(null, { status: 204 });
      }
      if (path === "channel_connections") {
        if (!p.has("channel_id")) return Response.json(rows);
        for (const [field, value] of Object.entries({
          brand_id: bravat.id,
          enabled: true,
          status: "connected",
        }))
          assert.equal(p.get(field), "eq." + value);
        const selected = rows.filter(
          (r) =>
            p.get("channel_id") === "eq." + r.channel_id &&
            p.get("network") === "eq." + r.network &&
            r.enabled,
        );
        return Response.json(
          mismatch
            ? selected.map((r) => ({ ...r, brand_id: corca.id }))
            : selected,
        );
      }
      if (path === "brands")
        return Response.json(piece.brand_id === bravat.id ? bravat : corca);
      if (path === "agents") return Response.json({ is_active: true });
      if (path === "content_pieces") {
        assert.equal(p.get("id"), "eq." + piece.id);
        if (method === "GET") {
          assert.equal(
            p.get("status"),
            p.has("brands.slug")
              ? "in.(pending_approval,approved)"
              : "eq." +
                  (piece.status === "approved"
                    ? "approved"
                    : "pending_approval"),
          );
          assert.equal(p.get("updated_at"), "eq." + version);
          if (p.has("brands.slug")) {
            assert.equal(p.get("brands.slug"), "eq.bravat");
            return Response.json([
              {
                ...piece,
                brands: piece.brand_id === bravat.id ? bravat : corca,
              },
            ]);
          }
          return Response.json(
            ["pending_approval", "approved"].includes(piece.status)
              ? [piece]
              : [],
          );
        }
        assert.equal(method, "PATCH");
        assert.equal(p.get("status"), "eq.approved");
        if (body.buffer_selected_channels) {
          assert.equal(p.get("updated_at"), "eq." + piece.updated_at);
          if (stale) return Response.json([]);
        }
        Object.assign(piece, body);
        return Response.json([{ id: piece.id }]);
      }
      if (path === "rpc/studio_can_publish")
        return Response.json(
          piece.status === "approved" &&
            !piece.buffer_selected_channels?.length,
        );
      if (path === "rpc/studio_action") {
        assert.equal(body.p_user_id, creative);
        assert.equal(body.p_action.action, "approved");
        assert.equal(piece.status, "pending_approval");
        approvals++;
        piece = {
          ...piece,
          status: "approved",
          updated_at: new Date(Date.now() + 1000).toISOString(),
        };
        return Response.json(piece);
      }
      if (path === "agent_runs") {
        if (method === "POST") {
          assert.equal(body.agent_key, "smm");
          assert.equal(body.brand_id, bravat.id);
          assert.equal(body.piece_id, piece.id);
          assert.equal(body.requested_by, creative);
          assert.ok(!runs.some((r) => r.status === "running"));
          const id = randomUUID();
          runs.push({ ...body, id });
          return Response.json({ id });
        }
        const run = runs.find((r) => "eq." + r.id === p.get("id"));
        assert.ok(run);
        Object.assign(run, body);
        return new Response(null, { status: 204 });
      }
      if (path === "approval_events") {
        assert.equal(body.action, "scheduled");
        events.push(body);
        return new Response(null, { status: 201 });
      }
      throw Error("Solicitud inesperada en prueba: " + path);
    } catch (e) {
      errors.push(e);
      throw e;
    }
  };
  try {
    const sync = { action: "sync" };
    const assign = {
      action: "assign",
      network: "facebook",
      channelId: "fb",
      brandId: bravat.id,
      enabled: true,
    };
    assert.equal(
      (await settings({ action: "test" }, "supervisor")).verified,
      true,
    );
    await assert.rejects(settings(sync, "supervisor"), /administración/);
    await assert.rejects(settings(assign, "supervisor"), /administración/);
    orgFailure = true;
    await assert.rejects(settings(sync), /Buffer/);
    assert.equal(syncs, 0);
    orgFailure = false;
    syncFailure = true;
    await assert.rejects(settings(sync), /guardar la sincronización/);
    syncFailure = false;
    const listed = await settings(sync);
    assert.deepEqual(
      listed.connections.map((r) => [
        r.channel_id,
        r.organization_name,
        r.enabled,
      ]),
      [
        ["fb", "Principal", false],
        ["ig", "Principal", false],
        ["mapa", "Adicional", false],
      ],
    );
    await assert.rejects(settings({ ...assign, brandId: corca.id }), /Bravat/);
    await assert.rejects(settings({ ...assign, network: "tiktok" }), /Bravat/);
    await settings(assign);
    await settings({ ...assign, channelId: "ig", network: "instagram" });
    await settings({
      ...assign,
      channelId: "mapa",
      network: "google_business",
    });
    assert.ok(
      (await settings()).connections.every(
        (r) => r.enabled && r.brand_id === bravat.id,
      ),
    );

    assert.throws(() => checkProgram(corca, source, review), /Bravat/);
    assert.throws(
      () =>
        checkProgram(bravat, source, {
          ...review,
          scheduled_for: "2020-01-01T00:00:00Z",
        }),
      /futura/,
    );
    assert.throws(
      () =>
        checkProgram(
          bravat,
          { ...source, buffer_post_ids: { facebook: "ya-existe" } },
          review,
        ),
      /versión/,
    );
    assert.equal(
      actionBody.safeParse({ ...review, channels: ["facebook", "facebook"] })
        .success,
      false,
    );
    await assert.rejects(
      mutate(creative, "unknown", review),
      /Admin o Director/,
    );
    await assert.rejects(approve({ video_logo_confirmed: false }), /logo/);
    piece = { ...source, brand_id: corca.id };
    await assert.rejects(approve(), /Bravat/);
    await assert.rejects(
      stage(new Uint8Array(), "facebook"),
      /vigente de Bravat/,
    );
    await assert.rejects(
      scheduleApproved(
        db,
        creative,
        { ...piece, status: "approved" },
        corca,
        review,
      ),
      /Bravat/,
    );
    assert.equal(approvals, 0);
    assert.equal(requests.length, 0);

    piece = { ...source };
    assert.equal((await approve({ scheduled_for: date })).warning, undefined);
    assert.equal(requests[0].channelId, "fb");
    assert.equal(requests[0].mode, "customScheduled");
    assert.equal(requests[0].dueAt, date);
    assert.equal(
      requests[0].text,
      "Visita #Bravat\n\nConoce Bravat\n\n#México",
    );
    assert.deepEqual(requests[0].assets, [{ video: { url: video } }]);
    assert.deepEqual(piece.buffer_post_ids, { facebook: "ok-fb" });
    assert.equal(piece.status, "scheduled");
    assert.equal(events.length, 1);
    await assert.rejects(approve(), /cambió/);
    assert.equal(requests.length, 1);

    piece = { ...source };
    delete process.env.BUFFER_API_KEY;
    assert.equal((await settings()).configured, false);
    await assert.rejects(settings(assign), /llave/);
    assert.match((await approve()).warning ?? "", /llave/);
    assert.equal(piece.status, "approved");
    process.env.BUFFER_API_KEY = key;
    piece = { ...source };
    assert.match(
      (await approve({ buffer_targets: {} })).warning ?? "",
      /manual/,
    );
    assert.equal(piece.status, "approved");
    piece = { ...source };
    mismatch = true;
    assert.match((await approve()).warning ?? "", /desconectado/);
    mismatch = false;
    piece = { ...source };
    stale = true;
    assert.match((await approve()).warning ?? "", /Verifica la cola/);
    stale = false;
    assert.equal(requests.length, 1);

    piece = { ...source };
    postFailure = "ig";
    const partial = await approve({
      channels: ["facebook", "instagram", "tiktok"],
    });
    assert.match(partial.warning ?? "", /Enviada a Buffer en Facebook/);
    assert.match(partial.warning ?? "", /Instagram/);
    assert.match(partial.warning ?? "", /TikTok/);
    assert.deepEqual(piece.buffer_post_ids, { facebook: "ok-fb" });
    assert.deepEqual(piece.buffer_due_at, { facebook: date });
    assert.equal(piece.status, "approved");
    assert.deepEqual(
      runs.slice(-3).map((r) => r.status),
      ["succeeded", "failed", "failed"],
    );
    assert.equal(requests.length, 3);
    assert.equal(events.length, 1);
    postFailure = "";

    piece = {
      ...source,
      format: "carousel",
      video_url: null,
      script:
        "Lámina 1. Texto: Seguimiento. Indicación visual: Azul.\nLámina 2. Texto: Cierre. Indicación visual: Blanco.",
    };
    const jpeg = await sharp({
      create: { width: 1080, height: 1080, channels: 3, background: "#3089ba" },
    })
      .jpeg()
      .toBuffer();
    await assert.rejects(stage(jpeg, "instagram"), /tamaño/);
    const a = await stage(jpeg, "facebook"),
      b = await stage(jpeg, "facebook"),
      cover = await stage(jpeg, "gbp");
    assert.equal(stored.size, 3);
    assert.ok(
      [...stored.keys()].every((path) => path.startsWith("studio-art/")),
    );
    assert.equal(
      (
        await approve({
          channels: ["gbp", "facebook"],
          buffer_assets: { facebook: [a.id, b.id], gbp: [cover.id] },
        })
      ).warning,
      undefined,
    );
    assert.equal(piece.status, "scheduled");
    assert.equal(piece.scheduled_for, date);
    assert.deepEqual(piece.buffer_post_ids, {
      facebook: "ok-fb",
      gbp: "ok-mapa",
    });
    assert.equal(requests.length, 5);
    for (const [i, ids] of [
      [3, [cover.id]],
      [4, [a.id, b.id]],
    ] as const) {
      const outgoing = requests[i];
      assert.equal(outgoing.mode, "addToQueue");
      assert.equal(outgoing.assets.length, ids.length);
      outgoing.assets.forEach((asset, n) => {
        const url = (asset as { image: { url: string } }).image.url;
        assert.ok(
          url.startsWith(dbUrl + "/storage/v1/object/public/studio-published/"),
        );
        assert.ok(url.endsWith("/" + ids[n] + ".jpg"));
        assert.ok(!url.includes("?"));
      });
    }
    assert.equal(stored.size, 6);
    piece = { ...source };
    const beforeCount = approvals;
    await mutate(creative, "admin", { ...review, publish_now: true });
    assert.equal(requests.at(-1)?.mode, "shareNow");
    assert.equal(piece.status, "published");
    assert.equal(approvals, beforeCount + 1);
    piece = { ...source, status: "approved" };
    await approve({ already_approved: true, publish_now: true });
    assert.equal(piece.status, "published");
    assert.equal(
      approvals,
      beforeCount + 1,
      "programar una versión aprobada no repite la decisión",
    );
    assert.ok(!JSON.stringify([runs, partial]).includes(key));
    assert.deepEqual(errors, []);
    console.log(
      "✓ Buffer en Studio sin red. Permisos, marcas, conexión, errores parciales, aprobación, video, carrusel y portada pública.",
    );
  } finally {
    globalThis.fetch = previous;
    process.env = env;
    if (errors.length) throw errors[0];
  }
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
