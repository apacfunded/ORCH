/* Murmur: social perps. Live data from Hyperliquid's public API; posts from murmur-social-api. */
(() => {
"use strict";
const CFG = { ticker: "MURMUR", ca: "", x: "", site: "https://httpss.lol/murmur/", api: "https://murmur-social-api.vercel.app/api/",
  builder: "",          // YOUR Hyperliquid wallet (0x…). Empty = no app fee is charged. Needs 100 USDC in its perps account.
  fee: 50,              // tenths of a basis point per side: 50 = 0.05%. Hyperliquid's cap for perps is 100.
  burn: 50,             // % of app fees that buys and burns the coin
  tiers: [[1e6, 25], [5e6, 10]],   // hold this many coins -> pay this fee instead
  burns: [] };          // { t: "2026-12-30", usd: 120, coins: 1500000, tx: "solana signature" }, newest first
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
const cls = v => v >= 0 ? "up" : "dn", cn = c => c.replace(/^xyz:/, "").replace(/^k(?=[A-Z])/, ""), short = a => a.slice(0, 6) + "…" + a.slice(-4);
const ago = t => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 45 ? "just now" : s < 3600 ? Math.round(s / 60) + "m ago" : s < 86400 ? Math.floor(s / 3600) + "h ago" : Math.floor(s / 86400) + "d ago"; };
const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(a);

const tierFee = bal => CFG.tiers.reduce((f, [n, x]) => bal >= n ? x : f, CFG.fee), appFee = () => CFG.builder ? tierFee(S.bal || 0) : 0, feeRate = () => FEE + appFee() / 1e5, feePct = f => +(f / 1e3).toFixed(3) + "%";
const coins = n => n >= 1e9 ? +(n / 1e9).toFixed(2) + "B" : n >= 1e6 ? +(n / 1e6).toFixed(2) + "M" : n >= 1e3 ? +(n / 1e3).toFixed(1) + "K" : String(Math.round(n || 0));

/* ---------- identity: every wallet gets a bird ---------- */
const ADJ = ["Amber","Ashen","Bold","Brisk","Cinder","Copper","Dusky","Early","Flint","Gilded","Hollow","Inky","Keen","Late","Lucky","Marsh","Misty","North","Pale","Quiet","Restless","Sable","Salt","Silver","Slate","Steady","Stray","Swift","Tawny","Umber","Wild","Winter"];
const BIRD = ["Avocet","Bittern","Bunting","Condor","Curlew","Dunlin","Egret","Falcon","Finch","Gannet","Grebe","Harrier","Heron","Hobby","Ibis","Jackdaw","Kestrel","Kite","Lapwing","Linnet","Magpie","Merlin","Osprey","Petrel","Plover","Raven","Redstart","Shrike","Skua","Swallow","Tern","Wren"];
const hx = (a, i) => parseInt(a.slice(2 + i * 2, 4 + i * 2), 16);
const nick = a => ADJ[hx(a, 3) % 32] + " " + BIRD[hx(a, 9) % 32];
const pubN = a => S.prof[a]?.n || S.kol[a]?.n || S.by[a]?.n || nick(a);      // for anything that leaves this browser: never your private names
const nameOf = a => S.names[a] || S.prof[a]?.n || S.kol[a]?.n || S.by[a]?.n || nick(a);
function av(a, s = "") {
  const h = hx(a, 1) * 360 / 256, d = hx(a, 5) % 3, f = hx(a, 7) % 2, h2 = (h + 150 + hx(a, 8) / 4) % 360;
  const crest = ["", '<path d="M30 17l2-9 5 8z"/>', '<path d="M27 18l-5-8 8 4 1-7 6 9z"/>'][d];
  return `<span class="av ${s}${S.kol[a] ? " kr" : ""}" aria-hidden="true"><svg viewBox="0 0 64 64"><rect width="64" height="64" fill="hsl(${h} 58% 82%)"/><g ${f ? 'transform="translate(64) scale(-1 1)"' : ""}><g fill="hsl(${h2} 52% 30%)"><path d="M6 64c-2-14 6-24 14-29 0-14 8-20 17-19 9 0 14 7 13 15 0 7-3 12-5 17-1 6 0 11 2 16z"/>${crest}</g><path d="M10 64c2-10 8-18 18-20-2 8-1 14 2 20z" fill="hsl(${h2} 55% 48%)"/><path d="M49 25l11 5-11 4z" fill="#ffb300"/><circle cx="41" cy="26" r="3" fill="#fff"/><circle cx="41.6" cy="26" r="1.5" fill="#11151a"/></g></svg></span>`;
}
const ci = c => { let h = 0; for (const ch of c) h = (h * 31 + ch.charCodeAt(0)) % 360; return `<span class="ci" style="background:hsl(${h} 46% 88%);color:hsl(${h} 55% 26%)" aria-hidden="true">${esc(cn(c)[0])}<img src="https://app.hyperliquid.xyz/coins/${encodeURIComponent(c)}.svg" alt="" loading="lazy" onload="this.parentNode.classList.add('k')" onerror="this.remove()"></span>`; };

/* ---------- state ---------- */
const S = { list: [], by: {}, kols: [], kol: {}, prof: {}, fol: {}, names: db.get("names", {}), follow: new Set(db.get("follow", [])), fills: Object.create(null), st: Object.create(null), stAt: {}, mids: {}, mk: Object.create(null), posts: [], liked: new Set(db.get("liked", [])),
  tails: db.get("tails", []), auto: db.get("auto", {}), done: new Set(db.get("done", [])), cash: db.get("cash", 10000), tab: "all", win: 2, sort: 0, ws: false, me: null, X: null, real: null, sess: db.get("sess", null), pend: db.get("pend", []), ord: [], bal: 0, sol: null, seen: new Set(), boot: Date.now() };
if (S.sess && S.sess.exp < Date.now()) S.sess = null;
for (const k of ["tails", "pend"]) if (!Array.isArray(S[k])) S[k] = [];
if (!Number.isFinite(S.cash)) S.cash = Math.max(0, S.tails.filter(t => t.mode === "practice").reduce((c, t) => c + (t.closed ? +t.closed.pnl || 0 : -(t.amt + t.sz * t.e * (t.fr || FEE)) || 0), 10000));   // an older version could save a broken balance

/* ---------- Hyperliquid ---------- */
let cool = 0, used = [];
const COST = { userFills: 110, userFillsByTime: 45, clearinghouseState: 2, allMids: 2, frontendOpenOrders: 20 };
const spent = () => { const t = Date.now() - 6e4; used = used.filter(x => x[0] > t); return used.reduce((a, x) => a + x[1], 0); };
async function info(body, bg) {      // bg = background: only uses spare budget, so charts and orders never wait on the feed
  for (let i = 0; ; i++) {
    if (bg) while (cool > Date.now() || spent() > 700) await sleep(500);
    used.push([Date.now(), COST[body.type] || 20]);
    const r = await fetch(HL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (r && r.ok) return r.json();
    if (r && r.status === 429) cool = Date.now() + 9000;
    if (i >= (bg ? 2 : 7)) throw new Error("Hyperliquid isn't answering. Try again in a moment.");
    await sleep(Math.min(4000, 700 * (i + 1)));
  }
}
let ws, back = 1000;
function socket() {
  ws = new WebSocket(WSS);
  ws.onopen = () => { back = 1000; S.ws = true; liveDot(); ws.send('{"method":"subscribe","subscription":{"type":"allMids"}}'); ws.send('{"method":"subscribe","subscription":{"type":"allMids","dex":"xyz"}}'); subs.forEach(x => wsSend("subscribe", x.sub)); };
  ws.onmessage = e => { let d; try { d = JSON.parse(e.data); } catch { return; } if (d.channel === "allMids") { const m = d.data.mids; for (const k in m) S.mids[k] = +m[k]; tick(); } else subs.forEach(x => x.sub.type === d.channel && (d.data.coin || d.data.s) === x.sub.coin && x.on(d.data)); };
  ws.onclose = () => { S.ws = false; liveDot(); setTimeout(socket, back); back = Math.min(back * 2, 15000); };
}
setInterval(() => ws?.readyState === 1 && ws.send('{"method":"ping"}'), 30000);
let subs = [];
const wsSend = (method, subscription) => ws?.readyState === 1 && ws.send(JSON.stringify({ method, subscription }));
const addSub = (sub, on) => { subs.push({ sub, on }); wsSend("subscribe", sub); };
const clearSubs = () => { subs.forEach(x => wsSend("unsubscribe", x.sub)); subs = []; };
async function loadMk() {          // Hyperliquid's own perps, then its stock and commodity perps (the "xyz" market)
  const put = ([m, c], st) => m.universe.forEach((u, i) => { if (u.isDelisted) return; const x = c[i], p = +(x.midPx || x.markPx); if (!p) return; S.mk[u.name] = { c: u.name, st, lev: u.maxLeverage, szd: u.szDecimals, prev: +x.prevDayPx, vol: +x.dayNtlVlm, oi: x.openInterest * x.markPx, fund: +x.funding }; S.mids[u.name] ??= p; });
  put(await info({ type: "metaAndAssetCtxs" }), false); info({ type: "metaAndAssetCtxs", dex: "xyz" }).then(r => { put(r, true); if (view.name === "trade" && view.arg.startsWith("xyz:") && T.coin !== view.arg) route(true); }).catch(() => {});
}
async function loadLeaders() {
  const c = db.get("lead3", null);
  if (c && Date.now() - c.at < 15 * 6e4) S.list = c.list, S.kols = c.kols, S.leadAt = c.at;
  else try { const r = await fetch(CFG.api + "leaders"); if (!r.ok) throw 0; const j = await r.json(); S.list = j.list; S.kols = j.kols || []; S.leadAt = Date.now(); db.set("lead3", { at: Date.now(), list: j.list, kols: S.kols }); } catch { if (c) { S.list = c.list; S.kols = c.kols; S.leadAt = c.at; } }
  S.by = Object.fromEntries([...S.list, ...S.kols.filter(k => k.d)].map(t => [t.a, t])); S.kol = Object.fromEntries(S.kols.map(k => [k.a, k]));
}
const parsePos = r => Object.fromEntries((r.assetPositions || []).map(x => x.position).filter(p => +p.szi).map(p => [p.coin, { coin: p.coin, szi: +p.szi, side: +p.szi > 0 ? 1 : -1, e: +p.entryPx, lev: p.leverage.value, cross: p.leverage.type === "cross", liq: +p.liquidationPx || 0, val: +p.positionValue, roe: +p.returnOnEquity * 100, pnl: +p.unrealizedPnl }]));
async function loadState(a, bg) { const [r, x] = await Promise.all([info({ type: "clearinghouseState", user: a }, bg), info({ type: "clearinghouseState", user: a, dex: "xyz" }, bg).catch(() => null)]); S.st[a] = { v: +r.marginSummary.accountValue + (x ? +x.marginSummary.accountValue : 0), free: +r.withdrawable, nox: !x, pos: { ...parsePos(r), ...(x ? parsePos(x) : {}) } }; S.stAt[a] = Date.now(); return S.st[a]; }
const KNOWN = new Map(), RAW = new Set();             // wallets whose fills came straight from Hyperliquid, not the shared tape
async function loadFills(a, since, bg) {
  const had = RAW.has(a) && !since ? S.fills[a] || [] : []; const from = since ?? (had.length ? had[had.length - 1].time - 5000 : Date.now() - 36 * 36e5);
  let r = await info({ type: "userFillsByTime", user: a, startTime: from, aggregateByTime: true }, bg);   // oldest first, capped at 2,000
  if (r.length >= 1990) r = await info({ type: "userFills", user: a, aggregateByTime: true }, bg), KNOWN.set(a, Math.min(...r.map(f => f.time))); else KNOWN.set(a, from);        // very busy wallet: take the newest 2,000 instead
  const m = new Map(had.map(f => [f.oid + ":" + f.time + ":" + f.px, f]));
  for (const f of r) if (/^(xyz:)?[A-Za-z0-9]+$/.test(f.coin) && /Long|Short/.test(f.dir)) m.set(f.oid + ":" + f.time + ":" + f.px, f);
  S.fills[a] = [...m.values()].sort((x, y) => x.time - y.time).slice(-2500);
  RAW.add(a); evCache.delete(a);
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
    g.t2 = f.t2 || f.time; g.sz += sz; g.ntl += sz * p; g.pnl += +f.closedPnl; g.end = sp + (f.side === "B" ? sz : -sz);
    g.kind = g.first === "cut" ? (Math.abs(g.end) < Math.max(1e-9, sz * 1e-6) ? "close" : "trim") : g.first;
  }
  for (const g of out) { g.px = g.ntl / g.sz; if (g.first === "flip" && g.end) g.ntl = Math.abs(g.end) * g.px; }      // a flip's fill also closes the old side; count only the new one
  evCache.set(a, out); return out;
}
const worth = e => { const v = S.st[e.a]?.v || S.by[e.a]?.v || 0; return e.ntl >= Math.min(25000, Math.max(300, v * .03)); };
const holding = e => { const s = S.st[e.a]; return !!s && s.pos[e.coin]?.side === e.side; };
const still = e => holding(e) && !events(e.a).some(x => x.coin === e.coin && x.t > e.t && (x.kind === "close" || x.kind === "flip"));      // the same trade, not a later one on the same side

/* which wallets we watch */
function pool() {
  const h = t => t.d[2][2] / t.v, act = S.list.filter(t => t.d[0][2] > 0);
  const named = act.filter(t => t.n && h(t) < 90).slice(0, 12), rest = act.filter(t => !named.includes(t) && h(t) < 45).slice(0, 26 - named.length);
  return [...S.kols.map(k => k.a), ...[...named, ...rest].map(t => t.a)].slice(0, 30);
}
let watch = [];
const must = () => [...new Set([...S.tails.filter(t => !t.closed && t.exit && t.a).map(t => t.a), ...Object.keys(S.auto).filter(a => S.auto[a].on)])];
function setWatch() { watch = [...new Set([...must(), ...[...S.follow].slice(0, 20), ...(taped.size ? taped : pool())])].slice(0, 46); }
async function pull(a) { await Promise.all([loadState(a, true), loadFills(a, 0, true)]); }
let taped = new Set(), tapeAt = 0, tapeOk = Date.now();
async function tape() {            // one shared snapshot of the watched wallets, refreshed for everyone at once
  const r = await fetch(CFG.api + "tape"); if (!r.ok) throw 0; const j = await r.json(), own = new Set(must()); if (j.at <= tapeAt) return []; tapeAt = j.at; tapeOk = Date.now(); taped = new Set(); const fresh = [];
  for (const w of j.w) { taped.add(w.a); if (own.has(w.a) || (view.name === "trader" && view.arg.toLowerCase() === w.a)) continue; const old = new Set(events(w.a).map(e => e.k)), had = !!S.st[w.a];
    S.st[w.a] = { v: w.v, free: w.free, pos: Object.fromEntries(w.pos.map(p => [p[0], { coin: p[0], szi: p[1], side: p[1] > 0 ? 1 : -1, e: p[2], lev: p[3], cross: !!p[4], liq: p[5], val: p[6], roe: p[7], pnl: p[8] }])) }; S.stAt[w.a] = j.at; S.fills[w.a] = w.f; RAW.delete(w.a); w.k ? KNOWN.set(w.a, w.k) : KNOWN.delete(w.a); evCache.delete(w.a);
    if (had) fresh.push(...events(w.a).filter(e => !old.has(e.k) && Date.now() - e.t2 < 6e5)); }
  return fresh;
}
const later = (...f) => f.forEach((x, i) => setTimeout(x, 30 * (i + 1)));      // one job per frame, so a slow phone never freezes
const repaint = () => { paintFeed(); later(paintSide, paintSoc); if (view.name === "callouts") paintCallouts(); if (view.name === "community") paintKols(); if (view.name === "trade" && !document.body.classList.contains("tko") && !T.drag && !T.hold?.length && watch.some(x => S.st[x]?.pos[T.coin])) route(true); };
async function bootFeed() {
  try { await tape(); setWatch(); repaint(); } catch {}
  setWatch(); const q = watch.filter(a => !S.st[a]); let n = 0;
  await Promise.all([0, 1].map(async () => { while (q.length) { await pull(q.shift()).catch(() => {}); if (++n % 3 === 0 || !q.length) repaint(); } }));
  S.ready = true; repaint(); { const e = $(".flk"); if (view.name === "trade" && e && !T.hold?.length) e.textContent = "No top traders in this one right now"; } poller();
  for (;;) { await sleep(document.hidden ? 9e4 : 32000); try { const f = await tape(); setWatch(); if (f.length) { f.forEach(e => flock.burst(e.side)); if (view.name === "feed") newItems(); } } catch {} if (taped.size && Date.now() - tapeOk > 36e4) { taped = new Set(); setWatch(); } paintSide(); paintSoc(); }      // shared feed is down: read the wallets directly
}
async function poller() {          // wallets the tape doesn't cover, and anyone you're auto-tailing, are polled directly
  for (let i = 0; ; i++) {
    const m = must(), o = watch.filter(a => !taped.has(a) && !m.includes(a)), l = m.length && (i % 2 || !o.length) ? m : o; await sleep(document.hidden && !m.length ? 15000 : 3000);
    const a = l[(i >> 1) % (l.length || 1)]; if (!a) continue;
    const before = new Set(events(a).map(e => e.k)); try { await pull(a); } catch { continue; }
    const fresh = events(a).filter(e => !before.has(e.k) && Date.now() - e.t2 < 6e5);
    if (fresh.length) { fresh.forEach(e => flock.burst(e.side)); if (view.name === "feed") newItems(); }
    const np = S.tails.filter(t => !t.closed && t.mode === "practice" && t.a === a && !(S.mids[t.coin] > 0) && !closing.has(t.id)); np.forEach(t => closing.add(t.id)); exits(a); np.forEach(t => closing.delete(t.id));   // no live price yet: try again next round
    autos(a, events(a).filter(e => Date.now() - e.t2 < 9e4));
  }
}

/* ---------- social ---------- */
async function loadPosts() { try { const r = await fetch(CFG.api + "social"); if (!r.ok) return; const j = await r.json(), n = S.posts.length ? S.posts[0].id : 0; const old = new Set(S.posts.map(p => p.id)), had = S.loadedPosts; S.prof = j.prof || {}; S.fol = j.fol || {}; S.posts = j.posts; S.loadedPosts = true; if (had) for (const p of j.posts) if (!old.has(p.id) && p.c && !p.re && S.follow.has(p.a)) { toast(`${nameOf(p.a)} made a callout`, `${p.c.side === "long" ? "Long" : "Short"} ${cn(p.c.coin)} at ${px(p.c.px)}.`); flock.burst(p.c.side === "long" ? 1 : -1); } if ((j.posts[0]?.id || 0) !== n) { if (view.name === "feed") newItems(); if (view.name === "callouts") paintCallouts(); if (view.name === "community") paintTalk(); if (view.name === "trader") paintWall(view.arg.toLowerCase()); if (view.name === "thread" && !$("#main textarea:focus")) route(true); } } catch {} }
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
    S.sess = { a, exp, sig }; if (S.X?.address && S.X.address.toLowerCase() !== a) { S.X.disconnect?.(); S.X = null; } S.me = a; db.set("sess", S.sess); nav(); return S.sess;
  } catch (e) { throw new Error(/reject|denied|4001/i.test(e?.message + e?.code) ? "You canceled the sign-in." : e?.message || "Sign-in didn't finish."); }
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
/* App fee: the wallet signs a cap once (approveBuilderFee), then every order carries the fee. Closing never depends on it. */
let feeOk = "";
async function armFee(X) {
  const f = appFee(); if (!f) return X.setBuilder(null);
  if (feeOk !== S.me) {
    const cap = await info({ type: "maxBuilderFee", user: S.me, builder: CFG.builder });
    if (+cap < CFG.fee) { toast("One more signature", `Approve Murmur's ${feePct(CFG.fee)} fee cap in your wallet. You only do this once.`); await X.approveBuilder(CFG.builder, feePct(CFG.fee)); }
    feeOk = S.me;
  }
  X.setBuilder(CFG.builder, f);
}
const NOSTOCK = "Stock perps are practice only on Murmur for now. Switch to practice money.";
async function xOrder(o) { if (o.coin.includes(":")) throw new Error(NOSTOCK); const X = await connect(); await armFee(X); return X.order(o); }
async function xClose(coin, szi, mid) {
  const X = await connect(); X.setBuilder(appFee() ? CFG.builder : null, appFee());
  try { await X.close(coin, szi, mid); } catch (e) { if (!/builder/i.test(e.message)) throw e; X.setBuilder(null); await X.close(coin, szi, mid); }
}
/* Tabs share one practice account. Before this tab acts or saves, it folds in whatever another tab has saved since: a trade only changed here keeps our version, everything else takes theirs, and cash moves by our difference, so a stale tab can't wipe newer trades. */
const KEYS = ["tails", "cash", "pend"], rawT = k => { try { return localStorage.getItem("murmur." + k); } catch { return null; } }; let seenT = {}, baseT = { cash: S.cash, m: new Map() };
const markT = () => { for (const k of KEYS) seenT[k] = rawT(k); baseT = { cash: S.cash, m: new Map(S.tails.map(t => [t.id, JSON.stringify(t)])) }; }; markT();
const sameT = (t, x) => { for (const k in t) if (!(k in x)) delete t[k]; return Object.assign(t, x); };      // keep the object: an open close or sheet may be holding it
function syncT() {
  let ch = false; if (rawT("pend") !== seenT.pend) { seenT.pend = rawT("pend"); const p = db.get("pend", []); S.pend = Array.isArray(p) ? p : []; ch = true; }
  if (rawT("tails") === seenT.tails && rawT("cash") === seenT.cash) return ch;
  const l = db.get("tails", []), theirs = Array.isArray(l) ? l : [], c = db.get("cash", 10000), cash = Number.isFinite(c) ? c : baseT.cash, mine = new Map(S.tails.map(t => [t.id, t])), out = []; let d = S.cash - baseT.cash;
  for (const x of theirs) {
    const t = mine.get(x.id), was = baseT.m.get(x.id), now = JSON.stringify(x); mine.delete(x.id); if (!t) { if (!was) out.push(x); continue; }
    if (JSON.stringify(t) === was || !was) sameT(t, x);
    else if (x.closed && now !== was) { if (t.closed && t.mode === "practice") d -= Math.max(0, t.amt + t.closed.pnl + t.sz * t.e * (t.fr || FEE)); sameT(t, x); }      // both tabs closed it: count it once
    out.push(t);
  }
  S.tails = [...[...mine.values()].filter(t => !baseT.m.has(t.id) || (t.mode === "real" && (!t.closed || JSON.stringify(t) !== baseT.m.get(t.id)))), ...out]; S.cash = cash + d;
  for (const k of KEYS) seenT[k] = rawT(k); baseT = { cash, m: new Map(theirs.map(x => [x.id, JSON.stringify(x)])) }; return true;
}
const shared = () => { if (!syncT()) return; if (S.tails.some(t => t.mode === "real" && !t.closed && !baseT.m.has(t.id))) saveT(); nav(); if (view.name === "tails") route(true); paintAcct(); };
const saveT = () => { syncT(); if (!Number.isFinite(S.cash)) S.cash = baseT.cash; S.tails = [...S.tails.filter(t => !t.closed), ...S.tails.filter(t => t.closed).sort((a, b) => b.closed.t - a.closed.t).slice(0, 100)]; db.set("tails", S.tails); db.set("cash", S.cash); markT(); nav(); };
let firing = false, actAt = 0; const again = e => { const n = Date.now(), x = n - actAt < 600 || e?.detail > 1; actAt = n; return x; };      // the second half of a double-click never places or closes anything
const maxIn = (c, lev) => Math.max(0, Math.floor(c / (1 + lev * feeRate()) * 100 - 1e-6) / 100), short$ = (amt, lev) => amt * (1 + lev * feeRate()) > S.cash;
const pnlOf = (t, p = S.mids[t.coin]) => t.side * (p - t.e) * t.sz;
const liqPx = (e, side, lev, mx) => Math.max(0, e * (1 - side * (1 / lev - 1 / (2 * mx))));
const fullLoss = (lev, mx) => (1 / lev - 1 / (2 * mx)) * lev;   // share of margin gone at liquidation

async function placeTail(o) {      // {mode,a,coin,side,srcSide,lev,amt,stop,exit,auto,key}
  const m = S.mk[o.coin], mid = S.mids[o.coin]; if (!m || !mid) throw new Error("That coin isn't trading right now.");
  let lev = Math.max(1, Math.min(o.lev, m.lev)); const cut = o.stop ? Math.min(o.stop, fullLoss(lev, m.lev) * .9) : 0;
  if (!(o.amt > 0)) throw new Error("Add an amount first.");
  if (o.amt * lev < 10) throw new Error("Hyperliquid's smallest order is $10. Raise the amount or leverage.");
  const t = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), mode: o.mode, a: o.a || null, coin: o.coin, side: o.side, src: o.srcSide || o.side, lev, amt: o.amt, exit: !!(o.exit && o.a), auto: !!o.auto, t: Date.now() }, slOf = p => o.slPx || (cut ? p * (1 - o.side * cut / lev) : 0);
  if (o.mode === "practice") {
    if (o.amt > S.cash) throw new Error(`You have ${usd(S.cash)} of practice money left.`);
    t.e = o.px || mid; t.sz = o.amt * lev / t.e; t.sl = slOf(t.e); t.tp = o.tpPx || 0; t.fr = feeRate(); S.cash -= o.amt + t.sz * t.e * t.fr;
  } else {
    if (o.coin.includes(":")) throw new Error(NOSTOCK);
    await connect(); const st = await loadState(S.me), ex = st.pos[o.coin];
    if (ex && ex.side !== o.side) throw new Error(`You already hold a ${cn(o.coin)} ${ex.side > 0 ? "long" : "short"}. Close it first, or the two would cancel out.`);
    if (o.amt > st.free + .01) throw new Error(`You have ${usd(st.free)} free on Hyperliquid. Lower the amount or deposit USDC there.`);
    const n = o.amt * (ex ? Math.min(lev, ex.lev) : lev), d = cut / lev; if (ex) { lev = t.lev = ex.lev; t.amt = n / lev; }      // adding to a trade: never more than the sheet showed
    const sl = o.slPx || (cut ? mid * (1 - o.side * Math.min(d, fullLoss(lev, m.lev) * .9 / lev)) : 0);
    const r = await xOrder({ coin: o.coin, isBuy: o.side > 0, usd: n, leverage: lev, cross: ex ? ex.cross : false, type: "market", mid, sl });
    if (!r.filled) throw new Error("The order was sent but didn't fill. Check your orders on Hyperliquid.");
    t.e = r.price; t.sz = r.size; t.sl = sl; t.fr = feeRate(); t.w = S.me;
  }
  S.tails.unshift(t); saveT(); setWatch(); return t;
}
const closing = new Set();
async function closeTail(t, why = "You closed it") {
  if (t.closed || closing.has(t.id)) return; closing.add(t.id);
  try {
    const mid = S.mids[t.coin];
    if (t.mode === "practice") { const p = Math.max(-t.amt, pnlOf(t, mid)), fr = t.fr || FEE, fee = t.sz * mid * fr; S.cash += Math.max(0, t.amt + p - fee); t.closed = { px: mid, pnl: p - fee - t.sz * t.e * fr, t: Date.now(), why }; }
    else {
      await connect(); if (t.w && t.w !== S.me) throw new Error(`Switch to wallet ${short(t.w)} to close this one.`);
      const ex = (await loadState(S.me)).pos[t.coin];
      if (ex && ex.side === t.side) { await xClose(t.coin, t.side * Math.min(t.sz, Math.abs(ex.szi)), mid); t.closed = { px: mid, pnl: pnlOf(t, mid) - (t.e + mid) * t.sz * (t.fr || FEE), t: Date.now(), why }; }
      else t.closed = { px: mid, pnl: null, t: Date.now(), why: "Already closed on Hyperliquid" };
    }
    saveT(); toast(`${cn(t.coin)} ${t.side > 0 ? "long" : "short"} closed`, (t.closed.pnl == null ? "" : sgn(t.closed.pnl) + ". ") + why + "."); if (view.name === "tails") route(true); paintAcct();
  } finally { closing.delete(t.id); }
}
let lead = false; navigator.locks ? navigator.locks.request("murmur-watch", () => { lead = true; return new Promise(() => {}); }) : lead = true;   // one tab does the automatic work
const nagged = new Set();
function exits(a) {
  if (!lead) return;
  for (const t of S.tails) if (!t.closed && t.exit && t.a === a && S.stAt[a] > t.t + 4000 && !(S.st[a].nox && t.coin.includes(":")) && S.st[a].pos[t.coin]?.side !== t.src) {
    if (t.mode === "real" && !S.X?.address) { if (!nagged.has(t.id)) { nagged.add(t.id); toast(`${nameOf(a)} left ${cn(t.coin)}`, "Open Tails and close yours. Your wallet isn't connected in this tab."); } continue; }
    closeTail(t, nameOf(a) + " exited").catch(e => { if (!nagged.has(t.id)) { nagged.add(t.id); toast("Couldn't close " + cn(t.coin), e.message); } });
  }
}
async function autos(a, evs) {
  const c = S.auto[a]; if (!lead || !c?.on) return; for (const k of db.get("done", []) || []) S.done.add(k);      // another tab may have handled these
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
    if (t.sl && t.side * (p - t.sl) <= 0) closeTail(t, "Stop loss hit"); else if (t.tp && t.side * (p - t.tp) >= 0) closeTail(t, "Take profit hit"); else if (t.side * (p - liqPx(t.e, t.side, t.lev, m.lev)) <= 0) closeTail(t, "Liquidated"); }
}

