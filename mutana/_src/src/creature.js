import * as THREE from 'three';
import { G, body, FIRST } from './genes.js';

const { sin, cos, PI, pow, max, min, abs, floor } = Math;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Curated jelly palettes: [head, tail, limb]
const PAL = [
  ['#ff6a45', '#ffb36b', '#ff4d6d'], ['#ff7d5c', '#ff5470', '#ffc07a'], ['#f2447e', '#ff9a76', '#ffcf6b'], ['#e8457a', '#8a4fd6', '#ff8fb0'],
  ['#8b5cf0', '#4a7dff', '#e07bff'], ['#5566f2', '#38b6e8', '#a58bff'], ['#2f86f0', '#3fd0c4', '#7db4ff'], ['#12a5b8', '#59dba0', '#4bc3ff'],
  ['#14a87c', '#a9d94a', '#36d1b0'], ['#5aa832', '#e3d33c', '#a6e05a'], ['#b8b01e', '#ff9d3a', '#e6e26a'], ['#ef9a1a', '#f25c3c', '#ffd35c'],
  ['#d9532b', '#7a3bb0', '#ffa14f'], ['#c23a5e', '#2f6fd0', '#ff7f8c'], ['#3d6fe0', '#ff6f91', '#8fd3ff'], ['#0f9d94', '#f07b4a', '#7fe6cf'],
].map((p) => p.map((c) => new THREE.Color(c)));

export function colors(g) {
  const H = (g[G.hue] + g[G.hue2] * 5) & 15, p = PAL[H], q = PAL[(H + [0, 0, 0, 1, 15, 0, 2, 0, 14, 0, 0, 1, 8, 0, 3, 0][g[G.hue2]]) & 15];
  const l = PAL[(H + [0, 0, 1, 0, 15, 0, 0, 5, 0, 0, 2, 0, 0, 14, 0, 0][g[G.limbHue]]) & 15];
  const t = (g[G.tone] - 7) / 15 * 0.18;
  const f = (c) => { const h = {}; c.getHSL(h); return new THREE.Color().setHSL(h.h, min(1, h.s * 1.08), min(0.68, max(0.34, h.l + t))); };
  return { head: f(p[0]), tail: f(q[1]), limb: f(l[2]) };
}

class Builder {
  constructor() { this.p = []; this.n = []; this.cp = []; this.col = []; this.a = []; this.b = []; this.root = []; this.idx = []; this.c = 0; }
  // a = (u along body, limb 0..1, kind, birth)  b = (phase, side)
  vert(p, n, cell, col, u, limb, kind, birth, phase, side, root) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.cp.push(cell.x, cell.y, cell.z);
    this.col.push(col.r, col.g, col.b); this.a.push(u, limb, kind, birth); this.b.push(phase, side);
    this.root.push(root.x, root.y, root.z); return this.c++;
  }
  grid(r, s, start) {
    for (let i = 0; i < r; i++) for (let j = 0; j < s; j++) {
      const a = start + i * (s + 1) + j, b = a + s + 1;
      this.idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  // Limb: a tapered flattened tube along path(t)
  limb({ path, rw, rt, up, rings = 9, sides = 8, col, col2, u, birth, phase, side, root, kind = 2, l0 = 0 }) {
    const start = this.c, p0 = V(), t = V(), w = V(), th = V(), n = V(), p = V(), c = new THREE.Color();
    for (let i = 0; i <= rings; i++) {
      const s = i / rings, e = 0.01;
      p0.copy(path(s)); t.copy(path(min(1, s + e))).sub(path(max(0, s - e))).normalize();
      w.crossVectors(up, t).normalize(); th.crossVectors(t, w).normalize();
      const a = max(0.002, rw(s)), b = max(0.002, rt(s));
      for (let j = 0; j <= sides; j++) {
        const f = j / sides * 2 * PI;
        p.copy(p0).addScaledVector(w, cos(f) * a).addScaledVector(th, sin(f) * b);
        n.set(0, 0, 0).addScaledVector(w, cos(f) / a).addScaledVector(th, sin(f) / b).normalize();
        c.copy(col).lerp(col2 || col, s);
        this.vert(p, n, root, c, u, l0 + s * (1 - l0), kind, birth, phase, side, root);
      }
    }
    this.grid(rings, sides, start);
  }
  ball(cn, r, col, o) {
    const start = this.c, R = o.seg || 10, S = R + 2, n = V(), p = V();
    for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
      const a = i / R * PI, b = j / S * 2 * PI;
      n.set(sin(a) * cos(b), cos(a), sin(a) * sin(b)); p.copy(cn).addScaledVector(n, r);
      this.vert(p, n, o.root, col, o.u, o.limb, o.kind, o.birth, o.phase, o.side, o.root);
    }
    this.grid(R, S, start);
  }
  geo() {
    const g = new THREE.BufferGeometry(), f = (k, arr, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(arr, n));
    f('position', this.p, 3); f('normal', this.n, 3); f('aCell', this.cp, 3); f('aCol', this.col, 3);
    f('aA', this.a, 4); f('aB', this.b, 2); f('aRoot', this.root, 3); g.setIndex(this.idx);
    g.boundingSphere = new THREE.Sphere(V(0, 0, 0), 6);
    return g;
  }
}

