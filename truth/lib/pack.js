// Launch bundles: PumpPortal packs up to 4 wallets' buys into one transaction, but those come back ~20 bytes over
// Solana's 1232-byte limit. Dropping the optional compute-budget instruction (and its program key) makes them fit;
// the default compute limit is far above what 4 buys use.
import * as b58 from './base58.js?v=3.21.62';
export const TX_MAX = 1232;
const CB = 'ComputeBudget111111111111111111111111111111';
const cu16 = (n) => { const a = []; for (;;) { const b = n & 127; n >>= 7; if (!n) { a.push(b); return a; } a.push(b | 128); } };

export function dropComputeBudget(tx) {
  let i = 0; const rd = () => { let n = 0, s = 0; for (;;) { const b = tx[i++]; n |= (b & 127) << s; if (!(b & 128)) return n; s += 7; } };
  const take = (n) => { const x = tx.slice(i, i + n); if (x.length !== n) throw new Error('Cut-off transaction'); i += n; return x; };
  const nSig = rd(); take(nSig * 64);
  const ver = tx[i] & 128 ? [tx[i++]] : [];
  const h = [...take(3)], nk = rd(), keys = []; for (let k = 0; k < nk; k++) keys.push(take(32));
  const cb = keys.findIndex(k => b58.encode(k) === CB); if (cb < 0) return tx;
  const hash = take(32), n = rd(), out = []; let kept = 0; const f = (x) => (x > cb ? x - 1 : x); // lookup-table keys sit after the static ones, so they shift too
  for (let k = 0; k < n; k++) {
    const p = tx[i++], ac = [...take(rd())], d = take(rd());
    if (p === cb) continue;
    kept++; out.push(f(p), ...cu16(ac.length), ...ac.map(f), ...cu16(d.length), ...d);
  }
  return Uint8Array.from([...cu16(nSig), ...new Array(nSig * 64).fill(0), ...ver, h[0], h[1], h[2] - 1, ...cu16(nk - 1), ...keys.filter((_, k) => k !== cb).flatMap(k => [...k]), ...hash, ...cu16(kept), ...out, ...tx.slice(i)]);
}
// Unsigned transaction in, unsigned transaction that fits out.
export function fitTx(tx) {
  if (tx.length > TX_MAX) tx = dropComputeBudget(tx);
  if (tx.length > TX_MAX) throw new Error('The wallet buys don\'t fit in the launch block this time, so nothing was sent. Try with fewer block 0 wallets.');
  return tx;
}

// PumpPortal ignores the slippage you ask for on bundled buys and lets each one spend up to 3x. This writes a real
// ceiling into every buy: past it the buy fails on-chain instead of filling at a worse price. The instruction is
// [8-byte tag][u64 tokens][u64 most SOL to spend]…; capOf(wallet) returns lamports, or null to leave a buy alone.
const BUY_TAG = [0x66, 0x32, 0x3d, 0x12, 0x01, 0xda, 0xeb, 0xea];
// only: cap just the buys that use this account (the bonding curve), where the layout is known.
export function capBuys(tx, capOf, only = null) {
  const out = Uint8Array.from(tx), dv = new DataView(out.buffer);
  let i = 0; const rd = () => { let n = 0, s = 0; for (;;) { const b = tx[i++]; n |= (b & 127) << s; if (!(b & 128)) return n; s += 7; } };
  const nSig = rd(); i += nSig * 64; if (tx[i] & 128) i++;
  const signers = tx[i]; i += 3; const nk = rd(), keys = []; for (let k = 0; k < nk; k++, i += 32) keys.push(b58.encode(tx.slice(i, i + 32)));
  i += 32; const n = rd(), done = [];
  for (let k = 0; k < n; k++) {
    i++; const na = rd(), ac = [...tx.slice(i, i + na)]; i += na; const nd = rd();
    if (nd >= 24 && BUY_TAG.every((b, j) => tx[i + j] === b)) {
      const who = only && !ac.some(a => keys[a] === only) ? null : ac.filter(a => a < signers).map(a => keys[a]).find(a => capOf(a) != null);
      if (who) { const cap = BigInt(capOf(who)), cur = dv.getBigUint64(i + 16, true); if (cap < cur) dv.setBigUint64(i + 16, cap, true); done.push(who); }
    }
    i += nd;
  }
  return { tx: out, capped: done };
}

