// Chapter 1, Call-Out: wake in the truck, walk round the closed road, squeeze past the queue, light the first box, drive away.
import { THREE, G, clamp, damp, angDiff, Batch, M, boxGeo, rng, solidsNear, los } from './core.js';
export const MON = ['line', 'horizon'];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), v = V(), w = V(), u = V(), PI = Math.PI;

// ---------------------------------------------------------------- shared small tools (chapter 2 uses them too)
export const sfx = (n, p = null, o = {}) => G.sfx(n, p, o);
const reindex = () => solidsNear(0, 0);                       // core.js only notices a changed NUMBER of colliders, so ask it at every step
// Something this chapter adds to the world. build(batch, solid) fills it; everything goes away again when the chapter ends or restarts.
export function prop(S, mat, build, o = {}) {
  const g = new THREE.Group(), B = new Batch(mat, 1e6), mine = []; build(B, (x0, x1, z0, z1, h, y0) => { const s = { x0, x1, z0, z1, h }; if (y0) s.y0 = y0; mine.push(s); G.solids.push(s); return s; }); B.build(g, { cast: o.cast ?? true }); G.scene.add(g); reindex();
  g.solids = mine; g.off = s => { const i = G.solids.indexOf(s); if (i >= 0) G.solids.splice(i, 1); reindex(); };
  S.onEnd(() => { G.scene.remove(g); g.traverse(m => m.geometry?.dispose()); for (const s of mine) { const i = G.solids.indexOf(s); if (i >= 0) G.solids.splice(i, 1); } reindex(); }); return g;
}
export const paint = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, ...o });
let dot; export const dotTex = () => { if (dot) return dot; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.15, 'rgba(255,255,255,.5)'); g.addColorStop(.45, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return dot = new THREE.CanvasTexture(c); };
export function glow(S, x, y, z, color, size) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.position.set(x, y, z); s.scale.setScalar(size); G.scene.add(s); S.onEnd(() => { G.scene.remove(s); s.material.dispose(); }); return s; }
export function lamp(S, x, y, z, color, power, dist, flicker = 0) { const l = { pos: V(x, y, z), color, power, dist, flicker, on: true }; G.lights.push(l); S.onEnd(() => { const i = G.lights.indexOf(l); if (i >= 0) G.lights.splice(i, 1); }); return l; }
// One of Teddy's road flares, burning on the ground.
export function roadFlare(S, x, z, y = G.ground(x, z)) {
  prop(S, paint({ emissive: 0x7a1408 }), B => B.add(new THREE.CylinderGeometry(.02, .02, .3, 7), M(x, y + .05, z, 1, 1, 1, 1.4, .6), 0xa01c10)); const g = glow(S, x + .1, y + .14, z + .1, new THREE.Color(3.2, .42, .15), 1.9), l = lamp(S, x, y + .8, z, 0xff2a12, 22, 30, .4); let n = 0;
  S.tick(dt => { g.scale.setScalar(1.6 + Math.random() * .6); if ((n -= dt) < 0) { n = 1.2; if (S.dist({ x, z }) < 22) sfx('flareburn', l.pos, { loud: .5 }); } }); return l;
}
export const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export const bend = (b, i, x = 0, y = 0, z = 0) => { const p = b.mem.pose || (b.mem.pose = {}), a = p[i] || (p[i] = [0, 0, 0]); a[0] = x; a[1] = y; a[2] = z; };
// concrete road blocks in a row from a to b, each a little off true
export function blocks(S, x, z0, z1, seed = 1) {
  const R = rng(seed), n = Math.round((z1 - z0) / 2.05), sh = new THREE.Shape([[-.3, 0], [.3, 0], [.27, .2], [.12, .42], [.09, .95], [-.09, .95], [-.12, .42], [-.27, .2]].map(p => new THREE.Vector2(...p))), geo = new THREE.ExtrudeGeometry(sh, { depth: 1.98, bevelEnabled: false }).translate(0, 0, -.99);
  return prop(S, paint({ roughness: .95 }), (B, solid) => { for (let i = 0; i < n; i++) { const z = z0 + (i + .5) * (z1 - z0) / n, c = .17 + R() * .05, off = (R() - .5) * .3; B.add(geo, M(x + off, G.ground(x, z), z, 1, 1, 1, 0, (R() - .5) * .14), new THREE.Color(c, c * .97, c * .9)); if (i % 2) B.add(boxGeo, M(x + off, G.ground(x, z) + .78, z, .21, .13, 1.1), 0x7a5a14); } solid(x - .4, x + .4, z0, z1, 1.4); });
}

