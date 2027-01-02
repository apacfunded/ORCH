// Small crawling things. Seven cheap designs, a shared pack brain and one shared bite timer.
// Bodies are star-shaped "orbs" (displaced spheres) instead of SDF blobs: about 1-2k triangles and no build time.
import { THREE, G, P, clamp, lerp, damp, smooth, angDiff, roadOff, collide, solidsNear, los, BRIDGE_Z } from './core.js';
import { Tpl, skin, Beast } from './beast.js';
import { strand, ahead } from './rig.js';
import { spot, inView, navDir, distP, flareNear } from './ai.js';

const R = Math.random, rr = (a, b) => a + (b - a) * R(), TAU = 6.2832, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0), t1 = v3(), t2 = v3(), t3 = v3(), q1 = new THREE.Quaternion(), m4 = new THREE.Matrix4();

// ================= modelling helpers =================
const tc = [1, 1, 1];                       // tint the displacement function may write
const ink = (k, r = .02, g = .015, b = .015) => { k = clamp(k); tc[0] = lerp(tc[0], r, k); tc[1] = lerp(tc[1], g, k); tc[2] = lerp(tc[2], b, k); };
// soft round bump around direction (X,Y,Z), w = angular width in radians
const bump = (x, y, z, X, Y, Z, w) => { const l = Math.hypot(X, Y, Z); x -= X / l; y -= Y / l; z -= Z / l; return Math.exp(-(x * x + y * y + z * z) / (w * w)); };
// Displaced ellipsoid, pole toward +z so the detail sits on the front. f(x,y,z unit dir) -> radius factor. bones: front to back.
function orb(T, bones, c, d, f, { u = 14, v = 10, tint = [1, 1, 1], front = 1.25, gl = 0 } = {}) {
  const bs = Array.isArray(bones) ? bones : [bones], p = [], n = [], cl = [], I = [];
  const put = (x, y, z) => { tc[0] = tc[1] = tc[2] = 1; const s = f ? f(x, y, z) : 1; p.push(c[0] + x * d[0] * s, c[1] + y * d[1] * s, c[2] + z * d[2] * s); n.push(0, 0, 0); cl.push(tc[0] * tint[0], tc[1] * tint[1], tc[2] * tint[2]); };
  put(0, 0, 1); for (let i = 1; i < v; i++) { const th = Math.PI * (i / v) ** front; for (let j = 0; j < u; j++) { const a = (j + (i % 2) * .5) / u * TAU; put(Math.sin(th) * Math.cos(a), Math.sin(th) * Math.sin(a), Math.cos(th)); } } put(0, 0, -1);
  const V = (i, j) => 1 + (i - 1) * u + j % u, last = p.length / 3 - 1;
  for (let j = 0; j < u; j++) { I.push(0, V(1, j), V(1, j + 1), last, V(v - 1, j + 1), V(v - 1, j)); for (let i = 1; i < v - 1; i++) I.push(V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j), V(i + 1, j + 1), V(i, j + 1)); }
  for (let i = 0; i < I.length; i += 3) { const [A, B, C] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], ax = p[B] - p[A], ay = p[B + 1] - p[A + 1], az = p[B + 2] - p[A + 2], bx = p[C] - p[A], by = p[C + 1] - p[A + 1], bz = p[C + 2] - p[A + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; for (const q of [A, B, C]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; } }
  const o = T.P.length / 3;
  for (let i = 0; i < p.length; i += 3) {
    let a = bs[0], b = a, w = 0; const z = p[i + 2];
    for (let k = 0; k < bs.length - 1; k++) { const z0 = T.binds[bs[k]][2], z1 = T.binds[bs[k + 1]][2]; if (z <= z0) { a = bs[k]; b = bs[k + 1]; w = clamp((z0 - z) / (z0 - z1)); } }
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; T.vert(p[i], p[i + 1], z, n[i] / l, n[i + 1] / l, n[i + 2] / l, cl[i], cl[i + 1], cl[i + 2], gl, null, a, b, w);
  }
  for (const i of I) T.I.push(o + i);
}
// Radius function of a wasted human face. flip: upside down. gape: mouth size. ink 0 = features only pressed into the skin.
const faceF = ({ flip = 1, gape = .3, dark = 1, deep = .3, eyes = 1 } = {}) => (x, y, z) => {
  y *= flip; const s = bump(x, y, z, .42, .14, .85, .3) + bump(x, y, z, -.42, .14, .85, .3), m = bump(x * .8, y, z, 0, -.56, .8, gape), ch = bump(x, y, z, .62, -.25, .7, .3) + bump(x, y, z, -.62, -.25, .7, .3);
  const nose = bump(x * 1.6, y * .8, z, 0, -.1, 1, .16), brow = bump(x * .5, y * 1.6, z, 0, .42, .85, .22);
  ink(dark * smooth(.2, .62, s) * eyes * .96); ink(dark * smooth(.22, .55, m)); return 1 - .26 * s * eyes - deep * m - .1 * ch + .2 * nose + .09 * brow - .1 * Math.max(0, -y) * (1 - z * z);
};
const digit = (T, b, pts, r, tint = 0xffffff, sides = 4, seg = 2) => T.tube(b, pts, r, r * .55, { sides, seg, tint });
const tooth = (T, b, x, y, z, dx, dy, dz, len, r, tint = 0xb3a27e) => T.tube(b, [[x, y, z], [x + dx * len, y + dy * len, z + dz * len]], r, r * .55, { sides: 4, tint, gl: 3 });
// Low-poly tracking eyeball (the iris is drawn per pixel, so 140 triangles are enough).
function eyeball(T, parent, at, r, glow = false) {
  const b = T.bone(parent, at, { eye: true, jitter: .5 }), g = new THREE.SphereGeometry(1, 10, 8), p = g.attributes.position, o = T.P.length / 3;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); T.vert(at[0] + x * r, at[1] + y * r, at[2] + z * r, x, y, z, 1, 1, 1, glow ? 2 : 1, [x, y, z], b, b, 0); } for (let i = 0; i < g.index.count; i++) T.I.push(o + g.index.getX(i)); return b;
}
const knee = (r0, r1, k) => t => lerp(r0, r1, t) + k * Math.exp(-((t - .5) ** 2) * 90);
const leg = (T, b, at, len, r, o) => T.chain(b, at, o.n || 3, len, r, { mode: 'leg', sub: 2, sides: 5, ...o });
// Fingers on the end of a planted limb. Tip frame: +y down the limb, -z toward the creature's front.
function paw(T, c, n, len, r, dir = -1, spread = .6) { const id = c.ids[c.n - 1], [x, y] = T.binds[id]; for (let i = 0; i < n; i++) { const a = (i / (n - 1) - .5) * 2 * spread, l = len * (1 - .3 * Math.abs(a)), sx = Math.sin(a) * l, cz = Math.cos(a) * l * dir; digit(T, id, [[x + sx * .1, y - r, 0], [x + sx * .55, y - r * 1.6, cz * .55], [x + sx, y + r * .8, cz]], r, 0xffffff, 4, 2); } }

const R1 = i => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5; return x - Math.floor(x); };

// ================= shared state: player motion, nearby hiding places, bite timer =================
const S = { t: -1, px: 0, pz: 0, vx: 0, vz: 0, speed: 0, jolt: 0, still: 0, play: 0, fx: 0, fz: -1, near: -9, walls: [], cars: [], lamps: [], hit: -99, leap: -99, snd: -9 };
const sx = o => o.x ?? o.pos?.x ?? 0, sz = o => o.z ?? o.pos?.z ?? 0;
function gatherNear(src, out, d) { out.length = 0; for (const o of src) { const x = sx(o) - S.px, z = sz(o) - S.pz; if (x * x + z * z < d * d) out.push(o); } }
function shared(dt) {
  if (S.t === G.t) return; S.t = G.t; const p = G.player.pos, k = 1 - Math.exp(-10 * dt), x = (p.x - S.px) / (dt || 1), z = (p.z - S.pz) / (dt || 1), jump = Math.hypot(x, z) > 60, was = S.speed;
  S.px = p.x; S.pz = p.z; if (!jump) { S.vx += (x - S.vx) * k; S.vz += (z - S.vz) * k; } S.speed = Math.hypot(S.vx, S.vz); S.jolt = Math.abs(S.speed - was) / (dt || 1);
  S.still = S.speed < .4 ? S.still + dt : 0; S.play = G.state === 'play' ? S.play + dt : G.state === 'menu' || G.state === 'dead' ? 0 : S.play;
  G.camera.getWorldDirection(t1); const l = Math.hypot(t1.x, t1.z) || 1; S.fx = t1.x / l; S.fz = t1.z / l;
  if (G.t < S.hit) S.hit = S.leap = S.snd = -99;
  if (Math.abs(G.t - S.near) > 1.5) { S.near = G.t; gatherNear(G.walls, S.walls, 48); gatherNear(G.carSpots, S.cars, 48); gatherNear(G.lampSpots, S.lamps, 40); }
}
const canBite = () => G.state === 'play' && !G.player.hidden && G.t - S.hit > 5;
function bite(b) { if (!canBite()) return false; S.hit = G.t; S.biter = b; G.sfx('hit', b.pos, { pitch: 1.5, loud: .6 }); G.hurt(1, b); return true; }
// Sounds are rationed across the whole swarm so it stays a texture and not a wall of noise.
function sound(b, name, o) { if (G.t - S.snd < .22 || (b.dist ?? 99) > 30) return; S.snd = G.t; G.sfx(name, b.pos, o); }
function mutter(b, dt, name, a, c, pitch, loud = .35) { const m = b.mem; m.snd = (m.snd ?? rr(0, c)) - dt; if (m.snd <= 0) { m.snd = rr(a, c); sound(b, name, { pitch: pitch * rr(.85, 1.2), loud, dist: 20 }); } }

