// The player: input, movement, hands, flares, hiding, fuses, the gate, damage and death.
import { THREE, G, U, P, L, BRIDGE_Z, BRIDGE_END, clamp, lerp, damp, smooth, angDiff, collide, solidsNear, Batch, M } from './core.js';
import { Tpl, skin } from './beast.js';
import { navDir, spot } from './ai.js';

const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), UP = new THREE.Vector3(0, 1, 0);
const at = s => s.pos || s;                               // spots may be {x,z} or {pos}
const START = { x: 0, z: 203 };
const cv = () => document.getElementById('view');

// ---------------------------------------------------------------- input
const keys = new Set(), tap = { use: false, view: false };
G.input = { f: 0, b: 0, l: 0, r: 0, jump: false, use: false, usePressed: false, toggleView: false };
G.interact = []; G.prompt = null;
// Written by the touch controls in ui.js. x right, y forward, -1..1
export const stick = G.stick = { x: 0, y: 0, run: false, use: false, brake: false };
export const settings = G.settings = { sens: 1, volume: .8, mute: false };
const active = () => G.state === 'play';
// Everything a key or a button can do once.
export const act = G.act = {
  use() { tap.use = true; }, view() { tap.view = true; },
  light() { const p = G.player; if (!active() || p.hidden) return; p.light = !p.light; G.sfx('click', null, { loud: .4, pitch: p.light ? 1.2 : .9 }); G.did?.('light'); },
  crouch() { const p = G.player; if (p.car) { tap.view = true; return; } if (!active() || p.hidden) return; p.crouch = !p.crouch; G.did?.('crouch'); },
  flare() { if (active()) throwFlare(); },
};
export function look(dx, dy) { const p = G.player; if (!active()) return; const k = .0022 * settings.sens; lookAge = 0; p.yaw -= dx * k; p.pitch = clamp(p.pitch - dy * k, -1.45, 1.45); }
G.look = look;
let lookAge = 9, drag = false, refused = 0, lockWanted = false;
// Ask for the mouse. In a sandboxed frame this is refused, then holding the button and dragging looks around.
export function grab() {
  if (G.touch || refused > 2 || document.pointerLockElement) return; lockWanted = true;
  try { const r = cv().requestPointerLock?.(); r?.catch?.(() => { }); } catch { refused++; }
}
G.grab = grab;
G.freeLook = () => !G.touch && !document.pointerLockElement;
function bindInput() {
  const c = cv();
  addEventListener('keydown', ev => {
    if (ev.target.closest?.('input')) return;
    if (!active()) return; if (/^(Arrow|Space|Tab)/.test(ev.code) || ev.ctrlKey && 'wasdef'.includes(ev.key.toLowerCase())) ev.preventDefault();
    if (ev.repeat) return; keys.add(ev.code);
    if (ev.code === 'KeyE') act.use(); if (ev.code === 'KeyF') act.light(); if (ev.code === 'KeyQ') act.flare(); if (ev.code === 'KeyV') act.view();
    if (ev.code === 'KeyC') act.crouch(); if (ev.code.startsWith('Control')) G.player.crouch = true;
    if (ev.code === 'Escape' || ev.code === 'KeyP') G.pause?.();
  });
  addEventListener('keyup', ev => { keys.delete(ev.code); if (ev.code.startsWith('Control')) G.player.crouch = false; });
  addEventListener('blur', () => { keys.clear(); drag = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && active()) G.pause?.(); });
  c.addEventListener('contextmenu', ev => ev.preventDefault());
  c.addEventListener('mousedown', ev => { if (!active()) return; if (ev.button === 2) act.flare(); else if (ev.button === 0) { drag = true; grab(); } });
  addEventListener('mouseup', () => { drag = false; });
  addEventListener('mousemove', ev => { if (document.pointerLockElement || drag) look(clamp(ev.movementX, -300, 300) * (document.pointerLockElement ? 1 : 1.6), clamp(ev.movementY, -300, 300) * (document.pointerLockElement ? 1 : 1.6)); });
  document.addEventListener('pointerlockerror', () => { refused++; lockWanted = false; });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) { refused = 0; drag = false; } else if (lockWanted) { lockWanted = false; if (active()) G.pause?.(); } });
}
function readInput() {
  const i = G.input, k = c => keys.has(c) ? 1 : 0;
  i.f = Math.max(k('KeyW'), k('ArrowUp'), stick.y); i.b = Math.max(k('KeyS'), k('ArrowDown'), -stick.y); i.l = Math.max(k('KeyA'), k('ArrowLeft'), -stick.x); i.r = Math.max(k('KeyD'), k('ArrowRight'), stick.x);
  i.jump = !!k('Space') || stick.brake; i.use = !!k('KeyE') || stick.use; i.usePressed = tap.use; i.toggleView = tap.view; i.run = !!(k('ShiftLeft') || k('ShiftRight')) || stick.run; tap.use = tap.view = false;
  if (!active()) { i.f = i.b = i.l = i.r = 0; i.jump = i.use = i.usePressed = i.toggleView = i.run = false; }
}

