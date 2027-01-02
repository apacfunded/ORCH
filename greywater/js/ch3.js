// Chapter 3, Quiet Hour: the stopped clock, the burst lot, the head count, the passenger, fuse three.
import { THREE, G, Batch, M, boxGeo, clamp, damp, smooth, angDiff, solidsNear } from './core.js';
export const MON = ['warden', 'smiler', 'scuttle'];
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI, v = V(), w = V(), R = Math.random;
const HOLE = { x: 150, z: 151 }, CAR = { x: 146.5, z: 130.8, yaw: PI }, BOX = { x: 164.2, z: 139 }, HUT = { x: 131, z: 158 }, CLOCK = { x: 124, z: 122 }, JKT = { x: 151.3, z: 149 }, IN = { x: 133, z: 158 };
const hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const show = (...n) => n.forEach(k => G.showStory?.(k, true));

// ---------------------------------------------------------------- shared with chapter 4
// Add something to the scene for this chapter only.
export function put(S, o) { if (!o.parent) G.scene.add(o); S.onEnd(() => o.removeFromParent()); return o; }
export function light(S, x, y, z, color, power, dist, o = {}) { const l = { pos: V(x, y, z), color, power, dist, on: true, ...o }; G.lights.push(l); S.onEnd(() => { const i = G.lights.indexOf(l); if (i >= 0) G.lights.splice(i, 1); }); return l; }
export function note(S, id, x, y, z, yaw, o = {}) {
  const n = G.makeNote({ x, y, z, yaw, id, ...o }), m = n.mesh; S.onEnd(() => n.remove());
  const spot = V(x + Math.sin(yaw) * .5, y, z + Math.cos(yaw) * .5), again = () => S.use(spot, 'Read', { r: 2.1, priority: 2 }).then(async () => { await S.note(id); again(); return 0; });
  return { m, spot, read: S.use(spot, 'Read', { r: 2.1, priority: 2 }).then(async () => { await S.note(id); S.wait(.5).then(again); }) };
}
// A scuttle that runs where it is told. Every frame aim(q) returns {x,z,y?,speed,up?} or null to hold still. Stop-motion bursts are part of the design.
export function crawler(S, x, z, o = {}) {
  const q = S.actor('scuttle', { x, z, y: o.y, scale: o.scale || .95 + R() * .35, index: o.i || 0 }); if (!q) return null; q.n = R() * 9; q.lane = o.lane ?? (R() - .5) * 2; q.off = 0; q.hunting = true;
  q.brain = (b, dt) => {
    b.age = (b.age || 0) + dt; const t = o.aim(b, dt); if ((b.n -= dt) < 0) { b.n = .25 + R() * .8; b.off = R() < .3 ? (R() < .5 ? -1.3 : 1.3) : 0; if (R() < .3 && (b.dist ?? 99) < 22) S.sfx('chitter', b.pos, { pitch: 1.1 + R() * .5, loud: .45, dist: 26 }); }
    if (!t) { b.vel.set(0, 0, 0); return; } v.set(t.x - b.pos.x, 0, t.z - b.pos.z); const l = v.length(); if (l > .08) { v.multiplyScalar(1 / l); const s = Math.min(t.speed, l / dt); b.vel.copy(v).multiplyScalar(s); b.pos.addScaledVector(v, s * dt); if (!t.noface) b.yaw += angDiff(b.yaw, Math.atan2(v.x, v.z) + b.off) * (1 - Math.exp(-12 * dt)); } else b.vel.set(0, 0, 0);
    b.pos.y = t.y !== undefined ? damp(b.pos.y, t.y, 10, dt) : damp(b.pos.y, G.ground(b.pos.x, b.pos.z), 14, dt);
  };
  return q;
}
export const flash = on => { if (G.player.light !== on) { G.player.light = on; G.sfx('click', null, { loud: .4 }); } };

