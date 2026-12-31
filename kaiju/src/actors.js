import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bake } from './world.js';
import { skin, Beast } from './rig.js';

export const WEAPONS = [
  { id: 'sword', name: 'Field Saber', dmg: 12, rate: .44, reach: 3.4, arc: 1.2, cost: 0, lvl: 1, note: 'Steady and reliable' },
  { id: 'fangs', name: 'Twin Fangs', dmg: 9, rate: .24, reach: 3, arc: 1.1, cost: 120, lvl: 2, note: 'Fastest hits in the shop' },
  { id: 'spear', name: 'Hunter Spear', dmg: 21, rate: .46, reach: 5, arc: .6, cost: 240, lvl: 3, note: 'Long reach, stay safe' },
  { id: 'hammer', name: 'War Hammer', dmg: 48, rate: .84, reach: 4, arc: 2.6, cost: 420, lvl: 4, note: 'Slow, hits everything around' },
  { id: 'bow', name: 'Long Bow', dmg: 30, rate: .55, reach: 40, arc: 0, cost: 650, lvl: 5, note: 'Shoot from far away' },
  { id: 'katana', name: 'Ember Katana', dmg: 66, rate: .56, reach: 4.4, arc: 1.7, cost: 1300, lvl: 8, note: 'A blade that burns' },
];
export const ARMOR = [{ name: 'Canvas Jacket', cut: 0, cost: 0 }, { name: 'Leather Armor', cut: .18, cost: 160 }, { name: 'Hide Armor', cut: .34, cost: 480 }, { name: 'Basalt Plate', cut: .48, cost: 1100 }];

