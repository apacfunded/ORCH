// GIANTS (walk the road grid, hunt by sight, sound and searchlight) and COLOSSI (titans outside the city that never reach you).
import { THREE, G, P, L, clamp, lerp, damp, smooth, angDiff, los, roadOff } from './core.js';
import { Tpl, skin } from './beast.js';
import { patrol, senses, distP, playerEye, flareNear, mayHunt, face } from './ai.js';
import { own, ease, toLocal, ahead, lock, strand, zone, finishZones } from './rig.js';
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos, R = Math.random, V3 = () => new THREE.Vector3();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ma = new THREE.Matrix4(), ea = new THREE.Euler(), zero = V3(), v = V3(), w = V3(), e = V3(), c1 = V3(), c2 = V3();

// ---------- shared helpers ----------
// Per-instance extra bone rotation [rx,ry,rz] (see Beast.pose).
const pose = (b, i) => { const p = b.mem.pose || (b.mem.pose = {}); return p[i] || (p[i] = [0, 0, 0]); };
const isHot = b => { const s = b.mem.s; return s === 'notice' || s === 'chase' || s === 'wind'; };
// 1 at the moment a strike lands, fading out: drives the slam poses.
const slam = b => Math.exp(-2.2 * (G.t - (b.mem.hitT ?? -99)));
// Rotate (pitch, then yaw) and move every vertex added since vertex v0, so parts can be sculpted facing +z at the origin.
function put(T, v0, yaw, x, y, z, pitch = 0) {
  const c = cos(yaw), s = sin(yaw), cp = cos(pitch), sp = sin(pitch);
  for (const A of [T.P, T.N]) for (let i = v0 * 3; i < A.length; i += 3) { const X = A[i], Y = A[i + 1] * cp - A[i + 2] * sp, Z = A[i + 1] * sp + A[i + 2] * cp; A[i] = X * c + Z * s; A[i + 1] = Y; A[i + 2] = -X * s + Z * c; if (A === T.P) { A[i] += x; A[i + 1] += y; A[i + 2] += z; } }
}
const scale = (list, S) => list.map(a => a.map(q => typeof q === 'number' ? q * S : q));
// Turn a bone toward a world point by writing its pose: k speed, ly/lp yaw and pitch limits.
function aim(b, bone, at, k, dt, ly = 1.2, lp = .9) {
  const a = pose(b, bone), B = b.bp[bone], dx = at.x - B.x, dz = at.z - B.z, f = 1 - Math.exp(-k * dt);
  a[1] += (clamp(angDiff(b.yaw, Math.atan2(dx, dz)), -ly, ly) - a[1]) * f; a[0] += (clamp(Math.atan2(B.y - at.y, Math.hypot(dx, dz)), -lp, lp) - a[0]) * f;
}
// Fixed eyes that roll on their own; when locked the first stares at the target and the others keep slipping away.
function rollEyes(b, eyes, dt, lock) {
  const st = b.mem.ey || (b.mem.ey = eyes.map(() => ({ n: 0, y: 0, p: 0, free: true })));
  for (let i = 0; i < eyes.length; i++) { const s = st[i], a = pose(b, eyes[i]);
    if (G.t > s.n) { s.free = !lock || i > 0 && R() < .3; s.y = (R() - .5) * 2.2; s.p = (R() - .6) * 1.3; s.n = G.t + (s.free ? (lock ? .2 + R() * .5 : .3 + R() * 2.4) : 1.5 + R() * 3); }
    if (s.free) { const f = 1 - Math.exp(-13 * dt); a[0] += (s.p - a[0]) * f; a[1] += (s.y - a[1]) * f; } else aim(b, eyes[i], b.target, 15, dt, 1.1, .8); }
}
// A shaped head on the end of a chain (off = offset in the tip's frame, in head radii; +y runs along the chain).
function tipFace(T, c, type, Rr, off, opts) { const b = T.face(type, c.ids[c.n - 1], [0, T.H + 5, 0], Rr, { main: true, ...opts }); T.items.find(i => i.k === 'b' && i.i === b).off = off.map(q => q * Rr); return b; }
// Footfall: sound, screen shake by distance, and a dip the gait can use.
const stepFx = (loud, shake, pitch = 1, gap = .2, far = 70, extra = null) => function (foot) {
  if (G.t - (this._st || 0) < gap) return; this._st = G.t; this.mem.dip = 1; G.sfx('stepgiant', foot, { loud, pitch: pitch * (.85 + R() * .3), dist: far * 2.2 }); if (extra) G.sfx(extra, foot, { loud: .8, pitch: .55 + R() * .2, dist: 90 });
  if (G.state === 'play') G.shake = Math.max(G.shake, shake * clamp(1 - (this.dist ?? 99) / far));
};
const faceTo = (b, p, k, dt) => face(b, v.set(p.x - b.pos.x, 0, p.z - b.pos.z).normalize(), k, dt);

// Put a giant one block off a crossing 90-150 m away, preferably on the player's own street and ahead, walking in to cross it.
function roadSpawn(b) {
  const p = G.player.pos, fx = -sin(G.player.yaw), fz = -cos(G.player.yaw), px = Math.round(p.x / P), pz = Math.round(p.z / P); let best = [0, 0], bs = -1e9;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const x = i * P, z = j * P, d = Math.hypot(x - p.x, z - p.z); if (d < 75 || d > 190) continue;
    let s = R() * 2.5 + (d > 90 && d < 150 ? 3 : 0) + (i === px || j === pz ? 3 : 0) + ((x - p.x) * fx + (z - p.z) * fz > 0 ? 1.5 : 0);
    for (const o of G.beasts) if (o !== b && o.def.kind === 'giant' && Math.hypot(o.pos.x - x, o.pos.z - z) < 75) s -= 4;
    if (s > bs) { bs = s; best = [i, j]; } }
  const [i, j] = best, ax = i === px ? 0 : j === pz ? 1 : R() < .5 ? 0 : 1; let sg = R() < .5 ? -1 : 1; if (Math.abs((ax ? j : i) + sg) > 4) sg = -sg; const off = 18 + R() * 32;
  b.place(i * P + (ax ? 0 : sg * off), 0, j * P + (ax ? sg * off : 0)); b.yaw = ax ? (sg > 0 ? Math.PI : 0) : sg > 0 ? -Math.PI / 2 : Math.PI / 2;
  b.mem.node = { x: i, z: j }; b.mem.from = { x: i + (ax ? 0 : sg), z: j + (ax ? sg : 0) }; b.mem.lane = 0; b.hOff = b.pitch = b.roll = 0; b.timeScale = 1;
}
// Follow the player along roads only. On the player's own street it walks straight at them; otherwise crossing to crossing.
function chaseMove(b, sp, dt, hold) {
  const p = G.player.pos, m = b.mem, ex = Math.abs(roadOff(b.pos.z)) < 3 && Math.abs(p.z - b.pos.z) < 12, ez = Math.abs(roadOff(b.pos.x)) < 3 && Math.abs(p.x - b.pos.x) < 12;
  if (!ex && !ez) return patrol(b, sp, dt, { toward: p, giant: true, turn: 2.2 });
  m.node = null; const dx = ex ? p.x - b.pos.x : 0, dz = ex ? 0 : p.z - b.pos.z, far = Math.abs(dx + dz); v.set(Math.sign(dx), 0, Math.sign(dz)); if (far > .5) face(b, v, 2.2, dt);
  if (far > hold) { b.vel.copy(v).multiplyScalar(sp); b.pos.addScaledVector(b.vel, dt); } else b.vel.set(0, 0, 0);
  if (ex) b.pos.z = damp(b.pos.z, Math.round(b.pos.z / P) * P, 2, dt); else b.pos.x = damp(b.pos.x, Math.round(b.pos.x / P) * P, 2, dt);
  b.pos.x = clamp(b.pos.x, -L, L); b.pos.z = clamp(b.pos.z, -L, L);
}
// Giant brain. b.mem.s: roam -> notice -> chase -> wind (0.8 s telegraph) -> rest (4 s) ; stare while a flare burns.
// o: {speed(b,run,dt), eyeH, sight, lit(b) seen by other means, near(b) attack distance, hitAt, hitR, hold, turn, onNotice}
function brain(b, dt, o) {
  const m = b.mem, pl = G.player, d = distP(b), go = s => { m.s = s; m.t = 0; }; m.s ??= 'roam'; m.t = (m.t || 0) + dt; m.cool = (m.cool || 0) - dt;
  if (m.s !== 'stare' && m.s !== 'wind') { const f = flareNear(b, 34); if (f) { go('stare'); m.fx = f; b.hunting = false; G.sfx(b.def.voice, b.pos, { pitch: .7 }); } }
  const can = m.cool <= 0 && m.s !== 'stare' && (senses(b, { sight: o.sight ?? 55, hear: 1.4, eyeH: o.eyeH ?? 14 }) || !!(o.lit && o.lit(b))), near = () => o.near ? o.near(b) : d;
  if (m.s === 'roam') {
    b.hunting = false; b.reach = damp(b.reach, 0, 3, dt);
    if (can && mayHunt(b)) { go('notice'); b.vel.set(0, 0, 0); G.sfx(b.def.voice, b.pos, { loud: 1 }); o.onNotice && o.onNotice(b); return; }
    // two giants never share a crossing: the later one turns back the way it came
    if (m.node && m.from && (m.swap = (m.swap || 0) - dt) < 0) for (const g of G.beasts) { if (g === b) break; if (g.def.kind !== 'giant') continue; const dx = g.pos.x - b.pos.x, dz = g.pos.z - b.pos.z; if (dx * dx + dz * dz < 600 && dx * (m.node.x * P - b.pos.x) + dz * (m.node.z * P - b.pos.z) > 0) { const n = m.node; m.node = m.from; m.from = n; m.swap = 5; break; } }
    patrol(b, o.speed(b, false, dt), dt, { giant: true, turn: o.turn ?? .9 });
    const a = b.yaw + sin(G.t * .21 + b.index * 2) * 1.3; b.target.set(b.pos.x + sin(a) * 45, 2, b.pos.z + cos(a) * 45);
    if ((m.call = (m.call ?? 5 + R() * 12) - dt) < 0) { m.call = 10 + R() * 16; G.sfx(b.def.voice, b.pos, { loud: .7, pitch: .8 }); }
    // nobody has seen it for a long time: come back to the far end of the player's street
    m.far = d > 150 || !b.onScreen ? (m.far || 0) + dt : 0; if (m.far > 50 && d > 110 && !b.onScreen && G.state === 'play') { b.mem = {}; roadSpawn(b); }
  } else if (m.s === 'notice') { b.hunting = true; b.vel.set(0, 0, 0); b.target.copy(G.camera.position); faceTo(b, pl.pos, 1.5, dt); if (m.t > (o.noticeT ?? 1.3)) { go('chase'); m.lost = 0; } }
  else if (m.s === 'chase') {
    b.hunting = true; b.target.copy(G.camera.position); b.reach = damp(b.reach, 0, 3, dt); m.lost = can ? 0 : m.lost + dt;
    if (m.lost > 8 || G.state !== 'play') { go('roam'); m.cool = 3; m.node = null; b.hunting = false; return; }
    chaseMove(b, o.speed(b, true, dt), dt, o.hold ?? 3);
    if (near() < (o.hitAt ?? 9) && !pl.hidden) { go('wind'); G.sfx(b.def.voice, b.pos, { loud: 1, pitch: 1.35 }); }
  } else if (m.s === 'wind') {
    b.hunting = true; b.target.copy(G.camera.position); b.reach = damp(b.reach, 1, 7, dt); if (m.t < .6 && !o.near) chaseMove(b, 4.5, dt, 3); else { b.vel.set(0, 0, 0); faceTo(b, pl.pos, 2.5, dt); } // leans in: walk away and it misses
    if (m.t > .8) { m.hitT = G.t; G.shake = Math.max(G.shake, .8 * clamp(1.3 - d / 30)); G.sfx('stepgiant', b.pos, { loud: 1.3, pitch: .6 }); if (near() < (o.hitR ?? 7) + (pl.car ? 1 : 0) && !pl.hidden && G.state === 'play') G.hurt(1, b); go('rest'); }
  } else if (m.s === 'rest') { b.hunting = false; b.vel.set(0, 0, 0); b.reach = damp(b.reach, 0, 2, dt); if (m.t > 4) { if (can) { go('chase'); m.lost = 0; } else { go('roam'); m.node = null; } } }
  else { b.hunting = false; b.vel.set(0, 0, 0); b.reach = damp(b.reach, 0, 3, dt); b.target.copy(m.fx.pos); faceTo(b, m.fx.pos, 1.2, dt); if (!G.flares.includes(m.fx) || m.t > 14) { go('roam'); m.cool = 2.5; } }
}
// init(b) makes any of them ready as a puppet (S.actor): footfalls by size, and step height that fits a scaled body.
const giant = (d, loud, shake, pitch, gap, extra) => ({ kind: 'giant', count: 1, wake: 0, init(b) { const k = Math.min(1, b.scale * 1.3); b.onStep = stepFx(loud * k, shake * k * k, pitch / Math.max(k, .5), gap, 70 * k, extra); if (b.scale !== 1) own(b); }, spawn(b) { roadSpawn(b); b.onStep = stepFx(loud, shake, pitch, gap, 70, extra); }, think(b, dt) { brain(b, dt, this.o); this.anim(b, dt); }, ...d });
const FOG = .86;

