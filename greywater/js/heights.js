// Things on the buildings and in the sky. Wall crawlers use b.up = wall normal; everything else stands upright and faces out (yaw = wall normal).
import { THREE, G, P, L, clamp, lerp, damp, smooth, angDiff, los, solidsNear, collide, roadOff } from './core.js';
import { Tpl, skin } from './beast.js';
import { hunt, walk, face, distP, playerEye, senses, mayHunt, flareNear, inView } from './ai.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const a = V(), c = V(), d = V(), e = V(), n = V(), eye = V(), q = new THREE.Quaternion(), R = Math.random, rr = (x, y) => x + (y - x) * R();
const playing = () => G.state === 'play', free = () => playing() && !G.player.hidden;

// ---------- finding a place on the city ----------
// Stand-in city (one tower per block) so designs can be tested before city.js exists.
let fake = null;
function city() {
  if (G.walls.length) return G; if (fake) return fake; fake = { walls: [], roofs: [] };
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { const x = (i + .5) * P, z = (j + .5) * P, r = 17.5, h = 24 + ((i * 7 + j * 13) & 15); fake.roofs.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, h }); for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) fake.walls.push({ x: x + nx * r, z: z + nz * r, nx, nz, w: 2 * r, h }); }
  return fake;
}
const roofAt = (x, z) => city().roofs.find(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
// How good is this spot to haunt: 50-130 m out, ahead of the player, in plain sight, not next to another one.
function worth(b, x, y, z, min, max) {
  const p = G.player.pos, dx = x - p.x, dz = z - p.z, D = Math.hypot(dx, dz) || 1; if (D < min || D > max) return -9;
  let s = 1.3 * (-Math.sin(G.player.yaw) * dx - Math.cos(G.player.yaw) * dz) / D - Math.abs(D - (min + max) * .45) / 90 + R() * .9;
  for (const o of G.beasts) if (o !== b && o.def.kind === 'heights') { const k = Math.hypot(o.pos.x - x, o.pos.z - z); if (k < 18) s -= 6; if (k < 60 && o.def === b.def) s -= 6; }
  return s;
}
const seenFrom = (x, y, z) => { playerEye(eye); a.set(x, y, z); return los(eye, a); };
// Best candidate from a list of {x,y,z,...}: score first, then check sight only on the leaders.
function best(b, list, min, max) {
  for (const k of list) k.s = worth(b, k.x, k.y, k.z, min, max); list.sort((i, j) => j.s - i.s);
  for (let i = 0; i < Math.min(list.length, 70); i++) if (list[i].s > -5 && seenFrom(list[i].x, list[i].y, list[i].z)) return list[i];
  return list[0];
}
// A point on a wall: {w, u (offset along the wall), y}. fy(wall) gives the height.
function onWall(b, { min = 50, max = 130, minH = 14, maxH = 999, minW = 6, fy, ok = null, off = 2, n: N = 1 }) {
  const list = []; let W = city().walls.filter(w => w.h >= minH && w.h <= maxH && w.w >= minW && (!ok || ok(w))); if (!W.length) W = city().walls.filter(w => w.h >= minH * .6); if (!W.length) W = city().walls;
  for (const w of W) for (let i = 0; i < N; i++) { const u = (R() - .5) * Math.max(w.w - minW, 0), y = fy(w); list.push({ w, u, x: w.x + w.nz * u + w.nx * off, y, z: w.z - w.nx * u + w.nz * off }); }
  const k = best(b, list, min, max); k.y = fy(k.w); return k;
}
const wallPos = (w, u, y, off, o) => o.set(w.x + w.nz * u + w.nx * off, y, w.z - w.nx * u + w.nz * off);
// Yaw that makes a wall crawler's head point along world direction D.
const yawOn = (up, D) => { q.setFromUnitVectors(UP, up).invert(); e.copy(D).applyQuaternion(q); return Math.atan2(e.x, e.z); };
const turnTo = (b, y, k, dt) => { b.yaw += angDiff(b.yaw, y) * (1 - Math.exp(-k * dt)); };
// Is the player tucked against something tall?
const sheltered = () => { const p = G.player.pos; for (const s of solidsNear(p.x, p.z)) if (s.h > 3.5 && p.x > s.x0 - 2.4 && p.x < s.x1 + 2.4 && p.z > s.z0 - 2.4 && p.z < s.z1 + 2.4) return true; return false; };
// Angle test: how directly the camera is pointed at a world point (1 = dead centre).
const stare = p => { G.camera.getWorldDirection(a); return c.copy(p).sub(G.camera.position).normalize().dot(a); };

// ---------- sculpting helpers ----------
// Finish a design, making every triangle face the way its normals point (beast.js tubes come out inside-out).
function done(T, mat) {
  const { P, N, I } = T; for (let i = 0; i < I.length; i += 3) { const A = I[i] * 3, B = I[i + 1] * 3, K = I[i + 2] * 3, ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[K] - P[A], vy = P[K + 1] - P[A + 1], vz = P[K + 2] - P[A + 2]; if ((uy * vz - uz * vy) * (N[A] + N[B] + N[K]) + (uz * vx - ux * vz) * (N[A + 1] + N[B + 1] + N[K + 1]) + (ux * vy - uy * vx) * (N[A + 2] + N[B + 2] + N[K + 2]) < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }
  return T.finish(mat);
}
const knob = (r0, r1, k = .35, at = .5) => t => lerp(r0, r1, t) * (1 + k * Math.exp(-((t - at) ** 2) * 160));
// Spidery hand pressed on a surface: fingers fan out from the end of a planted limb.
function claw(T, ch, { k = 5, len = .4, r = .02, fan = 1.1, back = 1, tint = 0xffffff }) {
  const id = ch.ids[ch.n - 1], [x, y] = T.binds[id];
  for (let i = 0; i < k; i++) { const g = (k > 1 ? i / (k - 1) - .5 : 0) * 2 * fan, l = len * (1 - .22 * Math.abs(g / fan)), sx = Math.sin(g), cz = -Math.cos(g) * back; T.tube(id, [[x, y - .02, 0], [x + sx * l * .4, y - l * .3, cz * l * .4], [x + sx * l, y + .02, cz * l]], r * 1.2, r * .6, { sides: 5, seg: 5, tint }); T.spike(id, [x + sx * l * .97, y, cz * l * .97], [sx, .25, cz], l * .25, r * .7, 0x17120e); }
}
// Bent human arm or leg as static tubes on one bone, from shoulder through elbow to wrist, with fingers along dir.
function limb(T, bone, s, el, w, r, { k = 4, f = .4, tint = 0xffffff, sides = 6, fs = 4, seg = 7 } = {}) {
  T.tube(bone, [s, [lerp(s[0], el[0], .6), lerp(s[1], el[1], .6), lerp(s[2], el[2], .6)], el, [lerp(el[0], w[0], .4), lerp(el[1], w[1], .4), lerp(el[2], w[2], .4)], w], r, r * .5, { sides, seg, tint, profile: t => r * (1 - .5 * t) * (1 + .3 * Math.exp(-((t - .5) ** 2) * 90)) });
  a.set(w[0] - el[0], w[1] - el[1], w[2] - el[2]).normalize(); c.set(.3, .2, 1).cross(a).normalize(); if (k) for (let i = 0; i < k; i++) { const g = (i / Math.max(k - 1, 1) - .5) * 1.5, X = a.x + c.x * g, Y = a.y + c.y * g, Z = a.z + c.z * g; T.tube(bone, [w, [w[0] + X * f * .5, w[1] + Y * f * .5, w[2] + Z * f * .5], [w[0] + (X * .9 - .2 * c.z) * f, w[1] + (Y * .9 - .2 * c.x) * f, w[2] + (Z * .9 - .2 * c.y) * f]], r * .3, r * .15, { sides: fs, seg: 2, tint }); }
}
const grow = (m, k, v) => m[k] ?? (m[k] = v);
const wallBench = (b, H) => { if (!b.mem.v) { b.mem.v = 1; b.up.set(0, 0, 1); b.place(0, Math.max(b.pos.y, H * .5), 0); b.yaw = 0; } };

// ================= 1. FACADE =================
// Walks in a backbend, ribs outward, upside-down face between its arms. Bursts, then total stillness.
const facade = {
  id: 'facade', name: 'The Facade', blurb: 'It is always on a different window than the last time you checked.', kind: 'heights', count: 2, wake: 0, voice: 'rattle', seeAt: 80,
  tpl() {
    const T = new Tpl(11); T.H = 3.6;
    const hip = T.bone(-1, [0, .8, -.6], { sway: .02 }), chest = T.bone(hip, [0, .98, .2], { sway: .03, twitch: .05 });
    T.blob([hip, chest], [['e', 0, .8, -.64, .19, .12, .16, .08], ['c', 0, .82, -.6, 0, .98, -.05, .085, .075, .1], ['e', 0, .98, .24, .22, .17, .38, .1], ['c', -.3, .86, .6, .3, .86, .6, .06, .06, .1], ['c', .17, .8, -.7, .2, .78, -.62, .08, .08, .06], ['c', -.17, .8, -.7, -.2, .78, -.62, .08, .08, .06], ['c', 0, .88, .58, 0, .93, 1.0, .06, .05, .08], ['-e', 0, 1.1, -.2, .09, .1, .2, .06]],
      { res: 52, noise: (x, y, z) => z > -.1 && z < .58 ? .016 * Math.sin(z * 62) * clamp((y - .9) * 9) : 0 });
    for (let i = 0; i < 9; i++) T.spike(i < 4 ? hip : chest, [0, .72 + .1 * Math.sin(i * .38), -.6 + i * .14], [0, -1, .2], .09, .035, 0x8a7d6c);
    T.face('hollow', chest, [0, .69, 1.1], .225, { res: 30, bone: { rz: Math.PI, look: 1, maxYaw: 2.2, maxPitch: 1.5, lookK: 16, twitch: .12 }, extra: [['-e', 0, -.72, .72, .3, .52, .5, .08]] });
    for (const s of [-1, 1]) { T.eye(T.head, [s * .07, .703, 1.255], .021, { jitter: .6 }); for (let i = 0; i < 4; i++) T.spike(T.head, [s * (.015 + i * .014), .6 - i * .004, 1.25 - i * .012], [0, -1, .1], .05, .009); }
    for (const s of [-1, 1]) {
      const arm = T.chain(chest, [s * .29, .86, .58], 11, 2.5, knob(.068, .03), { mode: 'leg', rest: [s * 1.15, .07, 1.55], pole: [s * .35, 1, .1], stride: .55, lift: .35, stepT: .11, group: s > 0 ? 0 : 1 }); claw(T, arm, { k: 5, len: .46, r: .019 });
      const leg = T.chain(hip, [s * .18, .78, -.68], 11, 2.9, knob(.088, .032), { mode: 'leg', rest: [s * 1.05, .07, -1.95], pole: [s * .45, 1, -.1], stride: .6, lift: .4, stepT: .12, group: s > 0 ? 1 : 0 }); claw(T, leg, { k: 5, len: .42, r: .021, fan: .8 });
    }
    return done(T, skin({ a: 0xb9b0a2, b: 0x4b4038, freq: 8, fogCap: .8, vein: .5, rough: .5, pupil: .12 }));
  },
  spawn(b) {
    const k = onWall(b, { minH: 12, minW: 7, fy: w => clamp(rr(8, 26), 5, w.h - 3) }); Object.assign(b.mem, { mode: 'wall', w: k.w, u: k.u, y: k.y, hold: rr(.5, 3), burst: 0, cool: 3, D: V(0, -1, 0) });
    b.scale = 1.65; b.hOff = b.roll = b.pitch = 0; b.up.set(k.w.nx, 0, k.w.nz); wallPos(k.w, k.u, k.y, .03, a); b.place(a.x, a.y, a.z); b.yaw = yawOn(b.up, b.mem.D);
  },
  anim(b, dt) { wallBench(b, 4); const m = b.mem; m.t = (m.t || 0) + dt; const k = m.t % 2.2; b.timeScale = k < .5 ? 1.5 : .02; if (k < .5) { b.yaw = Math.sin(Math.floor(m.t / 2.2) * 2.3) * .9; b.pos.x += Math.sin(Math.floor(m.t / 2.2) * 4) * dt * 3; } },
  think(b, dt) {
    const m = b.mem, D = distP(b), p = G.player.pos; b.target.copy(G.camera.position); m.cool -= dt;
    if (m.mode === 'wall') {
      b.hunting = false; const w = m.w, lim = Math.max(w.w / 2 - 1.6, .2);
      if (D < 18 && m.cool <= 0 && free() && !flareNear(b, 20) && mayHunt(b) && !G.beasts.some(x => x.def === b.def && x !== b && x.mem.mode !== 'wall') && seenFrom(b.pos.x + w.nx * 2, b.pos.y, b.pos.z + w.nz * 2)) { m.mode = 'drop'; m.t = .5; m.vy = 0; b.hunting = true; b.timeScale = 1.6; G.sfx('crack', b.pos); G.sfx('screech', b.pos, { pitch: 1.2 }); return; }
      if (m.hold > 0) { m.hold -= dt; b.vel.set(0, 0, 0); m.set = (m.set || 0) - dt; b.timeScale = m.set > 0 ? 1.5 : 0; if (m.hold <= 0) { m.burst = rr(.22, .6); // next burst: creeps along the wall toward you, or anywhere
        const toward = R() < .55, pu = (p.x - w.x) * w.nz - (p.z - w.z) * w.nx, tu = toward ? clamp(pu, -lim, lim) : rr(-lim, lim), ty = D < 45 ? rr(5, 11) : rr(5, Math.min(w.h - 2.5, 30)); m.D.set(w.nz * (tu - m.u), ty - m.y, -w.nx * (tu - m.u)); if (m.D.lengthSq() < .5) m.D.set(0, m.y > 9 ? -1 : 1, 0); m.D.normalize(); if (D < 70) G.sfx('chitter', b.pos, { pitch: .8, loud: .6 }); } return; }
      b.timeScale = 1.7; m.burst -= dt; const sp = 9; b.vel.copy(m.D).multiplyScalar(sp); m.u = clamp(m.u + (b.vel.x * w.nz - b.vel.z * w.nx) * dt, -lim, lim); m.y = clamp(m.y + b.vel.y * dt, 3.5, Math.max(w.h - 2, 4)); wallPos(w, m.u, m.y, .03, b.pos); turnTo(b, yawOn(b.up, m.D), 22, dt);
      if (m.burst <= 0) { m.hold = D < 45 ? rr(.5, 2.2) : rr(1, 4.5); m.set = .16; }
    } else if (m.mode === 'drop') {
      if ((m.t -= dt) > 0) { b.roll = (R() - .5) * .12; b.vel.set(0, 0, 0); return; } b.roll = 0;
      m.vy -= 24 * dt; b.pos.y += m.vy * dt; b.pos.x += m.w.nx * 6 * dt; b.pos.z += m.w.nz * 6 * dt; b.up.lerp(UP, 1 - Math.exp(-7 * dt)).normalize(); a.set(p.x - b.pos.x, 0, p.z - b.pos.z); turnTo(b, yawOn(b.up, a), 8, dt); const g = G.ground(b.pos.x, b.pos.z);
      if (b.pos.y <= g) { b.pos.y = g; b.up.copy(UP); b.place(b.pos.x, g, b.pos.z); b.yaw = Math.atan2(a.x, a.z); m.mode = 'ground'; m.gt = 18; m.s = 'chase'; m.lost = 0; m.cool = 0; G.shake = Math.max(G.shake, .5 * clamp(1 - D / 30)); G.sfx('land', b.pos); G.sfx('bones', b.pos); }
    } else if (m.mode === 'ground') {
      b.timeScale = 1.5; m.gt -= dt; const s = hunt(b, dt, { walk: 1.6, run: 5.5, sight: 34, hitAt: 2, r: .9, lose: 6, turn: 9, style: lurch });
      if (m.gt <= 0 && s !== 'back' || s === 'roam' && m.gt < 14) { m.mode = 'seek'; m.t = 0; b.hunting = false; m.w = null; let bd = 1e9; for (const w of city().walls) { if (w.h < 10 || w.w < 5) continue; const u = clamp((b.pos.x - w.x) * w.nz - (b.pos.z - w.z) * w.nx, -w.w / 2 + 2, w.w / 2 - 2); wallPos(w, u, 1, 1.2, c); const k = Math.hypot(c.x - b.pos.x, c.z - b.pos.z); if (k < bd && k < 60) { a.set(b.pos.x, 1, b.pos.z); if (k < 3 || los(a, c)) { bd = k; m.w = w; m.u = u; } } } if (!m.w) { b.mem = {}; facade.spawn(b); } }
    } else if (m.mode === 'seek') {
      wallPos(m.w, m.u, 0, 1, c); a.set(c.x - b.pos.x, 0, c.z - b.pos.z); const k = a.length(); m.t += dt; a.normalize(); face(b, a, 9, dt); lurch(b, a, 5, dt); b.timeScale = 1.5;
      if (k < 1.6 || m.t > 9) { m.mode = 'climb'; m.y = .2; m.t = 0; }
    } else { // climb: tips itself onto the wall and runs straight up
      m.t += dt; b.timeScale = 1.7; n.set(m.w.nx, 0, m.w.nz); b.up.lerp(n, 1 - Math.exp(-9 * dt)).normalize(); m.y += 7 * dt; wallPos(m.w, m.u, m.y, .03, a); b.pos.lerp(a, 1 - Math.exp(-12 * dt)); b.vel.set(0, 7, 0); turnTo(b, yawOn(b.up, UP), 12, dt);
      if (m.y > Math.min(rr(11, 16), m.w.h - 2.5)) { b.up.copy(n); m.mode = 'wall'; m.D.set(0, -1, 0); m.hold = 2; m.set = .2; m.cool = 28; }
    }
  },
};
// Ground style: scuttles in hard pulses.
function lurch(b, dir, sp, dt) { const m = b.mem; m.ph = (m.ph || 0) + dt; const k = m.ph % .62; walk(b, dir, sp * (k < .44 ? 1.38 : .1), dt, .9); }

// ================= 2. SEAM =================
// Two bodies sharing one pelvis, sewn together down the middle, each trying to crawl its own way.
const seam = {
  id: 'seam', name: 'The Seam', blurb: 'They were two people. They still argue about which way to climb.', kind: 'heights', count: 1, wake: 1, voice: 'groan', seeAt: 95,
  tpl() {
    const T = new Tpl(22); T.H = 9; const root = T.bone(-1, [0, 1.15, -.9], { sway: .03 }), B = [];
    for (const s of [-1, 1]) B.push(T.bone(root, [s * .35, 1.2, -.1], { sway: .09, swayF: s > 0 ? .31 : .19, twitch: .05 }));
    const S = [['e', 0, 1.1, -1, .75, .42, .6, .2], ['-c', 0, 1.62, -1.3, 0, 1.62, .4, .1, .16, .1]];
    for (const s of [-1, 1]) { S.unshift(['c', s * .2, 1.15, -.7, s * .62, 1.2, .5, .32, .26, .2], ['e', s * .82, 1.25, 1.15, .52, .42, .85, .22], ['c', s * .25, 1.35, 1.72, s * 1.5, 1.35, 1.72, .17, .17, .2], ['c', s * .85, 1.35, 1.7, s * 1.1, 1.55, 2.75, .17, .13, .15], ['e', s * .5, 1.62, 1.35, .17, .1, .32, .1], ['e', s * 1.15, 1.6, 1.35, .17, .1, .32, .1]); for (let i = 0; i < 9; i++) S.push(['s', s * (.2 + i * .078), 1.5 + .06 * Math.sin(i), -.9 + i * .36, .085, .07]); }
    T.blob([root, ...B], S, { res: 48, noise: (x, y, z) => z > .4 && z < 1.7 ? .028 * Math.sin(z * 24 + Math.abs(x)) * clamp((y - 1.1) * 3) : 0 });
    for (let i = 0; i < 11; i++) { const z = -1 + i * .24, w = .12 + Math.max(0, i - 2) * .075, y = 1.5 - .02 * i; T.tube(B[i & 1], [[-w - .1, y, z], [-w * .4, y + .16, z + .09], [w * .5, y + .1, z - .05], [w + .1, y, z + .07]], .028, .02, { sides: 4, seg: 5, tint: i % 3 ? 0x6b2622 : 0x1a1210 }); }
    T.face('weep', B[1], [1.12, 1.5, 3.0], .5, { main: true, res: 30, bone: { look: 1, maxPitch: 1.5, maxYaw: 1.7, lookK: 11, twitch: .1 } }); for (const s of [-1, 1]) T.eye(T.head, [1.12 + s * .155, 1.55, 3.36], .07, { jitter: 1 });
    const h2 = T.face('split', B[0], [-1.12, 1.5, 3.0], .5, { res: 30, bone: { look: 1, maxPitch: 1.5, maxYaw: 1.7, lookK: .55, rz: .5 } }); for (const s of [-1, 1]) T.eye(h2, [-1.12 + s * .28, 1.72, 3.27], .06, { jitter: .1 });
    const L4 = (bn, at, len, rest, pole, g, r) => { const ch = T.chain(bn, at, 11, len, knob(r, r * .42), { mode: 'leg', rest, pole, stride: .8, lift: .7, stepT: .5, group: g }); claw(T, ch, { k: 6, len: .8, r: .038 }); };
    for (const s of [-1, 1]) { const b = B[s > 0 ? 1 : 0];
      L4(b, [s * 1.45, 1.35, 1.7], 4.6, [s * 3.5, .1, 2.9], [s * .3, 1, 0], s > 0 ? 0 : 1, .15); L4(b, [s * .35, 1.35, 1.75], 5, [-s * 1.15, .1, 4.4 + s * .3], [-s * .2, 1, -.2], s > 0 ? 1 : 0, .14);
      L4(root, [s * .6, 1.05, -1.1], 5, [s * 3.3, .1, -2.3], [s * .4, 1, 0], s > 0 ? 1 : 0, .18); L4(root, [s * .3, 1.05, -1.35], 5.2, [s * 1.3, .1, -4.6], [s * .2, 1, 0], s > 0 ? 0 : 1, .17); }
    return done(T, skin({ a: 0x9d8f80, b: 0x2f2622, freq: 4, fogCap: .8, vein: .8, rough: .45, pupil: .1 }));
  },
  spawn(b) { const k = onWall(b, { minH: 20, minW: 11, fy: w => clamp(rr(14, 26), 9, w.h - 6) }); Object.assign(b.mem, { w: k.w, u: k.u, y: k.y, home: k.y, t: 0, tug: 1, cool: 4, under: 0 }); b.up.set(k.w.nx, 0, k.w.nz); wallPos(k.w, k.u, k.y, .05, a); b.place(a.x, a.y, a.z); b.yaw = m0(b); b.timeScale = 1; b.roll = 0; },
  anim(b, dt) { wallBench(b, 10); b.yaw = Math.sin(b.t * .7) * .3; },
  think(b, dt) {
    const m = b.mem, w = m.w, D = distP(b), lim = Math.max(w.w / 2 - 4.5, .1); b.target.copy(G.camera.position); m.cool -= dt; m.t -= dt;
    // tug of war: one half drags the whole body its way, then the other half wins
    if (m.t <= 0) { m.t = rr(.7, 2.6); m.tug = R() < .25 ? 0 : -m.tug || (R() < .5 ? 1 : -1); if (D < 60 && R() < .4) G.sfx('crack', b.pos, { pitch: .7 }); }
    const near = free() && D < 30 && !flareNear(b, 16), ty = near ? 6.2 : m.home, pu = (G.player.pos.x - w.x) * w.nz - (G.player.pos.z - w.z) * w.nx, jerk = .35 + 1.5 * Math.max(0, Math.sin(b.t * 5)) ** 3, ou = m.u, oy = m.y;
    m.u = clamp(m.u + (m.tug * .9 + (near ? clamp(pu - m.u, -1, 1) * 1.1 : 0)) * jerk * dt, -lim, lim); m.y += clamp(ty - m.y, -1.7, .9) * jerk * dt; wallPos(w, m.u, m.y, .05, b.pos); b.vel.set(w.nz * (m.u - ou), m.y - oy, -w.nx * (m.u - ou)).divideScalar(dt || 1); turnTo(b, m0(b) + m.tug * .32, 2.2, dt); b.roll = 0;
    // stand right under it too long and the crossed arms close
    const foot = D < 4.2 && m.y < 7.5 && free(); m.under = foot ? m.under + dt : 0; if (foot && m.under > .3 && !m.warn) { m.warn = 1; G.sfx('gurgle', b.pos); } if (!foot) m.warn = 0; if (m.under > 1.3 && m.cool <= 0) { m.cool = 7; m.under = 0; m.home = Math.min(m.home + 2, w.h - 6); m.y += 1; G.hurt(1, b); }
  },
};
const m0 = b => yawOn(b.up, d.set(0, -1, 0));

// ================= 3. TENANTS =================
// Flesh that has filled a block of flats and looks out of every window. Lit rooms behind it.
const tenants = {
  id: 'tenants', name: 'The Tenants', blurb: 'The lights are on and everyone is home. Do not let them look at you for long.', kind: 'heights', count: 3, wake: 0, voice: 'whisper', seeAt: 75,
  tpl() {
    const T = new Tpl(33), r = T.r; T.H = 11; const root = T.bone(-1, [0, 0, 0]), lumps = [root], eyes = [], jaws = [], S = [], cut = [], cells = [[-3.3, 3.4], [0, 3.5], [3.3, 3.2], [-3.3, 0], [0, 0], [3.3, 0], [0, -3.4], [3.3, -3.4]], mouth = { 1: 1, 3: 1, 7: 1 }, W = new THREE.Matrix4();
    cells.forEach(([x, y], i) => { const o = T.bone(root, [x, y, .2], { sway: .035, swayF: .2 + r() * .3 }); lumps.push(o); const ry = 1.25 + r() * .55, rx = 1.15 + r() * .6; S.push(['e', x + (r() - .5) * .4, y, .1, rx, ry, .62, .4]); S.push(['e', x + (r() - .5) * 1.6, y - 1.1, .1, .7, .8, .5, .4], ['c', x + (r() - .5) * 1.5, y - 1, .1, x + (r() - .5) * 1.8, y - 1.9 - r() * 1.3, .05, .34, .07, .3]);
      // the window it is coming out of
      T.geo(root, new THREE.PlaneGeometry(2.2, 2.7), W.makeTranslation(x, y, .03), 0x6e5a2c, 2); for (const [bx, by, bw, bh] of [[-1.15, 0, .13, 2.9], [1.15, 0, .13, 2.9], [0, 1.4, 2.4, .13], [0, -1.42, 2.6, .2]]) T.geo(root, new THREE.BoxGeometry(bw, bh, .2), W.makeTranslation(x + bx, y + by, .08), 0x2a2622, 3); });
    for (const [i, j] of [[0, 1], [1, 2], [0, 3], [1, 4], [3, 4], [4, 5], [2, 5], [4, 6], [5, 7], [6, 7]]) { const [x, y] = cells[i], [X, Y] = cells[j]; S.push(['c', x, y, .05, (x + X) / 2 + r() * .3, (y + Y) / 2 - .2, .02, .62, .5, .4], ['c', (x + X) / 2 + r() * .3, (y + Y) / 2 - .2, .02, X, Y, .05, .5, .6, .4]); }
    const put = []; const lidded = (bone, x, y, z, R0) => { const e0 = T.eye(bone, [x, y, z], R0, { jitter: .5 }), up = T.bone(bone, [x, y, z]), lo = T.bone(bone, [x, y, z]), g = new THREE.SphereGeometry(R0 * 1.09, 10, 3, 0, 6.2832, 0, Math.PI / 2); W.makeTranslation(x, y, z); T.geo(up, g, W, 0xc9a898, 0); W.makeRotationX(Math.PI).setPosition(x, y, z); T.geo(lo, g, W, 0xb89486, 0); eyes.push({ e: e0, up, lo, at: 20 + r() * 45, sp: 2 + r() * 9 }); };
    cells.forEach(([x, y], i) => { const B = lumps[i + 1];
      if (mouth[i]) { cut.push(['~e', x, y - .1, .75, .82, .42, .75, .1]); const jaw = T.bone(B, [x, y - .25, .1]); jaws.push(jaw); T.blob(jaw, [['c', x - .62, y - .42, .5, x, y - .6, .8, .2, .24, .1], ['c', x + .62, y - .42, .5, x, y - .6, .8, .2, .24, .1]], { res: 14 }); for (let k = 0; k < 11; k++) { const u = k / 5 - 1; T.spike(jaw, [x + u * .6, y - .42 + u * u * .12, .88 - u * u * .33], [0, 1, .1], .24 + r() * .1, .06, 0xa08f6e); T.spike(B, [x + u * .62, y + .3 - u * u * .1, .66 - u * u * .28], [0, -1, .15], .26 + r() * .12, .062, 0xa08f6e); } }
      else put.push([x, y + .12, .42, B]);
      for (let k = 0, tries = 0; k < 2 && tries < 30; tries++) { const ex = x + (r() - .5) * 1.5, ey = y + (r() - .5) * 2.1, R0 = .15 + r() * .12; if (mouth[i] && Math.abs(ey - y) < .75 && Math.abs(ex - x) < 1.1 || put.some(o => Math.hypot(o[0] - ex, o[1] - ey) < o[2] + R0 + .12)) continue; put.push([ex, ey, R0, B]); k++; } });
    T.blob(lumps, [...S, ...cut], { res: 48, noise: (x, y) => .08 * Math.sin(x * 5 + y * 3) * Math.sin(y * 4.3 - x) });
    for (const [x, y, R0, B] of put) { const i = cells.reduce((m, q, j) => Math.hypot(q[0] - x, q[1] - y) < Math.hypot(cells[m][0] - x, cells[m][1] - y) ? j : m, 0), k = Math.hypot((x - cells[i][0]) / 1.15, (y - cells[i][1]) / 1.4); lidded(B, x, y, R0 > .4 ? .44 : .02 + .52 * Math.sqrt(Math.max(.05, 1 - k * k)), R0); }
    for (const [i, x, y] of [[4, -1, -1.2], [6, .5, -1.3], [7, -.6, -1.2], [1, .9, -1.1]]) { const ch = T.chain(lumps[i], [cells[i - 1 < 0 ? 0 : i - 1][0] + x, cells[i - 1][1] + y, .35], 9, 2.7, knob(.13, .05), { dir: [0, -1, .22], amp: .16, freq: .25, curl: .15 }); T.hand(ch, { n: 5, len: .5, r: .03 }); }
    for (let i = 0; i < 7; i++) T.chain(root, [-4 + i * 1.3, -1.2 - 2.2 * (i % 2), .3], 6, 2.5 + r() * 2.5, t => .05 * (1 - t * .7), { sides: 4, dir: [0, -1, .05], amp: .05, freq: .15, tint: 0x4a2a26 });
    T.head = eyes[eyes.length > 2 ? 2 : 0].e; T.headR = .9; T.u = { eyes, jaws }; return done(T, skin({ a: 0x94877b, b: 0x2e221f, freq: 2.2, fogCap: .8, vein: .6, rough: .35, pupil: .17, iris: 0x6f6a3c, glow: 0xffc65a, glowI: 2.2 }));
  },
  spawn(b) { const k = onWall(b, { min: 45, max: 115, minH: 14, minW: 10, fy: w => clamp(rr(9, 17), 7.5, Math.max(w.h - 6, 7.5)) }); Object.assign(b.mem, { see: 0, cool: 3, scr: 0, near: 0, hx: k.w.nx, hz: k.w.nz }); b.up.copy(UP); b.yaw = Math.atan2(k.w.nx, k.w.nz); wallPos(k.w, k.u, k.y, .05, a); b.place(a.x, a.y, a.z); },
  anim(b, dt) { if (b.story) { b.mem.near = b.dist ?? 60; b.mem.scr = b.mem.scream || 0; return this.look(b, dt); } b.mem.near = 30 + 30 * Math.sin(b.t * .8 + 1.6); b.mem.scr = Math.max(0, Math.sin(b.t * .8 - .6) * 3 - 2); this.look(b, dt); if (b.pos.y < 1) b.pos.y = 6.5; },
  look(b, dt) { // lids and jaws
    const m = b.mem, { eyes, jaws } = b.tpl.u, o = m.pose || (m.pose = {}), L0 = m.lid || (m.lid = eyes.map(() => ({ v: 0, b: rr(1, 6) })));
    for (let i = 0; i < eyes.length; i++) { const E = eyes[i], l = L0[i]; l.b -= dt; if (l.b < -.14) l.b = rr(.8, 7); const want = m.scr > 0 ? 1.15 : l.b < 0 ? 0 : smooth(E.at + 10, E.at - 4, m.near) * .72; l.v = damp(l.v, want, m.scr > 0 || l.b < 0 ? 24 : E.sp, dt); (o[E.up] || (o[E.up] = [0, 0, 0]))[0] = -l.v; (o[E.lo] || (o[E.lo] = [0, 0, 0]))[0] = l.v * .8; }
    for (let i = 0; i < jaws.length; i++) (o[jaws[i]] || (o[jaws[i]] = [0, 0, 0]))[0] = m.scr > 0 ? .75 + .12 * Math.sin(b.t * 40 + i * 2) : Math.max(0, Math.sin(b.t * (2.3 + i * .7) + i * 2)) * .22;
  },
  think(b, dt) {
    const m = b.mem, D = distP(b); b.target.copy(G.camera.position); m.near = damp(m.near || 70, D, 4, dt); m.cool -= dt; m.scr -= dt;
    a.copy(b.pos); b.pos.x += m.hx * 1.5; b.pos.z += m.hz * 1.5; d.copy(a); const sees = m.cool <= 0 && senses(b, { sight: 46, hear: 0, eyeH: 0 }); b.pos.copy(d); // sense from just outside the wall
    m.see = clamp(m.see + (sees ? dt : -dt * .7), 0, 2.2); if (sees && !m.hum) { m.hum = 1; G.sfx('whisper', b.pos, { loud: 1 }); } if (m.see <= 0) m.hum = 0;
    if (m.see > 2) { m.see = 0; m.scr = 2.6; m.cool = 24; G.sfx('screech', b.pos, { pitch: .6, loud: 1.6, dist: 140 }); G.staticFx = Math.max(G.staticFx, .5); for (const x of G.beasts) if (x.def.kind === 'hunter' && Math.hypot(x.pos.x - b.pos.x, x.pos.z - b.pos.z) < 90 && mayHunt(x)) { x.mem.s = 'chase'; x.mem.lost = 0; x.hunting = true; } }
    this.look(b, dt);
  },
};

// ================= 4. PEEKER =================
// A face as wide as a room, rising behind the parapet. Each time you catch it, it comes back higher, until you see the grin.
const peeker = {
  id: 'peeker', name: 'The Neighbour', blurb: 'It only wants to see where you live. It rises a little higher each time.', kind: 'heights', count: 2, wake: 0, voice: 'hum', free: true, seeAt: 150,
  tpl() {
    const T = new Tpl(44); T.H = 12; const root = T.bone(-1, [0, 0, -1], {}), S = [['e', 0, .8, -.6, 4.5, 4.9, 3.4, .5], ['e', 0, -3, .2, 3.1, 3.3, 2.9, 1.2], ['e', 2.9, .1, 1.3, 1, .7, 1.1, .7], ['e', -2.9, .1, 1.3, 1, .7, 1.1, .7], ['e', 0, 3, 1.9, 3, .4, .8, .6], ['-e', 1.6, 1.55, 2.9, 1.15, 1.3, 1.5, .3], ['-e', -1.6, 1.55, 2.9, 1.15, 1.3, 1.5, .3], ['-e', .28, .05, 2.95, .13, .36, .5, .12], ['-e', -.28, .05, 2.95, .13, .36, .5, .12]];
    for (let i = -7; i <= 7; i++) { const u = i / 7; S.push(['-e', u * 3.15, -3.1 + u * u * 2.5, 2.9 - u * u * 1.5, .36, .6 - .3 * u * u, 1, .1]); }
    const h = T.bone(root, [0, 0, -1], { look: .55, maxYaw: .5, maxPitch: .35, lookK: .8 }); T.head = h; T.headR = 4.6;
    T.blob(h, S, { res: 46, noise: (x, y, z) => z > 0 ? .05 * Math.sin(y * 7 + Math.sin(x * 1.3) * 1.5) * clamp((y - 2.9) * 1.5) + .035 * Math.sin(Math.hypot(Math.abs(x) - 1.6, y - 1.55) * 8) * clamp(2.4 - Math.hypot(Math.abs(x) - 1.6, y - 1.55)) : 0 });
    for (const s of [-1, 1]) T.eye(h, [s * 1.55, 1.5, 1.75], .62, { jitter: .12, tint: 0xd8d2c4 }); // small, far back in the dark
    const tooth = new THREE.SphereGeometry(1, 7, 5), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), sc = V(), ps = V(); // flat human teeth, far too many
    for (let i = -14; i <= 14; i++) { const u = i / 14, x = u * 3.1, y = -3.1 + u * u * 2.5, z = 2.72 - u * u * 1.45, hgt = (.56 - .28 * u * u) * (.75 + .5 * T.r()); Q.setFromAxisAngle(UP, u * .75); T.geo(h, tooth, M4.compose(ps.set(x, y + hgt * .5, z), Q, sc.set(.085 + T.r() * .03, hgt * .55, .1)), 0x8f8263); T.geo(h, tooth, M4.compose(ps.set(x + .1, y - hgt * .5, z - .06), Q, sc.set(.08 + T.r() * .03, hgt * .5, .1)), 0x7d7156); }
    for (let i = 0; i < 40; i++) { const sd = i % 2 ? 1 : -1, k = (i >> 1) / 19, t = T.r(), g = .35 + k * 1.75 + t * .15, x = sd * Math.sin(g) * 4.35, z = -.5 + Math.cos(g) * 2.9; T.tube(h, [[sd * .15, 5.72, .6 - k * 2], [x * .55, 5.35, z * .6], [x * .97, 3.3, z + .1], [x * 1.05, .6, z + .3], [x * 1.04 + (t - .5) * .5, -3 - t * 3.5, z + .35 + t * .3]], .05 + t * .05, .03, { sides: 3, seg: 7, tint: 0x171311 }); } // wet hair, parted down the middle
    const F = []; for (let i = 0; i < 10; i++) { const s = i < 5 ? -1 : 1, k = i % 5, ch = T.chain(root, [s * (5 + k * .75), -3, -1], 8, 5.2, t => .24 * (1 - .4 * t) * (1 + .3 * Math.exp(-((t - .42) ** 2) * 200) + .3 * Math.exp(-((t - .7) ** 2) * 200)), { mode: 'free', sides: 8 }); const id = ch.ids[7], [x, y] = T.binds[id]; T.spike(id, [x, y - .1, 0], [0, 1, 0], .75, .15, 0x2b2318); F.push(ch); }
    T.u = { F }; return done(T, skin({ a: 0xb4a99b, b: 0x564842, freq: .9, wrinkle: .8, fogCap: .76, vein: .5, rough: .42, pupil: .09, iris: 0x8d8a78 }));
  },
  spawn(b) {
    const k = onWall(b, { min: 55, max: 135, minH: 12, maxH: 60, minW: 11, off: -3, n: 3, fy: w => w.h + 4.5, ok: w => { const r = roofAt(w.x - w.nx * 4, w.z - w.nz * 4); return r && Math.min(r.x1 - r.x0, r.z1 - r.z0) > 9 && Math.abs(r.h - w.h) < 2; } }), w = k.w;
    const m = Object.assign(b.mem, { lvl: 5, rise: 0, wait: rr(1, 4), up: false, n: 0, h: w.h, w, grip: 0, chk: 0 }); m.edge = wallPos(w, k.u, w.h, 0, V()); b.up.copy(UP); b.yaw = Math.atan2(w.nx, w.nz); b.place(m.edge.x - w.nx * 3.7, w.h - 7, m.edge.z - w.nz * 3.7);
  },
  anim(b, dt) { const m = b.mem; if (!m.edge) { m.edge = V(0, 7, 4.4); m.h = 7; m.grip = 1; } b.pos.y = lerp(5.5, 11, .5 + .5 * Math.sin(b.t * .35)); this.fingers(b); },
  fingers(b) { // ten fingers hooked over the edge, each creeping on its own clock
    const m = b.mem, F = b.tpl.u.F; for (let i = 0; i < 10; i++) { const s = i < 5 ? -1 : 1, k = i % 5, g = clamp(m.grip * 1.7 - (4 - k) * .16), tap = Math.max(0, Math.sin(b.t * 2.6 - k * .8 + s)) ** 6 * .8, p = b.chain(F[i]).pts, x = s * (5 + k * .78 + (k === 4 ? .5 : 0)), over = (k === 4 ? 1.4 : 2.9 - .3 * Math.abs(k - 1.5)) * g;
      n.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); const P3 = (j, y, z) => p[j].set(m.edge.x + n.z * x + n.x * z, m.h + y, m.edge.z - n.x * x + n.z * z), dn = (1 - g) * 3.5, lf = tap * g; P3(1, -1.2 - dn, -3.2); P3(2, .5 - dn, -2.3); P3(3, 1.25 - dn + lf * .5, -1.1); P3(4, .95 - dn + lf, .15); P3(5, .1 - dn + lf, .62 + lf * .5); P3(6, .3 - over * .55 - dn + lf, .6 + lf); P3(7, .2 - over - dn + lf * .8, .42 + lf * 1.2); }
  },
  think(b, dt) {
    const m = b.mem; b.target.copy(G.camera.position); d.set(m.edge.x, m.h + Math.max(m.rise - 3, 1), m.edge.z); m.look = stare(d) > .975 && m.rise > 2 ? (m.look || 0) + dt : 0;
    if (m.up) { m.rise = Math.min(m.rise + (.45 + .9 * Math.max(0, Math.sin(b.t * 1.3))) * dt, m.lvl); m.grip = damp(m.grip, 1, 3, dt);
      if (m.look > .7 && (m.chk -= dt) < 0) { m.chk = .3; playerEye(eye); if (los(eye, d)) { m.up = false; m.wait = rr(5, 10); m.lvl = Math.min(m.lvl + 2.6, 12.6); m.n++; G.sfx('breath', b.pos, { pitch: .5, dist: 120 }); } } }
    else { m.rise = Math.max(m.rise - (m.rise > m.lvl - 3 ? 5 : 11) * dt, 0); if (m.rise < 1.5) m.grip = damp(m.grip, 0, 2.5, dt); m.wait -= dt; if (m.wait <= 0 && m.rise <= 0) { if (m.n && m.n % 3 === 0 && !m.mv) { const l = m.lvl, k = m.n; b.mem = {}; this.spawn(b); b.mem.lvl = l > 12 ? 7.5 : l; b.mem.n = k; b.mem.mv = 1; } else { m.up = true; m.mv = 0; } } }
    // nobody can see it from here any more: go and look over another roof
    if ((m.vis = (m.vis ?? 3) - dt) < 0) { m.vis = 3; m.blind = seenFrom(b.pos.x, m.h + 4.5, b.pos.z) ? 0 : (m.blind || 0) + 1; if (m.blind > 4) { const l = m.lvl, k = m.n; b.mem = {}; this.spawn(b); b.mem.lvl = l; b.mem.n = k; return this.fingers(b); } }
    b.pos.y = m.h - 6.2 + m.rise; this.fingers(b);
  },
};

