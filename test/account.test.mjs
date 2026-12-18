import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "mootion-account-"));
process.env.MOOTION_DATA = dir;
const { charge, refund, setPlan, addPack, summary, price, PLANS } = await import("../server/account.mjs");
test.after(() => rmSync(dir, { recursive: true, force: true }));

test("a new customer pays as they go with a few welcome credits; packs add credits that stay", () => {
  const start = summary();
  assert.equal(start.plan.id, "payg"); assert.equal(start.planTotal, 0); assert.equal(start.creditsLeft, PLANS.welcome);
  charge(price("first")); charge(price("change")); charge(price("change"));
  assert.throws(() => charge(price("first")), /You need 2 credits for this and have 0/);
  addPack("starter"); assert.equal(summary().creditsLeft, 30);
  charge(price("change")); refund(price("change"));
  assert.equal(summary().creditsLeft, 30);
  assert.throws(() => addPack("huge"), /doesn't exist/);
});

test("the monthly plan's credits are used before bought ones; yearly gives the whole year at once", () => {
  setPlan("business", "month"); assert.equal(summary().planTotal, 300);
  charge(1); const s = summary(); assert.equal(s.planLeft, 299); assert.equal(s.extraLeft, 30);
  setPlan("business", "year"); assert.equal(summary().planLeft, 3600);
  assert.throws(() => setPlan("payg", "year"), /can't be paid yearly/);
});
