import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { POST } from "../src/app/api/studio/route";
import { studioData } from "../src/lib/server/data";
import { ApiError } from "../src/lib/server/http";
import { uploadLogo } from "../src/lib/server/logos";
import { serviceDatabase } from "../src/lib/server/session";

const id = randomUUID();
const date = new Date().toISOString();
const url = "https://studio.invalid/api/studio?logo=" + id;
const input = (body: Buffer, mime = "image/png") =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": mime },
    body: new Uint8Array(body),
  });
const errorCode = (code: number) => (error: unknown) =>
  error instanceof ApiError && error.status === code;
const reference = (path: string) => "storage://studio-art/" + path;

async function test() {
  const original = globalThis.fetch;
  const env = { ...process.env };
  const artifacts = new Map<string, Buffer>();
  const history: string[] = [];
  const removed: string[] = [];
  let conflict = false;
  let failUpload = false;
  let current = "";
  const failures: unknown[] = [];
  Object.assign(process.env, {
    DEMO_MODE: "false",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid",
    SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
  });
  globalThis.fetch = async (input, options) => {
    try {
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      assert.equal(url.host, "db.invalid");
      const method = options?.method ?? "GET";
      const headers = new Headers(options?.headers);
      if (url.pathname === "/rest/v1/brands") {
        if (method === "GET") {
          return Response.json([
            { id, updated_at: date, name: "Marca", logo_path: current },
          ]);
        }
        assert.equal(method, "PATCH");
        assert.equal(url.searchParams.get("id"), "eq." + id);
        assert.equal(url.searchParams.get("updated_at"), "eq." + date);
        assert.equal(url.searchParams.get("active"), "eq.true");
        const body = JSON.parse(String(options?.body));
        assert.deepEqual(Object.keys(body), ["logo_path"]);
        if (conflict) return Response.json([]);
        current = body.logo_path;
        history.push(current);
        return Response.json([{ id }]);
      }
      if (url.pathname === "/rest/v1/content_pieces") {
        return Response.json([
          {
            id: randomUUID(),
            brand_id: id,
            design_assets: [],
            logo_path: history[0],
          },
          {
            id: randomUUID(),
            brand_id: randomUUID(),
            design_assets: [],
            logo_path: history[0],
          },
        ]);
      }
      if (method === "GET" && url.pathname.startsWith("/rest/v1/"))
        return Response.json([]);
      if (url.pathname === "/storage/v1/object/sign/studio-art") {
        const { expiresIn, paths } = JSON.parse(String(options?.body));
        assert.equal(expiresIn, 3600);
        assert.equal(paths.length, 2);
        return Response.json(
          paths.map((path: string) => ({
            path,
            signedURL: "/object/sign/studio-art/" + path + "?token=example",
          })),
        );
      }
      if (
        method === "DELETE" &&
        url.pathname === "/storage/v1/object/studio-art"
      ) {
        removed.push(...JSON.parse(String(options?.body)).prefixes);
        return Response.json([]);
      }
      const prefix = "/storage/v1/object/studio-art/";
      assert.equal(method, "POST");
      assert.ok(url.pathname.startsWith(prefix + id + "/logos/"));
      assert.equal(headers.get("x-upsert"), "false");
      assert.equal(headers.get("content-type"), "image/png");
      if (failUpload)
        return Response.json(
          { message: "error privado" },
          { status: 400 },
        );
      const path = url.pathname.slice(prefix.length);
      assert.ok(!artifacts.has(path) && path.endsWith(".png"));
      assert.ok(Buffer.isBuffer(options?.body));
      artifacts.set(path, options.body);
      return Response.json({ Key: path, Id: randomUUID() });
    } catch (err) {
      failures.push(err);
      throw err;
    }
  };
  try {
    const image = sharp({
      create: { width: 1600, height: 400, channels: 4, background: "#3089ba" },
    });
    const png = await image.clone().png().toBuffer();
    const jpeg = await image.clone().jpeg().toBuffer();
    const webp = await image.clone().webp().toBuffer();
    const badOrigin = input(png);
    badOrigin.headers.set("origin", "https://other.invalid");
    assert.equal((await POST(badOrigin)).status, 403);
    await assert.rejects(
      uploadLogo(input(png), "supervisor", id),
      errorCode(403),
    );
    await assert.rejects(
      uploadLogo(input(png), "admin", "../x"),
      errorCode(400),
    );
    await assert.rejects(
      uploadLogo(input(png, "image/svg+xml"), "admin", id),
      errorCode(415),
    );
    await assert.rejects(
      uploadLogo(input(Buffer.alloc(2 * 1024 * 1024 + 1)), "admin", id),
      errorCode(413),
    );
    await assert.rejects(
      uploadLogo(input(Buffer.from("<svg/>")), "admin", id),
      errorCode(400),
    );
    await assert.rejects(uploadLogo(input(jpeg), "admin", id), errorCode(400));
    const animation = Buffer.from(png);
    animation.write("acTL", 12);
    await assert.rejects(
      uploadLogo(input(animation), "admin", id),
      errorCode(400),
    );
    for (const background of ["#ffffff", "#00000000"]) {
      const blank = await sharp({
        create: { width: 16, height: 16, channels: 4, background },
      })
        .png()
        .toBuffer();
      await assert.rejects(
        uploadLogo(input(blank), "admin", id),
        errorCode(400),
      );
    }
    assert.equal(artifacts.size, 0);
    for (const [image, mime] of [
      [png, "image/png"],
      [jpeg, "image/jpeg"],
      [webp, "image/webp"],
    ] as const) {
      const result = await uploadLogo(input(image, mime), "admin", id);
      assert.deepEqual(result, { ok: true });
    }
    assert.equal(artifacts.size, 3);
    assert.equal(history.length, 3);
    for (const [path, data] of artifacts) {
      assert.ok(history.includes(reference(path)));
      const { width, height, format } = await sharp(data).metadata();
      assert.deepEqual([width, height, format], [1400, 350, "png"]);
    }
    const studio = await studioData(serviceDatabase());
    assert.ok(
      studio.brands[0].logo_url?.includes(current.slice(reference("").length)),
    );
    assert.ok(
      studio.pieces
        .find((p) => p.brand_id === id)
        ?.logo_url?.includes(history[0].slice(reference("").length)),
    );
    assert.ok(!studio.pieces.find((p) => p.brand_id !== id)?.logo_url);
    conflict = true;
    await assert.rejects(uploadLogo(input(png), "admin", id), errorCode(409));
    assert.equal(removed.length, 1);
    assert.ok(!history.includes(reference(removed[0])));
    failUpload = true;
    await assert.rejects(
      uploadLogo(input(png), "admin", id),
      (e: unknown) =>
        e instanceof ApiError &&
        e.status === 502 &&
        !e.message.includes("error privado"),
    );
    assert.equal(history.length, 3);
    assert.deepEqual(failures, []);
    console.log(
      "✓ Logos privados por marca, versiones de piezas aprobadas, permisos, tamaño, formato y concurrencia.",
    );
  } finally {
    globalThis.fetch = original;
    for (const key of [
      "DEMO_MODE",
      "NEXT_PUBLIC_SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
    ]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
