/* Murmur scene: a daybreak sky, and a flock of starlings that writes the live number.
   One global: Scene. No libraries. Everything pauses when hidden or off screen. */
window.Scene = (() => {
"use strict";
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const COL = ["#14212B", "#086B3D", "#B62A17"];           // ink, long, short
const FONT = '"Bricolage Grotesque",system-ui,sans-serif';
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const rnd = Math.random;

/* one starling added to the current path: nose forward, two swept wings, a tail. k = how open the wings are */
function put(g, x, y, c, s, z, k) {
  const zk = z * k, a = z * .45, n = z * .14, m = z * .09, t = z * .95, q = z * .24;
  g.moveTo(x + z * c, y + z * s);
  g.quadraticCurveTo(x + q * s, y - q * c, x - a * c + zk * s, y - a * s - zk * c);
  g.lineTo(x - n * c + m * s, y - n * s - m * c);
  g.lineTo(x - t * c, y - t * s);
  g.lineTo(x - n * c - m * s, y - n * s + m * c);
  g.lineTo(x - a * c - zk * s, y - a * s + zk * c);
  g.quadraticCurveTo(x - q * s, y + q * c, x + z * c, y + z * s);
}
function bird(g, x, y, a, z, f) { g.beginPath(); put(g, x, y, Math.cos(a), Math.sin(a), z, Math.sin(f) * .55 + .45); g.fill(); }

/* ---------- the sky behind every page: dawn, day, gold, dusk ----------
   Only opacity and transform change while you scroll, so it stays on the compositor.
   Every colour is light enough for ink text at every stage; stars only come out at the end. */
let skyEl, day, haze, gold, dusk, stars, sun, amber, tick = false, hour = 0, stage = "";
const HOUR = { feed: 0, community: 0, callouts: .14, traders: .2, trader: .1, tails: .64, coin: .34, thread: .1, vs: .1, today: .64 };      // pages start at their own time of day
const ramp = (p, a, b) => clamp((p - a) / (b - a));
function paintSky() {
  tick = false; if (!skyEl) return;
  const room = Math.max(0, document.documentElement.scrollHeight - innerHeight), h0 = HOUR[document.body.dataset.v] || 0, p = clamp(h0 + (1 - h0) * clamp(scrollY / Math.min(7600, Math.max(900, room * .96))));
  if (p !== hour || !stage) {
    hour = p; const d = ramp(p, .04, .26), z0 = ramp(p, .34, .47), g = ramp(p, .46, .62), k = ramp(p, .68, .94);
    day.style.opacity = d.toFixed(3); haze.style.opacity = z0.toFixed(3); gold.style.opacity = g.toFixed(3); dusk.style.opacity = k.toFixed(3); stars.style.opacity = ramp(p, .84, 1).toFixed(3); amber.style.opacity = ramp(p, .34, .62).toFixed(3);
    const W = innerWidth, H = innerHeight, m = W < 820, a = Math.PI * p, x = W * (m ? .78 - .6 * p : .74 - .5 * p), y = H * (.94 - .84 * Math.sin(a) + .2 * p), z = 1 - .34 * Math.sin(a);
    sun.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${z.toFixed(3)})`;
    const n = p < .15 ? "dawn" : p < .5 ? "day" : p < .8 ? "gold" : "dusk"; if (n !== stage) { stage = n; document.documentElement.dataset.sky = n; }
  }
  const sc = scrollY > 6; if (sc !== paintSky.sc) document.documentElement.classList.toggle("scrolled", paintSky.sc = sc);
}
function initSky() {
  skyEl = document.createElement("div"); skyEl.id = "skyb"; skyEl.setAttribute("aria-hidden", "true");
  let n = 41; const R = () => (n = n * 16807 % 2147483647) / 2147483647, st = Array.from({ length: 64 }, () => `<circle cx="${(R() * 100).toFixed(2)}%" cy="${(R() * R() * 72).toFixed(2)}%" r="${(.7 + R() * R() * 1.5).toFixed(2)}"/>`).join("");
  skyEl.innerHTML = `<div class="s-day"></div><div class="s-haze"></div><div class="s-gold"></div><div class="s-dusk"></div><div class="s-star"><svg width="100%" height="100%" fill="#fff">${st}</svg></div><div class="s-sun"><i></i></div>`;
  document.body.prepend(skyEl); [day, haze, gold, dusk, stars, sun] = skyEl.children; amber = sun.firstChild;
  addEventListener("scroll", () => { if (!tick) { tick = true; requestAnimationFrame(paintSky); } }, { passive: true });
  addEventListener("resize", () => { stage = ""; paintSky(); }); paintSky();
}

/* ---------- birds on a line: each one is a real trade or trader ----------
   A point is { x: 0..1 or null, v: -1..1 (height over the line), z: size in px, c: 0 ink, 1 green, 2 red, t: label, s: short name, go: what a tap does }.
   Points keep an id, so when the numbers change the same bird flies to its new place. */
const lines = new Set(); let lraf = 0, ln = 0;
const lio = "IntersectionObserver" in window ? new IntersectionObserver(es => { for (const e of es) { const L = e.target._l; if (!L) continue; L.on = e.isIntersecting; if (L.on) lwake(); } }, { rootMargin: "80px" }) : null;
const sizeZ = (v, hi) => clamp(Math.log10(Math.max(v, 1e3) / 1e3) / 4.3) * hi;
function line(c, pts, o = {}) {
  for (const k of lines) if (!k.isConnected) { lio && lio.unobserve(k); lines.delete(k); }      // with reduced motion the loop never runs, so clear old pages here
  let L = c._l; if (!L) { L = c._l = { c, g: c.getContext("2d"), B: new Map(), on: true, w: 0, h: 0, tip: null, hot: null }; lines.add(c); lio && lio.observe(c);
    const hit = e => { const q = c.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top; let b = null, d = 24 * 24; for (const k of L.B.values()) { const n = (k.x - x) ** 2 + (k.y - y) ** 2; if (!k.out && n < d) { d = n; b = k; } } return b; };
    const show = b => { if (b === L.hot) return; L.hot = b; c.style.cursor = b && b.p.go ? "pointer" : ""; if (!b) { L.tip && (L.tip.hidden = true); return; } if (!L.tip || !L.tip.isConnected) { L.tip = document.createElement("span"); L.tip.className = "tip"; L.tip.setAttribute("aria-hidden", "true"); c.parentNode.append(L.tip); } L.tip.textContent = b.p.t; L.tip.hidden = false; const w = L.tip.offsetWidth, f = c.offsetLeft; L.tip.style.left = clamp(f + b.x - w / 2, 2, Math.max(2, f + L.w - w - 2)) + "px"; L.tip.style.top = c.offsetTop + Math.max(0, b.y - b.z - 34) + "px"; if (calm) ldraw(L, 0); };
    c.addEventListener("pointermove", e => show(hit(e))); c.addEventListener("pointerleave", () => show(null)); c.addEventListener("click", e => { const b = hit(e); if (b && b.p.go) { e.preventDefault(); e.stopPropagation(); b.p.go(); } });
  }
  L.o = o; L.pts = pts; const ids = new Set(pts.map(p => p.id)); lsize(L);
  for (const [k, b] of L.B) if (!ids.has(k)) b.out = 1;
  pts.forEach((p, i) => { let b = L.B.get(p.id); if (!b) { b = { f: rnd() * 6, ph: rnd() * 6.28, x: calm ? 0 : -14 - rnd() * 30, y: L.h / 2 + (rnd() - .5) * L.h * .7, d: i * .018 }; L.B.set(p.id, b); } b.out = 0; b.p = p; }); lplace(L);
  if (calm) { for (const [k, b] of L.B) { if (b.out) L.B.delete(k); else { b.x = b.tx; b.y = b.ty; } } ldraw(L, 0); } else lwake();
}
function lsize(L) { const c = L.c, k = DPR(), w = c.clientWidth, h = c.clientHeight; if (w === L.w && h === L.h) return; L.w = w; L.h = h; c.width = Math.round(w * k); c.height = Math.round(h * k); L.g.setTransform(k, 0, 0, k, 0, 0); }
function lplace(L) { const { w, h, o, pts } = L, lab = o.names, top = lab ? 16 : 4, n = pts.length, one = o.fit && (!n || pts.every(p => p.v > 0) ? 1 : pts.every(p => p.v < 0) ? -1 : 0), mid = L.mid = one > 0 ? h - (lab ? 20 : 6) : one < 0 ? (lab ? 20 : 6) : h / 2, gap = Math.min(o.gap || 40, (w - 24) / Math.max(1, n)); L.gap = gap; pts.forEach((p, i) => { const b = L.B.get(p.id); b.z = Math.min(p.z, Math.max(4, gap * (lab ? (w < 520 ? .3 : .46) : .62))); b.tx = p.x == null ? 12 + (i + .5) * gap : 12 + p.x * (w - 24); const room = (p.v > 0 ? mid : h - mid) - top - b.z * .6, lift = Math.min(room, Math.max(b.z * .8 + 3, Math.abs(p.v) * room)); b.ty = mid - Math.sign(p.v) * lift; }); }
function ldraw(L, t) {
  const { g, w, h, B, o, mid } = L; g.clearRect(0, 0, w, h); g.fillStyle = "rgba(20,33,43,.26)"; g.fillRect(0, Math.round(mid), w, 1);
  for (let col = 0; col < 3; col++) { g.fillStyle = COL[col]; g.beginPath(); for (const b of B.values()) { if (b.p.c !== col) continue; const mv = b.sp > .6, a = mv ? b.hd : (col === 2 ? .2 : -.2) + Math.sin(t * .8 + b.ph) * .1, z = b.z * (L.hot === b ? 1.3 : 1); put(g, b.x, b.y + (calm ? 0 : Math.sin(t * 1.5 + b.ph) * 1.4), Math.cos(a), Math.sin(a), z, calm ? .85 : mv ? Math.sin(b.f) * .5 + .5 : .62 + Math.sin(b.f) * .34); } g.fill(); }
  if (o.names) { g.fillStyle = COL[0]; g.font = '600 12px "Figtree",system-ui,sans-serif'; g.textAlign = "center"; let end = -99; for (const p of L.pts) { const b = B.get(p.id); if (!b || b.out) continue; const tw = g.measureText(p.s).width, x = clamp(b.tx, tw / 2 + 1, w - tw / 2 - 1); if (x - tw / 2 < end + 5 || Math.abs(b.x - b.tx) > 30) continue; end = x + tw / 2; g.fillText(p.s, x, p.v > 0 ? mid + 15 : mid - 7); } }
}
function lwake() { if (!lraf && !calm && !document.hidden) lraf = requestAnimationFrame(lloop); }
function lloop(t) {
  lraf = 0; let any = 0; for (const c of lines) { if (!c.isConnected) { lio && lio.unobserve(c); lines.delete(c); } else if (c._l.on) any = 1; } if (!any || document.hidden) return; lraf = requestAnimationFrame(lloop); if (++ln & 1) return;
  for (const c of lines) { const L = c._l; if (!L.on) continue; if (c.clientWidth !== L.w) { lsize(L); lplace(L); }
    for (const [k, b] of L.B) { if (b.out) { b.tx = L.w + 40; b.ty = 0; if (b.x > L.w + 20) { L.B.delete(k); continue; } } if (b.d > 0) { b.d -= .033; continue; } const dx = b.tx - b.x, dy = b.ty - b.y, q = Math.hypot(dx, dy), v = Math.min(q * .12, 15); b.sp = v; if (q > .1) { b.x += dx / q * v; b.y += dy / q * v; if (v > .6) b.hd = Math.atan2(dy, dx); } b.f += v > .6 ? .8 : .16; }
    ldraw(L, t / 1000); }
}
document.addEventListener("visibilitychange", lwake);
/* a trader's open trades, biggest first: longs over the line, shorts under it */
const trail = (c, ps, o = {}) => { const hi = o.big || 13, l = [...ps].sort((a, b) => b.val - a.val); line(c, l.map(p => ({ id: p.id, v: p.side * (.34 + .5 * clamp(Math.log10(Math.max(1, p.lev)) / 1.6)), z: 4 + sizeZ(p.val, hi), c: p.side > 0 ? 1 : 2, t: p.t, s: p.s, go: p.go })), o); };

/* ---------- the flock in the hero: it wheels like a murmuration, then settles into the live figure ---------- */
const flock = (() => {
  let c, g, w = 0, h = 0, B = [], raf = 0, vis = true, io, ro, last = 0, now = 0, tau = 0, ptr = null, hero = null;
  let text = null, key = "", ratio = .5, T = [], z0 = 4.5, box = null, wheel = 0, born = 0, idle = 0, show = 0, rz = 0, fontOk = false, nT = 0;
  const size = () => { const r = c.getBoundingClientRect(), k = DPR(); w = r.width; h = r.height; c.width = Math.round(w * k); c.height = Math.round(h * k); g.setTransform(k, 0, 0, k, 0, 0); };
  const area = () => { const e = document.getElementById("hb"), r = c.getBoundingClientRect(), q = e && e.getBoundingClientRect(); box = q && q.width > 40 ? { x: q.left - r.left, y: q.top - r.top, w: q.width, h: q.height } : { x: w * .45, y: h * .12, w: w * .5, h: h * .5 }; };
  /* where the murmuration's head is at time t */
  const lead = t => { const b = box, m = w < 820; return [b.x + b.w * (.5 + .46 * Math.sin(t * .9 + .7 * Math.sin(t * .37))), b.y + b.h * (.5 + (m ? .4 : .48) * Math.sin(t * 1.43 + 1.1) * Math.cos(t * .29))]; };

  const orbit = t => { const b = box; return [b.x + b.w * (.55 + .42 * Math.cos(t * .8)), b.y + b.h * (.5 + .4 * Math.sin(t * .8 + .5 * Math.sin(t * .3)))]; };
  /* turn the text into roost points: draw it, then sample the ink on a jittered honeycomb */
  function build() {
    area(); T = []; if (!text) return;
    const W = Math.ceil(box.w), H = Math.ceil(box.h), o = document.createElement("canvas"); o.width = W; o.height = H; const x = o.getContext("2d", { willReadFrequently: true }), m = w < 820;
    const fit = (s, wt, str) => { x.font = `${wt} ${s}px ${FONT}`; const q = x.measureText(str).width; return q > W - 4 ? s * (W - 4) / q : s; };
    try { x.letterSpacing = "0px"; } catch {}
    const s1 = fit(Math.min(H * .6, m ? 150 : 300), 800, text[0]), s2 = text[1] ? fit(Math.min(H * .4, s1 * .7, m ? 84 : 150), 800, text[1]) : 0, gap = s1 * .12, tot = s1 * .72 + (s2 ? gap + s2 * .95 : 0), y0 = Math.max(0, (H - tot) / 2);
    x.fillStyle = "#000"; x.textBaseline = "alphabetic"; x.font = `800 ${s1}px ${FONT}`; x.fillText(text[0], 0, y0 + s1 * .72); if (s2) { x.font = `800 ${s2}px ${FONT}`; x.fillText(text[1], s1 * .02, y0 + s1 * .72 + gap + s2 * .74); }
    const d = x.getImageData(0, 0, W, H).data, on = (px, py) => px >= 0 && py >= 0 && px < W && py < H && d[((py | 0) * W + (px | 0)) * 4 + 3] > 120;
    let ink = 0; for (let yy = 0; yy < H; yy += 2) for (let xx = 0; xx < W; xx += 2) if (d[(yy * W + xx) * 4 + 3] > 120) ink += 4;
    const cap = Math.round(B.length * .94), st = Math.max(m ? 4.1 : 5.2, Math.sqrt(ink / (cap * .866))); z0 = st * .78;
    let row = 0; for (let yy = st * .5; yy < H; yy += st * .866, row++) for (let xx = (row & 1 ? st * .5 : 0) + st * .3; xx < W; xx += st) { const jx = xx + (rnd() - .5) * st * .34, jy = yy + (rnd() - .5) * st * .34; if (on(jx, jy)) T.push([box.x + jx, box.y + jy, jx + (rnd() - .5) * st * 1.5]); }
    while (T.length > cap) T.splice((rnd() * T.length) | 0, 1);
    T.sort((a, b) => a[2] - b[2]);
  }
  const paintCols = () => { const nG = Math.round(clamp(ratio) * nT); for (let i = 0; i < B.length; i++) B[i].col = i < nT ? (i < nG ? 1 : 2) : 0; };
  /* hand every bird its roost. fly = break up and wheel once before writing; otherwise shuffle straight across */
  function assign(fly) {
    nT = T.length; const N = B.length, first = !born; born = 1;
    if (fly && !calm) { show = fly === 2 ? now : 0; wheel = now + (fly === 2 ? 2.9 : first ? 1.5 : 1.15); } idle = now;
    for (let i = 0; i < N; i++) { const b = B[i]; if (i < nT) { b.has = 1; b.tx = T[i][0]; b.ty = T[i][1]; b.arr = fly && !calm ? wheel + (i / nT) * .85 + rnd() * .12 : now + rnd() * .25; if (fly) b.st = 0; } else b.has = 0; }
    paintCols(); if (calm) still();
  }
  function still() { for (const b of B) { if (b.has) { b.x = b.tx; b.y = b.ty; } else { const [lx, ly] = lead(3 - b.lag * 1.6); b.x = lx + Math.cos(b.p) * b.r * 60; b.y = ly + Math.sin(b.p) * b.r * 34; } b.hd = -.2 + Math.sin(b.p) * .25; b.vx = b.vy = 0; } draw(); }
  function say(lines, r) {
    if (r != null && isFinite(r)) ratio = r; if (!c) return; const k = lines.join("\n"); if (k === key) { paintCols(); if (calm) draw(); return; }
    const fly = !text || text[0] !== lines[0]; key = k; text = lines;
    const go = () => { if (!c || key !== k) return; build(); assign(fly); };
    if (fontOk || !document.fonts) go(); else Promise.race([Promise.all([document.fonts.load(`800 80px ${FONT}`), document.fonts.load(`700 40px ${FONT}`)]), new Promise(r => setTimeout(r, 1800))]).then(() => { fontOk = true; go(); }, go);
  }
  function start(cv) {
    stop(); c = cv; g = c.getContext("2d"); hero = c.parentNode; size(); area(); key = ""; text = null; T = []; nT = 0; born = 0; wheel = 0; now = 0; tau = rnd() * 30;
    const N = w < 820 ? 780 : w < 1100 ? 1150 : 1650;
    B = Array.from({ length: N }, (_, i) => ({ lag: i / N, p: rnd() * 6.28, r: Math.sqrt(rnd()), s: .82 + rnd() * .42, f: rnd() * 6.28, x: w + 30 + rnd() * w * .5, y: box.y + box.h * rnd(), vx: -3 - rnd() * 2, vy: rnd() - .5, hd: 0, st: 0, has: 0, tx: 0, ty: 0, arr: 0, col: 0 }));
    hero.addEventListener("pointermove", move); hero.addEventListener("pointerleave", leave); hero.addEventListener("pointerdown", down); hero.addEventListener("pointerup", up); hero.addEventListener("pointercancel", leave);
    vis = true; io = new IntersectionObserver(e => { vis = e[0].isIntersecting; if (vis && !raf && !calm) { last = 0; raf = requestAnimationFrame(loop); } }); io.observe(c);
    if (window.ResizeObserver) { ro = new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(() => { if (!c) return; const ow = w, oh = h; size(); if (Math.abs(ow - w) > 1 || Math.abs(oh - h) > 1 || !box) { build(); assign(false); } if (calm) draw(); }, 140); }); ro.observe(c); }
    document.addEventListener("visibilitychange", wake);
    if (calm) still(); else { last = 0; raf = requestAnimationFrame(loop); }
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0; io && io.disconnect(); ro && ro.disconnect(); clearTimeout(rz); document.removeEventListener("visibilitychange", wake);
    if (hero) { hero.removeEventListener("pointermove", move); hero.removeEventListener("pointerleave", leave); hero.removeEventListener("pointerdown", down); hero.removeEventListener("pointerup", up); hero.removeEventListener("pointercancel", leave); }
    c = hero = null; ptr = null;
  }
  const wake = () => { if (!document.hidden && c && vis && !raf && !calm) { last = 0; raf = requestAnimationFrame(loop); } };
  const pos = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const move = e => { if (c) { ptr = pos(e); idle = now; } }, leave = () => { ptr = null; }, up = e => { if (e.pointerType !== "mouse") ptr = null; };
  function down(e) {           // a tap startles the flock: it bursts away from the finger, then finds its place again
    if (!c || calm || e.target.closest("a,button,input,select,textarea")) return; idle = now; const p = pos(e), R = w < 820 ? 170 : 250;
    for (const b of B) { const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 1; if (d > R) continue; const f = 1 - d / R, a = Math.atan2(dy, dx) + (rnd() - .5) * .9; b.vx += Math.cos(a) * f * 15; b.vy += Math.sin(a) * f * 15 - f * 3; b.st = Math.max(b.st, .7 + f * .9); }
  }
  /* live trade came in: a few birds of that colour peel off, up for a long, down for a short, then rejoin */
  function burst(side) {
    if (!c || calm || !nT || now < wheel + 1) return; const want = side > 0 ? 1 : 2, pool = []; for (let i = 0; i < nT; i++) if (B[i].col === want) pool.push(i); if (!pool.length) return;
    const from = pool[(rnd() * pool.length) | 0], n = w < 820 ? 10 : 18;
    for (let i = from; i < Math.min(nT, from + n * 3); i += 3) { const b = B[i]; if (b.col !== want) continue; idle = Math.max(idle, now - 9); b.st = 1.5 + rnd() * .4; b.vy -= side * (5 + rnd() * 4); b.vx += 2 + rnd() * 3; }
  }
  function step(dt) {
    const k = dt * 60, wheeling = now < wheel || !nT; now += dt; tau += dt * (now < wheel ? 2.3 : nT ? .55 : 1.25);
    if (nT && T.length && now - idle > 15 && now > wheel + 3) assign(2);      // left alone for a while: the flock lifts off, wheels, and writes the same coin again
    const mur = show && now < wheel, m8 = w < 820, yTop = box.y - 4, yBot = box.y + box.h + 8, R = m8 ? 64 : 92, R2 = R * R, damp = Math.pow(.86, k), fdamp = Math.pow(.955, k);
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; let sp;
      if (ptr) { const dx = b.x - ptr.x, dy = b.y - ptr.y, d2 = dx * dx + dy * dy; if (d2 < R2) { const d = Math.sqrt(d2) || 1, f = 1 - d / R; b.vx += dx / d * f * 2.6 * k; b.vy += dy / d * f * 2.6 * k; if (f * 1.25 > b.st) b.st = f * 1.25; } }
      if (b.st > 0) b.st = Math.max(0, b.st - dt * 1.05);
      if (b.has && now >= b.arr) {      // roosting: a soft spring home, loosened while startled
        const grip = 1 - .93 * Math.min(1, b.st), dx = b.tx - b.x, dy = b.ty - b.y;
        b.vx = (b.vx + dx * .05 * grip * k) * (b.st > .05 ? fdamp : damp); b.vy = (b.vy + dy * .05 * grip * k) * (b.st > .05 ? fdamp : damp);
        if (b.st > .05) { b.vx += Math.cos(b.p + now * 2) * .05 * k; b.vy += Math.sin(b.p * 1.7 + now * 2.3) * .05 * k; }
        sp = Math.hypot(b.vx, b.vy); if (sp > 15) { b.vx *= 15 / sp; b.vy *= 15 / sp; sp = 15; }
      } else {                           // on the wing: trail the leader, in a ribbon that breathes
        if (mur) {                         // one body: a sheet of birds folds over itself, and a dark wave runs through it
          const u = b.lag * 6.283, t = now - show, cx = box.x + box.w * (.5 + (m8 ? .1 : .15) * Math.sin(t * 1.25)), cy = box.y + box.h * (.5 + .07 * Math.sin(t * 2.1)), sp2 = (b.r * .85 + .15), a = u + t * .9, fold = Math.sin(u * 2 + t * 2.4), rx = box.w * .37 * sp2, ry = box.h * .46 * sp2, tx = cx + Math.cos(a) * rx * (.72 + .28 * fold), ty = cy + (Math.sin(a) * .55 + Math.sin(a * 2 + t * 1.7) * .45) * ry;
          b.vx = (b.vx + (tx - b.x) * .03 * k) * Math.pow(.88, k); b.vy = (b.vy + (ty - b.y) * .03 * k) * Math.pow(.88, k); sp = Math.hypot(b.vx, b.vy); if (sp > 13) { b.vx *= 13 / sp; b.vy *= 13 / sp; sp = 13; } b.x += b.vx * k; b.y += b.vy * k; let da = Math.atan2(b.vy, b.vx) - b.hd; da -= Math.round(da / 6.2832) * 6.2832; b.hd += da * Math.min(1, .2 * k); b.f += .42 * k; b.wv = .5 + .5 * Math.sin(u * 2 - t * 6); continue;
        }
        const t = tau - b.lag * (wheeling ? 1.7 : 2.4), L = b.has || !nT ? lead(t) : orbit(t), wd = (16 + 58 * (.5 + .5 * Math.sin(t * 1.5 - b.lag * 5))) * (w < 820 ? .6 : 1), tx = L[0] + Math.cos(b.p + t * 1.1) * b.r * wd, ty = clamp(L[1] + Math.sin(b.p * 1.3 + t * 1.4) * b.r * wd * .62, yTop, yBot);
        b.vx = (b.vx + (tx - b.x) * .011 * k) * fdamp; b.vy = (b.vy + (ty - b.y) * .011 * k) * fdamp;
        sp = Math.hypot(b.vx, b.vy); const mx = wheeling ? 11 : 6.5; if (sp > mx) { b.vx *= mx / sp; b.vy *= mx / sp; sp = mx; }
      }
      b.x += b.vx * k; b.y += b.vy * k;
      const want = sp > .45 ? Math.atan2(b.vy, b.vx) : -.16 + Math.sin(now * .8 + b.p) * .16; let da = want - b.hd; da -= Math.round(da / 6.2832) * 6.2832; b.hd += da * Math.min(1, (sp > .45 ? .22 : .06) * k);
      b.f += (sp > .45 ? .3 + b.s * .08 : .1 + b.s * .04) * k;
    }
  }
  function draw() {
    g.clearRect(0, 0, w, h); const t = now, mur = show && now < wheel;
    for (let col = 0; col < 3; col++) {
      g.fillStyle = COL[col]; g.globalAlpha = col ? 1 : nT && !mur ? (w < 820 ? .16 : .3) : .88; g.beginPath(); let any = 0;
      for (let i = 0; i < B.length; i++) { const b = B[i]; if (b.col !== col) continue; any = 1;
        const still = b.has && t >= b.arr && b.st < .05 && Math.abs(b.vx) + Math.abs(b.vy) < .5, z = (mur ? z0 * (.78 + .62 * (b.wv || 0)) : b.has ? z0 : !nT ? (w < 820 ? 3.6 : 4.6) : w < 820 ? 3 : 3.8) * b.s;
        const ox = still ? Math.sin(t * 1.3 + b.p) * .5 : 0, oy = still ? Math.sin(t * 1.5 - b.tx * .014) * 1.1 : 0, kk = still ? .42 + Math.sin(b.f) * .24 : .45 + Math.sin(b.f) * .55;
        put(g, b.x + ox, b.y + oy, Math.cos(b.hd), Math.sin(b.hd), z, kk); }
      if (any) g.fill();
    } g.globalAlpha = 1;
  }
  function loop(t) { raf = 0; if (!c || !c.isConnected || !vis || document.hidden) return; raf = requestAnimationFrame(loop); const dt = last ? Math.min(.034, (t - last) / 1000) : .016; last = t; step(dt); draw(); frames++; }
  let frames = 0;
  return { start, stop, say, burst, split: r => { if (isFinite(r)) { ratio = r; if (c) { paintCols(); if (calm) draw(); } } }, again: () => { if (c && nT) idle = now - 16; }, stats: () => ({ birds: B.length, roosts: nT, frames, z0 }) };
})();

/* ---------- birds that carry news: a tail flies from the trader to your Tails badge, a close rises green or falls red ---------- */
let lastTap = null;
document.addEventListener("pointerdown", e => { lastTap = { x: e.clientX, y: e.clientY }; }, true);
function sky2d(ms, draw, done) {      // one short full-screen canvas, never two at once
  const old = document.getElementById("fly"); if (old) old.remove(); const c = document.createElement("canvas"); c.id = "fly"; document.body.append(c);
  const k = DPR(), W = innerWidth, H = innerHeight, g = c.getContext("2d"); c.width = W * k; c.height = H * k; g.scale(k, k); const t0 = performance.now();
  requestAnimationFrame(function f(t) { if (!c.isConnected) return; const p = Math.max(0, t - t0) / ms; if (p >= 1) { c.remove(); done && done(); return; } g.clearRect(0, 0, W, H); draw(g, p, W, H); requestAnimationFrame(f); });
}
const seen = e => { const r = e.getBoundingClientRect(); return r.width > 8 && r.top > 40 && r.bottom < innerHeight && r.right > 0 && r.left < innerWidth ? r : null; };
const badgeAt = () => [...document.querySelectorAll('.tabs a[href="#/tails"],.rail a[href="#/tails"]')].find(e => e.offsetParent);
function takeoff(side, from) {          // from = the avatar being tailed; with none, they leave from the button you pressed
  if (calm) return; const to = badgeAt(), fr = from && (from instanceof Element ? [from] : [...document.querySelectorAll(from)]).map(seen).find(Boolean), W = innerWidth, H = innerHeight, a = fr ? { x: fr.left + fr.width / 2, y: fr.top + fr.height / 2, r: fr.width / 2 } : { ...(lastTap || { x: W / 2, y: H / 2 }), r: 14 };
  if (!to) return; const q = to.getBoundingClientRect(), ex = q.left + q.width / 2, ey = q.top + q.height / 2, up = ey < a.y, n = fr ? 26 : 20;
  const M = Array.from({ length: n }, (_, i) => { const an = i / n * 6.283 + rnd(); return { d: i / n * .26 + rnd() * .04, sx: a.x + Math.cos(an) * a.r, sy: a.y + Math.sin(an) * a.r, cx: a.x + (ex - a.x) * (.25 + rnd() * .3) + (rnd() - .5) * 190, cy: (up ? Math.max(a.y, ey) + 30 + rnd() * 90 : Math.min(a.y, ey) - 60 - rnd() * 130), f: rnd() * 6, z: 9 + rnd() * 5 }; });
  sky2d(1500, (g, p) => { g.fillStyle = COL[side > 0 ? 1 : 2]; g.beginPath(); for (const m of M) { const u = clamp((p - m.d) / .68); if (u <= 0 || u >= 1) continue; const e = u * u * (3 - 2 * u), v = 1 - e, x = v * v * m.sx + 2 * v * e * m.cx + e * e * ex, y = v * v * m.sy + 2 * v * e * m.cy + e * e * ey, dx = 2 * v * (m.cx - m.sx) + 2 * e * (ex - m.cx), dy = 2 * v * (m.cy - m.sy) + 2 * e * (ey - m.cy), d = Math.hypot(dx, dy) || 1; m.f += .45; put(g, x, y, dx / d, dy / d, m.z * (1 - e * .4), Math.sin(m.f) * .55 + .45); } g.fill(); }, () => { const b = badgeAt(); if (b) { b.classList.add("ping"); setTimeout(() => b.classList.remove("ping"), 800); } });
}
function landed(won, r) {                // same birds, same size, same time, win or lose
  if (calm) return; const W = innerWidth, H = innerHeight, x0 = r ? r.left + r.width * .5 : W / 2, y0 = r ? clamp(r.top + r.height / 2, 60, H - 60) : H / 2, w = Math.min(r ? r.width : 300, 560), s = won ? -1 : 1;
  const B = Array.from({ length: 18 }, (_, i) => ({ x: x0 + (i / 17 - .5) * w, y: y0 + (rnd() - .5) * 24, d: rnd() * .22, v: 90 + rnd() * 70, k: (rnd() - .5) * 60, z: 6 + rnd() * 4, f: rnd() * 6 }));
  sky2d(900, (g, p) => { g.fillStyle = COL[won ? 1 : 2]; g.globalAlpha = Math.min(.8, (1 - p) * 1.6); g.beginPath(); for (const b of B) { const u = clamp((p - b.d) / .78); if (!u) continue; const e = u * (1.35 - .35 * u); b.f += .4; const a = Math.atan2(s * b.v, b.k + 60); put(g, b.x + b.k * e + 40 * e, b.y + s * b.v * e, Math.cos(a), Math.sin(a), b.z, Math.sin(b.f) * .55 + .45); } g.fill(); g.globalAlpha = 1; });
}

function boot() { initSky(); const m = document.getElementById("main"); if (m && window.MutationObserver) new MutationObserver(() => requestAnimationFrame(paintSky)).observe(m, { childList: true }); }
if (document.body) boot(); else document.addEventListener("DOMContentLoaded", boot);
return { flock, takeoff, landed, bird, line, trail, COL };
})();
