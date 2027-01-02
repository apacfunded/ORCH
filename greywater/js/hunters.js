// STREET HUNTERS: eleven human-scale anomalies that catch you face to face. Every one moves in its own wrong way.
import { THREE, G, P, L, M, boxGeo, clamp, damp, collide, roadOff } from './core.js';
import { Tpl, skin } from './beast.js';
import { hunt, spot, walk, stop, face, navDir, distP, inView, flareNear, mayHunt, patrol } from './ai.js';
const V = () => new THREE.Vector3(), v = V(), w = V(), u = V(), A = V(), F = V(), PI = Math.PI, rnd = (a, b) => a + Math.random() * (b - a);
const playing = () => G.state === 'play', hot = s => s === 'notice' || s === 'chase';
// extra rotation on one bone of one instance (no allocation after the first call)
const pose = (b, i, x = 0, y = 0, z = 0) => { const p = b.mem.pose || (b.mem.pose = {}), a = p[i] || (p[i] = [0, 0, 0]); a[0] = x; a[1] = y; a[2] = z; };
const toP = (b, o = v) => o.set(G.player.pos.x - b.pos.x, 0, G.player.pos.z - b.pos.z).normalize();
const taper = (r0, r1, k = .015) => t => r0 + (r1 - r0) * t + k * Math.exp(-((t - .5) ** 2) * 120);
const sfxNear = (n, b, o, r = 45) => { if (b.dist === undefined || b.dist < r) G.sfx(n, b.pos, o); };
const xz = s => ({ x: s.x ?? s.pos?.x ?? s[0], z: s.z ?? s.pos?.z ?? s[2] ?? s[1], yaw: s.yaw ?? s.ry });
// own 4-sided cone for teeth and claws
const tc = new THREE.Color();
function tooth(T, bone, at, dir, len, r, tint = 0xc9bc9c) { u.set(dir[0], dir[1], dir[2]).normalize(); v.set(.31, .87, .38).cross(u).normalize(); w.crossVectors(u, v); tc.set(tint); const o = T.P.length / 3;
  for (let i = 0; i < 4; i++) { const a = i * PI / 2, x = Math.cos(a), y = Math.sin(a), nx = v.x * x + w.x * y, ny = v.y * x + w.y * y, nz = v.z * x + w.z * y; T.vert(at[0] + nx * r, at[1] + ny * r, at[2] + nz * r, nx, ny, nz, tc.r, tc.g, tc.b, 3, null, bone, bone, 0); }
  T.vert(at[0] + u.x * len, at[1] + u.y * len, at[2] + u.z * len, u.x, u.y, u.z, tc.r, tc.g, tc.b, 3, null, bone, bone, 0); for (let i = 0; i < 4; i++) T.I.push(o + i, o + (i + 1) % 4, o + 4); }
// toes / fingers flat on the ground at the end of a leg chain
function paw(T, c, n = 1, len = .2, r = .03) { const id = c.ids[c.n - 1], [x, y] = T.binds[id]; for (let i = 0; i < n; i++) { const a = n > 1 ? (i / (n - 1) - .5) * 1.3 : 0; T.tube(id, [[x, y, 0], [x + Math.sin(a) * len * .5, y - .01, -Math.cos(a) * len * .5], [x + Math.sin(a) * len, y + .02, -Math.cos(a) * len]], r, r * .5, { sides: 5, seg: 4 }); } }
// Shared human frame: pelvis, spine, ribs, shoulders, neck, optional arms, legs. Returns its bones and limbs.
function man(T, o) {
  const { hy, cy, w: sw = .25, g = 1, neck = .24 } = o, sy = cy + .16, ny = sy + neck, hip = T.bone(-1, [0, hy, 0], { sway: o.sway ?? .025 }), chest = T.bone(hip, [0, cy, 0], { rx: o.rx ?? .12, sway: o.sway ?? .04, twitch: o.twitch || 0 });
  T.blob([hip, chest], [['e', 0, hy - .02, 0, .16 * g, .13 * g, .11 * g, .08], ['c', 0, hy, -.02, 0, cy - .2, -.02, .07 * g, .085 * g, .1], ['e', 0, cy - .03, 0, .19 * g, .26 * g, .13 * g, .1], ['c', -sw, sy, 0, sw, sy, 0, .055 * g, .055 * g, .1], ['c', 0, sy, .02, 0, ny, .08, .05 * g, .042 * g, .05], ...(o.extra || [])], { res: o.res ?? 44, noise: (x, y, z) => y > cy - .3 && y < sy - .05 ? .011 * Math.sin(y * 70) * (z > 0 ? 1 : .5) : 0 });
  const B = { hip, chest, sy, ny, arms: [], legs: [] };
  for (const s of [-1, 1]) {
    const a = o.arm, l = o.leg;
    if (a) { const c = T.chain(chest, [s * (sw + .02), sy - .02, 0], a.n ?? 8, a.len, taper((a.r ?? .045) * g, (a.r ?? .045) * g * .5), { mode: 'arm', hand: [s * a.hand[0], a.hand[1], a.hand[2]], pole: [s * .6, 0, -1], reach: true, ...a.o }); T.hand(c, { len: a.fl ?? .2, n: a.fn ?? 4, r: a.fr ?? .013, spread: a.sp ?? .5 }); B.arms.push(c); }
    const c = T.chain(hip, [s * .1 * g, hy - .05, 0], l.n ?? 8, l.len, taper((l.r ?? .07) * g, (l.r ?? .07) * g * .45), { mode: 'leg', rest: [s * (l.x ?? .14), .03, 0], pole: [0, 0, 1], stride: l.stride ?? .5, lift: l.lift ?? .16, stepT: l.stepT ?? .3, group: s > 0 ? 1 : 0 }); paw(T, c, 1, l.foot ?? .2, .032 * g); B.legs.push(c);
  }
  return B;
}
// stop-motion: animation time only advances in jumps
function stutter(b, dt, per) { const m = b.mem; m.q = (m.q || 0) + dt; if (m.q >= per) { b.timeScale = Math.min(m.q / Math.max(dt, .001), 9); m.q = 0; } else b.timeScale = 0; }