// ---------- 1 bloat ----------
function bloatTpl() {
  const T = new Tpl(11); T.H = 18; const hip = T.bone(-1, [0, 8.4, 0]), head = T.HD = T.bone(hip, [0, 9, 0], { sway: .03, swayF: .09 });
  const wr = (x, y, z) => { const f = smooth(8.5, 12, y); return (.17 * sin(y * 2.3 + 1.8 * sin(x * .8 + z * .6)) + .09 * sin(x * 3.1 + y) * sin(z * 2.7)) * f + .12 * sin(x * 2.2 + z * 1.7 + y * 4) * (1 - f); };
  T.blob(head, [['e', 0, 12.3, -.3, 4.5, 4.2, 4.8, 1], ['e', .4, 15, -1.3, 3.3, 2.4, 3.5, 1.3], ['e', -1.7, 9.4, 1.4, 2.2, 1.8, 2.3, .9], ['e', 2, 9.1, .5, 2, 2, 2.2, .9], ['e', 0, 9, -1.9, 2.7, 1.7, 2.4, .9],
    ['e', -2.1, 12.9, 3.3, 2.1, 2, 1.6, .6], ['e', 2.3, 11.8, 3.5, 1.5, 1.4, 1.3, .5], ['~s', -2.1, 12.85, 4.35, 1.62, .25], ['~s', 2.35, 11.8, 4.3, 1.1, .2], ['e', .2, 10.45, 3.7, .95, .7, .8, .4], ['~e', .2, 10.45, 4.6, .5, .17, .6, .06]], { res: 40, noise: wr });
  T.EY = [T.eye(head, [-2.1, 12.85, 4.3], 1.5, { fixed: true }), T.eye(head, [2.35, 11.8, 4.28], 1, { fixed: true, tint: 0xe2d29a })];
  for (let k = 0; k < 7; k++) T.spike(head, [-.16 + k * .12, 10.45 + (k % 2 ? .13 : -.13), 4.32], [0, k % 2 ? -1 : 1, .15], .2, .05);
  T.head = T.bone(head, [0, 12.2, 3]); T.headR = 3.4;
  for (let i = 0; i < 10; i++) { const a = (i + .5) / 10 * TAU, s = sin(a), c = cos(a);
    T.chain(hip, [s * 2.3, 8.5, c * 2.1], 8, 12 + T.r() * 2.5, t => .95 * (1 - t) ** 1.3 + .13 + .35 * sin(t * 30) * t * (1 - t), { mode: 'leg', muscle: 0.12, bend: 'curve', rest: [s * (5 + T.r()), 0, c * (5 + T.r() * 1.3)], pole: [s, .8, c], stride: 4, lift: 2.4, stepT: .7, group: i % 2, wob: .07, sides: 10 }); }
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + .4; T.chain(hip, [sin(a) * 1.3, 8, cos(a) * 1.3], 5, 3.5 + T.r() * 3, t => .4 * (1 - t) + .06, { amp: .2, freq: .18, drag: .12 }); }
  return T.finish(skin({ fold: .55, crease: .8, sss: 1.5, livor: 1.1, wet: 1.3, a: 0xb9ad98, b: 0x4a3f38, freq: .55, wrinkle: 1.6, vein: .6, rough: .42, iris: 0x7a6a1e, pupil: .13, fogCap: FOG }));
}
const bloat = giant({ id: 'bloat', name: 'The Bloat', blurb: 'One eye is always on you. The other is looking for someone else.', voice: 'gurgle', tpl: bloatTpl,
  // surges: the legs pour ahead, the body follows, the head arrives last
  o: { eyeH: 12, speed: (b, run) => (run ? 6.4 : 1.9) * (.55 + .9 * Math.max(0, sin(G.t * (run ? 2.2 : 1.1) + b.index)) ** 2) },
  anim(b, dt) { const m = b.mem, T = b.tpl, sp = b.vel.length(), ac = clamp((sp - (m.ps ?? sp)) / Math.max(dt, .001), -20, 20); m.ps = sp;
    m.hv = (m.hv || 0) + (-ac * .035 - (m.hp || 0) * 7 - (m.hv || 0) * 1.3) * dt; m.hp = clamp((m.hp || 0) + m.hv * dt, -.45, .45); pose(b, T.HD)[0] = m.hp - .3 * b.reach + .5 * slam(b);
    m.h = damp(m.h || 0, -1.3 + clamp(sp * .3, 0, 2), 3, dt); b.hOff = m.h + b.reach * 2 - slam(b) * 5; b.vel.multiplyScalar(1.7); rollEyes(b, T.EY, dt, isHot(b)); } }, .8, .4, .75, .22);

