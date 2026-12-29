/* $POLLY contract address. Empty = not launched. Set by polly-ca.sh. */
export const CA = 'A3bGZKqJnBMrQ4wtbkP3KbhC6Hd52mak5oC3vFH97qNb';
/* NFT sale switch. false = mint box is greyed out and nothing can be bought. */
export const SALE_OPEN = false;
/* Real buyers only, newest first: { who: '@name', id: 1530, when: 'Dec 29' } */
export const OWNERS = [];
/* Every coin below is an example. With a CA set, the example $POLLY entry is hidden. */
export const COINS = [
  { name: 'Polly', ticker: 'POLLY', shape: 'mascot', color: '#8af2dc', style: 'glass', mc: 412000, ch: 18.4, vol: 96000, holders: 2140, age: '3d', store: 'Bitcoin', dev: 'polly.sol', desc: 'The platform coin. Fees buy it back.' },
  { name: 'Chromecat', ticker: 'CHROME', shape: 'cat', color: '#c9d3db', style: 'chrome', mc: 268000, ch: 42.1, vol: 71000, holders: 1288, age: '9h', store: 'Bitcoin', dev: '7Kp…a1Q', desc: 'A chrome cat with 4,000 faces.' },
  { name: 'Frogtron', ticker: 'FROGT', shape: 'frog', color: '#4fdc7a', style: 'glass', mc: 183000, ch: 12.7, vol: 52000, holders: 960, age: '1d', store: 'Arweave', dev: 'Fr0…g9x', desc: 'Glass frog. Very ribbit.' },
  { name: 'Boo', ticker: 'BOO3D', shape: 'ghost', color: '#eef2ff', style: 'glass', mc: 121000, ch: -6.2, vol: 30000, holders: 702, age: '2d', store: 'Arweave', dev: 'Bo0…2mm', desc: 'A ghost you can actually hold.' },
  { name: 'Shroom', ticker: 'SHROOM', shape: 'mush', color: '#ff4d5e', style: 'clay', mc: 96000, ch: 27.9, vol: 26000, holders: 611, age: '6h', store: 'Bitcoin', dev: 'Sh7…uP2', desc: 'Red cap, white spots, on chain forever.' },
  { name: 'Quack', ticker: 'QUACK', shape: 'duck', color: '#ffd23f', style: 'clay', mc: 88000, ch: 9.3, vol: 21000, holders: 540, age: '14h', store: 'Arweave', dev: 'Qk4…7ee', desc: 'Bath toy energy.' },
  { name: 'Moonshot', ticker: 'SHOT', shape: 'rocket', color: '#dfe6ee', style: 'chrome', mc: 74000, ch: 61.5, vol: 33000, holders: 488, age: '3h', store: 'Bitcoin', dev: 'Mn5…r0c', desc: 'Polished rocket. Only one way.' },
  { name: 'Shard', ticker: 'SHARD', shape: 'crystal', color: '#a78bff', style: 'glass', mc: 66000, ch: -3.1, vol: 14000, holders: 403, age: '1d', store: 'Bitcoin', dev: 'Sd2…kk9', desc: 'Violet crystal cluster.' },
  { name: 'Blobby', ticker: 'BLOB', shape: 'blob', color: '#ff7ab8', style: 'glass', mc: 58000, ch: 15.6, vol: 12500, holders: 377, age: '20h', store: 'Arweave', dev: 'Bl8…x3a', desc: 'Wobbly pink blob.' },
  { name: 'Knotty', ticker: 'KNOT', shape: 'knot', color: '#ff9a3c', style: 'chrome', mc: 47000, ch: 4.8, vol: 9800, holders: 299, age: '2d', store: 'Arweave', dev: 'Kn1…p0p', desc: 'Tied up and pumping.' },
  { name: 'Facet', ticker: 'FACET', shape: 'gem', color: '#3fe0c0', style: 'glass', mc: 41000, ch: 22.3, vol: 11200, holders: 261, age: '11h', store: 'Bitcoin', dev: 'Fc9…a7b', desc: 'Cut gem, every face counted.' },
  { name: 'Glaze', ticker: 'GLAZE', shape: 'donut', color: '#ff6fae', style: 'clay', mc: 36000, ch: -8.4, vol: 7600, holders: 233, age: '1d', store: 'Arweave', dev: 'Gz6…d0n', desc: 'Pink icing, 26 sprinkles.' },
  { name: 'Vertex', ticker: 'VTX', shape: 'crystal', color: '#3fe0c0', style: 'chrome', mc: 31000, ch: 33.2, vol: 8800, holders: 214, age: '5h', store: 'Bitcoin', dev: 'Vx3…zz1', desc: 'Pure geometry coin.' },
  { name: 'Neko', ticker: 'NEKO', shape: 'cat', color: '#ffb3cf', style: 'glass', mc: 28500, ch: 7.1, vol: 6100, holders: 198, age: '8h', store: 'Arweave', dev: 'Nk2…m8a', desc: 'Pink glass cat.' },
  { name: 'Toad', ticker: 'TOAD', shape: 'frog', color: '#8ecf3a', style: 'clay', mc: 24000, ch: -2.6, vol: 4300, holders: 171, age: '1d', store: 'Arweave', dev: 'Td0…b4b', desc: 'Clay toad, matte finish.' },
  { name: 'Specter', ticker: 'SPEC', shape: 'ghost', color: '#cfd6de', style: 'chrome', mc: 19500, ch: 11.9, vol: 3900, holders: 142, age: '4h', store: 'Bitcoin', dev: 'Sp7…h1t', desc: 'Liquid-metal ghost.' },
  { name: 'Orbit', ticker: 'ORBIT', shape: 'knot', color: '#5aa9ff', style: 'glass', mc: 16800, ch: 19.4, vol: 3600, holders: 120, age: '2h', store: 'Arweave', dev: 'Ob4…s5s', desc: 'Never stops spinning.' },
  { name: 'Gloop', ticker: 'GLOOP', shape: 'blob', color: '#b6f23a', style: 'clay', mc: 13200, ch: 3.3, vol: 2100, holders: 96, age: '7h', store: 'Arweave', dev: 'Gl1…q2q', desc: 'Lime slime.' },
  { name: 'Spore', ticker: 'SPORE', shape: 'mush', color: '#b07bff', style: 'glass', mc: 10900, ch: 48.7, vol: 2900, holders: 88, age: '50m', store: 'Bitcoin', dev: 'Sr9…v6v', desc: 'Glow-in-the-dark shroom.' },
  { name: 'Ducky', ticker: 'DUCKY', shape: 'duck', color: '#e8eef3', style: 'chrome', mc: 8700, ch: -11.2, vol: 1400, holders: 64, age: '1d', store: 'Arweave', dev: 'Dk5…c3c', desc: 'Chrome rubber duck.' },
  { name: 'Obsidian', ticker: 'OBSD', shape: 'gem', color: '#3a3f47', style: 'chrome', mc: 6400, ch: 5.5, vol: 900, holders: 51, age: '3h', store: 'Bitcoin', dev: 'Ob2…n7n', desc: 'Black glass, sharp edges.' },
  { name: 'Liftoff', ticker: 'LIFT', shape: 'rocket', color: '#ff7a3d', style: 'clay', mc: 5100, ch: 24.0, vol: 1100, holders: 43, age: '25m', store: 'Arweave', dev: 'Lf8…y9y', desc: 'Orange clay rocket.' },
  { name: 'Halo', ticker: 'HALO', shape: 'donut', color: '#9fd8ff', style: 'glass', mc: 3900, ch: 1.2, vol: 600, holders: 31, age: '12m', store: 'Arweave', dev: 'Hl3…t4t', desc: 'Glass donut.' },
  { name: 'Wobble', ticker: 'WOB', shape: 'blob', color: '#ffd23f', style: 'chrome', mc: 2600, ch: 8.8, vol: 400, holders: 22, age: '4m', store: 'Bitcoin', dev: 'Wb6…o1o', desc: 'Gold-ish wobble.' }
];

