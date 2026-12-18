// The customer's plan and credits, and what each Claude edit really cost.
// State lives in data/ (never committed): account.json and usage.jsonl, one line per Claude call,
// so the prices in plans.json can be set from the real cost. Payments aren't connected yet.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA, ROOT } from "./config.mjs";
import { CustomerError } from "./media.mjs";

export const PLANS = JSON.parse(readFileSync(join(ROOT, "plans.json"), "utf8"));
const FILE = join(DATA, "account.json"), USAGE = join(DATA, "usage.jsonl");

/** Credits an action takes, from plans.json ("first" or "change"). */
export const price = (action) => PLANS.costs.find((c) => c.action === action)?.credits ?? 1;
const plan = (id) => PLANS.plans.find((p) => p.id === id) ?? PLANS.plans[0];
const day = (d) => d.toISOString().slice(0, 10);
const later = (iso, billing) => { // a month or a year on; the 31st becomes the last day of a short month
  const d = new Date(iso + "T00:00:00Z"), want = d.getUTCDate();
  if (billing === "year") d.setUTCFullYear(d.getUTCFullYear() + 1, d.getUTCMonth(), 1); else d.setUTCMonth(d.getUTCMonth() + 1, 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(want, last)); return day(d);
};
const allowance = (a) => { const p = plan(a.plan); return a.billing === "year" ? p.yearlyCredits ?? p.credits * 12 : p.credits; };

function load() {
  const today = day(new Date());
  // a new customer pays as they go and gets a few credits once, to try it
  const a = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { plan: PLANS.plans[0].id, billing: "month", periodStart: today, renews: later(today, "month"), used: 0, extra: PLANS.welcome ?? 0 };
  if (!PLANS.plans.some((p) => p.id === a.plan)) a.plan = PLANS.plans[0].id; // a plan that no longer exists
  while (a.renews <= today) { a.periodStart = a.renews; a.renews = later(a.renews, a.billing); a.used = 0; } // the plan's credits come back; top-ups stay
  return a;
}
function save(a) { mkdirSync(DATA, { recursive: true }); writeFileSync(FILE + ".new", JSON.stringify(a, null, 1)); renameSync(FILE + ".new", FILE); }
const left = (a) => [Math.max(0, allowance(a) - a.used), a.extra];

/** Takes credits for one Claude edit, the plan's first. Everything here is synchronous, so two requests can't both spend the last credit. */
export function charge(credits) {
  const a = load(), [monthly, extra] = left(a);
  if (monthly + extra < credits) throw new CustomerError(`You need ${credits === 1 ? "1 credit" : `${credits} credits`} for this and have ${monthly + extra}. Get more in Plans & credits.`);
  const fromPlan = Math.min(monthly, credits);
  a.used += fromPlan; a.extra -= credits - fromPlan; save(a);
}

/** Gives credits back when the edit failed. */
export function refund(credits) {
  const a = load(), back = Math.min(credits, a.used);
  a.used -= back; a.extra += credits - back; save(a);
}

/** Logs one Claude call. Uses Claude's own cost when it gives one, otherwise list prices (US$ per million tokens). */
export function record(action, usage = {}) {
  const tin = usage.input_tokens || 0, tout = usage.output_tokens || 0, write = usage.cache_creation_input_tokens || 0, read = usage.cache_read_input_tokens || 0;
  const usd = usage.cost_usd ?? ((tin + write * 1.25 + read * .1) * 4 + tout * 20) / 1e6;
  mkdirSync(DATA, { recursive: true });
  appendFileSync(USAGE, JSON.stringify({ at: new Date().toISOString(), action, in: tin + write + read, out: tout, usd: Math.round(usd * 1e4) / 1e4 }) + "\n");
}

/** Adds a pack's credits. They never run out. */
export function addPack(id) {
  const pack = PLANS.packs.find((t) => t.id === id);
  if (!pack) throw new CustomerError("That pack doesn't exist");
  const a = load(); a.extra += pack.credits; save(a);
}

export function setPlan(id, billing) {
  const p = PLANS.plans.find((x) => x.id === id);
  if (!p) throw new CustomerError("That plan doesn't exist");
  if (!["month", "year"].includes(billing) || (billing === "year" && !p.yearly)) throw new CustomerError(`${p.name} can't be paid yearly`);
  const a = load(); a.plan = id;
  if (billing !== a.billing) { const today = day(new Date()); Object.assign(a, { billing, periodStart: today, renews: later(today, billing), used: 0 }); } // a new period starts today
  save(a);
}

export function summary() {
  const a = load(), [monthly, extra] = left(a);
  const usage = {};
  if (existsSync(USAGE)) for (const line of readFileSync(USAGE, "utf8").split("\n")) {
    try { const u = JSON.parse(line); if (u.at.slice(0, 10) < a.periodStart) continue; const s = usage[u.action] ??= { calls: 0, usd: 0 }; s.calls++; s.usd += u.usd; } catch { /* a blank or broken line */ }
  }
  for (const s of Object.values(usage)) { s.avgUsd = Math.round(s.usd / s.calls * 1000) / 1000; s.usd = Math.round(s.usd * 100) / 100; }
  const { _note, ...config } = PLANS;
  return { plan: plan(a.plan), billing: a.billing, renews: a.renews, periodStart: a.periodStart, planLeft: monthly, planTotal: allowance(a), extraLeft: extra,
    creditsLeft: monthly + extra, usage, config, paymentsReady: false };
}