// ================= 5. SITTER =================
const sitter = {
  id: 'sitter', name: 'The Sitter', blurb: 'It has been waiting on that roof for someone to walk by. Please do not let it stand up.', kind: 'heights', count: 2, wake: 1, voice: 'hum', free: true, seeAt: 220,
  tpl() {
    const T = new Tpl(55); T.H = 32; const hip = T.bone(-1, [0, 1.1, -1.7], { sway: .012 }), belly = T.bone(hip, [0, 4.6, -2.3], { sway: .03, swayF: .11 }), chest = T.bone(belly, [0, 9, -1.6], { sway: .03, swayF: .14 }), neck = T.bone(chest, [0, 12, -.3], { sway: .05, swayF: .2, twitch: .04 });
    T.blob([hip, belly, chest, neck], [['e', 0, 1, -1.8, 1.45, .85, 1.05, .4], ['c', 0, 1.2, -1.9, 0, 6, -2.5, .55, .42, .5], ['e', 0, 8.7, -1.7, 1.65, 2.7, 1.15, .6], ['c', -2.5, 11, -.9, 2.5, 11, -.9, .42, .42, .6], ['c', 0, 11, -.9, 0, 14.6, 1.1, .36, .25, .35], ['-e', 0, 6.3, -.9, .9, 1.1, .8, .5]], { res: 64, noise: (x, y, z) => y > 6.5 && y < 10.8 ? .11 * Math.sin(y * 7.5 + Math.abs(x) * 1.2) * (z > -1.7 ? 1 : .5) : 0 });
    for (let i = 0; i < 15; i++) { const y = 1.8 + i * .68; T.spike(i < 4 ? hip : i < 9 ? belly : chest, [0, y, -2.45 - .55 * Math.sin(y * .28) + Math.max(0, y - 8) * .32], [0, .25, -1], .5, .17, 0x6a6156); }
    T.face('hollow', neck, [0, 15, 1.35], .62, { bone: { look: 1, maxYaw: 3, maxPitch: 1.5, lookK: 25, twitch: .05 }, extra: [['-e', 0, -.75, .7, .16, .6, .5, .08]] }); for (const s of [-1, 1]) T.eye(T.head, [s * .19, 15.03, 1.8], .07, { style: 'glow', fixed: true });
    for (let i = 0; i < 9; i++) { const g = i / 8 * 3.1 + 1.57; T.chain(T.head, [Math.cos(g) * .45, 15.25, 1.2 - Math.abs(Math.sin(g)) * .4], 6, 3 + T.r() * 3, t => .045 * (1 - t * .6), { sides: 4, tint: 0x14110f, amp: .07, freq: .17, dir: [0, -1, -.08] }); }
    const legs = []; for (const s of [-1, 1]) {
      const arm = T.chain(chest, [s * 2.55, 11, -.9], 11, 15.5, knob(.4, .17, .4), { mode: 'arm', hand: [s * 5, .5, .35], pole: [s, .1, -.5], swing: .5, swingF: .4, follow: 3 }); T.hand(arm, { n: 5, len: 2.6, r: .12, spread: .6 });
      const leg = T.chain(hip, [s * 1, .9, -1.5], 15, 26, knob(.56, .2, .35, .22), { mode: 'free', sides: 9 }); legs.push(leg); const id = leg.ids[14], [x, y] = T.binds[id]; for (let i = 0; i < 4; i++) { const g = (i - 1.5) * .22; T.tube(id, [[x, y - .3, 0], [x + g * 1.3, y + .25, -.9], [x + g * 4, y + .5, -2.3]], .22, .06, { sides: 5, seg: 4 }); } }
    T.u = { legs }; return done(T, skin({ a: 0x6a635a, b: 0x181411, freq: 1.3, fogCap: .76, rough: .5, glow: 0xe8e2c8, glowI: 4 }));
  },
  spawn(b) { const k = onWall(b, { min: 60, max: 135, minH: 23, maxH: 60, minW: 13, fy: w => w.h + 4, ok: w => { const r = roofAt(w.x - w.nx * 3.5, w.z - w.nz * 3.5); return r && Math.abs(r.h - w.h) < 1.5; } }); Object.assign(b.mem, { st: 0, h: k.w.h, legO: null, cr: 0 }); b.up.copy(UP); b.yaw = Math.atan2(k.w.nx, k.w.nz); b.hOff = 0; wallPos(k.w, k.u, k.w.h + .35, 0, a); b.place(a.x, a.y, a.z); },
  anim(b, dt) { if (b.pos.y < 20) b.pos.y = 22; b.mem.st = smooth(.2, .9, Math.sin(b.t * .18 + (b.mem.v0 ?? (b.mem.v0 = -b.t * .18)))); this.legs(b); },
  legs(b) { // 0 = sitting with legs over the edge, 1 = standing on the roof
    const m = b.mem, st = m.st, o = m.legO || (m.legO = [0, 1].map(i => ({ pole: [0, 1, .5], split: .2, bend: 'joint' }))), up = smooth(.42, 1, st); b.hOff = up * 22.5; b.basis();
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, k = smooth(i * .2, .25 + i * .2, st), C = b.chain(b.tpl.u.legs[i]), sw = Math.sin(b.t * (i ? .8 : .67) + i * 2); b.toWorld(s, .9 + b.hOff, -1.5, a); b.toWorld(lerp(s * 1.9, s * 1.6, k), lerp(-19.5, .35, k) + Math.sin(k * Math.PI) * 4, lerp(3 + sw * 1.5, -.6, k) + Math.sin(k * Math.PI) * 5, F); o[i].split = lerp(.2, .48, k); o[i].pole[0] = s * k * .25; b.limb(a, F, 26, C.pts, 15, o[i], b.t, C.c); }
  },
  think(b, dt) { const m = b.mem; b.target.copy(G.camera.position); if (G.player.fuses >= 3 && m.st < 1 && playing()) { if (!m.cr) { m.cr = 1; G.sfx('groan', b.pos, { pitch: .5, loud: 1.5, dist: 200 }); } const o = m.st; m.st = Math.min(1, m.st + dt / 15 * (.3 + 1.4 * Math.max(0, Math.sin(b.t * 2.2)))); if (Math.floor(o * 6) !== Math.floor(m.st * 6)) G.sfx('bones', b.pos, { pitch: .5, loud: 1.2, dist: 160 }); } this.legs(b); },
};
const F = V();

