// Posts, comments, price-stamped calls and likes. Every write is tied to a wallet signature.
// All state is one private Blob file, written with an ETag check so concurrent writes can't clobber each other.
import { get, put } from '@vercel/blob';
import { verifyMessage } from 'viem';
import { randomBytes } from 'node:crypto';
import { KOLS, COIN } from '../kols.js';

const KEY = 'social/v1.json', KEEP = 1500, SHOW = 400;
const ADMINS = (process.env.ADMIN_WALLETS || '').toLowerCase().split(',').filter(Boolean);
const HL = 'https://api.hyperliquid.xyz/info';
const info = (b) => fetch(HL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => { if (!r.ok) throw new Error('hl'); return r.json(); });

export const signText = (a, exp) => `Sign in to Murmur\n\nThis only proves the wallet is yours. It can't move funds or place trades.\n\nWallet: ${a}\nExpires: ${new Date(exp).toISOString()}`;
class Bad extends Error { constructor(code, m) { super(m); this.code = code; } }

async function load() {
  const r = await get(KEY, { access: 'private', useCache: false });
  if (!r || !r.stream) return { s: { posts: [], prof: {}, fol: {} }, etag: null };
  const s = JSON.parse(await new Response(r.stream).text()); s.prof ||= {}; s.fol ||= {}; return { s, etag: r.blob.etag };
}
async function mutate(fn) {
  for (let i = 0; i < 5; i++) {
    const { s, etag } = await load();
    const out = fn(s);
    s.posts = s.posts.slice(0, KEEP);
    try {
      await put(KEY, JSON.stringify(s), { access: 'private', addRandomSuffix: false, contentType: 'application/json', ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }) });
      return out;
    } catch (e) { if (i === 4) throw e; await new Promise((r) => setTimeout(r, 60 + Math.random() * 180)); }
  }
}
export const view = (p) => ({ id: p.id, a: p.a, t: p.t, x: p.x, c: p.c || null, re: p.re || null, l: p.l.length });