export function buildGeometry(genes, hi = true) {
  const b = body(genes), c = colors(genes), B = new Builder();
  const L = b.len, seg = b.segs, R = hi ? 72 : 18, S = hi ? 40 : 10;
  const rad = (u) => {
    const s = pow(max(0, sin(PI * pow(u, b.taper))), 0.62);
    const bulge = seg > 2 ? 1 + 0.07 * cos(2 * PI * u * seg) : 1;
    return b.girth * s * bulge * (1 - u * 0.28);
  };
  const X = (u) => L * (0.5 - u);
  // --- body
  const start = B.c, col = new THREE.Color(), e = 0.004;
  for (let i = 0; i <= R; i++) {
    const u = i / R, r = rad(u), dr = (rad(min(1, u + e)) - rad(max(0, u - e))) / ((min(1, u + e) - max(0, u - e)) * L);
    for (let j = 0; j <= S; j++) {
      const f = j / S * 2 * PI, y = cos(f), z = sin(f);
      const n = i === 0 ? V(1, 0, 0) : i === R ? V(-1, 0, 0) : V(dr, y / b.flat, z).normalize();
      const cu = (1 - cos(PI * u)) / 2; // spread rings evenly on the cell
      const cx = cos(PI * u), cr = sin(PI * u);
      B.vert(V(X(u), y * r * b.flat, z * r), n, V(cx * 0.86, y * cr * 0.86, z * cr * 0.86), col.copy(c.head).lerp(c.tail, u), u, 0, 0, 0, 0, 0, V(0, 0, 0));
    }
  }
  B.grid(R, S, start);
  const side = (fn) => { fn(1); fn(-1); };
  const lr = hi ? 14 : 5, ls = hi ? 12 : 6;
  // --- fins
  for (let k = 0; k < b.finPairs; k++) {
    const q = b.finPairs === 1 ? 0.5 : k / (b.finPairs - 1), u = 0.24 + q * 0.54, r = rad(u);
    const ln = b.finLen * (0.62 + 0.38 * sin(PI * (0.15 + q * 0.75))) * (0.7 + b.girth * 0.7), w = b.finW * (b.finPairs > 5 ? 0.8 : 1.25);
    side((s) => {
      const root = V(X(u), -r * b.flat * 0.1, s * r * 0.82);
      B.limb({
        path: (t) => V(root.x - b.sweep * ln * t * t * 0.9, root.y - 0.1 * ln * t, root.z + s * ln * t),
        rw: (t) => w * pow(max(0, sin(PI * pow(min(1, t * 0.93 + 0.07), 0.8))), 0.55), rt: (t) => 0.035 * (1 - t * 0.75),
        up: V(0, 1, 0), rings: lr, sides: ls, col: c.tail, col2: c.limb, u, birth: 0.12 + q * 0.24, phase: q * 5.2, side: s, root,
      });
    });
  }
  // --- tail
  if (b.tail) {
    const root = V(X(0.95), 0, 0), T = b.tailSize;
    const blades = b.tail === 1 ? [-0.75, -0.38, 0, 0.38, 0.75] : b.tail === 2 ? [-0.5, 0.5] : [0];
    blades.forEach((a, i) => {
      const ln = b.tail === 3 ? T * 2.1 : T * (1 - abs(a) * 0.25);
      B.limb({
        path: (t) => V(root.x - cos(a) * ln * t, 0.02 * sin(t * 3), sin(a) * ln * t * (b.tail === 2 ? 0.7 + t * 0.5 : 1)),
        rw: (t) => b.tail === 3 ? 0.055 * (1 - t) + 0.012 : 0.14 * T * pow(sin(PI * min(1, t * 0.9 + 0.1)), 0.6) + 0.01,
        rt: (t) => (b.tail === 3 ? 0.05 : 0.03) * (1 - t * 0.8), up: V(0, 1, 0), rings: lr + 4, sides: ls,
        col: c.tail, col2: c.limb, u: 0.97, birth: 0.38 + abs(a) * 0.05, phase: 5.6, side: 0, root,
      });
    });
  }
  // --- spikes
  for (let k = 0; k < b.spikes; k++) {
    const u = 0.22 + k / max(1, b.spikes - 1) * 0.55, r = rad(u) * b.flat, root = V(X(u), r * 0.85, 0);
    B.limb({ path: (t) => V(root.x - 0.12 * t * t, root.y + 0.26 * t, 0), rw: (t) => 0.05 * (1 - t), rt: (t) => 0.04 * (1 - t), up: V(0, 0, 1), rings: 5, sides: 6, col: c.head, col2: c.limb, u, birth: 0.44 + k * 0.012, phase: 0, side: 0, root, l0: 0, kind: 3 });
  }
  // --- eyes
  const ink = new THREE.Color('#0b1120');
  for (let k = 0; k < b.eyes; k++) {
    const u = 0.115 + k * 0.05, r = rad(u), a = b.eyes === 1 ? 0.85 : 0.35 + k / max(1, b.eyes - 1) * 1.0;
    side((s) => {
      const d = V(0.35, cos(a), s * sin(a)).normalize(), root = V(X(u), cos(a) * r * b.flat * 0.86, s * sin(a) * r * 0.86);
      const st = b.stalk * (1 - k * 0.12), er = b.eyeSize * (1 - k * 0.1), tip = root.clone().addScaledVector(d, st + er * 0.35), birth = 0.52 + k * 0.035;
      if (st > 0.05) B.limb({ path: (t) => root.clone().addScaledVector(d, st * t).add(V(0, sin(t * PI) * 0.03, 0)), rw: () => er * 0.42, rt: () => er * 0.42, up: V(0, 0.1, 1), rings: 6, sides: 8, col: c.head, col2: c.head, u, birth, phase: 1 + k, side: s, root, kind: 3 });
      B.ball(tip, er, ink, { u, limb: st > 0.05 ? 1 : 0, kind: 1, birth: birth + 0.01, phase: 1 + k, side: s, root, seg: hi ? 18 : 7 });
    });
  }
  // --- jaws: curved claws in front
  for (let k = 0; k < b.jaws; k++) {
    side((s) => {
      const r = rad(0.07), root = V(X(0.07), -r * b.flat * (0.25 + k * 0.3), s * r * (0.65 - k * 0.12)), J = b.jawLen * (1 - k * 0.2);
      B.limb({
        path: (t) => V(root.x + sin(t * 1.9) * J * 0.78, root.y - J * 0.32 * t * t, root.z + s * (sin(t * PI) * J * 0.3 - t * t * J * 0.1)),
        rw: (t) => (0.085 + 0.025 * cos(t * 26)) * (1 - t * 0.82), rt: (t) => 0.07 * (1 - t * 0.8), up: V(0, 1, 0), rings: hi ? 26 : 7, sides: ls,
        col: c.head, col2: c.limb, u: 0.07, birth: 0.72 + k * 0.05, phase: 2 + k, side: s, root, kind: 4,
      });
    });
  }
  // --- feelers
  for (let k = 0; k < b.feelers; k++) {
    side((s) => {
      const r = rad(0.06), root = V(X(0.05), r * b.flat * (0.4 - k * 0.3), s * r * 0.5), F = b.feelLen * (1 - k * 0.22);
      B.limb({
        path: (t) => V(root.x + F * 0.8 * sin(t * 1.7), root.y + F * (0.35 - k * 0.2) * t * t, root.z + s * F * (0.25 + k * 0.16) * t),
        rw: (t) => 0.022 * (1 - t * 0.7), rt: (t) => 0.022 * (1 - t * 0.7), up: V(0, 1, 0), rings: hi ? 22 : 7, sides: 5,
        col: c.head, col2: c.limb, u: 0.05, birth: 0.86 + k * 0.03, phase: 3 + k * 2, side: s, root, kind: 5,
      });
    });
  }
  return { geo: B.geo(), body: b, colors: c };
}

