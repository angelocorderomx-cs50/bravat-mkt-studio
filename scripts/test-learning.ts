import assert from "node:assert/strict";
import { makeSeed } from "../src/data/seed";
import {
  demoMemory,
  learningContext,
  learningPatch,
  reviewPreview,
  type MemoryEdit,
  type ReviewChoice,
} from "../src/lib/learning";
import {
  dailyNotifications,
  firstPassRate,
  issuesFor,
  scheduledToday,
} from "../src/lib/notifications";
import { scope } from "../src/lib/studio";
import type { Channel, Learning, Piece, Review, Run } from "../src/lib/types";

const today = "2026-12-22";
const db = makeSeed(new Date(today + "T20:30Z"));
const [bravat, corca] = db.brands;
const state = scope(db, bravat.id);
const [original] = state.pending;
const base = demoMemory(bravat)[0];
assert.ok(base);
assert.deepEqual(demoMemory(corca), []);
const rule = (id: string, fields: Partial<Learning> = {}): Learning => ({
  ...base,
  id,
  ...fields,
});

function selection() {
  const empty = { ids: [], memory: { reglas: [], ejemplos: [] } };
  assert.deepEqual(learningContext([], bravat.id, "creator", []), empty);
  const rows = [
    rule("general", { confidence: 99 }),
    rule("prioridad", {
      agent_key: "copy",
      confidence: 5,
      is_promoted: true,
      rule_text: "  Usa   un\ngancho.  ",
    }),
    rule("redes", {
      agent_key: "smm",
      channel: "instagram",
      learning_type: "avoid",
    }),
    rule("pausa", { is_active: false, is_promoted: true }),
    rule("otra marca", { brand_id: corca.id, is_promoted: true }),
    rule("otro canal", { channel: "facebook" }),
    rule("otro agente", { agent_key: "video" }),
  ];
  const originalRows = structuredClone(rows);
  const context = learningContext(rows, bravat.id, "copy", ["instagram"]);
  assert.deepEqual(context.ids, ["prioridad", "general", "redes"]);
  assert.deepEqual(context.memory.reglas[0], {
    texto: "Usa un gancho.",
    tipo: "do",
    canal: "todos",
    obligatoria: true,
  });
  assert.equal(context.memory.reglas[2].tipo, "avoid");
  assert.deepEqual(learningContext(rows, corca.id, "copy", ["instagram"]).ids, [
    "otra marca",
  ]);
  assert.deepEqual(learningContext(rows, bravat.id, "creator", []).ids, [
    "general",
  ]);
  assert.deepEqual(
    learningContext(rows, bravat.id, "creator", ["facebook"]).ids,
    ["general", "otro canal"],
  );
  assert.deepEqual(rows, originalRows);

  const many = Array.from({ length: 14 }, (_, i) =>
    rule("rule-" + i, {
      confidence: 20 + i,
      rule_text: "Texto largo. ".repeat(31),
    }),
  );
  const examples = (channel: Channel) =>
    Array.from({ length: 5 }, (_, i) =>
      rule(channel + i, {
        channel,
        learning_type: "golden_example",
        rule_text: "Texto completo. ".repeat(90),
        is_promoted: i === 0,
        source_piece_id: "pieza" + i,
        created_at: `2026-12-0${i + 1}T12:00:00Z`,
      }),
    );
  const full = [...many, ...examples("facebook"), ...examples("instagram")];
  const single = learningContext(
    full,
    bravat.id,
    "copy",
    ["facebook"],
    "pieza4",
  );
  assert.equal(single.memory.reglas.length, 10);
  assert.equal(single.ids[0], "rule-13");
  assert.ok(single.memory.reglas.every((r) => r.texto.length <= 320));
  assert.deepEqual(single.ids.slice(10), [
    "facebook0",
    "facebook3",
    "facebook2",
  ]);
  assert.ok(single.memory.ejemplos.every((e) => e.ejemplo.length <= 630));
  const multi = learningContext(full, bravat.id, "copy", [
    "facebook",
    "instagram",
    "facebook",
  ]);
  assert.deepEqual(multi.ids.slice(10), [
    "facebook0",
    "facebook4",
    "instagram0",
    "instagram4",
  ]);
  assert.ok(multi.memory.ejemplos.every((e) => e.ejemplo.length <= 335));
  assert.equal(new Set(multi.ids).size, multi.ids.length);
}

