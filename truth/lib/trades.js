// Live trades for one coin, read from your own RPC (no third-party feed, works on the bonding curve and after
// graduation). Each trade becomes { sig, slot, at, side, app, trader, tok, dec, sol, mc }, where tok is the
// token change in raw units, sol is the SOL the trader paid (buy) or got back (sell), and mc is the coin's
// market cap in SOL right after the trade, read from the curve or pool balances in the same transaction.
//
// How trades arrive, fastest first:
//  1. Helius enhanced websocket (transactionSubscribe): the full transaction is pushed, nothing to fetch.
//  2. Standard websocket (logsSubscribe): the signature is pushed, then read with getTransaction.
//  3. A poll of getSignaturesForAddress that pages through every signature since the last one seen, so a
//     busy minute or a dropped socket never leaves a gap.
// A transaction that isn't readable yet is retried a few times instead of being dropped.
import { rpc, isOnCurve } from './solana.js?v=3.21.62';
import { decode as b58dec } from './base58.js?v=3.21.62';
import { appOf } from './apps.js?v=3.21.62';
export { appBadge, APPS } from './apps.js?v=3.21.62';

const WSOL = 'So11111111111111111111111111111111111111112';
// Two people's wallets can also swap directly (a market maker filling an order): SOL then moves the other way.
const swapped = (m, ks, mv) => { const i = ks.findIndex(k => keyOf(k) === mv.from[0]); const w = (l) => (l || []).filter(b => b.mint === WSOL && b.owner === mv.from[0]).reduce((t, b) => t + Number(b.uiTokenAmount?.amount || 0), 0); return (i < 0 ? 0 : m.postBalances[i] - m.preBalances[i]) + w(m.postTokenBalances) - w(m.preTokenBalances) > 5_000_000; };
const keyOf = (k) => typeof k === 'string' ? k : k.pubkey;
const CURVE_TOK_OFFSET = 73_000_000;   // pump.fun curve: virtual tokens = tokens in the curve + 73M
const CURVE_SOL_OFFSET = 30;           // pump.fun curve: virtual SOL = SOL in the curve + 30

// Coins sent from one person's wallet to others in this transaction, with no pool or curve on either side.
// That is a transfer, not a buy or a sell. Returns { from: [], to: [] } or null.
export function parseMove(tx, mint) {
  const meta = tx?.meta; if (!meta || meta.err) return null;
  const d = new Map(), add = (l, s) => { for (const b of l || []) if (b.mint === mint) d.set(b.owner, (d.get(b.owner) || 0) + s * Number(b.uiTokenAmount?.amount || 0)); };
  add(meta.postTokenBalances, 1); add(meta.preTokenBalances, -1);
  const ch = [...d].filter(([, x]) => x); if (!ch.length || ch.some(([o]) => !o || !isOnCurve(b58dec(o)))) return null;
  return { from: ch.filter(([, x]) => x < 0).map(([o]) => o), to: ch.filter(([, x]) => x > 0).map(([o]) => o) };
}