// A hiding place min..max metres from the player, out of view: under a car, at a wall foot, or a gutter drain.
function lair(min, max) {
  const p = G.player.pos;
  if (p.z < BRIDGE_Z + 6) return { x: (R() < .5 ? -1 : 1) * rr(5, 7), z: clamp(p.z + (R() < .5 ? -1 : 1) * rr(min, max), BRIDGE_Z - 186, BRIDGE_Z + 20) };
  for (let i = 0; i < 26; i++) {
    let x, z; const k = R();
    if (k < .4 && S.cars.length) { const c = S.cars[R() * S.cars.length | 0]; x = sx(c) + rr(-.5, .5); z = sz(c) + rr(-.5, .5); }
    else if (k < .75 && S.walls.length) { const w = S.walls[R() * S.walls.length | 0], u = rr(-.5, .5) * w.w; x = w.x + w.nz * u + w.nx * .6; z = w.z - w.nx * u + w.nz * .6; }
    else { const s = spot(min, max, true); x = s.x; z = s.z; if (Math.abs(roadOff(x)) < 8 && Math.abs(roadOff(z)) > 9) x += Math.sign(roadOff(x) || 1) * 7.7 - roadOff(x); else if (Math.abs(roadOff(z)) < 8 && Math.abs(roadOff(x)) > 9) z += Math.sign(roadOff(z) || 1) * 7.7 - roadOff(z); }
    const d = Math.hypot(x - p.x, z - p.z); if (d < min || d > max || Math.abs(x) > 242 || z > 242) continue; if (i < 20 && inView(t3.set(x, .4, z))) continue; return { x, z };
  }
  return spot(min, max, true);
}

// ================= instance setup: stop-motion timing, flattening when run over, extra bone work =================
function setup(b) {
  if (b._swarm) return; b._swarm = true; b.hold = 0; b.stut = 0; const base = Beast.prototype.pose;
  // An overstretched planted foot is dragged along. (Beast.limb collapses 'curve' limbs to the world origin when the foot is out of reach.)
  b.limb = function (A, F, len, ...o) { const D = A.distanceTo(F); if (D > len * .99) F.lerp(A, 1 - len * .99 / D); Beast.prototype.limb.call(this, A, F, len, ...o); };
  b.pose = function (dt) {
    if (this.dead) return corpse(this, dt, base);
    const step = Math.max(this.stut, (this.dist || 0) > 24 ? .05 : 0); this.hold += dt; if (this.ready && this.hold < step) return; dt = this.hold; this.hold = 0;
    const ts = this.timeScale; if (dt > .05) this.timeScale = ts * Math.min(dt / .05, 4); base.call(this, Math.min(dt, .05)); this.timeScale = ts; this.def.post && this.def.post(this, dt);
  };
}
function corpse(b, dt, base) {
  const was = b.deadT; b.deadT += dt; if (was < .3) { b.vel.set(0, 0, 0); base.call(b, .02); b.def.post && b.def.post(b, .02); const s = lerp(1, .16, smooth(0, .09, b.deadT)), w = lerp(1, 1.3, smooth(0, .09, b.deadT)), g = G.ground(b.pos.x, b.pos.z) + .01; for (const o of b.bones) { const e = o.matrixWorld.elements; for (let c = 0; c < 4; c++) { const t = c * 4, k = c === 3; e[t] = k ? b.pos.x + (e[t] - b.pos.x) * w : e[t] * w; e[t + 1] = k ? g + Math.max(e[t + 1] - g, 0) * s : e[t + 1] * s; e[t + 2] = k ? b.pos.z + (e[t + 2] - b.pos.z) * w : e[t + 2] * w; } } }
  if (b.deadT > 15 && (b.deadT > 30 || !inView(b.pos))) b.def.spawn(b);
}
function kill(b) { b.dead = true; b.deadT = 0; b.hunting = false; b.up.copy(UP); b.pos.y = G.ground(b.pos.x, b.pos.z); G.sfx('splat', b.pos, { pitch: rr(.8, 1.3) }); G.shake = Math.max(G.shake, .12); }
function put(b, x, z, o = {}) { setup(b); b.dead = false; b.mem = { rise: 1, seq: -1, ...o }; b.up.copy(UP); b.pitch = b.roll = b.hOff = b.reach = 0; b.timeScale = 1; b.hunting = false; b.scale = b._sc || (b._sc = rr(.85, 1.18)); b.yaw = R() * TAU; b.vel.set(0, 0, 0); b.place(x, G.ground(x, z), z); b.hold = 1; }
const settle = (min = 12, max = 45) => b => { const s = lair(min, max); put(b, s.x, s.z); };
const loose = b => { for (const k of b.chains) if (k.c.o.mode === 'leg') k.init = false; }; // legs hang free while airborne

// Work every crawler does each frame. Returns false when the creature was killed or moved away.
function common(b, dt, leash = 34) {
  shared(dt); setup(b); const m = b.mem, d = b.dist = distP(b); b.target.copy(G.camera.position); if (G.state === 'dying' && S.biter === b) { b.vel.set(0, 0, 0); return false; } // hold still for the death camera
  if (G.player.car && S.speed > 4 && b.pos.y < 1.3 && !m.ride) { const l = S.speed, ax = S.px + S.vx / l * 1.6, az = S.pz + S.vz / l * 1.6; if (d < 1.8 || Math.hypot(b.pos.x - ax, b.pos.z - az) < 1.8) { kill(b); return false; } }
  m.look = (m.look ?? R() * .25) - dt; if (m.look <= 0) { m.look = .22; m.vis = d < 60 && inView(t3.set(b.pos.x, b.pos.y + .3, b.pos.z)); }
  m.away = d > leash && !m.vis ? (m.away || 0) + dt : 0; if (d > 70 || m.away > 2.5) { b.def.spawn(b); return false; }
  const p = G.player, dx = b.pos.x - p.pos.x, dz = b.pos.z - p.pos.z; m.lit = p.light && !p.hidden && !p.car && m.vis && d < 20 && (dx * S.fx + dz * S.fz) / (d || 1) > .93;
  m.rise = Math.max(0, (m.rise || 0) - dt * 2.2); b.setVisible(d < 56); b.mesh.castShadow = d < 13; return true;
}
// Steer toward a point. Handles walls, skirting, the bridge edge and the climb out of the ground. off = body angle against the travel direction.
function go(b, x, z, speed, dt, { turn = 9, off = 0, weave = 0, r = .3 } = {}) {
  const m = b.mem; let dx = x - b.pos.x, dz = z - b.pos.z; const d = Math.hypot(dx, dz);
  if (d < .25 || speed <= 0) { rest(b, dt); return d; }
  m.nav = (m.nav || 0) - dt; if (m.nav <= 0) { m.nav = rr(.3, .5); m.free = los(t1.set(b.pos.x, 2.3, b.pos.z), t2.set(x, 2.3, z)); if (!m.free) { navDir(b.pos, t1); m.nx = t1.x; m.nz = t1.z; } }
  if (!m.free) { dx = m.nx; dz = m.nz; } let h = Math.atan2(dx, dz); if (weave) h += Math.sin(b.t * 7 + (b.index || 0) * 2) * weave;
  if (m.skirt > 0) { m.skirt -= dt; h += m.sk; }
  m.h = m.h === undefined ? h : m.h + angDiff(m.h, h) * (1 - Math.exp(-turn * dt)); b.yaw += angDiff(b.yaw, m.h + off) * (1 - Math.exp(-14 * dt));
  b.vel.set(Math.sin(m.h) * speed, 0, Math.cos(m.h) * speed); const ox = b.pos.x, oz = b.pos.z; b.pos.x += b.vel.x * dt; b.pos.z += b.vel.z * dt;
  collide(b.pos, r, 99, 2); // solids under 2 m are ignored: small things go under cars
  if (Math.hypot(b.pos.x - ox, b.pos.z - oz) < speed * dt * .35) { m.stuck = (m.stuck || 0) + dt; if (m.stuck > .25) { m.stuck = 0; m.skirt = .7; m.sk = (R() < .5 ? -1 : 1) * rr(1.1, 1.9); } }
  floor(b, dt); return d;
}
function floor(b, dt) { const p = b.pos, m = b.mem; if (p.z < BRIDGE_Z) { if (Math.abs(p.x) > 7.2) { if (p.z > BRIDGE_Z - 2) p.z = BRIDGE_Z; else p.x = clamp(p.x, -7.2, 7.2); } } p.y = damp(p.y, G.ground(p.x, p.z), 16, dt); b.hOff = -(m.rise || 0) * b.tpl.H * 1.2 + (m.dip || 0); if (m.rise > .05) loose(b); }
function rest(b, dt) { b.vel.set(0, 0, 0); floor(b, dt); }
const facePlayer = (b, k, dt, off = 0) => { b.yaw += angDiff(b.yaw, Math.atan2(S.px - b.pos.x, S.pz - b.pos.z) + off) * (1 - Math.exp(-k * dt)); };
// Run / freeze rhythm. Returns true while running; m.fresh is true on the first frame of a new run.
function bursts(b, dt, r0, r1, s0, s1) { const m = b.mem; m.fresh = false; m.bt = (m.bt ?? R()) - dt; if (m.bt <= 0) { m.run = !m.run; m.fresh = m.run; m.bt = m.run ? rr(r0, r1) : rr(s0, s1); } return m.run; }