// ================= 6. THE MILE =================
// Torsos threaded end to end, walking on their arms round and round a tower. The ripple of hands runs the wrong way.
const MN = 42, ML = 48, mile = {
  id: 'mile', name: 'The Mile', blurb: 'Every person in the building, in single file, still looking for the stairs.', kind: 'heights', count: 1, wake: 0, voice: 'chitter', seeAt: 170,
  tpl() {
    const T = new Tpl(66); T.H = 30; const root = T.bone(-1, [0, 0, 0]), NT = 13, tor = t => { const f = (t * NT) % 1; return f; };
    const C = T.chain(root, [0, 0, 0], MN, ML, t => { const f = tor(t); return (.38 + .36 * smooth(.25, .6, f) * smooth(1, .88, f) + .1 * Math.exp(-((f - .1) ** 2) * 90)) * (.45 + .55 * smooth(0, .1, t)); }, { mode: 'free', sides: 8, sub: 3 }), bx = T.binds[C.ids[0]][0], seg = ML / (MN - 1), arms = [], at = y => C.ids[clamp(Math.round(y / seg), 0, MN - 1)];
    for (let i = 1; i < MN - 1; i++) for (const s of [-1, 1]) { const y = i * seg, o = T.bone(C.ids[i], [bx + s * .5, y, .1]), k = .85 + T.r() * .4, j = T.r() * .5; limb(T, o, [bx + s * .4, y, .1], [bx + s * (1.5 * k), y + .25 - j, .75 * k], [bx + s * 2.25 * k, y - .1, -.75], .17, { k: 3, f: .65, sides: 4, fs: 3, seg: 3 }); arms.push({ b: o, i, s }); }
    for (let k = 0; k < NT; k++) { const y0 = (k + .62) / NT * ML; for (let j = 0; j < 4; j++) for (const s of [-1, 1]) { const y = y0 + j * .33 - .35, r = j > 2 ? .6 : .68, b = at(y); T.tube(b, [[bx + s * .05, y + .1, r + .02], [bx + s * .42, y + .02, r * .82], [bx + s * (r + .03), y - .16, .05]], .05, .035, { sides: 3, seg: 3, tint: 0xd8cdbd }); } }
    const end = C.ids[MN - 1]; T.face('sucker', end, [bx, ML + .5, .25], 1, { main: true, res: 24, bone: { look: 1, maxYaw: 1.5, maxPitch: 1.4, lookK: 2, rz: 1.57 } }); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) T.eye(T.head, [bx + s * (.3 + i * .17), ML + .85 + i * .12, 1.0 - i * .2], .13 - i * .02, { jitter: 1 });
    for (let k = 1; k < 5; k++) { const id = C.ids[k * 9 + 1], y = T.binds[id][1]; T.face('hollow', id, [bx - .1, y - .3, 1.05], .5, { res: 16, bone: { look: .9, maxYaw: 1, maxPitch: 1, lookK: .5 + k * .6, rz: 1.2 + k * .4, sway: .1 } }); T.tube(id, [[bx, y + .1, .5], [bx - .05, y, .8], [bx - .1, y - .25, 1]], .2, .17, { sides: 7 }); }
    const man = []; for (let i = 0; i < 4; i++) { const g = i * 1.57 + .78, x = Math.cos(g), y = Math.sin(g), o = T.bone(end, [bx + x * .5, ML + .2 + y * .4, .1]); limb(T, o, [bx + x * .5, ML + .2 + y * .4, .1], [bx + x * 1.9, ML + .6 + y * 1.4, 1], [bx + x * 1.2, ML + .9 + y, 2.6], .15, { k: 5, f: .8 }); man.push(o); }
    T.u = { C, arms, man }; return done(T, skin({ a: 0xa2978a, b: 0x362c27, freq: 2.6, fogCap: .8, vein: .5, rough: .5, pupil: .14 }));
  },
  frames(it, p, N) { // belly always to the wall: X = up the wall, Y = along the body, Z = out into the street
    for (let i = 0; i < N; i++) { d.copy(p[Math.min(i + 1, N - 1)]).sub(p[Math.max(i - 1, 0)]).normalize(); a.copy(UP).addScaledVector(d, -d.y).normalize(); c.crossVectors(a, d); const I = it.ids[i], w = this.bones[I].matrixWorld; this.bp[I].copy(p[i]); w.makeBasis(a, d, c); this.bq[I].setFromRotationMatrix(w); w.setPosition(p[i]); }
  },
  path(m, s, o) { // point s metres round the tower, corners cut, height breathing up and down
    const r = m.r, k = 1.45, w = r.x1 - r.x0 + 2 * k, h = r.z1 - r.z0 + 2 * k, per = 2 * (w + h); o.set(0, 0, 0);
    for (let j = -1; j <= 1; j += 2) { let t = (((s + j * .9) % per) + per) % per, x, z; if (t < h) { x = r.x1 + k; z = r.z0 - k + t; } else if ((t -= h) < w) { x = r.x1 + k - t; z = r.z1 + k; } else if ((t -= w) < h) { x = r.x0 - k; z = r.z1 + k - t; } else { t -= h; x = r.x0 - k + t; z = r.z0 - k; } o.x += x / 2; o.z += z / 2; }
    o.y = lerp(m.y0, m.y1, .5 + .5 * Math.sin(s / m.turn + m.ph)); return o;
  },
  lay(b, dt, go) {
    const m = b.mem, { C, arms, man } = b.tpl.u, p = b.chain(C).pts, o = m.pose || (m.pose = {}), seg = ML / (MN - 1); b.frames = this.frames; m.sp = damp(m.sp ?? go, go, 3, dt); m.s += m.sp * dt; m.ft = (m.ft || 0) + dt * (1.2 + m.sp * 3.4);
    for (let i = 0; i < MN; i++) { const back = (MN - 1 - i) * seg; this.path(m, m.s - back, p[i]); p[i].y += Math.sin(i * .55 - m.ft * .7) * .28; } b.pos.copy(p[0]); b.yaw = 0;
    for (const A of arms) { const f = A.i * .62 + m.ft * 1.6 + (A.s > 0 ? 1.6 : 0), g = Math.sin(f), v = o[A.b] || (o[A.b] = [0, 0, 0]); v[2] = g * .5 * A.s; v[1] = -A.s * Math.max(0, Math.cos(f)) * .5; }
    for (let i = 0; i < 4; i++) { const v = o[man[i]] || (o[man[i]] = [0, 0, 0]), g = Math.sin(b.t * (3 + i) + i * 2); v[0] = g * .25; v[1] = Math.cos(b.t * (2.3 + i * .6)) * .25; }
  },
  spawn(b) {
    const list = []; for (const r of city().roofs) { const w = r.x1 - r.x0, h = r.z1 - r.z0; if (r.h < 22 || w < 9 || h < 9) continue; let lo = 5; for (const o of city().roofs) if (o !== r && o.x0 < r.x1 + 3.5 && o.x1 > r.x0 - 3.5 && o.z0 < r.z1 + 3.5 && o.z1 > r.z0 - 3.5) lo = Math.max(lo, o.h + 3); if (r.h - lo < 7) continue; const p = G.player.pos, x = clamp(p.x, r.x0, r.x1), z = clamp(p.z, r.z0, r.z1); list.push({ r, lo, x: x + Math.sign(p.x - x) * 3, y: r.h * .7, z: z + Math.sign(p.z - z) * 3 }); }
    if (!list.length) { const r = city().roofs.slice().sort((i, j) => j.h - i.h)[0]; list.push({ r, lo: Math.max(5, r.h - 14), x: r.x0 - 3, y: r.h, z: r.z0 - 3 }); }
    const k = best(b, list, 40, 130); Object.assign(b.mem, { r: k.r, y0: k.lo, y1: Math.min(k.r.h - 2.5, k.lo + 30), s: rr(0, 80), ph: rr(0, 6), turn: 17, sp: 1 }); b.up.copy(UP); this.lay(b, 0, 1); b.ready = false;
  },
  // Puppet: takes the tower nearest to where it was put
  anim(b, dt) { const m = b.mem; if (!m.r && b.story && city().roofs.length) { let bd = 1e9; for (const r of city().roofs) { const w = r.x1 - r.x0, h = r.z1 - r.z0, d = Math.hypot(b.pos.x - clamp(b.pos.x, r.x0, r.x1), b.pos.z - clamp(b.pos.z, r.z0, r.z1)) + (r.h < 18 || w < 9 || h < 9 ? 200 : 0); if (d < bd) { bd = d; m.r = r; } } Object.assign(m, { y0: 5, y1: Math.min(m.r.h - 2.5, 32), s: rr(0, 80), ph: 0, turn: 17 }); } if (!m.r) Object.assign(m, { r: { x0: -7, x1: 7, z0: -7, z1: 7 }, y0: 6, y1: 26, s: 60, ph: 0, turn: 17 }); this.lay(b, dt, 1.6); },
  think(b, dt) { const m = b.mem; b.target.copy(G.camera.position); m.w = (m.w || 0) - dt; if (m.w < -6) { m.w = rr(1.2, 3); } if (m.w > 0 && !m.q) { m.q = 1; if (b.dist < 80) G.sfx('chitter', b.headPos(d), { pitch: .6, dist: 110 }); } if (m.w <= 0) m.q = 0; this.lay(b, dt, m.w > 0 ? 0 : 2.2); },
};

