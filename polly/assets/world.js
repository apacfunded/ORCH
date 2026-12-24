/* Polly world: a low-poly jungle canyon and one parrot built from loose triangles.
   Every triangle of the bird can be moved on its own, so it can lie flat like a picture,
   burst apart, fold back into a model, flap, turn to gold and end as a constellation.
   setState() takes plain numbers, so scrolling just scrubs a timeline. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const C = h => new THREE.Color(h);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------------------------------------------------------------- surfaces + light */
/* One dressing for every material: carved-in texture (colour + bump), a sun-coloured rim,
   light bleeding through leaves, and haze that turns warm towards the sun. */
const L = { uSunC: { value: C('#ffd9a0') }, uSunV: { value: new THREE.Vector3(0, 0, -1) }, uRim: { value: 1 } };
const GLSL = `
  varying vec3 vT; uniform vec3 uSunC, uSunV; uniform float uRim; float tH = 0.;
  float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 bumpN(vec3 P, vec3 n, float h, float k){ vec3 sx = dFdx(P), sy = dFdy(P), a = cross(sy, n), b = cross(n, sx); float d = dot(sx, a); return normalize(abs(d) * n - k * sign(d) * (dFdx(h) * a + dFdy(h) * b)); }`;
const SURF = {
  /* rock: bent strata, moss blotches, grit */
  land: [`float a = n3(vT * .55), g = n3(vT * 5.5), st = sin((vT.y + a * 1.7 + n3(vT * 1.7) * .5) * 5.2) * .5 + .5; st = smoothstep(.15, .85, st);
    float hi = smoothstep(-1., 6., vT.y); tH = st * .55 * hi + g * .5 + a * .3;
    diffuseColor.rgb *= mix(.74, 1.16, a) * mix(1., mix(.80, 1.12, st), hi) * (.84 + g * .32);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.75, 1.25, .62) + vec3(.0, .012, .0), smoothstep(.52, .75, n3(vT * 1.25 + 9.)) * .75);
    diffuseColor.rgb *= mix(.45, 1., smoothstep(-4.6, -2.2, vT.y));`, .075, .55, .12],
  /* tree tops: clumps of little leaves, dark underneath */
  canopy: [`float a = n3(vT * 3.1), g = n3(vT * 21.), c = n3(vT * vec3(8.5, 6., 8.5) + 3.); c = c * .6 + n3(vT * vec3(15., 11., 15.)) * .4; tH = c * .9 + g * .5;
    diffuseColor.rgb *= mix(.66, 1.22, smoothstep(.32, .68, c)) * (.78 + g * .44) * mix(.9, 1.1, a) * mix(.42, 1.06, smoothstep(-.8, .55, vT.y));`, .05, .9, .5],
  /* blades and bark: fine fibres along the length */
  leaf: [`float f = n3(vT * vec3(3., 3., 46.)), v = abs(fract(vT.x * 5.5 + abs(vT.z) * 4.2) - .5) * 2., g = n3(vT * 18.); tH = f * .5 + smoothstep(.8, 1., v) * .5;
    diffuseColor.rgb *= (.78 + f * .34) * (.9 + g * .2) * mix(1., 1.22, smoothstep(.84, .98, v));`, .006, .3, .75],
  wood: [`float f = n3(vT * vec3(2.2, 17., 17.)), k = n3(vT * vec3(5., 9., 9.) + 4.), g = n3(vT * 30.); tH = f + g * .3;
    diffuseColor.rgb *= (.55 + f * .75) * (.88 + g * .24); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .22, .12), smoothstep(.62, .8, k) * .6);`, .035, .9, 0.],
  /* feathers: barbs that sweep back, soft bands, a lit fold on every edge */
  bird: [`vec3 q = vec3(vT.x * .565 + vT.y * .825, vT.x * .825 - vT.y * .565, vT.z); float b = n3(vec3(q.x * 9., q.y * 62., q.z * 62.)) * .65 + n3(vec3(q.x * 22., q.y * 130., q.z * 130.)) * .35, g = n3(vT * 26.), w = n3(vT * 4.5); tH = b * .9 + g * .35;
    float fd = 1. - uWire; diffuseColor.rgb *= mix(1., (.62 + b * .66) * (.90 + g * .2) * (.84 + w * .30), fd);
    vec3 fe = smoothstep(vec3(0.), fwidth(vB) * 2.6, vB); float fold = 1. - min(fe.x, min(fe.y, fe.z)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.22 + .035, fold * .6 * fd);`, .012, 1.9, .18]
};
function dress(m, kind, before) {
  const [code, bump, rim, thru] = SURF[kind];
  m.onBeforeCompile = s => {
    if (before) before(s);
    Object.assign(s.uniforms, L);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;' + (kind === 'bird' ? 'attribute vec3 rest;' : '')).replace('#include <begin_vertex>', `#include <begin_vertex>\nvT = ${kind === 'bird' ? 'rest' : 'position'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ ${code} }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = bumpN(-vViewPosition, normal, tH, ${bump.toFixed(3)} * smoothstep(46., 6., vViewPosition.z));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 V = normalize(vViewPosition); float fr = pow(1. - clamp(abs(dot(normal, V)), 0., 1.), 2.6), side = clamp(dot(normal, uSunV) * .75 + .55, 0., 1.);
          totalEmissiveRadiance += uSunC * (fr * side * ${rim.toFixed(2)} * .34 * uRim * (diffuseColor.rgb * 1.6 + .10));
          totalEmissiveRadiance += diffuseColor.rgb * uSunC * pow(clamp(dot(-V, uSunV), 0., 1.), 5.) * ${thru.toFixed(2)} * .95 * uRim; }`)
      .replace('#include <fog_fragment>', '#ifdef USE_FOG\n float fogFactor = smoothstep(fogNear, fogFar, vFogDepth); float toSun = pow(clamp(dot(normalize(-vViewPosition), uSunV), 0., 1.), 9.);\n gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uSunC, toSun * .40 * uRim), min(1., fogFactor * (1. + toSun * .35)));\n#endif');
  };
  m.customProgramCacheKey = () => 'polly-' + kind;
  return m;
}

/* ---------------------------------------------------------------- the bird */
/* local axes: +x forward, +y up, z sideways. Two poses: perched (P) and flying (F). */
function birdGeometry() {
  const R = rng(20), P = [], F = [], W = [], col = [];
  const v = (x, y, z) => [x, y, z];
  const shade = (hex, amt = 0.13) => { const c = C(hex); const hsl = {}; c.getHSL(hsl); return c.setHSL(hsl.h + (R() - .5) * .035, clamp(hsl.s + (R() - .5) * .1), clamp(hsl.l + (R() - .5) * amt)); };
  /* tri: three {p,f,w}. w = wing weight used by the flap */
  const tri = (a, b, c, hex, amt) => { const k = shade(hex, amt); for (const q of [a, b, c]) { P.push(...q.p); F.push(...(q.f || q.p)); W.push(q.w || 0); col.push(k.r, k.g, k.b); } };
  const quad = (a, b, c, d, h1, h2 = h1) => { if (R() < .5) { tri(a, b, c, h1); tri(a, c, d, h2); } else { tri(a, b, d, h1); tri(b, c, d, h2); } };

  /* body: rings along a spine */
  const pS = [[-.66, -.80, .10], [-.50, -.58, .27], [-.27, -.27, .41], [-.03, .08, .455], [.15, .42, .39], [.25, .68, .30], [.32, .88, .2]];
  const fS = [[-1.02, .02, .10], [-.76, .0, .26], [-.38, -.05, .38], [.04, -.05, .42], [.42, .02, .37], [.70, .10, .29], [.92, .17, .2]];
  const N = 9, rings = pS.map((s, i) => {
    const dir = (S) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const dp = dir(pS), df = dir(fS);
    return Array.from({ length: N }, (_, j) => {
      const a = (j + (i % 2) * .5) / N * Math.PI * 2, j1 = 1 + (R() - .5) * .13, r = s[2] * j1, u = Math.cos(a) * r, z = Math.sin(a) * r * .9;
      const f = fS[i], uf = Math.cos(a) * f[2] * j1;
      return { p: v(s[0] - dp[1] * u, s[1] + dp[0] * u, z), f: v(f[0] - df[1] * uf, f[1] + df[0] * uf, z) };
    });
  });
  const bodyCol = (i, j) => { const back = Math.cos((j + .5) / N * Math.PI * 2); return back > .2 ? ['#2f8f8a', '#2fa892', '#38c2a2', '#45d3ae', '#58dfba', '#6fe6c4'][i] : ['#1f8f80', '#27b38d', '#37cc96', '#4bdc9f', '#5fe3ae', '#7bebc2'][i]; };
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < N; j++) { const k = (j + 1) % N; quad(rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j], bodyCol(i, j)); }

  /* head + beak + eyes, rigid in both poses */
  const hp = [.36, .98], hf = [1.02, .24];
  const H = (x, y, z) => ({ p: v(hp[0] + x, hp[1] + y, z), f: v(hf[0] + x, hf[1] + y, z) });
  const ico = new THREE.IcosahedronGeometry(1, 1), ip = ico.attributes.position;
  const key = (x, y, z) => { const q = rng(Math.round((x * 91 + y * 57 + z * 133) * 100)); return 1 + (q() - .5) * .1; };
  for (let i = 0; i < ip.count; i += 3) {
    const t = [0, 1, 2].map(k => { const x = ip.getX(i + k), y = ip.getY(i + k), z = ip.getZ(i + k), j = key(x, y, z); return [x * .385 * j, y * .36 * j, z * .315 * j]; });
    const cx = (t[0][0] + t[1][0] + t[2][0]) / 3, cy = (t[0][1] + t[1][1] + t[2][1]) / 3, cz = (t[0][2] + t[1][2] + t[2][2]) / 3;
    const face = cx > .02 && cy < .19 && cy > -.24 && Math.abs(cz) > .06;
    tri(H(...t[0]), H(...t[1]), H(...t[2]), face ? '#e4f4ee' : cy > .12 ? '#5fe6bd' : '#48d0a6', face ? .07 : .13);
  }
  const loft = (st, hexes) => { const rs = st.map(([x, y, r, w]) => [H(x, y + r, 0), H(x + r * .2, y, w), H(x, y - r, 0), H(x + r * .2, y, -w)]); for (let i = 0; i < rs.length - 1; i++) for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; quad(rs[i][j], rs[i][k], rs[i + 1][k], rs[i + 1][j], hexes[i % hexes.length]); } };
  loft([[.27, .03, .19, .16], [.43, .05, .15, .125], [.56, -.04, .105, .085], [.60, -.17, .06, .05], [.555, -.30, .008, .008]], ['#aebfc2', '#8fa3a8', '#6f858c', '#566a72']);
  loft([[.27, -.14, .08, .11], [.41, -.17, .06, .075], [.47, -.21, .01, .01]], ['#4b5d66', '#3c4c55']);
  for (const s of [1, -1]) { const c = H(.165, .065, .335 * s), o = Array.from({ length: 6 }, (_, k) => { const a = k / 6 * 6.283; return H(.165 + Math.cos(a) * .07, .065 + Math.sin(a) * .075, .295 * s); }); for (let k = 0; k < 6; k++) tri(c, o[k], o[(k + 1) % 6], '#0f2a30', .05);
    const g = [H(.175, .10, .349 * s), H(.205, .10, .346 * s), H(.19, .075, .349 * s)]; tri(...g, '#ffffff', 0); }

  /* wings: span x chord grid. Folded along the back when perched, spread when flying */
  const SP = 6, CH = 3;
  for (const s of [1, -1]) {
    const pt = (i, c) => {
      const a = i / SP, k = c / CH, j = (R() - .5) * .035;
      const ch = mix(.86, .46, a) * (1 - .1 * Math.sin(a * 9)), lead = .34 + Math.sin(a * 2.2) * .16 - a * a * .55;
      const f = v(lead - k * ch + j, .10 + Math.sin(k * 3.14) * .05, s * (.24 + a * 1.62 + j));
      const d = [-.565, -.825], n = [-.825, .565], L = a * 1.5, wd = Math.sin(clamp(a * .9 + .14) * 3.05) * .50;
      const off = (k - .42) * wd, bulge = Math.sin(clamp(1 - a * .92) * 1.75) * .15;
      const p = v(.17 + d[0] * L + n[0] * off, .50 + d[1] * L + n[1] * off, s * (.27 + bulge - Math.abs(k - .45) * .13 + j * .4));
      return { p, f, w: a * s || 0 };
    };
    const g = Array.from({ length: SP + 1 }, (_, i) => Array.from({ length: CH + 1 }, (_, c) => pt(i, c)));
    const wc = (i, c) => [['#4fd9b4', '#2fbf9d', '#1f9f8c'], ['#7df0b4', '#2bb497', '#1a8a83'], ['#3cc4a8', '#22a096', '#1c7a82'], ['#2ba6a8', '#1f8794', '#1b667c'], ['#2391a6', '#1c7089', '#1a5474'], ['#1f7d9c', '#1a5f80', '#17466a']][i][c];
    for (let i = 0; i < SP; i++) {
      for (let c = 0; c < CH; c++) quad(g[i][c], g[i + 1][c], g[i + 1][c + 1], g[i][c + 1], wc(i, c));
      /* trailing feathers */
      const A = g[i][CH], B = g[i + 1][CH], len = .26 + i * .05;
      const tip = { p: v((A.p[0] + B.p[0]) / 2 - .07 - i * .012, (A.p[1] + B.p[1]) / 2 - .075, (A.p[2] + B.p[2]) / 2), f: v((A.f[0] + B.f[0]) / 2 - len, .09, (A.f[2] + B.f[2]) / 2 + s * .07 * i / SP), w: (A.w + B.w) / 2 };
      tri(A, B, tip, ['#2c9a8d', '#2a8a8c', '#287b88', '#266a80', '#235a76', '#204c69'][i]);
    }
    const t0 = g[SP], tp = { p: v(t0[1].p[0] - .10, t0[1].p[1] - .16, t0[1].p[2]), f: v(t0[1].f[0] - .30, .1, t0[1].f[2] + s * .34), w: s * 1.12 };
    for (let c = 0; c < CH; c++) tri(t0[c], t0[c + 1], tp, '#21506f');
  }

  /* tail blades */
  for (let k = 0; k < 5; k++) {
    const a = (k - 2), L = 1.02 - Math.abs(a) * .13, w = .085;
    const at = (t, side, up) => ({ p: v(-.55 - t * L * .58 + side * .03, -.62 - t * L * .80 + up, a * .062 + side * w * (t < .2 ? .7 : 1) * .9 + a * t * .035), f: v(-.92 - t * L, .02 + up - t * .04, a * .06 + side * w + a * t * .16) });
    const r = [at(0, 0, .03), at(.62, 1, 0), at(.62, 0, .035), at(.62, -1, 0), at(1, 0, 0), at(0, 1, 0), at(0, -1, 0)];
    const h = ['#2b7f93', '#36b59a', '#55dba8', '#36b59a', '#2b7f93'][k];
    tri(r[5], r[1], r[2], h); tri(r[5], r[2], r[0], h); tri(r[0], r[2], r[3], h); tri(r[0], r[3], r[6], h); tri(r[1], r[4], r[2], '#2a93a0'); tri(r[2], r[4], r[3], '#2a7f98');
  }

  /* feet: tuck away in flight */
  for (const s of [1, -1]) {
    const f0 = v(-.35, -.18, s * .1), q = (x, y, z) => ({ p: v(x, y, z), f: f0 });
    const ax = -.06, ay = -.60, z = s * .17;
    const top = [q(ax - .05, ay + .28, z - .05), q(ax + .06, ay + .28, z), q(ax - .05, ay + .28, z + .05)], bot = [q(ax - .035, ay, z - .035), q(ax + .045, ay, z), q(ax - .035, ay, z + .035)];
    for (let j = 0; j < 3; j++) quad(top[j], top[(j + 1) % 3], bot[(j + 1) % 3], bot[j], '#8fb0ad');
    for (const [dx, dz] of [[.24, .07], [.24, -.07], [-.17, 0]]) tri(q(ax, ay + .05, z - .035), q(ax, ay + .05, z + .035), q(ax + dx, ay - .06, z + dz), '#a9c6c2');
  }
  return { P: new Float32Array(P), F: new Float32Array(F), W: new Float32Array(W), col: new Float32Array(col) };
}

export class Bird {
  constructor(env) {
    const d = this.d = birdGeometry(), n = d.W.length, tris = this.tris = n / 3;
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(d.col, 3)); g.setAttribute('rest', new THREE.BufferAttribute(d.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).fill(.577), 3));
    const b = new Float32Array(n * 3); for (let i = 0; i < n; i++) b[i * 3 + i % 3] = 1;
    g.setAttribute('bary', new THREE.BufferAttribute(b, 3));
    const R = rng(77); this.rnd = Array.from({ length: tris }, () => { const a = R() * 6.283, y = R() * 2 - 1, r = Math.sqrt(1 - y * y); return { d: [Math.cos(a) * r, y, Math.sin(a) * r], s: .5 + R(), k: R(), ax: new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(), t: R() }; });
    this.u = { uWire: { value: 0 }, uGold: { value: 0 }, uGlow: { value: 0 }, uLine: { value: 1 } };
    const m = this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: .62, metalness: .02, envMap: env, envMapIntensity: .55 });
    dress(m, 'bird', s => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 bary; varying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = bary;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; uniform float uWire,uGold,uGlow,uLine;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 fw = fwidth(vB); vec3 e3 = smoothstep(vec3(0.), fw * (1. + uLine), vB); float edge = 1. - min(e3.x, min(e3.y, e3.z));
          float open = step(vB.x * .37 + vB.y * .61 + vB.z * .02 + .01, uWire * 1.05);
          if (uWire > .01 && open > .5 && edge < .35) discard;
          float lum = dot(diffuseColor.rgb, vec3(.3, .6, .1));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.95, .42, .05), vec3(1., .83, .34), smoothstep(.1, .75, lum)), uGold);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += mix(vec3(.25, 1., .78), vec3(1., .9, .6), uGold) * (edge * uWire * open * 1.3 + uGlow * edge);');
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false;
    this.q = new THREE.Quaternion(); this.v = new THREE.Vector3();
  }
  /* pose 0 perched..1 flying, flat 0..1 picture, burst 0..1 */
  update({ pose = 0, flat = 0, burst = 0, flap = 0, amp = 1, t = 0 }) {
    const { P, F, W } = this.d, o = this.pos, n = W.length;
    const c1 = Math.sin(flap), c2 = Math.sin(flap - .9);
    for (let i = 0; i < n; i++) {
      const j = i * 3, w = Math.abs(W[i]);
      let fx = F[j], fy = F[j + 1], fz = F[j + 2];
      if (w > 0) { const s = Math.sign(W[i]); const a1 = (.18 + c1 * .62 * amp), a2 = (c2 * .62 * amp - .1), z0 = Math.abs(fz) - .24, in1 = Math.min(z0, .72), out = Math.max(0, z0 - .72);
        fy += Math.sin(a1) * in1 + Math.sin(a1 + a2) * out; fz = s * (.24 + Math.cos(a1) * in1 + Math.cos(a1 + a2) * out); fx -= Math.max(0, -c1) * out * .25 * amp; }
      o[j] = mix(P[j], fx, pose); o[j + 1] = mix(P[j + 1], fy, pose); o[j + 2] = mix(P[j + 2], fz, pose) * (1 - flat * .985);
    }
    if (burst > .001) for (let k = 0; k < this.tris; k++) {
      const r = this.rnd[k], j = k * 9, e = clamp(burst * 1.5 - r.k * .5), E = e * e * (3 - 2 * e);
      const cx = (o[j] + o[j + 3] + o[j + 6]) / 3, cy = (o[j + 1] + o[j + 4] + o[j + 7]) / 3, cz = (o[j + 2] + o[j + 5] + o[j + 8]) / 3;
      this.q.setFromAxisAngle(r.ax, E * 6 * r.s + E * t * .5); const D = E * 2.3 * r.s, sc = 1 + E * .5;
      for (let m = 0; m < 9; m += 3) { this.v.set(o[j + m] - cx, o[j + m + 1] - cy, o[j + m + 2] - cz).applyQuaternion(this.q).multiplyScalar(sc);
        o[j + m] = cx + this.v.x + r.d[0] * D + cx * E * .5; o[j + m + 1] = cy + this.v.y + r.d[1] * D; o[j + m + 2] = cz + this.v.z + r.d[2] * D; }
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

/* ---------------------------------------------------------------- the jungle */
const nz = (x, z) => Math.sin(x * .31 + z * .17) * .5 + Math.sin(x * .11 - z * .23 + 1.7) * .5 + Math.sin(z * .41 + x * .53) * .25;
const bend = z => Math.sin(z * .035) * 5 * ss(-6, -50, z);
const half = z => 6.4 + Math.sin(z * .09) * 1.6;
function height(x, z) { const d = Math.abs(x - bend(z)) - half(z), k = clamp(d / 15); return -4.6 + (d > 0 ? Math.pow(k, .72) * 15 + nz(x, z) * 2.2 * clamp(d / 4) : d * .25); }
function terrain() {
  const R = rng(5), P = [], K = [], st = 3.1, X = 18, Z = 92;
  const pt = (i, j) => { const q = rng(i * 7919 + j * 104729); const x = i * st + (q() - .5) * 1.7, z = 14 - j * st + (q() - .5) * 1.7; return [x + bend(z), height(x + bend(z), z), z]; };
  const pal = [[-4, C('#0c4a3e')], [-1, C('#12705a')], [3, C('#1f8f68')], [7, C('#2f7f78')], [12, C('#4d8f95')]];
  const colAt = y => { for (let i = 0; i < pal.length - 1; i++) if (y < pal[i + 1][0]) return pal[i][1].clone().lerp(pal[i + 1][1], clamp((y - pal[i][0]) / (pal[i + 1][0] - pal[i][0]))); return pal[4][1].clone(); };
  const tri = (a, b, c) => { const k = colAt((a[1] + b[1] + c[1]) / 3).multiplyScalar(.82 + R() * .4); for (const q of [a, b, c]) { P.push(...q); K.push(k.r, k.g, k.b); } };
  for (let i = -X; i < X; i++) for (let j = 0; j < Z; j++) { const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1); if ((i + j) & 1) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, dress(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .92 }), 'land'));
}
function leafGeo(L, W, fold, n = 5) {
  const P = [], K = [], R = rng(Math.round(L * 100 + W * 10)); const tri = (a, b, c, h) => { const k = C(h).multiplyScalar(.8 + R() * .45); for (const q of [a, b, c]) { P.push(...q); K.push(k.r, k.g, k.b); } };
  const mid = t => [t * L, Math.sin(t * 2.4) * L * .16, 0], w = t => Math.sin(Math.pow(t, .75) * Math.PI) * W;
  for (const s of [1, -1]) for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, m0 = mid(a), m1 = mid(b), e0 = [m0[0] + .04 * L, m0[1] - w(a) * fold, s * w(a)], e1 = [m1[0] + .04 * L, m1[1] - w(b) * fold, s * w(b)], h = s > 0 ? '#1c8a68' : '#14705c'; tri(m0, e0, m1, h); if (w(b) > .001) tri(e0, e1, m1, h); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.computeVertexNormals(); return g;
}
function merge(list) { const P = [], K = []; for (const [g, m] of list) { const q = g.clone().applyMatrix4(m), k = q.index ? q.toNonIndexed() : q; P.push(...k.attributes.position.array); K.push(...k.attributes.color.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.computeVertexNormals(); return g; }
const M4 = (p, r = [0, 0, 0], s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(s, s, s));
function tint(g, hex, j = .35) { const n = g.index ? g.toNonIndexed() : g, c = new Float32Array(n.attributes.position.count * 3), R = rng(9); for (let i = 0; i < c.length; i += 9) { const k = C(hex).multiplyScalar(1 - j / 2 + R() * j); for (let q = 0; q < 9; q += 3) { c[i + q] = k.r; c[i + q + 1] = k.g; c[i + q + 2] = k.b; } } n.setAttribute('color', new THREE.BufferAttribute(c, 3)); return n; }

/* time of day. Each entry: sky top, middle, horizon, sun colour, sun height, light colour + strength, ambient */
const SKY = [
  ['#02363c', '#0f8a80', '#ff8f4d', '#ffdf9a', .13, '#ffc48a', 2.5, .75],   // 0 dawn
  ['#02474f', '#12a08f', '#ffc36b', '#fff0c4', .22, '#ffe2b0', 2.6, .95],   // 1 morning
  ['#035765', '#16ab9c', '#b9f0a0', '#fffbe0', .42, '#fff3d6', 2.7, 1.05],  // 2 day
  ['#0d5872', '#e8934a', '#ffd75a', '#fff0b0', .2, '#ffc06a', 2.9, .8], // 3 golden hour
  ['#3b0f4a', '#d8324c', '#ff9a2e', '#ffe08a', .07, '#ff9a55', 3.0, .6],    // 4 sunset
  ['#02050d', '#071a2c', '#12455a', '#d8f5ff', .62, '#7fc8e8', .9, .35],    // 5 night
].map(a => ({ t: C(a[0]), m: C(a[1]), h: C(a[2]), s: C(a[3]), y: a[4], l: C(a[5]), i: a[6], a: a[7] }));

function waterDress(m, T) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, L, { uT: T });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT;\n' + GLSL + `
      float bendZ(float z){ float k = clamp((z + 6.) / -44., 0., 1.); return sin(z * .035) * 5. * k * k * (3. - 2. * k); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rp = n3(vec3(vT.x * 1.1, vT.z * 2.6 + uT * .5, uT * .35)), rq = n3(vec3(vT.x * 3.4 + 7., vT.z * 7.5 - uT * .9, uT * .6)); tH = rp * .7 + rq * .4;
        float bank = abs(vT.x - bendZ(vT.z)) - (6.4 + sin(vT.z * .09) * 1.6);
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(.34, .62, .72), diffuseColor.rgb * 1.12, smoothstep(-5.5, .2, bank) * .7 + rp * .22);
        float foam = smoothstep(.50, .66, rq * .55 + rp * .35 + smoothstep(-1.5, .5, bank) * .32); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .95, .88), foam * smoothstep(-1.3, .1, bank) * .55);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = bumpN(-vViewPosition, normal, tH, .075 * smoothstep(60., 5., vViewPosition.z));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 V = normalize(vViewPosition); vec3 rf = reflect(-V, normal); float gl = pow(clamp(dot(rf, normalize(uSunV + vec3(0., .02, 0.))), 0., 1.), 38.), ln = pow(clamp(1. - abs(-V.x / -V.z * -1. - uSunV.x / -uSunV.z) * 3.2, 0., 1.), 2.);
          totalEmissiveRadiance += uSunC * uRim * (gl * .22 + ln * smoothstep(.54, .76, rq * .6 + rp * .4) * .9); }`)
      .replace('#include <fog_fragment>', '#ifdef USE_FOG\n float fogFactor = smoothstep(fogNear, fogFar, vFogDepth); float toSun = pow(clamp(dot(normalize(-vViewPosition), uSunV), 0., 1.), 9.);\n gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uSunC, toSun * .40 * uRim), fogFactor);\n#endif');
  };
}

export function createWorld(canvas, opts = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { return null; }
  const small = innerWidth < 760;
  renderer.setPixelRatio(opts.dpr || Math.min(devicePixelRatio, small ? 1.35 : 1.6));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0, 16, 92);
  const cam = new THREE.PerspectiveCamera(40, 1, .1, 400); scene.add(cam);
  const sun = new THREE.DirectionalLight(0xffffff, 2); const amb = new THREE.HemisphereLight(0xbff5e6, 0x0b2a2a, 1);
  const front = new THREE.DirectionalLight(0xe8fff6, 1.5); front.position.set(-3, 4, 7); cam.add(front); cam.add(front.target); front.target.position.set(0, 0, -6);
  scene.add(sun, sun.target, amb);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 1024 : 2048); sun.shadow.bias = -.0012; sun.shadow.normalBias = .09; sun.shadow.radius = 3;
  { const c = sun.shadow.camera; c.left = -30; c.right = 30; c.top = 30; c.bottom = -26; c.near = 1; c.far = 110; }

  /* sky dome: gradient, a faceted sun, stars */
  const su = { t: { value: C(0) }, m: { value: C(0) }, h: { value: C(0) }, s: { value: C(0) }, y: { value: .1 }, x: { value: .0 }, night: { value: 0 }, asp: { value: 1 }, pitch: { value: 0 }, time: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: su, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    vertexShader: 'varying vec2 u; void main(){ u = position.xy; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `varying vec2 u; uniform vec3 t,m,h,s; uniform float y,x,night,asp,pitch,time;
      float H(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      /* triangle tiling, so the sky itself is made of facets */
      vec3 tri(vec2 p){ p.x -= p.y * .577; p.y *= 1.1547; vec2 i = floor(p), f = fract(p); return vec3(i, step(1., f.x + f.y)); }
      void main(){
        vec2 p = vec2(u.x * asp, u.y); vec3 c0 = tri(p * 3.2), c1 = tri(p * 7. + 4.);
        float f = H(c0.xy + c0.z * 7.3) - .5, g = H(c1.xy + c1.z * 3.1) - .5;
        float v = u.y * .5 + .5 - .42 + pitch + f * .055 + g * .02;
        vec3 c = mix(h, m, smoothstep(-.02, .30, v)); c = mix(c, t, smoothstep(.22, .78, v));
        vec2 q = p - vec2(x * asp, (y - pitch + .42) * 2. - 1.); float a = atan(q.y, q.x), n = 9., sl = 6.28318 / n;
        float r = length(q) * cos(mod(a + .2, sl) - sl * .5), R = mix(.34, .13, night);
        float fac = H(vec2(floor((a + .2) / sl), step(R * .55, r))) - .5;
        c += s * exp(-length(q) * mix(1.9, 3.2, night)) * mix(.26, .14, night);
        c = mix(c, s * (1. + fac * .14), smoothstep(.004, -.004, r - R));
        vec2 sp = p * 26.; vec2 si = floor(sp); float sh = H(si); vec2 so = vec2(H(si + 3.), H(si + 9.)) * .7 + .15; vec2 sd = abs(fract(sp) - so);
        float st = step(.80, sh) * smoothstep(.075 * sh, .0, sd.x + sd.y) * (.6 + .4 * sin(time * 1.4 + sh * 90.));
        c += vec3(.8, 1., .95) * st * night * smoothstep(.02, .3, v);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }` }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  const land = terrain(); scene.add(land);
  /* water */
  const wg = new THREE.PlaneGeometry(44, 300, 16, 84).toNonIndexed(); wg.rotateX(-Math.PI / 2); wg.translate(0, -4.35, -130);
  const wp = wg.attributes.position, wb = wp.array.slice();
  const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x1fa79a, flatShading: true, roughness: .34, metalness: .1, envMap: env, envMapIntensity: .28 })); scene.add(water);
  const WT = { value: 0 }; waterDress(water.material, WT);

  /* canopy + palms */
  const lm = dress(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: .62 }), 'leaf'), wm = dress(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .9 }), 'wood');
  const R = rng(31), blob = new THREE.IcosahedronGeometry(1, 1), bp = blob.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), q = rng(Math.round((x * 37 + y * 71 + z * 113) * 100))(); const k = .78 + q * .42; bp.setXYZ(i, x * k, y * k * .78, z * k); }
  const canopyG = tint(blob, '#ffffff', .5), cn = small ? 190 : 300;
  const canopy = new THREE.InstancedMesh(canopyG, dress(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .86 }), 'canopy'), cn);
  const leafs = ['#17805f', '#1f9a6c', '#2fb47a', '#0f6a55', '#58b86a', '#1d8f83', '#e0604a', '#f0a63c'];
  for (let i = 0; i < cn; i++) { const z = 4 - R() * 225, s = R() < .5 ? -1 : 1, x = bend(z) + s * (half(z) + 1.6 + Math.pow(R(), 1.3) * 17), sc = Math.min(1 + R() * 2, z > -12 ? 1.5 : 3); canopy.setMatrixAt(i, M4([x, height(x, z) + sc * .35, z], [0, R() * 6, 0], sc)); canopy.setColorAt(i, C(leafs[R() < .09 ? 6 + Math.floor(R() * 2) : Math.floor(R() * 6)])); }
  scene.add(canopy);
  const lf = leafGeo(2.1, .3, .7, 4), trunk = tint(new THREE.CylinderGeometry(.09, .17, 4.2, 5, 3), '#54433a');
  const palmG = merge([[trunk, M4([0, 2.1, 0])], ...Array.from({ length: 8 }, (_, i) => [lf, M4([0, 4.15, 0], [0, i * .785 + (i % 2) * .2, 0]).multiply(M4([0, 0, 0], [0, 0, -.12 - (i % 3) * .2]))])]);
  const pn = small ? 40 : 64, palms = new THREE.InstancedMesh(palmG, lm, pn);
  for (let i = 0; i < pn; i++) { const z = -14 - R() * 200, s = R() < .5 ? -1 : 1, x = bend(z) + s * (half(z) - .3 + R() * 6); palms.setMatrixAt(i, M4([x, height(x, z) - .2, z], [(R() - .5) * .25, R() * 6, s * .16], .85 + R() * .65)); }
  scene.add(palms);

  /* foreground leaves that frame the opening shot */
  const near = new THREE.Group(); scene.add(near);
  const bigA = leafGeo(3.6, .82, .35, 6), bigB = leafGeo(3.0, .48, .5, 6);
  [[-4.6, -2.35, -4.2, .75, .3, bigA], [-3.4, -2.7, -4.5, 1.25, -.4, bigB], [-5.3, -1.2, -5.2, .35, .1, bigB], [4.9, -2.5, -4.0, 2.35, .3, bigA], [3.5, -2.85, -4.4, 1.85, -.3, bigB], [5.6, -.9, -5, 2.75, .2, bigB], [5.3, 2.75, -4.8, 3.75, .4, bigA], [-5.5, 2.9, -5, -.6, .4, bigA]]
    .forEach(([x, y, z, rz, rx, g]) => { const m = new THREE.Mesh(g, lm); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.userData = { rz, x, y }; near.add(m); });

  /* the bird, its branch and its picture frame live in camera space */
  const rig = new THREE.Group(); cam.add(rig);
  const bird = new Bird(env); const birdG = new THREE.Group(); birdG.add(bird.mesh); rig.add(birdG);
  const br = []; for (let i = 0; i < 5; i++) { const g = tint(new THREE.CylinderGeometry(.115 - i * .012, .125 - i * .01, 1.25, 6, 2), '#8a5f49', .5); br.push([g, M4([-1.35 + i * 1.08, -.80 + Math.sin(i * 1.1) * .09, 0], [0, 0, Math.PI / 2 + Math.cos(i * 1.7) * .13])]); }
  const sl = leafGeo(.85, .2, .5, 4);[[-1.7, -.75, .6, 2.7], [-1.2, -.72, -.3, 2.1], [1.4, -.68, .4, .7], [2.3, -.66, -.5, .25], [2.0, -.8, .5, -.5], [-1.5, -.84, .2, -2.7]].forEach(([x, y, ry, rz]) => br.push([sl, M4([x, y, 0], [0, ry, rz])]));
  const branch = new THREE.Group(); branch.add(new THREE.Mesh(merge(br.slice(0, 5)), wm), new THREE.Mesh(merge(br.slice(5)), lm)); rig.add(branch);
  const card = new THREE.Group(); rig.add(card);
  const q = (w, h, c, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, fog: false, toneMapped: false })); m.position.z = z; card.add(m); return m; };
  q(3.02, 3.5, 0xfff3dc, -.12).position.y = -.18; q(2.74, 2.74, 0x0d3a3a, -.10);

  /* far flock */
  const FN = 22, fg = new THREE.BufferGeometry(), fp = new Float32Array(FN * 18); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const flock = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0x0a2f33, side: THREE.DoubleSide, fog: false })); flock.frustumCulled = false; cam.add(flock);
  const fr = Array.from({ length: FN }, () => [R(), R(), R(), R()]);

  /* fireflies */
  const DN = small ? 90 : 170, dp = new Float32Array(DN * 3); for (let i = 0; i < DN; i++) { dp[i * 3] = (R() - .5) * 26; dp[i * 3 + 1] = R() * 9 - 4; dp[i * 3 + 2] = -7 - R() * 38; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffe6a8, size: .07, transparent: true, opacity: .8, depthWrite: false })); scene.add(dust);

  land.receiveShadow = water.receiveShadow = canopy.receiveShadow = palms.receiveShadow = true; land.castShadow = canopy.castShadow = palms.castShadow = true;
  branch.children.forEach(m => { m.castShadow = m.receiveShadow = true; }); bird.mesh.castShadow = true; land.frustumCulled = canopy.frustumCulled = palms.frustumCulled = false;

  /* last pass over everything: sun shafts, a soft bloom round the sun, vignette and paper grain */
  const pu = { sp: { value: new THREE.Vector2() }, c: su.s, asp: su.asp, time: su.time, k: { value: 1 }, res: { value: new THREE.Vector2(1, 1) } };
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: pu, transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 u; void main(){ u = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 u; uniform vec2 sp, res; uniform vec3 c; uniform float asp, time, k;
      float H(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float N(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(H(vec2(i, 1.)), H(vec2(i + 1., 1.)), f); }
      void main(){
        vec2 q = (u - sp) * vec2(asp, 1.); float r = length(q), a = atan(q.x, -q.y);
        float ray = N(a * 7. + time * .06) * .6 + N(a * 17. - time * .09 + 40.) * .4; ray = smoothstep(.42, .95, ray) * smoothstep(3., .25, r) * smoothstep(.16, .5, r);
        vec3 add = c * (ray * .17 + exp(-r * 3.2) * .17) * k;
        float v = smoothstep(.75, 1.9, length(u * vec2(.98, 1.05))) * .46;
        vec2 g = floor(gl_FragCoord.xy / 1.5); float gr = (H(g) - .5) * .045 + (H(floor(g / 3.) + 9.) - .5) * .018;
        gl_FragColor = vec4(max(add + max(gr, 0.), 0.), clamp(v + max(-gr, 0.) , 0., 1.));
      }` }));
  post.frustumCulled = false; post.renderOrder = 50; scene.add(post);

  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', e => { ptr.x = e.clientX / innerWidth * 2 - 1; ptr.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  const S = { sky: 0, z: 0, camY: .4, pitch: 0, bx: 1.5, by: -.1, bs: 1, ry: 3.6, rz: 0, rx: 0, pose: 0, flat: 0, burst: 0, wire: 0, gold: 0, gloss: 0, glow: 0, branch: 1, card: 0, amp: 1, flock: 1, leaves: 1, wander: 1, sunx: .1, dist: 7 };
  let flap = 0, cw = 0, chh = 0;
  const tmp = C(0), lerpC = (a, b, k, o) => o.copy(a).lerp(b, k);
  function frame(dt, t) {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (w !== cw || h !== chh) { cw = w; chh = h; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); su.asp.value = w / h; }
    const calm = RM ? 0 : 1; ptr.sx += (ptr.x * calm - ptr.sx) * Math.min(1, dt * 4); ptr.sy += (ptr.y * calm - ptr.sy) * Math.min(1, dt * 4);
    const i = Math.min(SKY.length - 2, Math.floor(S.sky)), k = S.sky - i, A = SKY[i], B = SKY[i + 1];
    lerpC(A.t, B.t, k, su.t.value); lerpC(A.m, B.m, k, su.m.value); lerpC(A.h, B.h, k, su.h.value); lerpC(A.s, B.s, k, su.s.value);
    su.y.value = mix(A.y, B.y, k); su.x.value = S.sunx; su.night.value = ss(4.3, 5, S.sky); su.pitch.value = S.pitch * .9; su.time.value = t;
    scene.fog.color.copy(su.h.value).lerp(su.m.value, .55); lerpC(A.l, B.l, k, sun.color); sun.intensity = mix(A.i, B.i, k) * 1.7; amb.intensity = mix(A.a, B.a, k) * 1.5; front.intensity = mix(.36, .5, su.night.value);
    cam.position.set(bend(S.z - 6) * .75 + ptr.sx * .25, S.camY - ptr.sy * .12, S.z); cam.rotation.set(S.pitch - ptr.sy * .012, (bend(S.z - 6) - bend(S.z - 18)) * .035 - ptr.sx * .02, 0);
    sun.position.set(cam.position.x + 14 * (S.sunx * 2 + .3), 15 + su.y.value * 34, S.z - 30); sun.target.position.set(cam.position.x, 0, S.z - 13);
    { const ty = Math.tan(cam.fov * Math.PI / 360), ny = (su.y.value - su.pitch.value + .42) * 2 - 1, nt = su.night.value; pu.sp.value.set(S.sunx, ny); L.uSunV.value.set(S.sunx * ty * cam.aspect, ny * ty, -1).normalize(); L.uSunC.value.copy(sun.color).lerp(su.s.value, .4); L.uRim.value = mix(1, .42, nt); pu.k.value = mix(1, .45, nt);
      amb.color.setRGB(1, 1, 1).lerp(su.m.value, .34); amb.groundColor.copy(su.h.value).multiplyScalar(.20); WT.value = t; }
    /* bird */
    flap += dt * (RM ? 1.5 : mix(4.2, 7.5, clamp(S.amp))) ;
    const bob = S.pose * Math.sin(flap - 1) * .07 * calm + (1 - S.pose) * Math.sin(t * 1.6) * .012 * calm;
    rig.position.set(S.bx + Math.sin(t * .7) * .09 * S.pose * calm, S.by + bob, -S.dist); rig.scale.setScalar(S.bs);
    birdG.rotation.set(S.rx, S.ry + ptr.sx * .22 * S.wander, S.rz + Math.sin(t * .9) * .05 * S.pose * calm, 'YXZ');
    bird.update({ pose: S.pose, flat: S.flat, burst: S.burst, flap, amp: S.amp, t });
    bird.u.uWire.value = S.wire; bird.u.uGold.value = S.gold; bird.u.uGlow.value = S.glow; bird.mat.roughness = mix(mix(.62, .16, S.gloss), .2, S.gold); bird.mat.metalness = mix(mix(.02, .25, S.gloss), .62, S.gold); bird.mat.envMapIntensity = mix(mix(.5, 1.5, S.gloss), 2.6, S.gold);
    branch.visible = S.branch > .01; branch.position.set((1 - S.branch) * 3, -(1 - S.branch) * 6, 0); branch.rotation.y = .12;
    card.visible = S.card > .01; card.scale.setScalar(Math.max(.001, S.card)); card.rotation.set(0, (1 - S.card) * 1.6, -.05);
    near.visible = S.leaves > .01; const nx = clamp(cam.aspect / 1.6, .42, 1.25); near.children.forEach((m, n) => { m.rotation.z = m.userData.rz + Math.sin(t * .8 + n * 1.3) * .035 * calm; const o = 1 + (1 - S.leaves) * 1.4; m.scale.setScalar(nx < .7 ? .55 : 1); m.position.x = m.userData.x * nx * o; m.position.y = m.userData.y * o + S.camY; });
    near.position.z = S.z; near.position.x = cam.position.x;
    /* water ripples near the camera only */
    const wa = wp.array; for (let j = 0; j < wa.length; j += 3) { const z = wb[j + 2]; if (z > S.z + 6 || z < S.z - 70) continue; wa[j + 1] = wb[j + 1] + Math.sin(wb[j] * .9 + t * 1.5) * .10 + Math.sin(z * .7 + t * 1.1) * .10; } wp.needsUpdate = true;
    /* flock */
    flock.visible = S.flock > .02; if (flock.visible) for (let n = 0; n < FN; n++) { const [a, b, c, d] = fr[n], x = ((a * 60 + t * (1.2 + d * .5)) % 60) - 30, y = 5 + b * 9 + Math.sin(t * .5 + n) * .4, z = -34 - c * 22, wy = Math.sin(t * (5 + d * 3) + n * 2) * .5, s = (.5 + d * .45) * S.flock, o = n * 18;
      fp.set([x + .5 * s, y, z, x - .25 * s, y, z, x - .1 * s, y + wy * s, z + 1.1 * s, x + .5 * s, y, z, x - .25 * s, y, z, x - .1 * s, y + wy * s, z - 1.1 * s], o); } fg.attributes.position.needsUpdate = true;
    dust.position.set(cam.position.x, Math.sin(t * .4) * .3, S.z); dust.rotation.y = Math.sin(t * .1) * .05; dust.material.opacity = mix(.55, .95, su.night.value);
    renderer.render(scene, cam);
  }
  /* drop resolution first, then shadows, if a device can't keep up */
  let slow = 0, n = 0, tier = 0; const pr0 = renderer.getPixelRatio();
  const pace = ms => { if (ms > 200) return; slow += ms; if (++n < 45) return; const avg = slow / n; slow = n = 0; if (avg < 25 || tier > 2) return; tier++;
    if (tier === 3) { sun.castShadow = false; } else { renderer.setPixelRatio(Math.max(.7, pr0 * (tier === 1 ? .75 : .55))); cw = 0; } };
  return { S, frame, renderer, cam, bird, pace };
}
