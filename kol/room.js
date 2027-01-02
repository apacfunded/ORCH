// Private room between the launch screen and a KOL's browser, used to get the KOL's signature on their own
// block 0 buy. The secret sits in the link's #hash. Messages are AES-GCM encrypted with it before they go
// through a small relay on Vercel, so the relay only ever sees scrambled text. No private keys are sent.
import * as b58 from './base58.js?v=3.21.62';

const RELAY = 'https://truth-kol-room.vercel.app/api/room';
export const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const PORTAL_PROGRAM = 'FAdo9NCw1ssek6Z6yeWzWjhLVsr8uiCwcWNUnKgzTnHe';
const SYSTEM = '11111111111111111111111111111111';
const COMPUTE = 'ComputeBudget111111111111111111111111111111';
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const TOKENS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];

export const b64 = {
  enc: (u) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); },
  dec: (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0)),
};
const url64 = { enc: (u) => b64.enc(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), dec: (s) => b64.dec(s.replace(/-/g, '+').replace(/_/g, '/')) };
export const newRoomKey = () => url64.enc(crypto.getRandomValues(new Uint8Array(32)));
export const validRoomKey = (k) => /^[A-Za-z0-9_-]{43}$/.test(String(k || ''));
export const newId = () => url64.enc(crypto.getRandomValues(new Uint8Array(9)));

export async function openRoom(roomKey, role, onMsg, onState) {
  if (!validRoomKey(roomKey)) throw new Error('This link is incomplete');
  const raw = url64.dec(roomKey);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...new TextEncoder().encode('kol-room:'), ...raw])));
  const topic = 'k' + [...hash.slice(0, 20)].map(b => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const seen = [], outbox = [], stop = new AbortController();
  let closed = false, sending = Promise.resolve();
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  // Long poll: the relay answers as soon as the other side sends something, or after ~20s with nothing.
  (async () => {
    let up = null;
    while (!closed) {
      try {
        const r = await fetch(`${RELAY}?topic=${topic}&role=${role}&seen=${seen.join(',')}`, { cache: 'no-store', signal: AbortSignal.any ? AbortSignal.any([stop.signal, AbortSignal.timeout(28000)]) : stop.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const { msgs } = await r.json();
        if (closed) return;
        if (up !== true) onState?.(up = true);
        for (const m of msgs) {
          if (seen.includes(m.id)) continue;
          seen.push(m.id); if (seen.length > 12) seen.shift();
          try {
            const box = b64.dec(m.d);
            const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.slice(0, 12), additionalData: new TextEncoder().encode(role === 'host' ? 'kol' : 'host') }, key, box.slice(12));
            await onMsg(JSON.parse(new TextDecoder().decode(pt)));
          } catch { /* not readable with this link's key */ }
        }
      } catch { if (closed) return; if (up !== false) onState?.(up = false); await wait(1500); }
    }
  })();
  return {
    send(msg) {
      const go = async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(role) }, key, new TextEncoder().encode(JSON.stringify(msg))));
        const box = new Uint8Array(12 + ct.length); box.set(iv); box.set(ct, 12);
        outbox.push({ id: newId(), d: b64.enc(box) }); if (outbox.length > 3) outbox.shift();
        const r = await fetch(RELAY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic, role, msgs: outbox }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error(`The link relay refused a message (HTTP ${r.status})`);
      };
      const p = sending.then(go); sending = p.catch(() => {}); return p;
    },
    close() { closed = true; stop.abort(); },
  };
}

// ---------- reading a transaction ----------
function cu16(b, o) { let n = 0, s = 0, l = 0; for (;;) { const x = b[o + l]; if (x === undefined) throw new Error('Cut-off transaction'); n |= (x & 0x7f) << s; l++; if (!(x & 0x80)) return [n, l]; s += 7; } }
export function parseTx(tx) {
  let [nSig, o] = cu16(tx, 0);
  const sigs = []; for (let i = 0; i < nSig; i++) sigs.push(tx.slice(o + i * 64, o + i * 64 + 64));
  o += nSig * 64;
  const msgOff = o, message = tx.slice(o);
  const v0 = !!(tx[o] & 0x80); if (v0) o++;
  const numSigners = tx[o]; o += 3;
  let [n, l] = cu16(tx, o); o += l;
  const keys = []; for (let i = 0; i < n; i++, o += 32) keys.push(b58.encode(tx.slice(o, o + 32)));
  const hashOff = o; o += 32;
  [n, l] = cu16(tx, o); o += l;
  const ixs = [];
  for (let i = 0; i < n; i++) {
    const program = keys[tx[o++]]; if (!program) throw new Error('Unreadable transaction');
    let c; [c, l] = cu16(tx, o); o += l; const accounts = [...tx.slice(o, o + c)].map(k => keys[k] || null); o += c;
    [c, l] = cu16(tx, o); o += l; const data = tx.slice(o, o + c); if (data.length !== c) throw new Error('Cut-off transaction'); o += c;
    ixs.push({ program, accounts, data });
  }
  return { nSig, sigs, message, msgOff, numSigners, keys, hashOff, blockhash: b58.encode(tx.slice(hashOff, hashOff + 32)), ixs };
}
export function withBlockhash(tx, blockhash) { const out = Uint8Array.from(tx); out.set(b58.decode(blockhash), parseTx(tx).hashOff); return out; }

