// Set dressing: street furniture, trees, wires, gas stations, the bridge gate, fires, crows and blown litter.
// Static geometry is merged through Batch; anything that moves is one mesh, instanced or shader driven.
import { THREE, G, U, P, L, BRIDGE_Z, Batch, rng, roadOff, clamp } from './core.js';

const R = rng(7331), TAU = Math.PI * 2;
let matte, metal, glowB, posters, signs, signMat;
let dummy, crows = [], crowMesh, crowAttr, paper, papers = [], ashU, slots, gate, gateK = 0, warnLight;
const glows = [], pools = [], flames = [], smokes = [], wires = [], perches = [], sprays = [], flick = [];

// ---------- primitives ----------
const box = new THREE.BoxGeometry(1, 1, 1);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 7);
const cyl3 = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);
const cone = new THREE.CylinderGeometry(.15, 1, 1, 8);
const blob = new THREE.IcosahedronGeometry(1, 0);
const ring = new THREE.TorusGeometry(1, .09, 5, 20);

const base = new THREE.Matrix4(), loc = new THREE.Matrix4(), out = new THREE.Matrix4();
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), d = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
let fx = 0, fy = 0, fz = 0, fyaw = 0;
// set the local frame that the following parts are placed in (local +z = front)
function frame(x, z, yaw = 0, y = G.ground(x, z)) { fx = x; fy = y; fz = z; fyaw = yaw; base.compose(v.set(x, y, z), q.setFromAxisAngle(Y, yaw), s.set(1, 1, 1)); }
function part(B, geo, x, y, z, sx, sy, sz, col, rx = 0, ry = 0, rz = 0) {
  loc.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(sx, sy, sz));
  B.add(geo, out.multiplyMatrices(base, loc), col);
}
const bx = (x, y, z, sx, sy, sz, col, rx, ry, rz) => part(matte, box, x, y, z, sx, sy, sz, col, rx, ry, rz);
const mx = (x, y, z, sx, sy, sz, col, rx, ry, rz) => part(metal, box, x, y, z, sx, sy, sz, col, rx, ry, rz);
const post = (x, y, z, r, h, col, B = metal) => part(B, cyl, x, y + h / 2, z, r, h, r, col);
// world position of a local point
const W = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(base);
// collider for a box of size w x d at local (x,z) in the current frame
function solid(x, z, w, dp, h) {
  const p = W(x, 0, z), c = Math.abs(Math.cos(fyaw)), n = Math.abs(Math.sin(fyaw)), hx = (c * w + n * dp) / 2, hz = (n * w + c * dp) / 2;
  const o = { x0: p.x - hx, x1: p.x + hx, z0: p.z - hz, z1: p.z + hz, h: fy + h }; G.solids.push(o); return o;
}
// cylinder between two world points
function beam(B, a, b, r, col, geo = cyl3) {
  d.subVectors(b, a); const len = d.length(); if (len < 1e-4) return;
  q2.setFromUnitVectors(Y, d.divideScalar(len));
  B.add(geo, out.compose(v.addVectors(a, b).multiplyScalar(.5), q2, s.set(r, len, r)), col);
}
function wire(a, b, sag, n = 8, perch = false) {
  let prev = a.clone();
  for (let i = 1; i <= n; i++) {
    const t = i / n, p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t);
    wires.push(prev.x, prev.y, prev.z, p.x, p.y, p.z); prev = p;
    if (perch && i > 1 && i < n - 1 && R() < .35) perches.push(p.clone());
  }
}
const glow = (p, col, size, mode = 0) => glows.push({ p, col: new THREE.Color(col), size, mode, ph: R() * 100 });
const pool = (x, z, r, col, ph = -1) => pools.push({ x, z, y: G.ground(x, z) + .03, r, col: new THREE.Color(col), ph });
const light = (pos, color, power, dist) => { const l = { pos, color, power, dist, flicker: false, on: true }; G.lights.push(l); return l; };

// ---------- placement ----------
const X = o => o.x ?? o.pos?.x ?? 0, Z = o => o.z ?? o.pos?.z ?? 0;
let keep = [];
const clear = (x, z, r = 2.2) => keep.every(k => (k.x - x) ** 2 + (k.z - z) ** 2 > (r + k.r) ** 2);
const reserve = (x, z, r) => keep.push({ x, z, r });
// is a rectangle free of colliders?
function free(x0, x1, z0, z1) { return G.solids.every(o => o.h < .3 || o.x1 < x0 || o.x0 > x1 || o.z1 < z0 || o.z0 > z1); }
const open = (x, z, r = .6) => clear(x, z, r) && free(x - r, x + r, z - r, z + r);
// yaw that faces the nearest road from a sidewalk point
function toRoad(x, z) {
  const ox = roadOff(x), oz = roadOff(z), ax = Math.abs(ox) >= 7 ? Math.abs(ox) : 99, az = Math.abs(oz) >= 7 ? Math.abs(oz) : 99;
  return ax < az ? Math.atan2(-Math.sign(ox), 0) : Math.atan2(0, -Math.sign(oz) || 1);
}
// random sidewalk point: off = distance from the road centre
function sidewalk(off, r = .7) {
  for (let i = 0; i < 30; i++) {
    const k = Math.floor(R.range(-4, 4.99)) * P, side = R() < .5 ? -1 : 1, along = R.range(-L, L);
    if (Math.abs(roadOff(along)) < 13) continue;
    const alongZ = R() < .5, x = alongZ ? k + side * off : along, z = alongZ ? along : k + side * off;
    if (Math.abs(x) > L + 11 || z < BRIDGE_Z + 3 || z > L + 11 || !open(x, z, r)) continue;
    reserve(x, z, r); return { x, z, yaw: alongZ ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? Math.PI : 0) };
  }
  return null;
}
const scatter = (n, off, r, fn) => { for (let i = 0; i < n; i++) { const p = sidewalk(off, r); if (p) { frame(p.x, p.z, p.yaw); fn(p, i); } } };

function blocks() {
  const list = (G.openBlocks || []).map(b => ({ x: b.x ?? b.cx ?? (b.x0 + b.x1) / 2, z: b.z ?? b.cz ?? (b.z0 + b.z1) / 2, type: String(b.type || b.kind || b.use || '').toLowerCase() }));
  if (!list.length) [[-2, 2, 'park'], [1, -2, 'park'], [0, 0, 'plaza'], [1, 2, 'parking'], [-3, -2, 'parking'], [2, 0, 'gas'], [-2, -1, 'gas'], [0, -3, 'gas']]
    .forEach(([i, j, type]) => list.push({ x: (i + .5) * P, z: (j + .5) * P, type }));
  return list;
}

// ---------- textures ----------
function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.textAlign = 'center';
  for (let i = 0; i < 4; i++) {
    const x = i * 128;
    g.fillStyle = ['#b9b29c', '#a8a590', '#c2bba6', '#9d9886'][i]; g.fillRect(x, 0, 128, 180);
    g.fillStyle = '#1a1714'; g.font = 'bold 22px serif'; g.fillText(['MISSING', 'MISSING', 'HAVE YOU', 'MISSING'][i], x + 64, 24); if (i === 2) g.fillText('SEEN ME', x + 64, 44);
    g.fillStyle = '#54504a'; g.fillRect(x + 24, 50, 80, 82);
    g.fillStyle = '#8f897c'; g.beginPath(); g.ellipse(x + 64, 88 + i * 2, 22 + i * 2, 28 + (i & 1) * 9, 0, 0, TAU); g.fill();
    g.fillRect(x + 36, 118, 56, 14);
    g.fillStyle = '#0c0a09'; for (const k of [-1, 1]) { g.beginPath(); g.ellipse(x + 64 + k * 9, 82, 4 + i, 5 + i * 1.5, 0, 0, TAU); g.fill(); }
    if (i === 3) { g.strokeStyle = '#0c0a09'; g.lineWidth = 3; for (let k = 0; k < 60; k++) { g.beginPath(); g.moveTo(x + R.range(40, 88), R.range(70, 110)); g.lineTo(x + R.range(40, 88), R.range(70, 110)); g.stroke(); } }
    else g.fillRect(x + 54, 102, 20, 3 + i * 5);
    g.fillStyle = '#26221d'; for (let k = 0; k < 4; k++) g.fillRect(x + 14, 142 + k * 8, R.range(60, 100), 3);
    g.fillStyle = '#6a1a12'; g.font = 'bold 13px serif'; g.fillText(['STAY INDOORS', 'IT TOOK HER', 'DO NOT ANSWER', "DON'T LOOK UP"][i], x + 64, 176);
  }
  g.fillStyle = '#d9d2b8'; g.fillRect(0, 200, 256, 256); g.fillStyle = '#8c1f14'; g.fillRect(0, 200, 256, 66);
  g.fillStyle = '#eee6cc'; g.font = 'bold 50px sans-serif'; g.fillText('GAS', 128, 252);
  g.fillStyle = '#15130f'; g.font = 'bold 34px monospace';
  g.fillText('REG  6.6̶6', 128, 312); g.fillText('PLUS --.--', 128, 358); g.fillText('DSL  9.99', 128, 404);
  g.font = 'bold 22px sans-serif'; g.fillStyle = '#8c1f14'; g.fillText('NO ATTENDANT', 128, 444);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const uvRect = (x, y, w, h) => [[x / 512, 1 - (y + h) / 512], [(x + w) / 512, 1 - (y + h) / 512], [(x + w) / 512, 1 - y / 512], [x / 512, 1 - y / 512]];
