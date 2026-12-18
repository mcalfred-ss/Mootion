// Draws the card styles with the real graphics engine, so you can see them and so the app's style picker shows the truth.
// Start the app first, then: node tools/style-pictures.mjs
//   .tmp/styles/<style>.png        every kind of card, to check by eye
//   app/assets/styles/<style>.png  the small pictures in the app's "Card style" picker
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME, PORT, ROOT, TMP } from "../server/config.mjs";
import { CARD_STYLES } from "../server/plan.mjs";

const item = (o) => ({ title: "", text: "", icon: "none", color: "accent", number: 0, prefix: "", suffix: "", picture: "", button: "", at: 0, ...o });
const graphic = (o, ...items) => ({ at: 0, out: 9, mode: "overlay", position: "bottom", color: "accent", sound: "auto", heading: "", subheading: "", ...o, items: items.map(item) });
const burger = { title: "Big Bite Burger", text: "Fresh beef, cheese and our own sauce", icon: "gift", number: 8.5, prefix: "$", button: "Order now" };
const SHEET = [
  graphic({ type: "cards" }, { title: "More customers", text: "Every single week", icon: "users" }, { title: "Paid the same day", text: "Straight to your phone", icon: "money", color: "green" }),
  graphic({ type: "product" }, burger),
  graphic({ type: "product", mode: "cutaway", heading: "This week's deal" }, { ...burger, picture: "photo-1" }),
  graphic({ type: "product", mode: "cutaway", heading: "Our menu" }, burger, { title: "Sweet berry muffin", text: "Baked this morning", icon: "heart", color: "purple", number: 4, prefix: "$" }, { title: "Iced coffee", icon: "star", color: "blue", number: 3.25, prefix: "$" }),
  graphic({ type: "profile" }, { title: "Sophie Bennett", text: "Product designer" }, { title: "Rating", number: 4.9 }, { title: "Projects", number: 125, suffix: "+" }, { title: "Based in", text: "Accra" }),
  graphic({ type: "checklist", heading: "Before you open" }, { title: "Pick a name" }, { title: "Register the business" }, { title: "Tell your first customers", at: 99 }),
  graphic({ type: "before_after" }, { title: "Waiting by the road", icon: "clock", color: "red" }, { title: "Ride in 5 minutes", icon: "car", color: "green" }),
  graphic({ type: "stat" }, { title: "Happy riders", text: "Since March", icon: "users", number: 12500, suffix: "+" }),
  graphic({ type: "fan", mode: "cutaway", heading: "Why us" }, { title: "Fast", text: "Ready in minutes", icon: "bolt", color: "blue" }, { title: "Safe", text: "Checked every day", icon: "shield" }, { title: "Fair", text: "One clear price", icon: "money", color: "green" }),
  graphic({ type: "ranked", mode: "cutaway", heading: "Best sellers" }, { title: "Burger", text: "Lunch", number: 320 }, { title: "Pizza", text: "Dinner", number: 210 }, { title: "Salad", text: "Any time", number: 90 }),
  graphic({ type: "steps", mode: "cutaway", heading: "How it works" }, { title: "Open the app", text: "It's free", icon: "phone" }, { title: "Pick a ride", text: "See the price first", icon: "car" }),
  graphic({ type: "timeline", mode: "cutaway", heading: "Our story" }, { title: "First shop", text: "2021" }, { title: "Ten shops", text: "2026" }),
  graphic({ type: "chart", mode: "cutaway", heading: "SALES", subheading: "This year" }, ...[12, 18, 15, 27, 34].map((number, i) => ({ title: "JFMAM"[i], number }))),
  graphic({ type: "gauge", mode: "cutaway" }, { title: "Minutes saved", text: "every day", number: 45 }),
  graphic({ type: "flow" }, { title: "Order", icon: "cart" }, { title: "Cook", icon: "clock", color: "orange" }, { title: "Enjoy", icon: "heart", color: "green" }),
];
// a drawn stand-in for a customer's photo
const PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1100"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#ffb457"/><stop offset="1" stop-color="#d9482b"/></linearGradient></defs><rect width="900" height="1100" fill="url(#a)"/><ellipse cx="450" cy="760" rx="330" ry="50" fill="#0003"/><rect x="170" y="620" width="560" height="110" rx="50" fill="#c9792f"/><rect x="150" y="560" width="600" height="70" rx="35" fill="#5b2c17"/><path d="M150 560l90 50 90-50 90 50 90-50 90 50 90-50 60 0v-20H150z" fill="#ffd23f"/><rect x="150" y="500" width="600" height="50" rx="25" fill="#5fae3b"/><path d="M170 500a280 230 0 0 1 560 0z" fill="#e09a45"/><g fill="#fff3d6"><ellipse cx="360" cy="370" rx="16" ry="9"/><ellipse cx="460" cy="330" rx="16" ry="9"/><ellipse cx="560" cy="390" rx="16" ry="9"/><ellipse cx="450" cy="430" rx="16" ry="9"/></g></svg>`;

const W = 1080, H = 1920, COLS = 5, THUMB = [1080, 620];
const project = (style, graphics) => ({ id: "sample", video: { width: W, height: H, duration: 10, stills: [] }, words: [], photos: ["photo-1.svg"], brand: { name: "", color: "#F5C400", logo: null },
  plan: { card_style: style, captions: "none", caption_fixes: [], show_brand: false, focus: { x: .5, y: .3 }, camera: [], transitions: [], graphics } });

const profile = join(TMP, "styles-chrome");
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
try {
  const base = await new Promise((ok) => { let s = ""; chrome.stderr.on("data", (d) => { const m = /ws:\/\/([^/]+)/.exec(s += d); if (m) ok(m[1]); }); });
  const page = (await (await fetch(`http://${base}/json`)).json()).find((p) => p.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
  let n = 0; const waiting = new Map();
  ws.onmessage = async (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Fetch.requestPaused") return void send("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "image/svg+xml" }], body: Buffer.from(PHOTO).toString("base64") });
    const w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); }
  };
  const send = (method, params = {}) => new Promise((ok, fail) => { waiting.set(++n, [ok, fail]); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const shot = async (file, w, h, scale) => writeFileSync(file, Buffer.from((await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale } })).data, "base64"));
  await send("Fetch.enable", { patterns: [{ urlPattern: "*/files/sample/*" }] });
  const rows = Math.ceil(SHEET.length / COLS), out = join(TMP, "styles"), app = join(ROOT, "app/assets/styles"); mkdirSync(out, { recursive: true }); mkdirSync(app, { recursive: true });
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/engine/stage.html` });
  for (let i = 0; !(await run("typeof window.load === 'function' && location.pathname.endsWith('stage.html')")); i++) { if (i > 50) throw new Error("Is the app running?"); await new Promise((r) => setTimeout(r, 100)); }

  for (const style of CARD_STYLES) {
    // the page draws one moment at a time, so each kind is drawn alone and copied into a grid
    await send("Emulation.setDeviceMetricsOverride", { width: W * COLS, height: H * rows, deviceScaleFactor: 1, mobile: false });
    await run(`(async () => { document.querySelectorAll(".cell").forEach((e) => e.remove()); document.documentElement.style.overflow = "visible";
      const back = "linear-gradient(160deg,#8d9aa8,#5c6b62 55%,#c9b79c)";
      for (const [i, g] of ${JSON.stringify(SHEET)}.entries()) {
        await load({ ...${JSON.stringify(project(style, []))}, plan: { ...${JSON.stringify(project(style, []).plan)}, graphics: [g] } }); render(5);
        const s = document.getElementById("stage"), c = document.createElement("div"); c.className = "cell";
        c.style.cssText = "position:absolute;overflow:hidden;width:${W}px;height:${H}px;background:" + back + ";left:" + (i % ${COLS}) * ${W} + "px;top:" + Math.floor(i / ${COLS}) * ${H} + "px";
        const copy = s.cloneNode(true); c.appendChild(copy); document.body.appendChild(c); s.textContent = "";
      }
      await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); })()`);
    await shot(join(out, style + ".png"), W * COLS, H * rows, .33);

    await run(`(async () => { document.querySelectorAll(".cell").forEach((e) => e.remove());
      await load(${JSON.stringify(project(style, [SHEET[0]]))}); render(5);
      const s = document.getElementById("stage"), col = s.querySelector(".col"); s.style.width = "${THUMB[0]}px"; s.style.height = "${THUMB[1]}px"; s.style.background = "linear-gradient(150deg,#93a3b5,#66756d 55%,#cbb79a)";
      col.style.transform = "translate(0px, 135px)"; })()`);
    await shot(join(app, style + ".png"), ...THUMB, .4);
    await run(`document.getElementById("stage").style.background = ""`);
  }
  console.log("Done:", out, app);
} finally { const gone = new Promise((ok) => chrome.on("close", ok)); chrome.kill(); await gone; rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
process.exit();
