/* Polly — shared 3D engine.
   One WebGL canvas fixed over the page; every [View] draws into its own element's rectangle (scissor),
   so the coins grid can show dozens of live models without dozens of WebGL contexts. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export { THREE };
export const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const MINT = 0x3fe0c0;

let renderer = null, envTex = null, canvas = null;
const views = new Set();
let soloView = null;
/* while a full-screen viewer or dialog is open, only its view draws and the canvas sits above it */
export function solo(v) { soloView = v; if (canvas) canvas.style.zIndex = v ? 75 : ''; }
export const pointer = { x: 0, y: 0 };
addEventListener('pointermove', e => { pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });

export function glReady() {
  if (renderer) return true;
  canvas = document.createElement('canvas');
  canvas.className = 'gl-stage'; canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { document.documentElement.classList.add('no-gl'); canvas.remove(); return false; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  const pm = new THREE.PMREMGenerator(renderer);
  envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  requestAnimationFrame(loop);
  return true;
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const pr = renderer.getPixelRatio();
  if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) renderer.setSize(w, h, false);
  renderer.setScissorTest(false); renderer.clear(); renderer.setScissorTest(true);
  for (const v of (soloView ? [soloView] : views)) {
    if (!v.el.isConnected) { views.delete(v); continue; }
    if (v.hidden) continue;
    const r = v.el.getBoundingClientRect();
    if (r.bottom < -40 || r.top > h + 40 || r.right < 0 || r.left > w || r.width < 4 || r.height < 4) continue;
    v.tick(dt, r);
    const b = h - r.bottom;
    renderer.setViewport(r.left, b, r.width, r.height);
    renderer.setScissor(r.left, b, r.width, r.height);
    v.camera.aspect = r.width / r.height; v.camera.updateProjectionMatrix();
    renderer.render(v.scene, v.camera);
  }
}

