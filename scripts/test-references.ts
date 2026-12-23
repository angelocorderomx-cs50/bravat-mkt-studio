import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import { POST } from "../src/app/api/studio/route";
import { ApiError } from "../src/lib/server/http";
import { serviceDatabase } from "../src/lib/server/session";
import {
  changeReference,
  referenceGallery,
  referenceLinks,
  visualReferences,
} from "../src/lib/server/references";

const brand = randomUUID();
const other = randomUUID();
const url = "https://studio.invalid/api/studio?references=" + brand;
const code = (n: number) => (e: unknown) =>
  e instanceof ApiError && e.status === n;
const body = (image: Buffer, mime = "image/png", note = "Color y encuadre") => {
  const form = new FormData();
  form.append(
    "image",
    new Blob([new Uint8Array(image)], { type: mime }),
    "ejemplo",
  );
  form.append("note", note);
  return new Request(url, { method: "POST", body: form });
};
const json = (payload: object) =>
  new Request(url, {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "content-type": "application/json" },
  });

async function permissions() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role bypassrls;
      create table public.brands(id uuid primary key);
      create function studio_touch() returns trigger language plpgsql as $$begin new.updated_at:=clock_timestamp();return new;end;$$;
      create schema storage;
      create table storage.objects(bucket_id text,name text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant insert,select on storage.objects to authenticated;
      create policy existing_access on storage.objects for all to authenticated using(true) with check(true);
      insert into storage.objects values ('studio-art','design.refs/one/file.jpg'),('studio-art','one/logos/name.png');
    `);
    await db.exec(
      readFileSync("supabase/migrations/008_visual_references.sql", "utf8"),
    );
    await db.query("insert into brands values($1),($2)", [brand, other]);
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("select * from visual_references"),
      /permission denied/,
    );
    await assert.rejects(
      db.exec(
        "insert into storage.objects values('studio-art','design.refs/one/x.jpg')",
      ),
      /row-level security/,
    );
    assert.deepEqual(
      (await db.query("select name from storage.objects")).rows,
      [{ name: "one/logos/name.png" }],
    );
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select * from visual_references"),
      /permission denied/,
    );
    await db.exec("set role service_role");
    await db.query(
      "insert into visual_references(brand_id,fingerprint) values ($1,repeat('a',64)),($2,repeat('a',64))",
      [brand, other],
    );
    await assert.rejects(
      db.query(
        "insert into visual_references(brand_id,fingerprint) values ($1,repeat('a',64))",
        [brand],
      ),
      /duplicate/,
    );
    await db.query(
      "update visual_references set note='Composición' where brand_id=$1",
      [brand],
    );
    await assert.rejects(
      db.query("update visual_references set brand_id=$1", [brand]),
      /permission denied/,
    );
    await db.query("delete from visual_references where brand_id=$1", [other]);
    assert.deepEqual(
      (await db.query("select note from visual_references")).rows,
      [{ note: "Composición" }],
    );
  } finally {
    await db.close();
  }
}

type Row = {
  brand_id: string;
  id: string;
  project_url?: string;
  note: string;
  fingerprint: string;
  updated_at: string;
};
async function test() {
  await permissions();
  const original = globalThis.fetch;
  const env = { ...process.env };
  const images = new Map<string, Buffer>();
  const rows: Row[] = [];
  const errors: unknown[] = [];
  let failRemoval = false;
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid",
    SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
    DEMO_MODE: "false",
  });
  globalThis.fetch = async (input, options) => {
    try {
      const endpoint = new URL(
        input instanceof Request ? input.url : String(input),
      );
      assert.equal(endpoint.hostname, "db.invalid");
      const p = endpoint.searchParams;
      const path = endpoint.pathname;
      const method = options?.method ?? "GET";
      const headers = new Headers(options?.headers);
      const content = () => JSON.parse(String(options?.body));
      if (path === "/rest/v1/brands") {
        assert.equal(p.get("active"), "eq.true");
        const id = p.get("id")?.slice(3);
        return Response.json(id === brand || id === other ? [{ id }] : []);
      }
      if (path === "/rest/v1/visual_references") {
        if (method === "POST") {
          const row = content();
          assert.match(row.fingerprint, /^[a-f0-9]{64}$/);
          if (
            rows.some(
              (r) =>
                r.brand_id === row.brand_id &&
                r.fingerprint === row.fingerprint,
            )
          )
            return Response.json({ code: "23505" }, { status: 409 });
          rows.unshift({ ...row, updated_at: new Date().toISOString() });
          return new Response(null, { status: 201 });
        }
        assert.ok(p.get("brand_id"));
        const found = rows.filter(
          (row) =>
            "eq." + row.brand_id === p.get("brand_id") &&
            (p.get("project_url") !== "is.null" || !row.project_url) &&
            (p.get("project_url") !== "not.is.null" || !!row.project_url) &&
            (!p.has("id") || "eq." + row.id === p.get("id")) &&
            (!p.has("updated_at") ||
              "eq." + row.updated_at === p.get("updated_at")),
        );
        if (method === "DELETE") {
          for (const row of found) rows.splice(rows.indexOf(row), 1);
          return new Response(null, { status: 204 });
        }
        if (method === "PATCH") {
          if (found[0]) {
            const current = rows.splice(rows.indexOf(found[0]), 1)[0];
            rows.unshift({ ...current, ...content() });
          }
          return Response.json(found);
        }
        if (p.has("id")) return Response.json(found);
        assert.equal(p.get("order"), "updated_at.desc,id.asc");
        assert.ok(["3","12","20"].includes(p.get("limit")??""));
        const start = Number(p.get("offset") || 0);
        return Response.json(found.slice(start, start + Number(p.get("limit"))), {
          headers: { "Content-Range": "0-2/" + found.length },
        });
      }
      if (path === "/storage/v1/object/sign/studio-art") {
        const { paths, expiresIn } = content();
        assert.equal(expiresIn, 1800);
        assert.ok(paths.length <= 3);
        return Response.json(
          paths.map((name: string) => ({
            path: name,
            signedURL: "/object/sign/studio-art/" + name + "?token=demo",
          })),
        );
      }
      if (path === "/storage/v1/object/studio-art" && method === "DELETE") {
        if (failRemoval)
          return Response.json({ message: "Privado" }, { status: 400 });
        for (const key of content().prefixes) images.delete(key);
        return Response.json([]);
      }
      const prefix = "/storage/v1/object/studio-art/";
      assert.ok(path.startsWith(prefix + "design.refs/"));
      const name = path.slice(prefix.length);
      if (method === "GET") {
        const file = images.get(name);
        return file
          ? new Response(new Uint8Array(file), {
              headers: { "content-type": "image/jpeg" },
            })
          : Response.json({ message: "Falta" }, { status: 404 });
      }
      assert.equal(method, "POST");
      assert.equal(headers.get("content-type"), "image/jpeg");
      assert.equal(headers.get("x-upsert"), "false");
      assert.ok(Buffer.isBuffer(options?.body));
      assert.equal(images.has(name), false);
      images.set(name, options.body);
      return Response.json({ Key: name, Id: randomUUID() });
    } catch (error) {
      errors.push(error);
      throw error;
    }
  };
  try {
    const db = serviceDatabase();
    const sample = (background: string) =>
      sharp({ create: { width: 1590, height: 700, channels: 3, background } });
    const png = await sample("#3089ba").withMetadata().png().toBuffer();
    const upload = (request: Request) =>
      changeReference(request, brand, "admin");
    const notAllowed = body(png);
    notAllowed.headers.set("origin", "https://other.invalid");
    assert.equal((await POST(notAllowed)).status, 403);
    await assert.rejects(
      referenceGallery(brand, "visitor" as "admin", null),
      code(403),
    );
    await assert.rejects(referenceGallery("../", "admin", null), code(400));
    await assert.rejects(
      referenceGallery(randomUUID(), "admin", null),
      code(404),
    );
    assert.deepEqual(await visualReferences(db, brand), []);
    await assert.rejects(upload(body(png, "image/svg+xml")), code(415));
    await assert.rejects(upload(body(Buffer.from("<svg/>"))), code(400));
    await assert.rejects(upload(body(png, "image/jpeg")), code(400));
    await assert.rejects(
      upload(body(png, "image/png", "a".repeat(241))),
      code(400),
    );
    await assert.rejects(
      upload(body(Buffer.alloc(4 * 1024 * 1024 + 1))),
      code(413),
    );
    const animation = Buffer.from(png);
    animation.write("acTL", 12);
    await assert.rejects(upload(body(animation)), code(400));
    assert.equal(images.size, 0);
    await changeReference(body(png), brand, "supervisor");
    await assert.rejects(upload(body(png)), code(409));
    assert.equal(images.size, 1);
    const { format, width, exif } = await sharp(
      [...images.values()][0],
    ).metadata();
    assert.equal(format, "jpeg");
    assert.equal(width, 1200);
    assert.equal(exif, undefined);
    const [first] = await visualReferences(db, brand);
    assert.match(first.accent ?? "", /^#[a-f0-9]{6}$/);
    assert.equal(first.mimeType, "image/jpeg");
    assert.equal(first.note, "Color y encuadre");
    assert.equal(
      (await sharp(Buffer.from(first.data, "base64")).metadata()).width,
      768,
    );
    assert.deepEqual(await visualReferences(db, other), []);
    await changeReference(body(png, "image/png", "Solo Corca"), other, "admin");
    const gallery = await referenceGallery(brand, "supervisor", null);
    assert.equal(gallery.items.length, 1);
    const [row] = gallery.items;
    assert.ok(row.src?.includes("/design.refs/" + brand + "/"));
    assert.ok(!("fingerprint" in row));
    await assert.rejects(
      changeReference(json({ id: row.id, action: "remove" }), other, "admin"),
      code(409),
    );
    assert.equal(images.size, 2);
    await upload(
      json({
        action: "edit",
        id: row.id,
        note: "Más aire",
        updated_at: row.updated_at,
      }),
    );
    assert.equal((await visualReferences(db, brand))[0].note, "Más aire");
    await upload(
      body(await sample("#770044").jpeg().toBuffer(), "image/jpeg", "Tono"),
    );
    await upload(
      body(await sample("#184437").webp().toBuffer(), "image/webp", "Encuadre"),
    );
    await upload(
      body(await sample("#ffffff").png().toBuffer(), "image/png", "Contraste"),
    );
    const latest = await visualReferences(db, brand);
    assert.deepEqual(
      latest.map((i) => i.note),
      ["Contraste", "Encuadre", "Tono","Más aire"],
    );
    assert.equal(latest[0].accent, undefined);
    assert.equal(
      (await referenceGallery(brand, "admin", "1")).items[0].id,
      row.id,
    );
    await upload(json({ action: "promote", id: row.id }));
    assert.equal((await visualReferences(db, brand))[0].note, "Más aire");
    failRemoval = true;
    await assert.rejects(
      upload(json({ action: "remove", id: row.id })),
      code(502),
    );
    assert.ok(rows.some((r) => r.id === row.id));
    failRemoval = false;
    await upload(json({ action: "remove", id: row.id }));
    assert.equal(
      rows.some((r) => r.id === row.id),
      false,
    );
    assert.equal(images.size, 4);
    for (const bad of [
      "https://www.behance.net.ejemplo.com/gallery/12/foo",
      "https://localhost/gallery/12",
      "http://www.behance.net/gallery/3",
      "https://www.behance.net/gallery/1/%2Fbad",
      "https://127.0.0.1/",
      "https://ejemplo.local/pagina",
      "https://usuario@ejemplo.com/",
      "https://ejemplo.com/boceto?token=privado",
      "http://ejemplo.com/",
      "javascript:alert(1)",
    ]) await assert.rejects(upload(json({ action: "link", url: bad })), code(400));
    const project="https://www.behance.net/gallery/111/Proyecto";
    await upload(json({action:"link",url:project+"?tracking=example",note:"Me gusta la textura."}));
    const link=(await referenceGallery(brand,"admin",null)).items[0];
    assert.ok("url" in link);
    assert.equal(link.url,project);
    assert.equal(link.kind,"behance");
    assert.equal(link.src,null);
    await assert.rejects(upload(json({action:"link",url:project+"2"})),code(409));
    const page = "https://ideas.ejemplo.com/proyectos/estudio/uno?tema=azul";
    await changeReference(
      json({ action: "link", url: page + "&utm_source=demo#foto", note: "Espacio negativo" }),
      brand,
      "supervisor",
    );
    const [web] = (await referenceGallery(brand, "admin", null)).items;
    assert.ok("url" in web);
    assert.equal(web.kind, "web");
    assert.equal(web.url, page);
    assert.equal(web.src, null);
    assert.deepEqual(await referenceLinks(db, brand), [
      { url: page, note: "Espacio negativo" },
      { url: project, note: "Me gusta la textura." },
    ]);
    assert.deepEqual(await referenceLinks(db, other), []);
    await assert.rejects(upload(json({ action: "link", url: page })), code(409));
    await upload(json({ action: "link", url: page.replace("uno", "dos") }));
    await upload(json({ action: "edit", id: web.id, note: "Sombras", updated_at: web.updated_at }));
    await upload(json({ action: "promote", id: web.id }));
    assert.deepEqual((await referenceLinks(db, brand))[0], { url: page, note: "Sombras" });
    failRemoval = true; // Quitar enlaces no toca el almacenamiento de imágenes.
    await upload(json({ action: "remove", id: web.id }));
    await upload(json({action:"remove",id:link.id}));
    assert.deepEqual(await referenceLinks(db, brand), [{ url: page.replace("uno", "dos"), note: "" }]);
    assert.equal((await visualReferences(db, brand)).length, 3);
    assert.equal(images.size,4);
    assert.equal((await visualReferences(db, other))[0].note, "Solo Corca");
    assert.deepEqual(errors, []);
    console.log(
      "✓ Referencias privadas. Marcas, permisos, archivos, notas, selección y tamaño para Gemini.",
    );
  } finally {
    globalThis.fetch = original;
    for (const k of [
      "NEXT_PUBLIC_SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "DEMO_MODE",
    ]) {
      if (env[k] === undefined) delete process.env[k];
      else process.env[k] = env[k];
    }
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