// ---------------------------------------------------------------- the lot: fence on two sides, skips to hide behind
function buildLot(S) {
  const old = G.solids.length, mine = [], solid = (x0, x1, z0, z1, h) => mine.push({ x0, x1, z0, z1, h, lot: true });
  const B = new Batch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .25 }), Infinity), g = new THREE.Group(), cyl = new THREE.CylinderGeometry(1, 1, 1, 6), pole = (x, z, h = 2.5) => B.add(cyl, M(x, h / 2, z, .035, h, .035), 0x50555a);
  const c = document.createElement('canvas'); c.width = c.height = 64; const q = c.getContext('2d'); q.strokeStyle = '#8d9290'; q.lineWidth = 4; for (let i = -64; i <= 128; i += 32) { q.beginPath(); q.moveTo(i, 0); q.lineTo(i + 64, 64); q.moveTo(i + 64, 0); q.lineTo(i, 64); q.stroke(); }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4; const pos = [], uv = [], nor = [], panel = (ax, az, bx, bz, lean = 0) => { const l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l, nz = -(bx - ax) / l, k = l / .22, h = 2.4 / .22, tx = nx * lean, tz = nz * lean, p = [[ax, .05, az, 0, 0], [bx, .05, bz, k, 0], [bx + tx, 2.4, bz + tz, k, h], [ax, .05, az, 0, 0], [bx + tx, 2.4, bz + tz, k, h], [ax + tx, 2.4, az + tz, 0, h]]; for (const a of p) { pos.push(a[0], a[1], a[2]); uv.push(a[3], a[4]); nor.push(nx, 0, nz); } };
  for (let z = 133; z < 163; z += 3) { pole(158.2, z); panel(158.2, z, 158.2, z + 3, R() < .25 ? .25 : 0); } for (let x = 158.2; x > 128; x -= 3) { pole(x, 163.4); panel(x, 163.4, x - 3, 163.4, R() < .2 ? -.25 : 0); } pole(158.2, 133.05, 3.1); pole(158.2, 127.6, 3.1);
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); f.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.add(new THREE.Mesh(f, new THREE.MeshStandardMaterial({ map: tex, alphaTest: .35, side: THREE.DoubleSide, roughness: .6, metalness: .4, color: 0x8a8f90 })));
  solid(158.1, 158.3, 133, 163.4, 2.5); solid(127.5, 158.3, 163.3, 163.5, 2.5);
  const skip = (x, z, along, col) => { const a = along ? [1.9, 3.4] : [3.4, 1.9], b = (dx, y, dz, sx, sy, sz, c) => B.add(boxGeo, M(x + dx, y, z + dz, sx, sy, sz), c); b(0, .7, 0, a[0], 1.1, a[1], col); b(0, 1.27, 0, a[0] + .14, .08, a[1] + .14, 0x2c302e); b(-.1, 1.36, .05, a[0] * .96, .09, a[1] * .9, 0x171a19); for (const s of [-1, 1]) for (const k of [-1, 0, 1]) along ? b(s * (a[0] / 2 + .03), .7, k * 1.3, .07, 1, .09, col) : b(k * 1.3, .7, s * (a[1] / 2 + .03), .09, 1, .07, col); solid(x - a[0] / 2, x + a[0] / 2, z - a[1] / 2, z + a[1] / 2, 1.42); };
  skip(133.6, 149.5, true, 0x34443c); skip(139.3, 144.2, false, 0x4a3328);
  B.build(g); put(S, g); G.solids.push(...mine); S.onEnd(() => { for (const s of mine) { const i = G.solids.indexOf(s); if (i >= 0) G.solids.splice(i, 1); } solidsNear(0, 0); });
  let n = 0; for (const s of G.solids) if (s.x1 > 127 && s.x0 < 163 && s.z1 > 127 && s.z0 < 163) n++; return old && n;
}
// Crouched against a car or a skip: the light goes over you.
function covered() { const p = G.player; if (!p.crouch) return false; for (const s of solidsNear(p.pos.x, p.pos.z)) { if (s.h < .9 || s.h > 2.3 || s.x1 - s.x0 < 1.2 || s.z1 - s.z0 < 1.2) continue; const dx = p.pos.x - clamp(p.pos.x, s.x0, s.x1), dz = p.pos.z - clamp(p.pos.z, s.z0, s.z1); if (dx * dx + dz * dz < 1.69) return true; } return false; }

