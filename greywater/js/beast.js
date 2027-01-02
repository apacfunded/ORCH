// Creature engine: sculpts smooth flesh from signed-distance shapes, adds jointed limbs / tentacles,
// skins it all into ONE mesh per creature and animates it procedurally in world space.
import { THREE, G, U, clamp, lerp, damp, rng } from './core.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const col = new THREE.Color();

// ---------- skin material ----------
export function skin(o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough ?? .55, metalness: 0, envMapIntensity: o.env ?? .7 });
  const u = { uA: { value: new THREE.Color(o.a ?? 0x8d8578) }, uB: { value: new THREE.Color(o.b ?? 0x2c2622) }, uF: { value: o.freq ?? 3 }, uW: { value: o.wrinkle ?? 1 }, uVein: { value: o.vein ?? .3 }, uGlow: { value: new THREE.Color(o.glow ?? 0xffc46b) }, uGI: { value: o.glowI ?? 3 }, uIris: { value: new THREE.Color(o.iris ?? 0x6b5a2a) }, uPup: { value: o.pupil ?? .2 }, uT: U.uT };
  m.userData.u = u;
  if (o.fogCap) m.defines = { ...m.defines, FOGCAP: o.fogCap.toFixed(3) };
  m.customProgramCacheKey = () => 'skin' + (o.fogCap || '');
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aE;attribute float aG;varying vec3 vB;varying vec3 vEy;varying float vGl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position;vEy=aE;vGl=aG;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vB;varying vec3 vEy;varying float vGl;uniform vec3 uA,uB,uGlow,uIris;uniform float uF,uW,uVein,uGI,uPup,uT;
float sh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float sn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(sh(i),sh(i+vec3(1,0,0)),f.x),mix(sh(i+vec3(0,1,0)),sh(i+vec3(1,1,0)),f.x),f.y),mix(mix(sh(i+vec3(0,0,1)),sh(i+vec3(1,0,1)),f.x),mix(sh(i+vec3(0,1,1)),sh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float skinH(vec3 p){vec3 q=p+.6*vec3(sn(p*.7),sn(p*.7+9.),sn(p*.7+21.));float r=1.-abs(2.*sn(q*vec3(1.,2.6,1.))-1.);float r2=1.-abs(2.*sn(q*vec3(2.3,5.,2.3)+4.)-1.);return pow(r,3.)*.6+pow(r2,3.)*.28+sn(p*7.)*.12;}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 sp=vB*uF;float fw=length(fwidth(sp));float det=1.-smoothstep(.25,1.1,fw);float hh=0.;float wet=0.;vec3 glowOut=vec3(0.);
if(vGl<.5){hh=skinH(sp);float n=sn(sp*.35+3.);float mott=sn(sp*1.3+11.);vec3 c=mix(uB,uA,clamp(.15+.9*n*.6+.5*mott-.55*hh*det*uW,0.,1.));
 float vn=1.-abs(2.*sn(sp*.9+vec3(5.,0.,2.))-1.);c=mix(c,vec3(.16,.02,.03),pow(vn,14.)*uVein*det);diffuseColor.rgb*=c;wet=sn(sp*.6+30.);}
else if(vGl<1.5){vec3 e=normalize(vEy);float a=acos(clamp(e.z,-1.,1.));float th=atan(e.y,e.x);float pr=uPup;float ir=pr*2.1+.12;
 vec3 w=mix(vec3(.72,.66,.5),vec3(.34,.1,.07),pow(1.-abs(2.*sn(e*6.+vec3(0.,0.,a*3.))-1.),9.)*smoothstep(.3,1.2,a)*1.1);w*=mix(1.,.42,smoothstep(.9,1.7,a));
 vec3 ic=uIris*(.55+.9*sn(vec3(th*9.,a*6.,1.)));vec3 c=mix(ic,w,smoothstep(ir-.03,ir+.03,a));c*=1.-.6*smoothstep(.05,0.,abs(a-ir));c=mix(vec3(.004),c,smoothstep(pr-.02,pr+.02,a));diffuseColor.rgb=c*vColor.rgb;glowOut=c*.12;}
else if(vGl<2.5){diffuseColor.rgb=vec3(.05);glowOut=uGlow*uGI*vColor.rgb*(.92+.08*sin(uT*31.));}
else{diffuseColor.rgb*=.75+.4*sn(vB*9.);}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
if(vGl>.5&&vGl<1.5)roughnessFactor=.08;else if(vGl<.5)roughnessFactor=clamp(roughnessFactor+.25-.5*wet,.16,1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if(vGl<.5&&det>.01){vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);float s=.16*uW*det/uF;float hx=(skinH(sp+dFdx(sp))-hh)*s,hy=(skinH(sp+dFdy(sp))-hh)*s;vec3 r1=cross(dy,normal),r2=cross(normal,dx);float d=dot(dx,r1);vec3 g=sign(d)*(hx*r1+hy*r2);vec3 nn=abs(d)*normal+g;float nl=dot(nn,nn);if(nl>1e-30)normal=nn*inversesqrt(nl);}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glowOut;');
  };
  return m;
}

