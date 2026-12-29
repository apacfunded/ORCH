// Launch bundles: PumpPortal packs up to 4 wallets' buys into one transaction, but those come back ~20 bytes over
// Solana's 1232-byte limit. Dropping the optional compute-budget instruction (and its program key) makes them fit;
// the default compute limit is far above what 4 buys use.
import * as b58 from './base58.js';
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
export function capBuys(tx, capOf) {
  const out = Uint8Array.from(tx), dv = new DataView(out.buffer);
  let i = 0; const rd = () => { let n = 0, s = 0; for (;;) { const b = tx[i++]; n |= (b & 127) << s; if (!(b & 128)) return n; s += 7; } };
  const nSig = rd(); i += nSig * 64; if (tx[i] & 128) i++;
  const signers = tx[i]; i += 3; const nk = rd(), keys = []; for (let k = 0; k < nk; k++, i += 32) keys.push(b58.encode(tx.slice(i, i + 32)));
  i += 32; const n = rd(), done = [];
  for (let k = 0; k < n; k++) {
    i++; const na = rd(), ac = [...tx.slice(i, i + na)]; i += na; const nd = rd();
    if (nd >= 24 && BUY_TAG.every((b, j) => tx[i + j] === b)) {
      const who = ac.filter(a => a < signers).map(a => keys[a]).find(a => capOf(a) != null);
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
// wallets: Map(address -> { cap: lamports, ata }). dev/tip only for the create transaction.
export function checkLaunchTx(tx, { mint, wallets, dev = null, tip = 0n }) {
  const bad = (why) => { throw new Error(`Safety check: ${why}. Nothing was signed or sent.`); };
  const t = readTx(tx), u64 = (d, o) => new DataView(Uint8Array.from(d).buffer).getBigUint64(o, true), has = (d, tag) => tag.every((b, j) => d[j] === b);
  const bought = new Set(); let creates = 0, tips = 0n;
  for (const s of t.signers) if (!wallets.has(s) && !(dev && s === mint)) bad('a transaction asks for a wallet that isn\'t in the plan');
  for (const x of t.ixs) {
    if (x.program === CB) continue;
    if (x.program === ATA) { if (x.data.length > 1 || (x.data[0] ?? 0) > 1 || x.accounts[3] !== mint || !wallets.has(x.accounts[2])) bad('it opens an account for something else'); continue; }
    if (x.program === SYS && dev) { if (x.data.length !== 12 || x.data[0] !== 2 || x.data[1] || x.data[2] || x.data[3] || x.accounts[0] !== dev || !TIP_ACCOUNTS.includes(x.accounts[1])) bad('it moves SOL somewhere unexpected'); tips += u64(x.data, 4); continue; }
    if (x.program === PUMP && dev && has(x.data, CREATE_TAG)) { if (!x.accounts.includes(mint)) bad('it creates a different coin'); creates++; continue; }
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
