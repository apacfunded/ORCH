// Chapter 5: Forty-One. Out of the hatch into the lit city, the park under the Bell, the tin box, Second Ruth, Quarter Tank.
import { THREE, G, M, clamp, lerp, damp, smooth, angDiff } from './core.js';
export const MON = ['bell', 'mile', 'choir', 'palm'];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos, hyp = Math.hypot;
const BAND = { x: -135, z: 77 }, CAR = { x: -121, z: 104 }, POST = { x: -9, z: -228 }, PARK = { x0: -162.5, x1: -127.5, z0: 69.5, z1: 104.5 };
const face = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));      // player yaw that looks from x,z to tx,tz
const aim = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);             // creature yaw that faces tx,tz

// ---------------------------------------------------------------- small kit, shared with chapter 6
// Merge [geometry, matrix, [r,g,b], shade(y)->k] parts into one non-indexed geometry with vertex colours.
export function merge(parts) {
  const P = [], N = [], C = [], n3 = new THREE.Matrix3(), v = V();
  for (const [g0, m, col = [1, 1, 1], shade] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal; n3.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z); const k = shade ? shade(v.y) : 1; v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize(); N.push(v.x, v.y, v.z); C.push(col[0] * k, col[1] * k, col[2] * k); }
    if (g !== g0) g.dispose();
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return o;
}
export const mat4 = (...a) => M(...a).clone();
let glowT = null;
export function glowTex() { if (glowT) return glowT; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return glowT = new THREE.CanvasTexture(c); }
// An additive glow you own. Returns the sprite.
export function glow(x, y, z, size, r, g, b) { const m = new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(r, g, b), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }); m.defines = { FOGADD: 1 }; const s = new THREE.Sprite(m); s.position.set(x, y, z); s.scale.setScalar(size); G.scene.add(s); return s; }
// Adds things to the scene and a pooled light or two; everything is removed when the chapter ends or restarts.
export function own(S, ...objs) { for (const o of objs) { if (o.isObject3D) { G.scene.add(o); S.onEnd(() => { o.removeFromParent(); o.geometry?.dispose?.(); o.material?.dispose?.(); }); } else { G.lights.push(o); S.onEnd(() => { const i = G.lights.indexOf(o); if (i >= 0) G.lights.splice(i, 1); }); } } return objs[0]; }
// Run extra code after a puppet's own animation (so a pose can be overridden).
export function after(B, fn) { const th = B.def.think; B.def.think = (q, dt) => { th(q, dt); fn(q, dt); }; return B; }
export const speedOf = () => hyp(G.player.vel.x, G.player.vel.z);
export const lampsOn = (on, x, z, r, secs = 0) => G.lampsOn?.(on, x, z, r, { secs });
const BOX = new THREE.BoxGeometry(1, 1, 1);

