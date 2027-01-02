import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { sfx, loop, playSong, SONGS, store } from './audio.js';
import { MODELS, bytes, blobUrl } from './assets.js';
export { THREE, sfx, loop, store };

export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const TAU = Math.PI * 2;
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const isTouch = () => matchMedia('(pointer: coarse)').matches;

/* ---------- shared world bend (curved-road games) ---------- */
export const bendU = { uBend: { value: new THREE.Vector2(0, 0) } };
const BEND = `#include <project_vertex>\n float bd = max(0., -mvPosition.z); mvPosition.xy += uBend*bd*bd; gl_Position = projectionMatrix*mvPosition;`;
export function bendMat(m) {
  if (m.userData.bent) return m; m.userData.bent = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { prev && prev.call(m, s, r); s.uniforms.uBend = bendU.uBend; s.vertexShader = 'uniform vec2 uBend;\n' + s.vertexShader.replace('#include <project_vertex>', BEND); };
  const key = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => key() + 'bend';
  return m;
}

/* ---------- helpers for meshes ---------- */
export const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
export const glow = (color, i = 2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i) });
export function mesh(geo, m, x = 0, y = 0, z = 0, shadow = true) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = shadow; return o; }
export const box = (w, h, d, m, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
export const sph = (r, m, x, y, z, s = 20) => mesh(new THREE.SphereGeometry(r, s, s * 0.7 | 0), m, x, y, z);
export const cyl = (a, b, h, m, x, y, z, s = 20) => mesh(new THREE.CylinderGeometry(a, b, h, s), m, x, y, z);
export const cap = (r, h, m, x, y, z) => mesh(new THREE.CapsuleGeometry(r, h, 6, 14), m, x, y, z);
export function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (o.repeat) t.repeat.set(...o.repeat); return t;
}
/* rounded box without the extra import */
export function rbox(w, h, d, r = 0.1, seg = 3) {
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3();
  const hx = w / 2, hy = h / 2, hz = d / 2; r = Math.min(r, hx, hy, hz);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // pull grid lines into the corner region so the rounding has vertices to use
    const q = (a, H) => { const t = a / H, s = Math.sign(t), u = Math.abs(t); return s * (u < 1e-4 ? 0 : lerp(H - r, H, clamp((u * seg - 1) / (seg - 1 || 1)))); };
    v.set(q(v.x, hx), q(v.y, hy), q(v.z, hz));
    c.set(clamp(v.x, -hx + r, hx - r), clamp(v.y, -hy + r, hy - r), clamp(v.z, -hz + r, hz - r));
    v.sub(c); const L = v.length(); if (L > 1e-5) { v.divideScalar(L); n.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); }
  }
  return g;
}

/* ---------- model loading ---------- */
const gltf = new GLTFLoader(), cache = {};
export function model(name) {
  if (!MODELS[name]) return Promise.resolve(null);
  cache[name] ||= new Promise(res => bytes(name + '.glb').then(b => b ? gltf.parse(b, '', g => {
    const o = g.scene, b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const w = new THREE.Group(), k = 1 / s.y; o.position.set(-c.x, -b.min.y, -c.z); w.add(o);
    const f = new THREE.Group(); f.add(w); w.scale.setScalar(k); if (MODELS[name].flat) { o.position.y = -c.y; w.rotation.set(-Math.PI / 2, Math.PI, 0); } else w.rotation.y = MODELS[name].yaw || 0;
    o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; const a = m.material, tx = a.map || a.emissiveMap; if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals(); m.material = new THREE.MeshStandardMaterial({ map: tx, color: tx ? 0xffffff : a.color, roughness: MODELS[name].rough ?? 0.55, metalness: MODELS[name].metal ?? 0, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: MODELS[name].lift ?? 0.12 }); if (tx) tx.anisotropy = 4; } });
    res(f);
  }, () => res(null)) : res(null)).catch(() => res(null)));
  return cache[name].then(o => o && o.clone());
}
export const picture = name => blobUrl(name, 'image/webp').then(u => u && new Promise(r => new THREE.TextureLoader().load(u, t => { t.colorSpace = THREE.SRGBColorSpace; r(t); }, undefined, () => r(null))));
/* swap a procedural stand-in for the real model once it arrives */
export function upgrade(group, name, height, after) { model(name).then(m => { if (!m || group.userData.dead) return; group.clear(); m.scale.setScalar(height); group.add(m); after && after(m); }); }