// ================= pack brain =================
const packs = {};
// Modes: lurk (at walls and cars), follow (edge of the light), cross (file across the road ahead), circle, gather (around a still or hidden player), attack, scatter.
function pack(b, modes) {
  const id = b.def.id, g = packs[id] || (packs[id] = { m: [], mode: 'lurk', until: -1, seq: 0, a: 0, w: 1 }); g.m[b.index || 0] = b;
  if (G.t > g.until || g.until - G.t > 30) {
    let k = modes[R() * modes.length | 0]; const p = G.player, lead = leader(g, b);
    if (p.hidden || S.still > 3) k = k === 'attack' && !p.hidden ? k : R() < .75 ? 'gather' : 'circle';
    if (k === 'attack' && (!canBite() || S.play < 40 || p.car || lead.dist > 30)) k = 'follow'; if (p.car && (k === 'gather' || k === 'circle') && S.speed > 2) k = 'cross';
    set(g, k); if (k === 'cross') {
      const along = Math.abs(roadOff(S.px)) <= Math.abs(roadOff(S.pz)), lead = p.car ? clamp(S.speed * 2.2, 14, 34) : rr(8, 15); g.along = along; g.side = R() < .5 ? -1 : 1; // perpendicular to the street the player is on
      if (along) { g.cx = S.px - roadOff(S.px); g.cz = S.pz + (S.fz < 0 ? -1 : 1) * lead; } else { g.cz = S.pz - roadOff(S.pz); g.cx = S.px + (S.fx < 0 ? -1 : 1) * lead; }
    } }
  return g;
}
const span = { lurk: [3, 6], follow: [5, 9], cross: [5, 7], circle: [4, 7], gather: [5, 8], attack: [7, 10], scatter: [2.2, 3.5] };
function set(g, mode) { g.mode = mode; g.seq++; g.t0 = G.t; g.until = G.t + rr(...span[mode]); g.a = R() * TAU; g.w = (R() < .5 ? -1 : 1) * rr(.5, 1.1); }
const leader = (g, b) => { for (const x of g.m) if (x && !x.dead && x.mem) return x; return b; };
// Turn the pack's mode into this member's goal: m.gx, m.gz and m.wait (true = hold still).
function goal(b, g, { ring = 6, edge = 12, lag = .3 } = {}) {
  const m = b.mem, i = b.index || 0, p = G.player.pos, fresh = m.seq !== g.seq; m.seq = g.seq; m.wait = false;
  if (fresh) { m.a = R() * TAU; m.ok = false; }
  if (g.mode === 'cross') {
    if (fresh) { const o = (i % 3 - 1) * .8 + rr(-.4, .4); m.ex = g.along ? g.cx - g.side * 9.6 : g.cx + o; m.ez = g.along ? g.cz + o : g.cz - g.side * 9.6; m.go = G.t + i * lag;
      const x = g.along ? g.cx + g.side * 9.6 : g.cx + o, z = g.along ? g.cz + o : g.cz + g.side * 9.6; if (!m.vis && b.dist > 7 && Math.abs(x) < 242 && Math.abs(z) < 242) { const c = { x, z }; if (!collide(c, .3, 99, 2)) { b.place(x, G.ground(x, z), z); b.hold = 1; m.rise = 1; m.h = undefined; m.nav = 0; } } }
    m.gx = m.ex; m.gz = m.ez; if (G.t < m.go) { m.wait = true; m.rise = Math.max(m.rise, .99); } return;
  }
  if (g.mode === 'circle' || g.mode === 'gather') { const a = g.a + i / g.m.length * TAU + (g.mode === 'circle' ? g.w * (G.t - g.t0) : 0), q = g.mode === 'circle' ? ring : Math.max(1.7, ring * .45 + (i % 3) * .5) + (G.player.hidden ? 1.1 : 0); m.gx = p.x + Math.sin(a) * q; m.gz = p.z + Math.cos(a) * q; return; }
  if (g.mode === 'follow') { const l = leader(g, b); if (l === b) { const s = g.w > 0 ? 1 : -1, c = Math.cos(1.9 * s), n = Math.sin(1.9 * s); m.gx = p.x + (S.fx * c + S.fz * n) * edge; m.gz = p.z + (-S.fx * n + S.fz * c) * edge; } else { m.gx = l.pos.x + Math.sin(m.a) * (.7 + i * .25); m.gz = l.pos.z + Math.cos(m.a) * (.7 + i * .25); } return; }
  if (g.mode === 'scatter') { if (fresh) { const a = Math.atan2(b.pos.x - p.x, b.pos.z - p.z) + rr(-.9, .9); m.gx = b.pos.x + Math.sin(a) * 14; m.gz = b.pos.z + Math.cos(a) * 14; } return; }
  if (g.mode === 'attack') { const a = g.a + i * 2.4; m.gx = p.x + Math.sin(a) * 2.6; m.gz = p.z + Math.cos(a) * 2.6; return; }
  if (fresh || m.gx === undefined) { let best = 1e9; m.gx = b.pos.x; m.gz = b.pos.z; for (let k = 0; k < 6; k++) { const s = R() < .5 ? S.cars : S.walls; if (!s.length) continue; const o = s[R() * s.length | 0], w = o.nx !== undefined, u = w ? rr(-.5, .5) * o.w : rr(-1, 1), x = w ? o.x + o.nz * u + o.nx * .5 : sx(o) + u, z = w ? o.z - o.nx * u + o.nz * .5 : sz(o) + rr(-1, 1), d = Math.hypot(x - b.pos.x, z - b.pos.z) + Math.abs(Math.hypot(x - p.x, z - p.z) - edge); if (d < best) { best = d; m.gx = x; m.gz = z; } } }
}
// Burning flare: the whole pack breaks.
function spooked(b, g) { const f = flareNear(b, 9); if (!f) return false; if (g.mode !== 'scatter') { set(g, 'scatter'); sound(b, b.def.voice, { pitch: 1.6, loud: .6 }); } const a = Math.atan2(b.pos.x - f.pos.x, b.pos.z - f.pos.z); b.mem.seq = g.seq; b.mem.gx = b.pos.x + Math.sin(a) * 9; b.mem.gz = b.pos.z + Math.cos(a) * 9; return true; }

// Leap: crouch and tremble (the warning), fly at where the player will be, land, recover. Side-stepping always beats it.
function leap(b, wind, call, pitch) { const m = b.mem; S.leap = G.t; m.lp = 'wind'; m.lt = m.lw = wind; b.hunting = true; G.sfx(call, b.pos, { pitch, loud: .9 }); }
const mayLeap = b => canBite() && G.t - S.leap > 1.8 && b.dist > 1.4 && b.dist < 4.6 && !b.mem.lp && b.mem.rise <= 0;
function leaping(b, dt, height = .9) {
  const m = b.mem; if (!m.lp) return false; m.lt -= dt; const p = G.player;
  if (m.lp === 'wind') { rest(b, dt); facePlayer(b, 12, dt); const k = 1 - m.lt / m.lw; m.dip = -b.tpl.H * .3 * smooth(0, .5, k); b.pitch = -.35 * k; b.roll = Math.sin(G.t * 70) * .07 * k; if (m.lt <= 0) { m.lp = 'air'; m.lt = m.ld = .42; m.sx = b.pos.x; m.sy = b.pos.y; m.sz = b.pos.z; const x = S.px + clamp(S.vx, -4, 4) * .38 - b.pos.x, z = S.pz + clamp(S.vz, -4, 4) * .38 - b.pos.z, l = Math.hypot(x, z) || 1, c = Math.min(l, 4.8) / l; m.tx = b.pos.x + x * c; m.tz = b.pos.z + z * c; m.bit = false; m.dip = 0; b.hOff = 0; } }
  else if (m.lp === 'air') { const u = clamp(1 - m.lt / m.ld); b.pos.set(lerp(m.sx, m.tx, u), lerp(m.sy, G.ground(m.tx, m.tz), u) + Math.sin(u * Math.PI) * height, lerp(m.sz, m.tz, u)); b.vel.set(0, 0, 0); b.pitch = lerp(-.7, .5, u); b.roll = 0; loose(b); if (!m.bit && u > .55 && distP(b) < 1 && !p.car) m.bit = bite(b); if (m.lt <= 0) { collide(b.pos, .3, 99, 2); m.lp = 'land'; m.lt = .7; sound(b, 'land', { pitch: 1.7, loud: .4 }); } }
  else { rest(b, dt); b.pitch = damp(b.pitch, 0, 6, dt); m.dip = -b.tpl.H * .25 * clamp(m.lt / .7); if (m.lt <= 0) { m.lp = null; m.dip = 0; b.hunting = false; const g = packs[b.def.id]; if (g && m.bit) { set(g, 'scatter'); g.until = G.t + 6; } } }
  return true;
}