// ---------------------------------------------------------------- the Bell's trailing hands
// Forty arms on a slow conveyor from east to west across the park, in three bands. Low over the grass, lifting at both ends and over the bandstand roof.
const NA = 42, AL = 46, BANDS = 3, GAP = 15, LOOP = GAP * BANDS, VEL = 2.1, XE = -119;
function armGeo() {
  const sk = [.5, .46, .4], dk = [.3, .28, .25], K = 1.9, p = [[BOX, mat4(0, -AL / 2 + 3.5, 0, .11, AL - 7, .11), dk], [BOX, mat4(0, -AL + 7, 0, .2, .24, .2), sk], [BOX, mat4(0, -AL + 3.6, .03, .13, 6.8, .1, .012), sk], [BOX, mat4(0, -AL + .22, .08, .17, .16, .13), sk], [BOX, mat4(0, -AL - .05, .11, .2 * K, .24 * K, .055 * K, .15), sk]];
  for (let f = 0; f < 5; f++) { const th = f === 4, x = (th ? .13 : (f - 1.5) * .052) * K, L = (th ? .1 : .115 + (f === 1 || f === 2 ? .025 : 0) - (f === 0 ? .02 : 0)) * K; let y = -AL + (th ? 0 : -.27), z = th ? .2 : .16, a = th ? .7 : .25; for (let j = 0; j < (th ? 2 : 3); j++) { const dy = -cos(a) * L, dz = sin(a) * L; p.push([BOX, mat4(x + (th ? j * .05 : 0), y + dy / 2, z + dz / 2, (.034 - j * .004) * K, L, (.03 - j * .004) * K, a, 0, th ? -.5 : 0), j === 2 ? [.58, .54, .47] : sk]); y += dy; z += dz; a += .32; } }
  return merge(p);
}
function makeHands(S) {
  const mesh = own(S, new THREE.InstancedMesh(armGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62 }), NA)); mesh.frustumCulled = false; mesh.castShadow = false;
  const arms = [], H = { mesh, arms, t: 0, on: false, k: 0, near: 9, warn: 0, grabT: 0, safe: 0, roof: true }, q = new THREE.Quaternion(), e = new THREE.Euler(), s = V(1, 1, 1), p = V();
  for (let i = 0; i < NA; i++) arms.push({ z: PARK.z0 + .8 + ((i * .618 + .13) % 1) * 33.4, b: i % BANDS, u: ((i * 7.31) % 1) * 5, h: ((i * 3.77) % 1), ph: i * 2.4, live: false, x: 0, y: 30, hx: 0, hz: 0, lx: 0, lz: 0, yaw: i * 1.9 });
  H.start = () => { const px = G.player.pos.x; H.t = (XE - px - 9.5 - 2.5 + LOOP * 3) % LOOP / VEL; H.on = true; H.k = 1; for (const a of arms) { const c = XE - ((VEL * H.t + a.b * GAP + 2.5) % LOOP); a.live = c > px + 5; if (a.live) a.y = 2; } };   // one band already hangs ten metres ahead
  H.update = dt => {
    const pl = G.player.pos, moving = speedOf() > .55 && !G.player.car; H.t += dt; H.k = damp(H.k, H.on ? 1 : 0, H.on ? 1.2 : .5, dt); H.safe -= dt; let near = 99, nx = 0, nz = 0;
    for (let i = 0; i < NA; i++) {
      const a = arms[i], ph = (VEL * H.t + a.b * GAP + a.u) % LOOP, x = XE - ph; if (ph < a.pp) a.live = H.on; a.pp = ph; a.x = x;
      const bd = hyp(x - BAND.x, a.z - BAND.z), low = a.live ? smooth(XE - LOOP + 1, XE - LOOP + 5, x) * smooth(-120, -126, x) * H.k * (H.roof ? smooth(4.6, 6.4, bd) : 1) : 0, sway = .012 + .01 * low;
      let tx = sin(H.t * .5 + a.ph) * sway + .018, tz = cos(H.t * .37 + a.ph * 1.7) * sway; const d = hyp(x - pl.x, a.z - pl.z);
      // a hand close to your face leans in to feel for you
      const feel = low * smooth(4.2, 1.2, d); a.lx = damp(a.lx, feel * clamp((pl.x - x) * .72, -1.6, 1.6), 2.2, dt); a.lz = damp(a.lz, feel * clamp((pl.z - a.z) * .72, -1.6, 1.6), 2.2, dt);
      const y = 1.78 + a.h * .5 + (1 - low) * (10 + a.h * 5) - .12 * feel; a.y = damp(a.y, y, 1.6, dt); a.hx = x + a.lx + tx * AL; a.hz = a.z + a.lz + tz * AL;
      e.set(-(tz + a.lz / AL), a.yaw + sin(H.t * .3 + a.ph) * .4 * (1 - feel) + feel * angDiff(a.yaw, aim(a.hx, a.hz, pl.x, pl.z)), tx + a.lx / AL, 'XZY'); q.setFromEuler(e); mesh.setMatrixAt(i, M(0, 0, 0).compose(p.set(x, a.y + AL, a.z), q, s));
      if (low > .6) { const hd = hyp(a.hx - pl.x, a.hz - pl.z); if (hd < near) { near = hd; nx = a.hx; nz = a.hz; } }
    }
    mesh.instanceMatrix.needsUpdate = true; H.near = near; H.nx = nx; H.nz = nz;
    H.warn = near < 2.5 && moving && H.safe < 0 ? H.warn + dt : Math.max(0, H.warn - dt * 2); return H.warn > .5;
  };
  return H;
}