// The water. Shared by the backdrop and by every body, so bodies really refract it.
export const WATER = /* glsl */`
uniform vec4 uStops[10]; uniform float uScroll, uVH, uTime, uFlash; uniform vec2 uRes;
vec3 water(vec2 uv){
  float y = uScroll + (1. - uv.y) * uVH;
  vec3 c = uStops[0].rgb;
  for(int i=0;i<9;i++) c = mix(c, uStops[i+1].rgb, smoothstep(uStops[i].a, uStops[i+1].a, y));
  float asp = uRes.x/uRes.y; vec2 p = vec2(uv.x*asp, uv.y - uScroll/uVH*.35);
  float t = uTime*.12;
  vec2 q = p*2.2; q += .55*sin(q.yx*1.7+vec2(t,-t*1.3)); q += .4*sin(q.yx*2.3+vec2(-t*1.1,t*.8));
  float ca = sin(q.x*1.6+t)+sin(q.y*1.9-t); ca = pow(1.-abs(ca)*.5,7.);
  float lum = dot(c, vec3(.3,.6,.1));
  c += ca*mix(c*1.1+vec3(0.,.006,.008),vec3(.085),smoothstep(.1,.5,lum));
  c += uFlash*vec3(1.,.55,.25);
  return c;
}`;

const VERT = /* glsl */`
attribute vec3 aCell, aCol, aRoot; attribute vec4 aA; attribute vec2 aB;
uniform float uT, uMorph, uGrow, uAmp, uFreq, uWob, uPulse;
varying vec3 vN, vV, vCol, vO; varying vec4 vA; varying vec2 vS; varying float vSide;
float back(float x){ x=clamp(x,0.,1.); float s=1.9; float k=x-1.; return k*k*((s+1.)*k+s)+1.; }
void main(){
  float u=aA.x, limb=aA.y, kind=aA.z;
  vec3 p, n = normal;
  if(kind<.5){
    vec3 cn = normalize(aCell+vec3(1e-5));
    float w = sin(cn.x*3.+uT*1.3)*sin(cn.y*2.7-uT*1.1)*.5+sin(cn.z*4.+uT*.9+cn.x*2.)*.35;
    p = mix(aCell*(1.+w*.075*uWob+uPulse*.12), position, uMorph);
    n = normalize(mix(cn + vec3(cos(cn.x*3.+uT*1.3),sin(cn.y*2.7-uT*1.1),cos(cn.z*4.+uT*.9))*.09*uWob, normal, uMorph));
  } else {
    float g = back((uGrow-aA.w)/.11);
    p = mix(aRoot, position, g);
    float beat = uT*uFreq*1.6 - aB.x;
    float l2 = limb*limb;
    if(kind>1.5&&kind<2.5){ p.y += sin(beat-limb*1.5)*.26*l2*g; p.x += cos(beat-limb*1.2)*.09*l2*g; n.x += .25*sin(beat-limb*2.)*limb; }
    else if(kind<3.5 || kind<1.5){ p.y += sin(uT*1.1+aB.x)*.025*l2; p.z += cos(uT*.9+aB.x*2.)*.03*l2; }
    else if(kind<4.5){ float c=(.5+.5*sin(uT*1.5+aB.x)); p.z -= aB.y*c*.13*limb; p.x += c*.03*limb; }
    else { p.y += sin(uT*1.4-limb*4.+aB.x)*.13*limb; p.z += cos(uT*1.1-limb*3.+aB.x)*.12*limb; }
    if(kind>.5&&kind<1.5){ p.y += sin(uT*1.1+aB.x)*.0*limb; }
  }
  float sw = sin(uT*uFreq - (-p.x)*2.4) * uAmp * (.35+max(0.,.5-p.x)) * uMorph;
  p.z += sw; n.x += cos(uT*uFreq+p.x*2.4)*uAmp*.6*uMorph;
  vO = p; vA = aA; vCol = aCol; vSide = aB.y;
  vec4 mv = modelViewMatrix*vec4(p,1.);
  vN = normalMatrix*normalize(n); vV = -mv.xyz;
  gl_Position = projectionMatrix*mv; vS = gl_Position.xy/gl_Position.w*.5+.5;
}`;