// ---------- 1 smiler ----------
const smiler = {
  id: 'smiler', name: 'The Smiler', blurb: 'It only moves while nobody is looking at it. Do not look away.', kind: 'hunter', count: 1, wake: 0, voice: 'giggle',
  tpl() { const T = new Tpl(11); T.H = 3.85;
    const B = man(T, { hy: 2.05, cy: 2.95, w: .2, g: .72, neck: .3, rx: .1, sway: .012, arm: { len: 2.3, n: 9, hand: [.3, .95, .12], fl: .5, fn: 5, fr: .011, sp: .7 }, leg: { len: 2.15, n: 9, stride: .8, lift: .3, stepT: .26 } });
    const R = .22, at = [0, B.ny + .17, .1], E = [['e', 0, -1.0, .3, .3, .4, .34, .2], ['-e', .3, .2, .86, .11, .11, .2, .05], ['-e', -.3, .2, .86, .11, .11, .2, .05]], gx = a => a * .66, gy = a => -.52 + a * a * .5, gz = a => .7 - a * a * .42;
    for (let i = -7; i <= 7; i++) { const a = i / 7; E.push(['~e', gx(a), gy(a), gz(a), .1, .16, .24, .03]); }
    const hd = T.face('blank', B.chest, at, R, { res: 36, bone: { look: 1, maxYaw: 1.5, lookK: 14 }, extra: E });
    for (let i = -9; i <= 9; i++) { const a = i / 9, x = at[0] + gx(a) * R, y = at[1] + gy(a) * R, z = at[2] + (gz(a) + .04) * R; tooth(T, hd, [x, y + .17 * R, z], [0, -1, .08], (.2 - .05 * (i & 1)) * R, .04 * R); tooth(T, hd, [x + .035 * R, y - .17 * R, z - .02 * R], [0, 1, .08], (.18 - .04 * (i & 1)) * R, .04 * R); }
    for (const s of [-1, 1]) T.eye(hd, [s * .3 * R, at[1] + .2 * R, at[2] + .72 * R], R * .06, { style: 'glow' }); T.x = B;
    return T.finish(skin({ a: 0x97928a, b: 0x1d1b1a, freq: 10, wrinkle: .45, glow: 0xe6ecff, glowI: 2.4 })); },
  spawn(b) { const s = spot(70, 120); b.place(s.x, 0, s.z); b.yaw = Math.atan2(G.player.pos.x - s.x, G.player.pos.z - s.z); this.repose(b); },
  repose(b) { const X = b.tpl.x; pose(b, X.chest, rnd(-.1, .45), rnd(-.5, .5), rnd(-.3, .3)); pose(b, b.tpl.head, 0, 0, rnd(-.75, .75)); },
  think(b, dt) {
    const m = b.mem, p = G.player, d = distP(b); b.target.copy(G.camera.position); m.cd = (m.cd || 0) - dt;
    if (m.gone > 0 && (m.gone -= dt) <= 0 && playing()) { m.gone = 0; this.spawn(b); return; }
    b.ready ? b.headPos(v) : v.copy(b.pos).setY(3.5); const seen = b.ready && (inView(v) || inView(u.copy(b.pos).setY(b.pos.y + 1.8))), fl = flareNear(b, 15), on = playing() && !p.hidden && d < 70 && m.cd < 0 && (b.hunting || mayHunt(b));
    b.hunting = on && d < 45;
    if (seen || !on && !fl) { stop(b); b.timeScale = seen ? 0 : .4; m.u = 0; if (seen) m.was = 1; return; }   // watched: a statue
    b.timeScale = 1; m.u = (m.u || 0) + dt; if (m.was) { m.was = 0; this.repose(b); }                        // every glance away, a new pose
    if (fl) { v.set(b.pos.x - fl.pos.x, 0, b.pos.z - fl.pos.z).normalize(); face(b, v, 9, dt); walk(b, v, 4, dt, .4); b.hunting = false; return; }
    if (b.hunting && !m.warn) { m.warn = 1; G.sfx('giggle', b.pos, { loud: 1 }); } if (d > 55) m.warn = 0;
    if (d < 11 && !m.near) { m.near = 1; G.sfx('breath', b.pos, { loud: 1 }); } if (d > 16) m.near = 0;
    navDir(b.pos, w); face(b, w, 12, dt); walk(b, w, Math.min(1.4 + m.u * 1.3, 6.2), dt, .4); b.reach = damp(b.reach, d < 7 ? 1 : 0, 8, dt);
    if (d < 1.4) { G.hurt(1, b); m.cd = 6; m.gone = 1.6; stop(b); }
  },
};

// ---------- 2 widow ----------
const widow = {
  id: 'widow', name: 'The Widow', blurb: 'She drifts toward you backwards. The face is on the wrong side, and her hair gets there first.', kind: 'hunter', count: 1, wake: 1, voice: 'weep',
  tpl() { const T = new Tpl(22); T.H = 2.6; const hip = T.bone(-1, [0, 1.3, 0], { sway: .05, swayF: .15 }), chest = T.bone(hip, [0, 1.85, 0], { rx: -.22, sway: .05 });
    // +z is the side that comes at you: spine, shoulder blades and elbows are on it, and so is the face
    T.blob([hip, chest], [['c', 0, 1.3, 0, 0, .55, 0, .17, .4, .12], ['c', 0, 1.3, 0, 0, 1.75, 0, .15, .12, .1], ['e', 0, 1.85, 0, .19, .22, .13, .1], ['c', -.22, 2.02, 0, .22, 2.02, 0, .05, .05, .08], ['e', .1, 1.93, .1, .07, .11, .04, .05], ['e', -.1, 1.93, .1, .07, .11, .04, .05], ['c', 0, 2.02, 0, 0, 2.2, .02, .04, .035, .04], ['-e', 0, .22, 0, .4, .32, .4, .06]],
      { res: 38, noise: (x, y, z) => y < 1.3 ? (.045 * Math.sin(Math.atan2(x, z) * 9 + y * 3) + (y < .75 ? .05 * Math.sin(Math.atan2(x, z) * 23 + y * 9) : 0)) * (1.3 - y) : z > .06 && Math.abs(x) < .05 ? .012 * Math.sin(y * 55) : 0 });
    const R = .17, hd = T.face('weep', chest, [0, 2.31, .03], R, { res: 26, bone: { look: .9, maxYaw: .9, lookK: 2 } }); for (const s of [-1, 1]) T.eye(hd, [s * .31 * R, 2.31 + .1 * R, .03 + .66 * R], R * .1, { jitter: 1 });
    for (const s of [-1, 1]) { const c = T.chain(chest, [s * .24, 2.0, 0], 7, 1.15, taper(.03, .018, .01), { mode: 'arm', hand: [s * .3, 1.02, -.04], pole: [s * .2, 0, 1], swing: .03 }); T.hand(c, { len: .24, n: 4, r: .009 }); }
    for (let i = 0; i < 8; i++) { const a = (i / 7 - .5) * 3.6; T.chain(hd, [Math.sin(a) * .14, 2.4, -Math.cos(a) * .1], 9, 2.7, t => .011 * (1 - t) + .003, { mode: 'arm', hand: [Math.sin(a) * .75, .1, .55 + .2 * Math.cos(a * 3)], pole: [0, 1, .5], bend: 'curve', wob: .1, reach: true, follow: 2.2, swing: .3, swingF: .7, tint: 0x060606, sides: 5 }); }
    for (let i = 0; i < 15; i++) { const a = .75 + i / 14 * 4.78; T.chain(hd, [Math.sin(a) * .15, 2.36, .03 + Math.cos(a) * .13], 6, 1.5 + T.r() * .8, t => .012 * (1 - t) + .004, { dir: [Math.sin(a) * .08, -1, .06], amp: .045, freq: .2, drag: .1, floor: .04, tint: 0x060606, sides: 5 }); }
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; T.chain(hip, [Math.sin(a) * .36, .5, Math.cos(a) * .36], 4, .5, t => .06 * (1 - t) + .008, { dir: [0, -1, 0], amp: .1, freq: .3, drag: .2, tint: 0x6a6a66, sides: 5 }); }
    return T.finish(skin({ a: 0xa8a79e, b: 0x2a2b2a, freq: 7, wrinkle: .6, rough: .45, vein: .5 })); },
  spawn(b) { const s = spot(70, 130); b.place(s.x, 0, s.z); },
  glide(b, q, sp, dt) { const k = Math.max(0, Math.sin(b.t * 4.2)); walk(b, q, sp * (.3 + 2.8 * k * k), dt, .4); },   // yanked along by the hair
  show(b, dt, a) { b.hOff = .13 + .08 * Math.sin(b.t * 1.1); b.pitch = damp(b.pitch, a * .24 + b.vel.length() * .03, 3, dt); },
  anim(b, dt) { this.show(b, dt, b.reach); },
  think(b, dt) { const m = b.mem; b.target.copy(G.camera.position); const s = hunt(b, dt, { walk: .9, run: 4.8, sight: 36, notice: 1.3, hitAt: 1.5, reachAt: 9, turn: 3, style: this.glide }); this.show(b, dt, hot(s) ? 1 : 0);
    if ((m.wp = (m.wp || 4) - dt) < 0) { m.wp = rnd(5, 9); sfxNear('weep', b, { loud: .5 }); } },
};