// ================= 1 SCUTTLE =================
const scuttle = {
  id: 'scuttle', name: 'The Scuttle', blurb: 'They run belly-up on their hands and heels, and the heads just hang there, watching.', kind: 'swarm', count: 5, wake: 0, voice: 'chitter', free: true,
  tpl() {
    const T = new Tpl(101); T.H = .66; const hip = T.bone(-1, [0, .4, -.2], { sway: .03 }), chest = T.bone(hip, [0, .43, .1], { sway: .05, twitch: .12 });
    // torso bent into a bridge: ribs pushed up at the sky, stomach sucked in
    orb(T, [chest, hip], [0, .42, -.03], [.125, .08, .29], (x, y, z) => { const rib = smooth(-.1, .5, z), w = bump(x, y, z, 0, .8, -.25, .6); ink(.55 * smooth(.3, .9, Math.sin(z * 26)) * rib * smooth(.05, .5, Math.abs(x)), .25, .2, .18); return 1 + .28 * rib * Math.max(y, 0) - .5 * w + .045 * Math.sin(z * 26) * rib - .22 * bump(x, y, z, 0, 0, -.35, .5) * Math.abs(x); }, { u: 14, v: 16, front: 1 });
    const head = T.bone(chest, [0, .36, .3], { look: .9, maxYaw: 1.3, maxPitch: .7, twitch: .35 }); T.head = head; T.headR = .12;
    T.tube(chest, [[0, .43, .2], [0, .43, .3], [0, .37, .35]], .05, .042, { sides: 6, seg: 3 });
    orb(T, head, [0, .29, .36], [.085, .115, .1], faceF({ flip: -1, gape: .4, deep: .45 }), { u: 16, v: 13, front: 1.5 });
    for (const s of [-1, 1]) eyeball(T, head, [s * .037, .274, .419], .016);
    for (let i = 0; i < 4; i++) tooth(T, head, (i - 1.5) * .014, .335, .435, 0, 1, 0, .018, .006);
    for (let i = 0; i < 24; i++) { const a = -Math.PI * (i + R1(i)) / 24, x = Math.cos(a) * .066, z = .34 + Math.sin(a) * .058, q = R1(i + 9) - .5, d = .02 + .1 * R1(i + 3); strand(T, [[x, .225, z], [x * 1.3, .13, z - .015], [x * 1.2 + .03 * q, d + .02, z - .06], [x * 1.1 + .05 * q, d * .6, z - .09 - .05 * R1(i + 5)]], .0065, i % 3 ? 0x0d0b0a : 0x2a241f, () => head, { r1: .0012 }); } // wet hair sweeping the road
    for (const s of [-1, 1]) {
      const a = leg(T, chest, [s * .12, .43, .13], .72, knee(.034, .019, .012), { rest: [s * .3, .02, .24], pole: [s * .7, 1, .1], stride: .2, lift: .09, stepT: .085, group: s > 0 ? 0 : 1 }); paw(T, a, 4, .11, .0095, 1);
      const l = leg(T, hip, [s * .085, .4, -.2], .86, knee(.05, .024, .014), { rest: [s * .25, .02, -.4], pole: [s * .5, 1, -.2], stride: .22, lift: .1, stepT: .09, group: s > 0 ? 1 : 0 }); paw(T, l, 4, .1, .011, 1, .35);
    }
    return T.finish(skin({ a: 0xa39a8c, b: 0x3a302b, freq: 16, wrinkle: .8, vein: .5, iris: 0x3c3a28, pupil: .22 }));
  },
  spawn: settle(),
  think(b, dt) {
    if (!common(b, dt)) return; const m = b.mem, g = pack(b, ['cross', 'cross', 'follow', 'lurk', 'circle', 'attack', 'attack']); b.stut = 1 / 13; mutter(b, dt, 'chitter', 5, 13, 1.25);
    if (leaping(b, dt)) { b.stut = 0; return; } if (!spooked(b, g)) goal(b, g, { ring: 5.5, edge: 12 });
    if (m.lit && !m.was) { m.flinch = .45; if (g.mode === 'follow' || g.mode === 'lurk') { m.bolt = true; } } m.was = m.lit; // caught in the beam: dead still, then the whole pack goes
    if (m.flinch > 0) { m.flinch -= dt; rest(b, dt); if (m.flinch <= 0 && m.bolt) { m.bolt = false; set(g, R() < .6 ? 'scatter' : 'cross'); } return; }
    if (g.mode === 'attack' && mayLeap(b) && R() < dt * 2.5) return leap(b, .62, 'screech', 1.7);
    const on = bursts(b, dt, .3, 1.1, .12, .6) || g.mode === 'cross' || g.mode === 'scatter'; if (m.fresh) { m.off = R() < .35 ? (R() < .5 ? -1.4 : 1.4) : R() < .15 ? Math.PI : 0; if (R() < .3) sound(b, 'chitter', { pitch: 1.5, loud: .25, dist: 14 }); }
    const d = on && !m.wait ? go(b, m.gx, m.gz, g.mode === 'circle' ? 4.8 : 6.4, dt, { off: m.off || 0, weave: .25, turn: 11 }) : (rest(b, dt), 9); if (d < .6) facePlayer(b, 5, dt);
  },
  // Puppet: runs in stop-motion from b.vel alone; freezes dead still between moves, head lolling round to look
  anim(b, dt) { setup(b); ahead(b); b.stut = 1 / 13; const v = b.vel.length(); b.pitch = v > .3 ? .05 * Math.sin(b.t * 23) : 0; b.roll = v > .3 ? .07 * Math.sin(b.t * 17 + (b.index || 0)) : 0; b.hOff = v > .3 ? -.03 : -.09 * smooth(-.2, .6, Math.sin(b.t * .8 + (b.index || 0) * 2)); },
};

// ================= 2 KNUCKLES =================
const knuckles = {
  id: 'knuckles', name: 'Knuckles', blurb: 'Keep the light on them and they stay still. There are always more behind you.', kind: 'swarm', count: 8, wake: 0, voice: 'click', free: true,
  tpl() {
    const T = new Tpl(102); T.H = .4; const palm = T.bone(-1, [0, .17, 0], { sway: .05, swayF: .6 }); T.head = palm; T.headR = .12;
    orb(T, palm, [0, .165, 0], [.088, .036, .105], (x, y, z) => 1 + .16 * smooth(.2, .9, z) * Math.cos(x * 11) * Math.max(y, .2) + .25 * bump(x, y, z, .9, -.2, -.3, .5) - .15 * bump(x, y, z, 0, 1, -.1, .4), { u: 16, v: 10, front: 1 });
    T.tube(palm, [[0, .165, -.06], [0, .19, -.12], [0, .26, -.145], [0, .295, -.135]], .045, .05, { sides: 8, seg: 5, profile: t => .046 - .016 * Math.sin(t * 3.1) + .012 * t });
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, c = Math.cos(a), s = Math.sin(a); digit(T, palm, [[c * .045, .29, -.135 + s * .045], [c * .058, .31, -.135 + s * .058], [c * .054, .325 + .01 * (i % 3), -.135 + s * .054]], .011, 0x6a3a34, 4, 2); } // torn cuff of skin holding the eye
    eyeball(T, palm, [0, .345, -.13], .05);
    for (let i = 0; i < 4; i++) { const x = (i - 1.5) * .046, l = [.3, .34, .33, .27][i], c = T.chain(palm, [x, .168, .085], 4, l, t => .019 - .007 * t + .006 * Math.exp(-((t - .34) ** 2) * 160) + .004 * Math.exp(-((t - .68) ** 2) * 160), { mode: 'leg', bend: 'curve', wob: 0, sub: 2, sides: 5, rest: [x * 2.3, .01, .2 - .03 * Math.abs(i - 1.4)], pole: [x * 3, 1, .35], stride: .07, lift: .05, stepT: .07, group: i % 2 }); nail(T, c); }
    nail(T, T.chain(palm, [.075, .16, -.03], 4, .25, t => .023 - .008 * t, { mode: 'leg', bend: 'curve', wob: 0, sub: 2, sides: 5, rest: [.2, .01, .03], pole: [.7, 1, 0], stride: .07, lift: .05, stepT: .07, group: 1 }));
    return T.finish(skin({ a: 0xb0a596, b: 0x51403a, freq: 24, wrinkle: 1.1, vein: .8, iris: 0x5b7382, pupil: .2 }));
  },
  spawn: settle(8, 32),
  think(b, dt) {
    if (!common(b, dt, 26)) return; const m = b.mem, g = pack(b, ['follow', 'creep', 'creep', 'cross', 'lurk']), p = G.player, i = b.index || 0; mutter(b, dt, 'click', 4, 11, 1.6, .3);
    b.timeScale = 1; if (m.lit) { m.seen = (m.seen || 0) + dt; } else m.seen = Math.max(0, (m.seen || 0) - dt * .7);
    if (m.lit && m.seen < 1.1 + (i % 4) * .35) { b.timeScale = .001; b.vel.set(0, 0, 0); m.slip = 0; return; } // not a finger moves
    if (spooked(b, g)) { go(b, m.gx, m.gz, 6, dt, { weave: .3 }); return; }
    if (m.lit || m.slip > 0) { // pours sideways out of the beam, then round behind the player
      if (m.lit) m.slip = 1.1; m.slip -= dt; const s = (b.pos.x - S.px) * S.fz - (b.pos.z - S.pz) * S.fx > 0 ? 1 : -1; go(b, b.pos.x + S.fz * s * 4 + S.fx, b.pos.z - S.fx * s * 4 + S.fz, 5.6, dt, { weave: .2, off: -s * 1.2 }); return; }
    if (g.mode === 'creep' || g.mode === 'follow' || g.mode === 'attack') { const a = Math.atan2(-S.fx, -S.fz) + ((i + .5) / 8 - .5) * 2.3, q = (g.mode === 'creep' ? 2.4 : 6) + (i % 3) * .8; m.seq = g.seq; m.wait = false; m.gx = S.px + Math.sin(a) * q; m.gz = S.pz + Math.cos(a) * q; } else goal(b, g, { ring: 4, edge: 9, lag: .16 });
    const d = Math.hypot(m.gx - b.pos.x, m.gz - b.pos.z); if (m.wait || d < .35) { rest(b, dt); facePlayer(b, 4, dt); drum(b); } else if (bursts(b, dt, .6, 2.2, .1, .4) || d > 8) go(b, m.gx, m.gz, d > 6 ? 5.8 : 2.8, dt, { weave: .45, turn: 6 }); else { rest(b, dt); drum(b); }
    if (g.mode === 'creep' && b.dist < 3 && R() < dt * .25) sound(b, 'click', { pitch: 2, loud: .4, dist: 12 });
  },
  // Puppet: b.mem.still = true (or in the light): not a finger moves; otherwise they drum while they wait
  anim(b) { setup(b); ahead(b); b.timeScale = b.mem.still ? .001 : 1; if (!b.mem.still) drum(b); },
};
span.creep = [6, 10];
function nail(T, c) { const id = c.ids[3], [x, y] = T.binds[id]; T.tube(id, [[x, y - .03, -.006], [x, y + .012, -.011]], .0085, .006, { sides: 4, tint: 0x241a14, gl: 3 }); }
// Waiting fingers tap one after another.
function drum(b) { const t = b.t * 2.2 % 2.2; for (let i = 0; i < 4; i++) { const k = b.chains[i], u = clamp((t - i * .11) / .16); if (k.step < 0 && k.init && u > 0 && u < 1 && !b.vel.lengthSq()) k.foot.y = b.pos.y + .01 + Math.sin(u * Math.PI) * .07; else if (k.step < 0 && k.init && !b.vel.lengthSq()) k.foot.y = b.pos.y + .01; } }