// textured panel in the current frame, facing local +z
function panel(B, x, y, z, w, h, uv, col = 0xffffff) {
  const a = W(x - w / 2, y - h / 2, z), b = W(x + w / 2, y - h / 2, z), c = W(x + w / 2, y + h / 2, z), dd = W(x - w / 2, y + h / 2, z);
  B.quad(a.toArray(), b.toArray(), c.toArray(), dd.toArray(), uv, col);
}
const poster = (x, y, z) => panel(posters, x, y + R.range(-.1, .1), z, .42, .58, uvRect(128 * Math.floor(R() * 4), 0, 128, 180));

// ---------- street furniture ----------
const IRON = 0x222624, RUST = 0x3a2418, WOOD = 0x2a2119, CONC = 0x4a4a45;
function lamp(x, z, lit) {
  const yaw = toRoad(x, z), bent = !lit && R() < .08;
  frame(x, z, yaw);
  post(0, 0, 0, .17, .6, IRON); post(0, .5, 0, .085, 5.6, IRON);
  solid(0, 0, .35, .35, 6);
  beam(metal, W(0, 6.05, 0), W(0, 6.55, .6), .06, IRON); beam(metal, W(0, 6.55, .6), W(0, 6.55, 1.7), .055, IRON);
  const droop = bent ? 1.1 : 0;
  mx(0, 6.5 - droop * .5, 1.85, .34, .18, .62, IRON, droop);
  if (R() < .22) poster(0, 1.6, .1);
  if (!lit) { mx(0, 6.38 - droop * .6, 1.88 - droop * .1, .22, .07, .4, 0x15171a, droop); return; }
  const flicker = R() < .45, head = W(0, 6.36, 1.88), ph = R() * 100;
  part(glowB, box, 0, 6.39, 1.88, .24, .06, .44, 0xd6e09a);
  glow(head.clone(), 0x8a9a46, 3.2, flicker ? 1 : 0); glows[glows.length - 1].ph = ph;
  pool(head.x, head.z, 5.2, 0x343c16, flicker ? ph : -1);
  const l = light(new THREE.Vector3(head.x, head.y - .4, head.z), 0xc4d070, 34, 20);
  if (flicker) flick.push({ l, ph, p: 34 });
}

function powerLines() {
  const H = 8.4;
  const run = (k, alongZ, side, a0, a1) => {
    let prev = null;
    for (let a = a0; a <= a1; a += 29) {
      const t = a + (Math.abs(roadOff(a)) < 12 ? 14 : 0), x = alongZ ? k * P + side * 10.7 : t, z = alongZ ? t : k * P + side * 10.7;
      if (z < BRIDGE_Z + 4 || !free(x - .2, x + .2, z - .2, z + .2)) { prev = null; continue; }
      frame(x, z, alongZ ? 0 : Math.PI / 2);
      const lean = R.range(-.04, .04);
      part(matte, cyl, 0, H / 2 + .2, 0, .15, H + .4, .15, WOOD, 0, 0, lean);
      bx(-lean * H, H - .1, 0, 1.7, .12, .12, WOOD, 0, 0, R.range(-.12, .12)); bx(-lean * H, H - .6, 0, 1.2, .1, .1, WOOD);
      if (R() < .25) part(metal, cyl, .3, H - 1.4, 0, .28, .8, .28, 0x30342f);
      if (R() < .5) poster(0, 1.55, .16);
      solid(0, 0, .34, .34, H); reserve(x, z, .4);
      const tops = [-.75, 0, .75].map(o => W(o - lean * H, H, 0));
      if (prev) tops.forEach((p, i) => { if (R() < .93) wire(prev[i], p, R.range(.35, .9), 8, i !== 1); else wire(prev[i], prev[i].clone().lerp(p, .25).setY(.2), 0); });
      // a span across the street
      if (R() < .35) { const o = tops[1].clone(), far = o.clone(); if (alongZ) far.x -= side * 21.4; else far.z -= side * 21.4; far.y -= R.range(.2, 1.5); wire(o, far, R.range(.6, 1.4), 9, true); }
      prev = tops;
    }
  };
  run(0, true, -1, -220, 225); run(-2, true, 1, -215, 215); run(2, true, -1, -215, 215);
  run(-1, false, 1, -215, 215); run(2, false, -1, -215, 215); run(-3, false, -1, -215, 100);
}

function trafficLights() {
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    if ((i + j * 3 + 21) % 3) continue;
    const sx = R() < .5 ? -1 : 1, sz = R() < .5 ? -1 : 1, x = i * P + sx * 9, z = j * P + sz * 9;
    if (!free(x - .2, x + .2, z - .2, z + .2)) continue;
    frame(x, z, Math.atan2(-sx, 0));
    post(0, 0, 0, .13, 6.4, IRON); solid(0, 0, .3, .3, 6); reserve(x, z, .4);
    beam(metal, W(0, 6.2, 0), W(0, 6, 7.5), .07, IRON);
    const amber = R() < .45;
    for (const k of [4, 7.2]) {
      const hang = R() < .18, y = hang ? 4.4 : 5.35, tilt = hang ? R.range(-.8, .8) : R.range(-.08, .08);
      if (hang) wire(W(0, 6.05, k), W(0, y + .55, k), 0, 2);
      mx(0, y, k, .34, 1.05, .34, 0x15180f, 0, 0, tilt);
      for (let n = 0; n < 3; n++) for (const f of [-1, 1]) {
        const on = amber && n === 1 && !hang;
        part(on ? glowB : metal, box, 0, y + .32 - n * .32, k + f * .18, .2, .2, .03, on ? 0xffa21c : [0x1c0806, 0x1d1405, 0x07180c][n]);
        if (on) glow(W(0, y, k + f * .24), 0x8a4c06, 1.6, 2 + (i & 1) * .5);
      }
    }
  }
}

function busStop(spot) {
  const x = X(spot), z = Z(spot), yaw = toRoad(x, z); frame(x, z, yaw); reserve(x, z, 2.5);
  for (const k of [-1.7, 1.7]) { post(k, 0, -.6, .05, 2.5, IRON); post(k, 0, .5, .05, 2.5, IRON); }
  mx(0, 2.55, -.05, 3.8, .1, 1.5, 0x2a302e, -.05);
  mx(-1.15, 1.35, -.62, 1.05, 1.6, .05, 0x202a2c); mx(1.15, 1.35, -.62, 1.05, 1.6, .05, 0x202a2c);
  mx(0, 2.1, -.62, 1.25, .1, .05, IRON); mx(0, .55, -.62, 1.25, .08, .05, IRON);
  for (let i = 0; i < 3; i++) bx(0, .5, -.35 + i * .14, 2.6, .05, .11, WOOD);
  mx(-1.1, .25, -.2, .08, .5, .4, IRON); mx(1.1, .25, -.2, .08, .5, .4, IRON);
  solid(0, -.55, 3.6, .25, 2.4);
  for (let i = 0; i < 4; i++) poster(-1.5 + i * .48 + (i > 1 ? 1.55 : 0), 1.4, -.58);
  post(2.4, 0, .6, .04, 2.6, IRON); mx(2.4, 2.65, .6, .5, .5, .05, 0x1c3040);
}