// ---------------------------------------------------------------- people in lit windows
let paneTex; function panes() {
  if (paneTex) return paneTex; const c = document.createElement('canvas'), W = 192, H = 256; c.width = W * 4; c.height = H * 2; const x = c.getContext('2d'), R = rng(7);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { x.save(); x.beginPath(); x.rect(i * W, r * H, W, H); x.clip(); x.translate(i * W, r * H);
    const g = x.createRadialGradient(W * (.3 + .4 * (i & 1)), H * .2, 8, W / 2, H * .45, H * .8); g.addColorStop(0, '#ffdf9a'); g.addColorStop(.35, '#c98a3c'); g.addColorStop(1, '#4b2a10'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(60,30,10,.28)'; for (let k = 0; k < 12; k++) x.fillRect(k * 17, 0, 6, H); x.fillStyle = 'rgba(40,20,8,.6)'; x.fillRect(W * .62, H * .16, 44, 34);   // wallpaper and a picture
    const s = r ? 1.75 : 1, cx = W * (.5 + (r ? 0 : (i - 1.5) * .06)), hy = r ? 92 : 104, lean = (i - 1.5) * 3; x.filter = r ? 'blur(1.5px)' : 'blur(3px)'; x.fillStyle = '#0a0705';
    x.beginPath(); x.ellipse(cx + lean, hy, 15 * s, 20 * s, lean * .02, 0, 7); x.fill(); x.fillRect(cx - 6 * s + lean * .6, hy + 12 * s, 12 * s, 20 * s); x.beginPath(); x.moveTo(cx - 12 * s, hy + 26 * s); x.quadraticCurveTo(cx - 34 * s, hy + 30 * s, cx - 35 * s, hy + 62 * s); x.lineTo(cx - 30 * s, H + 10); x.lineTo(cx + 30 * s, H + 10); x.lineTo(cx + 35 * s, hy + 62 * s); x.quadraticCurveTo(cx + 34 * s, hy + 30 * s, cx + 12 * s, hy + 26 * s); x.fill(); if (i === 2) { x.beginPath(); x.ellipse(cx - 2, hy - 10 * s, 19 * s, 15 * s, 0, 0, 7); x.fill(); }
    if (r) { x.filter = 'blur(.7px)'; for (const q of [-1, 1]) { const X = cx + q * 62, Y = hy + 40; x.strokeStyle = '#120b07'; x.lineCap = 'round'; x.lineWidth = 20; x.beginPath(); x.moveTo(cx + q * 50, H); x.lineTo(X, Y + 16); x.stroke(); x.beginPath(); x.ellipse(X, Y, 13, 16, 0, 0, 7); x.fill(); x.lineWidth = 5.5; for (let f = 0; f < 5; f++) { const a = -PI / 2 + (f - 2) * .34 + q * .1; x.beginPath(); x.moveTo(X + Math.cos(a) * 11, Y + Math.sin(a) * 12); x.lineTo(X + Math.cos(a) * (f === 0 || f === 4 ? 28 : 35), Y + Math.sin(a) * 37); x.stroke(); } } x.fillStyle = 'rgba(214,190,160,.34)'; x.beginPath(); x.ellipse(cx + lean, hy + 4, 12, 20, 0, 0, 7); x.fill(); x.fillStyle = '#060403'; for (const q of [-1, 1]) { x.beginPath(); x.ellipse(cx + lean + q * 8, hy - 4, 4.5, 6, 0, 0, 7); x.fill(); } }   // at the glass: hands, and a forehead that touches it
    x.filter = 'none'; x.fillStyle = 'rgba(30,14,6,.75)'; x.fillRect(0, 0, 20 + R() * 16, H); x.fillRect(W - 20 - R() * 16, 0, 60, H); x.restore(); }
  paneTex = new THREE.CanvasTexture(c); paneTex.colorSpace = THREE.SRGBColorSpace; paneTex.anisotropy = 4; return paneTex;
}
// list: [x, y, z, nx, nz, figure 0..3, lit]. Stare at one too long and the next time you look, it has come to the glass.
function windows(S, list) {
  const P = [], U = [], C = [], I = [], W = .78, H = 1.04; const at = list.map(([x, y, z, nx, nz, fig, lit], i) => { const ox = nz, oz = -nx, px = x + nx * .1, pz = z + nz * .1; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push(px + ox * a * W, y + b * H, pz + oz * a * W); I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); for (let k = 0; k < 4; k++) { U.push(0, 0); C.push(1, 1, 1); } return { pos: V(px, y, pz), out: V(nx, 0, nz), fig, lit, near: false, stare: 0 }; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: panes(), vertexColors: true })); m.frustumCulled = false; G.scene.add(m); S.onEnd(() => { G.scene.remove(m); g.dispose(); });
  prop(S, paint({ roughness: .9 }), B => { for (const [x, y, z, nx, nz] of list) { const a = Math.atan2(nx, nz), ox = nz, oz = -nx, X = x + nx * .08, Z = z + nz * .08, c = 0x2c2822; for (const s of [-1, 1]) B.add(boxGeo, M(X + ox * s * (W + .06), y, Z + oz * s * (W + .06), .13, H * 2 + .25, .2, 0, a), c); B.add(boxGeo, M(X, y + H + .06, Z, W * 2 + .25, .13, .2, 0, a), c); B.add(boxGeo, M(X + nx * .05, y - H - .06, Z + nz * .05, W * 2 + .45, .13, .32, 0, a), c); B.add(boxGeo, M(X + nx * .04, y, Z + nz * .04, W * 2, .05, .05, 0, a), c); } });
  const draw = (q, i) => { const u = q.fig * .25, t = q.near ? 0 : .5, U = g.attributes.uv, c = g.attributes.color, k = q.lit ? 1.25 : .012; U.setXY(i * 4, u, t); U.setXY(i * 4 + 1, u + .25, t); U.setXY(i * 4 + 2, u + .25, t + .5); U.setXY(i * 4 + 3, u, t + .5); for (let j = 0; j < 4; j++) c.setXYZ(i * 4 + j, k, k, k); U.needsUpdate = c.needsUpdate = true; }; at.forEach(draw);
  const api = { at, set(i, o) { Object.assign(at[i], o); draw(at[i], i); } };
  S.tick(dt => { const e = G.camera.position; G.camera.getWorldDirection(w); for (let i = 0; i < at.length; i++) { const q = at[i]; if (!q.lit || q.near) continue; v.copy(q.pos).sub(e); const d = v.length(), k = v.dot(w) / d; if (d < 46 && k > .985 && los(e, u.copy(q.pos).addScaledVector(q.out, .6))) { q.stare += dt; if (q.stare > 2.2 && !q.said) { q.said = true; S.rule('tenants'); sfx('whisper', q.pos, { loud: .6 }); } } else if (q.said && k < .7) { api.set(i, { near: true }); sfx('hands_slap', q.pos, { loud: .35 }); } } });
  return api;
}

