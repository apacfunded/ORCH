/* Polly Genesis: 3,500 deterministic 3D NFTs, each redeemable for $POLLY.
   Shared by the site (mint page) and the bulk exporter, so the files match what the site shows.
   Self-contained on purpose: no imports, so it never loads a second copy of the 3D engine. */
export const SUPPLY = 3500;
export const RAR = [
  { n: 'Common', p: 0.65, amt: 80000, styles: ['clay'] },
  { n: 'Uncommon', p: 0.25, amt: 160000, styles: ['glass'] },
  { n: 'Rare', p: 0.09, amt: 320000, styles: ['chrome'] },
  { n: 'Legend', p: 0.01, amt: 1600000, styles: ['gold'] }
];
export const COLORS = [['Mint', '#3fe0c0'], ['Ice', '#9fd8ff'], ['Bubblegum', '#ff7ab8'], ['Sun', '#ffd23f'], ['Violet', '#a78bff'], ['Lime', '#b6f23a'], ['Ember', '#ff7a3d'], ['Pearl', '#e8eef3']];
export const BODIES = [['Polly', 'mascot'], ['Blob', 'blob'], ['Cat', 'cat'], ['Frog', 'frog'], ['Ghost', 'ghost'], ['Duck', 'duck'], ['Shroom', 'mush']];
/* [name, weight]; None is the most common */
export const HATS = [['None', 26], ['Cap', 10], ['Beanie', 10], ['Party Hat', 9], ['Top Hat', 8], ['Horns', 8], ['Antenna', 8], ['Bow', 8], ['Sprout', 8], ['Propeller', 7], ['Crown', 5]];
export const BGS = [['Graphite', '#161b1c', '#0b0e0f'], ['Deep Mint', '#11433b', '#082522'], ['Night', '#141a3d', '#080b20'], ['Dusk', '#3d1d45', '#1c0c22'], ['Sand', '#efe6d4', '#d9cbb0'], ['Sky', '#d6ecf8', '#a9cfe6'], ['Rose', '#f8dbe6', '#e7b3c7'], ['Butter', '#f8ecb4', '#e6cf72']];
export const GOLD_BG = ['Gold Room', '#3a2d12', '#140f05'];

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = hash(seed); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

let table = null;
function make() {
  const R = rng('polly-genesis-v2');
  const pick = a => a[Math.floor(R() * a.length)];
  const tot = HATS.reduce((s, h) => s + h[1], 0);
  const hat = () => { let x = R() * tot; for (const h of HATS) { if ((x -= h[1]) < 0) return h[0]; } return 'None'; };
  /* exact rarity counts (2,275 / 875 / 315 / 35), then shuffled */
  const deck = [];
  RAR.forEach(r => { for (let i = 0; i < Math.round(r.p * SUPPLY); i++) deck.push(r); });
  while (deck.length < SUPPLY) deck.push(RAR[0]); deck.length = SUPPLY;
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const seen = new Set(); table = [];
  deck.forEach((r, i) => {
    const gold = r.n === 'Legend';
    let t, dna, tries = 0;
    do {
      t = { color: gold ? ['Gold', '#f3c35a'] : pick(COLORS), body: pick(BODIES), hat: hat(), bg: gold ? GOLD_BG : pick(BGS) };
      dna = [r.n, t.body[0], t.color[0], t.hat, t.bg[0]].join('|');
    } while (seen.has(dna) && ++tries < 60);
    seen.add(dna);
    const id = i + 1, style = r.styles[0];
    table.push({
      id, rar: r.n, amt: r.amt, color: t.color[0], body: t.body[0], hat: t.hat, bg: t.bg[0], bgHex: [t.bg[1], t.bg[2]],
      finish: gold ? 'Gold' : style[0].toUpperCase() + style.slice(1), dna,
      spec: { shape: t.body[1], color: t.color[1], style, ticker: 'POLLY', seed: id, hat: t.hat === 'None' ? '' : t.hat },
      level: gold ? 3 : 2
    });
  });
}
export function nft(id) { if (!table) make(); return table[id - 1]; }
export function all() { if (!table) make(); return table; }