export async function loadActors(P, W) {
  const src = {}; await Promise.all(['boss', 'raptor', 'brute', 'arm'].map(async k => { const s = await P.glb(k + '.glb'); let m; s.traverse(o => o.isMesh && (m = o)); src[k] = { geo: bake(m), mat: m.material }; }));
  for (const k of ['boss', 'raptor', 'brute']) skin(src[k].geo, k);
  const mat = (k, o = {}) => { const m = src[k].mat.clone(), U = { fl: { value: 0 }, gl: { value: 1 }, dis: { value: 0 } }; m.metalness = k === 'boss' ? .15 : 0; m.metalnessMap = null; m.roughness = k === 'boss' ? .62 : .8; m.roughnessMap = null; m.envMapIntensity = .9; Object.assign(m, o.set || {}); if (o.color) m.color.set(o.color); if (m.normalScale) m.normalScale.setScalar(1.25); m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.fragmentShader = 'uniform float fl,gl,dis;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', (k === 'boss' ? 'float hot=smoothstep(.18,.5,sampledDiffuseColor.r-sampledDiffuseColor.b*1.2)*smoothstep(.2,.55,sampledDiffuseColor.r);totalEmissiveRadiance+=vec3(4.,.95,.12)*hot*gl;' : '') + 'totalEmissiveRadiance+=vec3(1.,.55,.4)*fl;'); }; m.customProgramCacheKey = () => k; m.U = U; return m; };
  const beast = (k, scale, o) => { const m = mat(k, o), b = new Beast(src[k].geo, m, k, scale); b.U = m.U; return b; };

  // first person hands
  const rod = (() => { const g = src.arm.geo, p = g.attributes.position, ix = g.index.array, keep = []; const cx = -.69; for (let i = 0; i < ix.length; i += 3) { let out = 0; for (let j = 0; j < 3; j++) { const v = ix[i + j]; if (Math.abs(p.getY(v) - .02) > .34 && p.getX(v) < -.52) out++; } if (!out) keep.push(ix[i], ix[i + 1], ix[i + 2]); } g.setIndex(keep); g.translate(-cx, -.02, 0); g.rotateY(-Math.PI / 2); g.scale(.205, .205, .205); return g; })();
  const am = src.arm.mat; am.metalness = 0; am.metalnessMap = null; am.roughness = .82; am.roughnessMap = null; am.color.setRGB(.86, .78, .7);
  const arm = () => new T.Mesh(rod, am), prop = k => { const g = new T.Group(); W.PROP[k].forEach(q => { const m = new T.Mesh(bake(q), q.material); g.add(m); }); return g; };
  const wood = new T.MeshStandardMaterial({ color: '#7a4526', roughness: .55 }), wrap = new T.MeshStandardMaterial({ color: '#3a2417', roughness: .9 }), bone = new T.MeshStandardMaterial({ color: '#d9ccb0', roughness: .6 }), steel = new T.MeshStandardMaterial({ color: '#9aa3a6', roughness: .35, metalness: .85 });
  const barkMap = W.PROP.trunk2[0].material.map.clone(); barkMap.wrapS = barkMap.wrapT = T.RepeatWrapping; barkMap.repeat.set(1, .12); barkMap.needsUpdate = true; wood.map = barkMap; wood.color.set('#d08a5a');
  const rodG = (r0, r1, h, y, m) => { const q = new T.Mesh(new T.CylinderGeometry(r1, r0, h, 12), m); q.position.y = y; return q; };
  const arrow = () => { const g = new T.Group(); const s = new T.Mesh(new T.CylinderGeometry(.006, .006, .78, 8), bone), h = new T.Mesh(new T.ConeGeometry(.017, .07, 4), steel); h.position.y = .42; g.add(s, h); for (let i = 0; i < 3; i++) { const f = new T.Mesh(new T.PlaneGeometry(.035, .12), new T.MeshStandardMaterial({ color: '#c9502e', side: T.DoubleSide, roughness: 1 })); f.position.set(Math.cos(i * 2.1) * .018, -.32, Math.sin(i * 2.1) * .018); f.rotation.y = -i * 2.1; g.add(f); } g.rotation.x = -Math.PI / 2; const o = new T.Group(); o.add(g); return o; };
  const hold = g => { const o = new T.Group(); o.add(g); return o; };
  const make = id => {
    if (id === 'sword') { const g = prop('saber'); g.scale.setScalar(.92); g.rotation.y = 1.57; return g; } if (id === 'fangs') { const g = prop('dagger'), off = m => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; return Math.abs(b.min.x + b.max.x); }; [...g.children].sort((a, b) => off(a) - off(b)).slice(1).forEach(m => g.remove(m)); g.scale.setScalar(1.75); return hold(g); } if (id === 'hammer') { const g = prop('hammer'); g.scale.setScalar(1.3); g.position.y = .02; return hold(g); }
    if (id === 'katana') { const g = prop('katana'); g.scale.setScalar(1.05); g.position.y = .16; g.children.forEach(c => { c.material = c.material.clone(); c.material.emissive = new T.Color('#ff3a08'); c.material.onBeforeCompile = s => { s.uniforms.t = W.time; s.vertexShader = 'varying vec3 lp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlp=position;'); s.fragmentShader = 'uniform float t;varying vec3 lp;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', 'float eg=smoothstep(.0,.12,lp.y);totalEmissiveRadiance=vec3(3.4,.62,.08)*eg*(.55+.45*sin(lp.y*34.-t*7.)*sin(lp.y*13.+t*3.));'); }; }); return hold(g); }
    if (id === 'spear') { const g = new T.Group(); g.add(rodG(.016, .014, 2, .35, wood)); const h = new T.Mesh(new T.ConeGeometry(.055, .3, 4), steel); h.scale.z = .35; h.position.y = 1.48; g.add(h, rodG(.022, .02, .16, 1.28, wrap), rodG(.02, .02, .2, .02, wrap)); return g; }
    const g = new T.Group(), pts = []; for (let i = 0; i <= 20; i++) { const u = i / 10 - 1; pts.push(new T.Vector3(0, u * .72, .3 * u * u - (Math.abs(u) > .8 ? (Math.abs(u) - .8) * .5 : 0))); } const cv = new T.CatmullRomCurve3(pts), tg = new T.TubeGeometry(cv, 60, .03, 10), p = tg.attributes.position, c = new T.Vector3(), n = 11; for (let i = 0; i <= 60; i++) { cv.getPointAt(i / 60, c); const u = Math.abs(i / 30 - 1), k = 1.15 - u * .72; for (let j = 0; j < n; j++) { const q = i * n + j; p.setXYZ(q, c.x + (p.getX(q) - c.x) * k * 1.15, c.y + (p.getY(q) - c.y) * k, c.z + (p.getZ(q) - c.z) * k); } } tg.computeVertexNormals(); g.add(new T.Mesh(tg, wood)); const gr = rodG(.036, .036, .2, 0, wrap); g.add(gr); const sg = new T.BufferGeometry().setFromPoints([pts[0], new T.Vector3(0, 0, .2), pts[20]]); g.string = new T.Line(sg, new T.LineBasicMaterial({ color: '#efe6d2' })); g.string.frustumCulled = false; g.add(g.string); g.tips = [pts[0], pts[20]]; return g;
  };
  return { beast, arm, make, arrow, src };
}