// ---------- safety check before signing ----------
// The launch transactions are written by PumpPortal and signed by your wallets, so every step in them is read first.
// Allowed: compute budget, making the coin's token account, the pump.fun create (first transaction only), the Jito tip
// (first transaction only, never above the tip you set) and one buy per wallet of this coin, paid into that wallet's
// own token account and with a price ceiling in place. Anything else and nothing gets signed.
export const TIP_ACCOUNTS = ['96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5', 'HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe', 'Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY', 'ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49', 'DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh', 'ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt', 'DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL', '3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT'];
const SYS = '11111111111111111111111111111111', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', PORTAL = 'FAdo9NCw1ssek6Z6yeWzWjhLVsr8uiCwcWNUnKgzTnHe', CREATE_TAG = [0xd6, 0x90, 0x4c, 0xec, 0x5f, 0x8b, 0x31, 0xb4];
export function readTx(tx) {
  let i = 0; const rd = () => { let n = 0, s = 0; for (;;) { const b = tx[i++]; if (b === undefined) throw new Error('Cut-off transaction'); n |= (b & 127) << s; if (!(b & 128)) return n; s += 7; } };
  const nSig = rd(); i += nSig * 64; if (tx[i] & 128) i++;
  const signers = tx[i]; i += 3; const nk = rd(), keys = []; for (let k = 0; k < nk; k++, i += 32) keys.push(b58.encode(tx.slice(i, i + 32)));
  i += 32; const n = rd(), ixs = [];
  for (let k = 0; k < n; k++) { const program = keys[tx[i++]] || null; const na = rd(), accounts = [...tx.slice(i, i + na)].map(a => keys[a] || null); i += na; const nd = rd(), data = tx.slice(i, i + nd); i += nd; if (data.length !== nd) throw new Error('Cut-off transaction'); ixs.push({ program, accounts, data }); }
  return { signers: keys.slice(0, signers), keys, ixs };
}
// Most lamports the compute-budget steps can cost. FEE_ROOM: what a trade may pay above the priority fee you set (the
// same 0.01 SOL the sell check has always allowed).
export const FEE_ROOM = 10_000_000n;
// Where PumpPortal takes its 0.5% on graduated coins, as a plain SOL transfer. Seen on every real buy and sell checked on 2 Jan 2027.
export const PORTAL_FEE = '7FeFBYbewCqXG7LP6gC8Fnqzk7hmQFMtntXVRqnXi4g6';
function feeOf(ixs) {
  const num = (d, o, n) => { let v = 0n; for (let k = n - 1; k >= 0; k--) v = (v << 8n) | BigInt(d[o + k] ?? 0); return v; };
  let price = 0n, limit = null, steps = 0;
  for (const x of ixs) { if (x.program !== CB) { steps++; continue; } if (x.data[0] === 3) price = num(x.data, 1, 8); if (x.data[0] === 2) limit = num(x.data, 1, 4); }
  limit ??= BigInt(steps) * 200_000n; if (limit > 1_400_000n) limit = 1_400_000n;
  return price * limit / 1_000_000n;
}
// wallets: Map(address -> { cap: lamports, ata }). dev/tip only for the create transaction.
// What a create instruction says: name, ticker, link, and who gets the creator rewards.
function createSays(data) {
  const d = Uint8Array.from(data), v = new DataView(d.buffer); let i = 8;
  const str = () => { const n = v.getUint32(i, true); i += 4; if (i + n > d.length) throw 0; const s = new TextDecoder().decode(d.slice(i, i + n)); i += n; return s; };
  const name = str(), symbol = str(), uri = str();
  if (i + 32 > d.length) throw 0;
  return { name, symbol, uri, creator: b58.encode(d.slice(i, i + 32)) };
}
export function checkLaunchTx(tx, { mint, wallets, dev = null, tip = 0n, coin = null }) {
  const bad = (why) => { throw new Error(`Safety check: ${why}. Nothing was signed or sent.`); };
  const t = readTx(tx), u64 = (d, o) => new DataView(Uint8Array.from(d).buffer).getBigUint64(o, true), has = (d, tag) => tag.every((b, j) => d[j] === b);
  if (feeOf(t.ixs) > FEE_ROOM + (dev ? tip : 0n)) bad('the network fee is far above what you set');
  const bought = new Set(); let creates = 0, tips = 0n;
  for (const s of t.signers) if (!wallets.has(s) && !(dev && s === mint)) bad('a transaction asks for a wallet that isn\'t in the plan');
  for (const x of t.ixs) {
    if (x.program === CB) continue;
    if (x.program === ATA) { if (x.data.length > 1 || (x.data[0] ?? 0) > 1 || x.accounts[3] !== mint || !wallets.has(x.accounts[2])) bad('it opens an account for something else'); continue; }
    if (x.program === SYS && dev) { if (x.data.length !== 12 || x.data[0] !== 2 || x.data[1] || x.data[2] || x.data[3] || x.accounts[0] !== dev || !TIP_ACCOUNTS.includes(x.accounts[1])) bad('it moves SOL somewhere unexpected'); tips += u64(x.data, 4); continue; }
    if (x.program === PUMP && dev && has(x.data, CREATE_TAG)) { if (!x.accounts.includes(mint)) bad('it creates a different coin');
      let c; try { c = createSays(x.data); } catch { bad('Truth can\'t read what it creates'); }
      if (c.creator !== dev) bad('the creator rewards would go to someone else\'s wallet');
      if (coin && ['name', 'symbol', 'uri'].some(k => coin[k] != null && coin[k] !== c[k])) bad('the coin\'s name, ticker or picture link isn\'t yours');
      creates++; continue; }
    if (x.program === PORTAL && x.data.length >= 24 && has(x.data, BUY_TAG)) {
      const who = x.accounts.filter(a => a && t.signers.includes(a) && a !== mint);
      if (new Set(who).size !== 1) bad('a buy isn\'t tied to one wallet');
      const w = wallets.get(who[0]);
      if (bought.has(who[0])) bad('a wallet buys twice');
      if (!x.accounts.includes(mint) || !x.accounts.includes(w.ata)) bad('a buy doesn\'t pay the coin into your own wallet');
      if (u64(x.data, 16) > w.cap) bad('a buy could spend more than its limit');
      bought.add(who[0]); continue;
    }
    bad('it has a step Truth doesn\'t recognize');
  }
  if (creates !== (dev ? 1 : 0)) bad('the coin isn\'t created exactly once');
  if (tips > tip) bad('the tip is higher than you set');
  for (const s of t.signers) if (s !== mint && !bought.has(s) && !(s === dev && wallets.get(s).cap === 0n)) bad('a wallet signs without buying');
  return bought.size;
}