export class View {
  constructor(el, o = {}) {
    this.el = el;
    this.o = Object.assign({ dist: 4.4, fov: 30, spin: 0.35, drag: true, tilt: 0.1, follow: 0, bob: 1, size: 2, lights: 'studio' }, o);
    this.scene = new THREE.Scene();
    this.scene.environment = envTex;
    this.camera = new THREE.PerspectiveCamera(this.o.fov, 1, 0.1, 100);
    this.camera.position.set(0, 0, this.o.dist);
    const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(3, 4, 5);
    const rim = new THREE.DirectionalLight(MINT, 2.4); rim.position.set(-4, 1.5, -3);
    const fill = new THREE.DirectionalLight(0x9fd8ff, 0.6); fill.position.set(-3, -2, 4);
    this.scene.add(key, rim, fill, new THREE.AmbientLight(0xffffff, 0.22));
    this.root = new THREE.Group(); this.pivot = new THREE.Group();
    this.root.add(this.pivot); this.scene.add(this.root);
    this.rotY = (o.startRot ?? Math.random() * 6.28); this.rotX = 0; this.vel = this.o.spin;
    this.extraY = 0; this.extraX = 0; this.t = Math.random() * 10; this.dragging = false;
    this.onFrame = null; this.hidden = false;
    if (this.o.drag) this.bindDrag();
    views.add(this);
    if (o.object) this.set(o.object);
  }
  set(obj, refit = true) {
    for (const c of [...this.pivot.children]) { this.pivot.remove(c); if (!c.children[0]?.userData.shared) dispose(c); }
    this.obj = null;
    if (!obj) return;
    const g = new THREE.Group(); g.add(obj);
    if (refit) fit(obj, this.o.size);
    this.pivot.add(g); this.obj = obj;
  }
  bindDrag() {
    const el = this.el; let lx = 0, ly = 0, lt = 0;
    el.style.touchAction = 'pan-y'; el.style.cursor = 'grab';
    el.addEventListener('pointerdown', e => {
      this.dragging = true; lx = e.clientX; ly = e.clientY; lt = performance.now();
      el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing';
    });
    el.addEventListener('pointermove', e => {
      if (!this.dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly, now = performance.now();
      this.rotY += dx * 0.012; this.rotX = Math.max(-0.7, Math.min(0.7, this.rotX + dy * 0.006));
      this.vel = dx * 0.012 / Math.max(0.016, (now - lt) / 1000);
      lx = e.clientX; ly = e.clientY; lt = now;
    });
    const up = () => { this.dragging = false; el.style.cursor = 'grab'; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  tick(dt) {
    this.t += dt;
    if (!this.dragging) {
      this.rotY += this.vel * dt * (RM ? 0.15 : 1);
      this.vel += (this.o.spin - this.vel) * Math.min(1, dt * 1.6);
      this.rotX *= 1 - Math.min(1, dt * 1.2);
    }
    const fx = this.o.follow ? pointer.x * 0.45 * this.o.follow : 0;
    const fy = this.o.follow ? pointer.y * 0.25 * this.o.follow : 0;
    const k = Math.min(1, dt * 7);
    this.root.rotation.y += (this.rotY + fx + this.extraY - this.root.rotation.y) * k;
    this.root.rotation.x += (this.rotX + this.o.tilt + fy + this.extraX - this.root.rotation.x) * k;
    if (!RM) this.pivot.position.y = Math.sin(this.t * 1.5) * 0.05 * this.o.bob;
    if (this.onFrame) this.onFrame(dt, this.t, this);
  }
  destroy() { views.delete(this); }
}

export function normalize(obj, size = 2) { fit(obj, size); obj.updateMatrixWorld(true); return obj; }
function fit(obj, size) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const k = size / Math.max(s.x, s.y, s.z, 1e-6);
  obj.scale.multiplyScalar(k);
  obj.position.sub(c.multiplyScalar(k));
}
function dispose(o) {
  o.traverse(n => {
    if (n.geometry) n.geometry.dispose();
    if (n.material) [].concat(n.material).forEach(m => { if (m.map && !m.map.userData.keep) m.map.dispose(); m.dispose(); });
  });
}

/* ---------- seeded helpers ---------- */
export function rng(seed) {
  let a = typeof seed === 'string' ? hash(seed) : seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ---------- materials ---------- */
const WHITE = new THREE.Color(0xffffff);
export const LEVELS = [
  { name: 'Wire', mc: 0 }, { name: 'Facet', mc: 25000 }, { name: 'Gloss', mc: 69000 }, { name: 'Legend', mc: 250000 }
];
export function levelFor(mc) { let l = 0; LEVELS.forEach((L, i) => { if (mc >= L.mc) l = i; }); return l; }

function material(style, color, level) {
  const c = new THREE.Color(color);
  if (level === 0) return new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color(MINT), 0.5), wireframe: true, transparent: true, opacity: 0.95 });
  if (level === 1) return new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.2, flatShading: true });
  switch (style) {
    case 'chrome': return new THREE.MeshStandardMaterial({ color: c.clone().lerp(WHITE, 0.6), metalness: 0.92, roughness: 0.2, envMapIntensity: 1.7 });
    case 'glass': return new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.15, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 1, iridescenceIOR: 1.5, envMapIntensity: 1.3 });
    case 'gold': return new THREE.MeshStandardMaterial({ color: 0xf3c35a, metalness: 1, roughness: 0.16, envMapIntensity: 1.6 });
    case 'clay': return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.4 });
    default: return new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.3, flatShading: true });
  }
}
const eyeMat = () => new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.05, clearcoat: 1, metalness: 0.2 });
const shineMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff });
const goldMat = () => new THREE.MeshStandardMaterial({ color: 0xf3c35a, metalness: 1, roughness: 0.16 });
const seg = l => [[6, 4], [10, 7], [40, 28], [48, 32]][l];

function sphere(r, mat, l, sx = 1, sy = 1, sz = 1) {
  const [w, h] = seg(l);
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, w, h), mat);
  m.scale.set(sx, sy, sz); return m;
}
function eyes(g, l, { x = 0.32, y = 0.18, z = 0.86, r = 0.17 } = {}) {
  if (l === 0) return;
  for (const s of [-1, 1]) {
    const e = sphere(r, eyeMat(), Math.max(2, l)); e.position.set(x * s, y, z); e.scale.z = 0.6; g.add(e);
    const h = sphere(r * 0.32, shineMat(), 2); h.position.set(x * s + r * 0.35, y + r * 0.38, z + r * 0.5); g.add(h);
  }
}
function displace(geo, amp, f, seed) {
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * f + seed) * Math.sin(v.y * f * 1.3 + seed * 2) * Math.sin(v.z * f * 0.9 + seed * 3);
    v.multiplyScalar(1 + n * amp); p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals(); return geo;
}

