// Helpers shared by the creature files: two materials on one body, strand hair, human clothes parts, and poses for puppets (S.actor).
import { THREE, G, clamp, lerp, smooth } from './core.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), a = V(), b1 = V(), X = V(), Z = V(), T1 = V(), Q = V(), col = new THREE.Color(), qi = new THREE.Quaternion();

// ---------- more than one material ----------
// zone(T, k): everything added from here on uses material k. finishZones(T, [matA, matB..]) instead of T.finish(mat). One draw call per material.
export const zone = (T, k) => { (T.zn || (T.zn = [])).push([T.P.length / 3, k]); };
export function finishZones(T, mats) {
  const n = T.P.length / 3, zo = new Uint8Array(n), zn = T.zn || [], K = mats.length; zn.forEach(([v0, k], i) => zo.fill(k, v0, zn[i + 1]?.[0] ?? n));
  const sorted = []; for (let k = 0; k < K; k++) for (let t = 0; t < T.I.length; t += 3) if (zo[T.I[t]] === k) sorted.push(T.I[t], T.I[t + 1], T.I[t + 2]); T.I = sorted; T.finish(mats[0]);
  for (const g of [T.geom, T.low]) { const ix = g.index.array; let s = 0; for (let k = 0; k < K; k++) { let e = s; while (e < ix.length && zo[ix[e]] === k) e += 3; if (e > s) g.addGroup(s, e - s, k); s = e; } } T.mat = mats; T.zn = null; return T;
}

// Limbs made since vertex v0 are shaded like the sculpted parts (a dark sleeve must not read as a lock of hair).
export const plain = (T, v0) => { for (let i = v0; i < T.P.length / 3; i++) T.O[i * 4 + 2] = T.O[i * 4 + 3] = 0; };

