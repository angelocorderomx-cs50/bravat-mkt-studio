import assert from "node:assert/strict";
import { makeSeed } from "../src/data/seed";
import { simulate } from "../src/lib/demo";
import { day, dollars, instant, scope } from "../src/lib/studio";
import type { Action, Format } from "../src/lib/types";
const source = makeSeed(),
  brand_id = source.brands[0].id;
const start = scope(source, brand_id);
assert.equal(start.pending.length, 5);
assert.equal(scope(source, source.brands[1].id).pending.length, 4);
assert.equal(instant("2026-12-23T10:00"), "2026-12-23T18:00:00.000Z");
assert.equal(instant("2026-07-02T10:00"), "2026-07-02T17:00:00.000Z");
assert.equal(instant("2026-03-08T02:30"), null);
for (const format of [
  "reel_video",
  "carousel",
  "text_post",
  "gbp_update",
  "single_image",
] as Format[]) {
  const convert: Action = {
    type: "convert",
    trend_id: start.trends[0].id,
    target_date: day(),
    channels: [format === "gbp_update" ? "gbp" : "instagram"],
    goal: "Demostrar el producto",
    format,
  };
  let db = simulate(source, convert);
  const piece_id = db.pieces[0].id;
  assert.throws(() => simulate(db, convert));
  const publish: Action = {
    type: "dispatch",
    agent_key: "smm",
    brand_id,
    piece_id,
    scheduled_for: new Date(Date.now() + 3600000).toISOString(),
  };
  assert.throws(() => simulate(db, publish));
  function run() {
    for (let step = 0; step < 7 && db.pieces[0].assigned_agent_key; step++)
      db = simulate(db, {
        type: "dispatch",
        brand_id,
        piece_id,
        agent_key: db.pieces[0].assigned_agent_key!,
      });
    assert.equal(db.pieces[0].status, "pending_approval");
  }
  run();
  assert.equal(db.pieces[0].applied_learning_ids?.length, 4);
  const first = simulate(db, {
    type: "review",
    piece_id,
    action: "approved",
    comment: "",
    expected_updated_at: db.pieces[0].updated_at,
  });
  assert.equal(
    first.learnings?.filter((r) => r.learning_type === "golden_example").length,
    1,
  );
  assert.ok(
    first.learnings
      ?.filter((r) => r.learning_type !== "golden_example")
      .every((r) => r.successes === 1),
  );
  const review: Action = {
    type: "review",
    piece_id,
    action: "changes_requested",
    target_agent_key: "copy",
    comment: "Revisa el tono.",
    expected_updated_at: db.pieces[0].updated_at,
  };
  assert.equal(
    simulate(db, review, "admin").pieces[0].status,
    "changes_requested",
  );
  db = simulate(db, review);
  assert.equal(db.pieces[0].assigned_agent_key, "copy");
  assert.throws(() => simulate(db, publish));
  run();
  const approve: Action = {
    type: "review",
    piece_id,
    action: "approved",
    comment: "",
    expected_updated_at: db.pieces[0].updated_at,
  };
  assert.throws(() =>
    simulate(db, { ...approve, expected_updated_at: "2025-01-01" }),
  );
  const rejected = simulate(db, {
    ...approve,
    action: "rejected",
    comment: "No procede",
  });
  assert.throws(() => simulate(rejected, publish));
  db = simulate(db, approve);
  assert.equal(
    db.learnings?.filter((r) => r.learning_type === "golden_example").length,
    0,
  );
  assert.equal(
    db.learnings?.find((r) => r.rule_text === "Revisa el tono.")?.times_applied,
    1,
  );
  assert.throws(() => simulate(db, approve));
  assert.equal(simulate(db, publish).pieces[0].status, "scheduled");
  assert.equal(scope(db, source.brands[1].id).pieces.length, 24);
}
console.log(
  "Demo validada en los cinco formatos, con aislamiento de marcas, horario de Tijuana, devoluciones, rechazo y autorización.",
);

assert.equal(dollars(24.532), "$24.53");
assert.equal(dollars(441.59), "$441.59");
