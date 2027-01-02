// The two street hunters who are still dressed: the Line (six people in their good coats) and Lull, the night nurse.
import { THREE, G, P, L, M, boxGeo, clamp, damp, lerp, smooth, roadOff } from './core.js';
import { Tpl, skin } from './beast.js';
import { hunt, spot, walk, stop, face, distP, inView, mayHunt, patrol } from './ai.js';
import { plain, zone, finishZones, strand, lock, humanHead, own, ahead, sitDown, pose } from './rig.js';
const v = new THREE.Vector3(), w = new THREE.Vector3(), PI = Math.PI;
const playing = () => G.state === 'play', hot = s => s === 'notice' || s === 'chase';
const taper = (r0, r1, k = .015) => t => r0 + (r1 - r0) * t + k * Math.exp(-((t - .5) ** 2) * 120);
const sfxNear = (n, b, o, r = 45) => { if (b.dist === undefined || b.dist < r) G.sfx(n, b.pos, o); };
const xz = s => ({ x: s.x ?? s.pos?.x ?? s[0], z: s.z ?? s.pos?.z ?? s[2] ?? s[1], yaw: s.yaw ?? s.ry });
const lathe = (pts, sx = 1, sz = 1, n = 20) => { if (pts[0][1] > pts[pts.length - 1][1]) pts.reverse(); const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n); g.scale(sx, 1, sz); return g; };
export const CLOTH = { kind: 'cloth', a: 0xa39d92, b: 0x8a8378, freq: 14, rough: .75, wet: .12, fold: .22, crease: 0, stain: .05 }, PALE = { a: 0xd6d0c6, b: 0x857a72, freq: 22, wrinkle: .5, fold: .12, crease: .6, pore: .6, rough: .5, vein: .28, livor: .5, stain: .35, wet: .3, iris: 0x59636a, pupil: .2, glow: 0xfff4e0, glowI: 1 };
export const HAIR = () => skin({ kind: 'hair', a: 0x6b6259, b: 0x1a1614, freq: 24, rough: .34, env: 1.3, wet: 1 });

// ---------- 9 line ----------
// Six people who went down in their best coats. One body plan, six outfits: a variant only swaps geometry, so the rig stays the same.
let lineMats = null; const LOOKS = [
  { coat: 0x24252a, leg: 0x1c1c1f, hat: 'fedora', hatC: 0x2a2724, w: .215, hem: .5, flare: 1, trou: 1, eye: 1, mouth: 'smile', nose: 1.15, jaw: .1, scarf: 0x5a3430, bag: 0 },
  { coat: 0x8f8472, leg: 0xb59d90, hat: 'scarf', hatC: 0x7d8c8a, w: .18, hem: .58, flare: 1.15, trou: 0, eye: 1, mouth: 'thin', nose: .85, jaw: 0, bag: 1, belt: 1 },
  { coat: 0x544c42, leg: 0x3a3733, hat: 'cap', hatC: 0x77705f, w: .22, hem: .74, flare: .9, trou: 1, eye: 0, mouth: 'smile', nose: 1.3, jaw: .14, bag: 0 },
  { coat: 0x4c5b59, leg: 0xb59d90, hat: 'pillbox', hatC: 0x4c5b59, w: .175, hem: .6, flare: 1.3, trou: 0, eye: 1, mouth: 'open', nose: .8, jaw: -.03, hair: 0x2c1c12, belt: 1, bag: 1 },
  { coat: 0x74756a, leg: 0x8d7a70, hat: 'scarf', hatC: 0xa08a86, w: .215, hem: .48, flare: 1.35, trou: 0, eye: 0, mouth: 'none', nose: 1.1, jaw: .12, fat: .05, bag: 2 },
  { coat: 0x2c3442, leg: 0x24262c, hat: 'bowler', hatC: 0x18181a, w: .205, hem: .46, flare: 1, trou: 1, eye: 1, mouth: 'thin', nose: 1.2, jaw: .04, bag: 3, glasses: 1, scarf: 0xb9b4a8 }];