// ---------------------------------------------------------------- the Wardens
let discGeo, discMat;
// One Warden whose light goes exactly where the chapter wants it. W.want = ground point, W.sp = how fast the light can move (m/s).
function warden(S, i, x, z, from = null) {
  discGeo ||= new THREE.CircleGeometry(1, 40).rotateX(-PI / 2); discMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 q;void main(){float r=length(q);float e=smoothstep(1.,.93,r);gl_FragColor=vec4(vec3(1.,.82,.55)*e*(.1+.3*smoothstep(.8,.96,r)),1.);}' });
  const b = S.actor('warden', { x: from ? from.x : x, z: from ? from.z : z, index: i, yaw: Math.atan2(145 - x, 145 - z), look: false }), W = { b, want: V(145, 0, 145), at: V(145, 0, 145), sp: 9, on: true, r: 5, hit: 0 }; if (!b) return null; b.target.set(145, 1, 145);
  const disc = put(S, new THREE.Mesh(discGeo, discMat)); disc.renderOrder = 4;
  b.brain = (q, dt) => {
    const H = q.bp[q.tpl.HD], m = q.mem; v.copy(W.want).sub(W.at); const l = v.length(), s = Math.min(l, W.sp * dt); if (l > .001) W.at.addScaledVector(v, s / l);
    m.hn = 1e9; if (q.ready) { const dx = W.at.x - H.x, dz = W.at.z - H.z, d = Math.hypot(dx, dz); m.hy = clamp(angDiff(q.yaw, Math.atan2(dx, dz)), -2.6, 2.6); m.hx = Math.atan2(H.y, d); W.r = clamp(Math.hypot(d, H.y) * .125, 2, 6.5) * .9; } if (!q.path) { const a = angDiff(q.yaw, Math.atan2(W.at.x - q.pos.x, W.at.z - q.pos.z)); if (Math.abs(a) > .7) q.yaw += a * (1 - Math.exp(-.8 * dt)); }
    if (q.beam && !W.on) { q.beam.mesh.visible = false; q.beam.light.on = false; } disc.visible = W.on && q.ready; disc.position.set(W.at.x, .05 + G.ground(W.at.x, W.at.z), W.at.z); disc.scale.setScalar(W.r);
  };
  if (from) { W.arrived = S.walk(b, [{ x, z }], 3.4, { turn: 1.2 }); } W.home = { x, z }; return W;
}
// Sweep between points, resting at each end: always the same, so it can be learnt.
const sweep = (W, pts, leg, rest, phase = 0) => { W.t = phase; W.pat = { pts, leg, rest }; };
function patternAt(W, dt) { const P = W.pat, n = P.pts.length, per = P.leg + P.rest; W.t += dt; const k = Math.floor(W.t / per), u = smooth(0, P.leg, W.t - k * per), a = P.pts[k % n], b = P.pts[(k + 1) % n]; W.want.set(a[0] + (b[0] - a[0]) * u, 0, a[1] + (b[1] - a[1]) * u); }
// The head count. One touch: a horn, and that light follows you. Twice before they forget you: they come.
function headCount(S, Ws) {
  const C = { n: 0, safe: 0, free: 0, on: true, dead: 0 };
  const near = W => hyp(G.player.pos, W.at);
  S.tick(dt => {
    if (!C.on || C.dead) return; const p = G.player, cov = covered(); C.free -= dt; C.cov = cov; let close = 99;
    for (const W of Ws) { const d = near(W) / W.r; close = Math.min(close, d); W.lock = (W.lock || 0) - dt;
      if (W.lock > 0) { W.sp = 2.7; W.want.set(p.pos.x, 0, p.pos.z); if (cov && (W.lost = (W.lost || 0) + dt) > .8) W.lock = 0; if (W.lock <= 0) W.back = 1.2; continue; } W.sp = W.back > 0 ? 7 : 30; W.back = (W.back || 0) - dt; W.lost = 0; if (W.pat) patternAt(W, dt); }
    const hit = Ws.find(W => W.on && near(W) < W.r * .86); C.e = clamp((C.e || 0) + (hit && !cov ? dt : -dt * 1.5), 0, 1); S.tension(clamp(.35 + .5 * (1.8 - close) + C.n * .2)); C.safe = cov || !hit ? C.safe + dt : 0;
    if (C.n && C.safe > 16) C.n = 0;
    if (C.e > .28 && C.free <= 0 && hit) { C.e = 0; C.n++; C.safe = 0; S.sfx('horn_warden', hit.b.pos, { loud: 1, dist: 300 }); G.sfx('spotted', null, { loud: .7 }); G.shake = Math.max(G.shake, .35);
      if (C.n === 1) { C.free = 6.5; hit.lock = 3.4; S.goal('It counted you. Crouch beside a car.', G.markers[0]?.pos || null, G.markers[0]?.name); S.hush(); S.say('r3_counting'); S.wait(5).then(() => C.goal?.()); }
      else { C.dead = 1; (async () => { S.hush(); S.quiet(true, .3); for (const W of Ws) { W.lock = 0; W.sp = 26; W.pat = null; } const stop = S.tick(() => Ws.forEach(W => W.want.set(p.pos.x, 0, p.pos.z))); for (const W of Ws) { S.sfx('horn_warden', W.b.pos, { loud: 1, pitch: .9 + R() * .2, dist: 300 }); await S.wait(.45); } await S.wait(.5); stop(); S.kill(hit.b); })(); } }
  });
  return C;
}