// ---------- 2 mourner ----------
// A woman's crying posture under a landslide of hair: face in her hands, back heaving.
function mournerTpl() {
  const T = new Tpl(23); T.H = 25; const K = 0x121110, core = T.bone(-1, [0, 18, 0]); T.PV = []; T.ARM = [];
  zone(T, 1); T.blob(core, [['e', 0, 18.3, 0, 3.5, 5, 3.6, 1.5], ['e', 0, 21.3, -.4, 2.7, 2.7, 2.8, 1.5], ['e', 0, 14.2, .1, 2.2, 2.3, 2.2, 1.2]], { res: 20, tint: 0x0a0909, noise: (x, y, z) => .3 * sin(x * 2.3 + y) * sin(y * 1.7) * sin(z * 2.1 + x) });
  const col = () => [K, 0x1c1916, 0x0c0b0b, 0x2c2722][Math.floor(T.r() * 4)];
  // three layers of clumps on pivots (they all lift when it has you), a long living lock through each
  for (let i = 0; i < 18; i++) { const up = i < 8, a = (up ? i / 8 : (i - 8) / 10) * TAU + (up ? .2 : 0), y = up ? 21.3 : 17, rad = up ? 2.7 : 3.5, x = sin(a) * rad, z = cos(a) * rad, pv = T.bone(core, [x, y, z], { ry: a }); T.PV.push(pv);
    for (let k = 0; k < 5; k++) { const da = (k / 4 - .5) * .75 + (T.r() - .5) * .12, l = 5.5 + T.r() * 7, ln = .7 + T.r() * .6, cs = cos(a + da), sn = sin(a + da), X = x + sn * .3, Y = y + (T.r() - .5) * 2.2, Z = z + cs * .3, tw = (T.r() - .5) * 1.4;
      for (let j = 0; j < 4; j++) { const o = (T.r() - .5) * .75, q = (T.r() - .5) * .5, e = .75 + .25 * T.r(), at = (u, out) => [X + sn * (out + q * (1 - u)) + cs * (o * (1 - .8 * u) + tw * u), Y - l * e * u, Z + cs * (out + q * (1 - u)) - sn * (o * (1 - .8 * u) + tw * u)]; strand(T, [at(0, -.2), at(.12, ln * .7), at(.35, ln), at(.65, ln * .55), at(1, ln * (T.r() - .35))], .085 + .1 * T.r(), col(), () => pv, { r1: .012, belly: .5 }); } }
    lock(T, pv, [x, y, z], 4, 9 + T.r() * 6, { k: 5, r: .07, spread: .55, tint: K, dir: [0, -1, 0], local: true, amp: .1, freq: .13, drag: .08 }); }
  for (let i = 0; i < 74; i++) { const a = i * 2.39996, sn = sin(a), cs = cos(a), l = 4 + T.r() * 5, j = T.r(), at = (o, h) => [sn * o * (.9 + .2 * j), 23.6 + h, cs * o - .3]; strand(T, [at(.1 + j * .5, .1), at(1.3, .35 - j * .2), at(2.5, -1.1), at(3.25, -l * .55), at(3.4 + j, -l)], .1 + .09 * T.r(), col(), () => core, { r1: .015, belly: .3 }); }
  for (let i = 0; i < 7; i++) { const a = (i + .3) / 7 * TAU, s = sin(a), c = cos(a); T.chain(core, [s * 1.6, 13.4, c * 1.6], 6, 18, t => .3 - .2 * t + .08 * Math.exp(-((t - .5) ** 2) * 200), { mode: 'leg', bend: 'curve', rest: [s * 5.6, 0, c * 5.8], pole: [s, .5, c], stride: 3.6, lift: 1.1, stepT: .85, group: i % 2, wob: .015, sides: 5, tint: K }); }
  zone(T, 0); for (const s of [-1, 1]) { const c = T.chain(core, [s * 2.3, 17.2, 2], 8, 13, t => .36 - .17 * t + .1 * Math.exp(-((t - .5) ** 2) * 150), { mode: 'arm', hand: [s * 1.9, 11.2, 4.6], pole: [s, -.5, -.2], swing: .2, swingF: .5, follow: 2.5, muscle: .8 }); T.hand(c, { n: 5, len: 2.7, r: .1, spread: .42, curl: .8 }); const id = c.ids[7], [x, y] = T.binds[id]; T.blob(id, [['e', x, y + .35, 0, .34, .6, .2, .2]], { res: 9 }); T.ARM.push(c); }
  T.tube(core, [[0, 14.8, 1], [0, 13.6, 2.2], [0, 12.9, 2.6]], .55, .34, { tint: 0xb0a89c });
  T.face('weep', core, [0, 12.3, 2.9], 1.25, { res: 32, bone: { look: 1, lookK: 1.2, maxYaw: 1.3 }, sx: .85 }); for (const s of [-1, 1]) T.eye(T.head, [s * .39, 12.42, 3.72], .17, { jitter: 1 });
  return finishZones(T, [skin({ a: 0xcac2b4, b: 0x4a423c, freq: 2.6, wrinkle: .8, fold: .3, pore: .6, fogCap: FOG }), skin({ kind: 'hair', a: 0x6b6259, b: 0x1a1614, freq: 1.6, rough: .36, env: 1.2, wet: 1, fogCap: FOG })]);
}
const mourner = giant({ id: 'mourner', name: 'The Mourner', blurb: 'It stands over the ones it finds until they stop moving. Then it stands a while longer.', voice: 'weep', tpl: mournerTpl,
  // glides dead level, stops dead (even its hair stops), and every strand lifts at once when it has you
  o: { eyeH: 15, speed(b, run) { const m = b.mem; if (run) return 5; if (G.t > (m.gn ?? 0)) { m.frozen = !m.frozen; m.gn = G.t + (m.frozen ? 1.5 + R() * 2.5 : 4 + R() * 5); } return m.frozen ? 0 : 2.3; } },
  anim(b, dt) { const m = b.mem, T = b.tpl, hot = isHot(b); if (m.s === 'notice') m.frozen = m.t < .45; else if (m.s && m.s !== 'roam') m.frozen = m.s === 'stare';
    const up = Math.max(hot && !m.frozen ? 1 : 0, b.reach); if (up > .5 && !m.up) G.sfx('rattle', b.pos, { loud: 1, pitch: .6 }); m.up = up > .5; m.lift = damp(m.lift || 0, up, up ? 16 : 1.2, dt);
    for (let i = 0; i < T.PV.length; i++) pose(b, T.PV[i])[0] = -m.lift * (1.75 + .25 * sin(i * 7) + .05 * sin(G.t * 27 + i * 2));
    b.timeScale = m.frozen ? .03 : hot ? 1.5 : 1; b.hOff = b.reach * 1.5 - slam(b) * 6;
    // crying. Puppet: b.mem.cry 1 = face in her hands, sobbing; 0 = silent, hands down, head up and looking; b.mem.cot = world point where her right hand rests
    const r = own(b), c = m.ck = damp(m.ck ?? 1, clamp(m.cry ?? (hot || b.reach > .2 ? 0 : 1)), m.cry === 0 ? 6 : 1.6, dt), t = G.t, heave = Math.max(0, sin(t * .9)), sob = c * (.035 * sin(t * 1.8) + .03 * heave * sin(t * 11)), H = r.bone[T.head]; H.o.look = 1 - c; pose(b, T.head)[0] = .5 * c + sob * 3; pose(b, T.head)[2] = .14 * sin(t * .6) * c;
    b.pitch = .2 * c + sob * .6; b.hOff += sob * 7 - c * .6; if (m.cot) toLocal(b, m.cot, w); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, o = r.ch[T.ARM[i].idx].o; if (i === 0 && m.cot) { o.hand[0] = w.x; o.hand[1] = w.y - .6 * b.hOff; o.hand[2] = w.z; } else { o.hand[0] = s * lerp(2.1, .75, c); o.hand[1] = lerp(8.5, 11.9, c) - .6 * b.hOff; o.hand[2] = lerp(4, 6.2, c); } } } }, .3, .12, 1.5, .3);

// ---------- 3 warden ----------
function wardenTpl() {
  const T = new Tpl(31); T.H = 27.5; const K = 0x24221f, hip = T.bone(-1, [0, 12.6, 0]), chest = T.bone(hip, [0, 17, 0], { sway: .012, swayF: .07 }), head = T.HD = T.bone(chest, [0, 23.9, .2]);
  const bark = (x, y, z) => .07 * sin(Math.atan2(x, z) * 7 + y * .8) + .05 * sin(y * 5 + x * 3);
  T.blob([hip, chest], [['c', 0, 12, 0, 0, 21.3, 0, .95, .7, .5], ['e', .3, 15.5, .2, 1.1, .9, 1, .6], ['e', -.3, 19, -.2, 1, 1.2, .9, .6], ['c', -1.7, 21.3, 0, 1.7, 21.5, 0, .45, .5, .5], ['c', 0, 21.5, 0, 0, 23.2, .15, .42, .36, .3]], { res: 40, tint: K, noise: bark });
  T.blob(head, [['e', 0, 24, .2, .95, 1.15, .95, .3], ['e', 0, 24.9, -.1, .6, .6, .6, .4], ['-s', 0, 24, 1.1, .62, .12]], { res: 22, tint: K, noise: bark });
  T.EY = T.eye(head, [0, 24, .78], .5, { style: 'glow', fixed: true }); T.head = T.bone(head, [0, 24, .9]); T.headR = 1.1;
  const twig = (bone, p, d, l, r) => T.tube(bone, [p, [p[0] + d[0] * l * .5 + (T.r() - .5) * l * .4, p[1] + d[1] * l * .5, p[2] + d[2] * l * .5 + (T.r() - .5) * l * .4], [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]], r, .03, { sides: 5, tint: K, seg: 4 });
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + .5; twig(head, [sin(a) * .5, 24.8, cos(a) * .4 - .1], [sin(a) * .5, 1, cos(a) * .4 - .2], 1.2 + T.r() * 1.8, .16); }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) twig(chest, [s * (1 + i * .35), 21.6, -.1], [s * (.3 + i * .3), 1, -.3 + T.r() * .4], 1 + T.r() * 2, .14);
  [[-2.7, 1.6, 0], [2.7, 1.6, 1], [0, -3.2, 2]].forEach(([x, z, g]) => T.chain(hip, [x * .25, 12.3, z * .2], 5, 14.6, t => .5 - .22 * t + .16 * Math.exp(-((t - .5) ** 2) * 150) + (t > .92 ? (t - .92) * 3 : 0), { mode: 'leg', rest: [x, 0, z], pole: [0, 0, -1], stride: 4.4, lift: 1.6, stepT: .55, group: g, sides: 6, tint: K }));
  for (const s of [-1, 1]) { const arm = T.chain(chest, [s * 1.75, 21.3, 0], 7, 15.5, t => .3 - .12 * t + .1 * Math.exp(-((t - .5) ** 2) * 150), { mode: 'arm', hand: [s * 2.6, 7, .8], pole: [s * .6, 0, -1], reach: true, swing: 1.6, swingF: 1.1, sides: 5, tint: K, follow: 3 }); T.hand(arm, { n: 5, len: 2.6, r: .09, spread: .75, tint: K });
    for (let i = 1; i < 6; i++) T.chain(arm.ids[i], T.binds[arm.ids[i]].slice(), 4, 2.2 + T.r() * 3.2, t => .3 * (1 - t) + .02, { amp: .16, freq: .3, drag: .25, sides: 3, tint: K }); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; T.chain(chest, [sin(a) * .8, 20.5 - (i % 3) * 2.2, cos(a) * .7], 4, 3 + T.r() * 3, t => .34 * (1 - t) + .02, { amp: .14, freq: .25, drag: .25, sides: 3, tint: K }); }
  return T.finish(skin({ a: 0x8a8377, b: 0x1a1816, glow: 0xffe2b0, glowI: 7, freq: 1.5, rough: .9, fogCap: FOG }));
}
// searchlight: an additive cone per warden, plus a pooled light where it lands
const BL = 52, BR = 6.5; let beamGeo, beamMat;
function beamOf(b) {
  if (b.beam) return b.beam;
  if (!beamGeo) { beamGeo = new THREE.ConeGeometry(BR, BL, 24, 1, true).translate(0, -BL / 2, 0).rotateX(-Math.PI / 2);
    beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(1, .8, .5) } },
      vertexShader: 'varying vec3 vN,vV;varying float vL;void main(){vL=position.z/' + BL.toFixed(1) + ';vec4 m=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-m.xyz;gl_Position=projectionMatrix*m;}',
      fragmentShader: 'uniform vec3 uC;varying vec3 vN,vV;varying float vL;void main(){float f=abs(dot(normalize(vN),normalize(vV)));float l=1.-vL;gl_FragColor=vec4(uC*f*f*(.03+.32*l*l),1.);}' }); }
  const mesh = new THREE.Mesh(beamGeo, beamMat), light = { pos: V3(), color: 0xffe0b0, power: 32, dist: 24, on: true }; mesh.renderOrder = 5; G.lights.push(light); return b.beam = { mesh, light, dir: new THREE.Vector3(0, -1, 0) };
}
function beamUpdate(b) {
  const B = beamOf(b), T = b.tpl, E = b.bp[T.EY], sc = b.mesh.parent; if (sc && B.mesh.parent !== sc) sc.add(B.mesh); // follows the beast into the file viewer's scene
  B.mesh.visible = b.visible && b.ready; B.light.on = B.mesh.visible && sc === G.scene; if (!b.ready) return;
  B.dir.set(0, 0, 1).applyQuaternion(b.bq[T.HD]); B.mesh.position.copy(E); B.mesh.quaternion.copy(b.bq[T.HD]); B.light.pos.copy(E).addScaledVector(B.dir, B.dir.y < -.05 ? Math.min((E.y - 1.2) / -B.dir.y, BL) : BL);
}
// Is the player standing in this warden's light?
function lit(b) { const B = b.beam; if (!B || !b.ready || G.player.hidden || G.state !== 'play' || (G.runTime || 0) < 16) return false; const E = b.bp[b.tpl.EY]; playerEye(e).sub(E); const al = e.dot(B.dir); if (al < 2 || al > BL || Math.sqrt(Math.max(e.lengthSq() - al * al, 0)) > al * BR / BL + .6) return false; return los(E, playerEye(e)); }
const warden = giant({ id: 'warden', name: 'The Wardens', blurb: 'Do not let the light touch you. They are not looking for anything else.', count: 3, voice: 'horn', tpl: wardenTpl,
  // Puppet: b.mem.aim = world point to shine at (null = sweeps by itself), b.mem.walk = true holds the beam low ahead; b.mem.lit is true while the player stands in the beam.
  // walks a few stiff steps, stops, and the head clicks round from one position to the next
  o: { eyeH: 22, sight: 48, lit, onNotice: () => G.sfx('spotted', null, { loud: .8 }), speed(b, run) { const m = b.mem; if (run) { m.walk = true; return 5; } if (G.t > (m.wn ?? 0)) { m.walk = !m.walk; m.wn = G.t + 2.5 + R() * 2.2; } return m.walk ? 2.7 : 0; } },
  remove(b) { if (!b.beam) return; b.beam.mesh.removeFromParent(); const i = G.lights.indexOf(b.beam.light); if (i >= 0) G.lights.splice(i, 1); b.beam = null; },
  anim(b, dt) { const m = b.mem, T = b.tpl, h = pose(b, T.HD), hot = isHot(b);
    if (G.t > (m.hn ?? 0)) { m.hn = G.t + (hot ? .3 : .6 + R() * .9);
      if (hot || m.s === 'stare' || m.aim) { if (m.aim) m.hn = G.t + .05; const E = b.bp[T.HD], t = m.aim || b.target, dx = t.x - E.x, dz = t.z - E.z; m.hy = clamp(angDiff(b.yaw, Math.atan2(dx, dz)), -2.4, 2.4); m.hx = clamp(Math.atan2(E.y - t.y, Math.hypot(dx, dz)), -.2, 1.45); }
      else if (m.walk) { m.hy = 0; m.hx = .75; } else { m.k = ((m.k ?? 0) + 1) % 8; m.hy = [-1.3, -.65, 0, .65, 1.3, .65, 0, -.65][m.k] + (R() - .5) * .2; m.hx = .55 + R() * .4; } }
    const f = 1 - Math.exp(-22 * dt); h[1] += ((m.hy ?? 0) - h[1]) * f; h[0] += ((m.hx ?? .7) - h[0]) * f; beamUpdate(b); m.lit = !!b.story && lit(b); b.hOff = -slam(b) * 3; } }, .7, .3, .9, .2);

