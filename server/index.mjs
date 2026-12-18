// The app's server: takes uploads, runs the editing steps, serves the pages.
import { createServer } from "node:http";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { randomBytes } from "node:crypto";
import { extname, join, normalize, sep } from "node:path";
import { BRAIN, DATA, HOST, MAX_SECONDS, MAX_UPLOAD, NAME, PORT, ROOT } from "./config.mjs";
import { afterCut, cutSource, CustomerError, listen, look, makeSound, move, prepare, shrinkPicture } from "./media.mjs";
import { askForPlan } from "./claude.mjs";
import { addPack, charge, price, record, refund, setPlan, summary } from "./account.mjs";
import { changeRequest, context } from "./prompt.mjs";
import { applyChange, CARD_STYLES, cleanPlan, soundCues } from "./plan.mjs";
import { renderVideo } from "./render.mjs";

/* ---------- projects: one folder each, with project.json inside ---------- */
const projects = new Map();
const dirOf = (p) => join(DATA, p.id);
const save = (p) => { if (!projects.has(p.id)) return; const f = join(dirOf(p), "project.json"); writeFileSync(f + ".new", JSON.stringify(p, null, 1)); renameSync(f + ".new", f); };
for (const id of readdirSync(DATA)) {
  const f = join(DATA, id, "project.json"); if (!existsSync(f)) continue;
  const p = JSON.parse(readFileSync(f, "utf8"));
  if (p.status === "working") { p.status = p.plan ? "ready" : "error"; p.error = "The app was restarted while I was working. Please try again."; }
  if (p.download?.state === "working") p.download = null;
  projects.set(id, p);
}

/* heavy work waits its turn, so two videos never fight over the computer */
let line = Promise.resolve();
const queued = (job) => (line = line.then(job, job));

const say = (p, from, text, extra) => p.chat.push({ from, text, ...extra });
/** credits: what was charged for this job, given back if it fails. */
function work(p, job, credits = 0) {
  p.status = "working"; p.error = null; p.step = { name: "Waiting for my turn", part: 0 }; save(p);
  queued(async () => {
    if (!projects.has(p.id)) return;
    try { await job((name, part = 0) => { p.step = { name, part }; }); p.status = "ready"; }
    catch (e) {
      if (!projects.has(p.id)) return;
      console.error(`[${p.id}]`, e.message);
      if (credits) refund(credits);
      p.error = e instanceof CustomerError ? e.message : "Something went wrong on my side. Please try again."; p.status = p.plan ? "ready" : "error";
    }
    p.step = null; save(p);
  });
}

async function usePlan(p, plan) {
  p.plan = plan; p.rev = (p.rev || 0) + 1; p.sound = `sound-${p.rev}.wav`; p.download = null;
  await makeSound(dirOf(p), p, soundCues(plan), p.sound);
  for (const f of readdirSync(dirOf(p))) if ((/^sound-\d+\.wav$/.test(f) && f !== p.sound) || /^final-\d+\.mp4$/.test(f)) rmSync(join(dirOf(p), f), { force: true });
}
async function think(p, ask) {
  const started = Date.now(), change = !!p.plan; // a change gets only what changed back, which costs much less
  const answer = await askForPlan({ dir: dirOf(p), stills: p.video.stills, photos: p.photos, footage: context(p), ask, change });
  const { usage } = answer, plan = change ? applyChange(p.plan, answer.plan) : answer.plan;
  // the customer's own music and logo are switched on by the app, never by Claude, and Claude can't take them away
  if (p.track && (!change || p.plan.music === "customer_track")) plan.music = "customer_track";
  if (p.brand.logo && (!change || p.plan.show_brand)) plan.show_brand = true;
  record(p.plan ? "change" : "first", usage);
  console.log(`[${p.id}] Claude answered in ${((Date.now() - started) / 1000).toFixed(0)} s`, JSON.stringify(usage));
  return cleanPlan(plan, { ...p.video, words: p.words, hasTrack: !!p.track,
    pictures: [...p.video.stills.map((s) => s.file), ...(p.photos || [])].map((f) => f.split(".")[0]) });
}
const firstEdit = (p) => work(p, async (step) => {
  if (!p.video) {
    step("Getting your video ready"); const video = await prepare(dirOf(p), p.clips, (k) => step("Getting your video ready", k));
    step("Listening to what you say"); const words = await listen(dirOf(p), [p.brand.name, p.prompt].filter(Boolean).join(". ").slice(0, 600));
    step("Watching your video"); p.words = words; p.video = { ...video, stills: await look(dirOf(p), video) }; save(p);
  }
  step("Designing your graphics"); const plan = await think(p, "Make the first edit of this video." + (p.cardStyle ? ` The customer picked the card style "${p.cardStyle}".` : ""));
  if (p.cardStyle) plan.card_style = p.cardStyle;
  step("Making the sounds"); await usePlan(p, plan); p.history = []; say(p, "app", plan.reply);
}, price("first"));
const change = (p, text, at) => { say(p, "user", text); work(p, async (step) => {
  step("Changing your video"); const before = p.plan, plan = await think(p, changeRequest(p, text, at));
  step("Making the sounds"); await usePlan(p, plan); remember(p, before); say(p, "app", plan.reply);
}, price("change")); };
const tweak = (p, plan, undoable) => work(p, async (step) => { step("Updating"); const before = p.plan; await usePlan(p, plan); if (undoable) remember(p, before); });
/** Undo steps: plans, or { footage } for a cut, which keeps the footage from before it. The oldest go after 30. */
const remember = (p, before) => {
  p.history.push(before);
  while (p.history.length > 30) { const old = p.history.shift(); if (old.footage) rmSync(join(dirOf(p), old.footage), { force: true }); }
};
const TRANSITIONS = ["sweep", "flash", "dip", "zoom"];
const download = (p) => {
  const rev = p.rev; p.download = { state: "working", part: 0 }; save(p);
  queued(async () => {
    const now = () => projects.has(p.id) && p.rev === rev; if (!now()) return;
    const file = `final-${rev}.mp4`;
    try { await renderVideo(dirOf(p), structuredClone(p), p.sound, file, (part) => { if (now()) p.download = { state: "working", part }; }); if (now()) p.download = { state: "done", file }; }
    catch (e) { console.error(`[${p.id}] render`, e.message); if (now()) p.download = { state: "error" }; }
    save(p);
  });
};