function fillPending() {          // practice limit orders
  if (!lead) return;
  for (const q of [...S.pend]) { const p = S.mids[q.coin]; if (!p || q.side * (p - q.px) > 0) continue; const poor = short$(q.amt, q.lev); S.pend = S.pend.filter(x => x !== q); db.set("pend", S.pend); seenT.pend = rawT("pend"); if (poor) { toast("Limit order dropped", `${usd(q.amt)} plus the fee is more than the ${usd(S.cash)} you have left.`); paintAcct(); continue; }
    placeTail({ ...q, mode: "practice" }).then(t => toast(`${t.side > 0 ? "Long" : "Short"} ${cn(t.coin)} filled`, `Practice limit order at ${px(t.e)}.`), e => toast("Limit order dropped", e.message)).then(() => paintAcct()); }
}

/* ---------- live numbers ---------- */
let lastTick = 0;
function tick() { const n = Date.now(); if (n - lastTick < 900) return; lastTick = n; shared(); live(); guard(); fillPending(); }
function live(r = document) {
  for (const el of $$("[data-px]", r)) { const v = px(S.mids[el.dataset.px]); if (el.textContent !== v) el.textContent = v; }
  for (const el of $$("[data-ch]", r)) { const [c, s, e] = el.dataset.ch.split(","), v = s * (S.mids[c] - e) / e * 100; el.textContent = pct(v); setC(el, v); }
  for (const el of $$("[data-tp]", r)) { const t = S.tails.find(x => x.id === el.dataset.tp); if (t) { const v = pnlOf(t); el.textContent = usd(v); setC(el, v); } }
  const eq = $("#eq", r); if (eq) eq.textContent = usd(equity());
  liveRows(); if (view.name === "trade" && r === document) { upT(); const e = $("#hpx"), v = S.mids[T.coin]; if (e && T.lp && v !== T.lp) { const k = v > T.lp ? "fu" : "fd"; e.classList.remove("fu", "fd"); e.classList.add(k); setTimeout(() => e.classList.remove(k), 260); } T.lp = v; } if (S.sheet) S.sheet(); liveVs(); if (r === document && /^(tails|callouts)$/.test(view.name)) moment();
}
const setC = (el, v) => { el.classList.toggle("up", v >= 0); el.classList.toggle("dn", v < 0); };
const equity = () => S.cash + S.tails.filter(t => !t.closed && t.mode === "practice").reduce((s, t) => s + Math.max(0, t.amt + (S.mids[t.coin] ? pnlOf(t) : 0)), 0);
const liveDot = () => $$(".live").forEach(e => { if (e.closest(".hpos")) return; e.classList.toggle("off", !S.ws); e.textContent = S.ws ? "Live from Hyperliquid" : "Reconnecting"; });

/* ---------- ui bits ---------- */
const I = { community: '<circle cx="9" cy="8" r="3.4"/><path d="M2.800 20c.6-4 3-6 6.200-6s5.600 2 6.200 6M16 5.200a3.400 3.400 0 010 6M18 14.600c1.900.8 3 2.600 3.300 5.400"/>', coin: '<circle cx="12" cy="12" r="3"/><path d="M20 8a9 9 0 00-15.500-1.500M4 3.500v3.500h3.500M4 16a9 9 0 0015.500 1.500M20 20.500V17h-3.500"/>', callouts: '<path d="M4 10v4h3l9 4.500V5.500L7 10zM19 9.500a4 4 0 010 5M8 14.500l1.500 5h2.500"/>', feed: '<path d="M4 6h16M4 12h16M4 18h9"/>', traders: '<path d="M8 4h8v5a4 4 0 01-8 0zM8 6H4.500c0 3 1.500 4.500 3.700 4.800M16 6h3.500c0 3-1.500 4.500-3.700 4.800M12 13v4M8.500 20h7"/>', trade: '<path d="M7 4v3M7 15v5M17 4v5M17 16v4"/><rect x="4.500" y="7" width="5" height="8" rx="1"/><rect x="14.500" y="9" width="5" height="7" rx="1"/>', tails: '<path d="M3 17c5 0 5-10 10-10h8M17 3l4 4-4 4"/><path d="M3 21c7 0 7-8 12-8"/>', me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.700 3.800-7 8-7s7.200 2.300 8 7"/>',
  chat: '<path d="M20 11.500a7.800 7.800 0 01-11.400 6.900L4 20l1.600-4.300A7.800 7.800 0 1120 11.500z"/>', heart: '<path d="M12 20S4 15 4 9.300A4.300 4.300 0 0112 7a4.300 4.300 0 018 2.300C20 15 12 20 12 20z"/>', share: '<path d="M12 15V4M8 7.500L12 4l4 3.500M5 13v6h14v-6"/>', find: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', bin: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>', back: '<path d="M15 5l-7 7 7 7"/>' };
const ic = n => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;
function toast(t, m) { const d = document.createElement("div"), h = D.open ? D : P.open ? P : document.body; if ($("#toasts").parentNode !== h) h.append($("#toasts")); d.className = "toast"; d.innerHTML = `<b>${esc(t)}</b>${m ? `<span>${esc(m)}</span>` : ""}`; $("#toasts").append(d); while ($("#toasts").children.length > 2) $("#toasts").firstChild.remove(); setTimeout(() => d.remove(), m && m.length > 60 ? 4600 : 3200); }
const VIEWS = [["feed", "#/", "Feed"], ["community", "#/community", "Community"], ["callouts", "#/callouts", "Callouts"], ["traders", "#/traders", "Traders"], ["trade", "#/trade", "Trade"], ["tails", "#/tails", "Tails"], ["coin", "#/coin", "Coin"]];
const setHash = h => location.hash = h;
function nav() {
  const n = S.tails.filter(t => !t.closed).length, on = v => view.name === v || (v === "traders" && view.name === "trader") || (v === "feed" && /thread|today/.test(view.name)) || (v === "community" && view.name === "vs"); document.body.dataset.v = view.name;
  $("#rail").innerHTML = `<a class="brand" href="#/"><img src="/murmur/favicon.svg" alt="">Murmur</a>${VIEWS.map(([v, h, l]) => `<a class="nv ${on(v) ? "on" : ""}" href="${h}" ${on(v) ? 'aria-current="page"' : ""}>${l}${v === "tails" && n ? `<i>${n}</i>` : ""}</a>`).join("")}<span class="sp"></span><button class="srch" data-do="pal" aria-label="Find a coin">${ic("find")}<span>Find a coin</span><kbd>/</kbd></button><a class="btn g s cb" href="#/coin">$${CFG.ticker}</a><button class="btn g s post-b" data-do="compose">Make a callout</button>${S.me ? `<a class="who" href="#/t/${S.me}">${av(S.me, "s")}<span class="nm"><b>${esc(nameOf(S.me))}</b></span></a>` : `<button class="btn k s" style="margin-left:6px" data-do="connect">Connect</button>`}`;
  $("#tabs").innerHTML = ["feed", "traders", "trade", "community", "callouts", "tails"].map(k => VIEWS.find(x => x[0] === k)).map(([v, h, l]) => `<a class="${on(v) ? "on" : ""}" href="${h}" ${on(v) ? 'aria-current="page"' : ""}>${ic(v)}${l}</a>`).join("");
}
const seg = (id, opts, cur) => `<div class="seg" data-seg="${id}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? "on" : ""}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join("")}</div>`;
const followB = a => `<button class="btn ${S.follow.has(a) ? "g" : "k"} s" data-do="follow" data-a="${a}">${S.follow.has(a) ? "Following" : "Follow"}</button>`;
const who = (a, sub, right = "") => `<div class="who"><a href="#/t/${a}" aria-label="${esc(nameOf(a))}">${av(a)}</a><a class="nm" href="#/t/${a}"><b>${esc(nameOf(a))}</b><span>${sub}</span></a>${right}</div>`;
const actions = (k, like, tail) => { const n = replies(k).length, h = k.startsWith("p:") ? "#/p/" + k.slice(2) : "#/e/" + k.slice(2); return `<div class="acts">${tail}<span class="sp"></span>${like}<a class="ic" href="${h}" aria-label="Comments${n ? ", " + n : ""}" title="Comments">${ic("chat")}${n || ""}</a><button class="ic" data-do="share" data-k="${esc(k)}" aria-label="Share" title="Share">${ic("share")}</button></div>`; };
const tailBtns = (a, coin, side, e, key, k = "t") => `<button class="btn ${k} s" data-do="tail" data-a="${a}" data-c="${coin}" data-s="${side}" data-e="${e}" data-k="${esc(key)}">Tail</button><button class="btn g s" data-do="tail" data-fade="1" data-a="${a}" data-c="${coin}" data-s="${side}" data-e="${e}" data-k="${esc(key)}">Fade</button>`;
/* sparklines: the last 24h of a coin, with a dot where the trade happened */
const spark = new Map(); let spQ = [], spOn = false;
async function pumpSpark() { if (spOn) return; spOn = true; while (spQ.length) { const c = spQ.shift(), h = spark.get(c); if (h && Date.now() - h.at < 3e5) continue; try { const r = await info({ type: "candleSnapshot", req: { coin: c, interval: "15m", startTime: Date.now() - 30 * 36e5, endTime: Date.now() } }, true); spark.set(c, { at: Date.now(), d: r.map(k => [k.t, +k.c]) }); $$(`[data-spk^="${c},"]`).forEach(drawSpark); await sleep(120); } catch {} } spOn = false; }
const spObs = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; spObs.unobserve(e.target); drawSpark(e.target); }), { rootMargin: "200px" }) : null;
const watchSparks = r => $$("[data-spk]:empty", r).forEach(e => spObs ? spObs.observe(e) : drawSpark(e));
function drawSpark(el) {
  const [c, t, e, s] = el.dataset.spk.split(","), h = spark.get(c); if (!h) { if (!spQ.includes(c)) spQ.push(c); pumpSpark(); return; }
  const now = Date.now(), t0 = Math.max(h.d[0]?.[0] || 0, Math.min(+t - 2 * 36e5, now - 5 * 36e5)), d = [...h.d.filter(x => x[0] >= t0), [now, S.mids[c]]].filter(x => x[1]); if (d.length < 3) return;
  const v = [...d.map(x => x[1]), +e], lo = Math.min(...v), hi = Math.max(...v), W = 600, H = 58, X = x => (x - d[0][0]) / (now - d[0][0]) * W, Y = y => H - 6 - (y - lo) / (hi - lo || 1) * (H - 12), after = d.filter(x => x[0] >= +t), P = a => a.map(x => X(x[0]).toFixed(1) + " " + Y(x[1]).toFixed(1)).join("L"), win = s * (S.mids[c] - e) >= 0, col = win ? "var(--up)" : "var(--dn)", ex = Math.max(0, X(+t)), seg2 = [[Math.max(+t, d[0][0]), +e], ...after];
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="M${P(seg2)}L${W} ${Y(+e)}L${ex} ${Y(+e)}Z" fill="${col}" opacity=".16"/><path d="M${P(d)}" fill="none" stroke="var(--line2)" stroke-width="2" vector-effect="non-scaling-stroke"/><path d="M${P(seg2)}" fill="none" stroke="${col}" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><path d="M${ex} ${Y(+e)}H${W}" stroke="var(--mu)" stroke-width="1" stroke-dasharray="2 5" vector-effect="non-scaling-stroke"/></svg><span aria-hidden="true" style="position:absolute;width:10px;height:10px;border-radius:50%;background:var(--ac);left:calc(${ex / W * 100}% - 5px);top:${Y(+e) - 5}px"></span>`;
}
/* plain words for a trade. A trim only "took profit" if it made money. */
function evSay(e) {
  const sd = `<em class="${e.side > 0 ? "up" : "dn"}" style="font-style:normal">${e.side > 0 ? "long" : "short"}</em>`, c = esc(cn(e.coin));
  return { open: `Went ${sd} on ${c}`, flip: `Flipped ${sd} on ${c}`, add: `Added to ${c} ${sd}`, trim: e.pnl > .005 ? `Took some profit on ${c} ${sd}` : e.pnl < -.005 ? `Cut some of ${c} ${sd} at a loss` : `Trimmed ${c} ${sd}`, close: `Closed ${c} ${sd}` }[e.kind];
}
function evCard(e) {
  const L = e.side > 0, t = S.by[e.a], inn = e.kind === "open" || e.kind === "add" || e.kind === "flip", h = inn && still(e), pos = h && S.st[e.a].pos[e.coin], c = esc(cn(e.coin)), say = evSay(e);
  return `<article class="post" data-id="${esc(e.k)}"><a href="#/t/${e.a}" aria-label="${esc(nameOf(e.a))}">${av(e.a)}</a><div style="min-width:0"><div class="ln"><a href="#/t/${e.a}" style="min-width:0">${nmB(e.a)}</a><span>${ago(e.t2)}</span>${t ? `<span class="opt">${sgn(t.d[2][0])} this month</span>` : ""}</div>
  <div class="say"><h3>${say}</h3><div class="n">${inn ? `<b data-ch="${e.coin},${e.side},${e.px}">–</b>` : `<b class="${cls(e.pnl)}">${sgn(e.pnl)}</b><span>before fees</span>`}</div></div>
  <div class="facts"><span><b>${big(e.ntl)}</b> at <b>${px(e.px)}</b></span><span>now <b data-px="${e.coin}">–</b></span>${pos ? `<span><b>${pos.lev}x</b> leverage</span>` : ""}${inn && !h ? "<span>They're out now</span>" : ""}${isKol(e.a) && !S.prof[e.a] ? `<span>${tagK(e.a)}</span>` : ""}</div>
  ${inn ? `<div class="spk" data-spk="${e.coin},${e.t},${e.px},${e.side}"></div>` : ""}
  ${actions(e.k, "", h ? tailBtns(e.a, e.coin, e.side, e.px, e.k) : `<a class="btn g s" href="#/trade/${e.coin}">Trade ${c}</a>`)}</div></article>`;
}
function postCard(p, inThread) {
  const c = p.c, s = c && (c.side === "long" ? 1 : -1), mine = S.me === p.a, k = "p:" + p.id, co = c && esc(c.coin);
  const like = `<button class="ic ${S.liked.has(p.id) ? "on" : ""}" data-do="like" data-id="${esc(p.id)}" aria-label="Like${p.l ? `, ${p.l} like${p.l > 1 ? "s" : ""}` : ""}" title="Like" aria-pressed="${S.liked.has(p.id)}">${ic("heart")}${p.l || ""}</button>` + (mine ? `<button class="ic" data-do="del" data-id="${esc(p.id)}" aria-label="Delete" title="Delete">${ic("bin")}</button>` : `<button class="ic" data-do="report" data-id="${esc(p.id)}" aria-label="Report" title="Report">${ic("flag")}</button>`);
  return `<article class="post" data-id="${esc(k)}"><a href="#/t/${p.a}" aria-label="${esc(nameOf(p.a))}">${av(p.a)}</a><div style="min-width:0"><div class="ln"><a href="#/t/${p.a}" style="min-width:0">${nmB(p.a)}</a><span>${ago(p.t)}</span>${c ? '<span class="tagx" style="background:var(--ac);color:var(--ink)">Callout</span>' : ""}</div>${p.x ? `<p class="txt">${esc(p.x)}</p>` : ""}${c ? `<div class="say"><h3>Calling <em class="${s > 0 ? "up" : "dn"}" style="font-style:normal">${s > 0 ? "long" : "short"}</em> on ${esc(cn(c.coin))}</h3><div class="n"><b data-ch="${co},${s},${+c.px}">–</b></div></div><div class="facts"><span>called at <b>${px(c.px)}</b></span><span>now <b data-px="${co}">–</b></span><span>best so far <b data-best="${esc(p.id)}">–</b></span></div><div class="spk" data-spk="${co},${+p.t},${+c.px},${s}"></div>` : ""}${p.re && inThread ? `<div class="acts"><span class="sp"></span>${like}</div>` : actions(k, like, c ? tailBtns(p.a, co, s, +c.px, k) : "")}</div></article>`;
}

/* ---------- views ---------- */
const view = { name: "", arg: "" }, M = $("#main");
let chart = null, acctT = 0; const killChart = () => { if (chart) { chart.remove(); chart = null; } clearSubs(); clearTimeout(acctT); };
function route(keep) {
  let [, n = "", ...r] = location.hash.split("/"); try { r = r.map(decodeURIComponent); } catch { r = []; }
  const y = scrollY; killChart(); flock.stop();
  view.name = { "": "feed", community: "community", callouts: "callouts", traders: "traders", t: "trader", trade: "trade", tails: "tails", coin: "coin", p: "thread", e: "thread", vs: "vs", today: "today" }[n] || "feed"; view.arg = r.join("/"); view.k = n; const id = view.id = {};
  nav(); ({ feed: vFeed, community: vCommunity, callouts: vCallouts, traders: vTraders, trader: vTrader, trade: vTrade, tails: vTails, coin: vCoin, thread: vThread, vs: vVs, today: vToday })[view.name](id); live(); liveDot();
  if (keep) scrollTo(0, y); else { scrollTo(0, 0); }
}
function vFeed() {
  const deep = scrollY > 400;
  document.title = "Murmur | Social perps trading";
  M.innerHTML = `<section class="hero" id="hero"><canvas id="sky" aria-hidden="true"></canvas><div class="in"><div class="hh"><h1>Trade with the flock</h1><p>Watch top traders' real positions live. Copy them or bet against them with practice money.</p></div><div class="hr"><div class="hb" id="hb" aria-hidden="true"></div><p class="hm" id="hm">Reading top traders' positions</p><div class="hkey"><span class="hside" id="hl"><i class="kb up"></i><span>Green birds are long money</span></span><span class="hside" id="hs"><i class="kb dn"></i><span>Red birds are short money</span></span></div></div><div id="hp"></div><div class="row hcta"><a class="btn k" id="hgo" href="#/trade">Trade perps</a><button class="btn g" data-do="compose">Make a callout</button></div></div><div class="hchips"><p class="hct">Pick a coin and the flock writes it</p><div id="hc"></div></div></section>
  <section class="h2h" id="h2h"></section><div class="cols feedc"><div><div id="rcp"></div><div class="bar">${seg("tab", [["all", "For you"], ["big", "Big names"], ["follow", "Following"], ["calls", "Callouts"], ["wins", "Big closes"]], S.tab)}<span class="live opt"></span></div><div id="new"></div><div class="feed fs" id="feed"></div></div><aside class="side" id="side"></aside></div><section class="eve" id="eve"></section>`;
  S.hp = S.hl = null; flock.start($("#sky")); paintFeed(); paintSide(); deep ? paintSoc() : later(paintSoc);
}
function paintHero() {        // the flock writes the picked coin's split; the same words sit under it as plain text
  if (!$("#hero")) return; const all = crowd(); if (!all.length) { $("#hc").innerHTML = ""; return; } const put = (el, h) => { if (el._h === h) return false; el._h = h; el.innerHTML = h; return true; };
  if (!S.ready || !S.hl) S.hl = all.slice(0, 9).map(x => x.c); const cr = S.hl.map(k => all.find(x => x.c === k)).filter(Boolean);      // once loaded, the order holds still, so nothing moves under your thumb
  const c = all.find(x => x.c === S.hc) || cr[0] || all[0]; S.hc = c.c; const hold = watch.map(a => ({ a, p: S.st[a]?.pos[c.c] })).filter(x => x.p).sort((x, y) => isKol(y.a) - isKol(x.a) || y.p.val - x.p.val), ls = hold.filter(x => x.p.side > 0), ss = hold.filter(x => x.p.side < 0), w = n => n + (n === 1 ? " trader" : " traders");
  const r = c.l / (c.l + c.s || 1), L = r >= .5, pc = (L ? r : 1 - r) * 100, fig = Math.round(pc) + "% " + (L ? "long" : "short"), nm = esc(cn(c.c)), x = S.ready && S.hp?.c === c.c && hold.find(h => h.a === S.hp.a) || hold[0]; S.hp = x && { c: c.c, a: x.a };
  put($("#hm"), `Top traders' money on <b>${nm}</b> is <b class="${L ? "up" : "dn"}">${fig}</b>.`);
  put($("#hl"), `<i class="kb up"></i><span>Green is long: <b>${big(c.l)}</b> from ${w(ls.length)}</span>`); put($("#hs"), `<i class="kb dn"></i><span>Red is short: <b>${big(c.s)}</b> from ${w(ss.length)}</span>`);
  $("#hgo").href = "#/trade/" + c.c; $("#hgo").textContent = "Trade " + cn(c.c);
  put($("#hc"), cr.map(x => { const q = x.l / (x.l + x.s || 1), u = q >= .5; return `<button data-do="hc" data-c="${esc(x.c)}" class="${x.c === c.c ? "on" : ""}" aria-pressed="${x.c === c.c}">${ci(x.c)}<b>${esc(cn(x.c))}</b><span class="split"><i style="width:${(q * 100).toFixed(1)}%"></i></span><span class="hq ${u ? "up" : "dn"}">${Math.round((u ? q : 1 - q) * 100)}% ${u ? "long" : "short"}</span><span class="hd">${big(x.l + x.s)}</span></button>`; }).join(""));
  if (x) {
    const p = x.p, U = p.side > 0, m = S.mk[c.c], lev = Math.max(1, Math.min(p.lev, 5, m.lev)), am = Math.min(100, Math.max(25, Math.floor(S.cash))), cut = Math.min(.5, fullLoss(lev, m.lev) * .9);
    if (put($("#hp"), `<div class="hpos"><div class="who"><a href="#/t/${x.a}" aria-label="${esc(nameOf(x.a))}">${av(x.a)}</a><a class="nm" href="#/t/${x.a}">${nmB(x.a)}<span>${isKol(x.a) || S.prof[x.a] ? tagK(x.a) : "Top wallet on Hyperliquid"}</span></a><span class="live">${Date.now() - S.stAt[x.a] > 6e5 ? "As of " + clock(S.stAt[x.a]) : "Open now"}</span></div><div class="hv"><p><em class="${U ? "up" : "dn"}">${U ? "Long" : "Short"}</em> ${nm}</p><b>${big(p.val)}</b></div><p class="hf"><span>${p.lev}x leverage</span><span>in at <b>${px(p.e)}</b></span><span><b data-ch="${esc(c.c)},${p.side},${p.e}">–</b> since</span></p><div class="row">${tailBtns(x.a, esc(c.c), p.side, p.e, "", "y")}<small>Tail copies it. Fade bets against it.</small></div><p class="hw">Example: tail with ${usd(am, 0)} of practice money, <b class="up">+${usd(am * lev * .01)}</b> for each 1% ${U ? "up" : "down"}, stopped out near <b class="dn">${usd(-am * cut, 0)}</b>.</p></div>`)) live($("#hp"));
  } else put($("#hp"), "");
  flock.say(innerWidth < 820 && cn(c.c).length > 5 ? [cn(c.c)] : [cn(c.c), fig], r);      // on a phone a long name takes the whole flock; the split is in the line under it
}
/* ---------- birds that are data: one bird per open trade ---------- */
const openB = (a, p) => ({ id: p.coin, side: p.side, val: p.val, lev: p.lev, s: cn(p.coin), t: `${p.side > 0 ? "Long" : "Short"} ${cn(p.coin)}, ${big(p.val)} at ${p.lev}x`, go: () => tailSheet({ a, c: p.coin, s: p.side, e: p.e }) });
const birdsOf = a => Object.values(S.st[a]?.pos || {}).filter(p => S.mk[p.coin] && p.val > 0).map(p => openB(a, p));
const birdsIn = c => watch.map(a => ({ a, p: S.st[a]?.pos[c] })).filter(x => x.p).map(({ a, p }) => ({ ...openB(a, p), id: a, s: nameOf(a), t: `${nameOf(a)}, ${p.side > 0 ? "long" : "short"} ${big(p.val)} at ${p.lev}x` }));
const FLY = {
  a: k => ({ l: birdsOf(k), o: { names: 1, gap: 150, big: 17 } }), r: k => ({ l: birdsOf(k), o: { gap: 46, big: 13 } }), b: k => ({ l: birdsOf(k), o: { names: 1, gap: 150, big: 26 } }), c: k => ({ l: birdsIn(k), o: { gap: 84, big: 14 } }), n: k => ({ l: birdsIn(k), o: { names: 1, gap: 120, big: 16 } }),
  all: () => ({ l: watch.flatMap(a => Object.values(S.st[a]?.pos || {}).filter(p => S.mk[p.coin]).map(p => ({ ...openB(a, p), id: a + p.coin, t: `${nameOf(a)}, ${p.side > 0 ? "long" : "short"} ${cn(p.coin)} ${big(p.val)}` }))).sort((x, y) => y.val - x.val).slice(0, innerWidth < 820 ? 36 : 80), o: { gap: 30, big: 12 } })
};
const fly = (r = document) => $$("canvas[data-fly]", r).forEach(c => { const [k, v] = [c.dataset.fly.split("|")[0], c.dataset.fly.split("|")[1]], q = FLY[k](v); Scene.trail(c, q.l, q.o); });
const flyC = (k, v, cls = "") => `<canvas class="trl ${cls}" data-fly="${k}|${esc(v)}" aria-hidden="true"></canvas>`;
const sideN = l => { const n = l.filter(x => x.side > 0).length, m = l.length - n; return [n && `${n} long`, m && `${m} short`].filter(Boolean).join(", "); };
/* one quiet line of birds at the top of Tails, Callouts and Traders, each from that page's own numbers */
const bend = v => Math.sign(v) * (.16 + .84 * (1 - Math.exp(-Math.abs(v))));
function moment() {
  const c = $("#mom"), t = $("#momt"); if (!c) return; let p = [], h = "";
  if (view.name === "tails") {
    const o = S.tails.filter(x => !x.closed && S.mids[x.coin] > 0); p = o.map(x => { const q = pnlOf(x) / x.amt * 100; return { id: x.id, v: bend(q / 25), z: 6 + Math.min(9, Math.log10(Math.max(10, x.amt * x.lev)) * 2), c: x.side > 0 ? 1 : 2, s: cn(x.coin), t: `${x.side > 0 ? "Long" : "Short"} ${cn(x.coin)}, ${pct(q, 1)}` }; });
    const up = p.filter(x => x.v > 0).length; h = o.length ? `<b>${o.length} of your birds ${o.length > 1 ? "are" : "is"} out.</b> Above the line is ahead, below is behind: ${up} ahead, ${o.length - up} behind.` : "<b>No birds out yet.</b> Tail a trade and yours flies here, above the line while you're ahead.";
  } else if (view.name === "callouts") {
    const cs = calls().filter(x => isFinite(moveOf(x))).slice(0, 40), ent = cs.length ? [] : watch.flatMap(a => events(a).filter(e => (e.kind === "open" || e.kind === "flip") && Date.now() - e.t < 36 * H && worth(e) && S.mids[e.coin] > 0)).sort((a, b) => b.t - a.t).slice(0, 40), l = cs.length ? cs.map(x => ({ id: x.id, m: moveOf(x), side: x.c.side === "long" ? 1 : -1, n: nameOf(x.a), coin: x.c.coin, go: () => location.hash = "#/p/" + x.id })) : ent.map(e => ({ id: e.k, m: e.side * (S.mids[e.coin] - e.px) / e.px * 100, side: e.side, n: nameOf(e.a), coin: e.coin, go: () => location.hash = "#/e/" + e.k.slice(2) }));
    p = l.reverse().map((x, i) => ({ id: x.id, x: l.length > 6 ? (i + .5) / l.length : null, v: bend(x.m / 3), z: 10, c: x.side > 0 ? 1 : 2, s: cn(x.coin), t: `${x.n}, ${x.side > 0 ? "long" : "short"} ${cn(x.coin)} ${pct(x.m, 1)}`, go: x.go })); const up = p.filter(x => x.v > 0).length;
    h = !l.length && !S.ready ? "Checking who's ahead" : !l.length ? "<b>No calls in the air.</b> The first one flies here." : `<b>${up} of ${l.length} ${cs.length ? `callout${l.length > 1 ? "s" : ""}` : "new wallet entries"} ${up === 1 ? "is" : "are"} ahead right now.</b> The line is the price each one started at.`;
  } else {
    const w = S.win, l = [...S.list].sort((a, b) => b.d[w][0] - a.d[w][0]).slice(0, innerWidth < 820 ? 44 : 80).sort((a, b) => a.v - b.v), up = l.filter(x => x.d[w][0] > 0).length; p = l.map((x, i) => ({ id: x.a, x: (i + .5) / l.length, v: bend(x.d[w][1] * 2.2), z: 5 + Math.min(8, Math.log10(Math.max(10, x.v)) * 1.05 - 2), c: x.d[w][0] >= 0 ? 1 : 2, s: "", t: `${nameOf(x.a)}, ${sgn(x.d[w][0])}`, go: () => location.hash = "#/t/" + x.a }));
    h = l.length ? `<b>${up} of these ${l.length} wallets made money over ${w === 3 ? "all time" : "the last " + WIN[w]}.</b> Higher is a better return. Accounts grow from left to right.` : "";
  }
  Scene.line(c, p, { names: view.name !== "traders" && p.length < 15, gap: 170, fit: 1 }); c.parentNode.classList.toggle("none", !p.length); if (t._h !== h) { t._h = h; t.innerHTML = h; }
}
const momH = '<div class="mom"><canvas class="trl" id="mom" aria-hidden="true"></canvas><p id="momt"></p></div>';
function paintEve() {             // the last stretch of a page: dusk, and everyone's trades on one line
  const e = $("#eve"); if (!e) return; const cr = crowd(), l = cr.reduce((n, x) => n + x.l, 0), t = cr.reduce((n, x) => n + x.l + x.s, 0), n = cr.reduce((n, x) => n + x.n, 0); if (!n) { e.innerHTML = ""; return; } const r = l / t, h = `<h2>${big(t)} in the air right now</h2><p>${n} open trades from ${watch.filter(a => Object.keys(S.st[a]?.pos || {}).length).length} watched wallets. ${Math.round((r >= .5 ? r : 1 - r) * 100)}% of the money is ${r >= .5 ? "long" : "short"}. These are the biggest.</p>`;
  if (!$("canvas", e)) { e.innerHTML = `<div class="et"></div>${flyC("all", "")}<button class="btn g s" data-do="top">Back to the top</button>`; } const x = $(".et", e); if (x._h !== h) { x._h = h; x.innerHTML = h; } fly(e);
}
function items() {
  let ev = [];
  for (const a of watch) { let run = 0; const es = events(a).filter(worth).reverse(); for (const e of es) { if (S.tab === "wins" ? e.pnl > 2000 && /close|trim/.test(e.kind) : S.tab === "follow" || run++ < 7) ev.push({ t: e.t2, e }); } }
  if (S.tab === "big") { const n = {}; ev = [...ev].sort((p, q) => q.e.t2 - p.e.t2).filter(x => isKol(x.e.a) && (n[x.e.a] = (n[x.e.a] || 0) + 1) <= 5); } if (S.tab === "follow") ev = ev.filter(x => S.follow.has(x.e.a)); if (S.tab === "calls") ev = [];
  let ps = S.posts.filter(p => !p.re).map(p => ({ t: p.t, p }));
  if (S.tab === "follow") ps = ps.filter(x => S.follow.has(x.p.a) || x.p.a === S.me); if (S.tab === "wins") ps = []; if (S.tab === "big") ps = ps.filter(x => isKol(x.p.a) || S.prof[x.p.a] && (S.fol[x.p.a] || 0) > 50);
  const all = [...ev, ...ps]; const seen1 = {}; const thin = l => S.tab !== "all" && S.tab !== "big" ? l : l.filter(x => { if (!x.e) return true; const k = x.e.a + x.e.coin; if (seen1[k] && seen1[k] - x.t < 72e5) return false; seen1[k] = x.t; return true; }); return thin(S.tab === "wins" ? all.filter(x => Date.now() - x.t < 36 * 36e5).sort((a, b) => b.e.pnl - a.e.pnl) : all.sort((a, b) => b.t - a.t)).slice(0, 60);
}
const idOf = x => x.e ? x.e.k : "p:" + x.p.id;
function paintFeed() {
  const f = $("#feed"); if (!f) return; const l = items(), first = !S.seen.size;
  if (!l.length) {
    const E = { big: ["Nothing from the big names yet", "Their trades land here as soon as they make one.", '<a class="btn k" href="#/community">See who\'s on here</a>'], follow: ["Nobody here yet", "Follow a few traders and their trades land here.", '<a class="btn k" href="#/traders">Find traders</a>'], calls: ["Make the first callout", "Pick a coin and a side. The price is recorded when you post, and your record starts there.", '<button class="btn k" data-do="compose">Make a callout</button>'], all: ["No trades to show", "Hyperliquid isn't sending trades right now. This retries by itself.", ""], wins: ["No big closes yet", "Closed trades worth over $2K show up here.", ""] }[S.tab];
    f.innerHTML = !S.ready && S.tab !== "calls" && !(S.tab === "follow" && !S.follow.size) ? '<div class="sk"></div>'.repeat(4) : `<div class="empty"><h3>${E[0]}</h3><p>${E[1]}</p>${E[2]}</div>`; return;
  }
  const gaps = S.tab === "all" || S.tab === "big" ? crowd().filter(x => x.c !== S.hc && x.n > 1).slice(0, 4) : [], at = [4, 11, 20, 31];      // clear sky between the cards, with one true thing in it
  f.innerHTML = l.map((x, i) => { const g = gaps[at.indexOf(i)]; return (g ? skyGap(g) : "") + (x.e ? evCard(x.e) : postCard(x.p)); }).join(""); later(() => fly(f), paintEve);
  if (S.ready) { for (const x of l) if (!S.seen.has(idOf(x))) { if (!first) $(`[data-id="${CSS.escape(idOf(x))}"]`, f)?.classList.add("new"); S.seen.add(idOf(x)); } }
  $("#new").innerHTML = ""; live(f); fillBest(f); watchSparks(f);
}
function skyGap(x) { const q = x.l / (x.l + x.s), L = q >= .5, c = esc(cn(x.c)); return `<div class="brk"><p><b>${x.n} traders hold ${c}</b>${[x.l && big(x.l) + " long", x.s && big(x.s) + " short"].filter(Boolean).join(", ")}</p>${flyC("c", x.c)}<a class="btn g s" href="#/trade/${esc(x.c)}">Trade ${c}</a></div>`; }
function newItems() { const top = $("#feed")?.getBoundingClientRect().top; if (top == null) return; if (top > 60) return paintFeed(); const n = items().filter(x => !S.seen.has(idOf(x))).length; if (n) $("#new").innerHTML = `<button class="btn y s pill" data-do="fresh">${n} new</button>`; }
function crowd() {
  const c = {}; for (const a of watch) for (const p of Object.values(S.st[a]?.pos || {})) { if (!S.mk[p.coin]) continue; const x = c[p.coin] ||= { c: p.coin, l: 0, s: 0, n: 0 }; x[p.side > 0 ? "l" : "s"] += p.val; x.n++; }
  return Object.values(c).sort((a, b) => b.n - a.n || b.l + b.s - a.l - a.s);
}
function paintSide() {
  const s = $("#side"); if (!s) return; paintHero(); const c = crowd().slice(0, 6);
  s.innerHTML = `<section class="crowd"><h2>What the flock holds</h2>${c.length ? c.map(x => { const r = x.l / (x.l + x.s) * 100; return `<a href="#/trade/${x.c}"><div class="r">${ci(x.c)}<b>${esc(cn(x.c))}</b><span class="${r >= 50 ? "up" : "dn"}">${r >= 50 ? r.toFixed(0) + "% long" : (100 - r).toFixed(0) + "% short"}</span></div><div class="split"><i style="width:${r}%"></i></div></a>`; }).join("") : '<div class="sk"></div>'}</section>
  <section><h2>Best this week</h2>${[...S.list].sort((a, b) => b.d[1][0] - a.d[1][0]).slice(0, 5).map(t => `<a class="mini" href="#/t/${t.a}">${av(t.a, "s")}<span class="nm">${nmB(t.a)}</span><b class="up" style="font-weight:600">${sgn(t.d[1][0])}</b></a>`).join("")}</section>${coinCard()}`;
}
const coinCard = () => `<section class="card coin"><h2>$${CFG.ticker}</h2><p>${CFG.ca ? "The official coin. Check the address before you buy." : "The contract address gets posted here first. Don't trust an address from anywhere else."}</p>${CFG.ca ? `<button class="ca" data-do="copy" data-v="${CFG.ca}"><span>${short(CFG.ca)}</span>Copy</button>` : '<div class="ca">Not live yet</div>'}<a class="btn y s w" style="margin-top:10px" href="#/coin">How the flywheel works</a>${CFG.x ? `<a class="btn y s w" style="margin-top:10px" href="${CFG.x}" target="_blank" rel="noopener">Follow on X</a>` : ""}</section>`;