// ---------------------------------------------------------------- the passenger
// The story car. Inside it we draw our own dash, seats and roof lining, so it reads in the dark.
function storyCar(S) {
  const c = G.placeCar(CAR.x, CAR.z, CAR.yaw, { fuel: 0, cond: .6, noFix: true }); G.storyCars(false, { cans: false }); c.locked = true; S.onEnd(() => { c.locked = false; }); return c;
}
const inCar = (c, x, y, z, o = V()) => o.set(x, y, z).applyAxisAngle(V(0, 1, 0), CAR.yaw).add(v.set(CAR.x, c?.pos.y || 0, CAR.z));
function interior(S, c) {
  const t = c.t, g = new THREE.Group(), B = new Batch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), Infinity), b = (x, y, z, sx, sy, sz, col, rx = 0, ry = 0, rz = 0) => B.add(boxGeo, M(x, y, z, sx, sy, sz, rx, ry, rz), col), z0 = t.ws[0], W2 = t.hw - .12, rf = t.roof;
  b(0, .74, z0 + .28, W2 * 2, .26, .5, 0x1d1c1a); b(0, .88, z0 + .2, W2 * 2, .05, .55, 0x25231f, .08); b(.36, .72, z0 + .54, .46, .2, .03, 0x2b2824); b(0, .6, z0 + .5, .26, .34, .1, 0x16171a);
  for (const s of [-1, 1]) { b(s * .38, .42, z0 + 1.28, .5, .16, .5, 0x3a332c); b(s * .38, .8, z0 + 1.58, .48, .68, .14, 0x3a332c, .16); b(s * .38, 1.2, z0 + 1.66, .26, .17, .09, 0x342e28); b(s * W2, .62, z0 + 1, .07, .44, 1.5, 0x2a2622); b(s * (W2 - .06), .78, z0 + .95, .06, .05, .42, 0x191817); }
  b(0, rf - .07, z0 + 1.45, W2 * 1.72, .03, 1.5, 0x3d3a34); const wh = new THREE.Mesh(new THREE.TorusGeometry(.18, .014, 8, 30), new THREE.MeshStandardMaterial({ color: 0x121211, roughness: .5 })); wh.position.set(-.38, .92, z0 + .62); wh.rotation.x = -.45; g.add(wh); b(-.38, .9, z0 + .6, .32, .03, .02, 0x141413, -.45); b(-.38, .86, z0 + .5, .05, .05, .3, 0x141413, -.45);
  B.build(g, { cast: false }); g.position.set(CAR.x, c.pos.y, CAR.z); g.rotation.y = CAR.yaw; return put(S, g);
}
async function passenger(S, Ws, c) {
  const p = G.player, t = c.t, eyeY = t.roof - .3, seat = inCar(c, -.38, 0, t.ws[0] + 1.12), key = light(S, 0, 1, 0, 0xffe6c0, 0, 3.4), fill = light(S, 0, 1, 0, 0x93a4b4, 0, 3); interior(S, c);
  c.lights = false; c.light.on = false; // no hazard lights while you hide
  S.night(.96);
  key.pos.copy(inCar(c, .1, 1.05, t.ws[0] + .55)); fill.pos.copy(inCar(c, -.2, 1.2, t.ws[0] + .6));
  p.crouch = false; p.vel.set(0, 0, 0); p.eye = 1.5; p.pitch = 0; G.climb = { x: seat.x, z: seat.z, y0: eyeY - 1.5, y1: eyeY + 9, y: eyeY - 1.5, yaw: CAR.yaw - .6, speed: 0, k: 0 }; p.yaw = CAR.yaw - .1; S.onEnd(() => { G.climb = null; }); S.light(false); S.sfx('door', seat);
  // the beams go over the car one after another; what they show is real light
  let b = null; const beam = { k: 0 }, keep = S.tick(() => { let k = 0; for (const W of Ws) if (W.on) k = Math.max(k, smooth(1.25, .35, hyp(W.at, CAR) / W.r)); beam.k = k; key.power = 5.5 * k * (beam.gain ?? 1); fill.power = .05; if (b) b.setVisible(k > .1 || p.light || b.always); });
  const park = [[190, 176], [92, 168], [176, 92]]; Ws.forEach((W, i) => { W.pat = null; W.lock = 0; W.sp = 9; W.want.set(park[i][0], 0, park[i][1]); });
  const pass = async (secs, mid) => { const W = Ws[0]; W.sp = 60; W.at.set(CAR.x + 15, 0, CAR.z + 8); W.want.copy(W.at); let u = 0, done = false; const stop = S.tick(dt => { u += dt / secs; W.want.set(CAR.x + 15 - 30 * u, 0, CAR.z + 8 - 11 * u); key.pos.copy(inCar(c, clamp((u - .5) * 1.1, -.25, .3), 1.06, t.ws[0] + .5)); if (!done && u > .42) { done = true; mid?.(); } }); await S.wait(secs); stop(); };
  // it sits where a person would sit
  b = S.actor('smiler', { x: CAR.x, z: CAR.z, scale: 1.1, look: false, yaw: CAR.yaw + PI }); b.mem.sit = 1; b.hunting = true; const H = V();
  // where its face is, in the car (x, y, z), how far it has turned to you, how far it leans over
  const stage = [[.42, eyeY + .02, .78, 0, 0], [.37, eyeY + .03, .8, 1, .05], [0, eyeY + .01, .84, 1, .75], [-.13, eyeY, .87, 1, 1]], take = n => { const s = stage[n]; b.n = n; inCar(c, s[0], s[1], t.ws[0] + s[2], H); b.H = H; b.mem.turn = s[3]; b.mem.lean = s[4]; b.pos.set(H.x, H.y - .6, H.z); b.ready = false; for (const k of b.chains) k.init = false; };
  b.brain = q => { if (stage[q.n][3]) q.target.copy(G.camera.position); else q.target.copy(inCar(c, .42, eyeY, -30)); if (q.ready) { q.headPos(w); q.pos.add(w.sub(H).negate()); } };
  take(0); let watching = false; const see = () => b.ready && p.light && S.seeing(b.headPos(w), .8);
  S.goal('Keep still. Let the light pass.'); S.quiet(true, 1); S.tension(.5); await S.lookAt(inCar(c, .55, eyeY - .05, -2.2), .7); await S.wait(2);
  await pass(2.7, () => { S.sfx('breath', H, { loud: .25, pitch: .8 }); S.lookAt(inCar(c, .5, eyeY - .03, -.6), .7); }); S.rule('smiler'); await S.wait(3.4);
  if (!see()) { take(1); S.sfx('giggle', H, { loud: .25, pitch: .7 }); } await S.wait(.9); await pass(2.3, () => { S.scare('sting', { shake: .25, stat: .1 }); S.lookAt(inCar(c, .4, eyeY - .02, -.05), .35); }); await S.wait(1.3);
  if (!see()) { take(2); S.sfx('breath', H, { loud: .9, pitch: 1.2 }); } await S.wait(.9); beam.gain = .8; await pass(1.9, () => { S.scare('loud', { shake: .9, stat: .3 }); S.lookAt(H, .18); });
  // hold the light on it
  S.goal('Turn your light on. Keep it on the face.'); b.always = true; beam.gain = 1; let held = 0, dark = -1.4, step = 0, lines = 0, flareOK = false;
  const turn = i => { const W = Ws[i]; if (!W) return; S.sfx('horn_warden', W.b.pos, { loud: .9, pitch: 1 + i * .06, dist: 300 }); W.sp = 7; W.want.set(CAR.x + [1, -3, 2][i], 0, CAR.z + [3, 1, -3][i]); G.shake = Math.max(G.shake, .2); };
  const had = G.flares.length; let out = null; const over = new Promise(r => out = r); if (p.flares < 1) p.flares = 1;
  S.tick(dt => { if (!out) return; watching = see(); S.tension(watching ? .75 : 1); if (watching) { held += dt; dark = Math.max(0, dark - dt * 2); } else { dark += dt; if (dark > .55 && b.n < 3) { take(3); S.sfx('giggle', b.H, { loud: .8, pitch: .8 }); } if (dark > 1.9) { const o = out; out = null; o('dead'); return; } }
    if (watching && !lines) { lines = 1; S.say('w3_passenger'); } if (held > 1.2 + step * 1.5 && step < 3) turn(step++); if (step === 3 && !flareOK && held > 5.2) { flareOK = true; S.goal('Throw a flare and run.', BOX, 'Box 3'); }
    if (G.flares.length > had) { const o = out; out = null; o('flare'); } });
  const how = await over; if (how === 'dead') { S.scare('scream'); S.kill(b); return new Promise(() => { }); }
  // out of the door
  const f = G.flares[G.flares.length - 1]; if (f) { f.pos.copy(inCar(c, .9, 1, -3.4)); f.vel.set(-1, 2.4, 5); f.rest = false; } S.hush(); keep(); key.power = 0; key.on = fill.on = false; G.climb = null; p.pos.set(CAR.x + t.hw + .75, 0, CAR.z + .3); p.yaw = -PI / 2; p.pitch = 0; p.eye = 1.3; p.stamina = 1; S.night(.78); S.light(true); S.sfx('door_slam', p.pos); S.gone(b);
  const s2 = S.actor('smiler', { x: CAR.x - 1.6, z: CAR.z + 1, yaw: PI / 2, scale: 1 }); s2 && (s2.timeScale = .02); S.wait(3).then(() => s2 && S.gone(s2));
}

