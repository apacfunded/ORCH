// Accounts, picks, comments, likes, follows and records for Cashed.
// Odds are stamped here when a pick is shared and results are checked here, so a record can't be edited.
// State is one private Blob file, written with an ETag check so two writes can't clobber each other.
import { get, put } from '@vercel/blob';
import { createHash, randomBytes } from 'node:crypto';
import { Bad, market, result, ask, rude } from './_lib.js';
const KEY = 'social/v1.json', KEEP = 2500, SHOW = 300;
const ADMINS = (process.env.ADMINS || '').toLowerCase().split(',').filter(Boolean);
const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
const fresh = () => ({ u: {}, p: [], ip: {} });
async function load() { const r = await get(KEY, { access: 'private', useCache: false }); if (!r || !r.stream) return { s: fresh(), etag: null }; return { s: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag }; }
async function mutate(fn) {
  for (let i = 0; i < 6; i++) {
    const { s, etag } = await load(); const out = fn(s);
    if (s.p.length > KEEP) { let n = s.p.length - KEEP; s.p = s.p.reverse().filter((q) => !(n > 0 && !(q.k && q.k.st === 0) && n--)).reverse(); }      // never drop an unfinished pick
    try { await put(KEY, JSON.stringify(s), { access: 'private', addRandomSuffix: false, contentType: 'application/json', ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }) }); snap = null; return out; }
    catch (e) { if (i === 5) throw e; await new Promise((r) => setTimeout(r, 60 + Math.random() * 220)); }
  }
}
export const clean = (x) => String(x || '').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\n{3,}/g, '\n\n').trim();
const HATE = /\b(n[i1]gg(er|a)s?|f[a4]gg?[o0]ts?|k[i1]kes?|sp[i1]cs?|ch[i1]nks?|tr[a4]nn(y|ies)|r[a4]p(e|ist)|kys)\b/i;
export function okText(x) {
  if (x.length > 280) throw new Bad(400, 'Keep it to 280 characters.');
  if (/https?:|www\.|\b[a-z0-9-]{2,}\.(com|io|lol|fun|xyz|net|org|app|gg|me|co|link|site|live|bet)\b|t\.me/i.test(x)) throw new Bad(400, "Links aren't allowed in posts.");
  if (/\b0x[0-9a-f]{40}\b|\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/i.test(x)) throw new Bad(400, "Wallet and coin addresses aren't allowed in posts.");
  if (HATE.test(x)) throw new Bad(400, "That can't be posted here. Try different words.");
  return x;
}
const RES = /^(admin|mod|moderator|cashed|tailed|tailslip|support|help|official|polymarket|hyperliquid|kalshi|espn|system|staff|team|owner|null|undefined|constructor|prototype|valueof|tostring|hasownproperty)\d*$/;
const vis = (q) => !q.d && q.r.length < 3;
const view = (q) => ({ id: q.id, u: q.u, t: q.t, x: q.x, k: q.k ? { m: q.k.m, i: q.k.i, l: q.k.l, e: q.k.e, a: q.k.a, s: q.k.s, gt: q.k.gt, st: q.k.st, f: q.k.f } : null, re: q.re || null, l: q.l.length, tl: q.tl.length });
export function pub(s) {
  const fo = {}; for (const n in s.u) for (const f of s.u[n].f) fo[f] = (fo[f] || 0) + 1;
  const open = {}; for (const q of s.p) if (q.k && q.k.st === 0) open[q.u] = (open[q.u] || 0) + 1;
  const P = s.p.filter(vis).slice(0, SHOW).map(view), A = new Set(P.map((q) => q.u)), U = {};
  const top = Object.keys(s.u).filter((n) => s.u[n].w + s.u[n].x >= 3).sort((a, b) => s.u[b].n - s.u[a].n).slice(0, 50); top.forEach((n) => A.add(n));
  Object.keys(s.u).sort((a, b) => (fo[b] || 0) - (fo[a] || 0)).slice(0, 200).forEach((n) => A.add(n));
  for (const n of A) { const z = s.u[n]; if (z) U[n] = { c: z.c, t: z.t, w: z.w, x: z.x, n: +z.n.toFixed(2), s: z.s, o: open[n] || 0, fo: fo[n] || 0 }; }
  return { now: Date.now(), posts: P, users: U, top, count: Object.keys(s.u).length };
}
// ---- results
const seen = new Map(); let lastSettle = 0;
export function due(s, now) { const M = new Map(); for (const q of s.p) if (q.k && q.k.st === 0 && !M.has(q.k.m)) { const wait = q.k.gt ? (now < q.k.gt + 45 * 6e4 ? Infinity : 6e4) : 30 * 6e4; if (now - (seen.get(q.k.m) || 0) >= wait) M.set(q.k.m, 1); } return [...M.keys()].slice(0, 20); }
export function score(s, R) {
  let c = 0;
  for (const q of [...s.p].reverse()) { if (!q.k || q.k.st !== 0 || R[q.k.m] == null) continue; const f0 = R[q.k.m], f = q.k.i ? 1 - f0 : f0, z = s.u[q.u]; q.k.f = +f.toFixed(4); q.k.st = f > 0.99 ? 1 : f < 0.01 ? 2 : 3; c++;
    if (z) { z.n += f / q.k.a - 1; if (q.k.st === 1) { z.w++; z.s = z.s > 0 ? z.s + 1 : 1; } else if (q.k.st === 2) { z.x++; z.s = z.s < 0 ? z.s - 1 : -1; } } }
  return c;
}
async function settle(s) {
  const now = Date.now(); if (now - lastSettle < 45e3) return false; lastSettle = now;
  const I = due(s, now); if (!I.length) return false; const R = {};
  await Promise.all(I.map(async (m) => { try { const f = await result(m); seen.set(m, now); if (f != null) R[m] = f; } catch {} }));
  if (!Object.keys(R).length) return false; await mutate((z) => score(z, R)); return true;
}
let snap = null, snapAt = 0;
function auth(s, b) { const n = String(b.u || '').toLowerCase(), z = Object.hasOwn(s.u, n) ? s.u[n] : null; if (!z || !b.k || z.h !== sha(b.k)) throw new Bad(401, 'Sign in again to do that.'); return n; }
const wall = (s, n, now) => { const mine = s.p.filter((q) => q.u === n); if (mine[0] && now - mine[0].t < 5000) throw new Bad(429, 'Wait a few seconds between posts.'); if (mine.filter((q) => now - q.t < 864e5).length >= 80) throw new Bad(429, "You've hit today's post limit. Try again tomorrow."); };
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Max-Age', '86400'); return res.status(204).end(); }
  try {
    if (req.method === 'GET') {
      if (!snap || Date.now() - snapAt > 12e3) { let { s } = await load(); if (await settle(s).catch((e) => (console.error(e), false))) s = (await load()).s; snap = pub(s); snapAt = Date.now(); }
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=10, stale-while-revalidate=60'); return res.status(200).json(snap);
    }
    if (req.method !== 'POST') throw new Bad(405, 'Not supported.');
    res.setHeader('Cache-Control', 'no-store');
    let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
    if (!b || typeof b !== 'object') throw new Bad(400, 'Nothing was sent.');
    const now = Date.now(), ok = (o) => res.status(200).json(o);
    if (b.op === 'signup') {
      const c = String(b.u || ''), n = c.toLowerCase(); if (!/^[a-z0-9][a-z0-9_]{2,14}$/.test(n)) throw new Bad(400, 'Use 3 to 15 letters, numbers or _, starting with a letter or number.');
      if (RES.test(n) || rude(n) || HATE.test(n)) throw new Bad(400, "That name can't be used. Pick another."); if (!/^[0-9a-f]{48}$/.test(String(b.k || ''))) throw new Bad(400, 'Something went wrong. Reload and try again.');
      const ip = sha((process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID || 'x') + String(req.headers['x-forwarded-for'] || '').split(',')[0]).slice(0, 16);
      await mutate((s) => { if (Object.hasOwn(s.u, n)) throw new Bad(409, 'That name is taken. Pick another.'); for (const i in s.ip) if (!(s.ip[i] = s.ip[i].filter((t) => now - t < 864e5)).length) delete s.ip[i]; if ((s.ip[ip] || []).length >= 5) throw new Bad(429, 'Too many new names from here today. Try again tomorrow.'); (s.ip[ip] ??= []).push(now); s.u[n] = { c, h: sha(b.k), t: now, f: [], w: 0, x: 0, n: 0, s: 0 }; });
      return ok({ u: c });
    }
    const pre = (await load()).s, n = auth(pre, b);
    if (b.op === 'me') return ok({ u: pre.u[n].c, f: pre.u[n].f, liked: pre.p.filter((q) => q.l.includes(n)).map((q) => q.id) });
    if (b.op === 'post') {
      const x = okText(clean(b.text)); let k = null; wall(pre, n, now);
      if (b.pick && !b.re) {
        const i = +b.pick.i, st = +b.pick.s; if (![0, 1].includes(i) || !(st >= 0.01 && st <= 1000)) throw new Bad(400, "That bet can't be shared.");
        const m = await market(String(b.pick.m || '')).catch(() => { throw new Bad(502, "Couldn't check the odds. Try sharing again in a second."); });
        if (!m || !m.open || (!m.game && m.end && m.end < now) || (m.gt && now > m.gt + 6 * 36e5)) throw new Bad(400, 'That market is closed, so it was not shared.');
        const p = m.p[i]; if (p < 0.02 || p > 0.97) throw new Bad(400, 'This side is almost decided, so it was not shared.');
        k = { m: m.id, i, l: m.lab(i), e: m.e, a: +ask(p).toFixed(5), s: +st.toFixed(3), gt: m.gt, st: 0, f: null };
      }
      if (!x && !k) throw new Bad(400, 'Write something first.');
      const q = await mutate((s) => { auth(s, b); wall(s, n, now); let re = null; if (b.re) { re = s.p.find((z) => z.id === b.re && vis(z)); if (!re) throw new Bad(404, 'That post was removed.'); if (re.re) re = s.p.find((z) => z.id === re.re) || re; }
        if (k && s.p.some((z) => z.u === n && z.k && z.k.st === 0 && z.k.m === k.m && z.k.i === k.i)) throw new Bad(409, 'You already shared this pick.');
        const o = { id: now.toString(36) + randomBytes(3).toString('hex'), u: n, t: now, x, l: [], r: [], tl: [] }; if (k) o.k = k; if (re) o.re = re.id; s.p.unshift(o); return o; });
      return ok({ post: view(q) });
    }
    if (b.op === 'follow') { const t = String(b.t || '').toLowerCase(); return ok({ f: await mutate((s) => { auth(s, b); if (!Object.hasOwn(s.u, t) || t === n) throw new Bad(404, "Can't follow that person."); const F = s.u[n].f, i = F.indexOf(t); if (b.on ? i < 0 : i >= 0) { b.on ? F.push(t) : F.splice(i, 1); } if (F.length > 500) throw new Bad(400, 'You can follow up to 500 people.'); return F; }) }); }
    if (['like', 'tail', 'report', 'delete'].includes(b.op)) {
      const q = await mutate((s) => { auth(s, b); const q = s.p.find((z) => z.id === b.id && !z.d); if (!q) throw new Bad(404, 'That post was removed.');
        if (b.op === 'delete') { if (q.u !== n && !ADMINS.includes(n)) throw new Bad(403, 'You can only delete your own posts.'); q.d = 1; q.x = ''; if (!q.k) s.p = s.p.filter((z) => z !== q); return null; }      // a deleted pick still counts on the record
        const L = b.op === 'like' ? q.l : b.op === 'tail' ? q.tl : q.r, i = L.indexOf(n); if (b.op === 'like' && !b.on) { if (i >= 0) L.splice(i, 1); } else if (i < 0 && !(b.op === 'tail' && q.u === n)) L.push(n); return q; });
      return ok({ post: q && view(q) });
    }
    throw new Bad(400, 'Unknown action.');
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store'); if (e instanceof Bad) return res.status(e.code).json({ error: e.message });
    console.error(e); return res.status(500).json({ error: "That didn't save. Try again in a moment." });
  }
}