const WIN = ["24 hours", "7 days", "30 days", "All time"];
function vTraders() {
  document.title = "Traders | Murmur";
  M.innerHTML = `<div class="pg"><h1>Traders</h1><p class="sub">Active, profitable wallets from Hyperliquid's public leaderboard, with market-making bots filtered out. Unnamed wallets get a bird name.</p>${momH}<div class="row" style="margin-bottom:14px"><label class="find">${ic("find")}<input id="q" placeholder="Name or 0x wallet" autocomplete="off" spellcheck="false" aria-label="Find a trader"></label>${seg("win", WIN.map((w, i) => [i, w]), S.win)}</div><div class="pod" id="pod"></div><div class="ov" id="tl"></div></div>`;
  const q = $("#q"); q.oninput = paintTraders; q.onkeydown = e => { const v = q.value.trim(); if (e.key === "Enter" && isAddr(v)) location.hash = "#/t/" + v.toLowerCase(); }; paintTraders();
}
async function podium(l) {
  const el = $("#pod"); if (!el) return; const w = S.win, key = l.map(x => x.a).join() + w; if (el._k === key) return; el._k = key;
  el.innerHTML = l.map((x, i) => `<a href="#/t/${x.a}"><div class="who">${av(x.a)}<span class="nm">${nmB(x.a)}<span>${["First", "Second", "Third"][i]} by profit</span></span></div><b class="p ${cls(x.d[w][0])}">${sgn(x.d[w][0])}</b><span class="mu">${pct(x.d[w][1] * 100, 0)} on ${big(x.v)}</span><svg class="e" data-eq="${x.a}" viewBox="0 0 300 64" preserveAspectRatio="none"></svg></a>`).join("");
  for (const x of l) try { const h = Object.fromEntries(await info({ type: "portfolio", user: x.a }, true))[["day", "week", "month", "allTime"][w]].pnlHistory.map(q => +q[1]), lo = Math.min(...h), hi = Math.max(...h), p = h.map((v, i) => (i / (h.length - 1) * 300).toFixed(1) + " " + (58 - (v - lo) / (hi - lo || 1) * 52).toFixed(1)).join("L"), g = $(`[data-eq="${x.a}"]`, el); if (g) g.innerHTML = `<path d="M${p}L300 64L0 64Z" fill="var(--up)" opacity=".16"/><path d="M${p}" fill="none" stroke="var(--up)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`; } catch {}
}
function paintTraders() {
  const t = $("#tl"); if (!t) return; moment(); const q = ($("#q").value || "").trim().toLowerCase(), w = S.win;
  if (isAddr(q)) { t.innerHTML = `<div class="who">${av(q)}<span class="nm"><b>${esc(nameOf(q))}</b><span>${short(q)}</span></span><a class="btn k s" href="#/t/${q}">View wallet</a></div>`; return; }
  if (!S.list.length) { t.innerHTML = S.booted ? '<div class="empty"><h3>The list didn\'t load</h3><p>Refresh to try again, or paste a wallet above.</p></div>' : '<div class="sk"></div>'; return; }
  const l = S.list.filter(x => !q || nameOf(x.a).toLowerCase().includes(q) || x.a.includes(q)).sort((a, b) => b.d[w][S.sort] - a.d[w][S.sort]).slice(0, 80);
  $("#pod").classList.toggle("hide", !!q || S.sort !== 0); if (!q && S.sort === 0) podium(l.slice(0, 3));
  t.innerHTML = l.length ? `<table><thead><tr><th>Trader</th><th><button data-do="sort" data-i="0">Profit${S.sort === 0 ? " ↓" : ""}</button></th><th><button data-do="sort" data-i="1">Return${S.sort === 1 ? " ↓" : ""}</button></th><th class="opt">Account</th><th class="opt"><button data-do="sort" data-i="2">Volume${S.sort === 2 ? " ↓" : ""}</button></th><th class="opt"></th></tr></thead><tbody>${l.map(x => `<tr class="go" data-go="#/t/${x.a}"><td><div class="who"><a href="#/t/${x.a}" aria-label="${esc(nameOf(x.a))}">${av(x.a, "s")}</a><a class="nm" style="max-width:190px" href="#/t/${x.a}">${nmB(x.a)}<span>${short(x.a)}</span>${runB(x.a)}</a></div></td><td class="${cls(x.d[w][0])}"><b style="font-weight:600">${sgn(x.d[w][0])}</b></td><td class="${cls(x.d[w][1])}">${pct(x.d[w][1] * 100, 1)}</td><td class="opt">${big(x.v)}</td><td class="opt mu">${big(x.d[w][2])}</td><td class="opt">${followB(x.a)}</td></tr>`).join("")}</tbody></table>` : '<div class="empty"><h3>No match</h3><p>Try another name, or paste a full wallet address.</p></div>';
}

async function vTrader(id) {
  const a = view.arg.toLowerCase(); if (!isAddr(a)) { location.hash = "#/traders"; return; }
  document.title = nameOf(a) + " | Murmur"; const A = S.auto[a]?.on;
  M.innerHTML = `<div class="pg"><div class="top">${av(a, "l")}<div class="nm"><h1>${esc(nameOf(a))}${badge(a)}</h1><span class="mu">${short(a)} <button data-do="copy" data-v="${a}" style="text-decoration:underline">Copy</button> <button data-do="rename" data-a="${a}" style="text-decoration:underline;margin-left:6px">Rename</button></span>${idLine(a)}</div><div class="row"><button class="btn ${A ? "g" : "y"}" data-do="auto" data-a="${a}">${A ? "Auto-tail is on" : "Auto-tail"}</button>${followB(a)}<button class="btn g" data-do="share" data-k="who:${a}">Share</button></div></div><div class="mom" id="pfl" hidden>${flyC("a", a)}<p></p></div><div class="stats" id="tst">${["Account", "30-day profit", "Trades won", "Open positions"].map(x => `<div class="stat"><span>${x}</span><b>…</b></div>`).join("")}</div><p class="trn" id="trn"></p>
  <section class="card"><div class="bar"><h2 style="margin:0">Profit over time</h2><div id="rg"></div></div><div class="ch" id="pc"></div></section><section class="card sec"><h2>Open now</h2><div class="ov" id="tp"><div class="sk"></div></div></section><div class="cols" style="margin-top:34px"><section><h2 style="font-size:24px">Trades and posts</h2><div class="feed" id="tf"><div class="sk"></div></div></section><aside class="wal"><h2 style="font-size:24px;margin-bottom:12px">Wall</h2><textarea id="ct" maxlength="280" placeholder="Say something to ${esc(nameOf(a))}" aria-label="Write on the wall" style="min-height:76px"></textarea><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn k s" data-do="reply" data-k="w:${a}">Post</button></div><div class="feed" id="wl"></div></aside></div></div>`; paintWall(a);
  let pf = {}, r = "month"; const trn = () => { const h = (pf[r]?.pnlHistory || []).map(x => +x[1]), dd = h.length ? Math.max(...h) - h.at(-1) : 0, c = callers().find(x => x.a === a), out = [runB(a), dd > 100 ? `<span>Down <b class="dn">${big(dd)}</b> from the ${{ day: "24-hour", week: "7-day", month: "30-day", allTime: "all-time" }[r]} profit peak</span>` : "", c ? `<span>${recOf(c)}</span>` : a === S.me ? "<span>No callouts yet. Your first starts your record.</span>" : ""]; $("#trn").innerHTML = out.filter(Boolean).join(""); };
  const drawPf = () => { $("#rg").innerHTML = seg("rg", [["day", "24H"], ["week", "7D"], ["month", "30D"], ["allTime", "All"]], r); const h = pf[r]?.pnlHistory || []; const m = new Map(h.map(x => [Math.floor(x[0] / 1000), +x[1]])); if (chart) { const v = [...m.values()].at(-1) || 0, c = v >= 0 ? "#0b7a47" : "#c2321f"; ser.applyOptions({ lineColor: c, topColor: c + "2b", bottomColor: c + "00" }); ser.setData([...m].sort((x, y) => x[0] - y[0]).map(([time, value]) => ({ time, value }))); chart.timeScale().fitContent(); } trn(); };
  let ser; try { chart = mkChart($("#pc")); ser = chart.addSeries(LightweightCharts.AreaSeries, { lineWidth: 2, priceFormat: { type: "custom", formatter: big, minMove: 1 } }); } catch {}
  view.onSeg = v => { r = v; drawPf(); };
  const paint = () => {
    { const l = birdsOf(a), e = $("#pfl"); e.hidden = !l.length; if (l.length) { $("p", e).innerHTML = `<b>${l.length} trade${l.length > 1 ? "s" : ""} open: ${sideN(l)}.</b> Longs fly over the line, shorts under it. Bigger bird, bigger trade. Tap one to tail it.`; fly(e); } }
    trn(); const st = S.st[a], fl = (S.fills[a] || []).filter(f => +f.closedPnl), cl = events(a).filter(e => /close|trim|flip/.test(e.kind)), w = cl.filter(e => e.pnl > 0).length, mp = pf.month?.pnlHistory?.at(-1)?.[1] ?? S.by[a]?.d[2][0];
    const v = [st ? big(st.v) : "–", mp == null ? "–" : sgn(+mp), cl.length ? Math.round(w / cl.length * 100) + "%" : "–", st ? Object.keys(st.pos).length : "–"]; $$("#tst b").forEach((b, i) => { b.textContent = v[i]; if (i === 1 && mp != null) setC(b, +mp); }); $$("#tst span")[2].textContent = cl.length ? `Won of last ${cl.length} exits` : "Trades won";
    const ps = Object.values(st?.pos || {}).sort((x, y) => y.val - x.val);
    $("#tp").innerHTML = ps.length ? `<table><thead><tr><th>Position</th><th>Size</th><th class="opt">Entry</th><th class="opt">Now</th><th>Move</th><th></th></tr></thead><tbody>${ps.map(p => `<tr><td><a href="#/trade/${p.coin}">${ci(p.coin)}<b style="font-weight:600">${esc(cn(p.coin))}</b> <span class="tagx ${p.side > 0 ? "up" : "dn"}">${p.side > 0 ? "Long" : "Short"} ${p.lev}x</span></a></td><td>${big(p.val)}</td><td class="opt">${px(p.e)}</td><td class="opt" data-px="${p.coin}">–</td><td data-ch="${p.coin},${p.side},${p.e}">–</td><td><button class="btn t s" data-do="tail" data-a="${a}" data-c="${p.coin}" data-s="${p.side}" data-e="${p.e}">Tail</button></td></tr>`).join("")}</tbody></table>` : '<p class="mu">Flat right now. Follow to catch the next one.</p>';
    const l = [...events(a).slice(-40).map(e => ({ t: e.t2, e })), ...S.posts.filter(p => p.a === a && !p.re).map(p => ({ t: p.t, p }))].sort((x, y) => y.t - x.t).slice(0, 40);
    $("#tf").innerHTML = l.length ? l.map(x => x.e ? evCard(x.e) : postCard(x.p)).join("") : '<div class="empty"><h3>No recent perp trades</h3><p>Nothing in the last 7 days.</p></div>'; live(M); watchSparks(M);
  };
  const res = await Promise.allSettled([loadState(a), loadFills(a, Date.now() - 7 * 864e5), info({ type: "portfolio", user: a }).then(x => pf = Object.fromEntries(x))]);
  if (view.id !== id) return; if (res[0].status === "rejected") toast("Couldn't load this wallet", res[0].reason.message); drawPf(); paint();
}
function mkChart(el, o = {}) { const L = LightweightCharts; return L.createChart(el, { autoSize: true, layout: { background: { type: "solid", color: "transparent" }, textColor: "#51616d", fontFamily: "Figtree, sans-serif", fontSize: 12 }, grid: { vertLines: { visible: false }, horzLines: { color: "#e6ecef" } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: true }, crosshair: { vertLine: { color: "#9aa8b2", labelBackgroundColor: "#14212b" }, horzLine: { color: "#9aa8b2", labelBackgroundColor: "#14212b" } }, handleScroll: { vertTouchDrag: false }, ...o }); }

/* ---------- coin search ---------- */
const P = $("#pal"); let pq = "", pi = 0, pt = "all"; P.addEventListener("click", e => { if (e.target === P) P.close(); });
function palette() { pq = ""; pi = 0; document.body.append($("#toasts")); P.innerHTML = `<label class="find">${ic("find")}<input id="pq" placeholder="Find a coin" autocomplete="off" spellcheck="false" aria-label="Find a coin" role="combobox" aria-expanded="true" aria-controls="plst" aria-autocomplete="list" aria-activedescendant="po0"></label><div id="pg"></div><div class="pl" id="plst" role="listbox" aria-label="Coins"></div>`; P.showModal(); $("#pq").oninput = e => { pq = e.target.value.trim().toLowerCase(); pi = 0; palList(); }; $("#pq").onkeydown = e => { const b = $$("#plst button"); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); pi = Math.max(0, Math.min(b.length - 1, pi + (e.key === "ArrowDown" ? 1 : -1))); b.forEach((x, i) => { x.classList.toggle("on", i === pi); x.setAttribute("aria-selected", i === pi); }); b[pi]?.scrollIntoView({ block: "nearest" }); e.target.setAttribute("aria-activedescendant", "po" + pi); } else if (e.key === "Enter") b[pi]?.click(); }; palList(); }
const day = m => (S.mids[m.c] - m.prev) / m.prev * 100;
function palList() {
  $("#pg").innerHTML = seg("pal", [["all", "Busiest"], ["flock", "Flock holds"], ["up", "Gainers"], ["dn", "Losers"], ["st", "Stocks"]], pt); const cr = Object.fromEntries(crowd().map(x => [x.c, x])); let l = Object.values(S.mk).filter(m => !pq || cn(m.c).toLowerCase().includes(pq));
  l.sort(pq ? (a, b) => cn(b.c).toLowerCase().startsWith(pq) - cn(a.c).toLowerCase().startsWith(pq) || b.vol - a.vol : pt === "up" ? (a, b) => day(b) - day(a) : pt === "dn" ? (a, b) => day(a) - day(b) : (a, b) => b.vol - a.vol); if (pt === "st" && !pq) l = l.filter(m => m.st); if (pt === "flock" && !pq) l = l.filter(m => cr[m.c]).sort((a, b) => cr[b.c].n - cr[a.c].n);
  $("#plst").innerHTML = l.slice(0, 60).map((m, i) => { const x = cr[m.c], r = x && x.l / (x.l + x.s) * 100; return `<button data-do="go" data-c="${esc(m.c)}" class="${i === pi ? "on" : ""}" role="option" id="po${i}" aria-selected="${i === pi}"><span>${ci(m.c)}${esc(cn(m.c))}<span class="mu" style="font-weight:400;margin-left:8px;font-size:13px">${m.lev}x</span></span><span>${px(S.mids[m.c])}</span><span class="${cls(day(m))}">${pct(day(m), 1)}</span><span class="opt">${x ? `<span class="split" style="display:block" title="${r.toFixed(0)}% long"><i style="width:${r}%"></i></span>` : ""}</span></button>`; }).join("") || '<p class="mu" style="padding:24px;text-align:center">No coin by that name on Hyperliquid.</p>';
}