// ---------------------------------------------------------------- a dead bus, an ice chest, the corner around the first box
const BOX = { x: 24.4, z: 185.02 }, CAR = { x: 50, z: 177.2 };
function busStreet(S) {
  blocks(S, 12.2, 162.6, 185.5, 3); blocks(S, 40.3, 162.6, 179.3, 5);
  for (const [x, z] of [[12.2, 170], [12.2, 180.5], [40.3, 169], [40.3, 175.5]]) { const l = glow(S, x, 1.08, z, new THREE.Color(2.2, 1, .12), .9), a = lamp(S, x, 1.5, z, 0xff9a20, 5, 11), o = Math.random(); S.tick(() => { const k = (G.t * .9 + o) % 1 < .18 ? 1 : .03; l.scale.setScalar(.25 + .7 * k); a.power = 3 * k; }); }
  prop(S, paint({ roughness: .5, metalness: .15 }), (B, solid) => { const x = 34.4, z = 180.55, L = 11.4, b = (X, Y, Z, sx, sy, sz, c, rz = 0) => B.add(boxGeo, M(x + X, Y, z + Z, sx, sy, sz, 0, 0, rz), c);
    b(0, .95, 0, L, 1.1, 2.44, 0x5d5a4e); b(0, .62, 0, L + .04, .16, 2.5, 0x5a1f18); b(0, 2.86, 0, L - .1, .34, 2.36, 0x67645a); b(0, 3.06, 0, L - 1, .08, 1.9, 0x4a4842); b(0, 2.08, 0, L - .12, 1.26, 2.3, 0x0b0d0e);
    for (let i = 0; i <= 8; i++) b(-L / 2 + .1 + i * (L - .2) / 8, 2.05, 0, .11, 1.3, 2.43, 0x565349); for (const s of [-1, 1]) { b(-L / 2 + .9, 1.5, s * 1.225, .05, 2.2, .03, 0x15171a); b(-L / 2 + .9, 1.5, s * 1.222, 1.02, 2.3, .02, 0x24272a); }
    for (const X of [-3.9, 3.3]) for (const s of [-1, 1]) { B.add(new THREE.CylinderGeometry(.48, .48, .28, 16), M(x + X, .46, z + s * 1.1, 1, 1, 1, PI / 2), 0x101010); B.add(new THREE.CylinderGeometry(.24, .24, .3, 10), M(x + X, .46, z + s * 1.1, 1, 1, 1, PI / 2), 0x3a3a38); } for (const s of [-1, 1]) b(-L / 2 - .02, .9, s * .9, .05, .2, .3, 0x8b8878); solid(x - L / 2, x + L / 2, z - 1.25, z + 1.25, 3.1); });
  const ice = { x: 27.9, z: 185.08 }; prop(S, paint({ roughness: .45 }), (B, solid) => { const b = (X, Y, Z, sx, sy, sz, c) => B.add(boxGeo, M(ice.x + X, .15 + Y, ice.z + Z, sx, sy, sz), c); b(0, .95, .3, 1.5, 1.9, .06, 0x59605f); b(-.75, .95, 0, .06, 1.9, .66, 0x59605f); b(.75, .95, 0, .06, 1.9, .66, 0x59605f); b(0, 1.9, 0, 1.56, .08, .7, 0x4c5252); b(0, .05, 0, 1.5, .1, .66, 0x50585a); b(0, .7, .05, 1.44, .03, .5, 0x7a8284); b(0, 1.3, .05, 1.44, .03, .5, 0x7a8284); b(.38, .95, -.33, .72, 1.84, .05, 0x4f5758); for (let i = 0; i < 7; i++) b(-.6 + (i % 4) * .33, .78 + (i > 3 ? .6 : 0), .05, .26, .15 + (i % 3) * .04, .3, 0xc4d0d4); solid(ice.x - .78, ice.x + .78, ice.z - .36, 185.6, 2); });
  const door = prop(S, paint({ roughness: .45 }), B => { B.add(boxGeo, M(.36, 0, 0, .72, 1.84, .05), 0x626a6b); B.add(boxGeo, M(.66, .1, -.05, .04, .4, .05), 0x2a2c2e); B.add(boxGeo, M(.34, .35, -.03, .5, .34, .01), 0x24495e); }); door.position.set(ice.x - .75, 1.1, ice.z - .33); door.rotation.y = 1.5; const li = lamp(S, ice.x - .3, 1.2, ice.z - .7, 0xbfe4ff, 2.4, 6, .3), cold = glow(S, ice.x - .35, 1.1, ice.z - .1, new THREE.Color(.5, .8, 1), 1.5);
  return { ice, door, li, cold };
}