// ---------- SDF sculpting ----------
// Shapes: ['s',x,y,z,r,k] sphere · ['e',x,y,z,rx,ry,rz,k] ellipsoid · ['c',x1,y1,z1,x2,y2,z2,r1,r2,k] tapered capsule.
// Prefix '-' carves and tints the cavity black, '~' carves and tints it raw red. k = blend softness in metres.
function shape(a, x, y, z) {
  const t = a.t;
  if (t === 's') { const X = x - a[1], Y = y - a[2], Z = z - a[3]; return Math.sqrt(X * X + Y * Y + Z * Z) - a[4]; }
  if (t === 'e') { const X = (x - a[1]) / a[4], Y = (y - a[2]) / a[5], Z = (z - a[3]) / a[6], k0 = Math.sqrt(X * X + Y * Y + Z * Z), q = X / a[4], w = Y / a[5], e = Z / a[6], k1 = Math.sqrt(q * q + w * w + e * e); return k1 < 1e-9 ? -Math.min(a[4], a[5], a[6]) : k0 * (k0 - 1) / k1; }
  const ax = a[4] - a[1], ay = a[5] - a[2], az = a[6] - a[3], px = x - a[1], py = y - a[2], pz = z - a[3], h = clamp((px * ax + py * ay + pz * az) / (ax * ax + ay * ay + az * az || 1)), X = px - ax * h, Y = py - ay * h, Z = pz - az * h; return Math.sqrt(X * X + Y * Y + Z * Z) - lerp(a[7], a[8], h);
}
let tintAmt = 0, tintRed = 0;
function field(pr, noise, x, y, z) {
  let d = 1e9; tintAmt = 0; tintRed = 0;
  for (const a of pr) { const s = shape(a, x, y, z), k = a.k;
    if (!a.cut) { if (d > 1e8) d = s; else { const h = clamp(.5 + .5 * (s - d) / k); d = lerp(s, d, h) - k * h * (1 - h); } }
    else { const m = -s, h = clamp(.5 - .5 * (m - d) / k); const nd = lerp(m, d, h) + k * h * (1 - h); const t = clamp(1 - s / (a.soft)); if (t > tintAmt) { tintAmt = t; tintRed = a.cut === 2 ? 1 : 0; } d = nd; } }
  return noise ? d + noise(x, y, z) : d;
}
function sculpt(list, res, noise) {
  const pr = list.map(a => { const b = a.slice(); let t = a[0]; b.cut = t[0] === '-' ? 1 : t[0] === '~' ? 2 : 0; b.t = b.cut ? t[1] : t; b.k = Math.max(b[{ s: 5, e: 7, c: 9 }[b.t]] ?? .05, 1e-4); b.soft = Math.max(b.k * 1.2, .25 * (b.t === 's' ? b[4] : b.t === 'e' ? Math.min(b[4], b[5], b[6]) : Math.min(b[7], b[8]))); return b; });
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const a of pr) if (!a.cut) for (let i = 0; i < 3; i++) { const r = a.t === 's' ? a[4] : a.t === 'e' ? a[4 + i] : 0; if (a.t === 'c') { lo[i] = Math.min(lo[i], a[1 + i] - a[7], a[4 + i] - a[8]); hi[i] = Math.max(hi[i], a[1 + i] + a[7], a[4 + i] + a[8]); } else { lo[i] = Math.min(lo[i], a[1 + i] - r); hi[i] = Math.max(hi[i], a[1 + i] + r); } }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), c = ext / res, n = [0, 0, 0]; for (let i = 0; i < 3; i++) { lo[i] -= c * 2.5; n[i] = Math.ceil((hi[i] + c * 2.5 - lo[i]) / c) + 1; }
  const [nx, ny, nz] = n, f = new Float32Array(nx * ny * nz); let o = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[o++] = field(pr, noise, lo[0] + i * c, lo[1] + j * c, lo[2] + k * c);
  const id = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], C = [], I = [], sy = nx, sz = nx * ny, off = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const b = i + j * sy + k * sz; let m = 0; for (let q = 0; q < 8; q++) if (f[b + off[q]] < 0) m |= 1 << q; if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, cnt = 0; for (const [p, q] of E) { const A = f[b + off[p]], B = f[b + off[q]]; if (A < 0 === B < 0) continue; const t = A / (A - B); x += lerp(p & 1, q & 1, t); y += lerp(p >> 1 & 1, q >> 1 & 1, t); z += lerp(p >> 2, q >> 2, t); cnt++; }
    x = lo[0] + (i + x / cnt) * c; y = lo[1] + (j + y / cnt) * c; z = lo[2] + (k + z / cnt) * c; id[b] = P.length / 3; P.push(x, y, z);
    const e = c * .6, a1 = field(pr, noise, x + e, y - e, z - e), a2 = field(pr, noise, x - e, y - e, z + e), a3 = field(pr, noise, x - e, y + e, z - e), a4 = field(pr, noise, x + e, y + e, z + e); let gx = a1 - a2 - a3 + a4, gy = -a1 - a2 + a3 + a4, gz = -a1 + a2 - a3 + a4; const l = Math.hypot(gx, gy, gz) || 1; N.push(gx / l, gy / l, gz / l);
    field(pr, noise, x, y, z); const t = tintAmt; C.push(lerp(1, tintRed ? .42 : .012, t), lerp(1, tintRed ? .035 : .01, t), lerp(1, tintRed ? .04 : .01, t)); }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const b = i + j * sy + k * sz, s = f[b] < 0; for (let d = 0; d < 3; d++) { const st = [1, sy, sz][d]; if (s === f[b + st] < 0) continue; const u = [sy, sz, 1][d], v = [sz, 1, sy][d], q = [id[b], id[b - u], id[b - u - v], id[b - v]]; if (q.some(w => w < 0)) continue; if (s) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[0], q[2], q[1], q[0], q[3], q[2]); } }
  return { P, N, C, I };
}

