import { PACK, INDEX } from './pack.js';
const P = Math.PI;
export const MODELS = { rex: { yaw: P, rough: 0.35, lift: 0.02 }, goose: { yaw: P, lift: 0.02 }, monster: { rough: 0.4, lift: 0 }, hamster: { yaw: P, rough: 0.35, lift: 0.03 }, frog: { yaw: P, rough: 0.35, lift: 0.03 }, penguin: { yaw: P, rough: 0.35, lift: 0.03 }, knight: { rough: 0.5, lift: 0.5 }, demon: { rough: 0.7, lift: 0.7 }, wing: { flat: true, lift: 0.45 } };
const mem = {};
async function range(a, n) { const r = await fetch(PACK, { headers: { Range: `bytes=${a}-${a + n - 1}` } }); if (!r.ok) throw 0; const b = await r.arrayBuffer(); return r.status === 206 ? b : b.slice(a, a + n); }
export function bytes(name) { const e = PACK && INDEX[name]; if (!e) return Promise.resolve(null); return mem[name] ||= range(e[0], e[1]).catch(() => { delete mem[name]; return null; }); }
const urls = {};
export const blobUrl = (name, type) => urls[name] ||= bytes(name).then(b => b ? URL.createObjectURL(new Blob([b], { type })) : (delete urls[name], null));
/* covers sit next to each other at the front of the pack: one request for all of them */
export async function covers(names) { const es = names.map(n => INDEX[n + '.webp']).filter(Boolean); if (!PACK || !es.length) return; const a = Math.min(...es.map(e => e[0])), z = Math.max(...es.map(e => e[0] + e[1])); const all = range(a, z - a); names.forEach(n => { const e = INDEX[n + '.webp']; if (e) mem[n + '.webp'] = all.then(b => b.slice(e[0] - a, e[0] - a + e[1])).catch(() => null); }); }