// ---------- 4 stilt ----------
function stiltTpl() {
  const T = new Tpl(41); T.H = 22; const HK = 0x0d0c0b, hub = T.bone(-1, [0, 12.6, 0]), hang = T.HG = T.bone(hub, [0, 12.2, 0], { sway: .05, swayF: .13 });
  T.blob(hub, [['e', 0, 12.7, 0, 1.4, 1, 1.4, .4]], { res: 18, noise: (x, y, z) => .1 * sin(x * 5) * sin(z * 5 + y * 3) });
  T.blob(hang, [['e', 0, 11.5, 0, 1.15, 1, .8, .4], ['c', 0, 11.1, 0, 0, 8.7, .05, .68, .76, .4], ['e', 0, 8.1, .05, 1.25, 1.4, .82, .4], ['c', -1.35, 7.1, 0, 1.35, 7.1, 0, .4, .4, .4], ['c', 0, 7, 0, 0, 5.85, .1, .32, .27, .2]], { res: 40, noise: (x, y) => y < 9.3 && y > 6.9 ? .05 * sin(y * 8.5) * (.4 + Math.abs(x)) : 0 });
  const hd = T.face('hollow', hang, [0, 4.95, .15], .85, { res: 36, bone: { rz: Math.PI, look: .9, lookK: 2 } });
  // hair is sculpted upward: the head bone is turned upside down
  for (let i = 0; i < 22; i++) { const a = i * 2.4, k = .35 + T.r() * .65, x = sin(a) * .62 * k, z = cos(a) * .58 * k + .05; T.tube(hd, [[x, 5.75 - k * .3, z], [x * 1.7, 7 + T.r() * .4, z * 1.6], [x * 1.5 + (T.r() - .5) * .9, 8 + T.r() * 1.8, z * 1.5 + (T.r() - .5) * .6]], .13, .015, { sides: 4, seg: 4, tint: HK }); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; T.chain(hd, [sin(a) * .45, 5.75, cos(a) * .45 + .05], 6, 5.5 + T.r() * 1.5, t => .1 * (1 - t) + .02, { amp: .09, freq: .2, drag: .3, floor: .07, sides: 4, tint: HK }); }
  for (const s of [-1, 1]) { const arm = T.chain(hang, [s * 1.5, 7.1, 0], 6, 5.4, t => .27 - .12 * t + .05 * Math.exp(-((t - .5) ** 2) * 100), { amp: .05, freq: .17, drag: .35, floor: .5, sides: 6 }); T.hand(arm, { n: 5, len: 1.25, r: .05, spread: .4 }); }
  for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * TAU, s = sin(a), c = cos(a); T.chain(hub, [s * .9, 12.8, c * .9], 7, 31, t => .34 - .17 * t + .24 * Math.exp(-((t - 1 / 3) ** 2) * 500) + .12 * Math.exp(-((t - .66) ** 2) * 700), { mode: 'leg', split: 1 / 3, rest: [s * 5.6, 0, c * 5.4], pole: [s * .35, 1, c * .35], stride: 2.6, lift: 2.2, stepT: .17, group: i, sides: 6, tint: 0x3a352f }); }
  return T.finish(skin({ a: 0xb5ab9b, b: 0x3a302b, freq: 2.2, vein: .5, fogCap: FOG }));
}
const stilt = giant({ id: 'stilt', name: 'The Hanged Stilt', blurb: 'What hangs beneath it still has a face, and the face still follows you.', wake: 1, voice: 'rattle', tpl: stiltTpl,
  // two quick darts and a stop, one leg at a time; the body swings underneath and turns slowly on its cord
  o: { eyeH: 11, speed: (b, run) => (run ? 5 : 2.2) * [1.5, 1.5, 0][Math.floor(G.t * 2.4 + b.index) % 3] },
  anim(b, dt) { const m = b.mem, T = b.tpl, sp = b.vel.length(), ac = clamp((sp - (m.ps ?? sp)) / Math.max(dt, .001), -30, 30), h = pose(b, T.HG); m.ps = sp;
    m.sv = (m.sv || 0) + (-ac * .05 - (m.sw || 0) * 5 - (m.sv || 0) * .5) * dt; m.sw = clamp((m.sw || 0) + m.sv * dt, -.7, .7); m.tw = damp(m.tw ?? 1, isHot(b) ? 0 : 1, 2, dt);
    h[0] = m.sw; h[1] = sin(G.t * .45 + b.index) * 1.4 * m.tw; h[2] = sin(G.t * .8) * .12; m.dip = damp(m.dip || 0, 0, 6, dt); b.hOff = -m.dip * .5 - b.reach * 3.3 - slam(b); } }, .45, .18, 1.6, .1);

// ---------- 5 choir ----------
const FACE = [['e', 0, .15, -.35, .85, .95, .75, .2], ['e', 0, -.55, -.1, .6, .55, .6, .3], ['e', 0, .36, .32, .62, .14, .2, .15], ['c', 0, .26, .42, 0, -.08, .6, .08, .13, .1], ['e', .42, -.08, .22, .2, .16, .2, .15], ['e', -.42, -.08, .22, .2, .16, .2, .15],
  ['e', 0, -.95, .18, .28, .22, .26, .2], ['-e', .3, .14, .52, .19, .13, .2, .06], ['-e', -.3, .14, .52, .19, .13, .2, .06], ['-e', 0, -.5, .46, .3, .15, .42, .05]];
// The one that still talks: at the very top, turning to keep you in front of her, with an operator's headset, and the switchboard's cords hanging out of her mouth.
function coil(T, bone, at, len, dir, tint) { const turns = Math.round(len * 2.7), N = turns * 5, c = T.chain(bone, at, 7, len, () => .02, { dir, amp: .07, freq: .13, drag: .2, floor: .07, sides: 3, muscle: 0, tint }), [bx] = T.binds[c.ids[0]], pts = [];
  for (let i = 0; i <= N; i++) { const g = i / 5 * TAU, q = i / N, k = .115 * (1 + .25 * sin(q * 17)); pts.push([bx + cos(g) * k, q * len, sin(g) * k]); } strand(T, pts, .045, tint, (i, t) => { const q = t * 6, k = Math.min(Math.floor(q), 5); return [c.ids[k], c.ids[k + 1], q - k]; }, { r1: .045, e: c.eo }); }