/* ---------- perps terminal ---------- */
const T = { side: 1, type: "market", lev: 5, amt: 100, lim: "", tp: 0, sl: 0, tpR: 0, slR: 0, cross: false, tab: "pos", pro: db.get("pro", false) };
const N = v => +String(v).replace(/[^\d.]/g, "") || 0, plain = p => p ? String(+p.toFixed(dp(p))) : "", mode = () => db.get("mode", "practice"), trim = n => n >= 1000 ? coins(n) : n >= 10 ? n.toFixed(1) : n >= .1 ? n.toFixed(2) : n.toFixed(4);
async function vTrade(id) {
  if (!Object.keys(S.mk).length) { M.innerHTML = '<div class="pg"><div class="sk" style="height:60vh"></div></div>'; return; }
  const coin = S.mk[view.arg] ? view.arg : db.get("coin", "BTC") in S.mk ? db.get("coin", "BTC") : "BTC", m = S.mk[coin]; db.set("coin", coin); if (T.coin !== coin) { T.coin = coin; T.lim = ""; T.tp = T.sl = T.tpR = T.slR = 0; T.lev = Math.min(T.lev, m.lev); }
  if (!T.pro) { T.type = "market"; T.cross = false; }
  document.title = cn(coin) + " perps | Murmur"; document.body.classList.remove("tko"); const iv = S.iv || "1h", IV = { "15m": 9e5, "1h": 36e5, "4h": 144e5, "1d": 864e5 };
  const hold = T.hold = watch.map(a => ({ a, p: S.st[a]?.pos[coin] })).filter(x => x.p).sort((x, y) => y.p.val - x.p.val), l = hold.filter(h => h.p.side > 0).reduce((s, h) => s + h.p.val, 0), tot = hold.reduce((s, h) => s + h.p.val, 0), r = l / (tot || 1) * 100;
  const tc = calls().filter(p => p.c.coin === coin).slice(0, 10);
  const wi = !hold.length ? "" : `<h2 style="font-size:18px;margin-bottom:6px">Tail someone in ${esc(cn(coin))}</h2>${[...hold].sort((x, y) => isKol(y.a) - isKol(x.a)).slice(0, 6).map(h => `<div class="mini"><a href="#/t/${h.a}" aria-label="${esc(nameOf(h.a))}">${av(h.a, "s")}</a><a class="nm" href="#/t/${h.a}">${nmB(h.a)}<span class="${h.p.side > 0 ? "up" : "dn"}">${h.p.side > 0 ? "Long" : "Short"} ${big(h.p.val)}</span></a><span class="wr"><b data-ch="${esc(coin)},${h.p.side},${h.p.e}">–</b><span>since entry</span></span><button class="btn g s" data-do="tail" data-a="${h.a}" data-c="${esc(coin)}" data-s="${h.p.side}" data-e="${h.p.e}">Tail</button></div>`).join("")}${hold.some(h => isKol(h.a)) ? `<p class="mu fine">${NOTE}</p>` : ""}`;
  M.innerHTML = `<div class="tr ${T.pro ? "pro" : ""}"><div class="th"><button class="cpick" data-do="pal" aria-label="Change coin, now ${esc(cn(coin))}">${ci(coin).replace('class="ci"', 'class="ci b"')}<span><b>${esc(cn(coin))}</b><span>up to ${m.lev}x</span></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l7 7 7-7"/></svg></button><div class="p" id="hpx" data-px="${coin}">–</div><div><span data-ch="${coin},1,${m.prev}" style="font-weight:600">–</span> <span class="mu">today</span></div>${T.pro ? `<div class="mstats">${[["24h volume", big(m.vol)], ["Open interest", big(m.oi)], ["Funding each hour", (m.fund * 100).toFixed(4) + "%"]].map(x => `<span>${x[0]}<b>${x[1]}</b></span>`).join("")}</div>` : ""}${seg("pro", [["0", "Simple"], ["1", "Pro"]], T.pro ? 1 : 0)}</div>
  <div class="tc"><div class="ct">${hold.length ? `<div class="flk">${flyC("c", coin, "bst")}${hold.length} top trader${hold.length > 1 ? "s" : ""} in, ${r >= 50 ? r.toFixed(0) + "% long" : (100 - r).toFixed(0) + "% short"}</div>` : `<span class="flk">${S.ready ? "No top traders in this one right now" : "Checking top traders"}</span>`}${seg("iv", Object.keys(IV).map(k => [k, k.toUpperCase()]), iv)}</div><div class="cw"><div id="cc"></div><div class="ovl" id="ov"></div></div></div>
  ${T.pro ? '<div class="bk" id="bk"><h3>Order book</h3></div>' : ""}
  <aside class="tkc"><div class="tk" id="tk"></div>${hold.length ? `<section class="wi" style="padding:20px;border-top:1px solid var(--line)">${wi}</section>` : ""}</aside>
  <div class="tc lo"><section class="tb" id="ac"></section>${wi ? `<section class="tb wim">${wi}</section>` : ""}<section class="tb"><div class="bar"><h2 style="font-size:20px">Callouts on ${esc(cn(coin))}</h2><button class="btn g s" data-do="compose" data-c="${coin}">Make a callout</button></div><div class="feed">${tc.map(p => postCard(p)).join("") || '<p class="mu">None yet. Make the first one and your entry price is recorded.</p>'}</div></section></div></div>
  <div class="mls"><div class="mb" id="mb"></div><button class="btn up" data-do="tko" data-s="1">Long</button><button class="btn dn" data-do="tko" data-s="-1">Short</button></div>`;
  view.onSeg = v => { if (v === "0" || v === "1") { T.pro = v === "1"; db.set("pro", T.pro); route(true); } else if (["pos", "ord", "his"].includes(v)) { T.tab = v; paintAcct(); if (v === "his") pollAcct(); } else if (v === "practice" || v === "real") { db.set("mode", v); ticket(); pollAcct(); } else if (v === "market" || v === "limit") { T.type = v; if (v === "limit" && !T.lim) T.lim = plain(S.mids[coin]); ticket(); } else if (v === "iso" || v === "cross") { T.cross = v === "cross"; ticket(); } else { S.iv = v; route(true); } };
  T.ser = null; if (S.tk) { T.side = 1; if (!T.tpR) T.tp = 0; if (!T.slR) T.sl = 0; } ticket(); if (S.tk) openTk(); S.tk = 0; paintAcct(); pollAcct(); fillBest(M); watchSparks(M); fly(M);
  if (T.pro) addSub({ type: "l2Book", coin }, d => { const n = Date.now(); if (view.id === id && n - (T.bt || 0) > 220) { T.bt = n; book(d); } });
  try {
    chart = mkChart($("#cc"), { rightPriceScale: { borderVisible: false, scaleMargins: { top: .12, bottom: .12 } } }); const c = chart, d = dp(S.mids[coin]), s = c.addSeries(LightweightCharts.CandlestickSeries, { upColor: "#0b7a47", downColor: "#c2321f", wickUpColor: "#0b7a47", wickDownColor: "#c2321f", borderVisible: false, priceFormat: { type: "price", precision: d, minMove: 10 ** -d },
      autoscaleInfoProvider: o => { const x = o(); if (!x?.priceRange || T.drag) return T.drag ? T.rng : x; let { minValue: a, maxValue: b } = x.priceRange; for (const p of [T.tp, T.sl, ...mineOn().map(x => x.e)]) if (p) { a = Math.min(a, p); b = Math.max(b, p); } return T.rng = { ...x, priceRange: { minValue: a, maxValue: b } }; } });
    const bar = k => ({ time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c });
    const q = await info({ type: "candleSnapshot", req: { coin, interval: iv, startTime: Date.now() - IV[iv] * 300, endTime: Date.now() } }); if (view.id !== id) return;
    s.setData(q.map(bar)); c.timeScale().setVisibleLogicalRange({ from: q.length - (innerWidth < 820 ? 48 : 100), to: q.length + (innerWidth < 820 ? 14 : 22) }); addSub({ type: "candle", coin, interval: iv }, k => k.s === coin && k.i === iv && s.update(bar(k)));
    T.ser = s; overlay(); (function f() { if (view.id !== id) return; place(); requestAnimationFrame(f); })();
  } catch (e) { console.error(e); if (view.id === id) toast("The chart didn't load", "Switch the interval to try again."); }
}
const nowFill = () => T.type === "limit" && N(T.lim) > 0 && mode() === "practice" && T.side * (S.mids[T.coin] - N(T.lim)) <= 0;      // a practice limit already past the price fills at the price, so plan from there
const entryPx = () => T.type === "limit" && !nowFill() ? N(T.lim) || S.mids[T.coin] : S.mids[T.coin];
const exitPx = (r, up) => entryPx() * (1 + (up ? 1 : -1) * T.side * r / T.lev), maxCut = () => fullLoss(T.lev, S.mk[T.coin].lev) * .92;
/* what you already have open on this coin: solid entry line, live profit tag, thin exits */
const mineOn = () => (mode() === "real" ? (S.X?.address ? Object.values(S.st[S.me]?.pos || {}).filter(p => p.coin === T.coin && !p.coin.includes(":")).map(fromReal) : []) : S.tails.filter(t => !t.closed && t.mode === "practice" && t.coin === T.coin).map(fromTail)).slice(0, 4);
function paintMine() {
  const l = mineOn().map(rowOf), o = $("#om"), b = $("#mb"), sd = r => `<em class="${r.side > 0 ? "up" : "dn"}">${r.side > 0 ? "long" : "short"}</em>`;
  if (o) o.innerHTML = l.map(r => `<i class="lnx mn" data-y="${r.e}"></i>${r.tp ? `<i class="lnx mx" data-y="${r.tp}" style="--c:var(--up)"></i>` : ""}${r.sl ? `<i class="lnx mx" data-y="${r.sl}" style="--c:var(--dn)"></i>` : ""}<button class="mt" data-y="${r.e}" data-do="torow" data-id="${esc(r.id)}" aria-label="Show your ${r.side > 0 ? "long" : "short"} below">Your ${sd(r)} <b data-lv="${esc(r.id)}">–</b></button>`).join("");
  if (b) { const r = l[0]; b.innerHTML = r ? `<span>${esc(cn(r.coin))} ${sd(r)} <b data-lv="${esc(r.id)}">–</b>${l.length > 1 ? `<small>Newest of ${l.length}</small>` : ""}</span>${busy.has(r.id) ? '<button class="btn k s" disabled>Closing</button>' : `<button class="btn k s" data-do="pcl" data-f="1" data-id="${esc(r.id)}">Close</button>`}` : ""; document.body.classList.toggle("hasmb", !!r); }
  liveRows();
}
/* the plan, drawn on the chart. Handles are real DOM, so they can be dragged and tabbed to. */
function overlay() {
  const o = $("#ov"); if (!o || !T.ser) return; const h = [...(T.hold || [])].sort((x, y) => isKol(y.a) - isKol(x.a)).slice(0, 6);
  o.innerHTML = `<div class="zn w" id="zw"></div><div class="zn x" id="zx"></div>${h.map((x, i) => `<i class="pw" data-y="${x.p.e}" style="--c:${x.p.side > 0 ? "var(--up)" : "var(--dn)"};right:auto;width:${14 + i * 46 + 34}px"></i><button class="pb" data-y="${x.p.e}" data-do="tail" data-a="${x.a}" data-c="${T.coin}" data-s="${x.p.side}" data-e="${x.p.e}" style="left:${14 + i * 46}px;--c:${x.p.side > 0 ? "var(--up)" : "var(--dn)"}" aria-label="Tail ${esc(nameOf(x.a))}">${av(x.a)}<span class="t">${esc(nameOf(x.a))}, ${x.p.side > 0 ? "long" : "short"} ${big(x.p.val)} from ${px(x.p.e)}</span></button>`).join("")}
  <i class="lnx en" id="le" style="--c:var(--tx)"></i><i class="lnx" id="lt" style="--c:var(--up)"></i><i class="lnx" id="ls" style="--c:var(--dn)"></i><i class="lnx" id="lq" style="--c:var(--ac)"></i>
  <div class="hd2 dr" id="ht" style="--c:var(--up)" tabindex="0" role="slider" aria-label="Take profit price"></div><div class="hd2 dr" id="hx" style="--c:var(--dn)" tabindex="0" role="slider" aria-label="Stop loss price"></div><div class="hd2" id="hq" style="--c:var(--ac)">Wiped out here</div>`;
  for (const [i, k] of [["#ht", "tp"], ["#hx", "sl"]]) {
    const e = $(i), set = p => { const en = entryPx(), good = k === "tp" ? T.side : -T.side; p = good > 0 ? Math.max(p, en * 1.0006) : Math.min(p, en * .9994); if (k === "sl") { const m = en * (1 - T.side * maxCut() / T.lev); p = T.side > 0 ? Math.max(p, m) : Math.min(p, m); } T[k] = +plain(Math.max(p, 10 ** -dp(en))); T[k + "R"] = 0; upT(); chips(); };
    e.onpointerdown = ev => { if (ev.target.closest("button")) return; e.setPointerCapture(ev.pointerId); T.drag = true; ev.preventDefault(); };
    e.onpointermove = ev => { if (!T.drag || !e.hasPointerCapture(ev.pointerId)) return; const p = T.ser.coordinateToPrice(ev.clientY - $("#cc").getBoundingClientRect().top); if (p > 0) set(p); };
    e.onpointerup = e.onpointercancel = () => { T.drag = false; chart?.priceScale("right").applyOptions({ autoScale: true }); T.ser?.applyOptions({}); };
    e.onkeydown = ev => { const d = { ArrowUp: 1, ArrowDown: -1 }[ev.key]; if (d && T[k]) { ev.preventDefault(); set(T[k] + d * entryPx() * .001); } };
    e.onclick = ev => { if (ev.target.closest("button")) { T[k] = T[k + "R"] = 0; upT(); chips(); } };
  }
  const mo = document.createElement("div"); mo.id = "om"; o.append(mo); paintMine();
}
function place() {
  const o = $("#ov"); if (!o || !T.ser || !chart) return; const H = o.clientHeight, y = p => T.ser.priceToCoordinate(p), w = chart.timeScale().width(); if (o._w !== w) { o._w = w; o.style.width = w + "px"; }
  const e = entryPx(), ye = y(e); if (ye == null) return; const put = (s, v, on = true) => { const x = $(s); x.style.display = on && v != null && v > -40 && v < H + 40 ? "" : "none"; x.style.top = v + "px"; }, m = S.mk[T.coin], q = liqPx(e, T.side, T.lev, m.lev), yq = T.cross ? null : y(q), yt = T.tp ? y(T.tp) : null, ys = T.sl ? y(T.sl) : null;
  put("#le", ye); put("#lt", yt, !!T.tp); put("#ls", ys, !!T.sl); put("#lq", yq, T.lev > 1); $("#ht").style.display = T.tp ? "" : "none"; $("#hx").style.display = T.sl ? "" : "none"; if (yt != null) $("#ht").style.top = Math.max(18, Math.min(H - 18, yt)) + "px"; if (ys != null) $("#hx").style.top = Math.max(18, Math.min(H - 18, ys)) + "px"; put("#hq", yq, T.lev > 1);
  const z = (s, a, b) => { const x = $(s); x.style.display = b == null ? "none" : ""; if (b != null) { x.style.top = Math.min(a, b) + "px"; x.style.height = Math.abs(a - b) + "px"; } }; z("#zw", ye, yt); z("#zx", ye, ys);
  for (const x of $$("[data-y]", o)) { const v = y(+x.dataset.y); x.style.display = v == null || v < 8 || v > H ? "none" : ""; x.style.top = v + "px"; if (x.className[0] === "p" && x.className[1] === "b") x.classList.toggle("bl", v < 50); }
}
function book(d) {
  const el = $("#bk"); if (!el || d.coin !== T.coin) return; const n = 9, B = d.levels[0].slice(0, n), A = d.levels[1].slice(0, n); if (!A[0] || !B[0]) return; let a = 0, b = 0; const ca = A.map(x => a += +x.sz), cb = B.map(x => b += +x.sz), mx = Math.max(a, b);
  const row = (x, c, i) => `<button data-lim="${x.px}" class="${i > 4 ? "hm" : ""}" aria-label="Use ${px(+x.px)} as limit price"><i style="width:${c / mx * 100}%"></i><span>${px(+x.px)}</span><span>${trim(+x.sz)}</span></button>`;
  el.innerHTML = `<h3>Order book</h3><div class="a">${A.map((x, i) => row(x, ca[i], i)).reverse().join("")}</div><div class="md">${px((+A[0].px + +B[0].px) / 2)}<span>${((A[0].px - B[0].px) / B[0].px * 100).toFixed(3)}% gap</span></div><div>${B.map((x, i) => row(x, cb[i], i)).join("")}</div>`;
  el.onclick = e => { const b = e.target.closest("[data-lim]"); if (b) { T.type = "limit"; T.lim = b.dataset.lim; ticket(); } };
}
const TPS = [[0, "Off"], [.25, "+25%"], [.5, "+50%"], [1, "+100%"]], SLS = [[0, "Off"], [.25, "−25%"], [.5, "−50%"], [.75, "−75%"]];
function ticket() {
  const el = $("#tk"); if (!el) return; const m = S.mk[T.coin], md = mode(), real = md === "real", con = !!S.X?.address, L = T.side > 0, c = esc(cn(T.coin)), ae = el.contains(document.activeElement) ? document.activeElement : null, back = ae && (ae.id ? "#" + ae.id : ae.dataset.sd ? `[data-sd="${ae.dataset.sd}"]` : ae.dataset.v ? `[data-v="${ae.dataset.v}"]` : "");
  el.innerHTML = `<div class="grab"><h2 style="font-size:22px">${c}</h2><button class="ic" data-do="tkx" aria-label="Close">${ic("x")}</button></div>
  <div class="full seg" data-seg="mode">${[["practice", "Practice money"], ["real", "Real USDC"]].map(x => `<button data-v="${x[0]}" class="${md === x[0] ? "on" : ""}">${x[1]}</button>`).join("")}</div>
  <div class="sd"><button class="l ${L ? "on" : ""}" data-sd="1" aria-pressed="${L}">Long<span>${c} goes up</span></button><button class="s ${L ? "" : "on"}" data-sd="-1" aria-pressed="${!L}">Short<span>${c} goes down</span></button></div>
  ${T.pro ? `<div class="row" style="justify-content:space-between">${seg("type", [["market", "Market"], ["limit", "Limit"]], T.type)}${real ? seg("mar", [["iso", "Isolated"], ["cross", "Cross"]], T.cross ? "cross" : "iso") : ""}</div>${T.type === "limit" ? `<div class="fl"><label class="l" for="tl">Limit price</label><div class="inp"><input id="tl" inputmode="decimal" value="${esc(T.lim)}"></div></div>` : ""}` : ""}
  <div class="fl"><label class="l" for="ta">You put in <span id="tf"></span></label><div class="inp"><span style="font:700 25px var(--d)">$</span><input id="ta" inputmode="decimal" value="${T.amt || ""}"></div><p class="er" id="te"></p><div class="chips" id="tp">${[25, 100, 500].map(p => `<button data-n="${p}">$${p}</button>`).join("")}<button data-n="max">Max</button></div></div>
  <div class="fl"><label class="l" for="tv">Leverage <strong id="tx"></strong></label><input type="range" id="tv" min="1" max="${m.lev}" value="${T.lev}"><p class="rsk" id="rk"></p></div>
  <div class="fl"><div class="l">Take profit <span>on what you put in</span></div><div class="chips x" id="c1">${TPS.map(x => `<button data-r="${x[0]}">${x[1]}</button>`).join("")}</div></div>
  <div class="fl"><div class="l">Stop loss <span>drag the lines on the chart</span></div><div class="chips x" id="c2">${SLS.map(x => `<button data-r="${x[0]}">${x[1]}</button>`).join("")}</div><p class="rsk cap" id="tcap"></p></div>
  ${T.pro ? `<div class="two"><div class="inp"><input id="t1" inputmode="decimal" placeholder="Profit price" aria-label="Take profit price"></div><div class="inp"><input id="t2" inputmode="decimal" placeholder="Stop price" aria-label="Stop loss price"></div></div>` : ""}
  <div><div id="ts"></div></div>
  <div class="stk"><div class="outc" id="oc"></div><button class="btn w go2 ${real && !con ? "k" : L ? "up" : "dn"}" id="tg"></button><p class="mu" id="tn" style="font-size:13px;text-align:center;margin-top:9px"></p></div>`;
  $(".sd", el).onclick = e => { const b = e.target.closest("[data-sd]"); if (b) { T.side = +b.dataset.sd; if (!T.tpR) T.tp = 0; if (!T.slR) T.sl = 0; ticket(); } };
  const bind = (i, f) => { const x = $(i); if (x) x.oninput = () => { f(x.value); upT(); chips(); }; };
  bind("#tl", v => T.lim = v); bind("#ta", v => T.amt = N(v)); bind("#tv", v => T.lev = +v); bind("#t1", v => { T.tp = N(v); T.tpR = 0; }); bind("#t2", v => { T.sl = N(v); T.slR = 0; });
  $("#tp").onclick = e => { const p = e.target.dataset.n; if (!p) return; if (p === "max") { const free = real ? S.st[S.me]?.free : S.cash; if (free == null || (real && !S.X?.address)) return toast("Connect your wallet first", "Then Max uses your Hyperliquid balance."); T.amt = real ? Math.floor(free * .995 / (1 + T.lev * feeRate()) * 100) / 100 : maxIn(free, T.lev); } else T.amt = +p; $("#ta").value = T.amt; upT(); };
  $("#c1").onclick = e => { if (e.target.dataset.r) { T.tpR = +e.target.dataset.r; T.tp = 0; upT(); chips(); } }; $("#c2").onclick = e => { if (e.target.dataset.r) { T.slR = +e.target.dataset.r; T.sl = 0; upT(); chips(); } };
  $("#tg").onclick = submit; $("#te").onclick = e => { if (e.target.closest("button")) $('#tp [data-n="max"]').click(); }; upT(); chips(); overlay(); if (back) $(back, el)?.focus({ preventScroll: true });
}
const chips = () => { for (const [i, k] of [["#c1", "tp"], ["#c2", "sl"]]) $$(i + " button").forEach(b => b.classList.toggle("on", +b.dataset.r ? T[k + "R"] === +b.dataset.r : !T[k + "R"] && !T[k])); const k = maxCut(); capNote($("#tcap"), T.lev, k, T.slR); $$("#c2 button").forEach(b => { b.disabled = +b.dataset.r > k; if (b.disabled) b.classList.remove("on"); }); };
const capNote = (el, lev, k, want) => { if (el) el.textContent = k < .75 ? `At ${lev}x the furthest stop is −${Math.floor(k * 100)}%${want > k ? ", so yours sits there" : ""}.` : ""; };
/* what's wrong with the amount, said where you typed it */
function amtErr(amt, lev, md) {
  const free = md === "real" ? (S.X?.address ? S.st[S.me]?.free : null) : S.cash, mx = md === "real" ? free : maxIn(S.cash, lev), use = mx * lev >= 10 ? ' <button type="button">Use max</button>' : "";
  if (!(amt > 0)) return "Add an amount."; if (amt * lev < 10) return `The smallest order is $10. At ${lev}x, put in ${usd(Math.ceil(1000 / lev) / 100)} or more.`;
  if (free == null) return ""; if (md === "real") return amt > free ? `You have ${usd(free)} free on Hyperliquid.${use}` : "";
  return amt > free ? `You have ${usd(free)} to practice with.${use}` : short$(amt, lev) ? `With the ${usd(amt * lev * feeRate())} fee, that's more than the ${usd(free)} you have.${use}` : "";
}
const setErr = (el, inp, h) => { if (!el) return; if (el._h !== h) { el._h = h; el.innerHTML = h; } inp.setAttribute("aria-invalid", !!h); inp.setAttribute("aria-describedby", el.id); };
function upT() {
  const b = $("#tg"); if (!b) return; const m = S.mk[T.coin], real = mode() === "real", con = !!S.X?.address, st = S.st[S.me], p = entryPx(), n = T.amt * T.lev, L = T.side > 0, c = cn(T.coin), ex = real && con && st?.pos[T.coin];
  if (T.tpR) T.tp = +plain(Math.max(exitPx(T.tpR, true), 10 ** -dp(p))); if (T.slR) T.sl = +plain(exitPx(Math.min(T.slR, maxCut()), false));
  const roe = x => T.side * (x - p) / p * n, liq = liqPx(p, T.side, T.lev, m.lev), away = Math.abs(liq - p) / p * 100, gain = T.tp ? roe(T.tp) : 0, loss = T.sl ? roe(T.sl) : -T.amt;
  setErr($("#te"), $("#ta"), amtErr(T.amt, T.lev, real ? "real" : "practice")); $("#tx").textContent = T.lev + "x"; $("#tf").textContent = real ? (con && st ? usd(st.free) + " free" : "") : usd(S.cash, 0) + " to practice with";
  $("#rk").innerHTML = T.cross ? "Cross margin: your whole balance backs this trade." : T.lev === 1 && L ? `<b>No liquidation.</b> You only lose what ${esc(c)} loses.` : `${esc(c)} ${L ? "drops" : "climbs"} <b class="${away < 6 ? "dn" : ""}">${away.toFixed(away < 10 ? 1 : 0)}%</b> and you lose it all.`;
  $("#oc").innerHTML = `<div><span>${T.tp ? "You make at " + px(T.tp) : `Each 1% ${L ? "up" : "down"}`}</span><b class="up">+${usd(T.tp ? gain : n * .01)}</b></div><div><span>${T.sl ? "You lose at " + px(T.sl) : "Most you can lose"}</span><b class="dn">${T.cross && !T.sl ? "Your balance" : usd(loss)}</b></div>`;
  $("#ts").innerHTML = `<div class="kv">Position<b>${usd(n, 0)}, ${trim(n / p)} ${esc(c)}</b></div>${feeRows(n)}${ex && ex.side !== T.side ? `<p class="warn" style="margin-top:8px">You already have a ${esc(c)} ${ex.side > 0 ? "long" : "short"}. This shrinks or flips it.</p>` : ""}`;
  $("#tn").innerHTML = real && T.coin.includes(":") ? NOSTOCK : !real ? "Live prices, practice money. Nothing to connect." : con && st && st.v < 1 ? `No USDC on Hyperliquid yet. <a href="https://app.hyperliquid.xyz/trade" target="_blank" rel="noopener" style="text-decoration:underline">Deposit there first</a>.` : "Real orders on Hyperliquid. You can lose everything you put in.";
  if ($("#t1") && document.activeElement !== $("#t1")) $("#t1").value = plain(T.tp); if ($("#t2") && document.activeElement !== $("#t2")) $("#t2").value = plain(T.sl);
  $$("#tp button").forEach(x => x.classList.toggle("on", +x.dataset.n === T.amt)); if (T.tp && $("#ht")) { $("#ht").innerHTML = `+${usd(gain)}<button aria-label="Remove take profit">${ic("x")}</button>`; $("#ht").setAttribute("aria-valuetext", px(T.tp)); } if (T.sl && $("#hx")) { $("#hx").innerHTML = `${usd(loss)}<button aria-label="Remove stop loss">${ic("x")}</button>`; $("#hx").setAttribute("aria-valuetext", px(T.sl)); }
  if (!b.disabled) b.textContent = real && !con ? "Connect wallet" : `${T.type === "limit" ? "Place limit " + (L ? "long" : "short") + " on" : L ? "Long" : "Short"} ${c}`; moment();
}
async function submit(ev) {
  if (again(ev) || firing) return; syncT(); const b = $("#tg"), real = mode() === "real", lim = T.type === "limit", mid = S.mids[T.coin], p = entryPx(), tp = T.tp, sl = T.sl, o = { ...T }; if (b.disabled) return;
  if (real && T.coin.includes(":")) return toast("Practice only", NOSTOCK);
  if (real && !S.X?.address) { b.disabled = true; b.textContent = "Check your wallet"; try { await connect(); toast("Wallet connected", "You're ready to trade."); } catch (e) { toast("Not connected", e.message); } ticket(); pollAcct(); return; }
  firing = true; try {
    if (!(T.amt > 0)) throw new Error("Add an amount first."); if (T.amt * T.lev < 10) throw new Error("Hyperliquid's smallest order is $10. Raise the amount or leverage.");
    const past = lim && nowFill() ? `Your limit is already past the price, so it fills now at ${px(p)}. ` : ""; if (!real && short$(T.amt, T.lev)) { $("#ta").focus(); throw new Error(T.amt > S.cash ? `You have ${usd(S.cash)} of practice money left.` : `That leaves nothing for the ${usd(T.amt * T.lev * feeRate())} fee. The most you can put in is ${usd(maxIn(S.cash, T.lev))}.`); }
    if (tp && T.side * (tp - p) <= 0) throw new Error(`${past}Take profit needs to be ${T.side > 0 ? "above" : "below"} your entry.`); if (sl && T.side * (sl - p) >= 0) throw new Error(`${past}Stop loss needs to be ${T.side > 0 ? "below" : "above"} your entry.`);
    if (sl && !(real && T.cross) && T.side * (sl - liqPx(p, T.side, T.lev, S.mk[T.coin].lev)) <= 0) throw new Error("That stop is past where you'd be liquidated. Move it closer or lower the leverage.");
    b.disabled = true; b.textContent = real ? "Placing order" : "Opening"; const name = `${o.side > 0 ? "Long" : "Short"} ${cn(o.coin)}`; let on = false, id = "x:" + o.coin;
    if (!real) {
      if (lim && o.side * (mid - p) > 0) { if (o.amt > S.cash) throw new Error(`You have ${usd(S.cash)} of practice money left.`); S.pend.unshift({ id: Date.now().toString(36), coin: o.coin, side: o.side, lev: o.lev, amt: o.amt, px: p, tpPx: tp, slPx: sl, t: Date.now() }); db.set("pend", S.pend); seenT.pend = rawT("pend"); T.tab = "ord"; toast("Limit order placed", `${name} at ${px(p)}.`); }
      else { const t = await placeTail({ mode: "practice", coin: o.coin, side: o.side, lev: o.lev, amt: o.amt, tpPx: tp, slPx: sl }); on = true; id = t.id; toast(name + " is open", `You got in at ${px(t.e)}.`); }
    } else {
      const r = await xOrder({ coin: o.coin, isBuy: o.side > 0, usd: o.amt * o.lev, leverage: o.lev, cross: o.cross, type: o.type, limitPx: p, mid, tp, sl });
      if (r.resting) { T.tab = "ord"; toast("Limit order placed", `${name} at ${px(p)}.`); } else if (r.filled) { on = true; toast(name + " is open", `You got in at ${px(r.price)}.`); } else throw new Error("The order was sent but didn't fill."); await sleep(500);
    }
    if (on) { T.tab = "pos"; closeTk(); takeoff(o.side); flash(id); } T.tp = T.sl = T.tpR = T.slR = 0;
  } catch (e) { toast("Order not placed", e.message); } finally { firing = false; }
  if (view.name === "trade") { ticket(); pollAcct(); }
}
async function pollAcct() {
  clearTimeout(acctT); if (view.name !== "trade") return; const id = view.id;
  if (mode() === "real" && S.X?.address) { try { const [, o] = await Promise.all([loadState(S.me), info({ type: "frontendOpenOrders", user: S.me }), T.tab === "his" ? loadFills(S.me, Date.now() - 7 * 864e5) : 0]); S.ord = o; } catch {} if (view.id !== id) return; upT(); acctT = setTimeout(pollAcct, 6000); }
  paintAcct();
}
/* one row per position: who you are, where you stand between losing and winning, what to do */
const ROWS = {}, busy = new Map();      // busy = rows being closed right now, so a repaint can't bring a live button back
const flash = id => { S.fl = id; setTimeout(() => { if (S.fl === id) S.fl = 0; }, 1600); };
const fromTail = t => ({ id: t.id, coin: t.coin, side: t.side, lev: t.lev, e: t.e, sz: t.sz, amt: t.amt, tp: t.tp, sl: t.sl, mode: t.mode, t });
const fromReal = p => { const g = S.ord.filter(o => o.coin === p.coin && o.isTrigger && o.reduceOnly), k = w => +g.find(o => new RegExp(w, "i").test(o.orderType))?.triggerPx || 0; return { id: "x:" + p.coin, coin: p.coin, side: p.side, lev: p.lev, e: p.e, sz: Math.abs(p.szi), amt: p.val / p.lev, tp: k("take"), sl: k("stop"), liq: p.liq, mode: "real", szi: p.szi }; };
const rowOf = r => { ROWS[r.id] = r; const m = S.mk[r.coin]; r.bad = r.sl || r.liq || (m ? liqPx(r.e, r.side, r.lev, m.lev) : r.e * (1 - r.side * .2)); r.good = r.tp || r.e + (r.e - r.bad); return r; };
function posRow(r, sub = "") {
  rowOf(r); const be = Math.max(0, Math.min(100, (r.e - r.bad) / (r.good - r.bad) * 100)) || 0, bz = busy.get(r.id), cb = (f, k, l) => `<button class="btn ${k} s" data-do="pcl" data-f="${f}" data-id="${esc(r.id)}" ${bz ? "disabled" : ""}>${bz === f ? "Closing" : l}</button>`;
  return `<div class="prow ${S.fl === r.id ? "new" : ""}" data-row="${esc(r.id)}"><a class="a" href="#/trade/${esc(r.coin)}">${ci(r.coin).replace('class="ci"', 'class="ci b"')}<span><b>${esc(cn(r.coin))} <em style="font-style:normal" class="${r.side > 0 ? "up" : "dn"}">${r.side > 0 ? "long" : "short"}</em></b><span>${sub || `${usd(r.amt, 0)} at ${r.lev}x from ${px(r.e)}`}</span></span></a><div class="rg" style="--be:${be.toFixed(1)}%"><u title="You got in at ${px(r.e)}">${be > 38 && be < 66 ? "In" : ""}</u><i></i><span>${r.sl ? "Stop" : "Wiped out"} ${px(r.bad)}</span><span>${r.tp ? "Profit " + px(r.good) : ""}</span></div><div class="g"><b>–</b><span></span></div><div class="z"><button class="btn g s" data-do="share2" data-id="${esc(r.id)}" aria-label="Share">${ic("share")}</button>${r.mode === "practice" ? `<button class="btn g s" data-do="exits" data-id="${esc(r.id)}">Edit exits</button>` : ""}${cb(".5", "g", "Close half")}${cb("1", "k", "Close")}</div></div>`;
}
function liveRows() { for (const el of $$("[data-lv]")) { const r = ROWS[el.dataset.lv], p = S.mids[r?.coin]; if (!p) continue; const v = r.side * (p - r.e) * r.sz; el.textContent = (v > 0 ? "+" : "") + usd(v); setC(el, v); }
  for (const el of $$("[data-row]")) { const r = ROWS[el.dataset.row], p = S.mids[r?.coin]; if (!p) continue; const v = r.side * (p - r.e) * r.sz, q = v / r.amt * 100, b = $(".g b", el), s = $(".g span", el); b.textContent = (v > 0 ? "+" : "") + usd(v); s.textContent = pct(q, 1); setC(b, v); setC(s, v); $(".rg i", el).style.left = Math.max(0, Math.min(100, (p - r.bad) / (r.good - r.bad) * 100)) + "%"; } }