const hydrant = () => { post(0, 0, 0, .16, .55, 0x4a1610); part(metal, blob, 0, .58, 0, .19, .15, .19, 0x4a1610); mx(0, .34, 0, .46, .13, .13, 0x3a120d); mx(0, .04, 0, .42, .08, .42, 0x2a100c); };
const mailbox = p => { const down = R() < .2; if (down) { mx(0, .3, 0, .55, .55, 1.15, 0x16263c, 0, R(), .1); return; } for (const k of [-.2, .2]) mx(k, .2, 0, .06, .4, .4, IRON); mx(0, .72, 0, .58, .7, .52, 0x16263c); part(metal, cyl, 0, 1.07, 0, .26, .58, .26, 0x16263c, 0, 0, Math.PI / 2); mx(0, .95, .27, .36, .05, .02, 0x05070a); solid(0, 0, .6, .55, 1.3); };
function bin() {
  if (R() < .3) { part(metal, cyl, 0, .3, 0, .3, .85, .3, 0x2c332c, Math.PI / 2, R() * 3); for (let i = 0; i < 9; i++) part(matte, blob, R.range(-.9, .9), .06, R.range(-.9, .6), R.range(.06, .18), .07, R.range(.06, .18), R.pick([0x4a463a, 0x262a2a, 0x171a16])); return; }
  part(metal, cyl, 0, .45, 0, .31, .9, .31, 0x2c332c); part(metal, ring, 0, .9, 0, .31, .31, .4, IRON, Math.PI / 2); part(matte, blob, .05, .9, 0, .25, .16, .25, 0x16181a); solid(0, 0, .6, .6, .95);
}
function newsBox() {
  for (let i = 0, n = 1 + Math.floor(R() * 3); i < n; i++) {
    const c = R.pick([0x4a1a14, 0x1a2c40, 0x4c4016, 0x24342a]), x = i * .62, tip = R() < .15 ? 1.45 : 0;
    mx(x, tip ? .25 : .68, 0, .5, .85, .42, c, tip, R.range(-.15, .15)); if (!tip) { post(x, 0, 0, .05, .28, IRON); mx(x, .82, .215, .36, .34, .02, 0x0a0d0d); }
  }
  solid(.5, 0, 1.6, .5, 1.1);
}
function bench(broken = R() < .25) {
  for (const k of [-.85, .85]) { mx(k, .24, 0, .08, .48, .5, IRON); mx(k, .72, -.26, .07, .55, .07, IRON, -.18); }
  for (let i = 0; i < 3; i++) { if (!(broken && i === 1)) bx(0, .5, -.16 + i * .17, 2, .05, .13, WOOD); bx(broken && i === 2 ? .2 : 0, .68 + i * .15, -.25 - i * .03, 2, .11, .04, WOOD, -.18, 0, broken && i === 2 ? -.16 : 0); }
  solid(0, -.05, 2, .65, 1);
}
function dumpster() {
  const c = R.pick([0x1f3328, 0x33261a, 0x222c34]);
  mx(0, .72, 0, 2.2, 1.15, 1.1, c); for (const k of [-.75, 0, .75]) mx(k, .72, .57, .09, 1.05, .04, IRON);
  const ajar = R() < .5; mx(-.55, ajar ? 1.52 : 1.34, ajar ? -.22 : 0, 1.08, .07, 1.14, 0x121614, ajar ? -.5 : 0); mx(.55, 1.34, 0, 1.08, .07, 1.14, 0x121614);
  for (const k of [-.9, .9]) part(metal, cyl, k, .1, .4, .1, .08, .1, 0x0c0c0c, 0, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) part(matte, blob, R.range(-1.9, 1.9), .22, R.range(.3, .75), R.range(.2, .36), R.range(.18, .3), R.range(.2, .34), 0x101312, R(), R(), R());
  solid(0, 0, 2.3, 1.15, 1.4);
}
function luggage() {
  for (let i = 0, n = 2 + Math.floor(R() * 5); i < n; i++) {
    const w = R.range(.35, .7), h = R.range(.25, .55), x = R.range(-1.2, 1.2), z = R.range(-.8, .8), c = R.pick([0x3a2a1c, 0x1c2430, 0x401c18, 0x2c2e28, 0x4a4434]), ry = R() * 3, flat = R() < .6;
    bx(x, flat ? .11 : h / 2, z, w, flat ? .22 : h, flat ? h : .22, c, 0, ry);
    if (!flat) mx(x, h + .05, z, w * .3, .08, .04, IRON, 0, ry);
    else if (R() < .35) for (let k = 0; k < 4; k++) bx(x + R.range(-.6, .6), .02 + k * .003, z + R.range(-.6, .6), R.range(.2, .5), .015, R.range(.15, .35), R.pick([0x55534a, 0x2a333c, 0x4a2620]), 0, R() * 6);
  }
}
const barrier = (x, z, ry = 0) => { bx(x, .18, z, 1.9, .36, .62, CONC, 0, ry); bx(x, .6, z, 1.9, .55, .28, CONC, 0, ry); for (const k of [-.6, .1, .7]) bx(x + k * Math.cos(ry), .66, z - k * Math.sin(ry), .24, .3, .3, 0x5a4a14, 0, ry, .7); };
function cables() {
  const a = W(0, R.range(3.5, 6), -.8), b = W(R.range(-2, 2), .04, R.range(.5, 2)); wire(a, b, .5, 10);
  let p = b; for (let i = 0; i < 7; i++) { const n = new THREE.Vector3(p.x + R.range(-1, 1), G.ground(p.x, p.z) + .04, p.z + R.range(-1, 1)); beam(matte, p, n, .03, 0x0a0a0a); p = n; }
  if (R() < .6) glow(p.clone().setY(p.y + .1), 0x5c8cc8, .9, 4);
}
function burstPipe(p) {
  part(metal, cyl, 0, .18, 0, .14, .5, .14, RUST, .35, 0, .5); part(metal, ring, -.12, .4, .08, .16, .16, .4, RUST, Math.PI / 2 - .3, 0, .5);
  for (let i = 0; i < 6; i++) bx(R.range(-.7, .7), .05, R.range(-.7, .7), R.range(.15, .45), .1, R.range(.15, .4), CONC, R.range(-.4, .4), R() * 3, R.range(-.4, .4));
  sprays.push(W(-.2, .45, .1)); pool(p.x, p.z, 1.8, 0x0a1214);
}
function sandbags(x, z, ry, len, high) {
  const c = Math.cos(ry), n = Math.sin(ry);
  for (let h = 0; h < high; h++) for (let i = 0; i < len - (h & 1); i++) { const t = (i - (len - 1) / 2 + (h & 1) * .5) * .56; part(matte, blob, x + t * c, .14 + h * .22, z - t * n, .36, .15, .24, h & 1 ? 0x3c3826 : 0x454030, R.range(-.1, .1), ry + R.range(-.15, .15), R.range(-.1, .1)); }
  solid(x, z, Math.abs(c) * len * .56 + .2, Math.abs(n) * len * .56 + .4, high * .22 + .1);
}
function tent(x, z) {
  for (const k of [-1, 1]) bx(x + k * .85, 1.15, z, .07, 2.35, 3.4, 0x252a1c, 0, 0, k * .76);
  bx(x, .06, z, 3.2, .1, 3.4, 0x1a1c14); bx(x, .95, z - 1.65, 1.5, 1.7, .06, 0x1e2216);
  bx(x - .55, .85, z + 1.72, .55, 1.6, .04, 0x2c3122, 0, .4, -.5);
  bx(x + .3, .35, z + .2, .8, .5, 1.7, 0x2a2c20);
  solid(x, z, 2.8, 3.4, 1.9);
}
function floodlight(x, z, toppled) {
  if (toppled) { beam(metal, W(x, .2, z), W(x + 2.8, .5, z + 1), .07, IRON); bx(x + 3, .45, z + 1.1, .7, .45, .4, IRON, .4, .5, .6); return; }
  for (let i = 0; i < 3; i++) beam(metal, W(x + Math.cos(i * 2.1) * .7, 0, z + Math.sin(i * 2.1) * .7), W(x, 1.1, z), .05, IRON);
  post(x, 1, z, .055, 2.8, IRON); mx(x, 3.9, z, 1.4, .08, .08, IRON);
  for (const k of [-.5, .5]) { mx(x + k, 3.75, z + .06, .5, .36, .28, 0x22241e, .35); mx(x + k, 3.7, z + .2, .42, .28, .03, 0x0b0e10, .35); }
  solid(x, z, .6, .6, 4);
}
function checkpoint() {
  frame(0, BRIDGE_Z + 20, 0, 0); reserve(0, BRIDGE_Z + 20, 16);
  tent(-10, -2); tent(-10, 3);
  sandbags(-6.6, 6, 0, 6, 4); sandbags(6.6, 6, 0, 6, 4); sandbags(9.4, 3.6, Math.PI / 2, 6, 3);
  barrier(-5.6, 9.5, .15); barrier(5.2, 9.8, -.2); barrier(6.9, 13, .6); solid(-5.6, 9.5, 2, .7, .9); solid(5.2, 9.8, 2, .7, .9); solid(6.9, 13, 1.7, 1.4, .9);
  floodlight(9.5, -3, false); floodlight(-7, 10, true);
  for (let i = 0; i < 6; i++) bx(9.6 + R.range(-.6, .6), .25 + (i > 3 ? .45 : 0), -6 + i % 4 * .8, .7, .45, .5, 0x2a3020, 0, R.range(-.4, .4));
  solid(9.6, -4.8, 1.4, 3.2, .7);
}

