/* Draws an edit plan. The same page is the live preview in the browser and the source of the final render.
   load(project) builds the graphics; render(t) draws the moment t; camera(t) is the zoom at t. */
(function () {
  const { clamp, lerp, p, outCubic } = Kit.helpers;
  const stage = document.getElementById("stage");
  let draw = () => {}, plan = null;

  /* The kit writes text as HTML, and the text comes from customers, so markup characters never reach it. */
  const safe = (v) => typeof v === "string" ? v.replace(/&/g, "＆").replace(/</g, "‹").replace(/>/g, "›")
    : Array.isArray(v) ? v.map(safe)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, safe(x)])) : v;

  const div = (id, parent = stage) => { const e = document.createElement("div"); if (id) e.id = id; parent.appendChild(e); return e; };
  const fit = (root) => root.querySelectorAll(".ba b, .ba span, .k-node b, .k-row .nm, .k-row .sb, .k-stat .top span, .k-stat .lbl, .k-fan h3, .k-product b, .k-product .pr, .k-btn, .k-profile b, .k-profile .facts span, .k-check b").forEach((e) => {
    const room = e.matches(".k-btn") ? 190 : e.closest(".k-product, .k-profile, .k-check") ? e.clientWidth : e.closest(".ba") ? 660 : e.closest(".k-node") ? 196 : e.closest(".k-row") ? 560 : e.closest(".k-fan") ? 244 : 340;
    let size = parseFloat(getComputedStyle(e).fontSize);
    const range = document.createRange(); range.selectNodeContents(e);
    const width = () => Math.max(range.getBoundingClientRect().width, e.scrollWidth > e.clientWidth ? e.scrollWidth : 0);
    for (let i = 0; i < 24 && width() > room; i++) e.style.fontSize = (size *= .94) + "px";
  });

  /* every graphic is built in a 1080-wide column at y = 0; returns its real size so it can be placed on any screen shape */
  const num = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const price = (i) => i.number > 0 ? i.prefix + num(i.number) + i.suffix : "";
  const money = (i) => price(i) && i.prefix + (Number.isInteger(i.number) ? num(i.number) : Number(i.number).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + i.suffix;
  const BUILD = {
    product: (c, g, at) => { const n = g.items.length, tall = g.mode === "cutaway" && (n < 3 || at.wide);
      const r = Kit.products(c, { items: g.items.map((i) => ({ ...i, ...at.picture(i.picture), price: money(i) })), out: g.out, tall });
      return tall ? [r, n * 560 - 40, 740, 1.4] : [r, 860, n * 256 - 20, 1.12]; },
    profile: (c, g, at) => { const [who, ...facts] = g.items;
      const r = Kit.profile(c, { person: { ...who, ...at.picture(who.picture) }, facts: facts.map((i) => ({ value: price(i) || i.text, label: i.title, at: i.at })), at: g.at, out: g.out });
      return [r, 860, c.firstElementChild.offsetHeight, 1.1]; },
    checklist: (c, g) => { const r = Kit.checklist(c, { head: g.heading, items: g.items, color: g.color, at: g.at, out: g.out }); return [r, 860, c.firstElementChild.offsetHeight, 1.1]; },
    title: (c, g) => { const r = Kit.title(c, { text: g.heading, sub: g.subheading, color: g.color, at: g.at, out: g.out, y: 0 });
      const e = c.querySelector(".k-title"); let s = 92; while (e.offsetHeight > 260 && s > 48) e.style.fontSize = (s -= 4) + "px";
      return [r, 1080, e.offsetHeight, 1]; },
    cards: (c, g) => [Kit.cards(c, { items: g.items, out: g.out, y: 0 }), 860, g.items.length * 190 - 30, 1.1],
    before_after: (c, g) => [Kit.beforeAfter(c, { before: g.items[0], after: g.items[1], at: g.at, at2: g.items[1].at, out: g.out, y: 0 }), 860, 350, 1.1],
    flow: (c, g) => [Kit.flow(c, { nodes: g.items.map((i) => ({ ...i, label: i.title })), at: g.at, out: g.out, y: 120 }), g.items.length * 310 - 70, 240, 1.1],
    fan: (c, g) => [Kit.fan(c, { cards: g.items, at: g.at, out: g.out, y: 230 }), g.items.length * 300 + 60, 500, 1.1],
    stat: (c, g) => { const i = g.items[0];
      return [Kit.stat(c, { label: i.title, sub: i.text, value: i.number, prefix: i.prefix, suffix: i.suffix, icon: i.icon, color: i.color, at: g.at, out: g.out, x: 305, y: 0 }), 470, 250, g.mode === "cutaway" ? 1.9 : 1.35]; },
    ranked: (c, g) => { const r = Kit.ranked(c, { rows: g.items.map((i, n) => ({ name: i.title, sub: i.text, value: i.prefix + num(i.number) + i.suffix, badge: n + 1 })), at: g.at, out: g.out, y: 0 });
      c.querySelector(".k-row.top").style.setProperty("--c", `var(--${g.color})`); return [r, 900, g.items.length * 136, 1.1]; },
    timeline: (c, g) => [Kit.timeline(c, { items: g.items, color: g.color, at: g.at, out: g.out, x: 195, y: 90, gapY: 250 }), 810, g.items.length * 250 - 60, 1.15],
    steps: (c, g) => [Kit.steps(c, { items: g.items, color: g.color, at: g.at, out: g.out, y: 0, gapY: 250 }), 920, g.items.length * 250 - 40, 1.1],
    gauge: (c, g) => { const i = g.items[0]; return [Kit.gauge(c, { value: i.number, label: i.title, sub: i.text, at: g.at, out: g.out, y: 0 }), 800, 820, 1]; },
    chart: (c, g) => { const last = g.items[g.items.length - 1];
      return [Kit.chart(c, { title: g.heading, sub: g.subheading, big: { value: last.number, prefix: last.prefix, suffix: last.suffix }, labels: g.items.map((i) => i.title), values: g.items.map((i) => i.number), color: g.color, at: g.at, out: g.out, y: 0 }), 900, 860, 1]; },
  };

  /* where graphics may sit: [left, top, right, bottom] as parts of the screen; captions keep their own strip */
  const ZONES = {
    tall: { top: [.04, .065, .96, .25], bottom: [.04, .55, .96, .755], cut: [.05, .22, .95, .75], head: .12, cap: .77 },
    square: { top: [.05, .06, .95, .32], bottom: [.05, .48, .95, .77], cut: [.05, .25, .95, .78], head: .07, cap: .8 },
    wide: { top: [.2, .05, .8, .28], bottom: [.22, .5, .78, .78], left: [.03, .16, .4, .76], right: [.6, .16, .97, .76], cut: [.08, .25, .92, .79], head: .06, cap: .82 },
  };
  const shape = (W, H) => H > W * 1.2 ? "tall" : W > H * 1.2 ? "wide" : "square";

  function graphic(g, W, H, zones, picture, next) {       // next: the graphic this one turns into, if any
    const cut = g.mode === "cutaway", layer = div(null); layer.className = "layer";
    const scene = cut ? Kit.scene(layer, { at: g.at, out: g.out, color: g.color, headY: zones.head * H,
      head: ["title", "chart", "checklist"].includes(g.type) ? "" : g.heading, sub: g.subheading }) : null;
    layer.querySelectorAll(".k-head").forEach((h) => { h.style.width = W + "px"; });
    // content that lives on a scene starts just after it and leaves just before it
    const early = g.morph ? lead(g) : 0, hold = next ? 99 : 0;
    const inner = early || hold ? { ...g, at: g.at + (early ? -early : cut ? .15 : 0), out: g.out + hold,
      items: g.items.map((i) => ({ ...i, at: early && g.type !== "checklist" && i.at <= g.at + .15 ? g.at - early : cut && !early ? Math.max(i.at, g.at + .15) : i.at })) } : cut ? { ...g, at: g.at + .15, items: g.items.map((i) => ({ ...i, at: Math.max(i.at, g.at + .15) })) } : g;
    const col = div(null, layer); col.className = "col";
    const [piece, w, h, maxScale] = BUILD[g.type](col, inner, { wide: W > H * 1.2, picture });
    fit(col);       // before scaling: sizes are measured in the 1080-wide column
    let z = cut ? zones.cut : zones[g.position] || zones.bottom;
    if (z === ZONES.tall.bottom && g.type === "cards" && h > 400) z = [z[0], .47, z[2], z[3]];      // three cards need more height to stay readable
    const s = Math.min((z[2] - z[0]) * W / w, (z[3] - z[1]) * H / h, maxScale);
    const cx = (z[0] + z[2]) / 2 * W, cy = (z[1] + z[3]) / 2 * H;
    col.style.transform = `translate(${cx - 540 * s}px, ${cy - h / 2 * s}px) scale(${s})`;
    return { g, col, s, x: cx - 540 * s, y: cy - h / 2 * s, render(t) {
      const on = t >= g.at - (g.morph ? 0 : .1) && t < (next ? next.at + MORPH : g.out + .8); layer.style.display = on ? "" : "none"; if (!on) return;
      const stay = next && t >= next.at;        // while it turns into the next one it stands still
      if (scene) scene.render(stay && next.mode === "cutaway" ? next.at : t); piece.render(stay ? next.at : t); } };
  }

  /* ---- morph: one graphic's cards turn into the next one's. The empty card (shell) travels and changes shape, the icon flies to
     its new place, the old words melt away and the new ones settle in. Cards join or split when the numbers differ. ---- */
  const MORPH = .8, SURFACES = ".k-glass, .k-row, .k-tl-card, .k-step, .k-chart, .k-gauge", REST = ".k-arrows, .k-tl-line, .k-tl-node";
  const spring = (x) => x <= 0 ? 0 : 1 - Math.exp(-9 * x) * (Math.cos(7 * x) + 9 / 7 * Math.sin(7 * x));       // starts softly, overshoots a hair
  /* how long the pieces of each graphic need to arrive; a graphic born from a morph starts that much earlier, unseen, so all its cards are there */
  const lead = (g) => ({ flow: g.items.length * .45 + .3, steps: g.items.length * .45 + .4, timeline: g.items.length * .6 + .5, ranked: g.items.length * .16 + .5, fan: .75 })[g.type] || .6;

  function morph(A, B, W) {
    const t0 = B.g.at, top = div(null); top.className = "layer";
    const look = (L) => [...L.col.querySelectorAll(SURFACES)].filter((e) => e.offsetWidth && getComputedStyle(e).opacity > .3).map((e) => {
      const css = getComputedStyle(e), m = new DOMMatrix(css.transform), w = e.offsetWidth, h = e.offsetHeight, bx = e.offsetLeft + w / 2, by = e.offsetTop + h / 2;
      const c = { e, L, w, h, bx, by, x: L.x + L.s * (bx + m.e), y: L.y + L.s * (by + m.f), s: L.s * Math.hypot(m.a, m.b), r: Math.atan2(m.b, m.a), o: Number(css.opacity),
        round: Math.min(parseFloat(css.borderTopLeftRadius) || 0, w / 2, h / 2), vars: ["--c", "--on", "--deep"].map((v) => [v, css.getPropertyValue(v)]) };
      const pic = e.querySelector(".k-pic"), mark = pic?.querySelector("img") ? pic : e.querySelector(".k-icon") || pic;
      if (mark) { let x = mark.offsetWidth / 2, y = mark.offsetHeight / 2; for (let n = mark; n && n !== e; n = n.offsetParent) { x += n.offsetLeft + n.offsetParent.clientLeft; y += n.offsetTop + n.offsetParent.clientTop; }
        x = (x - w / 2) * c.s; y = (y - h / 2) * c.s; c.mark = { e: mark, w: mark.offsetWidth * c.s, x: x * Math.cos(c.r) - y * Math.sin(c.r), y: x * Math.sin(c.r) + y * Math.cos(c.r) }; }
      return c; });
    A.render(t0 - .001); const from = look(A); B.render(t0 + .02); const there = new Set(look(B).map((c) => c.e));
    B.render(t0 + MORPH); const to = look(B).filter((c) => there.has(c.e));      // both stay visible while they are copied below; the first draw() tidies up
    if (!from.length || !to.length) { top.remove(); return null; }

    const shell = (c) => { const e = c.e.cloneNode(false); e.style.cssText = "position:absolute; left:0; top:0; margin:0; padding:0; box-sizing:border-box;";
      for (const [k, v] of c.vars) e.style.setProperty(k, v); top.appendChild(e); return e; };
    const flyer = (c) => { const m = c.mark.e, box = div(null, top), e = m.cloneNode(true), css = getComputedStyle(m); box.style.cssText = `position:absolute; left:0; top:0; color:${getComputedStyle(c.e).color}; font-family:${css.fontFamily};`;
      for (const [k, v] of c.vars) box.style.setProperty(k, v);
      e.style.cssText = `position:absolute; left:${-m.offsetWidth / 2}px; top:${-m.offsetHeight / 2}px; width:${m.offsetWidth}px; height:${m.offsetHeight}px; border-radius:${css.borderRadius}; font-size:${css.fontSize}; font-weight:${css.fontWeight};`;
      const svg = e.querySelector("svg"), was = m.querySelector("svg"); if (svg) { svg.style.width = getComputedStyle(was).width; svg.style.height = getComputedStyle(was).height; }
      const inner = e.querySelector(".k-icon"), wasInner = m.querySelector(".k-icon"); if (inner) { inner.style.width = wasInner.offsetWidth + "px"; inner.style.height = wasInner.offsetHeight + "px"; }
      box.appendChild(e); return [box, m.offsetWidth]; };
    const n = Math.max(from.length, to.length), seenA = new Set(), seenB = new Set();
    const pairs = Array.from({ length: n }, (_, i) => { const a = from[Math.floor(i * from.length / n)], b = to[Math.floor(i * to.length / n)];
      const p = { a, b, firstA: !seenA.has(a), firstB: !seenB.has(b), sa: shell(a), sb: shell(b) }; seenA.add(a); seenB.add(b); return p; });
    const leads = (p) => pairs.filter((q) => q.b === p.b).reduce((m, q) => q.a.o > m.a.o + .05 ? q : m) === p;        // of joining cards, the brightest one brings its icon
    for (const p of pairs) if (p.a.mark && p.b.mark && p.firstA && leads(p)) { p.fa = flyer(p.a); p.fb = flyer(p.b); }
    const cards = [...from, ...to], rest = [A, B].map((L) => [...L.col.querySelectorAll(REST)]);
    let touched = false;

    return {
      before() { if (!touched) return; touched = false; top.style.display = "none";
        for (const c of cards) { c.e.classList.remove("ghost"); c.e.style.filter = ""; if (c.mark) c.mark.e.style.visibility = ""; }
        rest.flat().forEach((e) => { e.style.filter = ""; }); A.col.style.zIndex = B.col.style.zIndex = ""; },
      after(t) {
        const x = t - t0; if (x < 0 || x >= MORPH) { top.style.display = "none"; return; }
        touched = true; top.style.display = ""; A.col.style.zIndex = B.col.style.zIndex = 3;
        const k = spring(x), kh = spring(Math.max(0, x - .035)), gone = outCubic(p(x, 0, .24)), come = outCubic(p(x, .24, .62)), mix = p(x, .08, .42);
        const place = (c, cx, cy, r, s, o, blur) => { const e = c.e, L = c.L; e.classList.add("ghost");
          e.style.transform = `translate(${(cx - L.x) / L.s - c.bx}px, ${(cy - L.y) / L.s - c.by}px) rotate(${r}rad) scale(${s / L.s})`; e.style.opacity = o * c.o; e.style.filter = blur > .01 ? `blur(${blur * 12}px)` : ""; };
        for (const q of pairs) {
          const { a, b } = q, cx = lerp(a.x, b.x, k), cy = lerp(a.y, b.y, k), s = lerp(a.s, b.s, k), r = lerp(a.r, b.r, k);
          const w = lerp(a.w * a.s, b.w * b.s, k) / s, h = lerp(a.h * a.s, b.h * b.s, kh) / s;
          const extra = !q.firstB ? 1 - p(x, .3, .6) : !q.firstA ? p(x, 0, .12) : 1;        // joining cards sink into one; splitting ones peel off
          for (const [e, o] of [[q.sa, a.o * (1 - p(mix, .5, 1))], [q.sb, b.o * p(mix, 0, .5)]]) {
            e.style.width = w + "px"; e.style.height = h + "px"; e.style.borderRadius = lerp(a.round, b.round, k) + "px"; e.style.opacity = o * extra; e.style.zIndex = 1;
            e.style.transform = `translate(${cx - w / 2}px, ${cy - h / 2}px) rotate(${r}rad) scale(${s})`; }
          if (q.firstA) place(a, cx, cy, r, a.s * lerp(1, Math.min(1.25, Math.max(.6, w * s / (a.w * a.s))), gone), 1 - gone, gone);
          if (q.firstB) place(b, cx, cy, r, b.s * lerp(.9, 1, come), come, 1 - come);
          if (q.fa) { a.mark.e.style.visibility = b.mark.e.style.visibility = "hidden";
            const mx = cx + lerp(a.mark.x, b.mark.x, k), my = cy + lerp(a.mark.y, b.mark.y, k), mw = lerp(a.mark.w, b.mark.w, k);
            for (const [[e, size], o] of [[q.fa, a.o * (1 - p(mix, .3, .8))], [q.fb, b.o * p(mix, 0, .45)]]) { e.style.opacity = o; e.style.zIndex = 2; e.style.transform = `translate(${mx}px, ${my}px) rotate(${r}rad) scale(${mw / size})`; } }
        }
        rest[0].forEach((e) => { e.style.filter = `opacity(${1 - gone})`; }); rest[1].forEach((e) => { e.style.filter = `opacity(${come})`; });
      },
    };
  }

  function transition(tr, W, H) {
    if (tr.type === "sweep") { const layer = div(null); layer.className = "layer"; layer.style.transform = `scale(${W / 1080}, ${Math.max(1, H / 1920)})`; layer.style.transformOrigin = "0 0"; layer.style.zIndex = 5;
      const s = Kit.sweep(layer, { at: tr.at - .25, color: "accent" }); return (t) => s.render(t); }
    if (tr.type === "zoom") return () => {};
    const e = div(null); e.className = "full"; e.style.background = tr.type === "flash" ? "#fff" : "#000";
    const before = tr.type === "flash" ? .06 : .28, after = tr.type === "flash" ? .4 : .32, top = tr.type === "flash" ? .85 : 1;
    return (t) => { const o = t < tr.at ? p(t, tr.at - before, tr.at) : 1 - outCubic(p(t, tr.at, tr.at + after)); e.style.opacity = o * top; e.style.display = o > .001 ? "" : "none"; };
  }

  /* captions: "reveal" = words rise out of a blur as they are spoken; "bold" = heavy capitals, the spoken word coloured */
  function captions(words, style, W, H, zones) {
    if (style === "none" || !words.length) return () => {};
    const chunks = []; let cur = [];
    const max = style === "bold" ? 3 : 5, chars = style === "bold" ? 18 : W > H ? 34 : 26;
    words.forEach((w, i) => { const next = words[i + 1]; cur.push(w);
      if (!next || /[.,!?]$/.test(w.w) || next.s - w.e > .35 || cur.length >= max || (cur.map((x) => x.w).join(" ") + " " + next.w).length > chars) { chunks.push(cur); cur = []; } });
    chunks.forEach((c, i) => { const end = c[c.length - 1].e + .6; c.s = c[0].s; c.e = chunks[i + 1] ? Math.min(chunks[i + 1][0].s, end) : end; });
    const cap = div("cap"), line = div(null, cap); line.className = "line"; cap.className = style; cap.style.top = zones.cap * H + "px";
    let last = -1;
    return (t) => {
      // the newest line that has started wins, so a line never waits for the old one to finish fading
      let ci = -1; for (let i = chunks.length - 1; i >= 0; i--) if (t >= chunks[i].s - .05) { if (t < chunks[i].e + .3) ci = i; break; }
      if (ci !== last) { last = ci; line.textContent = ""; if (ci >= 0) chunks[ci].forEach((w) => { const s = document.createElement("span"); s.className = "w"; s.textContent = w.w; line.appendChild(s); }); }
      if (ci < 0) return;
      const c = chunks[ci], gone = outCubic(p(t, c.e - .05, c.e + .3));
      line.style.opacity = 1 - gone; line.style.transform = `translateY(${-30 * gone}px)`; line.style.filter = gone > 0 ? `blur(${gone * 10}px)` : "none";
      [...line.children].forEach((e, i) => {
        if (style === "bold") { const now = t >= c[i].s - .03 && t < (c[i + 1] ? c[i + 1].s : c[i].e) - .03, k = outCubic(p(t, c.s - .05, c.s + .12));
          e.style.color = now ? "rgb(var(--accent))" : "#fff"; e.style.transform = `scale(${lerp(.8, 1, k) * (now ? 1.06 : 1)})`; return; }
        const k = outCubic(p(t, c[i].s - .08, c[i].s + .22));
        e.style.opacity = k; e.style.filter = k < 1 ? `blur(${(1 - k) * 14}px)` : "none"; e.style.transform = `translateY(${(1 - k) * 22}px)`;
      });
    };
  }

  /* a word range the speech-to-text misheard is replaced, keeping its time on screen */
  function fixWords(words, fixes) {
    const out = []; let i = 0;
    while (i < words.length) {
      const f = fixes.find((x) => x.from === i);
      if (!f) { out.push(words[i++]); continue; }
      const s = words[f.from].s, e = words[f.to].e, parts = f.text.trim().split(/\s+/).filter(Boolean);
      parts.forEach((w, k) => out.push({ w, s: lerp(s, e, k / parts.length), e: lerp(s, e, (k + 1) / parts.length) }));
      i = f.to + 1;
    }
    return out;
  }

  window.load = async function (project) {
    await Promise.all(["600 66px Inter", "900 66px Inter", "700 32px 'JetBrains Mono'"].map((f) => document.fonts.load(f)));
    const { width: W, height: H, duration } = project.video; plan = project.plan;
    const look = safe(plan), zones = ZONES[shape(W, H)];
    stage.textContent = ""; stage.style.width = W + "px"; stage.style.height = H + "px";
    const hex = /^#([0-9a-f]{6})$/i.exec(project.brand.color || ""), n = parseInt(hex ? hex[1] : "ff5a52", 16);
    document.documentElement.style.setProperty("--accent", `${n >> 16},${(n >> 8) & 255},${n & 255}`);

    stage.dataset.cards = plan.card_style || "glow";
    /* for every colour: what is readable on top of it, and a deeper version that white words can sit on */
    const css = document.documentElement;
    for (const name of ["accent", "red", "green", "blue", "amber", "purple", "orange"]) {
      const rgb = getComputedStyle(css).getPropertyValue(`--${name}`).split(",").map(Number), [r, g, b] = rgb.map((v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
      const bright = .2126 * r + .7152 * g + .0722 * b > .4;
      css.style.setProperty(`--${name}-on`, bright ? "18,19,24" : "255,255,255");
      css.style.setProperty(`--${name}-deep`, (bright ? rgb : rgb.map((v) => Math.round(v * .78))).join(","));
    }
    /* a picture is one of the customer's own ("photo-1") or a moment of the video ("still-2"), kept on the face */
    const picture = (name) => { const photo = (project.photos || []).find((f) => f.split(".")[0] === name), still = (project.video.stills || []).find((s) => s.file === name + ".jpg");
      return photo || still ? { src: `/files/${project.id}/${photo || still.file}`, focus: photo ? "50% 50%" : `${plan.focus.x * 100}% ${plan.focus.y * 100}%` } : {}; };

    const layers = look.graphics.map((g, i, all) => {
      const joined = (a, b) => b?.morph && a && Math.abs(a.out - b.at) < .02 && a.type !== "title" && b.type !== "title";      // the one before may have been removed since
      return graphic({ ...g, morph: !!joined(all[i - 1], g) }, W, H, zones, picture, joined(g, all[i + 1]) ? all[i + 1] : null); });
    stage.querySelectorAll("[style*='--c']").forEach((e) => { const name = /^var\(--(\w+)\)$/.exec(e.style.getPropertyValue("--c").trim())?.[1];
      if (name) { e.style.setProperty("--on", `var(--${name}-on)`); e.style.setProperty("--deep", `var(--${name}-deep)`); } });
    await Promise.all([...stage.querySelectorAll(".k-pic img")].map((i) => i.decode().catch(() => { i.closest(".k-product")?.classList.remove("photo"); i.remove(); })));
    const morphs = layers.slice(1).map((b, i) => b.g.morph ? morph(layers[i], b, W) : null).filter(Boolean);
    const changes = look.transitions.map((tr) => transition(tr, W, H));
    const bug = div("bug");
    if (project.brand.logo) { const i = document.createElement("img"); i.src = project.brand.logo; bug.appendChild(i); await i.decode().catch(() => i.remove()); }
    if (project.brand.name) { const s = document.createElement("span"); s.textContent = project.brand.name; bug.appendChild(s); }
    const busy = plan.graphics.filter((g) => g.mode === "cutaway" || g.position === "top" || (g.position === "left" && W > H));
    const light = plan.card_style === "clean" ? plan.graphics.filter((g) => g.mode === "cutaway") : [];     // white scenes need dark captions
    const say = captions(fixWords(project.words, plan.caption_fixes), plan.captions, W, H, zones);
    draw = (t) => {
      morphs.forEach((m) => m.before()); layers.forEach((l) => l.render(t)); morphs.forEach((m) => m.after(t)); changes.forEach((f) => f(t)); say(t);
      document.getElementById("cap")?.classList.toggle("ink", light.some((g) => t > g.at + .14 && t < g.out + .14));
      bug.style.opacity = plan.show_brand && !busy.some((g) => t > g.at - .1 && t < g.out + .35) ? p(t, 0, .4) * (1 - p(t, duration - .4, duration)) : 0;
    };
    draw(0);
    window.ready = true;
  };
  window.render = (t) => draw(t);
  window.camera = (t) => {
    if (!plan) return 1;
    const m = plan.camera.find((c) => t >= c.at && t < c.out);
    const base = m ? lerp(m.from, m.to, (t - m.at) / (m.out - m.at)) : 1;
    return base + plan.transitions.reduce((a, tr) => tr.type === "zoom" && t >= tr.at ? a + .12 * Math.exp(-(t - tr.at) * 7) : a, 0);
  };
})();