// ---------- 3 hound ----------
const hound = {
  id: 'hound', name: 'Long Hound', blurb: 'It trots on knees that bend the wrong way. When it stops, its head turns all the way over.', kind: 'hunter', count: 2, wake: 0, voice: 'howl',
  tpl() { const T = new Tpl(33); T.H = 1.75; const sp = T.bone(-1, [0, 1.22, 0], { sway: .03 }), ch = T.bone(sp, [0, 1.2, .5], { sway: .03, twitch: .05 }), pe = T.bone(sp, [0, 1.27, -.55], { sway: .04 }), nk = T.bone(ch, [0, 1.3, .74], { rx: .1 });
    T.blob([sp, ch, pe], [['e', 0, 1.18, .45, .16, .25, .34, .1], ['c', 0, 1.29, .2, 0, 1.31, -.5, .085, .065, .12], ['e', 0, 1.27, -.6, .13, .13, .17, .08], ['c', 0, 1.42, .6, 0, 1.4, -.65, .03, .025, .05]], { res: 44, noise: (x, y, z) => (z > .14 && z < .76 && y < 1.36 ? .014 * Math.sin(z * 62) : 0) + (y > 1.38 ? .012 * Math.sin(z * 40) : 0) });
    T.blob(nk, [['c', 0, 1.3, .72, 0, 1.36, .92, .065, .05, .04]], { res: 14 });
    const R = .15, at = [0, 1.4, 1.0], hd = T.face('blank', nk, at, R, { res: 28, bone: { look: .8, maxYaw: 1.1, maxPitch: .7, lookK: 9 }, extra: [['~e', 0, -.6, .78, .5, .13, .2, .04], ['-e', .3, .1, .9, .16, .12, .16, .05], ['-e', -.3, .1, .9, .16, .12, .16, .05]] });
    for (const s of [-1, 1]) T.eye(hd, [s * .3 * R, at[1] + .1 * R, at[2] + .66 * R], R * .1, { jitter: .8 });
    for (let i = -5; i <= 5; i++) { const x = i / 5 * .42 * R; tooth(T, hd, [x, at[1] - .5 * R, at[2] + (.82 - i * i * .006) * R], [0, -1, .1], .07 * R, .045 * R); tooth(T, hd, [x + .02 * R, at[1] - .7 * R, at[2] + (.8 - i * i * .006) * R], [0, 1, .1], .06 * R, .04 * R); }
    for (let i = 0; i < 5; i++) T.chain(hd, [(i - 2) * .05, at[1] + .13, at[2] - .08], 5, .5 + T.r() * .3, t => .012 * (1 - t) + .003, { dir: [(i - 2) * .1, -1, -.1], amp: .06, drag: .12, tint: 0x0a0908, sides: 4 });
    for (const s of [-1, 1]) for (const f of [1, -1]) { const c = T.chain(f > 0 ? ch : pe, [s * .1, 1.2, f * .5], 8, 1.62, taper(.05, .022, .018), { mode: 'leg', rest: [s * .25, .03, f > 0 ? .62 : -.7], pole: [s * .2, .1, f], stride: .55, lift: .3, stepT: .19, group: s * f > 0 ? 0 : 1 }); paw(T, c, 3, .2, .015); }
    T.x = { nk }; return T.finish(skin({ a: 0x8c857a, b: 0x25201d, freq: 11, vein: .5, iris: 0x5a6a70, pupil: .12 })); },
  spawn(b) { const s = spot(60, 120); b.place(s.x + b.index * 3, 0, s.z); b.mem.go = rnd(2, 6); },
  trot(b, dt) { const m = b.mem; if (m.halt > 0) { m.halt -= dt; stop(b); } else { patrol(b, 2.5, dt, { r: .6, turn: 2 }); if ((m.go = (m.go ?? 4) - dt) < 0) { m.halt = 2.4; m.go = rnd(3, 7); } } },
  bound(b, q, sp, dt) { walk(b, q, sp * (.75 + .5 * Math.abs(Math.sin(b.t * 9))), dt, .6); },
  show(b, dt, tilt) { const m = b.mem, k = clamp(b.vel.length() / 5); m.tilt = damp(m.tilt || 0, tilt, 7, dt); pose(b, b.tpl.x.nk, 0, 0, PI * m.tilt); b.hOff = Math.abs(Math.sin(b.t * 9)) * .12 * k; b.pitch = Math.sin(b.t * 9) * .09 * k; },
  anim(b, dt) { this.show(b, dt, b.reach); },
  think(b, dt) { const m = b.mem; b.target.copy(G.camera.position); const s = hunt(b, dt, { run: 5.8, sight: 40, hear: 1.3, notice: 1.1, r: .6, hitAt: 1.8, turn: 6, roam: this.trot, style: this.bound }); this.show(b, dt, s === 'roam' ? (m.halt > .4 ? 1 : 0) : hot(s) ? 1 : 0); },
};

// ---------- 4 bloom ----------
const bloom = {
  id: 'bloom', name: 'The Bloom', blurb: 'From behind it is just a man. Then it notices you, and its head opens.', kind: 'hunter', count: 1, wake: 1, voice: 'screech',
  tpl() { const T = new Tpl(44); T.H = 2;
    const B = man(T, { hy: 1.0, cy: 1.5, w: .23, neck: .14, rx: .1, twitch: .04, res: 36, leg: { len: 1.02, stride: .55, stepT: .2, lift: .2 } }), pet = [];
    for (const s of [-1, 1]) { const c = T.chain(B.chest, [s * .215, 1.63, 0], 7, .8, taper(.045, .028), { dir: [s * .04, -1, 0], amp: .03, freq: .5, drag: .2 }); T.hand(c, { len: .17, n: 4, curl: .8 }); }
    const hb = T.bone(B.chest, [0, 1.82, .05], { look: .8, maxYaw: 1.2, maxPitch: .7, twitch: .07 }); T.head = hb; T.headR = .21;
    T.blob(hb, [['e', 0, 1.8, .05, .08, .07, .08, .04], ['~e', 0, 1.87, .05, .055, .05, .055, .02]], { res: 18 });
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; tooth(T, hb, [Math.sin(a) * .045, 1.84, .05 + Math.cos(a) * .045], [-Math.sin(a) * .5, 1, -Math.cos(a) * .5], .05, .01); }
    // six petals sculpted at the front and turned into place by their bones; the two front ones carry the eyes
    for (let i = 0; i < 6; i++) { const pb = T.bone(hb, [0, 1.8, .05], { ry: (i + .5) * 1.0472, twitch: .05 }); pet.push(pb);
      T.blob(pb, [['e', 0, 1.935, .125, .1, .17, .075, .03], ['~e', 0, 1.93, .05, .087, .175, .07, .03]], { res: 13 });
      for (let j = 0; j < 5; j++) for (const s of [-1, 1]) { const y = 1.84 + j * .05, e = Math.sqrt(Math.max(1 - ((y - 1.935) / .17) ** 2, 0)); tooth(T, pb, [s * .075 * e, y, .09 + .03 * e], [-s * .6, .15, -1], .04 + (j % 2) * .02, .009); }
      tooth(T, pb, [0, 2.09, .1], [0, .2, -1], .07, .012); if (i === 0 || i === 5) T.eye(pb, [0, 1.96, .188], .027, { jitter: 1 }); }
    T.x = { ...B, pet }; return T.finish(skin({ a: 0x90877c, b: 0x2a2321, freq: 9, wrinkle: .5, vein: .6, iris: 0x7a7560, pupil: .1 })); },
  spawn(b) { const s = spot(70, 130); b.place(s.x, 0, s.z); },
  split(b) { G.sfx('crack', b.pos, { loud: 1 }); },
  show(b, dt, a) { const m = b.mem, X = b.tpl.x; m.open = damp(m.open || 0, a, a ? 9 : 2, dt); for (let i = 0; i < 6; i++) pose(b, X.pet[i], m.open * (.92 + .16 * Math.sin(b.t * 11 + i * 2.1)), 0, 0); pose(b, X.chest, m.open * .5 * clamp(b.vel.length() / 3), 0, 0); pose(b, b.tpl.head, m.open * 1.05, 0, 0); },
  anim(b, dt) { this.show(b, dt, b.reach); },
  think(b, dt) { b.target.copy(G.camera.position); const s = hunt(b, dt, { walk: 1, run: 5.6, sight: 34, notice: 1.2, hitAt: 1.5, onNotice: this.split }); this.show(b, dt, hot(s) ? 1 : 0); },
};