const u64 = (d, o) => { let n = 0n; for (let i = 7; i >= 0; i--) n = (n << 8n) | BigInt(d[o + i] ?? 0); return n; };
const disc = (d) => [...d.slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
// What the KOL's page checks before it asks the wallet to sign: only their signature, one pump.fun buy, and
// nothing that hands tokens or account control to someone else. Throws if anything looks wrong.
export function checkBuy(tx, { wallet, mint, lamports }) {
  const t = parseTx(tx), want = BigInt(lamports);
  if (t.numSigners !== 1 || t.keys[0] !== wallet) throw new Error('This buy is not made out to your wallet');
  if (!t.keys.includes(mint)) throw new Error('This buy is for a different coin');
  let maxSol = null, sent = 0n, buys = 0; const unknown = [];
  for (const i of t.ixs) {
    if (i.program === PORTAL_PROGRAM && disc(i.data) === '66323d1201daebea') { buys++; maxSol = u64(i.data, 16); } // PumpPortal's buy(tokens, max_sol)
    else if (i.program === PUMP_PROGRAM) {
      const d = disc(i.data);
      if (d === '66063d1201daebea') { buys++; maxSol = u64(i.data, 16); }        // buy(amount, max_sol_cost)
      else if (d === '38fc74089edfcd5f') { buys++; maxSol = u64(i.data, 8); }     // buy_exact_sol_in(sol, min_tokens)
      else if (d === '33e685a4017f83ad') throw new Error('This is a sell, not a buy');
      else unknown.push(i.program);
    } else if (i.program === SYSTEM) {
      if (i.data[0] === 2) sent += u64(i.data, 4); else throw new Error('Unexpected account change in the transaction');
    } else if (TOKENS.includes(i.program)) {
      if (![9, 17, 18].includes(i.data[0])) throw new Error('Unexpected token transfer in the transaction');
    } else if (i.program !== COMPUTE && i.program !== ATA) unknown.push(i.program);
  }
  if (!buys && !unknown.length) throw new Error('There is no buy in this transaction');
  if (buys > 1) throw new Error('This transaction buys more than once');
  if (sent > want / 20n + 10_000_000n) throw new Error('The transaction sends SOL somewhere else');
  if (maxSol != null && maxSol > want * 5n / 2n) throw new Error('The most this could spend is far above the agreed amount');
  return { maxLamports: maxSol, unknown };
}
// The launch side's check on what came back: signed by the KOL's wallet, still the same blockhash and coin.
export async function verifySigned(tx, { wallet, mint, blockhash }) {
  if (tx.length > 1232) throw new Error('The KOL\'s wallet made the transaction too big');
  const t = parseTx(tx);
  if (t.numSigners !== 1 || t.keys[0] !== wallet) throw new Error('Signed by a different wallet than the KOL address');
  if (t.blockhash !== blockhash || !t.keys.includes(mint)) throw new Error('The KOL\'s wallet sent back a different transaction');
  const key = await crypto.subtle.importKey('raw', b58.decode(wallet), { name: 'Ed25519' }, false, ['verify']);
  if (!await crypto.subtle.verify({ name: 'Ed25519' }, key, t.sigs[0], t.message)) throw new Error('The KOL\'s signature isn\'t valid');
  return true;
}

// ---------- launch side ----------
// Finds out whether the KOL's page is open with the right wallet connected.
export async function pingKol(roomKey, wallet, ms = 8000) {
  const id = newId(); let done, room;
  const got = new Promise(r => { done = r; });
  room = await openRoom(roomKey, 'host', (m) => { if (m.t === 'here' && m.id === id) done(m.addr || ''); });
  try {
    const t0 = Date.now(); let ans;
    while (ans === undefined && Date.now() - t0 < ms) { await room.send({ t: 'ping', id }); ans = await Promise.race([got, new Promise(r => setTimeout(r, 2500))]); }
    if (ans === undefined) throw new Error('Your KOL\'s page isn\'t open. Send him the link and have him connect his wallet, then launch.');
    if (!ans) throw new Error('Your KOL has the page open but hasn\'t connected his wallet yet');
    if (ans !== wallet) throw new Error(`Your KOL connected a different wallet (${ans.slice(0, 4)}…${ans.slice(-4)})`);
    return true;
  } finally { room.close(); }
}
// Sends the buy to the KOL's page and waits for it to come back signed.
export async function askKolToSign(roomKey, offer, tx, ms) {
  const id = newId(); let ok, no;
  const got = new Promise((a, b) => { ok = a; no = b; }); got.catch(() => {});
  const room = await openRoom(roomKey, 'host', (m) => {
    if (m.id !== id) return;
    if (m.t === 'signed') ok(b64.dec(m.tx));
    if (m.t === 'no') no(new Error('Your KOL didn\'t sign: ' + String(m.err || 'declined').slice(0, 120)));
  });
  try {
    await room.send({ t: 'sign', id, ...offer, ms, exp: Date.now() + ms, tx: b64.enc(tx) });
    return await Promise.race([got, new Promise((_, b) => setTimeout(() => b(new Error('Your KOL didn\'t sign in time')), ms))]);
  } finally { room.close(); }
}
export async function tellKol(roomKey, msg) { const room = await openRoom(roomKey, 'host', () => {}); try { await room.send(msg); } catch {} finally { room.close(); } }