// ---------------------------------------------------------------- shared effect pieces
let glowTex, torch, hand, sparks, pickups, pickDots; const boxes = [], sticks = [], smokes = [];
function glowTexture() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.12, 'rgba(255,255,255,.6)'); g.addColorStop(.4, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
function glow(color, size) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.scale.setScalar(size); return s; }
// Red smoke. It ignores the fog on purpose so it can be found from across the city.
const smokeGeo = new THREE.PlaneGeometry(1, 1, 1, 10).translate(0, .5, 0);
function smokeMesh(h, wd) {
  const m = new THREE.Mesh(smokeGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { uT: U.uT, uN: U.uN, uH: { value: h }, uW: { value: wd }, uA: { value: 1 }, uS: { value: Math.random() * 50 } },
    vertexShader: `uniform float uT,uH,uW,uS;varying vec2 vQ;varying float vD;
void main(){vec3 o=modelMatrix[3].xyz;float y=position.y,t=uT*.25+uS;vec3 r=normalize(vec3(cameraPosition.z-o.z,0.,o.x-cameraPosition.x)+1e-4);
vec3 p=o+vec3(0.,y*uH,0.)+r*position.x*uW*(.14+1.25*pow(y,.6))+vec3(.13,0.,.06)*y*y*uH+vec3(sin(t+y*6.),0.,cos(t*.8+y*5.))*y*uW*.18;
vQ=vec2(position.x*2.,y);vD=distance(cameraPosition,o);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float uT,uN,uH,uA,uS;varying vec2 vQ;varying float vD;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float y=vQ.y,k=uH/11.;vec2 p=vec2(vQ.x*1.3+uS,y*k*1.6-uT*.55);float a=n(p+n(p*1.7)*.9)*.6+n(p*2.6+vec2(0.,-uT*.4))*.4;
float e=1.-vQ.x*vQ.x;a=smoothstep(.16,.9,a+.26*e-.06*y)*e*smoothstep(1.,.45,y)*smoothstep(0.,.02,y)*uA;
float g=exp(-y*uH*.1);vec3 c=mix(vec3(.055,.024,.021),vec3(.03,.009,.008),uN)+vec3(.85,.085,.04)*g+vec3(.1,.012,.007)*exp(-y*2.2);
float far=mix(1.,.62,smoothstep(60.,330.,vD));a*=.9*far;gl_FragColor=vec4(c*(.55+.6*a)*a,a);}` }));
  m.frustumCulled = false; m.renderOrder = 20; G.scene.add(m); return m;
}
// one pool of sparks for everything that burns
const NS = 180, sp = { v: new Float32Array(NS * 3), life: new Float32Array(NS), i: 0, live: 0 };
function makeSparks() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3).fill(-99), 3)); sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(5, 1.5, .5), size: .035, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sparks.frustumCulled = false; G.scene.add(sparks); }
function spark(p, n, up = 2.4, wide = 1.3) { const a = sparks.geometry.attributes.position.array; while (n-- > 0) { const i = sp.i = (sp.i + 1) % NS, j = i * 3, t = Math.random() * 6.28, r = Math.random() * wide; a[j] = p.x; a[j + 1] = p.y + .06; a[j + 2] = p.z; sp.v[j] = Math.cos(t) * r; sp.v[j + 1] = Math.random() * up; sp.v[j + 2] = Math.sin(t) * r; sp.life[i] = .3 + Math.random() * .6; } sp.live = 1; }
function updateSparks(dt) { if (sp.live <= 0) return; sp.live -= dt; const at2 = sparks.geometry.attributes.position, a = at2.array; for (let i = 0; i < NS; i++) { if (sp.life[i] <= 0) continue; const j = i * 3; if ((sp.life[i] -= dt) <= 0) { a[j + 1] = -99; continue; } sp.v[j + 1] -= 5 * dt; a[j] += sp.v[j] * dt; a[j + 1] = Math.max(a[j + 1] + sp.v[j + 1] * dt, .02); a[j + 2] += sp.v[j + 2] * dt; } at2.needsUpdate = true; }

// ---------------------------------------------------------------- the hand with the flashlight
// Modelled around the barrel: barrel runs along -z, palm on the right, fingers wrap underneath, thumb on top.
function makeHand() {
  const T = new Tpl(3), b = T.bone(-1, [0, 0, 0]), s = [];
  s.push(['e', .037, -.006, .012, .0165, .031, .046, .012], ['c', .036, .008, -.028, .04, .004, .05, .014, .018, .012], ['c', .038, -.01, .045, .05, -.03, .1, .021, .023, .02]);
  for (let i = 0; i < 4; i++) { const z = -.032 + i * .0205, r = [.0088, .0093, .0089, .0076][i], l = [.95, 1, .97, .84][i]; s.push(['c', .036, -.004, z, .022, -.033 * l, z - .003, r * 1.15, r * 1.08, .005], ['c', .022, -.033 * l, z - .003, -.012, -.035 * l, z - .004, r * 1.1, r, .003], ['c', -.012, -.035 * l, z - .004, -.032, -.012 + i * .002, z - .002, r, r * .86, .003], ['s', -.032, -.011 + i * .002, z - .002, r * .9, .003]); }
  s.push(['c', .034, .014, .034, .017, .031, .002, .0135, .0108, .01], ['c', .017, .031, .002, -.002, .0315, -.032, .0105, .0095, .004], ['e', -.005, .031, -.038, .0098, .0078, .0125, .004]);
  T.blob(b, s, { res: 78 });
  const tint = T.P.length; T.blob(b, [['c', .049, -.03, .098, .085, -.1, .3, .034, .046, .01], ['c', .048, -.029, .092, .052, -.036, .112, .0345, .036, .006]], { res: 30, tint: 0x14171a, noise: (x, y, z) => .0016 * Math.sin(z * 190 + x * 60) });
  T.tube(b, [[-.008, .0385, -.041], [-.0085, .0382, -.049]], .0052, .0042, { tint: 0xd9c3ae, sides: 8 });
  const g = T.finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, fog: false })).geom; for (let i = 0; i < tint / 3; i++) { const c = g.attributes.color, y = g.attributes.position, k = .86 + .14 * Math.sin(y.getZ(i) * 300) * Math.sin(y.getY(i) * 260), red = clamp(1 - Math.hypot(y.getX(i) + .03, y.getY(i) + .012) / .03) * .25; c.setXYZ(i, .44 * k, (.27 - red * .1) * k, (.2 - red * .09) * k); }
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .55, fog: false }), B = new Batch(metal, Infinity), cy = (r1, r2, l, z, c) => B.add(new THREE.CylinderGeometry(r1, r2, l, 20), M(0, 0, z, 1, 1, 1, -Math.PI / 2), c);
  cy(.0185, .0185, .17, 0, 0x22262a); cy(.0195, .0195, .012, .083, 0x3a3f43); for (let i = 0; i < 5; i++) cy(.0196, .0196, .004, .055 - i * .009, 0x15181b); cy(.031, .0195, .03, -.099, 0x2a2f33); cy(.0325, .0325, .03, -.128, 0x33393d); cy(.034, .034, .005, -.145, 0x4b5257); B.add(new THREE.BoxGeometry(.009, .006, .02), M(0, .0195, -.062), 0x8c1c12);
  hand = new THREE.Group(); const hm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, fog: false })); hand.add(hm); B.build(hand, { cast: false, receive: false });
  const lens = hand.lens = new THREE.Mesh(new THREE.CircleGeometry(.029, 20).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.5, 2.6), fog: false })); lens.position.z = -.1478; hand.add(lens); hand.traverse(o => { o.matrixAutoUpdate = true; o.frustumCulled = false; }); G.camera.add(hand);
  torch = new THREE.SpotLight(0xffe2b4, 0, 62, .46, .75, 1.55); torch.castShadow = true; torch.shadow.mapSize.setScalar(G.touch ? 512 : 1024); torch.shadow.bias = -.0006; torch.shadow.normalBias = .035; torch.shadow.camera.near = .35; torch.shadow.camera.far = 30; torch.shadow.autoUpdate = false; G.scene.add(torch, torch.target);
}
const lag = new THREE.Vector3(0, 0, -1); let wallK = 1, flick = 1, flickT = 0, bobT = 0, bobA = 0, handUp = 0;
function updateTorch(dt) {
  const p = G.player, cam = G.camera, on = p.light && !p.hidden && !p.car && active(); cam.getWorldDirection(v); lag.lerp(v, 1 - Math.exp(-13 * dt)).normalize();
  let near = 99; for (const b of G.beasts) if (b.visible && b.dist < near) near = b.dist;
  if ((flickT -= dt) < 0) { const scare = clamp(1 - near / 13); flickT = .03 + Math.random() * lerp(1.6, .12, scare); flick = !G.calm && Math.random() < .12 + scare * .5 ? lerp(.93, .25, scare * Math.random()) : 1; }
  handUp = damp(handUp, on ? 1 : active() && !p.car && !p.hidden ? .72 : 0, 7, dt); hand.visible = handUp > .03 && G.state === 'play'; hand.lens.visible = on;
  v.copy(lag).applyQuaternion(q.copy(cam.quaternion).invert()); const sx = Math.sin(bobT) * bobA, sy = Math.abs(Math.cos(bobT)) * bobA; hand.scale.setScalar(.8); hand.position.set(.155 * Math.min(1, cam.aspect / 1.15) + sx * .3 + v.x * .12, -.14 - (1 - handUp) * .34 - sy * .26 + v.y * .08, -.34 + bobA * .1); hand.rotation.set(.07 + v.y * .5 - sy * .8 - (p.sprint ? .25 : 0), .1 - v.x * .6, .06 + sx * .7, 'YXZ');
  if (G.state === 'dying') return; // the death camera borrows this light
  // turn the beam down when a wall is right in front, so it does not burn white
  let hit = 7; for (let d = .6; d < 7 && hit === 7; d += .45) { const x = cam.position.x + lag.x * d, y = cam.position.y + lag.y * d, z = cam.position.z + lag.z * d; for (const s of solidsNear(x, z)) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && y < s.h && y > (s.y0 || 0)) { hit = d; break; } } wallK = damp(wallK, lerp(.16, 1, smooth(.4, 7, hit)), 7, dt);
  torch.shadow.autoUpdate = on; torch.intensity = damp(torch.intensity, on ? lerp(95, 125, G.night) * flick * wallK : 0, on ? 40 : 30, dt); torch.position.set(.155, -.135, -.53).applyQuaternion(cam.quaternion).add(cam.position); torch.target.position.copy(torch.position).addScaledVector(lag, 10); torch.target.updateMatrixWorld();
}

