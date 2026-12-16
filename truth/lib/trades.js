// Live trades for one coin, read from your own RPC (no third-party feed, works on the bonding curve and after
// graduation). New transactions that touch the coin arrive over the RPC's websocket (logsSubscribe); a slow
// poll fills any gap and covers RPCs without websockets. Each one is read once with getTransaction and turned
// into { sig, slot, at, side, trader, tok, sol }, where tok is the token change in raw units and sol is the
// SOL the trader paid (buy) or got back (sell), network fee included.
import { rpc } from './solana.js';
import { appOf } from './apps.js?v=2';
export { appBadge, APPS } from './apps.js?v=2';

const WSOL = 'So11111111111111111111111111111111111111112';
const keyOf = (k) => typeof k === 'string' ? k : k.pubkey;

export function parseTrade(tx, sig, mint) {
  const meta = tx?.meta; if (!meta || meta.err) return null;
  const msg = tx.transaction?.message || {};
  const keys = [...(msg.accountKeys || []).map(keyOf), ...(meta.loadedAddresses?.writable || []), ...(meta.loadedAddresses?.readonly || [])];
  const signers = new Set((msg.accountKeys || []).filter(k => typeof k === 'object' && k.signer).map(keyOf));
  if (!signers.size && keys[0]) signers.add(keys[0]);
  const tok = new Map(), wsol = new Map();
  let dec = 6;
  const add = (list, sign) => { for (const b of list || []) {
    const amt = Number(b.uiTokenAmount?.amount || 0) * sign;
    if (b.mint === mint) { tok.set(b.owner, (tok.get(b.owner) || 0) + amt); dec = b.uiTokenAmount?.decimals ?? dec; }
    else if (b.mint === WSOL) wsol.set(b.owner, (wsol.get(b.owner) || 0) + amt);
  } };
  add(meta.postTokenBalances, 1); add(meta.preTokenBalances, -1);
  // The trader is the signer whose balance of the coin moved. Bots that pay fees from a separate wallet still
  // sign as the owner, so this finds the real wallet in nearly every case.
  let trader = null, best = 0;
  for (const [owner, d] of tok) if (signers.has(owner) && Math.abs(d) > best) { best = Math.abs(d); trader = owner; }
  if (!trader) return null;
  const d = tok.get(trader); if (!d) return null;
  const solDelta = (w) => { const i = keys.indexOf(w); return (i >= 0 ? Number(meta.postBalances[i]) - Number(meta.preBalances[i]) : 0) + (wsol.get(w) || 0); };
  let lamports = solDelta(trader);
  // Some bots pay for the buy from a second signer: count every signer's SOL when the trader's own barely moved.
  if (Math.abs(lamports) < 500_000) { const all = [...signers].reduce((t, w) => t + solDelta(w), 0); if (Math.abs(all) > Math.abs(lamports)) lamports = all; }
  return { sig, slot: tx.slot || 0, at: (tx.blockTime || Math.floor(Date.now() / 1000)) * 1000, side: d > 0 ? 'buy' : 'sell', app: appOf(keys), trader, tok: Math.abs(d), dec, sol: Math.abs(lamports) / 1e9 };
}

// watchTrades({ rpcUrl, mint, onTrade, onStatus }) -> stop()
// onStatus gets 'live' (websocket), 'polling' (no websocket) or 'error: …'.
export function watchTrades({ rpcUrl, mint, onTrade, onStatus = () => {}, backfill = 30 }) {
  let stopped = false, ws = null, pollT = 0, newest = null, working = 0, wsOk = false, retry = 0;
  const seen = new Set(), queue = [];
  const read = async (sig) => {
    const tx = await rpc(rpcUrl, 'getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }], 4);
    return tx ? parseTrade(tx, sig, mint) : null;
  };
  const pump = () => {
    while (!stopped && queue.length && working < 4) {
      const sig = queue.shift(); working++;
      read(sig).then(t => { if (t && !stopped) onTrade(t); }).catch(() => { seen.delete(sig); })
        .finally(() => { working--; pump(); });
    }
  };
  // Newest first in, so on a busy coin the latest trades show first and a backlog never builds up.
  const add = (sigs) => {
    for (const s of sigs) if (!seen.has(s)) { seen.add(s); queue.unshift(s); }
    if (queue.length > 40) queue.length = 40;
    if (seen.size > 4000) { const keep = [...seen].slice(-2000); seen.clear(); keep.forEach(s => seen.add(s)); }
    pump();
  };
  const poll = async () => {
    if (stopped) return;
    try {
      const list = await rpc(rpcUrl, 'getSignaturesForAddress', [mint, { limit: newest ? 40 : backfill, commitment: 'confirmed', ...(newest ? { until: newest } : {}) }], 3);
      if (list?.length) { newest = list[0].signature; add(list.filter(x => !x.err).map(x => x.signature).reverse()); }
      if (!wsOk) onStatus('polling');
    } catch (e) { if (!wsOk) onStatus('error: ' + (e.message || 'RPC error')); }
    if (!stopped) pollT = setTimeout(poll, wsOk ? 10000 : 2500);
  };
  const connect = () => {
    if (stopped) return;
    let url;
    try { url = new URL(rpcUrl); url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'; } catch { return; }
    try { ws = new WebSocket(url.toString()); } catch { return; }
    ws.onopen = () => ws.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'logsSubscribe', params: [{ mentions: [mint] }, { commitment: 'confirmed' }] }));
    ws.onmessage = (e) => {
      let j; try { j = JSON.parse(e.data); } catch { return; }
      if (j.id === 1 && j.result != null) { wsOk = true; retry = 0; onStatus('live'); return; }
      const v = j.params?.result?.value;
      if (v?.signature && !v.err) add([v.signature]);
    };
    ws.onclose = () => {
      if (stopped) return;
      wsOk = false; onStatus('polling');
      clearTimeout(pollT); pollT = setTimeout(poll, 500);
      if (retry++ < 5) setTimeout(connect, 2000 * retry);
    };
    ws.onerror = () => {};
  };
  poll(); connect();
  return () => { stopped = true; clearTimeout(pollT); try { ws?.close(); } catch {} };
}

export const fmtTok = (raw, dec = 6) => {
  const x = raw / 10 ** dec;
  return x >= 1e9 ? (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(1) + 'K' : x.toFixed(x >= 10 ? 0 : 2);
};
export const agoShort = (ms) => { const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm' : Math.floor(s / 3600) + 'h'; };
