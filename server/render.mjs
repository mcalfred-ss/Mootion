// Makes the finished MP4: the stage page is drawn frame by frame in headless Chrome and laid over the footage by ffmpeg.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CHROME, FPS, PORT, TMP } from "./config.mjs";
import { ENV, run } from "./run.mjs";

const PAGES = 3;          // how many frames are drawn at the same time

async function openChrome(W, H) {
  const profile = mkdtempSync(join(TMP, "chrome-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "--force-device-scale-factor=1",
    "--no-first-run", "--mute-audio", `--window-size=${W},${H}`, "about:blank"], { env: ENV, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const gone = new Promise((ok) => chrome.on("close", ok));
  const close = async () => { chrome.kill(); await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} };
  try {
    const url = await new Promise((ok, fail) => {
      let buf = ""; chrome.on("error", fail); chrome.stderr.on("data", (d) => { buf += d; const m = buf.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
      setTimeout(() => fail(new Error("Chrome did not start")), 20000);
    });
    const ws = new WebSocket(url); await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = () => fail(new Error("Chrome refused the connection")); });
    let id = 0; const waiting = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data), w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); m.error ? w.fail(new Error(m.error.message)) : w.ok(m.result); };
    ws.onclose = () => { for (const w of waiting.values()) w.fail(new Error("Chrome closed early")); waiting.clear(); };
    const send = (method, params = {}, sessionId) => new Promise((ok, fail) => { waiting.set(++id, { ok, fail }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
    return { send, close };
  } catch (e) { await close(); throw e; }
}

async function openStage(chrome, projectId, W, H) {
  const { targetId } = await chrome.send("Target.createTarget", { url: "about:blank", newWindow: true });
  const { sessionId } = await chrome.send("Target.attachToTarget", { targetId, flatten: true });
  const cdp = (m, p) => chrome.send(m, p, sessionId);
  const evaluate = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error("Stage: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
  await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  await cdp("Page.navigate", { url: `http://127.0.0.1:${PORT}/engine/stage.html` });
  for (let i = 0; !(await evaluate("location.pathname.endsWith('stage.html') && typeof window.load === 'function'")); i++) {
    if (i > 100) throw new Error("The stage page did not load"); await new Promise((r) => setTimeout(r, 100)); }
  await evaluate(`fetch("/api/projects/${projectId}").then((r) => r.json()).then(window.load).then(() => true)`);
  return async (t) => {
    await evaluate(`window.render(${t.toFixed(4)})`);
    const { data } = await cdp("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
    return Buffer.from(data, "base64");
  };
}

/** the zoom at T seconds as an ffmpeg expression; must match camera() in engine/stage.js */
export function zoomExpr(plan) {
  const moves = plan.camera.reduceRight((rest, c) => `if(gte(T,${c.at})*lt(T,${c.out}),${c.from}+${(c.to - c.from).toFixed(4)}*(T-${c.at})/${(c.out - c.at).toFixed(3)},${rest})`, "1");
  const hits = plan.transitions.filter((t) => t.type === "zoom").map((t) => `+if(gte(T,${t.at}),0.12*exp(-(T-${t.at})*7),0)`).join("");
  return (moves + hits).replace(/T/g, `(on/${FPS})`);
}

const MIX = "[0:a]highpass=f=70,acompressor=threshold=-20dB:ratio=3:attack=5:release=120,volume=1.6,asplit=2[voice][key];" +
  "[2:a]aresample=48000[raw];[raw][key]sidechaincompress=threshold=0.04:ratio=5:attack=15:release=350:makeup=1[fx];" +
  "[voice][fx]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]";

export async function renderVideo(dir, project, soundFile, outFile, onProgress) {
  const { plan, video: { width: W, height: H, duration }, id } = project, frames = Math.round(duration * FPS);
  const moving = plan.camera.length || plan.transitions.some((t) => t.type === "zoom"), { x, y } = plan.focus;
  const picture = [
    moving && `scale=${W * 2}:${H * 2}:flags=bicubic,zoompan=z='${zoomExpr(plan)}':x='(iw-iw/zoom)*${x}':y='(ih-ih/zoom)*${y}':d=1:s=${W}x${H}:fps=${FPS}`,
    plan.look === "vivid" && "eq=contrast=1.07:saturation=1.12",
  ].filter(Boolean).join(",") || "null";
  const chrome = await openChrome(W, H);
  try {
    const pages = await Promise.all(Array.from({ length: PAGES }, () => openStage(chrome, id, W, H)));
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(dir, "source.mp4"), "-f", "image2pipe", "-c:v", "png", "-framerate", String(FPS), "-i", "-", "-i", join(dir, soundFile),
      "-filter_complex", `[0:v]${picture}[base];[base][1:v]overlay=0:0:eof_action=pass,format=yuv420p[v];${MIX}`,
      "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-r", String(FPS), "-c:a", "aac", "-b:a", "192k",
      "-movflags", "+faststart", "-t", String(duration), join(dir, outFile)], {
      input: async (stdin, ffmpeg) => {
        const ready = []; let asked = 0;         // page i draws frames i, i+3, i+6...; frames are written in order
        const draw = (f) => { const shot = pages[f % PAGES](f / FPS); shot.catch(() => {}); return shot; };
        while (asked < Math.min(PAGES, frames)) ready.push(draw(asked++));
        for (let f = 0; f < frames; f++) {
          const png = await ready.shift();
          if (asked < frames) ready.push(draw(asked++));
          if (ffmpeg.exitCode !== null) return;
          if (!stdin.write(png)) await new Promise((r) => { const go = () => { stdin.off("drain", go); ffmpeg.off("close", go); r(); }; stdin.on("drain", go); ffmpeg.on("close", go); });
          if (f % 10 === 0) onProgress(f / frames);
        }
      },
    });
  } finally { await chrome.close(); }
}