// ---------- template: one per creature design, shared by every instance ----------
export class Tpl {
  constructor(seed = 1) { this.items = []; this.nb = 0; this.binds = []; this.soft = []; this.P = []; this.N = []; this.C = []; this.E = []; this.Gl = []; this.SI = []; this.SW = []; this.I = []; this.r = rng(seed); this.headR = .2; this.head = -1; this.H = 2; }
  vert(x, y, z, nx, ny, nz, r, g, b, gl, e, i0, i1, w1) { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.C.push(r, g, b); this.Gl.push(gl); this.E.push(e ? e[0] : 0, e ? e[1] : 0, e ? e[2] : 1); this.SI.push(i0, i1, 0, 0); this.SW.push(1 - w1, w1, 0, 0); }
  // Rigid bone. parent: bone index or -1 (root). at: absolute bind position [x,y,z] (y up, +z forward, metres).
  // opts: {rx,ry,rz base rotation · look:0..1 follows target · maxYaw,maxPitch · sway:amp · swayF:hz · twitch:0..1 · tag}
  bone(parent, at, opts = {}) { const i = this.nb++; this.binds.push(at); this.items.push({ k: 'b', i, parent, off: parent >= 0 ? at.map((v, n) => v - this.binds[parent][n]) : at.slice(), o: opts, ph: this.r() * 9 }); return i; }
  // Smooth sculpted flesh in absolute bind space. bones: index or array (vertices follow the two nearest). res: grid cells along the longest side (24..64).
  blob(bones, shapes, { res = 40, noise = null, tint = null } = {}) {
    const g = sculpt(shapes, res, noise), o = this.P.length / 3, soft = this.soft, bs = Array.isArray(bones) ? bones : [bones]; col.set(tint ?? 0xffffff);
    for (let v = 0; v < g.P.length; v += 3) { const x = g.P[v], y = g.P[v + 1], z = g.P[v + 2]; let a = bs[0], b = bs[0], w = 0;
      if (bs.length > 1) { let d1 = 1e9, d2 = 1e9; for (const q of bs) { const B = this.binds[q], d = Math.hypot(x - B[0], y - B[1], z - B[2]); if (d < d1) { d2 = d1; b = a; d1 = d; a = q; } else if (d < d2) { d2 = d; b = q; } } w = d1 ** 3 / (d1 ** 3 + d2 ** 3 || 1); }
      soft.push(this.P.length / 3); this.vert(x, y, z, g.N[v], g.N[v + 1], g.N[v + 2], g.C[v] * col.r, g.C[v + 1] * col.g, g.C[v + 2] * col.b, 0, null, a, b, w); }
    for (const i of g.I) this.I.push(o + i);
  }
  // Static tube through absolute bind points, glued to one bone: fingers, horns, antlers, ribs, toes.
  tube(bone, pts, r0, r1, { sides = 6, tint = 0xffffff, gl = 0, seg = 0, profile = null } = {}) {
    const p = pts.map(a => V(...a)), c = p.length > 2 ? new THREE.CatmullRomCurve3(p) : new THREE.LineCurve3(p[0], p[1]), n = seg || (p.length > 2 ? p.length * 2 : 1), o = this.P.length / 3, X = V(), Z = V(), T = V(), Q = V(); col.set(tint); X.set(1, .13, .07);
    for (let i = 0; i <= n; i++) { const t = i / n; c.getPoint(t, Q); c.getTangent(t, T); X.addScaledVector(T, -X.dot(T)); if (X.lengthSq() < 1e-4) X.set(0, .3, 1).addScaledVector(T, -T.z); X.normalize(); Z.crossVectors(X, T); const r = Math.max(profile ? profile(t) : lerp(r0, r1, t), .0005); for (let s = 0; s < sides; s++) { const a = s / sides * 6.2832, cs = Math.cos(a), sn = Math.sin(a), nx = X.x * cs + Z.x * sn, ny = X.y * cs + Z.y * sn, nz = X.z * cs + Z.z * sn; this.vert(Q.x + nx * r, Q.y + ny * r, Q.z + nz * r, nx, ny, nz, col.r, col.g, col.b, gl, null, bone, bone, 0); } }
    for (let i = 0; i < n; i++) for (let s = 0; s < sides; s++) { const a = o + i * sides + s, b = o + i * sides + (s + 1) % sides; this.I.push(a, b, a + sides, b, b + sides, a + sides); }
    const cap = (i, q, d) => { const e = this.P.length / 3; c.getTangent(q, T); c.getPoint(q, Q); this.vert(Q.x + T.x * d, Q.y + T.y * d, Q.z + T.z * d, T.x * Math.sign(d), T.y * Math.sign(d), T.z * Math.sign(d), col.r, col.g, col.b, gl, null, bone, bone, 0); for (let s = 0; s < sides; s++) { const a = o + i * sides + s, b = o + i * sides + (s + 1) % sides; d > 0 ? this.I.push(a, b, e) : this.I.push(b, a, e); } }; cap(n, 1, r1 * .6 + .0005); cap(0, 0, -r0 * .4 - .0005);
  }
  // Tooth / claw / spike: cone from base point along dir.
  spike(bone, at, dir, len, r, tint = 0xb8a98a) { const d = V(...dir).normalize().multiplyScalar(len); this.tube(bone, [at, [at[0] + d.x, at[1] + d.y, at[2] + d.z]], r, r * .05, { sides: 5, tint, gl: 3 }); }
  // Eyeball that always tracks the target. style 'eye' (wet, veined, pupil) or 'glow' (light source). fixed:true keeps it staring straight.
  eye(parent, at, r, { style = 'eye', tint = 0xffffff, fixed = false, jitter = .4 } = {}) {
    const b = this.bone(parent, at, { eye: !fixed, jitter }), g = new THREE.SphereGeometry(1, style === 'glow' ? 12 : 20, style === 'glow' ? 8 : 14), p = g.attributes.position, o = this.P.length / 3; col.set(tint);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); this.vert(at[0] + x * r, at[1] + y * r, at[2] + z * r, x, y, z, col.r, col.g, col.b, style === 'glow' ? 2 : 1, [x, y, z], b, b, 0); } for (let i = 0; i < g.index.count; i++) this.I.push(o + g.index.getX(i)); return b;
  }
  // Any THREE geometry glued to a bone (hard surfaces: car panels, lamp heads). m: Matrix4 in bind space. gl 3 = painted/hard, 2 = glowing, 0 = flesh.
  geo(bone, g, m, tint = 0xffffff, gl = 3) { const p = g.attributes.position, n = g.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m), v = V(), o = this.P.length / 3; col.set(tint); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); const { x, y, z } = v; v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.vert(x, y, z, v.x, v.y, v.z, col.r, col.g, col.b, gl, null, bone, bone, 0); } if (g.index) for (let i = 0; i < g.index.count; i++) this.I.push(o + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.I.push(o + i); }
  // Flexible limb of n points and total length len. Returns the chain record; chain.ids[i] are bone indices you can glue tubes/spikes/blobs to (bind position this.binds[id], +y runs toward the tip).
  // mode 'leg'  : {rest:[x,y,z] foot rest rel. to root, pole:[x,y,z] knee direction, bend:'joint'|'curve', stride, lift, stepT, group:0|1} plants feet and steps
  // mode 'arm'  : {hand:[x,y,z] rel. to root, pole, bend, reach:true follows target by beast.reach, swing:metres}
  // mode 'wave' : {dir:[x,y,z] rel. to root, amp, freq, curl, drag} hanging hair, tentacles, tongues
  // mode 'free' : you fill beast.chain(c).pts yourself every frame (world space)
  // r: t=>radius (0 root, 1 tip). b: parent bone. at: absolute bind anchor.
  chain(b, at, n, len, r, opts = {}) {
    const c = { k: 'c', b, off: at.map((v, i) => v - this.binds[b][i]), n, len, o: { mode: 'wave', sides: 7, tint: 0xffffff, ...opts }, ids: [], idx: this.items.filter(i => i.k === 'c').length, ph: this.r() * 20 }, seg = len / (n - 1), bx = 40 + c.idx * 1.7, sub = opts.sub ?? 2, sides = c.o.sides, o = this.P.length / 3; col.set(c.o.tint);
    for (let i = 0; i < n; i++) { c.ids.push(this.nb++); this.binds.push([bx, i * seg, 0]); }
    const R = (n - 1) * sub; for (let i = 0; i <= R; i++) { const t = i / R, q = t * (n - 1), i0 = Math.min(Math.floor(q), n - 2), w = q - i0, rr = Math.max(r(t), .0008), y = t * len; for (let s = 0; s < sides; s++) { const a = s / sides * 6.2832, x = Math.cos(a), z = Math.sin(a); this.vert(bx + x * rr, y, z * rr, x, 0, z, col.r, col.g, col.b, c.o.gl || 0, null, c.ids[i0], c.ids[i0 + 1], w); } }
    for (let i = 0; i < R; i++) for (let s = 0; s < sides; s++) { const a = o + i * sides + s, d = o + i * sides + (s + 1) % sides; this.I.push(a, a + sides, d, d, a + sides, d + sides); }
    const e = this.P.length / 3, last = c.ids[n - 1]; this.vert(bx, len + r(1) * .7, 0, 0, 1, 0, col.r, col.g, col.b, c.o.gl || 0, null, last, last, 0); for (let s = 0; s < sides; s++) this.I.push(o + R * sides + s, e, o + R * sides + (s + 1) % sides);
    // rounded root, so the joint never shows a hole
    const r0 = Math.max(r(0), .0008), k0 = this.P.length / 3, f0 = c.ids[0]; for (let s = 0; s < sides; s++) { const a = s / sides * 6.2832, x = Math.cos(a), z = Math.sin(a); this.vert(bx + x * r0 * .8, -r0 * .7, z * r0 * .8, x * .7, -.7, z * .7, col.r, col.g, col.b, c.o.gl || 0, null, f0, f0, 0); } this.vert(bx, -r0 * 1.15, 0, 0, -1, 0, col.r, col.g, col.b, c.o.gl || 0, null, f0, f0, 0);
    for (let s = 0; s < sides; s++) { const d = (s + 1) % sides; this.I.push(o + s, o + d, k0 + s, o + d, k0 + d, k0 + s, k0 + s, k0 + d, k0 + sides); }
    this.items.push(c); return c;
  }
  // Long fingers / claws on the end of a chain.
  hand(c, { n = 4, len = .25, r = .015, spread = .5, tint, nails = true, curl = .35 } = {}) { const id = c.ids[c.n - 1], [x, y] = this.binds[id]; for (let i = 0; i < n; i++) { const a = (n > 1 ? i / (n - 1) - .5 : 0) * 2 * spread, l = len * (1 - .25 * Math.abs(a)), sx = Math.sin(a), cy = Math.cos(a); this.tube(id, [[x + sx * l * .1, y, 0], [x + sx * l * .45, y + cy * l * .45, curl * l * .22], [x + sx * l * .85, y + cy * l * .8, curl * l * .1], [x + sx * l, y + cy * l, -curl * l * .25]], r, r * .6, { sides: 5, tint: tint ?? c.o.tint, seg: 6, profile: t => r * (1 - .35 * t + .35 * Math.exp(-((t - .5) ** 2) * 90)) }); if (nails) this.spike(id, [x + sx * l * .98, y + cy * l * .98, -curl * l * .23], [sx, cy, -curl * .8], len * .22, r * .7, 0x1c1713); } }
  // Shared shaped head. Creates a 'look' bone, records it as the creature's head (used by the death camera) and returns its index. Face points +z.
  // type: hollow | grin | split | sucker | blank | weep
  face(type, parent, at, R, opts = {}) {
    const b = this.bone(parent, at, { look: .8, maxYaw: 1.5, maxPitch: .9, ...opts.bone }); if (this.head < 0 || opts.main) { this.head = b; this.headR = R; }
    const [X, Y, Z] = at, S = (t, x, y, z, a, c, d, k) => [t, X + x * R, Y + y * R, Z + z * R, a * R, c * R, d * R, k * R], res = opts.res ?? 44; let s, sx = opts.sx ?? 1;
    const base = [S('e', 0, .22, -.08, .8 * sx, .86, .9, .1), S('e', 0, -.45, .12, .52 * sx, .62, .62, .3)], tooth = (x, y, z, dx, dy, dz, l, r) => this.spike(b, [X + x * R, Y + y * R, Z + z * R], [dx, dy, dz], l * R, r * R, opts.tooth ?? 0xa89878);
    if (type === 'hollow') { s = [...base, S('e', 0, .3, .7, .6, .12, .16, .15), S('e', .42, -.12, .52, .2, .14, .2, .16), S('e', -.42, -.12, .52, .2, .14, .2, .16), S('-e', .31, .06, .84, .2, .25, .3, .07), S('-e', -.31, .06, .84, .2, .25, .3, .07), S('-e', 0, -.22, .86, .08, .12, .14, .05), S('-e', 0, -.68, .66, .24, .4, .4, .08)]; }
    else if (type === 'grin') { s = [...base, S('e', 0, -.02, .8, .1, .2, .14, .12), S('-e', .3, .2, .84, .1, .1, .22, .05), S('-e', -.3, .2, .84, .1, .1, .22, .05)]; for (let i = -6; i <= 6; i++) { const a = i / 6; s.push(S('~e', a * .58, -.5 + a * a * .42, .68 - a * a * .32, .1, .15, .24, .03)); } for (let i = -7; i <= 7; i++) { const a = i / 7, x = a * .56, y = -.5 + a * a * .42, z = .74 - a * a * .36; tooth(x, y + .15, z, 0, -1, .1, .17, .05); tooth(x + .03, y - .15, z - .02, 0, 1, .1, .16, .045); } if (!opts.noEyes) { this.eye(b, [X + .3 * R, Y + .2 * R, Z + .7 * R], R * .07, { style: 'glow', tint: 0xffffff }); this.eye(b, [X - .3 * R, Y + .2 * R, Z + .7 * R], R * .07, { style: 'glow' }); } }
    else if (type === 'split') { s = [...base, S('~e', 0, -.05, .75, .26, .92, .62, .06)]; for (let i = 0; i < 11; i++) for (const q of [-1, 1]) { const a = i / 10 * 2 - 1, y = -.05 + a * .78, w = .25 * Math.sqrt(1 - a * a * .8); tooth(q * w, y, .72 - a * a * .22 - (a < 0 ? .06 : 0), -q, -a * .2, .25, .26, .045); } }
    else if (type === 'sucker') { s = [...base, S('e', 0, -.2, .7, .42, .42, .3, .2), S('~e', 0, -.2, .95, .3, .3, .5, .06)]; for (let k = 0; k < 2; k++) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + k * .26, r = .29 - k * .07; tooth(Math.cos(a) * r, -.2 + Math.sin(a) * r, .93 - k * .16, -Math.cos(a), -Math.sin(a), .35, .15, .035); } }
    else if (type === 'weep') { s = [...base, S('e', 0, -.02, .8, .11, .2, .14, .12), S('-c', .3, .12, .8, .34, -.9, .62, .05)]; s = [...base, S('e', 0, 0, .8, .11, .2, .14, .12), S('-e', .31, .1, .82, .22, .17, .26, .06), S('-e', -.31, .1, .82, .22, .17, .26, .06), S('-e', .33, -.35, .74, .045, .42, .12, .03), S('-e', -.33, -.35, .74, .045, .42, .12, .03), S('-e', 0, -.66, .7, .28, .1, .22, .05)]; }
    else s = [...base, S('e', 0, 0, .78, .12, .24, .14, .2), S('-e', .3, .1, .96, .2, .13, .14, .2), S('-e', -.3, .1, .96, .2, .13, .14, .2), S('-e', 0, -.55, .82, .3, .05, .1, .1)];
    if (opts.extra) s.push(...opts.extra.map(a => { const q = a.slice(), m = { s: 1, e: 1, c: 2 }[a[0].replace(/[-~]/, '')]; for (let i = 1; i < q.length; i++) q[i] *= R; q[1] += X; q[2] += Y; q[3] += Z; if (m === 2) { q[4] += X; q[5] += Y; q[6] += Z; } return q; }));
    this.blob(b, s, { res, tint: opts.tint }); return b;
  }
  // Every triangle must face the way its vertex normals point.
  orient() { const { P, N, I } = this; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; if ((uy * vz - uz * vy) * (N[a] + N[b] + N[c]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[c + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const q = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = q; } } }
  // Lighter index list for far away: merges nearby vertices of the sculpted parts, keeps limbs as they are.
  reduce() { const { P, SI, I } = this, n = P.length / 3, map = new Int32Array(n), cell = new Map(), soft = new Set(this.soft); let lo = 1e9, hi = -1e9; for (const i of this.soft) for (let k = 0; k < 3; k++) { lo = Math.min(lo, P[i * 3 + k]); hi = Math.max(hi, P[i * 3 + k]); } const s = Math.max(this.soft.length ? (hi - lo) / 62 : 1, .012), f = v => Math.round(v / s) + 500; for (let i = 0; i < n; i++) { if (!soft.has(i)) { map[i] = i; continue; } const k = ((f(P[i * 3]) * 1009 + f(P[i * 3 + 1])) * 1013 + f(P[i * 3 + 2])) * 160 + SI[i * 4]; const r = cell.get(k); if (r === undefined) { cell.set(k, i); map[i] = i; } else map[i] = r; } const out = []; for (let t = 0; t < I.length; t += 3) { const a = map[I[t]], b = map[I[t + 1]], c = map[I[t + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); } return out; }
  finish(material) { this.orient(); const low = this.reduce(); const g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); F('position', this.P, 3); F('normal', this.N, 3); F('color', this.C, 3); F('aE', this.E, 3); F('aG', this.Gl, 1); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4)); F('skinWeight', this.SW, 4); g.setIndex(this.I); this.geom = g; const l = this.low = new THREE.BufferGeometry(); for (const n in g.attributes) l.setAttribute(n, g.attributes[n]); l.setIndex(low); this.mat = material; this.inv = this.binds.map(b => new THREE.Matrix4().makeTranslation(-b[0], -b[1], -b[2])); this.tris = this.I.length / 3; this.P = this.N = this.C = this.E = this.Gl = this.SI = this.SW = this.I = null; return this; }
}