// ---------------------------------------------------------------- set dressing
function hatchProp(S, x, z) { const st = [.2, .21, .2], rim = [.3, .28, .2]; const g = merge([[BOX, mat4(0, .09, .75, 1.7, .18, .2), rim], [BOX, mat4(0, .09, -.75, 1.7, .18, .2), rim], [BOX, mat4(.75, .09, 0, .2, .18, 1.3), rim], [BOX, mat4(-.75, .09, 0, .2, .18, 1.3), rim], [BOX, mat4(0, .02, 0, 1.3, .04, 1.3), [.01, .01, .01]], [BOX, mat4(-.95, .78, 0, .08, 1.45, 1.45, 0, 0, -.25), st], [BOX, mat4(-.93, .78, 0, .12, .1, 1.2, 0, 0, -.25), rim]]);
  const m = own(S, new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .4 }))); m.position.set(x, G.ground(x, z), z); m.castShadow = true; return m; }
function tinBox(S, x, z) { const g = merge([[BOX, mat4(0, .06, 0, .34, .12, .24), [.28, .3, .26]], [BOX, mat4(0, .13, 0, .36, .02, .26), [.36, .38, .3]], [BOX, mat4(.5, .05, .1, 1.5, .05, .24, 0, .5, .12), [.2, .16, .12]], [BOX, mat4(-.1, .03, -.42, 1.6, .05, .24, 0, -.12), [.18, .15, .11]]]);
  const m = own(S, new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }))); m.position.set(x, .5, z); return m; }
// Teddy's last flare with fuse four beside it.
function flareAt(S, x, y, z) {
  const L = { pos: V(x, y + .9, z), color: 0xff2a14, power: 60, dist: 40, flicker: .45, on: true }, gl = glow(x, y + .12, z, 2.2, 3, .42, .16); own(S, gl, L);
  const fuse = own(S, new THREE.Mesh(merge([[new THREE.CylinderGeometry(.06, .06, .34, 8), mat4(0, .06, 0, 1, 1, 1, 0, .4, PI / 2), [.7, .66, .5]], [new THREE.CylinderGeometry(.064, .064, .05, 8), mat4(.15, .06, -.065, 1, 1, 1, 0, .4, PI / 2), [.5, .36, .12]], [new THREE.CylinderGeometry(.064, .064, .05, 8), mat4(-.15, .06, .065, 1, 1, 1, 0, .4, PI / 2), [.5, .36, .12]]]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .4, metalness: .5 })));
  fuse.position.set(x + .45, y, z + .2); let snd = 0; const stop = S.tick(dt => { gl.scale.setScalar(2 + Math.random() * .7); if (S.dist(L.pos) < 30 && (snd -= dt) < 0) { snd = 1.2; G.sfx('flareburn', L.pos, { loud: .6 }); } });
  return { L, fuse, pos: V(x + .45, y, z + .2), out() { stop(); gl.visible = false; L.on = false; } };
}