// ---------------------------------------------------------------- the queue: six people who think as one
// mode 'wait' backs to you | 'turned' facing you with a gap | 'road' standing in front of the car
class Queue {
  constructor(S) { this.S = S; this.mode = 'wait'; this.anger = 0; this.stage = 0; this.gap = 0; this.bump = 0; this.b = []; this.home = [];
    for (let i = 0; i < 6; i++) { this.b.push(S.actor('line', { index: i, look: false, brain: (q, dt) => this.think(q, i, dt) })); this.home.push({ x: 0, z: 0, yaw: 0 }); }
    S.tick(dt => this.tick(dt)); }
  // stand in a row centred on c, looking along yaw; gap metres stay free between the third and the fourth
  row(c, yaw, { step = .66, gap = .95, snap = true } = {}) { this.c = { x: c.x, z: c.z }; this.yaw = yaw; this.gap = gap; const ax = Math.cos(yaw), az = -Math.sin(yaw); this.b.forEach((b, i) => { const s = (i - 2.5) * step + (i < 3 ? -1 : 1) * (gap - step) / 2, j = Math.sin(i * 57.3) * .07; const h = this.home[i]; h.x = c.x + ax * s + Math.sin(yaw) * j; h.z = c.z + az * s + Math.cos(yaw) * j; h.yaw = yaw; if (snap) { b.place(h.x, G.ground(h.x, h.z), h.z); b.yaw = yaw + Math.sin(i * 33.1) * .07; b.target.copy(G.camera.position); } }); }
  file(x, z) { this.b.forEach((b, i) => { const h = this.home[i]; h.x = x + i * .8 + Math.sin(i * 91.7) * .07; h.z = z + Math.sin(i * 41.3) * .09; h.yaw = -PI / 2 + Math.sin(i * 33.1) * .12; b.place(h.x, G.ground(h.x, h.z), h.z); b.yaw = h.yaw; b.toWorld(0, 1.5, 6, b.target); }); }
  think(b, i, dt) { const h = this.home[i], face = this.mode !== 'wait' || this.stage > 1, e = G.camera.position;
    if (this.mode !== 'wait' || this.stage > 0) b.target.lerp(e, 1 - Math.exp(-(this.stage > 0 ? 9 : 3) * dt)); else { v.set(Math.sin(b.yaw) * 6 + b.pos.x, b.pos.y + 1.5, Math.cos(b.yaw) * 6 + b.pos.z); b.target.lerp(v, 1 - Math.exp(-2 * dt)); }
    const dx = h.x - b.pos.x, dz = h.z - b.pos.z, d = Math.hypot(dx, dz), go = Math.min(d, (this.pace || .7) * dt); if (d > .01) { b.pos.x += dx / d * go; b.pos.z += dz / d * go; b.vel.set(dx / d, 0, dz / d).multiplyScalar(go / (dt || 1)); }
    b.pos.y = damp(b.pos.y, G.ground(b.pos.x, b.pos.z), 12, dt); const want = face ? yawTo(b.pos, G.player.pos) : h.yaw; b.yaw += clamp(angDiff(b.yaw, want), -1, 1) * (1 - Math.exp(-(face ? 2.2 : 3) * dt)); }
  tick(dt) { const S = this.S, p = G.player, e = G.camera.position; if (G.state !== 'play') return; let lit = false, near = 9; G.camera.getWorldDirection(w);
    for (const b of this.b) { const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, d = Math.hypot(dx, dz); near = Math.min(near, d); if (!p.car && d < .6 && d > .01) { p.pos.x += dx / d * (.6 - d); p.pos.z += dz / d * (.6 - d); if ((this.bump -= dt) < 0) { this.bump = 1.1; if (this.mode === 'wait') this.anger += .35; sfx('paper', b.pos, { loud: .5 }); } }
      if (p.light && d < 11 && b.ready) { b.headPos(v); v.y -= .3; v.sub(e).normalize(); if (v.dot(w) > .94) lit = true; } }
    this.near = near; if (this.mode !== 'wait') { // never stand in the space they have made for you
      if (!p.car && this.gap > .7 && this.gap < 1.5 && Math.hypot(p.pos.x - this.c.x, p.pos.z - this.c.z) < .5) { this.inGap = (this.inGap || 0) + dt; if (this.inGap > .5 && !this.warn) { this.warn = true; S.quiet(true, .3); sfx('breath', this.b[2].pos, { loud: 1 }); } if (this.inGap > 1.7) this.take(); } else { this.inGap = 0; if (this.warn) { this.warn = false; S.quiet(false, 2); } }
      if (lit) { this.anger += dt; if (this.anger > 1.6 && !this.shuf) { this.shuf = true; S.rule('line'); sfx('feet_many', this.b[2].pos, { loud: .8 }); this.creep = .5; } if (this.anger > 4.2) this.take(); } else this.anger = Math.max(0, this.anger - dt * .3);
      if (this.creep > 0 && this.mode === 'turned') { this.creep -= dt; const a = yawTo(this.c, p.pos); for (const h of this.home) { h.x += Math.sin(a) * dt * .9; h.z += Math.cos(a) * dt * .9; } this.c.x += Math.sin(a) * dt * .9; this.c.z += Math.cos(a) * dt * .9; } return; }
    if (near > 12) return; if (lit) this.anger += dt; else if (p.sprint && near < 6) this.anger += dt * .7; else this.anger = Math.max(this.stage === 1 && this.anger > .4 ? .4 : 0, this.anger - dt * .22);
    if (this.stage === 0 && this.anger > 1) { this.stage = 1; sfx('bones', this.b[3].pos, { loud: .9 }); S.quiet(true, .25); S.rule('line'); G.staticFx = Math.max(G.staticFx, .25); }          // every head comes round at once
    else if (this.stage === 1 && this.anger > 2.1) { this.stage = 2; S.scare('low', { shake: .25 }); sfx('feet_many', this.b[2].pos, { loud: 1 }); }                                                   // then the rest of them
    else if (this.stage === 1 && this.anger <= .4) { this.calm = (this.calm || 0) + dt; if (this.calm > 2.5) { this.stage = 0; this.calm = 0; this.anger = 0; S.quiet(false, 3); } } else if (this.stage === 2 && this.anger > 3.1) this.take(); else if (this.stage === 2 && !lit && this.anger < 1.3) { this.stage = 1; } if (this.anger > .4) this.calm = 0; }
  // the light goes, and when it comes back you are in the queue
  take() { if (this.taken) return; this.taken = true; const p = G.player.pos, yaw = G.player.yaw; sfx('lamps_out', null, { loud: .8 }); this.b.forEach((b, i) => { const a = yaw + PI + (i - 2.5) * .62, x = p.x + Math.sin(a) * (1.05 + .12 * (i % 2)), z = p.z + Math.cos(a) * (1.05 + .12 * (i % 2)); b.place(x, G.ground(x, z), z); b.yaw = yawTo(b.pos, p); b.target.copy(G.camera.position); this.home[i].x = x; this.home[i].z = z; }); this.S.wait(.05).then(() => this.S.kill(this.b[2], 3)); }
}