export function parseTrades(tx, sig, mint) {
  { const mv = parseMove(tx, mint); if (mv) { const m = tx.meta, ks = tx.transaction?.message?.accountKeys || []; if (!mv.to.length || !mv.from.length || !swapped(m, ks, mv)) return []; } }
  const meta = tx?.meta; if (!meta || meta.err) return [];
  const msg = tx.transaction?.message || {};
  const keys = [...(msg.accountKeys || []).map(keyOf), ...(meta.loadedAddresses?.writable || []), ...(meta.loadedAddresses?.readonly || [])];
  const signers = new Set((msg.accountKeys || []).filter(k => typeof k === 'object' && k.signer).map(keyOf));
  if (!signers.size && keys[0]) signers.add(keys[0]);
  const tok = new Map(), wsol = new Map(), tokPost = new Map(), wsolPost = new Map();
  let dec = 6;
  const add = (list, sign) => { for (const b of list || []) {
    const amt = Number(b.uiTokenAmount?.amount || 0);
    if (b.mint === mint) { tok.set(b.owner, (tok.get(b.owner) || 0) + amt * sign); dec = b.uiTokenAmount?.decimals ?? dec; if (sign > 0) tokPost.set(b.owner, (tokPost.get(b.owner) || 0) + amt); }
    else if (b.mint === WSOL) { wsol.set(b.owner, (wsol.get(b.owner) || 0) + amt * sign); if (sign > 0) wsolPost.set(b.owner, (wsolPost.get(b.owner) || 0) + amt); }
  } };
  add(meta.postTokenBalances, 1); add(meta.preTokenBalances, -1);
  const lamIdx = (w) => keys.indexOf(w);
  const lamDelta = (w) => { const i = lamIdx(w); return i >= 0 ? Number(meta.postBalances[i]) - Number(meta.preBalances[i]) : 0; };
  const solDelta = (w) => lamDelta(w) + (wsol.get(w) || 0);
  const moved = [...tok].filter(([, x]) => x);
  // The pool or curve is the side whose SOL moved against its coin (coin out, SOL in, or the reverse).
  let pool = null, pb = 0;
  for (const [owner, x] of moved) { if (signers.has(owner)) continue; const sd = solDelta(owner), held = tokPost.get(owner) || 0; if (sd && Math.sign(sd) === -Math.sign(x) && held > pb) { pb = held; pool = owner; } }
  // Every wallet that traded against the pool in this transaction (one transaction can carry several buyers).
  // Signers first; bots and trading programs that hold the coin in their own account (not a signer) are the
  // movers on the other side of the pool.
  const ps = pool ? Math.sign(tok.get(pool)) : 0;
  let traders = moved.filter(([o, x]) => o !== pool && signers.has(o) && (!ps || Math.sign(x) === -ps)).map(([o]) => o);
  if (!traders.length && pool) traders = moved.filter(([o, x]) => o !== pool && Math.sign(x) === -ps).map(([o]) => o);
  if (!traders.length) return [];
  traders.sort((x, y) => Math.abs(tok.get(y)) - Math.abs(tok.get(x)));
  const trader = traders[0], d = tok.get(trader);
  // Market cap after the trade, from the pool's balances in this transaction. A pool holds wrapped SOL next to
  // the coin; the pump.fun curve holds plain SOL plus fixed virtual reserves.
  let mc = null;
  if (!pool) { for (const [owner, x] of moved) if (owner !== trader && Math.sign(x) === -Math.sign(d) && (tokPost.get(owner) || 0) > pb) { pb = tokPost.get(owner) || 0; pool = owner; } }
  if (pool) {
    const t = (tokPost.get(pool) || 0) / 10 ** dec;
    if (wsolPost.has(pool)) { const sl = wsolPost.get(pool) / 1e9; if (t > 0 && sl > 0) mc = sl / t * 1e9; }
    else if (dec === 6 && t <= 1e9) { const i = lamIdx(pool); if (i >= 0 && t > 0) mc = (Number(meta.postBalances[i]) / 1e9 + CURVE_SOL_OFFSET) / (t + CURVE_TOK_OFFSET) * 1e9; }
    if (!(mc > 0 && isFinite(mc))) mc = null;
  }
  const at = (tx.blockTime || Math.floor(Date.now() / 1000)) * 1000, app = appOf(keys), poolSol = pool ? solDelta(pool) : 0;
  const totTok = traders.reduce((t, o) => t + Math.abs(tok.get(o)), 0);
  return traders.map((o, i) => {
    const x = tok.get(o);
    let lam = solDelta(o);
    // Some bots pay from a second signer: with one trader, count every signer's SOL when its own barely moved.
    if (traders.length === 1 && Math.abs(lam) < 500_000) { const all = [...signers].reduce((t, w) => t + solDelta(w), 0); if (Math.abs(all) > Math.abs(lam)) lam = all; }
    // Still nothing (the SOL came from a program's vault): this trader's share of what went into or out of the pool.
    if (Math.abs(lam) < 100_000 && poolSol) lam = poolSol * Math.abs(x) / totTok;
    return { sig: i ? sig + ':' + i : sig, tx: sig, slot: tx.slot || 0, at, side: x > 0 ? 'buy' : 'sell', app, trader: o, tok: Math.abs(x), dec, sol: Math.abs(lam) / 1e9, mc };
  });
}