// ================= 3 GNAW =================
const gnaw = {
  id: 'gnaw', name: 'Gnaw', blurb: 'Somebody\'s mouth, grown wide enough to need legs. It never learned to stop chewing.', kind: 'swarm', count: 5, wake: 1, voice: 'gurgle', free: true,
  tpl() {
    const T = new Tpl(103); T.H = .55; const root = T.bone(-1, [0, .28, -.12]), up = T.bone(root, [0, .29, -.13], { rx: -.22, twitch: .1 }), lo = T.bone(root, [0, .27, -.13], { rx: .16 }); T.head = up; T.headR = .2; T.jaw = [up, lo];
    const half = q => (x, y, z) => { const in_ = smooth(.12, -.1, y * q); ink(in_, .36, .035, .04); ink(.8 * smooth(.16, .02, Math.abs(y * q - .1)) * smooth(-.3, .2, z), .3, .07, .07); ink(in_ * smooth(.75, .2, Math.hypot(x, z)), .05, .005, .008); return lerp(1, .42, in_ * (1 - .55 * smooth(.6, 1, Math.hypot(x, z)))) + .07 * bump(x, y * q, z, 0, .2, 1, .6) + .05 * Math.sin(x * 9) * Math.max(0, y * q); };
    orb(T, up, [0, .31, .03], [.175, .15, .19], half(1), { u: 18, v: 12, front: 1 }); orb(T, lo, [0, .25, .03], [.165, .12, .185], half(-1), { u: 18, v: 12, front: 1 });
    for (let i = 0; i < 12; i++) { const a = (i / 11 - .5) * 2.7, x = Math.sin(a), z = Math.cos(a), w = i % 5 === 2 ? 1.35 : 1; tooth(T, up, x * .15, .318, .03 + z * .165, x * .08, -1, z * .08, .062 * w, .0165, i % 4 === 1 ? 0x7d6a44 : 0xb5a684); tooth(T, lo, x * .14, .242, .03 + z * .158, x * .06, 1, z * .06, .05 * w, .0155, i % 3 === 1 ? 0x6b5836 : 0xaa9a78); }
    T.chain(lo, [0, .262, .0], 3, .3, t => .042 - .02 * t, { mode: 'wave', sub: 2, sides: 6, tint: 0x8a2f35, dir: [0, .12, 1], local: true, amp: .35, freq: 1.3, curl: -.1 });
    for (const s of [-1, 1]) { paw(T, leg(T, root, [s * .12, .24, -.08], .62, knee(.052, .02, .012), { rest: [s * .25, .02, -.06], pole: [s * .6, .7, -1], stride: .2, lift: .1, stepT: .1, group: 0 }), 4, .12, .012, -1); paw(T, leg(T, root, [s * .12, .2, .06], .34, knee(.03, .015, .008), { rest: [s * .2, .02, .16], pole: [s, .6, .3], stride: .16, lift: .07, stepT: .09, group: 1 }), 3, .07, .009, -1); }
    return T.finish(skin({ a: 0xa08a80, b: 0x4b2f2c, freq: 14, wrinkle: 1, vein: .9, rough: .4 }));
  },
  spawn: settle(),
  think(b, dt) {
    if (!common(b, dt)) return; const m = b.mem, g = pack(b, ['follow', 'cross', 'circle', 'attack', 'attack', 'lurk']); chew(b, dt, m.lp === 'wind' ? 1 : m.lp === 'air' ? 1.3 : 0); mutter(b, dt, 'gurgle', 6, 15, 1.7, .3);
    if (leaping(b, dt, 1.15)) { if (m.lp === 'land' && !m.cl) { m.cl = true; sound(b, 'crack', { pitch: 1.5, loud: .5 }); } return; } m.cl = false;
    if (!spooked(b, g)) goal(b, g, { ring: 4.5, edge: 11, lag: .4 }); if (g.mode === 'attack' && mayLeap(b) && R() < dt * 2) return leap(b, .7, 'rattle', 1.5);
    hop(b, dt, g);
  },
  anim(b, dt) { setup(b); chew(b, dt, 0); },
};
// Only moves by hopping, and every few hops goes the wrong way.
function hop(b, dt, g) {
  const m = b.mem; m.hp = (m.hp ?? R()) - dt;
  if (m.air) { const u = clamp(1 - m.hp / m.hd); b.vel.set(Math.sin(m.hh) * m.hv, 0, Math.cos(m.hh) * m.hv); b.pos.x += b.vel.x * dt; b.pos.z += b.vel.z * dt; collide(b.pos, .3, 99, 2); floor(b, dt); b.hOff += Math.sin(u * Math.PI) * m.hz; b.pitch = lerp(-.4, .3, u); b.yaw += m.spin * dt; loose(b); if (m.hp <= 0) { m.air = false; b.pitch = 0; b.vel.set(0, 0, 0); m.dip = -.1; m.snap = 1; m.hp = R() < .25 ? rr(.5, 1.3) : rr(.06, .22); if (R() < .35) sound(b, 'click', { pitch: .8, loud: .35, dist: 16 }); } return; }
  rest(b, dt); m.dip = damp(m.dip || 0, 0, 9, dt); const dx = m.gx - b.pos.x, dz = m.gz - b.pos.z, d = Math.hypot(dx, dz); if (d < .8) { facePlayer(b, 6, dt); if (m.hp < 0) m.hp = .2; if (R() < dt * 1.5) m.snap = 1; return; } if (m.wait) return;
  m.nav = (m.nav || 0) - dt; if (m.nav <= 0) { m.nav = .5; m.free = los(t1.set(b.pos.x, 2.3, b.pos.z), t2.set(m.gx, 2.3, m.gz)); if (!m.free) { navDir(b.pos, t1); m.nx = t1.x; m.nz = t1.z; } }
  const h = m.free ? Math.atan2(dx, dz) : Math.atan2(m.nx, m.nz); b.yaw += angDiff(b.yaw, h) * (1 - Math.exp(-10 * dt));
  if (m.hp <= 0) { const wrong = R() < .2; m.air = true; m.hp = m.hd = rr(.22, .36); m.hh = h + (wrong ? rr(1.2, 2.6) * (R() < .5 ? -1 : 1) : rr(-.35, .35)); m.hv = Math.min(wrong ? 3 : rr(5, 7.5), d / m.hd); m.hz = rr(.15, .5); m.spin = wrong ? rr(-9, 9) : 0; }
}
function chew(b, dt, open) { const m = b.mem, [u, l] = b.tpl.jaw; m.snap = Math.max(0, (m.snap || 0) - dt * 5); const c = open ? open * .75 : .16 + .16 * Math.sin(b.t * 9) * Math.sin(b.t * 1.7) + .5 * Math.sin(m.snap * Math.PI); m.jw = damp(m.jw || 0, c, 26, dt); m.pose ??= { [u]: [0, 0, 0], [l]: [0, 0, 0] }; m.pose[u][0] = -m.jw; m.pose[l][0] = m.jw * .7; m.pose[l][1] = .1 * Math.sin(b.t * 9); }