// ---------------------------------------------------------------- flares
const flareGeo = new THREE.CylinderGeometry(.018, .018, .24, 8);
function makeStick() { const s = { mesh: new THREE.Mesh(flareGeo, new THREE.MeshStandardMaterial({ color: 0x8a1710, roughness: .7, emissive: 0xff2410, emissiveIntensity: .5 })), glow: glow(new THREE.Color(3, .42, .16), 1.5), smoke: smokeMesh(7, 2.2), f: null, light: { pos: new THREE.Vector3(), color: 0xff2a14, power: 0, dist: 34, flicker: .45, on: false } }; G.scene.add(s.mesh, s.glow); G.lights.push(s.light); hideStick(s); return s; }
function hideStick(s) { s.mesh.visible = s.glow.visible = s.smoke.visible = s.light.on = false; if (s.f) { const i = G.flares.indexOf(s.f); if (i >= 0) G.flares.splice(i, 1); s.f = null; } }
function throwFlare() {
  const p = G.player; if (p.hidden) return; if (p.flares <= 0) { G.say('No flares left.'); return; } p.flares--; G.did?.('flare');
  const s = sticks.find(x => !x.f) || sticks.reduce((a, b) => a.f.life < b.f.life ? a : b); if (s.f) hideStick(s);
  G.camera.getWorldDirection(v); const f = s.f = { pos: new THREE.Vector3().copy(G.camera.position).addScaledVector(v, .4), life: 12, vel: v.clone().multiplyScalar(11.5).add(w.copy(p.vel).multiplyScalar(.6)), spin: 14, rest: false }; f.vel.y += 2.6; f.pos.y -= .15;
  G.flares.push(f); s.mesh.visible = s.glow.visible = s.light.on = true; s.mesh.rotation.set(Math.random() * 3, Math.random() * 6, 0); G.sfx('flare', f.pos, { loud: .9 });
}
function updateFlares(dt) {
  for (const s of sticks) { const f = s.f; if (!f) continue; if ((f.life -= dt) <= 0) { hideStick(s); continue; }
    if (!f.rest) { f.vel.y -= 13 * dt; f.pos.addScaledVector(f.vel, dt); const x = f.pos.x, z = f.pos.z; if (f.pos.y < 30 && collide(f.pos, .08, 99, f.pos.y)) { const nx = f.pos.x - x, nz = f.pos.z - z, l = Math.hypot(nx, nz) || 1, d = (f.vel.x * nx + f.vel.z * nz) / l; if (d < 0) { f.vel.x -= 1.5 * d * nx / l; f.vel.z -= 1.5 * d * nz / l; } }
      const gy = G.ground(f.pos.x, f.pos.z) + .03; if (f.pos.y < gy) { f.pos.y = gy; if (f.vel.y < -1.2) G.sfx('land', f.pos, { loud: .25, pitch: 2 }); f.vel.y = f.vel.y < -1 ? -f.vel.y * .38 : 0; f.vel.x *= .6; f.vel.z *= .6; f.spin *= .5; spark(f.pos, 8); if (f.vel.lengthSq() < .06) { f.rest = true; s.mesh.rotation.x = Math.PI / 2; } } s.mesh.rotation.x += f.spin * dt; }
    const k = smooth(0, 1.5, f.life), fl = .8 + Math.random() * .4; s.mesh.position.copy(f.pos); s.glow.position.copy(f.pos); s.glow.scale.setScalar((1.1 + .5 * fl) * (.4 + .6 * k)); s.light.pos.set(f.pos.x, f.pos.y + .35, f.pos.z); s.light.power = k * lerp(13, 46, smooth(2, 18, f.pos.distanceTo(G.camera.position))); s.smoke.visible = f.rest; s.smoke.position.copy(f.pos); s.smoke.material.uniforms.uA.value = .5 * k * smooth(12, 9, f.life); if (Math.random() < dt * 26) spark(f.pos, 1 + Math.random() * 3); if ((f.snd = (f.snd || 0) - dt) < 0) { f.snd = 1.1; G.sfx('flareburn', f.pos, { loud: .5 }); } }
}