const FRAG = /* glsl */`
precision highp float;
${WATER}
uniform float uMorph, uPat, uPatF, uGlow, uSeg, uHi, uDeep, uAlpha, uT, uPulse; uniform mat4 modelMatrix; uniform vec3 uCamL;
varying vec3 vN, vV, vCol, vO; varying vec4 vA; varying vec2 vS; varying float vSide;
float ball(vec3 ro, vec3 rd, vec3 c, float r, out vec3 n){ vec3 o=ro-c; float b=dot(o,rd), d=b*b-dot(o,o)+r*r; if(d<0.) return 0.; float t=-b-sqrt(d); n=(o+rd*t)/r; return smoothstep(0.,.25*r*r,d); }
void main(){
  vec3 N=normalize(vN), V=normalize(vV); if(dot(N,V)<0.) N=-N;
  float nv=max(dot(N,V),0.), fr=pow(1.-nv,2.4), kind=vA.z;
  vec3 H=normalize(vec3(-.45,.85,.55)+V), H2=normalize(vec3(.75,.1,.6)+V);
  float big=uHi*(1.-uMorph), sp=mix(pow(max(dot(N,H),0.),150.)*1.05+smoothstep(.93,.985,dot(N,H))*.2, smoothstep(.988,.9945,dot(N,H))*.72+smoothstep(.95,1.,dot(N,H))*.1, big), sp2=mix(pow(max(dot(N,H2),0.),50.)*.2, smoothstep(.985,.992,dot(N,H2))*.16, big);
  vec3 col;
  if(kind>.5&&kind<1.5){ // eyes
    vec3 b=mix(vec3(.008,.012,.03),vCol+vec3(.03,.09,.17),fr*.8);
    col=b+smoothstep(.955,.985,dot(N,H))*.95+smoothstep(.97,.99,dot(N,normalize(vec3(.4,-.5,.8)+V)))*.35;
    gl_FragColor=vec4(col,uAlpha);
    #include <colorspace_fragment>
    return;
  }
  vec3 bg=water(vS+N.xy*vec2(uRes.y/uRes.x,1.)*(-.09)*(1.-nv*.35));
  float up=.5+.5*N.y;
  vec3 tint=vCol;
  float body=1.-step(.5,kind);
  float u=vA.x, limb=vA.y;
  // markings
  float m=0.;
  if(uPat>.5&&uPat<1.5) m=smoothstep(.15,.45,sin(u*uPatF*6.283));
  else if(uPat>1.5&&uPat<2.5) m=smoothstep(.35,.6,sin(vO.x*uPatF*3.2)*sin(vO.z*uPatF*3.2+1.)*2.*step(0.,vO.y));
  else if(uPat>2.5) m=smoothstep(.7,.9,1.-abs(vO.z)*3.);
  tint=mix(tint,tint*tint*.75+vec3(.02,0.,.04),m*.55*body*uMorph);
  // how much of the water shows through
  float thick=mix(mix(.34,.72,fr),mix(.66,.92,fr),uMorph);
  if(kind>1.5) thick=mix(.85,.46,limb)+fr*.28;
  vec3 deepC=tint*mix(.62,1.05,up);
  vec3 jelly=mix(bg*mix(vec3(1.),tint*1.25+.12,.55), deepC, thick);
  // light passing through the far side
  jelly+=tint*pow(max(0.,dot(N,normalize(vec3(.35,-.9,.2)))),2.)*.42;
  // gut: a bright line of beads along the middle
  float core=smoothstep(.72,1.,nv)*body*uMorph;
  float bead=.55+.45*cos(u*uSeg*6.283);
  jelly=mix(jelly, tint*1.15+vec3(.32,.25,.16), core*bead*.5*smoothstep(.04,.16,u)*smoothstep(.95,.7,u));
  // fin rays
  if(kind>1.5&&kind<2.5) jelly=mix(jelly,jelly*1.25+.05,.5+.5*sin(limb*40.));
  // things inside the cell
  if(uHi>.5&&body>.5&&uMorph<.98){
    vec3 rd=normalize(vO-uCamL), n; rd=normalize(mix(rd,-normalize(vO),.18)); float k=1.-uMorph, a;
    float t=uT*.35;
    for(int i=0;i<7;i++){ float f=float(i); vec3 c=vec3(sin(t*.8+f*2.4),cos(t*.7+f*1.7),sin(t*.6+f*3.1))*.47; float r=.055+.035*fract(f*.618);
      a=ball(vO,rd,c,r,n)*k; vec3 oc=mix(vec3(1.,.8,.35),vec3(1.,.36,.42),fract(f*.37)); jelly=mix(jelly,oc*(.75+.4*n.y)+.05,a*.72); }
    vec3 nc=vec3(sin(t)*.09-.06,cos(t*.8)*.07-.04,.08); a=ball(vO,rd,nc,.31+uPulse*.05,n)*k;
    vec3 L=normalize(vec3(-.4,.8,.5)); float nl=.5+.5*dot(n,L);
    vec3 nuc=mix(vec3(.62,.08,.2),vec3(1.,.42,.3),nl); nuc+=smoothstep(.95,.975,dot(n,normalize(L-rd)))*.35;
    // two strands turning inside
    float an=atan(n.z,n.x)+uT*.4; float st=smoothstep(.8,1.,sin(n.y*7.+an))+smoothstep(.8,1.,sin(n.y*7.+an+3.14));
    nuc=mix(nuc,vec3(1.,.83,.6),st*.55); jelly=mix(jelly,nuc,a*.86);
  }
  vec3 iri=.5+.5*cos(6.283*(vec3(0.,.33,.67)+nv*1.1+u*.3));
  jelly+=iri*fr*(kind>1.5?.07:.16);
  jelly=mix(jelly, mix(vec3(1.),tint+.35,.35), fr*mix(.42,.26,uMorph)*up*(kind>1.5?.35:1.));
  jelly+=tint*uGlow*uDeep*(.25+fr*.6);
  col=jelly+sp+sp2+uPulse*.12*tint;
  gl_FragColor=vec4(col,uAlpha);
  #include <colorspace_fragment>
}`;