// ================= 4 THREAD =================
const TN = 15, TL = 2.1, HIST = 72, GAP = .035;
const thread = {
  id: 'thread', name: 'Thread', blurb: 'Two metres of fingers, all feeling for the same thing.', kind: 'swarm', count: 4, wake: 0, voice: 'rattle', free: true, seeAt: 26,
  tpl() {
    const T = new Tpl(104); T.H = .9; const root = T.bone(-1, [0, .07, 0], { look: .4, maxYaw: .6, maxPitch: .5, twitch: .2 }); T.head = root; T.headR = .15; const o = T.P.length / 3;
    const c = T.chain(root, [0, .07, 0], TN, TL, t => .034 + .014 * Math.sin(Math.min(t * 5, 1.57)) - .03 * t * t, { mode: 'free', sub: 1, sides: 6 }), bx = T.binds[c.ids[0]][0];
    for (let i = o; i < T.P.length / 3; i++) { T.P[i * 3] = bx + (T.P[i * 3] - bx) * 2; T.P[i * 3 + 2] *= .5; } // squash the tube into a ribbon
    for (let i = 0; i < TN; i++) { const id = c.ids[i], y = T.binds[id][1], t = i / (TN - 1), k = 1 - .45 * t; for (const s of [-1, 1]) for (let q = 0; q < 2; q++) { const yy = y + (q - .5) * .07, l = (.155 + .03 * Math.sin(i * 7 + q * 3)) * k; digit(T, id, [[bx + s * .05 * k, yy, 0], [bx + s * (.06 + l * .5), yy + .012, .045 * k], [bx + s * (.055 + l), yy + .035, -.055]], .0135 * k, q ? 0xffffff : 0xd8cfc4, 4, 2); } }
    // head: a raised fan of longer fingers around a lipless hole
    orb(T, root, [0, .075, .03], [.075, .04, .085], (x, y, z) => { const m = bump(x, y, z, 0, .25, 1, .42); ink(smooth(.4, .8, m), .1, .01, .015); return 1 - .5 * m; }, { u: 12, v: 8 });
    for (let i = 0; i < 7; i++) { const a = (i / 6 - .5) * 2.5, s = Math.sin(a), k = Math.cos(a), l = .2 + .05 * (i % 2); digit(T, root, [[s * .055, .085, .05 + k * .04], [s * (.07 + l * .5), .15 + .03 * k, .08 + k * l * .6], [s * (.06 + l * .8), .09 + .05 * (i % 2), .09 + k * l * 1.15]], .014, 0xffffff, 4, 4); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; tooth(T, root, Math.cos(a) * .028, .085 + Math.sin(a) * .016, .1, -Math.cos(a) * .4, -Math.sin(a) * .4, .6, .022, .006); }
    return T.finish(skin({ a: 0xa99c8b, b: 0x46352f, freq: 20, wrinkle: 1, vein: .6 }));
  },
  spawn(b) { const s = lair(12, 40); put(b, s.x, s.z); },
  think(b, dt) {
    if (!common(b, dt, 38)) return; const m = b.mem, g = pack(b, ['cross', 'follow', 'lurk', 'climb', 'climb', 'climb']), i = b.index || 0; mutter(b, dt, 'rattle', 7, 16, 1.8, .25);
    m.sp = damp(m.sp ?? 0, bursts(b, dt, 1.2, 3.5, .15, .7) ? (m.lit ? 5.5 : 3.4) : .0, 12, dt);
    if (m.wall) return climb(b, dt, m);
    if (spooked(b, g)) { go(b, m.gx, m.gz, 5.5, dt, { turn: 5, weave: .6 }); return; }
    if ((g.mode === 'climb' || m.lit) && !m.to && S.walls.length) { let best = 1e9; for (let k = 0; k < 14; k++) { const w = S.walls[R() * S.walls.length | 0], u = rr(-.42, .42) * w.w, d = Math.hypot(w.x + w.nz * u - b.pos.x, w.z - w.nx * u - b.pos.z); if (w.w > 3 && w.h > 3 && d < best) { best = d; m.to = w; m.u = u; } } }
    if (m.to) { const w = m.to, x = w.x + w.nz * m.u + w.nx * .32, z = w.z - w.nx * m.u + w.nz * .32, d = go(b, x, z, Math.max(m.sp, .8), dt, { turn: 7, weave: .5, r: .2 }); m.tt = (m.tt || 0) + dt; if (d < .35) { m.wall = w; m.y = .1; m.dir = 0; m.top = rr(2.5, Math.min(w.h - .6, 7)); m.wt = rr(6, 12); m.to = null; m.tt = 0; } else if (m.tt > 9) { m.to = null; m.tt = 0; } return; }
    goal(b, g, { ring: 5, edge: 10, lag: .8 }); if (!m.wait) { const d = go(b, m.gx, m.gz, m.sp, dt, { turn: 4, weave: .7 }); if (d < .5) m.seq = -1; } else rest(b, dt);
  },
  // Puppet: trails along the exact path it was walked; on a wall set b.up to the wall's normal
  anim(b) { setup(b); ahead(b); b.mem.show = !b.story; },
  post(b, dt) { ribbon(b, dt); },
};
span.climb = [8, 14];
// Crawls over a facade: up, along, back down. m.dir = heading on the wall (0 = up).
function climb(b, dt, m) {
  const w = m.wall; m.wt -= dt; let want = m.wt < 0 ? Math.PI : m.y > m.top ? (m.side ?? (m.side = R() < .5 ? 1.7 : -1.7)) : m.y < .6 ? 0 : Math.sin(b.t * .5 + b.index * 3) * 1.5; if (Math.abs(m.u) > w.w * .5 - .5 && m.wt > 0) want = -Math.sign(m.u) * 1.5;
  m.dir += angDiff(m.dir, want + Math.sin(b.t * 6) * .35) * (1 - Math.exp(-4 * dt)); m.u += Math.sin(m.dir) * m.sp * dt; m.y += Math.cos(m.dir) * m.sp * dt; m.u = clamp(m.u, -w.w / 2 + .3, w.w / 2 - .3); m.y = Math.min(m.y, w.h - .3);
  b.up.set(w.nx, 0, w.nz); const base = G.ground(w.x + w.nx * .3, w.z + w.nz * .3); b.pos.set(w.x + w.nz * m.u + w.nx * .03, base + m.y, w.z - w.nx * m.u + w.nz * .03); b.hOff = 0;
  t1.set(w.nz * Math.sin(m.dir), Math.cos(m.dir), -w.nx * Math.sin(m.dir)); q1.setFromUnitVectors(UP, b.up).invert(); t1.applyQuaternion(q1); b.yaw = Math.atan2(t1.x, t1.z); b.vel.set(0, 0, 0);
  if (m.y < .06 && m.wt < 0) { m.wall = null; m.side = undefined; b.up.copy(UP); b.pos.x += w.nx * .3; b.pos.z += w.nz * .3; b.pos.y = base; b.yaw = m.h = Math.atan2(w.nx, w.nz); }
}
// Body follows the exact path of the head; every rib bone rolls in a travelling wave so the fingers ripple.
function ribbon(b) {
  const k = b.chains[0], n = k.c.n, s = b.scale, H = b.hist || (b.hist = { p: Array.from({ length: HIST }, () => v3()), u: Array.from({ length: HIST }, () => v3(0, 1, 0)), i: 0, on: false, near: v3() }), seg = TL * s / (n - 1), gap = GAP * s, show = b.mem.show;
  t1.copy(b.pos).addScaledVector(b.up, (.055 + b.hOff) * s); t2.set(0, 0, 1).applyQuaternion(b.quat);
  if (!H.on || H.p[H.i].distanceTo(t1) > 2.5 || b.mem.rise > .9 || show) { H.on = true; H.i = 0; t3.set(1, 0, 0).applyQuaternion(b.quat); for (let j = 0; j < HIST; j++) { H.p[(HIST - j) % HIST].copy(t1).addScaledVector(t2, -j * gap * .9).addScaledVector(t3, show ? Math.sin(j * .16 - b.t * 3) * .17 * clamp(j / 14) * s : 0); H.u[(HIST - j) % HIST].copy(b.up); } }
  let guard = 0; while (!show && H.p[H.i].distanceTo(t1) > gap && guard++ < HIST) { const a = H.p[H.i]; H.i = (H.i + 1) % HIST; H.p[H.i].copy(a).lerp(t1, Math.min(1, gap / a.distanceTo(t1))); H.u[H.i].copy(b.up); }
  const lead = H.p[H.i].distanceTo(t1);
  for (let j = 0; j < n; j++) { const f = Math.max(0, (j * seg - lead) / gap), a = Math.min(Math.floor(f), HIST - 2), A = (H.i - a + HIST * 2) % HIST, B = (A - 1 + HIST) % HIST, w = Math.min(f - a, 1); if (j) k.pts[j].copy(H.p[A]).lerp(H.p[B], w); else k.pts[0].copy(t1); }
  for (let j = 0; j < n; j++) {
    const A = (H.i - Math.min(Math.round(j * seg / gap), HIST - 1) + HIST * 2) % HIST, T = t1.copy(k.pts[Math.min(j + 1, n - 1)]).sub(k.pts[Math.max(j - 1, 0)]); if (T.lengthSq() < 1e-8) T.set(0, 0, -1); T.normalize(); const N = t2.copy(H.u[A]); N.addScaledVector(T, -N.dot(T)); if (N.lengthSq() < .02) N.copy(b.up).addScaledVector(T, -b.up.dot(T)); if (N.lengthSq() < .001) N.set(.1, .9, .3); N.normalize();
    const X = t3.crossVectors(T, N), ph = b.t * 15 - j * .95, r = Math.sin(ph) * .36; N.multiplyScalar(Math.cos(r)).addScaledVector(X, Math.sin(r)); X.crossVectors(T, N); m4.makeBasis(X, T, N); const I = k.c.ids[j], W = b.bones[I].matrixWorld; b.bp[I].copy(k.pts[j]); W.copy(m4); for (let e = 0; e < 11; e++) if (e % 4 !== 3) W.elements[e] *= s; t3.copy(k.pts[j]).addScaledVector(H.u[A], Math.max(0, Math.sin(ph * .5)) * .05 * s); W.setPosition(t3);
  }
}