function ruth(T, col, S, a, x, y, z, tilt, W) {
  const hinge = T.bone(col, W([0, -.05, -.45])), jaw = T.bone(hinge, W([0, -.8, .3]));
  const two = f => [f(1), f(-1)], F = [['e', 0, .17, -.35, .85, .95, .75, .2], ['e', 0, -.5, -.1, .58, .55, .58, .3], ['c', -.32, .34, .36, .32, .34, .36, .1, .1, .15], ['e', 0, .04, .48, .085, .24, .13, .12], ['e', 0, -.1, .56, .12, .09, .13, .08], ...two(s => ['e', s * .42, -.06, .2, .2, .15, .2, .15]), ...two(s => ['_e', s * .31, .16, .5, .2, .15, .16, .1]), ...two(s => ['c', s * .17, .13, .46, s * .45, .14, .32, .05, .045, .06]), ...two(s => ['_c', s * .2, .11, .52, s * .44, .11, .38, .014, .014, .03]),
    ['e', 0, -.98, .2, .24, .18, .2, .2], ...two(s => ['c', 0, -.3, .5, s * .3, -.42, .34, .07, .05, .06]), ...two(s => ['c', 0, -.66, .46, s * .28, -.56, .33, .085, .055, .06]), ['-e', 0, -.48, .5, .25, .11, .5, .03]], save = [T.binds[col], T.binds[jaw]], v0 = T.P.length / 3;
  T.binds[col] = [0, .3 * S, -.2 * S]; T.binds[jaw] = [0, -1.05 * S, .3 * S]; T.blob([col, jaw], scale(F, S), { res: 27 }); T.binds[col] = save[0]; T.binds[jaw] = save[1];
  for (let i = -4; i <= 4; i++) { const u = i / 4; T.spike(col, [u * .2 * S, -.36 * S, (.47 - u * u * .07) * S], [0, -1, 0], .085 * S, .03 * S, 0xb9ad90); T.spike(jaw, [u * .18 * S, -.6 * S, (.44 - u * u * .07) * S], [0, 1, 0], .07 * S, .028 * S, 0xa99c7c); }
  T.tube(col, [[-.86, .1, -.3], [-.84, .75, -.36], [-.4, 1.13, -.4], [.4, 1.13, -.4], [.84, .75, -.36], [.86, .1, -.3]].map(p => p.map(q => q * S)), .045 * S, .045 * S, { tint: 0x18181a, gl: 3, seg: 14 }); const M = new THREE.Matrix4(); for (const s of [-1, 1]) T.geo(col, new THREE.CylinderGeometry(.19, .21, .12, 14), M.makeRotationZ(Math.PI / 2).setPosition(s * .87, .03, -.28).scale(v.setScalar(1)).premultiply(new THREE.Matrix4().makeScale(S, S, S)), 0x141416);
  T.tube(col, [[.86, -.02, -.22], [.8, -.42, .22], [.42, -.62, .62], [.2, -.62, .76]].map(p => p.map(q => q * S)), .025 * S, .025 * S, { tint: 0x2a2a2c, gl: 3, seg: 8 }); T.tube(col, [[.22, -.62, .74], [.02, -.6, .74]].map(p => p.map(q => q * S)), .05 * S, .1 * S, { tint: 0x141416, gl: 3, sides: 8 });
  put(T, v0, a, x, y, z, tilt); T.RJ = T.JW.length; T.JW.push(hinge); const at = p => W(p); T.head = col; T.headR = S;
  [[-.1, 8.4, .2], [.06, 9.6, .3], [.15, 7.2, .12]].forEach(([q, l, f], i) => coil(T, jaw, at([q, -.52, .34]), l, [q * .8, -1, f], [0x1a1a1b, 0x4a2a22, 0x232622][i])); for (let i = 0; i < 4; i++) T.chain(jaw, at([(i - 1.5) * .07, -.53, .36]), 6, 6 + i * 1.3, t => .05 + (t > .93 ? .05 : 0), { dir: [(i - 1.5) * .16, -1, .16 + .1 * (i % 2)], amp: .09, freq: .17, drag: .2, floor: .06, sides: 5, muscle: 0, tint: [0x3a1513, 0x161617, 0x2a2a20, 0x161617][i], gl: 3 });
}
function choirTpl() {
  const T = new Tpl(53); T.H = 19.5; const col = T.bone(-1, [0, 6, 0]); T.JW = [];
  T.blob(col, [['c', 0, 6, 0, 0, 17.2, 0, 2.2, 1.5, 1], ['e', .5, 9, -.6, 2.3, 2, 2.1, 1], ['e', -.4, 13.5, .3, 2.1, 2.2, 2, 1], ['e', 0, 5.6, 0, 2, 1.2, 2, .8]], { res: 20, noise: (x, y, z) => .15 * sin(x * 2.1 + y * 1.3) * sin(z * 2.3 - y) });
  const FB = [0, .3, -.2], JB = [0, -.8, .3], HB = [0, -.05, -.45];
  for (let i = 0; i < 12; i++) { const a = i < 11 ? i * 2.39996 : 0, y = 7.2 + i * .93 + (i > 10 ? .5 : 0), S = i < 11 ? 1.75 - i * .03 + T.r() * .3 : 2, rad = i < 6 ? 1.9 : i < 11 ? 1.45 : .9, tilt = (T.r() - .5) * .5 - .08, x = sin(a) * rad, z = cos(a) * rad, ct = cos(tilt), st = sin(tilt);
    const loc = p => [p[0] * S, (p[1] * ct - p[2] * st) * S, (p[1] * st + p[2] * ct) * S], W = p => { const q = loc(p); return [x + q[0] * cos(a) + q[2] * sin(a), y + q[1], z - q[0] * sin(a) + q[2] * cos(a)]; }, last = () => T.items[T.items.length - 1];
    if (i === 11) { ruth(T, T.bone(col, W([0, -.3, -.3]), { look: 1, maxYaw: 1.4, maxPitch: 1.6, lookK: 2.2 }), S, a, x, y, z, tilt, W); continue; }
    // jaw = hinge (turned to face outward) + counter-turned child, so one pose angle opens it
    const hinge = T.bone(col, W(HB), { ry: a }), jaw = T.bone(hinge, W(JB), { ry: -a }); last().off = loc([0, JB[1] - HB[1], JB[2] - HB[2]]);
    const save = [T.binds[col], T.binds[jaw]], v0 = T.P.length / 3; T.binds[col] = FB.map(q => q * S); T.binds[jaw] = JB.map(q => q * S);
    T.blob([col, jaw], scale(FACE, S), { res: 15, tint: i % 3 ? 0xffffff : 0xd8cdbd }); T.binds[col] = save[0]; T.binds[jaw] = save[1]; put(T, v0, a, x, y, z, tilt); T.JW.push(hinge);
    if (i % 3 === 2) { const fb = T.bone(col, W([0, 0, 0]), { ry: a }), p = [i % 2 ? .3 : -.3, .14, .37];  T.eye(fb, W(p), .1 * S, { jitter: 1 }); last().off = loc(p); } }
  for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU, s = sin(a), c = cos(a); T.chain(col, [s * 1.4, 6, c * 1.4], 5, 8.4, t => .42 - .2 * t + .14 * Math.exp(-((t - .5) ** 2) * 120) + (t > .9 ? (t - .9) * 2.5 : 0), { mode: 'leg', rest: [s * 2.9, 0, c * 2.9], pole: [s * .5, 0, -1], stride: 1.3, lift: .7, stepT: .2, group: i % 2 }); }
  return T.finish(skin({ a: 0xb3a797, b: 0x40352f, freq: 2.6, fold: .6, wrinkle: 1, vein: .5, iris: 0x2a2620, pupil: .3, fogCap: FOG }));
}
const choir = giant({ id: 'choir', name: 'The Choir', blurb: 'Every mouth it has taken sings. There is room on it for one more.', wake: 2, voice: 'hum', tpl: choirTpl,
  // Puppet: b.mem.talk 0..1 = only Ruth's mouth speaks (0 closed), the others hum with closed lips; b.mem.lean 0..1 bends over a rail. headPos() is Ruth's face.
  // procession step on too many backward knees; the column wobbles like a carried icon and the mouths open in a wave
  o: { eyeH: 14, speed: (b, run) => (run ? 5 : 1.8) * (.3 + 1.4 * sin(G.t * 1.9 + b.index) ** 2) },
  anim(b, dt) { const m = b.mem, T = b.tpl, hot = isHot(b) || b.reach > .5, s = m.sc = damp(m.sc || 0, hot ? 1 : 0, hot ? 9 : 1.5, dt), w = G.t * 1.1 + (m.ph = (m.ph || 0) + s * 1.6 * dt), am = .07 + .05 * s;
    for (let i = 0; i < 12; i++) pose(b, T.JW[i])[0] = lerp(.04 + .5 * Math.max(0, sin(G.t * 1.9 - i * .55)) ** 3, .5 + .2 * sin(G.t * 11 + i * 2.1), s);
    if (m.talk !== undefined) { pose(b, T.JW[T.RJ])[0] = m.tk = damp(m.tk || 0, m.talk * (.12 + .34 * Math.abs(sin(G.t * 8.3) * sin(G.t * 3.1 + 1))), 18, dt); for (let i = 0; i < 12; i++) if (i !== T.RJ) pose(b, T.JW[i])[0] = .05 + .05 * sin(G.t * 1.3 + i); }
    b.pitch = am * sin(w) + .14 * s - .3 * b.reach + .85 * slam(b) + .95 * (m.lean || 0); b.roll = am * cos(w); b.hOff = -.5 * slam(b) - 2 * (m.lean || 0); } }, .4, .15, 1.4, .12);