function editing() {
  const edit: MemoryEdit = {
    type: "learning",
    id: base.id,
    op: "edit",
    brand_id: bravat.id,
    expected_updated_at: base.updated_at,
    rule_text: "  Idea  ",
  };
  assert.deepEqual(learningPatch(base, edit), { rule_text: "Idea" });
  for (const wrong of [
    { expected_updated_at: "obsoleta" },
    { brand_id: corca.id },
    { id: "otra" },
  ]) {
    assert.throws(() => learningPatch(base, { ...edit, ...wrong }), /cambió/);
  }
  for (const max of [400, 2000]) {
    const row = rule(base.id, {
      learning_type: max === 400 ? "do" : "golden_example",
    });
    for (const text of [undefined, " ", "x".repeat(max + 1)])
      assert.throws(() => learningPatch(row, { ...edit, rule_text: text }));
    assert.deepEqual(
      learningPatch(row, { ...edit, rule_text: "x".repeat(max) }),
      { rule_text: "x".repeat(max) },
    );
  }
  assert.deepEqual(
    learningPatch({ ...base, is_active: false }, { ...edit, op: "pin" }),
    { is_active: true, is_promoted: true },
  );
  assert.deepEqual(
    learningPatch({ ...base, is_promoted: true }, { ...edit, op: "pin" }),
    { is_promoted: false },
  );
  assert.deepEqual(learningPatch(base, { ...edit, op: "toggle" }), {
    is_active: false,
  });
  assert.equal(learningPatch(base, { ...edit, op: "delete" }), null);
}

function optimisticReview() {
  const before = structuredClone(db);
  const review: ReviewChoice = {
    type: "review",
    piece_id: original.id,
    expected_updated_at: original.updated_at,
    action: "approved",
    comment: "Aprobación",
  };
  const approve = reviewPreview(db, {
    ...review,
    program: true,
    scheduled_for: "2026-12-24T12:00:00Z",
    channels: ["instagram"],
  });
  const after = approve.pieces.find((p) => p.id === review.piece_id)!;
  assert.equal(after.status, "approved");
  assert.equal(after.assigned_agent_key, "smm");
  assert.equal(after.scheduled_for, original.scheduled_for);
  assert.deepEqual(after.buffer_post_ids, original.buffer_post_ids);
  assert.equal(
    scope(approve, bravat.id).pending.length,
    state.pending.length - 1,
  );
  const correction: ReviewChoice = {
    ...review,
    action: "changes_requested",
    target_agent_key: "copy",
    comment: "Acorta el cierre.",
  };
  const updated = reviewPreview(db, correction).pieces.find(
    (p) => p.id === original.id,
  )!;
  assert.equal(updated.status, "changes_requested");
  assert.equal(updated.assigned_agent_key, "copy");
  assert.equal(updated.revision_count, original.revision_count + 1);
  assert.equal(updated.reviewer_notes, correction.comment);
  const rejected = reviewPreview(db, {
    ...review,
    action: "rejected",
    comment: "Fuera de tema.",
  });
  assert.equal(
    rejected.pieces.find((p) => p.id === original.id)?.status,
    "rejected",
  );
  assert.equal(reviewPreview(approve, review), approve);
  assert.equal(
    reviewPreview(db, { ...review, expected_updated_at: "otra versión" }),
    db,
  );
  assert.equal(
    reviewPreview(db, { ...correction, target_agent_key: "smm" }),
    db,
  );
  const samples = { ...db, pieces: [{ ...original, is_sample: true }] };
  assert.equal(reviewPreview(samples, review), samples);
  // Ante error, volver al objeto original recupera también eventos y conteos.
  assert.deepEqual(db, before);
  assert.equal(scope(db, bravat.id).pending.length, state.pending.length);
}