// ================= 5 SPINDLE =================
const spindle = {
  id: 'spindle', name: 'Spindle', blurb: 'It comes down on a thread to show you whose face it is wearing.', kind: 'swarm', count: 6, wake: 1, voice: 'whisper', free: true,
  tpl() {
    const T = new Tpl(105); T.H = .95; const body = T.bone(-1, [0, .42, .04], { sway: .04, swayF: .8 }), ab = T.bone(body, [0, .46, -.04], { look: .75, maxYaw: 1.2, maxPitch: .9, twitch: .18, lookK: 5 }), line = T.bone(-1, [0, 0, 0]); T.head = ab; T.headR = .15; T.line = line;
    orb(T, body, [0, .42, .05], [.06, .045, .09], null, { u: 10, v: 7, tint: [.35, .32, .3] });
    for (const s of [-1, 1]) digit(T, body, [[s * .02, .41, .12], [s * .045, .38, .18], [s * .012, .33, .17]], .012, 0x2a2320, 4, 3); // fangs
    orb(T, ab, [0, .6, -.07], [.125, .165, .135], faceF({ gape: .3, deep: .45 }), { u: 18, v: 15, front: 1.45 }); for (const s of [-1, 1]) eyeball(T, ab, [s * .05, .617, .012], .02);
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; digit(T, ab, [[Math.cos(a) * .06, .745, -.09 + Math.sin(a) * .06], [Math.cos(a) * .1, .76, -.11 + Math.sin(a) * .09], [Math.cos(a) * .15, .6 - .03 * (i % 3), -.13 + Math.sin(a) * .1 - .03]], .006, 0x14110f, 3, 3); } // thin hair
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const z = [.1, .05, 0][i]; leg(T, body, [s * .045, .42, z], 1.25, t => .014 - .0115 * t + .006 * Math.exp(-((t - .5) ** 2) * 300), { sides: 4, tint: 0x5c544c, rest: [s * [.42, .6, .46][i], 0, [.44, .03, -.44][i]], pole: [s * .5, 1, [.3, 0, -.3][i]], stride: .2, lift: .12, stepT: .075, group: (i + (s > 0 ? 1 : 0)) % 2 }); }
    T.tube(line, [[0, 0, 0], [0, 1, 0]], .0035, .0035, { sides: 3, tint: 0x9a9c98, gl: 3 });
    return T.finish(skin({ a: 0x9b9a93, b: 0x45413d, freq: 15, wrinkle: .9, vein: .35, iris: 0x2b2b28, pupil: .3 }));
  },
  spawn(b) { const s = lair(12, 40); put(b, s.x, s.z); b.mem.next = rr(3, 24) + (b.index || 0) * 3; },
  think(b, dt) {
    if (!common(b, dt)) return; const m = b.mem, g = pack(b, ['follow', 'lurk', 'cross', 'circle']), p = G.player; mutter(b, dt, 'whisper', 8, 20, 1.5, .25); m.next -= dt;
    if (m.hang) { // lowered out of the smoke, upright, face first
      m.ht += dt; loose(b); b.vel.set(0, 0, 0); facePlayer(b, 3, dt); const gy = G.ground(b.pos.x, b.pos.z);
      if (m.hang === 1) { const u = clamp(m.ht / .5), k = Math.floor(m.ht / .5); b.pos.y = damp(b.pos.y, gy + 1.05, u > .35 ? 0 : 5.5, dt); if (b.pos.y < gy + 1.2 || k > 9) { m.hang = 2; m.ht = 0; m.hold = rr(1.6, 3.6); sound(b, 'giggle', { pitch: .75, loud: .55 }); } } // drops in jerks
      else if (m.hang === 2) { m.sw = Math.sin(b.t * 2.1) * .09; b.pos.y = gy + 1.05 + Math.sin(b.t * 1.3) * .05; if (m.ht > m.hold || b.dist < 1.7 || flareNear(b, 9)) { m.hang = 3; m.vy = 0; } }
      else { m.vy -= 14 * dt; b.pos.y += m.vy * dt; if (b.pos.y <= gy) { b.pos.y = gy; m.hang = 0; m.next = rr(16, 34); m.dash = rr(1.2, 2.4); m.da = Math.atan2(b.pos.x - S.px, b.pos.z - S.pz) + (R() < .5 ? -1 : 1) * rr(.5, 1.3); sound(b, 'land', { pitch: 2, loud: .35 }); } }
      b.roll = (m.sw || 0) * (m.hang < 3 ? 1 : 0); return;
    } b.roll = 0;
    if (m.next <= 0 && G.state === 'play' && !p.car && !p.hidden && !m.vis) { const a = Math.atan2(S.fx, S.fz) + rr(-.3, .3), q = rr(3.2, 5.5), c = { x: S.px + S.vx * .9 + Math.sin(a) * q, z: S.pz + S.vz * .9 + Math.cos(a) * q }; if (G.t - (S.drop ?? -9) < 7 || collide(c, .7)) m.next = 1.5; else { S.drop = G.t; b.place(c.x, G.ground(c.x, c.z) + 7, c.z); b.hold = 1; m.rise = 0; b.hOff = 0; m.hang = 1; m.ht = 0; m.h = undefined; return; } }
    if (m.dash > 0) { m.dash -= dt; go(b, b.pos.x + Math.sin(m.da) * 5, b.pos.z + Math.cos(m.da) * 5, 7.5, dt, { weave: .3 }); m.seq = -1; return; }
    if (!spooked(b, g)) goal(b, g, { ring: 6.5, edge: 13, lag: .25 }); if (m.lit && R() < dt * 2) { m.dash = .8; m.da = b.yaw + (R() < .5 ? -1.6 : 1.6); }
    if (!m.wait && (bursts(b, dt, .2, .7, .25, 1.4) || g.mode === 'cross')) { if (m.fresh) m.off = R() < .5 ? 0 : R() < .5 ? -1.57 : 1.57; go(b, m.gx, m.gz, 7, dt, { off: m.off || 0, turn: 14 }); } else { rest(b, dt); facePlayer(b, 4, dt); }
  },
  anim(b) { setup(b); },
  post(b) { const W = b.bones[b.tpl.line].matrixWorld, h = b.mem.hang && b.mem.hang < 3, l = h ? 16 : .001; W.makeScale(h ? 1 : .001, l, h ? 1 : .001); t1.set(0, .24, -.06).multiplyScalar(b.scale).applyQuaternion(b.bq[1]).add(b.bp[1]); W.setPosition(t1); },
};

// ================= 6 LUMP =================
const lump = {
  id: 'lump', name: 'The Lumps', blurb: 'Blind, soft and very slow. They have all the time in the world and they can hear you breathe.', kind: 'swarm', count: 4, wake: 1, voice: 'groan', free: true,
  tpl() {
    const T = new Tpl(106); T.H = .55; const a = T.bone(-1, [0, .2, .28], { sway: .03 }), b = T.bone(a, [0, .2, .04]), c = T.bone(b, [0, .17, -.22]), d = T.bone(c, [0, .1, -.48]), head = T.bone(a, [0, .25, .38], { sway: .22, swayF: .35, twitch: .25 }); T.head = head; T.headR = .15; T.body = [b, c, d];
    orb(T, [a, b, c, d], [0, .18, -.12], [.2, .185, .56], (x, y, z) => { const r = Math.sin(z * 21); ink(.55 * smooth(.35, 1, -r), .3, .17, .15); return (1 + .07 * r) * (1 - .22 * smooth(.2, -1, z)) * (y < 0 ? .93 : 1) + .05 * bump(x, y, z, .6, .6, .3, .4); }, { u: 14, v: 26, front: 1 });
    orb(T, head, [0, .29, .52], [.115, .13, .125], (x, y, z) => { const m = bump(x, y * .75, z, 0, -.2, .95, .42), e = bump(x, y, z, .45, .25, .8, .22) + bump(x, y, z, -.45, .25, .8, .22); ink(smooth(.25, .6, m), .07, .012, .015); ink(.3 * e, .5, .36, .34); return 1 - .4 * m + .1 * e + .1 * bump(x, y, z, 0, -.3, .9, .5); }, { u: 16, v: 12, front: 1.4 }); // eyes healed over
    for (let i = 0; i < 9; i++) { const q = i / 9 * TAU; tooth(T, head, Math.cos(q) * .038, .262 + Math.sin(q) * .05, .625, -Math.cos(q) * .5, -Math.sin(q) * .5, .2, .024, .008, 0x9f9070); }
    for (const s of [-1, 1]) paw(T, leg(T, a, [s * .15, .23, .26], .98, knee(.055, .03, .012), { n: 3, sides: 6, rest: [s * .3, .025, .74], pole: [s * .8, 1, -.3], stride: .42, lift: .2, stepT: .42, group: s > 0 ? 1 : 0 }), 5, .17, .0145, -1, .55);
    return T.finish(skin({ a: 0xb9aea0, b: 0x6b5550, freq: 11, wrinkle: .9, vein: .75, rough: .35 }));
  },
  spawn: settle(12, 34),
  think(b, dt) {
    if (!common(b, dt, 24)) return; const m = b.mem, g = pack(b, ['follow']), i = b.index || 0; mutter(b, dt, R() < .5 ? 'groan' : 'breath', 7, 16, 1.5, .35); squirm(b);
    const stroke = Math.max(0, Math.sin(b.t * 3.1 + i)); b.pitch = -.1 * stroke; // heave, stop, heave
    if (spooked(b, g)) { go(b, m.gx, m.gz, 2.6 * stroke, dt, { turn: 3 }); return; }
    const a = i / 4 * TAU + Math.sin(G.t * .1 + i) * .6, q = S.still > 2 || G.player.hidden ? 1.5 : 2.3; const d = Math.hypot(S.px - b.pos.x, S.pz - b.pos.z);
    if (d > q + .4) go(b, S.px + Math.sin(a) * q, S.pz + Math.cos(a) * q, (S.play < 1 ? .6 : 2.5) * stroke, dt, { turn: 2.5 }); else { rest(b, dt); facePlayer(b, 2, dt); b.pitch = -.22 - .08 * Math.sin(b.t * 2); } // rears up and listens
  },
  anim(b) { setup(b); squirm(b); b.pitch = -.1 * Math.max(0, Math.sin(b.t * 3.1)); },
};
function squirm(b) { const P = b.mem.pose ??= {}; b.tpl.body.forEach((id, k) => { const e = P[id] ??= [0, 0, 0]; e[0] = .2 * Math.sin(b.t * 3.1 - k * 1.1); e[1] = .24 * Math.sin(b.t * 1.55 - k * 1.2); }); }