// ---------- hair ----------
// A thin tapering strand through points. ids/w: skin bones per point (bone index, or [i0,i1,w]). Shaded as hair: strands catch the light.
export function strand(T, pts, r0, tint, skinAt, { r1 = .0006, sides = 3, e = null, belly = 0 } = {}) {
  const n = pts.length - 1, o = T.P.length / 3; col.set(tint); X.set(1, .13, .07);
  for (let i = 0; i <= n; i++) { const t = i / n, A = pts[Math.max(i - 1, 0)], B = pts[Math.min(i + 1, n)]; Q.fromArray(pts[i]); T1.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).normalize(); X.addScaledVector(T1, -X.dot(T1)); if (X.lengthSq() < 1e-4) X.set(0, .3, 1).addScaledVector(T1, -T1.z); X.normalize(); Z.crossVectors(X, T1);
    const r = Math.max(lerp(r0, r1, t ** 1.4) * (1 + belly * Math.sin(t * 3.14)), .0005), s0 = skinAt(i, t), i0 = s0.length ? s0[0] : s0, i1 = s0.length ? s0[1] : s0, w = s0.length ? s0[2] : 0; T.pz = 1.08 + .9 * t; T.pw = r;
    for (let s = 0; s < sides; s++) { const g = s / sides * 6.2832, c = Math.cos(g), d = Math.sin(g), nx = X.x * c + Z.x * d, ny = X.y * c + Z.y * d, nz = X.z * c + Z.z * d; T.vert(Q.x + nx * r, Q.y + ny * r, Q.z + nz * r, nx, ny, nz, col.r, col.g, col.b, 0, e, i0, i1, w); } }
  for (let i = 0; i < n; i++) for (let s = 0; s < sides; s++) { const A = o + i * sides + s, B = o + i * sides + (s + 1) % sides; T.I.push(A, B, A + sides, B, B + sides, A + sides); } T.pz = T.pw = 0;
}
const shade = (T, base, vary) => { col.set(base); const k = 1 - vary + 2 * vary * T.r(), h = (T.r() - .5) * .25; return new THREE.Color(col.r * k * (1 + h), col.g * k, col.b * k * (1 - h)); };
// A lock: one flexible chain (n bones) carrying k separate strands that part and meet again, each with its own length, thickness and tone. opts = chain options.
export function lock(T, bone, at, n, len, { k = 7, r = .003, spread = .03, tint = 0x0d0b0a, vary = .5, tip = .25, seg = 2, twist = 1.5, flat = 1, ...opts } = {}) {
  const c = T.chain(bone, at, n, len, t => r * (1 - t) + r * .2, { sides: 3, sub: seg, muscle: 0, tint, ...opts }), [bx] = T.binds[c.ids[0]], E = c.eo, R = (n - 1) * seg;
  for (let j = 0; j < k; j++) { const g = T.r() * 6.283, rad = spread * Math.sqrt(T.r()), lf = .62 + .38 * T.r(), tw = (T.r() - .5) * twist * 2, wv = spread * .25 * T.r(), f = 5 + T.r() * 8, pts = [];
    for (let i = 0; i <= R; i++) { const t = i / R, m = (.35 + .65 * Math.sin(Math.min(t * 2.2, 1.57))) * lerp(1, tip, t * t), A = g + tw * t; pts.push([bx + Math.cos(A) * rad * m + Math.sin(t * f + g) * wv, t * len * lf, (Math.sin(A) * rad * m + Math.cos(t * f * .8 + g) * wv) * flat]); }
    strand(T, pts, r * (.6 + .9 * T.r()), shade(T, tint, vary), (i, t) => { const q = t * lf * (n - 1), i0 = Math.min(Math.floor(q), n - 2); return [c.ids[i0], c.ids[i0 + 1], q - i0]; }, { e: E, r1: r * .12 }); }
  return c;
}
// Strands combed over a skull from a middle parting. at/R: head centre and radius, sx/sz width and depth factors, drop: how far they hang before the locks take over.
export function scalp(T, bone, [x, y, z], R, { k = 60, r = .02, tint = 0x0d0b0a, vary = .5, sx = .86, sy = .96, sz = 1, drop = .5, front = .35, part = 0 } = {}) {
  for (let i = 0; i < k; i++) { const s = i & 1 ? 1 : -1, u = (i >> 1) / Math.max((k >> 1) - 1, 1), zz = lerp(front, -.95, u), j = T.r(), pts = [], D = drop * (.5 + j); // zz: where along the parting it starts
    for (let q = 0; q <= 6; q++) { const t = q / 6, ang = t * 1.72, back = lerp(0, -.18 - .25 * (1 - u), t), cz = clamp(zz + back, -1, 1), ring = Math.sqrt(Math.max(1 - cz * cz * .82, .05)), lift = 1.03 + .05 * j + .04 * Math.sin(t * 9 + i); let px = part + s * Math.sin(ang) * ring * sx * lift, py = Math.cos(Math.min(ang, 1.57)) * ring * sy * lift + .22; if (t > .82) py -= D * (t - .82) / .18 * .6; pts.push([x + px * R, y + py * R, z + (cz * sz - .05) * R]); }
    strand(T, pts, r * R * (.6 + .8 * T.r()), shade(T, tint, vary), () => bone, { r1: r * R * .3 }); }
}

// ---------- puppet posing ----------
// Extra rotation on one bone of one instance.
export const pose = (b, i, x = 0, y = 0, z = 0) => { const p = b.mem.pose || (b.mem.pose = {}), o = p[i] || (p[i] = [0, 0, 0]); o[0] = x; o[1] = y; o[2] = z; };
// Give this instance its own copy of the rig so limb rests, hands, knees and head turning can be changed without touching its siblings.
export function own(b) {
  if (b.rig) return b.rig; const T = b.tpl, t = Object.create(T); t.items = T.items.map(i => ({ ...i, o: { ...i.o, rest: i.o.rest?.slice(), hand: i.o.hand?.slice(), pole: i.o.pole?.slice(), dir: i.o.dir?.slice() } })); b.tpl = t;
  const ch = t.items.filter(i => i.k === 'c'); ch.forEach((c, i) => { b.chains[i].c = c; if (c.o.mode === 'leg' && b.scale !== 1) c.o.lift = (c.o.lift ?? c.len * .12) * b.scale; }); // beast.js does not scale the height of a step
  return b.rig = { ch, base: ch.map(c => ({ rest: c.o.rest?.slice(), hand: c.o.hand?.slice(), pole: c.o.pole?.slice() })), bone: Object.fromEntries(t.items.filter(i => i.k === 'b').map(i => [i.i, i])) };
}
// Move a limb's resting target (and bend direction) from its normal place to `to`, k 0..1, in the creature's own frame. Legs slide there instead of stepping.
export function ease(b, c, k, to, pole) { const r = own(b), i = c.idx, o = r.ch[i].o, B = r.base[i], key = o.mode === 'leg' ? 'rest' : 'hand'; for (let j = 0; j < 3; j++) { o[key][j] = lerp(B[key][j], to[j], k); if (pole) o.pole[j] = lerp(B.pole?.[j] ?? 0, pole[j], k); }
  if (key === 'rest' && k > .001 && b.chains[i].init) { const q = b.chains[i]; b.toWorld(...o.rest, q.foot); q.step = -1; } }
