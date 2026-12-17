// Push — one shared 60s countdown. Every push resets it for everyone; one push per device.
// State lives in one Vercel Blob JSON file; polls are served from memory + CDN cache.
import { put } from '@vercel/blob';
import { createHash } from 'node:crypto';

const WINDOW = 60_000;          // countdown length
const GRACE = 1_500;            // slack for pushes already in flight at 0
const ROUND = process.env.PUSH_ROUND || '1';   // bump to start a brand new clock
const KEY = `push/state-${ROUND}.json`;
const REFRESH = 20_000;         // re-sync from blob at most this often
const MAX_PER_IP = 3;
const SALT = process.env.PUSH_SALT || 'push-v1';

const token = process.env.BLOB_READ_WRITE_TOKEN || '';
const storeId = (token.split('_')[3] || '').toLowerCase();
const BLOB_URL = `https://${storeId}.public.blob.vercel-storage.com/${KEY}`;

let S = null, loadedAt = 0, writing = Promise.resolve();
const seen = new Map();         // client id -> last seen (online count)

const fresh = () => ({ v: 1, startedAt: 0, lastPress: 0, count: 0, lowest: null, dead: false, deadAt: 0, recent: [], ids: {}, ips: {} });
const h = (s) => createHash('sha256').update(SALT + s).digest('base64url').slice(0, 10);

async function load(force) {
  const now = Date.now();
  if (S && !force && now - loadedAt < (S.dead ? 300_000 : REFRESH)) return S;
  try {
    const r = await fetch(`${BLOB_URL}?t=${now}`, { cache: 'no-store' });
    if (r.ok) {
      const j = await r.json();
      if (!S || j.count >= S.count) S = j;       // never go backwards
    } else if (r.status === 404 && !S) S = fresh();
  } catch (e) { if (!S) throw e; }
  if (!S) S = fresh();
  loadedAt = now;
  return S;
}

function save() {
  const body = JSON.stringify(S);
  writing = writing.catch(() => {}).then(() =>
    put(KEY, body, { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 }));
  return writing;
}

async function settle() {
  // flips the experiment to "over" once the clock has truly run out
  let s = await load(false);
  if (s.dead || !s.lastPress) return s;
  if (Date.now() - s.lastPress < WINDOW + GRACE) return s;
  s = await load(true);
  if (!s.dead && s.lastPress && Date.now() - s.lastPress >= WINDOW + GRACE) {
    s.dead = true; s.deadAt = s.lastPress + WINDOW;
    await save();
  }
  return s;
}

function view(s, cid) {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 16_000) seen.delete(k);
  const out = {
    now, round: ROUND, startedAt: s.startedAt, lastPress: s.lastPress, count: s.count, lowest: s.lowest,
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
      const cid = okId(req.query.c) ? req.query.c : null;
      if (cid) seen.set(cid, Date.now());
      const s = await settle();
      // anonymous polls are shared through the CDN; personal pings are not
      res.setHeader('Cache-Control', cid ? 'no-store' : 'public, max-age=0, s-maxage=2');
      return res.status(200).json(view(s, cid));
    }
    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
      b = b || {};
      res.setHeader('Cache-Control', 'no-store');
      if (!okId(b.c)) return res.status(400).json({ error: 'bad request' });
      seen.set(b.c, Date.now());
      const s = await load(true);
      const now = Date.now();
      const id = h(b.c);
      const ip = h(String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x');
      if (s.dead || (s.lastPress && now - s.lastPress >= WINDOW)) {
        const d = await settle();
        return res.status(409).json({ error: 'over', state: view(d, b.c) });
      }
      if (s.ids[id]) return res.status(409).json({ error: 'already', state: view(s, b.c) });
      if ((s.ips[ip] || 0) >= MAX_PER_IP) return res.status(429).json({ error: 'limit', state: view(s, b.c) });
      const at = s.lastPress ? Math.max(1, Math.ceil((WINDOW - (now - s.lastPress)) / 1000)) : 60;
      s.count += 1;
      if (!s.startedAt) s.startedAt = now;
      s.lastPress = now;
      s.lowest = s.lowest == null ? at : Math.min(s.lowest, at);
      s.ids[id] = [s.count, at];
      s.ips[ip] = (s.ips[ip] || 0) + 1;
      s.recent.unshift({ n: s.count, name: clean(b.name), at, t: now });
      s.recent.length = Math.min(s.recent.length, 10);
      loadedAt = now;
      await save();
      return res.status(200).json(view(s, b.c));
    }
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ error: 'server' });
  }
}
