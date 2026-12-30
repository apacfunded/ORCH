// The live tape: positions and recent trades of the watched wallets, fetched once and shared by every visitor.
import { pick } from './leaders.js';
import { KOLS, COIN } from '../kols.js';
const HL = 'https://api.hyperliquid.xyz/info', WIN = 36 * 36e5, W = new Map();   // addr -> { v, free, pos, fills, last }
let pool = [], poolAt = 0, busy = null, snap = null;
const info = async (b) => { for (let i = 0; i < 4; i++) { const r = await fetch(HL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).catch(() => null); if (r?.ok) return r.json(); await new Promise((k) => setTimeout(k, 900 * (i + 1))); } throw new Error('hl'); };
async function loadPool() {
  if (pool.length && Date.now() - poolAt < 9e5) return;
  const kol = KOLS.map((k) => k.a), l = pick((await (await fetch('https://stats-data.hyperliquid.xyz/Mainnet/leaderboard')).json()).leaderboardRows).filter((t) => t.d[0][2] > 0 && !kol.includes(t.a)), h = (t) => t.d[2][2] / t.v;
  const named = l.filter((t) => t.n && h(t) < 90).slice(0, 7), rest = l.filter((t) => !named.includes(t) && h(t) < 45).slice(0, 18 - named.length);
  pool = [...kol, ...[...named, ...rest].map((t) => t.a)]; poolAt = Date.now();
}
const rows = (s) => s.assetPositions.map((x) => x.position).filter((p) => +p.szi).map((p) => [p.coin, +p.szi, +p.entryPx, p.leverage.value, p.leverage.type === 'cross' ? 1 : 0, +p.liquidationPx || 0, +p.positionValue, +(+p.returnOnEquity * 100).toFixed(2), +p.unrealizedPnl]);
async function pull(a) {
  const o = W.get(a), [s, x] = await Promise.all([info({ type: 'clearinghouseState', user: a }), info({ type: 'clearinghouseState', user: a, dex: 'xyz' })]);
  const pos = [...rows(s), ...rows(x)], sig = pos.map((p) => p[0] + p[1]).join(), base = { v: +s.marginSummary.accountValue + +x.marginSummary.accountValue, free: +s.withdrawable, pos, sig };
  if (o && o.sig === sig && Date.now() - o.at < 24e4) { W.set(a, { ...o, ...base }); return; }        // nothing moved, so there are no new trades to fetch
  const f0 = await info({ type: 'userFillsByTime', user: a, startTime: o?.last ? o.last + 1 : Date.now() - WIN, aggregateByTime: true }), full = f0.length >= 1990;
  const f = full ? await info({ type: 'userFills', user: a, aggregateByTime: true }) : f0, all = full ? f : [...(o?.fills || []), ...f];
  const fills = all.filter((q) => q.time > Date.now() - WIN && COIN.test(q.coin) && /Long|Short/.test(q.dir)).sort((p, q) => p.time - q.time);
  W.set(a, { ...base, fills, at: Date.now(), last: Math.max(o?.last || 0, ...f.map((q) => q.time)) });
}
// neighbouring fills of the same move become one row, which keeps the payload tiny
export function squash(fills) {
  const out = [], open = {};
  for (const f of fills) {
    const sz = +f.sz, g = open[f.coin];
    if (g && g.dir === f.dir && f.time - g.t2 <= 9e5) { g.n += sz * f.px; g.sz += sz; g.closedPnl += +f.closedPnl; g.t2 = f.time; }
    else out.push(open[f.coin] = { coin: f.coin, dir: f.dir, side: f.side, time: f.time, t2: f.time, startPosition: +f.startPosition, sz, n: sz * f.px, closedPnl: +f.closedPnl, oid: f.oid });
  }
  return out.slice(-70).map(({ n, ...g }) => ({ ...g, px: n / g.sz, closedPnl: +g.closedPnl.toFixed(2) }));
}
async function refresh() {
  await loadPool(); const q = [...pool];
  await Promise.all([0, 1, 2, 3].map(async () => { while (q.length) await pull(q.shift()).catch(() => {}); }));
  for (const a of W.keys()) if (!pool.includes(a)) W.delete(a);
  snap = { at: Date.now(), w: pool.filter((a) => W.has(a)).map((a) => { const x = W.get(a); return { a, v: x.v, free: x.free, pos: x.pos, f: squash(x.fills) }; }) };
}
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    if (!snap || Date.now() - snap.at > 25e3) { busy ||= refresh().finally(() => { busy = null; }); await busy; }
    if (!snap?.w.length) throw new Error('empty');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=300');
    return res.status(200).json(snap);
  } catch { res.setHeader('Cache-Control', 'no-store'); return res.status(502).json({ error: 'The live feed is unavailable right now.' }); }
}
