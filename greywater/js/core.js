// Shared state and helpers. Every module imports G from here.
import * as THREE from 'three';
export { THREE };

// City constants (metres). Roads are centred on x = k*P and z = k*P for k = -4..4.
export const P = 58;            // block pitch
export const ROAD = 8;          // half width of a road
export const L = 232;           // outermost road centre (4*P)
export const WALK = 3.5;        // sidewalk width, from road edge to building line
export const BRIDGE_Z = -L - 12; // bridge deck starts here and runs to BRIDGE_END along x = 0
export const BRIDGE_END = BRIDGE_Z - 190;

export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export function rng(seed) { let s = seed >>> 0; const f = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.range = (a, b) => a + (b - a) * f(); f.pick = a => a[Math.floor(f() * a.length)]; return f; }
// distance from x to the nearest road centre line, signed
export const roadOff = x => ((x + P / 2) % P + P) % P - P / 2;

// Shared uniforms: reference these objects directly in ShaderMaterials.
export const U = {
  uT: { value: 0 },                       // seconds
  uN: { value: 0 },                       // night 0 (sick dusk) .. 1 (black teal night)
  uSun: { value: new THREE.Vector3(-.55, .12, -.83).normalize() },
};

export const G = {
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(72, 1, .08, 1100),
  renderer: null,
  state: 'menu',                          // menu | play | dying | dead | won | paused | files
  t: 0, dt: 0, night: 0,
  quality: 2,                             // 2 high, 1 medium, 0 low (drops by itself when fps is poor)
  touch: matchMedia('(pointer: coarse)').matches,
  rand: rng((Math.random() * 1e9) | 0),
  // ---- player (owned by player.js) ----
  player: { pos: new THREE.Vector3(0, 0, 40), eye: 1.68, yaw: 0, pitch: 0, vel: new THREE.Vector3(), hp: 3, stamina: 1, noise: 0, crouch: false, sprint: false, light: true, hidden: null, car: null, flares: 3, gas: 0, fuses: 0, grounded: true },
  // ---- world (owned by city.js / props.js) ----
  solids: [],                             // {x0,x1,z0,z1,h} axis-aligned colliders
  lampSpots: [], carSpots: [], roofs: [], walls: [], fuseSpots: [], gasSpots: [], flareSpots: [], busStops: [],
  lights: [],                             // {pos:Vector3,color:0xRRGGBB,power,dist,flicker?,on:true} pooled point-light candidates
  // ---- things in play ----
  beasts: [], flares: [], cars: [],       // flares: {pos,life}
  seen: new Set(),
  fear: 0,                                // 0..1 how close the nearest hunting thing is (drives audio + static)
  staticFx: 0, hurtFx: 0, shake: 0, flash: 0, // post-processing inputs, decay by themselves in main.js
  // ---- hooks filled in by modules; safe no-ops until then ----
  sfx: () => {}, say: () => {}, hurt: () => {}, ground: () => 0,
};
window.G = G;

// True if a straight line between two points is not blocked by a building. Heights count, so giants see over low things.
const cellSize = 29, buckets = new Map();
let solidCount = -1;
function index() {
  if (solidCount === G.solids.length) return; solidCount = G.solids.length; buckets.clear();
  for (const s of G.solids) for (let i = Math.floor(s.x0 / cellSize - .1); i <= Math.floor(s.x1 / cellSize + .1); i++) for (let j = Math.floor(s.z0 / cellSize - .1); j <= Math.floor(s.z1 / cellSize + .1); j++) { const k = i * 1000 + j; (buckets.get(k) || buckets.set(k, []).get(k)).push(s); }
}
const none = [];
export function solidsNear(x, z) { index(); return buckets.get(Math.floor(x / cellSize) * 1000 + Math.floor(z / cellSize)) || none; }
export function los(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 1.2);
  for (let i = 1; i < n; i++) { const t = i / n, x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t; for (const s of solidsNear(x, z)) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && y < s.h && y > (s.y0 || 0)) return false; }
  return true;
}
// Push a circle out of solids (in place). Returns true if it touched something.
export function collide(p, r, maxH = 99, y = 0.3) {
  let hit = false;
  for (let k = 0; k < 2; k++) for (const s of solidsNear(p.x, p.z)) {
    if (s.h <= y || s.h > maxH && maxH !== 99) continue;
    const cx = clamp(p.x, s.x0, s.x1), cz = clamp(p.z, s.z0, s.z1); let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue; hit = true;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), m = (r - d) / d; p.x += dx * m; p.z += dz * m; }
    else { const e = [p.x - s.x0, s.x1 - p.x, p.z - s.z0, s.z1 - p.z], i = e.indexOf(Math.min(...e)); if (i === 0) p.x = s.x0 - r; if (i === 1) p.x = s.x1 + r; if (i === 2) p.z = s.z0 - r; if (i === 3) p.z = s.z1 + r; }
  }
  return hit;
}

// ---- Batch: merges many small geometries into a few draw calls, chunked for culling ----
export class Batch {
  constructor(mat, chunk = 116) { this.mat = mat; this.chunk = chunk; this.b = new Map(); this.v = new THREE.Vector3(); this.nm = new THREE.Matrix3(); this.c = new THREE.Color(); }
  bin(x, z) { const k = Math.floor(x / this.chunk) + ',' + Math.floor(z / this.chunk); let b = this.b.get(k); if (!b) this.b.set(k, b = { p: [], n: [], u: [], c: [], i: [] }); return b; }
  // geom: any BufferGeometry; m: Matrix4; color: anything THREE.Color accepts
  add(geom, m, color = 0xffffff) {
    const b = this.bin(m.elements[12], m.elements[14]), o = b.p.length / 3, pos = geom.attributes.position, nor = geom.attributes.normal, uv = geom.attributes.uv, v = this.v; this.nm.getNormalMatrix(m); this.c.set(color);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m); b.p.push(v.x, v.y, v.z); v.fromBufferAttribute(nor, i).applyMatrix3(this.nm).normalize(); b.n.push(v.x, v.y, v.z); b.u.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0); b.c.push(this.c.r, this.c.g, this.c.b); }
    if (geom.index) for (let i = 0; i < geom.index.count; i++) b.i.push(o + geom.index.getX(i)); else for (let i = 0; i < pos.count; i++) b.i.push(o + i);
  }
  // quad from 4 corners (counter-clockwise seen from outside) with explicit uvs [[u,v]x4]
  quad(a, b2, c, d, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], color = 0xffffff) {
    const b = this.bin((a[0] + c[0]) / 2, (a[2] + c[2]) / 2), o = b.p.length / 3; this.c.set(color);
    const ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    [a, b2, c, d].forEach((q, i) => { b.p.push(q[0], q[1], q[2]); b.n.push(nx / l, ny / l, nz / l); b.u.push(uv[i][0], uv[i][1]); b.c.push(this.c.r, this.c.g, this.c.b); });
    b.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  build(parent, { cast = true, receive = true } = {}) {
    const out = [];
    for (const b of this.b.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.mat); m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; parent.add(m); out.push(m); }
    this.b.clear(); return out;
  }
}
export const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
// Matrix from position, scale and euler rotation. Returns a shared matrix: use it at once.
export const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