// ---------- several wallets' sells in one transaction ----------
// PumpPortal builds sells one wallet at a time. This joins them, in the order given, so they run one after another
// inside a single transaction. `payer` (one of the signers) pays the network fee.
const SELL_TAG = [0x33, 0x32, 0x85, 0xa4, 0x01, 0x7f, 0x83, 0xad], WSOL = 'So11111111111111111111111111111111111111112';
function open(tx) {
  let i = 0; const rd = () => { let n = 0, s = 0; for (;;) { const b = tx[i++]; if (b === undefined) throw new Error('Cut-off transaction'); n |= (b & 127) << s; if (!(b & 128)) return n; s += 7; } };
  const nSig = rd(); i += nSig * 64; const v0 = !!(tx[i] & 128); if (v0) { if (tx[i] !== 128) throw new Error('Safety check: it uses a transaction format Truth doesn\'t know. Nothing was signed or sent.'); i++; }
  const [ns, rs, ru] = tx.slice(i, i + 3); i += 3; const nk = rd(), metas = [];
  for (let k = 0; k < nk; k++, i += 32) metas.push({ id: b58.encode(tx.slice(i, i + 32)), s: k < ns, w: k < ns ? k < ns - rs : k < nk - ru });
  const hash = tx.slice(i, i + 32); i += 32; const n = rd(), ixs = [];
  for (let k = 0; k < n; k++) { const p = tx[i++], na = rd(), a = [...tx.slice(i, i + na)]; i += na; const nd = rd(), data = tx.slice(i, i + nd); i += nd; ixs.push({ p, a, data }); }
  if (v0) { const W = [], R = []; const nt = rd(); for (let t = 0; t < nt; t++) { const table = b58.encode(tx.slice(i, i + 32)); i += 32; for (const [list, w] of [[W, true], [R, false]]) { const c = rd(); for (let k = 0; k < c; k++) list.push({ id: table + '#' + tx[i++], table, idx: tx[i - 1], w }); } } metas.push(...W, ...R); }
  if (i !== tx.length) throw new Error('Unreadable transaction');
  return { hash, signers: metas.slice(0, ns).map(m => m.id), ixs: ixs.map(x => ({ p: metas[x.p], a: x.a.map(k => metas[k]), data: x.data })) };
}
// prio (lamports, optional): a network priority fee for the joined transaction, so it also lands through a normal RPC.
export function mergeTxs(list, payer, prio = 0) {
  const parts = list.map(open), ixs = parts.flatMap(p => p.ixs).filter(x => x.p.id !== CB), all = new Map();
  if (prio > 0) {
    const cu = Math.min(1_400_000, 200_000 * list.length), lim = new Uint8Array(5), pr = new Uint8Array(9), p = { id: CB, s: false, w: false };
    lim[0] = 2; new DataView(lim.buffer).setUint32(1, cu, true); pr[0] = 3; new DataView(pr.buffer).setBigUint64(1, BigInt(Math.floor(prio * 1e6 / cu)), true);
    ixs.unshift({ p, a: [], data: lim }, { p, a: [], data: pr });
  }
  const put = (m, s, w) => { const c = all.get(m.id) || { ...m, s: false, w: false, prog: false }; c.s ||= s; c.w ||= w; all.set(m.id, c); return c; };
  put({ id: payer }, true, true);
  for (const x of ixs) { put(x.p, false, false).prog = true; for (const a of x.a) put(a, !!a.s, a.w); }
  const st = [...all.values()].filter(m => !m.table), g = (s, w) => st.filter(m => m.id !== payer && m.s === s && m.w === w);
  const keys = [all.get(payer), ...g(true, true), ...g(true, false), ...g(false, true), ...g(false, false)];
  const tables = [...new Set([...all.values()].filter(m => m.table).map(m => m.table))], look = tables.map(t => { const l = [...all.values()].filter(m => m.table === t); return { t, w: l.filter(m => m.w), r: l.filter(m => !m.w) }; });
  const order = [...keys, ...look.flatMap(l => l.w), ...look.flatMap(l => l.r)], at = new Map(order.map((m, k) => [m.id, k])), ns = keys.filter(m => m.s).length;
  const msg = [128, ns, keys.filter(m => m.s && !m.w).length, keys.filter(m => !m.s && !m.w).length, ...cu16(keys.length), ...keys.flatMap(m => [...b58.decode(m.id)]), ...parts[0].hash, ...cu16(ixs.length),
    ...ixs.flatMap(x => [at.get(x.p.id), ...cu16(x.a.length), ...x.a.map(a => at.get(a.id)), ...cu16(x.data.length), ...x.data]),
    ...cu16(look.length), ...look.flatMap(l => [...b58.decode(l.t), ...cu16(l.w.length), ...l.w.map(m => m.idx), ...cu16(l.r.length), ...l.r.map(m => m.idx)])];
  return Uint8Array.from([...cu16(ns), ...new Array(ns * 64).fill(0), ...msg]);
}
// Reads a joined sell before it is signed: one sell of this coin per wallet, in the order asked for, and nothing else.
export function checkSellTx(tx, { mint, wallets }) {
  const bad = (why) => { throw new Error(`Safety check: ${why}. Nothing was signed or sent.`); }, t = readTx(tx), sold = [];
  for (const s of t.signers) if (!wallets.includes(s)) bad('a sell asks for a wallet that isn\'t in the list');
  for (const x of t.ixs) {
    if (x.program === CB) continue;
    if (x.program === ATA) { if (x.data.length > 1 || (x.data[0] ?? 0) > 1 || !wallets.includes(x.accounts[2])) bad('a sell opens an account for someone else'); continue; }
    if (x.program === PORTAL && SELL_TAG.every((b, j) => x.data[j] === b)) { const who = [...new Set(x.accounts.filter(a => a && t.signers.includes(a)))]; if (who.length !== 1 || !x.accounts.includes(mint)) bad('a sell isn\'t tied to one of your wallets and this coin'); sold.push(who[0]); continue; }
    bad('a sell has a step Truth doesn\'t recognize');
  }
  if (sold.length !== wallets.length || sold.some((w, i) => w !== wallets[i])) bad('the sells aren\'t in the right order');
}