/* ---------- shape builders: (spec, level, R) => Group ---------- */
const B = {
  mascot(s, l, R) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(1, [1, 1, 2, 2][l]), material(s.style || 'glass', s.color, l));
    g.add(body);
    eyes(g, l, { x: 0.33, y: 0.12, z: 0.8, r: 0.19 });
    const limbM = l === 0 ? body.material : new THREE.MeshStandardMaterial({ color: 0xd8e2e0, metalness: 1, roughness: 0.14, flatShading: true });
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, l > 1 ? 1 : 0), limbM); arm.scale.set(0.8, 1.4, 0.8); arm.position.set(1.02 * sx, -0.32, 0.12); arm.rotation.z = 0.5 * sx; g.add(arm);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.42), limbM); foot.position.set(0.36 * sx, -1.06, 0.12); g.add(foot);
    }
    return g;
  },
  blob(s, l, R) {
    const g = new THREE.Group();
    const geo = displace(new THREE.IcosahedronGeometry(1, [1, 2, 5, 6][l]), 0.16, 2.2, R() * 6);
    g.add(new THREE.Mesh(geo, material(s.style, s.color, l)));
    eyes(g, l, { x: 0.3, y: 0.15, z: 0.88, r: 0.16 });
    return g;
  },
  cat(s, l) {
    const g = new THREE.Group(), m = material(s.style, s.color, l);
    g.add(sphere(1, m, l, 1.08, 0.92, 0.95));
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.6, l < 2 ? 4 : 24), m); e.position.set(0.58 * sx, 0.88, 0); e.rotation.z = -0.35 * sx; g.add(e); }
    eyes(g, l, { x: 0.36, y: 0.12, z: 0.82, r: 0.17 });
    if (l) { const n = sphere(0.07, new THREE.MeshStandardMaterial({ color: 0xff8fa3, roughness: 0.4 }), 2); n.position.set(0, -0.1, 0.93); g.add(n); }
    return g;
  },
  frog(s, l) {
    const g = new THREE.Group(), m = material(s.style, s.color, l);
    g.add(sphere(1, m, l, 1.15, 0.72, 0.95));
    for (const sx of [-1, 1]) {
      const b = sphere(0.34, m, l); b.position.set(0.48 * sx, 0.6, 0.35); g.add(b);
      if (l) { const p = sphere(0.18, eyeMat(), 2); p.position.set(0.48 * sx, 0.66, 0.62); p.scale.z = 0.6; g.add(p); const h = sphere(0.06, shineMat(), 2); h.position.set(0.48 * sx + 0.06, 0.73, 0.72); g.add(h); }
    }
    if (l) { const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 8, 32, Math.PI), eyeMat()); mouth.rotation.z = Math.PI; mouth.position.set(0, 0.02, 0.88); mouth.scale.y = 0.5; g.add(mouth); }
    return g;
  },
  ghost(s, l) {
    const g = new THREE.Group(), m = material(s.style, s.color, l);
    const pts = []; const n = [8, 14, 40, 48][l];
    for (let i = 0; i <= n; i++) { const t = i / n; const a = t * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * 0.9 + (t > 0.98 ? 0 : 0), 0.9 + Math.cos(a) * 0.9 - 0.9 * (1 - Math.cos(a)) * 0)); }
    const prof = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push(new THREE.Vector2(Math.sin(a) * 0.9, 0.5 + Math.cos(a) * 0.9)); }
    prof.reverse(); prof.push(new THREE.Vector2(0.92, -0.9));
    const geo = new THREE.LatheGeometry(prof, [8, 14, 48, 64][l]);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < -0.85) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, y + Math.sin(a * 6) * 0.14); } }
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, m));
    eyes(g, l, { x: 0.3, y: 0.55, z: 0.82, r: 0.15 });
    return g;
  },
  crystal(s, l, R) {
    const g = new THREE.Group(), m = material(s.style, s.color, l);
    const n = 5 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, l > 2 ? 1 : 0), m);
      const a = (i / n) * Math.PI * 2, tilt = i === 0 ? 0 : 0.55 + R() * 0.3;
      c.scale.set(0.7, 2 + (i === 0 ? 0.8 : R()), 0.7);
      c.position.set(i === 0 ? 0 : Math.cos(a) * 0.35, i === 0 ? 0.2 : -0.1, i === 0 ? 0 : Math.sin(a) * 0.35);
      c.rotation.set(i === 0 ? 0 : Math.sin(a) * tilt, a, i === 0 ? 0 : -Math.cos(a) * tilt);
      g.add(c);
    }
    return g;
  },
  rocket(s, l) {
    const g = new THREE.Group(), m = material(s.style, s.color, l);
    const rs = [6, 8, 40, 48][l];
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 1.5, rs), m); g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, rs), m); nose.position.y = 1.15; g.add(nose);
    const acc = l ? new THREE.MeshStandardMaterial({ color: 0xff5a6a, roughness: 0.3, metalness: 0.3, flatShading: l === 1 }) : m;
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.5), acc); const a = i / 3 * Math.PI * 2;
      f.position.set(Math.cos(a) * 0.5, -0.6, Math.sin(a) * 0.5); f.rotation.y = -a; g.add(f);
    }
    if (l) { const w = new THREE.Mesh(new THREE.CircleGeometry(0.18, 24), eyeMat()); w.position.set(0, 0.25, 0.445); g.add(w); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 8, 24), goldMat()); rim.position.set(0, 0.25, 0.45); g.add(rim); }
    g.rotation.z = -0.35;
    return g;
  },
  mush(s, l, R) {
    const g = new THREE.Group(), m = material(s.style, s.color, l);
    const [w, h] = seg(l);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, w, h, 0, Math.PI * 2, 0, Math.PI / 2), m); cap.scale.set(1.1, 0.75, 1.1); cap.position.y = 0.1; g.add(cap);
    const stemM = l ? new THREE.MeshPhysicalMaterial({ color: 0xf3ede2, roughness: 0.6, flatShading: l === 1 }) : m;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.9, w), stemM); stem.position.y = -0.36; g.add(stem);
    if (l) for (let i = 0; i < 7; i++) { const a = R() * 6.28, b = 0.3 + R() * 0.8; const d = sphere(0.11, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), 2, 1, 0.45, 1); d.position.set(Math.cos(a) * Math.sin(b) * 1.1, 0.1 + Math.cos(b) * 0.75, Math.sin(a) * Math.sin(b) * 1.1); d.lookAt(0, -1, 0); g.add(d); }
    const face = new THREE.Group(); eyes(face, l, { x: 0.16, y: -0.3, z: 0.42, r: 0.08 }); g.add(face);
    return g;
  },
  duck(s, l) {
    const g = new THREE.Group(), m = material(s.style, s.color, l);
    const body = sphere(0.9, m, l, 1.25, 0.85, 1); body.position.set(0, -0.35, 0); g.add(body);
    const head = sphere(0.58, m, l); head.position.set(0, 0.55, 0.25); g.add(head);
    const beakM = l ? new THREE.MeshStandardMaterial({ color: 0xff9a2e, roughness: 0.35, flatShading: l === 1 }) : m;
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, l > 1 ? 24 : 6), beakM); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.45, 0.88); beak.scale.set(1.3, 1, 0.55); g.add(beak);
    eyes(g, l, { x: 0.24, y: 0.7, z: 0.72, r: 0.1 });
    return g;
  },
  knot(s, l) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusKnotGeometry(0.75, 0.24, [40, 64, 220, 260][l], [5, 8, 24, 32][l], 2, 3), material(s.style, s.color, l)));
    return g;
  },
  gem(s, l) {
    const g = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.75, 1, 0.45, [6, 8, 10, 12][l], 1); geo.translate(0, 0.25, 0);
    const bottom = new THREE.ConeGeometry(1, 1.25, [6, 8, 10, 12][l], 1); bottom.rotateX(Math.PI); bottom.translate(0, -0.6, 0);
    const m = material(s.style, s.color, l); if (m.flatShading === false) m.flatShading = true;
    g.add(new THREE.Mesh(geo, m), new THREE.Mesh(bottom, m));
    return g;
  },
  donut(s, l, R) {
    const g = new THREE.Group();
    const [a, b] = [[8, 5], [16, 10], [64, 40], [80, 48]][l];
    const dough = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.38, b, a), l ? new THREE.MeshPhysicalMaterial({ color: 0xe2a865, roughness: 0.6, flatShading: l === 1 }) : material(s.style, s.color, 0));
    g.add(dough);
    if (l) {
      const icing = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.4, b, a, Math.PI * 2), material(s.style, s.color, l));
      icing.scale.set(1.01, 1.01, 0.62); icing.position.z = 0.12; g.add(icing);
      const cols = [0xffffff, 0x3fe0c0, 0xffd23f, 0xff5a8a];
      for (let i = 0; i < 26; i++) { const t = R() * 6.28, rr = 0.55 + R() * 0.5; const sp = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.09, 2, 6), new THREE.MeshStandardMaterial({ color: cols[i % 4], roughness: 0.4 })); sp.position.set(Math.cos(t) * rr, Math.sin(t) * rr, 0.42); sp.rotation.z = R() * 6.28; g.add(sp); }
    }
    g.rotation.x = -0.35;
    return g;
  },
  coin(s, l) {
    const g = new THREE.Group();
    const tex = coinTexture(s);
    const rim = l === 3 ? goldMat() : new THREE.MeshStandardMaterial({ color: new THREE.Color(s.color).lerp(WHITE, 0.55), metalness: 1, roughness: 0.18 });
    const fm = new THREE.MeshStandardMaterial({ map: tex, metalness: l > 1 ? 0.55 : 0.2, roughness: 0.28 });
    const segs = [10, 18, 72, 96][l];
    if (l === 0) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.16, segs), material('', s.color, 0)); w.rotation.x = Math.PI / 2; g.add(w);
    } else {
      const side = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.16, segs, 1, true), rim); side.rotation.x = Math.PI / 2; g.add(side);
      const front = new THREE.Mesh(new THREE.CircleGeometry(1, segs), fm); front.position.z = 0.08; g.add(front);
      const back = new THREE.Mesh(new THREE.CircleGeometry(1, segs), fm); back.position.z = -0.08; back.rotation.y = Math.PI; g.add(back);
    }
    if (l) { const t = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 12, [18, 18, 96, 96][l]), rim); g.add(t); }
    return g;
  }
};