// ================= 7. SHEETS =================
// Whole hides, arms and legs still on, with one eye left in the middle. They stop dead in the air before they fall on you.
const sheets = {
  id: 'sheets', name: 'The Laundry', blurb: 'Someone hung them out to dry. They watch the street and wait for a warm body.', kind: 'heights', count: 3, wake: 0, voice: 'screech', free: true, seeAt: 75,
  tpl() {
    const T = new Tpl(77); T.H = 7; const sp = T.bone(-1, [0, 0, 0], {}), tail = T.bone(sp, [0, 0, -1.2], { sway: .2, swayF: .7 }), W = { '-1': [sp], 1: [sp] }, X = [0, .8, 2.1, 3.3], r = T.r;
    for (const s of [-1, 1]) for (let i = 1; i < 4; i++) W[s].push(T.bone(W[s][i - 1], [s * X[i], 0, .8], {}));
    const half = v => .75 + 3.6 * Math.exp(-(((v - .25) / .1) ** 2)) + 1.5 * Math.exp(-(((v - .9) / .09) ** 2)) + .12 * Math.sin(v * 47) - .55 * smooth(.08, 0, v), NU = 26, NV = 22;
    for (const side of [1, -1]) { const o = T.P.length / 3; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const v = j / NV, u = i / NU * 2 - 1, h = half(v), x = u * h, z = 2.5 - v * 5.2 - .5 * Math.abs(x) * .3 + .12 * Math.sin(x * 9), s = x < 0 ? -1 : 1, ax = Math.abs(x); let k = 0; while (k < 2 && ax > X[k + 1]) k++; let i0 = W[s][k], i1 = W[s][k + 1], w = clamp((ax - X[k]) / (X[k + 1] - X[k])); if (v > .5) { i0 = sp; i1 = tail; w = smooth(.5, .75, v); } const y = .05 * Math.sin(x * 4 + z * 3) + .18 * Math.exp(-(x * x) * 2) * (v < .6 ? 1 : .3), nx = .3 * Math.cos(x * 4 + z * 3), g = .55 + .45 * r(), ed = .35 + .65 * smooth(1, .82, Math.abs(u)); T.vert(x, y + side * .012, z, nx * side, side, .2 * side, g * ed, g * ed * (side < 0 ? .72 : .95), g * ed * (side < 0 ? .68 : .9), 0, null, i0, i1, w); }
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const q0 = o + j * (NU + 1) + i, q1 = q0 + 1, q2 = q0 + NU + 1, q3 = q2 + 1; side > 0 ? T.I.push(q0, q2, q1, q1, q2, q3) : T.I.push(q0, q1, q2, q1, q3, q2); } }
    for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) T.tube(W[s][i], [[s * X[i], .06, .9], [s * (X[i + 1] + .05), .05, 1.05 - i * .12]], .075 - i * .015, .06 - i * .015, { sides: 5, tint: 0x6b5a50 }); // the empty glove at the end of each arm
      for (let i = 0; i < 5; i++) { const g = (i - 2) * .32; T.chain(W[s][3], [s * 4.15, 0, .6 + g * .5], 5, 1.1, t => .06 * (1 - t * .5), { sides: 4, dir: [s, -.35, g * .8], amp: .25, freq: 1.1, drag: .05 }); } T.chain(tail, [s * 1.9, 0, -2.3], 8, 4.2, t => .1 * (1 - t * .75), { sides: 4, dir: [s * .2, -.3, -1], amp: .3, freq: .8, drag: .05 }); }
    for (let i = 0; i < 4; i++) T.chain(tail, [(i - 1.5) * .5, 0, -2.4], 9, 4.5 + 2 * r(), t => .08 * (1 - t * .7), { sides: 4, dir: [0, -.35, -1], amp: .28, freq: .6 + i * .13, drag: .05, tint: 0x9a5a50 });
    // what is left of the face, slack and empty, and the eye that is not its own
    T.face('weep', sp, [0, -.05, 2.35], .48, { res: 28, main: true, bone: { rx: .5, look: .3, twitch: .15 } }); const soc = T.bone(sp, [0, -.12, .55], { rx: .95 }); T.blob(soc, [['s', 0, -.12, .6, .56, .1], ['-e', 0, -.12, 1.12, .42, .34, .4, .08]], { res: 24 }); T.eye(soc, [0, -.12, .72], .44, { jitter: 1 });
    T.u = { W }; return done(T, skin({ a: 0xb09a86, b: 0x4a342c, freq: 2.4, fogCap: .78, vein: 1, rough: .5, pupil: .26, iris: 0xa07a20 }));
  },
  spawn(b) { const i = b.index || 0; Object.assign(b.mem, { th: i * 2.1 + R(), dive: 0, next: 12 + i * 7 + rr(0, 8), c: V(), fold: 0, y: 14 + i * 3, old: V() }); b.up.copy(UP); b.scale = .95; this.goal(b, d, 1); b.mem.c.copy(d); b.place(d.x, b.mem.y, d.z); b.mem.old.copy(b.pos); },
  goal(b, o, far = 0) { // centre of its beat: on the player's street, a little ahead
    const p = G.player.pos, i = b.index || 0, k = far ? 62 : 16 + i * 10, sx = -Math.sin(G.player.yaw), sz = -Math.cos(G.player.yaw); b.mem.ns = Math.abs(roadOff(p.x)) <= Math.abs(roadOff(p.z)); if (b.mem.ns) o.set(Math.round(p.x / P) * P, 0, clamp(p.z + (sz < 0 ? -k : k), -L, L)); else o.set(clamp(p.x + (sx < 0 ? -k : k), -L, L), 0, Math.round(p.z / P) * P); return o;
  },
  wings(b, dt) { const m = b.mem, o = m.pose || (m.pose = {}), W = b.tpl.u.W, fl = m.stall > 0 ? 0 : 1; for (const s of [-1, 1]) for (let i = 1; i < 4; i++) { const v = o[W[s][i]] || (o[W[s][i]] = [0, 0, 0]), w = Math.sin(b.t * 5.2 - i * 1.1 + (s > 0 ? .5 : 0)); v[2] = s * (lerp(w * (.16 + i * .1) * fl + .05, -1.05 + (m.stall > 0 ? (R() - .5) * .1 : 0), m.fold)); v[0] = Math.cos(b.t * 3.1 - i) * .2 * (1 - m.fold); } },
  anim(b, dt) { const m = b.mem; if (b.pos.y < 1) b.pos.y = 4; m.fold = smooth(.55, .9, Math.sin(b.t * .8)); m.stall = 0; b.pitch = m.fold * .9; this.wings(b, dt); },
  think(b, dt) {
    const m = b.mem, p = G.player.pos; b.target.copy(G.camera.position); m.next -= dt; m.old.copy(b.pos); m.stall = 0;
    if (m.dive === 0) { // lurching circuit above the street
      this.goal(b, d); c.copy(d).sub(m.c); const k = c.length(); if (k > 1) m.c.addScaledVector(c, Math.min(5 * dt, k) / k); const pulse = .25 + 1.5 * Math.max(0, Math.sin(b.t * 1.9 + b.index)) ** 2; m.th += dt * .42 * pulse; const A = Math.cos(m.th) * 26, B = Math.sin(m.th) * 6; d.set(m.c.x + (m.ns ? B : A), m.y + Math.sin(m.th * 2.3) * 2, m.c.z + (m.ns ? A : B));
      for (const s of solidsNear(b.pos.x, b.pos.z)) if (b.pos.x > s.x0 - 3 && b.pos.x < s.x1 + 3 && b.pos.z > s.z0 - 3 && b.pos.z < s.z1 + 3 && s.h > 8 && s.h + 4 > d.y && !(s.y0 > d.y)) d.y = s.h + 4; // over roofs, never through them
      b.pos.lerp(d, 1 - Math.exp(-1.6 * dt)); m.fold = damp(m.fold, 0, 4, dt); b.pitch = damp(b.pitch, 0, 3, dt); b.hunting = false;
      if (m.next <= 0) { const far = Math.hypot(b.pos.x - p.x, b.pos.z - p.z); playerEye(eye); if (free() && !G.player.car && far > 7 && far < 38 && b.pos.y < 30 && !sheltered() && !flareNear({ pos: p }, 12) && !G.beasts.some(x => x.def === b.def && x.mem.dive) && los(eye, b.pos)) { m.dive = 1; m.t = 1.1; b.hunting = true; m.aim = (m.aim || V()).copy(p); G.sfx('screech', b.pos, { pitch: 1.5, loud: 1.2, dist: 90 }); } else m.next = 1.5; }
    } else if (m.dive === 1) { // hangs in the air, quite still, folding
      m.stall = 1; m.t -= dt; m.fold = damp(m.fold, .75, 5, dt); m.aim.copy(p); b.pitch = damp(b.pitch, .8, 5, dt); face(b, a.set(p.x - b.pos.x, 0, p.z - b.pos.z), 8, dt); if (m.t <= 0) { m.dive = 2; m.t = 2.6; }
    } else if (m.dive === 2) { // falls. It can only steer a little: run and it misses
      m.t -= dt; m.fold = damp(m.fold, 1, 8, dt); a.set(p.x - m.aim.x, 0, p.z - m.aim.z); const k = a.length(); if (k > .01) m.aim.addScaledVector(a, Math.min(4.4 * dt, k) / k); d.set(m.aim.x, p.y + 1.1, m.aim.z).sub(b.pos); const D = d.length(); d.divideScalar(D || 1); b.pos.addScaledVector(d, Math.min(19 * dt, D)); b.pitch = damp(b.pitch, Math.asin(clamp(-d.y, -1, 1)), 9, dt); face(b, d, 8, dt);
      if (b.pos.distanceTo(c.set(p.x, p.y + 1.1, p.z)) < 1.5 && free()) { G.hurt(1, b); m.dive = 3; } else if (D < .8 || m.t <= 0 || sheltered() || flareNear(b, 11)) { m.dive = 3; G.sfx('land', b.pos, { pitch: 1.6, loud: .6 }); } if (m.dive === 3) { m.t = 2.2; b.hunting = false; m.next = rr(40, 70); for (const x of G.beasts) if (x.def === b.def && x !== b) x.mem.next = Math.max(x.mem.next, 14); }
    } else { m.t -= dt; m.fold = damp(m.fold, 0, 3, dt); b.pitch = damp(b.pitch, -.9, 4, dt); b.pos.y += 8 * dt; b.pos.x += Math.sin(b.yaw) * 5 * dt; b.pos.z += Math.cos(b.yaw) * 5 * dt; collide(b.pos, 1.5, 99, b.pos.y); if (m.t <= 0) m.dive = 0; }
    b.vel.copy(b.pos).sub(m.old).divideScalar(dt || 1); if (b.vel.lengthSq() > 900) b.vel.setLength(30); if (!m.dive && b.vel.x ** 2 + b.vel.z ** 2 > .3) { const y = b.yaw; face(b, b.vel, 2.5, dt); b.roll = damp(b.roll, clamp(-angDiff(y, b.yaw) / (dt || 1), -1, 1) * .6, 3, dt); } else b.roll = damp(b.roll, 0, 4, dt); this.wings(b, dt);
  },
};