// ---------- 5 listener ----------
const listener = {
  id: 'listener', name: 'The Listener', blurb: 'It has no eyes and it does not need them. Crouch. Do not run. Do not breathe.', kind: 'hunter', count: 1, wake: 0, voice: 'click',
  tpl() { const T = new Tpl(55); T.H = 2.6;
    const B = man(T, { hy: 1.25, cy: 1.85, w: .24, g: .9, neck: .26, rx: .2, arm: { len: 1.55, n: 9, hand: [.32, 1.75, .95], fl: .6, fn: 5, fr: .011, sp: 1, o: { swing: .5, swingF: 1.1, follow: 3, pole: [0, -1, -.4] } }, leg: { len: 1.3, stride: .4, stepT: .45, lift: .3 } }), E = [['e', 0, .4, .68, .72, .22, .25, .2]];
    for (const s of [-1, 1]) E.push(['e', s * 1.0, .25, -.1, .2, .95, .72, .15], ['c', s * 1.08, 1.1, -.2, s * 1.2, .1, .55, .13, .1, .08], ['c', s * 1.2, .1, .55, s * 1.05, -.6, .1, .1, .08, .08], ['c', s * 1.15, .6, -.1, s * 1.18, -.1, .2, .09, .07, .06], ['-e', s * 1.22, .15, .05, .1, .3, .22, .08]);
    T.face('sucker', B.chest, [0, B.ny + .15, .1], .2, { res: 30, bone: { look: .25, maxYaw: 1.2, lookK: 2.5 }, extra: E }); T.x = B;
    return T.finish(skin({ a: 0x9a8f86, b: 0x2c2422, freq: 8, wrinkle: 1.4, vein: .7 })); },
  spawn(b) { const s = spot(60, 120); b.place(s.x, 0, s.z); },
  feel(b, dt) { const m = b.mem, near = distP(b) < 8 && playing(); m.lt = (m.lt ?? 4) - dt; if (m.lt < -2.6) m.lt = rnd(3, 6); if (near || m.lt < 0) { stop(b); if (near) face(b, toP(b), .8, dt); } else patrol(b, .9, dt); m.ear = near || m.lt < 0 ? 1 : 0; },
  show(b, dt, ear, re) { const m = b.mem; m.e = damp(m.e || 0, ear, 2.5, dt); pose(b, b.tpl.head, 0, 1.3 * m.e * (b.index % 2 ? -1 : 1), .3 * m.e); b.reach = damp(b.reach, re, 2, dt); },
  anim(b, dt) { const r = b.reach; this.show(b, dt, r, r); b.reach = r; },
  think(b, dt) { const m = b.mem; b.target.copy(G.camera.position); const s = hunt(b, dt, { blind: true, hear: 2, run: 5.4, lose: 2.5, notice: 1.2, hitAt: 1.5, reachAt: 5, roam: this.feel }); if (s === 'roam') this.show(b, dt, m.ear || 0, distP(b) < 8 ? .75 : .3); else this.show(b, dt, 0, b.reach); },
};

// ---------- 6 flicker ----------
const flicker = {
  id: 'flicker', name: 'Flicker', blurb: 'It does not walk. It stands there, and then it is standing closer.', kind: 'hunter', count: 1, wake: 3, voice: 'static',
  tpl() { const T = new Tpl(66); T.H = 2.15;
    const B = man(T, { hy: 1.05, cy: 1.6, w: .22, g: .8, neck: .16, rx: .05, twitch: .25, arm: { len: 1.15, hand: [.34, .62, .05], fl: .3, fn: 4, fr: .009 }, leg: { len: 1.08, stride: .3, stepT: .1 } });
    for (const s of [-1, 1]) { const c = T.chain(B.chest, [s * .2, 1.68, -.06], 7, 1.05, taper(.026, .012, .01), { mode: 'arm', hand: [s * .5, .85, -.2], pole: [s, 0, -1], swing: .2, swingF: 9, reach: true }); T.hand(c, { len: .26, n: 3, r: .008 }); }
    // the head is a long exposure: three skulls smeared into one, a single mouth through all of them
    const R = .16, hy = 2.0, hz = .07, hb = T.bone(B.chest, [0, hy, hz], { look: .9, maxYaw: 1.3, twitch: .45 }), S = []; T.head = hb; T.headR = .22;
    for (const [ox, oy, oz, k] of [[0, 0, 0, 1], [.8, .08, -.12, .9], [-.74, -.05, -.16, .85]]) { S.push(['e', ox * R, hy + (oy + .15) * R, hz + (oz - .05) * R, .8 * R * k, .95 * R * k, .9 * R * k, .05], ['e', ox * R * .9, hy - .45 * R, hz + (oz + .12) * R, .5 * R * k, .6 * R, .62 * R, .08]); for (const s of [-1, 1]) S.push(['-e', (ox + s * .3 * k) * R, hy + (oy + .15) * R, hz + (oz + .8 * k) * R, .19 * R, .24 * R, .3 * R, .04]); }
    S.push(['-c', -1.05 * R, hy - .6 * R, hz + .5 * R, 1.1 * R, hy - .52 * R, hz + .55 * R, .1 * R, .13 * R, .04]); T.blob(hb, S, { res: 30 });
    for (let i = -7; i <= 7; i++) { const x = i / 7 * R, z = hz + (.66 - Math.abs(i) * .015) * R; tooth(T, hb, [x, hy - .47 * R, z], [0, -1, .05], .1 * R, .03 * R); tooth(T, hb, [x + .03 * R, hy - .68 * R, z - .01], [0, 1, .05], .09 * R, .03 * R); }
    T.eye(hb, [.5 * R, hy + .23 * R, hz + .56 * R], R * .13, { jitter: 2 }); T.x = B;
    return T.finish(skin({ a: 0x7e8284, b: 0x141617, freq: 12, wrinkle: .6, rough: .7, iris: 0x8a8f94, pupil: .06 })); },
  spawn(b) { const s = spot(70, 130); b.place(s.x, 0, s.z); },
  repose(b) { const X = b.tpl.x; pose(b, X.chest, rnd(-.3, .5), rnd(-.6, .6), rnd(-.4, .4)); pose(b, X.hip, 0, rnd(-.4, .4), rnd(-.15, .15)); pose(b, b.tpl.head, rnd(-.3, .3), 0, rnd(-.9, .9)); },
  // cover 6 m in one frame, never landing on top of the player
  blink(b, q, far) { const n = Math.floor(Math.min(6, far) / .75); for (let i = 0; i < n; i++) { b.pos.addScaledVector(q, .75); collide(b.pos, .4); } b.place(b.pos.x, G.ground(b.pos.x, b.pos.z), b.pos.z); this.repose(b); sfxNear('static', b, { loud: .8 }, 40); },
  jump(b, q, sp, dt) { const m = b.mem; stop(b); if ((m.acc = (m.acc || 0) + sp * dt) >= 6) { m.acc = 0; flicker.blink(b, q, distP(b) - 1.2); } },
  idle(b, dt) { const m = b.mem; stop(b); if ((m.it = (m.it ?? 3) - dt) < 0) { m.it = rnd(2.5, 5); if (!m.goal || --m.hops < 0) { m.goal = spot(20, 70, false); m.hops = 5; } v.set(m.goal.x - b.pos.x, 0, m.goal.z - b.pos.z).normalize(); b.yaw = Math.atan2(v.x, v.z); flicker.blink(b, v, 6); } },
  anim(b, dt) { const m = b.mem; stutter(b, dt, .16); if ((m.rp = (m.rp || 0) - dt) < 0) { m.rp = .7; this.repose(b); } },
  think(b, dt) { b.target.copy(G.camera.position); const d = distP(b); hunt(b, dt, { run: 5.3, sight: 38, notice: 1.4, hitAt: 1.5, lose: 6, turn: 30, roam: this.idle, style: this.jump }); stutter(b, dt, .16); if (playing()) G.staticFx = Math.max(G.staticFx, clamp(1 - d / 15) * .85); },
};