/* ---------- web ---------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".mp4": "video/mp4",
  ".wav": "audio/wav", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".json": "application/json", ".wasm": "application/wasm", ".ttf": "font/ttf", ".otf": "font/otf", ".ico": "image/x-icon" };
const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
class Bad extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
async function body(req) {
  if (!/^application\/json/.test(req.headers["content-type"] || "")) throw new Bad("Expected JSON");
  let s = ""; for await (const d of req) { s += d; if (s.length > 1e5) throw new Bad("Too long", 413); } try { return JSON.parse(s || "{}"); } catch { throw new Bad("Expected JSON"); } }
const text = (v, max) => String(v ?? "").trim().slice(0, max);

function serve(req, res, file, headers = {}) {
  if (!existsSync(file) || !statSync(file).isFile()) throw new Bad("Not found", 404);
  const size = statSync(file).size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  const h = { "content-type": TYPES[extname(file)] || "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-cache", "x-content-type-options": "nosniff", ...headers };
  let start = 0, end = size - 1;
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])); end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end) { res.writeHead(416, { "content-range": `bytes */${size}` }); return res.end(); }
    h["content-range"] = `bytes ${start}-${end}/${size}`;
  }
  res.writeHead(h["content-range"] ? 206 : 200, { ...h, "content-length": end - start + 1 });
  if (req.method === "HEAD" || !size) return res.end();
  createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
}

async function upload(req, p, kind, name) {
  if (p.status !== "new" && (kind === "clip" || p.status === "working")) throw new Bad("This video is already being edited", 409);
  const ext = extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 6);
  if (kind === "logo" && ![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) throw new Bad("The logo must be a PNG, JPG or WEBP picture");
  if (kind === "clip" && p.clips.length >= 12) throw new Bad("Up to 12 clips, please");
  if (kind === "photo" && ![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) throw new Bad("Pictures must be PNG, JPG or WEBP");
  if (kind === "photo" && (p.photos ||= []).length >= 8) throw new Bad("Up to 8 pictures, please");
  const file = kind === "photo" ? `adding-${randomBytes(4).toString("hex")}${ext}` : kind === "clip" ? `clip-${p.clips.length}${ext}` : kind === "logo" ? `logo${ext === ".jpeg" ? ".jpg" : ext}` : `track${ext}`;
  const limit = kind === "clip" ? MAX_UPLOAD : 50 * 1024 ** 2; let got = 0;
  await pipeline(req, new Transform({ transform(d, _, cb) { got += d.length; cb(got > limit ? new Bad("That file is too big", 413) : null, d); } }), createWriteStream(join(dirOf(p), file)));
  if (kind === "photo") {
    const name = `photo-${p.photos.length + 1}${ext === ".jpg" || ext === ".jpeg" ? ".jpg" : ".png"}`;
    await shrinkPicture(join(dirOf(p), file), join(dirOf(p), name)); p.photos.push(name);
  } else if (kind === "clip") p.clips.push(file); else if (kind === "logo") p.brand.logo = `/files/${p.id}/${file}`; else p.track = file;
  save(p);
}

const view = (p) => ({ id: p.id, status: p.status, step: p.step, error: p.error, title: p.title, brand: p.brand, video: p.video, words: p.words, plan: p.plan, photos: p.photos || [], rev: p.rev, footage: p.footage || 0,
  sound: p.sound && `/files/${p.id}/${p.sound}`, chat: p.chat, canUndo: !!p.history?.length, download: p.download, created: p.created });

async function route(req, res) {
  const url = new URL(req.url, "http://x"), path = decodeURIComponent(url.pathname), parts = path.split("/").filter(Boolean);
  // only pages served by this app may change anything
  if (!["GET", "HEAD"].includes(req.method) && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new Bad("Not allowed", 403);

  if (parts[0] === "api") {
    if (path === "/api/account" && req.method === "GET") return json(res, 200, summary());
    if (path === "/api/account" && req.method === "POST") { // payments aren't connected: plans and packs are tried for free
      const b = await body(req);
      if (b.action === "plan") setPlan(b.plan, b.billing || "month"); else if (b.action === "pack") addPack(b.pack); else throw new Bad("Not found", 404);
      return json(res, 200, summary());
    }
    if (path === "/api/app") return json(res, 200, { name: NAME, brain: BRAIN, maxSeconds: MAX_SECONDS });
    if (path === "/api/projects" && req.method === "GET")
      return json(res, 200, [...projects.values()].filter((p) => p.status !== "new").sort((a, b) => b.created - a.created).map((p) => ({ id: p.id, title: p.title, status: p.status, created: p.created, still: p.video ? `/files/${p.id}/still-0.jpg` : null })));
    if (path === "/api/projects" && req.method === "POST") {
      const b = await body(req), id = randomBytes(9).toString("base64url").replace(/^[-_]/, "a");
      const p = { id, created: Date.now(), status: "new", title: text(b.title, 80) || "My video", prompt: text(b.prompt, 4000), cardStyle: CARD_STYLES.includes(b.cardStyle) ? b.cardStyle : null, photos: [], clips: [], words: [], chat: [], history: [],
        brand: { name: text(b.brand?.name, 24), color: /^#[0-9a-f]{6}$/i.test(b.brand?.color) ? b.brand.color : "#ff5a52", logo: null } };
      mkdirSync(join(DATA, id)); projects.set(id, p); if (p.prompt) say(p, "user", p.prompt); save(p); return json(res, 201, view(p));
    }
    const p = projects.get(parts[2]); if (!p) throw new Bad("I can't find that video", 404);
    const act = parts[3];
    if (!act && req.method === "GET") return json(res, 200, view(p));
    if (!act && req.method === "DELETE") { if (p.status === "working" || p.download?.state === "working") throw new Bad("Wait until I finish working on it", 409);
      projects.delete(p.id); rmSync(dirOf(p), { recursive: true, force: true, maxRetries: 3 }); return json(res, 200, {}); }
    if (act === "files" && req.method === "PUT") { const kind = url.searchParams.get("kind"); if (!["clip", "logo", "track", "photo"].includes(kind)) throw new Bad("Unknown file");
      await upload(req, p, kind, url.searchParams.get("name") || ""); return json(res, 200, view(p)); }
    if (req.method !== "POST") throw new Bad("Not found", 404);
    const b = await body(req);
    if (p.status === "working") throw new Bad("I'm still working on your last request", 409);
    if (act === "start") { if (!p.clips.length) throw new Bad("Add a video first"); if (p.plan) throw new Bad("Already edited", 409); charge(price("first")); firstEdit(p); return json(res, 200, view(p)); }
    if (!p.plan) throw new Bad("This video isn't ready yet", 409);
    if (act === "message") { const t = text(b.text, 2000); if (!t) throw new Bad("Write what you want to change"); charge(price("change")); change(p, t, Number.isFinite(b.at) ? b.at : null); return json(res, 200, view(p)); }
    if (act === "undo") {
      const before = p.history.at(-1); if (!before) throw new Bad("Nothing to undo");
      if (!before.footage) { p.history.pop(); tweak(p, before, false); return json(res, 200, view(p)); }
      const kept = join(dirOf(p), before.footage);
      if (!existsSync(kept)) { p.history.pop(); throw new Bad("I can't put that cut back", 409); }
      p.history.pop();
      work(p, async (step) => {
        step("Putting the cut back");
        await move(kept, join(dirOf(p), "source.mp4")); p.footage = (p.footage || 0) + 1;
        p.words = before.words; p.video = { ...before.video, stills: await look(dirOf(p), before.video) };
        await usePlan(p, before.plan);
      });
      return json(res, 200, view(p));
    }
    if (act === "set") { // simple settings the app changes itself, without asking Claude (free)
      const next = { ...p.plan };
      if (b.captions !== undefined) { if (!["reveal", "bold", "none"].includes(b.captions)) throw new Bad("I don't know that caption style"); next.captions = b.captions; }
      if (b.music !== undefined) { if (!["none", "soft_beat", "calm", "customer_track"].includes(b.music)) throw new Bad("I don't know that music");
        if (b.music === "customer_track" && !p.track) throw new Bad("Add your music first"); next.music = b.music; }
      if (b.show_brand !== undefined) next.show_brand = b.show_brand === true;
      if (JSON.stringify(next) !== JSON.stringify(p.plan)) tweak(p, next, true);
      return json(res, 200, view(p));
    }
    if (act === "style") { if (!CARD_STYLES.includes(b.style)) throw new Bad("I don't know that style");
      if (b.style !== (p.plan.card_style || "glow")) tweak(p, { ...p.plan, card_style: b.style }, true); return json(res, 200, view(p)); }
    if (act === "remove") { const g = p.plan.graphics[b.index]; if (!g || b.rev !== p.rev) throw new Bad("That graphic is already gone", 409);
      tweak(p, { ...p.plan, graphics: p.plan.graphics.filter((x) => x !== g) }, true); return json(res, 200, view(p)); }
    if (act === "transition") {
      const at = Number(b.at), type = b.type;
      if (!(at >= 0 && at < p.video.duration)) throw new Bad("That time is outside the video");
      let transitions = (p.plan.transitions || []).filter((t) => Math.abs(t.at - at) > .4);
      if (type != null && type !== "none") {
        if (!TRANSITIONS.includes(type)) throw new Bad("I don't know that transition");
        transitions.push({ at: Math.round(at * 100) / 100, type });
        transitions = transitions.sort((a, c) => a.at - c.at).slice(0, 20);
      }
      tweak(p, { ...p.plan, transitions }, true); return json(res, 200, view(p));
    }
    if (act === "cut") {
      const from = Number(b.from), to = Number(b.to);
      if (![from, to].every(Number.isFinite) || to <= from) throw new Bad("Pick a part to cut out");
      work(p, async (step) => {
        step("Cutting your video");
        const keep = `source-before-cut-${randomBytes(4).toString("hex")}.mp4`;
        const before = { footage: keep, plan: p.plan, video: p.video, words: p.words };
        const video = await cutSource(dirOf(p), p.video, from, to, keep);
        const { plan, words } = afterCut(p.plan, p.words, video.cut.from, video.cut.to);
        p.footage = (p.footage || 0) + 1; p.words = words;
        step("Watching your video"); p.video = { width: video.width, height: video.height, duration: video.duration, joins: video.joins, stills: await look(dirOf(p), video) };
        step("Updating"); await usePlan(p, plan); remember(p, before);
        say(p, "app", `I cut out the part from ${video.cut.from.toFixed(1)} to ${video.cut.to.toFixed(1)} seconds. Tap Undo to put it back.`);
      });
      return json(res, 200, view(p));
    }
    if (act === "download") { if (!["working", "done"].includes(p.download?.state)) download(p); return json(res, 200, view(p)); }
    throw new Bad("Not found", 404);
  }
  if (!["GET", "HEAD"].includes(req.method)) throw new Bad("Not found", 404);
  if (parts[0] === "files") {
    const p = projects.get(parts[1]), f = parts[2] || "";
    if (!p || !/^(source\.mp4|final-\d+\.mp4|sound-\d+\.wav|still-\d+\.jpg|photo-\d+\.(jpg|png)|logo\.(png|jpg|webp))$/.test(f)) throw new Bad("Not found", 404);
    const name = p.title.replace(/[^\w \-]/g, "").trim() || "video";
    return serve(req, res, join(dirOf(p), f), url.searchParams.has("save") ? { "content-disposition": `attachment; filename="${name} - edited.mp4"` } : {});
  }
  // the graphics engine, the player page, and the Flutter app built for the web
  const base = parts[0] === "engine" ? join(ROOT, "engine") : parts[0]?.startsWith("player.") ? join(ROOT, "web") : join(ROOT, "app/build/web");
  const file = normalize(join(base, parts[0] === "engine" ? parts.slice(1).join("/") : path === "/" ? "index.html" : path));
  if (!file.startsWith(base + sep)) throw new Bad("Not found", 404);
  serve(req, res, file);
}

createServer((req, res) => route(req, res).catch((e) => {
  if (!(e instanceof Bad) && !(e instanceof CustomerError) && e.code !== "ERR_STREAM_PREMATURE_CLOSE") console.error(e);
  if (res.headersSent) return res.destroy();
  json(res, e instanceof Bad ? e.code : e instanceof CustomerError ? 400 : 500, { error: e instanceof Bad || e instanceof CustomerError ? e.message : "Something went wrong. Please try again." });
})).listen(PORT, HOST, () => console.log(`${NAME} is running: http://localhost:${PORT}   (Claude through: ${BRAIN === "api" ? "API key" : "this computer's Claude Code login, for testing only"})`));
