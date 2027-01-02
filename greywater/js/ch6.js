// Chapter 6: The Last Box. Empty checkpoint, the Mourner's tent, Wren With a W, and the three endings.
import { THREE, G, M, clamp, lerp, damp, smooth, angDiff, collide } from './core.js';
import { merge, mat4, glow, glowTex, own, after, speedOf, lampsOn } from './ch5.js';
export const MON = ['mourner', 'line', 'choir', 'cathedral', 'smiler', 'lull'];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos, hyp = Math.hypot, R = Math.random;
const face = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z)), aim = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const BOX = new THREE.BoxGeometry(1, 1, 1), ICO = new THREE.IcosahedronGeometry(1, 0), GZ = -240, HELM = { x: -1.5, z: -226.6 };
const TEXT = {
  relief: 'You ran. Behind you the gate lifted again, and they came through one at a time, in no hurry at all.\nAhead of you is the next city. Half a million people, and every light on.',
  quiet: 'You threw the switch. The city went dark street by street, and they turned and went back down, and the doors closed on them, on the sleepers, and on Teddy.\nThe matter is closed.',
  roll: 'Three hundred and twelve names, and one more that was never written down.\nIn the morning the sleepers climbed out into daylight. Teddy came last.',
};

// ---------------------------------------------------------------- the crowd: two instanced meshes (standing, sitting), lit by the lamp they stand under
function figure(sit) {
  const c = [1, 1, 1], p = [];
  if (!sit) { const sh = y => .07 + .93 * smooth(.9, 1.74, y); for (const s of [-1, 1]) p.push([BOX, mat4(s * .095, .44, 0, .13, .88, .16), c, sh], [BOX, mat4(s * .275, 1.13, .01, .095, .64, .12, 0, 0, s * .07), c, sh]); p.push([BOX, mat4(0, 1.17, 0, .44, .62, .21), c, sh], [BOX, mat4(0, 1.5, 0, .12, .1, .12), c, sh], [ICO, mat4(0, 1.67, .01, .105, .13, .115), c, sh]); }
  else { const sh = y => .09 + .91 * smooth(.2, .98, y); for (const s of [-1, 1]) p.push([BOX, mat4(s * .2, .11, .24, .15, .14, .52, 0, s * .5), c, sh], [BOX, mat4(s * .08, .1, .47, .13, .12, .44, 0, -s * 1.05), c, sh], [BOX, mat4(s * .26, .44, .2, .09, .09, .5, .6, s * .15), c, sh]); p.push([BOX, mat4(0, .45, -.03, .44, .6, .22, .3), c, sh], [ICO, mat4(0, .85, .19, .105, .125, .12, .5), c, sh]); }
  return merge(p);
}
function makeCrowd(S, box, keepOut) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true }); mat.defines = { FOGCAP: '0.86' };
  const L = [], tmp = { x: 0, z: 0 }, lamps = G.lampSpots.filter(l => !l.empty).map(l => l.pos || l);
  const add = (x, z) => { if (hyp(x - box.x, z - box.z) < 6.6 || keepOut(x, z)) return; tmp.x = x; tmp.z = z; if (collide(tmp, .38)) return; let k = 0; for (const l of lamps) { const d2 = (l.x - x) ** 2 + (l.z - z) ** 2; if (d2 < 400) k += Math.exp(-d2 / 70); } L.push({ x, z, y: G.ground(x, z), yaw: aim(x, z, box.x, box.z + 1.5), s: .9 + R() * .2, w: .88 + R() * .3, k: Math.min(k, 1.15), d: hyp(x - box.x, z - box.z), sit: false, slot: 0, t: 1e9, dl: R() }); };
  // the cross street in front of the gate, then the avenue running south
  for (const z of [-229.6, -227.9, -226.2, -224.5, -222.6]) for (let x = -76; x <= 76; x += 1.6) add(x + (R() - .5) * .3, z + (R() - .5) * .3);
  for (let z = -220.8, k = 0; z < 0; z += 1.7 * (1 + k * .013), k++) for (let x = -10.6; x <= 10.61; x += 1.63) add(x + (R() - .5) * .3, z + (R() - .5) * .3);
  L.sort((a, b) => b.d - a.d); const N = L.length, dmax = L[0].d;
  const stand = own(S, new THREE.InstancedMesh(figure(false), mat, N)), sitM = own(S, new THREE.InstancedMesh(figure(true), mat, N)); G.camera.layers.enable(1); for (const m of [stand, sitM]) { m.layers.set(1); m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.count = 0; }
  const col = new THREE.Color(), q = new THREE.Quaternion(), Y = V(0, 1, 0), sc = V(), ps = V(), mtx = new THREE.Matrix4(), slots = [];
  const put = (mesh, k, f, turn = 0, back = 0, lit = 1, grow = 1) => { const yw = f.yaw + turn; mesh.setMatrixAt(k, mtx.compose(ps.set(f.x - sin(f.yaw) * back, f.y, f.z - cos(f.yaw) * back), q.setFromAxisAngle(Y, yw), sc.set(f.w * f.s, f.s * grow, f.w * f.s))); const a = f.k * lit; mesh.setColorAt(k, col.setRGB(.025 + .5 * a, .032 + .4 * a, .04 + .26 * a)); };
  const C = { L, N, stand, sitM, nSit: 0, nStand: 0, queue: [], leaving: -1, dark: -1, sitT: [] };
  const flush = m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };
  L.forEach((f, i) => { f.slot = i; slots[i] = f; put(stand, i, f); }); flush(stand);
  // far rows first: f 0..1
  C.reveal = f => { C.nStand = Math.round(N * clamp(f)); stand.count = C.nStand; };
  C.revealTo = d => { let n = C.nStand; while (n < N && L[n].d > d) n++; C.nStand = n; stand.count = n; };   // everyone farther than d metres
  C.sit = f => { if (f.sit) return; f.sit = true; const k = f.slot, last = slots[C.nStand - 1]; if (last !== f) { slots[k] = last; last.slot = k; put(stand, k, last); } C.nStand--; stand.count = C.nStand; f.slot = C.nSit; f.t = G.t; put(sitM, C.nSit, f, 0, 0, 1, 1.5); C.sitT.push(f); sitM.count = ++C.nSit; flush(stand); flush(sitM); };
  // n of the nearest still standing sit down over secs; all = everyone, the tide going out from the front
  C.sitSome = (n, secs = 1.5, from = 0) => { const st = L.filter(f => !f.sit && !f.q && f.d > from).sort((a, b) => a.d - b.d).slice(0, n * 3); for (let i = 0; i < n && st.length; i++) { const f = st.splice(Math.floor(R() * Math.min(st.length, n * 2)), 1)[0]; f.q = 1; C.queue.push([G.t + R() * secs, f]); } };
  C.sitAll = secs => { const st = L.filter(f => !f.sit && !f.q); if (!st.length) return; const d0 = Math.min(...st.map(f => f.d)); for (const f of st) { f.q = 1; C.queue.push([G.t + (f.d - d0) / (dmax - d0 + 1) * secs + R() * .9, f]); } };
  C.leave = () => { C.leaving = 0; }; C.darken = secs => { C.dark = 0; C.darkS = secs; };
  C.update = dt => {
    if (C.queue.length) { for (let i = C.queue.length - 1; i >= 0; i--) if (C.queue[i][0] <= G.t) { C.sit(C.queue[i][1]); C.queue.splice(i, 1); } }
    if (C.sitT.length) { for (let i = C.sitT.length - 1; i >= 0; i--) { const f = C.sitT[i], u = clamp((G.t - f.t) / .45); put(sitM, f.slot, f, 0, 0, 1, 1.5 - .5 * u * u * (3 - 2 * u)); if (u >= 1) C.sitT.splice(i, 1); } flush(sitM); }
    if (C.leaving >= 0 || C.dark >= 0) { if (C.leaving >= 0) C.leaving += dt; if (C.dark >= 0) C.dark += dt; const front = C.dark < 0 ? 1e9 : dmax * (1 - C.dark / C.darkS) + 4;
      for (let k = 0; k < C.nStand; k++) { const f = slots[k], t = Math.max(0, C.leaving - f.dl * 2.4 - f.d * .012); put(stand, k, f, PI * smooth(0, 1.5, t), .75 * Math.max(0, t - 1.5), smooth(front + 6, front - 6, f.d)); } flush(stand); }
  };
  C.showAll = () => C.reveal(1);
  return C;
}
// A few walkers in a line: the single file on the bridge, and the sleepers at dawn.
function makeFile(S, n, tint) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(...tint) }); mat.defines = { FOGCAP: '0.86' }; const m = own(S, new THREE.InstancedMesh(figure(false), mat, n)); m.frustumCulled = false; m.count = 0;
  const q = new THREE.Quaternion(), Y = V(0, 1, 0), mtx = new THREE.Matrix4(), ps = V(), sc = V();
  return { mesh: m, set(i, x, y, z, yaw, t) { m.setMatrixAt(i, mtx.compose(ps.set(x, y + Math.abs(sin(t * 3.1 + i)) * .035, z), q.setFromAxisAngle(Y, yaw + sin(t * 1.55 + i) * .05), sc.set(1, 1 + (i % 5) * .03, 1))); }, done(c) { m.count = c; m.instanceMatrix.needsUpdate = true; } };
}