// ---------- 7 lamplighter ----------
const LN = 15, LL = 7.4, LH = 5.7, LR = .85;
const lampRest = (s, o) => { if (s < LH) return o.set(0, s, 0); const f = Math.min((s - LH) / LR, 1.45), e = s - LH - f * LR; return o.set(0, LH + LR * Math.sin(f) + Math.cos(f) * e, LR * (1 - Math.cos(f)) + Math.sin(f) * e); };
const lamplighter = {
  id: 'lamplighter', name: 'Lamplighter', blurb: 'One of the dead street lamps is not a street lamp. It bends down when you walk under it.', kind: 'hunter', count: 2, wake: 0, voice: 'crack', stay: true, seeAt: 14,
  tpl() { const T = new Tpl(77); T.H = 7; const root = T.bone(-1, [0, 0, 0], {}), dk = 0x202523;
    T.geo(root, new THREE.CylinderGeometry(.17, .23, .6, 10), M(0, .3, 0), dk);
    const pole = T.chain(root, [0, 0, 0], LN, LL, t => .105 - .05 * t, { mode: 'free', tint: dk, gl: 3, sides: 8 }), tip = pole.ids[LN - 1], [bx, ty] = T.binds[tip], jaw = T.bone(tip, [bx, ty + .04, .04], {}), hb = T.bone(tip, [bx, ty + .5, 0], { rx: -PI / 2 });
    const box = (bn, x, y, z, sx, sy, sz, c = dk, gl = 3) => T.geo(bn, boxGeo, M(bx + x, ty + y, z, sx, sy, sz), c, gl); T.head = hb; T.headR = .4;
    const sph = new THREE.SphereGeometry(1, 12, 8), lens = 0x50534a;
    // upper shell (open underneath) and lower tray close into one plain lamp head; the fangs of each hide inside the other
    box(tip, 0, .06, -.03, .15, .2, .13); box(tip, 0, .5, -.1, .36, .92, .02); box(tip, 0, .95, -.06, .36, .02, .085); box(tip, 0, .05, -.03, .36, .02, .15); T.geo(tip, sph, M(bx, ty + .5, -.105, .18, .47, .05), dk);
    box(tip, 0, .5, -.086, .3, .84, .012, 0xffffff, 2); box(jaw, 0, .5, .05, .36, .9, .02, lens); box(jaw, 0, .95, .012, .36, .02, .06, lens); T.geo(jaw, sph, M(bx, ty + .5, .078, .16, .43, .04), lens); box(jaw, 0, .5, .036, .3, .84, .01, 0x6a1a1c, 0);
    for (const s of [-1, 1]) { box(tip, s * .17, .5, -.06, .02, .92, .085); box(jaw, s * .17, .5, .012, .02, .9, .06, lens); T.eye(tip, [bx + s * .06, ty + .2 + s * .05, -.035], .042 + s * .008, { jitter: 1.5 }); }
    for (let i = 0; i < 10; i++) { const y = ty + .14 + i * .085, l = .1 + (i % 3) * .015; for (const s of [-1, 1]) { tooth(T, tip, [bx + s * .125, y, -.09], [0, 0, 1], l, .02); tooth(T, jaw, [bx + s * .14, y + .04, .04], [0, 0, -1], l + .02, .02); } }
    for (const x of [-.09, 0, .09]) { tooth(T, tip, [bx + x, ty + .91, -.09], [0, -.1, 1], .12, .022); tooth(T, jaw, [bx + x + .045, ty + .9, .04], [0, 0, -1], .13, .022); }
    T.x = { pole, jaw, tip }; return T.finish(skin({ a: 0x8b8375, b: 0x1c1a18, freq: 6, glow: 0xffd9a0, glowI: 5, iris: 0x8a6a2a })); },
  spawn(b) { const m = b.mem, p = G.player.pos, used = G.beasts.filter(x => x.def === this && x !== b).map(x => x.mem.si); let best = null, bs = 1e9;
    G.lampSpots.forEach((s, i) => { const q = xz(s), d = Math.hypot(q.x - p.x, q.z - p.z), sc = Math.abs(d - 60 - b.index * 50) + Math.random() * 30 - (s.empty ? 500 : 0); if (d > 30 && !used.includes(i) && sc < bs) { bs = sc; best = q; m.si = i; best.shift = s.empty ? 0 : 5; } });
    if (!best) { const k = Math.round(p.z / P) - 2 - b.index * 2; best = { x: (b.index ? -1 : 1) * 10.2, z: clamp(k * P + 21, -L + 20, L - 20), shift: 0 }; }
    const ax = Math.abs(roadOff(best.x)) < Math.abs(roadOff(best.z));   // true: the street runs along z
    b.place(best.x + (ax ? 0 : best.shift), 0, best.z + (ax ? best.shift : 0)); b.pos.y = G.ground(b.pos.x, b.pos.z); b.yaw = m.y0 = best.yaw ?? (ax ? (roadOff(best.x) > 0 ? -PI / 2 : PI / 2) : roadOff(best.z) > 0 ? PI : 0);
    m.li = { pos: V(), color: 0xffd9a0, power: 0, dist: 18, flicker: true, on: false }; G.lights.push(m.li); },
  remove(b) { const i = G.lights.indexOf(b.mem.li); if (i >= 0) G.lights.splice(i, 1); },
  // a: 0 dead lamp .. 1 bent down with the head at b.target
  show(b, dt, a) { const X = b.tpl.x, k = b.chain(X.pole).pts; b.basis(); u.copy(b.target).sub(b.pos); let hd = Math.hypot(u.x, u.z); const ty = clamp(u.y, .6, 4), c = Math.min(hd, 6.7) / (hd || 1); u.x *= c; u.z *= c; hd *= c; const h = (64 - hd * hd - ty * ty) / (16 - 2 * ty), e = a * a * (3 - 2 * a);
    for (let i = 1; i < LN; i++) { const t = i / (LN - 1), q = 1 - t; lampRest(t * LL, w); b.toWorld(w.x, w.y, w.z, w); v.set(b.pos.x + u.x * t * t, b.pos.y + 2 * t * q * h + t * t * ty, b.pos.z + u.z * t * t); k[i].lerpVectors(w, v, e); }
    pose(b, X.jaw, a * (.85 + .12 * Math.sin(b.t * 13)), 0, 0); },
  anim(b, dt) { this.show(b, dt, b.reach); },
  think(b, dt) { const m = b.mem, p = G.player, d = distP(b), ok = playing() && !p.hidden; m.cd = (m.cd || 0) - dt; let tg = 0;
    if (!m.ph) { b.hunting = false; if (ok && d < 9 && m.cd < 0 && !flareNear(b, 14) && mayHunt(b)) { m.ph = 1; m.pt = 0; G.sfx('crack', b.pos, { loud: 1 }); G.sfx('spotted', null); } }
    else { m.pt += dt; b.hunting = m.ph < 3; tg = m.ph === 3 ? 0 : m.ph === 2 ? 1 : .62;
      if (flareNear(b, 14) && m.ph < 3) { m.ph = 3; m.pt = 0; }
      else if (m.ph === 1 && m.pt > 1.5) { m.pt = 0; if (ok && d < 6.8) { m.ph = 2; G.sfx('screech', b.pos, { loud: 1 }); } else m.ph = 3; }   // 1.5 s of creaking and light before it strikes
      else if (m.ph === 2 && m.pt > .45 && playing()) { if (ok && d < 7.2) G.hurt(1, b); m.ph = 3; m.pt = 0; }
      else if (m.ph === 3 && m.pt > 2.4) { m.ph = 0; m.cd = 5; } }
    m.a = damp(m.a || 0, tg, m.ph === 2 ? 14 : 2.6, dt); if (m.ph === 1 || m.ph === 2) face(b, toP(b), 2.5, dt); else b.yaw = damp(b.yaw, m.y0, 1.5, dt);
    b.target.set(p.pos.x, p.pos.y + p.eye + (m.ph === 2 ? 0 : 1.5), p.pos.z); this.show(b, dt, m.a);
    if (b.ready) m.li.pos.copy(b.bp[b.tpl.x.tip]); m.li.on = m.a > .04; m.li.power = m.a * 60; },
};