// ---------------------------------------------------------------- fuse boxes and pickups
let boxGeo1;
function makeBoxGeo() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x8c8c8c, roughness: .72, metalness: .25 }), B = new Batch(mat, Infinity), cube = new THREE.BoxGeometry(1, 1, 1), b = (x, y, z, sx, sy, sz, c, rx = 0, ry = 0, rz = 0) => B.add(cube, M(x, y, z, sx, sy, sz, rx, ry, rz), c), cyl = new THREE.CylinderGeometry(1, 1, 1, 10), cy = (x, y, z, r, h, c, rx = 0, rz = 0) => B.add(cyl, M(x, y, z, r, h, r, rx, 0, rz), c);
  b(0, .09, 0, .95, .18, .6, 0x5b5c57); b(0, .8, -.17, .8, 1.28, .06, 0x4c5a50); b(-.385, .8, 0, .04, 1.28, .4, 0x4c5a50); b(.385, .8, 0, .04, 1.28, .4, 0x465349); b(0, 1.45, .02, .92, .05, .52, 0x3a443d, .06); b(0, .19, 0, .8, .05, .4, 0x38413a);
  b(-.72, .8, .33, .7, 1.22, .035, 0x53635a, 0, -1.15 + Math.PI / 2 + .3); b(-.6, .9, .27, .16, .2, .045, 0xb08d1e, 0, -1.15 + Math.PI / 2 + .3); // open door with a warning plate
  b(0, 1.2, -.11, .6, .26, .07, 0x1d2022); b(0, .62, -.11, .62, .5, .05, 0x24282a); for (let i = 0; i < 3; i++) { cy(-.2 + i * .2, 1.2, -.05, .035, .16, i === 1 ? 0x6b2018 : 0x8a7a55); b(-.2 + i * .2, .7, -.06, .1, .22, .06, 0x3b3f40); } b(0, .93, -.06, .1, .035, .07, 0x9a6b35); b(0, .78, -.05, .2, .05, .08, 0x101314); // clips that hold the fuse
  for (let i = 0; i < 4; i++) cy(-.24 + i * .16, .35, -.06, .014, .36, [0x6e1d14, 0x23292b, 0x8a7a30, 0x23292b][i], .1, (i - 1.5) * .13); cy(.3, 1.9, -.12, .028, .95, 0x3e4644); cy(.3, 2.38, 0, .022, .3, 0x3e4644, Math.PI / 2);
  const g = new THREE.Group(); return B.build(g)[0];
}
function makeBox() {
  const g = new THREE.Group(), body = boxGeo1 ? boxGeo1.clone() : (boxGeo1 = makeBoxGeo()); body.matrixAutoUpdate = true; g.add(body);
  const fuse = new THREE.Mesh(new THREE.CapsuleGeometry(.045, .14, 4, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, .35), fog: false })); fuse.position.set(0, .86, .02); g.add(fuse);
  const stickM = new THREE.Mesh(flareGeo, sticks[0].mesh.material); stickM.rotation.set(1.35, 0, .5); stickM.scale.setScalar(1.3); stickM.position.set(.35, .05, .85); g.add(stickM);
  const gl = glow(new THREE.Color(3.4, .42, .15), 2.4); gl.position.set(.35, .16, .97); g.add(gl); const s = smokeMesh(74, 15); G.scene.add(g);
  const bx = { g, fuse, glow: gl, smoke: s, pos: new THREE.Vector3(), fire: new THREE.Vector3(), taken: false, fade: 1, light: { pos: new THREE.Vector3(), color: 0xff2a12, power: 70, dist: 42, flicker: .4, on: true } }; G.lights.push(bx.light); return bx;
}
// Four boxes: one close to the start, the rest further and further north, on different sides of the city.
function placeFuses() {
  let list = G.fuseSpots.map(at).filter(s => isFinite(s.x)); if (list.length < 4) { list = []; for (const x of [-2, -1, 1, 2]) for (const z of [2, 1, 0, -1, -2, -3]) list.push({ x: x * P + 10, z: z * P + 10 }); }
  // the first one should be about a minute's walk away: if the city has no spot there, take a clear piece of sidewalk
  const near = s => { const d = Math.hypot(s.x - START.x, s.z - START.z); return d > 66 && d < 94 && s.z < START.z - 30; };
  if (!list.some(near)) { const own = []; for (let z = 138; z > 116; z -= 2.5) for (const x of [-9.9, 9.9]) { const o = { x, z }; if (near(o) && !collide({ x, z }, 1.3)) own.push(o); } for (const o of own) list.push(o); near.own = own; }
  const got = []; const choose = score => { let b = null, bs = 1e9; for (const s of list) { if (got.includes(s)) continue; const k = score(s) + Math.random() * 22; if (k < bs) { bs = k; b = s; } } got.push(b); };
  choose(s => Math.abs(Math.hypot(s.x - START.x, s.z - START.z) - 80) * 2 + Math.max(0, s.z - 160) * 2);
  for (const z of [55, -55, -165]) choose(s => { let near = 1e9; for (const g of got) near = Math.min(near, Math.hypot(s.x - g.x, s.z - g.z)); if (near < 40) return 1e4; const last = got[got.length - 1]; return Math.abs(s.z - z) + Math.max(0, 105 - near) * 2 + Math.max(0, near - 170) * .8 + (Math.sign(s.x) === Math.sign(last.x) ? 25 : 0) + Math.max(0, Math.abs(s.x) - 130) * .5; });
  got.forEach((s, i) => { const b = boxes[i], y = G.ground(s.x, s.z), yaw = s.yaw ?? s.ry ?? (Math.abs(s.x - Math.round(s.x / P) * P) < Math.abs(s.z - Math.round(s.z / P) * P) ? (s.x > Math.round(s.x / P) * P ? -Math.PI / 2 : Math.PI / 2) : s.z > Math.round(s.z / P) * P ? Math.PI : 0); b.pos.set(s.x, y, s.z); b.g.position.copy(b.pos); b.g.rotation.y = yaw; b.fire.set(.35, .14, .97).applyAxisAngle(UP, yaw).add(b.pos); b.light.pos.copy(b.fire); b.light.pos.y += .95; b.light.on = true; b.light.power = 70; b.light.dist = 42; b.smoke.position.copy(b.fire); b.taken = false; b.fade = 1; b.g.visible = b.smoke.visible = b.fuse.visible = b.glow.visible = true; });
}
function updateBoxes(dt) {
  const p = G.player; for (const b of boxes) { if (!b.g.visible) continue; const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z); b.fade = damp(b.fade, b.taken ? 0 : 1, .5, dt); b.smoke.material.uniforms.uA.value = b.fade * smooth(3, 16, d) * lerp(.4, 1, smooth(18, 90, d)) * (G.state === 'menu' ? .8 * smooth(70, 150, d) : 1); b.smoke.visible = b.fade > .02; b.glow.scale.setScalar((2 + Math.random() * .7) * (.15 + .85 * b.fade)); b.light.power = lerp(.1, 1, b.fade) * lerp(7, 64, smooth(2, 32, d)); if (b.fade < .03) b.light.on = b.glow.visible = false; if (d < 60 && Math.random() < dt * 24 * b.fade) spark(b.fire, 2);
    if (b.taken) continue; if (d < 30 && (b.snd = (b.snd || 0) - dt) < 0) { b.snd = 1.2; G.sfx('flareburn', b.fire, { loud: .6 }); }
    if (d < 4 && !G.story) G.interact.push({ pos: b.pos, r: 2.7, label: 'Take the fuse', hold: 1.2, priority: 3, run: () => takeFuse(b) }); }
  if (pickups) for (let i = 0; i < pickups.list.length; i++) { const s = pickups.list[i]; if (s.taken) continue; const d = Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z); if (d < 3) G.interact.push({ pos: s.pos, r: 2.3, label: 'Take the flare', hold: 0, priority: 1, run: () => { s.taken = true; drawPickups(); p.flares++; G.sfx('pickup', null, {}); G.say('Flare picked up.'); } }); }
}
// Story mode places the boxes itself: closed until the chapter asks for one.
G.boxAt = (i, x, z, yaw) => { const b = boxes[i], y = G.ground(x, z); b.pos.set(x, y, z); b.g.position.copy(b.pos); b.g.rotation.y = yaw; b.fire.set(.35, .14, .97).applyAxisAngle(UP, yaw).add(b.pos); b.light.pos.copy(b.fire); b.light.pos.y += .95; b.light.on = true; b.light.power = 70; b.light.dist = 42; b.smoke.position.copy(b.fire); b.taken = false; b.fade = 1; b.g.visible = b.smoke.visible = b.glow.visible = true; b.fuse.visible = false; return b; };
G.boxLit = i => { const b = boxes[i]; b.fuse.visible = true; spark(b.fire, 20, 4, 2.4); };
function hideBoxes() { for (const b of boxes) { b.g.visible = b.smoke.visible = b.glow.visible = b.light.on = false; } }
function takeFuse(b) {
  const p = G.player; b.taken = true; b.fuse.visible = false; p.fuses++; spark(b.fire, 20, 4, 2.4); G.sfx('fuse', b.pos, { loud: 1 }); G.shake = Math.max(G.shake, .25); nightGoal = p.fuses * .22 + .1; G.director?.populate(); setTimeout(() => G.state === 'play' && G.sfx('siren', w.set(p.pos.x, 30, p.pos.z - 160), { loud: .9, dist: 600 }), 900); G.say(p.fuses < 4 ? `Fuse ${p.fuses} of 4. It gets darker.` : 'All 4 fuses. Go north to the bridge gate.', 5); G.did?.('fuse');
}
function makePickups() { const geo = new THREE.CylinderGeometry(.03, .03, .34, 8).rotateZ(Math.PI / 2), list = G.flareSpots.slice(0, 40).map(s => { const a = at(s); return { pos: new THREE.Vector3(a.x, G.ground(a.x, a.z) + .05 + (a.y > .3 ? a.y : 0), a.z), taken: false }; }); if (!list.length) return; pickups = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xa51d12, roughness: .6, emissive: 0x3a0803 }), list.length); pickups.list = list; pickups.frustumCulled = false; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(list.length * 3), 3)); pickDots = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(1.6, .2, .1), size: .55, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); pickDots.material.defines = { FOGADD: 1 }; pickDots.frustumCulled = false; G.scene.add(pickups, pickDots); }
function drawPickups() { if (!pickups) return; const a = pickDots.geometry.attributes.position; pickups.list.forEach((s, i) => { const y = s.taken ? -50 : s.pos.y; pickups.setMatrixAt(i, M(s.pos.x, y, s.pos.z, 1, 1, 1, 0, i * 2.4, 0)); a.setXYZ(i, s.pos.x, y + .1, s.pos.z); }); pickups.instanceMatrix.needsUpdate = a.needsUpdate = true; }