function person(i) {
  const L = LOOKS[i], T = new Tpl(99 + i), R = .112, W = L.w, F = L.fat || 0, hem = L.hem; T.H = 1.85;
  const hip = T.bone(-1, [0, .95, 0], { sway: .008, swayF: .12 }), chest = T.bone(hip, [0, 1.38, 0], { rx: .04, sway: .01, swayF: .2 }); zone(T, 0);
  const S = [['e', 0, 1.36, 0, .168 + F, .25, .118 + F, .08], ['c', -W + .03, 1.535, -.005, W - .03, 1.535, -.005, .055, .055, .09], ['e', 0, 1.08, .01, .158 + F * 1.4, .2, .122 + F * 1.5, .1], ['c', 0, 1.02, 0, 0, hem - .05, .01, .15 + F, .19 * L.flare + F * .6, .1], ['c', 0, 1.56, .0, 0, 1.62, .012, .085, .066, .04],
    // collar, lapels, buttoned front edge, pocket flaps
    ...[-1, 1].flatMap(s => [['c', s * .02, 1.605, -.075, s * .092, 1.6, .03, .02, .022, .02], ['c', s * .088, 1.6, .035, s * .034, 1.36, .118 + F, .024, .014, .018], ['c', s * .1, 1.0, .125 + F * 1.3, s * .165, .985, .085 + F * 1.3, .014, .014, .012]]), ['_c', .03, 1.34, .145 + F * 1.2, .035, hem, .24 * L.flare + F * .5, .009, .009, .012], ['-e', 0, hem - .42, 0, .8, .44, .8, .015]];
  if (L.belt) S.push(['_c', -.2, 1.16, .0, .2, 1.16, .0, .0, .0, .03]);
  T.blob([hip, chest], S, { res: 38, tint: L.coat, noise: (x, y, z) => { const an = Math.atan2(x, z), d = clamp((1.2 - y) * 1.5), q = clamp(1 - Math.abs(y - 1.17) / .12); return d * (.011 * Math.sin(an * 8 + y * 2 + i) + .006 * Math.sin(an * 17 - y * 3)) + .004 * Math.sin(y * 46 + Math.sin(an * 3 + i) * 2.4) * (1 - d * .7) + (L.belt ? .022 * q * q : 0); } });
  for (let k = 0; k < 4; k++) T.geo(chest, new THREE.SphereGeometry(.011, 7, 5), M(.005, 1.31 - k * .11, .128 + F * 1.3 + k * .013 + (k > 2 ? .006 : 0), 1, 1, .5), 0x15120f);
  if (L.belt) T.geo(chest, lathe([[.158, 1.14], [.166, 1.145], [.166, 1.175], [.158, 1.18]], 1, .84, 26), M(0, 0, .008), L.coat);
  if (L.scarf) { T.tube(chest, [[-.07, 1.63, -.02], [-.055, 1.625, .065], [.03, 1.6, .088], [.08, 1.63, .02], [.0, 1.645, -.07], [-.07, 1.63, -.02]], .027, .027, { tint: L.scarf, sides: 7, seg: 16 }); T.tube(chest, [[.01, 1.6, .09], [.03, 1.5, .125], [.035, 1.37, .135]], .03, .026, { tint: L.scarf, sides: 6, seg: 6 }); }
  // sleeves, trousers or stockings, shoes
  const B = { hip, chest, arms: [], legs: [], sy: 1.54 };
  for (const s of [-1, 1]) { zone(T, 0); let v0 = T.P.length / 3; const c = T.chain(chest, [s * (W - .025), 1.525, -.005], 6, .63, t => .057 - .016 * t + .006 * Math.sin(t * 30 + s), { mode: 'arm', hand: [s * (W + .05), .93, .05], pole: [s * .6, 0, -1], swing: .1, reach: true, muscle: .25, sides: 9, tint: L.coat }); plain(T, v0); const id = c.ids[5], [x, y] = T.binds[id]; T.tube(id, [[x, y - .05, 0], [x, y + .012, 0]], .047, .046, { tint: L.coat, sides: 9 }); B.arms.push(c);
    zone(T, 1); T.blob(id, [['e', x, y + .045, 0, .036, .05, .02, .02], ['c', x - .02, y, 0, x + .02, y, 0, .018, .018, .02]], { res: 10 }); T.hand(c, { len: .15, n: 4, r: .0105, spread: .26, curl: .9 }); T.tube(id, [[x + s * .03, y + .02, .01], [x + s * .056, y + .065, .022], [x + s * .052, y + .1, .03]], .012, .009, { sides: 5 });
    zone(T, 0); v0 = T.P.length / 3; const l = T.chain(hip, [s * .085, .93, 0], 7, .9, t => L.trou ? .084 - .028 * t : .07 - .036 * t, { mode: 'leg', rest: [s * .1, .065, 0], pole: [0, 0, 1], stride: .3, stepT: .26, lift: .05, muscle: L.trou ? .15 : .8, group: s > 0 ? 1 : 0, sides: 9, tint: L.leg }); plain(T, v0); B.legs.push(l);
    zone(T, 0); const q = l.ids[6], [lx, ly] = T.binds[q]; T.blob(q, [['e', lx, ly + .01, -.055, .042, .038, .1, .03], ['e', lx, ly - .01, .02, .038, .05, .045, .03], ['e', lx, ly + .022, -.13, .037, .024, .05, .03]], { res: 11, tint: 0x0d0c0c }); }
  // the face: an ordinary one, worn smooth, as if sixty years of waiting had rubbed at it
  zone(T, 1); const at = [0, 1.79, .035], two = f => [f(1), f(-1)], X2 = [...two(s => ['_e', s * .34, .12, .84, .25, .17, .2, .12]), ['e', 0, -.02, .84, .085, .22, .12 * L.nose, .1], ['e', 0, -.16, .9, .12, .09, .13 * L.nose, .07], ['e', 0, -.95, .42, .25 + L.jaw, .2, .22, .16], ...two(s => ['e', s * (.33 + L.jaw), -.58, .14, .13, .2, .24, .2]), ...two(s => ['e', s * .8, .05, -.06, .13, .25, .16, .06])];
  if (L.eye) X2.push(...two(s => ['-e', s * .32, .12, .8, .15, .075, .16, .05]), ...two(s => ['e', s * .33, .2, .72, .17, .05, .12, .05])); else X2.push(...two(s => ['e', s * .32, .1, .68, .16, .12, .12, .08]), ...two(s => ['_c', s * .2, .06, .83, s * .46, .05, .74, .018, .018, .03])); // open, or healed shut
  const lips = (w, up, z = .83) => X2.push(...two(s => ['c', 0, -.47, z, s * w, -.5 + up, z - w * w * 1.3, .07, .045, .08]), ...two(s => ['c', 0, -.66, z - .02, s * w * .85, -.62 + up, z - .03 - w * w * 1.2, .1, .055, .09])), slot = (w, up, r, t = '_c') => X2.push(...two(s => [t, 0, -.565, .93, s * w, -.56 + up, .93 - w * w * 1.3, r, r * .6, .03]));
  if (L.mouth === 'smile') { lips(.38, .14); slot(.36, .14, .07, '-c'); } else if (L.mouth === 'thin') { lips(.25, .02); slot(.26, .02, .03); } else if (L.mouth === 'open') { lips(.2, 0); X2.push(['-e', 0, -.57, .88, .14, .1, .26, .03]); }
  const hd = humanHead(T, chest, at, R, X2, { res: 38, bone: { look: 1, maxYaw: 2.9, maxPitch: .5, lookK: 2.2 } });
  if (L.eye) for (const s of [-1, 1]) T.eye(hd, [s * .32 * R, at[1] + .12 * R, at[2] + .64 * R], R * .145, { jitter: .15 }); else { T.bone(hd, at); T.bone(hd, at); } if (L.mouth === 'smile') for (let k = -4; k <= 4; k++) { const u = k / 4; T.geo(hd, boxGeo, M(u * .29 * R, at[1] + (-.535 + Math.abs(u) * .12) * R, at[2] + (.8 - u * u * .13) * R, .068 * R, .08 * R, .05 * R, 0, u * .6), 0xb5a98c); }
  zone(T, 0); const P = (x, y, z) => [x * R, at[1] + y * R, at[2] + z * R], H = (g, y, z, rx = 0, tint = L.hatC) => T.geo(hd, g, M(0, at[1] + y * R, at[2] + z * R, R, R, R, rx), tint, 0);
  if (L.hat === 'fedora') { H(lathe([[.0, .78], [.55, .82], [.8, .74], [.9, .3], [.93, 0], [1.5, -.03], [1.58, .04], [1.5, .03], [.93, .05]], .95, 1.1, 26), .5, -.08, -.1); H(lathe([[.95, .03], [.965, .05], [.94, .24], [.9, .25]], .95, 1.1, 26), .5, -.08, -.1, 0x0c0b0b); }
  if (L.hat === 'bowler') { H(lathe([[0, .86], [.4, .82], [.72, .62], [.88, .3], [.92, 0], [1.28, .02], [1.4, .14], [1.36, .15], [1.25, .07], [.9, .05]], .96, 1.12, 26), .52, -.06, -.04); H(lathe([[.93, .03], [.95, .05], [.93, .2], [.89, .2]], .96, 1.12, 26), .52, -.06, -.04, 0x2a2a2c); }
  if (L.hat === 'pillbox') H(lathe([[0, .5], [.6, .5], [.74, .46], [.78, .4], [.8, 0], [.7, -.05]], .95, 1, 24), .78, -.3, -.2);
  if (L.hat === 'cap') T.blob(hd, [['e', ...P(0, .78, -.1), 1.06 * R, .34 * R, 1.16 * R, .05 * R], ['e', ...P(0, .56, -.1), .93 * R, .2 * R, 1.0 * R, .08 * R], ['e', ...P(0, .56, .95), .62 * R, .05 * R, .36 * R, .06 * R], ['s', ...P(0, 1.12, -.1), .08 * R, .03 * R]], { res: 26, tint: L.hatC });
  if (L.hat === 'scarf') T.blob(hd, [['e', ...P(0, .2, -.12), .95 * R, 1.0 * R, 1.06 * R, .05 * R], ['e', ...P(0, -.5, -.06), .74 * R, .7 * R, .72 * R, .2 * R], ['c', ...P(0, -.1, -.75), ...P(0, -1.25, -.75), .5 * R, .3 * R, .2 * R], ['_e', ...P(0, -.16, 1.0), .7 * R, .86 * R, .82 * R, .05 * R], ['s', ...P(0, -1.18, .42), .13 * R, .05 * R], ['c', ...P(.04, -1.2, .45), ...P(.3, -1.75, .55), .07 * R, .12 * R, .05 * R], ['c', ...P(-.04, -1.2, .45), ...P(-.22, -1.68, .6), .07 * R, .12 * R, .05 * R]], { res: 30, tint: L.hatC, noise: (x, y, z) => .0035 * Math.sin((y - at[1]) * 90 + Math.abs(x) * 130) });
  if (L.hair) { const N = []; for (let k = 0; k < 16; k++) { const a = k / 15 * 5 + .64, y = -.1 - (k & 1) * .42; N.push(['s', ...P(Math.sin(a) * .8, y, Math.cos(a) * .82 - .12), .24 * R, .06 * R]); } N.push(['e', ...P(0, .3, -.16), .88 * R, .82 * R, .96 * R, .1 * R], ['_e', ...P(0, -.1, 1.02), .68 * R, .8 * R, .72 * R, .08 * R]); T.blob(hd, N, { res: 32, tint: L.hair, noise: (x, y) => .002 * Math.sin((y - at[1]) * 260 + x * 60) }); }
  else if (!/scarf/.test(L.hat)) for (let k = 0; k < 46; k++) { const a = .95 + k / 45 * 4.38, x = Math.sin(a), z = Math.cos(a); strand(T, [P(x * .8, .55, z * .86 - .1), P(x * .87, .2, z * .95 - .12), P(x * .74, -.22 - .12 * T.r(), z * .84 - .12)], .0045, k % 3 ? 0x3a352f : 0x6b665f, () => hd, { r1: .001 }); } // short back and sides
  if (L.glasses) for (const s of [-1, 1]) { T.geo(hd, new THREE.TorusGeometry(.22, .022, 5, 18), M(s * .31 * R, at[1] + .1 * R, at[2] + .95 * R, R, R, R, 0, s * .15), 0x1a1612); T.geo(hd, boxGeo, M(s * .68 * R, at[1] + .13 * R, at[2] + .45 * R, .03 * R, .03 * R, 1.0 * R, 0, s * .28), 0x1a1612); }
  const hb = B.arms[0].ids[5], [hx, hy] = T.binds[hb], box = (y, sx, sy, sz, c, z = 0) => T.geo(hb, boxGeo, M(hx, hy + y, z, sx, sy, sz), c);
  if (L.bag === 1) { T.tube(hb, [[hx, hy + .25, -.08], [hx, hy + .11, -.05], [hx, hy + .08, 0], [hx, hy + .11, .05], [hx, hy + .25, .08]], .006, .006, { sides: 5, tint: 0x2a1c14, seg: 10 }); box(.32, .07, .15, .22, 0x3a2418); box(.25, .075, .02, .225, 0x6b5a30); } if (L.bag === 3) { box(.27, .085, .28, .38, 0x2c1d14); box(.17, .09, .012, .39, 0x15100c); for (const z of [-.1, .1]) box(.15, .095, .03, .03, 0x8a7a48, z); T.tube(hb, [[hx, hy + .13, -.06], [hx, hy + .085, -.04], [hx, hy + .085, .04], [hx, hy + .13, .06]], .008, .008, { sides: 5, tint: 0x15100c }); }
  if (L.bag === 2) T.blob(hb, [['e', hx, hy + .34, 0, .09, .17, .17, .05], ['c', hx, hy + .1, -.06, hx, hy + .26, -.1, .01, .03, .05], ['c', hx, hy + .1, .06, hx, hy + .26, .1, .01, .03, .05]], { res: 18, tint: 0x5a4a38, noise: (x, y, z) => .006 * Math.sin(z * 70) * Math.sin(y * 70) });
  T.x = B; lineMats ||= [skin(CLOTH), skin(PALE)]; return finishZones(T, lineMats);
}
const wardrobe = []; const outfit = i => wardrobe[i] || (wardrobe[i] = person(i));
const Q = { go: 0, lit: 0, stamp: 0, home: 0, hit: -9 };   // the queue thinks as one
const line = {
  id: 'line', name: 'The Line', blurb: 'Six people wait for a bus that is never coming. Walk past. Do not shine your light on them.', kind: 'hunter', count: 6, wake: 0, voice: 'screech', stay: true, seeAt: 26,
  tpl() { const t = outfit(0); let i = 1; const next = () => { if (i < 6) { outfit(i++); setTimeout(next, 60); } }; setTimeout(next, 400); return t; },   // the other five are cut in idle moments
  // put on this one's clothes
  dress(b) { const t = outfit((b.index || 0) % 6); b.tpl = t; b.rig = null; b.mesh.geometry = t.geom; b.mesh.material = t.mat; },
  // puppet: b.mem.rest 0..1 sits it down in the road
  init(b) { this.dress(b); const i = b.index || 0; b.scale = [1.02, .95, 1, .97, .93, 1.03][i % 6]; b.t = i * 7.3; },
  bench(b) { const q = new URLSearchParams(location.search); b.index = +(q.get('i') || 0); this.init(b); b.mem.rest = +(q.get('rest') || 0); },
  spawn(b) { const m = b.mem, p = G.player.pos, i = b.index;
    if (!i || !Q.site) { let best = null, bs = 1e9; for (const s of G.busStops) { const q = xz(s), d = Math.hypot(q.x - p.x, q.z - p.z), sc = Math.abs(d - 70) + Math.abs(q.x) * .3; if (d > 35 && sc < bs) { bs = sc; best = q; } }
      if (!best) best = { x: 9.9, z: clamp((Math.round(p.z / P) - 1) * P - 22, -L + 20, L - 20) };   // no stops: a kerb up the road
      const ax = Math.abs(roadOff(best.x)) < Math.abs(roadOff(best.z)), sg = (ax ? p.z - best.z : p.x - best.x) > 0 ? -1 : 1; best.dx = ax ? 0 : sg; best.dz = ax ? sg : 0; Q.site = best; Q.go = Q.lit = Q.home = 0; }
    const S = Q.site, r = Math.sin(i * 91.7) * .5 + .5, r2 = Math.sin(i * 33.1) * .5 + .5; m.hx = S.x - S.dx * (2.7 + i * .82) + (r - .5) * .16; m.hz = S.z - S.dz * (2.7 + i * .82) + (r - .5) * .16; m.hy = Math.atan2(S.dx, S.dz) + (r2 - .5) * .2;
    this.init(b); b.place(m.hx, G.ground(m.hx, m.hz), m.hz); b.yaw = m.hy; pose(b, b.tpl.x.chest, r2 * .3, 0, (r - .5) * .16); pose(b, b.tpl.x.hip, 0, 0, (r2 - .5) * .1); },
  home(b, dt) { const m = b.mem; v.set(m.hx - b.pos.x, 0, m.hz - b.pos.z); const d = v.length(); if (G.t - Q.go < 9 || d < .25) { stop(b); if (d < .25 && !m.in) { m.in = 1; Q.home++; } if (m.in) b.yaw = damp(b.yaw, m.hy, 3, dt); } else { v.divideScalar(d); face(b, v, 6, dt); walk(b, v, 1.5, dt, .3); } },
  // barely alive: a slow sway, now and then one head tips or a shoulder drops. They shuffle with their knees together.
  anim(b, dt) { const m = b.mem, X = b.tpl.x, i = b.index || 0, t = b.t, k = m.rest || 0, go = clamp(b.vel.length() / 1.5); ahead(b); const n = Math.sin(t * .37 + i * 2.1), tip = n > .93 ? (n - .93) * 5 : 0;
    if (k > .001) { sitDown(b, k, { hip: .95, seat: .14, chest: X.chest, pelvis: X.hip, legs: X.legs, arms: X.arms, x: .15, z: .56, ay: .36, az: .4 }); return; }
    b.hOff = -.012 * go * (1 + Math.sin(t * 8)); pose(b, X.chest, .05 + .035 * Math.sin(t * .8 + i), .03 * Math.sin(t * .31 + i), .02 * Math.sin(t * .23 + i * 2) + go * .07 * Math.sin(t * 6)); pose(b, b.tpl.head, .06 + tip * .5, 0, tip + .05 * Math.sin(i * 5)); },
  think(b, dt) { const m = b.mem, p = G.player, d = distP(b), ok = playing() && !p.hidden;
    if (!Q.go) { m.fired = m.calm = m.in = 0; m.s = 'roam'; stop(b); b.hunting = false; b.reach = 0; b.yaw = m.hy;
      if (d < 30 && ok) b.target.copy(G.camera.position); else b.toWorld(0, 1.6, 6, b.target);                       // every head follows you, together
      if (ok && b.ready) { let fire = d < 5; if (p.light && d < 26 && inView(b.headPos(v))) { G.camera.getWorldDirection(w); if (v.sub(G.camera.position).normalize().dot(w) > .93 && Q.stamp !== G.t) { Q.stamp = G.t; Q.lit += dt; } } if (!b.index && G.t - Q.stamp > .5) Q.lit = Math.max(0, Q.lit - dt * .5);
        if ((fire || Q.lit > 3) && mayHunt(b)) { Q.go = G.t; Q.home = 0; G.sfx('screech', b.pos, { loud: 1 }); G.sfx('spotted', null); } }
      return; }
    b.target.copy(G.camera.position); if (!m.fired) { m.fired = 1; m.s = 'notice'; m.nt = 1 + b.index * .13; m.cool = 0; }                   // they peel off one after another
    const was = m.s, s = hunt(b, dt, { sight: m.calm ? 0 : 60, hear: m.calm ? 0 : 3, run: 4.6 + b.index * .2, lose: 5, hitAt: G.t - Q.hit < 3 ? -9 : 1.4, roam: this.home }); if (s === 'roam') m.calm = 1; if (s === 'back' && was === 'chase') Q.hit = G.t;   // one of them hits, the rest crowd in
    if (b.index) b.hunting = false;   // only the first holds a chase slot
    if (Q.home >= 6 || G.t - Q.go > 90) { Q.go = 0; Q.lit = 0; } },
};