// ---------------------------------------------------------------- props at the checkpoint
function dressing(S, box) {
  const ol = [.2, .23, .15], dome = new THREE.SphereGeometry(.16, 9, 5, 0, TAU, 0, PI / 2), parts = [];
  for (let i = 0; i < 7; i++) parts.push([dome, mat4(HELM.x + i * .52, .01, HELM.z, 1, .85, 1.12, 0, .1 * sin(i * 7)), ol], [BOX, mat4(HELM.x + i * .52, .02, HELM.z, .36, .025, .42, 0, .1 * sin(i * 7)), ol]);
  parts.push([BOX, mat4(HELM.x + 4.1, .02, HELM.z + .1, .24, .02, .33, 0, .4), [.62, .6, .5]], [BOX, mat4(HELM.x + 4.1, .035, HELM.z - .03, .1, .02, .03, 0, .4), [.3, .3, .3]]);
  // main switch (left of the box) and the loudspeaker microphone (right)
  const sx = box.x - 2.1, mx = box.x + 2.1, z = box.z, ir = [.12, .13, .13];
  parts.push([BOX, mat4(sx, .6, z, .08, 1.2, .08), ir], [BOX, mat4(sx, 1.3, z, .5, .7, .22), [.3, .08, .05]], [BOX, mat4(mx, .55, z, .05, 1.1, .05), ir], [BOX, mat4(mx, 1.12, z + .05, .3, .05, .22), ir], [BOX, mat4(mx, 1.25, z + .12, .04, .24, .04, .5), ir], [new THREE.SphereGeometry(.06, 8, 6), mat4(mx, 1.36, z + .19), [.5, .5, .48]], [BOX, mat4(mx + .3, 1.9, z - .3, .06, 3.8, .06), ir], [new THREE.ConeGeometry(.28, .5, 10, 1, true), mat4(mx + .3, 3.7, z - .05, 1, 1, 1, -PI / 2), [.4, .42, .38]]);
  const m = own(S, new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: .3, side: THREE.DoubleSide }))); m.castShadow = true;
  const lever = own(S, new THREE.Mesh(BOX, new THREE.MeshStandardMaterial({ color: 0x8a8a80, roughness: .4, metalness: .6 }))); lever.scale.set(.05, .5, .05); lever.position.set(sx, 1.45, z + .16); lever.rotation.x = -.7;
  // two work lights left burning at the checkpoint
  const fl = [[-9.6, -222.6], [9.8, -222.4]].map(([x, z]) => { const L = { pos: V(x, 3.2, z), color: 0xfff0d0, power: 26, dist: 30, flicker: .05, on: true }, g = glow(x, 3.2, z, 1.6, 1.6, 1.4, 1); own(S, g, L); return { L, g }; });
  return { sw: V(sx, 1.2, z), mic: V(mx, 1.2, z), lever, fl, lights(k) { for (const f of fl) { f.L.power = 26 * k; f.L.on = k > .01; f.g.scale.setScalar(.2 + 1.5 * Math.min(k, 2)); f.g.visible = k > .01; } } };
}