/* Canvas texture for coin faces: the coin's image if it has one, else ticker type */
const texCache = new Map();
function coinTexture(s) {
  const key = (s.img ? 'img:' + s.img.src : 'tk:' + s.ticker) + s.color;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  const col = new THREE.Color(s.color);
  const g = x.createRadialGradient(200, 170, 20, 256, 256, 300);
  g.addColorStop(0, '#' + col.clone().lerp(WHITE, 0.5).getHexString()); g.addColorStop(1, '#' + col.clone().multiplyScalar(0.45).getHexString());
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  if (s.img) {
    x.save(); x.beginPath(); x.arc(256, 256, 214, 0, Math.PI * 2); x.clip();
    const im = s.img, r = Math.max(428 / im.width, 428 / im.height);
    x.drawImage(im, 256 - im.width * r / 2, 256 - im.height * r / 2, im.width * r, im.height * r); x.restore();
  } else {
    x.fillStyle = 'rgba(255,255,255,.92)'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const t = ('$' + (s.ticker || 'POLLY')).slice(0, 9);
    x.font = `600 ${Math.min(150, 900 / t.length)}px Sora, sans-serif`; x.fillText(t, 256, 262);
  }
  x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 10; x.beginPath(); x.arc(256, 256, 226, 0, Math.PI * 2); x.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.userData.keep = true;
  texCache.set(key, tex); return tex;
}