// ---------- 6 palm ----------
function palmTpl() {
  const T = new Tpl(61); T.H = 13.5; const palm = T.bone(-1, [0, 8.6, 0]);
  T.blob(palm, [['e', 0, 8.6, 0, 3.4, 1.3, 3.7, .8], ...[-2.4, -.8, .8, 2.4].map(x => ['s', x, 9.1, 3.3 - Math.abs(x) * .25, .95, .5]), ['e', 3.1, 8.3, -1.2, 1.5, 1.2, 1.9, .7], ['c', 0, 8.8, -3, 0, 10.8, -7.6, 2.1, 1.7, 1], ['e', 0, 9.8, .8, 1.9, 1.6, 1.9, .6], ['~s', 0, 10.45, 1.2, 1.36, .2], ['~e', 0, 11.1, -8.3, 1.4, 1.4, .9, .3]],
    { res: 50, noise: (x, y, z) => y > 8.6 ? -.18 * Math.abs(sin(1.963 * x)) ** 6 * smooth(-3.5, -1, z) * smooth(4, 2, z) + .04 * sin(z * 5 + x * 3) : .07 * sin(x * 4) * sin(z * 4) });
  T.head = T.bone(palm, [0, 10.45, 1.2]); T.headR = 1.5; T.eye(T.head, [0, 10.45, 1.15], 1.2, { jitter: 1.2 });
  for (const s of [-1, 1]) T.tube(palm, [[s * .55, 10.7, -7.5], [s * .6, 11.3, -8.9]], .42, .34, { tint: 0xcfc4a8, gl: 3 });
  // root x,z · fingertip rest x,z · length (little finger to index, then thumb)
  [[-2.4, 2.7, -5.3, -1.2, 11.5], [-.8, 3.2, -2.7, 5.8, 12.5], [.8, 3.3, .3, 6.8, 13.2], [2.4, 2.7, 3, 5.6, 12.3], [3.9, -1.6, 5.4, -3, 11]].forEach(([x, z, rx, rz, l], i) => {
    const f = T.chain(palm, [x, 8.9, z], 7, l, t => (i === 4 ? .8 : .64) * (1 - .3 * t) * (1 + .13 * Math.exp(-((t - .5) ** 2) * 260) + .1 * Math.exp(-((t - .78) ** 2) * 300)) * (t > .93 ? 1 - (t - .93) * 5 : 1), { mode: 'leg', muscle: 0.3, rest: [rx, 0, rz], pole: [(rx - x) * .08, 1, (rz - z) * .08], stride: 3, lift: 2.4, stepT: .15, group: i, sides: 10, sub: 3 });
    const [bx, by] = T.binds[f.ids[6]]; T.tube(f.ids[6], [[bx, by - .7, 0], [bx, by + .6, 0], [bx, by + 2.3, 0]], .46, .05, { sides: 6, tint: 0xcabd9c, gl: 3 }); });
  for (let i = 0; i < 5; i++) T.chain(palm, [(i - 2) * .5, 10.9 + (i % 2) * .5, -8.3], 4, 2 + T.r() * 2.5, t => .16 * (1 - t) + .03, { dir: [0, -1, -.3], amp: .2, freq: .3, drag: .2, sides: 4, tint: 0x7a2a22 });
  return T.finish(skin({ fold: .5, crease: 1, sss: 1.3, livor: 1, wet: 1, a: 0xb8a693, b: 0x4a3a33, freq: 2.6, wrinkle: 1.1, vein: .7, iris: 0x5d6b2a, pupil: .16, fogCap: FOG }));
}
const palm = giant({ id: 'palm', name: 'The Palm', blurb: 'You will hear the nails on the road long before you see what they carry.', wake: 2, voice: 'click', tpl: palmTpl,
  // drums its fingers one by one in bursts; wanders wrist-first and spins to face you in a blink
  o: { eyeH: 10, speed: (b, run) => (run ? 5 : 2.4) * ((G.t * .7 + b.index * .3) % 1 < .64 ? 1.56 : 0) },
  think(b, dt) { b.yaw = b.mem.hd ?? b.yaw; brain(b, dt, this.o); const m = b.mem, hot = isHot(b) || m.s === 'rest'; m.hd = b.yaw; m.flip = damp(m.flip ?? Math.PI, hot ? 0 : Math.PI, hot ? 9 : 1.5, dt); b.yaw += m.flip; this.anim(b, dt); },
  // Puppet: b.mem.tap = {x,y,z} (a car roof): one finger comes down there and taps, calling b.mem.onTap() each time; null lifts it away
  anim(b, dt) { const m = b.mem, k = clamp(b.vel.length() / 3); m.dip = damp(m.dip || 0, 0, 9, dt); if (m.tap || m.tk > .01) { const r = own(b), c = r.ch[1]; if (m.tap) { toLocal(b, m.tap, m.tl || (m.tl = V3())); m.tl.y += .1; } m.tk = damp(m.tk || 0, m.tap ? 1 : 0, 2.5, dt); m.tp = ((m.tp ?? .2) + dt / 1.5) % 1; const u = m.tp, lf = u < .5 ? smooth(0, .4, u) : u < .58 ? 1 - smooth(.5, .58, u) : 0; if (u > .57 && !m.td && m.tk > .9) { m.td = 1; m.onTap?.(); } if (u < .5) m.td = 0; ease(b, c, m.tk, [m.tl.x, m.tl.y + lf * 1.1, m.tl.z]); } b.roll = .1 * sin(G.t * 5) * k; b.pitch = -.35 * b.reach + .2 * slam(b); b.hOff = -m.dip * .6 + b.reach * 2.5 - slam(b) * 7.5; } }, .5, .2, 1.3, .07, 'click');

// ---------- 7 cathedral ----------
function cathTpl() {
  const T = new Tpl(71); T.H = 29; const BN = 0xd4d0c4, sp = T.bone(-1, [0, 17, 0]);
  T.blob(sp, [['c', 0, 17, -6, 0, 17.6, 5.2, .7, .8, .4], ['e', 0, 16.6, -6.3, 1.7, 1.2, 1.3, .6], ['e', 0, 17.9, 5.3, 1.2, 1.1, 1.2, .5]], { res: 40, tint: BN, noise: (x, y, z) => -.22 * Math.abs(sin(z * 2.1)) ** 4 * (y > 17 ? 1 : .4) });
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const z = -4.6 + i * 1.55, k = 1 - Math.abs(i - 3) * .07; T.chain(sp, [s * .5, 17.2, z], 6, 21.5 * k + 1, t => .36 - .16 * t + .05 * sin(t * 3.14), { mode: 'leg', bend: 'curve', rest: [s * 5.1 * k, 0, z * 1.15], pole: [s, .2, 0], stride: 3.2, lift: 1.5, stepT: .42, group: (i + (s > 0 ? 1 : 0)) % 2, wob: .004, sides: 6, tint: BN }); }
  // cocooned bodies on threads inside the cage
  for (let i = 0; i < 6; i++) { const c = T.chain(sp, [(T.r() - .5) * 1.2, 16.6, -4 + i * 1.6], 3, 3.5 + T.r() * 4.5, () => .06, { amp: .05, freq: .11, drag: .35, sides: 4, tint: BN }), [bx, by] = T.binds[c.ids[2]];
    T.blob(c.ids[2], [['e', bx, by + 2.5, 0, .72, 2.3, .6, .3], ['s', bx, by + .6, .07, .52, .2], ['e', bx, by + 1.5, 0, .95, .43, .58, .3]], { res: 16, tint: 0x3b3732, noise: (x, y) => .03 * sin(y * 16 + x * 9) }); }
  const nk = T.chain(sp, [0, 17.9, 5.4], 8, 11.5, t => .5 - .16 * t + .1 * Math.abs(sin(t * 34)), { dir: [0, .86, .5], amp: .05, freq: .09, sides: 7, tint: BN, sub: 3 });
  tipFace(T, nk, 'hollow', 1.5, [0, .55, .35], { sx: .78, tint: BN, bone: { look: .9, lookK: 1.4, maxYaw: 1.4, maxPitch: 1.1 } });
  T.chain(sp, [0, 16.4, -7], 5, 9, t => .4 - .3 * t + .08 * Math.abs(sin(t * 25)), { dir: [0, -.8, -.6], amp: .08, freq: .1, floor: .3, drag: .2, tint: BN });
  return T.finish(skin({ a: 0xcfcabb, b: 0x5a5249, freq: 1.3, rough: .7, fogCap: FOG }));
}
const cathedral = giant({ id: 'cathedral', name: 'The Cathedral', blurb: 'It walks on its own ribs and keeps what it catches inside, where it is dry.', wake: 3, voice: 'groan', tpl: cathTpl,
  // Puppet: b.mem.open 0..1 lifts the front ribs apart like a double door; b.mem.kneel = true lowers the cage.
  // ribs ripple like a centipede; every so often the whole cage kneels and rises again
  o: { eyeH: 20, speed(b, run) { const m = b.mem; if (run) { m.kneel = false; return 5; } if (G.t > (m.kt ??= G.t + 4 + R() * 5)) { m.kneel = !m.kneel; m.kt = G.t + (m.kneel ? 3 : 6 + R() * 6); } return m.kneel ? 0 : 2.2; } },
  anim(b, dt) { const m = b.mem, hot = isHot(b), k = m.kh = damp(m.kh || 0, m.kneel && !hot ? 1 : 0, 1.6, dt); b.hOff = -6 * k - (hot ? 1.5 : 0) + b.reach * 3.5 - slam(b) * 11; b.roll = hot ? .07 * sin(G.t * 3) : 0; b.pitch = .12 * k; const q = m.open; if (q !== undefined) { const r = own(b), e = q * q * (3 - 2 * q); for (let i = 0; i < 14; i++) { const c = r.ch[i], B = r.base[i].rest, z = Math.floor(i / 2) / 6, n = e * smooth(.15, 1, z), sd = i & 1 ? 1 : -1; ease(b, c, n, [B[0] + sd * (7 + 2 * z), 8.5 + 3 * z + .25 * sin(G.t * 1.3 + i), B[2] + 5 * z], [sd, .6, .2]); } b.pitch -= .1 * e; } } }, .55, .22, 1.2, .12);