// ---------- trees ----------
function treeGeo(seed) {
  const r = rng(seed), pos = [], nor = [], idx = [], ax = new THREE.Vector3(), ay = new THREE.Vector3();
  function seg(a, b, r0, r1, n) {
    const dir = b.clone().sub(a).normalize(); a = a.clone().addScaledVector(dir, -r0 * .5); ax.set(dir.y, -dir.x, dir.z * .3).cross(dir).normalize(); ay.crossVectors(dir, ax);
    const o = pos.length / 3;
    for (let i = 0; i <= n; i++) { const t = i / n * TAU, c = Math.cos(t), sn = Math.sin(t); for (const [p, rad] of [[a, r0], [b, r1]]) { const nx = ax.x * c + ay.x * sn, ny = ax.y * c + ay.y * sn, nz = ax.z * c + ay.z * sn; pos.push(p.x + nx * rad, p.y + ny * rad, p.z + nz * rad); nor.push(nx, ny, nz); } }
    for (let i = 0; i < n; i++) { const k = o + i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  function grow(p, dir, len, rad, depth) {
    let a = p, dd = dir.clone();
    for (let i = 0; i < 2; i++) {
      dd.x += r.range(-.45, .45); dd.z += r.range(-.45, .45); dd.y += r.range(-.2, .25); dd.normalize();
      const b = a.clone().addScaledVector(dd, len / 2), r1 = rad * (i ? .62 : .82); seg(a, b, rad, r1, depth > 2 ? 6 : 3); a = b; rad = r1;
      if (depth > 0 && (i === 0 ? depth < 4 && r() < .6 : true)) for (let k = 0, n = i ? 2 + (r() < .35) : 1; k < n; k++) {
        const nd = new THREE.Vector3(r.range(-1, 1), r.range(-.25, .9), r.range(-1, 1)).normalize().lerp(dd, .35).normalize();
        grow(a, nd, len * r.range(.6, .8), rad * r.range(.6, .75), depth - 1);
      }
    }
  }
  seg(new THREE.Vector3(), new THREE.Vector3(0, .7, 0), .5, .24, 6); // root flare
  grow(new THREE.Vector3(), new THREE.Vector3(r.range(-.15, .15), 1, r.range(-.15, .15)).normalize(), 3.4 + seed % 3 * .4, .27, 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
let treeGeos;
function tree(x, z, k = 1) {
  frame(x, z, R() * TAU);
  part(matte, treeGeos[Math.floor(R() * 4)], 0, -.05, 0, k, k * R.range(.85, 1.2), k, 0x1b1713);
  solid(0, 0, .55 * k, .55 * k, 4); reserve(x, z, .8);
}

// ---------- open blocks ----------
function park(b) {
  frame(b.x, b.z, 0); const y = fy;
  // dry fountain
  part(matte, ring, 0, .45, 0, 3.2, 3.2, 3.6, CONC, Math.PI / 2); part(matte, ring, 0, .2, 0, 3.35, 3.35, 3, 0x3a3a36, Math.PI / 2); post(0, 0, 0, 3.05, .08, 0x14140f, matte);
  post(0, 0, 0, .55, 1.5, CONC, matte); part(matte, cone, 0, 1.6, 0, 1.4, -.5, 1.4, CONC); post(0, 1.8, 0, .22, 1, CONC, matte); part(matte, blob, .05, 2.95, 0, .3, .42, .3, 0x33332f, .3, .5, .2);
  solid(0, 0, 5.6, 5.6, .65); reserve(b.x, b.z, 4);
  // bandstand
  const cx = 10, cz = -10;
  post(cx, 0, cz, 4, .5, CONC, matte);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, px = cx + Math.cos(a) * 3.5, pz = cz + Math.sin(a) * 3.5;
    post(px, .5, pz, .09, 2.9, 0x45443c); solid(px, pz, .22, .22, 3);
    if (i !== 1 && i !== 2) mx(cx + Math.cos(a + .39) * 3.25, 1.35, cz + Math.sin(a + .39) * 3.25, .06, .08, 2.5, IRON, 0, -a - .39);
  }
  part(matte, cone, cx, 4.05, cz, 4.4, 1.4, 4.4, 0x1e2420); post(cx, 4.7, cz, .06, 1.1, IRON);
  reserve(b.x + cx, b.z + cz, 5);
  for (const [x, z, ry] of [[-2.6, 8, Math.PI / 2], [2.6, -8, -Math.PI / 2], [-9, 2.6, Math.PI], [8, -2.6, 0]]) { frame(b.x + x, b.z + z, ry, y); bench(); reserve(b.x + x, b.z + z, 1.2); }
  for (let i = 0; i < 12; i++) { const x = b.x + R.range(-15, 15), z = b.z + R.range(-15, 15); if (Math.abs(x - b.x) > 2.5 && Math.abs(z - b.z) > 2.5 && open(x, z, 1.4)) tree(x, z, R.range(.9, 1.5)); }
}
function plaza(b) {
  frame(b.x, b.z, 0); reserve(b.x, b.z, 5);
  bx(0, .35, 0, 6, .7, 6, CONC); bx(0, 8, 0, 3.4, 15, 3.4, 0x35322c); bx(0, 15.7, 0, 4.2, .4, 4.2, CONC); bx(0, 17.3, 0, 3.6, 2.9, 3.6, 0x3a362f); bx(0, 19, 0, 4.4, .35, 4.4, CONC);
  part(matte, cone, 0, 21, 0, 2.8, 3.8, 2.8, 0x161c1a); post(0, 22.6, 0, .07, 1.8, IRON);
  bx(0, 2, 1.72, 1.3, 2.6, .08, 0x0a0908);
  for (const k of [-1.72, 1.72]) for (const j of [-1.72, 1.72]) bx(k, 8, j, .35, 15, .35, CONC);
  for (let f = 0; f < 4; f++) {
    frame(b.x + Math.sin(f * Math.PI / 2) * 1.84, b.z + Math.cos(f * Math.PI / 2) * 1.84, f * Math.PI / 2);
    part(matte, cyl, 0, 17.3, 0, 1.35, .08, 1.35, 0x6a6652, Math.PI / 2); part(metal, ring, 0, 17.3, .06, 1.35, 1.35, 1, IRON);
    for (let h = 0; h < 12; h++) { const a = h / 12 * TAU; mx(Math.sin(a) * 1.12, 17.3 + Math.cos(a) * 1.12, .06, .06, .18, .02, 0x080808, 0, 0, -a); }
    // stopped at 3:07
    mx(.36, 17.3, .08, .72, .11, .03, 0x050505); mx(.35, 17.75, .09, .07, 1.15, .03, 0x050505, 0, 0, -.74);
  }
  frame(b.x, b.z, 0); solid(0, 0, 6, 6, 15);
  for (const [x, z, ry] of [[-9, 0, Math.PI / 2], [9, 0, -Math.PI / 2], [0, 9, Math.PI], [0, -9, 0]]) { frame(b.x + x, b.z + z, ry); bench(); }
  for (let i = 0; i < 4; i++) { const x = b.x + (i & 1 ? 13 : -13), z = b.z + (i & 2 ? 13 : -13); if (open(x, z, 1.5)) tree(x, z, .9); }
  for (let i = 0; i < 3; i++) { frame(b.x + R.range(-13, 13), b.z + R.range(5, 13), R() * TAU); luggage(); }
}
function parking(b) {
  const sample = G.carSpots[0] || {};
  // two rows that sit between the painted stripes
  for (const row of [-9, 9]) for (let i = -5; i <= 5; i++) {
    const x = b.x + i * 2.7, z = b.z + row;
    if (R() > .45 || !free(x - 1.2, x + 1.2, z - 2.4, z + 2.4)) continue;
    const yaw = R() < .5 ? 0 : Math.PI, spot = sample.isVector3 ? new THREE.Vector3(x, 0, z) : { x, z };
    spot.yaw = yaw; G.carSpots.push(spot); reserve(x, z, 2.5);
  }
  frame(b.x - 15, b.z + 15, 0); post(0, 0, 0, .07, 2.8, IRON); mx(0, 2.9, 0, 1, .7, .08, 0x1a2c44); solid(0, 0, .25, .25, 3);
}

// ---------- gas stations ----------
function gasStations(bl) {
  G.gasStations = G.gasStations || [];
  const rank = b => b.type.includes('gas') ? 0 : b.type.includes('parking') || b.type === 'lot' ? 2 : /park|plaza/.test(b.type) ? 3 : 1;
  const cand = [];
  for (const b of bl) for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) cand.push({ x: b.x + i * 11, z: b.z + j * 11.5, jz: j, b, r: rank(b) + R() * .5 });
  cand.sort((a, b) => a.r - b.r);
  const done = [];
  const tryPlace = (c, minD) => {
    if (done.length >= 3 || done.some(o => Math.hypot(o.x - c.x, o.z - c.z) < minD)) return;
    if (!free(c.x - 5, c.x + 5, c.z - 5, c.z + 5)) return;
    done.push(c); station(c.x, c.z, c.jz > 0 ? 0 : Math.PI);
  };
  for (const c of cand) tryPlace(c, 130);
  for (const c of cand) tryPlace(c, 40);
  // no room in the open blocks: widen into the block corners
  for (let i = 0; i < 300 && done.length < 3; i++) tryPlace({ x: (Math.floor(R.range(-4, 4)) + .5) * P + (R() < .5 ? -11 : 11), z: (Math.floor(R.range(-4, 4)) + .5) * P + (R() < .5 ? -11 : 11), jz: R() < .5 ? -1 : 1 }, 60);
}
function station(x, z, yaw) {
  frame(x, z, yaw); reserve(x, z, 7.5);
  const at = new THREE.Vector3(x, fy, z); at.pumps = [W(-1.7, 0, -.5), W(1.7, 0, -.5)]; G.gasStations.push(at);
  bx(0, .04, 0, 10, .06, 10, 0x1e1f1e);
  for (const k of [-3.6, 3.6]) { post(k, 0, -.5, .17, 4.3, 0x55564e); solid(k, -.5, .4, .4, 4.3); }
  mx(0, 4.55, 0, 9.4, .55, 6.4, 0x55564c); mx(0, 4.55, 3.22, 9.45, .22, .05, 0x5c1a12); mx(0, 4.55, -3.22, 9.45, .22, .05, 0x5c1a12);
  for (const k of [-2.6, 0, 2.6]) { const dead = k === 2.6; part(dead ? metal : glowB, box, k, 4.26, .3, .5, .05, 2, dead ? 0x202422 : 0xbcd8c4); if (!dead) glow(W(k, 4.15, .3), 0x2c4a3c, 2.6, k ? 0 : 1); }
  bx(0, .12, -.5, 5.6, .16, 1.1, CONC);
  for (const k of [-1.7, 1.7]) {
    mx(k, 1, -.5, .75, 1.65, .5, 0x4a150f); mx(k, 1.9, -.5, .85, .18, .58, 0x50524a); mx(k, 1.35, -.24, .5, .4, .02, 0x0a100e);
    wire(W(k + .4, 1.5, -.4), W(k + R.range(.6, 1.4), .15, R.range(-.1, .9)), .25, 6);
    solid(k, -.5, .8, .55, 1.9);
  }
  const h = W(0, 4, .3); pool(h.x, h.z, 7, 0x24382c); light(h, 0x9cc8ac, 40, 22);
  // price sign
  post(4.5, 0, 4.3, .13, 5, IRON); mx(4.5, 5.9, 4.3, 2.1, 2.1, .24, IRON); solid(4.5, 4.3, .35, .35, 7);
  panel(signs, 4.5, 5.9, 4.43, 1.95, 1.95, uvRect(0, 200, 256, 256));
  frame(x, z, yaw + Math.PI); panel(signs, -4.5, 5.9, -4.17, 1.95, 1.95, uvRect(0, 200, 256, 256));
  frame(x, z, yaw);
  glow(W(4.5, 5.9, 4.6), 0x55503a, 4, 1); light(W(4.5, 5.4, 5.2), 0xd8c890, 18, 12);
  for (let i = 0; i < 3; i++) post(-4.4 + i * .65, 0, -4.2, .28, .9, R.pick([RUST, 0x2a3a2c]));
  solid(-3.75, -4.2, 2, .6, .95);
}

// ---------- the bridge gate ----------
function buildGate() {
  const g = G.gateSpot || {}, x = g.x ?? 0, z = g.z ?? BRIDGE_Z + .5;
  frame(x, z, 0, 0);
  for (const k of [-1, 1]) {
    mx(k * 8.1, 4, 0, 1.1, 8, 1.2, 0x26292a); bx(k * 8.1, .4, 0, 1.6, .8, 1.7, CONC); solid(k * 8.15, 0, 1.3, 1.3, 8);
    part(metal, ring, k * 8.1, 7.3, .68, .5, .5, 1.5, RUST);
    for (let i = 0; i < 5; i++) mx(k * 8.1, 1.3 + i * .35, .61, 1.1, .16, .03, 0x6a5410, 0, 0, k * .5);
    beam(metal, W(k * 8.7, 0, 0), W(k * 14, 0, 2), .02, IRON);
    for (let i = 0; i < 7; i++) { post(k * (9.2 + i * .9), 0, 0, .05, 3, IRON); } mx(k * 11.9, 2.8, 0, 6.4, .08, .08, IRON); mx(k * 11.9, .9, 0, 6.4, .08, .08, IRON); solid(k * 11.9, 0, 6.4, .3, 3);
  }
  mx(0, 7.8, 0, 17.4, .6, 1, 0x222526);
  G.gateSolid = solid(0, 0, 15.2, .7, 6);
  // the moving leaf
  const B = new Batch(metal.mat, 1000);
  frame(0, 0, 0, 0);
  for (let i = 0; i <= 18; i++) part(B, box, -7.4 + i * .822, 3, 0, .2, 6, .22, 0x2e3130);
  for (const y of [.25, 2.1, 4.1, 5.9]) part(B, box, 0, y, 0, 15, .38, .38, 0x383b39);
  part(B, box, 0, 1.15, .02, 15, 1.5, .14, 0x2a2d2c);
  for (let i = 0; i < 17; i++) part(B, box, -6.7 + i * .84, 1.15, .11, .3, 1.35, .03, 0x80640e, 0, 0, -.6);
  for (const k of [-3.7, 3.7]) { part(B, box, k, 3.1, 0, .2, 7.6, .16, 0x343735, 0, 0, 1.31); part(B, box, k, 5, 0, .2, 7.6, .16, 0x343735, 0, 0, -1.33); }
  part(B, box, 0, 3.15, .24, 2.6, 1.1, .06, 0x6a1a12); part(B, box, 0, 3.15, .28, 2.1, .16, .02, 0xa8a48c);
  gate = new THREE.Group(); gate.position.set(x, 0, z); G.scene.add(gate); B.build(gate, { cast: true });
  // fuse box on a stand, right side, in front of the leaf
  const bz = z + 1.6, gx = x + 5.4; G.gateBox = new THREE.Vector3(gx, 1.35, bz); reserve(gx, bz, 2);
  frame(gx, bz, 0, 0);
  post(0, 0, 0, .09, 1, IRON); bx(0, .06, 0, .8, .12, .6, CONC); mx(0, 1.4, 0, 1.3, .85, .34, 0x5a5636); mx(0, 1.87, 0, 1.4, .1, .42, IRON); mx(.9, 1.4, .25, .05, .8, .9, 0x4a4730, 0, -.5);
  for (let i = 0; i < 4; i++) mx(-.45 + i * .3, 1.36, .18, .2, .46, .03, 0x0a0b0a);
  wire(W(0, 1.85, -.1), new THREE.Vector3(x + 7.6, 5, z + .5), .6, 8);
  solid(0, 0, 1.35, .45, 1.9);
  slots = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ fog: false }), 5); slots.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 4; i++) { slots.setMatrixAt(i, m4.makeScale(.13, .36, .04).setPosition(gx - .45 + i * .3, 1.36, bz + .2)); slots.setColorAt(i, new THREE.Color(0x200503)); }
  slots.setMatrixAt(4, m4.makeScale(.3, .24, .3).setPosition(x + 8.1, 8.25, z)); slots.setColorAt(4, new THREE.Color(0x600000));
  G.scene.add(slots);
  warnLight = light(new THREE.Vector3(x + 7.6, 7.6, z + 1.2), 0xff2a14, 30, 18);
  light(new THREE.Vector3(gx, 2.2, bz + .8), 0xd0c080, 8, 7);
  pool(gx, bz + .6, 2.4, 0x2a2410);
}

