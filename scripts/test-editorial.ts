import assert from "node:assert/strict";
import { makeSeed } from "../src/data/seed";
import { contentMix, editorialDay } from "../src/lib/editorial";
import { mutate } from "../src/lib/server/workflow";
import { add } from "../src/lib/studio";
import { randomUUID } from "node:crypto";

async function verify() {
  const [base, other] = makeSeed().brands;
  const section =
    "## Mix semanal de contenido\n- **35% Propiedades destacadas:** venta.\n- **25% Captación:** reportes.\n- **25% Educación:** tips.\n- **15% Confianza:** equipo.\n\n## CTAs aprobados\n- Otro tema";
  const b = { ...other, brand_md: section, logo_path: null as string | null };
  const counts = new Map<string, number>();
  for (let i = 0; i < 20; i++) {
    const pick = editorialDay(b, add("2026-12-22", i));
    assert.ok(pick);
    counts.set(pick.name, (counts.get(pick.name) ?? 0) + 1);
    if (pick.name === "Propiedades destacadas")
      assert.match(pick.advice, /Sin ficha oficial/);
    assert.ok(b.approved_ctas.includes(pick.preferred));
  }
  for (const part of contentMix(section))
    assert.equal(counts.get(part.name), part.weight / 5);
  assert.equal(
    editorialDay(b, "2026-12-22")?.name,
    editorialDay(b, "2026-12-22")?.name,
  );
  assert.equal(contentMix(section.replace("35%", "34%")).length, 0);

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = randomUUID();
  let decisions = 0;
  let text = "Casa en venta en Tijuana. Precio de $3,500,000 MXN.";
  const piece = randomUUID();
  const action = {
    type: "review",
    piece_id: piece,
    action: "approved",
    comment: "",
    expected_updated_at: new Date().toISOString(),
  } as const;
  globalThis.fetch = async (input) => {
    const url = new URL(
      input instanceof Request ? input.url : input.toString(),
    );
    assert.equal(url.hostname, "db.invalid");
    if (url.pathname.endsWith("/content_pieces"))
      return Response.json([
        { id: piece, brand_id: b.id, title: text, cta: b.approved_ctas[0] },
      ]);
    if (url.pathname.endsWith("/brands")) {
      assert.equal(url.searchParams.get("id"), "eq." + b.id);
      return Response.json(b);
    }
    if (url.pathname.endsWith("/studio_action")) {
      decisions++;
      return Response.json({ id: piece });
    }
    throw Error("Solicitud inesperada en prueba local.");
  };
  const reviewer = randomUUID();
  await assert.rejects(
    () => mutate(reviewer, "supervisor", action),
    /ficha oficial/,
  );
  text = "Prueba Bravat hoy";
  await assert.rejects(() => mutate(reviewer, "supervisor", action), /Bravat/);
  assert.equal(decisions, 0);
  text = "Qué revisar durante tu visita en Playas de Tijuana";
  await assert.rejects(() => mutate(reviewer, "supervisor", action), /logo/);
  b.logo_path = "/assets/grupo-corca-logo.png";
  await mutate(reviewer, "supervisor", action);
  assert.equal(decisions, 1);
  assert.notEqual(base.id, b.id);
  console.log(
    "✓ Rotación de pilares, ausencia de inventario y validación de la guía vigente antes de aprobar.",
  );
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