// ---------- 8 idling ----------
const idling = {
  id: 'idling', name: 'The Idling', blurb: 'A parked car with its headlights still on. Nobody left them on.', kind: 'hunter', count: 1, wake: 1, voice: 'horn', stay: true, seeAt: 12,
  tpl() { const T = new Tpl(88); T.H = 2.3; const body = T.bone(-1, [0, .6, 0], {}), hood = T.bone(body, [0, .92, .62], { twitch: .015 }), hb = T.bone(body, [0, .82, 1.5], {}), C = 0x3b4644, D = 0x090b0c, legs = []; T.head = hb; T.headR = .5;
    const box = (bn, x, y, z, sx, sy, sz, c = C, gl = 3) => T.geo(bn, boxGeo, M(x, y, z, sx, sy, sz), c, gl);
    box(body, 0, .6, -.75, 1.8, .62, 2.7); box(body, 0, .47, 1.35, 1.8, .36, 1.5); box(body, 0, 1.16, -.55, 1.6, .5, 1.5, D); box(body, 0, 1.43, -.55, 1.66, .06, 1.56); T.geo(body, boxGeo, M(0, 1.15, .42, 1.6, .64, .05, -.62), 0x12171a); T.geo(body, boxGeo, M(0, 1.15, -1.5, 1.6, .62, .05, .55), 0x12171a);
    for (const z of [2.14, -2.14]) box(body, 0, .42, z, 1.86, .13, .1, 0x141414); for (const s of [-1, 1]) { box(body, s * .62, .55, -2.11, .3, .1, .04, 0x3a0808); T.geo(body, new THREE.CylinderGeometry(.12, .12, .05, 12), M(s * .62, .5, 2.11, 1, 1, 1, PI / 2), 0xffffff, 2); for (const z of [1.32, -1.32]) T.geo(body, new THREE.CylinderGeometry(.33, .33, .22, 14), M(s * .86, .33, z, 1, 1, 1, 0, 0, PI / 2), D); }
    // clamshell bonnet = upper jaw; gums, teeth, tongue and eyes live inside and only show when it lifts
    box(hood, 0, .93, 1.37, 1.78, .06, 1.5); box(hood, 0, .79, 2.09, 1.78, .27, .05, 0x222a29); for (const s of [-1, 1]) box(hood, s * .875, .79, 1.37, .05, .27, 1.5);
    box(body, 0, .66, 1.33, 1.7, .02, 1.42, 0x6a1a1c, 0); box(hood, 0, .89, 1.36, 1.7, .02, 1.42, 0x5a1518, 0); box(body, 0, .78, .62, 1.7, .26, .02, 0x3a0c0e, 0);
    for (let i = -6; i <= 6; i++) { const x = i * .13; tooth(T, body, [x, .66, 2.0], [0, 1, -.12], .15 + (i & 1) * .06, .035); tooth(T, hood, [x + .06, .88, 2.02], [0, -1, -.12], .17 + (i & 1) * .05, .035); }
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { const z = .8 + i * .15; tooth(T, body, [s * .8, .66, z], [-s * .1, 1, 0], .13, .03); tooth(T, hood, [s * .82, .88, z + .07], [-s * .1, -1, 0], .14, .03); }
    for (const [x, y, r] of [[.32, .79, .075], [-.3, .8, .06], [.08, .83, .045], [-.1, .75, .035], [.52, .83, .03]]) T.eye(body, [x, y, .66], r, { jitter: 1.5 });
    T.chain(body, [0, .7, .72], 7, 1.15, t => .1 * (1 - t) + .025, { local: true, dir: [0, .06, 1], amp: .035, freq: .9, tint: 0x8a2a30 });
    for (let i = 0; i < 8; i++) legs.push(T.chain(body, [(i & 1 ? 1 : -1) * .75, .42, 1.5 - (i >> 1)], 7, 2.3, taper(.07, .015, .025), { mode: 'free', tint: 0x1a1513, sides: 6 }));
    T.x = { hood, legs }; return T.finish(skin({ a: 0x8a8378, b: 0x1b1715, freq: 7, glow: 0xfff1cf, glowI: 5, rough: .45, iris: 0x8a7a2a, pupil: .1 })); },
  spawn(b) { const m = b.mem, p = G.player.pos; let best = null, bs = 1e9; for (const s of G.carSpots) { const q = xz(s), d = Math.hypot(q.x - p.x, q.z - p.z), sc = Math.abs(d - 80) + Math.random() * 40; if (d > 40 && sc < bs && !collide(v.set(q.x, 0, q.z), 2.6)) { bs = sc; best = q; } }   // only where no wreck stands
    if (!best) { const k = Math.round(p.z / P) - 1; best = { x: -5.6, z: clamp(k * P - 20, -L + 20, L - 20), yaw: 0 }; }
    b.place(best.x, 0, best.z); b.yaw = best.yaw ?? (Math.abs(roadOff(best.x)) < Math.abs(roadOff(best.z)) ? 0 : PI / 2); m.li = { pos: V(), color: 0xfff1cf, power: 30, dist: 20, on: true }; G.lights.push(m.li); },
  remove(b) { const i = G.lights.indexOf(b.mem.li); if (i >= 0) G.lights.splice(i, 1); },
  // a: 0 parked .. 1 up on its legs. The legs are folded flat inside the floor until then.
  show(b, dt, a) { const m = b.mem, X = b.tpl.x, lg = m.legs || (m.legs = X.legs.map(() => ({ f: V(), fr: V(), s: -1, on: 0, o: { pole: [0, 0, 0], split: .5 } }))), slot = (b.t * 7 | 0) & 1, e = a * a * (3 - 2 * a);
    b.hOff = e * .85 + Math.sin(b.t * (a > .5 ? 17 : 41)) * (a > .5 ? .03 : .004); b.basis(); pose(b, X.hood, -e * (.7 + .22 * Math.sin(b.t * 6)), 0, 0);
    for (let i = 0; i < 8; i++) { const c = X.legs[i], g = lg[i], s = i & 1 ? 1 : -1, z = 1.5 - (i >> 1); b.toWorld(s * .75, .42 + b.hOff, z, A); b.toWorld(s * .75, .4, z + .45, u); b.toWorld(s * (1.7 + (i >> 1) % 2 * .25), 0, z * 1.35, w).addScaledVector(b.vel, .16); w.y = G.ground(w.x, w.z);
      if (a < .3) g.on = 0; else if (!g.on) { g.on = 1; g.f.copy(w); g.s = -1; }
      if (g.on) { if (g.s < 0) { if (g.f.distanceTo(w) > ((i + (i >> 1) & 1) === slot ? .55 : 1.5)) { g.s = 0; g.fr.copy(g.f); } } else { g.s += dt / .13; const q = clamp(g.s); g.f.lerpVectors(g.fr, w, q); g.f.y += Math.sin(q * PI) * .4; if (g.s >= 1) g.s = -1; } F.lerpVectors(u, g.f, e); } else F.copy(u);
      g.o.pole[0] = s * (1.6 * e - 1); g.o.pole[1] = e; b.limb(A, F, c.len, b.chain(c).pts, c.n, g.o, b.t, c); } },
  scuttle(b, q, sp, dt) { walk(b, q, b.mem.a > .8 ? sp : 0, dt, 1.2); },   // waits until it is fully up on its legs
  anim(b, dt) { this.show(b, dt, b.reach); },
  think(b, dt) { const m = b.mem; b.target.copy(G.camera.position);
    const s = hunt(b, dt, { sight: 10, hear: .5, notice: 1.4, run: 5.9, lose: 4, r: 1.2, hitAt: 2.6, reachAt: 0, turn: 4, roam: stop, style: this.scuttle });
    m.a = damp(m.a || 0, s === 'roam' ? 0 : 1, s === 'roam' ? 1.3 : 3.2, dt); this.show(b, dt, m.a); b.toWorld(0, .6, 4, m.li.pos); },
};

