// Dead cars, driveable cars, gas cans. Cars face -z at yaw 0 (same convention as the player): forward = (-sin yaw, 0, -cos yaw).
import { THREE, G, U, P, L, ROAD, BRIDGE_Z, BRIDGE_END, clamp, lerp, damp, smooth, angDiff, rng, roadOff, solidsNear, collide, Batch, boxGeo, M } from './core.js';
import { TYPES, along, Build, wheel, carGeo, ROLE, PAINT, addCar, One, canvas, materials, mBody, mGlass, mCock } from './carbody.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = rng(7741), TAU = Math.PI * 2;

// ---------------------------------------------------------------- sprites: glows (additive) and smoke (solid) in a single draw call
const NS = 260, sp = { n: 0, p: new Float32Array(NS * 3), c: new Float32Array(NS * 4), s: new Float32Array(NS) }; let spMesh;
function sprite(x, y, z, size, r, g, b, a = 0) { if (sp.n >= NS) return; const i = sp.n++; sp.p[i * 3] = x; sp.p[i * 3 + 1] = y; sp.p[i * 3 + 2] = z; sp.c[i * 4] = r; sp.c[i * 4 + 1] = g; sp.c[i * 4 + 2] = b; sp.c[i * 4 + 3] = a; sp.s[i] = size; }
const puffs = []; // {x,y,z,vx,vy,vz,life,age,size,k}
function puff(x, y, z, k = .1, size = .5, up = 1.3, life = 2.6) { if (puffs.length > 110) puffs.shift(); puffs.push({ x, y, z, vx: (Math.random() - .5) * .6 + .3, vy: up * (.7 + Math.random() * .6), vz: (Math.random() - .5) * .6, life, age: 0, size, k }); }
function buildSprites() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(sp.p, 3)); g.setAttribute('col', new THREE.BufferAttribute(sp.c, 4)); g.setAttribute('size', new THREE.BufferAttribute(sp.s, 1));
  spMesh = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uS: { value: 400 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute vec4 col; attribute float size; uniform float uS; varying vec4 vC; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; float d=-m.z; gl_PointSize=min(size*uS/max(d,.1),900.); float f=exp(-d*(col.a>0.?.02:.011)); vC=vec4(col.rgb*f,col.a*f*smoothstep(.3,2.,d)); if(col.a>0.) vC.rgb*=smoothstep(.3,2.,d); }',
    fragmentShader: 'varying vec4 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=length(p); if(r>1.) discard; float s=1.-r; if(vC.a>0.){ float n=.78+.22*sin(p.x*5.+vC.r*90.)*sin(p.y*4.+vC.g*70.); s=smoothstep(0.,.8,s)*n; gl_FragColor=vec4(vC.rgb*vC.a*s,vC.a*s); } else { s=s*s*s*.7+.9*smoothstep(.86,1.,s); gl_FragColor=vec4(vC.rgb*s,0.); } }' }));
  spMesh.frustumCulled = false; spMesh.renderOrder = 6; G.scene.add(spMesh);
}

// ---------------------------------------------------------------- placing things
const XZ = s => ({ x: s.pos ? s.pos.x : s.x, z: s.pos ? s.pos.z : s.z, yaw: s.yaw ?? s.ry ?? s.rot ?? s.angle, s });
const clearAt = (x, z, yaw, len, r = 1, own) => { for (const k of [-1, -.5, 0, .5, 1]) { const px = x - Math.sin(yaw) * k * (len / 2 - r * .7), pz = z - Math.cos(yaw) * k * (len / 2 - r * .7); for (const s of solidsNear(px, pz)) if (s !== own && s.h > .3 && !(s.y0 > 1.8) && px > s.x0 - r && px < s.x1 + r && pz > s.z0 - r && pz < s.z1 + r) return false; } return true; };
const extent = (yaw, hl, hw) => { const s = Math.abs(Math.sin(yaw)), c = Math.abs(Math.cos(yaw)); return [s * hl + c * hw, c * hl + s * hw]; };
const taken = []; // placed cars {x,z,x0,x1,z0,z1}
// Would a car here leave at least 4.6 m of the street open?
function leavesLane(c) { for (const [a, b] of [['x', 'z'], ['z', 'x']]) { const off = roadOff(c[a]); if (Math.abs(off) > ROAD + .5 || Math.abs(roadOff(c[b])) < ROAD && a === 'z') continue; const mid = c[a] - off, iv = [[c[a + '0'] - mid, c[a + '1'] - mid]]; for (const o of taken) if (Math.abs(o[b] - c[b]) < 7.5 && Math.abs(o[a] - mid) < 10) iv.push([o[a + '0'] - mid, o[a + '1'] - mid]); iv.sort((p, q) => p[0] - q[0]); let e = -7.5, gap = 0; for (const [p, q] of iv) { gap = Math.max(gap, p - e); e = Math.max(e, q); } if (Math.max(gap, 7.5 - e) < 4.6) return false; } return true; }
function fallbackSpots(n) { const o = []; for (let i = 0; i < n * 5 && o.length < n; i++) { const k = Math.floor(R() * 9) - 4, side = R() < .5 ? -1 : 1, t = R.range(-L + 6, L - 6); if (Math.abs(roadOff(t)) < 11) continue; const askew = R() < .22, off = askew ? side * R.range(3, 5.5) : side * 6.5, yaw = (side > 0 ? 0 : Math.PI) + (askew ? R.range(-.8, .8) : R.range(-.05, .05)); o.push(R() < .5 ? { x: k * P + off, z: t, yaw } : { x: t, z: k * P + off, yaw: yaw + Math.PI / 2 }); } return o; }
// Driveable cars: wanted places; the first two are close to the start.
const DRIVE = [['sedan', 4.4, 181, .12], ['hatch', 25, 177.5, -Math.PI / 2], ['pickup', -61.5, 118, 0], ['van', 62, 92, Math.PI], ['sedan', -119, 20, .1], ['hatch', 120, 8, Math.PI], ['pickup', 3.6, 40, 0], ['sedan', 26, -119, Math.PI / 2], ['hatch', -40, -177, -Math.PI / 2]];
// Story cars: kept out of sight until G.placeCar asks for one. They never appear in free roam.
for (const n of ['sedan', 'hatch', 'sedan']) DRIVE.push([n, 0, 0, 0, true]);
const KEEP = [[26, 179, 1.57], [-121, 104, 0]]; // no wrecks where a chapter parks its car
const DPAINT = { sedan: [0x8d3a26, 0x4d6a72, 0x8f8b78], hatch: [0xa08a3c, 0x7f8c86, 0x6b3a34], pickup: [0x3f6068, 0x8a5a30], van: [0xa5a292] };

let wrecks = []; // merged dead cars, one mesh per part of town
export function buildCars() {
  materials(); buildSprites(); G.interact = G.interact || []; G.hideCars = G.hideCars || []; G.gasStations = G.gasStations || [];
  buildDriveable();
  // wreck designs: three states of decay for each type
  const protos = []; for (const n of ['sedan', 'hatch', 'pickup', 'van']) { const seed = rng(n.length * 977 + 5);
    protos.push({ n, hide: true, g: carGeo(n, { smash: .45, dents: 2, flat: true, steer: .3, rand: seed }) }, { n, hide: true, g: carGeo(n, { door: -1, smash: .7, dents: 4, flat: true, steer: -.45, hood: n !== 'van', rand: seed }) }, { n, hide: false, g: carGeo(n, { door: n === 'van' ? 0 : 1, smash: .95, crush: n === 'van' ? .5 : .72, dents: 7, flat: true, steer: .2, rand: seed }) }); }
  for (const [x, z, yaw] of KEEP) { const [ex, ez] = extent(yaw, 4.4, 2.2); taken.push({ x, z, x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez }); }
  const body = new Batch(mBody, 174), glass = new Batch(mGlass, 174); let list = G.carSpots.map(XZ); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } if (list.length < 90) list = list.concat(fallbackSpots(200)); let n = 0;
  for (const q of list) {
    if (n >= 90) break; const yaw = q.yaw ?? 0, x = q.x, z = q.z; if (!(Math.hypot(x, z - 203) > 7)) continue; let pr = protos[Math.floor(R() * protos.length)]; if (R() < .3) pr = protos[R() < .5 ? 0 : 4]; if (q.s && q.s.type) pr = protos.find(p => p.n === q.s.type && R() < .6) || pr;
    const t = TYPES[pr.n], flip = !q.s?.type && R() < .05, [ex, ez] = extent(yaw, t.L / 2, t.hw), c = { x, z, x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez }; if (taken.some(o => o.x0 < c.x1 + .5 && o.x1 > c.x0 - .5 && o.z0 < c.z1 + .5 && o.z1 > c.z0 - .5) || !leavesLane(c) || !clearAt(x, z, yaw, t.L, t.hw * .9)) continue;
    taken.push(c); n++; const gy = G.ground(x, z), burnt = !pr.hide && R() < .5, col = burnt ? 0x2a1d17 : R.pick(PAINT), low = -t.r * .27, m = flip ? M(x, gy + t.roof - .02, z, 1, 1, 1, .03, yaw, Math.PI + .05) : M(x, gy + low, z, 1, 1, 1, R.range(-.012, .012), yaw, R.range(-.025, .025)); addCar(body, glass, pr.g, m, col);
    // one box when square to the street, three along its length when skewed
    const skew = Math.abs(Math.sin(yaw * 2)) > .25, h = flip ? 1.3 : pr.n === 'van' ? 2 : 1.45; if (!skew) G.solids.push({ x0: c.x0, x1: c.x1, z0: c.z0, z1: c.z1, h, car: true }); else for (const k of [-1, 0, 1]) { const [a, b] = extent(yaw, t.L / 6, t.hw * .92), px = x - Math.sin(yaw) * k * t.L / 3, pz = z - Math.cos(yaw) * k * t.L / 3; G.solids.push({ x0: px - a, x1: px + a, z0: pz - b, z1: pz + b, h, car: true }); }
    if (pr.hide && !flip) { const e = V(.38, t.roof - .3 + low, t.ws[0] + 1.12).applyAxisAngle(V(0, 1, 0), yaw); G.hideCars.push({ pos: V(x, gy, z), yaw, eye: V(x + e.x, gy + e.y, z + e.z), hw: t.hw, len: t.L }); }
  }
  wrecks = body.build(G.scene); for (const m of glass.build(G.scene, { cast: false })) { m.renderOrder = 2; wrecks.push(m); } G.wreckCount = n;
  buildCans(); resetCars();
}