// ================= 7 TICK =================
const tick = {
  id: 'tick', name: 'The Tick', blurb: 'The last thing it drank is still pushing its face against the inside.', kind: 'swarm', count: 6, wake: 1, voice: 'click', free: true,
  tpl() {
    const T = new Tpl(107); T.H = .5; const body = T.bone(-1, [0, .15, .06]), sac = T.bone(body, [0, .17, 0], { sway: .05, swayF: .9, twitch: .06 }), jaw = T.bone(body, [0, .13, .16], { twitch: .3 }); T.head = sac; T.headR = .2;
    // swollen sac; a face strains against the skin of its back (pole +z is tilted up by the swap of axes)
    const F = faceF({ gape: .36, dark: .0, deep: .26 }); orb(T, sac, [0, .25, -.07], [.2, .165, .24], (x, y, z) => { const c = .87, s = .49, Y = y * c - z * s, Z = y * s + z * c, f = F(x, Y, Z), h = clamp((1 - f) * 2.4); ink(h * .8, .22, .05, .05); ink(.4 * bump(x, y, z, 0, 0, -1, .9), .3, .1, .1); return 1 + (f - 1) * 1.15; }, { u: 24, v: 18, front: 1.1 });
    orb(T, body, [0, .14, .12], [.085, .045, .1], null, { u: 10, v: 7, tint: [.4, .28, .25] }); for (const s of [-1, 1]) { digit(T, jaw, [[s * .03, .13, .2], [s * .05, .11, .27], [s * .012, .07, .31]], .014, 0x1a1210, 4, 3); eyeball(T, body, [s * .05, .17, .19], .014, true); } digit(T, jaw, [[0, .12, .2], [0, .1, .3], [0, .06, .36]], .012, 0x3a1a18, 4, 3);
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const c = leg(T, body, [s * .07, .14, [.17, .1, .03][i]], .5, knee(.02, .007, .007), { tint: 0x6b5650, rest: [s * [.27, .36, .3][i], .01, [.34, .08, -.2][i]], pole: [s * .6, 1, 0], stride: .13, lift: .06, stepT: .07, group: (i + (s > 0 ? 1 : 0)) % 2 }), id = c.ids[2], [x, y] = T.binds[id]; for (const q of [-1, 1]) digit(T, id, [[x, y - .01, 0], [x + q * .02, y + .015, -.012], [x + q * .012, y + .035, .005]], .006, 0x15100e, 3, 2); }
    return T.finish(skin({ a: 0x8b6c64, b: 0x3c2522, freq: 12, wrinkle: .7, vein: 1.2, rough: .28, glow: 0xff5a3a, glowI: 1.2 }));
  },
  spawn(b) { const s = lair(12, 40); put(b, s.x, s.z); perch(b, true); },
  think(b, dt) {
    if (!common(b, dt, 38)) { return; } const m = b.mem, p = G.player; if (m.ride) return ride(b, dt); mutter(b, dt, 'click', 5, 14, .8, .35);
    if (m.lp) { m.on = null; b.up.copy(UP); leaping(b, dt, 1.2); return; }
    const near = b.dist < 14 && b.dist > 1, car = p.car && G.state === 'play'; m.cool = (m.cool ?? rr(2, 6)) - dt;
    if (car && near && m.cool <= 0 && G.t - (S.jump ?? -9) > 2.5) { S.jump = G.t; m.ride = 1; m.rt = 0; m.grip = 1; m.on = null; m.rx = b.pos.x; m.ry = b.pos.y; m.rz = b.pos.z; m.slot = ((b.index || 0) % 3 - 1) * .42; b.up.copy(UP); G.sfx('screech', b.pos, { pitch: 1.5, loud: .7 }); return; }
    if (m.on) { // clamped on: still, then a shiver when you come near
      b.vel.set(0, 0, 0); b.hOff = b.dist < 9 && Math.sin(G.t * 1.9 + b.index) > .6 ? Math.sin(G.t * 60) * .008 : 0; if (flareNear(b, 9) || b.up.y > .5 && !carTop(b.pos.x, b.pos.z)) { drop(b); m.cool = 6; return; }
      if (m.cool <= 0 && S.play > 40 && !p.car && canBite() && G.t - S.leap > 2.2 && b.dist < 4.4 && b.dist > 1.5 && inView(b.pos)) { m.fall = b.pos.y; leap(b, .8, 'rattle', 1.3); m.stay = true; m.cool = rr(8, 14); } return; }
    const g = pack(b, ['lurk', 'follow', 'circle']); if (!m.tgt || (m.tt -= dt) < 0) { m.tgt = pick(b); m.tt = 12; }
    if (spooked(b, g) || !m.tgt) { if (!m.tgt) goal(b, g, {}); go(b, m.gx, m.gz, 4.5, dt, { weave: .3 }); return; }
    const d = Math.hypot(sx(m.tgt) - b.pos.x, sz(m.tgt) - b.pos.z); if (d < 1.3) { perch(b, false); return; } if (bursts(b, dt, .25, .8, .1, .9)) { if (m.fresh) m.off = rr(-1.3, 1.3); go(b, sx(m.tgt), sz(m.tgt), 5, dt, { off: m.off || 0, turn: 12 }); } else { rest(b, dt); m.dip = Math.sin(G.t * 50) * .006; }
  },
  anim(b) { setup(b); },
};
function drop(b) { const m = b.mem; m.on = null; m.tgt = null; b.up.copy(UP); b.pos.y = G.ground(b.pos.x, b.pos.z); loose(b); m.seq = -1; }
// Height of the car standing here, 0 if it has been driven away.
function carTop(x, z) { for (const s of solidsNear(x, z)) if (s.h > 1 && s.h < 2.4 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) return s.h < 1.6 && Math.max(s.x1 - s.x0, s.z1 - s.z0) > 4.95 ? 1.75 : s.h; return 0; } // the long ones are pickups
// Nearest free-ish car or lamp post, preferring ones close to the player's path.
function pick(b) { let best = null, bd = 1e9; for (let k = 0; k < 10; k++) { const s = R() < .55 && S.cars.length ? S.cars : S.lamps; if (!s.length) continue; const o = s[R() * s.length | 0], d = Math.hypot(sx(o) - b.pos.x, sz(o) - b.pos.z) + .7 * Math.hypot(sx(o) - S.px, sz(o) - S.pz); if (d < bd) { bd = d; best = o; } } return best; }
function perch(b, far) {
  const m = b.mem; let o = m.tgt; if (far) { o = null; for (let k = 0; k < 14 && !o; k++) { const c = pick(b); if (c && Math.hypot(sx(c) - S.px, sz(c) - S.pz) > 12 && !inView(t3.set(sx(c), 1.5, sz(c)))) o = c; } } if (!o) return; m.tgt = o; m.on = o; m.rise = 0; m.dip = 0; b.hOff = 0; const x = sx(o), z = sz(o), gy = G.ground(x, z);
  if (S.lamps.includes(o)) { const a = R() * TAU, h = rr(1.5, 2.8); b.up.set(Math.sin(a), 0, Math.cos(a)); b.place(x + Math.sin(a) * .1, gy + h, z + Math.cos(a) * .1); b.yaw = R() < .5 ? 0 : Math.PI; }
  else { const top = carTop(x, z), yaw = o.yaw ?? 0; if (!top) { m.on = m.tgt = null; return; } const f = rr(-.2, .5), s = rr(-.4, .4); b.up.copy(UP); b.place(x + Math.sin(yaw) * f + Math.cos(yaw) * s, gy + top, z + Math.cos(yaw) * f - Math.sin(yaw) * s); b.yaw = R() * TAU; }
  b.hold = 1;
}
// On the player's car: lands on the bonnet, creeps up to the glass, bites after a while. Hard braking or swerving shakes it off.
function ride(b, dt) {
  const m = b.mem, p = G.player, c = p.car; m.rt += dt; b.hunting = true; loose(b); b.vel.set(0, 0, 0);
  if (!c || G.state !== 'play') { m.ride = 0; b.hunting = false; m.cool = 5; drop(b); return; }
  const yaw = (c.yaw ?? p.yaw) + Math.PI, // cars face -z at yaw 0, creatures +z
    fx = Math.sin(yaw), fz = Math.cos(yaw), up = smooth(1, 4, m.rt), nose = c.t ? -c.t.ws[0] : .9, f = lerp(nose + 1.1, nose + .38, up), o = c.pos || p.pos, x = o.x + fx * f - fz * m.slot, z = o.z + fz * f + fx * m.slot, y = o.y + (c.t ? c.t.belt : .93) + .03, u = clamp(m.rt / .45);
  b.pos.set(lerp(m.rx, x, u), lerp(m.ry, y, u) + Math.sin(u * Math.PI) * 1.1, lerp(m.rz, z, u)); b.yaw = yaw + Math.PI + Math.sin(m.rt * 3) * .15; b.pitch = -.25 * up; b.roll = Math.sin(G.t * 40) * .03 * clamp(S.jolt / 8);
  if (u >= 1 && m.ride === 1) { m.ride = 2; m.bite = 7; G.sfx('crash', b.pos, { pitch: 2, loud: .4 }); G.shake = Math.max(G.shake, .25); }
  if (m.ride === 2) { if (S.jolt > 5) m.grip -= dt * S.jolt * .11; else m.grip = Math.min(1, m.grip + dt * .05); mutter(b, dt, 'rattle', 2, 5, 1.2, .5); m.bite -= dt; if (m.bite < 0) { m.bite = 9; if (bite(b)) G.sfx('window', b.pos, { loud: .7 }); }
    if (m.grip <= 0 || flareNear(b, 5)) { m.ride = 0; b.hunting = false; b.pitch = b.roll = 0; m.cool = 9; sound(b, 'screech', { pitch: 1.9, loud: .6 }); const s = R() < .5 ? -1 : 1; b.pos.x -= fz * s * 2.6; b.pos.z += fx * s * 2.6; collide(b.pos, .3, 99, 2); drop(b); } }
}

export const DEFS = [scuttle, knuckles, gnaw, thread, spindle, lump, tick];
