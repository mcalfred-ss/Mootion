import { test } from "node:test";
import assert from "node:assert/strict";
import { afterCut } from "../server/media.mjs";

const item = (at) => ({ title: "A", text: "", icon: "star", color: "accent", number: 0, prefix: "", suffix: "", at, picture: "", button: "" });
const graphic = (at, out, more = {}) => ({ type: "cards", at, out, morph: false, items: [item(at)], ...more });
const words = ["one", "two", "three", "four", "five"].map((w, i) => ({ w, s: i * 2, e: i * 2 + 1 })); // 0-1, 2-3, 4-5, 6-7, 8-9

test("a cut moves later times back and drops what was only inside it", () => {
  const plan = { graphics: [graphic(0, 2), graphic(4.2, 4.8), graphic(5, 9)], camera: [], transitions: [{ at: 4.5, type: "flash" }, { at: 8, type: "dip" }], caption_fixes: [] };
  const { plan: p, words: w } = afterCut(plan, words, 3.5, 5.5);
  assert.deepEqual(p.graphics.map((g) => [g.at, g.out]), [[0, 2], [3.5, 7]]); // the one inside is gone, the one after starts at the cut
  assert.deepEqual(p.transitions, [{ at: 6, type: "dip" }]);
  assert.deepEqual(w.map((x) => [x.w, x.s]), [["one", 0], ["two", 2], ["four", 4], ["five", 6]]);
});

test("caption fixes follow their words, and a morph loses the card it grew from", () => {
  const plan = { graphics: [graphic(4, 5.2), graphic(5.2, 9, { morph: true })], camera: [], transitions: [],
    caption_fixes: [{ from: 3, to: 4, text: "Four Five" }, { from: 1, to: 2, text: "gone" }] };
  const { plan: p } = afterCut(plan, words, 3.5, 5.5);
  assert.deepEqual(p.caption_fixes, [{ from: 2, to: 3, text: "Four Five" }]);
  assert.equal(p.graphics.length, 1); assert.equal(p.graphics[0].morph, false);
});