// ---------------------------------------------------------------- the gate and the end
let nightGoal = .1, alarmT = 0, huntT = 0; const gateP = new THREE.Vector3(5.5, 0, BRIDGE_Z + 3);
export function gatePos() { const g = G.gateBox; if (g) { const a = at(g); gateP.set(a.x, 0, a.z); } return gateP; }
G.gatePos = gatePos;
function updateGate(dt) {
  if (G.story) return; // chapter 6 runs the gate itself
  const p = G.player, g = gatePos(), d = Math.hypot(g.x - p.pos.x, g.z - p.pos.z);
  if (!G.gateOpen && d < 5) {
    const filled = G.gateFilled || 0;
    if (filled < 4) { if (p.fuses > filled) G.interact.push({ pos: g, r: 3, label: `Put in fuse ${filled + 1} of 4`, hold: .8, chain: true, priority: 4, run: () => { G.gateFilled = filled + 1; G.sfx('fuse', g, { pitch: .9 + filled * .1 }); G.shake = Math.max(G.shake, .12); } }); else G.interact.push({ pos: g, r: 3, label: `Needs ${4 - filled} more ${filled === 3 ? 'fuse' : 'fuses'}`, off: true, priority: 0 }); }
    else G.interact.push({ pos: g, r: 3, label: 'Pull the lever', hold: 1, priority: 4, run: openGate });
  }
  if (!G.finale) return; G.gateT = (G.gateT || 0) + dt;
  if (G.gateT < 40 && (alarmT -= dt) < 0) { alarmT = 12; G.sfx('siren', g, { pitch: 1.3, loud: 1, dist: 400 }); }
  // everything that is free to hunt keeps coming
  if ((huntT -= dt) < 0) { huntT = 1.5; const near = G.beasts.filter(b => b.def.kind === 'hunter' && b.mem.s === 'roam' && (b.mem.cool || 0) <= 0).sort((a, b) => a.dist - b.dist).slice(0, 3); for (const b of near) { b.mem.s = 'notice'; b.mem.nt = .3; } }
  if (p.pos.z < BRIDGE_END + 15 && active()) { G.state = 'won'; G.sfx('ui', null, {}); G.onEnd?.(true); }
}
function openGate() {
  G.gateOpen = true; G.finale = true; G.gateT = 0; alarmT = huntT = 0; G.shake = .6; G.staticFx = Math.max(G.staticFx, .35); G.player.stamina = 1; G.say('The gate is opening. They all heard it. Run.', 6);
  let n = 0; for (const b of G.beasts) if (b.def.kind === 'hunter' && b.dist > 95 && !b.def.stay && n < 4) { n++; const s = spot(45, 80); b.place(s.x, 0, s.z); b.mem = {}; }
}