// ---------- 11 lull ----------
// The night nurse: sixty years on her feet, and a head grown heavy with everybody else's sleep.
const lull = {
  id: 'lull', name: 'Lull', blurb: 'You hear it humming long before you see it. It is slow. It has never once lost anybody.', kind: 'hunter', count: 1, wake: 2, voice: 'hum', free: true,
  tpl() { const T = new Tpl(111); T.H = 2.3; const hip = T.bone(-1, [0, 1.05, 0], { sway: .012, swayF: .2 }), chest = T.bone(hip, [0, 1.5, 0], { rx: .14, sway: .02, swayF: .2 }), DR = 0x4c565c, AP = 0xdcd6c8, two = f => [f(1), f(-1)]; zone(T, 0);
    T.blob([hip, chest], [['e', 0, 1.5, 0, .17, .24, .12, .08], ['c', -.17, 1.68, -.01, .17, 1.68, -.01, .06, .06, .09], ...two(s => ['e', s * .2, 1.68, -.01, .085, .085, .085, .05]), ['e', 0, 1.16, 0, .14, .2, .115, .1], ['c', 0, 1.1, 0, 0, 0, -.02, .15, .33, .1], ['c', 0, 1.7, .02, 0, 1.78, .05, .07, .058, .04], ['-e', 0, -.3, 0, .9, .33, .9, .02]], { res: 34, tint: DR, noise: (x, y, z) => { const a = Math.atan2(x, z); return y < 1.1 ? (.03 * Math.sin(a * 11 + y) + .012 * Math.sin(a * 23 - y * 3)) * (1.15 - y) : .004 * Math.sin(y * 42 + a * 3); } });
    // apron: bib, waistband with a bow, long skirt front, torn at the hem
    T.blob([hip, chest], [['e', 0, 1.47, .075, .125, .2, .07, .03], ['c', 0, 1.1, .03, 0, .3, .13, .135, .24, .05], ['_e', 0, .9, -.5, .6, 1.5, .55, .03], ['-e', .05, .02, .2, .3, .24, .4, .05], ['-e', -.16, .2, .3, .05, .2, .2, .04]], { res: 27, tint: AP, noise: (x, y, z) => y < 1.1 ? .022 * Math.sin(Math.atan2(x, z) * 12 + y) * (1.1 - y) : .003 * Math.sin(y * 50) });
    T.geo(hip, lathe([[.155, 1.13], [.163, 1.14], [.163, 1.19], [.155, 1.2]], 1, .86, 24), M(0, 0, .004), AP); for (const s of [-1, 1]) { T.tube(chest, [[s * .09, 1.6, .12], [s * .13, 1.74, .03], [s * .08, 1.66, -.12], [-s * .06, 1.2, -.12]], .014, .014, { tint: AP, seg: 10 }); T.chain(hip, [s * .03, 1.15, -.14], 5, .75, t => .02 + .012 * t, { dir: [s * .15, -1, -.12], amp: .05, freq: .2, drag: .2, tint: AP, gl: 3, sides: 5 }); } T.geo(chest, lathe([[.062, 1.76], [.075, 1.765], [.07, 1.83], [.058, 1.83]], 1, 1, 16), M(0, 0, .05), AP);
    T.geo(chest, new THREE.CylinderGeometry(.022, .022, .008, 12), M(-.07, 1.5, .145, 1, 1, 1, PI / 2), 0xa89a68); T.geo(chest, boxGeo, M(-.07, 1.545, .143, .012, .07, .006), 0x8a7a48);   // her watch, pinned upside down so she can read it
    // arms far too long for the sleeves
    const arms = []; for (const s of [-1, 1]) { zone(T, 1); const c = T.chain(chest, [s * .2, 1.67, 0], 9, 1.34, taper(.04, .021, .012), { mode: 'arm', hand: [s * .12, .98, .42], pole: [s * .9, -.2, -.5], reach: true, swing: .05, follow: 4 }); arms.push(c); T.hand(c, { len: .3, n: 5, r: .0115, spread: .45, curl: .9 }); const id = c.ids[8], [x, y] = T.binds[id]; T.blob(id, [['e', x, y + .035, 0, .038, .06, .02, .02]], { res: 10 });
      zone(T, 0); for (let i = 0; i < 3; i++) { const q = c.ids[i], [X, Y] = T.binds[q]; T.tube(q, [[X, Y - .03, 0], [X, Y + .18, 0]], .066 - i * .004, .064 - i * .002, { tint: DR, sides: 9, seg: 2 }); } const q = c.ids[3], [X, Y] = T.binds[q]; T.tube(q, [[X, Y - .05, 0], [X, Y + .02, 0]], .066, .068, { tint: AP, sides: 9 }); }
    // the head: one tired, kindly face on a skull swollen like a pillow. Lids that have not closed since 9 November
    zone(T, 1); const R = .165, at = [0, 2.0, .1], hd = humanHead(T, chest, at, R, [['e', .1, .62, -.3, 1.22, 1.0, 1.25, .35], ['e', -.5, .5, -.3, .8, .8, .9, .3], ['e', .55, .75, -.1, .6, .55, .7, .3], ...two(s => ['_e', s * .33, .06, .88, .24, .18, .2, .12]), ['e', 0, -.06, .86, .08, .2, .12, .1], ['e', 0, -.2, .92, .11, .085, .13, .07], ...two(s => ['-e', s * .32, .06, .85, .16, .1, .18, .05]), ...two(s => ['c', s * .18, -.06, .84, s * .46, -.1, .72, .05, .04, .05]), ...two(s => ['c', 0, -.5, .85, s * .24, -.47, .76, .06, .035, .05]), ...two(s => ['c', 0, -.64, .83, s * .21, -.56, .75, .07, .04, .05]), ...two(s => ['-c', 0, -.565, .92, s * .24, -.51, .82, .016, .012, .015])], { res: 32, sx: 1.1, bone: { look: .6, maxYaw: 1.2, maxPitch: .6, lookK: 1.4 } });
    for (const s of [-1, 1]) T.eye(hd, [s * .32 * R, at[1] + .07 * R, at[2] + .68 * R], R * .15, { jitter: .5 }); const Pt = (x, y, z) => [x * R, at[1] + y * R, at[2] + z * R];
    zone(T, 2); for (let i = 0; i < 48; i++) { const a = 1.0 + i / 47 * 4.28, x = Math.sin(a), z = Math.cos(a), j = T.r(); strand(T, [Pt(x * .9, .25 + .5 * j, z * .95 - .1), Pt(x * 1.16, .9, z * 1.15 - .35), Pt(x * .8, 1.45 + .1 * j, z * .8 - .45), Pt(x * .3, 1.62, z * .3 - .6)], .0042, i % 4 ? 0x2d2925 : 0x6e6a64, () => hd, { r1: .002 }); } for (let i = 0; i < 9; i++) lock(T, hd, Pt(Math.sin(i * 2.4) * .8, .1 - .3 * T.r(), -.3 - .4 * T.r()), 4, .3 + .35 * T.r(), { k: 4, r: .002, spread: .02, tint: 0x3a352f, dir: [Math.sin(i * 2.4) * .2, -1, -.1], amp: .05, drag: .1 });
    // starched cap, folded wings up, set where a cap should go on a head that no longer fits it
    zone(T, 0); const cap = new THREE.PlaneGeometry(1, 1, 10, 4), cp = cap.attributes.position; for (let i = 0; i < cp.count; i++) { const u = cp.getX(i) * 2, t = cp.getY(i) + .5, a = u * 1.35; cp.setXYZ(i, Math.sin(a) * (.62 + .12 * t), t * (.3 + .3 * Math.abs(u) ** 2), Math.cos(a) * .55 - .2 * t); } cap.computeVertexNormals(); const back = cap.clone(); { const ix = back.index.array; for (let i = 0; i < ix.length; i += 3) { const q = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = q; } back.computeVertexNormals(); }
    for (const [g, k] of [[cap, 1], [back, .97]]) T.geo(hd, g, M(.02, at[1] + 1.38 * R, at[2] - .15 * R, 1.25 * R * k, 1.25 * R, 1.25 * R * k, -.2, 0, -.1), 0xe2ddd0); T.blob(hd, [['e', ...Pt(.06, 1.5, -.45), .7 * R, .3 * R, .6 * R, .05 * R], ['c', ...Pt(.05, 1.45, -.9), ...Pt(.05, .5, -1.75), .5 * R, .42 * R, .2 * R], ['c', ...Pt(.05, .5, -1.75), ...Pt(.05, -1.4, -1.7), .42 * R, .6 * R, .2 * R], ['_e', ...Pt(.05, -.6, -1.0), .9 * R, 2.2 * R, .66 * R, .1 * R]], { res: 18, tint: 0xd6d0c2, noise: (x, y, z) => .004 * Math.sin(x * 110) });
    T.x = { hip, chest, arms }; return finishZones(T, [skin({ ...CLOTH, freq: 8 }), skin({ a: 0xc0b6aa, b: 0x5d4f4a, freq: 17, wrinkle: .9, fold: .25, pore: .6, vein: .8, iris: 0x6a7a80, pupil: .13, rough: .42 }), HAIR()]); },
  spawn(b) { const s = spot(80, 130); b.place(s.x, 0, s.z); },
  creep(b, dt) { patrol(b, .3 + 1.2 * Math.max(0, Math.sin(b.t * 2.6)) ** 2, dt, { r: .7, turn: .8 }); },
  drag(b, q, sp, dt) { const k = Math.max(0, Math.sin(b.t * 2.6)); walk(b, q, sp * (.25 + 3 * k * k), dt, .7); },   // one heave at a time
  // She rocks an armful of nothing while she hums. When she stops to breathe everything stops, the heavy head comes up, and she looks along the beds.
  // Puppet: b.mem.hum 1 / 0 drives that (left out: 5 s of humming, 2.5 s of breath); b.reach 0..1 holds the arms out to you; b.mem.rest 0..1 finally sits down
  show(b, dt, a, hum) { const m = b.mem, X = b.tpl.x, r = own(b), k = m.rest || 0; m.hk = damp(m.hk ?? 1, hum * (1 - a), 2.2, dt); m.up = damp(m.up || 0, Math.max(1 - hum, a), hum && !a ? 1.5 : 5, dt); m.ph = (m.ph || 0) + dt * 2.1 * m.hk; const h = m.hk, w = Math.sin(m.ph), go = clamp(b.vel.length() / 1.2);
    b.roll = .06 * w * h; b.hOff = -.03 + .025 * Math.cos(m.ph * 2) * (h + go) - .9 * smooth(.2, 1, k); pose(b, X.hip, 0, .05 * w * h, 0); pose(b, X.chest, .3 * (1 - m.up) + .5 * k, .16 * w * h, .07 * w * h); pose(b, b.tpl.head, .35 * (1 - m.up) * (1 - .3 * k) + .3 * k, .1 * w * h, .32 * (1 - m.up) + .1 * w * h); r.bone[b.tpl.head].o.look = (.25 + .6 * m.up) * (1 - k);
    X.arms.forEach((c, i) => { const s = i ? 1 : -1, o = r.ch[c.idx].o.hand; o[0] = lerp(s * .13 + .1 * w * h, s * .34, m.up * .7); o[1] = (i ? 1.13 : .98) - .25 * m.up + .5 * smooth(.2, 1, k) * .6; o[2] = lerp(i ? .36 : .44, .24, m.up * .7); }); },
  anim(b, dt) { const m = b.mem; ahead(b); this.show(b, dt, b.reach, m.hum ?? (b.t % 7.5 < 5 ? 1 : 0)); },
  think(b, dt) { const m = b.mem, d = distP(b); b.target.copy(G.camera.position);
    const s = hunt(b, dt, { run: 2.5, sight: 50, hear: 2, notice: 2, lose: G.player.hidden ? 7 : 1e9, hitAt: 2.5, reachAt: 0, r: .7, turn: 1.6, style: this.drag, roam: this.creep });
    b.reach = damp(b.reach, hot(s) && d < 8 ? 1 : 0, 2, dt); this.show(b, dt, b.reach, hot(s) && d < 18 ? 0 : 1); if ((m.hm = (m.hm || 0) - dt) < 0) { m.hm = hot(s) ? 1.8 : 3.2; sfxNear('hum', b, { loud: hot(s) ? 1 : .6, dist: 60 }, 70); } },
};

export { line, lull };
