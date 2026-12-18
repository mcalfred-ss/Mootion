// Everything that touches the customer's footage before editing: check it, make it uniform, listen to it, look at it.
import { join } from "node:path";
import { copyFileSync, existsSync, readFileSync, writeFileSync, rmSync, renameSync } from "node:fs";
import { run } from "./run.mjs";
import { FPS, MAX_SECONDS, PYTHON, ROOT } from "./config.mjs";

export class CustomerError extends Error {}         // a problem we can explain to the customer

async function probe(file) {
  let info;
  try { info = JSON.parse(await run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file])); }
  catch { throw new CustomerError("I couldn't open that file. Please try an MP4 or MOV video."); }
  const v = info.streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const seconds = Number(v?.duration || info.format.duration);
  if (!v || !(seconds > 0.5)) throw new CustomerError("That file has no video in it. Please choose a video clip.");
  const turn = Math.abs(Number((v.side_data_list || []).find((d) => d.rotation != null)?.rotation || v.tags?.rotate || 0)) % 180 === 90;
  return { seconds, w: turn ? v.height : v.width, h: turn ? v.width : v.height, sound: info.streams.some((s) => s.codec_type === "audio"),
    hdr: ["smpte2084", "arib-std-b67"].includes(v.color_transfer) };
}

const even = (n) => Math.round(n / 2) * 2;

/** Joins the clips into one clean 30 fps video that every browser plays; the first clip decides the shape. */
export async function prepare(dir, clips, onProgress) {
  const info = []; for (const c of clips) info.push(await probe(join(dir, c)));
  const total = info.reduce((a, i) => a + i.seconds, 0);
  if (total > MAX_SECONDS + 1) throw new CustomerError(`Your video is ${Math.round(total)} seconds long. For now the limit is ${MAX_SECONDS} seconds, so please trim it first.`);
  const k = Math.min(1080 / Math.min(info[0].w, info[0].h), 1920 / Math.max(info[0].w, info[0].h));
  const W = even(info[0].w * k), H = even(info[0].h * k);

  const inputs = [], filters = []; const joins = []; let at = 0, n = 0;
  info.forEach((i, c) => {
    const len = Math.floor(i.seconds * FPS) / FPS; if (c) joins.push(Math.round(at * 100) / 100); at += len;
    inputs.push("-i", join(dir, clips[c])); const video = n++;
    const sound = i.sound ? video : (inputs.push("-f", "lavfi", "-t", String(len), "-i", "anullsrc=r=48000:cl=stereo"), n++);
    const sdr = i.hdr ? "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv," : "";
    filters.push(`[${video}:v:0]${sdr}scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${FPS},format=yuv420p,tpad=stop_mode=clone:stop_duration=1,trim=duration=${len},setpts=PTS-STARTPTS[v${c}]`,
      `[${sound}:a:0]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,apad,atrim=duration=${len},asetpts=PTS-STARTPTS[a${c}]`);
  });
  filters.push(info.map((_, c) => `[v${c}][a${c}]`).join("") + `concat=n=${info.length}:v=1:a=1[v][a]`);
  await run("ffmpeg", ["-y", "-loglevel", "error", "-progress", "pipe:1", ...inputs, "-filter_complex", filters.join(";"), "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-g", String(FPS), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", join(dir, "source.mp4")],
    { onLine: (l) => { const m = /^out_time_us=(\d+)/.exec(l); if (m) onProgress(Math.min(1, m[1] / 1e6 / at)); } });
  return { width: W, height: H, duration: Math.round(at * 1000) / 1000, joins };
}

export async function listen(dir, hint) {
  const wav = join(dir, "voice.wav"), out = join(dir, "words.json");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(dir, "source.mp4"), "-vn", "-ac", "1", "-ar", "16000", wav]);
  await run(PYTHON, [join(ROOT, "engine/transcribe.py"), wav, out, hint]);
  rmSync(wav, { force: true });
  return JSON.parse(readFileSync(out, "utf8"));
}

/** A few small stills so Claude can see where people are: spread over the video, and one inside every clip. */
export async function look(dir, { duration, joins }) {
  const count = Math.min(8, Math.max(4, Math.round(duration / 8)));
  const times = Array.from({ length: count }, (_, i) => (i + .5) * duration / count);
  const edges = [0, ...joins, duration];
  edges.slice(1).forEach((e, i) => { if (times.length < 12 && !times.some((t) => t >= edges[i] && t < e)) times.push((edges[i] + e) / 2); });
  const stills = [];
  for (const t of times.sort((a, b) => a - b)) {
    const file = `still-${stills.length}.jpg`;
    await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", t.toFixed(2), "-i", join(dir, "source.mp4"), "-frames:v", "1", "-vf", "scale=640:640:force_original_aspect_ratio=decrease", "-q:v", "5", join(dir, file)]);
    stills.push({ t: Math.round(t * 10) / 10, file });
  }
  return stills;
}

/** Makes a customer's picture small enough to draw and to show Claude. Cut-out pictures keep their clear background. */
export async function shrinkPicture(from, to) {
  try { await run("ffmpeg", ["-y", "-loglevel", "error", "-i", from, "-frames:v", "1", "-update", "1", "-vf", "scale='min(1200,iw)':'min(1200,ih)':force_original_aspect_ratio=decrease", ...(to.endsWith(".png") ? [] : ["-q:v", "3"]), to]); }
  catch { rmSync(to, { force: true }); throw new CustomerError("I couldn't open that picture. Please try a JPG or PNG."); }
  finally { rmSync(from, { force: true }); }
}