/* ---------- hats (NFT trait): sit on the model's real top surface ---------- */
const HEAD = { mascot: [0, 1.05], blob: [0, 1.05], cat: [0, 0.82], frog: [-0.12, 0.68], ghost: [0, 0.92], duck: [0.25, 0.66], mush: [0, 0.75] };
function topAt(g, x, z, rad) {
  g.updateMatrixWorld(true); let top = -1e9; const v = new THREE.Vector3();
  g.traverse(n => { if (!n.isMesh) return; const p = n.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld); if ((v.x - x) ** 2 + (v.z - z) ** 2 < rad * rad && v.y > top) top = v.y; } });
  return top > -1e8 ? top : 1;
}
function hatMat(color, l, o = {}) {
  if (l === 0) return material('', color, 0);
  if (o.gold && l >= 2) return goldMat();
  if (l === 1) return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1, flatShading: true });
  return new THREE.MeshPhysicalMaterial({ color, roughness: o.rough ?? 0.38, metalness: o.metal ?? 0, clearcoat: 0.6, clearcoatRoughness: 0.3, emissive: o.glow ? color : 0x000000, emissiveIntensity: o.glow ? 0.9 : 0 });
}
const cyl = (rt, rb, h, m, l, open) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, [6, 10, 36, 44][l], 1, !!open), m);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const HAT = {
  Crown(l) { const h = new THREE.Group(), m = hatMat(0xf3c35a, l, { gold: true, metal: 1 });
    const band = cyl(0.55, 0.5, 0.32, m, l, true); band.material.side = THREE.DoubleSide; h.add(at(band, 0, 0.16, 0));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, c = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, [4, 6, 16, 20][l]), m); c.position.set(Math.sin(a) * 0.53, 0.46, Math.cos(a) * 0.53); h.add(c);
      if (l) h.add(at(sphere(0.05, hatMat(0xff3d6e, l, { rough: 0.1 }), 2), Math.sin(a) * 0.56, 0.17, Math.cos(a) * 0.56)); }
    return h; },
  'Top Hat'(l, s) { const h = new THREE.Group(), m = hatMat(0x16191b, l, { rough: 0.5 });
    h.add(at(cyl(0.85, 0.85, 0.06, m, l), 0, 0.03, 0), at(cyl(0.5, 0.52, 0.9, m, l), 0, 0.5, 0), at(cyl(0.53, 0.53, 0.15, hatMat(s.color, l), l), 0, 0.15, 0)); return h; },
  Cap(l, s, R) { const h = new THREE.Group(), col = [0xff4d5e, 0x2f6bff, 0x16191b, 0xffffff][Math.floor(R() * 4)], m = hatMat(col, l); const [w, hh] = seg(l);
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.68, w, hh, 0, Math.PI * 2, 0, Math.PI / 2), m); d.scale.y = 0.75; h.add(d);
    const b = cyl(0.42, 0.42, 0.05, m, l); b.scale.set(1.15, 1, 1); h.add(at(b, 0, 0.03, 0.6)); h.add(at(sphere(0.07, m, 2), 0, 0.52, 0)); return h; },
  Beanie(l, s, R) { const h = new THREE.Group(), col = [0xff7a3d, 0xffd23f, 0x3fe0c0, 0xa78bff][Math.floor(R() * 4)], m = hatMat(col, l, { rough: 0.8 }); const [w, hh] = seg(l);
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.7, w, hh, 0, Math.PI * 2, 0, Math.PI / 2), m); d.scale.y = 0.95; h.add(d);
    const f = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.12, [4, 6, 12, 14][l], [8, 14, 40, 48][l]), m); f.rotation.x = Math.PI / 2; h.add(at(f, 0, 0.06, 0));
    h.add(at(sphere(0.19, hatMat(0xffffff, l, { rough: 0.9 }), l), 0, 0.8, 0)); return h; },
  'Party Hat'(l, s, R) { const h = new THREE.Group(), col = [0xff3d8b, 0x2f6bff, 0x3fe0c0, 0xffd23f][Math.floor(R() * 4)];
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.05, [5, 8, 32, 40][l]), hatMat(col, l)); h.add(at(c, 0, 0.52, 0));
    for (const y of [0.3, 0.62]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.42 * (1 - (y + 0.0) / 1.05) + 0.015, 0.03, 6, [8, 14, 40, 48][l]), hatMat(0xffffff, l)); t.rotation.x = Math.PI / 2; h.add(at(t, 0, y, 0)); }
    h.add(at(sphere(0.12, hatMat(0xffffff, l), l), 0, 1.07, 0)); return h; },
  Horns(l, s, R) { const h = new THREE.Group(), m = hatMat(R() < 0.5 ? 0xd8263a : 0xf1e7d0, l);
    for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.6, [4, 6, 16, 20][l]), m); c.rotation.z = -0.55 * sx; h.add(at(c, 0.42 * sx, 0.18, 0)); } return h; },
  Antenna(l, s, R) { const h = new THREE.Group(), col = [0xff3d6e, 0x3fe0c0, 0xffd23f][Math.floor(R() * 3)];
    h.add(at(cyl(0.03, 0.03, 0.7, hatMat(0xc9d3d1, l, { metal: 1, rough: 0.2 }), l), 0, 0.33, 0), at(sphere(0.14, hatMat(col, l, { glow: true }), l), 0, 0.74, 0)); return h; },
  Propeller(l, s, R) { const h = new THREE.Group(); const [w, hh] = seg(l);
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.5, w, hh, 0, Math.PI * 2, 0, Math.PI / 2), hatMat(0x2f6bff, l)); d.scale.y = 0.6; h.add(d);
    h.add(at(cyl(0.03, 0.03, 0.22, hatMat(0xffd23f, l), l), 0, 0.38, 0));
    const p = new THREE.Group(); for (const [c, a] of [[0xff4d5e, 0], [0xffd23f, Math.PI]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.035, 0.16), hatMat(c, l)); b.position.x = Math.cos(a) * 0.31; p.add(b); }
    p.rotation.y = R() * 3; h.add(at(p, 0, 0.5, 0)); return h; },
  Bow(l) { const h = new THREE.Group(), m = hatMat(0xff5c9a, l);
    for (const sx of [-1, 1]) { const b = sphere(0.3, m, l, 1, 0.7, 0.4); b.rotation.z = 0.35 * sx; h.add(at(b, 0.27 * sx, 0.14, 0)); }
    h.add(at(sphere(0.11, m, l), 0, 0.14, 0)); h.rotation.z = -0.25; h.position.x = 0.2; return h; },
  Sprout(l) { const h = new THREE.Group(), m = hatMat(0x58c84a, l);
    h.add(at(cyl(0.035, 0.04, 0.45, m, l), 0, 0.22, 0));
    for (const sx of [-1, 1]) { const f = sphere(0.22, m, l, 1, 0.32, 0.55); f.rotation.z = 0.5 * sx; h.add(at(f, 0.18 * sx, 0.5, 0)); } return h; }
};
export const HAT_NAMES = Object.keys(HAT);
function addHat(g, spec, level, R) {
  const fn = HAT[spec.hat]; if (!fn) return;
  const [z, w] = HEAD[spec.shape] || [0, 0.7];
  const h = fn(level, spec, R), top = topAt(g, 0, z, 0.12);
  const wrap = new THREE.Group(); wrap.add(h); wrap.scale.setScalar(w); wrap.position.set(0, top - 0.07 * w, z); wrap.name = 'hat'; g.add(wrap);
}