// ---------- live instance ----------
const tipV = V(), Y = V(0, 1, 0), a = V(), b = V(), c = V(), d = V(), e = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qi = new THREE.Quaternion(), eu = new THREE.Euler(), m4 = new THREE.Matrix4(), X = V(), Z = V(), T = V();
export class Beast {
  constructor(tpl, def) {
    this.tpl = tpl; this.def = def; this.pos = V(); this.yaw = 0; this.up = V(0, 1, 0); // up = surface normal (wall crawlers set it sideways)
    this.pitch = 0; this.roll = 0; this.hOff = 0; this.quat = new THREE.Quaternion(); this.vel = V(); this.target = V(); this.reach = 0; this.scale = 1; this.t = Math.random() * 50; this.mem = {}; this.visible = true; this.timeScale = 1;
    this.bones = []; for (let i = 0; i < tpl.nb; i++) { const o = new THREE.Bone(); o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; this.bones.push(o); }
    this.skel = new THREE.Skeleton(this.bones, tpl.inv); this.mesh = new THREE.SkinnedMesh(tpl.geom, tpl.mat); this.mesh.bind(this.skel, new THREE.Matrix4()); this.mesh.boundingSphere = new THREE.Sphere(V(), 1); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.userData.beast = this;
    this.bp = []; this.bq = []; this.st = []; for (let i = 0; i < tpl.nb; i++) { this.bp.push(V()); this.bq.push(new THREE.Quaternion()); this.st.push(null); }
    this.chains = tpl.items.filter(i => i.k === 'c').map(c => ({ c, pts: Array.from({ length: c.n }, () => V()), foot: V(), from: V(), to: V(), step: -1, init: false })); this.ready = false; G.scene.add(this.mesh);
  }
  chain(c) { return this.chains[c.idx]; }
  headPos(o = V()) { return o.copy(this.bp[this.tpl.head >= 0 ? this.tpl.head : 0]); }
  headDir(o = V()) { return o.set(0, 0, 1).applyQuaternion(this.bq[this.tpl.head >= 0 ? this.tpl.head : 0]); }
  toWorld(x, y, z, o = V()) { return o.set(x, y, z).multiplyScalar(this.scale).applyQuaternion(this.quat).add(this.pos); }
  // Call after moving: snaps feet to the new place (use when teleporting).
  place(x, y, z) { this.pos.set(x, y, z); for (const k of this.chains) k.init = false; this.ready = false; }
  setVisible(v) { this.visible = v; this.mesh.visible = v; }
  basis() { if (this.up.y > .999) this.quat.setFromAxisAngle(Y, this.yaw); else { q.setFromUnitVectors(Y, this.up); this.quat.setFromAxisAngle(Y, this.yaw).premultiply(q); } }
  // Advance animation. Set pos/yaw/up/vel/target/reach first. vel is world velocity, used to lead footsteps and drag hair.
  pose(dt) {
    dt = Math.min(dt, .05) * this.timeScale; this.t += dt; const t = this.t, s = this.scale, tp = this.tpl; this.basis();
    const rootQ = this._rq || (this._rq = new THREE.Quaternion()); rootQ.copy(this.quat).multiply(q.setFromEuler(eu.set(this.pitch, 0, this.roll, 'YXZ'))); qi.copy(this.quat).invert(); const rootY = this.hOff;
    for (const it of tp.items) {
      if (it.k === 'b') { const P = this.bp[it.i], Q = this.bq[it.i], o = it.o;
        if (it.parent < 0) { P.fromArray(it.off); P.y += rootY; P.multiplyScalar(s).applyQuaternion(this.quat).add(this.pos); Q.copy(rootQ); } else { P.fromArray(it.off).multiplyScalar(s).applyQuaternion(this.bq[it.parent]).add(this.bp[it.parent]); Q.copy(this.bq[it.parent]); }
        const sw = (o.sway || 0), f = (o.swayF || .25) * 6.283; let rx = (o.rx || 0) + sw * Math.sin(t * f + it.ph), ry = (o.ry || 0) + sw * .8 * Math.sin(t * f * .73 + it.ph * 2), rz = (o.rz || 0) + sw * .7 * Math.sin(t * f * .87 + it.ph * 3);
        if (o.twitch) { const S = this.st[it.i] || (this.st[it.i] = { n: 0, x: 0, y: 0, z: 0 }); if (t > S.n) { const on = Math.random() < .55; S.x = on ? (Math.random() - .5) * 2 * o.twitch : 0; S.y = on ? (Math.random() - .5) * 2 * o.twitch : 0; S.z = on ? (Math.random() - .5) * 2.4 * o.twitch : 0; S.n = t + (on ? .05 + Math.random() * .12 : .3 + Math.random() * 1.8); } rx += S.x; ry += S.y; rz += S.z; }
        const ex = this.mem.pose && this.mem.pose[it.i]; if (ex) { rx += ex[0]; ry += ex[1]; rz += ex[2]; } // per-instance extra rotation: beast.mem.pose = {boneIndex:[rx,ry,rz]}
        if (rx || ry || rz) Q.multiply(q.setFromEuler(eu.set(rx, ry, rz, 'YXZ')));
        if (o.look || o.eye) { const S = this.st[it.i + .5] || (this.st[it.i + .5] = { y: 0, p: 0, n: 0, jx: 0, jy: 0 }); a.copy(this.target).sub(P).applyQuaternion(q2.copy(Q).invert()); let yw = Math.atan2(a.x, a.z), pt = -Math.atan2(a.y, Math.hypot(a.x, a.z)); if (o.eye) { if (t > S.n) { S.n = t + .15 + Math.random() * 1.6; S.jx = (Math.random() - .5) * .3 * o.jitter; S.jy = (Math.random() - .5) * .3 * o.jitter; } yw = clamp(yw, -1.1, 1.1) + S.jx; pt = clamp(pt, -.9, .9) + S.jy; S.y = yw; S.p = pt; } else { const my = o.maxYaw ?? 1.2, mp = o.maxPitch ?? .8, k = o.lookK ?? 3; S.y = damp(S.y, clamp(yw, -my, my) * o.look, k, dt); S.p = damp(S.p, clamp(pt, -mp, mp) * o.look, k, dt); } Q.multiply(q.setFromEuler(eu.set(S.p, S.y, 0, 'YXZ'))); }
        this.bones[it.i].matrixWorld.compose(P, Q, e.setScalar(s));
      } else this.solve(it, this.chains[it.idx], dt, t, s);
    }
    const r = (tp.H * 1.25 + 1) * s; this.mesh.boundingSphere.center.copy(this.bp[0]); this.mesh.boundingSphere.radius = r; this.ready = true;
  }
  solve(it, k, dt, t, s) {
    const o = it.o, n = it.n, len = it.len * s, p = k.pts, A = p[0]; A.fromArray(it.off).multiplyScalar(s).applyQuaternion(this.bq[it.b]).add(this.bp[it.b]);
    if (o.mode === 'leg') {
      const ph = this.stepping || 0, stride = (o.stride ?? len * .3), stT = o.stepT ?? .35; d.fromArray(o.rest).multiplyScalar(s).applyQuaternion(this.quat).add(this.pos);
      if (!k.init) { k.foot.copy(d); k.init = true; k.step = -1; }
      if (k.step < 0) { const g = o.group ?? 0; e.copy(this.vel).multiplyScalar(stT * .9); const dist = a.copy(d).add(e).distanceTo(k.foot); const busy = this.chains.some(z => z.step >= 0 && z.step < .7 && (z.c.o.group ?? 0) !== g); if (dist > stride * s && !busy || dist > stride * s * 2.6) { k.step = 0; k.from.copy(k.foot); } }
      if (k.step >= 0) { k.step += dt / stT; k.to.copy(d).addScaledVector(this.vel, stT * .7); const u = clamp(k.step), w = u * u * (3 - 2 * u); k.foot.lerpVectors(k.from, k.to, w).addScaledVector(this.up, Math.sin(u * Math.PI) * (o.lift ?? len * .12)); if (k.step >= 1) { k.step = -1; k.foot.copy(k.to); if (this.onStep) this.onStep(k.foot, it); } }
      this.limb(A, k.foot, len, p, n, o, t, it);
    } else if (o.mode === 'arm') {
      d.fromArray(o.hand).multiplyScalar(s).applyQuaternion(this.quat).add(this.pos); d.y += this.hOff * s * .6; const sp = Math.min(this.vel.length() * .25, 1), sw = (o.swing ?? len * .12); a.set(0, 0, 1).applyQuaternion(this.quat); d.addScaledVector(a, Math.sin(t * (o.swingF ?? 4) + it.ph) * sw * (.15 + sp)); a.set(1, 0, 0).applyQuaternion(this.quat); d.addScaledVector(a, Math.sin(t * .9 + it.ph) * sw * .15);
      if (o.reach && this.reach > .001) { e.copy(this.target).sub(A); const L = e.length(); e.multiplyScalar(Math.min(L, len * .98) / (L || 1)).add(A); e.x += Math.sin(t * 13 + it.ph) * .03 * len; e.y += Math.cos(t * 11 + it.ph) * .03 * len; d.lerp(e, this.reach); }
      if (!k.init) { k.foot.copy(d); k.init = true; } k.foot.lerp(d, 1 - Math.exp(-(o.follow ?? 9) * dt)); if (k.foot.distanceToSquared(d) > len * len * 4) k.foot.copy(d); this.limb(A, k.foot, len, p, n, o, t, it);
    } else if (o.mode === 'wave') {
      const sg = len / (n - 1), f = (o.freq ?? .4) * 6.283, am = (o.amp ?? .15), dr = o.drag ?? .06; a.fromArray(o.dir ?? [0, -1, 0]).normalize().applyQuaternion(o.local ? this.bq[it.b] : this.quat); b.set(a.z, a.x, -a.y).cross(a).normalize(); c.crossVectors(a, b); const cu = (o.curl ?? 0);
      for (let i = 1; i < n; i++) { const u = i / (n - 1), w = am * (.3 + u) * 1.2, x = Math.sin(t * f - i * .55 + it.ph) * w + cu * u, z = Math.cos(t * f * .77 - i * .5 + it.ph * 1.7) * w; T.copy(a).addScaledVector(b, x).addScaledVector(c, z).addScaledVector(this.vel, -dr * u).normalize(); p[i].copy(p[i - 1]).addScaledVector(T, sg); if (o.floor !== undefined && p[i].y < o.floor) p[i].y = o.floor; }
    }
    this.frames(it, p, n, s);
  }
  limb(A, F, len, p, n, o, t, it) {
    a.copy(F).sub(A); let D = a.length(); if (D > len * .995) { F = tipV.copy(A).addScaledVector(a, len * .995 / D); D = len * .995; } a.divideScalar(D || 1); b.fromArray(o.pole ?? [0, 0, 1]).applyQuaternion(this.quat); b.addScaledVector(a, -b.dot(a)); if (b.lengthSq() < 1e-5) b.set(a.z, 0, -a.x); b.normalize();
    const r1 = (o.split ?? .5), l1 = len * r1, l2 = len - l1, x = clamp((l1 * l1 - l2 * l2 + D * D) / (2 * D), -l1, l1), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0)); c.copy(A).addScaledVector(a, x).addScaledVector(b, h);
    if (o.bend === 'curve') { d.copy(c).addScaledVector(b, h * .6); const w = (o.wob ?? .03) * len; for (let i = 1; i < n; i++) { const u = i / (n - 1), v = 1 - u; p[i].set(0, 0, 0).addScaledVector(A, v * v).addScaledVector(d, 2 * u * v).addScaledVector(F, u * u).addScaledVector(b, Math.sin(u * 9 + t * 1.6 + it.ph) * w * u * v * 4); } }
    else { const sg = len / (n - 1); e.copy(F); for (let i = 1; i < n; i++) { const y = i * sg; if (y <= l1) p[i].lerpVectors(A, c, y / l1); else p[i].lerpVectors(c, e, (y - l1) / l2); } }
  }
  frames(it, p, n, s) {
    X.set(1, 0, 0).applyQuaternion(this.quat);
    for (let i = 0; i < n; i++) { T.copy(p[Math.min(i + 1, n - 1)]).sub(p[Math.max(i - 1, 0)]); if (T.lengthSq() < 1e-10) T.set(0, 1, 0); T.normalize(); X.addScaledVector(T, -X.dot(T)); if (X.lengthSq() < 1e-4) { X.set(0, 0, 1).applyQuaternion(this.quat); X.addScaledVector(T, -X.dot(T)); } X.normalize(); Z.crossVectors(X, T); const I = it.ids[i], w = this.bones[I].matrixWorld; this.bp[I].copy(p[i]); m4.makeBasis(X, T, Z); this.bq[I].setFromRotationMatrix(m4); w.copy(m4); const E = w.elements; for (let j = 0; j < 12; j++) if (j % 4 !== 3) E[j] *= s; w.setPosition(p[i]); }
  }
  dispose() { G.scene.remove(this.mesh); this.skel.dispose(); }
}