export const GRAD_MC = 69000;
/* the home flight, as a zip of frames: 16:9 for wide screens, 9:16 for phones */
export const FILM = { wide: { n: 385, focus: .62, url: 'https://d2ol7oe51mr4n9.cloudfront.net/user_3K5xdyyILiZysqAFASaQNChCHCw/7d403d63-d76a-45f4-b0ad-4587cb8dcf0b.zip' }, tall: { n: 385, focus: .5, url: 'https://d2ol7oe51mr4n9.cloudfront.net/user_3K5xdyyILiZysqAFASaQNChCHCw/418db9c8-cb18-40d6-879a-7de4353864a1.zip' } };
/* the realistic parrot, used for the $POLLY coin itself */
export const POLLY_GLB = 'https://d2ol7oe51mr4n9.cloudfront.net/user_3K5xdyyILiZysqAFASaQNChCHCw/37859fda-6f8e-42e2-ba44-e3fc1d3b3387.glb';
export const MASCOT_GLB = 'https://d8j0ntlcm91z4.cloudfront.net/user_3K5xdyyILiZysqAFASaQNChCHCw/hf_20261218_080556_aa6a2edf-ff83-4e58-84dc-4dbead5ca688.glb';

export const usd = v => v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(v >= 1e5 ? 0 : 1) + 'K' : '$' + Math.round(v);
export const pct = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
export const find = t => COINS.find(c => c.ticker.toLowerCase() === String(t || '').toLowerCase());
export const fakeId = (s, n = 64) => { let h = 2166136261, out = ''; for (let i = 0; out.length < n; i++) { h ^= (s.charCodeAt(i % s.length) + i); h = Math.imul(h, 16777619) >>> 0; out += (h >>> 0).toString(16).padStart(8, '0'); } return out.slice(0, n); };