export async function makeSound(dir, project, cues, out) {
  const spec = join(dir, "sound.json"), { plan, video } = project;
  writeFileSync(spec, JSON.stringify({ length: video.duration, music: plan.music, track: plan.music === "customer_track" ? join(dir, project.track) : null,
    music_level: plan.music_level, sfx_level: plan.sfx_level / .6, cues }));
  await run(PYTHON, [join(ROOT, "engine/sfx.py"), spec, join(dir, out)]);
}

const r2 = (x) => Math.round(x * 100) / 100;

/** Renames a file. On Windows a virus scanner can hold a new video for a moment, so it tries again for a few seconds. */
export async function move(from, to) {
  for (let i = 0; ; i++) {
    try { return renameSync(from, to); }
    catch (e) { if (i >= 25 || !["EBUSY", "EPERM", "EACCES"].includes(e.code)) throw e; await new Promise((r) => setTimeout(r, 200)); }
  }
}

/** Cuts the stretch from..to out of source.mp4. The footage before the cut is kept as `keep`, so the cut can be undone. */
export async function cutSource(dir, video, from, to, keep) {
  const d = video.duration;
  from = r2(Math.max(0, Math.min(from, d)));
  to = r2(Math.max(0, Math.min(to, d)));
  if (to - from < .35) throw new CustomerError("That cut is too short. Pick a longer part to take out.");
  if (from < .12) from = 0;
  if (d - to < .12) to = d;
  const parts = [];
  if (from > 0) parts.push([0, from]);
  if (to < d) parts.push([to, d]);
  const duration = r2(parts.reduce((s, [a, b]) => s + (b - a), 0));
  if (duration < 1) throw new CustomerError("That would take out almost all of the video.");

  const src = join(dir, "source.mp4"), bak = join(dir, keep), out = join(dir, "source-cut.mp4");
  if (!existsSync(src) && existsSync(out)) await move(out, src); // a cut that stopped midway left the new file as source-cut.mp4
  if (!existsSync(src)) throw new CustomerError("I can't find the video to cut. Please upload it again.");
  const encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-g", String(FPS), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out];
  await move(src, bak);
  try {
    if (parts.length === 1) {
      const [a, b] = parts[0];
      await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", a.toFixed(2), "-t", r2(b - a).toFixed(2), "-i", bak, ...encode]);
    } else {
      const [[a0, b0], [a1, b1]] = parts;
      await run("ffmpeg", ["-y", "-loglevel", "error",
        "-ss", a0.toFixed(2), "-t", r2(b0 - a0).toFixed(2), "-i", bak, "-ss", a1.toFixed(2), "-t", r2(b1 - a1).toFixed(2), "-i", bak,
        "-filter_complex", "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]", "-map", "[v]", "-map", "[a]", ...encode]);
    }
    await move(out, src);
  } catch (e) {
    if (!existsSync(src)) await move(bak, src).catch(() => copyFileSync(bak, src)); // the footage must come back first
    rmSync(out, { force: true, maxRetries: 10 });
    rmSync(bak, { force: true, maxRetries: 10 });
    throw e;
  }
  const gap = to - from;
  const joins = (video.joins || []).filter((t) => t < from || t >= to).map((t) => r2(t < from ? t : t - gap)).filter((t) => t > 0 && t < duration);
  return { width: video.width, height: video.height, duration, joins, cut: { from, to } };
}

/** Moves every time in the plan and the words after a cut; drops what lived only inside the removed stretch. */
export function afterCut(plan, words, from, to) {
  const gap = to - from;
  const map = (t) => (t < from ? t : t >= to ? r2(t - gap) : null);
  const span = (at, out) => {
    const a = map(at), b = map(out);
    if (a == null && b == null) return at < from && out >= to ? { at, out: r2(out - gap) } : null; // only spans the cut: keep the outside parts
    return { at: a ?? r2(from), out: b ?? r2(from) }; // a start or end inside the cut moves to the cut point
  };
  let graphics = (plan.graphics || []).map((g) => {
    const s = span(g.at, g.out); if (!s || s.out - s.at < .8) return null;
    const items = (g.items || []).map((i) => ({ ...i, at: Math.min(Math.max(map(i.at) ?? s.at, s.at), r2(s.out - .4)) }));
    return { ...g, ...s, items };
  }).filter(Boolean);
  graphics = graphics.map((g, i) => (g.morph && graphics[i - 1]?.out !== g.at ? { ...g, morph: false } : g)); // a morph needs the card it grows out of
  const camera = (plan.camera || []).map((c) => { const s = span(c.at, c.out); return s && s.out - s.at >= .2 ? { ...c, ...s } : null; }).filter(Boolean);
  const transitions = (plan.transitions || []).map((t) => { const at = map(t.at); return at == null ? null : { ...t, at }; }).filter(Boolean);
  // caption fixes point at word numbers, which change when words go
  const number = new Map(), next = [];
  words.forEach((w, i) => { if (w.e <= from || w.s >= to) { number.set(i, next.length); next.push(w.s >= to ? { ...w, s: r2(w.s - gap), e: r2(w.e - gap) } : w); } });
  const caption_fixes = (plan.caption_fixes || []).flatMap((f) => {
    const all = []; for (let i = f.from; i <= f.to; i++) all.push(number.get(i));
    return all.every((n) => n != null) ? [{ ...f, from: all[0], to: all.at(-1) }] : [];
  });
  return { plan: { ...plan, graphics, camera, transitions, caption_fixes }, words: next };
}