// ---------- fires ----------
function fire(x, z, car) {
  frame(x, z, car ? R() * TAU : 0); reserve(x, z, car ? 3 : 1);
  if (car) {
    const c = 0x14100d, r = RUST;
    mx(0, .58, 0, 1.85, .5, 4.2, c); mx(0, .88, 1.45, 1.75, .14, 1.25, r, .06); mx(0, .9, -1.6, 1.75, .16, .9, c);
    for (const i of [-.85, .85]) { for (const j of [.75, -.1, -1.05]) mx(i, 1.17, j, .09, .6, .09, r, j > 0 ? -.4 : 0); for (const j of [1.35, -1.35]) part(metal, cyl, i * 1.04, .33, j, .33, .2, .33, 0x0a0908, 0, 0, Math.PI / 2); }
    mx(0, 1.48, -.35, 1.75, .1, 1.5, c, 0, 0, .06); mx(1.25, .6, .4, .07, .6, 1.1, r, 0, .7, .1);
    solid(0, 0, 1.9, 4.2, 1.45);
    for (let i = 0; i < 7; i++) flames.push({ p: W(R.range(-.65, .65), R.range(.7, .95), R.range(-.6, 1.8)), s: R.range(.7, 1.5) });
  } else {
    post(0, 0, 0, .36, .95, RUST); for (const y of [.25, .68]) part(metal, ring, 0, y, 0, .37, .37, .6, IRON, Math.PI / 2);
    solid(0, 0, .75, .75, 1);
    for (let i = 0; i < 3; i++) flames.push({ p: W(R.range(-.14, .14), .88, R.range(-.14, .14)), s: R.range(.65, 1) });
    for (let i = 0; i < 4; i++) bx(R.range(-.4, .4), 1, R.range(-.4, .4), .08, .45, .08, 0x0c0906, R.range(-.6, .6), 0, R.range(-.6, .6));
  }
  const p = W(0, car ? 2 : 1.6, 0);
  glow(p.clone(), 0x7a3408, car ? 6 : 3.4, 1); pool(x, z, car ? 8 : 5, 0x5a2606, R() * 50);
  const l = light(p, 0xff7a22, car ? 50 : 28, car ? 24 : 16); flick.push({ l, ph: R() * 100, p: l.power, fire: true });
  smokes.push({ x, y: p.y, z, s: car ? 1 : .55 });
}
function fires() {
  const want = [[-4.6, 168, true], [63, 106, false], [-54, 63, true], [120, -52, true], [-121, -63, false], [5.5, -96, false], [180, 110, false], [-169, 168, true], [52, -169, false], [-9.4, 61, false], [226, -60, true]];
  for (const [x, z, car] of want) { for (let i = 0; i < 8; i++) { const a = x + (i ? R.range(-3, 3) : 0), b = z + (i ? R.range(-14, 14) : 0); if (open(a, b, car ? 2.4 : .6)) { fire(a, b, car); break; } } }
}

