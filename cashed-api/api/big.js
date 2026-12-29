// Big public bets on Polymarket right now, joined to markets the site can open.
import { GM, getJ, pm, rude } from './_lib.js';
const T = 'https://data-api.polymarket.com/v2/trades';
const row = (t) => ({ proxyWallet: t.proxy_wallet, side: t.side, conditionId: t.condition_id, size: t.size, price: t.price, timestamp: t.timestamp, title: t.title, outcomeIndex: t.outcome_index, name: t.name, pseudonym: t.pseudonym, transactionHash: t.transaction_hash, asset: t.token_id });
export function join(A, M) {
  const by = new Map(), G = new Map(); for (const m of M) { const q = pm(m); if (q && q.open) by.set(m.conditionId, q); }
  for (const t of A) {
    const m = by.get(t.conditionId), i = +t.outcomeIndex; if (!m || t.side !== 'BUY' || ![0, 1].includes(i) || !(t.price > 0.05 && t.price < 0.93) || m.p[i] < 0.03 || m.p[i] > 0.96 || (!m.game && m.end < Date.now())) continue;
    if (/up or down/i.test(m.e + t.title)) continue;
    const k = t.proxyWallet + m.id + i, usd = t.size * t.price, g = G.get(k); if (g) { g.p = (g.p * g.usd + t.price * usd) / (g.usd + usd); g.usd += usd; g.t = Math.max(g.t, t.timestamp * 1e3); continue; }
    let n = String(t.name || ''); if (!n || /^0x/i.test(n) || n.length > 24 || rude(n)) n = String(t.pseudonym || '').slice(0, 24); if (!n || rude(n)) n = 'Polymarket trader';
    G.set(k, { id: 'b' + String(t.transactionHash || k).slice(2, 14) + i, n, t: t.timestamp * 1e3, m: m.id, i, l: m.lab(i), e: m.e, gt: m.gt, usd, p: t.price });
  }
  const c = {}; return [...G.values()].sort((a, b) => b.t - a.t).filter((g) => (c[g.m] = (c[g.m] || 0) + 1) <= 3).slice(0, 40).map((g) => ({ ...g, usd: Math.round(g.usd), p: +g.p.toFixed(4) }));
}
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const page = async (amt, more) => { let c = '', L = []; for (let i = 0; i <= more; i++) { const r = await getJ(c ? `${T}?cursor=${encodeURIComponent(c)}` : `${T}?limit=1000&side=BUY&filter_type=CASH&filter_amount=${amt}`); L = L.concat(r.data || []); c = r.pagination?.next_cursor; if (!c) break; } return L; };
    const A = (await page(3000, 1)).map(row), s = new Set(), U = A.filter((t) => { const k = t.transactionHash + t.asset + t.size; return !s.has(k) && s.add(k); });
    if (!U.length) throw new Error('empty');
    const C = [...new Set(U.map((t) => t.conditionId))].slice(0, 240), M = (await Promise.all(Array.from({ length: Math.ceil(C.length / 40) }, (_, i) => getJ(GM + '?limit=100&' + C.slice(i * 40, i * 40 + 40).map((c) => 'condition_ids=' + c).join('&')).catch(() => [])))).flat();
    const L = join(U, M); if (!L.length) throw new Error('nothing joined');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=900'); return res.status(200).json({ at: Date.now(), list: L });
  } catch (e) { console.error(e); res.setHeader('Cache-Control', 'no-store'); return res.status(502).json({ error: 'Big bets are unavailable right now.' }); }
}
