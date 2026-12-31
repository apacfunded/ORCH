import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { unzipSync } from 'three/addons/libs/fflate.module.js';

export const ARENA = { x: 0, z: -66, r: 40 }, LAND = 116, SUN = new T.Vector3(.52, .75, .6).normalize(), FOG = new T.Color('#bcd3ea');
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export function height(x, z) {
  const r = Math.hypot(x, z); let h = 1.9 * (1 + Math.sin(x * .038 + .6) * Math.cos(z * .042)) + .6 * (1 + Math.sin(x * .09 + 1.3) * Math.sin(z * .08));
  h *= ss(38, 60, Math.hypot(x, z + 66)) * ss(13, 32, Math.hypot(x, z - 90)); return h + 1.2 - ss(112, 142, r) * 12;
}
const HGLSL = `float hh(vec2 p){float h=1.9*(1.+sin(p.x*.038+.6)*cos(p.y*.042))+.6*(1.+sin(p.x*.09+1.3)*sin(p.y*.08));return h*smoothstep(38.,60.,length(p+vec2(0.,66.)))*smoothstep(13.,32.,length(p-vec2(0.,90.)))+1.2;}`;
export const pathX = z => 7 * Math.sin(z * .05);
let seed = 7; export const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

export async function loadPack(url, onp) {
  const r = await fetch(url); if (!r.ok) throw new Error('pack ' + r.status); const n = +r.headers.get('content-length') || 6.9e6, rd = r.body.getReader(), ch = []; let g = 0; for (; ;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); g += value.length; onp(Math.min(1, g / n)); }
  const all = new Uint8Array(g); let o = 0; for (const c of ch) { all.set(c, o); o += c.length; } const z = unzipSync(all), L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), T_ = {};
  const P = { raw: k => z[k], json: k => JSON.parse(new TextDecoder().decode(z[k])), glb: k => new Promise((ok, no) => L.parse(z[k].slice().buffer, '', g => { g.scene.updateMatrixWorld(true); ok(g.scene); }, no)) };
  P.tex = async (k, srgb = true, rep = true) => { const t = await new T.TextureLoader().loadAsync(URL.createObjectURL(new Blob([z[k]], { type: k.endsWith('webp') ? 'image/webp' : 'image/jpeg' }))); if (srgb) t.colorSpace = T.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; }; return P;
}
// one float geometry in world units from a compressed mesh
export function bake(m) {
  const s = m.geometry, g = new T.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = s.attributes[k]; if (!a) continue; const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j); g.setAttribute(k, new T.BufferAttribute(f, a.itemSize)); }
  g.setIndex(s.index ? Array.from({ length: s.index.count }, (_, i) => s.index.getX(i)) : null); g.applyMatrix4(m.matrixWorld);
  const mp = m.material.map; if (mp && (mp.repeat.x !== 1 || mp.offset.x)) { mp.updateMatrix(); const u = g.attributes.uv, v = new T.Vector2(); for (let i = 0; i < u.count; i++) { v.fromBufferAttribute(u, i).applyMatrix3(mp.matrix); u.setXY(i, v.x, v.y); } } return g;
}
const tmp = new T.Object3D();
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const NOISE = `float h1(vec2 p){return fract(sin(dot(p,vec2(12.99,78.2)))*43758.5);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}`;