// ---------- effects ----------
const NOISE = `float h2(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}`;
const calmU = { get value() { return G.calm ? 1 : 0; } };
const FLICK = `uniform float uCalm;float flk(float t,float p){return p<0.?1.:uCalm>.5?.9+.08*sin(t*.9+p):.35+.65*step(.18,fract(sin(floor(t*11.+p)*91.7)*437.5));}`;
const attr = (g, name, arr, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(arr, n));
function fxMesh(Type, geo, opts) {
  const m = new Type(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, ...opts, uniforms: { uT: U.uT, uH: ashU.uH, uCam: ashU.uCam, uCalm: calmU, ...opts.uniforms } }));
  m.frustumCulled = false; G.scene.add(m); return m;
}
function buildGlows() {
  const p = [], c = [], a = [];
  for (const o of glows) { p.push(o.p.x, o.p.y, o.p.z); c.push(o.col.r, o.col.g, o.col.b); a.push(o.size, o.mode, o.ph); }
  const g = new THREE.BufferGeometry(); attr(g, 'position', p, 3); attr(g, 'color', c, 3); attr(g, 'a', a, 3);
  fxMesh(THREE.Points, g, { vertexColors: true,
    vertexShader: `uniform float uT,uH;attribute vec3 a;varying vec3 vC;${FLICK}
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float d=-mv.z;float k=1.;
if(a.y>.5&&a.y<1.5)k=flk(uT,a.z);else if(a.y>1.5&&a.y<3.)k=step(.5,fract(uT*.8+a.y*2.));else if(a.y>3.)k=uCalm>.5?.5:step(.93,fract(sin(floor(uT*14.)+a.z)*517.3));
vC=color*k*exp(-d*.011)*smoothstep(.3,3.,d);gl_PointSize=min(a.x*uH/max(d,.1),uH*.6);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float k=max(0.,1.-r);gl_FragColor=vec4(vC*(k*k*.8+pow(k,6.)),1.);}` });
}
function buildPools() {
  const p = [], c = [], a = [], uv = [], idx = [];
  pools.forEach((o, i) => {
    for (const [u, w] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) { p.push(o.x + u * o.r, o.y, o.z + w * o.r); c.push(o.col.r, o.col.g, o.col.b); a.push(o.ph); uv.push(u, w); }
    const k = i * 4; idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  });
  const g = new THREE.BufferGeometry(); attr(g, 'position', p, 3); attr(g, 'color', c, 3); attr(g, 'a', a, 1); attr(g, 'uv', uv, 2); g.setIndex(idx);
  const m = fxMesh(THREE.Mesh, g, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2,
    vertexShader: `uniform float uT;attribute float a;varying vec3 vC;varying vec2 vU;${FLICK}
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vC=color*flk(uT,a)*exp(mv.z*.012);vU=uv;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec3 vC;varying vec2 vU;${NOISE}void main(){float k=max(0.,1.-length(vU));gl_FragColor=vec4(vC*k*k*(.75+.5*nz(vU*4.)),1.);}` });
  m.renderOrder = 1;
}
function buildFlames() {
  const p = [], uv = [], a = [], idx = []; let n = 0;
  for (const f of flames) {
    const ph = R() * 10;
    for (let k = 0; k < 2; k++, n += 4) {
      for (const [u, w] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { p.push(f.p.x, f.p.y, f.p.z); uv.push(u, w); a.push(f.s, ph + k * 3, k); }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  }
  const g = new THREE.BufferGeometry(); attr(g, 'position', p, 3); attr(g, 'uv', uv, 2); attr(g, 'a', a, 3); g.setIndex(idx);
  fxMesh(THREE.Mesh, g, { side: THREE.DoubleSide,
    vertexShader: `attribute vec3 a;varying vec2 vU;varying float vP,vF;
void main(){vec3 w=position;vec3 side=vec3(viewMatrix[0][0],0.,viewMatrix[2][0]);w+=side*uv.x*a.x*(.42+a.z*.12);w.y+=uv.y*a.x*(1.5-a.z*.4);vec4 mv=viewMatrix*vec4(w,1.);vU=uv;vP=a.y;vF=exp(mv.z*.009);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uT;varying vec2 vU;varying float vP,vF;${NOISE}
void main(){vec2 q=vec2(vU.x*2.+vP,vU.y*3.-uT*3.2);float n=nz(q)*.65+nz(q*2.3)*.35;float x=vU.x+(n-.5)*1.1*vU.y;
float k=(1.-smoothstep(.15,1.,abs(x)/max(.08,1.-vU.y*.85)))*smoothstep(0.,.12,vU.y);k*=smoothstep(vU.y*.75,vU.y*.75+.35,n+.12);
vec3 c=mix(vec3(.55,.06,0.),vec3(1.5,.6,.08),smoothstep(.2,.95,k*(1.-vU.y)));gl_FragColor=vec4(c*k*vF*1.4,1.);}` });
}
// smoke columns, burst-pipe spray and embers share one particle system
function buildSmoke() {
  const p = [], c = [], a = [];
  const add = (x, y, z, col, alpha, size, life, kind) => { p.push(x, y, z); c.push(...new THREE.Color(col).toArray(), alpha); a.push(size, life, kind, R()); };
  for (const f of smokes) {
    for (let i = 0; i < 26; i++) add(f.x, f.y, f.z, 0x070605, .55, 5 * f.s, 11, 0);
    for (let i = 0; i < 10; i++) add(f.x, f.y - 1, f.z, 0xff8a28, 1, .09, 2.6, 2);
  }
  for (const o of sprays) for (let i = 0; i < 30; i++) add(o.x, o.y, o.z, 0x5a6a68, .35, .34, 1.1, 1);
  const g = new THREE.BufferGeometry(); attr(g, 'position', p, 3); attr(g, 'color', c, 4); attr(g, 'a', a, 4);
  fxMesh(THREE.Points, g, { vertexColors: true, blending: THREE.NormalBlending,
    vertexShader: `uniform float uT,uH;attribute vec4 a;varying vec4 vC;varying float vS;
void main(){float t=fract(uT/a.y+a.w),r=a.w*6.283*7.;vec3 w=position;float size=a.x,al=color.a;
if(a.z<.5){float h=t*(20.+a.x*2.);w+=vec3(sin(r+t*5.)*t*1.6+t*t*7.,h,cos(r*1.7+t*4.)*t*1.6+t*t*3.);size*=.2+t*1.3;al*=smoothstep(0.,.08,t)*(1.-t);}
else if(a.z<1.5){w+=vec3(cos(r)*t*.8-t*.5,t*4.2-t*t*4.4,sin(r)*t*.8);size*=.4+t;al*=1.-t;}
else{w+=vec3(sin(r+t*9.)*t*1.2+t*2.,t*6.,cos(r+t*7.)*t*1.2);al*=1.-t;}
vec4 mv=viewMatrix*vec4(w,1.);float d=-mv.z;al*=exp(-d*.006)*smoothstep(.6,4.,d);vC=vec4(color.rgb,al);vS=a.w*40.;gl_PointSize=min(size*uH/max(d,.1),uH*.8);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec4 vC;varying float vS;${NOISE}void main(){vec2 q=gl_PointCoord-.5;float n=nz(q*5.+vS);float k=1.-smoothstep(.18,.5,length(q)+(n-.5)*.22);if(k*vC.a<.01)discard;gl_FragColor=vec4(vC.rgb*(.8+.5*n),vC.a*k);}` });
}
function buildAsh() {
  const p = [], N = 700;
  for (let i = 0; i < N; i++) p.push(R() * 50, R() * 18, R() * 50);
  const g = new THREE.BufferGeometry(); attr(g, 'position', p, 3);
  fxMesh(THREE.Points, g, { blending: THREE.NormalBlending,
    vertexShader: `uniform float uT,uH;uniform vec3 uCam;varying float vA;
void main(){vec3 w=position;float k=fract(w.x*.137+w.z*.71);w+=vec3(uT*(.9+k)+sin(uT*.7+w.y)*.8,-uT*(.25+k*.35),uT*.35+cos(uT*.5+w.x)*.8);
vec3 box=vec3(50.,18.,50.),o=uCam-vec3(25.,5.,25.);w=o+mod(w-o,box);vec4 mv=viewMatrix*vec4(w,1.);float d=-mv.z;vA=.65*smoothstep(.5,2.5,d)*(1.-smoothstep(16.,26.,d));gl_PointSize=min((.025+k*.03)*uH/max(d,.1),7.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying float vA;void main(){if(length(gl_PointCoord-.5)>.5)discard;gl_FragColor=vec4(.12,.12,.11,vA);}` });
}

// ---------- blowing paper ----------
function buildPaper() {
  const g = new THREE.PlaneGeometry(.22, .3); g.rotateX(-Math.PI / 2);
  paper = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x77746a, roughness: .9, side: THREE.DoubleSide }), 150);
  paper.frustumCulled = false; G.scene.add(paper);
  for (let i = 0; i < 150; i++) papers.push({ x: R.range(-30, 30), z: G.player.pos.z + R.range(-30, 30), y: 0, ph: R() * 10, v: R.range(.5, 1.6) });
}
function updatePaper(dt) {
  const c = G.camera.position, t = G.t, gust = Math.max(0, Math.sin(t * .31) + Math.sin(t * .83) * .6);
  for (let i = 0; i < papers.length; i++) {
    const o = papers[i], lift = Math.max(0, Math.sin(t * .9 * o.v + o.ph) - .45) * gust, go = lift > 0 ? 1 : .04 * gust;
    o.x += (1.6 + gust * 2) * o.v * go * dt; o.z += (.6 + Math.sin(t + o.ph)) * go * dt;
    if (o.x - c.x > 30) o.x -= 60; else if (o.x - c.x < -30) o.x += 60;
    if (o.z - c.z > 30) o.z -= 60; else if (o.z - c.z < -30) o.z += 60;
    o.y = G.ground(o.x, o.z) + .025 + lift * 1.4 + (i % 7) * .002;
    const spin = lift > 0 ? t * 5 * o.v + o.ph : o.ph;
    dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(lift > 0 ? Math.sin(spin) * 1.4 : 0, o.ph + lift * 4, lift > 0 ? Math.cos(spin * .7) * 1.4 : 0); dummy.scale.setScalar(1); dummy.updateMatrix(); paper.setMatrixAt(i, dummy.matrix);
  }
  paper.instanceMatrix.needsUpdate = true;
}