async function closeSome(r, f) {
  syncT(); if (r.t && (r.t.closed || !S.tails.includes(r.t))) throw new Error("That trade is already closed."); if (!(S.mids[r.coin] > 0)) throw new Error("No live price yet. Try again in a moment.");
  if (r.mode === "real") { const isT = r.t; if (isT && f === 1) return closeTail(r.t); if (isT) { await connect(); if (r.t.w && r.t.w !== S.me) throw new Error(`Switch to wallet ${short(r.t.w)} to close this one.`); } await xClose(r.coin, r.side * r.sz * f, S.mids[r.coin]); if (isT) { r.t.sz *= 1 - f; r.t.amt *= 1 - f; saveT(); } toast(f < 1 ? "Half closed" : cn(r.coin) + " closed", "Done at market on Hyperliquid."); await sleep(400); return pollAcct(); }
  const t = r.t; if (f === 1) return closeTail(t); const h = { ...t, id: t.id + "h" + Date.now().toString(36), sz: t.sz * f, amt: t.amt * f }; t.sz *= 1 - f; t.amt *= 1 - f; S.tails.push(h); return closeTail(h, "Half closed");
}
function paintAcct() {
  const el = $("#ac"); if (!el) return; const real = mode() === "real", open = S.tails.filter(t => !t.closed && t.mode === "practice"), pos = Object.values(S.st[S.me]?.pos || {}).filter(p => !p.coin.includes(":")).sort((a, b) => b.val - a.val), nP = real ? (S.X?.address ? pos.length : 0) : open.length, nO = real ? S.ord.length : S.pend.length;
  const tb = (h, rows) => `<div class="ov"><table><thead><tr>${h.map(x => `<th class="${x[1] ? "opt" : ""}">${x[0]}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`, nm = (c, s, l) => `<a href="#/trade/${esc(c)}">${ci(c)}<b style="font-weight:600">${esc(cn(c))}</b> <span class="tagx ${s > 0 ? "up" : "dn"}">${s > 0 ? "Long" : "Short"}${l ? " " + l + "x" : ""}</span></a>`;
  let h; if (real && !S.X?.address) h = '<p class="mu">Connect your wallet to see your Hyperliquid positions.</p>';
  else if (T.tab === "pos") h = !nP ? `<p class="mu">Nothing open. Pick long or short and your trade lands here.</p>` : (real ? pos.map(fromReal) : open.map(fromTail)).map(r => posRow(r)).join("");
  else if (T.tab === "ord") h = !nO ? '<p class="mu">No orders waiting.</p>' : tb([["Order"], ["Price"], ["Size", 1], [""]], real ? S.ord.map(o => `<tr><td>${nm(o.coin, o.side === "B" ? 1 : -1)} <span class="mu">${esc(o.isTrigger ? o.orderType : "Limit")}</span></td><td>${px(+o.triggerPx || +o.limitPx)}</td><td class="opt">${esc(o.sz)}</td><td><button class="btn g s" data-do="xcancel" data-c="${esc(o.coin)}" data-o="${o.oid}">Cancel</button></td></tr>`).join("") : S.pend.map(q => `<tr><td>${nm(q.coin, q.side, q.lev)}</td><td>${px(q.px)}</td><td class="opt">${usd(q.amt * q.lev)}</td><td><button class="btn g s" data-do="pcancel" data-o="${q.id}">Cancel</button></td></tr>`).join(""));
  else { const rows = real ? events(S.me || "").slice(-30).reverse().map(e => `<tr><td>${nm(e.coin, e.side)} <span class="mu">${{ open: "Opened", add: "Added", trim: "Trimmed", close: "Closed", flip: "Flipped" }[e.kind]}</span></td><td class="opt">${px(e.px)}</td><td class="${cls(e.pnl)}">${e.pnl ? usd(e.pnl) : "–"}</td><td class="mu">${ago(e.t2)}</td></tr>`) : S.tails.filter(t => t.closed && t.mode === "practice").slice(0, 30).map(t => `<tr><td>${nm(t.coin, t.side, t.lev)} <span class="mu opt">${esc(t.closed.why)}</span></td><td class="opt">${px(t.closed.px)}</td><td class="${cls(t.closed.pnl)}">${usd(t.closed.pnl)}</td><td class="mu">${ago(t.closed.t)}</td></tr>`); h = rows.length ? tb([["Trade"], ["Price", 1], ["Profit"], [""]], rows.join("")) : '<p class="mu">No trades yet.</p>'; }
  el.innerHTML = `<div class="bar">${seg("tab2", [["pos", `Open${nP ? " " + nP : ""}`], ["ord", `Orders${nO ? " " + nO : ""}`], ["his", "History"]], T.tab)}<span class="mu opt" style="font-size:14px">${real ? (S.X?.address && S.st[S.me] ? usd(S.st[S.me].v) + " account" : "") : `<span id="eq">${usd(equity())}</span> practice`}</span></div>${h}`; live(el); paintMine();
}
/* a trade opens: birds leave the trader you tailed (or your button) and land on Tails */
function takeoff(side, a) { const f = S.from; S.from = null; Scene.takeoff(side, a && (f?.isConnected && f.getBoundingClientRect().width ? f : `a[href="#/t/${a}"] .av,[data-a="${a}"] .av,a.mini[href="#/t/${a}"] .av`)); }
function bird(g, x, y, a, z, f) { const k = Math.sin(f) * .55 + .45; g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(z, 0); g.quadraticCurveTo(0, -z * .22, -z * .45, -z * k); g.lineTo(-z * .12, -z * .06); g.lineTo(-z * .9, 0); g.lineTo(-z * .12, z * .06); g.lineTo(-z * .45, z * k); g.quadraticCurveTo(0, z * .22, z, 0); g.fill(); g.restore(); }
/* share picture */
async function shareSheet(id) {
  const r = ROWS[id]; if (!r) return; if (!(S.mids[r.coin] > 0) || Math.abs(r.side * (S.mids[r.coin] - r.e) * r.sz / r.amt) < 5e-4) return toast("Nothing to picture yet", "This trade is flat right now. Try again once it moves."); const p = S.mids[r.coin], v = r.side * (p - r.e) * r.sz, q = v / r.amt * 100, W = 1200, H = 675, c = document.createElement("canvas"), g = c.getContext("2d"), win = v >= 0; c.width = W; c.height = H; await document.fonts.ready;
  const s = g.createLinearGradient(0, 0, 0, H); [[0, "#c6dcea"], [.62, "#e6ecea"], [1, "#f8e6d2"]].forEach(x => s.addColorStop(...x)); g.fillStyle = s; g.fillRect(0, 0, W, H); g.fillStyle = "#fff6e4"; g.beginPath(); g.arc(890, win ? 250 : 350, 210, 0, 7); g.fill();
  let n = 7; const R = () => (n = n * 16807 % 2147483647) / 2147483647; g.fillStyle = win ? "#0b7a47" : "#c2321f"; for (let i = 0; i < 150; i++) { const a = R() * 6.28, d = Math.sqrt(R()); bird(g, 890 + Math.cos(a) * d * 280, (win ? 230 : 330) + Math.sin(a) * d * 150, (win ? -.5 : .5) + R() * .5, 8 + R() * 11, R() * 6); }
  const F = (t, x, y, f, col = "#14212b") => { g.font = f; g.fillStyle = col; g.fillText(t, x, y); }, d = '"Bricolage Grotesque",sans-serif', b = '"Figtree",sans-serif'; F("Murmur", 60, 92, "800 38px " + d); F(`${cn(r.coin)} ${r.side > 0 ? "long" : "short"} ${r.lev}x`, 60, 232, "700 52px " + d); F(pct(q, 1), 52, 400, "800 172px " + d, win ? "#0b7a47" : "#c2321f"); F(`In at ${px(r.e)}, now ${px(p)}`, 60, 462, "500 30px " + b); F("httpss.lol/murmur", 60, 622, "500 28px " + b); if (r.mode === "practice") { g.font = "600 26px " + b; const w = g.measureText("Practice trade").width; g.fillStyle = "#14212b"; g.beginPath(); g.roundRect(W - 60 - w - 36, 585, w + 36, 52, 12); g.fill(); F("Practice trade", W - 60 - w - 18, 620, g.font, "#ffffff"); }
  const txt = `${r.mode === "practice" ? "Practice trade: " : ""}${cn(r.coin)} ${r.side > 0 ? "long" : "short"} ${r.lev}x, ${pct(q, 1)}`; await picOut(c, { head: "Share this trade", txt, file: cn(r.coin), url: CFG.site });
}

/* ---------- the coin ---------- */
let FW = { vol: 1e6, d: null };
async function linkSol() {
  if (!CFG.ca) throw new Error("The coin isn't live yet. Fee tiers open with it."); const w = window.phantom?.solana || window.solana; if (!w) throw new Error("No Solana wallet found. Install Phantom, or open this page in Phantom's browser.");
  const k = (await w.connect()).publicKey.toString(), j = await fetch(`${CFG.api}coin?mint=${CFG.ca}&owner=${k}`).then(r => r.json()); if (j.balance == null) throw new Error("Solana didn't answer. Try again in a moment.");
  S.sol = k; S.bal = j.balance; toast("Coins counted", appFee() < CFG.fee && CFG.builder ? `Your fee is now ${feePct(appFee())}.` : `You hold ${coins(S.bal)} $${CFG.ticker}.`); if (view.name === "coin") route(true);
}
function vCoin(id) {
  document.title = "$" + CFG.ticker + " | Murmur"; const on = !!CFG.builder, live2 = !!CFG.ca, f0 = feePct(CFG.fee), B = CFG.burns;
  M.innerHTML = `<div class="pg"><h1>$${CFG.ticker}</h1><p class="sub">Every real trade on Murmur will pay a ${f0} fee. ${CFG.burn}% of it buys $${CFG.ticker} and burns it, and the rest runs the app.${on && live2 ? "" : " This starts when the coin launches."}</p>
  <div class="fw"><div class="whl" id="wh"><canvas aria-hidden="true"></canvas><div class="c"><span>Example burn</span><b id="fb"></b><span id="fx"></span></div>${[[50, 11, "Trade", "long, short or tail"], [83, 50, "Fee", f0 + " a side"], [50, 89, "Buy", CFG.burn + "% of fees"], [17, 50, "Burn", "gone for good"]].map(x => `<div class="stn" style="left:${x[0]}%;top:${x[1]}%">${x[2]}<span>${x[3]}</span></div>`).join("")}</div>
  <div class="tcol"><section class="card"><h2>Spin it yourself</h2><div class="fl"><label class="l" for="fv">If Murmur trades this much a day <span id="fl"></span></label><input type="range" id="fv" min="0" max="100" value="${(Math.log10(FW.vol) - 4) / 4 * 100}"></div><div class="kv">Fees a day<b id="ff"></b></div><div class="kv">Buys and burns<b id="fbb"></b></div><div class="kv">Runs the app<b id="fr2"></b></div><p class="mu" style="font-size:13px;margin-top:8px">Math at the full ${f0} fee. It's an example, not a forecast.</p></section>
  <section class="card"><h2>Lower fees for holders</h2>${[[0, CFG.fee], ...CFG.tiers].map(([n, f]) => `<div class="tier ${S.sol && tierFee(S.bal) === f ? "on" : ""}"><b>${n ? coins(n) + " $" + CFG.ticker : "No coins"}</b><span>${feePct(f)} a side</span></div>`).join("")}<button class="btn ${live2 ? "y" : "g"} w" data-do="sol" style="margin-top:8px" ${live2 ? "" : "disabled"}>${S.sol ? `You hold ${coins(S.bal)}` : live2 ? "Check my coins" : "Opens at launch"}</button></section></div></div>
  <div class="stats"><div class="stat"><span>Fees earned</span><b id="f1">${on ? "…" : "Not on yet"}</b></div><div class="stat"><span>Coins burned</span><b id="f2">${live2 ? "…" : "–"}</b></div><div class="stat"><span>Supply left</span><b id="f3">${live2 ? "…" : "–"}</b></div><div class="stat"><span>Burns so far</span><b>${B.length}</b></div></div>
  <div class="cols"><section class="card"><h2>Burn log</h2>${B.length ? `<div class="ov"><table><thead><tr><th>Date</th><th>Spent</th><th>Burned</th><th></th></tr></thead><tbody>${B.map(x => `<tr><td>${esc(x.t)}</td><td>${usd(x.usd)}</td><td>${coins(x.coins)}</td><td><a style="text-decoration:underline" href="https://solscan.io/tx/${encodeURIComponent(x.tx)}" target="_blank" rel="noopener">Transaction</a></td></tr>`).join("")}</tbody></table></div>` : '<p class="mu">No burns yet. Each one gets listed here with its Solana transaction, so anyone can check it.</p>'}<p class="mu" style="font-size:14px;margin-top:14px">Fees are collected in USDC on Hyperliquid. The team swaps them and burns by hand for now. Burning lowers supply; it doesn't promise a price.</p></section>${coinCard().replace(/<a class="btn y s w"[^>]*#\/coin.*?<\/a>/, "")}</div></div>`;
  const sl = $("#fv"), up = () => { FW.vol = 10 ** (4 + sl.value / 25); const f = FW.vol * CFG.fee / 1e5, b = f * CFG.burn / 100; $("#fl").textContent = big(FW.vol); $("#fx").textContent = "a day at " + big(FW.vol); $("#ff").textContent = usd(f, 0); $("#fb").textContent = $("#fbb").textContent = usd(b, 0); $("#fr2").textContent = usd(f - b, 0); }; sl.oninput = up; up(); wheel($("#wh canvas"), id);
  if (on || live2) fetch(`${CFG.api}coin?mint=${CFG.ca}&builder=${CFG.builder}`).then(r => r.json()).then(j => { if (view.id !== id) return; if (on) $("#f1").textContent = j.fees == null ? "–" : usd(j.fees); if (live2) { $("#f2").textContent = j.burned == null ? "–" : coins(j.burned); $("#f3").textContent = j.supply == null ? "–" : coins(j.supply); } }).catch(() => {});
}
function wheel(c, id) {            // the flock flies the loop; more volume, faster loop
  const g = c.getContext("2d"), k = Math.min(2, devicePixelRatio || 1), P = Array.from({ length: 120 }, (_, i) => ({ a: i / 120 * 6.283 + Math.random() * .3, r: .39 + (Math.random() + Math.random() - 1) * .075, s: .7 + Math.random() * .7, f: Math.random() * 6 })); let w = 0;
  const draw = () => { const n = c.clientWidth; if (n !== w) { w = n; c.width = c.height = n * k; g.setTransform(k, 0, 0, k, 0, 0); } g.clearRect(0, 0, w, w); g.fillStyle = "#14212b"; const v = .0016 + (Math.log10(FW.vol) - 4) * .0034;
    for (const b of P) { b.a += v * (.85 + b.s * .2); b.f += .3; const wob = Math.sin(b.a * 3 + b.f * .04) * .012, x = w * (.5 + Math.cos(b.a) * (b.r + wob)), y = w * (.5 + Math.sin(b.a) * (b.r + wob)), z = w / 72 * b.s, q = Math.sin(b.f) * .5 + .5; g.save(); g.translate(x, y); g.rotate(b.a + 1.571); g.beginPath(); g.moveTo(z, 0); g.quadraticCurveTo(0, -z * .22, -z * .45, -z * q); g.lineTo(-z * .12, 0); g.lineTo(-z * .45, z * q); g.quadraticCurveTo(0, z * .22, z, 0); g.fill(); g.restore(); } };
  let last = 0; (function loop(t) { if (view.id !== id || !c.isConnected) return; if (!calm) requestAnimationFrame(loop); if (t && t - last < 14) return; last = t || 0; draw(); })();
}

function vTails() {
  document.title = "Tails | Murmur"; const o = S.tails.filter(t => !t.closed), c = S.tails.filter(t => t.closed), au = Object.entries(S.auto).filter(x => x[1].on), won = c.filter(t => t.closed.pnl > 0).length, done = c.reduce((s, t) => s + (t.closed.pnl || 0), 0);
  const tag = t => `<span class="tagx" style="background:var(--sf2)">${t.mode === "real" ? "Real" : "Practice"}</span>`, src = t => t.a ? `${t.side === t.src ? "Tailing" : "Fading"} ${esc(nameOf(t.a))}` : "Your own trade";
  M.innerHTML = `<div class="pg"><h1>Your tails</h1><p class="sub">Practice and real trades you've opened here. This list lives in this browser.</p>${momH}<div class="stats"><div class="stat"><span>Practice balance</span><b id="eq">${usd(equity())}</b></div><div class="stat"><span>Open</span><b>${o.length}</b></div><div class="stat"><span>Closed profit</span><b class="${cls(done)}">${usd(done)}</b></div><div class="stat"><span>Won</span><b>${c.length ? Math.round(won / c.length * 100) + "%" : "–"}</b></div></div>
  ${au.length ? `<section class="card" style="margin-bottom:14px"><h2>Auto-tailing</h2><p class="mu" style="margin:-6px 0 8px">Runs while Murmur is open in a tab.</p>${au.map(([a, x]) => `<div class="mini"><a href="#/t/${a}">${av(a, "s")}</a><a class="nm" href="#/t/${a}"><b>${esc(nameOf(a))}</b><span class="mu">${usd(x.amt, 0)} per trade at ${x.lev}x, ${x.mode}</span></a><button class="btn g s" data-do="auto" data-a="${a}">Edit</button></div>`).join("")}</section>` : ""}
  <section>${o.length ? o.map(t => posRow(fromTail(t), `${usd(t.amt, 0)} at ${t.lev}x, ${t.mode}<br>${src(t)}${t.exit ? ", exits with them" : ""}`)).join("") : `<div class="empty"><h3>No open tails</h3><p>Pick a trade off the feed and tail it with practice money. You have ${usd(S.cash)} to try it with.</p><a class="btn y" href="#/">Open the feed</a></div>`}</section>
  ${c.length ? `<section class="card sec ov"><div class="bar"><h2 style="margin:0">History</h2><button class="btn g s" data-do="reset">Reset practice</button></div><table><thead><tr><th>Trade</th><th class="opt">From</th><th class="opt">Entry</th><th class="opt">Exit</th><th>Result</th></tr></thead><tbody>${c.map(t => `<tr><td><b style="font-weight:600">${esc(cn(t.coin))}</b> <span class="tagx ${t.side > 0 ? "up" : "dn"}">${t.side > 0 ? "Long" : "Short"} ${t.lev}x</span><br><span class="mu" style="font-size:13px">${esc(t.closed.why)}</span></td><td class="opt">${src(t)}</td><td class="opt">${px(t.e)}</td><td class="opt">${px(t.closed.px)}</td><td class="${t.closed.pnl == null ? "" : cls(t.closed.pnl)}">${t.closed.pnl == null ? "–" : usd(t.closed.pnl)}</td></tr>`).join("")}</tbody></table></section>` : ""}</div>`;
}

