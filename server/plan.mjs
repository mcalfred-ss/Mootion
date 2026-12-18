// The edit plan: the only thing Claude produces. It is data (what appears, when, and how), never code,
// so a bad answer can at worst look odd; it cannot run anything.
import { z } from "zod";

export const TYPES = ["title", "cards", "before_after", "flow", "fan", "stat", "ranked", "timeline", "steps", "gauge", "chart", "product", "profile", "checklist"];
export const CARD_STYLES = ["glow", "clean", "bold", "fade", "glass"];      // drawn by engine/styles.css
export const COLORS = ["accent", "red", "green", "blue", "amber", "purple", "orange"];
export const ICONS = ["none", "eye", "bell", "target", "globe", "server", "shield", "lock", "file", "bolt", "x", "check", "arrow", "record", "sparkle",
  "user", "users", "phone", "money", "cart", "heart", "star", "clock", "pin", "home", "car", "chat", "play", "gift", "book", "chart", "calendar", "tool"];
export const SOUNDS = ["auto", "none", "pop", "click", "blip", "shimmer", "chime", "impact", "drop", "tape", "glitch", "riser"];
// how many items each graphic takes: [fewest, most]
const ITEMS = { title: [0, 0], cards: [1, 3], before_after: [2, 2], flow: [2, 4], fan: [2, 3], stat: [1, 1], ranked: [2, 5], timeline: [2, 4],
  steps: [2, 4], gauge: [1, 1], chart: [3, 8], product: [1, 3], profile: [1, 4], checklist: [2, 5] };

const item = z.object({
  title: z.string(), text: z.string(), icon: z.enum(ICONS), color: z.enum(COLORS),
  number: z.number(), prefix: z.string(), suffix: z.string(), at: z.number(),
  picture: z.string(), button: z.string(),
});
const graphic = z.object({
  type: z.enum(TYPES), at: z.number(), out: z.number(), morph: z.boolean(),
  mode: z.enum(["overlay", "cutaway"]), position: z.enum(["top", "bottom", "left", "right"]),
  color: z.enum(COLORS), sound: z.enum(SOUNDS), heading: z.string(), subheading: z.string(), items: z.array(item),
});
export const Plan = z.object({
  reply: z.string().describe("What you did, said to the customer in plain words"),
  suggestions: z.array(z.string()).describe("Two or three short follow-up requests the customer could tap"),
  card_style: z.enum(CARD_STYLES),
  captions: z.enum(["reveal", "bold", "none"]),
  caption_fixes: z.array(z.object({ from: z.number(), to: z.number(), text: z.string() })),
  show_brand: z.boolean(),
  look: z.enum(["natural", "vivid"]),
  focus: z.object({ x: z.number(), y: z.number() }),
  camera: z.array(z.object({ at: z.number(), out: z.number(), from: z.number(), to: z.number() })),
  transitions: z.array(z.object({ at: z.number(), type: z.enum(["sweep", "flash", "dip", "zoom"]) })),
  music: z.enum(["none", "soft_beat", "calm", "customer_track"]),
  music_level: z.number(), sfx_level: z.number(),
  graphics: z.array(graphic),
});
const { $schema, ...schema } = z.toJSONSchema(Plan);
export const PLAN_SCHEMA = schema;

/** A change: the small settings again, but only the graphics that are new or changed. Writing less makes a change cheaper. */
export const Change = Plan.omit({ graphics: true }).extend({
  keep_graphics: z.array(z.number()).describe("Numbers of the current graphics that stay exactly as they are"),
  new_graphics: z.array(graphic).describe("Graphics that are new or changed, written in full"),
});
const { $schema: _, ...change } = z.toJSONSchema(Change);
export const CHANGE_SCHEMA = change;

/** Turns a change back into a whole plan: the kept graphics, in their old form, plus the new ones. */
export function applyChange(current, raw) {
  const { keep_graphics, new_graphics, ...rest } = Change.parse(raw);
  const keep = [...new Set(keep_graphics.filter((i) => Number.isInteger(i) && i >= 0 && i < current.graphics.length))];
  return { ...rest, graphics: [...keep.map((i) => current.graphics[i]), ...new_graphics] };
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, Number.isFinite(x) ? x : a));
const r2 = (x) => Math.round(x * 100) / 100;
const cut = (s, n) => { s = s.replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };

/** Turns whatever Claude planned into something that always fits this video: times inside it, nothing on top of anything else. */
export function cleanPlan(raw, { duration, width, height, words, hasTrack, pictures = [] }) {
  const plan = Plan.parse(raw), wide = width > height * 1.2;
  const unit = (x) => clamp(x, 0, 1);

  let graphics = plan.graphics.filter((g) => g.items.length >= ITEMS[g.type][0] && (ITEMS[g.type][1] || g.heading.trim())).map((g) => {
    const at = r2(clamp(g.at, 0, Math.max(0, duration - 1))), out = r2(clamp(g.out, at + 1, duration));
    const items = g.items.slice(0, ITEMS[g.type][1]).map((i) => ({ ...i, title: cut(i.title, g.type === "chart" ? 7 : 34), text: cut(i.text, 60), prefix: cut(i.prefix, 6), suffix: i.suffix.slice(0, 10), button: cut(i.button, 16), picture: pictures.includes(i.picture) ? i.picture : "",
      at: r2(clamp(i.at, at, Math.max(at, out - .8))) }));
    if (g.type === "before_after" && items[1].at < at + .6) items[1].at = r2(Math.min(at + 1.2, out - .8));
    const position = !wide && (g.position === "left" || g.position === "right") ? "bottom" : g.position;
    return { ...g, at, out, items, position, mode: g.type === "gauge" || g.type === "chart" ? "cutaway" : g.mode, heading: cut(g.heading, 48), subheading: cut(g.subheading, 60) };
  }).sort((a, b) => a.at - b.at);

  // two graphics in one place (or anything during a full-screen scene) would collide: the earlier one leaves first
  const clash = (a, b) => a.mode === "cutaway" || b.mode === "cutaway" || a.position === b.position ||
    (wide && [a, b].some((g) => g.position === "bottom" || g.position === "top"));
  const kept = [];
  for (const g of graphics) {
    const prev = kept.at(-1);       // a morph needs the one before to stay until this one starts
    g.morph = !!(g.morph && prev && prev.type !== "title" && g.type !== "title" && g.at - prev.out <= 1.5 && g.at - prev.at >= 1.4);
    for (const k of kept.filter((k) => !(g.morph && k === prev) && clash(k, g) && k.out > g.at - .35)) k.out = r2(g.at - .35);
    if (g.morph) { prev.out = g.at; g.items[0].at = g.at; }
    kept.push(g);
  }
  graphics = kept.filter((g) => g.out - g.at >= (g.morph ? 1.2 : .9));
  graphics.forEach((g, i) => { if (g.morph && graphics[i - 1]?.out !== g.at) g.morph = false; });
  for (const g of graphics) for (const i of g.items) i.at = Math.min(i.at, r2(Math.max(g.at, g.out - .6)));

  let end = 0;
  const camera = plan.camera.sort((a, b) => a.at - b.at).map((c) => {
    const at = r2(clamp(c.at, end, duration)), out = r2(clamp(c.out, at, duration)); if (out - at >= .2) end = out;
    return { at, out, from: r2(clamp(c.from, 1, 1.3)), to: r2(clamp(c.to, 1, 1.3)) };
  }).filter((c) => c.out - c.at >= .2).slice(0, 40);

  let next = 0;
  const caption_fixes = plan.caption_fixes.map((f) => ({ ...f, from: Math.round(f.from), to: Math.round(f.to) })).sort((a, b) => a.from - b.from)
    .filter((f) => { const ok = f.from >= next && f.to >= f.from && f.to < words.length; if (ok) next = f.to + 1; return ok; });

  return { ...plan, graphics, camera, caption_fixes, reply: plan.reply.trim(), suggestions: plan.suggestions.slice(0, 3).map((s) => cut(s, 60)),
    focus: { x: r2(unit(plan.focus.x)), y: r2(unit(plan.focus.y)) },
    transitions: plan.transitions.filter((t) => t.at >= 0 && t.at < duration).sort((a, b) => a.at - b.at).slice(0, 20),
    music: plan.music === "customer_track" && !hasTrack ? "none" : plan.music, music_level: unit(plan.music_level), sfx_level: unit(plan.sfx_level) };
}

