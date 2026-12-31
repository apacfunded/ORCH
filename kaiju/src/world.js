import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const CAMP = { x: 0, z: 90 }, ARENA = { x: 0, z: -66, r: 40 }, LAND = 116;
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export function height(x, z) {
  const r = Math.hypot(x, z);
  let h = 1.5 * Math.sin(x * .045) * Math.cos(z * .05) + .6 * Math.sin(x * .11 + 1.3) * Math.sin(z * .09);
  h *= ss(38, 54, Math.hypot(x, z + 66)) * ss(14, 28, Math.hypot(x, z - 90));
  return h + 1.2 - ss(118, 142, r) * 9;
}
export const pathX = z => 7 * Math.sin(z * .05);

// seeded random so the island is always the same
let seed = 7;
export const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

const ramp = new T.DataTexture(new Uint8Array([95, 95, 95, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1);
ramp.minFilter = ramp.magFilter = T.NearestFilter; ramp.needsUpdate = true;
export const toon = (o = {}) => new T.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, ...o });
const inkMat = new T.MeshBasicMaterial({ color: 0x10191d, side: T.BackSide });

const _c = new T.Color(), _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler();
export function part(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], flat = false) {
  if (typeof s === 'number') s = [s, s, s];
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  _m.compose(new T.Vector3(...p), _q.setFromEuler(_e.set(...r)), new T.Vector3(...s));
  g.applyMatrix4(_m);
  if (flat) g.computeVertexNormals();
  const n = g.attributes.position.count, a = new Float32Array(n * 3); _c.set(color);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new T.BufferAttribute(a, 3));
  return g;
}
// lumpy rock geometry
export function lump(det = 1, amt = .18, sd = 1) {
  const g = new T.IcosahedronGeometry(1, det), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 4.1 + sd) * Math.cos(y * 3.7 + sd * 2) + Math.sin(z * 5.3 + sd * 3) * .7, k = 1 + n * amt;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}
export function bone(parts, mat, ink = .035) {
  const g = mergeGeometries(parts), m = new T.Mesh(g, mat);
  m.castShadow = true;
  if (ink) {
    let o = new T.BufferGeometry(); o.setAttribute('position', g.attributes.position.clone());
    o = mergeVertices(o, .001); o.computeVertexNormals();
    const p = o.attributes.position, n = o.attributes.normal;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * ink, p.getY(i) + n.getY(i) * ink, p.getZ(i) + n.getZ(i) * ink);
    m.add(new T.Mesh(o, inkMat));
  }
  return m;
}
export const B = (x, y, z) => new T.BoxGeometry(x, y, z);
export const C = (a, b, h, n = 8) => new T.CylinderGeometry(a, b, h, n);
export const S = (r, a = 12, b = 8) => new T.SphereGeometry(r, a, b);
export const K = (r, h, n = 8) => new T.ConeGeometry(r, h, n);

export const FOG = new T.Color('#e79a72');
const tmp = new T.Object3D();