// ---------------------------------------------------------------- hiding
let hideT = 0, hunter = null, warned = false, back = new THREE.Vector3();
function hide(c) { const p = G.player; back.copy(p.pos); p.hidden = c; p.vel.set(0, 0, 0); p.crouch = false; hideT = 0; hunter = null; warned = false; p.yaw = Math.round((p.yaw - (c.yaw || 0)) / Math.PI) * Math.PI + (c.yaw || 0); p.pitch = 0; G.sfx('door', c.pos, {}); G.did?.('hide'); }
function unhide() { const p = G.player; G.sfx('door', p.hidden.pos, {}); p.hidden = null; p.pos.copy(back); collide(p.pos, .4); }
function updateHide(dt) {
  const p = G.player;
  if (!p.hidden) { if (!p.car && G.hideCars) for (const c of G.hideCars) { const a = at(c), d = Math.hypot(a.x - p.pos.x, a.z - p.pos.z); if (d < 3.4) G.interact.push({ pos: a, r: 3.1, label: 'Hide in the car', hold: .25, priority: 0, run: () => hide({ pos: a, yaw: c.yaw || 0, eye: c.eye }) }); } return; }
  const h = p.hidden; hideT += dt; p.pos.set(h.pos.x, h.pos.y || 0, h.pos.z); G.interact.push({ pos: h.pos, r: 5, label: 'Get out', hold: 0, priority: 9, run: unhide });
  if (hideT < 20) return;
  if (!hunter) { let bd = 150; for (const b of G.beasts) if (b.def.kind === 'hunter' && b.visible && b.dist < bd && b.mem.s !== 'flee') { bd = b.dist; hunter = b; } if (hunter) G.say('Something is coming to look in the cars.', 4); else { hideT = 12; return; } }
  // lead it here through its own patrol, a few metres at a time
  const b = hunter, m = b.mem; if (G.flares.length && m.s === 'flee') { hunter = null; hideT = 6; return; } if (b.dist > 3.2) { navDir(b.pos, v); const lane = m.lane ?? (m.lane = 0); m.node = { x: (b.pos.x + v.x * 6 - lane) / P, z: (b.pos.z + v.z * 6 - lane) / P }; m.s = 'roam'; m.cool = 1; if (b.dist > 8) { b.pos.addScaledVector(v, 2.2 * dt); collide(b.pos, .5); } b.near = 0; }
  else { b.near = (b.near || 0) + dt; m.node = { x: b.pos.x / P, z: b.pos.z / P }; b.target.copy(G.camera.position); b.reach = damp(b.reach, smooth(1.5, 4, b.near), 4, dt); if (!warned) { warned = true; G.sfx(b.def.voice || 'breath', b.pos, { loud: 1, pitch: .8 }); G.sfx('heartbeat', null, {}); } G.shake = Math.max(G.shake, .05 * b.near); if (b.near > 4) { b.near = 0; G.sfx('window', h.pos, { loud: 1 }); unhide(); hunter = null; G.hurt(1, b); } }
}