/** Which sound plays when. Each kind of graphic has its own soft sound; only the first sweep gets the whoosh. */
export function soundCues(plan) {
  const c = []; let whoosh = false;
  for (const t of plan.transitions) {
    if (t.type === "sweep") { c.push(whoosh ? [t.at - .2, "tape", .7, 1] : [t.at - .2, "swish", .9, 1]); whoosh = true; }
    if (t.type === "flash") c.push([t.at, "land", .6, 1.2]);
    if (t.type === "dip") c.push([t.at - .2, "low", .8, .8]);
    if (t.type === "zoom") c.push([t.at, "land", .45, 1]);
  }
  for (const g of plan.graphics) {
    if (g.sound === "none") continue;
    if (g.morph) { c.push([g.at, "tape", .5, 1.25], [g.at + .34, "pop", .55, .8]); if (g.sound !== "auto") c.push([g.at + .3, g.sound, .7, 1]);
      if (["cards", "product", "checklist"].includes(g.type)) g.items.forEach((i, n) => { if (i.at > g.at + .6) c.push([i.at + .05, g.type === "checklist" ? "blip" : "pop", .8, .9 + n * .15]); }); continue; }
    if (g.mode === "cutaway") c.push([g.at, "tape", .6, 1]);
    if (g.sound !== "auto") { c.push([g.sound === "riser" ? g.at - 1 : g.at + .05, g.sound, .8, 1]); continue; }
    const each = (step, name, gain, p0 = .8, dp = .2) => g.items.forEach((_, i) => c.push([g.at + .1 + i * step, name, gain, p0 + i * dp]));
    if (g.type === "title") c.push([g.at + .05, "shimmer", .6, 1]);
    if (g.type === "cards") g.items.forEach((i, n) => c.push([i.at + .05, "pop", .9, .9 + n * .2]));
    if (g.type === "product") g.items.forEach((i, n) => c.push([i.at + .05, "pop", .9, .85 + n * .15]));
    if (g.type === "profile") { c.push([g.at + .05, "pop", .9, .9]); g.items.slice(1).forEach((i, n) => c.push([Math.max(i.at, g.at + .25 + n * .12), "blip", .6, .9 + n * .15])); }
    if (g.type === "checklist") { c.push([g.at + .05, "pop", .8, .8]); g.items.forEach((i, n) => c.push([Math.max(i.at, g.at + .4 + n * .1), "blip", .8, .9 + n * .12])); }
    if (g.type === "before_after") c.push([g.at + .1, "low", 1, 1], [g.items[1].at + .05, "blip", 1, .89], [g.items[1].at + .12, "blip", .8, 1.33]);
    if (g.type === "flow") each(.45, "pop", .9);
    if (g.type === "fan") { c.push([g.at, "impact", .55, 1]); each(.08, "pop", .8); }
    if (g.type === "stat") { c.push([g.at + .05, "land", .9, .8]); for (let i = 0; i < 10; i++) c.push([g.at + .2 + i * .09, "click", .6, 1]); }
    if (g.type === "ranked") each(.16, "blip", .75, 1, -.12);
    if (g.type === "timeline") each(.6, "blip", .8, .7, .18);
    if (g.type === "steps") each(.45, "pop", .85, .75, .15);
    if (g.type === "gauge") { c.push([g.at + .1, "land", 1, 1]); for (let i = 0; i < 12; i++) c.push([g.at + .3 + i * .08, "blip", .4, .5 + i * .06]); }
    if (g.type === "chart") g.items.forEach((_, i) => c.push([g.at + .45 + i * .08, "blip", .5, .6 + i * .1]));
  }
  return c.map(([t, n, v, p]) => [r2(Math.max(0, t)), n, r2(v), r2(p)]).sort((a, b) => a[0] - b[0]);
}