// ---------------------------------------------------------------- the chapter
export default async function (S, cp) {
  const p = G.player; show('clock', 'hole'); const hut = G.showStory('shelterhut', true); hut?.lamp?.set(false); hut?.door?.set(0); if (!cp || cp === 'lot') show('jacket'); buildLot(S); const car = storyCar(S);
  light(S, HOLE.x, .6, HOLE.z, 0x8fb0a0, 3, 9, { flicker: .1 }); G.lampsReset?.(); S.lamps(true, 39, 185, 60); S.lamps(true, -58, 90, 60); S.night(.62); G.night = .62; let W = [], bx = null;
  const fuse = () => { bx = S.box(2, BOX.x, BOX.z, -PI / 2, { hold: 1.8 }); return bx; };
  const three = (walkIn, intro) => { const A = intro || warden(S, 1, 113, 150), B1 = warden(S, 0, 152, 175.5, walkIn && { x: 176, z: 176 }), C1 = warden(S, 2, 150, 112.5, walkIn && { x: 178, z: 114 }); return [B1, A, C1].filter(Boolean); };
  // where the three lights walk during the head count: one guards each gap between hiding places
  const patrolAll = () => { sweep(W[1], [[143, 148], [131, 160], [131, 160]], 2, 1.2, .5); sweep(W[2], [[141, 141], [155, 140], [155, 140]], 2, 1.3, 1); sweep(W[0], [[146.5, 132.5], [161, 141], [161, 141]], 2.1, 1.3, 2.5); };

  if (!cp) {
    S.put(84, 125.6, -PI / 2); S.preload(...MON); S.goal('Follow the red smoke.', BOX, 'Box 3'); fuse(); S.black(false, 1.6); S.tension(.1);
    const n1 = note(S, 'quiet', 91.5, 1.65, 127.42, PI, { w: .62 }), n2 = note(S, 'auto', 99.5, 1.6, 127.42, PI, { w: .5 }); light(S, 95, 3.2, 125.4, 0xffc88a, 9, 9, { flicker: .25 });
    n1.read.then(() => S.wait(.4)).then(() => S.sfx('paper', n1.spot)); S.wait(5).then(() => S.sfx('bell_far', V(124, 12, 122)));
    await S.enter({ x: CLOCK.x, z: CLOCK.z, r: 13 }); await S.lookAt(V(CLOCK.x, 4.2, CLOCK.z), .9, .3); S.sfx('clock_tick', V(CLOCK.x, 3, CLOCK.z), { loud: .5 }); await S.talk('w3_clock', 'r3_clock'); const k = note(S, 'keeper', CLOCK.x - .2, 1.5, CLOCK.z - .33, PI + .1, { w: .32 }); S.mark(k.spot, 'Letter'); await Promise.race([k.read, S.enter({ x0: 126, x1: 165, z0: 126, z1: 165 })]);
    // one light first, far off, going over the cars
    S.goal('Cross the lot to the red smoke.', BOX, 'Box 3'); W[1] = warden(S, 1, 113, 150); if (W[1]) { W[1].sp = 30; sweep(W[1], [[138, 159], [138, 137]], 3.6, 1.7, 0); }
    await S.enter({ x0: 126.5, x1: 158, z0: 126.5, z1: 163 }); S.rule('warden'); S.tension(.35); let hint = false; const C = W[1] && headCount(S, [W[1]]); if (C) C.goal = () => S.goal('Look at the hole.', HOLE, 'Hole'); S.goal('Crouch beside something when the light comes.', HOLE, 'Hole');
    await S.enter({ x: HOLE.x, z: HOLE.z, r: 6.2 }); if (C) C.on = false; if (W[1]) { W[1].pat = null; W[1].sp = 5; W[1].want.set(126, 0, 166); } S.tension(.15); S.quiet(true, 1.5); await S.lookAt(V(HOLE.x, .2, HOLE.z), .7, .4); await S.say('w3_hole'); S.goal('Take the jacket.', JKT, 'Jacket');
    await S.use(V(JKT.x, .5, JKT.z), 'Take Teddy\'s jacket', { hold: .6, r: 3.2 }); S.sfx('paper', null, { loud: .5 }); G.showStory?.('jacket', false); S.keep('jacket'); cp = 'lot'; S.flags.walkIn = true;
  }
  if (cp === 'lot') {
    S.checkpoint('lot'); const fresh = S.flags.walkIn; if (!fresh) { S.put(147, 147.4, 1); S.goal('Wait for the lights to move.', CAR, 'Car'); S.black(false, .8); fuse(); await S.preload(...MON); }
    W = three(fresh, fresh && W[1]); S.night(.72); S.sfx('horn_warden', V(176, 20, 176), { loud: 1, dist: 300 }); G.shake = .3; S.quiet(false, 1.5);
    if (fresh) { for (const q of W) { q.sp = 8; } W[0].want.set(150, 0, 160); W[2].want.set(152, 0, 134); await S.lookAt(V(165, 13, 172), .9, .5); S.goal('Three of them. Reach the car. Stay out of the lights.', CAR, 'Car'); await S.wait(2.2); } else { S.goal('Reach the car. Stay out of the lights.', CAR, 'Car'); await S.wait(1); }
    patrolAll(); const C = headCount(S, W); C.goal = () => S.goal('Reach the car. Crouch beside things.', CAR, 'Car'); C.free = 2;
    // the lot is the only way: the street belongs to them
    S.trigger({ x0: 158.6, x1: 190, z0: 90, z1: 190 }, () => { if (C.on) { C.n = 1; C.free = 0; W[0].lock = 9; W[0].b && (W[0].sp = 20); } });
    await S.use(V(CAR.x, .8, CAR.z), 'Hide in the car', { hold: .35, r: 2.9, when: () => !C.dead }); C.on = false; cp = 'car'; S.flags.fromLot = true;
  }
  if (cp === 'car') {
    S.checkpoint('car'); if (!S.flags.fromLot) { S.put(CAR.x + 1.7, CAR.z, PI / 2); fuse(); await S.preload(...MON); W = three(false); S.black(false, .7); S.night(.74); G.night = .74; patrolAll(); for (const q of W) S.tick(dt => q.pat && patternAt(q, dt)); S.goal('Hide in the car.', CAR, 'Car'); await S.use(V(CAR.x + 1.3, .8, CAR.z), 'Hide in the car', { hold: .35, r: 3.4, priority: 8 }); }
    await S.black(true, .25); await passengerIn(S, W, car);
    // run: the hole lets them out behind you
    S.quiet(false, .2); S.tension(1); S.goal('Run to the red light!', BOX, 'Box 3'); G.shake = .8; S.sfx('feet_many', V(HOLE.x, 0, HOLE.z), { loud: 1, dist: 120 }); S.sfx('screech', V(HOLE.x, 0, HOLE.z), { loud: 1, pitch: 1.3, dist: 120 }); for (const q of W) { q.pat = null; q.sp = 3; q.want.set(CAR.x, 0, CAR.z); }
    const fire = V(BOX.x - 1, 0, BOX.z + .35), pack = [], state = { go: true, n: 0 };
    const aim = i => (b, dt) => { const d = hyp(b.pos, p.pos), rim = b.age < b.wait; if (rim) { b.pos.y = -2; return null; } if (!b.up0) { b.up0 = true; S.sfx('chitter', b.pos, { loud: .8, pitch: 1.2 }); }
      if (!state.go) { const l = b.flee; return hyp(b.pos, l) < .5 ? null : { x: l.x, z: l.z, speed: 7.2 }; }
      const gate = b.pos.x < 158.2 && p.pos.x > 158 && b.pos.z < 133 && b.pos.z > 127 ? { x: 159.5, z: 130.5 } : p.pos, over = Math.abs(b.pos.x - 158.2) < .5 && b.pos.z > 133 ? 2.5 : undefined, fr = hyp(b.pos, fire), ring = hyp(p.pos, fire) < 4.6;
      if (ring && fr < 4.6) { const a = Math.atan2(b.pos.x - fire.x, b.pos.z - fire.z) + .7 * (i % 2 ? 1 : -1) * dt; return { x: fire.x + Math.sin(a) * 4.5, z: fire.z + Math.cos(a) * 4.5, speed: 3, y: over }; } if (d < 1.15 && !ring) { if (!(b.bit > G.t)) { b.bit = G.t + 3; G.hurt(1, b); } return null; }
      return { x: gate.x + Math.sin(i * 2.4) * Math.min(1.2, d * .2), z: gate.z + Math.cos(i * 2.4) * Math.min(1.2, d * .2), speed: d > 13 ? 7.6 : 5.9, y: over }; };
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28, b = crawler(S, HOLE.x + Math.sin(a) * 2.4, HOLE.z + Math.cos(a) * 2.2 - .6, { i, aim: aim(i), y: -2 }); if (!b) break; b.wait = .15 + i * .28; pack.push(b); const l = [[165, 131.5], [158.5, 125], [165, 158], [176, 150]][i % 4]; b.flee = { x: l[0] + R() * 2, z: l[1] + R() * 2 }; }
    S.run = null; G.sfx('run_breath', null, { loud: .6 }); await bx; S.keep('fuse3'); state.go = false; if (G.fuseBoxes?.[2]) G.fuseBoxes[2].taken = true; S.checkpoint('fuse'); S.flags.live = { pack, W }; cp = 'fuse';
  }
  if (cp === 'fuse') {
    const live = S.flags.live; S.checkpoint('fuse'); p.fuses = Math.max(p.fuses, 3); S.lamps(true, 150, 145, 70); if (!live) { G.boxAt?.(2, BOX.x, BOX.z, -PI / 2); G.boxLit?.(2); G.fuseBoxes[2].taken = true; S.put(162.4, 137, PI / 2 + .3); S.night(.7); G.night = .7; S.black(false, .9); } S.goal(null);
    if (live) { S.sfx('lamp_on', V(165, 6, 131.5), { loud: 1, dist: 120 }); S.tension(.2); for (const b of live.pack) b.hunting = false; for (const q of live.W) { q.pat = null; q.sp = 6; q.want.set(q.home.x + (q.home.x - 145) * .5, 0, q.home.z + (q.home.z - 145) * .5); S.walk(q.b, [{ x: q.home.x + Math.sign(q.home.x - 147) * (Math.abs(q.home.x - 147) > 15 ? 0 : 50), z: q.home.z + (Math.abs(q.home.x - 147) > 15 ? -60 : 0) }], 3, { turn: .8 }).then(() => S.gone(q.b)); S.wait(9).then(() => { q.on = false; }); } S.wait(5).then(() => { for (const b of live.pack) S.gone(b); }); S.quiet(true, 2.5); G.sfx('phew', null, { loud: .7 }); await S.wait(3.2); S.quiet(false, 3); await S.talk('r3_three', 'w3_who'); await S.wait(1.4); } else await S.wait(1.5);
    // she opens the door for you
    S.tension(.1); const door = V(HUT.x, 1, HUT.z), d = light(S, HUT.x + .6, 1.7, HUT.z, 0xffc27a, 0, 12); hut?.lamp?.set(true); hut?.door?.open(3.2); G.shake = .2; let k = 0; S.tick(dt => { k = Math.min(1, k + dt / 2.5); d.power = 8 * k; }); await S.lookAt(V(HUT.x, 1.5, HUT.z), 1.1, .6); await S.say('r3_come'); S.goal('Go to the open door.', IN, 'Door');
    await S.use(V(IN.x, 1, IN.z), 'Go down', { r: 2.8, hold: .6 }); S.goal(null); S.sfx('step', null, { loud: .5 }); await S.black(true, 1.4); S.sfx('steel_door', null, { loud: .6, pitch: .8 }); await S.wait(1.6);
  }
}
async function passengerIn(S, W, car) { const r = passenger(S, W, car); S.black(false, .8); return r; }