// ---------------------------------------------------------------- damage and death
let safe = 0, hurtAgo = 99, dieT = 0, killer = null; const from = new THREE.Vector3(), fromQ = new THREE.Quaternion(), toQ = new THREE.Quaternion(), hp = new THREE.Vector3(), hd = new THREE.Vector3(), mtx = new THREE.Matrix4();
function hurt(n = 1, b = null) {
  const p = G.player; if (!active() || safe > 0 && !G.forceHurt || p.hidden || !G.story && G.runTime < 30) return; safe = p.fuses < 2 ? 7 : p.fuses < 4 ? 5 : 3.5; // time to get away after a hit, shorter as the night goes on
   G.shake = 1;
  if (p.car && p.car.cond > 0) { const c = p.car; c.cond = Math.max(0, c.cond - .2 * n); G.sfx('crash', c.pos || p.pos, { loud: .8 }); G.hurtFx = Math.max(G.hurtFx, .3); return; }
  p.hp -= n; hurtAgo = 0; regen = 0; G.hurtFx = 1; G.sfx('hit', null, { loud: 1 }); if (b) { v.set(p.pos.x - b.pos.x, 0, p.pos.z - b.pos.z); if (v.lengthSq() < .01) v.set(0, 0, 1); p.vel.addScaledVector(v.normalize(), 7); } G.did?.('hurt'); if (p.hp <= 0) die(b);
}
G.hurt = hurt; let regen = 0;
function die(b) {
  const p = G.player; if (p.car) { const c = p.car; p.car = null; if ('driven' in c) c.driven = false; } p.hp = 0; G.state = 'dying'; dieT = 0; killer = b; G.killer = b?.def || null; from.copy(G.camera.position); fromQ.copy(G.camera.quaternion); G.prompt = null; stick.x = stick.y = 0; keys.clear(); hand.visible = false;
  if (b) { b.setVisible(true); b.hunting = true; b.dead = true; b.vel.set(0, 0, 0); b.timeScale = Math.max(b.timeScale, .8); } document.exitPointerLock?.(); lockWanted = false; G.sfx('death', null, { loud: 1 }); if (b) G.sfx(b.def.voice || 'screech', null, { loud: 1, pitch: 1.1 });
}
function dying(dt) {
  const cam = G.camera; dieT += dt; const t = dieT, u = smooth(.05, .5, t), b = killer;
  if (b && b.ready) {
    b.headPos(hp); b.headDir(hd).normalize(); const R = Math.max(b.tpl.headR * b.scale, .09); if (!isFinite(hd.x) || hd.lengthSq() < .5) hd.set(0, 0, 1); b.target.copy(cam.position); b.reach = 1; b.mem.pose ??= null;
    const d = R * lerp(4.4, 2.5, smooth(.4, 2.4, t)) + .1; v.copy(hp).addScaledVector(hd, d); v.y = Math.max(v.y, .25); const sh = (.012 + .05 * smooth(.3, 2.2, t)) * Math.min(R * 4, 3); w.set(Math.sin(t * 61) + Math.sin(t * 97), Math.sin(t * 71 + 1) + Math.sin(t * 113), 0).multiplyScalar(sh * .5); cam.position.lerpVectors(from, v, u).add(w); mtx.lookAt(cam.position, hp, UP); toQ.setFromRotationMatrix(mtx); cam.quaternion.slerpQuaternions(fromQ, toQ, clamp(u * 1.6)); cam.rotateZ(Math.sin(t * 43) * .05 * u + .12 * u);
    w.set(.35, -.5, .25).multiplyScalar(R * 2).applyQuaternion(cam.quaternion); torch.position.copy(cam.position).add(w); torch.target.position.copy(hp); torch.target.updateMatrixWorld(); torch.shadow.autoUpdate = true; const D = torch.position.distanceTo(hp); torch.intensity = u * 2.6 * Math.pow(Math.max(D, .2), 1.55) * (G.calm ? .95 : .7 + .5 * Math.random());
  } else { const p = G.player; cam.position.lerpVectors(from, v.set(from.x, p.pos.y + .25, from.z), smooth(0, .8, t)); e.set(-.1, p.yaw, smooth(0, .8, t) * 1.3); cam.quaternion.setFromEuler(e); }
  G.shake = .6; G.staticFx = Math.max(G.staticFx, smooth(1.3, 2.5, t)); G.hurtFx = Math.max(G.hurtFx, .45); G.blackout = smooth(2.25, 2.6, t); if (t >= 2.6) { G.state = 'dead'; G.sfx('static', null, { loud: .5 }); torch.intensity = 0; G.onEnd?.(false); }
}