// ---------- 8 periscope ----------
function periTpl() {
  const T = new Tpl(83); T.H = 22; const BD = 0x7d7268, body = T.bone(-1, [0, 2.7, 0]);
  T.blob(body, [['e', 0, 2.7, 0, 4.7, 1.6, 3.5, .8], ['e', -2.2, 3.3, -1, 2, 1.3, 1.9, .8], ['e', 2.4, 3.2, -.6, 1.9, 1.2, 1.8, .8], ['e', 0, 3.7, 1, 1.5, 1.5, 1.5, .8], ['c', 0, 4, 1, 0, 5.6, 1, 1, .62, .5]], { res: 38, tint: BD, noise: (x, y, z) => .1 * sin(x * 2.2 + z) * sin(z * 2.6) + .05 * sin(y * 9 + x * 2) });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const z = (i - 1) * 2.3; T.chain(body, [s * 3.5, 2.5, z], 5, 6.2, t => .55 - .33 * t + .14 * Math.exp(-((t - .5) ** 2) * 120), { mode: 'leg', rest: [s * 5.9, 0, z * 1.5], pole: [s * .2, 1, 0], stride: 1.8, lift: .8, stepT: .24, group: (i + (s > 0 ? 1 : 0)) % 2, tint: BD }); }
  T.NK = T.chain(body, [0, 5.3, 1], 14, 18, t => .56 - .3 * t + .03 * sin(t * 80), { mode: 'free', sides: 8, tint: 0xa3998c });
  const f = T.FC = tipFace(T, T.NK, 'blank', .85, [0, .7, 0], { bone: { rx: -Math.PI / 2, look: 0 }, extra: [['-e', 0, -.52, .8, .46, .06, .16, .05], ['-e', .3, .1, .9, .13, .1, .22, .04], ['-e', -.3, .1, .9, .13, .1, .22, .04]] }), y = T.H + 5 + .085;
  T.eye(f, [.255, y, .6], .085, { jitter: .3 }); T.eye(f, [-.255, y, .6], .085, { jitter: .3 });
  return T.finish(skin({ a: 0xd9d2c4, b: 0x6b625a, freq: 2.2, wrinkle: .22, vein: .4, iris: 0x1a1410, pupil: .42, fogCap: FOG }));
}
const periscope = giant({ id: 'periscope', name: 'The Periscope', blurb: 'The body stays a street away. The face does not.', wake: 1, voice: 'breath', tpl: periTpl,
  // the body keeps its distance; the neck brings the face down to your eye level
  o: { eyeH: 17, hold: 15, hitAt: 2.8, hitR: 5, speed: (b, run) => run ? 5 : 1.6, near: b => b.mem.ext > .8 && b.mem.tip ? b.mem.tip.distanceTo(playerEye(e)) : 99 },
  // Puppet: b.mem.shaft = {x,z,y0,y1,head, hx,hz}: only the neck shows, a column up the shaft at x,z. It comes back down beside itself to height `head`, passes under hx,hz
  // (default: under the camera) and the face looks straight up at the camera. Keep head at y1 or more until it should be found.
  shaft(b, dt, q) { const m = b.mem, T = b.tpl, p = b.chain(T.NK).pts, t = G.t; if (!m.hid) { m.hid = 1; const keep = new Set([...T.NK.ids, ...T.items.filter(i => i.k === 'b' && i.parent >= 0 && (T.NK.ids.includes(i.parent) || i.parent === T.FC)).map(i => i.i)]), base = b.pose; b.pose = function (d) { base.call(this, d); this.bones.forEach((o, i) => { if (!keep.has(i)) { o.matrixWorld.makeScale(0, 0, 0); o.matrixWorld.setPosition(q.x, q.y0, q.z); } }); this.mesh.boundingSphere.radius = 90; }; }
    const hx = (q.hx ?? b.target.x) - q.x, hz = (q.hz ?? b.target.z) - q.z, l = Math.hypot(hx, hz) || 1, sx = -hz / l * (q.side ?? 1), sz = hx / l * (q.side ?? 1); m.hy = damp(m.hy ?? q.head, q.head, 3, dt); const hy = m.hy + .05 * sin(t * 1.7), gulp = k => .1 * sin(t * .8 + k * 1.3), set = (i, s, f, y) => p[i].set(q.x + sx * s + hx * f + gulp(i) * .6, y, q.z + sz * s + hz * f + gulp(i + 2) * .6);
    for (let i = 0; i < 6; i++) set(i, 0, 0, lerp(q.y0, q.y1, i / 5)); const y7 = Math.max(q.y1 - .5, hy + 3); set(6, .4, 0, y7 + 2); for (let i = 7; i < 11; i++) set(i, .9, 0, lerp(y7, hy - .5, (i - 7) / 3)); set(11, .65, .5, hy - 1.25); set(12, .12, .95, hy - 1.15); set(13, 0, 1, hy - .5);   // hooks under you and curls up
    if (b.ready) { const P = T.NK.ids[13], Q = qa.copy(b.bq[P]).invert(); v.copy(b.target).sub(b.bp[T.FC]); if (v.lengthSq() < .01) v.set(0, 1, 0); v.normalize(); w.set(0, 1, 0); if (v.y > .6) w.set(-sin(G.player.yaw), 0, -cos(G.player.yaw)); ma.lookAt(v, zero, w); qb.setFromRotationMatrix(ma); Q.multiply(qb); const it = own(b).bone[T.FC]; it.o.rx = 0; ea.setFromQuaternion(Q, 'YXZ'); const a = pose(b, T.FC); a[0] = ea.x; a[1] = ea.y; a[2] = ea.z; } },
  anim(b, dt) { if (b.mem.shaft) return this.shaft(b, dt, b.mem.shaft); const m = b.mem, T = b.tpl, p = b.chain(T.NK).pts, hot = isHot(b), A = b.toWorld(0, 5.3, 1, m.A || (m.A = V3())), tip = m.tip || (m.tip = A.clone().setY(A.y + 16)), d = m.dir || (m.dir = new THREE.Vector3(0, 0, 1));
    const ext = m.ext = damp(m.ext || 0, hot || b.reach > .3 ? 1 : 0, 1.3, dt);
    if (G.t > (m.sn ?? 0)) { m.sn = G.t + 1.1 + R() * 1.6; m.sa = (m.sa ?? 0) + (R() < .8 ? 1 : -2) * 1.571; }       // periscope turns in quarter clicks
    const sa = b.yaw + (m.sa || 0); w.set(sin(sa), -.25, cos(sa)); e.set(A.x + w.x * 2.5, A.y + 16.5, A.z + w.z * 2.5);
    if (ext > .01) { v.copy(b.target).sub(A).setY(0); const hl = v.length() || 1; v.divideScalar(hl); if (m.s !== 'wind' || !m.q) (m.q || (m.q = V3())).copy(b.target).addScaledVector(v, -1.5 - Math.max(hl - 27, 0)); // freezes while it winds up
      c1.copy(m.q).addScaledVector(v, -2 * b.reach + 4.5 * slam(b)); c1.y = Math.max(c1.y - .1, .9); v.y = -.06; e.lerp(c1, smooth(0, 1, ext)); w.lerp(v, ext).normalize(); }
    tip.lerp(e, 1 - Math.exp(-(m.s === 'rest' ? 1.2 : 5) * dt)); d.lerp(w, 1 - Math.exp(-6 * dt)).normalize();
    c1.set(A.x + d.x, A.y + lerp(9, 11, ext), A.z + d.z); c2.copy(tip).addScaledVector(d, -5 - 2 * ext); c2.y += 1 + 2 * ext;
    for (let i = 1; i < 14; i++) { const u = i / 13, q = 1 - u; p[i].set(0, 0, 0).addScaledVector(A, q * q * q).addScaledVector(c1, 3 * q * q * u).addScaledVector(c2, 3 * q * u * u).addScaledVector(tip, u * u * u); }
    // keep the face upright whichever way the neck twists, then cock it slowly to one side
    if (b.ready) { const Q = b.bq[T.NK.ids[13]]; v.set(1, 0, 0).applyQuaternion(Q); w.set(0, 0, 1).applyQuaternion(Q); pose(b, T.FC)[2] = Math.atan2(-v.y, -w.y) + sin(G.t * .7) * .55 * ext + (m.s === 'wind' ? sin(G.t * 40) * .08 : 0); } } }, .35, .12, 1.5, .12);

// ---------- colossi ----------
const colossus = d => ({ init(b) { b.mem.a = 0; b.onStep = stepFx(1.3 * Math.min(1, b.scale), .1 * b.scale, .5, 1, 900 * b.scale); }, kind: 'colossus', count: 1, wake: 0, free: true, stay: true, ...d });
function horizonTpl() {
  const T = new Tpl(91); T.H = 182; const K = 0x2a2927, hip = T.bone(-1, [0, 96, 0]), chest = T.bone(hip, [0, 112, 12], { sway: .02, swayF: .03 });
  T.blob([hip, chest], [['c', 0, 96, 0, 0, 150, 34, 13, 17, 8], ['e', 0, 158, 30, 24, 16, 20, 10], ['e', 0, 94, -2, 15, 11, 12, 6], ['c', 0, 150, 44, 0, 128, 66, 7, 5.5, 5]], { res: 34, tint: K, noise: (x, y, z) => 1.6 * sin(y * .22 + x * .1) * sin(z * .19) });
  const hd = T.head = T.bone(chest, [0, 122, 70], { look: .5, lookK: .4, maxYaw: .9, maxPitch: .5, sway: .03, swayF: .04 }); T.headR = 11;
  T.blob(hd, [['e', 0, 121, 71, 8.5, 11, 9.5, 3], ['-e', 3.4, 122, 79, 2.2, 2.6, 3, 1], ['-e', -3.4, 122, 79, 2.2, 2.6, 3, 1], ['-e', 0, 114.5, 78, 2.6, 4.5, 3.5, 1]], { res: 20, tint: 0x4a4744 });
  for (const s of [-1, 1]) {
    T.chain(hip, [s * 10, 94, 0], 5, 104, t => 8.5 - 4.5 * t + 2.4 * Math.exp(-((t - .5) ** 2) * 90) + (t > .9 ? (t - .9) * 30 : 0), { mode: 'leg', rest: [s * 13, 0, -4], pole: [0, 0, -1], stride: 50, lift: 20, stepT: 2.6, group: s > 0 ? 1 : 0, sides: 8, tint: K });
    const arm = T.chain(chest, [s * 21, 152, 30], 6, 160, t => 5 - 2.6 * t + 1.5 * Math.exp(-((t - .5) ** 2) * 90), { mode: 'arm', bend: 'curve', hand: [s * 27, 4, 6], pole: [s * .4, 0, -1], swing: 14, swingF: .5, follow: .8, wob: .01, sides: 7, tint: K }); T.hand(arm, { n: 4, len: 22, r: .9, spread: .5, tint: K, nails: false }); }
  // a shroud in long rags from its shoulders, and the lines it has walked through, still hanging off its arms
  for (let i = 0; i < 16; i++) { const a = -2.6 + i / 15 * 5.2, s = sin(a), c = cos(a); T.chain(chest, [s * 19, 156 - Math.abs(s) * 5, 26 - c * 15], 3, 46 + T.r() * 62, t => 3.4 * (1 - t) ** .8 + .25, { dir: [s * .12, -1, -.1 * c], amp: .07, freq: .03, drag: .04, sides: 4, tint: 0x1d1c1b }); }
  return T.finish(skin({ a: 0x8b867c, b: 0x1c1b1a, freq: .06, rough: .95, fogCap: .74 }));
}
const horizon = colossus({ id: 'horizon', name: 'The Horizon Walker', blurb: 'It has been walking around the city since the first night. It has never once looked in.', voice: 'groan', tpl: horizonTpl,
  spawn(b) { b.mem.a = R() * TAU; this.think(b, 0); b.place(b.pos.x, -3, b.pos.z); b.onStep = stepFx(1.3, .1, .5, 1, 900); },
  // circles the city for ever, far past the bridge end; now and then it stops dead in the middle of a stride
  think(b, dt) { const m = b.mem, hold = sin(G.t * .37 + 1) > .55, sp = hold ? 0 : 10, px = b.pos.x, pz = b.pos.z; b.timeScale = hold ? .04 : 1; m.a = (m.a ?? 0) + sp * dt / 420; const c = cos(m.a);
    b.pos.set(sin(m.a) * 420, -3, c * (c < 0 ? 500 : 420)); if (dt > 0 && sp) { b.vel.set((b.pos.x - px) / dt, 0, (b.pos.z - pz) / dt); b.yaw = Math.atan2(b.vel.x, b.vel.z); } else b.vel.set(0, 0, 0); b.target.copy(G.camera.position); } });