// ---------------------------------------------------------------- the chapter
export default async function (S, cp) {
  const p = G.player, mark = (x, z) => ({ x, z }); G.storyCars?.(false, { cans: false }); G.lampsReset?.(); S.preload(...MON); const set = busStreet(S); S.night(.16);
  const F = [[9.3, 176.4], [9.4, 122.6], [49, 122.6], [49.2, 166.2]]; for (const f of F) roadFlare(S, ...f); G.boxAt(0, BOX.x, BOX.z, PI);
  const win = windows(S, [[-11.5, 5.4, 158, 1, 0, 0, 1], [-11.5, 9, 152.4, 1, 0, 1, 1], [-11.5, 5.4, 146.6, 1, 0, 3, 1], [11.5, 5.6, 150, -1, 0, 2, 1], [11.5, 9.2, 155.6, -1, 0, 0, 1], [11.5, 9.2, 144.4, -1, 0, 1, 1], [-11.5, 12.6, 141, 1, 0, 2, 1], [28, 1.95, 127.5, 0, -1, 1, 0], [69.5, 5.4, 150, -1, 0, 3, 1], [46.5, 8.8, 142, 1, 0, 0, 1]]);
  const q = new Queue(S); q.file(36.7, 183.7); S.tension(0);

  if (!cp) {
    // the truck, dusk. Nothing but rain and a radio that should be dead.
    G.showStory?.('truck', true); p.light = false; const seat = { pos: V(-4, .2, 206), yaw: 0, eye: V(-4.42, 1.86, 204.2) }; p.hidden = seat; p.yaw = .0; p.pitch = -.05; const cab = dash(S); let out = false; S.freeze(true);
    S.goal('Wake up.'); await S.wait(1.2); sfx('static', null, { loud: .35 }); await S.wait(1.1); S.black(false, 2.6); S.freeze(false); S.until(() => !p.hidden).then(() => { S.put(-1.9, 204.6, .1); cab.visible = false; out = true; S.goal('Turn on your flashlight. Go to the red flare.', mark(...F[0]), 'Red flare'); });
    (async () => { await S.talk('r1_hello', 'w1_where'); if (!out) S.goal('Get out of the truck.'); await S.talk('r1_waiting', 'w1_teddy', 'r1_teddy'); })();
    await S.until(() => out && (S.dist(mark(...F[0])) < 9 || p.pos.z < 170));
    S.checkpoint('road'); cp = 'road-on';
  }
  if (cp === 'road' || cp === 'road-on') {
    G.showStory?.('truck', true); if (cp === 'road') { S.put(-1, 190, 0); S.black(false, .8); }
    S.goal('The road is closed here. Follow the flares around the block.', mark(...F[1]), 'Red flare');
    const giant = crossing(S); let said = false; S.trigger({ x0: -12, x1: 12, z0: 100, z1: 166 }, async () => { said = true; S.lookAt({ x: -11.4, y: 7, z: 150 }, .9); await S.talk('w1_windows', 'r1_windows'); });
    await S.enter({ x0: -14, x1: 14, z0: 90, z1: 143 }); await S.until(() => said); giant.go(); await S.until(() => S.dist(mark(...F[1])) < 7 || p.pos.x > 14);
    // along the back of the block: one window comes on beside you, with somebody already at it
    S.goal('Follow the flares around the block.', mark(...F[2]), 'Red flare'); S.trigger({ x0: 22.5, x1: 31, z0: 104, z1: 128 }, () => { win.set(7, { lit: 1, near: true }); sfx('lamp_on', win.at[7].pos, { loud: .9 }); lamp(S, 28, 1.9, 125.4, 0xffb45a, 14, 13); }); await S.until(() => S.dist(mark(...F[2])) < 8 || p.pos.z > 129 && p.pos.x > 44);
    S.goal('Follow the flares around the block.', mark(...F[3]), 'Red flare'); S.trigger({ x0: 44, x1: 72, z0: 136, z1: 150 }, () => { sfx('feet_many', V(58, 1, 120), { loud: .5 }); }); await S.until(() => S.dist(mark(...F[3])) < 9 || p.pos.z > 166); cp = 'queue';
  }
  const car = G.placeCar?.(CAR.x, CAR.z, -PI / 2, { fuel: 0, cond: .95, start: 2, noBreak: true }); G.placeCan?.(44.6, 184.2);
  if (cp === 'queue') {
    if (S.checkpointId === 'queue') { S.put(52, 168, 2.6); S.black(false, .8); } S.checkpoint('queue'); S.night(.3); S.goal('Get to the fuse box behind the bus stop.', mark(BOX.x, BOX.z), 'Fuse box');
    await S.enter({ x0: 30, x1: 44.5, z0: 181.6, z1: 186 }); S.quiet(true, 2.5); S.tension(.25); S.goal('Flashlight off. Squeeze past without touching them.', mark(BOX.x, BOX.z), 'Fuse box'); S.say('r1_queue'); S.until(() => q.near < 1.25).then(() => S.say('w1_sorry'));
    await S.until(() => p.pos.x < 29.6);
    // false relief: it is only a door
    S.tension(.1); await S.wait(.3); S.scare('metal', { shake: .5, stat: .1 }); sfx('freezer', V(set.ice.x, 1.2, set.ice.z), { loud: 1 }); let sw = 1, a = 1.5; S.tick(dt => { sw = Math.max(0, sw - dt * .11); a = 1.5 - .85 * sw * (.5 + .5 * Math.sin(G.t * 7)) * (sw > .02 ? 1 : 0); set.door.rotation.y = a; }); await S.wait(.25); S.lookAt({ x: set.ice.x - .3, y: 1.1, z: set.ice.z }, .5, .4); await S.wait(1.6); sfx('phew'); S.quiet(false, 2.5); S.goal('Fit the fuse.', mark(BOX.x, BOX.z), 'Fuse box');
    await S.box(0, BOX.x, BOX.z, PI); cp = 'lit'; S.quiet(true, 1.2); sfx('lamp_on', V(42, 6, 183), { loud: 1 }); S.lamps(true, 26, 178, 75); S.night(.42);
    // they are standing behind you now
    const c = { x: clamp(p.pos.x, 22, 25.3), z: p.pos.z - 1.5 }; q.mode = 'turned'; q.stage = 0; q.anger = 0; q.row(c, 0, { gap: .82 }); S.goal('');  S.markers = null; G.markers = []; S.say('r1_one');
    const see = () => S.seeing(V(c.x, 1.6, c.z), .72); if (!await S.until(see, 6.5)) { sfx('feet_many', V(c.x, .5, c.z), { loud: .35 }); if (!await S.until(see, 4)) { S.lookAt({ x: c.x, y: 1.62, z: c.z }, .9); await S.until(see, 2); } }
    S.scare('silent', { stat: .12 }); await S.wait(1.5); sfx('feet_many', V(c.x, .4, c.z), { loud: .7 }); q.pace = .3; q.row(q.c, 0, { gap: 1.02, snap: false }); await S.wait(1.6); await S.talk('w1_gap', 'r1_gap');
  }
  // ---- gas, and away
  if (cp === 'lit') {
    const again = S.checkpointId === 'lit'; if (again) { S.lamps(true, 26, 178, 75); S.night(.42); const bx = G.boxAt(0, BOX.x, BOX.z, PI); G.boxLit(0); bx.light.power = 20; p.fuses = 1; q.mode = 'turned'; q.row({ x: 24.2, z: 182.1 }, 0, { gap: 1.02 }); S.put(27.2, 183, -PI / 2); S.black(false, .8); } S.checkpoint('lit'); S.quiet(false, 5);
    S.goal('Walk away. Do not stand in the gap.', mark(CAR.x, CAR.z), 'Car'); S.say('r1_car'); await S.until(() => p.pos.x > 36 || p.gas > 0); S.goal('Take the gas can.', mark(44.6, 184.2), 'Gas'); await S.until(() => p.gas > 0 || car && car.fuel > .05); S.goal('Pour the gas into the car.', mark(CAR.x, CAR.z), 'Car');
    // they come along too, a few steps at a time, whenever the orange light is off and you are not looking
    q.mode = 'road'; q.gap = 1.1; let d = 21, wasOn = true, hold = false; const spot = () => ({ x: CAR.x + 2.2 + d, z: 175.6 }); q.row(spot(), -PI / 2, { step: .8, gap: 1.1 });
    S.tick(() => { if (hold) return; const on = (G.t * 1.15 + (car?.id || 0) * .37) % 1 < .48, c = spot(); if (!on && wasOn && d > 8 && !S.seeing(V(c.x, 1.5, c.z), .55) && S.dist(c) > 6 && p.pos.x > 41) { d -= 2.6; q.row(spot(), -PI / 2, { step: .8, gap: 1.1 }); sfx('feet_many', V(c.x, .3, c.z), { loud: .3 }); } wasOn = on; });
    await S.until(() => car && car.fuel > .05); S.goal('Get in and drive.', mark(CAR.x, CAR.z), 'Car'); await S.until(() => p.car); hold = true; d = Math.min(d, 9.5); q.row(spot(), -PI / 2, { step: .8, gap: 1.1 }); S.tension(.45); S.quiet(true, .6); S.goal('Start the car.');
    await S.until(() => car.engine); p.light = true; S.quiet(false, 1); await S.wait(.5); sfx('feet_many', V(spot().x, .3, 175), { loud: .8 }); q.pace = 1.1; q.row({ x: spot().x, z: car.pos.z }, -PI / 2, { step: .78, gap: 4.4, snap: false }); S.goal('They made room. Drive through.', mark(88, 174), 'Drive');   // good manners
    await S.until(() => car.pos.x > spot().x + 2 || !p.car && p.pos.x > 74); S.tension(.1); await S.until(() => car.pos.x > spot().x + 26 || Math.abs(car.pos.z - 174) > 26 || p.pos.x > 90); await S.wait(.4);
  }
}
// The inside of the windscreen, just enough of it to sit behind.
function dash(S) { return prop(S, paint({ roughness: .9 }), B => { const X = -4.42, b = (x, y, z, sx, sy, sz, c, rx = 0, rz = 0) => B.add(boxGeo, M(X + x, 1.86 + y, 204.2 + z, sx, sy, sz, rx, 0, rz), c); b(.35, -.43, -.52, 2.2, .1, .4, 0x141414, .1); b(.35, .44, -.34, 2.2, .14, .3, 0x1a1a18, .2); b(-.66, .05, -.5, .09, 1.1, .1, 0x1a1a18, -.35); b(1.35, .05, -.5, .09, 1.1, .1, 0x1a1a18, -.35); b(.42, .33, -.4, .24, .08, .03, 0x0c0c0c); B.add(new THREE.TorusGeometry(.19, .016, 6, 22), M(X, 1.44, 203.9, 1, 1, 1, -1.1), 0x0b0b0b); for (const q of [-.6, .5]) b(.25 + q * .5, -.38, -.72, .8, .012, .02, 0x080808, 0, q * .1); }); }
// The Horizon Walker crosses the far end of the street. Once, in the middle of a stride, it stops and looks in.
function crossing(S) {
  let b = null; return { async go() { if (b) return; await S.preload('horizon'); b = S.actor('horizon', { x: -92, y: -2, z: 0, yaw: PI / 2, look: false, scale: .64 }); let hold = 0, done = false; b.onStep = f => { if (Math.abs(b.pos.x) < 110) { sfx('stepgiant', f, { loud: 1, dist: 900 }); G.shake = Math.max(G.shake, .22); } };
    b.brain = (q, dt) => { if (!done && q.pos.x > -41) { if (!hold) { S.quiet(true, .5); } hold += dt; q.vel.set(0, 0, 0); q.timeScale = .12; q.target.copy(G.camera.position); if (hold > 5) { done = true; S.quiet(false, 3); } return; } q.timeScale = 1; q.vel.set(13, 0, 0); q.pos.x += 13 * dt; q.target.set(q.pos.x + 300, 100, q.pos.z); if (q.pos.x > 190) S.gone(q); };
    sfx('stepgiant', V(-60, 0, 0), { loud: 1, dist: 900 }); G.shake = Math.max(G.shake, .25); S.lookAt({ x: 0, y: 26, z: 0 }, 1.3); } };
}
