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