const piece = (id: string, fields: Partial<Piece> = {}): Piece => ({
  ...original,
  id,
  is_sample: false,
  ...fields,
});
function firstDecision() {
  const pieces = [
    piece("a"),
    piece("b"),
    piece("c"),
    piece("d", { is_sample: true }),
    piece("e"),
    piece("f"),
  ];
  const decision = (
    piece_id: string,
    action: Review["action"],
    created_at: string,
  ): Review => ({ ...db.events[0], piece_id, action, created_at });
  // En invierno el lunes de Tijuana inicia a las 08:00 UTC.
  const events = [
    decision("a", "approved", "2026-12-21T16:00:00Z"),
    decision("a", "changes_requested", "2026-12-21T07:59:59Z"),
    decision("a", "scheduled", "2026-12-22T05:00:00Z"),
    decision("b", "approved", "2026-12-21T08:00:00Z"),
    decision("b", "approved", "2026-12-22T09:00:00Z"),
    decision("c", "rejected", "2026-12-22T08:00:00Z"),
    decision("d", "approved", "2026-12-21T08:00:00Z"),
    decision("e", "scheduled", "2026-12-21T20:00:00Z"),
    decision("f", "approved", "2026-12-23T08:00:00Z"),
    decision("otra marca", "approved", "2026-12-21T10:00:00Z"),
  ];
  const week = firstPassRate(pieces, events, today);
  assert.deepEqual(week, {
    current: { total: 2, approved: 1, rate: 50 },
    previous: { total: 1, approved: 0, rate: 0 },
    delta: 50,
  });
  assert.deepEqual(firstPassRate(pieces, events.toReversed(), today), week);
  assert.equal(firstPassRate(pieces, [], today).current.rate, null);
  assert.equal(firstPassRate(pieces, events.slice(3), today).delta, null);
  const summer = firstPassRate(
    pieces,
    [
      decision("a", "approved", "2026-07-06T06:59:59Z"),
      decision("b", "rejected", "2026-07-06T07:00:00Z"),
    ],
    "2026-07-06",
  );
  assert.equal(summer.delta, -100);
}

function notifications() {
  const inputs = {
    ...state,
    today,
    connections: { gemini: true },
    brand: bravat,
    bufferHealth: "connected" as const,
    demo: false,
    runs: [],
  };
  assert.deepEqual(issuesFor(inputs), []);
  assert.equal(
    issuesFor({ ...inputs, bufferHealth: "offline" })[0].target,
    "ajustes",
  );
  assert.deepEqual(
    issuesFor({ ...inputs, brand: corca, bufferHealth: "offline" }),
    [],
  );
  const failed: Run = {
    ...db.runs[0],
    agent_key: "creator",
    piece_id: null,
    status: "failed",
    error_message: "HTTP 429: RESOURCE_EXHAUSTED",
  };
  assert.match(issuesFor({ ...inputs, runs: [failed] })[0].title, /429/);
  assert.deepEqual(
    issuesFor({ ...inputs, runs: [failed, { ...failed, status: "running" }] }),
    [],
  );
  assert.deepEqual(
    issuesFor({
      ...inputs,
      runs: [{ ...failed, status: "succeeded", piece_id: "a" }, failed],
    }),
    [],
  );
  const partial = piece("partial", {
    status: "approved",
    buffer_post_ids: { facebook: "fb", instagram: "ig" },
    buffer_due_at: {
      facebook: "2026-12-23T08:00:00Z",
      instagram: "2026-12-23T07:59:59Z",
    },
  });
  assert.deepEqual(scheduledToday([partial], today)[0].targets, ["instagram"]);
  const posting: Run = {
    ...failed,
    piece_id: partial.id,
    agent_key: "smm",
    output_preview: "TikTok · Falló",
    error_message: "Fallo de Buffer",
  };
  const runs = [
    {
      ...posting,
      status: "succeeded" as const,
      output_preview: "Facebook · Programada en Buffer",
    },
    posting,
  ];
  const issues = issuesFor({ ...inputs, pieces: [partial], runs });
  assert.equal(issues[0].piece?.id, partial.id);
  assert.match(issues[0].title, /TikTok/);
  assert.deepEqual(
    issuesFor({
      ...inputs,
      runs: [{ ...posting, error_message: "Canal manual o en pausa." }],
    }),
    [],
  );
  const due = piece("due", { target_date: today });
  const groups = dailyNotifications({
    ...inputs,
    pending: [due, piece("later", { target_date: "2026-12-23" })],
    runs,
    pieces: [partial, due],
  });
  assert.deepEqual(
    groups.map((g) => [g.kind, g.items.length]),
    [
      ["review", 1],
      ["error", 1],
      ["schedule", 1],
    ],
  );
}

selection();
editing();
optimisticReview();
firstDecision();
notifications();
console.log(
  "✓ Memoria aislada por marca, canal y agente. Límites, versiones, reversión, aprobación al primer intento y notificaciones accionables.",
);