// ---------------------------------------------------------------- driveable cars
let wheels, spot, cones, coneMat, cock; const wm = new THREE.Matrix4(), wq = new THREE.Quaternion(), we = new THREE.Euler(0, 0, 0, 'YXZ'), one = V(1, 1, 1), ws = V(), a1 = V(), a2 = V(), a3 = V();
function buildDriveable() {
  const geo = {}, wb = new Build(); wheel(wb, 1, .6, 20, false); const wo = new One(mBody), wg = wb.finish(); for (const r in wg) wo.add(wg[r], M(0, 0, 0), ROLE[r]); const tmp = new THREE.Group(), wmesh = wo.build(tmp)[0]; wheels = new THREE.InstancedMesh(wmesh.geometry, mBody, DRIVE.length * 4); wheels.frustumCulled = false; wheels.castShadow = true; G.scene.add(wheels);
  const count = {};
  DRIVE.forEach(([n, x, z, yaw, story], i) => {
    const t = TYPES[n]; let bx = x, bz = z; if (!story && !clearAt(x, z, yaw, t.L + .6, t.hw + .15)) { search: for (let d = 2; d < 40; d += 2) for (const s of [1, -1]) for (const o of [0, 2, -2, -7.5]) { const k = Math.abs(Math.sin(yaw)) > .7, px = k ? x + s * d : x + o, pz = k ? z + o : z + s * d; if (clearAt(px, pz, yaw, t.L + .6, t.hw + .15)) { bx = px; bz = pz; break search; } } }
    const g = geo[n] || (geo[n] = carGeo(n, { drive: true })), c = count[n] = (count[n] ?? -1) + 1, grp = new THREE.Group(); const bt = new One(mBody), gl = new One(mGlass); addCar(bt, gl, g, M(0, 0, 0), DPAINT[n][c % DPAINT[n].length]); bt.build(grp); gl.build(grp, { cast: false })[0].renderOrder = 2; for (const m of grp.children) m.matrixAutoUpdate = false; grp.rotation.order = 'YXZ'; G.scene.add(grp);
    const [ex, ez] = extent(yaw, t.L / 2 + 1, t.hw + .3); if (!story) taken.push({ x: bx, z: bz, x0: bx - ex, x1: bx + ex, z0: bz - ez, z1: bz + ez });
    const solid = { x0: 0, x1: 0, z0: 0, z1: 0, h: 1.45, moving: true, car: true }; G.solids.push(solid); const light = { pos: V(bx, 1.6, bz), color: 0xff7a1c, power: 0, dist: 13, on: true }; G.lights.push(light);
    G.cars.push({ id: i, story: !!story, gone: !!story, type: n, t, home: { x: bx, z: bz, yaw }, pos: V(bx, 0, bz), yaw, vel: V(), speed: 0, yr: 0, steer: 0, spin: 0, fuel: .5, cond: 1, state: 'ok', engine: false, rpm: 0, throttle: 0, temp: .3, mesh: grp, solid, light, pitch: 0, roll: 0, pv: 0, rv: 0, driveT: 0, dying: 0, fails: 0, tryT: 0, hitT: 0, kickT: 0, brake: false, lamp: 1, cell: null });
  });
  // headlights: one real light and two hazy cones, moved to whichever car is driven
  spot = new THREE.SpotLight(0xffe2b0, 0, 75, .5, .75, 1.35); spot.castShadow = false; spot.position.set(0, -50, 0); G.scene.add(spot, spot.target);
  const cg = new THREE.CylinderGeometry(.09, 3.1, 17, 24, 6, true); cg.translate(0, -8.5, 0); cg.rotateX(Math.PI / 2); // grows towards -z
  coneMat = new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uI: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN,vW,vE; varying float vL; void main(){ vL=-position.z/17.; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vE=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'varying vec3 vN,vW,vE; varying float vL; uniform float uT,uI; void main(){ float e=abs(dot(normalize(vN),normalize(vE))); float n=.7+.3*sin(vW.x*.9+uT*.7)*sin(vW.z*.7-uT*.5)+.25*sin(vW.y*3.-uT*1.3+vW.x); float f=pow(1.-vL,2.2)*smoothstep(0.,.03,vL)*e*e*n*smoothstep(.0,.35,vW.y+.05); gl_FragColor=vec4(vec3(1.,.85,.6)*f*uI,1.); }' });
  cones = new THREE.Group(); for (const s of [1, -1]) { const m = new THREE.Mesh(cg, coneMat); m.userData.s = s; m.rotation.set(-.035, -s * .03, 0); m.renderOrder = 5; cones.add(m); } cones.visible = false; G.scene.add(cones);
  buildCockpit();
}
// Dashboard, steering wheel, dials, wipers and the rainy windscreen. One set, attached to the car being driven.
function buildCockpit() {
  const g = new THREE.Group(), bt = new One(mCock), dark = 0x34373a, black = 0x1b1c1e; cock = { g, car: null };
  const prof = [[-.3, 0], [-.12, .03], [.04, .012], [.1, -.05], [.09, -.2], [.02, -.34]], pts = []; for (let i = 0; i <= 10; i++) { const u = i / 10 * 2 - 1; pts.push(prof.map(q => [u * .8, q[1] - .02 * u * u, q[0] - .04 * u * u])); } const b = new Build(); b.grid('a', pts, false); const top = b.finish().a; bt.add(top, M(0, 0, 0), dark);
  const B = (x, y, z, sx, sy, sz, c, rx = 0, ry = 0, rz = 0) => bt.add(boxGeo, M(x, y, z, sx, sy, sz, rx, ry, rz), c);
  B(-.38, .128, .035, .46, .018, .16, black, .1); for (const x of [-.605, -.155]) B(x, .04, .03, .018, .18, .15, black); B(-.38, .04, .045, .44, .175, .04, 0x0a0a0a, -.22); // binnacle
  B(0, -.1, .1, .3, .13, .02, black, -.1); for (const x of [-.09, -.03, .03, .09]) B(x, -.13, .115, .03, .025, .02, 0x55585a); B(0, -.07, .112, .2, .035, .012, 0x15201c); for (const x of [-.68, .68, .16, .32]) { B(x, -.06, .1, .13, .065, .015, 0x0c0c0c, -.1); for (const k of [-1, 0, 1]) B(x, -.06 + k * .018, .108, .125, .005, .012, 0x4a4d4f, -.1); } B(.42, -.19, .1, .44, .14, .015, 0x2c2f31, -.05); B(.42, -.14, .112, .08, .015, .015, 0x6a6d6f); // vents, radio, glovebox
  B(0, -.36, .35, .16, .12, .7, black); const ball = new THREE.SphereGeometry(.032, 10, 8); bt.add(new THREE.CylinderGeometry(.01, .014, .26, 6), M(.02, -.2, .32, 1, 1, 1, .15), 0x77797a); bt.add(ball, M(.02, -.07, .34), 0x131313); bt.add(new THREE.CylinderGeometry(.03, .04, .3, 8), M(-.38, -.1, .06, 1, 1, 1, 1.15), black); B(-.24, -.02, .16, .16, .016, .02, black, 0, 0, .15); B(-.52, -.02, .16, .16, .016, .02, black, 0, 0, -.15); // gear lever, column, stalks
  g.add(...bt.build(new THREE.Group()).map(m => (m.castShadow = false, m)));
  const wb = new One(mCock), ring = new THREE.TorusGeometry(.185, .0145, 8, 36); wb.add(ring, M(0, 0, 0), 0x25272a); wb.add(new THREE.CylinderGeometry(.055, .065, .03, 14), M(0, 0, -.01, 1, 1, 1, Math.PI / 2), 0x2b2d30); for (const a of [0, Math.PI, -Math.PI / 2]) wb.add(boxGeo, M(Math.cos(a) * .115, Math.sin(a) * .115, -.006, .14, .03, .012, 0, 0, a), 0x2f3235); cock.wheel = new THREE.Group(); cock.wheel.add(...wb.build(new THREE.Group())); cock.wheel.position.set(-.38, .0, .23); cock.wheel.rotation.set(-.38, 0, 0); g.add(cock.wheel);
  const dial = canvas(512, 192, (x, w, h) => { x.fillStyle = '#050706'; x.fillRect(0, 0, w, h); const D = (cx, cy, r, n, lab, red) => { x.strokeStyle = '#8fb5a2'; x.fillStyle = '#a9c7b6'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, r, Math.PI * .78, Math.PI * 2.22); x.stroke(); for (let i = 0; i <= n; i++) { const a = Math.PI * (.78 + 1.44 * i / n), q = i % 2 ? .9 : .82; x.strokeStyle = red(i / n) ? '#e0452a' : '#a9c7b6'; x.lineWidth = i % 2 ? 2 : 4; x.beginPath(); x.moveTo(cx + Math.cos(a) * r * q, cy + Math.sin(a) * r * q); x.lineTo(cx + Math.cos(a) * r * .99, cy + Math.sin(a) * r * .99); x.stroke(); } x.textAlign = 'center'; lab(cx, cy, r); };
    D(256, 104, 84, 14, (a, b, r) => { x.font = '17px sans-serif'; for (let i = 0; i <= 7; i += 1) { const q = Math.PI * (.78 + 1.44 * i / 7); x.fillText(i * 10, a + Math.cos(q) * r * .64, b + Math.sin(q) * r * .64 + 6); } x.font = '13px sans-serif'; x.fillText('km/h', a, b + 52); }, () => false); D(92, 108, 62, 8, (a, b, r) => { x.font = 'bold 22px sans-serif'; x.fillText('E', a - r * .6, b + r * .62); x.fillText('F', a + r * .6, b + r * .62); x.font = '13px sans-serif'; x.fillText('FUEL', a, b + 34); }, k => k < .2); D(420, 108, 62, 8, (a, b, r) => { x.font = 'bold 22px sans-serif'; x.fillText('C', a - r * .6, b + r * .62); x.fillText('H', a + r * .6, b + r * .62); x.font = '13px sans-serif'; x.fillText('TEMP', a, b + 34); }, k => k > .8); }); dial.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Group(); face.position.set(-.38, .042, .0695); face.rotation.x = -.22; g.add(face); const dm = new THREE.Mesh(new THREE.PlaneGeometry(.42, .1575), new THREE.MeshBasicMaterial({ map: dial, fog: false, color: 0x8a8a8a })); cock.dial = dm; face.add(dm);
  const ng = new THREE.BoxGeometry(.0035, 1, .001); ng.translate(0, .42, 0); const nm = new THREE.MeshBasicMaterial({ color: 0xff5a22, fog: false }); cock.need = [[0, -.0065, .058], [-.1345, -.01, .042], [.1345, -.01, .042]].map(([x, y, s]) => { const m = new THREE.Mesh(ng, nm); m.position.set(x, y, .003); m.scale.y = s; face.add(m); return m; });
  const lg = new THREE.PlaneGeometry(.014, .009); cock.warn = [-.05, .05].map((x, i) => { const m = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: i ? 0xff2a12 : 0xffa018, fog: false })); m.position.set(x, -.068, .004); face.add(m); return m; }); // left: fuel, right: engine
  // windscreen: drops grow until the wiper passes
  const rg = new THREE.PlaneGeometry(2, 1, 8, 1); cock.rain = new THREE.Mesh(rg, new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uW: { value: 0 }, uN: U.uN, uV: { value: 0 }, uL: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vU; uniform float uT,uW,uN,uV,uL; float h1(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
      float since(vec2 q,float px){ vec2 d=q-vec2(px,-.03); float l=length(d); if(l>.74||l<.1) return 9.; float a=atan(d.y,d.x+1e-5)/3.1416; a=clamp((.94-a)/.86,0.,1.); return min(fract(uW-a*.5),fract(uW-1.+a*.5)); }
      vec2 drops(vec2 q,float n,float s,float sd){ vec2 g=q*n,i=floor(g),f=fract(g)-.5; float h=h1(i+sd),k=h1(i+sd+7.); float age=fract(h*9.+uT*(.05+.1*k)); float fresh=step(h*.9+.05,s); vec2 c=(vec2(h1(i+2.+sd),h1(i+5.+sd))-.5)*.5; f-=c; f.x*=1.+.25*sin(f.y*9.+h*40.); float r=max(.004,(.09+.2*k)*smoothstep(0.,.1,age)*(1.-smoothstep(.85,1.,age))*fresh); float d=length(f); float m=(1.-smoothstep(r*.72,r,d))*step(.02,r); return vec2(m*clamp(.5+.5*f.y/r,0.,1.),m); }
      void main(){ vec2 q=vec2(vU.x*1.45,vU.y*.62); float s=min(min(since(q,.34),since(q,.98)),1.); float lim=smoothstep(.02,.75,s); vec2 a=drops(q,46.,lim,1.),b=drops(q+.37,24.,lim*.8,3.); vec2 st=q; st.y+=uT*(.03+.0*uV); float run=h1(vec2(floor(q.x*34.),3.)); float yy=fract(q.y*.7+uT*(.06+.15*run)+run*7.); float tr=step(.62,run)*lim*(1.-smoothstep(0.,.34,abs(fract(q.x*34.+.18*sin(q.y*22.+run*30.))-.5)))*smoothstep(.55,.98,yy)*(1.-smoothstep(.985,1.,yy));
        float m=clamp(a.y+b.y+tr*.6,0.,1.),hi=a.x*a.y*.6+b.x*b.y+tr*.45; vec3 sky=mix(vec3(.34,.34,.31),vec3(.05,.085,.095),uN); float film=.045*lim+.05*(1.-smoothstep(0.,.07,s)); float edge=(1.-smoothstep(0.,.1,min(min(vU.x,1.-vU.x)*2.,min(vU.y,1.-vU.y))))*.35; vec3 col=sky*(hi*.95+film)*uL; gl_FragColor=vec4(col,clamp(m*.34+film*.6+edge,0.,.8)); }` })); cock.rain.renderOrder = 8; cock.rain.frustumCulled = false; g.add(cock.rain);
  const wg = new One(mCock); wg.add(boxGeo, M(0, .3, 0, .012, .6, .012), 0x0c0c0c); wg.add(boxGeo, M(.0, .42, -.012, .018, .54, .008), 0x080808); const wa = wg.build(new THREE.Group())[0].geometry; cock.wipe = [0, 1].map(() => { const p = new THREE.Group(), m = new THREE.Mesh(wa, mCock); p.add(m); g.add(p); p.userData.m = m; return p; });
  const mb = new One(mCock); mb.add(boxGeo, M(0, 0, 0, .24, .07, .025), 0x17181a); mb.add(boxGeo, M(0, 0, .014, .225, .055, .002), 0x39444a); mb.add(boxGeo, M(0, .05, -.03, .015, .08, .015, .5), 0x17181a); cock.mirror = mb.build(new THREE.Group())[0]; cock.mirror.matrixAutoUpdate = true; g.add(cock.mirror);
}
function fitCockpit(c) {   // move the cockpit into this car and fit the glass
  const t = c.t, g = cock.g, hb = t.hw * .925, z0 = t.ws[0], z1 = t.ws[1]; cock.car = c; c.mesh.add(g); g.position.set(0, t.belt - .03, z0 + .32); cock.need[0].visible = true;
  const pa = cock.rain.geometry.attributes.position, W = 9; for (let j = 0; j < 2; j++) for (let i = 0; i < W; i++) { const u = i / 8 * 2 - 1, y = j ? t.belt - .03 : t.roof - .05, k = (y - t.belt) / (t.roof - t.belt), x = u * lerp(hb, t.hr, k) * .955; pa.setXYZ(j * W + i, x, y - g.position.y, lerp(z0, z1, k) - (j ? .1 : .05) * (1 - u * u) - g.position.z); } pa.needsUpdate = true;
  const lean = Math.atan2(z1 - z0, t.roof - t.belt); cock.scrH = Math.hypot(z1 - z0, t.roof - t.belt); cock.wipe.forEach((p, i) => { p.position.set(lerp(-hb, hb, i ? .68 : .235), .0, z0 - .1 - g.position.z); p.rotation.set(lean, 0, 0); p.scale.setScalar(Math.min(1, cock.scrH / .75)); }); cock.mirror.position.set(0, t.roof - .105 - g.position.y, z1 - .1 - g.position.z); cock.mirror.rotation.set(.1, -.3, 0);
}

// ---------------------------------------------------------------- gas cans
let cans, canSpots = [], canList = []; G.gasCans = canList; const NC = 20;
function buildCans() {
  const b = new One(null), red = 0xb0160e, dk = 0x6e0d08, B = (x, y, z, sx, sy, sz, c, rx = 0, ry = 0, rz = 0) => b.add(boxGeo, M(x, y, z, sx, sy, sz, rx, ry, rz), c);
  B(0, .21, 0, .34, .4, .155, red); B(0, .21, 0, .3, .43, .13, red); B(0, .21, 0, .365, .35, .12, red); for (const s of [1, -1]) { for (const a of [.86, -.86]) B(0, .2, s * .079, .03, .36, .012, dk, 0, 0, a); B(0, .2, s * .078, .29, .022, .01, dk); } for (const z of [-.045, 0, .045]) { B(.02, .475, z, .2, .022, .024, red); } for (const x of [-.07, .11]) B(x, .45, 0, .024, .05, .11, red); b.add(new THREE.CylinderGeometry(.034, .034, .08, 10), M(-.145, .445, 0, 1, 1, 1, 0, 0, .5), 0x2a2a28); B(-.165, .485, 0, .08, .02, .05, 0x77776c, 0, 0, .5); B(.0, .31, .087, .16, .07, .004, 0xcfc6a2);
  const m = b.build(new THREE.Group())[0]; cans = new THREE.InstancedMesh(m.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .2, emissive: 0x3a0503 }), NC); cans.castShadow = true; cans.frustumCulled = false; G.scene.add(cans);
  canSpots = (G.gasSpots || []).map(XZ); for (let i = 0; i < 400 && canSpots.length < 44; i++) { const k = Math.floor(R() * 9) - 4, s = R() < .5 ? 1 : -1, t = R.range(-L + 5, L - 5), o = R() < .5 ? { x: k * P + s * R.range(8.5, 9.6), z: t } : { x: t, z: k * P + s * R.range(8.5, 9.6) }, q = { x: o.x, z: o.z }; if (!collide(q, .5) && canSpots.every(a => Math.hypot(a.x - o.x, a.z - o.z) > 24)) canSpots.push(o); }
  for (let i = 0; i < NC; i++) { const light = { pos: V(0, .7, 0), color: 0xff2412, power: 0, dist: 7, on: false }; G.lights.push(light); canList.push({ pos: V(), yaw: 0, on: false, wait: 0, spot: null, light }); }
}
function putCan(c, i, far) { const pl = G.player.pos, free = canSpots.filter(s => !canList.some(o => o !== c && o.on && o.spot === s) && (!far || Math.hypot(s.x - pl.x, s.z - pl.z) > 45)); if (!free.length) { c.wait = 5; return; } const s = !far && !i ? free[0] : free[Math.floor(Math.random() * free.length)]; // one can always waits near the start
  c.spot = s; c.on = true; c.yaw = Math.random() * TAU; c.pos.set(s.x, s.s?.pos?.y || s.s?.y || G.ground(s.x, s.z), s.z); c.light.pos.set(s.x, c.pos.y + .8, s.z); c.light.on = true; cans.setMatrixAt(i, wm.compose(c.pos, wq.setFromAxisAngle(ws.set(0, 1, 0), c.yaw), one)); cans.instanceMatrix.needsUpdate = true; }
function takeCan(c, i) { if (G.player.gas >= 2) return; G.player.gas++; c.on = false; c.light.on = false; c.wait = 25; cans.setMatrixAt(i, wm.makeScale(0, 0, 0)); cans.instanceMatrix.needsUpdate = true; G.sfx('pickup', c.pos); G.say(G.player.gas > 1 ? 'Two cans. That is all you can carry.' : 'Gas can. Pour it into a car.'); }

// ---------------------------------------------------------------- new run
export function resetCars() {
  const p = G.player; p.car = null; p.gas = 0; hurled.length = 0; puffs.length = 0; cones.visible = false; spot.intensity = 0; cock.g.removeFromParent(); cock.car = null; chase = false;
  hideCity = false; G.cars.forEach((c, i) => { c.gone = c.story; c.noBreak = c.noFix = false; c.lights = true; c.drain = 1; c.crush = 0; c.tries = null; c.wait = false; c.pos.set(c.home.x, G.ground(c.home.x, c.home.z), c.home.z); c.yaw = c.home.yaw; c.vel.set(0, 0, 0); c.speed = c.yr = c.steer = c.pitch = c.roll = c.pv = c.rv = c.dying = c.driveT = c.hitT = c.kickT = c.tryT = c.rpm = c.throttle = 0; c.engine = c.brake = false; c.state = 'ok'; c.temp = .3; c.lamp = 1; c.fuel = i ? .25 + Math.random() * .4 : .42 + Math.random() * .18; c.cond = i ? .4 + Math.random() * .5 : .88; c.fails = 0; moveSolid(c, true); poseCar(c, 0); showCar(c); });
  canList.forEach(c => c.on = false); canList.forEach((c, i) => putCan(c, i)); for (const s of pumps()) s.wait = 0;
}
G.resetCars = resetCars;
// Keep the collider on the car. core.js only re-sorts colliders when their number changes, so add or drop a dummy when crossing cells.
const dummy = { x0: 9e3, x1: 9e3, z0: 9e3, z1: 9e3, h: -1, moving: true }; let dummyIn = false;
function moveSolid(c, force) { const s = c.solid, [ex, ez] = extent(c.yaw, c.t.L / 2 - .1, c.t.hw - .04), k = v => Math.floor(v / 29); s.x0 = c.pos.x - ex; s.x1 = c.pos.x + ex; s.z0 = c.pos.z - ez; s.z1 = c.pos.z + ez; s.h = c.gone ? -1 : G.player.car === c ? .55 : 1.45; const q = c.cell, m = 1; if (!force && q && k(s.x0 - m) >= q[0] && k(s.x1 + m) <= q[1] && k(s.z0 - m) >= q[2] && k(s.z1 + m) <= q[3]) return; c.cell = [k(s.x0 - 2.9), k(s.x1 + 2.9), k(s.z0 - 2.9), k(s.z1 + 2.9)]; solidsNear(0, 0); if (dummyIn) G.solids.splice(G.solids.indexOf(dummy), 1); else G.solids.push(dummy); dummyIn = !dummyIn; solidsNear(0, 0); }

// ---------------------------------------------------------------- story hooks (all undone by resetCars, which runs at every start and restart)
let hideCity = false;
function showCar(c) { if (c.gone) { c.mesh.visible = false; c.light.on = false; c.light.power = 0; c.engine = false; for (let i = 0; i < 4; i++) wheels.setMatrixAt(c.id * 4 + i, wm.makeScale(0, 0, 0)); wheels.instanceMatrix.needsUpdate = true; } else c.light.on = true; moveSolid(c); }
// Park a driveable car at x,z (yaw 0 = nose to -z). opts: type 'sedan'|'hatch', fuel 0..1, cond 0..1, start: catches on the n-th try (true = first),
// lights:false, noBreak, noFix, drain: fuel use multiplier, into: put the player behind the wheel. Returns the car ({pos,yaw,speed,fuel,state,engine,...}).
G.placeCar = (x, z, yaw = 0, { type = 'sedan', fuel = .5, cond = .9, start = true, lights = true, noBreak = false, noFix = false, drain = 1, into = false } = {}) => {
  const free = G.cars.filter(c => c.story && c !== G.player.car), c = free.find(c => c.gone && c.type === type) || free.find(c => c.gone) || free.sort((a, b) => (a.age || 0) - (b.age || 0))[0]; c.age = G.t; c.gone = false; let bx = x, bz = z; c.solid.h = -1;
  if (!clearAt(x, z, yaw, c.t.L, c.t.hw, c.solid)) search: for (let d = 1; d < 8; d++) for (let a = 0; a < TAU; a += .785) { const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (clearAt(px, pz, yaw, c.t.L, c.t.hw, c.solid)) { bx = px; bz = pz; break search; } } // something is in the way: nearest free spot
  c.pos.set(bx, G.ground(bx, bz), bz); c.vel.set(0, 0, 0); c.speed = c.yr = c.steer = c.pitch = c.roll = c.pv = c.rv = c.dying = c.driveT = c.hitT = c.kickT = c.tryT = c.rpm = c.throttle = c.crush = c.sl = c.cl = 0; c.engine = c.brake = c.retry = false; c.lamp = 1; c.temp = .3; c.yaw = yaw; c.fuel = fuel; c.cond = cond; c.state = fuel > 0 ? 'ok' : 'dry'; c.tries = start === true ? 1 : start || null; c.lights = lights; c.noBreak = noBreak; c.noFix = noFix; c.drain = drain; moveSolid(c, true); poseCar(c); showCar(c); if (into) enter(c); return c;
};
G.storyCars = (on = true, { cans } = {}) => { hideCity = !on; for (const c of G.cars) if (!c.story) { if (!on && G.player.car === c) G.exitCar(); c.gone = !on; showCar(c); if (on) poseCar(c); } if (cans !== undefined) canList.forEach((c, i) => { if (cans && !c.on) putCan(c, i); else if (!cans) { c.on = c.light.on = false; c.wait = 1e9; cans_hide(i); } }); };
const cans_hide = i => { cans.setMatrixAt(i, wm.makeScale(0, 0, 0)); cans.instanceMatrix.needsUpdate = true; };
// A gas can exactly here (no regrowing).
G.placeCan = (x, z) => { const c = canList.find(c => !c.on) || canList[canList.length - 1], i = canList.indexOf(c), s = { x, z }; c.spot = s; c.on = true; c.yaw = .4; c.pos.set(x, G.ground(x, z), z); c.light.pos.set(x, c.pos.y + .8, z); c.light.on = true; cans.setMatrixAt(i, wm.compose(c.pos, wq.setFromAxisAngle(ws.set(0, 1, 0), c.yaw), one)); cans.instanceMatrix.needsUpdate = true; return c; };
G.enterCar = c => { if (!G.player.car && !c.gone) enter(c); };
// Out of the car now, even when the doors are blocked.
G.exitCar = () => { const c = G.player.car; if (!c) return false; c.vel.multiplyScalar(.3); if (!leave(c, true)) return false; return true; };
// The engine dies this instant. lights:false = headlights and blinkers go too. dry:true = out of gas instead of broken.
G.killCar = (c = G.player.car, { lights = true, dry = false, fix = false, quiet = false } = {}) => { if (!c) return; c.dying = 0; c.engine = false; c.noFix = !fix; c.lights = lights; if (dry) { c.fuel = 0; c.state = 'dry'; } else c.state = 'broken'; c.throttle = 0; if (!quiet) G.sfx('engine_die', c.pos); };
// Where a passenger sits: {x,y,z,yaw} for a creature (yaw 0 = facing +z). Works for any car here and for G.hideCars entries. side 1 = passenger, -1 = driver; back:true = rear seat
G.carSeat = (c, side = 1, back = false) => { const p = c.pos, y = c.yaw || 0, lx = .38 * side, lz = (c.t ? c.t.ws[0] : -.95) + (back ? 1.95 : 1.12); return { x: p.x + Math.cos(y) * lx + Math.sin(y) * lz, y: p.y + .3, z: p.z - Math.sin(y) * lx + Math.cos(y) * lz, yaw: y + Math.PI }; };
// Roof pressed in, 0..1 (the Palm).
G.crushCar = (c, k) => { c.crush = clamp(k); poseCar(c); };

// ---------------------------------------------------------------- driving
const IN0 = { f: 0, b: 0, l: 0, r: 0, jump: false, use: false }, hurled = []; let chase = false, viewWas = false; const chasePos = V();
const local = (c, x, y, z, o) => o.set(x, y, z).applyEuler(c.mesh.rotation).add(c.mesh.position);
const say = t => G.say(t);
const hunted = () => { for (const b of G.beasts) if (b.hunting && (b.dist ?? 99) < 45) return true; return false; };
function damage(c, v) { c.cond = clamp(c.cond - v); }
function enter(c) { const p = G.player; p.car = c; c.driveT = 0; c.tryT = .35; p.yaw = 0; p.pitch = -.04; p.crouch = false; chase = false; fitCockpit(c); c.fails = c.cond < .5 ? 1 + (Math.random() < .5 ? 1 : 0) : c.cond < .75 && Math.random() < .4 ? 1 : 0; if (c.tries) { c.fails = c.tries - 1; c.tries = null; } G.sfx('door', c.pos); moveSolid(c); if (!c.toldKeys && !G.touch) { c.toldKeys = true; say('W to drive. Space for the handbrake. C changes the view.'); } }
function leave(c, force) {
  const p = G.player, t = c.t, hw = t.hw + .55, hl = t.L / 2 + .6; let best = null;
  for (const [x, z] of [[-hw, -.1], [hw, -.1], [-hw, 1.3], [hw, 1.3], [-hw, -1.5], [hw, -1.5], [0, hl], [0, -hl]]) { const q = a1.set(x, 0, z).applyAxisAngle(ws.set(0, 1, 0), c.yaw).add(c.pos); let bad = q.z < BRIDGE_Z + 1 && Math.abs(q.x) > 6.8 || Math.abs(q.x) > 243 || q.z > 243; for (let k = .4; k <= 1.001 && !bad; k += .1) { const sx = lerp(c.pos.x, q.x, k), sz = lerp(c.pos.z, q.z, k), m = k > .95 ? .36 : .02; for (const s of solidsNear(sx, sz)) if (s !== c.solid && s.h > .3 && !(s.y0 > 1.8) && sx > s.x0 - m && sx < s.x1 + m && sz > s.z0 - m && sz < s.z1 + m) { bad = true; break; } } if (!bad) { best = q; break; } }
  if (!best) { if (!force) { say('The doors are blocked.'); return false; } best = a1.set(-hw, 0, 0).applyAxisAngle(ws.set(0, 1, 0), c.yaw).add(c.pos); collide(best, .36); }
  p.pos.set(best.x, G.ground(best.x, best.z), best.z); p.vel.set(0, 0, 0); p.yaw = c.yaw + p.yaw; p.car = null; c.engine = false; c.throttle = 0; c.brake = false; cock.g.removeFromParent(); cock.car = null; cones.visible = false; spot.intensity = 0; moveSolid(c); G.sfx('door', c.pos); G.camera.position.set(p.pos.x, p.pos.y + p.eye, p.pos.z); G.camera.rotation.set(p.pitch, p.yaw, 0); return true;
}
function breakDown(c) { if (c.noBreak || c.dying > 0 || c.state !== 'ok') return; c.dying = 3.4; c.cough = 0; say('Something is wrong with the engine.'); }
function engine(c, dt, I) {
  const drv = G.player.car === c && G.state === 'play'; let power = 0; c.throttle = drv && c.engine ? I.f : 0;
  if (!drv) c.engine = false;
  if (drv && !c.engine && c.state === 'ok') { // turn the key: at once after getting in, then whenever the gas is pressed
    if (c.tryT > 0) { c.tryT -= dt; if (c.tryT <= 0) { if (c.fuel <= 0) { c.state = 'dry'; say('The tank is empty. Find a gas can.'); } else if (c.fails > 0) { c.fails--; G.sfx('engine_fail', c.pos); c.retry = true; if (!c.toldTry) say('It will not catch. Keep trying.'); c.toldTry = true; G.shake = Math.max(G.shake, .15); } else { c.engine = true; c.driveT = 0; c.toldTry = false; G.sfx('engine_start', c.pos); G.shake = Math.max(G.shake, .25); } } } else if (c.retry || I.f > .1 || I.b > .1) { c.tryT = 1.25; c.retry = false; } }
  if (c.engine) {
    c.driveT += dt; c.fuel = Math.max(0, c.fuel - dt * (c.drain ?? 1) * (.35 + .65 * I.f) / 100); c.cond = clamp(c.cond - dt * .0011 * (.3 + I.f)); c.temp = damp(c.temp, .42 + .5 * (1 - c.cond) + (c.dying > 0 ? .3 : 0), .3, dt); power = 1;
    if (c.fuel < .035) power = Math.sin(G.t * 9) + Math.sin(G.t * 23) > -.3 ? .8 : 0; if (c.fuel < .12 && !c.lowTold) { c.lowTold = true; say('Almost out of gas.'); } if (c.fuel > .2) c.lowTold = false;
    if (c.fuel <= 0) { c.engine = false; c.state = 'dry'; c.dying = 0; G.sfx('engine_die', c.pos); say('Out of gas.'); }
    else if (c.dying > 0) { c.dying -= dt; c.cough -= dt; if (c.cough < 0) { c.cough = .3 + Math.random() * .5; c.cut = .12 + Math.random() * .22; G.sfx('engine_fail', c.pos, { pitch: .8 + Math.random() * .3, loud: .6 }); c.pv -= .5; for (let i = 0; i < 5; i++) hoodSmoke(c, .07, .5); } c.cut -= dt; power = c.cut > 0 ? 0 : .45 * clamp(c.dying / 2.5); if (c.dying <= 0) { c.engine = false; c.state = 'broken'; c.cond = Math.min(c.cond, .3); G.sfx('engine_die', c.pos); say('The engine is dead. Fix it at the bonnet.'); } }
    else if (c.driveT > 15) { const w = 1 - c.cond, risk = .0035 + .022 * w * w + (c.chased ? .006 + .026 * w : 0); if (Math.random() < risk * dt || c.cond <= .02) breakDown(c); }
    G.player.noise = Math.max(G.player.noise || 0, 30 + 15 * clamp(Math.abs(c.speed) / 8 + I.f * .5));
  }
  c.rpm = damp(c.rpm, c.engine ? clamp(.18 + (Math.abs(c.speed) % 6.2) / 6.2 * .5 + Math.abs(c.speed) / 60 + I.f * .22) * (power || .4) : 0, 7, dt); return power;
}
function hoodSmoke(c, k, size) { local(c, (Math.random() - .5) * .9, along(c.t.top, -c.t.L / 2 + .7), -c.t.L / 2 + .3 + Math.random() * .7, a1); puff(a1.x, a1.y, a1.z, k, size); }
function bump(c, nx, nz, m, ox, oz, dt) { // pushed out by m along n at offset o from the centre; returns how hard it was
  c.pos.x += nx * m; c.pos.z += nz * m; const r2 = ox * ox + oz * oz + 1.6, arm = oz * nx - ox * nz; c.yaw += clamp(arm * m / r2, -.06, .06); const vn = c.vel.x * nx + c.vel.z * nz; if (vn >= 0) return 0; c.vel.x -= nx * vn * 1.22; c.vel.z -= nz * vn * 1.22; const tx = c.vel.x, tz = c.vel.z; c.vel.x = tx * .985; c.vel.z = tz * .985; c.yr += clamp(arm * -vn / r2 * .5, -1.6, 1.6); return -vn;
}
function crash(c, v) { if (v < 2.2) return; const drv = G.player.car === c; if (c.hitT <= 0) { G.sfx('crash', c.pos, { loud: clamp(v / 9, .25, 1.2), pitch: 1.15 - v * .02 }); c.hitT = .35; if (drv) { G.shake = Math.max(G.shake, clamp(v / 9, .2, 1.2)); G.player.noise = Math.max(G.player.noise || 0, 55); } c.pv += v * .12; damage(c, (v - 2) * .026); c.flick = .5; if (v > 7) { for (let i = 0; i < 4; i++) hoodSmoke(c, .2, .5); if (c.engine && c.driveT > 15 && Math.random() < .5 * (1.1 - c.cond)) breakDown(c); } } }
function drive(c, dt, I) {
  const t = c.t, drv = G.player.car === c && G.state === 'play', power = engine(c, dt, drv ? I : IN0); if (!drv) I = IN0; c.hitT -= dt; c.kickT -= dt; c.flick = Math.max(0, (c.flick || 0) - dt);
  let sx = -Math.sin(c.yaw), sz = -Math.cos(c.yaw), vf = c.vel.x * sx + c.vel.z * sz, vl = c.vel.x * -sz + c.vel.z * sx; const sp0 = Math.hypot(vf, vl), vf0 = vf; // right = (cos, -sin) = (-sz, sx)
  if (!drv && sp0 < .04 && Math.abs(c.yr) < .01) { c.speed = 0; c.vel.set(0, 0, 0); return; }
  const hb = drv && I.jump; c.brake = drv && (hb || I.b > .1 && vf > .5);
  if (I.f > 0) vf += (vf < -.3 ? 8 : 5.4 * power * clamp(1.12 - vf / 17) * (hb ? .3 : 1)) * I.f * dt; if (I.b > 0) vf > .4 ? vf = Math.max(0, vf - 9.2 * I.b * dt) : vf -= 3.6 * power * clamp(1 + vf / 5.5) * I.b * dt;
  const drag = .28 + Math.abs(vf) * .035 + (hb ? 4.6 : 0) + (drv ? 0 : 2.2) + (c.engine ? 0 : .25) + (I.f + I.b < .05 ? .55 : 0); vf -= Math.sign(vf) * Math.min(Math.abs(vf), drag * dt);
  // wet tyres: sideways slip fades only as fast as the grip allows
  const grip = hb ? 2.6 : c.brake && vf > 9 ? 5 : 7.4; vl -= Math.sign(vl) * Math.min(Math.abs(vl), Math.min(grip, 1 + Math.abs(vl) * 9) * dt); if (sp0 > 9 && Math.abs(vl) > 2.4) c.slide = 1; else c.slide = damp(c.slide || 0, 0, 4, dt);
  const want = (I.r - I.l) * lerp(.62, .1, smooth(1, 17, Math.abs(vf))); c.steer = damp(c.steer, want, Math.abs(want) > Math.abs(c.steer) ? 4.2 : 7, dt); const wb = t.ax[1] - t.ax[0]; c.yr = damp(c.yr, -vf * Math.tan(c.steer) / wb * (hb ? 1.45 : 1), hb ? 3 : Math.abs(vl) > 2 ? 3.2 : 7, dt); c.yaw += c.yr * dt;
  c.vel.set(sx * vf - sz * vl, 0, sz * vf + sx * vl); c.pos.x += c.vel.x * dt; c.pos.z += c.vel.z * dt;
  // walls, wrecks, posts
  let hit = 0; sx = -Math.sin(c.yaw); sz = -Math.cos(c.yaw); const rr = t.hw - .02, reach = t.L / 2 - rr + .06;
  for (let pass = 0; pass < 2; pass++) for (let k = -1; k <= 1; k++) { const ox = sx * reach * k, oz = sz * reach * k, x = c.pos.x + ox, z = c.pos.z + oz; for (const s of solidsNear(x, z)) { if (s === c.solid || s.h < .32 || s.y0 > 1.6) continue; const qx = clamp(x, s.x0, s.x1), qz = clamp(z, s.z0, s.z1); let dx = x - qx, dz = z - qz; const d2 = dx * dx + dz * dz; if (d2 >= rr * rr) continue; if (d2 > 1e-6) { const d = Math.sqrt(d2); hit = Math.max(hit, bump(c, dx / d, dz / d, rr - d, ox, oz, dt)); } else { const e = [x - s.x0, s.x1 - x, z - s.z0, s.z1 - z], m = Math.min(...e), i = e.indexOf(m); hit = Math.max(hit, bump(c, i === 0 ? -1 : i === 1 ? 1 : 0, i === 2 ? -1 : i === 3 ? 1 : 0, m + rr, ox, oz, dt)); } } }
  // edge of the world: the water, and the bridge rails
  for (let k = -1; k <= 1; k += 2) { const ox = sx * reach * k, oz = sz * reach * k, x = c.pos.x + ox, z = c.pos.z + oz; if (z < BRIDGE_Z + 1.4 && Math.abs(x) > 8.5) hit = Math.max(hit, bump(c, 0, 1, BRIDGE_Z + 1.4 - z, ox, oz, dt)); else if (z < BRIDGE_Z && Math.abs(x) > 7.3 - rr) hit = Math.max(hit, bump(c, -Math.sign(x), 0, Math.abs(x) - 7.3 + rr, ox, oz, dt)); if (Math.abs(x) > 243 - rr && z > BRIDGE_Z) hit = Math.max(hit, bump(c, -Math.sign(x), 0, Math.abs(x) - 243 + rr, ox, oz, dt)); if (z > 243 - rr) hit = Math.max(hit, bump(c, 0, -1, z - 243 + rr, ox, oz, dt)); }
  crash(c, hit); ram(c, sx, sz, rr, dt);
  c.speed = c.vel.x * sx + c.vel.z * sz; c.spin += c.speed * dt / t.r; const acc = clamp((c.speed - vf0) / Math.max(dt, .001), -14, 14); c.pv += (acc * .09 - c.pitch * 60 - c.pv * 7) * dt; c.rv += (-c.yr * c.speed * .075 - c.roll * 55 - c.rv * 6.5) * dt; c.pitch = clamp(c.pitch + c.pv * dt, -.07, .07); c.roll = clamp(c.roll + c.rv * dt, -.09, .09); moveSolid(c);
}
// Creatures in the way. Small ones burst, human-size ones fly, giants kick.
function ram(c, sx, sz, rr, dt) {
  const v = Math.hypot(c.vel.x, c.vel.z), hl = c.t.L / 2; for (const b of G.beasts) {
    const k = b.def.kind, dx = b.pos.x - c.pos.x, dz = b.pos.z - c.pos.z; if (Math.abs(dx) > 60 || Math.abs(dz) > 60 || !b.visible) continue;
    if (k === 'giant' || k === 'colossus') { if (c.kickT > 0) continue; for (const ch of b.chains) { if (ch.c.o.mode !== 'leg' || !ch.init) continue; const f = ch.foot, fx = c.pos.x - f.x, fz = c.pos.z - f.z; if (f.y > 2.6 || Math.abs(fx) > 4 || Math.abs(fz) > 4) continue; const al = clamp(-(fx * sx + fz * sz), -hl, hl), nx = fx + sx * al, nz = fz + sz * al, d = Math.hypot(nx, nz); if (d > rr + .75) continue; const mv = ch.step >= 0 && ch.step < .95, q = d || 1, hit = bump(c, nx / q, nz / q, Math.max(0, rr + .75 - d), sx * al, sz * al, dt); if (mv) { c.kickT = 1.6; c.vel.x += nx / q * 8.5; c.vel.z += nz / q * 8.5; c.yr += (al < 0 ? 1 : -1) * 2.4; c.rv += 1.2; damage(c, .2); G.sfx('crash', c.pos, { loud: 1.3, pitch: .7 }); if (G.player.car === c) { G.shake = 1.4; say('It kicked the car.'); } c.flick = 1; } else crash(c, hit * 1.2); break; } continue; }
    if (b.dead || b.pos.y > c.pos.y + 1.7 || v < 2.5) continue; const f = dx * sx + dz * sz, l = dx * -sz + dz * sx, small = k === 'swarm', m = small ? .25 : .45; if (Math.abs(f) > hl + m || Math.abs(l) > rr + m) continue; if (k === 'heights' && b.up && b.up.y < .5) continue;
    b.hunting = false; b.dead = true;
    if (small) { b.setVisible(false); hurled.push({ b, small, t: 9 + Math.random() * 6 }); G.sfx('splat', b.pos); for (let i = 0; i < 5; i++) puff(b.pos.x, .3, b.pos.z, .012, .35, .9, .7); c.pv += .25; damage(c, .004); c.vel.multiplyScalar(.985); }
    else { const s = Math.sign(l) || 1, tx = sx + -sz * s * .45, tz = sz + sx * s * .45, n = Math.hypot(tx, tz), y = G.ground(b.pos.x, b.pos.z); hurled.push({ b, t: 2.8, age: 0, vx: tx / n * 9, vz: tz / n * 9, y }); G.sfx('splat', b.pos, { loud: 1.2, pitch: .7 }); G.sfx(b.def.voice || 'screech', b.pos, { pitch: 1.2 }); crash(c, Math.max(4, v * .55)); c.vel.multiplyScalar(.55); damage(c, .05); }
  }
}
function hurledUpdate(dt) { for (let i = hurled.length - 1; i >= 0; i--) { const h = hurled[i], b = h.b; if (!G.beasts.includes(b)) { hurled.splice(i, 1); continue; } h.t -= dt;
  if (h.small) { if (h.t <= 0) { b.dead = false; b.mem = {}; b.def.spawn(b); b.setVisible(true); hurled.splice(i, 1); } continue; }
  h.age += dt; const k = clamp(h.age / .85); if (k < 1) { b.pos.x += h.vx * dt * (1 - k * .5); b.pos.z += h.vz * dt * (1 - k * .5); collide(b.pos, .5); b.pos.y = h.y + Math.sin(k * Math.PI) * 1.5; b.vel.set(0, 0, 0); } else b.pos.y = damp(b.pos.y, G.ground(b.pos.x, b.pos.z), 14, dt); const up = clamp(h.t / .7), q = Math.min(k * 1.5, 1) * up; b.pitch = -1.45 * q; b.hOff = Math.min(0, -(b.tpl.H || 1.8) * .36 * q);
  if (h.t <= 0) { b.dead = false; b.pitch = 0; b.hOff = 0; const m = b.mem; m.stun = G.t + 2; if (m.s) { m.s = 'back'; m.bt = 2.2; m.cool = 4; } hurled.splice(i, 1); } } }

// ---------------------------------------------------------------- drawing one car
function poseCar(c) {
  const g = c.mesh, sx = -Math.sin(c.yaw), sz = -Math.cos(c.yaw), q = 1.35, gf = G.ground(c.pos.x + sx * q, c.pos.z + sz * q), gb = G.ground(c.pos.x - sx * q, c.pos.z - sz * q), gl = G.ground(c.pos.x + sz * .75, c.pos.z - sx * .75), gr = G.ground(c.pos.x - sz * .75, c.pos.z + sx * .75), dt = Math.min(G.dt || .016, .05);
  c.pos.y = damp(c.pos.y, (gf + gb) / 2, 14, dt); c.sl = damp(c.sl || 0, Math.atan2(gf - gb, q * 2), 12, dt); c.cl = damp(c.cl || 0, Math.atan2(gr - gl, 1.5), 12, dt); const idle = c.engine ? .0016 * Math.sin(G.t * 71) * (c.dying > 0 ? 4 : 1) : 0, rough = clamp(Math.abs(c.speed) / 17) * .006 * (Math.sin(G.t * 31 + c.pos.x) + Math.sin(G.t * 19.3));
  g.position.set(c.pos.x, c.pos.y + idle * 2 + rough, c.pos.z); g.rotation.set(c.pitch + c.sl, c.yaw, c.roll + c.cl + idle); g.scale.y = 1 - .42 * (c.crush || 0); g.updateMatrixWorld(true);
  const t = c.t; for (let i = 0; i < 4; i++) { const s = i & 1 ? 1 : -1, f = i < 2; we.set(-c.spin, f ? -c.steer * 1.1 : 0, 0); wq.setFromEuler(we); wm.compose(a1.set(s * (t.hw - .13), t.r - idle * 2 - rough, f ? t.ax[0] : t.ax[1]), wq, ws.setScalar(t.r)); wm.premultiply(g.matrixWorld); wheels.setMatrixAt(c.id * 4 + i, wm); } wheels.instanceMatrix.needsUpdate = true;
}
function carGlow(c, drv) {
  const t = c.t, hz = -t.L / 2 - .06, tz = t.L / 2 + .05, big = t.roof > 1.7, fy = along(t.top, -t.L / 2 + .03) - (big ? .1 : .055), ty = along(t.top, t.L / 2 - .05) - (big ? .22 : .12), g = (x, y, z, s, r, gg, b) => { local(c, x, y, z, a1); sprite(a1.x, a1.y, a1.z, s, r, gg, b); };
  const blink = (G.t * 1.15 + c.id * .37) % 1, bl = c.lights === false || drv && c.state === 'ok' ? 0 : blink < .48 ? smooth(0, .06, blink) * (1 - smooth(.42, .48, blink)) : 0; // hazards
  if (bl > 0) for (const s of [1, -1]) { g(s * t.hw * .84, fy, hz - .02, 1.5, 2.6 * bl, .95 * bl, .1 * bl); g(s * t.hw * .86, ty, tz, 1.5, 2.6 * bl, .95 * bl, .1 * bl); }
  if (!drv) { const k = c.lights === false ? 0 : c.state === 'ok' ? .85 : .4 + .4 * (Math.sin(G.t * 17 + c.id) > .2 ? 1 : 0); g(0, t.roof - .16, lerp(t.ws[1], t.rw[1], .35), 1.5, .8 * k, .58 * k, .3 * k); c.light.power = c.lights === false ? 0 : 5 + 20 * bl; } else c.light.power = bl * 16;
  local(c, 0, t.roof + .5, 0, c.light.pos);
  if (drv) { const k = lampLevel(c); for (const s of [1, -1]) g(s * t.hw * .67, fy, hz - .03, 2.2, 1.9 * k, 1.6 * k, 1.1 * k); const b = c.brake ? 2.2 : .5; for (const s of [1, -1]) g(s * t.hw * .7, ty, tz, c.brake ? 1.2 : .7, b, .05 * b, .03 * b); }
}
const lampLevel = c => { if (c.lights === false || G.story && !G.player.light) return 0; const base = c.engine ? 1 : c.state === 'ok' ? .55 : .3; return base * (c.flick > 0 && Math.sin(G.t * 60) + Math.sin(G.t * 37) > 0 ? .15 : 1) * (c.dying > 0 && Math.sin(G.t * 41) > .5 ? .35 : 1); };

// ---------------------------------------------------------------- camera and cockpit
function view(c, dt, I) {
  const p = G.player, t = c.t, cam = G.camera; if (I.toggleView && !viewWas) { chase = !chase; if (chase) chasePos.copy(cam.position); } viewWas = !!I.toggleView; cock.g.visible = !chase; p.viewChase = chase;
  if (!chase) { local(c, -.38, t.roof - .28, t.ws[0] + 1.06 - c.pitch * 1.2, cam.position); const s = G.shake * .02; cam.position.x += (Math.random() - .5) * s; cam.position.y += (Math.random() - .5) * s; cam.rotation.set(p.pitch + c.pitch * .55 + c.sl, c.yaw + p.yaw - c.steer * .22 * clamp(Math.abs(c.speed) / 4), (c.roll + c.cl) * .6); }
  else { const y = c.yaw + p.yaw, d = t.L / 2 + 4.2, e = clamp(.24 - p.pitch, .05, 1.1); a2.set(c.pos.x, c.pos.y + t.roof + .2, c.pos.z); a3.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)); let q = d; for (let k = .8; k < d; k += .35) { const x = a2.x + a3.x * k, yy = a2.y + a3.y * k, z = a2.z + a3.z * k; let hit = false; for (const s of solidsNear(x, z)) if (s !== c.solid && yy < s.h && yy > (s.y0 || 0) && x > s.x0 - .3 && x < s.x1 + .3 && z > s.z0 - .3 && z < s.z1 + .3) { hit = true; break; } if (hit) { q = Math.max(.8, k - .4); break; } } a3.multiplyScalar(q).add(a2); chasePos.lerp(a3, 1 - Math.exp(-9 * dt)); if (chasePos.distanceTo(a3) > 6) chasePos.copy(a3); cam.position.copy(chasePos); cam.position.y += (Math.random() - .5) * G.shake * .08; a1.set(c.pos.x - Math.sin(y) * 2, c.pos.y + t.roof - .1, c.pos.z - Math.cos(y) * 2); cam.lookAt(a1); }
  // dials: needle 0 points to the lower left
  const ang = k => (.5 - clamp(k)) * Math.PI * 1.44, lit = c.state === 'ok' ? 1 : .55; cock.need[0].rotation.z = damp(cock.need[0].rotation.z, ang(Math.abs(c.speed) * 3.6 / 70), 10, dt); cock.need[1].rotation.z = damp(cock.need[1].rotation.z, ang(c.fuel), 4, dt); cock.need[2].rotation.z = damp(cock.need[2].rotation.z, ang(c.temp), 3, dt); cock.dial.material.color.setScalar(.6 * lit * (c.flick > 0 && Math.random() < .5 ? .3 : 1)); cock.warn[0].visible = c.fuel < .15 && G.t % .8 < .5; cock.warn[1].visible = c.state === 'broken' || c.dying > 0 || c.cond < .35 && G.t % 1 < .6; cock.wheel.rotation.z = -c.steer * 3.4;
  const r = cock.rain.material.uniforms; if (c.engine || c.state === 'ok') c.wipe = ((c.wipe || 0) + dt / 1.7) % 1; r.uW.value = c.wipe || 0; r.uV.value = c.speed; r.uL.value = 1; const u = c.wipe < .5 ? c.wipe * 2 : 2 - c.wipe * 2, an = lerp(.94, .08, u) * Math.PI - Math.PI / 2; for (const w of cock.wipe) w.userData.m.rotation.z = an;
}

// ---------------------------------------------------------------- interactions (player.js shows the nearest and calls run)
const acts = []; let nAct = 0;
function offer(pos, r, label, hold, priority, run) { const o = acts[nAct] || (acts[nAct] = { pos: V() }); nAct++; o.pos.copy(pos); o.r = r; o.label = label; o.hold = hold; o.priority = priority; o.run = run; G.interact.push(o); return o; }
const near = (p, x, z, r) => Math.abs(p.x - x) < r && Math.abs(p.z - z) < r && Math.hypot(p.x - x, p.z - z) < r;
function fill(c, full) { const p = G.player; if (!full) { if (p.gas < 1) return; p.gas--; } c.fuel = full ? 1 : clamp(c.fuel + .45); if (c.state === 'dry') c.state = 'ok'; G.sfx('gas', c.pos); say(full ? 'The tank is full.' : 'That should get you somewhere.'); }
function fix(c) { c.cond = clamp(Math.max(c.cond + .3, .6)); c.dying = 0; c.temp = .4; c.state = c.fuel > 0 ? 'ok' : 'dry'; G.sfx('repair', c.pos); say(c.state === 'dry' ? 'Fixed, but the tank is empty.' : 'It should run again.'); }
let fixT = 0;
function interactions(dt, I) {
  nAct = 0; const p = G.player, car = p.car; if (G.state !== 'play' || p.hidden) return;
  if (car) { a2.copy(p.pos); if (Math.abs(car.speed) < 4.5) offer(a2, 9, 'Get out', .25, 1, () => leave(car)); if (Math.abs(car.speed) < 1 && car.fuel < .97) for (const s of pumps()) if (near(car.pos, s.x, s.z, 7)) { offer(a2, 9, 'Fill the tank', 3, 5, () => fill(car, true)); break; } return; }
  let busy = false; for (const c of G.cars) { if (c.gone || c.locked || !near(p.pos, c.pos.x, c.pos.z, 7)) continue; const t = c.t;
    if (c.state === 'broken' && c.noFix) continue; if (c.state === 'broken') { local(c, 0, .8, -t.L / 2 - .35, a2); offer(a2, 1.9, 'Fix engine', 3.5, 4, () => fix(c)); if (I.use && near(p.pos, a2.x, a2.z, 1.9)) { busy = true; p.noise = Math.max(p.noise || 0, 20); if ((fixT -= dt) <= 0) { fixT = .85; G.sfx('repair', c.pos, { loud: .7, pitch: .9 + Math.random() * .2 }); } } }
    else { const dry = c.state === 'dry' || c.fuel < .02; if (!dry) { local(c, 0, .9, 0, a2); offer(a2, t.L / 2 + .9, 'Drive', .25, 1, () => enter(c)); } if (p.gas > 0 && c.fuel < .8) { local(c, 0, .9, dry ? 0 : t.L / 2 + .2, a2); offer(a2, dry ? t.L / 2 + 1 : 1.7, 'Pour gas', 2, 3, () => fill(c)); } else if (dry) { local(c, 0, .9, 0, a2); offer(a2, t.L / 2 + .9, 'Empty tank. Bring a gas can', .2, 0, () => say('Gas cans blink red. Look along the sidewalks.')); } } }
  if (!busy) fixT = 0;
  for (let i = 0; i < canList.length; i++) { const c = canList[i]; if (c.on && p.gas < 2 && near(p.pos, c.pos.x, c.pos.z, 2.4)) offer(c.pos, 2.1, 'Take gas can', .2, 3, c.take || (c.take = () => takeCan(c, i))); }
  for (const s of pumps()) { if (!near(p.pos, s.x, s.z, 3.9)) continue; a2.set(s.x, .9, s.z); const c = G.cars.find(c => !c.gone && c.fuel < .9 && near(c.pos, s.x, s.z, 7.5)); if (c) offer(a2, 3.8, 'Fill the car', 3, 4, () => fill(c, true)); else if (p.gas < 2 && !(s.wait > G.t)) offer(a2, 3.8, 'Take gas can', .8, 3, () => { p.gas++; s.wait = G.t + 40; G.sfx('gas', p.pos); say('Gas can. Pour it into a car.'); }); }
}
let pumpList = null, pumpN = -1; const pumps = () => { const g = G.gasStations; if (pumpN !== g.length) { pumpN = g.length; pumpList = g.flatMap(s => (Array.isArray(s.pumps) && s.pumps.length ? s.pumps : [s]).map(q => Array.isArray(q) ? { x: q[0], z: q[q.length - 1] } : XZ(q))); } return pumpList; };

// ---------------------------------------------------------------- every frame
export function updateCars(dt) {
  if (!cans) return; const p = G.player, I = G.input || IN0, car = p.car, cam = G.camera; sp.n = 0; if (car) car.chased = hunted();
  for (const m of wrecks) { const b = m.geometry.boundingSphere; m.visible = Math.hypot(b.center.x - cam.position.x, b.center.z - cam.position.z) - b.radius < 105; }
  for (const c of G.cars) {
    if (c.gone) { c.hazards = false; continue; } const drv = c === car; c.hazards = c.lights !== false && (!drv || c.state !== 'ok'); if (!drv) c.engine = false; if (drv || c.vel.x || c.vel.z || c.yr) { drive(c, dt, I); poseCar(c); } const d = Math.hypot(c.pos.x - cam.position.x, c.pos.z - cam.position.z); c.mesh.visible = drv || d < 190; if (d < 260) carGlow(c, drv);
    if (d < 140 && (c.state === 'broken' || c.dying > 0 || c.engine && c.cond < .35)) { c.smk = (c.smk || 0) - dt; if (c.smk <= 0) { c.smk = c.dying > 0 ? .04 : c.state === 'broken' ? .09 : .25; hoodSmoke(c, c.dying > 0 ? .07 : .2, c.dying > 0 ? .8 : .6); } }
  }
  if (car) {
    const t = car.t; car.pos && p.pos.set(car.pos.x, car.pos.y, car.pos.z); p.vel.copy(car.vel);
    if (G.state === 'play') view(car, dt, I); else cock.g.visible = false;
    const k = lampLevel(car), fy = along(t.top, -t.L / 2 + .03) - .05; cones.visible = true; coneMat.uniforms.uI.value = k * (chase ? .2 : .13) * (.6 + .5 * G.night); for (const m of cones.children) { m.position.set(m.userData.s * t.hw * .67, fy, -t.L / 2 - .08); } cones.position.copy(car.mesh.position); cones.quaternion.copy(car.mesh.quaternion);
    spot.intensity = (205 - 80 * G.night) * k; local(car, 0, fy + .25, -t.L / 2 - .1, spot.position); local(car, 0, -.6, -t.L / 2 - 16, spot.target.position); spot.target.updateMatrixWorld();
  } else if (cones.visible) { cones.visible = false; spot.intensity = 0; cock.g.removeFromParent(); cock.car = null; }
  hurledUpdate(dt);
  for (let i = 0; i < canList.length; i++) { const c = canList[i]; if (!c.on) { if ((c.wait -= dt) <= 0) putCan(c, i, true); continue; } const b = .5 + .5 * Math.sin(G.t * 2.1 + i), f = (G.t * .7 + i * .31) % 1 < .12 ? 1 : 0, d = Math.hypot(c.pos.x - cam.position.x, c.pos.z - cam.position.z); c.light.power = 2.5 + 2 * b + 4 * f; if (d < 170) { sprite(c.pos.x, c.pos.y + .28, c.pos.z, 1.7, .3 + .12 * b, .03, .02); sprite(c.pos.x, c.pos.y + .58, c.pos.z, .7 + f * .9, .5 + 2.6 * f, .06 + .1 * f, .04); } }
  for (let i = puffs.length - 1; i >= 0; i--) { const q = puffs[i]; q.age += dt; if (q.age > q.life) { puffs.splice(i, 1); continue; } const k = q.age / q.life; q.x += q.vx * dt; q.y += q.vy * dt * (1 - k * .5); q.z += q.vz * dt; const s = q.k * (1 - .45 * G.night); sprite(q.x, q.y, q.z, q.size * (1 + k * 4.5), s, s, s * .97, .9 * smooth(0, .12, k) * (1 - k) * (1 - k)); }
  const g = spMesh.geometry; g.setDrawRange(0, sp.n); g.attributes.position.needsUpdate = g.attributes.col.needsUpdate = g.attributes.size.needsUpdate = true; spMesh.material.uniforms.uS.value = G.renderer.domElement.height * .5 * cam.projectionMatrix.elements[5];
  interactions(dt, I);
}