async function vThread(id) {
  const key = (view.k === "p" ? "p:" : "t:") + view.arg; let card = "", miss = false;
  const find = () => { if (view.k === "p") { const p = S.posts.find(p => p.id === view.arg); return p && postCard(p, true); } const e = events(view.arg.split(":")[0]).find(e => e.k === key); return e && evCard(e); };
  card = find();
  const paint = () => { const rs = replies(key).slice().reverse(), dr = $("#ct")?.value || ""; M.innerHTML = `<div class="pg" style="max-width:660px"><a class="btn g s" href="#/" style="margin-bottom:14px">${ic("back")}Feed</a>${card || (miss ? '<div class="empty"><h3>This isn\'t here anymore</h3><p>The post was removed, or the trade is too old to load.</p></div>' + onTape() : '<div class="sk"></div>')}${receipt(key)}${miss ? "" : `<div class="card sec"><textarea id="ct" maxlength="280" placeholder="Add a comment" aria-label="Comment" style="min-height:76px"></textarea><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn k s" data-do="reply" data-k="${esc(key)}">Comment</button></div></div><div class="feed sec">${rs.map(p => postCard(p, true)).join("") || '<p class="mu" style="text-align:center;padding:18px">No comments yet.</p>'}</div>`}</div>`; if ($("#ct")) $("#ct").value = dr; live(M); fillBest(M); watchSparks(M); };
  paint(); if (card) return;
  if (view.k === "e") { const q = view.arg.split(":"), a = q[0], t = q.at(-1); if (isAddr(a) && +t) { await Promise.allSettled([loadFills(a, +t - 1), loadState(a)]); } } else await loadPosts();
  if (view.id !== id) return; card = find(); miss = !card; paint();
}

/* ---------- sheets ---------- */
const D = $("#sheet"); const toastsHome = () => { if (!D.open && !P.open) document.body.append($("#toasts")); }; P.addEventListener("close", toastsHome); D.addEventListener("close", () => { if (!D.open) S.sheet = null; toastsHome(); }); D.addEventListener("click", e => { if (e.target === D) D.close(); });
const shHead = t => `<div class="hd"><h2 id="shT">${t}</h2><button class="ic" data-do="x" aria-label="Close">${ic("x")}</button></div>`;
const openD = h => { const a = D.open && D.contains(document.activeElement) ? document.activeElement : null, k = a && (a.id ? "#" + a.id : a.dataset.v != null && a.parentNode.dataset.seg ? `[data-seg="${a.parentNode.dataset.seg}"] [data-v="${a.dataset.v}"]` : ""); document.body.append($("#toasts")); if (!D.open) $("#toasts").innerHTML = ""; D.innerHTML = `<div class="sh">${h}</div>`; if (!D.open) D.showModal(); D.append($("#toasts")); if (k) D.querySelector(k)?.focus(); };
let prq = 0; new MutationObserver(() => { if (!prq) prq = requestAnimationFrame(() => { prq = 0; $$(".chips button,.seg button").forEach(b => { const v = String(b.classList.contains("on")); if (b.getAttribute("aria-pressed") !== v) b.setAttribute("aria-pressed", v); }); }); }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });      // a modal covers the page, so messages have to live inside it
const tog = (id, on, b, s) => `<button class="tog" role="switch" id="${id}" aria-checked="${on}"><span><b>${b}</b><span>${s}</span></span><i></i></button>`;
const feeRows = n => `<div class="kv">Hyperliquid fee<b>${usd(n * FEE)}</b></div>${appFee() ? `<div class="kv">Murmur fee, ${feePct(appFee())}<b>${usd(n * appFee() / 1e5)}</b></div>` : ""}`;
function tailSheet(ds) {
  const m = S.mk[ds.c]; if (!m) return toast("One second", "Markets are still loading.");
  const a = ds.a || null, src = +ds.s, e0 = +ds.e || 0, call = (ds.k || "").startsWith("p:"), their = a && !call ? S.st[a]?.pos[ds.c] : null;
  const o = { fade: !!ds.fade, amt: db.get("amt", 100), lev: Math.min(m.lev, their ? Math.min(their.lev, 5) : 5), stop: .5, exit: !!their, mode: db.get("mode", "practice") }; const max = Math.min(m.lev, 40), side = () => o.fade ? -src : src, lev0 = o.lev;
  const draw = () => {
    const sd = side(), L = sd > 0;
    openD(`${shHead(a ? (o.fade ? "Fade " : "Tail ") + esc(nameOf(a)) : (L ? "Long " : "Short ") + esc(cn(ds.c)))}
    ${a ? `<div class="full seg" data-seg="fade"><button data-v="0" class="${o.fade ? "" : "on"}">Tail</button><button data-v="1" class="${o.fade ? "on" : ""}">Fade</button></div>` : ""}
    <div class="gap"><div class="big"><span class="${L ? "up" : "dn"}">${L ? "Long" : "Short"}</span> ${esc(cn(ds.c))}</div>${e0 ? `<div class="trk"><i class="bt"></i><i class="m" id="mT"></i><i class="m you" id="mY"></i></div><div class="lg"><div>${call ? "Called at" : "They got in at"}<b>${px(e0)}</b></div><div>You'd get<b data-px="${ds.c}">–</b></div></div><p id="gp" style="font-size:14px;margin-top:10px"></p>` : `<div class="lg" style="margin-top:8px"><div>Price now<b data-px="${ds.c}">–</b></div></div>`}<p id="thr" class="thr"></p></div>
    <div class="fl"><label class="l" for="am">Amount <span id="fr"></span></label><div class="inp"><span style="font:700 25px var(--d)">$</span><input id="am" inputmode="decimal" value="${o.amt}"></div><p class="er" id="ame"></p><div class="chips" id="amc">${[25, 100, 250, 1000].map(v => `<button data-n="${v}">$${v}</button>`).join("")}</div></div>
    <div class="fl"><label class="l" for="lv">Leverage <span id="ll">${o.lev}x</span></label><input type="range" id="lv" min="1" max="${max}" value="${o.lev}"></div>
    <div class="fl"><div class="l">Stop loss <span>Closes if you lose this much</span></div><div class="chips" id="sc">${[[0, "Off"], [.25, "25%"], [.5, "50%"], [.75, "75%"]].map(v => `<button data-n="${v[0]}" class="${o.stop === v[0] ? "on" : ""}">${v[1]}</button>`).join("")}</div><p class="rsk cap" id="scap"></p></div>
    ${their ? tog("ex", o.exit, "Exit when they exit", "Works while Murmur is open in a tab") : ""}
    <div id="kv"></div>
    <div class="end"><div class="full seg" data-seg="mode"><button data-v="practice" class="${o.mode === "practice" ? "on" : ""}">Practice money</button><button data-v="real" class="${o.mode === "real" ? "on" : ""}">Real USDC</button></div><p class="lose" id="lz"></p><button class="btn ${o.mode === "real" ? "k" : "y"} w" id="gob"></button><small>${o.mode === "real" ? "Places a real order on Hyperliquid from your wallet. You can lose the full amount." : "Live prices, practice money. Nothing leaves your wallet."}</small></div>`);
    const am = $("#am"); am.oninput = () => { o.amt = +am.value.replace(/[^\d.]/g, "") || 0; upd(); };
    $("#ame").onclick = x => { if (!x.target.closest("button")) return; o.amt = o.mode === "real" ? Math.floor((S.st[S.me]?.free || 0) * .995 / (1 + o.lev * feeRate()) * 100) / 100 : maxIn(S.cash, o.lev); am.value = o.amt; upd(); };
    $("#amc").onclick = x => { if (x.target.dataset.n) { o.amt = +x.target.dataset.n; am.value = o.amt; upd(); } }; $("#lv").oninput = x => { o.lev = +x.target.value; upd(); };
    $("#sc").onclick = x => { if (x.target.dataset.n != null) { o.stop = +x.target.dataset.n; $$("#sc button").forEach(b => b.classList.toggle("on", b === x.target)); upd(); } };
    if ($("#ex")) $("#ex").onclick = x => { o.exit = !o.exit; x.currentTarget.setAttribute("aria-checked", o.exit); };
    D.onSeg = (n, v) => { if (n === "fade") o.fade = v === "1"; else { o.mode = v; db.set("mode", v); } draw(); };
    $("#gob").onclick = async x => { const b = x.currentTarget; if (again(x) || firing) return; syncT(); if (o.mode === "practice" && o.amt <= S.cash && short$(o.amt, o.lev)) { am.focus(); return toast("Not opened", `That leaves nothing for the fee. The most you can put in is ${usd(maxIn(S.cash, o.lev))}.`); } b.disabled = true; b.textContent = o.mode === "real" ? "Check your wallet…" : "Opening…"; db.set("amt", o.amt);
      firing = true; try { const t = await placeTail({ ...o, a, coin: ds.c, side: side(), srcSide: src }); D.close(); toast(`${t.side > 0 ? "Long" : "Short"} ${cn(ds.c)} is open`, `${usd(t.amt)} at ${t.lev}x, entry ${px(t.e)}. It's in Tails.`); takeoff(t.side, a); flash(t.mode === "real" ? "x:" + t.coin : t.id); if (view.name === "trade") pollAcct(); else if (view.name === "tails") route(true); } catch (err) { toast("Not opened", err.message); if (D.open) { b.disabled = false; upd(); } } finally { firing = false; } };
    S.sheet = upd; live(D);
  };
  const upd = () => {
    if (!$("#gob")) return; const p = S.mids[ds.c], sd = side(), cut = Math.min(o.stop, fullLoss(o.lev, m.lev) * .9); $("#ll").textContent = o.lev + "x"; $$("#amc button").forEach(b => b.classList.toggle("on", +b.dataset.n === o.amt));
    $("#fr").textContent = o.mode === "practice" ? usd(S.cash) + " to practice with" : S.st[S.me] ? usd(S.st[S.me].free) + " free" : "";
    if (e0) { const g = (p - e0) / e0 * 100, better = g * sd < 0, w = Math.min(46, Math.abs(g) * 12), x0 = 50 - Math.sign(g) * w / 2, x1 = 50 + Math.sign(g) * w / 2; $("#mT").style.left = x0 + "%"; $("#mY").style.left = x1 + "%"; const b = $(".trk .bt"); b.style.left = Math.min(x0, x1) + "%"; b.style.width = Math.abs(x1 - x0) + "%"; $("#gp").innerHTML = Math.abs(g) < .1 ? "You'd get nearly the same price." : `Your price is <b class="${better ? "up" : "dn"}">${Math.abs(g).toFixed(2)}% ${better ? "better" : "worse"}</b> than ${call ? "the callout" : "theirs"}.${!better && Math.abs(g) > 2 ? " Most of this move may be done." : ""}`; }
    setErr($("#ame"), $("#am"), amtErr(o.amt, o.lev, o.mode)); const k = fullLoss(o.lev, m.lev) * .9; capNote($("#scap"), o.lev, k, o.stop); $$("#sc button").forEach(b => { b.disabled = +b.dataset.n > k; b.classList.toggle("on", +b.dataset.n === o.stop && !b.disabled); });
    $("#lz").innerHTML = $("#ame").textContent ? "" : `${o.stop ? `Stop loss closes this at about <b class="dn">${usd(-o.amt * cut)}</b>.` : `You can lose all <b class="dn">${usd(o.amt)}</b>.`} Each 1% your way makes <b class="up">+${usd(o.amt * o.lev * .01)}</b>.`;
    if (a && !call) { const g = their && p ? their.side * (p - their.e) / their.e * 100 : NaN; $("#thr").innerHTML = !their ? "They're out of this trade now." : their.side !== src ? `They're ${their.side > 0 ? "long" : "short"} now, the other way from this trade.` : `They're ${their.side > 0 ? "long" : "short"} at ${their.lev}x${isFinite(g) ? (Math.abs(g) < .05 ? ", about flat" : `, <b class="${cls(g)}">${g > 0 ? "up" : "down"} ${Math.abs(g).toFixed(1)}%</b> since they got in`) : ""}. You start at ${lev0}x${o.fade ? ", the other way" : ""}.${isKol(a) ? ` <span class="mu">${tagK(a)}.</span>` : ""}`; }
    $("#kv").innerHTML = `<div class="kv">Position size<b>${usd(o.amt * o.lev)}</b></div><div class="kv">Liquidation, roughly<b>${o.lev === 1 && sd > 0 ? "None" : px(liqPx(p, sd, o.lev, m.lev))}</b></div>${o.stop ? `<div class="kv">Stop loss at<b>${px(p * (1 - sd * cut / o.lev))}</b></div>` : ""}${feeRows(o.amt * o.lev)}`;
    const b = $("#gob"); if (!b.disabled) b.textContent = `${sd > 0 ? "Long" : "Short"} ${cn(ds.c)} with ${usd(o.amt, o.amt % 1 ? 2 : 0)}`;
  };
  draw();
}
function autoSheet(a) {
  const c = { amt: 50, lev: 3, mode: "practice", fade: false, ...S.auto[a] };
  const draw = () => {
    openD(`${shHead("Auto-tail " + esc(nameOf(a)))}<p class="mu">When they open a new trade, you open the same one. When they exit, you exit.</p><div class="full seg" data-seg="fade"><button data-v="0" class="${c.fade ? "" : "on"}">Tail them</button><button data-v="1" class="${c.fade ? "on" : ""}">Fade them</button></div>
    <div class="fl"><label class="l" for="am">Amount per trade</label><div class="inp"><span style="font:700 25px var(--d)">$</span><input id="am" inputmode="decimal" value="${c.amt}"></div></div><div class="fl"><label class="l" for="lv">Leverage <span id="ll">${c.lev}x</span></label><input type="range" id="lv" min="1" max="20" value="${c.lev}"></div>
    <div><div class="kv">Stop loss on every trade<b>50%</b></div><div class="kv">Most open at once<b>5 trades</b></div><div class="kv">Skips if the price already ran<b>1.5%</b></div></div><p class="warn">Keep Murmur open in a tab. Close it and auto-tail stops, including the exits.</p>
    <div class="end"><div class="full seg" data-seg="mode"><button data-v="practice" class="${c.mode === "practice" ? "on" : ""}">Practice money</button><button data-v="real" class="${c.mode === "real" ? "on" : ""}">Real USDC</button></div><button class="btn y w" id="aon">${c.on ? "Save changes" : "Turn on auto-tail"}</button>${c.on ? '<button class="btn g w" id="aoff">Turn off</button>' : ""}<small>${c.mode === "real" ? "Trades are placed without asking you each time. You can lose the full amount on each one." : "Live prices, practice money."}</small></div>`);
    $("#am").oninput = x => c.amt = +x.target.value.replace(/[^\d.]/g, "") || 0; $("#lv").oninput = x => { c.lev = +x.target.value; $("#ll").textContent = c.lev + "x"; }; D.onSeg = (n, v) => { if (n === "fade") c.fade = v === "1"; else c.mode = v; draw(); };
    $("#aon").onclick = async x => { const b = x.currentTarget; b.disabled = true; try { if (c.amt * c.lev < 10) throw new Error("Hyperliquid's smallest order is $10. Raise the amount or leverage."); if (c.mode === "real") await connect(); S.auto[a] = { ...c, on: true, since: c.on ? c.since : Date.now() }; db.set("auto", S.auto); setWatch(); D.close(); toast("Auto-tail is on", `Watching ${nameOf(a)} for the next trade.`); route(true); } catch (e) { toast("Not turned on", e.message); b.disabled = false; } };
    if ($("#aoff")) $("#aoff").onclick = () => { S.auto[a].on = false; db.set("auto", S.auto); D.close(); toast("Auto-tail is off", "Trades already open stay open."); route(true); };
  }; draw();
}
function compose(coin) {
  const o = { side: "long", c: S.mk[coin] ? coin : "", x: "" };
  const draw = () => {
    openD(`${shHead("Make a callout")}<div class="fl"><label class="l" for="cx">What are you seeing? <span id="cl">280 left</span></label><textarea id="cx" maxlength="280" placeholder="Say why, or just make the callout">${esc(o.x)}</textarea></div><div class="fl"><label class="l" for="cc2">Coin</label><div class="inp"><select id="cc2"><option value="">No coin, just a post</option>${Object.values(S.mk).sort((a, b) => b.vol - a.vol).map(m => `<option value="${esc(m.c)}" ${m.c === o.c ? "selected" : ""}>${esc(cn(m.c))}</option>`).join("")}</select></div></div>${o.c ? `<div class="full seg" data-seg="side"><button data-v="long" class="${o.side === "long" ? "on" : ""}">Long</button><button data-v="short" class="${o.side === "short" ? "on" : ""}">Short</button></div><div class="kv">Price recorded when you post<b data-px="${esc(o.c)}">–</b></div>` : ""}<div class="end"><button class="btn k w" id="cp">Post</button><small>You sign once with your wallet to post. It can't move funds.</small></div>`);
    const t = $("#cx"), left = () => $("#cl").textContent = 280 - t.value.length + " left"; t.oninput = () => { o.x = t.value; left(); }; left(); $("#cc2").onchange = e => { o.c = e.target.value; draw(); }; D.onSeg = (n, v) => { o.side = v; draw(); };
    $("#cp").onclick = async x => { const b = x.currentTarget; if (!o.x.trim() && !o.c) return toast("Write something first", "Or pick a coin to make a callout."); b.disabled = true; b.textContent = "Posting…"; try { const r = await api("post", { text: o.x, call: o.c ? { coin: o.c, side: o.side } : null }); S.posts.unshift(r.post); D.close(); toast(o.c ? "Callout posted" : "Posted"); o.c ? location.hash = "#/p/" + r.post.id : view.name === "feed" ? paintFeed() : view.name === "callouts" ? (S.ct = "new", paintCallouts()) : location.hash = "#/p/" + r.post.id; } catch (e) { toast("Not posted", e.message); b.disabled = false; b.textContent = "Post"; } }; live(D);
  }; draw();
}

/* change where an open practice trade closes. Touches only its take profit and stop. */
function exitSheet(id) {
  syncT(); const t = ROWS[id]?.t, m = S.mk[t?.coin]; if (!t || t.closed || t.mode !== "practice") return toast("That trade is already closed."); if (!m) return toast("One second", "Markets are still loading.");
  const L = t.side > 0, cap = fullLoss(t.lev, m.lev) * .9, at = r => t.e * (1 + t.side * r / t.lev), o = { tp: t.tp || 0, sl: t.sl || 0 }, near = (a, b) => a && Math.abs(a - b) / b < 1e-4, money = p => t.side * (p - t.e) * t.sz;
  const pick = (k, r) => r === 0 ? 0 : +plain(Math.max(at(k === "tp" ? r : -r), 10 ** -dp(t.e))), on = (k, r) => r ? near(o[k], at(k === "tp" ? r : -r)) : !o[k];
  openD(`${shHead("Edit exits")}<div class="gap"><div class="big">${esc(cn(t.coin))} <span class="${L ? "up" : "dn"}">${L ? "long" : "short"}</span></div><div class="lg" style="margin-top:8px"><div>You got in at<b>${px(t.e)}</b></div><div>Price now<b data-px="${esc(t.coin)}">–</b></div></div></div>
  <div class="fl"><div class="l">Take profit <span id="x1n"></span></div><div class="chips x" id="x1">${TPS.map(x => `<button data-r="${x[0]}">${x[1]}</button>`).join("")}</div><div class="inp sm"><input id="x1p" inputmode="decimal" placeholder="Or type a price" aria-label="Take profit price"></div></div>
  <div class="fl"><div class="l">Stop loss <span id="x2n"></span></div><div class="chips x" id="x2">${SLS.map(x => `<button data-r="${x[0]}" ${x[0] > cap ? "disabled" : ""}>${x[1]}</button>`).join("")}</div><p class="rsk cap" id="xcap"></p><div class="inp sm"><input id="x2p" inputmode="decimal" placeholder="Or type a price" aria-label="Stop loss price"></div></div>
  <div class="end"><p class="er" id="xe" role="status"></p><button class="btn y w" id="xs">Save exits</button><small>Practice trade. Exits work while Murmur is open in a tab.</small></div>`);
  capNote($("#xcap"), t.lev, cap, 0);
  const bad = () => { const p = S.mids[t.coin]; return !(p > 0) ? "No live price yet. Try again in a moment." : o.tp && t.side * (o.tp - p) <= 0 ? `The price is already past that take profit. Put it ${L ? "above" : "below"} ${px(p)}.` : o.sl && t.side * (o.sl - p) >= 0 ? `The price is already past that stop. Put it ${L ? "below" : "above"} ${px(p)}.` : o.sl && t.side * (o.sl - liqPx(t.e, t.side, t.lev, m.lev)) <= 0 ? "That stop is past where you'd be liquidated. Move it closer." : ""; };
  const upd = () => { if (!$("#xs")) return; for (const [i, k] of [["1", "tp"], ["2", "sl"]]) { $$(`#x${i} button`).forEach(b => b.classList.toggle("on", on(k, +b.dataset.r))); const f = $(`#x${i}p`); if (document.activeElement !== f) f.value = plain(o[k]); $(`#x${i}n`).innerHTML = o[k] ? `closes at about <b class="${cls(money(o[k]))}">${money(o[k]) > 0 ? "+" : ""}${usd(money(o[k]))}</b>` : k === "sl" ? "off, you can lose it all" : "off"; } const e = bad(), x = $("#xe"); if (x.textContent !== e) x.textContent = e; };
  for (const [i, k] of [["1", "tp"], ["2", "sl"]]) { $("#x" + i).onclick = e => { const b = e.target.closest("[data-r]"); if (b) { o[k] = pick(k, +b.dataset.r); $(`#x${i}p`).value = plain(o[k]); upd(); } }; $(`#x${i}p`).oninput = e => { o[k] = N(e.target.value); upd(); }; }
  $("#xs").onclick = () => { syncT(); if (t.closed || !S.tails.includes(t)) { D.close(); return toast("That trade is already closed."); } const e = bad(); if (e) return toast("Exits not saved", e); t.tp = o.tp; t.sl = o.sl; saveT(); D.close(); toast("Exits saved", `${o.tp ? "Takes profit at " + px(o.tp) : "No take profit"}. ${o.sl ? "Stops at " + px(o.sl) : "No stop loss"}.`); if (view.name === "tails") route(true); paintAcct(); };
  S.sheet = upd; upd(); live(D);
}

/* the phone ticket behaves like a dialog: focus moves in, stays in, Escape closes it, focus goes back */
const phone = matchMedia("(max-width:820px)");
function openTk() { if (!phone.matches) return; document.body.classList.add("tko"); $("#toasts").innerHTML = ""; const k = $(".tkc"); k.setAttribute("role", "dialog"); k.setAttribute("aria-modal", "true"); k.setAttribute("aria-label", "Trade " + cn(T.coin)); k.tabIndex = -1; requestAnimationFrame(() => k.focus({ preventScroll: true })); }
function closeTk() { if (!document.body.classList.contains("tko")) return; document.body.classList.remove("tko"); const k = $(".tkc"); if (k) { k.removeAttribute("role"); k.removeAttribute("aria-modal"); } ($(`.mls [data-s="${S.tkb || 1}"]`))?.focus({ preventScroll: true }); }
document.addEventListener("keydown", e => {
  if (!document.body.classList.contains("tko") || D.open || P.open) return; if (e.key === "Escape") { e.preventDefault(); return closeTk(); } if (e.key !== "Tab") return;
  const k = $(".tkc"), l = $$("button:not([disabled]),input,a[href]", k).filter(x => x.offsetParent), a = document.activeElement, i = l.indexOf(a); if (!l.length) return; if (!k.contains(a) || i < 0 || (e.shiftKey ? i === 0 : i === l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); }
});

/* ---------- clicks ---------- */
document.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || D.open || P.open) return;
  if (e.key === "/") { e.preventDefault(); palette(); } else if (view.name === "trade" && /^[ls]$/i.test(e.key)) { T.side = e.key.toLowerCase() === "l" ? 1 : -1; if (!T.tpR) T.tp = 0; if (!T.slR) T.sl = 0; ticket(); }
});
document.addEventListener("click", async e => {
  if (e.target === document.body && document.body.classList.contains("tko")) return closeTk(); if (e.target.closest("#hgo") && phone.matches && !e.metaKey && !e.ctrlKey && !e.shiftKey) S.tk = 1;      // on a phone the hero button lands on the open ticket, Long picked; you still press Long to trade
  const sg = e.target.closest("[data-seg] button"); if (sg) { const n = sg.parentNode.dataset.seg, v = sg.dataset.v; if (D.contains(sg)) return D.onSeg?.(n, v); if (n === "pal") { pt = v; pi = 0; palList(); return; } if (n === "tab") { S.tab = v; mark(sg); paintFeed(); } else if (n === "win") { S.win = +v; mark(sg); paintTraders(); } else view.onSeg?.(v); return; }
  const b = e.target.closest("[data-do]"); if (!b) { const r = e.target.closest("[data-go]"); if (r && !e.target.closest("a,button")) location.hash = r.dataset.go; return; }
  const d = b.dataset, a = d.a; e.preventDefault();
  try { switch (d.do) {
    case "x": D.close(); break; case "tail": S.from = b.querySelector(".av") || b.closest(".post,.hpos,.kc,.ld,.vh,.mini,.top")?.querySelector(".av"); tailSheet(d); break; case "auto": autoSheet(a); break; case "compose": compose(d.c); break; case "fresh": paintFeed(); $("#feed").scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" }); break;
    case "sort": S.sort = +d.i; paintTraders(); break;
    case "follow": { const on = !S.follow.has(a); on ? S.follow.add(a) : S.follow.delete(a); db.set("follow", [...S.follow]); $$(`[data-do=follow][data-a="${a}"]`).forEach(x => x.outerHTML = followB(a)); setWatch(); if (on) { if (!S.st[a]) pull(a).catch(() => {}); toast("Following " + nameOf(a), "Their trades show up in your feed."); } if (S.sess && S.sess.a !== a) api("follow", { who: a, on }).then(x => S.fol[a] = x.n).catch(() => {}); break; }
    case "connect": b.disabled = true; try { await connect(); toast("Wallet connected", "You can place real trades now."); if (view.name !== "feed") route(true); } finally { b.disabled = false; } break;
    case "pal": palette(); break;
    case "prof": await signIn(); profSheet(); break;
    case "talk": { const t = $("#tkx"), x = t.value.trim(); if (!x) { t.focus(); break; } b.disabled = true; try { const r = await api("post", { text: x }); t.value = ""; S.posts.unshift(r.post); paintTalk(); toast("Posted"); } finally { b.disabled = false; } break; }
    case "go": P.close(); setHash("#/trade/" + d.c); break;
    case "hc": S.hc = d.c; paintHero(); if ($("#hb").getBoundingClientRect().top < 40) scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }); break;
    case "top": scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }); break;
    case "tko": S.tkb = b.dataset.s; T.side = +d.s; if (!T.tpR) T.tp = 0; if (!T.slR) T.sl = 0; ticket(); openTk(); break;
    case "tkx": closeTk(); break;
    case "share2": await shareSheet(d.id); break;
    case "pcl": { const q = ROWS[d.id], o = b.textContent; if (again(e) || busy.has(d.id)) break; busy.set(d.id, d.f); b.disabled = true; b.textContent = "Closing"; const bx = (b.closest(".prow,.mb") || b).getBoundingClientRect(), t0 = Date.now(), fee = q.sz * (q.e + S.mids[q.coin]) * (q.t?.fr || feeRate()), net = q.side * (S.mids[q.coin] - q.e) * q.sz - fee; try { await closeSome(q, +d.f); const x = S.tails.find(t => t.closed?.t >= t0 && t.coin === q.coin); Scene.landed((x?.closed.pnl ?? net) >= 0, bx); } finally { busy.delete(d.id); actAt = Date.now(); b.disabled = false; b.textContent = o; if (view.name === "tails") route(true); paintAcct(); if (document.activeElement === document.body) ($("#ac .seg button.on") || $("#main")).focus({ preventScroll: true }); } break; }
    case "exits": exitSheet(d.id); break;
    case "torow": { T.tab = "pos"; flash(d.id); paintAcct(); $(`[data-row="${CSS.escape(d.id)}"]`)?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" }); break; }
    case "xclose": { b.disabled = true; b.textContent = "Closing…"; try { await xClose(d.c, +d.z, S.mids[d.c]); toast(cn(d.c) + " closed", "Closed at market on Hyperliquid."); await pollAcct(); } catch (x) { b.disabled = false; b.textContent = "Close"; throw x; } break; }
    case "xcancel": { b.disabled = true; const X = await connect(); await X.cancel(d.c, +d.o); toast("Order canceled"); await pollAcct(); break; }
    case "pcancel": syncT(); S.pend = S.pend.filter(q => q.id !== d.o); db.set("pend", S.pend); seenT.pend = rawT("pend"); paintAcct(); break;
    case "sol": await linkSol(); break;
    case "close": { const t = S.tails.find(t => t.id === d.id); b.disabled = true; b.textContent = "Closing…"; try { await closeTail(t); } catch (x) { b.disabled = false; b.textContent = "Close trade"; throw x; } break; }
    case "copy": await navigator.clipboard.writeText(d.v); toast("Copied"); break;
    case "rename": openD(`${shHead("Rename this trader")}<p class="mu">Only you see this name.</p><div class="inp"><input id="rn" maxlength="24" value="${esc(S.names[a] || "")}" placeholder="${esc(nameOf(a))}" aria-label="Name"></div><div class="end"><button class="btn k w" id="rs">Save name</button></div>`); $("#rs").onclick = () => { const v = $("#rn").value.trim(); v ? S.names[a] = v : delete S.names[a]; db.set("names", S.names); D.close(); route(true); }; break;
    case "reset": openD(`${shHead("Reset practice?")}<p class="mu">This clears your practice trades, waiting limit orders and history, and puts the balance back to $10,000. Real trades stay.</p><div class="end"><button class="btn k w" id="rz">Reset practice</button><button class="btn g w" data-do="x">Keep it</button></div>`); $("#rz").onclick = () => { syncT(); S.pend = []; db.set("pend", S.pend); S.tails = S.tails.filter(t => t.mode === "real"); S.cash = 10000; saveT(); D.close(); route(); }; break;
    case "vsc": S.vc = d.c; paintSoc(); break;
    case "rcx": db.set("recapX", Date.now()); paintSoc(); break;
    case "share": { const sp = picSpec(d.k); if (sp) { await picSheet(sp); break; } if (!/^[pt]:/.test(d.k)) { toast("Nothing to picture yet", "There's no result to show right now."); break; } const k = d.k, u = CFG.site + (k.startsWith("p:") ? "#/p/" : "#/e/") + k.slice(2); if (navigator.share && innerWidth < 820) await navigator.share({ url: u }).catch(() => {}); else { await navigator.clipboard.writeText(u); toast("Link copied", "Anyone who opens it can tail the trade."); } break; }
    case "reply": { const t = $("#ct"), x = t.value.trim(); if (!x) { t.focus(); break; } b.disabled = true; try { const r = await api("post", { text: x, re: d.k }); t.value = ""; S.posts.unshift(r.post); view.name === "trader" ? paintWall(view.arg.toLowerCase()) : route(true); } finally { b.disabled = false; } break; }
    case "like": { const r = await api("like", { id: d.id }); const was = S.liked.has(d.id); was ? S.liked.delete(d.id) : S.liked.add(d.id); db.set("liked", [...S.liked].slice(-500)); const i = S.posts.findIndex(p => p.id === d.id); if (i > -1) S.posts[i] = r.post; view.name === "feed" ? paintFeed() : view.name === "community" ? paintTalk() : view.name === "trader" ? paintWall(view.arg.toLowerCase()) : route(true); break; }
    case "report": await api("report", { id: d.id }); toast("Reported", "Posts with three reports are hidden."); break;
    case "del": openD(`${shHead("Delete this post?")}<p class="mu">Its comments go too. This can't be undone.</p><div class="end"><button class="btn k w" id="dy">Delete post</button><button class="btn g w" data-do="x">Keep it</button></div>`); $("#dy").onclick = async x => { x.currentTarget.disabled = true; try { await api("delete", { id: d.id }); S.posts = S.posts.filter(p => p.id !== d.id && p.re !== "p:" + d.id); D.close(); view.name === "feed" ? paintFeed() : route(true); } catch (err) { D.close(); toast("Not deleted", err.message); } }; break;
  } } catch (x) { toast("That didn't work", x.message); }
});
/* ---------- community ---------- */
const isKol = a => !!S.kol[a];
const badge = a => S.prof[a] ? `<svg class="bdg v" viewBox="0 0 20 20" role="img" aria-label="Verified owner"><title>Signed with this wallet</title><path d="M10 1l2.500 2 3.200-.2.800 3.100L19 8l-1.200 3 .7 3.100-2.900 1.300L13.800 18 10.700 17 7.500 18l-1.800-2.600-2.900-1.300.700-3.100L2 8l2.500-2.100.800-3.100L8.500 3z"/><path d="M6.500 10l2.500 2.500 4.500-5" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>` : isKol(a) ? `<svg class="bdg" viewBox="0 0 20 20" role="img" aria-label="Big name, reported wallet, not confirmed"><title>Big name. Reported wallet, not confirmed.</title><path d="M10 1.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L10 14.900l-5.200 2.800 1-5.900L1.500 7.700l5.900-.8z"/></svg>` : "";
const nmB = a => `<b>${esc(nameOf(a))}${badge(a)}</b>`;
const HOW = { self: "This wallet uses the name on Hyperliquid itself.", wide: "Several public sources link this wallet to them. They haven't confirmed it here.", one: "One public source links this wallet to them. They haven't confirmed it." };
const topPos = a => Object.values(S.st[a]?.pos || {}).filter(p => S.mk[p.coin]).sort((x, y) => y.val - x.val)[0];
const lastT = a => events(a).at(-1)?.t2 || 0;
const kSub = k => { const f = S.fol[k.a] || 0; return `${k.x ? "@" + esc(k.x) : short(k.a)}${f ? `, ${f} follower${f > 1 ? "s" : ""}` : ""}`; };
const kTail = (k, p, c, t) => `<button class="btn ${c} s" data-do="tail" data-a="${k.a}" data-c="${esc(p.coin)}" data-s="${p.side}" data-e="${p.e}">${t || "Tail"}</button>`, quietF = a => followB(a).replace("btn k", "btn g");
const k30 = k => { const d = k.d?.[2]?.[0]; return `<div class="k30"><b class="${d == null ? "" : cls(d)}">${d == null ? "–" : sgn(d)}</b><span>last 30 days</span></div>`; };
function kolLead(k) {             // the biggest trade gets the sky
  const p = topPos(k.a), l = birdsOf(k.a), c = esc(cn(p.coin));
  return `<article class="ld"><div class="lh"><div class="who"><a href="#/t/${k.a}" aria-label="${esc(k.n)}">${av(k.a)}</a><a class="nm" href="#/t/${k.a}">${nmB(k.a)}<span>${tagK(k.a)}</span></a></div>${k30(k)}</div><p class="lb"><em class="${p.side > 0 ? "up" : "dn"}">${p.side > 0 ? "Long" : "Short"}</em> ${c} <b>${big(p.val)}</b></p><p class="lf"><span>${p.lev}x leverage</span><span>in at <b>${px(p.e)}</b></span><span><b data-ch="${esc(p.coin)},${p.side},${p.e}">–</b> since</span><span>${l.length > 1 ? `biggest of ${l.length} open trades` : "their only open trade"}</span></p>${flyC("b", k.a, "xl")}<div class="row">${kTail(k, p, "y", "Tail " + c)}<button class="btn g s" data-do="tail" data-fade="1" data-a="${k.a}" data-c="${esc(p.coin)}" data-s="${p.side}" data-e="${p.e}">Fade it</button>${quietF(k.a)}</div></article>`;
}
function kolCard(k) {
  const p = topPos(k.a), l = birdsOf(k.a), v = l.reduce((n, x) => n + x.val, 0), h = Math.round(46 + 40 * Math.max(0, Math.min(1, Math.log10(Math.max(1e4, v) / 1e4) / 3.6)));
  return `<article class="kc"><div class="who"><a href="#/t/${k.a}" aria-label="${esc(k.n)}">${av(k.a)}</a><a class="nm" href="#/t/${k.a}">${nmB(k.a)}<span>${kSub(k)}</span>${runB(k.a)}</a></div><div class="kt" style="--h:${h}px">${flyC("r", k.a)}</div><a class="kp" href="#/t/${k.a}"><b><em class="${p.side > 0 ? "up" : "dn"}">${p.side > 0 ? "Long" : "Short"}</em> ${esc(cn(p.coin))} ${big(p.val)}</b><span><i data-ch="${esc(p.coin)},${p.side},${p.e}">–</i> ${l.length > 1 ? `since entry, ${l.length} open` : "since entry"}</span></a>${k30(k)}<div class="kb2">${kTail(k, p, "t")}${quietF(k.a)}</div></article>`;
}
const kolFlat = k => `<article class="kf"><div class="who"><a href="#/t/${k.a}" aria-label="${esc(k.n)}">${av(k.a, "s")}</a><a class="nm" href="#/t/${k.a}">${nmB(k.a)}<span>${lastT(k.a) ? "Last trade " + ago(lastT(k.a)) : "Quiet lately"}</span></a></div><button class="btn g s" data-do="auto" data-a="${k.a}">Tail the next one</button></article>`;
function vCommunity() {
  document.title = "Community | Murmur";
  M.innerHTML = `<div class="pg"><div class="top"><div class="nm"><h1>Community</h1></div><button class="btn g" data-do="prof">${S.me && S.prof[S.me] ? "Edit my profile" : "Set up my profile"}</button></div><p class="sub">Big names, live. See what they're holding, then tail or fade it in a tap. Tail copies the trade. Fade bets against it.</p>
  <div class="bar"><h2 style="font-size:26px">Big names</h2>${seg("ks", [["hot", "Trading now"], ["win", "Best 30 days"], ["size", "Biggest"]], S.ks || "hot")}</div><div id="kg"></div>
  <p class="onsky">Each bird is one open trade: longs over the line, shorts under it, bigger bird for a bigger trade. Names come from public reports, with the source on each profile. None of them are partnered with Murmur. Is one of these you? Sign in with that wallet and set up your profile to get verified.</p>
  <section id="h2h" class="h2h in"></section>
  <div class="cols"><section><h2 style="font-size:26px;margin-bottom:12px">Talk</h2><textarea id="tkx" maxlength="280" placeholder="What's the market doing?" aria-label="Write a post" style="min-height:84px"></textarea><div class="row" style="justify-content:flex-end;margin:10px 0 8px"><button class="btn g s" data-do="compose">Make a callout</button><button class="btn y s" data-do="talk">Post</button></div><div class="feed" id="tf2"></div></section><aside class="side" id="cs3"></aside></div></div><section class="eve" id="eve"></section>`;
  view.onSeg = v => { S.ks = v; $$('[data-seg="ks"] button').forEach(b => b.classList.toggle("on", b.dataset.v === v)); paintKols(); }; paintKols(); paintTalk(); paintSoc();
}
function paintKols() {
  const g = $("#kg"); if (!g) return; if (!S.kols.length) { g.innerHTML = '<div class="sk" style="height:220px"></div>'.repeat(3); return; } const m = S.ks || "hot", val = a => topPos(a)?.val || 0;
  const l = [...S.kols].sort(m === "win" ? (a, b) => (b.d?.[2][0] ?? -1e12) - (a.d?.[2][0] ?? -1e12) : m === "size" ? (a, b) => val(b.a) - val(a.a) : (a, b) => lastT(b.a) - lastT(a.a)), on = l.filter(k => val(k.a)), off = l.filter(k => !val(k.a)), ld = m === "win" ? on[0] : [...on].sort((a, b) => val(b.a) - val(a.a))[0], rest = on.filter(k => k !== ld);
  g.innerHTML = (ld ? kolLead(ld) : "") + (rest.length ? `<div class="kg">${rest.map(kolCard).join("")}</div>` : "") + (off.length ? `<div class="kfs"><h3>${posReady() ? "Flat right now" : "Checking their trades"}</h3>${off.map(kolFlat).join("")}</div>` : ""); live(g); fly(g); paintEve();
}
const wallTag = p => p.re?.startsWith("w:") ? `<p class="mu" style="font-size:14px;margin:0 0 -10px;padding-top:14px">On <a href="#/t/${esc(p.re.slice(2))}" style="color:var(--tx);font-weight:500">${esc(nameOf(p.re.slice(2)))}</a>'s wall</p>` : "";
function paintTalk() {
  const f = $("#tf2"); if (!f) return; const l = S.posts.filter(p => !p.re || p.re.startsWith("w:")).slice(0, 50);
  f.innerHTML = l.length ? l.map(p => wallTag(p) + postCard(p)).join("") : onTape() + '<p class="mu" style="padding:16px 0">Nobody has posted yet. Say something first. You sign once with your wallet, and it has to be one that trades.</p>';
  const c = callers().slice(0, 5), fo = Object.entries(S.fol).sort((a, b) => b[1] - a[1]).slice(0, 5), row = (a, r) => `<a class="mini" href="#/t/${a}">${av(a, "s")}<span class="nm">${nmB(a)}</span>${r}</a>`;
  $("#cs3").innerHTML = `<section><div class="bar" style="margin:0 0 4px"><h2 style="margin:0">Top traders this week</h2><a class="mu" style="font-size:14px;text-decoration:underline" href="#/traders">See all</a></div>${[...S.list].sort((a, b) => b.d[1][0] - a.d[1][0]).slice(0, 6).map(t => row(t.a, `<b class="up" style="font-weight:600">${sgn(t.d[1][0])}</b>`)).join("")}</section>
  ${!c.length && !fo.length ? '<section class="card"><h2>Be first on the board</h2><p class="mu" style="margin-bottom:12px">The best callers and most followed people get listed here. Nobody has made a callout or followed anyone yet.</p><button class="btn g s w" data-do="compose">Make a callout</button></section>' : `<section><h2>Best callers</h2>${c.length ? c.map(x => row(x.a, `<b class="${cls(x.s / x.n)}" style="font-weight:600">${pct(x.s / x.n, 1)}</b>`)).join("") : '<p class="mu">Nobody has made a callout yet. Make one and you\'re first.</p>'}</section>
  <section><h2>Most followed</h2>${fo.length ? fo.map(([a, n]) => row(a, `<span class="mu">${n}</span>`)).join("") : '<p class="mu">Follows start counting once people sign in.</p>'}</section>`}`; live(f); fillBest(f); watchSparks(f);
}
function profSheet() {
  const p = S.prof[S.me] || {}; openD(`${shHead("Your profile")}<p class="mu">Your name shows on your posts, callouts and trades. You sign with your wallet, so people know it's your wallet.</p><div class="fl"><label class="l" for="pn">Name</label><div class="inp"><input id="pn" maxlength="20" autocomplete="off" value="${esc(p.n || "")}"></div></div><div class="fl"><label class="l" for="pb">About you <span>Optional</span></label><textarea id="pb" maxlength="140" style="min-height:84px">${esc(p.b || "")}</textarea></div><div class="end"><button class="btn y w" id="ps">Save profile</button><small>Free. It can't move funds.</small></div>`);
  $("#ps").onclick = async e => { const b = e.currentTarget; b.disabled = true; b.textContent = "Check your wallet"; try { const r = await api("profile", { name: $("#pn").value.trim(), bio: $("#pb").value }); S.prof[S.me] = r.prof; D.close(); toast("Profile saved", "You're verified as " + r.prof.n + "."); nav(); route(true); } catch (x) { toast("Not saved", x.message); b.disabled = false; b.textContent = "Save profile"; } };
}
function idLine(a) {              // why we think this wallet is who it says
  const k = S.kol[a], p = S.prof[a], lk = (h, t) => `<a href="${esc(h)}" target="_blank" rel="noopener" style="text-decoration:underline;color:var(--tx)">${t}</a>`;
  return p ? `<p class="idl">${badge(a)}<span>Signed by the owner of this wallet.${p.b ? " " + esc(p.b) : ""}</span></p>` : k ? `<p class="idl">${badge(a)}<span>${HOW[k.how]} ${lk(k.src, "Source")}${k.x ? ` ${lk("https://x.com/" + encodeURIComponent(k.x), "@" + esc(k.x) + " on X")}` : ""}</span></p>` : "";
}
function paintWall(a) { const w = $("#wl"); if (!w) return; const r = replies("w:" + a); w.innerHTML = r.map(p => postCard(p)).join("") || '<p class="mu" style="padding:12px 0">Nothing here yet.</p>'; live(w); }