async function auth(b) {
  const a = String(b.a || '').toLowerCase(), exp = +b.exp;
  if (!/^0x[0-9a-f]{40}$/.test(a) || !/^0x[0-9a-f]{130,}$/i.test(String(b.sig || '')) || !exp) throw new Bad(401, 'Sign in with your wallet to post.');
  if (exp < Date.now()) throw new Bad(401, 'Your sign-in ran out. Sign in again.');
  if (exp > Date.now() + 8 * 864e5) throw new Bad(401, 'Sign in with your wallet to post.');
  let ok = false; try { ok = await verifyMessage({ address: a, message: signText(a, exp), signature: b.sig }); } catch {}
  if (!ok) throw new Bad(401, "That signature doesn't match the wallet. Sign in again.");
  return a;
}
const funded = new Map();
async function mustTrade(a) {            // posting needs a real Hyperliquid account, which keeps throwaway spam wallets out
  if (funded.has(a)) return;
  const [s, f] = await Promise.all([info({ type: 'clearinghouseState', user: a }), info({ type: 'userFillsByTime', user: a, startTime: Date.now() - 90 * 864e5 })]);
  if (+s.marginSummary.accountValue < 10 && !(f && f.length)) throw new Bad(403, 'Posting is for wallets that trade. Fund this wallet on Hyperliquid first.');
  funded.set(a, 1);
}
export const cleanText = (x) => String(x || '').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\n{3,}/g, '\n\n').trim();
const okRe = (r) => typeof r === 'string' && /^(p:[a-z0-9]{6,24}|w:0x[0-9a-f]{40}|t:0x[0-9a-f]{40}:[A-Za-z0-9:]{1,24}:\d{10,15})$/.test(r);

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    if (req.method === 'GET') {
      const { s } = await load();
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=4, stale-while-revalidate=20');
      return res.status(200).json({ now: Date.now(), posts: s.posts.filter((p) => p.r.length < 3).slice(0, SHOW).map(view), prof: s.prof, fol: Object.fromEntries(Object.entries(s.fol).map(([k, v]) => [k, v.length])) });
    }
    if (req.method !== 'POST') throw new Bad(405, 'Not supported.');
    res.setHeader('Cache-Control', 'no-store');
    let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
    if (!b || typeof b !== 'object') throw new Bad(400, 'Nothing was sent.');
    const a = await auth(b);
    if (b.op === 'check') return res.status(200).json({ ok: true });
    if (b.op === 'post') {
      const x = cleanText(b.text);
      if (x.length > 280) throw new Bad(400, 'Keep it to 280 characters.');
      if (b.re != null && !okRe(b.re)) throw new Bad(400, "That thread doesn't exist.");
      let c = null;
      if (b.call && !b.re) {
        const coin = String(b.call.coin || ''), mids = await info({ type: 'allMids', ...(coin.startsWith('xyz:') ? { dex: 'xyz' } : {}) });
        if (!COIN.test(coin) || !Object.hasOwn(mids, coin)) throw new Bad(400, "That coin isn't listed on Hyperliquid.");
        c = { coin, side: b.call.side === 'short' ? 'short' : 'long', px: +mids[coin] };   // price comes from the server, so entries can't be faked
      }
      if (!x && !c) throw new Bad(400, 'Write something first.');
      await mustTrade(a);
      const p = await mutate((s) => {
        const now = Date.now(), mine = s.posts.filter((q) => q.a === a);
        if (mine[0] && now - mine[0].t < 8000) throw new Bad(429, 'Wait a few seconds between posts.');
        if (mine.filter((q) => now - q.t < 864e5).length >= 60) throw new Bad(429, "You've hit today's post limit. It resets over the next 24 hours.");
        if (b.re && b.re.startsWith('p:') && !s.posts.some((q) => 'p:' + q.id === b.re)) throw new Bad(404, 'That post was removed.');
        const n = { id: now.toString(36) + randomBytes(3).toString('hex'), a, t: now, x, l: [], r: [] };
        if (c) n.c = c; if (b.re) n.re = b.re;
        s.posts.unshift(n); return n;
      });
      return res.status(200).json({ post: view(p) });
    }
    if (['like', 'report', 'delete'].includes(b.op)) {
      if (b.op !== 'delete') await mustTrade(a);
      const p = await mutate((s) => {
        const i = s.posts.findIndex((q) => q.id === b.id), q = s.posts[i];
        if (!q) throw new Bad(404, 'That post was removed.');
        if (b.op === 'delete') { if (q.a !== a && !ADMINS.includes(a)) throw new Bad(403, 'You can only delete your own posts.'); s.posts = s.posts.filter((z) => z !== q && z.re !== 'p:' + q.id); return null; }
        const L = b.op === 'like' ? q.l : q.r, k = L.indexOf(a);
        if (k < 0) L.push(a); else if (b.op === 'like') L.splice(k, 1);
        return q;
      });
      return res.status(200).json({ post: p && view(p) });
    }
    if (b.op === 'follow') {
      const w = String(b.who || '').toLowerCase(); if (!/^0x[0-9a-f]{40}$/.test(w) || w === a) throw new Bad(400, "You can't follow that wallet.");
      await mustTrade(a);
      const n = await mutate((s) => { const L = (s.fol[w] ||= []), k = L.indexOf(a); if (b.on && k < 0 && L.length < 5000) L.push(a); if (!b.on && k >= 0) L.splice(k, 1); const n = L.length; if (!n) delete s.fol[w]; return n; });
      return res.status(200).json({ who: w, n });
    }
    if (b.op === 'profile') {                    // signed by the wallet itself, so this doubles as proof of ownership
      const n = cleanText(b.name).replace(/\s+/g, ' '), bio = cleanText(b.bio).slice(0, 140), flat = (x) => x.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
      if (!/^[A-Za-z0-9][A-Za-z0-9 _.\-]{1,19}$/.test(n)) throw new Bad(400, 'Names are 2 to 20 letters, numbers or spaces.');
      const big = KOLS.find((k) => k.a !== a && flat(k.n) === flat(n) || k.a !== a && k.x && flat(k.x) === flat(n)); if (big || /murmur|admin|official|support/.test(flat(n))) throw new Bad(409, 'That name is reserved. Pick another one.');
      await mustTrade(a);
      const p = await mutate((s) => { if (Object.entries(s.prof).some(([k, v]) => k !== a && flat(v.n) === flat(n))) throw new Bad(409, 'Someone already has that name.'); return s.prof[a] = { n, b: bio, t: Date.now() }; });
      return res.status(200).json({ prof: p });
    }
    throw new Bad(400, 'Unknown action.');
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    if (e instanceof Bad) return res.status(e.code).json({ error: e.message });
    console.error(e); return res.status(500).json({ error: "That didn't save. Try again in a moment." });
  }
}
