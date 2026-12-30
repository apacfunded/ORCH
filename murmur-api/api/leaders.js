import { KOLS } from '../kols.js';
// Trims Hyperliquid's public leaderboard (~48k wallets) to active, human-sized, profitable traders.
export function pick(rows) {
  const out = [];
  for (const r of rows) {
    const w = Object.fromEntries(r.windowPerformances), av = +r.accountValue;
    const m = w.month, a = w.allTime, k = w.week, d = w.day;
    if (!m || !a || !k || !d || av < 25_000) continue;
    const turn = +m.vlm / av;                                   // market makers churn hundreds of times their account
    if (+m.pnl <= 0 || +a.pnl <= 0 || +k.vlm <= 0 || turn < 1 || turn > 200 || +m.vlm > 2e9) continue;
    if (+m.roi < 0.03) continue;
    out.push({ a: r.ethAddress.toLowerCase(), n: String(r.displayName || '').slice(0, 24), v: Math.round(av),
      d: [d, k, m, a].map((x) => [Math.round(+x.pnl), +(+x.roi).toFixed(4), Math.round(+x.vlm)]) });
  }
  const by = (f, n) => [...out].sort((x, y) => f(y) - f(x)).slice(0, n);
  const keep = new Map();
  for (const l of [by((t) => t.d[2][0], 90), by((t) => t.d[1][0], 50), by((t) => t.d[0][0], 40), by((t) => t.d[2][1], 40), by((t) => t.n ? t.d[2][0] : -1, 50)])
    for (const t of l) keep.set(t.a, t);
  return [...keep.values()].sort((x, y) => y.d[2][0] - x.d[2][0]);
}
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const r = await fetch('https://stats-data.hyperliquid.xyz/Mainnet/leaderboard');
    if (!r.ok) throw new Error('upstream');
    const rows = (await r.json()).leaderboardRows, list = pick(rows), want = new Map(KOLS.map((k) => [k.a, k])), got = new Map();
    for (const x of rows) { const a = x.ethAddress.toLowerCase(); if (want.has(a)) { const w = Object.fromEntries(x.windowPerformances); got.set(a, { v: Math.round(+x.accountValue), d: ['day', 'week', 'month', 'allTime'].map((k) => w[k] ? [Math.round(+w[k].pnl), +(+w[k].roi).toFixed(4), Math.round(+w[k].vlm)] : [0, 0, 0]) }); } }
    const kols = KOLS.map((k) => ({ ...k, v: 0, d: null, ...got.get(k.a) }));
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=7200');
    return res.status(200).json({ at: Date.now(), list, kols });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'The trader list is unavailable right now.' });
  }
}