/* ---------- callouts ---------- */
const best = new Map();
async function loadBest(p) {          // furthest the price ran in the callout's favor, from real candles
  const h = best.get(p.id); if (h && Date.now() - h.at < 12e4) return; best.set(p.id, { v: h?.v, at: Date.now() });
  const age = Date.now() - p.t, [iv, ms] = age < 6 * 36e5 ? ["1m", 6e4] : age < 4 * 864e5 ? ["15m", 9e5] : ["4h", 144e5], s = p.c.side === "long" ? 1 : -1;
  try { const k = (await info({ type: "candleSnapshot", req: { coin: p.c.coin, interval: iv, startTime: p.t, endTime: Date.now() } }, true)).filter(x => x.t >= p.t); best.set(p.id, { at: Date.now(), v: k.length ? Math.max(0, ...k.map(x => s * ((s > 0 ? +x.h : +x.l) - p.c.px) / p.c.px * 100)) : 0 }); } catch {}
}
const moveOf = p => (p.c.side === "long" ? 1 : -1) * (S.mids[p.c.coin] - p.c.px) / p.c.px * 100;
const calls = () => S.posts.filter(p => p.c && !p.re);
function callers() { const m = {}; for (const p of calls()) { const v = moveOf(p); if (!isFinite(v)) continue; const x = m[p.a] ||= { a: p.a, n: 0, w: 0, s: 0 }; x.n++; x.s += v; if (v > 0) x.w++; } return Object.values(m).sort((a, b) => b.s / b.n - a.s / a.n); }
function vCallouts() {
  document.title = "Callouts | Murmur";
  M.innerHTML = `<div class="pg"><div class="top"><div class="nm"><h1>Callouts</h1></div><button class="btn y" data-do="compose">Make a callout</button></div><p class="sub">Call a coin long or short. The price is recorded the moment you post, so the callout keeps the price you called it at.</p>${momH}<div class="cols"><div><div class="bar" id="cb"></div><div class="feed" id="cf"></div></div><aside class="side" id="cs2"></aside></div></div>`;
  view.onSeg = v => { S.ct = v; paintCallouts(); }; paintCallouts();
}
function paintCallouts() {
  const f = $("#cf"); if (!f) return; const cs = calls(), t = S.ct || (cs.length ? "new" : "wallets");
  $("#cb").innerHTML = seg("ct", [["new", "Newest"], ["top", "Best now"], ["wallets", "Wallet entries"]], t);
  if (t === "wallets") { const l = watch.flatMap(a => events(a).filter(e => (e.kind === "open" || e.kind === "flip") && Date.now() - e.t < 36 * H && worth(e))).sort((a, b) => b.t - a.t).slice(0, 30); f.innerHTML = `<p class="mu" style="padding:0 4px">New positions from the top wallets on your feed. These are trades, and nobody wrote them as a callout.</p>` + (l.length ? l.map(evCard).join("") : S.ready ? '<div class="empty"><h3>No new entries</h3><p>Nobody on your feed opened a fresh position in the last day and a half.</p></div>' : '<div class="sk"></div>'.repeat(3)); }
  else { const l = t === "top" ? [...cs].sort((a, b) => moveOf(b) - moveOf(a)) : cs; f.innerHTML = l.length ? l.slice(0, 60).map(p => postCard(p)).join("") : '<div class="empty"><h3>No callouts yet</h3><p>Be the first. Pick a coin and a side, and your record starts from that price.</p><button class="btn k" data-do="compose">Make a callout</button></div>' + onTape(); }
  moment(); const c = callers().slice(0, 8);
  $("#cs2").innerHTML = `<section class="card"><h2>Best callers</h2>${c.length ? c.map((x, i) => `<a class="mini" href="#/t/${x.a}">${av(x.a, "s")}<span class="nm">${nmB(x.a)}<span class="mu">${x.w} of ${x.n} winning</span></span><b class="${cls(x.s / x.n)}" style="font-weight:600">${pct(x.s / x.n, 1)}</b></a>`).join("") + '<p class="mu" style="font-size:13px;margin-top:8px">Average move since each callout, before leverage.</p>' : '<p class="mu" style="margin-bottom:12px">Nobody is on the board yet. Make a callout and you start it.</p><button class="btn g s w" data-do="compose">Make a callout</button>'}</section>`;
  live(M); fillBest(M); watchSparks(M);
}
async function fillBest(root) { const ids = $$("[data-best]", root).slice(0, 14); for (const el of ids) { const p = S.posts.find(p => p.id === el.dataset.best); if (!p) continue; await loadBest(p); const v = best.get(p.id)?.v; if (v != null && el.isConnected) el.textContent = pct(Math.max(v, moveOf(p) || 0)); } }
const mark = b => $$("button", b.parentNode).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });

