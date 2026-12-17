// Push — one shared 60s countdown. Every push resets it for everyone; one push per device.
// State lives in one Vercel Blob JSON file; polls are served from memory + CDN cache.
import { put } from '@vercel/blob';
import { createHash } from 'node:crypto';

const WINDOW = 60_000;          // countdown length
const GRACE = 1_500;            // slack for pushes already in flight at 0
const ROUND = process.env.PUSH_ROUND || '1';   // bump to start a brand new clock
const LIVE = process.env.PUSH_LIVE === '1';    // main clock stays locked until launch
const keyOf = (b) => b.test ? 'push/state-test.json' : `push/state-${ROUND}.json`;
const REFRESH = 20_000;         // re-sync from blob at most this often
const MAX_PER_IP = 3;
const SALT = process.env.PUSH_SALT || 'push-v1';

const token = process.env.BLOB_READ_WRITE_TOKEN || '';
const storeId = (token.split('_')[3] || '').toLowerCase();
const BASE = `https://${storeId}.public.blob.vercel-storage.com/`;

// two independent clocks: the real one and a throwaway sandbox for testing
const mk = (test) => ({ test, S: null, loadedAt: 0, writing: Promise.resolve(), seen: new Map() });
const MAIN = mk(false), TEST = mk(true);

const fresh = () => ({ v: 1, startedAt: 0, lastPress: 0, count: 0, lowest: null, dead: false, deadAt: 0, recent: [], ids: {}, ips: {} });
const h = (s) => createHash('sha256').update(SALT + s).digest('base64url').slice(0, 10);

async function load(B, force) {
  const now = Date.now();
  if (B.S && !force && now - B.loadedAt < (B.S.dead ? (B.test ? 5_000 : 300_000) : REFRESH)) return B.S;
  try {
    const r = await fetch(`${BASE}${keyOf(B)}?t=${now}`, { cache: 'no-store' });
    if (r.ok) {
      const j = await r.json();
      if (!B.S || j.count >= B.S.count || (j.gen || 0) > (B.S.gen || 0)) B.S = j;   // never go backwards
    } else if (r.status === 404 && !B.S) B.S = fresh();
  } catch (e) { if (!B.S) throw e; }
  if (!B.S) B.S = fresh();
  B.loadedAt = now;
  return B.S;
}

function save(B) {
  const body = JSON.stringify(B.S);
  B.writing = B.writing.catch(() => {}).then(() =>
    put(keyOf(B), body, { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 }));
  return B.writing;
}

async function settle(B) {
  // flips the clock to "over" once it has truly run out
  let s = await load(B, false);
  if (B.test && s.dead && Date.now() - s.deadAt > 15_000) {       // sandbox wipes itself after each run
    const gen = (s.gen || 0) + 1; B.S = fresh(); B.S.gen = gen; await save(B); return B.S;
  }
  if (s.dead || !s.lastPress) return s;
  if (Date.now() - s.lastPress < WINDOW + GRACE) return s;
  s = await load(B, true);
  if (!s.dead && s.lastPress && Date.now() - s.lastPress >= WINDOW + GRACE) {
    s.dead = true; s.deadAt = s.lastPress + WINDOW;
    await save(B);
  }
  return s;
}

function view(B, s, cid) {
  const now = Date.now(), seen = B.seen;
  for (const [k, t] of seen) if (now - t > 16_000) seen.delete(k);
  const out = {
    now, round: B.test ? 'test' + (s.gen || 0) : ROUND, live: B.test || LIVE, test: B.test,
    startedAt: s.startedAt, lastPress: s.lastPress, count: s.count, lowest: s.lowest,
    dead: s.dead, deadAt: s.deadAt, recent: s.recent, online: seen.size, window: WINDOW,
  };
  if (cid) { const me = s.ids[h(cid)]; out.you = me ? { n: me[0], at: me[1] } : null; }
  return out;
}

const okId = (c) => typeof c === 'string' && /^[a-z0-9]{10,40}$/.test(c);
const clean = (n) => String(n || '').replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    if (req.method === 'GET') {
      const B = req.query.test ? TEST : MAIN;
      const cid = okId(req.query.c) ? req.query.c : null;
      if (cid) B.seen.set(cid, Date.now());
      const s = await settle(B);
      // anonymous polls are shared through the CDN; personal pings are not
      res.setHeader('Cache-Control', cid ? 'no-store' : 'public, max-age=0, s-maxage=2');
      return res.status(200).json(view(B, s, cid));
    }
    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
      b = b || {};
      res.setHeader('Cache-Control', 'no-store');
      if (!okId(b.c)) return res.status(400).json({ error: 'bad request' });
      const B = b.test ? TEST : MAIN;
      B.seen.set(b.c, Date.now());
      if (!B.test && !LIVE) return res.status(403).json({ error: 'notlive', state: view(B, await load(B, false), b.c) });
      if (B.test) await settle(B);
      const s = await load(B, true);
      const now = Date.now();
      const id = h(b.c);
      const ip = h(String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x');
      if (s.dead || (s.lastPress && now - s.lastPress >= WINDOW)) {
        const d = await settle(B);
        return res.status(409).json({ error: 'over', state: view(B, d, b.c) });
      }
      if (s.ids[id]) return res.status(409).json({ error: 'already', state: view(B, s, b.c) });
      if (!B.test && (s.ips[ip] || 0) >= MAX_PER_IP) return res.status(429).json({ error: 'limit', state: view(B, s, b.c) });
      const at = s.lastPress ? Math.max(1, Math.ceil((WINDOW - (now - s.lastPress)) / 1000)) : 60;
      s.count += 1;
      if (!s.startedAt) s.startedAt = now;
      s.lastPress = now;
      s.lowest = s.lowest == null ? at : Math.min(s.lowest, at);
      s.ids[id] = [s.count, at];
      s.ips[ip] = (s.ips[ip] || 0) + 1;
      s.recent.unshift({ n: s.count, name: clean(b.name), at, t: now });
      s.recent.length = Math.min(s.recent.length, 10);
      B.loadedAt = now;
      await save(B);
      return res.status(200).json(view(B, s, b.c));
    }
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ error: 'server' });
  }
}
