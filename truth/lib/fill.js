// Many wallets buying the same coin at once. PumpPortal answers one request at a time, so 20 wallets waited for 20
// answers. Their buys differ only in the wallet, accounts derived from it, and (for different amounts) two numbers:
// how many coins, and the most SOL to spend. Everyone is still asked at once. As soon as the answers prove those are
// the only differences, the other wallets are filled in and their requests dropped:
//   same amount        two answers must be identical once the wallets are swapped
//   different amounts  a curve through the smallest and biggest must hit a third answer to within 0.0001%
// No proof (the price moved, a new layout): every wallet just uses its own answer, exactly as before.
import * as b58 from './base58.js?v=3.21.62';
import { getAta, findProgramAddress, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from './solana.js?v=3.21.62';
import { swapKeys } from './pack.js?v=3.21.62';
const WSOL = 'So11111111111111111111111111111111111111112';
const BUYS = ['66323d1201daebea', '66063d1201daebea'];   // [8-byte tag][u64 coins][u64 most SOL]: PumpPortal's buy, pump.fun's buy
const TIGHT = 1e-6;

// A transaction with this wallet's own addresses replaced by letters and the buy's two numbers taken out.
function shape(tx, own) {
  let i = 0; const rd = () => { let n = 0, s = 0; for (;;) { const b = tx[i++]; if (b === undefined) throw new Error('Cut-off transaction'); n |= (b & 127) << s; if (!(b & 128)) return n; s += 7; } };
  const nSig = rd(); i += nSig * 64; const ver = tx[i] & 128 ? tx[i++] : 0, head = [...tx.slice(i, i + 3)], [ns, rs, ru] = head; i += 3;
  const nk = rd(), keys = []; for (let k = 0; k < nk; k++, i += 32) { const a = b58.encode(tx.slice(i, i + 32)); keys.push((own.get(a) || a) + (k < ns ? 's' : '') + ((k < ns ? k < ns - rs : k < nk - ru) ? 'w' : '')); }
  i += 32; const n = rd(), out = []; let at = -1, buys = 0;
  for (let k = 0; k < n; k++) {
    const p = tx[i++], na = rd(), ac = [...tx.slice(i, i + na)].map(a => keys[a] || '#' + (a - nk)); i += na; const nd = rd(), d = Uint8Array.from(tx.slice(i, i + nd));
    if (d.length !== nd) throw new Error('Cut-off transaction');
    if (nd >= 24 && BUYS.includes(b58hex(d.slice(0, 8)))) { buys++; at = i + 8; d.fill(0, 8, 24); }
    out.push(keys[p] + '|' + ac.join() + '|' + b58.encode(d)); i += nd;
  }
  if (buys !== 1) throw new Error('Not one buy');
  const dv = new DataView(Uint8Array.from(tx).buffer);
  return { same: [ver, keys[0], out.join('\n'), b58.encode(tx.slice(i))].join('\n'), at, coins: Number(dv.getBigUint64(at, true)), most: Number(dv.getBigUint64(at + 8, true)) };
}
const b58hex = (d) => [...d].map(b => b.toString(16).padStart(2, '0')).join('');
// Bonding curve: coins = A*x / (B+x), so 1/coins is a straight line in 1/x. The SOL limit is a straight line in x.
const line = (x1, y1, x2, y2) => (x) => y1 + (y2 - y1) * (x - x1) / (x2 - x1);
function fit(a, b, c) {
  const [lo, mid, hi] = [a, b, c].sort((p, q) => p.x - q.x);
  if (!(lo.x < mid.x && mid.x < hi.x && lo.coins > 0 && lo.most > 0)) return null;
  const inv = line(1 / lo.x, 1 / lo.coins, 1 / hi.x, 1 / hi.coins), most = line(lo.x, lo.most, hi.x, hi.most), coins = (x) => 1 / inv(1 / x), near = (p, q) => Math.abs(p / q - 1) <= TIGHT;
  return near(coins(mid.x), mid.coins) && near(most(mid.x), mid.most) ? { lo: lo.x, hi: hi.x, coins, most, from: mid } : null;
}

// rows: [{ address, lamports }]. request(address, lamports, signal) -> { tx, route }.
// Returns Map(address -> { ask(): Promise<{ tx, route }>, filled(): bool }).
export function buyFill(rows, request, { mint, pump }) {
  const list = [...rows].sort((a, b) => (a.lamports < b.lamports ? -1 : a.lamports > b.lamports ? 1 : 0));
  // Smallest, biggest and middle first: PumpPortal answers in order, and those three settle it.
  const first = [0, list.length - 1, list.length >> 1], order = [...new Set([...first, ...list.keys()])].map(i => list[i]);
  const own = new Map(order.map(r => [r.address, Promise.all([getAta(r.address, mint, TOKEN_2022_PROGRAM), getAta(r.address, mint, TOKEN_PROGRAM), getAta(r.address, WSOL),
    findProgramAddress([new TextEncoder().encode('user_volume_accumulator'), b58.decode(r.address)], pump).then(x => x[0])]).then(l => [r.address, ...l])]));
  const seen = [], out = new Map(), stops = new Map(); let model = null, open = order.length, say, never;
  const proved = new Promise((a, b) => { say = a; never = b; }); proved.catch(() => {});
  const covers = (m, x) => (m.exact != null ? x === m.exact : x >= m.lo && x <= m.hi);
  const learn = (r, tx, keys) => {
    if (model) return;
    let e; try { e = { ...shape(tx, new Map(keys.map((k, n) => [k, '~' + n]))), x: Number(r.lamports), tx, keys }; } catch { return; }
    const like = seen.filter(q => q.same === e.same); seen.push(e);
    const twin = like.find(q => q.x === e.x && q.coins === e.coins && q.most === e.most);
    if (twin && order.every(q => Number(q.lamports) === e.x)) model = { exact: e.x, from: e, coins: () => e.coins, most: () => e.most };
    else for (let n = 0; n < like.length && !model; n++) for (let k = n + 1; k < like.length && !model; k++) model = fit(like[n], like[k], e);
    if (!model) return;
    say(model); for (const q of order) if (covers(model, Number(q.lamports))) stops.get(q.address).abort();
  };
  for (const r of order) {
    const stop = new AbortController(); stops.set(r.address, stop); let made = false;
    const mineP = request(r.address, r.lamports, stop.signal).then(async (x) => { learn(r, x.tx, await own.get(r.address)); return x; }).finally(() => { if (!--open && !model) never(new Error('no match')); });
    const fromModel = proved.then(async (m) => {
      const x = Number(r.lamports), keys = await own.get(r.address); if (!covers(m, x)) throw new Error('outside');
      const tx = swapKeys(m.from.tx, new Map(m.from.keys.map((k, n) => [k, keys[n]]))), dv = new DataView(tx.buffer);
      dv.setBigUint64(m.from.at, BigInt(Math.floor(m.coins(x))), true); dv.setBigUint64(m.from.at + 8, BigInt(Math.round(m.most(x))), true);
      return { tx, route: 'PumpPortal', made: true };
    });
    const any = Promise.any([mineP, fromModel]).then(x => { made = !!x.made; return x; }, async () => { await mineP; }); any.catch(() => {});
    out.set(r.address, { ask: () => any, filled: () => made });
  }
  return out;
}
