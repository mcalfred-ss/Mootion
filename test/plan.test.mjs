import test from "node:test";
import assert from "node:assert/strict";
import { cleanPlan, soundCues } from "../server/plan.mjs";
import { zoomExpr } from "../server/render.mjs";

const item = (o = {}) => ({ title: "A", text: "", icon: "check", color: "accent", number: 5, prefix: "", suffix: "", picture: "", button: "", at: 0, ...o });
const g = (o) => ({ type: "cards", at: 1, out: 4, morph: false, mode: "overlay", position: "bottom", color: "accent", sound: "auto", heading: "", subheading: "", items: [item({ at: o.at ?? 1 })], ...o });
const plan = (o = {}) => ({ reply: "Hi", suggestions: [], card_style: "clean", captions: "reveal", caption_fixes: [], show_brand: true, look: "natural", focus: { x: .5, y: .3 }, camera: [], transitions: [], music: "none", music_level: .6, sfx_level: .6, graphics: [], ...o });
const video = { duration: 20, width: 1080, height: 1920, words: [..."abcdef"].map((w, i) => ({ w, s: i, e: i + .5 })), hasTrack: false };
const clean = (o, v = {}) => cleanPlan(plan(o), { ...video, ...v });

test("times always fall inside the video", () => {
  const [x] = clean({ graphics: [g({ at: 18, out: 99 })] }).graphics;
  assert.equal(x.out, 20); assert.ok(x.items[0].at >= x.at && x.items[0].at < x.out);
  for (const y of clean({ graphics: [g({ at: -5, out: -2 }), g({ at: 500, out: 900 })] }).graphics) assert.ok(y.at >= 0 && y.out <= 20 && y.out > y.at);
});
test("graphics in the same place never overlap; different places may", () => {
  const same = clean({ graphics: [g({ at: 5, out: 9 }), g({ at: 1, out: 6 })] }).graphics;
  assert.ok(same[0].out < same[1].at);
  assert.equal(clean({ graphics: [g({ at: 1, out: 6 }), g({ type: "title", heading: "Hi", items: [], position: "top", at: 2, out: 5 })] }).graphics[0].out, 6);
  const cut = clean({ graphics: [g({ at: 1, out: 6, position: "top" }), g({ at: 3, out: 6, mode: "cutaway" })] }).graphics;
  assert.ok(cut[0].out < 3);
});
test("side positions only exist on wide video", () => {
  assert.equal(clean({ graphics: [g({ position: "left" })] }).graphics[0].position, "bottom");
  assert.equal(clean({ graphics: [g({ position: "left" })] }, { width: 1920, height: 1080 }).graphics[0].position, "left");
});
test("graphics with too few items are dropped, extra items are cut", () => {
  const r = clean({ graphics: [g({ type: "before_after", at: 1, out: 4 }), g({ type: "flow", at: 6, out: 9, items: Array(7).fill(item({ at: 6 })) })] }).graphics;
  assert.deepEqual(r.map((x) => [x.type, x.items.length]), [["flow", 4]]);
});
test("caption fixes must point at real words and not overlap", () => {
  assert.deepEqual(clean({ caption_fixes: [{ from: 2, to: 3, text: "x" }, { from: 3, to: 4, text: "y" }, { from: 5, to: 6, text: "z" }, { from: 0, to: 0, text: "q" }] }).caption_fixes.map((f) => f.from), [0, 2]);
});
test("own music needs an uploaded track", () => {
  assert.equal(clean({ music: "customer_track" }).music, "none");
  assert.equal(clean({ music: "customer_track" }, { hasTrack: true }).music, "customer_track");
});
test("only one whoosh, and 'none' is silent", () => {
  const cues = soundCues(clean({ transitions: [{ at: 5, type: "sweep" }, { at: 10, type: "sweep" }], graphics: [g({ sound: "none" })] }));
  assert.deepEqual(cues.map((c) => c[1]), ["swish", "tape"]);
});
test("camera moves don't overlap, and the render uses the same zoom as the preview", () => {
  const p = clean({ camera: [{ at: 2, out: 6, from: 1, to: 1.1 }, { at: 4, out: 8, from: 1.5, to: 1 }], transitions: [{ at: 9, type: "zoom" }] });
  assert.deepEqual(p.camera.map((c) => [c.at, c.out, c.from]), [[2, 6, 1], [6, 8, 1.3]]);
  const js = zoomExpr(p).replaceAll("if(", "IF("), at = (t) => Function("on", "IF", "gte", "lt", "exp", "return " + js)(t * 30, (c, a, b = 0) => c ? a : b, (a, b) => +(a >= b), (a, b) => +(a < b), Math.exp);
  assert.ok(Math.abs(at(4) - 1.05) < 1e-6); assert.equal(at(1), 1); assert.ok(Math.abs(at(9) - 1.12) < 1e-6);
});

test("a card only shows a picture that exists, and every new kind of card makes a sound", () => {
  const [x] = clean({ graphics: [g({ type: "product", items: [item({ at: 1, picture: "photo-1", button: "Order now please, today" }), item({ at: 1, picture: "../../secret" })] })] }, { pictures: ["still-0", "photo-1"] }).graphics;
  assert.deepEqual(x.items.map((i) => i.picture), ["photo-1", ""]); assert.ok(x.items[0].button.length <= 16);
  for (const type of ["product", "profile", "checklist"]) assert.ok(soundCues(clean({ graphics: [g({ type, items: [item({ at: 1 }), item({ at: 2 })] })] })).length >= 2);
});
test("a morph joins two graphics without a gap; titles, far-away and too short ones don't morph", () => {
  const m = (a, b) => clean({ graphics: [g({ at: 1, out: 4, ...a }), g({ type: "stat", at: 4.6, out: 8, morph: true, items: [item({ at: 5 })], ...b })] }).graphics;
  const [x, y] = m(); assert.equal(x.out, y.at); assert.ok(y.morph); assert.equal(y.items[0].at, y.at);
  assert.ok(m({ out: 6 }).every((q, i, all) => !i || all[0].out === q.at));
  for (const r of [m({ type: "title", heading: "Hi", items: [] }), m({}, { at: 9, out: 12 })]) assert.equal(r[1].morph, false);
  assert.equal(clean({ graphics: [g({ morph: true })] }).graphics[0].morph, false);
});

test("a change keeps the graphics it names, adds the new ones, and drops the rest", async () => {
  const { applyChange, CHANGE_SCHEMA } = await import("../server/plan.mjs");
  const now = clean({ graphics: [g({ at: 1, out: 3 }), g({ at: 6, out: 9, morph: false }), g({ at: 12, out: 15 })] });
  const { graphics, ...settings } = now;
  const answer = { ...settings, captions: "bold", keep_graphics: [2, 0, 0, 7, -1], new_graphics: [g({ at: 6, out: 10, heading: "Changed" })] };
  const next = cleanPlan(applyChange(now, answer), video);
  assert.equal(next.captions, "bold");
  assert.deepEqual(next.graphics.map((x) => [x.at, x.out]), [[1, 3], [6, 10], [12, 15]]); // 1 was rewritten, 0 and 2 stayed; bad numbers are ignored
  assert.deepEqual(next.graphics[0], now.graphics[0]);
  assert.ok(!("graphics" in CHANGE_SCHEMA.properties) && CHANGE_SCHEMA.required.includes("keep_graphics"));
});