// ---------- 9 line ----------
const Q = { go: 0, lit: 0, stamp: 0, home: 0, hit: -9 };   // the queue thinks as one
const line = {
  id: 'line', name: 'The Line', blurb: 'Six people wait for a bus that is never coming. Walk past. Do not shine your light on them.', kind: 'hunter', count: 6, wake: 0, voice: 'screech', stay: true, seeAt: 26,
  tpl() { const T = new Tpl(99); T.H = 1.85; const R = .125;
    const B = man(T, { hy: .95, cy: 1.42, w: .21, neck: .13, rx: .04, sway: 0, res: 30, arm: { len: .8, n: 5, hand: [.26, .78, .02], fl: .13, fn: 3, o: { swing: 0 } }, leg: { len: .97, n: 7, stride: .5, stepT: .2, lift: .16 }, extra: [['c', 0, .98, 0, 0, .5, .01, .2, .25, .1], ['c', 0, 1.6, .0, 0, 1.68, .02, .1, .085, .04]] });
    const hd = T.face('blank', B.chest, [0, B.ny + .1, .04], R, { res: 20, bone: { look: 1, maxYaw: 3.1, maxPitch: .5, lookK: 1.8 }, extra: [['-e', 0, -.05, 1.0, .62, .8, .6, .1], ['e', 0, .75, -.1, .85, .3, .95, .1]] });
    for (const s of [-1, 1]) T.eye(hd, [s * .22 * R, B.ny + .1 + .06 * R, .04 + .4 * R], R * .055, { style: 'glow', fixed: true }); T.x = B;
    return T.finish(skin({ a: 0x6d6a64, b: 0x1b1a19, freq: 9, wrinkle: .5, rough: .8, glow: 0xfff4e0, glowI: 3 })); },
  spawn(b) { const m = b.mem, p = G.player.pos, i = b.index;
    if (!i || !Q.site) { let best = null, bs = 1e9; for (const s of G.busStops) { const q = xz(s), d = Math.hypot(q.x - p.x, q.z - p.z), sc = Math.abs(d - 70) + Math.abs(q.x) * .3; if (d > 35 && sc < bs) { bs = sc; best = q; } }
      if (!best) best = { x: 9.9, z: clamp((Math.round(p.z / P) - 1) * P - 22, -L + 20, L - 20) };   // no stops: a kerb up the road
      const ax = Math.abs(roadOff(best.x)) < Math.abs(roadOff(best.z)), sg = (ax ? p.z - best.z : p.x - best.x) > 0 ? -1 : 1; best.dx = ax ? 0 : sg; best.dz = ax ? sg : 0; Q.site = best; Q.go = Q.lit = Q.home = 0; }
    const S = Q.site, r = Math.sin(i * 91.7) * .5 + .5, r2 = Math.sin(i * 33.1) * .5 + .5; m.hx = S.x - S.dx * (2.7 + i * .82) + (r - .5) * .16; m.hz = S.z - S.dz * (2.7 + i * .82) + (r - .5) * .16; m.hy = Math.atan2(S.dx, S.dz) + (r2 - .5) * .2;
    b.scale = .9 + r * .2; b.place(m.hx, G.ground(m.hx, m.hz), m.hz); b.yaw = m.hy; pose(b, b.tpl.x.chest, r2 * .3, 0, (r - .5) * .16); pose(b, b.tpl.x.hip, 0, 0, (r2 - .5) * .1); },
  home(b, dt) { const m = b.mem; v.set(m.hx - b.pos.x, 0, m.hz - b.pos.z); const d = v.length(); if (G.t - Q.go < 9 || d < .25) { stop(b); if (d < .25 && !m.in) { m.in = 1; Q.home++; } if (m.in) b.yaw = damp(b.yaw, m.hy, 3, dt); } else { v.divideScalar(d); face(b, v, 6, dt); walk(b, v, 1.5, dt, .3); } },
  anim() {},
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

// ---------- 10 wheel ----------
const wheel = {
  id: 'wheel', name: 'The Wheel', blurb: 'Arms and torsos grown into one ring. It rolls down the street, falls, and drags itself back up.', kind: 'hunter', count: 1, wake: 2, voice: 'groan',
  tpl() { const T = new Tpl(101), R = .85, Y = 1.25, N = 12, sh = []; T.H = 2.6; const hub = T.bone(-1, [0, Y, 0], {});
    for (let i = 0; i < N; i++) { const a = i / N * 6.283, a2 = (i + 1) / N * 6.283, o = (i % 3 - 1) * .07; sh.push(['c', o, Y + R * Math.cos(a), R * Math.sin(a), ((i + 1) % 3 - 1) * .07, Y + R * Math.cos(a2), R * Math.sin(a2), .12, .12, .08]); if (i % 2 === 0) sh.push(['e', o * 1.6, Y + R * Math.cos(a + .26), R * Math.sin(a + .26), .2, .19, .19, .1]); }
    T.blob(hub, sh, { res: 32, noise: (x, y, z) => .013 * Math.sin(Math.atan2(z, y - Y) * 46) });
    const lk = { look: 1, maxYaw: 1.3, maxPitch: 1.5, lookK: 9 }; T.face('hollow', hub, [0, Y - .05, R + .13], .16, { res: 22, bone: lk }); T.face('hollow', hub, [.05, Y + R + .08, .1], .14, { res: 18, bone: lk }); T.face('hollow', hub, [-.04, Y - .2, -R + .15], .13, { res: 16, bone: lk });
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + .2, s = i % 2 ? 1 : -1, cy = Math.cos(a), sz = Math.sin(a), c = T.chain(hub, [s * .1, Y + R * cy, R * sz], 5, .8, taper(.05, .03, .012), { local: true, dir: [s * .5, cy, sz], amp: .16, freq: .8, curl: .25 * s, drag: .03, floor: .06, sides: 6 }); T.hand(c, { n: 3, len: .2, spread: .8, nails: false }); }
    return T.finish(skin({ a: 0x948a80, b: 0x2a2220, freq: 8, vein: .6 })); },
  spawn(b) { const s = spot(70, 130); b.place(s.x, 0, s.z); },
  // rolls for five seconds, topples, lies writhing, hauls itself upright
  cycle(b, dt) { const m = b.mem; m.cy = (m.cy ?? rnd(0, 4)) + dt; const up = m.cy % 7.6 < 5.2; if (up !== m.up) { if (m.up !== undefined) sfxNear(up ? 'groan' : 'bones', b, { loud: .9 }); m.up = up; } m.fall = damp(m.fall || 0, up ? 0 : 1, up ? 2 : 5, dt); return clamp(1 - m.fall * 2); },
  roll(b, q, sp, dt) { const k = wheel.cycle(b, dt); v.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); walk(b, v, sp * k, dt, .9); },   // only ever goes where it is pointing: step aside
  roam(b, dt) { patrol(b, 2.6 * wheel.cycle(b, dt), dt, { turn: 1, r: .9 }); },
  show(b, dt) { const f = b.mem.fall || 0; b.pitch += b.vel.length() / 1.15 * dt; b.roll = f * 1.42; b.hOff = -f * .95 + (1 - f) * Math.abs(Math.sin(b.pitch * 3.5)) * .06; },
  anim(b, dt) { b.mem.fall = damp(b.mem.fall || 0, b.reach, 3, dt); this.show(b, dt); },
  think(b, dt) { b.target.copy(G.camera.position); hunt(b, dt, { run: 6.1, sight: 42, notice: 1.3, turn: 1.3, r: .9, hitAt: 1.9, lose: 6, roam: this.roam, style: this.roll }); this.show(b, dt); },
};

