/* The live preview inside the app: the footage with the same graphics page the final video uses drawn on top.
   Address: player.html?id=<project>. The app sends {seek: seconds} or {reload: true}; the player reports {time: seconds}. */
const $ = (id) => document.getElementById(id);
const video = $("video"), fx = $("fx"), stage = $("stage"), seek = $("seek");
const id = new URLSearchParams(location.search).get("id");
const RGB = { red: "255,90,82", green: "74,222,128", blue: "96,165,250", amber: "251,191,36", purple: "167,139,250", orange: "251,146,60" };
const ICON = { play: '<svg viewBox="0 0 24 24"><path d="M5 3l16 9-16 9z"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M5 3h5v18H5zM14 3h5v18h-5z"/></svg>' };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const stageReady = new Promise((ok) => { const look = () => stage.contentWindow?.load ? ok(stage.contentWindow) : setTimeout(look, 30); look(); });
let project = null;

const tell = (m) => { if (window.App) window.App.postMessage(JSON.stringify(m)); else if (parent !== window) parent.postMessage({ player: id, ...m }, location.origin); };
window.command = async (c) => { if (c.reload) await load(); if (c.seek != null) { pause(); go(c.seek); } };
addEventListener("message", (e) => { if (e.origin === location.origin && e.source === parent) window.command(e.data || {}); });

async function load() {
  const r = await fetch("/api/projects/" + encodeURIComponent(id)); if (!r.ok) return;
  const p = await r.json(); if (!p.plan) return;
  const at = video.currentTime || 0, was = !video.paused; pause();
  const src = `/files/${p.id}/source.mp4?v=${p.footage || 0}`; // a new number after a cut or its undo
  if (video.dataset.src !== src) { video.dataset.src = src; video.src = src; }
  fx.src = p.sound; seek.max = p.video.duration;
  const accent = [1, 3, 5].map((i) => parseInt(p.brand.color.slice(i, i + 2), 16)).join(","), part = (t) => t / p.video.duration * 100 + "%";
  $("marks").replaceChildren(...p.plan.graphics.map((g) => { const i = document.createElement("i"); i.className = g.position === "bottom" || g.mode === "cutaway" ? "b" : "";
    i.style.left = part(g.at); i.style.width = part(g.out - g.at); i.style.setProperty("--c", g.color === "accent" ? accent : RGB[g.color]); return i; }));
  const w = await stageReady; await w.load(p); project = p; resize(); go(at); if (was) play();
}
function resize() {
  if (!project) return; const { width: W, height: H } = project.video, box = $("screen").getBoundingClientRect(), room = 18,     // space around the video for its shadow
    fit = Math.min((box.width - room * 2) / W, (box.height - room * 2) / H), w = Math.max(2, Math.round(W * fit)), k = w / W;      // whole pixels, or a thin line shows at the edge
  $("frame").style.width = w + "px"; $("frame").style.height = Math.round(H * k) + "px";
  $("bar").style.width = Math.max(W * k + 12, 320) + "px";      // the controls line up with the video
  stage.style.width = W + "px"; stage.style.height = H + "px"; stage.style.transform = `scale(${k})`;
}
new ResizeObserver(resize).observe($("screen"));

function paint() {
  if (!project) return; const t = video.currentTime, w = stage.contentWindow, { focus, look } = project.plan;
  w.render(t); video.style.transformOrigin = `${focus.x * 100}% ${focus.y * 100}%`; video.style.transform = `scale(${w.camera(t)})`;
  video.style.filter = look === "vivid" ? "contrast(1.07) saturate(1.12)" : "";
  seek.value = t; $("clock").textContent = `${clock(t)} / ${clock(project.video.duration)}`;
}
let told = 0;
function loop() {
  if (video.paused) return;
  if (Math.abs(fx.currentTime - video.currentTime) > .12 && !fx.seeking) fx.currentTime = video.currentTime;
  paint(); if (performance.now() - told > 250) { told = performance.now(); tell({ time: video.currentTime }); }
  requestAnimationFrame(loop);
}
function go(t) { video.currentTime = t; fx.currentTime = t; paint(); }
function play() { want = true; if (video.currentTime > video.duration - .05) go(0); fx.play().catch(() => {}); video.play().catch(() => {}); }   // both start inside the tap, or phones refuse the sound
function pause() { want = false; video.pause(); fx.pause(); }

/* Self-repair. Download managers (IDM, ABDM...) grab video requests, and the video then waits for data forever.
   When it is stuck for a few seconds, load it again from the same spot; after a few tries, tell the customer. */
let want = false, stuckFor = 0, tries = 0, lastT = -1;
function reloadVideo() {
  if (!video.dataset.src) return;
  const t = video.currentTime, was = want; tries++; stuckFor = 0;
  video.addEventListener("loadedmetadata", () => { video.currentTime = t; if (was) { video.play().catch(() => {}); fx.play().catch(() => {}); } }, { once: true });
  video.src = `${video.dataset.src}&try=${tries}`;     // a new address, so nothing cached or grabbed is used again
}
setInterval(() => {
  const waiting = (want || video.seeking) && video.readyState < 3 && video.currentTime === lastT && !document.hidden;
  lastT = video.currentTime;
  if (!waiting) { if (video.readyState >= 3) { stuckFor = 0; tries = 0; document.body.classList.remove("stuck"); } return; }
  if (++stuckFor < 4) return;
  if (tries < 3) reloadVideo(); else document.body.classList.add("stuck");
}, 1000);
$("stuck").onclick = (e) => { e.stopPropagation(); document.body.classList.remove("stuck"); tries = 0; reloadVideo(); };
const face = (on) => { document.body.classList.toggle("playing", on); $("play").innerHTML = on ? ICON.pause : ICON.play; $("play").setAttribute("aria-label", on ? "Pause" : "Play"); };
video.onplay = () => { face(true); loop(); };
video.onpause = () => { fx.pause(); face(false); paint(); tell({ time: video.currentTime }); };
video.onseeked = () => { paint(); tell({ time: video.currentTime }); };
video.onloadeddata = paint;
video.onended = () => { want = false; };
$("play").onclick = $("frame").onclick = () => video.paused ? play() : pause();
seek.oninput = () => go(Number(seek.value));
face(false); load();