/* ---------- particles ---------- */
class Particles {
  constructor(scene, max, additive, bend) {
    this.max = max; this.i = 0; this.p = []; this.live = 0;
    const g = this.g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.vel = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    [this.pos, this.col, this.vel].forEach(a => a.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('ip', this.pos); g.setAttribute('ic', this.col); g.setAttribute('iv', this.vel); g.instanceCount = 0;
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: bendU,
      vertexShader: `attribute vec4 ip,ic,iv; uniform vec2 uBend; varying vec2 u; varying vec4 c; varying float st; void main(){ u=uv-.5; c=ic; st=iv.w;
        vec4 mv=viewMatrix*vec4(ip.xyz,1.); vec3 v=(viewMatrix*vec4(iv.xyz,0.)).xyz; vec2 d=length(v.xy)>.001?normalize(v.xy):vec2(0.,1.); float L=1.+min(length(v)*iv.w,9.);
        vec2 q=position.xy*ip.w; vec2 o = iv.w>0. ? d*q.y*L + vec2(-d.y,d.x)*q.x : q; mv.xy+=o; float bd=max(0.,-mv.z); mv.xy+=uBend*bd*bd; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: additive ? `varying vec2 u; varying vec4 c; varying float st; void main(){ float r=length(u)*2.; float a=smoothstep(1.,0.,r); a=a*a+smoothstep(.45,.0,r)*.8; gl_FragColor=vec4(c.rgb*a*c.a,a*c.a); }`
        : `varying vec2 u; varying vec4 c; varying float st; void main(){ float r=length(u)*2.; float a=smoothstep(1.,.35,r)*c.a; if(a<.01) discard; gl_FragColor=vec4(c.rgb*(1.-.25*(u.y<0.?-u.y*2.:0.)),a); }`,
    });
    this.o = new THREE.Mesh(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = additive ? 11 : 10; scene.add(this.o);
  }
  add(x, y, z, vx, vy, vz, life, size, color, o = {}) { if (this.p.length >= this.max) this.p[Math.random() * this.max | 0] = this.p.pop(); this.p.push({ x, y, z, vx, vy, vz, t: 0, life, size, c: color, grav: o.grav ?? 0, drag: o.drag ?? 0, grow: o.grow ?? 0, st: o.streak ?? 0, a: o.a ?? 1, floor: o.floor }); }
  update(dt) {
    let n = 0; const P = this.pos.array, C = this.col.array, V = this.vel.array;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i]; p.t += dt; if (p.t >= p.life) { this.p[i] = this.p[this.p.length - 1]; this.p.pop(); continue; }
      const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy = p.vy * d - p.grav * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor !== undefined && p.y < p.floor) { p.y = p.floor; p.vy *= -0.4; p.vx *= 0.7; p.vz *= 0.7; }
    }
    for (const p of this.p) { const k = p.t / p.life, j = n * 4; P[j] = p.x; P[j + 1] = p.y; P[j + 2] = p.z; P[j + 3] = p.size * (1 + p.grow * k) * (p.grow ? 1 : 1 - k * 0.6); C[j] = p.c.r; C[j + 1] = p.c.g; C[j + 2] = p.c.b; C[j + 3] = p.a * (1 - k) * (k < 0.06 ? k / 0.06 : 1); V[j] = p.vx; V[j + 1] = p.vy; V[j + 2] = p.vz; V[j + 3] = p.st; n++; }
    this.g.instanceCount = n; this.pos.needsUpdate = this.col.needsUpdate = this.vel.needsUpdate = true; this.o.visible = n > 0;
  }
}
/* ---------- physical debris ---------- */
class Debris {
  constructor(scene, max) { this.max = max; this.p = []; this.o = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.75 }), max); this.o.castShadow = true; this.o.receiveShadow = true; this.o.frustumCulled = false; this.o.count = 0; this.o.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(this.o); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); }
  add(x, y, z, vx, vy, vz, size, color, life = 2.5, floor = 0) { if (this.p.length >= this.max) this.p.shift(); this.p.push({ x, y, z, vx, vy, vz, s: size, c: color, t: 0, life, rx: rand(TAU), ry: rand(TAU), wx: rand(-9, 9), wy: rand(-9, 9), floor, sh: rand(0.55, 1) }); }
  update(dt) {
    this.p = this.p.filter(p => (p.t += dt) < p.life); let i = 0;
    for (const p of this.p) {
      p.vy -= 26 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt;
      const h = p.s * 0.4; if (p.y < p.floor + h) { p.y = p.floor + h; p.vy = Math.abs(p.vy) * 0.34; p.vx *= 0.62; p.vz *= 0.62; p.wx *= 0.5; p.wy *= 0.5; if (p.vy < 1) p.vy = 0; }
      const k = p.s * clamp((p.life - p.t) * 3); this.e.set(p.rx, p.ry, 0); this.q.setFromEuler(this.e); this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.s.set(k, k * p.sh, k)); this.o.setMatrixAt(i, this.m); this.o.setColorAt(i, p.c); i++;
    }
    this.o.count = i; this.o.visible = i > 0; this.o.instanceMatrix.needsUpdate = true; if (this.o.instanceColor) this.o.instanceColor.needsUpdate = true;
  }
}
/* ---------- grade pass: tonemap, aberration, vignette, flash, zoom blur ---------- */
const Grade = {
  uniforms: { tDiffuse: { value: null }, ca: { value: 0 }, vig: { value: 0.35 }, flash: { value: new THREE.Vector4(1, 1, 1, 0) }, zoom: { value: 0 }, sat: { value: 1.08 }, exp: { value: 1 }, time: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) }, grain: { value: 0.02 } },
  vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float ca,vig,zoom,sat,exp,time,grain; uniform vec4 flash; uniform vec3 tint; varying vec2 u;
  vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23))+time)*43758.5); }
  void main(){ vec2 d=u-.5; float r2=dot(d,d); vec3 c;
    if(zoom>.002){ c=vec3(0.); float j=h(u)*.16; for(int i=0;i<6;i++){ float s=1.-zoom*r2*1.7*(float(i)/6.+j); c+=texture2D(tDiffuse,.5+d*s).rgb; } c/=6.; }
    else if(ca>.0005){ vec2 o=d*ca*(.3+r2*3.); c=vec3(texture2D(tDiffuse,u+o).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-o).b); }
    else c=texture2D(tDiffuse,u).rgb;
    c=aces(c*exp*.72)*tint; float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,sat); c*=1.-vig*smoothstep(.12,.72,r2*1.35);
    c=pow(max(c,0.),vec3(1./2.2)); c=mix(c,flash.rgb,flash.a); c+=(h(u*7.)-.5)*grain; gl_FragColor=vec4(c,1.); }`,
};

/* ---------- the stage every game runs on ---------- */
export class Stage {
  constructor(root, game, opts = {}) {
    this.root = root; this.game = game; this.opts = opts; this.time = 0; this.state = 'attract'; this.slow = 1; this.slowT = 0; this.stopT = 0; this.shakeV = 0; this.kick = 0; this.touch = isTouch();
    const c = this.canvas = document.createElement('canvas'); c.className = 'gl'; root.append(c);
    this.r = new THREE.WebGLRenderer({ canvas: c, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.toneMapping = THREE.NoToneMapping;
    this.maxPR = Math.min(devicePixelRatio || 1, this.touch ? 1.6 : 2); this.pr = opts.pr || Math.min(this.maxPR, this.touch ? 1.3 : 1.75);
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1100); this.baseFov = 60;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: opts.samples ?? (this.touch ? 2 : 4) });
    this.comp = new EffectComposer(this.r, rt); this.comp.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 0.95); this.comp.addPass(this.bloom);
    this.grade = new ShaderPass(Grade); this.g = this.grade.uniforms; this.comp.addPass(this.grade);
    this.rig = new THREE.Group(); // camera shake offsets are applied after the game sets the camera
    this.buildHud(); this.bindInput(); this.size = this.size.bind(this); addEventListener('resize', this.size); this.size();
    this.loops = []; this.fxA = this.fxB = this.deb = null;
  }
  /* -------- world setup -------- */
  sky(o) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(o.top) }, mid: { value: new THREE.Color(o.mid) }, bot: { value: new THREE.Color(o.bot) }, sun: { value: new THREE.Vector3(...(o.sun || [0.3, 0.5, -1])).normalize() }, sc: { value: new THREE.Color(o.sunColor || '#ffffff').multiplyScalar(o.sunPow ?? 1) }, cl: { value: o.clouds ?? 0 }, st: { value: o.stars ?? 0 }, t: { value: 0 }, cc: { value: new THREE.Color(o.cloudColor || '#ffffff') } },
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `uniform vec3 top,mid,bot,sun,sc,cc; uniform float cl,st,t; varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+7.; a*=.5; } return s; }
      void main(){ vec3 v=normalize(d); float y=v.y; vec3 c=y>0.?mix(mid,top,pow(clamp(y*1.25,0.,1.),.62)):mix(mid,bot,clamp(-y*5.,0.,1.)); float s=max(dot(v,sun),0.);
        c+=sc*(pow(s,900.)*6.+pow(s,24.)*.28+pow(s,5.)*.1);
        if(cl>0.&&y>.015){ vec2 p=v.xz/(y+.16)*1.25+t*.012; float f=fb(p); float k=smoothstep(.62-cl*.3,.86,f)*smoothstep(.015,.2,y); float e=fb(p+sun.xz*.18); vec3 w=cc*(.74+.42*clamp((f-e)*3.+.5,0.,1.)); w+=sc*pow(s,8.)*.4; c=mix(c,w,k*.92); }
        if(st>0.&&y>0.){ vec2 p=v.xz/(y+.35)*90.; float q=h(floor(p)); float b=step(.985,q)*smoothstep(.45,.05,length(fract(p)-.5)); c+=b*st*(.4+.6*sin(t*2.+q*90.))*smoothstep(0.,.25,y); }
        gl_FragColor=vec4(c,1.); }`,
    });
    const s = this.skyM = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), m); s.frustumCulled = false; s.renderOrder = -10; this.scene.add(s);
    const pm = new THREE.PMREMGenerator(this.r), es = new THREE.Scene(); es.add(new THREE.Mesh(s.geometry, m)); this.scene.environment = pm.fromScene(es, 0.02, 1, 900).texture; this.scene.environmentIntensity = o.env ?? 0.7; pm.dispose();
    if (o.fog) this.scene.fog = new THREE.Fog(o.fogColor || o.mid, o.fog[0], o.fog[1]);
    return s;
  }
  sun(color, intensity, dir, range = 40, size = 2048) {
    const l = this.key = new THREE.DirectionalLight(color, intensity); l.dir = new THREE.Vector3(...dir).normalize(); l.castShadow = true; l.shadow.mapSize.set(this.touch ? 1024 : size, this.touch ? 1024 : size);
    Object.assign(l.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 1, far: 220 }); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.05; l.shadow.radius = 4; this.scene.add(l, l.target); this.aim(0, 0, 0); return l;
  }
  aim(x, y, z) { const l = this.key; if (!l) return; const s = 2; x = Math.round(x / s) * s; z = Math.round(z / s) * s; l.target.position.set(x, y, z); l.position.set(x + l.dir.x * 90, y + l.dir.y * 90, z + l.dir.z * 90); }
  fxInit(add = 900, norm = 400, deb = 0) { this.fxA = new Particles(this.scene, add, true); this.fxB = new Particles(this.scene, norm, false); if (deb) this.deb = new Debris(this.scene, deb); }
  bendAll() { this.scene.traverse(o => { if (o.isMesh && o.material && !o.userData.nobend) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => !m.isShaderMaterial && bendMat(m)); }); }
  _c = {};
  color(c, i = 1) { const k = c + '|' + i; return this._c[k] ||= new THREE.Color(c).multiplyScalar(i); }
  /* -------- juice -------- */
  burst(x, y, z, c, n = 14, sp = 7, o = {}) { const col = this.color(c, o.i ?? 2.2); for (let i = 0; i < n; i++) { const a = rand(TAU), e = Math.acos(rand(-1, 1)), v = sp * rand(0.3, 1); this.fxA?.add(x, y, z, Math.sin(e) * Math.cos(a) * v, Math.cos(e) * v + (o.up ?? 0), Math.sin(e) * Math.sin(a) * v, rand(0.25, 0.7) * (o.life ?? 1), (o.size ?? 0.22) * rand(0.6, 1.3), col, { grav: o.grav ?? 9, drag: o.drag ?? 1.5, streak: o.streak ?? 0.09, floor: o.floor }); } }
  smoke(x, y, z, c = '#cfcfd6', n = 8, sp = 2, o = {}) { const col = this.color(c, 1); for (let i = 0; i < n; i++) { const a = rand(TAU), v = sp * rand(0.3, 1); this.fxB?.add(x + Math.cos(a) * 0.2, y, z + Math.sin(a) * 0.2, Math.cos(a) * v, rand(0.2, 1) * (o.up ?? 1.4), Math.sin(a) * v, rand(0.5, 1.1) * (o.life ?? 1), (o.size ?? 0.8) * rand(0.7, 1.3), col, { drag: 2.4, grow: o.grow ?? 1.4, a: o.a ?? 0.55 }); } }
  explode(x, y, z, s = 1, o = {}) {
    this.fxA?.add(x, y, z, 0, 0, 0, 0.13, 7 * s, this.color('#ffe9b8', 3)); this.burst(x, y, z, '#ff9a2e', 26 * s + 6 | 0, 13 * s, { size: 0.34 * s, grav: 12, i: 3.2, up: 2 * s });
    for (let i = 0; i < 9; i++) this.fxA?.add(x + rand(-.6, .6) * s, y + rand(-.3, .7) * s, z + rand(-.6, .6) * s, rand(-3, 3) * s, rand(1, 5) * s, rand(-3, 3) * s, rand(0.25, 0.5), 2 * s, this.color('#ff5a1a', 1.5), { drag: 3, grow: 0.7 });
    this.smoke(x, y, z, o.smoke || '#4a4650', 10, 4 * s, { size: 1.7 * s, life: 1.4, up: 3 }); this.shake(0.5 * s); sfx.boom(Math.min(1, 0.6 * s + 0.2), o.pan);
  }
  shake(v) { this.shakeV = Math.min(1.5, Math.max(this.shakeV, v)); }
  hitstop(t) { if (this.state === 'play') this.stopT = Math.max(this.stopT, t); }
  slowmo(s, t) { this.slow = s; this.slowT = t; }
  flash(c, a = 0.4) { const k = this.color(c); this.g.flash.value.set(k.r, k.g, k.b, a); }
  pulse(v = 0.03) { this.g.ca.value = Math.max(this.g.ca.value, v); }
  fovKick(v) { this.kick = v; }
  /* -------- hud -------- */
  buildHud() {
    const h = this.hud = document.createElement('div'); h.className = 'hud'; h.innerHTML = `<div class="h-score"><b>0</b><i></i></div><div class="h-combo"><b></b><i></i><u><s></s></u></div><div class="h-right"></div><div class="h-bars"></div><div class="h-toast" aria-live="polite"></div><div class="h-float"></div><div class="h-extra"></div><div class="h-touch"></div>`; this.root.append(h);
    const q = s => h.querySelector(s); this.el = { score: q('.h-score b'), sub: q('.h-score i'), combo: q('.h-combo'), right: q('.h-right'), bars: q('.h-bars'), toast: q('.h-toast'), float: q('.h-float'), extra: q('.h-extra'), touch: q('.h-touch') };
    this.fl = []; for (let i = 0; i < 26; i++) { const e = document.createElement('span'); this.el.float.append(e); this.fl.push(e); } this.fi = 0; this._score = 0; this.score = 0; this._s = {}; this._v = new THREE.Vector3();
  }
  add(n) { this.score += n; this.el.score.parentNode.classList.remove('bump'); void this.el.score.offsetWidth; this.el.score.parentNode.classList.add('bump'); }
  sub(t) { if (this._s.sub !== t) this.el.sub.textContent = this._s.sub = t; }
  right(html) { if (this._s.r !== html) this.el.right.innerHTML = this._s.r = html; }
  combo(n, label = '', frac = 0) { const c = this.el.combo, on = n > 1; if (this._s.cn !== n) { c.classList.toggle('on', on); if (on) { c.children[0].textContent = '×' + n; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); } this._s.cn = n; } if (this._s.cl !== label) c.children[1].textContent = this._s.cl = label; c.querySelector('s').style.transform = `scaleX(${clamp(frac)})`; }
  bar(id, frac, label, color) { const B = this._s.b ||= {}; let e = B[id]; if (!e) { e = B[id] = document.createElement('div'); e.className = 'bar'; e.innerHTML = `<i>${label}</i><u><s></s></u>`; e.querySelector('s').style.background = color; this.el.bars.append(e); } const f = clamp(frac); if (Math.abs((e._f ?? -1) - f) > 0.002) { e._f = f; e.querySelector('s').style.transform = `scaleX(${f})`; e.classList.toggle('full', f >= 1); } if (e._l !== label) e.children[0].textContent = e._l = label; }
  toast(t, sub = '', c = '') { const e = this.el.toast; if (this.state !== 'play') return; e.innerHTML = `<b style="${c ? 'color:' + c : ''}">${t}</b>${sub ? `<i>${sub}</i>` : ''}`; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); }
  project(x, y, z) { const v = this._v.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse); if (v.z > -0.1) return null; const d = -v.z; v.x += bendU.uBend.value.x * d * d; v.y += bendU.uBend.value.y * d * d; v.applyMatrix4(this.camera.projectionMatrix); return [(v.x * 0.5 + 0.5) * this.w, (-v.y * 0.5 + 0.5) * this.h]; }
  float(x, y, z, t, c = '#fff', s = 1) { if (this.state === 'attract' && !this.opts.capture) return; const p = this.project(x, y, z); if (!p) return; const e = this.fl[this.fi = (this.fi + 1) % this.fl.length]; e.textContent = t; e.style.cssText = `left:${p[0].toFixed(0)}px;top:${(p[1] - (this.fi % 3) * 17).toFixed(0)}px;color:${c};font-size:${(18 * s).toFixed(0)}px`; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); }
  /* -------- input -------- */
  bindInput() {
    const I = this.in = { x: 0, y: 0, a: false, b: false, c: false, aHit: false, bHit: false, cHit: false, px: 0, py: 0, dx: 0, dy: 0, down: false, key: {}, look: [0, 0], any: false };
    const MAP = { KeyA: 'L', ArrowLeft: 'L', KeyD: 'R', ArrowRight: 'R', KeyW: 'U', ArrowUp: 'U', KeyS: 'D', ArrowDown: 'D', Space: 'a', ShiftLeft: 'b', ShiftRight: 'b', KeyE: 'c', KeyF: 'c', KeyQ: 'b' };
    const kd = e => { if (this.state === 'play') { if (MAP[e.code] || e.code === 'KeyQ' || e.code === 'KeyR') e.preventDefault(); } if (e.repeat) return; I.key[e.code] = true; I.key['!' + e.code] = true; const m = MAP[e.code]; if (m && m.length === 1 && 'abc'.includes(m)) I[m + 'Q'] = true; };
    const ku = e => { I.key[e.code] = false; };
    const el = this.root; let sid = null, sx = 0, sy = 0, lid = null, lx = 0, ly = 0; this.stick = [0, 0];
    const pd = e => { if (e.target.closest('button,a,.card')) return; I.down = true; this.pt(e); if (e.pointerType === 'mouse') { if (e.button === 2) { I.b2 = true; I.bQ = true; } else { I.m1 = true; I.aQ = true; } if (this.game.lock && this.state === 'play' && !document.pointerLockElement) { try { const p = this.canvas.requestPointerLock(); p && p.catch && p.catch(() => {}); } catch {} } return; }
      const st = this.game.touch || {}; if (st.stick && sid === null && e.clientX < innerWidth * (st.look ? 0.45 : 0.6)) { sid = e.pointerId; sx = e.clientX; sy = e.clientY; this.knob(sx, sy, 0, 0, true); } else if (st.look && lid === null) { lid = e.pointerId; lx = e.clientX; ly = e.clientY; } else if (!st.stick && !st.look) { I.m1 = true; I.aQ = true; } };
    const pm = e => { this.pt(e); if (e.pointerType === 'mouse') { if (document.pointerLockElement === this.canvas) { I.look[0] += e.movementX; I.look[1] += e.movementY; } I.dx += e.movementX; return; }
      if (e.pointerId === sid) { const R = 52; let x = e.clientX - sx, y = e.clientY - sy; const L = Math.hypot(x, y); if (L > R) { x *= R / L; y *= R / L; } this.stick = [x / R, y / R]; this.knob(sx, sy, x, y, true); } else if (e.pointerId === lid) { I.look[0] += (e.clientX - lx) * 2.3; I.look[1] += (e.clientY - ly) * 2.3; lx = e.clientX; ly = e.clientY; } };
    const pu = e => { if (e.pointerType === 'mouse') { if (e.button === 2) I.b2 = false; else I.m1 = false; I.down = I.m1 || false; return; } if (e.pointerId === sid) { sid = null; this.stick = [0, 0]; this.knob(0, 0, 0, 0, false); } else if (e.pointerId === lid) lid = null; else I.m1 = false; I.down = false; };
    const cm = e => e.preventDefault(), bl = () => { I.key = {}; I.m1 = I.b2 = false; if (this.state === 'play' && !this.opts.capture) this.pause(true); };
    const pl = () => { if (this.game.lock && !document.pointerLockElement && this.state === 'play' && this._locked) this.pause(true); this._locked = !!document.pointerLockElement; };
    addEventListener('keydown', kd); addEventListener('keyup', ku); el.addEventListener('pointerdown', pd); addEventListener('pointermove', pm); addEventListener('pointerup', pu); addEventListener('pointercancel', pu); el.addEventListener('contextmenu', cm); addEventListener('blur', bl); document.addEventListener('pointerlockchange', pl);
    this.unbind = () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('pointermove', pm); removeEventListener('pointerup', pu); removeEventListener('pointercancel', pu); removeEventListener('blur', bl); document.removeEventListener('pointerlockchange', pl); };
    if (this.touch && this.game.touch) { const t = this.el.touch; t.innerHTML = `<div class="stick"><i></i></div><div class="tbtns">${(this.game.touch.btn || []).map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('')}</div>`; this.stickEl = t.querySelector('.stick'); t.querySelectorAll('button').forEach(b => { const k = b.dataset.k; b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} I['t' + k] = true; I[k + 'Q'] = true; I.key['!Key' + k.toUpperCase()] = true; b.classList.add('on'); navigator.vibrate?.(8); }); const u = () => { I['t' + k] = false; b.classList.remove('on'); }; b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); }); }
  }
  knob(x, y, dx, dy, on) { const s = this.stickEl; if (!s) return; s.classList.toggle('on', on); if (on) { const r = this.root.getBoundingClientRect(); s.style.left = x - r.left + 'px'; s.style.top = y - r.top + 'px'; s.firstChild.style.transform = `translate(${dx}px,${dy}px)`; } }
  pt(e) { const r = this.canvas.getBoundingClientRect(); this.in.px = ((e.clientX - r.left) / r.width) * 2 - 1; this.in.py = -(((e.clientY - r.top) / r.height) * 2 - 1); }
  poll() {
    const I = this.in, k = I.key, L = k.KeyA || k.ArrowLeft, R = k.KeyD || k.ArrowRight, U = k.KeyW || k.ArrowUp, D = k.KeyS || k.ArrowDown;
    I.x = (R ? 1 : 0) - (L ? 1 : 0) + this.stick[0]; I.y = (U ? 1 : 0) - (D ? 1 : 0) - this.stick[1];
    const gp = (navigator.getGamepads?.() || []).find?.(g => g); let g = {}; if (gp) { const dz = v => Math.abs(v) < 0.18 ? 0 : v; I.x += dz(gp.axes[0]); I.y -= dz(gp.axes[1]); if (gp.axes.length > 3) { I.look[0] += dz(gp.axes[2]) * 14; I.look[1] += dz(gp.axes[3]) * 10; } const b = i => gp.buttons[i]?.pressed; g = { a: b(0) || b(7), b: b(1) || b(6), c: b(2) || b(3) }; for (const q of ['a', 'b', 'c']) if (g[q] && !this['_g' + q]) I[q + 'Q'] = true; for (const q of ['a', 'b', 'c']) this['_g' + q] = g[q]; }
    I.x = clamp(I.x, -1, 1); I.y = clamp(I.y, -1, 1);
    I.a = !!(k.Space || I.m1 || I.ta || g.a); I.b = !!(k.ShiftLeft || k.ShiftRight || k.KeyQ || I.b2 || I.tb || g.b); I.c = !!(k.KeyE || k.KeyF || I.tc || g.c);
    for (const q of ['a', 'b', 'c']) { I[q + 'Hit'] = !!I[q + 'Q']; I[q + 'Q'] = false; } I.hit = c => !!k['!' + c];
  }
  endPoll() { const I = this.in; for (const q in I.key) if (q[0] === '!') delete I.key[q]; I.look[0] = I.look[1] = 0; I.dx = I.dy = 0; }
  /* -------- life cycle -------- */
  async load() { this.inst = await this.game.create(this); if (this.game.bend) this.bendAll(); this.reset(true); this.r.compile(this.scene, this.camera); }
  reset(demo) { this.demo = demo; this.score = this._score = 0; this.el.score.textContent = '0'; this.sub(''); this.right(''); this.combo(0); this.el.bars.innerHTML = ''; this._s.b = {}; this.el.extra.innerHTML = ''; this.slow = 1; this.stopT = this.slowT = 0; this.g.flash.value.w = 0; if (this.fxA) this.fxA.p.length = this.fxB.p.length = 0; if (this.deb) this.deb.p.length = 0; this.inst.reset(demo); }
  play() { this.reset(false); this.state = 'play'; this.hud.classList.add('live'); this.song?.stop(); if (this.game.song) { this.song = playSong(SONGS[this.game.song]); } if (this.game.lock && !this.touch) { try { const p = this.canvas.requestPointerLock(); p && p.catch && p.catch(() => {}); } catch {} } this.in.aQ = this.in.bQ = false; }
  music(v) { this.song?.intensity(v); }
  loop(kind) { const l = loop(kind); this.loops.push(l); return { set: (...a) => this.state === 'play' && l.set(...a), stop: l.stop }; }
  quiet() { this.loops.forEach(l => l.stop()); }
  pause(v) { if (v && this.state === 'play') { this.state = 'pause'; this.quiet(); this.song?.intensity(0); if (document.pointerLockElement) document.exitPointerLock(); this.opts.onPause?.(true); } else if (!v && this.state === 'pause') { this.state = 'play'; this.song?.intensity(0.5); this.opts.onPause?.(false); if (this.game.lock && !this.touch) { try { const p = this.canvas.requestPointerLock(); p && p.catch && p.catch(() => {}); } catch {} } } }
  end(r = {}) { if (this.state === 'attract') { if (!this._re) { this._re = setTimeout(() => { this._re = 0; if (this.state === 'attract' && !this.dead) this.reset(true); }, this.opts.capture ? 1 : 1200); } return; } if (this.state !== 'play') return; this.state = 'over'; this.quiet(); this.song?.stop(); this.song = null; if (document.pointerLockElement) document.exitPointerLock(); this.hud.classList.remove('live'); this.opts.onEnd?.({ score: Math.round(this.score), ...r }); }
  size() { const w = this.w = this.root.clientWidth || 1, h = this.h = this.root.clientHeight || 1; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.r.setPixelRatio(this.pr); this.r.setSize(w, h, false); this.comp.setPixelRatio(this.pr); this.comp.setSize(w, h); this.bloom.setSize(w * this.pr / 2, h * this.pr / 2); }
  start() { let last = performance.now(), acc = 0, n = 0; const f = now => { if (this.dead) return; this.raf = requestAnimationFrame(f); const raw = (now - last) / 1000; last = now; if (document.hidden) return; this.frame(Math.min(raw, 0.05)); acc += raw; if (++n === 45) { const ms = acc / n * 1000; acc = n = 0; if (raw < 0.5) { if (ms > 24 && this.pr > 0.65) { this.pr = Math.max(0.65, this.pr * 0.84); this.size(); } else if (ms > 28 && this.r.shadowMap.enabled && this.pr <= 0.66) { this.r.shadowMap.enabled = false; this.scene.traverse(o => o.material && (o.material.needsUpdate = true)); } } } }; this.raf = requestAnimationFrame(f); }
  frame(dt) {
    if (this.state !== 'pause') this.step(dt);
    this.render(dt);
  }
  step(dt) {
    this.poll(); let d = dt;
    if (this.slowT > 0) { this.slowT -= dt; d *= this.slow; if (this.slowT <= 0) this.slow = 1; }
    if (this.stopT > 0) { this.stopT -= dt; d = dt * 0.02; }
    this.time += d; const over = this.state === 'over';
    this.inst.update(over ? d * 0.25 : d, this.state === 'play' && !this.opts.bot ? this.in : this.inst.auto ? this.inst.auto(d) : this.in, dt);
    this.fxA?.update(d); this.fxB?.update(d); this.deb?.update(d); this.endPoll();
    if (this.skyM) { this.skyM.material.uniforms.t.value = this.time; }
    if (this._score !== this.score) { const s = this._score + Math.max(1, (this.score - this._score) * (1 - Math.exp(-14 * dt))); this._score = s >= this.score ? this.score : s; this.el.score.textContent = Math.round(this._score).toLocaleString('en-US'); }
    const g = this.g; g.ca.value = damp(g.ca.value, this.baseCa || 0, 7, dt); g.flash.value.w = damp(g.flash.value.w, 0, 9, dt); g.time.value = this.time % 10; this.kick = damp(this.kick, 0, 6, dt); this.shakeV = Math.max(0, this.shakeV - dt * 2.1);
  }
  render() {
    const c = this.camera, t = performance.now() / 1000, s = this.shakeV * this.shakeV; c.updateMatrixWorld();
    const ox = c.position.x, oy = c.position.y, oq = c.quaternion.clone(); const S = this.shakeScale ?? 1;
    if (s > 0) { c.position.x += Math.sin(t * 61) * s * 0.35 * S; c.position.y += Math.sin(t * 73 + 1) * s * 0.35 * S; c.rotateZ(Math.sin(t * 47) * s * 0.035); }
    const fov = this.baseFov * (this.w < this.h ? (this.portraitFov ?? 1.22) : 1) + this.kick; if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    this.comp.render(); c.position.x = ox; c.position.y = oy; c.quaternion.copy(oq);
  }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); this.unbind(); removeEventListener('resize', this.size); this.quiet(); this.song?.stop(); bendU.uBend.value.set(0, 0); if (document.pointerLockElement) document.exitPointerLock(); this.scene.traverse(o => { o.geometry?.dispose?.(); }); this.comp.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.canvas.remove(); this.hud.remove(); }
}