export function buildWorld(scene) {
  const colliders = [], W = { colliders };
  scene.fog = new T.Fog(FOG, 70, 300);

  // sky
  const sky = new T.Mesh(new T.SphereGeometry(700, 32, 20), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float t;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.99,78.2)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){vec3 v=normalize(d);float y=v.y;
      vec3 c=mix(vec3(.906,.604,.447),vec3(.80,.40,.33),smoothstep(0.,.2,y));
      c=mix(c,vec3(.20,.33,.40),smoothstep(.12,.55,y));c=mix(c,vec3(.07,.16,.22),smoothstep(.5,1.,y));
      vec3 s=normalize(vec3(.10,.20,-1.));float a=acos(dot(v,s));
      c+=vec3(.5,.22,.08)*exp(-a*4.);
      float disc=1.-smoothstep(.150,.153,a);c=mix(c,mix(vec3(1.,.36,.16),vec3(1.,.80,.42),smoothstep(.06,.34,y)),disc);
      vec2 q=vec2(atan(v.x,-v.z)*3.,y*16.);float k=n(q*vec2(1.6,1.)+vec2(t*.02,0.))*.6+n(q*vec2(3.7,2.)+vec2(t*.035,4.))*.4;
      float cl=smoothstep(.55,.62,k)*smoothstep(.02,.1,y)*(1.-smoothstep(.3,.5,y));
      c=mix(c,mix(vec3(1.,.72,.52),vec3(.50,.33,.36),smoothstep(.62,.75,k)),cl*.75);
      gl_FragColor=vec4(c,1.);}` }));
  sky.frustumCulled = false; scene.add(sky); W.sky = sky;

  scene.add(new T.HemisphereLight(0xffd9bd, 0x3c5a58, 2.1));
  const sun = new T.DirectionalLight(0xffe2ba, 2.7);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -30; sc.right = sc.top = 30; sc.near = 1; sc.far = 130;
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
  scene.add(sun, sun.target); W.sun = sun;

  // ground
  const g = new T.PlaneGeometry(300, 300, 150, 150); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), a = new T.Color(), b = new T.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, height(x, z));
    const n = Math.sin(x * .3) * Math.cos(z * .27) * .5 + .5;
    a.set('#6f8f45').lerp(b.set('#94a34c'), n);
    a.lerp(b.set('#c9a068'), 1 - ss(1.6, 3.6, Math.abs(x - pathX(z))));
    a.lerp(b.set('#c9a068'), 1 - ss(9, 15, Math.hypot(x, z - 90)));
    a.lerp(b.set(n > .5 ? '#5a4a48' : '#4b3e40'), 1 - ss(36, 46, Math.hypot(x, z + 66)));
    a.lerp(b.set('#e2bd86'), ss(106, 113, r));
    col.set([a.r, a.g, a.b], i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals();
  const ground = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true })); ground.receiveShadow = true; scene.add(ground);

  // sea
  const sea = new T.Mesh(new T.CircleGeometry(680, 48), new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, fc: { value: FOG } },
    vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `varying vec3 w;uniform float t;uniform vec3 fc;void main(){float r=length(w.xz);
      vec3 c=mix(vec3(.12,.42,.44),vec3(.05,.22,.28),smoothstep(118.,200.,r));
      float s=sin(w.x*.35+sin(w.z*.22+t)*1.6+t*.6)*sin(w.z*.5+sin(w.x*.17-t*.7)*1.8);c+=smoothstep(.86,.9,s)*vec3(.35,.27,.2);
      float e=r-126.-sin(t*.8+atan(w.z,w.x)*14.)*1.1;c=mix(c,vec3(.95,.9,.8),smoothstep(1.4,.6,abs(e))*.8);
      float g=smoothstep(26.,0.,abs(w.x-(-w.z)*.1))*step(w.z,-110.);c+=g*vec3(.75,.32,.14)*(.35+.65*step(.1,s));
      float d=length(w-cameraPosition);c=mix(c,fc,smoothstep(90.,430.,d));gl_FragColor=vec4(c,1.);}` }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -1.3; scene.add(sea); W.sea = sea;

  // grass: one patch that wraps around the player
  const N = 15000, SZ = 58, gg = new T.InstancedBufferGeometry();
  gg.setAttribute('position', new T.BufferAttribute(new Float32Array([-.075, 0, 0, .075, 0, 0, -.045, .5, 0, .045, .5, 0, 0, 1, 0]), 3));
  gg.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const o = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) o.set([rnd() * SZ, rnd() * SZ, rnd() * 6.28, .5 + rnd() * .75], i * 4);
  gg.setAttribute('o', new T.InstancedBufferAttribute(o, 4)); gg.instanceCount = N;
  const grass = new T.Mesh(gg, new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { t: { value: 0 }, c: { value: new T.Vector2() }, pl: { value: new T.Vector2() }, fc: { value: FOG } },
    vertexShader: `attribute vec4 o;uniform float t;uniform vec2 c,pl;varying float y;varying float v;varying float fd;
      float hh(vec2 p){float h=1.5*sin(p.x*.045)*cos(p.y*.05)+.6*sin(p.x*.11+1.3)*sin(p.y*.09);
        h*=smoothstep(38.,54.,length(p+vec2(0.,66.)))*smoothstep(14.,28.,length(p-vec2(0.,90.)));return h+1.2;}
      void main(){vec2 p=mod(o.xy-c,${SZ}.)-${SZ / 2}.;float ed=length(p);p+=c;
        float k=smoothstep(1.8,3.6,abs(p.x-7.*sin(p.y*.05)))*smoothstep(10.,16.,length(p-vec2(0.,90.)))*smoothstep(40.,47.,length(p+vec2(0.,66.)))*(1.-smoothstep(104.,109.,length(p)))*(1.-smoothstep(21.,29.,ed));
        float H=o.w*k*(.75+.5*sin(p.x*.13)*sin(p.y*.17));vec3 q=position;float a=o.z;
        q=vec3(q.x*cos(a),q.y*H,q.x*sin(a))*(k<.02?0.:1.);
        float w=sin(t*1.7+p.x*.22+p.y*.16)*.5+sin(t*3.1+p.x*.6)*.16;float b=position.y*position.y*H;
        q.x+=(w*.45+.15)*b;q.z+=w*.2*b;
        vec2 d=p-pl;float L=length(d);q.xz+=normalize(d+.001)*smoothstep(1.5,.2,L)*.7*position.y;q.y*=1.-.5*smoothstep(1.4,.2,L);
        vec4 m=viewMatrix*vec4(q.x+p.x,q.y+hh(p)-.04,q.z+p.y,1.);y=position.y;v=w*.5+.5;fd=-m.z;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying float y,v,fd;uniform vec3 fc;void main(){vec3 c=mix(vec3(.25,.36,.17),mix(vec3(.62,.66,.27),vec3(.95,.78,.42),v*.7),y);
      gl_FragColor=vec4(mix(c,fc,smoothstep(70.,300.,fd)),1.);}` }));
  grass.frustumCulled = false; scene.add(grass); W.grass = grass; W.grassN = N;

  // scattered trees, rocks
  const inst = (parts, list, cast = true) => {
    const m = new T.InstancedMesh(mergeGeometries(parts), toon(), list.length);
    list.forEach((l, i) => { tmp.position.set(l.x, l.y ?? height(l.x, l.z) - .1, l.z); tmp.rotation.set(l.rx || 0, l.ry ?? rnd() * 6, l.rz || 0); tmp.scale.setScalar(l.s); if (l.sv) tmp.scale.set(...l.sv); tmp.updateMatrix(); m.setMatrixAt(i, tmp.matrix); });
    m.castShadow = cast; m.receiveShadow = false; m.computeBoundingSphere(); scene.add(m); return m;
  };
  const free = (x, z, pad) => Math.abs(x - pathX(z)) > 5 + pad && Math.hypot(x, z - 90) > 17 + pad && Math.hypot(x, z + 66) > 46 + pad && Math.hypot(x, z) < 106;
  const spots = (n, pad, smin, smax, cr) => { const l = []; let t = 0; while (l.length < n && t++ < 4000) { const x = (rnd() - .5) * 220, z = (rnd() - .5) * 220; if (!free(x, z, pad) || l.some(q => Math.hypot(q.x - x, q.z - z) < 5)) continue; const s = smin + rnd() * (smax - smin); l.push({ x, z, s }); if (cr) colliders.push({ x, z, r: cr * s, h: 0 }); } return l; };

  // broken city blocks
  const win = (w, h, d, c) => {
    const ps = [part(B(w, h, d), c, [0, h / 2, 0])]; const lit = ['#2d4149', '#2d4149', '#2d4149', '#ffd27a'];
    for (let y = 1.6; y < h - 1; y += 2.4) for (let s = 0; s < 4; s++) { const L = s % 2 ? d : w; for (let x = -L / 2 + 1.1; x < L / 2 - .6; x += 1.9) { const q = lit[(rnd() * 4) | 0], o = (s < 2 ? 1 : -1); ps.push(s % 2 ? part(B(.12, 1.3, 1.1), q, [o * w / 2, y, x]) : part(B(1.1, 1.3, .12), q, [x, y, o * d / 2])); } }
    ps.push(part(B(w + .5, .5, d + .5), '#8e8478', [0, h, 0]), part(B(1.6, 1.4, 1.6), '#6b655e', [w * .2, h + .8, 0]), part(lump(1, .2, h), '#7a7168', [w * .5, .2, d * .4], [0, 0, 0], [2, 1.3, 1.8], true));
    return ps;
  };
  const cols = ['#b9ad9b', '#c98f6c', '#8fa3a0'];
  const land = [[-24, 24, 0], [27, 14, 1], [-31, -8, 2], [38, 40, 0], [-44, 46, 1], [52, 4, 2], [-58, 10, 0], [30, -14, 1], [-66, -30, 0], [66, -28, 2]];
  for (let k = 0; k < 3; k++) {
    const h = [15, 11, 20][k], w = [7, 8, 6][k], l = [];
    land.filter(q => q[2] === k).forEach(([x, z], i) => { l.push({ x, z, s: 1, ry: rnd() * 1.5, rz: (rnd() - .5) * .28, rx: (rnd() - .5) * .2, y: height(x, z) - 1.4 }); colliders.push({ x, z, r: w * .74, h }); });
    for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, r = 165 + rnd() * 130; l.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: -7, ry: rnd() * 3, rz: (rnd() - .5) * .5, rx: (rnd() - .5) * .3, s: 1.2 + rnd() * 1.6 }); }
    inst(win(w, h, w * .9, cols[k]), l);
  }
  const clear = l => l.filter(q => !land.some(b => Math.hypot(b[0] - q.x, b[1] - q.z) < 8));
  inst([part(C(.16, .28, 2.4, 6), '#6b4a35', [0, 1.2, 0]), part(lump(1, .14, 2), '#4f7a4b', [0, 3.2, 0], [0, 0, 0], [1.7, 1.4, 1.7], true), part(lump(1, .14, 5), '#6b9150', [.7, 4.1, .3], [0, 0, 0], [1.1, .95, 1.1], true), part(lump(1, .14, 8), '#5b8650', [-.7, 3.9, -.4], [0, 0, 0], [.95, .8, .95], true)], clear(spots(84, 0, .8, 1.7, .4)));
  inst([part(lump(1, .22, 3), '#8b8278', [0, .3, 0], [0, 0, 0], [1.2, .85, 1], true), part(lump(1, .22, 6), '#9d9284', [.9, .1, .5], [0, 0, 0], [.6, .5, .6], true)], clear(spots(60, 0, .5, 1.5, .9)), false);

  // arena crown of basalt spikes
  const sp = [];
  for (let i = 0; i < 34; i++) { const t = i / 34 * 6.283, d = Math.abs(((t - Math.PI / 2 + 9.42) % 6.283) - 3.1416); if (d < .3) continue; const r = 43 + rnd() * 3, x = Math.cos(t) * r, z = -66 + Math.sin(t) * r; if (Math.hypot(x, z) > 114) continue; sp.push({ x, z, s: 1 + rnd() * .9, rz: Math.cos(t) * -.35, rx: Math.sin(t) * .35, ry: 0 }); colliders.push({ x, z, r: 2.2, h: 0 }); }
  inst([part(K(1.5, 7, 5), '#4a3d42', [0, 2.6, 0], [0, 0, 0], 1, true), part(K(.9, 4.2, 5), '#5b4b4e', [1.3, 1.4, .4], [.1, 0, -.3], 1, true), part(K(.5, 1.6, 5), '#ff6a2e', [-.9, .7, .8], [0, 0, .3], 1, true)], sp);

  // camp
  const m = toon(), y = height(0, 90), camp = new T.Group(); camp.position.set(0, y, 90);
  const st = []; // shop stall
  for (const [x, z] of [[-2.4, -1.2], [2.4, -1.2], [-2.4, 1.2], [2.4, 1.2]]) st.push(part(C(.09, .09, 3.2, 6), '#6b4a35', [x, 1.6, z]));
  for (let i = 0; i < 6; i++) st.push(part(B(.9, .12, 3.4), i % 2 ? '#f3e9d6' : '#e2472b', [-2.25 + i * .9, 3.25, 0], [.22, 0, 0]));
  st.push(part(B(4.8, 1, .9), '#8a5f3f', [0, .5, .9]), part(B(5, .12, 1.1), '#b98556', [0, 1.05, .9]), part(B(4.6, 2.2, .12), '#7a5236', [0, 1.4, -1.2]));
  st.push(part(B(.12, 1.5, .1), '#d8e2e2', [-1.2, 1.9, -1.08], [0, 0, .4]), part(B(.16, 1.7, .1), '#ffc440', [0, 1.9, -1.08], [0, 0, -.3]), part(C(.3, .3, .5, 8), '#5b6f74', [1.2, 2, -1], [1.57, 0, 0]));
  st.push(part(C(.45, .5, 1.1, 10), '#2f6f6b', [0, 1.1, 0]), part(S(.4), '#e8b48c', [0, 2, 0]), part(C(.62, .62, .08, 12), '#6b4a35', [0, 2.24, 0]), part(C(.34, .38, .35, 12), '#6b4a35', [0, 2.4, 0]));
  const stall = bone(st, m, .03); stall.position.set(-8, 0, -1); stall.rotation.y = .9; camp.add(stall); colliders.push({ x: -8, z: 89, r: 2.7, h: 0 }); W.shop = { x: -6, z: 90.4 };
  const tent = bone([part(K(3, 3.4, 4), '#d9c9a6', [0, 1.7, 0], [0, .78, 0], 1, true), part(K(1, 2.1, 3), '#33464b', [0, .95, 1.55], [-.5, 0, 0], [.8, 1, .5], true), part(C(.05, .05, 1.2, 5), '#6b4a35', [0, 3.8, 0])], m, .03); tent.position.set(8, 0, 1); tent.rotation.y = -.9; camp.add(tent); colliders.push({ x: 8, z: 91, r: 3, h: 0 });
  const fire = []; for (let i = 0; i < 7; i++) fire.push(part(lump(0, .2, i), '#8b8278', [Math.cos(i * .9) * .9, .12, Math.sin(i * .9) * .9], [0, 0, 0], .26, true)); fire.push(part(C(.1, .1, 1.3, 6), '#6b4a35', [0, .2, 0], [1.4, 0, .6]), part(C(.1, .1, 1.3, 6), '#6b4a35', [0, .2, 0], [1.4, 0, -.7]));
  const fp = bone(fire, m, .02); fp.position.set(2.5, 0, 5); camp.add(fp);
  const fl = new T.Mesh(mergeGeometries([part(K(.42, 1.3, 6), '#ff7a2e', [0, .7, 0], [0, 0, 0], 1, true), part(K(.24, .9, 6), '#ffd86a', [.02, .6, .2], [0, 0, 0], 1, true)]), new T.MeshBasicMaterial({ vertexColors: true })); fl.position.copy(fp.position); camp.add(fl); W.flame = fl;
  const pole = bone([part(C(.08, .1, 7, 6), '#5b4636', [0, 3.5, 0])], m, .02); pole.position.set(4.5, 0, -8); camp.add(pole);
  const fg = new T.PlaneGeometry(2.6, 1.5, 8, 1); fg.translate(1.3, 0, 0); const flag = new T.Mesh(fg, new T.MeshLambertMaterial({ color: '#e2472b', side: T.DoubleSide })); flag.position.set(4.5, 6, -8); camp.add(flag); W.flag = flag;
  scene.add(camp);

  W.update = (t, px, pz, cx, cz) => {
    sky.material.uniforms.t.value = sea.material.uniforms.t.value = grass.material.uniforms.t.value = t;
    grass.material.uniforms.c.value.set(cx, cz); grass.material.uniforms.pl.value.set(px, pz);
    fl.scale.set(1 + Math.sin(t * 13) * .1, 1 + Math.sin(t * 9) * .18, 1); fl.rotation.y = t * 2;
    const f = fg.attributes.position; for (let i = 0; i < f.count; i++) f.setZ(i, Math.sin(f.getX(i) * 2.2 - t * 5) * .16 * f.getX(i)); f.needsUpdate = true;
    sky.position.set(cx, 0, cz);
  };
  return W;
}