export const SHAPES = Object.keys(B);

/* Build a model: spec {shape, color, style, ticker, img?, seed?}, level 0..3 */
export function build(spec, level = 2) {
  const R = rng((spec.seed ?? '') + (spec.ticker || '') + spec.shape);
  const g = (B[spec.shape] || B.blob)(spec, level, R);
  if (spec.hat) addHat(g, spec, level, rng('hat' + (spec.seed ?? '') + spec.hat));
  if (level === 3) {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.02, 8, 120), new THREE.MeshBasicMaterial({ color: 0xf3c35a }));
    halo.rotation.x = Math.PI / 2.3; halo.name = 'halo'; g.add(halo);
  }
  g.userData.spec = spec; g.userData.level = level;
  return g;
}
export function stats(obj) {
  let tris = 0;
  obj.traverse(n => { if (n.isMesh) { const gm = n.geometry; tris += (gm.index ? gm.index.count : gm.attributes.position.count) / 3; } });
  return { tris: Math.round(tris), kb: Math.max(4, Math.round(tris * 0.034 + 6)) };
}
export function setWire(obj, on) {
  obj.traverse(n => { if (n.isMesh) [].concat(n.material).forEach(m => { if ('wireframe' in m) m.wireframe = on || m.userData.baseWire || false; }); });
}