/* ---------- head to head, recap, records, pictures ---------- */
const NOTE = "Big names are reported wallets, not confirmed. None are partnered with Murmur.", tagK = a => S.prof[a] ? "Signed with this wallet" : "Reported wallet, not confirmed";
const clock = t => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), H = 36e5;
const setH = (el, h) => { if (!el || el._h === h) return false; el._h = h; el.innerHTML = h; live(el); return true; };
const roeOf = p => p.side * (S.mids[p.coin] - p.e) / p.e * p.lev * 100, gainOf = p => (S.mids[p.coin] - p.e) * p.szi, sideT = s => `<em class="${s > 0 ? "up" : "dn"}">${s > 0 ? "long" : "short"}</em>`;
/* a wallet's tape stops at 70 rows. If that cuts into the window, we can't add it up, so it's left out. */
const cutOff = (a, from) => { const f = S.fills[a]; return !f || KNOWN.get(a) > from || (!RAW.has(a) && f.length >= 70 && f[0].time > from); };
function duels() {
  const m = {}; for (const k of S.kols) for (const p of Object.values(S.st[k.a]?.pos || {})) if (S.mk[p.coin] && S.mids[p.coin] > 0 && p.e > 0) (m[p.coin] ||= { c: p.coin, l: [], s: [] })[p.side > 0 ? "l" : "s"].push({ a: k.a, p });
  const all = Object.values(m); all.forEach(d => { d.l.sort((x, y) => y.p.val - x.p.val); d.s.sort((x, y) => y.p.val - x.p.val); });
  const low = d => Math.min(d.l[0].p.val, d.s[0].p.val); return { all, on: all.filter(d => d.l.length && d.s.length).sort((x, y) => low(y) - low(x)) };
}
const DU = {};
function duelCard(d) {
  DU[d.c] = d; const c = esc(cn(d.c)), C = esc(d.c), L = d.l[0], R = d.s[0], ml = d.l.length - 1, ms = d.s.length - 1, half = (x, k) => `<div class="vh ${k}"><a class="who" href="#/t/${x.a}">${av(x.a)}<span class="nm">${nmB(x.a)}<span>${tagK(x.a)}</span></span></a><p class="vp">${x.p.side > 0 ? '<em class="up">Long</em>' : '<em class="dn">Short</em>'} ${big(x.p.val)}</p><p class="vn"><b data-vg="${k}">–</b> <span data-vr="${k}"></span></p><p class="mu">In at ${px(x.p.e)}, ${x.p.lev}x leverage</p><button class="btn ${k === "l" ? "up" : "dn"} s w" data-do="tail" data-a="${x.a}" data-c="${C}" data-s="${x.p.side}" data-e="${x.p.e}">Tail the ${k === "l" ? "long" : "short"}</button></div>`;
  return `<article class="card vs" data-vs="${C}"><div class="bar"><h3><a href="#/vs/${C}">${ci(d.c)}Who's against who on ${c}</a></h3><button class="btn g s" data-do="share" data-k="vs:${C}">Share picture</button></div><div class="vg">${half(L, "l")}${half(R, "s")}</div><div class="split vb"><i></i></div><p class="vl"></p><p class="mu fine">${ml || ms ? [ml && `${ml} more long`, ms && `${ms} more short`].filter(Boolean).join(", ") + ". " : ""}Positions as of ${clock(Math.min(S.stAt[L.a], S.stAt[R.a]))}, prices live. ${NOTE}</p></article>`;
}
function liveVs() {
  for (const el of $$("[data-vs]")) {
    const d = DU[el.dataset.vs]; if (!d || !(S.mids[d.c] > 0)) continue; const q = { l: roeOf(d.l[0].p), s: roeOf(d.s[0].p) };
    for (const k of ["l", "s"]) { const b = $(`[data-vg=${k}]`, el), x = $(`[data-vr=${k}]`, el), g = gainOf(d[k][0].p); b.textContent = sgn(g); setC(b, g); x.textContent = pct(q[k], 1) + " on margin"; }
    const g = q.l - q.s, t = Math.abs(g) < .1 ? "Dead even right now." : `${nameOf(d[g > 0 ? "l" : "s"][0].a)} is ${Math.max(q.l, q.s) < 0 ? "losing less" : "ahead"}: ${pct(Math.max(q.l, q.s), 1)} against ${pct(Math.min(q.l, q.s), 1)} on margin.`, v = $(".vl", el); $(".vb i", el).style.width = 50 + Math.max(-44, Math.min(44, g / 2)) + "%"; if (v.textContent !== t) v.textContent = t;
  }
}
const quietVs = ds => { const t = [...ds.all].sort((x, y) => y.l.length + y.s.length - x.l.length - x.s.length)[0], n = t ? t.l.length + t.s.length : 0; return `<div class="card vs"><h3>No big names on opposite sides right now</h3><p class="mu">${n > 1 ? `The one most of them share is <a href="#/trade/${esc(t.c)}" style="color:var(--tx);text-decoration:underline">${esc(cn(t.c))}</a>: ${n} of them, all ${sideT(t.l.length ? 1 : -1)}. ${NOTE}` : "This fills in when two of them disagree on a coin."}</p></div>`; };
const posReady = () => S.ready || S.kols.some(k => S.st[k.a]);
function paintSoc() {
  const ds = duels(), h = $("#h2h"), cr = ds.on.slice(0, 6), d = cr.find(x => x.c === S.vc) || cr[0];
  if (h) setH(h, d ? duelCard(d) + (cr.length > 1 ? `<div class="vc" role="group" aria-label="Other matchups">${cr.map(x => `<button data-do="vsc" data-c="${esc(x.c)}" class="btn ${x === d ? "k" : "g"} s" aria-pressed="${x === d}">${esc(cn(x.c))}</button>`).join("")}</div>` : "") : posReady() ? quietVs(ds) : '<div class="sk" style="height:220px"></div>');
  const v = $("#vsp"); if (v) {
    const want = view.arg.toLowerCase(), x = want && ds.on.find(y => y.c.toLowerCase() === want || cn(y.c).toLowerCase() === want), rest = ds.on.filter(y => y !== x).slice(0, 6), list = (l, s) => l.length ? `<section><h2>${s > 0 ? "Long" : "Short"}</h2>${l.map(y => `<div class="mini"><a href="#/t/${y.a}" aria-label="${esc(nameOf(y.a))}">${av(y.a, "s")}</a><a class="nm" href="#/t/${y.a}">${nmB(y.a)}<span class="mu">${big(y.p.val)} at ${y.p.lev}x from ${px(y.p.e)}</span></a><b data-ch="${esc(y.p.coin)},${y.p.side},${y.p.e}">–</b></div>`).join("")}</section>` : "";
    document.title = (x ? `Who's against who on ${cn(x.c)}` : "Who's against who") + " | Murmur";
    setH(v, !posReady() ? '<div class="sk" style="height:260px"></div>' : x ? `${duelCard(x)}${x.l.length + x.s.length > 2 ? `<div class="card two2 sec">${list(x.l, 1)}${list(x.s, -1)}<p class="mu fine">Price move since each of them got in, before leverage. ${NOTE}</p></div>` : ""}${rest.length ? `<h2 class="h2b">Other matchups</h2><div class="vc">${rest.map(y => `<a class="btn g s" href="#/vs/${esc(y.c)}">${esc(cn(y.c))}</a>`).join("")}</div>` : ""}`
      : `${want ? `<div class="card vs"><h3>The ${esc(cn(view.arg))} matchup isn't on right now</h3><p class="mu">It ended when one side got out or switched.${rest.length ? " Here's who disagrees now." : ""}</p></div>` : ""}${rest.length ? rest.map(duelCard).join("") : quietVs(ds)}`);
  }
  const r = $("#rcp"); if (r) setH(r, Date.now() - db.get("recapX", 0) > 12 * H ? recapCard() : ""); const t = $("#tdp"); if (t) setH(t, todayPage()); $$("[data-tape]").forEach(e => setH(e, tapeList())); $$("[data-rec]").forEach(e => setH(e, recLine(e.dataset.rec))); liveVs();
}
function vVs() { document.title = "Who's against who | Murmur"; M.innerHTML = '<div class="pg nar"><h1>Who\'s against who</h1><p class="sub">Two big names, one coin, opposite sides. Ahead means the better return on what they put up.</p><div id="vsp"></div></div>'; paintSoc(); }
function vToday() { document.title = "The last 24 hours | Murmur"; M.innerHTML = '<div class="pg nar"><div class="top"><div class="nm"><h1>The last 24 hours</h1></div><button class="btn g" data-do="share" data-k="today">Share picture</button></div><p class="sub">What the watched wallets closed and opened.</p><div id="tdp"></div></div>'; paintSoc(); }

/* the last 24 hours, added up from the same trades the feed shows */
function recap() {
  const from = Date.now() - 24 * H, has = watch.filter(a => S.fills[a]), ok = has.filter(a => !cutOff(a, from)), coin = {}; let at = 0, top = null; const w = [];
  for (const a of ok) { at = Math.max(at, S.stAt[a] || 0); let s = 0, n = 0; for (const e of events(a)) { if (e.t2 < from) continue; if (/close|trim|flip/.test(e.kind) && isFinite(e.pnl)) { s += e.pnl; n++; } if (e.kind === "open" || e.kind === "flip") { ((coin[e.coin] ||= { c: e.coin, l: new Set(), s: new Set() })[e.side > 0 ? "l" : "s"]).add(a); if (still(e) && (!top || e.ntl > top.ntl)) top = e; } } if (n && Math.abs(s) >= 1) w.push({ a, s, n }); }
  w.sort((x, y) => y.s - x.s); const num = x => new Set([...x.l, ...x.s]).size, hot = Object.values(coin).sort((x, y) => num(y) - num(x))[0];
  return { w, best: w[0]?.s > 0 ? w[0] : null, worst: w.at(-1)?.s < 0 ? w.at(-1) : null, hot: hot && num(hot) > 1 ? { c: hot.c, n: num(hot), l: hot.l.size, s: hot.s.size } : null, top, n: ok.length, out: has.length - ok.length, at };
}
const rcAny = r => r.best || r.worst || r.hot || r.top;
const rcFoot = (r, kol) => `<p class="mu fine">Closed trades, before fees, watched wallets only. ${r.n} wallet${r.n === 1 ? "" : "s"}${r.out ? `, ${r.out} left out because their history here is incomplete` : ""}. As of ${clock(r.at)}.${kol ? " " + NOTE : ""}</p>`;
const rcKol = r => [r.best?.a, r.worst?.a, r.top?.a].some(a => a && isKol(a));
const hotT = h => h.l && h.s ? `${h.l} long, ${h.s} short` : h.l ? "all long" : "all short";
function rcGrid(r) {
  const it = (t, h, x, s) => `<a class="rci" href="${h}"><span>${t}</span>${x}<small>${s}</small></a>`, p = a => `<b class="rw">${av(a, "s")}<span>${esc(nameOf(a))}${badge(a)}</span></b>`, m = x => `<b class="${cls(x.s)}">${sgn(x.s)}</b> from ${x.n} exit${x.n > 1 ? "s" : ""}`;
  return `<div class="rcg">${r.best ? it("Best day", "#/t/" + r.best.a, p(r.best.a), m(r.best)) : ""}${r.worst ? it("Worst day", "#/t/" + r.worst.a, p(r.worst.a), m(r.worst)) : ""}${r.hot ? it("Most opened coin", "#/trade/" + esc(r.hot.c), `<b class="rw">${ci(r.hot.c)}<span>${esc(cn(r.hot.c))}</span></b>`, `${r.hot.n} wallets, ${hotT(r.hot)}`) : ""}${r.top ? it("Biggest new position", "#/e/" + esc(r.top.k.slice(2)), p(r.top.a), `${big(r.top.ntl)} ${sideT(r.top.side)} on ${esc(cn(r.top.coin))} at ${px(r.top.px)}`) : ""}</div>`;
}
const evRow = (e, btn = "") => `<div class="mini"><a href="#/t/${e.a}" aria-label="${esc(nameOf(e.a))}">${av(e.a, "s")}</a><a class="nm" href="#/e/${esc(e.k.slice(2))}">${nmB(e.a)}<span>${evSay(e)}, ${ago(e.t2)}</span></a><span class="wr">${/close|trim/.test(e.kind) ? `<b class="${cls(e.pnl)}">${sgn(e.pnl)}</b><span>before fees</span>` : `<b>${big(e.ntl)}</b><span>at ${px(e.px)}</span>`}</span>${btn}</div>`;
const pickEv = (l, n) => { const s = new Set(); return l.filter(e => { const k = e.a + e.coin; return !s.has(k) && s.add(k); }).slice(0, n); };
function sinceT(t) { const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return Date.now() - t > 36 * H ? "Showing the last 36 hours" : "Since " + clock(t) + (!days ? "" : days === 1 ? (d.getHours() >= 18 ? " last night" : " yesterday") : " on " + d.toLocaleDateString([], { weekday: "long" })); }
function recapCard() {
  if (!S.ready && !taped.size) return ""; const r = recap(), from = Math.max(S.since || 0, Date.now() - 36 * H), back = S.since && Date.now() - S.since > 15 * 6e4; let top = "", kol = rcKol(r);
  if (back) { const of = l => pickEv(l.filter(a => !cutOff(a, from)).flatMap(a => events(a).filter(e => e.t2 > from && worth(e))).sort((x, y) => y.ntl - x.ntl), 3), l = of([...S.follow]), ev = l.length ? l : of(S.kols.map(k => k.a)); kol ||= ev.some(e => isKol(e.a)); top = `<h2>${sinceT(S.since)}</h2>${ev.map(e => evRow(e)).join("") || '<p class="mu">Nothing changed since your last visit.</p>'}`; }
  if (!top && !rcAny(r)) return "";
  return `<section class="card rc"><button class="ic rx" data-do="rcx" aria-label="Hide the recap" title="Hide">${ic("x")}</button>${top}${rcAny(r) ? `<h2>The last 24 hours</h2>${rcGrid(r)}${rcFoot(r, kol)}<div class="row"><a class="btn g s" href="#/today">See the whole day</a><button class="btn g s" data-do="share" data-k="today">Share picture</button></div>` : ""}</section>`;
}
function todayPage() {
  if (!S.ready && !taped.size) return '<div class="sk" style="height:260px"></div>'; const r = recap(); if (!rcAny(r)) return '<div class="empty"><h3>Nothing to add up yet</h3><p>' + (r.out ? "The trade history here doesn't reach back 24 hours, so it can't be added up." : "None of the watched wallets closed or opened a trade here in the last 24 hours.") + '</p><a class="btn k" href="#/">Open the feed</a></div>';
  const row = x => `<div class="mini"><a href="#/t/${x.a}" aria-label="${esc(nameOf(x.a))}">${av(x.a, "s")}</a><a class="nm" href="#/t/${x.a}">${nmB(x.a)}<span class="mu">${x.n} exit${x.n > 1 ? "s" : ""}</span></a><b class="${cls(x.s)}">${sgn(x.s)}</b></div>`, win = r.w.filter(x => x.s > 0).slice(0, 5), lose = r.w.filter(x => x.s < 0).reverse().slice(0, 5);
  return `<section class="card rc">${rcGrid(r)}</section><div class="card two2 sec">${win.length ? `<section><h2>Made the most</h2>${win.map(row).join("")}</section>` : ""}${lose.length ? `<section><h2>Lost the most</h2>${lose.map(row).join("")}</section>` : ""}${rcFoot(r, rcKol(r) || [...win, ...lose].some(x => isKol(x.a)))}</div>`;
}

/* streaks: exits in a row that all made or all lost money, three or more */
function runB(a) {
  const x = events(a).filter(e => /close|trim|flip/.test(e.kind) && Math.abs(e.pnl) > .005 && Date.now() - e.t2 < 168 * H).sort((p, q) => q.t2 - p.t2); let n = 0; while (n < x.length && x[n].pnl > 0 === x[0].pnl > 0) n++; if (n < 3) return "";
  const w = Date.now() - S.fills[a][0].time > 40 * H ? "7 days" : "36 hours"; return `<span class="run ${x[0].pnl > 0 ? "up" : "dn"}" title="Exits seen in the last ${w}, before fees">${x[0].pnl > 0 ? "Won" : "Lost"} last ${n} exits in ${w}</span>`;
}
const recOf = c => `Callouts: ${c.w} of ${c.n} winning, average <b class="${cls(c.s / c.n)}">${pct(c.s / c.n, 1)}</b>, from posts still up`;
const recLine = a => { const c = callers().find(x => x.a === a); return c ? recOf(c) + "." : ""; };
/* what to show when nobody has posted: real moves from the big names, marked as data */
const onTape = () => `<div data-tape>${tapeList()}</div>`;
function tapeList() {
  const from = Date.now() - 36 * H, l = pickEv(S.kols.flatMap(k => events(k.a).filter(e => e.t2 > from && worth(e))).sort((x, y) => y.t2 - x.t2), 5), wall = a => `<a class="btn g s opt" href="#/t/${a}" aria-label="Write on ${esc(nameOf(a))}'s wall">Write on their wall</a>`;
  if (!l.length) { if (!S.ready) return '<div class="sk"></div>'; const p = S.kols.map(k => ({ a: k.a, p: topPos(k.a) })).filter(x => x.p).sort((x, y) => y.p.val - x.p.val).slice(0, 5); return `<section class="tape"><h3>No big-name trades in 36 hours</h3>${p.length ? `<p class="mu">What they're holding now:</p>${p.map(x => `<div class="mini"><a href="#/t/${x.a}" aria-label="${esc(nameOf(x.a))}">${av(x.a, "s")}</a><a class="nm" href="#/t/${x.a}">${nmB(x.a)}<span>${sideT(x.p.side)} ${esc(cn(x.p.coin))}, ${big(x.p.val)}</span></a><b data-ch="${esc(x.p.coin)},${x.p.side},${x.p.e}">–</b>${wall(x.a)}</div>`).join("")}<p class="mu fine">${NOTE}</p>` : ""}</section>`; }
  return `<section class="tape"><h3>On the tape</h3><p class="mu">Trades from big-name wallets. Nobody wrote these as a post.</p>${l.map(e => evRow(e, wall(e.a))).join("")}<p class="mu fine">As of ${clock(Math.max(...l.map(e => S.stAt[e.a] || 0)))}. ${NOTE}</p></section>`;
}
function receipt(key) {
  const p = key.startsWith("p:") && S.posts.find(x => x.id === key.slice(2)); if (!p?.c || p.re || p.a !== S.me) return ""; const s = p.c.side === "long" ? 1 : -1;
  return `<section class="card sec" id="rcpt"><h2>Your callout</h2><div class="kv">Price recorded at<b>${px(p.c.px)}</b></div><div class="kv">Move now, before leverage<b data-ch="${esc(p.c.coin)},${s},${+p.c.px}">–</b></div><div class="kv">Best so far<b data-best="${esc(p.id)}">–</b></div><p class="mu" style="margin:10px 0 14px" data-rec="${p.a}">${recLine(p.a)}</p><button class="btn y s" data-do="share" data-k="${esc(key)}">Share picture</button></section>`;
}

/* pictures: one card, one moment. No result, no picture. */
function picSpec(k) {
  const day = t => new Date(t).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) + ", " + clock(t), kn = a => isKol(a) && !S.prof[a] ? "Reported wallet, not confirmed. Not a partner of Murmur." : "", up = v => v > 0 ? 1 : -1;
  if (k.startsWith("vs:")) { const d = duels().on.find(x => x.c === k.slice(3)); if (!d) return null; const q = [d.l[0], d.s[0]].map(x => ({ a: x.a, v: roeOf(x.p), side: x.p.side, l1: `${x.p.side > 0 ? "Long" : "Short"} ${big(x.p.val)}`, l2: `In at ${px(x.p.e)}, ${x.p.lev}x`, g: gainOf(x.p) })); if (q.every(x => Math.abs(x.v) < .05)) return null; const un = q.filter(x => kn(x.a)).map(x => pubN(x.a)), nt = un.length > 1 ? " Reported wallets, not confirmed." : un.length ? ` ${un[0]}: reported wallet, not confirmed.` : ""; return { kind: "vs", t: `Who's against who on ${cn(d.c)}`, q, note: nt.trim() + (nt ? " Not partners of Murmur." : ""), at: day(Math.min(S.stAt[q[0].a], S.stAt[q[1].a])), file: "vs-" + cn(d.c), url: CFG.site + "#/vs/" + d.c, txt: `${pubN(q[0].a)} is long ${cn(d.c)}, ${pubN(q[1].a)} is short. ${pct(q[0].v, 1)} against ${pct(q[1].v, 1)}.${nt}` }; }
  if (k === "today") { const r = recap(); if (!rcAny(r)) return null; const w = (t, x) => ({ a: x.a, t, l: pubN(x.a), v: sgn(x.s), c: up(x.s) }), rows = [r.best && w("Best day", r.best), r.worst && w("Worst day", r.worst), r.hot && { t: "Most opened coin", l: cn(r.hot.c), v: `${r.hot.n} wallets`, c: 0 }, r.top && { a: r.top.a, t: "Biggest new position", l: pubN(r.top.a), v: `${big(r.top.ntl)} ${cn(r.top.coin)} ${r.top.side > 0 ? "long" : "short"}`, c: r.top.side }].filter(Boolean); return { kind: "rows", t: "The last 24 hours", rows, note: "Closed trades, before fees, watched wallets only." + (rcKol(r) ? " Big names: reported, not confirmed, not partners." : ""), at: day(r.at), file: "last-24-hours", url: CFG.site + "#/today", txt: "The last 24 hours from the wallets Murmur watches." }; }
  if (k.startsWith("who:")) { const a = k.slice(4), v = S.by[a]?.d?.[2]?.[0], p = topPos(a); if (!v || Date.now() - S.leadAt > 864e5) return null; return { a, h: pubN(a), t: "Profit over the last 30 days", v: sgn(v), c: up(v), sub: p ? `Biggest position: ${big(p.val)} ${cn(p.coin)} ${p.side > 0 ? "long" : "short"}, ${p.lev}x` : "", note: kn(a), at: day(Math.min(S.leadAt, S.stAt[a] || S.leadAt)), file: pubN(a), url: CFG.site + "#/t/" + a, txt: `${pubN(a)}: ${sgn(v)} over the last 30 days.${kn(a) ? " Reported wallet, not confirmed." : ""}` }; }
  if (k.startsWith("p:")) { const p = S.posts.find(x => x.id === k.slice(2)); if (!p?.c) return null; const v = moveOf(p), b = Math.max(best.get(p.id)?.v || 0, v); if (!isFinite(v) || Math.abs(v) < .05) return null; const w = `${p.c.side === "long" ? "Long" : "Short"} ${cn(p.c.coin)}`; return { a: p.a, h: pubN(p.a), t: `Callout: ${w}`, v: pct(v, 1), c: up(v), sub: `Called at ${px(p.c.px)}, now ${px(S.mids[p.c.coin])}${b > 0 ? `. Best so far ${pct(b, 1)}` : ""}`, tag: "Callout, before leverage", note: kn(p.a), at: day(Date.now()), file: "callout-" + cn(p.c.coin), url: CFG.site + "#/p/" + p.id, txt: `${w} callout at ${px(p.c.px)}: ${pct(v, 1)} now.` }; }
  const q = k.split(":"), e = events(q[1] || "").find(x => x.k === k); if (!e) return null; const w = `${e.side > 0 ? "Long" : "Short"} ${cn(e.coin)}`, o = { a: e.a, h: pubN(e.a), tag: "Their trade", note: kn(e.a), file: cn(e.coin), url: CFG.site + "#/e/" + k.slice(2) }, tail = kn(e.a) ? " Reported wallet, not confirmed." : "";
  if (/close|trim/.test(e.kind)) return Math.abs(e.pnl) < 1 ? null : { ...o, t: e.kind === "close" ? `Closed ${w.toLowerCase().replace(cn(e.coin).toLowerCase(), cn(e.coin))}` : `Closed part of ${w.toLowerCase().replace(cn(e.coin).toLowerCase(), cn(e.coin))}`, v: sgn(e.pnl), c: up(e.pnl), sub: `${big(e.ntl)} out at ${px(e.px)}. Before fees.`, at: day(e.t2), txt: `${pubN(e.a)} ${e.kind === "close" ? "closed" : "trimmed"} ${w}: ${sgn(e.pnl)} before fees.${tail}` };
  const v = e.side * (S.mids[e.coin] - e.px) / e.px * 100; if (!still(e) || !isFinite(v) || Math.abs(v) < .05) return null; return { ...o, t: `${w}, ${S.st[e.a].pos[e.coin].lev}x`, v: pct(v, 1), c: up(v), sub: `${big(e.ntl)} at ${px(e.px)}, now ${px(S.mids[e.coin])}. Price move, before leverage.`, at: day(Date.now()), txt: `${pubN(e.a)} is ${w.toLowerCase().replace(cn(e.coin).toLowerCase(), cn(e.coin))} from ${px(e.px)}: ${pct(v, 1)} so far.${tail}` };
}
const birdImg = a => new Promise(ok => { const d = document.createElement("div"); d.innerHTML = av(a); const s = $("svg", d); s.setAttribute("xmlns", "http://www.w3.org/2000/svg"); s.setAttribute("width", 256); s.setAttribute("height", 256); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = "data:image/svg+xml," + encodeURIComponent(s.outerHTML); });
async function picSheet(o) {      // colors and fonts come from the page, so the picture always matches it
  const W = 1200, Ht = 675, c = document.createElement("canvas"), g = c.getContext("2d"), cs = getComputedStyle(document.documentElement), V = k => cs.getPropertyValue(k).trim(), P = { bg: V("--bg"), sf: "rgba(20,33,43,.16)", tx: V("--tx"), mu: "#2c3c48", up: V("--upk"), dn: V("--dnk"), ac: V("--ac"), ink: V("--ink") }, col = s => s > 0 ? P.up : s < 0 ? P.dn : P.tx; c.width = W; c.height = Ht; await document.fonts.ready;
  const F = (t, x, y, w, z, f, cl = P.tx, max = W - 120, al = "left") => { let s = z; do g.font = `${w} ${s}px ${V(f)}`; while (g.measureText(t).width > max && --s > 14); g.textAlign = al; g.fillStyle = cl; g.fillText(t, x, y, max); return g.measureText(t).width; };
  let n = 11; const R = () => (n = n * 16807 % 2147483647) / 2147483647, flk = (x, y, rx, ry, side, k) => { g.fillStyle = col(side); for (let i = 0; i < k; i++) { const a = R() * 6.28, d = Math.sqrt(R()); bird(g, x + Math.cos(a) * d * rx, y + Math.sin(a) * d * ry, (side > 0 ? -.5 : .5) + R() * .5, 7 + R() * 9, R() * 6); } };
  const face = async (a, x, y, z) => { const i = await birdImg(a); if (!i) return; g.save(); g.beginPath(); g.arc(x + z / 2, y + z / 2, z / 2, 0, 7); g.clip(); g.drawImage(i, x, y, z, z); g.restore(); };
  { const s = g.createLinearGradient(0, 0, 0, Ht); [[0, "#b9d8ec"], [.55, "#dfe9ea"], [.85, "#f9e5d0"], [1, "#fbd9bd"]].forEach(x => s.addColorStop(...x)); g.fillStyle = s; g.fillRect(0, 0, W, Ht); if (!o.kind) { g.fillStyle = "#fff8ea"; g.beginPath(); g.arc(930, o.c > 0 ? 300 : 350, 185, 0, 7); g.fill(); } } F("Murmur", 60, 86, 800, 36, "--d"); F(o.at, W - 60, 84, 500, 24, "--f", P.mu, 500, "right");
  if (o.kind === "vs") {
    flk(330, 216, 230, 30, 1, 46); flk(900, 216, 230, 30, -1, 46); F(o.t, 60, 150, 700, 44, "--d"); g.fillStyle = P.sf; g.fillRect(W / 2 - 1, 210, 2, 330);
    for (const [i, x] of o.q.entries()) { const X = i ? 640 : 60, m = 500; await face(x.a, X, 262, 84); F(pubN(x.a), X + 104, 300, 700, 34, "--d", P.tx, m - 104); F(x.l1, X + 104, 338, 600, 26, "--f", col(x.side), m - 104); F(pct(x.v, 1), X, 462, 800, 104, "--d", col(x.v), m); F(`${sgn(x.g)}, return on margin`, X, 506, 600, 26, "--f", col(x.v), m); F(x.l2, X, 542, 500, 24, "--f", P.mu, m); }
  } else if (o.kind === "rows") {
    flk(980, 166, 150, 42, 1, 50); F(o.t, 60, 176, 800, 60, "--d", P.tx, 740); let y = 262; for (const x of o.rows) { if (x.a) await face(x.a, 60, y - 40, 58); F(x.t, 138, y - 18, 500, 22, "--f", P.mu, 440); F(x.l, 138, y + 15, 700, 32, "--d", P.tx, 440); F(x.v, W - 60, y + 10, 800, 42, "--d", col(x.c), 540, "right"); y += 82; }
  } else {
    flk(930, o.c > 0 ? 275 : 335, 240, 125, o.c, 130); await face(o.a, 60, 130, 92); F(o.h, 174, 190, 700, 44, "--d", P.tx, 620); F(o.t, 60, 286, 700, 44, "--d", P.tx, 720); F(o.v, 54, 430, 800, 150, "--d", col(o.c), 1000); if (o.sub) F(o.sub, 60, 490, 500, 28, "--f", P.tx);
  }
  if (o.note) F(o.note, 60, 582, 500, 22, "--f", P.mu, o.tag ? 760 : W - 120); F("httpss.lol/murmur", 60, 626, 600, 26, "--f");
  if (o.tag) { g.font = `600 24px ${V("--f")}`; const w = g.measureText(o.tag).width; g.fillStyle = P.ac; g.beginPath(); g.roundRect(W - 96 - w, 584, w + 36, 50, 12); g.fill(); F(o.tag, W - 78 - w, 617, 600, 24, "--f", P.ink); }
  await picOut(c, { head: "Share picture", ...o });
}
async function picOut(c, o) {
  const url = c.toDataURL("image/png"), bl = await new Promise(r => c.toBlob(r, "image/png")), name = "murmur-" + o.file.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".png", f = new File([bl], name, { type: "image/png" }), can = !!navigator.canShare?.({ files: [f] });
  openD(`${shHead(o.head)}<img class="shr" src="${url}" alt="${esc(o.txt)}"><div style="display:flex;flex-direction:column;gap:8px">${can ? '<button class="btn y w" id="sps">Share</button>' : ""}<a class="btn ${can ? "g" : "y"} w" href="${url}" download="${esc(name)}">Save picture</a><button class="btn g w" id="scp">Copy picture</button>${o.url === CFG.site ? "" : `<button class="btn g w" data-do="copy" data-v="${esc(o.url)}">Copy link</button>`}<a class="btn g w" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(o.txt)}&url=${encodeURIComponent(o.url)}">Post on X</a></div><p class="mu" style="font-size:14px">X won't attach the picture by itself. Copy it here, then paste it into your post.</p>`);
  if (can) $("#sps").onclick = () => navigator.share({ files: [f], text: o.txt, url: o.url }).catch(e => { if (e.name !== "AbortError") toast("Couldn't share it", "Use Save picture instead."); });
  $("#scp").onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": bl })]); toast("Picture copied"); } catch { toast("Couldn't copy it", "Use Save picture instead."); } };
}

/* ---------- the flock ---------- */
const flock = Scene.flock;      // the engine lives in scene.js: start, stop, split, burst, say

/* ---------- go ---------- */
S.since = db.get("seenAt", 0); const leave = () => db.set("seenAt", S.left = Date.now()); addEventListener("pagehide", leave); document.addEventListener("visibilitychange", () => { if (document.hidden) leave(); else if (S.left && Date.now() - S.left > 18e5) { S.since = S.left; paintSoc(); } });
addEventListener("hashchange", () => { if (D.open) D.close(); if (P.open) P.close(); document.body.classList.remove("tko"); route(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) { loadPosts(); shared(); } });
addEventListener("storage", e => { if (e.key === null || KEYS.some(k => e.key === "murmur." + k)) shared(); else if (e.key === "murmur.auto") { S.auto = db.get("auto", {}) || {}; setWatch(); } }); addEventListener("pageshow", e => { if (e.persisted) shared(); });
S.me = S.sess?.a || null; route(); socket();
setInterval(() => loadMk().catch(() => {}), 60000); setInterval(() => { if (!document.hidden) loadPosts(); }, 20000);
(async () => {
  await Promise.allSettled([loadMk(), loadLeaders(), loadPosts()]); S.booted = true; setWatch();
  if (["trade", "traders", "callouts"].includes(view.name)) route(true); else if (view.name === "community") route(true); else { paintFeed(); later(live); }
  later(bootFeed);
})();
})();
