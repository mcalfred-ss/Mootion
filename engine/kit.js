/* Motion kit (started as the Divert marketing kit). Each Kit.<piece>(stage, options) builds its elements and returns { render(t) },
   which the page calls every frame with the time in seconds. Everything is a pure function of t,
   so frames can be rendered in any order. Colours: "red" | "green" | "blue" | "amber" | "purple" | "orange". */
(function () {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const p = (t, a, b) => clamp((t - a) / (b - a));
  const outCubic = (k) => 1 - Math.pow(1 - k, 3);
  const inCubic = (k) => k * k * k;
  const outBack = (k, s = 1.7) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);
  const env = (t, a, b, i = .3, o = .3) => t < a || t > b + o ? 0 : Math.min(p(t, a, a + i), 1 - p(t, b, b + o));
  const C = (name) => `var(--${name || "red"})`;
  const el = (tag, cls, html, parent) => { const e = document.createElement(tag); if (cls) e.className = cls;
    if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };
  const vis = (e, o) => { e.style.opacity = o; e.style.display = o > 0.001 ? "" : "none"; };
  const fmt = (n, d = 0) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const places = (n) => Number.isInteger(n) ? 0 : Math.min(2, (String(n).split(".")[1] || "").length);
  let uid = 0;   // SVG ids must be unique: several flows or charts can be on one page

  /* stroke icons, 24x24 */
  const ICONS = {
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    maze: '<path d="M4 5h10v7H8v7h12"/><circle cx="18" cy="6" r="1.6" fill="#fff"/>',
    bell: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.6 3.2 14.4 0 18M12 3c-3.2 3.6-3.2 14.4 0 18"/>',
    server: '<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M8 7h.01M8 17h.01"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    file: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    x: '<path d="M7 7l10 10M17 7L7 17"/>',
    check: '<path d="M5 12l5 5L19 7"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    record: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
    users: '<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20c0-3.8 2.9-6 6.5-6s6.5 2.2 6.5 6"/><path d="M16 4.6a3.6 3.6 0 0 1 0 6.8M18 14.4c2.2.8 3.5 2.7 3.5 5.6"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    money: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5h.01M18 14.5h.01"/>',
    cart: '<path d="M3 4h2.5l2.2 11h10l2-8H6.3"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="16.5" cy="19.5" r="1.4"/>',
    heart: '<path d="M12 20.5S3.5 15.4 3.5 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.5 2.5c0 6.1-8.5 11.2-8.5 11.2z"/>',
    star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    pin: '<path d="M12 21.5s7-6.4 7-11.7a7 7 0 1 0-14 0c0 5.3 7 11.7 7 11.7z"/><circle cx="12" cy="9.8" r="2.5"/>',
    home: '<path d="M3.5 11.5L12 4l8.5 7.5M6 10v10h12V10M10 20v-5.5h4V20"/>',
    car: '<path d="M4 16v-4l2-5.5h12l2 5.5v4z"/><path d="M4 12h16"/><circle cx="7.5" cy="17.5" r="1.7"/><circle cx="16.5" cy="17.5" r="1.7"/>',
    chat: '<path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8.5 10.5h7"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5.5 3.5-5.5 3.5z"/>',
    gift: '<path d="M4 11h16v10H4zM3 7h18v4H3zM12 7v14"/><path d="M12 7S7 7.2 7 4.6 11 3 12 7zM12 7s5 .2 5-2.4S13 3 12 7z"/>',
    book: '<path d="M12 6.5C10 5 7 4.6 3.5 5v14c3.500-.4 6.500 0 8.500 1.500 2-1.500 5-1.900 8.500-1.500V5C17 4.600 14 5 12 6.500zM12 6.500V20"/>',
    chart: '<path d="M4 20h16M7 16v-4M12 16V7M17 16v-7"/>',
    calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8.5 3v4M15.500 3v4"/>',
    tool: '<path d="M14.500 6.500a4.500 4.500 0 0 0-6 5.700L3.500 17.200l3.300 3.300 5-5a4.500 4.500 0 0 0 5.700-6l-2.700 2.700-3-3z"/>',
    sparkle: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/><path d="M19 3v4M17 5h4"/>',
  };
  const icon = (name) => `<svg viewBox="0 0 24 24">${ICONS[name] || ICONS.bolt}</svg>`;

  /* ---------- fan of glass cards ----------
     cards: [{ title, text, icon, color }], at: start, out: start of exit, x/y: centre */
  function fan(stage, { cards, at, out, x = 540, y = 1150, spread = 300, tilt = 12 }) {
    const wrap = el("div", "k-abs", null, stage);
    const items = cards.map((c, i) => {
      const card = el("div", "k-glass k-fan", `<div class="k-icon">${icon(c.icon)}</div><h3>${c.title}</h3><p>${c.text || ""}</p>`, wrap);
      card.style.setProperty("--c", C(c.color));
      return card;
    });
    const mid = (cards.length - 1) / 2;
    return { render(t) {
      vis(wrap, t >= at && t <= out + 0.6 ? 1 : 0); if (t < at || t > out + 0.6) return;
      items.forEach((card, i) => {
        const d = i - mid, order = Math.abs(d);
        const k = outBack(p(t, at + order * 0.08, at + 0.55 + order * 0.08), 1.3);      // fan open
        const o = inCubic(p(t, out + order * 0.05, out + 0.45 + order * 0.05));        // fly out
        const bob = Math.sin(t * 1.6 + i) * 6;
        const tx = lerp(0, d * spread, k) * (1 - o * 0.6), ty = lerp(260, order * order * 26, outCubic(p(t, at, at + .5))) + bob - o * 900;
        const rot = lerp(0, d * tilt, k) + o * d * 20, sc = lerp(.6, d === 0 ? 1.08 : 1, k) * (1 - o * .3);
        card.style.left = (x - 150) + "px"; card.style.top = (y - 200) + "px";
        card.style.zIndex = String(100 - Math.round(order * 10));
        card.style.transform = `translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${sc})`;
        card.style.opacity = clamp(p(t, at + order * .08, at + .25 + order * .08)) * (1 - o);
        card.style.filter = o > 0 ? `blur(${o * 14}px)` : "none";
      });
    } };
  }

  /* ---------- stat widget: label, counting number, filling bar ----------
     { label, sub, value, goal, prefix, suffix, icon, color, at, out, x, y } */
  function stat(stage, s) {
    const card = el("div", "k-glass k-stat",
      `<div class="top">${icon(s.icon)}<span>${s.label}</span></div><div class="lbl">${s.sub || ""}</div>` +
      `<div class="num"></div>${s.goal ? `<div class="goal">→ ${s.goal}</div>` : ""}<div class="bar"><i></i></div>`, stage);
    card.style.setProperty("--c", C(s.color));
    const num = card.querySelector(".num"), bar = card.querySelector(".bar i");
    const count = s.count || 1.2, fill = s.fill ?? 0.8;
    return { render(t) {
      const v = env(t, s.at, s.out, .3, .35); vis(card, v); if (!v) return;
      const k = outBack(p(t, s.at, s.at + .5), 1.4), o = inCubic(p(t, s.out, s.out + .35));
      card.style.left = s.x + "px"; card.style.top = s.y + "px";
      card.style.transform = `translateY(${lerp(120, 0, k) - o * 60}px) scale(${lerp(.85, 1, k) * (1 - o * .15)}) rotateX(${lerp(40, 0, k)}deg)`;
      card.style.filter = o > 0 ? `blur(${o * 10}px)` : "none";
      const c = outCubic(p(t, s.at + .15, s.at + .15 + count));
      num.textContent = (s.prefix || "") + fmt(s.value * c, places(s.value)) + (s.suffix || "");
      bar.style.width = `${fill * 100 * outCubic(p(t, s.at + .25, s.at + .25 + count))}%`;
    } };
  }

  /* ---------- flow: glass nodes joined by glowing arrows that draw themselves ----------
     { nodes:[{ label, icon, color }], at, out, y, step } — horizontal, centred */
  function flow(stage, { nodes, at, out, y = 1080, gap = 70, step = 0.45 }) {
    const wrap = el("div", "k-abs", null, stage), id = ++uid;
    const W = 240, total = nodes.length * W + (nodes.length - 1) * gap, x0 = (1080 - total) / 2;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); wrap.appendChild(svg);
    svg.setAttribute("class", "k-arrows"); svg.setAttribute("width", 1080); svg.setAttribute("height", 1920);
    svg.innerHTML = '<defs><filter id="kglow' + id + '" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5" result="b"/>' +
      '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
    const cards = nodes.map((n, i) => {
      const c = el("div", "k-glass k-node", `<div class="k-icon">${icon(n.icon)}</div><b>${n.label}</b>`, wrap);
      c.style.setProperty("--c", C(n.color)); c.style.left = (x0 + i * (W + gap)) + "px"; c.style.top = (y - W / 2) + "px";
      return c;
    });
    const arrows = nodes.slice(1).map((n, i) => {
      const xa = x0 + (i + 1) * W + i * gap + 8, xb = xa + gap - 16;
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("filter", `url(#kglow${id})`);
      g.innerHTML = `<path d="M${xa} ${y}H${xb}M${xb - 14} ${y - 14}L${xb} ${y}L${xb - 14} ${y + 14}" fill="none" stroke-width="7"
        stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" style="stroke:rgb(${C(n.color)})"/>`;
      svg.appendChild(g); return g.firstElementChild;
    });
    return { render(t) {
      const live = t >= at && t <= out + 0.6; vis(wrap, live ? 1 : 0); if (!live) return;
      const o = inCubic(p(t, out, out + .45));
      cards.forEach((c, i) => {
        const a = at + i * step, k = outBack(p(t, a, a + .4), 1.6);
        c.style.transform = `translateY(${lerp(80, 0, k) + Math.sin(t * 1.5 + i) * 5 - o * 120}px) scale(${lerp(.6, 1, k)})`;
        c.style.opacity = clamp(p(t, a, a + .2)) * (1 - o);
      });
      arrows.forEach((path, i) => {
        const a = at + i * step + .25; path.style.strokeDashoffset = 1 - outCubic(p(t, a, a + step * .7));
        path.style.opacity = 1 - o;
      });
    } };
  }

  /* ---------- neon pill tags popping in ----------
     { tags:[{ text, icon, color, x, y }], at, out, stagger } */
  function pills(stage, { tags, at, out, stagger = 0.18 }) {
    const items = tags.map((g) => { const e = el("div", "k-pill", `<span class="dot">${icon(g.icon || "x")}</span>${g.text}`, stage);
      e.style.setProperty("--c", C(g.color)); e.style.left = g.x + "px"; e.style.top = g.y + "px"; return e; });
    return { render(t) {
      items.forEach((e, i) => {
        const a = at + i * stagger, v = env(t, a, out, .25, .3); vis(e, v); if (!v) return;
        const k = outBack(p(t, a, a + .35), 2.2);
        e.style.transform = `scale(${lerp(.3, 1, k)}) translateY(${Math.sin(t * 1.8 + i * 1.3) * 5}px)`;
      });
    } };
  }

  /* ---------- ranked list: rows slide in, the top one glows ----------
     { rows:[{ name, sub, value, badge }], at, out, x, y, stagger } */
  function ranked(stage, { rows, at, out, x = 90, y = 900, stagger = 0.16, gapY = 136 }) {
    const items = rows.map((r, i) => { const e = el("div", "k-row" + (i === 0 ? " top" : ""),
      `<div class="av">${r.badge || r.name.slice(0, 2)}</div><div><div class="nm">${r.name}</div><div class="sb">${r.sub || ""}</div></div>` +
      `<div class="val">${r.value}</div>`, stage); e.style.left = x + "px"; e.style.top = (y + i * gapY) + "px"; return e; });
    return { render(t) {
      items.forEach((e, i) => {
        const a = at + i * stagger, v = env(t, a, out + i * .05, .3, .3); vis(e, v * (1 - i * .14)); if (!v) return;
        const k = outCubic(p(t, a, a + .45));
        e.style.transform = `translateX(${lerp(700, 0, k)}px) scale(${i === 0 ? 1 + .03 * Math.sin(t * 3) : 1})`;
      });
    } };
  }

  /* ---------- vertical timeline: glowing line grows, nodes light up, cut-corner cards slide in ----------
     { items:[{ title, text }], color, at, out, x, y, step, gapY } */
  function timeline(stage, { items, color = "orange", at, out, x = 140, y = 700, step = .6, gapY = 330 }) {
    const wrap = el("div", "k-abs", null, stage); wrap.style.setProperty("--c", C(color));
    const line = el("div", "k-tl-line", null, wrap); line.style.left = (x - 3) + "px"; line.style.top = (y - 80) + "px";
    const rows = items.map((it, i) => {
      const n = el("div", "k-tl-node", String(i + 1).padStart(2, "0"), wrap); n.style.left = (x - 60) + "px"; n.style.top = (y + i * gapY - 60) + "px";
      const c = el("div", "k-tl-card", `<b>${it.title}</b><span>${it.text || ""}</span>`, wrap);
      c.style.left = (x + 110) + "px"; c.style.top = (y + i * gapY - 90) + "px"; return [n, c];
    });
    return { render(t) {
      const live = t >= at && t <= out + .5; vis(wrap, live ? (1 - p(t, out, out + .4)) : 0); if (!live) return;
      line.style.height = `${(items.length - .5) * gapY * outCubic(p(t, at, at + items.length * step)) + 80}px`;
      rows.forEach(([n, c], i) => {
        const a = at + i * step + .15, k = outBack(p(t, a, a + .35), 2);
        n.style.transform = `scale(${k})`; n.style.opacity = clamp(k);
        const kc = outCubic(p(t, a + .1, a + .5)); c.style.transform = `translateX(${lerp(80, 0, kc)}px)`; c.style.opacity = kc;
      });
    } };
  }

  /* ---------- glowing section title ---------- */
  function title(stage, { text, sub, color = "red", at, out, y = 760 }) {
    const e = el("div", "k-title", `${text}${sub ? `<small>${sub}</small>` : ""}`, stage);
    e.style.setProperty("--c", C(color)); e.style.top = y + "px";
    return { render(t) {
      const v = env(t, at, out, .35, .3); vis(e, v); if (!v) return;
      const k = outCubic(p(t, at, at + .5));
      e.style.transform = `translateY(${lerp(40, 0, k)}px) scale(${lerp(1.15, 1, k)})`; e.style.filter = `blur(${(1 - k) * 12}px)`;
    } };
  }

  /* ---------- transition: glass panel sweeping across the frame ---------- */
  function sweep(stage, { at, color = "red", dur = .5 }) {
    const e = el("div", "k-sweep", null, stage); e.style.setProperty("--c", C(color)); e.style.top = "-440px";
    return { render(t) {
      const k = p(t, at, at + dur); vis(e, k > 0 && k < 1 ? 1 : 0); if (!(k > 0 && k < 1)) return;
      e.style.transform = `translateX(${lerp(-900, 1300, inCubic(k) * .4 + outCubic(k) * .6)}px) rotate(14deg)`;
    } };
  }

  /* ================= cutaway scenes: a full-screen explainer replaces the face ================= */
  // Put a scene before the pieces drawn on it. It blurs and settles in, and blurs out when done.
  function scene(stage, { at, out, color = "blue", head, sub, headY = 230 }) {
    const e = el("div", "k-scene", null, stage); e.style.setProperty("--c", C(color));
    const h = head ? el("div", "k-head", `<b>${head}</b>${sub ? `<span>${sub}</span>` : ""}`, e) : null;
    if (h) { h.style.top = headY + "px"; h.style.setProperty("--c", C(color)); }
    return { render(t) {
      const v = env(t, at, out, .28, .28); vis(e, v); if (!v) return;
      const k = outCubic(p(t, at, at + .35)), o = p(t, out, out + .28);
      e.style.transform = `scale(${lerp(1.08, 1, k) + o * .05})`;
      e.style.filter = v < 1 ? `blur(${(1 - v) * 24}px)` : "none";
      if (h) { const hk = outCubic(p(t, at + .15, at + .6)); h.style.opacity = hk; h.style.transform = `translateY(${lerp(30, 0, hk)}px)`; }
    } };
  }

  /* numbered steps with bracket corners: { items:[{ title, text, icon }], color, at, out, y, gapY, step } */
  function steps(stage, { items, color = "orange", at, out, y = 520, gapY = 270, step = .45 }) {
    const rows = items.map((it, i) => { const e = el("div", "k-step",
      `<div class="n">${i + 1}</div><div class="tx"><b>${it.title}</b><span>${it.text || ""}</span></div>${icon(it.icon)}`, stage);
      e.style.setProperty("--c", C(color)); e.style.left = "90px"; e.style.top = (y + i * gapY) + "px"; return e; });
    return { render(t) {
      rows.forEach((e, i) => {
        const a = at + i * step, v = env(t, a, out, .3, .25); vis(e, v); if (!v) return;
        const k = outCubic(p(t, a, a + .45));
        e.style.transform = `translateX(${lerp(-160, 0, k)}px)`; e.style.filter = k < 1 ? `blur(${(1 - k) * 10}px)` : "none";
      });
    } };
  }

  /* stage rows: glass number tile + light streak: { items:[{ title, text, value }], color, at, out, y, gapY, step } */
  function stages(stage, { items, color = "blue", at, out, y = 460, gapY = 235, step = .3 }) {
    const rows = items.map((it, i) => { const e = el("div", "k-stage",
      `<div class="streak"></div><div class="tile"><i>${String(i + 1).padStart(2, "0")}</i></div>` +
      `<div class="tx"><b>${it.title}</b><em></em><span>${it.text || ""}</span></div><div class="val">${it.value || ""}</div>`, stage);
      e.style.setProperty("--c", C(color)); e.style.left = "80px"; e.style.top = (y + i * gapY) + "px"; return e; });
    return { render(t) {
      rows.forEach((e, i) => {
        const a = at + i * step, v = env(t, a, out, .25, .25); vis(e, v); if (!v) return;
        const k = outBack(p(t, a, a + .45), 1.4), s = outCubic(p(t, a + .15, a + .7));
        e.querySelector(".tile").style.transform = `skewX(-8deg) scale(${lerp(.6, 1, k)})`;
        e.querySelector(".streak").style.width = `${680 * s}px`;
        e.querySelector(".tx").style.opacity = s; e.querySelector(".val").style.opacity = s;
        e.querySelector(".tx").style.transform = `translateX(${lerp(40, 0, s)}px)`;
      });
    } };
  }

  /* gauge: { value, label, sub, at, out, x, y, count } — number counts up as the needle sweeps */
  function gauge(stage, { value, label, sub, at, out, x = 140, y = 330, count = 1.1 }) {
    const e = el("div", "k-gauge", `<div class="glow"></div><div class="lbl"><b>${label}</b><br>${sub || ""}</div><svg width="800" height="820"></svg><div class="num"></div>`, stage);
    e.style.left = x + "px"; e.style.top = y + "px";
    const svg = e.querySelector("svg"), cx = 400, cy = 640, r = 330; let ticks = "";
    for (let i = 0; i <= 60; i++) { const a = Math.PI * (1 + i / 60), r2 = i % 5 ? r - 22 : r - 40;
      ticks += `<line x1="${cx + r * Math.cos(a)}" y1="${cy + r * Math.sin(a)}" x2="${cx + r2 * Math.cos(a)}" y2="${cy + r2 * Math.sin(a)}" stroke="rgba(255,255,255,.28)" stroke-width="3"/>`; }
    svg.innerHTML = ticks + `<line class="nd" x1="${cx}" y1="${cy - r + 10}" x2="${cx}" y2="${cy - r - 50}" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`;
    const nd = svg.querySelector(".nd"), num = e.querySelector(".num");
    return { render(t) {
      const v = env(t, at, out, .3, .3); vis(e, v); if (!v) return;
      const k = outBack(p(t, at, at + .55), 1.2), c = outCubic(p(t, at + .2, at + .2 + count));
      e.style.transform = `translateY(${lerp(160, 0, k)}px) scale(${lerp(.85, 1, k)})`;
      num.textContent = fmt(value * c, places(value));
      nd.setAttribute("transform", `rotate(${lerp(-80, 18, c)} ${cx} ${cy})`);
      e.querySelector(".glow").style.opacity = .4 + .6 * c;
    } };
  }

  /* chart card: { title, big, sub, labels:[], values:[], color, at, out, x, y } — bars grow, a glowing line draws over them */
  function chart(stage, { title: ttl, big, sub, labels, values, color = "blue", at, out, x = 90, y = 330 }) {
    const e = el("div", "k-chart", `<div class="beam"></div><div class="t">${ttl}</div><div class="big"></div><div class="sub">${sub || ""}</div><svg width="900" height="860"></svg><div class="tip"></div>`, stage);
    e.style.setProperty("--c", C(color)); e.style.left = x + "px"; e.style.top = y + "px";
    const id = ++uid, svg = e.querySelector("svg"), n = values.length, max = Math.max(...values, 1e-9), x0 = 60, w = 780 / n, base = 760, hMax = 360;
    const pts = values.map((v, i) => [x0 + i * w + w / 2, base - (v / max) * hMax]);
    let s = `<defs><linearGradient id="kbar${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(${C(color)})" stop-opacity=".55"/><stop offset="1" stop-color="rgb(${C(color)})" stop-opacity=".04"/></linearGradient>
      <filter id="kgl${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
    values.forEach((v, i) => { s += `<rect class="b" x="${x0 + i * w + 4}" width="${w - 8}" rx="6" fill="url(#kbar${id})" stroke="rgba(255,255,255,.12)"/>` +
      `<text x="${x0 + i * w + w / 2}" y="${base + 44}" text-anchor="middle" font-size="24" fill="rgba(255,255,255,.45)" font-family="Inter">${labels[i]}</text>`; });
    s += `<polyline class="ln" points="${pts.map((q) => q.join(",")).join(" ")}" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round" filter="url(#kgl${id})" pathLength="1" stroke-dasharray="1"/>`;
    const pk = values.indexOf(max);
    s += `<circle class="dot" cx="${pts[pk][0]}" cy="${pts[pk][1]}" r="12" fill="#fff" filter="url(#kgl${id})"/>`;
    svg.innerHTML = s;
    const bars = [...svg.querySelectorAll(".b")], ln = svg.querySelector(".ln"), dot = svg.querySelector(".dot"), tip = e.querySelector(".tip"), bigEl = e.querySelector(".big");
    tip.textContent = `${labels[pk]}: ${fmt(max, places(max))}`;
    tip.style.left = `${Math.min(640, Math.max(40, pts[pk][0] - 90))}px`; tip.style.top = `${pts[pk][1] - 80}px`;
    return { render(t) {
      const v = env(t, at, out, .3, .3); vis(e, v); if (!v) return;
      const k = outBack(p(t, at, at + .55), 1.2);
      e.style.transform = `translateY(${lerp(160, 0, k)}px) scale(${lerp(.88, 1, k)})`;
      bigEl.textContent = (big.prefix || "") + fmt(big.value * outCubic(p(t, at + .2, at + 1.4)), places(big.value)) + (big.suffix || "");
      bars.forEach((b, i) => { const g = outCubic(p(t, at + .3 + i * .08, at + .8 + i * .08)), h = (values[i] / max) * hMax * g;
        b.setAttribute("y", base - h); b.setAttribute("height", Math.max(0, h)); });
      ln.style.strokeDashoffset = 1 - outCubic(p(t, at + .9, at + 1.9));
      const d = outBack(p(t, at + 1.9, at + 2.2), 2); dot.style.opacity = clamp(d); tip.style.opacity = clamp(d);
      tip.style.transform = `scale(${lerp(.6, 1, d)})`;
    } };
  }

  const bigCard = (stage, c, i, y, gapY, strike) => {
    const e = el("div", "k-glass ba", `<div class="k-icon">${icon(c.icon)}</div><div class="tx"><b>${c.title}</b>${c.text ? `<span>${c.text}</span>` : ""}</div>${strike ? '<i class="strike"></i>' : ""}`, stage);
    e.style.setProperty("--c", C(c.color)); e.style.top = (y + i * gapY) + "px"; return e; };
  const showBig = (e, t, s, out, i) => {
    const v = env(t, s, out + i * .06, .3, .35); e.style.display = v ? "" : "none"; if (!v) return 0;
    const k = outBack(p(t, s, s + .5), 1.4), o = inCubic(p(t, out + i * .06, out + .35 + i * .06));
    e.style.opacity = clamp(p(t, s, s + .2)) * (1 - o);
    e.style.transform = `translateX(${lerp(i % 2 ? 160 : -160, 0, outCubic(p(t, s, s + .5)))}px) scale(${lerp(.85, 1, k) * (1 - o * .1)}) translateY(${Math.sin(t * 1.5 + i * 2) * 5 - o * 50}px)`;
    e.style.filter = o > 0 ? `blur(${o * 10}px)` : "none"; return 1; };

  /* big glass cards, each sliding in at its own time: items:[{ title, text, icon, color, at }] */
  function cards(stage, { items, out, y = 1090, gapY = 190 }) {
    const els = items.map((c, i) => bigCard(stage, c, i, y, gapY));
    return { render(t) { els.forEach((e, i) => showBig(e, t, items[i].at, out, i)); } };
  }

  /* before -> after: when the second card lands, the first dims and is crossed out */
  function beforeAfter(stage, { before, after, at, at2, out, y = 1090, gapY = 190 }) {
    const a = bigCard(stage, before, 0, y, gapY, true), b = bigCard(stage, after, 1, y, gapY), strike = a.querySelector(".strike");
    const tx = a.querySelector(".tx"), name = tx.querySelector("b"); let len = 0;
    return { render(t) {
      if (showBig(a, t, at, out, 0)) {
        if (!len) { const r = document.createRange(); r.selectNodeContents(name); len = Math.min(676, r.getBoundingClientRect().width / (a.getBoundingClientRect().width / a.offsetWidth) + 20);      // through the title, measured once it has its final size
          strike.style.left = tx.offsetLeft - 10 + "px"; strike.style.top = tx.offsetTop + name.offsetTop + name.offsetHeight / 2 + "px"; }
        const d = outCubic(p(t, at2 + .15, at2 + .6));
        strike.style.width = `${len * d}px`; a.style.opacity = String(Number(a.style.opacity) * (1 - .45 * d)); }
      showBig(b, t, at2, out, 1);
    } };
  }

  /* a picture, or the icon (or first letter) when there is none */
  const pic = (c, letter) => `<div class="k-pic">${letter || `<div class="k-icon">${icon(c.icon)}</div>`}${c.src ? `<img src="${c.src}" alt="" style="object-position:${c.focus}">` : ""}</div>`;

  /* things for sale: items:[{ title, text, price, button, src, focus, icon, color, at }]. Rows with the picture on the left, or (tall) upright cards side by side */
  function products(stage, { items, out, tall, y = 0, gapY = 256, gapX = 560 }) {
    const els = items.map((c, i) => {
      const price = c.price ? `<div class="pr">${c.price}</div>` : "", button = c.button ? `<div class="k-btn">${c.button}</div>` : "", text = c.text ? `<p>${c.text}</p>` : "";
      const e = el("div", `k-glass k-product ${tall ? "tall" : "row"}${c.src ? " photo" : ""}`, pic(c) + (tall
        ? `<div class="tx"><b>${c.title}</b>${text}${price || button ? `<div class="foot">${price || "<span></span>"}${button}</div>` : ""}</div>`
        : `<div class="tx"><b>${c.title}</b>${text}${price}</div>${button}`), stage);
      e.style.setProperty("--c", C(c.color)); e.style.top = (tall ? y : y + i * gapY) + "px";
      if (tall) e.style.left = (540 + (i - (items.length - 1) / 2) * gapX - 260) + "px";
      return e; });
    return { render(t) { els.forEach((e, i) => {
      if (!showBig(e, t, items[i].at, out, i) || !tall) return;
      const k = outBack(p(t, items[i].at, items[i].at + .6), 1.2), o = inCubic(p(t, out + i * .06, out + .35 + i * .06));
      e.style.transform = `translateY(${lerp(260, 0, k) + Math.sin(t * 1.4 + i) * 5 - o * 120}px) rotate(${lerp(i % 2 ? 7 : -7, 0, k)}deg) scale(${lerp(.82, 1, k)})`;
    }); } };
  }

  /* a person: { title, text, src, focus, color }, with up to three facts: [{ value, label, at }] */
  function profile(stage, { person, facts, at, out, y = 0 }) {
    const e = el("div", "k-glass k-profile", `<div class="who">${pic(person, person.title.slice(0, 1).toUpperCase())}<div class="tx"><b>${person.title}</b>${person.text ? `<p>${person.text}</p>` : ""}</div></div>` +
      (facts.length ? `<div class="facts">${facts.map((f) => `<div><b>${f.value}</b><span>${f.label}</span></div>`).join("")}</div>` : ""), stage);
    e.style.setProperty("--c", C(person.color)); e.style.top = y + "px";
    const cells = [...e.querySelectorAll(".facts div")];
    return { render(t) { if (!showBig(e, t, at, out, 0)) return;
      cells.forEach((c, i) => { const a = Math.max(facts[i].at, at + .25 + i * .12), k = outCubic(p(t, a, a + .4)); c.style.opacity = k; c.style.transform = `translateY(${lerp(24, 0, k)}px)`; }); } };
  }

  /* a list that gets ticked, each line at its own time: items:[{ title, at }] */
  function checklist(stage, { head, items, color, at, out, y = 0 }) {
    const e = el("div", "k-glass k-check", (head ? `<b class="hd">${head}</b>` : "") + `<div>${items.map((i) => `<div class="it"><span class="box"><i>${icon("check")}</i></span><b>${i.title}</b></div>`).join("")}</div>`, stage);
    e.style.setProperty("--c", C(color)); e.style.top = y + "px";
    const rows = [...e.querySelectorAll(".it")].map((r) => [r.querySelector("i"), r.querySelector("b")]);
    return { render(t) { if (!showBig(e, t, at, out, 0)) return;
      rows.forEach(([tick, b], i) => { const a = Math.max(items[i].at, at + .4 + i * .1), k = outBack(p(t, a, a + .35), 2.4);
        tick.style.transform = `scale(${Math.max(0, k)})`; tick.style.opacity = clamp(k * 2); b.style.opacity = lerp(.55, 1, p(t, a, a + .2)); }); } };
  }

  window.Kit = { cards, products, profile, checklist, beforeAfter, fan, stat, flow, pills, ranked, timeline, title, sweep, scene, steps, stages, gauge, chart, icon,
                 helpers: { clamp, lerp, p, outCubic, outBack, inCubic, env } };
})();
