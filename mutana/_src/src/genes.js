// A Solana address is 32 bytes = 256 bits = 64 genes of 4 bits.
const A58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function decode58(str) {
  const s = (str || '').trim();
  if (s.length < 32 || s.length > 44) return null;
  const bytes = [];
  for (const ch of s) {
    let v = A58.indexOf(ch);
    if (v < 0) return null;
    for (let i = 0; i < bytes.length; i++) { v += bytes[i] * 58; bytes[i] = v & 255; v >>= 8; }
    while (v) { bytes.push(v & 255); v >>= 8; }
  }
  for (const ch of s) { if (ch !== '1') break; bytes.push(0); }
  if (bytes.length !== 32) return null;
  return bytes.reverse();
}
export function genesFrom(addr) {
  const b = decode58(addr);
  if (!b) return null;
  const g = new Uint8Array(64);
  b.forEach((x, i) => { g[i * 2] = x >> 4; g[i * 2 + 1] = x & 15; });
  return g;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(g) { let h = 2166136261; for (const x of g) h = Math.imul(h ^ x, 16777619); return h >>> 0; }

// gene index map
export const G = {
  hue: 0, hue2: 1, tone: 2, limbHue: 3, len: 4, girth: 5, segs: 6, taper: 7, flat: 8,
  freq: 9, amp: 10, fins: 11, finLen: 12, finW: 13, sweep: 14, eyes: 15, eyeSize: 16, stalk: 17,
  jaws: 18, jawLen: 19, feelers: 20, feelLen: 21, tail: 22, tailSize: 23, spikes: 24, size: 25,
  pattern: 26, patFreq: 27, glow: 28,
  speed: 29, sense: 30, appetite: 31, litter: 32, life: 33, diet: 34,
};
export const BODY = 29, LIVING = 35;
export const FIRST = new Uint8Array(64); // the first cell: every gene at zero, one colour
FIRST[0] = 1; FIRST[2] = 7; FIRST[5] = 9; FIRST[25] = 4; FIRST[9] = 5;

const GENUS_A = ['Lu', 'Mar', 'Opa', 'Cal', 'Ner', 'Hal', 'Vel', 'Sid', 'Tri', 'Pel', 'Ano', 'Xen', 'Cor', 'Mir', 'Phy', 'Zoe'];
const GENUS_B = ['ro', 'li', 'na', 'bi', 'the', 'mo', 'ri', 'so', 'lu', 'ca', 'do', 'pha', 'ti', 've', 'ra', 'my'];
const GENUS_C = ['nia', 'caris', 'spira', 'ctena', 'pora', 'ella', 'nectes', 'poda', 'derma', 'ops', 'phora', 'zoon', 'theca', 'nema', 'branchia', 'rhina'];
const EPI_A = ['sol', 'abys', 'lumin', 'vag', 'gracil', 'fer', 'natan', 'pallid', 'mult', 'regal', 'umbr', 'velox', 'dulc', 'ard', 'nov', 'tac'];
const EPI_B = ['ana', 'alis', 'osa', 'ens', 'ica', 'ifera', 'ata', 'ula', 'ina', 'aris', 'ea', 'oides', 'ior', 'esca', 'illa', 'ax'];
export function nameOf(g) {
  const h = hash(g.subarray ? g.subarray(0, LIVING) : g);
  return GENUS_A[h & 15] + GENUS_B[(h >> 4) & 15] + GENUS_C[(h >> 8) & 15] + ' ' + EPI_A[(h >> 12) & 15] + EPI_B[(h >> 16) & 15];
}

export function body(g) {
  const v = (k) => g[G[k]] / 15;
  const finPairs = Math.floor(g[G.fins] * 0.62);           // 0..9
  const eyes = [0, 0, 1, 1, 1, 2, 1, 1, 2, 1, 1, 2, 3, 1, 2, 5][g[G.eyes]];
  const jaws = [0, 0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 2, 1, 2, 2, 3][g[G.jaws]];
  return {
    len: 1.0 + v('len') * 1.9, girth: 0.36 + v('girth') * 0.34, segs: 1 + Math.floor(g[G.segs] * 0.9),
    taper: 0.62 + v('taper') * 0.7, flat: 0.55 + (1 - v('flat')) * 0.42,
    freq: 1.6 + v('freq') * 2.4, amp: 0.05 + v('amp') * 0.13,
    finPairs, finLen: 0.35 + v('finLen') * 0.75, finW: 0.12 + v('finW') * 0.2, sweep: 0.1 + v('sweep') * 0.8,
    eyes, eyeSize: 0.085 + v('eyeSize') * 0.085, stalk: Math.max(0, v('stalk') - 0.3) * 0.75,
    jaws, jawLen: 0.35 + v('jawLen') * 0.6,
    feelers: [0, 0, 0, 1, 0, 1, 1, 0, 2, 1, 0, 1, 2, 1, 3, 2][g[G.feelers]], feelLen: 0.5 + v('feelLen') * 1.3,
    tail: [0, 0, 1, 1, 1, 2, 2, 3, 3, 1, 2, 1, 3, 2, 3, 2][g[G.tail]], tailSize: 0.4 + v('tailSize') * 0.7,
    spikes: Math.max(0, g[G.spikes] - 8), size: 0.72 + v('size') * 0.6,
    pattern: g[G.pattern] % 4, patFreq: 2 + g[G.patFreq] * 0.7, glow: v('glow'),
  };
}
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
export function traits(g) {
  const b = body(g), t = [];
  if (b.eyes) t.push(['Eyes', b.eyes === 1 ? 'Two' : `${NUM[b.eyes * 2]}${b.stalk > 0.1 ? ', on stalks' : ''}`]);
  else t.push(['Eyes', 'None. It feels light']);
  t.push(['Fins', b.finPairs ? `${NUM[b.finPairs]} ${b.finPairs === 1 ? 'pair' : 'pairs'}` : 'None. It wriggles']);
  t.push(['Jaws', b.jaws ? `${NUM[b.jaws]} ${b.jaws === 1 ? 'pair' : 'pairs'}` : 'None. It filters']);
  t.push(['Tail', ['Rounded', 'Fan', 'Forked', 'Long whip'][b.tail]]);
  t.push(['Eats', g[G.diet] >= 12 && b.jaws ? 'Other creatures' : 'Plankton']);
  t.push(['Pace', ['Drifter', 'Slow', 'Steady', 'Quick'][g[G.speed] >> 2]]);
  return t;
}
export function cross(a, b) {
  const r = rng(hash(a) ^ Math.imul(hash(b), 31)), c = new Uint8Array(64), from = [];
  let side = r() < 0.5;
  for (let i = 0; i < 64; i++) { if (r() < 0.34) side = !side; c[i] = side ? a[i] : b[i]; from.push(side ? 0 : 1); }
  for (let k = 0; k < 2; k++) { const i = Math.floor(r() * LIVING); c[i] = Math.floor(r() * 16); from[i] = 2; }
  return { genes: c, from };
}