// ---------------------------------------------------------------- choosing and using things (last frame's list, so every module has had its say)
let holdT = 0, holdOn = null, armed = true;
function useThings(dt) {
  const p = G.player, i = G.input; let b = null, bs = 1e9; if (!i.use) armed = true;
  for (const it of G.interact) { const a = it.pos || p.pos, dx = a.x - p.pos.x, dz = a.z - p.pos.z, d = Math.hypot(dx, dz); if (d > (it.r || 2.4)) continue; let s = d - (it.priority || 0) * 4; if (d > 1 && !p.car && !p.hidden) { const f = (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d; if (f < -.35) continue; s += (1 - f) * 2.5; } if (s < bs) { bs = s; b = it; } }
  G.interact.length = 0; if (!b) { G.prompt = null; holdT = 0; holdOn = null; return; }
  if (holdOn !== b.label) { holdOn = b.label; holdT = 0; } let run = false;
  if (b.off || !b.run) { G.prompt = { label: b.label, off: true, k: 0 }; return; }
  if (b.hold > 0) { if (i.use && armed) { holdT += dt; if (holdT >= b.hold) { run = true; holdT = 0; if (!b.chain) armed = false; } } else holdT = Math.max(0, holdT - dt * 3); i.usePressed = false; }
  else if (i.usePressed) { run = true; armed = false; i.usePressed = false; }
  G.prompt = { label: b.label, hold: b.hold > 0, k: b.hold > 0 ? clamp(holdT / b.hold) : 0 }; if (run) { G.prompt = null; holdOn = null; try { b.run(); } catch (er) { console.error('interact ' + b.label, er); } }
}

// ---------------------------------------------------------------- build and reset
export function buildPlayer() {
  glowTex = glowTexture(); makeSparks(); makeHand(); for (let i = 0; i < 5; i++) sticks.push(makeStick()); for (let i = 0; i < 4; i++) boxes.push(makeBox()); makePickups(); drawPickups(); G.fuseBoxes = boxes; bindInput();
  const p = G.player; p.pos.set(START.x, 0, START.z); placeFuses(); G.night = nightGoal = .1; placeCamera(0, 0);
}
// A fresh run. Leaves G.state alone: the caller decides between menu and play.
export function resetRun() {
  const p = G.player; Object.assign(p, { yaw: 0, pitch: 0, hp: 3, stamina: 1, noise: 0, crouch: false, sprint: false, light: true, hidden: null, car: null, flares: 3, gas: 0, fuses: 0, grounded: true, eye: 1.68 }); p.pos.set(START.x, G.ground(START.x, START.z), START.z); p.vel.set(0, 0, 0);
  G.gateOpen = false; G.finale = false; G.gateFilled = 0; G.gateT = 0; G.night = nightGoal = .1; G.fear = 0; G.runTime = 0; G.staticFx = G.hurtFx = G.shake = G.blackout = 0; G.killer = killer = null; hunter = null; safe = 0; hurtAgo = 99; tired = false; lag.set(0, 0, -1); G.seen.clear(); G.interact.length = 0; G.prompt = null; keys.clear(); stick.x = stick.y = 0; stick.run = stick.use = stick.brake = false;
  for (const s of sticks) hideStick(s); G.flares.length = 0; if (pickups) { for (const s of pickups.list) s.taken = false; drawPickups(); } if (G.story) hideBoxes(); else placeFuses(); G.mods?.cars?.resetCars?.(); G.director?.clearBeasts(); if (!G.story) G.director?.populate(); placeCamera(0, 0);
}
G.resetRun = resetRun;

// ---------------------------------------------------------------- every frame
let stepD = 0, tired = false, breathe = 0, side = 1;
function placeCamera(dt, moving) {
  const p = G.player, cam = G.camera, h = p.hidden; breathe += dt * (1 + (1 - p.stamina) * 2.2); const br = Math.sin(breathe * 1.5) * (.006 + (1 - p.stamina) * .016);
  if (h) { const y = h.eye || h.pos; cam.position.set(y.x, (h.eye ? y.y : (y.y || 0) + 1.06) + br * .5, y.z); } else cam.position.set(p.pos.x, p.pos.y + p.eye + br + Math.abs(Math.cos(bobT)) * bobA * -.9, p.pos.z);
  const s = G.shake * G.shake * .5 + G.shake * .25, t = G.t; if (!h) { const sx = Math.sin(bobT) * bobA * .6; cam.position.x += Math.cos(p.yaw) * sx; cam.position.z -= Math.sin(p.yaw) * sx; }
  e.set(p.pitch + br * .35 + s * .05 * (Math.sin(t * 47) + Math.sin(t * 71)), p.yaw + s * .045 * Math.sin(t * 53 + 1), -(p.lean || 0) + Math.sin(bobT) * bobA * .12 + s * .05 * Math.sin(t * 61)); cam.quaternion.setFromEuler(e);
}
export function updatePlayer(dt) {
  const p = G.player; readInput(); if (G.frozen) { const i = G.input; i.f = i.b = i.l = i.r = 0; i.run = false; i.use = i.usePressed = false; } safe -= dt; updateSparks(dt);
  if (G.state === 'dying') { G.interact.length = 0; dying(dt); updateFlares(dt); return; }
  if (!active()) { G.interact.length = 0; hand.visible = false; torch.intensity = 0; torch.shadow.autoUpdate = false; if (G.state === 'menu') updateBoxes(dt); G.interact.length = 0; updateFlares(dt); return; }
  G.runTime = (G.runTime || 0) + dt; hurtAgo += dt; if (!G.story) G.night = G.night < nightGoal ? Math.min(nightGoal, G.night + dt * .022) : G.night; useThings(dt); const i = G.input;
  if (p.hp < 3 && hurtAgo > 14 && (regen += dt) > 9) { regen = 0; p.hp++; }
  if (p.hp === 1) G.hurtFx = Math.max(G.hurtFx, .24 + .06 * Math.sin(G.t * 5));
  if (p.hidden) { bobA = damp(bobA, 0, 8, dt); p.noise = 1; p.sprint = false; p.stamina = Math.min(1, p.stamina + dt / 5); placeCamera(dt, 0); }
  else if (G.climb) { const c = G.climb, go = (i.f - i.b) * c.speed * dt; c.y = clamp(c.y + go, c.y0, c.y1); c.k = (c.y - c.y0) / (c.y1 - c.y0); p.pos.set(c.x, c.y, c.z); p.vel.set(0, 0, 0); p.eye = 1.5; p.yaw = c.yaw + clamp(angDiff(c.yaw, p.yaw), -1.1, 1.1); bobA = .02; bobT += Math.abs(go) * 4; stepD += Math.abs(go); if (stepD > .45) { stepD = 0; G.sfx('ladder', null, { loud: .5, pitch: .92 + Math.random() * .16 }); } p.noise = 3; placeCamera(dt, 0); }
  else if (p.car) { p.yaw = angDiff(0, p.yaw); if ((lookAge += dt) > 1.6 && Math.abs(p.car.speed || 0) > 2) { p.yaw = damp(p.yaw, 0, 2.5, dt); p.pitch = damp(p.pitch, -.03, 2, dt); } p.sprint = false; p.crouch = false; p.eye = 1.25; bobA = 0; p.stamina = Math.min(1, p.stamina + dt / 5); }
  else {
    let x = i.r - i.l, y = i.f - i.b; const m = Math.hypot(x, y), mag = Math.min(m, 1); if (m > 0) { x *= mag / m; y *= mag / m; }
    const want = i.run && y > .25 && mag > .4 && !tired; if (want && p.crouch) p.crouch = false; p.sprint = want; if (want) { p.stamina = Math.max(0, p.stamina - dt / (G.finale ? 13 : 7)); if (p.stamina <= 0) tired = true; } else p.stamina = Math.min(1, p.stamina + dt / (mag > .1 ? 7 : 4.5)); if (tired && p.stamina > .3) tired = false;
    const sp2 = p.crouch ? 1.8 : want ? 6.8 : 3.6, k = y < 0 ? .75 : 1, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), tx = (-sn * y + cs * x) * sp2 * k, tz = (-cs * y - sn * x) * sp2 * k, a = safe > 1.5 ? 3 : 10; p.vel.x = damp(p.vel.x, tx, a, dt); p.vel.z = damp(p.vel.z, tz, a, dt);
    const ox = p.pos.x, oz = p.pos.z; p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt; collide(p.pos, .38, 99, p.pos.y + .35); fence(p.pos); const gy = G.ground(p.pos.x, p.pos.z); p.pos.y = damp(p.pos.y, gy, 14, dt); const go = Math.hypot(p.pos.x - ox, p.pos.z - oz), spd = go / Math.max(dt, .001);
    p.eye = damp(p.eye, p.crouch ? 1.02 : 1.68, 9, dt); p.lean = damp(p.lean || 0, x * .018, 6, dt); const stride = p.crouch ? 1.3 : want ? 2.35 : 1.65; bobT += go / stride * Math.PI; bobA = damp(bobA, clamp(spd / 3.6) * (p.crouch ? .035 : want ? .085 : .045), 8, dt); stepD += go; if (stepD > stride) { stepD = 0; side = -side; G.sfx(Math.abs(gy) < .02 ? 'stepwet' : 'step', null, { loud: p.crouch ? .18 : want ? .75 : .42, pitch: .95 + Math.random() * .1 }); if (want) G.shake = Math.max(G.shake, .05); }
    p.noise = damp(p.noise, spd < .4 ? 1 : p.crouch ? 3 : want ? 26 : 11, 8, dt); if (want && spd > 4) G.did?.('run'); if (spd > 1) G.did?.('walk'); placeCamera(dt, spd);
  }
  updateHide(dt); updateBoxes(dt); updateGate(dt); updateFlares(dt); updateTorch(dt);
}
// Last line of defence at the edges of the world, in case a wall is missing.
function fence(p) { if (G.inside) return; if (p.z < BRIDGE_Z + .5) { if (!G.gateOpen && p.z > BRIDGE_Z - 20 && !G.gateBox) p.z = BRIDGE_Z + .5; else p.x = clamp(p.x, -7, 7); } p.x = clamp(p.x, -L - 11, L + 11); p.z = Math.min(p.z, L + 11); if (p.z < BRIDGE_Z - 4 && Math.abs(p.x) > 7) p.x = Math.sign(p.x) * 7; }
