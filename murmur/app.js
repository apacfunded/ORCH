/* Murmur: social perps. Live data from Hyperliquid's public API; posts from murmur-social-api. */
(() => {
"use strict";
const CFG = { ticker: "MURMUR", ca: "", x: "", site: "https://httpss.lol/murmur/", api: "https://murmur-social-api.vercel.app/api/" };
const HL = "https://api.hyperliquid.xyz/info", WSS = "wss://api.hyperliquid.xyz/ws", FEE = .00045;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const db = { get(k, d) { try { const v = localStorage.getItem("murmur." + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem("murmur." + k, JSON.stringify(v)); } catch {} } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- formatting ---------- */
const dp = p => (p = Math.abs(p), p >= 1000 ? 1 : p >= 100 ? 2 : p >= 1 ? 3 : p >= .01 ? 5 : 7);
const px = p => isFinite(p) && p ? (+p).toLocaleString("en-US", { minimumFractionDigits: Math.min(2, dp(p)), maximumFractionDigits: dp(p) }) : "–";
const usd = (v, d = 2) => isFinite(v) ? (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–";
const big = v => { if (!isFinite(v)) return "–"; const a = Math.abs(v), s = v < 0 ? "-$" : "$"; return a >= 1e9 ? s + (a / 1e9).toFixed(2) + "B" : a >= 1e6 ? s + (a / 1e6).toFixed(2) + "M" : a >= 1e4 ? s + (a / 1e3).toFixed(0) + "K" : a >= 1e3 ? s + (a / 1e3).toFixed(1) + "K" : s + a.toFixed(a < 100 ? 2 : 0); };
const sgn = v => (v > 0 ? "+" : "") + big(v), pct = (v, d = 2) => isFinite(v) ? (v > 0 ? "+" : "") + v.toFixed(d) + "%" : "–";
const cls = v => v >= 0 ? "up" : "dn", cn = c => c.replace(/^k(?=[A-Z])/, ""), short = a => a.slice(0, 6) + "…" + a.slice(-4);
const ago = t => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 45 ? "just now" : s < 3600 ? Math.round(s / 60) + "m ago" : s < 86400 ? Math.floor(s / 3600) + "h ago" : Math.floor(s / 86400) + "d ago"; };
const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(a);

/* ---------- identity: every wallet gets a bird ---------- */
const ADJ = ["Amber","Ashen","Bold","Brisk","Cinder","Copper","Dusky","Early","Flint","Gilded","Hollow","Inky","Keen","Late","Lucky","Marsh","Misty","North","Pale","Quiet","Restless","Sable","Salt","Silver","Slate","Steady","Stray","Swift","Tawny","Umber","Wild","Winter"];
const BIRD = ["Avocet","Bittern","Bunting","Condor","Curlew","Dunlin","Egret","Falcon","Finch","Gannet","Grebe","Harrier","Heron","Hobby","Ibis","Jackdaw","Kestrel","Kite","Lapwing","Linnet","Magpie","Merlin","Osprey","Petrel","Plover","Raven","Redstart","Shrike","Skua","Swallow","Tern","Wren"];
const hx = (a, i) => parseInt(a.slice(2 + i * 2, 4 + i * 2), 16);
const nick = a => ADJ[hx(a, 3) % 32] + " " + BIRD[hx(a, 9) % 32];
const nameOf = a => S.names[a] || S.by[a]?.n || nick(a);
function av(a, s = "") {
  const h = hx(a, 1) * 360 / 256, d = hx(a, 5) % 3, f = hx(a, 7) % 2, h2 = (h + 150 + hx(a, 8) / 4) % 360;
  const crest = ["", '<path d="M30 17l2-9 5 8z"/>', '<path d="M27 18l-5-8 8 4 1-7 6 9z"/>'][d];
  return `<span class="av ${s}" aria-hidden="true"><svg viewBox="0 0 64 64"><rect width="64" height="64" fill="hsl(${h} 58% 82%)"/><g ${f ? 'transform="translate(64) scale(-1 1)"' : ""}><g fill="hsl(${h2} 52% 30%)"><path d="M6 64c-2-14 6-24 14-29 0-14 8-20 17-19 9 0 14 7 13 15 0 7-3 12-5 17-1 6 0 11 2 16z"/>${crest}</g><path d="M10 64c2-10 8-18 18-20-2 8-1 14 2 20z" fill="hsl(${h2} 55% 48%)"/><path d="M49 25l11 5-11 4z" fill="#ffb300"/><circle cx="41" cy="26" r="3" fill="#fff"/><circle cx="41.6" cy="26" r="1.5" fill="#11151a"/></g></svg></span>`;
}
const ci = c => { let h = 0; for (const ch of c) h = (h * 31 + ch.charCodeAt(0)) % 360; return `<span class="ci" style="background:hsl(${h} 60% 88%);color:hsl(${h} 60% 26%)" aria-hidden="true">${esc(cn(c)[0])}</span>`; };

/* ---------- state ---------- */
const S = { list: [], by: {}, names: db.get("names", {}), follow: new Set(db.get("follow", [])), fills: {}, st: {}, stAt: {}, mids: {}, mk: {}, posts: [], liked: new Set(db.get("liked", [])),
  tails: db.get("tails", []), auto: db.get("auto", {}), done: new Set(db.get("done", [])), cash: db.get("cash", 10000), tab: "all", win: 2, sort: 0, ws: false, me: null, X: null, real: null, sess: db.get("sess", null), seen: new Set(), boot: Date.now() };
if (S.sess && S.sess.exp < Date.now()) S.sess = null;

/* ---------- Hyperliquid ---------- */
let cool = 0;
async function info(body, tries = 3) {
  for (let i = 0; ; i++) {
    if (cool > Date.now()) await sleep(cool - Date.now());
    const r = await fetch(HL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (r && r.ok) return r.json();
    if (r && r.status === 429) cool = Date.now() + 5000;
    if (i >= tries - 1) throw new Error("Hyperliquid isn't answering. Try again in a moment.");
    await sleep(700 * (i + 1));
  }
}
let ws, back = 1000;
function socket() {
  ws = new WebSocket(WSS);
  ws.onopen = () => { back = 1000; S.ws = true; liveDot(); ws.send('{"method":"subscribe","subscription":{"type":"allMids"}}'); if (candle.sub) ws.send(JSON.stringify({ method: "subscribe", subscription: candle.sub })); };
  ws.onmessage = e => { let d; try { d = JSON.parse(e.data); } catch { return; } if (d.channel === "allMids") { const m = d.data.mids; for (const k in m) S.mids[k] = +m[k]; tick(); } else if (d.channel === "candle") candle.on && candle.on(d.data); };
  ws.onclose = () => { S.ws = false; liveDot(); setTimeout(socket, back); back = Math.min(back * 2, 15000); };
}
setInterval(() => ws?.readyState === 1 && ws.send('{"method":"ping"}'), 30000);
const candle = { sub: null, on: null };
function subCandle(sub, on) { if (candle.sub && ws?.readyState === 1) ws.send(JSON.stringify({ method: "unsubscribe", subscription: candle.sub })); candle.sub = sub; candle.on = on; if (sub && ws?.readyState === 1) ws.send(JSON.stringify({ method: "subscribe", subscription: sub })); }
async function loadMk() {
  const [m, c] = await info({ type: "metaAndAssetCtxs" });
  m.universe.forEach((u, i) => { if (u.isDelisted) return; const x = c[i], p = +(x.midPx || x.markPx); S.mk[u.name] = { c: u.name, lev: u.maxLeverage, szd: u.szDecimals, prev: +x.prevDayPx, vol: +x.dayNtlVlm, oi: x.openInterest * x.markPx, fund: +x.funding }; S.mids[u.name] ??= p; });
}
async function loadLeaders() {
  const c = db.get("lead", null);
  if (c && Date.now() - c.at < 15 * 6e4) S.list = c.list;
  else try { const r = await fetch(CFG.api + "leaders"); if (!r.ok) throw 0; const j = await r.json(); S.list = j.list; db.set("lead", { at: Date.now(), list: j.list }); } catch { if (c) S.list = c.list; }
  S.by = Object.fromEntries(S.list.map(t => [t.a, t]));
}
const parsePos = r => Object.fromEntries((r.assetPositions || []).map(x => x.position).filter(p => +p.szi).map(p => [p.coin, { coin: p.coin, szi: +p.szi, side: +p.szi > 0 ? 1 : -1, e: +p.entryPx, lev: p.leverage.value, cross: p.leverage.type === "cross", liq: +p.liquidationPx || 0, val: +p.positionValue, roe: +p.returnOnEquity * 100, pnl: +p.unrealizedPnl }]));
async function loadState(a) { const r = await info({ type: "clearinghouseState", user: a }); S.st[a] = { v: +r.marginSummary.accountValue, free: +r.withdrawable, pos: parsePos(r) }; S.stAt[a] = Date.now(); return S.st[a]; }
async function loadFills(a, since) {
  const had = S.fills[a] || []; const from = since ?? (had.length ? had[had.length - 1].time - 5000 : Date.now() - 36 * 36e5);
  const page = t => info({ type: "userFillsByTime", user: a, startTime: t, aggregateByTime: true });
  let r = await page(from), last = r;                              // oldest first, 2,000 a page
  for (let i = 0; i < 1 && last.length >= 2000; i++) { last = await page(last[last.length - 1].time); r = r.concat(last); }
  if (last.length >= 2000) r = r.concat(await page(Date.now() - 12 * 36e5));
  const m = new Map(had.map(f => [f.oid + ":" + f.time + ":" + f.px, f]));
  for (const f of r) if (/^[A-Za-z0-9]+$/.test(f.coin) && /Long|Short/.test(f.dir)) m.set(f.oid + ":" + f.time + ":" + f.px, f);
  S.fills[a] = [...m.values()].sort((x, y) => x.time - y.time).slice(-2500);
  evCache.delete(a);
}

/* fills -> trade events */
const evCache = new Map();
function events(a) {
  if (evCache.has(a)) return evCache.get(a);
  const out = [], open = {};
  for (const f of S.fills[a] || []) {
    const sz = +f.sz, p = +f.px, sp = +f.startPosition, flip = f.dir.includes(">"), opn = f.dir.startsWith("Open");
    const side = flip ? (f.dir.endsWith("Long") ? 1 : -1) : f.dir.includes("Long") ? 1 : -1;
    let g = open[f.coin];
    if (!g || g.dir !== f.dir || f.time - g.t2 > 9e5) {
      g = open[f.coin] = { k: `t:${a}:${f.coin}:${f.time}`, a, coin: f.coin, dir: f.dir, side, t: f.time, sz: 0, ntl: 0, pnl: 0, start: sp, kind: "" }; out.push(g);
      g.first = flip ? "flip" : opn ? (Math.abs(sp) < 1e-9 ? "open" : "add") : "cut";
    }
    g.t2 = f.time; g.sz += sz; g.ntl += sz * p; g.pnl += +f.closedPnl; g.end = sp + (f.side === "B" ? sz : -sz);
    g.kind = g.first === "cut" ? (Math.abs(g.end) < Math.max(1e-9, sz * 1e-6) ? "close" : "trim") : g.first;
  }
  for (const g of out) g.px = g.ntl / g.sz;
  evCache.set(a, out); return out;
}
const worth = e => { const v = S.st[e.a]?.v || S.by[e.a]?.v || 0; return e.ntl >= Math.min(25000, Math.max(300, v * .03)); };
const holding = e => { const s = S.st[e.a]; return !!s && s.pos[e.coin]?.side === e.side; };

/* which wallets we watch */
function pool() {
  const h = t => t.d[2][2] / t.v, act = S.list.filter(t => t.d[0][2] > 0);
  const named = act.filter(t => t.n && h(t) < 90).slice(0, 9), rest = act.filter(t => !named.includes(t) && h(t) < 45).slice(0, 18 - named.length);
  return [...named, ...rest].map(t => t.a);
}
let watch = [];
const must = () => [...new Set([...S.tails.filter(t => !t.closed && t.exit && t.a).map(t => t.a), ...Object.keys(S.auto).filter(a => S.auto[a].on)])];
function setWatch() { watch = [...new Set([...must(), ...[...S.follow].slice(0, 20), ...pool()])].slice(0, 30); }
async function pull(a) { await Promise.all([loadState(a), loadFills(a)]); }
async function bootFeed() {
  setWatch(); const q = [...watch]; let n = 0;
  await Promise.all([0, 1, 2].map(async () => { while (q.length) { await pull(q.shift()).catch(() => {}); if (++n % 3 === 0 || !q.length) { paintFeed(); paintSide(); if (view.name === "callouts") paintCallouts(); } } }));
  S.ready = true; paintFeed(); paintSide(); if (view.name === "callouts") paintCallouts(); poller();
}
async function poller() {
  let i = 0;
  for (;;) {
    const m = must(); await sleep(document.hidden && !m.length ? 15000 : 2500);
    if (!watch.length) setWatch();
    const a = m.length && i % 2 ? m[(i >> 1) % m.length] : watch[(m.length ? i >> 1 : i) % watch.length]; i++;
    if (!a) continue;
    const before = new Set(events(a).map(e => e.k));
    try { await pull(a); } catch { continue; }
    const fresh = events(a).filter(e => !before.has(e.k) && Date.now() - e.t2 < 6e5);
    if (fresh.length) { fresh.forEach(e => flock.burst(e.side)); if (view.name === "feed") newItems(); }
    exits(a); autos(a, events(a).filter(e => Date.now() - e.t2 < 9e4)); paintSide(true);
  }
}

/* ---------- social ---------- */
async function loadPosts() { try { const r = await fetch(CFG.api + "social"); if (!r.ok) return; const j = await r.json(), n = S.posts.length ? S.posts[0].id : 0; const old = new Set(S.posts.map(p => p.id)), had = S.loadedPosts; S.posts = j.posts; S.loadedPosts = true; if (had) for (const p of j.posts) if (!old.has(p.id) && p.c && !p.re && S.follow.has(p.a)) { toast(`${nameOf(p.a)} made a callout`, `${p.c.side === "long" ? "Long" : "Short"} ${cn(p.c.coin)} at ${px(p.c.px)}.`); flock.burst(p.c.side === "long" ? 1 : -1); } if ((j.posts[0]?.id || 0) !== n) { if (view.name === "feed") newItems(); if (view.name === "callouts") paintCallouts(); if (view.name === "thread" && !$("#main textarea:focus")) route(true); } } catch {} }
const replies = k => S.posts.filter(p => p.re === k);
const eth = () => window.phantom?.ethereum || window.ethereum;
const signText = (a, exp) => `Sign in to Murmur\n\nThis only proves the wallet is yours. It can't move funds or place trades.\n\nWallet: ${a}\nExpires: ${new Date(exp).toISOString()}`;
async function signIn() {
  if (S.sess && S.sess.exp > Date.now()) return S.sess;
  const w = eth(); if (!w) throw new Error("No wallet found. Install Phantom, or open this page in Phantom's browser.");
  try {
    const a = (await w.request({ method: "eth_requestAccounts" }))[0].toLowerCase(), exp = Date.now() + 7 * 864e5 - 6e4;
    const msg = "0x" + [...new TextEncoder().encode(signText(a, exp))].map(b => b.toString(16).padStart(2, "0")).join("");
    const sig = await w.request({ method: "personal_sign", params: [msg, a] });
    S.sess = { a, exp, sig }; S.me = a; db.set("sess", S.sess); nav(); return S.sess;
  } catch (e) { throw new Error(/reject|denied|4001/i.test(e?.message + e?.code) ? "You cancelled the sign-in." : e?.message || "Sign-in didn't finish."); }
}
async function api(op, extra) {
  const s = await signIn();
  const r = await fetch(CFG.api + "social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...s, op, ...extra }) }), j = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) { S.sess = null; db.set("sess", null); } throw new Error(j.error || "That didn't save. Try again."); }
  return j;
}

/* ---------- trading ---------- */
let sxP;
const loadX = () => sxP ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/murmur/sx.js?v=1"; s.onload = ok; s.onerror = () => { sxP = null; no(new Error("Trading didn't load. Refresh the page.")); }; document.head.append(s); });
async function connect() {
  if (S.X?.address) return S.X;
  await loadX(); const X = S.X || MurmurX.create({}); const r = await X.connect(); S.X = X; S.me = r.address.toLowerCase(); await loadState(S.me).catch(() => {}); nav(); return X;
}
const saveT = () => { S.tails = [...S.tails.filter(t => !t.closed), ...S.tails.filter(t => t.closed).sort((a, b) => b.closed.t - a.closed.t).slice(0, 100)]; db.set("tails", S.tails); db.set("cash", S.cash); nav(); };
const pnlOf = (t, p = S.mids[t.coin]) => t.side * (p - t.e) * t.sz;
const liqPx = (e, side, lev, mx) => Math.max(0, e * (1 - side * (1 / lev - 1 / (2 * mx))));
const fullLoss = (lev, mx) => (1 / lev - 1 / (2 * mx)) * lev;   // share of margin gone at liquidation

async function placeTail(o) {      // {mode,a,coin,side,srcSide,lev,amt,stop,exit,auto,key}
  const m = S.mk[o.coin], mid = S.mids[o.coin]; if (!m || !mid) throw new Error("That coin isn't trading right now.");
  let lev = Math.max(1, Math.min(o.lev, m.lev)); const cut = o.stop ? Math.min(o.stop, fullLoss(lev, m.lev) * .9) : 0;
  if (!(o.amt > 0)) throw new Error("Add an amount first.");
  if (o.amt * lev < 10) throw new Error("Hyperliquid's smallest order is $10. Raise the amount or leverage.");
  const t = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), mode: o.mode, a: o.a || null, coin: o.coin, side: o.side, src: o.srcSide || o.side, lev, amt: o.amt, exit: !!(o.exit && o.a), auto: !!o.auto, t: Date.now() };
  if (o.mode === "practice") {
    if (o.amt > S.cash) throw new Error(`You have ${usd(S.cash)} of practice money left.`);
    t.e = mid; t.sz = o.amt * lev / mid; t.sl = cut ? mid * (1 - o.side * cut / lev) : 0; S.cash -= o.amt + t.sz * mid * FEE;
  } else {
    const X = await connect(), st = await loadState(S.me), ex = st.pos[o.coin];
    if (ex && ex.side !== o.side) throw new Error(`You already hold a ${cn(o.coin)} ${ex.side > 0 ? "long" : "short"}. Close it first, or the two would cancel out.`);
    if (o.amt > st.free + .01) throw new Error(`You have ${usd(st.free)} free on Hyperliquid. Lower the amount or deposit USDC there.`);
    if (ex) lev = t.lev = ex.lev;
    const r = await X.order({ coin: o.coin, isBuy: o.side > 0, usd: o.amt * lev, leverage: lev, cross: ex ? ex.cross : false, type: "market", mid, sl: cut ? mid * (1 - o.side * cut / lev) : 0 });
    if (!r.filled) throw new Error("The order was sent but didn't fill. Check your orders on Hyperliquid.");
    t.e = r.price; t.sz = r.size; t.sl = cut ? mid * (1 - o.side * cut / lev) : 0; t.w = S.me;
  }
  S.tails.unshift(t); saveT(); setWatch(); return t;
}
const closing = new Set();
async function closeTail(t, why = "You closed it") {
  if (t.closed || closing.has(t.id)) return; closing.add(t.id);
  try {
    const mid = S.mids[t.coin];
    if (t.mode === "practice") { const p = Math.max(-t.amt, pnlOf(t, mid)), fee = t.sz * mid * FEE; S.cash += Math.max(0, t.amt + p - fee); t.closed = { px: mid, pnl: p - fee - t.sz * t.e * FEE, t: Date.now(), why }; }
    else {
      const X = await connect(); if (t.w && t.w !== S.me) throw new Error(`Switch to wallet ${short(t.w)} to close this one.`);
      const ex = (await loadState(S.me)).pos[t.coin];
      if (ex && ex.side === t.side) { await X.close(t.coin, t.side * Math.min(t.sz, Math.abs(ex.szi)), mid); t.closed = { px: mid, pnl: pnlOf(t, mid) - (t.e + mid) * t.sz * FEE, t: Date.now(), why }; }
      else t.closed = { px: mid, pnl: null, t: Date.now(), why: "Already closed on Hyperliquid" };
    }
    saveT(); toast(`${cn(t.coin)} ${t.side > 0 ? "long" : "short"} closed`, (t.closed.pnl == null ? "" : sgn(t.closed.pnl) + ". ") + why + "."); if (view.name === "tails") route(true);
  } finally { closing.delete(t.id); }
}
let lead = false; navigator.locks ? navigator.locks.request("murmur-watch", () => { lead = true; return new Promise(() => {}); }) : lead = true;   // one tab does the automatic work
const nagged = new Set();
function exits(a) {
  if (!lead) return;
  for (const t of S.tails) if (!t.closed && t.exit && t.a === a && S.stAt[a] > t.t + 4000 && S.st[a].pos[t.coin]?.side !== t.src) {
    if (t.mode === "real" && !S.X?.address) { if (!nagged.has(t.id)) { nagged.add(t.id); toast(`${nameOf(a)} left ${cn(t.coin)}`, "Open Tails and close yours. Your wallet isn't connected in this tab."); } continue; }
    closeTail(t, nameOf(a) + " exited").catch(e => { if (!nagged.has(t.id)) { nagged.add(t.id); toast("Couldn't close " + cn(t.coin), e.message); } });
  }
}
async function autos(a, evs) {
  const c = S.auto[a]; if (!lead || !c?.on) return;
  for (const e of evs) {
    if ((e.kind !== "open" && e.kind !== "flip") || e.t < c.since || S.done.has(e.k)) continue;
    S.done.add(e.k); db.set("done", [...S.done].slice(-300));
    const side = c.fade ? -e.side : e.side, gap = (S.mids[e.coin] - e.px) / e.px * 100 * side;
    if (!holding(e) || gap > 1.5 || S.tails.filter(t => !t.closed && t.auto && t.a === a).length >= 5) continue;
    if (c.mode === "real" && !S.X?.address) { toast(`${nameOf(a)} opened ${cn(e.coin)}`, "Auto-tail skipped it because your wallet isn't connected."); continue; }
    try { await placeTail({ mode: c.mode, a, coin: e.coin, side, srcSide: e.side, lev: c.lev, amt: c.amt, stop: .5, exit: true, auto: true }); toast(`Auto-tailed ${nameOf(a)}`, `${side > 0 ? "Long" : "Short"} ${cn(e.coin)}, ${usd(c.amt, 0)} at ${c.lev}x.`); if (view.name === "tails") route(true); } catch (x) { toast("Auto-tail skipped a trade", x.message); }
  }
}
function guard() {                 // practice stops and liquidations
  if (!lead) return;
  for (const t of S.tails) { if (t.closed || t.mode !== "practice") continue; const p = S.mids[t.coin], m = S.mk[t.coin]; if (!p || !m) continue;
    if (t.sl && t.side * (p - t.sl) <= 0) closeTail(t, "Stop loss hit"); else if (t.side * (p - liqPx(t.e, t.side, t.lev, m.lev)) <= 0) closeTail(t, "Liquidated"); }
}

/* ---------- live numbers ---------- */
let lastTick = 0;
function tick() { const n = Date.now(); if (n - lastTick < 900) return; lastTick = n; live(); guard(); }
function live(r = document) {
  for (const el of $$("[data-px]", r)) { const v = px(S.mids[el.dataset.px]); if (el.textContent !== v) el.textContent = v; }
  for (const el of $$("[data-ch]", r)) { const [c, s, e] = el.dataset.ch.split(","), v = s * (S.mids[c] - e) / e * 100; el.textContent = pct(v); setC(el, v); }
  for (const el of $$("[data-tp]", r)) { const t = S.tails.find(x => x.id === el.dataset.tp); if (t) { const v = pnlOf(t); el.textContent = usd(v); setC(el, v); } }
  const eq = $("#eq", r); if (eq) eq.textContent = usd(equity());
  if (S.sheet) S.sheet();
}
const setC = (el, v) => { el.classList.toggle("up", v >= 0); el.classList.toggle("dn", v < 0); };
const equity = () => S.cash + S.tails.filter(t => !t.closed && t.mode === "practice").reduce((s, t) => s + Math.max(0, t.amt + (S.mids[t.coin] ? pnlOf(t) : 0)), 0);
const liveDot = () => $$(".live").forEach(e => { e.classList.toggle("off", !S.ws); e.textContent = S.ws ? "Live from Hyperliquid" : "Reconnecting"; });

/* ---------- ui bits ---------- */
const I = { callouts: '<path d="M4 10v4h3l9 4.500V5.500L7 10zM19 9.500a4 4 0 010 5M8 14.500l1.500 5h2.500"/>', feed: '<path d="M4 6h16M4 12h16M4 18h9"/>', traders: '<circle cx="9" cy="8" r="3.4"/><path d="M2.8 20c.6-4 3-6 6.200-6s5.600 2 6.200 6M16 5.200a3.400 3.400 0 010 6M18 14.600c1.900.8 3 2.600 3.300 5.400"/>', trade: '<path d="M7 4v3M7 15v5M17 4v5M17 16v4"/><rect x="4.500" y="7" width="5" height="8" rx="1"/><rect x="14.500" y="9" width="5" height="7" rx="1"/>', tails: '<path d="M3 17c5 0 5-10 10-10h8M17 3l4 4-4 4"/><path d="M3 21c7 0 7-8 12-8"/>', me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.700 3.800-7 8-7s7.200 2.300 8 7"/>',
  chat: '<path d="M20 11.500a7.800 7.800 0 01-11.400 6.900L4 20l1.600-4.300A7.800 7.800 0 1120 11.500z"/>', heart: '<path d="M12 20S4 15 4 9.300A4.300 4.300 0 0112 7a4.300 4.300 0 018 2.300C20 15 12 20 12 20z"/>', share: '<path d="M12 15V4M8 7.500L12 4l4 3.500M5 13v6h14v-6"/>', find: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', bin: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>', back: '<path d="M15 5l-7 7 7 7"/>' };
const ic = n => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;
function toast(t, m) { const d = document.createElement("div"); d.className = "toast"; d.innerHTML = `<b>${esc(t)}</b>${m ? `<span>${esc(m)}</span>` : ""}`; $("#toasts").append(d); while ($("#toasts").children.length > 3) $("#toasts").firstChild.remove(); setTimeout(() => d.remove(), 5000); }
const VIEWS = [["feed", "#/", "Feed"], ["callouts", "#/callouts", "Callouts"], ["traders", "#/traders", "Traders"], ["trade", "#/trade", "Trade"], ["tails", "#/tails", "Tails"]];
function nav() {
  const n = S.tails.filter(t => !t.closed).length, on = v => view.name === v || (v === "traders" && view.name === "trader") || (v === "feed" && view.name === "thread");
  $("#rail").innerHTML = `<a class="brand" href="#/"><img src="/murmur/favicon.svg" alt="">Murmur</a>${VIEWS.map(([v, h, l]) => `<a class="nv ${on(v) ? "on" : ""}" href="${h}" ${on(v) ? 'aria-current="page"' : ""}>${ic(v)}${l}${v === "tails" && n ? `<i>${n}</i>` : ""}</a>`).join("")}<button class="btn k post-b" data-do="compose">Make a callout</button><div class="ft">${S.me ? `<a class="who" href="#/t/${S.me}">${av(S.me, "s")}<span class="nm"><b>${esc(nameOf(S.me))}</b><span>${short(S.me)}</span></span></a>` : `<button class="btn g s" data-do="connect">Connect wallet</button>`}</div>`;
  $("#tabs").innerHTML = VIEWS.map(([v, h, l]) => `<a class="${on(v) ? "on" : ""}" href="${h}" ${on(v) ? 'aria-current="page"' : ""}>${ic(v)}${l}</a>`).join("");
}
const seg = (id, opts, cur) => `<div class="seg" data-seg="${id}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? "on" : ""}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join("")}</div>`;
const followB = a => `<button class="btn ${S.follow.has(a) ? "g" : "k"} s" data-do="follow" data-a="${a}">${S.follow.has(a) ? "Following" : "Follow"}</button>`;
const who = (a, sub, right = "") => `<div class="who"><a href="#/t/${a}" aria-label="${esc(nameOf(a))}">${av(a)}</a><a class="nm" href="#/t/${a}"><b>${esc(nameOf(a))}</b><span>${sub}</span></a>${right}</div>`;
const actions = (k, like, tail) => { const n = replies(k).length, h = k.startsWith("p:") ? "#/p/" + k.slice(2) : "#/e/" + k.slice(2); return `<div class="acts">${tail}<span class="sp"></span>${like}<a class="ic" href="${h}" aria-label="Comments">${ic("chat")}${n || ""}</a><button class="ic" data-do="share" data-k="${esc(k)}" aria-label="Share">${ic("share")}</button></div>`; };
const tailBtns = (a, coin, side, e, key) => `<button class="btn y s" data-do="tail" data-a="${a}" data-c="${coin}" data-s="${side}" data-e="${e}" data-k="${esc(key)}">Tail</button><button class="btn g s" data-do="tail" data-fade="1" data-a="${a}" data-c="${coin}" data-s="${side}" data-e="${e}" data-k="${esc(key)}">Fade</button>`;
const VERB = { open: "Opened", add: "Added to", trim: "Trimmed", close: "Closed", flip: "Flipped to" };
function evCard(e) {
  const L = e.side > 0, t = S.by[e.a], inn = e.kind === "open" || e.kind === "add" || e.kind === "flip", h = inn && holding(e), pos = h && S.st[e.a].pos[e.coin], sd = L ? "long" : "short";
  const badge = t ? `<span class="tagx ${cls(t.d[2][0])} opt" title="Profit over the last 30 days">${sgn(t.d[2][0])} 30d</span>` : "";
  return `<article class="post" data-id="${esc(e.k)}">${who(e.a, ago(e.t2), badge)}
  <div class="act"><div class="t">${VERB[e.kind]} <em class="${L ? "up" : "dn"}">${sd}</em> ${esc(cn(e.coin))}</div><div class="n">${inn ? `<b data-ch="${e.coin},${e.side},${e.px}">–</b><span>since entry</span>` : `<b class="${cls(e.pnl)}">${sgn(e.pnl)}</b><span>${e.kind === "close" ? "banked" : "on this part"}</span>`}</div></div>
  <div class="facts"><span>Size <b>${big(e.ntl)}</b></span><span>${inn ? "Entry" : "Exit"} <b>${px(e.px)}</b></span><span>Now <b data-px="${e.coin}">–</b></span>${pos ? `<span>Leverage <b>${pos.lev}x</b></span>` : ""}</div>
  ${actions(e.k, "", h ? tailBtns(e.a, e.coin, e.side, e.px, e.k) : `<a class="btn g s" href="#/trade/${e.coin}">Chart</a>${inn ? '<span class="mu" style="font-size:14px;margin-left:6px">They\'re out now</span>' : ""}`)}</article>`;
}
function postCard(p, inThread) {
  const c = p.c, s = c && (c.side === "long" ? 1 : -1), mine = S.me === p.a, k = "p:" + p.id;
  const like = `<button class="ic ${S.liked.has(p.id) ? "on" : ""}" data-do="like" data-id="${esc(p.id)}" aria-label="Like" aria-pressed="${S.liked.has(p.id)}">${ic("heart")}${p.l || ""}</button>` + (mine ? `<button class="ic" data-do="del" data-id="${esc(p.id)}" aria-label="Delete">${ic("bin")}</button>` : `<button class="ic" data-do="report" data-id="${esc(p.id)}" aria-label="Report">${ic("flag")}</button>`);
  return `<article class="post" data-id="${esc(k)}">${who(p.a, ago(p.t), c ? '<span class="tagx" style="background:var(--sf2)">Callout</span>' : "")}${p.x ? `<p class="txt">${esc(p.x)}</p>` : ""}${c ? `<div class="act"><div class="t"><em class="${s > 0 ? "up" : "dn"}">${s > 0 ? "Long" : "Short"}</em> ${esc(cn(c.coin))}</div><div class="n"><b data-ch="${esc(c.coin)},${s},${+c.px}">–</b><span>since the callout</span></div></div><div class="facts"><span>Called at <b>${px(c.px)}</b></span><span>Now <b data-px="${esc(c.coin)}">–</b></span><span>Best so far <b data-best="${esc(p.id)}">–</b></span></div>` : ""}${p.re && inThread ? `<div class="acts"><span class="sp"></span>${like}</div>` : actions(k, like, c ? tailBtns(p.a, esc(c.coin), s, +c.px, k) : "")}</article>`;
}

/* ---------- views ---------- */
const view = { name: "", arg: "" }, M = $("#main");
let chart = null; const killChart = () => { if (chart) { chart.remove(); chart = null; } subCandle(null, null); };
function route(keep) {
  let [, n = "", ...r] = location.hash.split("/"); try { r = r.map(decodeURIComponent); } catch { r = []; }
  const y = scrollY; killChart(); flock.stop();
  view.name = { "": "feed", callouts: "callouts", traders: "traders", t: "trader", trade: "trade", tails: "tails", p: "thread", e: "thread" }[n] || "feed"; view.arg = r.join("/"); view.k = n; const id = view.id = {};
  nav(); ({ feed: vFeed, callouts: vCallouts, traders: vTraders, trader: vTrader, trade: vTrade, tails: vTails, thread: vThread })[view.name](id); live(); liveDot();
  if (keep) scrollTo(0, y); else { scrollTo(0, 0); }
}
function vFeed() {
  document.title = "Murmur | Social perps trading";
  M.innerHTML = `<section class="hero"><canvas id="sky" aria-hidden="true"></canvas><div class="in"><h1>Trade with the flock</h1><p>See what top wallets are opening, live. Tail it, fade it, or make your own callout.</p><div class="row"><a class="btn k" href="#/traders">Find a trader</a><button class="btn g" data-do="compose">Make a callout</button></div></div></section>
  <div class="cols feedc"><div><div class="bar">${seg("tab", [["all", "For you"], ["follow", "Following"], ["calls", "Callouts"], ["wins", "Big closes"]], S.tab)}<span class="live opt"></span></div><div id="new"></div><div class="feed" id="feed"></div></div><aside class="side" id="side"></aside></div>`;
  flock.start($("#sky")); paintFeed(); paintSide();
}
function items() {
  let ev = [];
  for (const a of watch) { let run = 0; const es = events(a).filter(worth).reverse(); for (const e of es) { if (S.tab === "wins" ? e.pnl > 2000 && /close|trim/.test(e.kind) : S.tab === "follow" || run++ < 7) ev.push({ t: e.t2, e }); } }
  if (S.tab === "follow") ev = ev.filter(x => S.follow.has(x.e.a)); if (S.tab === "calls") ev = [];
  let ps = S.posts.filter(p => !p.re).map(p => ({ t: p.t, p }));
  if (S.tab === "follow") ps = ps.filter(x => S.follow.has(x.p.a) || x.p.a === S.me); if (S.tab === "wins") ps = [];
  const all = [...ev, ...ps]; return (S.tab === "wins" ? all.filter(x => Date.now() - x.t < 36 * 36e5).sort((a, b) => b.e.pnl - a.e.pnl) : all.sort((a, b) => b.t - a.t)).slice(0, 60);
}
const idOf = x => x.e ? x.e.k : "p:" + x.p.id;
function paintFeed() {
  const f = $("#feed"); if (!f) return; const l = items(), first = !S.seen.size;
  if (!l.length) {
    const E = { follow: ["Nobody here yet", "Follow a few traders and their trades land here.", '<a class="btn k" href="#/traders">Find traders</a>'], calls: ["Make the first callout", "Pick a coin and a side. The price is stamped when you post, so your record is real.", '<button class="btn k" data-do="compose">Make a callout</button>'], all: ["No trades to show", "Hyperliquid isn't sending trades right now. This retries by itself.", ""], wins: ["No big closes yet", "Closed trades worth over $2K show up here.", ""] }[S.tab];
    f.innerHTML = !S.ready && S.tab !== "calls" && !(S.tab === "follow" && !S.follow.size) ? '<div class="sk"></div>'.repeat(4) : `<div class="card empty"><h3>${E[0]}</h3><p>${E[1]}</p>${E[2]}</div>`; return;
  }
  f.innerHTML = l.map(x => x.e ? evCard(x.e) : postCard(x.p)).join("");
  if (S.ready) { for (const x of l) if (!S.seen.has(idOf(x))) { if (!first) $(`[data-id="${CSS.escape(idOf(x))}"]`, f)?.classList.add("new"); S.seen.add(idOf(x)); } }
  $("#new").innerHTML = ""; live(f); fillBest(f);
}
function newItems() { const top = $("#feed")?.getBoundingClientRect().top; if (top == null) return; if (top > 60) return paintFeed(); const n = items().filter(x => !S.seen.has(idOf(x))).length; if (n) $("#new").innerHTML = `<button class="btn y s pill" data-do="fresh">${n} new</button>`; }
function crowd() {
  const c = {}; for (const a of watch) for (const p of Object.values(S.st[a]?.pos || {})) { if (!S.mk[p.coin]) continue; const x = c[p.coin] ||= { c: p.coin, l: 0, s: 0, n: 0 }; x[p.side > 0 ? "l" : "s"] += p.val; x.n++; }
  return Object.values(c).sort((a, b) => b.n - a.n || b.l + b.s - a.l - a.s);
}
function paintSide() {
  const s = $("#side"); if (!s) return; const c = crowd().slice(0, 5);
  s.innerHTML = `<section class="card crowd"><h2>What the flock holds</h2>${c.length ? c.map(x => { const r = x.l / (x.l + x.s) * 100; return `<a href="#/trade/${x.c}"><div class="r"><b>${esc(cn(x.c))}</b><span class="mu">${x.n} trader${x.n > 1 ? "s" : ""}, ${r >= 50 ? r.toFixed(0) + "% long" : (100 - r).toFixed(0) + "% short"}</span></div><div class="split"><i style="width:${r}%"></i></div></a>`; }).join("") : '<div class="sk"></div>'}</section>
  <section class="card"><h2>Best this week</h2>${[...S.list].sort((a, b) => b.d[1][0] - a.d[1][0]).slice(0, 5).map(t => `<a class="mini" href="#/t/${t.a}">${av(t.a, "s")}<span class="nm"><b>${esc(nameOf(t.a))}</b><span class="up">${sgn(t.d[1][0])}</span></span></a>`).join("")}</section>${coinCard()}`;
}
const coinCard = () => `<section class="card coin"><h2>$${CFG.ticker}</h2><p>${CFG.ca ? "The official coin. Check the address before you buy." : "The contract address gets posted here first. Anything else is fake."}</p>${CFG.ca ? `<button class="ca" data-do="copy" data-v="${CFG.ca}"><span>${short(CFG.ca)}</span>Copy</button>` : '<div class="ca">Not live yet</div>'}${CFG.x ? `<a class="btn y s w" style="margin-top:10px" href="${CFG.x}" target="_blank" rel="noopener">Follow on X</a>` : ""}</section>`;

const WIN = ["24 hours", "7 days", "30 days", "All time"];
function vTraders() {
  document.title = "Traders | Murmur";
  M.innerHTML = `<div class="pg"><h1>Traders</h1><p class="sub">Active, profitable wallets from Hyperliquid's public leaderboard, with market-making bots filtered out. Unnamed wallets get a bird name.</p><div class="row" style="margin-bottom:14px"><label class="find">${ic("find")}<input id="q" placeholder="Name or 0x wallet" autocomplete="off" spellcheck="false" aria-label="Find a trader"></label>${seg("win", WIN.map((w, i) => [i, w]), S.win)}</div><div class="card ov" id="tl"></div></div>`;
  const q = $("#q"); q.oninput = paintTraders; q.onkeydown = e => { const v = q.value.trim(); if (e.key === "Enter" && isAddr(v)) location.hash = "#/t/" + v.toLowerCase(); }; paintTraders();
}
function paintTraders() {
  const t = $("#tl"); if (!t) return; const q = ($("#q").value || "").trim().toLowerCase(), w = S.win;
  if (isAddr(q)) { t.innerHTML = `<div class="who">${av(q)}<span class="nm"><b>${esc(nameOf(q))}</b><span>${short(q)}</span></span><a class="btn k s" href="#/t/${q}">View wallet</a></div>`; return; }
  if (!S.list.length) { t.innerHTML = S.booted ? '<div class="empty"><h3>The list didn\'t load</h3><p>Refresh to try again, or paste a wallet above.</p></div>' : '<div class="sk"></div>'; return; }
  const l = S.list.filter(x => !q || nameOf(x.a).toLowerCase().includes(q) || x.a.includes(q)).sort((a, b) => b.d[w][S.sort] - a.d[w][S.sort]).slice(0, 80);
  t.innerHTML = l.length ? `<table><thead><tr><th>Trader</th><th><button data-do="sort" data-i="0">Profit${S.sort === 0 ? " ↓" : ""}</button></th><th><button data-do="sort" data-i="1">Return${S.sort === 1 ? " ↓" : ""}</button></th><th class="opt">Account</th><th class="opt"><button data-do="sort" data-i="2">Volume${S.sort === 2 ? " ↓" : ""}</button></th><th class="opt"></th></tr></thead><tbody>${l.map(x => `<tr class="go" data-go="#/t/${x.a}"><td><div class="who"><a href="#/t/${x.a}" aria-label="${esc(nameOf(x.a))}">${av(x.a, "s")}</a><a class="nm" style="max-width:190px" href="#/t/${x.a}"><b>${esc(nameOf(x.a))}</b><span>${short(x.a)}</span></a></div></td><td class="${cls(x.d[w][0])}"><b style="font-weight:600">${sgn(x.d[w][0])}</b></td><td class="${cls(x.d[w][1])}">${pct(x.d[w][1] * 100, 1)}</td><td class="opt">${big(x.v)}</td><td class="opt mu">${big(x.d[w][2])}</td><td class="opt">${followB(x.a)}</td></tr>`).join("")}</tbody></table>` : '<div class="empty"><h3>No match</h3><p>Try another name, or paste a full wallet address.</p></div>';
}

async function vTrader(id) {
  const a = view.arg.toLowerCase(); if (!isAddr(a)) { location.hash = "#/traders"; return; }
  document.title = nameOf(a) + " | Murmur"; const A = S.auto[a]?.on;
  M.innerHTML = `<div class="pg"><div class="top">${av(a, "l")}<div class="nm"><h1>${esc(nameOf(a))}</h1><span class="mu">${short(a)} <button data-do="copy" data-v="${a}" style="text-decoration:underline">Copy</button> <button data-do="rename" data-a="${a}" style="text-decoration:underline;margin-left:6px">Rename</button></span></div><div class="row"><button class="btn ${A ? "g" : "y"}" data-do="auto" data-a="${a}">${A ? "Auto-tail is on" : "Auto-tail"}</button>${followB(a)}</div></div><div class="stats" id="tst">${["Account", "30-day profit", "Trades won", "Open positions"].map(x => `<div class="stat"><span>${x}</span><b>…</b></div>`).join("")}</div>
  <section class="card"><div class="bar"><h2 style="margin:0">Profit over time</h2><div id="rg"></div></div><div class="ch" id="pc"></div></section><section class="card sec"><h2>Open now</h2><div class="ov" id="tp"><div class="sk"></div></div></section><section class="sec"><h2 style="font-size:22px;margin:22px 0 12px">Trades and posts</h2><div class="feed" id="tf"><div class="sk"></div></div></section></div>`;
  let pf = {}, r = "month";
  const drawPf = () => { $("#rg").innerHTML = seg("rg", [["day", "24H"], ["week", "7D"], ["month", "30D"], ["allTime", "All"]], r); const h = pf[r]?.pnlHistory || []; const m = new Map(h.map(x => [Math.floor(x[0] / 1000), +x[1]])); if (chart) { const v = [...m.values()].at(-1) || 0, c = v >= 0 ? "#0a7d51" : "#c92f43"; ser.applyOptions({ lineColor: c, topColor: c + "33", bottomColor: c + "00" }); ser.setData([...m].sort((x, y) => x[0] - y[0]).map(([time, value]) => ({ time, value }))); chart.timeScale().fitContent(); } };
  let ser; try { chart = mkChart($("#pc")); ser = chart.addSeries(LightweightCharts.AreaSeries, { lineWidth: 2, priceFormat: { type: "custom", formatter: big, minMove: 1 } }); } catch {}
  view.onSeg = v => { r = v; drawPf(); };
  const paint = () => {
    const st = S.st[a], fl = (S.fills[a] || []).filter(f => +f.closedPnl), cl = events(a).filter(e => /close|trim|flip/.test(e.kind)), w = cl.filter(e => e.pnl > 0).length, mp = pf.month?.pnlHistory?.at(-1)?.[1] ?? S.by[a]?.d[2][0];
    const v = [st ? big(st.v) : "–", mp == null ? "–" : sgn(+mp), cl.length ? Math.round(w / cl.length * 100) + "%" : "–", st ? Object.keys(st.pos).length : "–"]; $$("#tst b").forEach((b, i) => { b.textContent = v[i]; if (i === 1 && mp != null) setC(b, +mp); }); $$("#tst span")[2].textContent = cl.length ? `Won of last ${cl.length} exits` : "Trades won";
    const ps = Object.values(st?.pos || {}).sort((x, y) => y.val - x.val);
    $("#tp").innerHTML = ps.length ? `<table><thead><tr><th>Position</th><th>Size</th><th class="opt">Entry</th><th class="opt">Now</th><th>Move</th><th></th></tr></thead><tbody>${ps.map(p => `<tr><td><a href="#/trade/${p.coin}">${ci(p.coin)}<b style="font-weight:600">${esc(cn(p.coin))}</b> <span class="tagx ${p.side > 0 ? "up" : "dn"}">${p.side > 0 ? "Long" : "Short"} ${p.lev}x</span></a></td><td>${big(p.val)}</td><td class="opt">${px(p.e)}</td><td class="opt" data-px="${p.coin}">–</td><td data-ch="${p.coin},${p.side},${p.e}">–</td><td><button class="btn y s" data-do="tail" data-a="${a}" data-c="${p.coin}" data-s="${p.side}" data-e="${p.e}">Tail</button></td></tr>`).join("")}</tbody></table>` : '<p class="mu">Flat right now. Follow to catch the next one.</p>';
    const l = [...events(a).slice(-40).map(e => ({ t: e.t2, e })), ...S.posts.filter(p => p.a === a && !p.re).map(p => ({ t: p.t, p }))].sort((x, y) => y.t - x.t).slice(0, 40);
    $("#tf").innerHTML = l.length ? l.map(x => x.e ? evCard(x.e) : postCard(x.p)).join("") : '<div class="card empty"><h3>No recent perp trades</h3><p>Nothing in the last 7 days.</p></div>'; live(M);
  };
  const res = await Promise.allSettled([loadState(a), loadFills(a, Date.now() - 7 * 864e5), info({ type: "portfolio", user: a }).then(x => pf = Object.fromEntries(x))]);
  if (view.id !== id) return; if (res[0].status === "rejected") toast("Couldn't load this wallet", res[0].reason.message); drawPf(); paint();
}
function mkChart(el, o = {}) { const L = LightweightCharts; return L.createChart(el, { autoSize: true, layout: { background: { type: "solid", color: "transparent" }, textColor: "#56606c", fontFamily: "Figtree, sans-serif", fontSize: 12 }, grid: { vertLines: { visible: false }, horzLines: { color: "#eef1f5" } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: true }, handleScroll: { vertTouchDrag: false }, ...o }); }

async function vTrade(id) {
  const coin = S.mk[view.arg] ? view.arg : "BTC", m = S.mk[coin]; if (view.arg && !Object.keys(S.mk).length) { M.innerHTML = '<div class="pg"><div class="sk"></div></div>'; return; }
  document.title = cn(coin) + " | Murmur"; const iv = S.iv || "1h", IV = { "15m": 9e5, "1h": 36e5, "4h": 144e5, "1d": 864e5 };
  M.innerHTML = `<div class="pg"><div class="top" style="margin-bottom:16px"><label class="inp" style="max-width:220px;min-height:50px"><select id="cs" aria-label="Coin">${Object.values(S.mk).sort((a, b) => b.vol - a.vol).map(x => `<option value="${esc(x.c)}" ${x.c === coin ? "selected" : ""}>${esc(cn(x.c))}</option>`).join("")}</select></label><div class="nm"><h1 style="font-size:32px" data-px="${coin}">–</h1><span data-ch="${coin},1,${m?.prev}">–</span> <span class="mu">today</span></div><div class="row"><button class="btn k" data-do="tail" data-c="${coin}" data-s="1">Long</button><button class="btn g" data-do="tail" data-c="${coin}" data-s="-1">Short</button><button class="btn g" data-do="compose" data-c="${coin}">Make a callout</button></div></div>
  <div class="cols"><section class="card"><div class="bar"><h2 style="margin:0">${esc(cn(coin))} price</h2>${seg("iv", Object.keys(IV).map(k => [k, k.toUpperCase()]), iv)}</div><div class="ch big" id="cc"></div><p class="mu" style="font-size:14px;margin-top:14px">Lines mark where the biggest traders on the right got in.</p><h2 style="margin:22px 0 12px">Callouts on ${esc(cn(coin))}</h2><div class="feed" id="tc"></div></section><aside class="side" id="wi"></aside></div></div>`;
  $("#cs").onchange = e => location.hash = "#/trade/" + encodeURIComponent(e.target.value); view.onSeg = v => { S.iv = v; route(true); };
  const holders = watch.map(a => ({ a, p: S.st[a]?.pos[coin] })).filter(x => x.p).sort((x, y) => y.p.val - x.p.val), l = holders.filter(h => h.p.side > 0).reduce((s, h) => s + h.p.val, 0), tot = holders.reduce((s, h) => s + h.p.val, 0);
  $("#wi").innerHTML = `<section class="card"><h2>Who's in</h2>${holders.length ? `<div class="split" style="margin-bottom:6px"><i style="width:${l / tot * 100}%"></i></div><div class="lg" style="margin-bottom:10px"><span>${big(l)} long</span><span>${big(tot - l)} short</span></div>${holders.slice(0, 8).map(h => `<div class="mini"><a href="#/t/${h.a}" aria-label="${esc(nameOf(h.a))}">${av(h.a, "s")}</a><a class="nm" href="#/t/${h.a}"><b>${esc(nameOf(h.a))}</b><span class="${h.p.side > 0 ? "up" : "dn"}">${h.p.side > 0 ? "Long" : "Short"} ${big(h.p.val)}</span></a><button class="btn y s" data-do="tail" data-a="${h.a}" data-c="${coin}" data-s="${h.p.side}" data-e="${h.p.e}">Tail</button></div>`).join("")}` : `<p class="mu">${S.ready ? "None of the traders on your feed hold this right now." : "Checking traders…"}</p>`}</section><section class="card">${[["24h volume", big(m?.vol)], ["Open interest", big(m?.oi)], ["Hourly funding", ((m?.fund || 0) * 100).toFixed(4) + "%"], ["Max leverage", (m?.lev || "–") + "x"]].map(x => `<div class="kv">${x[0]}<b>${x[1]}</b></div>`).join("")}</section>`;
  const tc = calls().filter(p => p.c.coin === coin).slice(0, 10); $("#tc").innerHTML = tc.length ? tc.map(p => postCard(p)).join("") : `<div class="row"><p class="mu" style="flex:1">No callouts on ${esc(cn(coin))} yet.</p><button class="btn g s" data-do="compose" data-c="${coin}">Make the first</button></div>`; fillBest(M);
  try {
    chart = mkChart($("#cc")); const c = chart, d = dp(S.mids[coin]), s = c.addSeries(LightweightCharts.CandlestickSeries, { upColor: "#0a7d51", downColor: "#c92f43", wickUpColor: "#0a7d51", wickDownColor: "#c92f43", borderVisible: false, priceFormat: { type: "price", precision: d, minMove: 10 ** -d } });
    const bar = k => ({ time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c });
    const r = await info({ type: "candleSnapshot", req: { coin, interval: iv, startTime: Date.now() - IV[iv] * 300, endTime: Date.now() } }); if (view.id !== id) return;
    s.setData(r.map(bar)); c.timeScale().setVisibleLogicalRange({ from: r.length - (innerWidth < 700 ? 60 : 130), to: r.length + 4 }); subCandle({ type: "candle", coin, interval: iv }, k => k.s === coin && k.i === iv && s.update(bar(k)));
    holders.slice(0, 3).forEach(h => s.createPriceLine({ price: h.p.e, color: h.p.side > 0 ? "#0a7d51" : "#c92f43", lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: nameOf(h.a) }));
  } catch { if (view.id === id) toast("The chart didn't load", "Switch the interval to try again."); }
}

function vTails() {
  document.title = "Tails | Murmur"; const o = S.tails.filter(t => !t.closed), c = S.tails.filter(t => t.closed), au = Object.entries(S.auto).filter(x => x[1].on), won = c.filter(t => t.closed.pnl > 0).length, done = c.reduce((s, t) => s + (t.closed.pnl || 0), 0);
  const tag = t => `<span class="tagx" style="background:var(--sf2)">${t.mode === "real" ? "Real" : "Practice"}</span>`, src = t => t.a ? `<a href="#/t/${t.a}">${t.side === t.src ? "Tailing" : "Fading"} ${esc(nameOf(t.a))}</a>` : "Your own trade";
  M.innerHTML = `<div class="pg"><h1>Your tails</h1><p class="sub">Practice and real trades you've opened here. This list lives in this browser.</p><div class="stats"><div class="stat"><span>Practice balance</span><b id="eq">${usd(equity())}</b></div><div class="stat"><span>Open</span><b>${o.length}</b></div><div class="stat"><span>Closed profit</span><b class="${cls(done)}">${usd(done)}</b></div><div class="stat"><span>Won</span><b>${c.length ? Math.round(won / c.length * 100) + "%" : "–"}</b></div></div>
  ${au.length ? `<section class="card" style="margin-bottom:14px"><h2>Auto-tailing</h2><p class="mu" style="margin:-6px 0 8px">Runs while Murmur is open in a tab.</p>${au.map(([a, x]) => `<div class="mini"><a href="#/t/${a}">${av(a, "s")}</a><a class="nm" href="#/t/${a}"><b>${esc(nameOf(a))}</b><span class="mu">${usd(x.amt, 0)} per trade at ${x.lev}x, ${x.mode}</span></a><button class="btn g s" data-do="auto" data-a="${a}">Edit</button></div>`).join("")}</section>` : ""}
  <section class="feed">${o.length ? o.map(t => `<article class="post"><div class="who">${t.a ? `<a href="#/t/${t.a}">${av(t.a)}</a>` : ci(t.coin)}<span class="nm"><b>${src(t)}</b><span>${ago(t.t)}${t.auto ? ", auto" : ""}</span></span>${tag(t)}</div><div class="act"><div class="t"><em class="${t.side > 0 ? "up" : "dn"}">${t.side > 0 ? "Long" : "Short"}</em> ${esc(cn(t.coin))} ${t.lev}x</div><div class="n"><b data-tp="${t.id}">–</b><span>on ${usd(t.amt)}</span></div></div><div class="facts"><span>Entry <b>${px(t.e)}</b></span><span>Now <b data-px="${t.coin}">–</b></span>${t.sl ? `<span>Stop <b>${px(t.sl)}</b></span>` : ""}${t.exit ? "<span>Exits with them</span>" : ""}</div><div class="acts"><button class="btn k s" data-do="close" data-id="${t.id}">Close trade</button></div></article>`).join("") : `<div class="card empty"><h3>No open tails</h3><p>Pick a trade off the feed and tail it with practice money. You have ${usd(S.cash)} to try it with.</p><a class="btn k" href="#/">Open the feed</a></div>`}</section>
  ${c.length ? `<section class="card sec ov"><div class="bar"><h2 style="margin:0">History</h2><button class="btn g s" data-do="reset">Reset practice</button></div><table><thead><tr><th>Trade</th><th class="opt">From</th><th class="opt">Entry</th><th class="opt">Exit</th><th>Result</th></tr></thead><tbody>${c.map(t => `<tr><td><b style="font-weight:600">${esc(cn(t.coin))}</b> <span class="tagx ${t.side > 0 ? "up" : "dn"}">${t.side > 0 ? "Long" : "Short"} ${t.lev}x</span><br><span class="mu" style="font-size:13px">${esc(t.closed.why)}</span></td><td class="opt">${src(t)}</td><td class="opt">${px(t.e)}</td><td class="opt">${px(t.closed.px)}</td><td class="${t.closed.pnl == null ? "" : cls(t.closed.pnl)}">${t.closed.pnl == null ? "–" : usd(t.closed.pnl)}</td></tr>`).join("")}</tbody></table></section>` : ""}</div>`;
}

async function vThread(id) {
  const key = (view.k === "p" ? "p:" : "t:") + view.arg; let card = "", miss = false;
  const find = () => { if (view.k === "p") { const p = S.posts.find(p => p.id === view.arg); return p && postCard(p, true); } const e = events(view.arg.split(":")[0]).find(e => e.k === key); return e && evCard(e); };
  card = find();
  const paint = () => { const rs = replies(key).slice().reverse(), dr = $("#ct")?.value || ""; M.innerHTML = `<div class="pg" style="max-width:660px"><a class="btn g s" href="#/" style="margin-bottom:14px">${ic("back")}Feed</a>${card || (miss ? '<div class="card empty"><h3>This isn\'t here anymore</h3><p>The post was removed, or the trade is too old to load.</p></div>' : '<div class="sk"></div>')}<div class="card sec"><textarea id="ct" maxlength="280" placeholder="Add a comment" aria-label="Comment" style="min-height:76px"></textarea><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn k s" data-do="reply" data-k="${esc(key)}">Comment</button></div></div><div class="feed sec">${rs.map(p => postCard(p, true)).join("") || '<p class="mu" style="text-align:center;padding:18px">No comments yet.</p>'}</div></div>`; $("#ct").value = dr; live(M); fillBest(M); };
  paint(); if (card) return;
  if (view.k === "e") { const [a, , t] = view.arg.split(":"); if (isAddr(a) && +t) { await Promise.allSettled([loadFills(a, +t - 1), loadState(a)]); } } else await loadPosts();
  if (view.id !== id) return; card = find(); miss = !card; paint();
}

/* ---------- sheets ---------- */
const D = $("#sheet"); D.addEventListener("close", () => { S.sheet = null; }); D.addEventListener("click", e => { if (e.target === D) D.close(); });
const shHead = t => `<div class="hd"><h2 id="shT">${t}</h2><button class="ic" data-do="x" aria-label="Close">${ic("x")}</button></div>`;
const openD = h => { D.innerHTML = `<div class="sh">${h}</div>`; if (!D.open) D.showModal(); };
const tog = (id, on, b, s) => `<button class="tog" role="switch" id="${id}" aria-checked="${on}"><span><b>${b}</b><span>${s}</span></span><i></i></button>`;
function tailSheet(ds) {
  const m = S.mk[ds.c]; if (!m) return toast("One second", "Markets are still loading.");
  const a = ds.a || null, src = +ds.s, e0 = +ds.e || 0, call = (ds.k || "").startsWith("p:"), their = a && !call ? S.st[a]?.pos[ds.c] : null;
  const o = { fade: !!ds.fade, amt: db.get("amt", 100), lev: Math.min(m.lev, their ? Math.min(their.lev, 5) : 5), stop: .5, exit: !!their, mode: db.get("mode", "practice") }; const max = Math.min(m.lev, 40), side = () => o.fade ? -src : src;
  const draw = () => {
    const sd = side(), L = sd > 0;
    openD(`${shHead(a ? (o.fade ? "Fade " : "Tail ") + esc(nameOf(a)) : (L ? "Long " : "Short ") + esc(cn(ds.c)))}
    ${a ? `<div class="full seg" data-seg="fade"><button data-v="0" class="${o.fade ? "" : "on"}">Tail</button><button data-v="1" class="${o.fade ? "on" : ""}">Fade</button></div>` : ""}
    <div class="gap"><div class="big"><span class="${L ? "up" : "dn"}">${L ? "Long" : "Short"}</span> ${esc(cn(ds.c))}</div>${e0 ? `<div class="trk"><i class="bt"></i><i class="m" id="mT"></i><i class="m you" id="mY"></i></div><div class="lg"><div>${call ? "Called at" : "They got in at"}<b>${px(e0)}</b></div><div>You'd get<b data-px="${ds.c}">–</b></div></div><p id="gp" style="font-size:14px;margin-top:10px"></p>` : `<div class="lg" style="margin-top:8px"><div>Price now<b data-px="${ds.c}">–</b></div></div>`}</div>
    <div class="fl"><label class="l" for="am">Amount <span id="fr"></span></label><div class="inp"><span style="font:600 22px var(--d)">$</span><input id="am" inputmode="decimal" value="${o.amt}"></div><div class="chips" id="ac">${[25, 100, 250, 1000].map(v => `<button data-n="${v}">$${v}</button>`).join("")}</div></div>
    <div class="fl"><label class="l" for="lv">Leverage <span id="ll">${o.lev}x</span></label><input type="range" id="lv" min="1" max="${max}" value="${o.lev}"></div>
    <div class="fl"><div class="l">Stop loss <span>Closes if you lose this much</span></div><div class="chips" id="sc">${[[0, "Off"], [.25, "25%"], [.5, "50%"], [.75, "75%"]].map(v => `<button data-n="${v[0]}" class="${o.stop === v[0] ? "on" : ""}">${v[1]}</button>`).join("")}</div></div>
    ${their ? tog("ex", o.exit, "Exit when they exit", "Works while Murmur is open in a tab") : ""}
    <div id="kv"></div>
    <div class="end"><div class="full seg" data-seg="mode"><button data-v="practice" class="${o.mode === "practice" ? "on" : ""}">Practice money</button><button data-v="real" class="${o.mode === "real" ? "on" : ""}">Real USDC</button></div><button class="btn ${o.mode === "real" ? "k" : "y"} w" id="gob"></button><small>${o.mode === "real" ? "Places a real order on Hyperliquid from your wallet. You can lose the full amount." : "Live prices, fake money. Nothing leaves your wallet."}</small></div>`);
    const am = $("#am"); am.oninput = () => { o.amt = +am.value.replace(/[^\d.]/g, "") || 0; upd(); };
    $("#ac").onclick = x => { if (x.target.dataset.n) { o.amt = +x.target.dataset.n; am.value = o.amt; upd(); } }; $("#lv").oninput = x => { o.lev = +x.target.value; upd(); };
    $("#sc").onclick = x => { if (x.target.dataset.n != null) { o.stop = +x.target.dataset.n; $$("#sc button").forEach(b => b.classList.toggle("on", b === x.target)); upd(); } };
    if ($("#ex")) $("#ex").onclick = x => { o.exit = !o.exit; x.currentTarget.setAttribute("aria-checked", o.exit); };
    D.onSeg = (n, v) => { if (n === "fade") o.fade = v === "1"; else { o.mode = v; db.set("mode", v); } draw(); };
    $("#gob").onclick = async x => { const b = x.currentTarget; b.disabled = true; b.textContent = o.mode === "real" ? "Check your wallet…" : "Opening…"; db.set("amt", o.amt);
      try { const t = await placeTail({ ...o, a, coin: ds.c, side: side(), srcSide: src }); D.close(); toast(`${t.side > 0 ? "Long" : "Short"} ${cn(ds.c)} is open`, `${usd(t.amt)} at ${t.lev}x, entry ${px(t.e)}. It's in Tails.`); flock.burst(t.side); } catch (err) { toast("Not opened", err.message); if (D.open) { b.disabled = false; upd(); } } };
    S.sheet = upd; live(D);
  };
  const upd = () => {
    if (!$("#gob")) return; const p = S.mids[ds.c], sd = side(), cut = Math.min(o.stop, fullLoss(o.lev, m.lev) * .9); $("#ll").textContent = o.lev + "x"; $$("#ac button").forEach(b => b.classList.toggle("on", +b.dataset.n === o.amt));
    $("#fr").textContent = o.mode === "practice" ? usd(S.cash) + " to practice with" : S.st[S.me] ? usd(S.st[S.me].free) + " free" : "";
    if (e0) { const g = (p - e0) / e0 * 100, better = g * sd < 0, w = Math.min(46, Math.abs(g) * 12), x0 = 50 - Math.sign(g) * w / 2, x1 = 50 + Math.sign(g) * w / 2; $("#mT").style.left = x0 + "%"; $("#mY").style.left = x1 + "%"; const b = $(".trk .bt"); b.style.left = Math.min(x0, x1) + "%"; b.style.width = Math.abs(x1 - x0) + "%"; $("#gp").innerHTML = Math.abs(g) < .1 ? "You'd get nearly the same price." : `Your price is <b class="${better ? "up" : "dn"}">${Math.abs(g).toFixed(2)}% ${better ? "better" : "worse"}</b> than ${call ? "the callout" : "theirs"}.${!better && Math.abs(g) > 2 ? " Most of this move may be done." : ""}`; }
    $("#kv").innerHTML = `<div class="kv">Position size<b>${usd(o.amt * o.lev)}</b></div><div class="kv">Liquidation, roughly<b>${o.lev === 1 && sd > 0 ? "None" : px(liqPx(p, sd, o.lev, m.lev))}</b></div>${o.stop ? `<div class="kv">Stop loss at<b>${px(p * (1 - sd * cut / o.lev))}</b></div>` : ""}<div class="kv">Opening fee<b>${usd(o.amt * o.lev * FEE)}</b></div>`;
    const b = $("#gob"); if (!b.disabled) b.textContent = `${sd > 0 ? "Long" : "Short"} ${cn(ds.c)} with ${usd(o.amt, o.amt % 1 ? 2 : 0)}`;
  };
  draw();
}
function autoSheet(a) {
  const c = { amt: 50, lev: 3, mode: "practice", fade: false, ...S.auto[a] };
  const draw = () => {
    openD(`${shHead("Auto-tail " + esc(nameOf(a)))}<p class="mu">When they open a new trade, you open the same one. When they exit, you exit.</p><div class="full seg" data-seg="fade"><button data-v="0" class="${c.fade ? "" : "on"}">Tail them</button><button data-v="1" class="${c.fade ? "on" : ""}">Fade them</button></div>
    <div class="fl"><label class="l" for="am">Amount per trade</label><div class="inp"><span style="font:600 22px var(--d)">$</span><input id="am" inputmode="decimal" value="${c.amt}"></div></div><div class="fl"><label class="l" for="lv">Leverage <span id="ll">${c.lev}x</span></label><input type="range" id="lv" min="1" max="20" value="${c.lev}"></div>
    <div><div class="kv">Stop loss on every trade<b>50%</b></div><div class="kv">Most open at once<b>5 trades</b></div><div class="kv">Skips if the price already ran<b>1.5%</b></div></div><p class="warn">Keep Murmur open in a tab. Close it and auto-tail stops, including the exits.</p>
    <div class="end"><div class="full seg" data-seg="mode"><button data-v="practice" class="${c.mode === "practice" ? "on" : ""}">Practice money</button><button data-v="real" class="${c.mode === "real" ? "on" : ""}">Real USDC</button></div><button class="btn y w" id="aon">${c.on ? "Save changes" : "Turn on auto-tail"}</button>${c.on ? '<button class="btn g w" id="aoff">Turn off</button>' : ""}<small>${c.mode === "real" ? "Trades are placed without asking you each time. You can lose the full amount on each one." : "Live prices, fake money."}</small></div>`);
    $("#am").oninput = x => c.amt = +x.target.value.replace(/[^\d.]/g, "") || 0; $("#lv").oninput = x => { c.lev = +x.target.value; $("#ll").textContent = c.lev + "x"; }; D.onSeg = (n, v) => { if (n === "fade") c.fade = v === "1"; else c.mode = v; draw(); };
    $("#aon").onclick = async x => { const b = x.currentTarget; b.disabled = true; try { if (c.amt * c.lev < 10) throw new Error("Hyperliquid's smallest order is $10. Raise the amount or leverage."); if (c.mode === "real") await connect(); S.auto[a] = { ...c, on: true, since: c.on ? c.since : Date.now() }; db.set("auto", S.auto); setWatch(); D.close(); toast("Auto-tail is on", `Watching ${nameOf(a)} for the next trade.`); route(true); } catch (e) { toast("Not turned on", e.message); b.disabled = false; } };
    if ($("#aoff")) $("#aoff").onclick = () => { S.auto[a].on = false; db.set("auto", S.auto); D.close(); toast("Auto-tail is off", "Trades already open stay open."); route(true); };
  }; draw();
}
function compose(coin) {
  const o = { side: "long", c: S.mk[coin] ? coin : "", x: "" };
  const draw = () => {
    openD(`${shHead("Make a callout")}<div class="fl"><label class="l" for="cx">What are you seeing? <span id="cl">280 left</span></label><textarea id="cx" maxlength="280" placeholder="Say why, or just make the callout">${esc(o.x)}</textarea></div><div class="fl"><label class="l" for="cc2">Coin</label><div class="inp"><select id="cc2"><option value="">No coin, just a post</option>${Object.values(S.mk).sort((a, b) => b.vol - a.vol).map(m => `<option value="${esc(m.c)}" ${m.c === o.c ? "selected" : ""}>${esc(cn(m.c))}</option>`).join("")}</select></div></div>${o.c ? `<div class="full seg" data-seg="side"><button data-v="long" class="${o.side === "long" ? "on" : ""}">Long</button><button data-v="short" class="${o.side === "short" ? "on" : ""}">Short</button></div><div class="kv">Price stamped when you post<b data-px="${esc(o.c)}">–</b></div>` : ""}<div class="end"><button class="btn k w" id="cp">Post</button><small>You sign once with your wallet to post. It can't move funds.</small></div>`);
    const t = $("#cx"), left = () => $("#cl").textContent = 280 - t.value.length + " left"; t.oninput = () => { o.x = t.value; left(); }; left(); $("#cc2").onchange = e => { o.c = e.target.value; draw(); }; D.onSeg = (n, v) => { o.side = v; draw(); };
    $("#cp").onclick = async x => { const b = x.currentTarget; if (!o.x.trim() && !o.c) return toast("Write something first", "Or pick a coin to make a callout."); b.disabled = true; b.textContent = "Posting…"; try { const r = await api("post", { text: o.x, call: o.c ? { coin: o.c, side: o.side } : null }); S.posts.unshift(r.post); D.close(); toast(o.c ? "Callout posted" : "Posted"); view.name === "feed" ? paintFeed() : view.name === "callouts" ? (S.ct = "new", paintCallouts()) : location.hash = "#/p/" + r.post.id; } catch (e) { toast("Not posted", e.message); b.disabled = false; b.textContent = "Post"; } }; live(D);
  }; draw();
}

/* ---------- clicks ---------- */
document.addEventListener("click", async e => {
  const sg = e.target.closest("[data-seg] button"); if (sg) { const n = sg.parentNode.dataset.seg, v = sg.dataset.v; if (D.contains(sg)) return D.onSeg?.(n, v); if (n === "tab") { S.tab = v; mark(sg); paintFeed(); } else if (n === "win") { S.win = +v; mark(sg); paintTraders(); } else view.onSeg?.(v); return; }
  const b = e.target.closest("[data-do]"); if (!b) { const r = e.target.closest("[data-go]"); if (r && !e.target.closest("a,button")) location.hash = r.dataset.go; return; }
  const d = b.dataset, a = d.a; e.preventDefault();
  try { switch (d.do) {
    case "x": D.close(); break; case "tail": tailSheet(d); break; case "auto": autoSheet(a); break; case "compose": compose(d.c); break; case "fresh": paintFeed(); $("#feed").scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" }); break;
    case "sort": S.sort = +d.i; paintTraders(); break;
    case "follow": { const on = !S.follow.has(a); on ? S.follow.add(a) : S.follow.delete(a); db.set("follow", [...S.follow]); $$(`[data-do=follow][data-a="${a}"]`).forEach(x => x.outerHTML = followB(a)); setWatch(); if (on) { if (!S.st[a]) pull(a).catch(() => {}); toast("Following " + nameOf(a), "Their trades show up in your feed."); } break; }
    case "connect": b.disabled = true; try { await connect(); toast("Wallet connected", "You can place real trades now."); if (view.name !== "feed") route(true); } finally { b.disabled = false; } break;
    case "close": { const t = S.tails.find(t => t.id === d.id); b.disabled = true; b.textContent = "Closing…"; try { await closeTail(t); } catch (x) { b.disabled = false; b.textContent = "Close trade"; throw x; } break; }
    case "copy": await navigator.clipboard.writeText(d.v); toast("Copied"); break;
    case "rename": openD(`${shHead("Rename this trader")}<p class="mu">Only you see this name.</p><div class="inp"><input id="rn" maxlength="24" value="${esc(S.names[a] || "")}" placeholder="${esc(nameOf(a))}" aria-label="Name"></div><div class="end"><button class="btn k w" id="rs">Save name</button></div>`); $("#rs").onclick = () => { const v = $("#rn").value.trim(); v ? S.names[a] = v : delete S.names[a]; db.set("names", S.names); D.close(); route(true); }; break;
    case "reset": openD(`${shHead("Reset practice?")}<p class="mu">This clears your practice trades and history and puts the balance back to $10,000. Real trades stay.</p><div class="end"><button class="btn k w" id="rz">Reset practice</button><button class="btn g w" data-do="x">Keep it</button></div>`); $("#rz").onclick = () => { S.tails = S.tails.filter(t => t.mode === "real"); S.cash = 10000; saveT(); D.close(); route(); }; break;
    case "share": { const k = d.k, u = CFG.site + (k.startsWith("p:") ? "#/p/" : "#/e/") + k.slice(2); if (navigator.share && innerWidth < 820) await navigator.share({ url: u }).catch(() => {}); else { await navigator.clipboard.writeText(u); toast("Link copied", "Anyone who opens it can tail the trade."); } break; }
    case "reply": { const t = $("#ct"), x = t.value.trim(); if (!x) { t.focus(); break; } b.disabled = true; try { const r = await api("post", { text: x, re: d.k }); t.value = ""; S.posts.unshift(r.post); route(true); } finally { b.disabled = false; } break; }
    case "like": { const r = await api("like", { id: d.id }); const was = S.liked.has(d.id); was ? S.liked.delete(d.id) : S.liked.add(d.id); db.set("liked", [...S.liked].slice(-500)); const i = S.posts.findIndex(p => p.id === d.id); if (i > -1) S.posts[i] = r.post; view.name === "feed" ? paintFeed() : route(true); break; }
    case "report": await api("report", { id: d.id }); toast("Reported", "Posts with three reports are hidden."); break;
    case "del": openD(`${shHead("Delete this post?")}<p class="mu">Its comments go too. This can't be undone.</p><div class="end"><button class="btn k w" id="dy">Delete post</button><button class="btn g w" data-do="x">Keep it</button></div>`); $("#dy").onclick = async x => { x.currentTarget.disabled = true; try { await api("delete", { id: d.id }); S.posts = S.posts.filter(p => p.id !== d.id && p.re !== "p:" + d.id); D.close(); view.name === "feed" ? paintFeed() : route(true); } catch (err) { D.close(); toast("Not deleted", err.message); } }; break;
  } } catch (x) { toast("That didn't work", x.message); }
});
/* ---------- callouts ---------- */
const best = new Map();
async function loadBest(p) {          // furthest the price ran in the callout's favor, from real candles
  const h = best.get(p.id); if (h && Date.now() - h.at < 12e4) return; best.set(p.id, { v: h?.v, at: Date.now() });
  const age = Date.now() - p.t, [iv, ms] = age < 6 * 36e5 ? ["1m", 6e4] : age < 4 * 864e5 ? ["15m", 9e5] : ["4h", 144e5], s = p.c.side === "long" ? 1 : -1;
  try { const k = (await info({ type: "candleSnapshot", req: { coin: p.c.coin, interval: iv, startTime: p.t, endTime: Date.now() } })).filter(x => x.t >= p.t); best.set(p.id, { at: Date.now(), v: k.length ? Math.max(0, ...k.map(x => s * ((s > 0 ? +x.h : +x.l) - p.c.px) / p.c.px * 100)) : 0 }); } catch {}
}
const moveOf = p => (p.c.side === "long" ? 1 : -1) * (S.mids[p.c.coin] - p.c.px) / p.c.px * 100;
const calls = () => S.posts.filter(p => p.c && !p.re);
function callers() { const m = {}; for (const p of calls()) { const v = moveOf(p); if (!isFinite(v)) continue; const x = m[p.a] ||= { a: p.a, n: 0, w: 0, s: 0 }; x.n++; x.s += v; if (v > 0) x.w++; } return Object.values(m).sort((a, b) => b.s / b.n - a.s / a.n); }
function vCallouts() {
  document.title = "Callouts | Murmur";
  M.innerHTML = `<div class="pg"><div class="top"><div class="nm"><h1>Callouts</h1></div><button class="btn y" data-do="compose">Make a callout</button></div><p class="sub">Call a coin long or short. The price is stamped the moment you post, so nobody can fake an entry or edit a miss.</p><div class="cols"><div><div class="bar" id="cb"></div><div class="feed" id="cf"></div></div><aside class="side" id="cs2"></aside></div></div>`;
  view.onSeg = v => { S.ct = v; paintCallouts(); }; paintCallouts();
}
function paintCallouts() {
  const f = $("#cf"); if (!f) return; const cs = calls(), t = S.ct || (cs.length ? "new" : "wallets");
  $("#cb").innerHTML = seg("ct", [["new", "Newest"], ["top", "Best now"], ["wallets", "Wallet entries"]], t);
  if (t === "wallets") { const l = watch.flatMap(a => events(a).filter(e => (e.kind === "open" || e.kind === "flip") && worth(e))).sort((a, b) => b.t - a.t).slice(0, 30); f.innerHTML = `<p class="mu" style="padding:0 4px">New positions from the top wallets on your feed. These are trades, and nobody wrote them as a callout.</p>` + (l.length ? l.map(evCard).join("") : S.ready ? '<div class="card empty"><h3>No new entries</h3><p>Nobody on your feed opened a fresh position in the last day and a half.</p></div>' : '<div class="sk"></div>'.repeat(3)); }
  else { const l = t === "top" ? [...cs].sort((a, b) => moveOf(b) - moveOf(a)) : cs; f.innerHTML = l.length ? l.slice(0, 60).map(p => postCard(p)).join("") : '<div class="card empty"><h3>No callouts yet</h3><p>Be the first. Pick a coin and a side, and your record starts from that price.</p><button class="btn k" data-do="compose">Make a callout</button></div>'; }
  const c = callers().slice(0, 8);
  $("#cs2").innerHTML = `<section class="card"><h2>Best callers</h2>${c.length ? c.map((x, i) => `<a class="mini" href="#/t/${x.a}">${av(x.a, "s")}<span class="nm"><b>${esc(nameOf(x.a))}</b><span class="mu">${x.w} of ${x.n} winning</span></span><b class="${cls(x.s / x.n)}" style="font-weight:600">${pct(x.s / x.n, 1)}</b></a>`).join("") + '<p class="mu" style="font-size:13px;margin-top:8px">Average move since each callout, before leverage.</p>' : '<p class="mu">Callers get ranked here by how their callouts are doing right now.</p>'}</section>`;
  live(M); fillBest(M);
}
async function fillBest(root) { const ids = $$("[data-best]", root).slice(0, 14); for (const el of ids) { const p = S.posts.find(p => p.id === el.dataset.best); if (!p) continue; await loadBest(p); const v = best.get(p.id)?.v; if (v != null && el.isConnected) el.textContent = pct(v); } }
const mark = b => $$("button", b.parentNode).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });

/* ---------- the flock ---------- */
const flock = (() => {
  let c, g, w, h, B = [], raf = 0, ptr = null, shock = 0, dir = 0, vis = true, io, last = 0;
  const size = () => { const r = c.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1); w = r.width; h = r.height; c.width = w * k; c.height = h * k; g.setTransform(k, 0, 0, k, 0, 0); };
  const start = cv => { stop(); c = cv; g = c.getContext("2d"); size(); const n = w < 600 ? 110 : 230; B = Array.from({ length: n }, () => ({ x: w * (.55 + Math.random() * .4), y: h * (.12 + Math.random() * .4), vx: Math.random() * 2 - 1, vy: Math.random() - .5, f: Math.random() * 6.28, s: .65 + Math.random() * .75 }));
    const p = c.parentNode; p.onpointermove = e => { const r = c.getBoundingClientRect(); ptr = { x: e.clientX - r.left, y: e.clientY - r.top }; }; p.onpointerleave = () => ptr = null; addEventListener("resize", size); vis = true; io = new IntersectionObserver(e => { vis = e[0].isIntersecting; if (vis && !raf && !calm) loop(performance.now()); }); io.observe(c);
    if (calm) { for (let i = 0; i < 160; i++) step(i * 16); draw(); } else loop(performance.now()); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; io?.disconnect(); removeEventListener("resize", size); };
  function step(t) {
    const m = w < 600, tx = ptr ? ptr.x : w * (m ? .5 : .74) + Math.cos(t / 2300) * w * (m ? .3 : .2) + Math.sin(t / 5100) * w * .06, ty = ptr ? ptr.y : h * (m ? .2 : .34) + Math.sin(t / 1700) * h * (m ? .1 : .2);
    const cell = 34, G = new Map(); B.forEach(b => { const k = (b.x / cell | 0) + ":" + (b.y / cell | 0); (G.get(k) || G.set(k, []).get(k)).push(b); });
    for (const b of B) {
      let ax = 0, ay = 0, sx = 0, sy = 0, n = 0; const gx = b.x / cell | 0, gy = b.y / cell | 0;
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of G.get(gx + i + ":" + (gy + j)) || []) { if (o === b || n > 14) continue; const dx = b.x - o.x, dy = b.y - o.y, d = dx * dx + dy * dy; if (d > 1156) continue; n++; ax += o.vx; ay += o.vy; if (d < 190) { const q = 1 / (d + 6); sx += dx * q; sy += dy * q; } }
      if (n) { b.vx += (ax / n - b.vx) * .07 + sx * 1.5; b.vy += (ay / n - b.vy) * .07 + sy * 1.5; }
      const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1, pull = Math.min(.12, d / 2600 + .012); b.vx += dx / d * pull; b.vy += dy / d * pull;
      if (shock > 0) { b.vx -= dx / d * shock * .5; b.vy += -dy / d * shock * .3 - dir * shock * .5; }
      if (b.y < 10) b.vy += .2; if (b.y > h - 14) b.vy -= .25; const v = Math.hypot(b.vx, b.vy) || 1, mx = 3.3; if (v > mx) { b.vx *= mx / v; b.vy *= mx / v; } else if (v < 1.3) { b.vx *= 1.3 / v; b.vy *= 1.3 / v; }
      b.x += b.vx; b.y += b.vy; b.f += .28 + b.s * .1;
    } shock = Math.max(0, shock - .05);
  }
  function draw() { g.clearRect(0, 0, w, h); g.fillStyle = "#161b22"; for (const b of B) { const a = Math.atan2(b.vy, b.vx), z = 6.2 * b.s, k = Math.sin(b.f) * .55 + .45; g.save(); g.translate(b.x, b.y); g.rotate(a); g.beginPath(); g.moveTo(z, 0); g.quadraticCurveTo(0, -z * .22, -z * .45, -z * k); g.lineTo(-z * .12, -z * .06); g.lineTo(-z * .9, 0); g.lineTo(-z * .12, z * .06); g.lineTo(-z * .45, z * k); g.quadraticCurveTo(0, z * .22, z, 0); g.fill(); g.restore(); } }
  function loop(t) { if (!vis || !c.isConnected) { raf = 0; return; } raf = requestAnimationFrame(loop); if (t - last < 14) return; last = t; step(t); draw(); }
  return { start, stop, burst: d => { shock = 1; dir = d; } };
})();

/* ---------- go ---------- */
addEventListener("hashchange", () => { if (D.open) D.close(); route(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) loadPosts(); });
S.me = S.sess?.a || null; route(); socket();
setInterval(() => loadMk().catch(() => {}), 60000); setInterval(() => { if (!document.hidden) loadPosts(); }, 20000);
(async () => {
  await Promise.allSettled([loadMk(), loadLeaders(), loadPosts()]); S.booted = true; setWatch();
  if (["trade", "traders", "callouts"].includes(view.name)) route(true); else { paintFeed(); live(); }
  await bootFeed(); if (view.name === "trade") route(true);
})();
})();