// World point -> the creature's own frame (bind metres).
export const toLocal = (b, p, o = V()) => { b.basis(); return o.set(p.x - b.pos.x, p.y - b.pos.y, p.z - b.pos.z).applyQuaternion(qi.copy(b.quat).invert()).divideScalar(b.scale); };
// S.actor with look:false leaves b.target at the world origin: look straight ahead then, whatever way it turns.
export function ahead(b) { const m = b.mem, t = b.target; if (t.lengthSq() < 1e-6 || m._ah && t.equals(m._ah)) { b.toWorld(0, b.tpl.H * .85, 8, t); (m._ah || (m._ah = V())).copy(t); } }
// A tired person sitting down in the road: shoulders drop, the head bows, then the knees fold. k 0..1.
// o: {hip: standing hip height, seat: seated hip height, x, z: where the feet end, chest, head, legs:[chains], arms:[chains]}
export function sitDown(b, k, o) {
  const r = own(b), tired = smooth(0, .45, k), fold = smooth(.2, 1, k), dropY = (o.hip - o.seat) * fold, H = r.bone[b.tpl.head]; b.hOff = (o.y || 0) - dropY; pose(b, o.chest, .42 * tired * (o.bow ?? 1) + .05 * Math.sin(b.t * .9) * tired, 0, .06 * tired); if (o.pelvis !== undefined) pose(b, o.pelvis, -.16 * fold, 0, 0);
  if (H) { if (H.o.look !== undefined) { H._l ??= H.o.look; H.o.look = H._l * (1 - tired); } if (b.tpl.head !== o.chest) pose(b, b.tpl.head, .62 * tired * (o.nod ?? 1), 0, .12 * tired); }
  o.legs?.forEach((c, i) => { const s = i ? 1 : -1; ease(b, c, fold, [s * (o.x ?? .17), .05, (o.z ?? .62) + i * .07], [s * .25, 1, .3]); });
  o.arms?.forEach((c, i) => { const s = i ? 1 : -1; ease(b, c, fold, [s * (o.ax ?? .14), (o.ay ?? .33) + .6 * dropY, (o.az ?? .46) + .04 * i], [s * .8, -.2, -.5]); });
}
// Call from init: the sound and shake of footsteps etc. live in the creature files.
export const near = (b, r) => (b.dist ?? Math.hypot(b.pos.x - G.player.pos.x, b.pos.z - G.player.pos.z)) < r;
// A human head built only from the shapes given (head radii, like T.face extras) on top of a plain skull: for faces that should read as people.
export function humanHead(T, parent, at, R, extra, { res = 40, sx = .92, tint, bone = {}, main = false } = {}) {
  const b = T.bone(parent, at, { look: .8, maxYaw: 1.5, maxPitch: .9, ...bone }), [x, y, z] = at, two = f => [f(1), f(-1)]; if (T.head < 0 || main) { T.head = b; T.headR = R; } T.faces.push([x, y, z, R]);
  const base = [['e', 0, .22, -.1, .8 * sx, .84, .92, .1], ['e', 0, -.42, .14, .54 * sx, .6, .6, .3], ...two(s => ['e', s * .46 * sx, -.12, .44, .2, .14, .24, .16]), ...two(s => ['_e', s * .82 * sx, .28, .3, .12, .24, .28, .16]), ...two(s => ['e', s * .4 * sx, -.6, .02, .12, .18, .2, .16]), ['e', 0, -.95, .46, .2, .14, .16, .14], ['c', -.34 * sx, .36, .7, .34 * sx, .36, .7, .1, .1, .12]];
  T.blob(b, [...base, ...extra].map(s => { const c = /c$/.test(s[0]); return s.map((v, i) => i === 0 ? v : v * R + (i === 1 || c && i === 4 ? x : i === 2 || c && i === 5 ? y : i === 3 || c && i === 6 ? z : 0)); }), { res, tint }); return b;
}