// ================= 8. NEST =================
const nest = {
  id: 'nest', name: 'The Clothesline', blurb: 'Keep moving when you walk under it. The hand is slow, but it only needs a moment.', kind: 'heights', count: 1, wake: 0, voice: 'weep', seeAt: 110,
  tpl() {
    const T = new Tpl(88), r = T.r; T.H = 9; const root = T.bone(-1, [0, 0, 0], { sway: .05, swayF: .13 }), S = [['e', 0, 0, 0, 1.5, 1.05, 1.1, .4]], K = [root]; for (let i = 0; i < 3; i++) K.push(T.bone(root, [(i - 1) * 1.3, (i % 2) * .4, 0], { sway: .09, swayF: .2 + i * .13, twitch: .05 }));
    for (let i = 0; i < 13; i++) { const g = r() * 6.28, h = r() * 6.28, l = 1.3 + r() * .9, x = Math.cos(g) * l * 1.3, y = Math.sin(g) * l * .75, z = Math.sin(h) * 1, w = .2 + r() * .14; S.push(['c', x, y, z, -x * (.4 + r() * .5) + r() - .5, -y * r() + r() - .5, -z, w * 1.15, w, .1]); } S.push(['c', -3, .9, 0, 3, .8, 0, .2, .2, .3]);
    T.blob(K, S, { res: 44 });
    for (let i = 0; i < 22; i++) { const g = i / 22 * 6.283 + r() * .3, x = Math.cos(g) * 1.9, y = Math.sin(g) * .9 - .1, z = (r() - .5) * 1.6, o = T.bone(K[1 + i % 3], [x, y, z], { twitch: i % 2 ? .28 : 0, sway: .12, swayF: .3 + r() * .5 }), l = 1.1 + r() * .7, kx = Math.cos(g) * 1, ky = Math.sin(g) * .6 + .5 * (r() - .3); limb(T, o, [x * .75, y * .75, z * .6], [x + kx * l, y + ky * l, z + (r() - .5) * 1.5], [x + kx * l * (.9 + r() * .6) + (r() - .5), y + ky * l * .6 - .9 - r() * 1.1, z + (r() - .5) * 2.2], .17 + r() * .06, { k: 4, f: .55 }); }
    const faces = ['weep', 'hollow', 'blank', 'hollow']; for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1, f = i < 2 ? 1 : -1, x = s * (.55 + .5 * (i > 1)), y = -.35 + .35 * (i % 3), h = T.face(faces[i], K[1 + i % 3], [x, y, f * 1.25], .46, { res: 20, bone: { ry: f > 0 ? 0 : Math.PI, rz: i * 1.3 + .5, look: .8, lookK: 1 + i, twitch: .1 } }); if (i < 2) for (const q0 of [-1, 1]) T.eye(h, [x + q0 * .145, y + .04, 1.25 + .33], .06); }
    for (let i = 0; i < 7; i++) T.chain(root, [-1.8 + i * .6, -.7, (i % 3 - 1) * .5], 5, 2 + r() * 3, t => .035 * (1 - t * .6), { sides: 4, tint: 0x12100e, amp: .06, freq: .2 });
    const cords = []; for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1, ch = T.chain(K[s > 0 ? 3 : 1], [s * (1.3 + (i % 3) * .7), .5 - (i >> 1) * .22, ((i >> 1) - 2) * .35], 7, 10, t => .2 * (1 - t) ** 3 + .06 + .09 * smooth(.9, 1, t), { mode: 'free', sides: 6, tint: 0x8d5b50 }); cords.push(ch); }
    const arm = T.chain(root, [0, -.7, 0], 16, 14, t => .19 * (1 - .45 * t) * (1 + .35 * (Math.exp(-((t - .3) ** 2) * 500) + Math.exp(-((t - .55) ** 2) * 500) + Math.exp(-((t - .8) ** 2) * 500))), { mode: 'free', sides: 9 }); T.hand(arm, { n: 7, len: 1.5, r: .055, spread: .95, curl: .9 });
    T.u = { cords, arm }; return done(T, skin({ a: 0xa39283, b: 0x2c2320, freq: 2.6, fogCap: .8, vein: .8, rough: .42, pupil: .12 }));
  },
  spawn(b) {
    const W = city().walls.filter(w => w.h > 13 && w.w > 7), list = []; for (const w of W) { if (w.nx + w.nz < 0) continue; for (const v of W) { if (v.nx !== -w.nx || v.nz !== -w.nz) continue; const gap = (v.x - w.x) * w.nx + (v.z - w.z) * w.nz, side = (v.x - w.x) * w.nz - (v.z - w.z) * w.nx; if (gap < 19 || gap > 27 || Math.abs(side) > (v.w + w.w) / 2 - 5) continue; const lo = Math.max(-w.w / 2, side - v.w / 2) + 2.5, hi = Math.min(w.w / 2, side + v.w / 2) - 2.5, u = lerp(lo, hi, R()), h = clamp(Math.min(w.h, v.h) - 2.5, 9.5, 12.5); wallPos(w, u, h, gap / 2, a); list.push({ x: a.x, y: h, z: a.z, nx: w.nx, nz: w.nz, g: gap / 2 }); } }
    if (!list.length) for (let k = -3; k < 4; k++) list.push({ x: Math.round(G.player.pos.x / P) * P, y: 11.5, z: (k + .5) * P, nx: 1, nz: 0, g: 11.5 });
    for (const k of list) { const s = k.nx ? roadOff(k.x - G.player.pos.x + 0) : roadOff(k.z - G.player.pos.z); k.near = s; } const k = best(b, list, 45, 120); b.up.copy(UP); b.yaw = Math.atan2(-k.nz, k.nx) ; b.place(k.x, k.y, k.z); this.rig(b, k.g); Object.assign(b.mem, { home: V(k.x, k.y, k.z), h: V(k.x, k.y - 3, k.z), t: 0, under: 0, cool: 2 });
  },
  rig(b, g) { b.basis(); const m = b.mem; m.an = []; for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1, k = i >> 1; m.an.push(b.toWorld(s * g, 2 - k * 1.1 + (k === 2 ? 1.5 : 0), (k - 2) * 1.6 + s * .4)); } },
  ropes(b) { const m = b.mem, { cords, arm } = b.tpl.u; // cords hum; the arm is rubber, longer than it should be
    for (let i = 0; i < 10; i++) { const p = b.chain(cords[i]).pts, A = m.an[i]; b.toWorld((i % 2 ? 1 : -1) * 2, .2, 0, a); for (let j = 1; j < 7; j++) { const t = j / 6; p[j].lerpVectors(a, A, t); p[j].y += -Math.sin(t * Math.PI) * (.35 + .1 * (i % 4)) + Math.sin(b.t * 17 + i + j * 2) * .035 * (1 - t); } }
    const p = b.chain(arm).pts; a.copy(b.pos); a.y -= .7; for (let j = 1; j < 16; j++) { const t = j / 15, w = Math.sin(t * Math.PI); p[j].lerpVectors(a, m.h, t); p[j].x += lerp(0, a.x - m.h.x, .35 * w) + Math.sin(t * 8 + b.t * 1.3) * .32 * w; p[j].z += lerp(0, a.z - m.h.z, .35 * w) + Math.cos(t * 7 - b.t * 1.1) * .32 * w; } },
  anim(b, dt) { const m = b.mem; if (b.pos.y < 2) b.pos.y = 11; if (!m.an) { this.rig(b, 11.5); m.h = V(); } m.h.set(b.pos.x + Math.sin(b.t * .5), lerp(7.5, 2.1, smooth(-.5, .6, Math.sin(b.t * .4))), b.pos.z + Math.cos(b.t * .6)); this.ropes(b); },
  think(b, dt) {
    const m = b.mem, p = G.player.pos; b.target.copy(G.camera.position); m.cool -= dt; const D = Math.hypot(p.x - m.home.x, p.z - m.home.z), on = free() && m.cool <= 0 && D < 13 && !flareNear({ pos: m.h }, 7); b.pos.y = m.home.y + Math.sin(b.t * .6) * .12 - (on ? .5 : 0); b.timeScale = damp(b.timeScale, on ? .25 : 1, 3, dt); m.sl = (m.sl || b.t) + dt; // everything else goes quiet while the hand is out
    const gx = on ? p.x : m.home.x, gz = on ? p.z : m.home.z, hd = Math.hypot(p.x - m.h.x, p.z - m.h.z), gy = on ? p.y + (hd < 2.5 ? (G.player.crouch ? 1.9 : 2.15) : 3.3) : m.home.y - (D < 40 ? 4.5 : 2.6); a.set(gx - m.h.x, 0, gz - m.h.z); const k = a.length(); if (k > .01) m.h.addScaledVector(a, Math.min((on ? 2.7 : 1.6) * dt, k) / k); m.h.y += clamp(gy + Math.sin(m.sl * 2.1) * .12 - m.h.y, -2.6 * dt, 3.5 * dt);
    if (on && !m.w) { m.w = 1; G.sfx('weep', b.pos, { pitch: .7 }); } if (!on) m.w = 0; const under = on && hd < 1.25 && m.h.y < p.y + 4; m.under = under ? m.under + dt : Math.max(0, m.under - dt * 2); b.hunting = false; if (under && m.under > .25 && !m.cr) { m.cr = 1; G.sfx('crack', m.h); } if (!under) m.cr = 0;
    if (m.under > 1.2) { m.under = 0; m.cool = 6; G.hurt(1, b); } this.ropes(b);
  },
};

export const DEFS = [facade, peeker, tenants, mile, nest, sheets, seam, sitter];