// The same sell for another wallet: swaps addresses in the transaction's own account list (Map old -> new), nothing else.
export function swapKeys(tx, swaps) {
  const out = Uint8Array.from(tx); let i = 0; const rd = () => { let n = 0, s = 0; for (;;) { const b = out[i++]; n |= (b & 127) << s; if (!(b & 128)) return n; s += 7; } };
  const nSig = rd(); i += nSig * 64; if (out[i] & 128) i++; i += 3; const nk = rd();
  for (let k = 0; k < nk; k++, i += 32) { const to = swaps.get(b58.encode(out.slice(i, i + 32))); if (to) out.set(b58.decode(to), i); }
  return out;
}
// True when two unsigned transactions are identical apart from their blockhash.
export function sameTx(a, b) {
  if (a.length !== b.length) return false;
  const at = (t) => { let i = 0; const rd = () => { let n = 0, s = 0; for (;;) { const b = t[i++]; n |= (b & 127) << s; if (!(b & 128)) return n; s += 7; } }; const nSig = rd(); i += nSig * 64; if (t[i] & 128) i++; i += 3; const nk = rd(); return i + nk * 32; };
  const h = at(a); if (h !== at(b)) return false;
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k] && !(k >= h && k < h + 32)) return false;
  return true;
}

// ---------- one wallet's buy, sell or reward claim ----------
// Same idea as the launch check, for a single transaction written by PumpPortal or Jupiter: every step is read before
// the wallet signs, because a simulation only shows SOL. Handing the wallet or a token account to someone (Assign,
// SetAuthority), a spending permit (Approve), a token transfer, a nonce, or a program not listed here is refused.
// Accounts a lookup table hides read as null. Every account these rules depend on (your wallet, your token accounts)
// belongs to you, so it is never in a shared table: null there is refused, null anywhere else doesn't matter.
export const isSafety = (e) => /^Safety check/.test(String(e?.message || e));
const TOKS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const PAMM = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA', JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const hex = (d) => [...d.slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
// Anchor tags: first 8 bytes of sha256('global:<name>').
const STEPS = {
  buy: { [PORTAL]: ['66323d1201daebea'], [PUMP]: ['66063d1201daebea', '38fc74089edfcd5f'], [PAMM]: ['66063d1201daebea', 'c62e1552b4d9e870'] },   // buy, buy_exact_sol_in / buy_exact_quote_in
  sell: { [PORTAL]: ['333285a4017f83ad'], [PUMP]: ['33e685a4017f83ad'], [PAMM]: ['33e685a4017f83ad'] },
  claim: { [PUMP]: ['1416567bc61cdb84'], [PAMM]: ['a039592ab58b2b42', '8b348655e4e56cf1'] },   // collect_creator_fee; collect_coin_creator_fee, transfer_creator_fees_to_pump
};
// side: buy | sell | claim. own: { coin: [your possible accounts for this coin], wsol: your wrapped SOL account }.
// prio: priority fee you set. sideFee: most SOL it may send to an outside address (a trading fee or tip), all together.
// Returns what a sell pays PumpPortal's fee address. That grows with the sell, so the caller compares it with what the sell brings in.
export function checkTradeTx(tx, { side, route, wallet, own, prio = 0n, sideFee = 0n }) {
  const bad = (why) => { throw new Error(`Safety check: ${route} sent a transaction that ${why}. Nothing was signed or sent.`); };
  const num = (d, o, n) => { let v = 0n; for (let k = n - 1; k >= 0; k--) v = (v << 8n) | BigInt(d[o + k] ?? 0); return v; };
  let t; try { t = open(tx); } catch (e) { if (isSafety(e)) throw e; bad('can\'t be read'); }
  const at = (m) => (m && !m.table ? m.id : null), ixs = t.ixs.map(x => ({ program: at(x.p), accounts: x.a.map(at), signs: x.a.filter(m => m?.s).map(at), data: x.data }));
  if (t.signers.length !== 1 || t.signers[0] !== wallet) bad('is for a different wallet');
  if (feeOf(ixs) > prio + FEE_ROOM) bad('pays a network fee far above what you set');
  const temp = new Set(), ready = new Set(), mine = (a) => !!a && (a === own.wsol || ready.has(a)); let out = 0n, cut = 0n, rents = 0, main = 0;
  for (const x of ixs) {
    const a = x.accounts, d = x.data;
    if (x.program === CB) continue;
    if (x.program === ATA) {
      if (d.length > 1 || (d[0] ?? 0) > 1) bad('has a step Truth doesn\'t recognize');
      // A claim also opens the coin creator vaults' wrapped SOL accounts when they are missing: rent only, about 0.002 SOL each.
      if (a[2] !== wallet && !(side === 'claim' && a[3] === WSOL && ++rents <= 2)) bad('opens an account for someone else');
      continue;
    }
    if (x.program === SYS) {
      const kind = num(d, 0, 4);
      if (kind === 2n && d.length === 12 && a[0] === wallet) { if (side === 'sell' && route === 'PumpPortal' && a[1] === PORTAL_FEE) cut += num(d, 4, 8); else if (!mine(a[1])) out += num(d, 4, 8); continue; }
      // A throw-away wrapped SOL account made from your own address. It must become yours further down.
      if (kind === 3n && a[0] === wallet && b58.encode(d.slice(4, 36)) === wallet && TOKS.includes(b58.encode(d.slice(-32))) && a[1]) { temp.add(a[1]); continue; }
      bad('changes or moves something in your wallet it shouldn\'t');
    }
    if (TOKS.includes(x.program)) {
      if (d[0] === 17 && mine(a[0])) continue;                                                       // refresh wrapped SOL
      if (d[0] === 9 && (mine(a[0]) || own.coin.includes(a[0])) && a[1] === wallet && a[2] === wallet) continue;   // close your account, money back to you
      if (temp.has(a[0]) && ((d[0] === 1 && a[2] === wallet) || ((d[0] === 16 || d[0] === 18) && b58.encode(d.slice(1, 33)) === wallet))) { ready.add(a[0]); continue; }
      bad('moves tokens or gives someone control of them');
    }
    const tag = hex(d), swap = side !== 'claim' && route === 'Jupiter' ? x.program === JUP : (STEPS[side][x.program] || []).includes(tag);
    if (!swap) bad(`has a step Truth doesn't recognize (${x.program || 'hidden'} ${tag})`);
    if (!a.includes(wallet)) bad('isn\'t tied to your wallet');
    if (side !== 'claim' && !a.some(k => own.coin.includes(k))) bad('doesn\'t use your own account for this coin');
    if (x.program === PAMM && !a.some(mine)) bad('pays the SOL side somewhere that isn\'t yours');
    if (++main > (side === 'claim' ? 3 : 1)) bad('trades more than once');
  }
  for (const a of temp) if (!ready.has(a)) bad('opens an account that isn\'t yours');
  if (!main) bad(`has no ${side} in it`);
  if (out > sideFee) bad(`also sends ${Number(out) / 1e9} SOL to someone else`);
  return cut;
}