// ---------- crows ----------
function buildCrows() {
  const pos = [], wing = [];
  const tri = (a, b, c) => { for (const q of [a, b, c]) { pos.push(q[0], q[1], q[2]); wing.push(Math.max(0, Math.abs(q[0]) - .06)); } };
  // body, raised head, hooked beak, fanned tail and legs
  const oct = new THREE.OctahedronGeometry(1, 1), m4 = new THREE.Matrix4(), t = new THREE.Vector3();
  const lump = (x, y, z, sx, sy, sz, rx) => { m4.compose(t.set(x, y, z), q.setFromEuler(e.set(rx, 0, 0)), s.set(sx, sy, sz)); const a = oct.attributes.position; for (let i = 0; i < a.count; i++) { t.fromBufferAttribute(a, i).applyMatrix4(m4); pos.push(t.x, t.y, t.z); wing.push(0); } };
  lump(0, .16, -.01, .095, .095, .2, -.35); lump(0, .285, .15, .062, .064, .075, 0);
  tri([.025, .3, .2], [0, .25, .33], [-.025, .3, .2]); tri([.025, .27, .2], [0, .25, .33], [.025, .3, .2]); tri([-.025, .3, .2], [0, .25, .33], [-.025, .27, .2]);
  tri([0, .13, -.15], [-.08, .055, -.4], [.08, .055, -.4]); tri([0, .17, -.14], [0, .055, -.4], [0, .09, -.14]);
  for (const k of [-.035, .035]) tri([k - .008, .09, 0], [k + .008, .09, 0], [k, 0, .02]);
  for (const k of [-1, 1]) { tri([k * .06, .14, .1], [k * .36, .15, .04], [k * .06, .14, -.12]); tri([k * .36, .15, .04], [k * .66, .14, -.16], [k * .06, .14, -.12]); }
  const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'aw', wing, 1); g.computeVertexNormals();
  const sit = perches.filter((p, i) => i % 3 === 0 && p.y > 3);
  const N = Math.min(sit.length, 46) + 14;
  crowAttr = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); crowAttr.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFly', crowAttr);
  const mat = new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: .6, side: THREE.DoubleSide, flatShading: true });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uT = U.uT;
    sh.vertexShader = 'uniform float uT;attribute float aw;attribute vec2 aFly;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