const ball = new THREE.SphereGeometry(1, 8, 6), TIP = 42; // height of the lowest hands under the Bell, in its own metres
function bellTpl() {
  const T = new Tpl(97); T.H = 190; const K = 0x34383a, top = T.bone(-1, [0, 150, 0], { sway: .03, swayF: .025 }); T.head = top; T.headR = 30;
  T.blob(top, [['e', 0, 158, 0, 46, 29, 46, 10], ['-e', 0, 140, 0, 41, 24, 41, 6], ['c', 0, 158, 0, 0, 122, 0, 10, 5, 8]], { res: 40, tint: K, noise: (x, y, z) => 1.8 * sin(Math.atan2(x, z) * 11) * smooth(170, 145, y) + 1.2 * sin(y * .3 + x * .12) * sin(z * .14) });
  for (let i = 0; i < 6; i++) T.geo(top, ball, new THREE.Matrix4().makeTranslation(sin(i * 1.047) * 15, 137, cos(i * 1.047) * 15).scale(v.setScalar(2.4)), 0xffffff, 2);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + T.r() * .3; T.chain(top, [sin(a) * 40, 143, cos(a) * 40], 5, 45 + T.r() * 34, t => 2.2 * (1 - t) + .3, { amp: .09, freq: .035, drag: .2, sides: 5, tint: K }); }
  for (let i = 0; i < 3; i++) T.chain(top, [sin(i * 2.1) * 4, 124, cos(i * 2.1) * 4], 6, 50 + T.r() * 18, t => 3.4 * (1 - t) ** 2 + .5, { amp: .12, freq: .03, drag: .2, sides: 6, tint: K });
  // strings of people, each holding the ankle of the one above. The last one hangs head down and its hands trail
  const S = 3.3, SK = 0x6a6764; for (let i = 0; i < 9; i++) { const a = i * 2.4 + .5, rad = 5 + 32 * Math.sqrt((i + .5) / 9), y0 = 139, len = y0 - TIP - 2.55 * S - T.r() * 5, c = T.chain(top, [sin(a) * rad, y0, cos(a) * rad], 6, len, () => .12, { amp: .045, freq: .05, drag: .1, sides: 3, muscle: 0, tint: K }), n = Math.round(len / (2.05 * S)), [x] = T.binds[c.ids[0]], st = len / n;
    const man = (id, y, yw, cl, far) => { const cs = cos(yw), sn = sin(yw), tb = (p, q, r, t = cl, r2 = r * .75) => T.tube(id, p.map(e => [x + (e[0] * cs + e[2] * sn) * S, y + e[1] * S, (e[2] * cs - e[0] * sn) * S]), r * S, r2 * S, { sides: far ? 5 : 3, tint: t, seg: far ? q : 1 });   // +y runs down the string: he hangs feet up, arms down
      tb([[0, -.1, 0], [.03, .4, .02], [.05, .85, 0]], 2, .05, cl, .08); tb([[.34, .25, .2], [.26, .5, .17], [.12, .87, .02]], 2, .05, cl, .08); tb([[.08, .8, 0], [.08, 1.1, .02], [.08, 1.42, 0]], 2, .13, cl, .15); tb([[.08, 1.5, .01], [.08, 1.6, .03], [.08, 1.74, .03]], 2, .07, SK, .1);
      for (const q of [-1, 1]) { const lo = far ? 2.35 + .12 * q : 2.02, e = [.08 + q * .2, lo, far ? .05 : 0]; tb([[.08 + q * .15, 1.44, 0], [.08 + q * .2, (1.44 + lo) / 2, .05 * q], e], 3, .05, cl, .035); if (far) for (let f = -2; f <= 2; f++) tb([[e[0], lo - .02, e[2]], [e[0] + f * .025, lo + .11, e[2] + .02], [e[0] + f * .035, lo + .2 - Math.abs(f) * .02, e[2] - .01]], 2, .014, SK, .008); } };
    for (let k = 0; k < n; k++) { const y = (k + .1) * st; man(c.ids[Math.min(5, Math.round((y + S) / (len / 5)))], y, T.r() * 6, [0x2b2b2e, 0x3a322d, 0x2a3530, 0x3d3739][Math.floor(T.r() * 4)], false); } man(c.ids[5], len, T.r() * 6, 0x232122, true); }
  return T.finish(skin({ a: 0x7d8583, b: 0x1d2022, freq: .07, rough: .9, glow: 0x9fd6c8, glowI: 1.6, fogCap: .74 }));
}
const bell = colossus({ id: 'bell', name: 'The Bell', blurb: 'It drifts above the rooftops and takes people up with it. They are still holding on.', voice: 'hum', tpl: bellTpl,
  spawn(b) { b.mem.a = R() * TAU; this.think(b, 0); b.place(b.pos.x, 0, b.pos.z); },
  // Puppet (scale about .3): b.mem.low 1 = the hands trail 1.7 m above the ground, 0 = they pass `b.mem.high` (12) metres up. Move it with S.walk; keep pos.y on the ground.
  anim(b, dt) { const m = b.mem; if (m.low === undefined) { b.hOff = 9 * sin(G.t * .13); } else { m.lw = damp(m.lw ?? m.low, m.low, 1.4, dt); b.hOff = lerp(m.high ?? 12, 1.7, m.lw) / b.scale - TIP + sin(G.t * .7) * .12 / b.scale; } b.pitch = .05 * sin(G.t * .11); b.roll = .05 * cos(G.t * .09); },
  // drifts round the skyline against the Walker, rising and sinking; everything under it trails behind
  think(b, dt) { const m = b.mem; m.a = (m.a ?? 0) - 2.5 * dt / 345; b.pos.set(sin(m.a) * 345, 0, cos(m.a) * 345); b.yaw = m.a - Math.PI / 2; b.vel.set(-cos(m.a) * 3, 0, sin(m.a) * 3); b.hOff = 9 * sin(G.t * .13); b.pitch = .05 * sin(G.t * .11); b.roll = .05 * cos(G.t * .09); b.target.copy(G.camera.position); } });

function crownTpl() {
  const T = new Tpl(101); T.H = 172; const K = 0x262524, body = T.bone(-1, [0, 60, 0], { sway: .006, swayF: .02 });
  T.blob(body, [['c', 0, -12, 0, 0, 98, 2, 12, 8.5, 6], ['e', 0, 84, 1, 12.5, 15, 9.5, 6], ['c', -19, 101, 1, 19, 101, 1, 5.5, 5.5, 5], ['c', -21, 100, 1, -25, 40, 3, 4.2, 3, 3], ['c', -25, 40, 3, -23, -10, 8, 3, 2.2, 3], ['c', 21, 100, 1, 25, 40, 3, 4.2, 3, 3], ['c', 25, 40, 3, 23, -10, 8, 3, 2.2, 3], ['c', 0, 102, 2, 0, 117, 6, 4, 3.3, 3]],
    { res: 44, tint: K, noise: (x, y, z) => y > 62 && y < 96 ? 1.1 * sin(y * .55) * (.5 + Math.abs(x) * .05) : .8 * sin(y * .2 + x * .2) * sin(z * .3) });
  const hd = T.bone(body, [0, 119, 6], { look: 1, lookK: .45, maxYaw: 1.7, maxPitch: .6 });
  T.blob(hd, [['e', 0, 123, 7, 6.5, 7, 8, 2], ['c', 0, 121, 12, 0, 111, 25, 4.6, 2.6, 2], ['-e', 3.6, 123.5, 13, 1.9, 1.7, 2.4, .8], ['-e', -3.6, 123.5, 13, 1.9, 1.7, 2.4, .8]], { res: 24, tint: 0x6e6a60 });
  T.head = T.bone(hd, [0, 121, 14]); T.headR = 9;
  for (const s of [-1, 1]) { T.geo(hd, ball, new THREE.Matrix4().makeTranslation(s * 3.5, 123.5, 12.4).scale(v.setScalar(1.1)), 0xffffff, 2);
    const beam = [[s * 4, 128, 4], [s * 15, 139, 0], [s * 27, 150, -5], [s * 33, 163, -1], [s * 31, 171, 5]]; T.tube(hd, beam, 2.3, .4, { sides: 6, tint: K, seg: 10 });
    [[1, 14, 0, 3], [2, 17, .3, 2], [2, 12, -.4, 8], [3, 10, -.2, -3]].forEach(([i, l, lx, lz]) => { const p = beam[i]; T.tube(hd, [p, [p[0] + s * lx * l * .5, p[1] + l * .55, p[2] + lz * .5], [p[0] + s * lx * l, p[1] + l, p[2] + lz]], 1.3, .25, { sides: 5, tint: K, seg: 5 }); }); }
  for (let i = 0; i < 16; i++) { const s = i & 1 ? 1 : -1, k = (i >> 1) / 7, hi = i < 8; T.chain(hi ? hd : body, hi ? [s * (12 + k * 46), 137 + k * 52, -k * 8] : [s * (6 + k * 26), 105, 4 - k * 6], 3, hi ? 14 + T.r() * 26 : 34 + T.r() * 50, t => (hi ? .5 : 2.8) * (1 - t) + .15, { dir: [0, -1, 0], amp: .07, freq: .03, drag: .04, sides: 4, tint: 0x1a1918 }); }   // rags on the antlers, a mantle on the shoulders
  return T.finish(skin({ a: 0x86827a, b: 0x191817, freq: .08, rough: .9, glow: 0xfff0d0, glowI: 9, fogCap: .74 }));
}
const crown = colossus({ id: 'crown', name: 'The Crown', blurb: 'It stands in the bay and watches you. It was farther out an hour ago.', voice: 'howl', tpl: crownTpl,
  spawn(b) { this.think(b, 0); b.place(b.pos.x, -9, b.pos.z); },
  // only its head moves. Each fuse brings it 32 m closer to the bridge, mostly while you are not looking
  think(b, dt) { const m = b.mem, want = 430 - 32 * G.player.fuses; m.D = Math.max(want, (m.D ?? want) - (b.onScreen ? .25 : 7) * dt); if (m.D > want && !m.moved) { m.moved = true; G.sfx('howl', b.pos, { loud: .8, dist: 900, pitch: .6 }); } if (m.D <= want) m.moved = false;
    b.pos.set(-.45 * m.D, -9, -.893 * m.D); b.yaw = .467; b.vel.set(0, 0, 0); b.target.copy(G.camera.position); } });

export const DEFS = [bloat, mourner, warden, stilt, choir, palm, cathedral, periscope, horizon, bell, crown];