// ---------------------------------------------------------------- the chapter
const a1 = V(), a2 = V();
export default async function (S, cp) {
  const p = G.player, sp = G.storyPts?.hatch, mine = !(sp && hyp(sp.x - BAND.x, sp.z - BAND.z) > 14), HATCH = mine ? { x: -158.5, z: 88 } : { x: sp.x, z: sp.z };
  const OUT = !mine && sp.out ? sp.out : { x: HATCH.x + 1.4, z: HATCH.z };
  // ---- everything every section needs
  G.storyCars?.(false, { cans: false }); G.night = .82; S.night(.82); lampsOn(true, -116, -60, 520); p.fuses = 3; p.flares = Math.max(p.flares, 2);
  if (mine) hatchProp(S, HATCH.x, HATCH.z); else G.showStory?.('hatch', true);
  const hands = makeHands(S), flare = flareAt(S, BAND.x + 1.7, .5, BAND.z + .9), tin = tinBox(S, BAND.x - .5, BAND.z - .9);
  // the Bell hangs over the park and turns slowly
  const bell = S.actor('bell', { x: -150, z: 84, scale: .3, brain: (b, dt) => { b.pos.x = -148 + 9 * sin(G.t * .021); b.pos.z = 86 + 7 * cos(G.t * .017); b.yaw += dt * .012; b.vel.set(-VEL, 0, 0); } }); if (bell) { bell.mem.low = 0; bell.mem.high = 15; }
  let hit = 0; S.flags.hands = hands;
  S.tick(dt => {
    const grab = hands.update(dt); if (hands.on) G.tension = Math.max(G.tension, smooth(9, 2.5, hands.near) * .8);
    if (hands.on && hands.near < 7) S.rule('bell');
    if (hands.warn > .08 && hands.warn < .5 && G.t - hit > .6) { hit = G.t; S.sfx('whisper', V(hands.nx, 1.6, hands.nz), { loud: .9, pitch: 1.3 }); G.shake = Math.max(G.shake, .2); }
    if (grab && bell) { hands.warn = 0; hands.safe = 2.4; S.sfx('hands_slap', null, { loud: 1 }); S.kill(bell, 1); p.vel.set(0, 0, 0); if (G.state === 'play') { S.freeze(true); S.wait(1.2).then(() => S.freeze(false)); } }
  });
  // the Choir, small enough to lean in under the bandstand roof. lean 0 = upright.
  let choir = null, leanTo = 0;
  const makeChoir = (x, z, yaw) => { choir = S.actor('choir', { x, z, yaw, scale: .28 }); choir.mem.lean = leanTo; choir.mem.talk = 0; return after(choir, (b, dt) => { b.mem.lean = damp(b.mem.lean || 0, leanTo, 2.4, dt); }); };
  const tip = o => choir.ready ? choir.headPos(o) : o.copy(choir.pos).setY(2.4);      // Ruth's face
  const nails = b => { b.onStep = foot => G.sfx('nails', foot, { loud: 1, dist: 90, pitch: .9 + Math.random() * .2 }); return b; };
  const fresh = at => S.dist(at) > 12;
  // the Mile goes round the tallest building you can see past the bandstand
  const theMile = () => { let best = null, bs = 1e9; for (const r of G.roofs) { const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2, d = hyp(x - HATCH.x, z - HATCH.z), w = Math.max(r.x1 - r.x0, r.z1 - r.z0); if (r.h < 20 || d < 22 || d > 75 || w > 30 || w < 9) continue; const sc = d - Math.min(r.h, 40) * .3; if (sc < bs) { bs = sc; best = r; } }
    const at = best ? { x: (best.x0 + best.x1) / 2, z: (best.z0 + best.z1) / 2 } : { x: -145, z: 30 }, b = S.actor('mile', { x: at.x, z: at.z }); if (b) b.at = at; return b; };

  if (!cp) {
    // ---- 1. out of the hatch. Calm: the city is lit, and it is your doing.
    S.put(OUT.x, OUT.z, 0); p.light = false; S.quiet(true, .1); S.sfx('ladder', null, { loud: .6 }); await S.wait(.6); S.black(false, 2.2); S.quiet(false, 6); S.preload('choir', 'palm');
    const mile = theMile(); if (mile?.at) p.yaw = face(p.pos.x, p.pos.z, mile.at.x, mile.at.z); p.pitch = .28; await S.wait(2.6); S.sfx('chitter', mile?.pos, { loud: .7, dist: 220 }); await S.say('w5_lit'); await S.wait(1.5);
    cp = 'a';
  }
  if (cp === 'a') {
    // ---- 2. under the Bell: red light, green light with forty hands
    S.checkpoint('a'); if (fresh(HATCH)) { S.put(OUT.x, OUT.z, face(OUT.x, OUT.z, BAND.x, BAND.z)); S.black(false, .8); }
    if (!G.beasts.some(b => b.def.id === 'mile')) theMile();
    S.goal('Reach the red flare at the bandstand.', V(BAND.x, 1, BAND.z), 'Flare'); await S.wait(1.2); S.lookAt(V(-140, 9, 84), 1.1, .5); hands.start(); S.sfx('hum', V(-140, 20, 86), { loud: 1, pitch: .6, dist: 200 });
    await S.wait(1.4); S.goal('Cross the park. Stand still while the hands are near.', V(BAND.x, 1, BAND.z), 'Flare');
    await S.until(() => S.dist(BAND) < 3.3);
    cp = 'b';
  }
  if (cp === 'b') {
    // ---- 3. the bandstand: fuse four, the clock keeper's tin box, and Ruth, twice
    S.checkpoint('b'); if (S.dist(BAND) > 6) { S.put(BAND.x, BAND.z + 2.6, 0); S.black(false, .8); hands.start(); }
    S.tension(.15); S.goal('Take the last fuse.', flare.pos, 'Fuse');
    await S.use(flare.pos, 'Take the fuse', { hold: .8, r: 2.2 }); flare.fuse.visible = false; flare.L.power = 24; S.sfx('pickup', null, {}); p.fuses = 4; S.keep('fuse4');
    const tp = V(tin.position.x, .5, tin.position.z); S.goal('A board is loose under the flare light.', tp, 'Board');
    await S.use(tp, 'Lift the loose board', { hold: 1, r: 2.1 }); S.sfx('door_creak', tp, { loud: .6, pitch: 1.3 }); await S.wait(.5); await S.note('roll');
    S.goal('Take the fuse to the bridge.', null); hands.on = false; S.tension(0); await S.wait(1.2);
    await S.talk('r5_nice', 'w5_band');
    // she answers from two places: behind you, then half a second later in your hand
    G.camera.getWorldDirection(a1); let th = Math.atan2(-a1.z, -a1.x); if (Math.abs(angDiff(th, PI / 2)) < 1.05) th = angDiff(PI / 2, th) > 0 ? PI / 2 + 1.25 : PI / 2 - 1.25;   // never in the way out (south)
    const dx = cos(th), dz = sin(th), R = 4.95, cx = BAND.x + dx * R, cz = BAND.z + dz * R;
    makeChoir(cx, cz, aim(cx, cz, BAND.x, BAND.z)); choir.setVisible(false); leanTo = 1; S.quiet(true, 2.5); await S.wait(1.1); choir.setVisible(true);
    choir.mem.talk = 1; G.voice?.('r5_silly', { via: 'near', pos: tip(V()), loud: .7 }); await S.wait(.5); await S.say('r5_silly'); choir.mem.talk = 0;
    await S.until(() => S.seeing(tip(a2), .72), 2.6);
    S.freeze(true); S.lookAt(tip(V()), .38, 1.3); await S.wait(.3); S.scare('silent', { stat: .12 }); S.sfx('choir', tip(V()), { loud: .55 }); await S.wait(1.1); S.freeze(false);
    choir.mem.talk = 1; await S.say('r5_second', { pos: tip(V()), loud: 1 }); choir.mem.talk = 0; S.rule('choir'); S.say('r5_echo');
    cp = 'c';
  }
  const placeCar = (x, z, yaw, o) => { let c = G.placeCar?.(x, z, yaw, o); if (!c) { c = G.cars[0]; if (c) { c.pos.set(x, 0, z); c.yaw = yaw; c.fuel = o.fuel; c.cond = o.cond; c.state = 'ok'; c.yr = 1e-4; } } if (c) c.noBreak = true; return c; };
  const getIn = c => G.enterCar ? G.enterCar(c) : G.interact.find(i => /^Drive/.test(i.label))?.run();
  let car = null, palm = null;
  if (cp === 'c') {
    // ---- 4. run for the car. It starts on the third try.
    S.checkpoint('c'); hands.on = false; flare.fuse.visible = false; p.fuses = 4; const re = !choir;
    if (re) { S.put(BAND.x + .4, BAND.z + 6.5, face(BAND.x, BAND.z + 6.5, CAR.x, CAR.z)); S.black(false, .6); makeChoir(BAND.x - 1, BAND.z - 1, .4); }
    leanTo = 0; car = placeCar(CAR.x, CAR.z, 0, { fuel: .27, cond: .95, start: 3, noBreak: true, noFix: true, drain: 0 }); S.quiet(false, 1.5); S.tension(.75); S.sfx('choir', choir.pos, { loud: .8 });
    S.goal('Run. There is a car at the park gate.', V(CAR.x, 1, CAR.z), 'Car');
    S.chase(choir, { speed: 3.7, near: 4, far: 30, catchAt: 1.9, grace: re ? 3 : 2.8 });
    await S.until(() => p.car); S.endChase(choir); car = p.car; S.say('w5_start', { cut: true }); S.goal('Start. Start.', null); if (!G.placeCar) car.fails = 2;
    // it reaches the window as the engine catches
    const d0 = hyp(choir.pos.x - car.pos.x, choir.pos.z - car.pos.z); S.walk(choir, [{ x: car.pos.x - 2.7, z: car.pos.z + 1 }], Math.max(1.2, (d0 - 2.7) / 3.7)); choir.reach = 1;
    await S.until(() => car.engine || p.car !== car, 12); S.goal('Drive north. Do not stop.', V(-116, 1, -225), 'North');
    const away = await S.until(() => hyp(choir.pos.x - car.pos.x, choir.pos.z - car.pos.z) > 9 || p.car !== car, 3.4); if (!away || p.car !== car) { car.cond = 0; S.kill(choir, 3); return; }
    cp = 'c2';
  }
  if (cp === 'c2') {
    // ---- 5. Quarter Tank: north with the nails behind you, the needle going down
    S.tension(1); lampsOn(false, -64, -232, 46); const f0 = car.fuel; let vo = 0; S.tick(dt => { if (palm && palm.brain !== 'puppet' && (vo -= dt) < 0) { vo = 5 + Math.random() * 3; S.sfx('click', palm.pos, { loud: 1, dist: 120 }); } });
    palm = nails(S.actor('palm', { x: -116, z: car.pos.z + 46, yaw: PI })); S.sfx('scare_low', null, { loud: .8 }); setTimeout(() => choir && S.gone(choir), 0);
    let gap = 40, hitT = 0, drove = 0, ox = car.pos.x, oz = car.pos.z, trail = [], dead = false, told = 0; const t0 = G.t;
    palm.brain = (b, dt) => {
      const c = car.pos; if (!trail.length || hyp(trail[trail.length - 1].x - c.x, trail[trail.length - 1].z - c.z) > 2) trail.push({ x: c.x, z: c.z }); while (trail.length > 1 && hyp(trail[0].x - b.pos.x, trail[0].z - b.pos.z) < 3) trail.shift();
      const d = hyp(b.pos.x - c.x, b.pos.z - c.z), t = d < 7 ? c : trail[0], want = lerp(26, 15, smooth(0, 40, G.t - t0)), v = clamp(Math.abs(car.speed || 0) + (d - want) * .9, 5.5, 26) * (G.t - hitT < 2.5 ? .2 : 1);
      a1.set(t.x - b.pos.x, 0, t.z - b.pos.z); const l = a1.length() || 1; a1.multiplyScalar(1 / l); b.vel.copy(a1).multiplyScalar(v); b.pos.addScaledVector(a1, Math.min(v * dt, l)); b.yaw += angDiff(b.yaw, Math.atan2(a1.x, a1.z)) * (1 - Math.exp(-6 * dt)); b.reach = damp(b.reach, d < 12 ? 1 : 0, 4, dt); gap = d;
      if (d < 6.2 && G.t - hitT > 3 && !dead) { hitT = G.t; b.mem.hitT = G.t; S.rule('palm'); S.kill(b, 3); }
    };
    S.tick(() => { if (dead || p.car !== car) return; drove += hyp(car.pos.x - ox, car.pos.z - oz); ox = car.pos.x; oz = car.pos.z; car.fuel = Math.max(.035, f0 - (f0 - .035) * clamp(Math.max(drove / 395, (G.t - t0) / 75))); G.shake = Math.max(G.shake, .25 * smooth(20, 9, gap)); });
    S.trigger({ x0: -126, x1: -104, z0: -244, z1: -206 }, () => { told = 1; S.goal('It follows light. Get into the dark.', V(-64, 1, -232), 'Dark'); });
    S.trigger({ x0: -126, x1: -106, z0: -30, z1: 10 }, () => S.rule('palm'));
    const end = () => p.car !== car || drove > 395 || G.t - t0 > 75 || told && car.pos.x > -98 && car.pos.z < -220;
    await S.until(end);
    if (p.car !== car && drove < 60) { S.goal('Get back in the car.', car.pos, 'Car'); await S.until(() => p.car === car || gap < 4, 20); if (p.car !== car) { S.kill(palm, 3); return; } S.goal('Drive north. Do not stop.', V(-116, 1, -225), 'North'); await S.until(end); }
    dead = true; cp = 'd';
  }
  if (cp === 'd') {
    // ---- 6. the engine dies in the dark. Lights off. Wait.
    S.checkpoint('d'); hands.on = false; flare.fuse.visible = false; p.fuses = 4; S.hush();
    if (!car) { car = placeCar(-70, -232.6, -PI / 2, { fuel: .04, cond: .9, start: true, noBreak: true, noFix: true, drain: 0 }); S.put(car.pos.x - 1, car.pos.z + 2.2, 0); await S.wait(.1); getIn(car); await S.wait(.1); S.black(false, .6); palm = nails(S.actor('palm', { x: car.pos.x - 46, z: car.pos.z, yaw: PI / 2 })); }
    lampsOn(false, car.pos.x, car.pos.z, 46); const still = S.tick(() => { car.kickT = 1; });
    G.killCar ? G.killCar(car, { dry: true }) : (car.fuel = 0, car.state = 'dry', car.engine = false, G.sfx('engine_die', car.pos)); S.tension(.5); p.light = true;
    S.goal('Headlights off. Sit still.', null); S.rule('palm');
    // the Palm holds off until the car has rolled to a stop, then comes up the road
    palm.brain = 'puppet'; S.stop(palm); palm.reach = 0; palm.hunting = true; palm.vel.set(0, 0, 0);
    const brake = S.tick(dt => { car.vel.multiplyScalar(Math.exp(-1.1 * dt)); }); await S.until(() => Math.abs(car.speed || 0) < .6 || p.car !== car, 7); brake();
    const fx = -sin(car.yaw), fz = -cos(car.yaw), at = (f, s) => ({ x: car.pos.x + fx * f + fz * s, z: car.pos.z + fz * f - fx * s });   // f metres ahead, s metres to the side
    const st = at(-46, 1); palm.place(st.x, 0, st.z); palm.yaw = aim(st.x, st.z, car.pos.x, car.pos.z);
    let seen = 0, out = false;
    const watch = S.tick(dt => { if (p.car !== car) { out = true; return; } car.lights = !!p.light; const lit = p.light && hyp(palm.pos.x - car.pos.x, palm.pos.z - car.pos.z) < 24; seen = lit ? seen + dt : Math.max(0, seen - dt * .5); if (palm.path) palm.path.speed = lit ? .5 : 4; palm.reach = damp(palm.reach, lit ? 1 : 0, 3, dt); });
    S.quiet(true, 3); const pass = S.walk(palm, [at(-14, 5.5), at(-3, 5.2), at(9, 5.4), at(32, 2)], 4);
    const r = await Promise.race([pass.then(() => 'past'), S.until(() => seen > 1.7).then(() => 'seen'), S.until(() => out).then(() => 'out')]);
    if (r === 'seen') { S.scare('metal'); car.cond = 0; palm.mem.hitT = G.t; await S.wait(.25); S.kill(palm, 3); return; }
    watch(); let peel = false;
    if (r === 'past') {
      // ten seconds of nothing, then one finger on the roof
      S.goal('Wait.', null); S.tension(0); palm.setVisible(false); const moved = await S.until(() => p.car !== car, 9.5);
      if (!moved) {
        const o = at(.3, 0); palm.place(o.x, 0, o.z); palm.yaw = car.yaw + PI; palm.reach = 1; palm.setVisible(true); await S.wait(.6);
        const roof = V(car.pos.x, car.pos.y + 1.45, car.pos.z); let taps = 0; palm.mem.onTap = () => { taps++; S.sfx('nails', roof, { loud: 1.2, pitch: .7 }); G.shake = Math.max(G.shake, .35); }; palm.mem.tap = roof; await S.until(() => taps > 0, 3.5); if (!taps) palm.mem.onTap(); await S.wait(1.5); palm.mem.tap = null;
        S.scare('metal', { shake: 1 }); S.sfx('click', palm.pos, { loud: 1 }); S.goal('Get out. Run for the checkpoint lights.', V(POST.x, 1, POST.z), 'Checkpoint'); S.quiet(false, .5); S.tension(1);
        const got = await S.until(() => p.car !== car, 3.6); if (!got) { car.cond = 0; palm.mem.hitT = G.t; await S.wait(.2); S.kill(palm, 3); return; } peel = true;
      }
    }
    // ---- 7. the last block on foot while it peels the car open
    still();
    S.quiet(false, .5); S.tension(1); S.goal('Run for the checkpoint lights.', V(POST.x, 1, POST.z), 'Checkpoint'); p.stamina = 1; lampsOn(true, 0, -232, 40);
    if (!peel) { S.stop(palm); const o = at(-30, 0); if (!palm.visible) palm.place(o.x, 0, o.z); palm.setVisible(true); }
    else for (let i = 0; i < 3; i++) { palm.mem.hitT = G.t; await S.wait(.35); S.sfx('crash', car.pos, { loud: 1.2, pitch: .6 + i * .1 }); G.shake = Math.max(G.shake, .9 * smooth(30, 6, S.dist(car.pos))); car.cond = 0; G.crushCar?.(car, (i + 1) / 3); await S.wait(.9); }
    palm.reach = 0; S.chase(palm, { speed: 6, near: 5, far: 34, catchAt: 3, dmg: 3, grace: .8 });
    await S.until(() => S.dist(POST) < 7 || p.pos.x > POST.x - 2 && p.pos.z < -216);
    // red light pushes them back
    S.endChase(palm); palm.reach = 0; S.walk(palm, [{ x: palm.pos.x - 26, z: palm.pos.z + 4 }], 2.2); S.tension(.2); S.sfx('phew', null, { loud: .8 }); S.goal('The bridge.', null); await S.wait(2.5);
  }
}