// watchTrades({ rpcUrl, mint, onTrade, onStatus, backfill }) -> stop(), with stop.older() to load earlier trades.
// onStatus gets 'live' (websocket), 'polling' (no websocket), 'loading' or 'error: …'.
// With a Helius RPC the history comes in pages of full transactions (getTransactionsForAddress), so hundreds of
// trades take one request. onTrades, if given, gets each page as one list instead of one call per trade.
export function watchTrades({ rpcUrl, mint, onTrade, onTrades = (l) => l.forEach(onTrade), onMove = () => {}, onStatus = () => {}, backfill = 150 }) {
  const parse = (tx, sig) => { const l = parseTrades(tx, sig, mint); if (!l.length) { const mv = parseMove(tx, mint); if (mv?.from.length && mv.to.length) onMove({ ...mv, slot: tx.slot || 0 }); } return l; };
  let hist = /helius/i.test(rpcUrl) ? { token: null } : null;
  const page = async (n) => {
    const r = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(25000), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransactionsForAddress', params: [mint, { transactionDetails: 'full', encoding: 'jsonParsed', maxSupportedTransactionVersion: 1, sortOrder: 'desc', limit: n, commitment: 'confirmed', filters: { status: 'succeeded' }, ...(hist.token ? { paginationToken: hist.token } : {}) }] }) });
    const j = await r.json(); if (!r.ok || j.error || !Array.isArray(j.result?.data)) throw new Error(j.error?.message || 'history page failed');
    const data = j.result.data, sigOf = (t) => t.transaction?.signatures?.[0];
    hist.token = j.result.paginationToken || null; if (!hist.token || !data.length) end = true;
    if (data.length) oldest = sigOf(data[data.length - 1]) || oldest;
    const out = [];
    for (const t of data) { const sig = sigOf(t); if (!sig || seen.has(sig)) continue; seen.add(sig); out.push(...parse(t, sig)); }
    if (!stopped && out.length) onTrades(out);
    return data;
  };
  let stopped = false, ws = null, pollT = 0, newest = null, oldest = null, working = 0, mode = '', retry = 0, end = false;
  const seen = new Set(), queue = [], tries = new Map();
  const getTx = (sig) => rpc(rpcUrl, 'getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1, commitment: 'confirmed' }], 4);
  const pump = () => {
    while (!stopped && queue.length && working < 8) {
      const sig = queue.shift(); working++;
      getTx(sig).then(tx => {
        if (stopped) return;
        // Not readable yet (the socket can be ahead of the RPC's index): try again shortly, a few times.
        if (!tx) { const n = (tries.get(sig) || 0) + 1; tries.set(sig, n); if (n <= 6) setTimeout(() => { if (!stopped) { queue.unshift(sig); pump(); } }, 400 * n); return; }
        tries.delete(sig);
        for (const t of parse(tx, sig)) onTrade(t);
      }).catch(() => { const n = (tries.get(sig) || 0) + 1; tries.set(sig, n); if (n <= 4 && !stopped) setTimeout(() => { queue.push(sig); pump(); }, 800 * n); })
        .finally(() => { working--; pump(); });
    }
  };
  // Newest first, so on a busy coin the latest trades always show straight away; older ones follow.
  const add = (sigs, front = true) => {
    const fresh = sigs.filter(s => !seen.has(s)); fresh.forEach(s => seen.add(s));
    if (front) queue.unshift(...fresh); else queue.push(...fresh);
    if (seen.size > 120000) { const keep = [...seen].slice(-60000); seen.clear(); keep.forEach(s => seen.add(s)); }
    pump();
  };
  // Every signature since the last one seen, paging back up to 10 pages, so nothing is skipped.
  const poll = async () => {
    if (stopped) return;
    try {
      if (!newest && hist) {
        try { const d = await page(Math.min(1000, backfill)); if (d.length) newest = d[0].transaction.signatures[0]; else if (!end) hist = null; }
        catch { hist = null; end = false; }
      }
      if (stopped) return;
      if (!newest) {
        const list = await rpc(rpcUrl, 'getSignaturesForAddress', [mint, { limit: Math.min(1000, backfill), commitment: 'confirmed' }], 3) || [];
        if (list.length) { newest = list[0].signature; oldest = list[list.length - 1].signature; }
        if (list.length < backfill) end = true;
        add(list.filter(x => !x.err).map(x => x.signature), false);
      } else {
        const got = []; let before;
        for (let page = 0; page < 10; page++) {
          const list = await rpc(rpcUrl, 'getSignaturesForAddress', [mint, { limit: 1000, commitment: 'confirmed', until: newest, ...(before ? { before } : {}) }], 3) || [];
          got.push(...list); if (list.length < 1000) break; before = list[list.length - 1].signature;
        }
        if (got.length) { newest = got[0].signature; add(got.filter(x => !x.err).map(x => x.signature)); }
      }
      if (!mode) onStatus('polling');
    } catch (e) { if (!mode) onStatus('error: ' + (e.message || 'RPC error')); }
    if (!stopped) pollT = setTimeout(poll, mode ? 8000 : 2000);
  };
  // stage 0: Helius enhanced feed on your RPC's own host, 1: on Helius's atlas host, 2: plain logs feed.
  const wsUrl = (stage) => { try { const u = new URL(rpcUrl); u.protocol = u.protocol === 'http:' ? 'ws:' : 'wss:'; if (stage === 1) u.hostname = 'atlas-mainnet.helius-rpc.com'; return u.toString(); } catch { return null; } };
  // 'accounts' sends only who was in the transaction and how balances changed, which is all parseTrades reads. The full
  // transaction (every instruction and log line) is several times bigger, and the feed is billed by size. If this
  // RPC doesn't know 'accounts', or sends it in a shape we can't read, the full feed is used as before.
  let lite = true;
  const shape = (x) => { const t = x?.transaction; if (!t) return null; const keys = t.message?.accountKeys || t.accountKeys; return Array.isArray(keys) && keys.length && x.meta && x.meta.preBalances?.length === x.meta.postBalances?.length && x.meta.postBalances?.length >= keys.length ? { ...x, transaction: { ...t, message: { ...(t.message || {}), accountKeys: keys } } } : null; };
  const connect = (stage) => {
    if (stopped) return;
    const enhanced = stage < 2;
    const url = wsUrl(stage); if (!url) return;
    try { ws = new WebSocket(url); } catch { return; }
    let ping = 0, opened = false;
    ws.onopen = () => { opened = true;
      ws.send(JSON.stringify(enhanced
        ? { jsonrpc: '2.0', id: 1, method: 'transactionSubscribe', params: [{ accountInclude: [mint], failed: false, vote: false }, { commitment: 'confirmed', encoding: 'jsonParsed', transactionDetails: lite ? 'accounts' : 'full', maxSupportedTransactionVersion: 1 }] }
        : { jsonrpc: '2.0', id: 1, method: 'logsSubscribe', params: [{ mentions: [mint] }, { commitment: 'confirmed' }] }));
      ping = setInterval(() => { try { ws.send(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'getHealth' })); } catch {} }, 30000);
    };
    ws.onmessage = (e) => {
      if (typeof e.data === 'string' && /helius/i.test(url)) globalThis.__helMeter?.('stream', e.data.length / 50000);   // 2 credits per 0.1 MB
      let j; try { j = JSON.parse(e.data); } catch { return; }
      if (j.id === 1) {
        if (j.result != null) { mode = enhanced ? 'enhanced' : 'logs'; retry = 0; onStatus('live'); }
        else if (enhanced) { ws.onclose = null; try { ws.close(); } catch {} clearInterval(ping); if (lite) { lite = false; connect(stage); } else connect(stage + 1); }   // not on this plan or host: next option
        return;
      }
      const r = j.params?.result; if (!r) return;
      if (mode === 'enhanced') {
        const sig = r.signature; if (!sig || seen.has(sig)) return;
        if (lite && r.transaction) {
          const t = shape(r.transaction);
          if (!t) { lite = false; add([sig]); ws.onclose = null; try { ws.close(); } catch {} clearInterval(ping); connect(stage); return; }
          r.transaction = t;
        }
        seen.add(sig);
        const tx = r.transaction ? { ...r.transaction, slot: r.slot, blockTime: r.transaction.blockTime || Math.floor(Date.now() / 1000) } : null;
        if (tx) for (const t of parse(tx, sig)) onTrade(t); else { seen.delete(sig); add([sig]); }
      } else {
        const v = r.value; if (v?.signature && !v.err) add([v.signature]);
      }
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (stopped) return;
      mode = ''; onStatus('polling');
      clearTimeout(pollT); pollT = setTimeout(poll, 300);
      // an enhanced socket that never opened is tried on the next host / the plain feed; others just reconnect
      const next = enhanced && !opened ? stage + 1 : stage;
      if (retry++ < 12) setTimeout(() => connect(next), next !== stage ? 200 : Math.min(15000, 1500 * retry));
    };
    ws.onerror = () => {};
  };
  poll(); connect(/helius/i.test(rpcUrl) ? 0 : 2);
  const stop = () => { stopped = true; clearTimeout(pollT); try { ws?.close(); } catch {} };
  // Earlier trades, one page at a time. Resolves to how many signatures were found (0 = start of history).
  stop.older = async (n = 300) => {
    if (stopped || end || !oldest) return 0;
    if (hist) return (await page(Math.min(1000, n))).length;
    const list = await rpc(rpcUrl, 'getSignaturesForAddress', [mint, { limit: Math.min(1000, n), commitment: 'confirmed', before: oldest }], 3) || [];
    if (list.length) oldest = list[list.length - 1].signature;
    if (list.length < n) end = true;
    add(list.filter(x => !x.err).map(x => x.signature), false);
    return list.length;
  };
  stop.atEnd = () => end;
  stop.pending = () => queue.length + working;
  stop.mode = () => mode;
  return stop;
}

export const fmtTok = (raw, dec = 6) => {
  const x = raw / 10 ** dec;
  return x >= 1e9 ? (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(1) + 'K' : x.toFixed(x >= 10 ? 0 : 2);
};
export const agoShort = (ms) => { const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm' : s < 86400 ? Math.floor(s / 3600) + 'h' : Math.floor(s / 86400) + 'd'; };

export const parseTrade = (tx, sig, mint) => parseTrades(tx, sig, mint)[0] || null;