export async function buildWorld(scene, renderer, P, low) {
  const colliders = [], W = { colliders }; scene.fog = new T.Fog(FOG, 60, 620);
  const [sky, tg, tgn, tp, tb, tr, trn, ts, leaves, props] = await Promise.all([P.tex('sky.jpg'), P.tex('aerial_grass_rock.jpg'), P.tex('aerial_grass_rock_n.jpg', false), P.tex('grass_path_2.jpg'), P.tex('burned_ground_01.jpg'), P.tex('aerial_rocks_02.jpg'), P.tex('aerial_rocks_02_n.jpg', false), P.tex('coast_sand_01.jpg'), P.tex('leaves.webp', true, false), P.glb('props.glb')]);
  sky.wrapT = T.ClampToEdgeWrapping; sky.generateMipmaps = false; sky.minFilter = T.LinearFilter;
  const PROP = {}; [...props.children].forEach(n => { const k = n.name.replace('P_', ''); PROP[k] = []; n.traverse(o => o.isMesh && PROP[k].push(o)); }); W.PROP = PROP;

  // sky: a real photographed sky, turned so its sun matches the light
  const off = .6007 - (Math.atan2(SUN.z, SUN.x) / 6.28318 + .5), SK = `uniform sampler2D sky;vec3 skyc(vec3 d){float v=acos(clamp(d.y,-1.,1.))/3.14159/.5615;return texture2D(sky,vec2(atan(d.z,d.x)/6.28318+.5+${off.toFixed(5)},1.-min(v,.885))).rgb;}`;
  const dome = new T.Mesh(new T.SphereGeometry(900, 40, 24), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, toneMapped: false, uniforms: { sky: { value: sky }, fc: { value: FOG } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: SK + 'varying vec3 d;uniform vec3 fc;void main(){vec3 n=normalize(d);vec3 c=skyc(n);c=mix(c,fc,smoothstep(.1,-.01,n.y)*.8);gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}' })); dome.frustumCulled = false; dome.renderOrder = -5; W.dome = dome;
  { const s = new T.Scene(); s.add(dome); const g = new T.Mesh(new T.CircleGeometry(800, 24).rotateX(-1.57), new T.MeshBasicMaterial({ color: '#5d6b3c' })); g.position.y = -30; s.add(g); const pm = new T.PMREMGenerator(renderer); W.env = pm.fromScene(s, .02, 1, 1000).texture; scene.environment = W.env; scene.environmentIntensity = .75; pm.dispose(); }
  scene.add(dome);
  const sun = new T.DirectionalLight('#fff1d8', 3.4); sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -34; sc.right = sc.top = 34; sc.near = 1; sc.far = 150; sun.shadow.bias = -.0005; sun.shadow.normalBias = .07; scene.add(sun, sun.target); W.sun = sun;

  // ground
  const N0 = 170, g = new T.PlaneGeometry(320, 320, N0, N0); g.rotateX(-Math.PI / 2); const p = g.attributes.position, sp = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, height(x, z)); const n = Math.sin(x * .7 + z * .3) * .6 + Math.sin(z * .9 - x * .2) * .5; sp.set([Math.max(1 - ss(1, 3.2, Math.abs(x - pathX(z)) + n * .5), 1 - ss(7, 14, Math.hypot(x, z - 90) + n)), 1 - ss(34, 45, Math.hypot(x, z + 66) + n * 1.5), ss(104, 112, r + n), 0], i * 4); }
  g.setAttribute('sp', new T.BufferAttribute(sp, 4)); g.computeVertexNormals();
  const gm = new T.MeshStandardMaterial({ roughness: .96, metalness: 0, envMapIntensity: .7 });
  gm.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tg: { value: tg }, tgn: { value: tgn }, tp: { value: tp }, tb: { value: tb }, tr: { value: tr }, trn: { value: trn }, ts: { value: ts }, t: W.time });
    s.vertexShader = 'attribute vec4 sp;varying vec4 vs;varying vec3 wp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvs=sp;wp=position;');
    s.fragmentShader = NOISE + 'uniform sampler2D tg,tgn,tp,tb,tr,trn,ts;uniform float t;varying vec4 vs;varying vec3 wp;vec3 dn;float cl;\n' + s.fragmentShader.replace('#include <map_fragment>', `
      vec2 u=wp.xz;float n=ns(u*.09)*.6+ns(u*.31)*.4;vec3 g=mix(texture2D(tg,u*.16).rgb,texture2D(tg,u*.043+.3).rgb,.45);g*=mix(vec3(.62,.86,.36),vec3(1.12,1.12,.62),n);
      float rk=smoothstep(.62,.7,ns(u*.05+7.)*.7+ns(u*.4)*.3)*.8;vec3 k=texture2D(tr,u*.12).rgb;g=mix(g,k,rk);vec3 bn=texture2D(tb,u*.13).rgb*.75;bn=mix(bn,texture2D(tb,u*.031).rgb*.7,.5);
      vec3 c=mix(g,texture2D(tp,u*.2).rgb*vec3(1.05,.92,.75),vs.x);c=mix(c,bn,vs.y);c=mix(c,texture2D(ts,u*.17).rgb*vec3(1.3,1.18,.95),vs.z);
      float cr=smoothstep(.035,.0,abs(ns(u*.16+3.)-.5))*smoothstep(.45,.75,ns(u*.07+9.))*vs.y;
      dn=mix(texture2D(tgn,u*.16).xyz,texture2D(trn,u*.12).xyz,max(rk,vs.y*.6))*2.-1.;cl=.78+.22*smoothstep(.35,.6,ns(u*.012+vec2(t*.02,0.)));diffuseColor.rgb*=c*cl;`)
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(dn.x,0.,-dn.y,0.)).xyz*.9*(1.-vs.x*.5));')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(3.2,.75,.12)*cr*(.7+.3*sin(t*2.+u.x));');
  }; W.time = { value: 0 };
  const ground = new T.Mesh(g, gm); ground.receiveShadow = true; scene.add(ground);

  // sea with real sky reflections
  const sea = new T.Mesh(new T.CircleGeometry(880, 64).rotateX(-1.5708), new T.ShaderMaterial({ uniforms: { t: W.time, sky: { value: sky }, fc: { value: FOG }, sun: { value: SUN } }, vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: NOISE + SK + `varying vec3 w;uniform float t;uniform vec3 fc,sun;void main(){vec2 u=w.xz;float e=.6;vec2 a=u*.22+vec2(t*.25,t*.12),b=u*.6-vec2(t*.3,-t*.22);float h0=ns(a)+ns(b)*.45;vec2 g=vec2(ns(a+vec2(e*.22,0.))+ns(b+vec2(e*.6,0.))*.45-h0,ns(a+vec2(0.,e*.22))+ns(b+vec2(0.,e*.6))*.45-h0);
      vec3 V=normalize(cameraPosition-w);float d=length(cameraPosition-w);vec3 N=normalize(vec3(-g.x*1.5,1.,-g.y*1.5)*vec3(1.,1.+d*.012,1.));float F=.03+.97*pow(1.-max(dot(N,V),0.),5.);vec3 R=reflect(-V,N);R.y=abs(R.y);float r=length(u);
      vec3 c=mix(vec3(.05,.34,.36),vec3(.01,.10,.17),smoothstep(118.,175.,r));c=mix(c,skyc(R),clamp(F,0.,.8));c+=vec3(1.,.9,.7)*pow(max(dot(R,sun),0.),350.)*3.;float f=r-124.-sin(t*.7+ns(u*.05)*9.)*1.6;c=mix(c,vec3(.9,.95,.95),smoothstep(1.8,.2,abs(f)+ns(u*.9+t*.4)*1.3)*.85);gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,pow(fc,vec3(.4545)),smoothstep(120.,760.,d)*.85);}` })); sea.position.y = -1.6; scene.add(sea);

  // grass: tufts that wrap around the player
  const SZ = low ? 34 : 46, N = low ? 9000 : 23000, tuft = []; const bl = (a, x, z, h, w, lean) => { const c = Math.cos(a), s = Math.sin(a), v = [], P2 = (y, k, b) => [x + c * k + s * b, y, z + s * k - c * b]; const q = [P2(0, -w, 0), P2(0, w, 0), P2(h * .5, -w * .75, lean * .3), P2(h * .5, w * .75, lean * .3), P2(h, 0, lean)]; for (const i of [0, 1, 2, 2, 1, 3, 2, 3, 4]) v.push(...q[i]); return v; };
  const pv = []; for (let i = 0; i < 5; i++) pv.push(...bl(i * 1.35, Math.cos(i * 2.4) * .13, Math.sin(i * 2.4) * .13, .7 + (i % 3) * .2, .013 + (i % 2) * .006, .12 + (i % 3) * .12));
  const gg = new T.InstancedBufferGeometry(); gg.setAttribute('position', new T.BufferAttribute(new Float32Array(pv), 3)); const o = new Float32Array(N * 4); for (let i = 0; i < N; i++) o.set([rnd() * SZ, rnd() * SZ, rnd() * 6.28, .5 + rnd() * .8], i * 4); gg.setAttribute('o', new T.InstancedBufferAttribute(o, 4)); gg.instanceCount = N;
  const grass = new T.Mesh(gg, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: W.time, c: { value: new T.Vector2() }, pl: { value: new T.Vector2() }, fc: { value: FOG }, sun: { value: SUN } }, vertexShader: NOISE + HGLSL + `attribute vec4 o;uniform float t;uniform vec2 c,pl;uniform vec3 sun;varying float y,v,fd,cl,tr;varying vec2 wq;
      void main(){vec2 p=mod(o.xy-c,${SZ}.)-${SZ / 2}.;float ed=length(p);p+=c;float n=sin(p.x*.7+p.y*.3)*.3+sin(p.y*.9-p.x*.2)*.25;
      float k=smoothstep(1.6,3.4,abs(p.x-7.*sin(p.y*.05))+n)*smoothstep(8.,14.,length(p-vec2(0.,90.))+n)*smoothstep(39.,46.,length(p+vec2(0.,66.))+n)*(1.-smoothstep(101.,107.,length(p)))*(1.-smoothstep(${(SZ * .36).toFixed(1)},${(SZ * .5).toFixed(1)},ed));
      float dens=ns(p*.11)*.7+ns(p*.4)*.3;float H=o.w*k*(.4+dens*.85);vec3 q=position;float a=o.z;y=q.y;q=vec3(q.x*cos(a)-q.z*sin(a),q.y*H,q.x*sin(a)+q.z*cos(a))*(k<.03?0.:1.);
      float gu=ns(p*.05+vec2(t*.55,t*.3));float w=sin(t*2.1+p.x*.35+p.y*.25)*.25+gu*.9;float b=y*y*H;q.x+=(w*.5+.06)*b;q.z+=w*.28*b;q.y-=w*w*.12*b;vec2 d=p-pl;float L=length(d);q.xz+=normalize(d+.001)*smoothstep(1.3,.3,L)*.55*y;q.y*=1.-.72*smoothstep(1.5,.35,L);
      vec4 wp=vec4(q.x+p.x,q.y+hh(p)-.05,q.z+p.y,1.);vec4 m=viewMatrix*wp;v=ns(p*.17+4.)*.6+fract(o.z*7.)*.4;cl=(.78+.22*smoothstep(.35,.6,ns(p*.012+vec2(t*.02,0.))));tr=pow(max(dot(normalize(wp.xyz-cameraPosition),sun),0.),4.)+gu*.25;wq=p;fd=-m.z;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying float y,v,fd,cl,tr;varying vec2 wq;uniform vec3 fc;void main(){vec3 tip=mix(vec3(.21,.31,.055),vec3(.50,.45,.16),v),c=mix(vec3(.035,.065,.012),tip,smoothstep(0.,.95,y));c=c*(1.25+tr*.9)*cl;gl_FragColor=vec4(c,1.);\n${OUT}gl_FragColor.rgb=mix(gl_FragColor.rgb,pow(fc,vec3(.4545)),smoothstep(60.,620.,fd));}` })); grass.frustumCulled = false; scene.add(grass); W.grass = grass; W.grassN = N;

  // scatter
  const free = (x, z, pad) => Math.abs(x - pathX(z)) > 4 + pad && Math.hypot(x, z - 90) > 17 + pad && Math.hypot(x, z + 66) > 47 + pad && Math.hypot(x, z) < 103;
  const spots = (n, pad, smin, smax, gap, cr, h = 0) => { const l = []; let t = 0; while (l.length < n && t++ < 6000) { const x = (rnd() - .5) * 214, z = (rnd() - .5) * 214; if (!free(x, z, pad) || h && z > -40 && z < 46 && x > -6 + (46 - z) * -.08 && x < 26 + (46 - z) * .35 || colliders.some(q => Math.hypot(q.x - x, q.z - z) < q.r + gap)) continue; const s = smin + rnd() * (smax - smin); l.push({ x, z, s }); if (cr) colliders.push({ x, z, r: cr * s, h }); } return l; };
  const inst = (geo, mat, list, sink, cast = true) => { const m = new T.InstancedMesh(geo, mat, list.length); list.forEach((l, i) => { tmp.position.set(l.x, height(l.x, l.z) - sink * l.s, l.z); tmp.rotation.set(l.rx || 0, l.ry ??= rnd() * 6.28, l.rz || 0); tmp.scale.setScalar(l.s); tmp.updateMatrix(); m.setMatrixAt(i, tmp.matrix); }); m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m; };
  const merged = k => { const ms = PROP[k], g = mergeGeometries(ms.map(bake)); const m = ms[0].material; m.envMapIntensity = .8; return [g, m]; };
  const tj = P.json('tree.json'), sway = s => { s.uniforms.t = W.time; s.vertexShader = 'uniform float t;attribute vec2 cn;\n' + s.vertexShader.replace('#include <project_vertex>', 'vec4 mvPosition=vec4(transformed,1.);\nfloat sk=1.;\n#ifdef USE_INSTANCING\nmvPosition=instanceMatrix*mvPosition;sk=length(instanceMatrix[1].xyz);\n#endif\nmvPosition=modelViewMatrix*mvPosition;mvPosition.xy+=cn*sk;mvPosition.z+=.25*sk*length(cn);gl_Position=projectionMatrix*mvPosition;').replace('#include <begin_vertex>', 'vec3 transformed=position;\n#ifdef USE_INSTANCING\nfloat pz=instanceMatrix[3].x+instanceMatrix[3].z;\n#else\nfloat pz=0.;\n#endif\ntransformed.x+=sin(t*1.3+pz+position.y*1.7)*.02*position.y+sin(t*3.7+position.z*5.+pz)*.012;'); };
  const lm = new T.MeshStandardMaterial({ map: leaves, alphaTest: .38, side: T.DoubleSide, roughness: .85, color: new T.Color(1.4, 1.6, .78), envMapIntensity: 1.5 }); lm.onBeforeCompile = sway; const ld = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: leaves, alphaTest: .38 }); ld.onBeforeCompile = sway;
  // each leaf cluster turns to face the viewer, so the canopy never looks flat
  const canopy = d => { const q = [], n = [], uv = [], cn = [], ix = [], V = new T.Vector3(), Nn = new T.Vector3(), C0 = new T.Vector3(...d.ctr); d.c.forEach((c, i) => { for (let k = 0; k < 3; k++) { V.set(...c); if (k) V.add(tmp.position.set(rnd() - .5, (rnd() - .5) * .8, rnd() - .5).multiplyScalar(d.R * 1.5)); Nn.copy(V).sub(C0); Nn.y = Nn.y * 1.4 + .35; Nn.normalize(); const R = d.R * (.62 + rnd() * .42), b = q.length / 3, t = i + k, cx = (t % 2) * .5, cy = (t >> 1) % 2 * .5, a = rnd() * 6.28, C = Math.cos(a) * R, S = Math.sin(a) * R; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { q.push(V.x, V.y, V.z); cn.push(u * C - v * S, u * S + v * C); n.push(Nn.x, Nn.y, Nn.z); uv.push(cx + (u + 1) * .25, 1 - cy - (1 - v) * .25); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); } }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(q, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('cn', new T.Float32BufferAttribute(cn, 2)); g.setIndex(ix); return g; };
  const clear = (l) => l; for (const [a, b, n] of [['trunk1', 'island_tree_01', low ? 24 : 38], ['trunk2', 'island_tree_02', low ? 20 : 30]]) { const l = clear(spots(n, 1.5, 2.1, 3.5, 7, .33, 5)), [tg_, tm] = merged(a); inst(tg_, tm, l, .05); const c = inst(canopy(tj[b]), lm, l, .05); c.customDepthMaterial = ld; c.receiveShadow = false; }
  { const [a, m] = merged('rock2'); inst(a, m, spots(low ? 22 : 34, 0, .8, 2.6, 3, .9), .12); const ring = []; for (let i = 0; i < 40; i++) { const t = i / 40 * 6.283, d = Math.abs(((t - Math.PI / 2 + 9.42) % 6.283) - 3.1416); if (d < .3) continue; const r = 44 + rnd() * 4, x = Math.cos(t) * r, z = -66 + Math.sin(t) * r; if (Math.hypot(x, z) > 112) continue; ring.push({ x, z, s: 3 + rnd() * 3.2, rz: (rnd() - .5) * .9, rx: (rnd() - .5) * .9 }); colliders.push({ x, z, r: 3.4, h: 0 }); } inst(a, m, ring, .2); }
  { const [a, m] = merged('fern'); m.alphaTest = .4; m.side = T.DoubleSide; m.transparent = false; inst(a, m, spots(low ? 18 : 46, -1, 1, 2.1, .6, 0), .02, false); }
  // camp: weapons laid out on a table, fire pit, crates
  const camp = new T.Group(), y0 = height(0, 90); camp.position.set(0, y0, 90); scene.add(camp); const put = (k, x, y, z, ry = 0, s = 1, rx = 0, rz = 0) => { const h = new T.Group(); PROP[k].forEach(q => { const m = q.clone(); m.matrix.copy(q.matrixWorld); m.matrix.decompose(m.position, m.quaternion, m.scale); m.castShadow = m.receiveShadow = true; h.add(m); }); h.position.set(x, y, z); h.rotation.set(rx, ry, rz, 'YXZ'); h.scale.setScalar(s); camp.add(h); return h; };
  put('table', -5.2, 0, -5, .35, 1.25); put('hammer', -5.5, 1.03, -5, .5, 1.3, 1.5708); put('saber', -4.9, 1.03, -5.1, .1, 1.2, 1.5708); put('katana', -5.1, 1.03, -4.7, 1.2, 1.2, 1.5708); put('crate', -6.8, 0, -3.6, 1.1, 1.8); put('crate', -7.1, .62, -3.7, .7, 1.5); put('crate', 5.6, 0, -4.5, -.6, 1.7); put('pit', 2.8, .18, -1, 0, 1.2); colliders.push({ x: -5.4, z: 85.2, r: 1.5, h: 0 }, { x: 5.6, z: 85.5, r: .9, h: 0 }, { x: 2.8, z: 89, r: 1, h: 0 }); W.shop = { x: -5, z: 86.5 }; W.fire = new T.Vector3(2.8, y0 + .3, 89);
  { const l = new T.PointLight('#ff8a3c', 14, 9, 1.8); l.position.copy(W.fire).y += .7; scene.add(l); W.fireL = l; }

  // volcano and far mountains
  const VX = 150, VZ = -430, VH = 170, mount = (x, z, R, H, col, volcano) => { const g = new T.CylinderGeometry(R * (volcano ? .13 : .02), R, H, 72, 34, true), q = g.attributes.position, cc = new Float32Array(q.count * 3), c = new T.Color(), c2 = new T.Color(); for (let i = 0; i < q.count; i++) { const X = q.getX(i), Y = q.getY(i) / H + .5, Z = q.getZ(i), a = Math.atan2(Z, X), n = Math.sin(a * 9 + x) * .5 + Math.sin(a * 23 + Y * 7) * .3 + Math.sin(a * 5 - Y * 11) * .3, k = (Math.pow(1 - Y, 1.7) * (volcano ? .87 : .98) + (volcano ? .13 : .02)) / (volcano ? 1 - Y * .87 : 1 - Y * .98) * (1 + n * .09 * (1.1 - Y)); q.setX(i, X * k); q.setZ(i, Z * k); q.setY(i, (Y - (volcano && Y > .97 ? n * .02 : 0)) * H - 12); c.set(col).lerp(c2.set(volcano ? '#6d5a52' : '#8a8f86'), Math.min(1, Y * 1.5 + n * .15)); if (Y < .3) c.lerp(c2.set('#4d6a3a'), (.3 - Y) * 2.6); cc.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new T.BufferAttribute(cc, 3)); g.computeVertexNormals(); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 14, u.getY(i) * 6);
    const m = new T.MeshStandardMaterial({ map: tr, normalMap: trn, vertexColors: true, roughness: 1, color: '#c9c4c0' }); const haze = s => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', `gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,${volcano ? .3 : .52});`); }; m.onBeforeCompile = haze; if (volcano) m.customProgramCacheKey = () => 'volc'; if (volcano) m.onBeforeCompile = s => { haze(s); s.uniforms.t = W.time; s.vertexShader = 'varying vec3 lp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlp=position;'); s.fragmentShader = NOISE + 'uniform float t;varying vec3 lp;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `float an=atan(lp.z,lp.x),hy=lp.y/${VH}.;float rv=smoothstep(.03,.0,abs(ns(vec2(an*5.,hy*3.))-.5+sin(hy*26.+an*3.)*.015))*smoothstep(.35,.9,hy);totalEmissiveRadiance+=vec3(1.9,.34,.03)*rv*(.7+.3*ns(vec2(an*20.,hy*18.+t*.7)))+vec3(2.2,.45,.05)*smoothstep(.9,.96,hy);`); }; const M = new T.Mesh(g, m); M.position.set(x, 0, z); scene.add(M); };
  mount(VX, VZ, 210, VH, '#5a4d48', true); mount(-230, -470, 190, 90, '#66705c'); mount(-120, -560, 210, 120, '#6b7568'); mount(420, -330, 200, 80, '#66705c'); mount(-430, -180, 180, 70, '#66705c'); mount(330, 420, 200, 80, '#66705c'); mount(-300, 420, 210, 90, '#6b7568'); W.crater = new T.Vector3(VX, VH - 14, VZ);

  // birds far away
  const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute([0, 0, .5, 0, 0, -.5, 1.1, 0, -.1, 1.1, 0, -.1, 0, 0, -.5, 2.4, -.05, -.6, 0, 0, .5, -1.1, 0, -.1, 0, 0, -.5, -1.1, 0, -.1, -2.4, -.05, -.6, 0, 0, -.5, 0, .05, 1.1, .12, 0, 0, -.12, 0, 0, 0, 0, -1, .1, 0, -.3, -.1, 0, -.3], 3)); const bm = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: W.time }, vertexShader: 'uniform float t;void main(){vec3 p=position;p.y+=abs(p.x)*sin(t*5.+instanceMatrix[3].x)*.45;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(.16,.15,.15,1.);}' }), birds = new T.InstancedMesh(bg, bm, 9); birds.frustumCulled = false; scene.add(birds);

  W.update = (t, px, pz, cx, cy, cz) => {
    W.time.value = t; grass.material.uniforms.c.value.set(cx, cz); grass.material.uniforms.pl.value.set(px, pz); dome.position.set(cx, 0, cz); W.fireL.intensity = 12 + Math.sin(t * 13) * 2 + Math.sin(t * 7.3) * 2;
    for (let i = 0; i < 9; i++) { const a = t * (.05 + i * .004) + i * 2.1, r = 70 + i * 13; tmp.position.set(Math.cos(a) * r + 20, 34 + i * 4 + Math.sin(t * .4 + i) * 3, Math.sin(a) * r - 40); tmp.rotation.set(0, -a, .25); tmp.scale.setScalar(1.3 + (i % 3) * .6); tmp.updateMatrix(); birds.setMatrixAt(i, tmp.matrix); } birds.instanceMatrix.needsUpdate = true;
  }; return W;
}