// ---------- 11 lull ----------
const lull = {
  id: 'lull', name: 'Lull', blurb: 'You hear it humming long before you see it. It is slow. It has never once lost anybody.', kind: 'hunter', count: 1, wake: 2, voice: 'hum', free: true,
  tpl() { const T = new Tpl(111); T.H = 1.9; const ch = T.bone(-1, [0, .5, 0], { sway: .02 }), pe = T.bone(ch, [0, .36, -.8], { sway: .05, swayF: .4 }), nk = T.bone(ch, [0, .55, .32], {}), hb = T.bone(nk, [0, .74, 1.05], { look: .45, maxYaw: .6, maxPitch: .5, lookK: 1.5, sway: .03, swayF: .12 }); T.head = hb; T.headR = .6;
    T.blob([ch, pe], [['e', 0, .48, -.05, .36, .3, .5, .15], ['e', 0, .3, -.38, .31, .23, .34, .15], ['e', 0, .36, -.85, .27, .2, .26, .12], ['c', -.32, .58, .22, .32, .58, .22, .09, .09, .1]], { res: 32, noise: (x, y, z) => .012 * Math.sin(z * 26 + Math.sin(x * 9) * 2) });
    T.blob(nk, [['c', 0, .56, .3, 0, .7, .6, .1, .08, .05]], { res: 14 });
    T.blob(hb, [['e', 0, .72, 1.05, .6, .6, .66, .1], ['e', .08, .98, .9, .55, .45, .55, .2], ['s', .36, 1.14, .8, .26, .2], ['s', -.3, 1.06, .6, .3, .2], ['e', 0, .3, 1.25, .42, .3, .4, .2], ['e', .3, .4, 1.38, .2, .22, .22, .1], ['e', -.3, .4, 1.38, .2, .22, .22, .1]], { res: 22, noise: (x, y, z) => y > .8 ? .02 * Math.sin(y * 24 + Math.sin(x * 7) * 2.5) : 0 });
    // an ordinary-sized face marooned in the middle of it
    T.blob(hb, [['e', 0, .56, 1.6, .25, .3, .13, .06], ['e', 0, .71, 1.69, .2, .04, .05, .06], ['e', 0, .59, 1.73, .035, .09, .05, .04], ['e', 0, .5, 1.74, .05, .03, .03, .03], ['e', 0, .36, 1.68, .12, .07, .06, .05],
      ['-e', .115, .64, 1.72, .06, .038, .07, .025], ['-e', -.115, .64, 1.72, .06, .038, .07, .025], ['~e', 0, .385, 1.74, .07, .05, .12, .025]], { res: 28 });
    for (const s of [-1, 1]) T.eye(hb, [s * .115, .64, 1.675], .037, { jitter: .6 });
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; tooth(T, hb, [Math.cos(a) * .065, .385 + Math.sin(a) * .045, 1.725], [-Math.cos(a), -Math.sin(a), -.4], .035, .01); }
    for (let i = 0; i < 6; i++) T.chain(hb, [(i - 2.5) * .15, 1.38 - Math.abs(i - 2.5) * .05, .75 + (i % 2) * .2], 6, .9 + T.r() * .5, t => .012 * (1 - t) + .003, { dir: [(i - 2.5) * .25, -1, .1 - (i % 2) * .5], amp: .04, drag: .1, floor: .03, tint: 0x0d0c0b, sides: 4 });
    for (const s of [-1, 1]) { const c = T.chain(ch, [s * .38, .56, .22], 8, 1.3, taper(.06, .033), { mode: 'leg', rest: [s * .85, .03, .8], pole: [s * .7, 1, -.3], stride: .5, stepT: .55, lift: .12, group: s > 0 ? 1 : 0 }); paw(T, c, 4, .22, .014); T.chain(pe, [s * .17, .34, -1.0], 7, 1.25, taper(.1, .04, .02), { dir: [s * .12, -.1, -1], amp: .015, freq: .15, drag: .02, floor: .06 }); }
    T.x = { nk }; return T.finish(skin({ a: 0xa39a90, b: 0x3a2e2b, freq: 5, wrinkle: 1.3, vein: 1, iris: 0x6a7a80, pupil: .16, rough: .4 })); },
  spawn(b) { const s = spot(80, 130); b.place(s.x, 0, s.z); },
  creep(b, dt) { patrol(b, .3 + 1.2 * Math.max(0, Math.sin(b.t * 2.6)) ** 2, dt, { r: .7, turn: .8 }); },
  drag(b, q, sp, dt) { const k = Math.max(0, Math.sin(b.t * 2.6)); walk(b, q, sp * (.25 + 3 * k * k), dt, .7); },   // one heave at a time
  show(b, dt, a) { const m = b.mem; m.lift = damp(m.lift || 0, a, 1.4, dt); const d = 1 - m.lift; pose(b, b.tpl.x.nk, -m.lift * .8, Math.sin(b.t * 1.3) * .14 * d, Math.sin(b.t * .9) * .12 * d); },
  anim(b, dt) { this.show(b, dt, b.reach); },
  think(b, dt) { const m = b.mem, d = distP(b); b.target.copy(G.camera.position);
    const s = hunt(b, dt, { run: 2.5, sight: 50, hear: 2, notice: 2, lose: G.player.hidden ? 7 : 1e9, hitAt: 2.5, reachAt: 0, r: .7, turn: 1.6, style: this.drag, roam: this.creep });
    this.show(b, dt, hot(s) && d < 18 ? 1 : 0); if ((m.hum = (m.hum || 0) - dt) < 0) { m.hum = hot(s) ? 1.8 : 3.2; sfxNear('hum', b, { loud: hot(s) ? 1 : .6, dist: 60 }, 70); } },
};

export const DEFS = [smiler, widow, hound, bloom, listener, flicker, lamplighter, idling, line, wheel, lull];