float open=aFly.x;transformed.x=clamp(position.x,-.09,.09)+(position.x-clamp(position.x,-.09,.09))*mix(.04,1.,open);transformed.z-=aw*(1.-open)*.25;transformed.y+=open*aw*sin(uT*13.+aFly.y)*.85;`);
  };
  crowMesh = new THREE.InstancedMesh(g, mat, N); crowMesh.frustumCulled = false; crowMesh.castShadow = false; G.scene.add(crowMesh);
  // a handful circle overhead all the time
  const centres = [[0, 130], [20, -180], [-90, 40], [110, -60]];
  for (let i = 0; i < N; i++) {
    const home = sit[i], c = centres[i % 4];
    crows.push({ home, state: home ? 0 : 2, p: home ? home.clone() : new THREE.Vector3(c[0], 24, c[1]), yaw: R() * TAU, t: R() * 100, cx: c[0], cz: c[1], r: R.range(7, 19), h: R.range(17, 34), sp: R.range(.35, .7) * (R() < .5 ? -1 : 1), ph: R() * 10 });
  }
}
function updateCrows(dt) {
  const pl = G.player.pos, reach = 11 + Math.min(G.player.noise || 0, 14);
  for (let i = 0; i < crows.length; i++) {
    const c = crows[i]; c.t += dt; let open = 1;
    if (c.state === 0) { // perched
      open = 0;
      const dd = Math.hypot(c.p.x - pl.x, c.p.z - pl.z);
      if (G.state === 'play' && dd < reach) { c.state = 1; c.cx = c.home.x; c.cz = c.home.z; c.t = 0; if (R() < .35) G.sfx('chitter', c.p, { pitch: .55 }); }
    } else {
      const a = c.t * c.sp + c.ph, tx = c.cx + Math.cos(a) * c.r, tz = c.cz + Math.sin(a) * c.r;
      let gx = tx, gy = c.h + Math.sin(c.t * .7 + c.ph), gz = tz, rate = 7;
      // return once the player has gone
      if (c.home && c.t > 14 && Math.hypot(c.home.x - pl.x, c.home.z - pl.z) > 32) { gx = c.home.x; gy = c.home.y; gz = c.home.z; if (c.p.distanceTo(c.home) < .5) { c.state = 0; c.p.copy(c.home); } }
      const dx = gx - c.p.x, dy = gy - c.p.y, dz = gz - c.p.z, len = Math.hypot(dx, dy, dz) || 1, step = Math.min(len, rate * dt) / len;
      c.p.x += dx * step; c.p.y += dy * step; c.p.z += dz * step; c.yaw = Math.atan2(dx, dz);
    }
    dummy.position.copy(c.p);
    if (!open) { const peck = Math.sin(c.t * 2.3 + c.ph) > .92 ? .45 : 0; dummy.rotation.set(peck, c.yaw + Math.floor(c.t * .4 + c.ph) % 3 * .5, 0, 'YXZ'); }
    else dummy.rotation.set(0, c.yaw, Math.sin(c.t + c.ph) * .3, 'YXZ');
    dummy.scale.setScalar(1.05); dummy.updateMatrix(); crowMesh.setMatrixAt(i, dummy.matrix);
    crowAttr.array[i * 2] = open; crowAttr.array[i * 2 + 1] = c.ph;
  }
  crowMesh.instanceMatrix.needsUpdate = true; crowAttr.needsUpdate = true;
}

// ---------- build ----------
export function buildProps() {
  const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  matte = new Batch(std({ roughness: .92 }), 300);
  metal = new Batch(std({ roughness: .48, metalness: .35 }), 300);
  glowB = new Batch(new THREE.MeshBasicMaterial({ vertexColors: true }), 1000);
  const tex = atlas();
  posters = new Batch(new THREE.MeshStandardMaterial({ map: tex, roughness: .85, polygonOffset: true, polygonOffsetFactor: -1 }), 1000);
  signMat = new THREE.MeshBasicMaterial({ map: tex }); signs = new Batch(signMat, 1000);
  ashU = { uH: { value: 600 }, uCam: { value: new THREE.Vector3() } };
  dummy = new THREE.Object3D();
  treeGeos = [11, 23, 37, 53].map(treeGeo);

  // keep the spots other modules use clear
  keep = [];
  for (const [list, r] of [[G.carSpots, 2.6], [G.fuseSpots, 3], [G.gasSpots, 1.5], [G.flareSpots, 1.5]]) for (const o of list) reserve(X(o), Z(o), r);
  reserve(G.player.pos.x, 203, 4);

  const bl = blocks();
  buildGate();
  checkpoint();
  gasStations(bl);
  for (const b of bl) {
    if (b.type.includes('plaza') || b.type.includes('square')) plaza(b);
    else if (b.type.includes('parking') || b.type === 'lot') parking(b);
    else if (b.type.includes('park')) park(b);
  }

  let lamps = G.lampSpots.filter((o, i) => !(o.empty = !o.lit && i % 14 === 5)).map(o => [X(o), Z(o), o.lit]);
  if (!lamps.length) for (let k = -4; k <= 4; k++) for (let a = -203; a <= 203; a += 58) { lamps.push([k * P + (a & 2 ? 8.7 : -8.7), a + 12]); lamps.push([a - 12, k * P + (a & 2 ? 8.7 : -8.7)]); }
  let n = 0;
  for (const [x, z, lit] of lamps) if (z > BRIDGE_Z + 2 && free(x - .15, x + .15, z - .15, z + .15)) { lamp(x, z, lit ?? n % 6 === 2); n++; reserve(x, z, .5); }
  if (open(-8.9, 186, .3)) lamp(-8.9, 186, true); // one lit lamp near the start

  powerLines();
  trafficLights();
  const stops = G.busStops.length ? G.busStops : [{ x: 9.6, z: 178 }, { x: -67.6, z: 30 }, { x: 106, z: -67.6 }, { x: -125.6, z: -140 }];
  for (const o of stops) busStop(o);
  fires();

  // trees along some sidewalks
  scatter(70, 9.3, 1, p => tree(p.x, p.z, R.range(.75, 1.05)));
  scatter(40, 8.7, .4, hydrant);
  scatter(22, 9.1, .7, mailbox);
  scatter(60, 9, .7, bin);
  scatter(24, 9.2, 1.4, newsBox);
  scatter(34, 10.8, 1.5, dumpster);
  scatter(26, 10.4, 1.3, () => bench());
  scatter(45, 9.8, 1.2, luggage);
  scatter(18, 9.4, 1, cables);
  scatter(12, 8.9, 1, burstPipe);
  // concrete barricades half across some roads
  for (const [x, z, ry] of [[-5, 118, .1], [-2.9, 118, -.15], [63, -20, 1.57], [-58 + 4.5, -120, .2], [174 - 4, 40, -.1], [-116 + 3, 110, .3], [20, -116 - 4.5, 1.4], [-180, 4.5, 1.7]]) if (open(x, z, 1)) { frame(x, z, 0); barrier(0, 0, ry); solid(0, 0, Math.abs(Math.cos(ry)) * 1.9 + .3, Math.abs(Math.sin(ry)) * 1.9 + .3, .9); reserve(x, z, 1.2); }
  // abandoned belongings near the start
  for (const [x, z] of [[-6.5, 188], [9.5, 165], [3, 128]]) { frame(x, z, R() * 6); luggage(); }

  matte.build(G.scene); metal.build(G.scene, { cast: false });
  glowB.build(G.scene, { cast: false, receive: false });
  posters.build(G.scene, { cast: false });
  signs.build(G.scene, { cast: false, receive: false });

  const wg = new THREE.BufferGeometry(); attr(wg, 'position', wires, 3);
  const lines = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x050606 })); G.scene.add(lines);
  buildPools(); buildGlows(); buildFlames(); buildSmoke(); buildAsh(); buildPaper(); buildCrows();
}

// ---------- update ----------
const col = new THREE.Color();
export function updateProps(dt) {
  if (!gate) return;
  const t = G.t, cam = G.camera;
  ashU.uCam.value.copy(cam.position);
  if (G.renderer) { G.renderer.getDrawingBufferSize(size); ashU.uH.value = size.y / (2 * Math.tan(cam.fov * Math.PI / 360)); }

  for (const f of flick) f.l.power = f.fire ? f.p * (.8 + .2 * Math.sin(t * 13 + f.ph) * Math.sin(t * 7.3 + f.ph)) : f.p * flk(t, f.ph);
  const sg = .75 + .25 * flk(t, 3) - (Math.sin(t * 2.1) > .96 ? .35 : 0); signMat.color.setRGB(sg, sg, sg);

  // gate
  const opening = !!G.gateOpen;
  if (opening && gateK === 0) G.sfx('gate', G.gateBox, { loud: 1 });
  gateK = opening ? Math.min(1, gateK + dt / 6) : 0;
  const grind = gateK > 0 && gateK < 1;
  gate.position.y = gateK * 5.7 + (grind ? Math.sin(t * 47) * .025 : 0);
  G.gateSolid.h = gateK >= 1 ? 0 : 6;
  if (grind) G.shake = Math.max(G.shake, .12 * clamp(1 - G.player.pos.distanceTo(G.gateBox) / 40));
  const filled = G.gateFilled || 0;
  for (let i = 0; i < 4; i++) slots.setColorAt(i, i < filled ? col.setRGB(.1, 2.2, .35) : col.setRGB(.16, .015, .008));
  const blink = Math.sin(t * (grind ? 14 : 3.2)) > 0 ? 1 : .12;
  if (opening && !grind) { slots.setColorAt(4, col.setRGB(.1, 1.8, .3)); warnLight.color = 0x30ff60; warnLight.power = 24; }
  else { slots.setColorAt(4, col.setRGB(2.4 * blink, .08 * blink, .02)); warnLight.color = 0xff2a14; warnLight.power = 30 * blink; }
  slots.instanceColor.needsUpdate = true;

  updatePaper(dt);
  updateCrows(dt);
}
const size = new THREE.Vector2();
// matches the shader flicker
const flk = (t, p) => G.calm ? .9 + .08 * Math.sin(t * .9 + p) : .35 + .65 * (((Math.sin(Math.floor(t * 11 + p) * 91.7) * 437.5) % 1 + 1) % 1 >= .18 ? 1 : 0);