/* ---------- GLB ---------- */
const gltf = new GLTFLoader();
export function loadGLB(url, timeout = 15000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout')), timeout);
    gltf.load(url, d => { clearTimeout(t); res(d.scene); }, undefined, e => { clearTimeout(t); rej(e); });
  });
}
export function exportGLB(obj, name) {
  return new Promise((res, rej) => {
    new GLTFExporter().parse(obj, buf => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); res(buf.byteLength);
    }, rej, { binary: true });
  });
}

/* ---------- Image -> Points -> Mesh -> On-chain stages (scroll story) ---------- */
export function makeStages(src) {
  const g = new THREE.Group();
  src.updateMatrixWorld(true);
  const pos = [];
  const edges = new THREE.Group();
  const lineM = new THREE.LineBasicMaterial({ color: MINT, transparent: true, opacity: 0 });
  const solidMats = [];
  const solid = src.clone(true);
  solid.traverse(n => { if (n.isMesh) { n.material = [].concat(n.material).map(m => { const c = m.clone(); c.transparent = true; solidMats.push(c); return c; }); if (n.material.length === 1) n.material = n.material[0]; } });
  src.traverse(n => {
    if (!n.isMesh) return;
    const gm = n.geometry.clone(); gm.applyMatrix4(n.matrixWorld);
    const p = gm.attributes.position; const step = Math.max(1, Math.floor(p.count / 2500));
    for (let i = 0; i < p.count; i += step) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    const eg = new THREE.EdgesGeometry(gm, 18); edges.add(new THREE.LineSegments(eg, lineM));
  });
  // points
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const base = Float32Array.from(pos);
  const pm = new THREE.PointsMaterial({ color: 0xbffcef, size: 0.03, transparent: true, opacity: 0, depthWrite: false });
  const points = new THREE.Points(pg, pm);
  // voxels: blocks sampled across the surface
  const N = Math.min(520, Math.floor(pos.length / 3));
  const vox = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: MINT, metalness: 0.3, roughness: 0.35, transparent: true, opacity: 0 }), N);
  const vpos = []; const R = rng(7);
  for (let i = 0; i < N; i++) { const k = Math.floor(R() * pos.length / 3) * 3; vpos.push(new THREE.Vector3(pos[k], pos[k + 1], pos[k + 2]).multiplyScalar(1).addScalar(0)); }
  const vq = vpos.map(v => new THREE.Vector3(Math.round(v.x / 0.12) * 0.12, Math.round(v.y / 0.12) * 0.12, Math.round(v.z / 0.12) * 0.12));
  // src has no parent here, so its matrixWorld is its own transform: the clone lines up with the extracted pieces
  g.add(points, edges, vox, solid);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3();
  const tri = (p, c) => Math.max(0, 1 - Math.abs(p - c));
  g.userData.set = (p, t) => {
    const w0 = p < 0 ? Math.max(0, 1 + p * 1.4) : tri(p, 0), w1 = tri(p, 1), w2 = tri(p, 2), w3 = p > 3 ? 1 : tri(p, 3);
    pm.opacity = w0; lineM.opacity = w1;
    solidMats.forEach(m => { m.opacity = w2; m.depthWrite = w2 > 0.6; });
    solid.visible = w2 > 0.01; points.visible = w0 > 0.01; edges.visible = w1 > 0.01; vox.visible = w3 > 0.01;
    const ar = pg.attributes.position;
    for (let i = 0; i < ar.count; i++) {
      const j = i * 3, k = 1 + (1 - Math.min(1, p + 0.2)) * 0.35 * (0.5 + 0.5 * Math.sin(i * 12.9898));
      ar.array[j] = base[j] * k; ar.array[j + 1] = base[j + 1] * k + Math.sin(t * 1.2 + i) * 0.006; ar.array[j + 2] = base[j + 2] * k;
    }
    ar.needsUpdate = true;
    vox.material.opacity = w3;
    for (let i = 0; i < N; i++) {
      const drop = (1 - w3) * (1 + (i % 7) * 0.2);
      P.copy(vq[i]); P.y += drop * 1.5;
      const s = 0.1 * Math.min(1, w3 * 1.4); S.set(s, s, s);
      Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (1 - w3) * 3 + i);
      M.compose(P, Q, S); vox.setMatrixAt(i, M);
    }
    vox.instanceMatrix.needsUpdate = true;
  };
  g.userData.set(0, 0);
  return g;
}