// ---------------------------------------------------------------- the chapter
export default async function (S, cp) {
  const p = G.player, box = G.gateBox ? V(G.gateBox.x, 0, G.gateBox.z) : V(5.4, 0, -238.4), T = G.sets?.tent, mt = G.storyPts?.medtent || { x: -15, z: -233 }, door = mt.door || { x: mt.x + 3.6, z: mt.z }, front = mt.front || { x: door.x + 1.2, z: door.z };
  const stand = { x: box.x, z: box.z + 1.9 };
  // ---- everything every section needs
  G.storyCars?.(false, { cans: false }); G.showStory?.('medtent', true); G.night = .95; S.night(.95); lampsOn(true, 0, 0, 900, 0); lampsOn(false, 0, -232, 150, 0); p.fuses = 3; G.gateFilled = 3; G.gateOpen = false;
  const D = dressing(S, box);
  // our own gate leaf, so it can jam and fall
  const grp = G.scene.children.find(o => o.isGroup && o.children.length && Math.abs(o.position.x) < .01 && Math.abs(o.position.z - (G.gateSpot?.z ?? GZ)) < .01 && !o.isMesh), real = G.gateSolid; let gy = 0, leaf = null, grind = 0;
  if (grp && real) { leaf = grp.clone(); G.scene.add(leaf); grp.visible = false; G.gateSolid = { h: 6 }; S.onEnd(() => { leaf.removeFromParent(); grp.visible = true; G.gateSolid = real; real.h = 6; }); }
  S.tick(dt => { if (!leaf) return; leaf.position.y = gy + (grind ? sin(G.t * 47) * .025 : 0); real.h = gy > 1.05 ? 0 : 6; if (grind) G.shake = Math.max(G.shake, .1 * grind * smooth(40, 6, S.dist({ x: 0, z: GZ }))); if (gy > .3 && gy < 2 && Math.abs(p.pos.z - GZ) < 1.3) p.crouch = true; });
  // the crowd and the front row are built once and kept hidden until the loudspeakers call your name
  let crowd = null, row = [], choir = null, cath = null, advance = 0, flo = 1, ribs = 0, kneel = 0, mouths = 0, speak = 0, down = 0;
  S.tick(dt => { D.lights(flo); crowd?.update(dt); for (const b of row) { b.mesh.geometry = S.dist(b.pos) < 7.2 || G.state !== 'play' ? b.tpl.geom : b.tpl.low; b.mesh.castShadow = false; } if (cath) { cath.mesh.geometry = cath.tpl.low; cath.mesh.castShadow = false; } if (choir) choir.mesh.castShadow = false; });
  const SPOTS = [[-5.3, 'line'], [-3.5, 'line'], [-1.7, 'line'], [1.9, 'line'], [3.7, 'line'], [5.5, 'line'], [-7.3, 'smiler'], [7.5, 'lull']];
  const build = async shown => {
    crowd = makeCrowd(S, box, (x, z) => x > mt.x - 5 && x < mt.x + 6.5 && Math.abs(z - mt.z) < 4.6 || Math.abs(x - box.x) < 8.4 && z < -229 || hyp(x - box.x, z + 227.4) < 2.4 || Math.abs(x) < 4.5 && z > -216 && z < -204);
    let i = 0; for (const [dx, id] of SPOTS) { const x = box.x + dx, z = -230.6 + Math.abs(dx) * .06, b = S.actor(id, { x, z, yaw: aim(x, z, stand.x, stand.z), index: i++ }); if (!b) continue; b.home = { x, z }; b.sat = 0; b.def.keepDetail = true; b.setVisible(shown); row.push(b); b.mem.rest = 0; S.tick(dt => { b.sat = damp(b.sat, b.sitting ? 1 : 0, 1.6, dt); b.mem.rest = b.sat; }); await S.wait(.05); }
    choir = S.actor('choir', { x: box.x + .2, z: -226.9, yaw: aim(box.x + .2, -226.9, stand.x, stand.z), scale: .42 }); choir.setVisible(shown); choir.def.keepDetail = true;
    after(choir, b => { b.mem.talk = mouths > 0 || speak ? speak : undefined; b.hOff -= down * 4.3; b.pitch *= 1 - down; b.roll *= 1 - down; });
    cath = S.actor('cathedral', { x: 0, z: -186, yaw: aim(0, -186, box.x, box.z) }); if (cath) { cath.setVisible(shown); cath.def.keepDetail = true; S.tick(() => { cath.mem.open = ribs; cath.mem.kneel = kneel > .5; }); }
    if (shown) { crowd.showAll(); ribs = 1; if (cath) cath.place(0, 0, -211); }
  };
  // the front row comes for you slowly; a burning flare sends each of them back to its place
  S.tick(dt => { if (!advance) return; for (const b of row) { if (b.sitting || !b.visible) { b.vel.set(0, 0, 0); continue; } let fl = false; for (const f of G.flares) if (hyp(f.pos.x - b.pos.x, f.pos.z - b.pos.z) < 8.5) fl = true;
    const tx = fl ? b.home.x : p.pos.x, tz = fl ? b.home.z : p.pos.z, dx = tx - b.pos.x, dz = tz - b.pos.z, d = hyp(dx, dz), v = fl ? 1.7 : advance; if (d > .15) { b.pos.x += dx / d * v * dt; b.pos.z += dz / d * v * dt; b.vel.set(dx / d * v, 0, dz / d * v); } else b.vel.set(0, 0, 0);
    b.yaw += angDiff(b.yaw, aim(b.pos.x, b.pos.z, p.pos.x, p.pos.z)) * (1 - Math.exp(-4 * dt)); b.reach = damp(b.reach, !fl && S.dist(b.pos) < 3 ? 1 : 0, 3, dt); if (!fl && S.dist(b.pos) < 1.25 && p.pos.z > GZ + .8) S.kill(b, 3); } });

  if (!cp) {
    // ---- 1. the empty checkpoint. Twenty quiet seconds after the Palm.
    S.put(-9, -228, face(-9, -228, HELM.x + 1.5, HELM.z)); S.quiet(true, .1); S.black(false, 1.6); S.quiet(false, 9); S.preload(...MON);
    S.goal('The checkpoint is empty.', V(HELM.x + 1.5, 0, HELM.z), 'Checkpoint'); S.sfx('nails', V(-60, 0, -228), { loud: .5, dist: 120, pitch: .8 });
    await S.until(() => S.dist({ x: HELM.x + 1.5, z: HELM.z }) < 4.5); S.lookAt(V(HELM.x + 1.5, .1, HELM.z), .9, .4);
    const np = V(HELM.x + 4.1, .1, HELM.z + .1); S.goal('Their helmets, in a row. And a sheet of paper.', np, 'Order'); await S.use(np, 'Read the order', { r: 2.4 }); await S.note('orders');
    S.goal('Open the gate box.', box, 'Gate box'); await S.use(box, 'Open the fuse box', { hold: .5, r: 2.2 }); S.sfx('bolt', box, { loud: .8 }); G.shake = Math.max(G.shake, .12);
    await S.talk('w6_gate', 'r6_gate'); cp = 'b';
  }
  if (cp === 'b') {
    // ---- 2. the Mourner's tent. While she cries, you can move.
    S.checkpoint('b'); S.flags.key = false; if (S.dist(box) > 30) { S.put(front.x + 6, front.z + 2, face(front.x + 6, front.z + 2, door.x, door.z)); S.black(false, .8); }
    S.goal('The box is locked. The key is in the medical tent.', V(door.x, 1, door.z), 'Tent'); let sob = 0; const cryOut = S.tick(dt => { if ((sob -= dt) < 0) { sob = 2.8 + R() * 2; S.sfx('weep', V(mt.x, 1.5, mt.z), { loud: .5, dist: 40 }); } });
    await S.use(V(door.x, 1, door.z), 'Go into the tent', { r: 2.3 }); cryOut();
    if (T) {
      const O = T.at, P = T.pts, at = n => V(O.x + P[n].x, 0, O.z + P[n].z); await S.inside('tent', P.entrance.x, P.entrance.z, 0); S.tension(.35);
      const mp = at('mourner'), cot = at('cot').setY(.55), m = S.actor('mourner', { x: mp.x, z: mp.z, yaw: aim(mp.x, mp.z, cot.x, cot.z), scale: .112, look: false }); m.target.copy(cot); m.mem.cry = 1; m.mem.cot = cot.clone();
      let ph = 'cry', pt = 6, snd = 0, grace = 0, moved = 0, caught = false, cry = null; S.onEnd(() => cry?.stop?.()); const tg = cot.clone();
      S.tick(dt => { if (caught) return; pt -= dt; const hush = ph === 'hush';
        tg.lerp(hush ? G.camera.position : cot, 1 - Math.exp(-(hush ? 2.5 : 1.2) * dt)); m.target.copy(tg); m.mem.cry = hush ? 0 : 1; m.listen = hush; G.tension = hush ? .7 : .3;
        if (!hush) { if ((snd -= dt) < 0) { snd = 5.6; cry?.stop?.(); cry = S.sfx('cry_mourner', m.pos, { loud: 1 }); } if (pt < 0) { ph = 'hush'; pt = 3 + R() * 1.6; grace = .7; cry?.stop?.(); cry = null; S.rule('mourner'); } }
        else { grace -= dt; moved = grace < 0 && speedOf() > .45 ? moved + dt : Math.max(0, moved - dt); if (moved > .35) { caught = true; m.mem.cry = 0; m.reach = 1; m.target.copy(G.camera.position); S.scare('scream'); S.wait(.45).then(() => S.kill(m, 3)); } if (pt < 0) { ph = 'cry'; pt = 3.6 + R() * 2.2; snd = 0; } } });
      S.goal('Take the key. Move only while she cries.', at('key'), 'Key');
      if (P.orders) S.use(at('orders'), 'Read the order', { r: 1.6 }).then(() => S.note('orders'));
      await S.use(at('key').setY(.8), 'Take the key', { hold: 1.1, r: 1.9 }); if (T.key) T.key.visible = false; S.onEnd(() => { if (T.key) T.key.visible = true; }); S.sfx('pickup', null, {}); S.flags.key = true;
      m.yaw = aim(mp.x, mp.z, O.x, O.z + 6); ph = 'cry'; pt = 2.2; S.goal('Get out. Move only while she cries.', at('entrance'), 'Out');
      await S.until(() => p.pos.z > O.z + P.entrance.z + .5 || p.pos.z > O.z + 6.3); cry?.stop?.(); caught = true; S.gone(m); await S.outside(front.x + .6, front.z, face(front.x, front.z, box.x, box.z));
    } else { S.sfx('pickup', null, {}); S.flags.key = true; }
    cp = 'c';
  }
  if (cp === 'c') {
    // ---- 3. you get out. Nothing follows. The key turns.
    S.checkpoint('c'); if (S.dist(front) > 12 && !S.flags.key) { S.put(front.x + .6, front.z, face(front.x, front.z, box.x, box.z)); S.black(false, .8); }
    S.tension(0); S.quiet(true, 5); S.goal('Unlock the gate box.', box, 'Gate box'); await build(false);
    await S.use(box, 'Turn the key', { hold: 1.3, r: 2.3 });
    S.freeze(true); S.sfx('bolt', box, { loud: 1 }); S.goal('', null); await S.wait(1.1);
    // Wren With a W: the loudest one
    S.scare('loud', { shake: 1, stat: .55 }); S.sfx('pa_feedback', null, { loud: 1 }); S.quiet(false, .3); await S.wait(1.5); const said = S.say('r6_next');
    await S.wait(.3); flo = 0; S.lookAt(V(1.5, 1.7, -190), 1, 5); await S.wait(1);
    // every street lamp, from the far end of the avenue toward you, and everyone standing under them
    lampsOn(true, 0, 60, 500, 1.2); if (cath) cath.setVisible(true); for (let t = 0; t < 2.3; t += .1) { crowd.revealTo(lerp(75, 9.5, (t / 2.2) ** .8)); if (Math.round(t * 10) % 4 === 0) S.sfx('lamp_on', V(1, 5, -236 + lerp(75, 12, t / 2.3)), { loud: .8 }); await S.wait(.1); }
    crowd.reveal(1); flo = 2.2; for (const b of row) b.setVisible(true); choir.setVisible(true); S.scare('scream', { shake: .9, flash: .22, stat: .3 }); S.sfx('choir', choir.pos, { loud: .7 }); S.tension(.6);
    await said; await S.wait(1.2); flo = 1.3; S.freeze(false);
    // the Cathedral makes room
    if (cath) { S.sfx('groan', cath.pos, { loud: 1.2, dist: 200, pitch: .7 }); S.walk(cath, [{ x: 0, z: -211 }], 2.4).then(() => { S.tick(dt => { ribs = damp(ribs, 1, .9, dt); }); S.sfx('bones', cath.pos, { loud: 1.2, dist: 160, pitch: .6 }); S.rule('cathedral'); }); }
    await S.wait(9); cp = 'd';
  }
  if (cp === 'd') {
    // ---- 4. the choice. Endings replay from here.
    const again = !crowd; S.checkpoint('d'); S.keep('last_box');
    if (again) { S.put(stand.x, stand.z + 1, PI); await build(true); lampsOn(true, 0, 0, 900, 0); flo = 1.3; S.black(false, 1.2); }
    S.tension(.45); G.gateFilled = 3; const roll = S.has('note_roll') && S.has('note_photo');
    S.goal('Fit the last fuse. Or throw the main switch.', box, 'Gate box');
    let fused = false; S.tick(() => { if (!fused && S.dist(D.mic) < 2.6) G.interact.push({ pos: D.mic, r: 1.5, label: 'The microphone is dead until the last fuse is in', off: true, priority: 0 }); });
    S.drop('uses'); const pick = await Promise.race([S.use(box, 'Fit the last fuse', { hold: 1.5, r: 1.55 }).then(() => 'fuse'), S.use(D.sw, 'Throw the main switch', { hold: 1.5, r: 1.45 }).then(() => 'switch')]); S.drop('uses');

    if (pick === 'switch') {
      // ======== QUIET HOUR
      S.freeze(true); D.lever.rotation.x = .7; S.sfx('plug', D.sw, { loud: 1 }); S.sfx('lamps_out', null, { loud: 1 }); G.shake = Math.max(G.shake, .4); S.goal('', null); S.tension(.2); S.lookAt(V(1.5, 1.7, -190), 1.4, 9);
      await S.wait(1.2); lampsOn(false, 0, 120, 600, 9); crowd.darken(9.5); await S.wait(1.6); crowd.leave(); S.sfx('feet_many', V(0, 0, -215), { loud: 1 });
      for (const b of [...row, choir, cath]) if (b) { const a = b.yaw + PI + (R() - .5) * .3; S.wait(R() * 2).then(() => S.walk(b, [{ x: b.pos.x + sin(a) * 40, z: b.pos.z + cos(a) * 40 }], b === cath ? 2 : .8, { turn: 1.6 })); }
      await S.wait(2.2); S.say('w6_dark'); S.tick(dt => { flo = damp(flo, 0, .35, dt); }); await S.wait(6.2); S.quiet(true, 3); await S.black(true, 2.6);
      // the doors shut on them, on the sleepers and on Teddy
      S.sfx('steel_door', V(40, 0, -200), { loud: .9, dist: 300 }); await S.wait(1.7); S.sfx('steel_door', V(-60, 0, -160), { loud: .6, dist: 300 }); await S.wait(1.5); S.sfx('shutter_slam', null, { loud: .8 }); await S.wait(2.6);
      // dawn. Soldiers cut through from the far side.
      crowd.stand.visible = crowd.sitM.visible = false; for (const b of [...row, choir, cath]) if (b) b.setVisible(false); dawn(S, 1); S.put(1, -235, PI); S.sfx('repair', V(0, 2, GZ), { loud: .8 }); await S.wait(1.2); S.quiet(false, 4); S.black(false, 4);
      await S.wait(3); await S.say('a6_form'); const f = S.note('form'); let kn = false; S.wait(5.5).then(() => { kn = true; S.sfx('knock3', null, { loud: .9 }); G.shake = Math.max(G.shake, .12); });
      await f; if (!kn) { await S.wait(1.5); S.sfx('knock3', null, { loud: .9 }); G.shake = Math.max(G.shake, .12); } await S.wait(3.2); await S.black(true, 2); S.ending('quiet', 'Quiet Hour', TEXT.quiet); return;
    }
    // ---- the fuse is in: the gate begins to open, the last door with it, and the siren calls everyone up
    fused = true; G.gateFilled = 4; p.fuses = 4; S.sfx('fuse', box, { loud: 1 }); G.shake = Math.max(G.shake, .3); S.sfx('siren_all', null, { loud: 1 }); S.sfx('gate', box, { loud: 1 }); S.tension(.9); G.finale = true; p.stamina = 1; p.flares = Math.max(p.flares, 3);
    S.goal(roll ? 'Run for the bridge. Or take the microphone and call the roll.' : 'Run.', V(0, 1, GZ - 8), 'Bridge');
    // it lifts, jams, and starts to fall
    let gt = 0, hold = false, jam = false; const gate = S.tick(dt => { if (hold) return; gt += dt; grind = gt < 9.4 ? 1 : 0; if (gt < 4.6) gy = 1.75 * smooth(0, 4.6, gt); else if (gt < 5.9) { if (!jam) { jam = true; S.sfx('scare_metal', V(0, 3, GZ), { loud: 1 }); G.shake = Math.max(G.shake, .7); S.say('w6_run', { cut: true }); } gy = 1.75 + sin(G.t * 30) * .03; } else { gy = Math.max(0, 1.75 - 1.75 * ((gt - 5.9) / 3.5) ** 1.6); if (gy <= 0 && grind) { grind = 0; S.sfx('shutter_slam', V(0, 1, GZ), { loud: 1 }); G.shake = Math.max(G.shake, .8); } } });
    S.wait(3.5).then(() => { if (!hold) advance = .5; }); for (const b of row) b.hunting = true;
    const way = await Promise.race([S.until(() => p.pos.z < GZ - .7).then(() => 'run'), S.use(D.mic, 'Take the microphone', { hold: .8, r: 1.6, when: () => roll }).then(() => 'roll')]);

    if (way === 'run') {
      // ======== RELIEF
      S.drop('uses'); advance = 0; hold = true; gate(); S.goal('Run.', V(0, 1, -430), 'Far side'); S.tension(1);
      const fall = S.tick(dt => { gy = Math.max(0, gy - dt * 5); if (gy <= 0) { fall(); grind = 0; S.sfx('shutter_slam', V(0, 1, GZ), { loud: 1 }); S.sfx('hands_slap', V(0, 1.5, GZ), { loud: 1 }); G.shake = Math.max(G.shake, .9); } });
      // behind you it lifts again, and they follow in single file
      const file = makeFile(S, 90, [.2, .23, .25]), lights = farCity(S); let ft = -6, lead = -20; S.tick(dt => { ft += dt; if (ft > 0) { grind = gy < 5.6 ? .6 : 0; gy = Math.min(5.7, gy + dt * .8); } let c = 0; if (ft > 4.5) lead = Math.max(lead, (ft - 4.5) * 1.45, GZ - p.pos.z - 26); for (let i = 0; i < 90; i++) { const s = lead - i * 1.75; if (s < -14) break; file.set(c++, sin(i * 2.3) * .35 + (s < 0 ? (i % 2 ? 1 : -1) * Math.min(3, -s * .4) : 0), 0, GZ - s, PI, G.t); } file.done(c); lights.material.opacity = smooth(GZ - 30, -395, p.pos.z) * .9; });
      await S.wait(6); S.sfx('gate', V(0, 2, GZ), { loud: .8 }); await S.until(() => p.pos.z < -398);
      S.freeze(true); S.tension(.3); S.lookAt(V(0, 1.4, GZ), 1.5, 3.2); await S.wait(4.9); S.lookAt(V(0, 14, -900), 1.6, 6); await S.wait(2); await S.say('r6_look'); await S.wait(1.6); await S.black(true, 2.5); S.ending('relief', 'Relief', TEXT.relief); return;
    }
    // ======== ROLL CALL
    hold = true; gate(); grind = 0; S.drop('uses'); S.goal('Read every name. Throw flares to hold the front row back.', null); S.tension(.55); advance = .42; S.lookAt(V(box.x, 1.6, -226), .9, .3);
    const cue = (t, fn) => S.wait(t).then(fn), sitRow = n => { for (const b of row.filter(b => !b.sitting).sort((a, c) => Math.abs(a.home.x - box.x) - Math.abs(c.home.x - box.x)).slice(0, n)) { b.sitting = true; b.hunting = false; b.reach = 0; S.sfx('step', b.pos, { loud: .5, pitch: .7 }); } };
    // each name: somebody sits down in the road
    cue(3.1, () => { sitRow(1); crowd.sitSome(2, .8); }); cue(6.5, () => { sitRow(1); crowd.sitSome(5, 1.2); }); cue(10.3, () => { sitRow(2); crowd.sitSome(9, 1.4); });
    await S.say('w6_roll'); await S.wait(3.2); S.sfx('feet_many', V(0, 0, -215), { loud: .5 });
    cue(1.6, () => { sitRow(1); crowd.sitSome(30, 1.6); }); cue(3.3, () => { sitRow(1); crowd.sitSome(80, 2); }); cue(4.9, () => { sitRow(1); crowd.sitSome(200, 2.6); });
    cue(6.6, () => { sitRow(9); advance = 0; crowd.sitAll(9); }); await S.say('w6_roll2'); sitRow(9); advance = 0; crowd.sitAll(9); S.sfx('feet_many', V(0, 0, -200), { loud: .9 }); S.tension(.2); kneel = 1;
    await S.wait(9.5); S.quiet(true, 4); S.tension(0); S.goal('', null); await S.wait(3.5);
    // only the Choir is standing, one mouth still talking
    const tip = () => choir.headPos(V()); S.lookAt(tip(), 1.6, .5); speak = 1; await S.say('r6_me', { pos: tip() }); speak = 0; await S.wait(1.6);
    await S.say('w6_ruth'); await S.wait(2.4); mouths = 1; dawn(S, 0);
    speak = 1; await S.say('r6_thanks', { pos: tip() }); speak = 0; await S.wait(1.5); S.tick(dt => { down = damp(down, 1, .5, dt); }); lampsOn(false, box.x, box.z, 700, 14);
    S.quiet(false, 10); await S.wait(9); await S.black(true, 3);
    // morning: the sleepers climb into daylight, Teddy last. The Choir is gone.
    choir.setVisible(false);
    dawn(S, 1); S.put(stand.x - 3, stand.z + 2, PI); p.light = false; const up = makeFile(S, 14, [.5, .46, .38]); let ut = 0; S.tick(dt => { ut += dt; for (let i = 0; i < 14; i++) up.set(i, -2.4 + sin(i * 1.9) * 2.6, 0, -196 + i * 3.6 - ut * 1.05 + (i === 13 ? 9 : 0), 0, G.t); up.done(14); });
    await S.wait(1); S.black(false, 4); await S.wait(5.5); await S.say('t6_wake', { pos: V(0, 1.6, -222) }); await S.wait(2.8); await S.black(true, 2.5); S.ending('roll', 'Roll Call', TEXT.roll);
  }
}
// Dawn breaks and the fog thins. full = already morning.
function dawn(S, full) { let k = full ? 1 : 0; G.nightTo = -.25; if (full) G.night = -.25; S.tick(dt => { k = Math.min(1, k + dt / 16); G.flash = Math.max(G.flash, .46 * k); }); S.onEnd(() => { G.flash = 0; }); }
// The next city across the water: half a million lights.
function farCity(S) {
  const n = 1800, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const t = R(), x = (R() + R() - 1) * 520, h = (12 + 60 * Math.exp(-((x / 210) ** 2)) * R()) * (.3 + R() * .7); a[i * 3] = x; a[i * 3 + 1] = 2 + R() * h; a[i * 3 + 2] = -640 - t * 260; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const m = own(S, new THREE.Points(g, new THREE.PointsMaterial({ size: 5.5, map: glowTex(), color: new THREE.Color(2.4, 1.8, 1), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); m.frustumCulled = false; return m;
}