export const shared = {
  uStops: { value: Array.from({ length: 10 }, (_, i) => new THREE.Vector4(1, 1, 1, i)) },
  uScroll: { value: 0 }, uVH: { value: 800 }, uTime: { value: 0 }, uFlash: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
};

export function makeCreature(genes, { hi = true, morph = 1, grow = 1.2 } = {}) {
  const { geo, body: b, colors: c } = buildGeometry(genes, hi);
  const u = {
    ...shared, uT: { value: Math.random() * 10 }, uMorph: { value: morph }, uGrow: { value: grow }, uAmp: { value: b.amp }, uFreq: { value: b.freq },
    uWob: { value: 1 }, uPulse: { value: 0 }, uPat: { value: b.pattern }, uPatF: { value: b.patFreq }, uGlow: { value: b.glow }, uSeg: { value: b.segs + 1 },
    uHi: { value: hi ? 1 : 0 }, uDeep: { value: 0 }, uAlpha: { value: 1 }, uCamL: { value: V(0, 0, 5) },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG.replace('uniform mat4 modelMatrix;', ''), uniforms: u, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  const span = b.len + (b.jaws ? b.jawLen * 0.8 : 0) + (b.tail ? b.tailSize * (b.tail === 3 ? 1.9 : 0.9) : 0);
  const inv = new THREE.Matrix4();
  mesh.onBeforeRender = (r, s, cam) => { if (hi) { inv.copy(mesh.matrixWorld).invert(); u.uCamL.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv); } };
  return { mesh, u, body: b, colors: c, genes, span, dispose() { geo.dispose(); mat.dispose(); } };
}
export const firstCell = () => makeCreature(FIRST, { morph: 0, grow: 0 });
