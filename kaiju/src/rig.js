import * as T from 'three';
// Hand-placed skeletons for the three creatures. Units: 1 = creature height, y up, z forward.
// bone: [name, parent, joint, segments [[a,b,radius]...], keep(x,y,z)]
const L = s => (x) => s > 0 ? x > -.02 : x < .02;
export const RIGS = {
  boss: {
    bones: [
      ['pelvis', null, [0, .5, .1], [[[0, .5, -.02], [0, .6, .28], .2]]],
      ['chest', 'pelvis', [0, .58, .3], [[[0, .6, .32], [0, .7, .46], .17]]],
      ['neck', 'chest', [0, .7, .45], [[[0, .74, .48], [0, .84, .57], .1]]],
      ['head', 'neck', [0, .84, .57], [[[0, .86, .6], [0, .85, .78], .075], [[.05, .95, .5], [-.05, .95, .5], .06], [[.1, .82, .58], [-.1, .82, .58], .03]], (x, y, z) => z > .42 && y > .8],
      ['jaw', 'head', [0, .795, .6], [[[0, .77, .62], [0, .75, .74], .045]], (x, y, z) => z > .585 && y < .805 && y > .7],
      ['tail1', 'pelvis', [0, .5, -.06], [[[0, .49, -.12], [0, .48, -.22], .12]], (x, y, z) => z < .05],
      ['tail2', 'tail1', [0, .48, -.22], [[[0, .48, -.26], [.03, .48, -.4], .09]], (x, y, z) => z < 0],
      ['tail3', 'tail2', [.03, .48, -.4], [[[.04, .49, -.44], [.09, .5, -.56], .07]], (x, y, z) => z < -.2],
      ['tail4', 'tail3', [.09, .5, -.56], [[[.1, .5, -.6], [.2, .55, -.74], .06]], (x, y, z) => z < -.4],
      ...[1, -1].flatMap(s => { const k = s > 0 ? 'L' : 'R', z = s > 0 ? 0 : .22; return [
        ['thigh' + k, 'pelvis', [s * .13, .5, .15 + z * .2], [[[s * .15, .46, .17 + z * .3], [s * .19, .33, .17 + z * .75], .1]], (x, y, q) => x * s > .05 && y < .56 && y > .16],
        ['shin' + k, 'thigh' + k, [s * .2, .29, .15 + z], [[[s * .2, .26, .12 + z], [s * .2, .15, .04 + z], .07]], (x, y, q) => x * s > .05 && y < .36],
        ['foot' + k, 'shin' + k, [s * .2, .12, .03 + z], [[[s * .22, .06, .04 + z], [s * .25, .03, .14 + z], .07]], (x, y, q) => x * s > .05 && y < .18],
        ['arm' + k, 'chest', [s * .15, .6, .4], [[[s * .19, .56, .42], [s * .21, .48, .46], .055]], (x, y, q) => x * s > .12 && y > .36 && q > .3],
        ['hand' + k, 'arm' + k, [s * .21, .48, .47], [[[s * .2, .46, .5], [s * .17, .4, .52], .045]], (x, y, q) => x * s > .08 && y > .34 && y < .54 && q > .42]]; })
    ], legs: ['L', 'R'], ankle: .12
  },
  raptor: {
    bones: [
      ['pelvis', null, [0, .63, .04], [[[0, .63, -.02], [0, .64, .2], .12]]],
      ['chest', 'pelvis', [0, .64, .2], [[[0, .64, .26], [0, .66, .36], .11]]],
      ['neck', 'chest', [0, .7, .4], [[[-.01, .74, .44], [-.03, .84, .53], .06]]],
      ['head', 'neck', [-.03, .86, .54], [[[-.04, .89, .58], [-.09, .86, .76], .055], [[0, .95, .45], [-.02, .9, .5], .05]], (x, y, z) => y > .78],
      ['jaw', 'head', [-.05, .84, .59], [[[-.06, .815, .62], [-.1, .755, .71], .035]], (x, y, z) => z > .58 && y < .835 - (z - .58) * .2],
      ['tail1', 'pelvis', [.02, .65, -.1], [[[.03, .65, -.14], [.11, .66, -.27], .07]], (x, y, z) => z < 0],
      ['tail2', 'tail1', [.12, .66, -.28], [[[.14, .67, -.31], [.26, .68, -.44], .05]], (x, y, z) => z < -.15],
      ['tail3', 'tail2', [.28, .68, -.46], [[[.3, .69, -.48], [.58, .7, -.73], .04]], (x, y, z) => z < -.3],
      ...[1, -1].flatMap(s => { const k = s > 0 ? 'L' : 'R', z = s > 0 ? 0 : .1; return [
        ['thigh' + k, 'pelvis', [s * .09, .6, .06 + z * .3], [[[s * .1, .55, .06 + z * .5], [s * .13, .42, .08 + z], .06]], (x, y) => x * s > .03 && y < .64],
        ['shin' + k, 'thigh' + k, [s * .14, .39, .09 + z], [[[s * .14, .35, .06 + z], [s * .17, .22, -.02 + z], .04]], (x, y) => x * s > .03 && y < .44],
        ['foot' + k, 'shin' + k, [s * .17, .19, -.03 + z], [[[s * .18, .13, -.01 + z], [s * .22, .03, .06 + z], .05]], (x, y) => x * s > .03 && y < .23],
        ['arm' + k, 'chest', [s * .1, .58, .34], [[[s * .13, .55, .36], [s * .19, .48, .4], .035]], (x, y, q) => x * s > .1 && y > .36 && q > .26],
        ['hand' + k, 'arm' + k, [s * .19, .49, .4], [[[s * .2, .45, .41], [s * .2, .4, .41], .035]], (x, y, q) => x * s > .13 && y > .34 && y < .52 && q > .28]]; })
    ], legs: ['L', 'R'], ankle: .19, tailFix: .3
  },
  brute: {
    bones: [
      ['pelvis', null, [0, .68, -.35], [[[0, .66, -.45], [0, .68, -.12], .26]]],
      ['chest', 'pelvis', [0, .7, -.08], [[[0, .7, 0], [0, .72, .2], .26]]],
      ['neck', 'chest', [.02, .72, .28], [[[.03, .72, .32], [.07, .7, .44], .17]], (x, y, z) => z > .15],
      ['head', 'neck', [.08, .7, .44], [[[.09, .68, .48], [.15, .62, .64], .12], [[.17, .78, .6], [.24, .95, .8], .06]], (x, y, z) => z > .3],
      ['tail1', 'pelvis', [0, .66, -.6], [[[0, .62, -.66], [.02, .52, -.86], .1]], (x, y, z) => z < -.5],
      ...[1, -1].flatMap(s => { const k = s > 0 ? 'L' : 'R', a = s > 0 ? .22 : -.25, b = s > 0 ? .29 : -.13; return [
        ['thigh' + k, 'chest', [a, .55, .13], [[[a, .5, .14], [a, .33, .15], .11]], (x, y, q) => x * s > .02 && y < .58 && q > -.15],
        ['shin' + k, 'thigh' + k, [a, .3, .15], [[[a, .26, .16], [a, .12, .17], .09]], (x, y, q) => x * s > .02 && y < .38 && q > -.15],
        ['foot' + k, 'shin' + k, [a, .08, .17], [[[a, .05, .17], [a, .03, .24], .09]], (x, y, q) => x * s > .02 && y < .13 && q > -.15],
        ['thighB' + k, 'pelvis', [b, .52, -.42], [[[b, .47, -.42], [b, .33, -.46], .11]], (x, y, q) => (x - .08) * s > -.02 && y < .56 && q < -.2],
        ['shinB' + k, 'thighB' + k, [b, .3, -.46], [[[b, .26, -.5], [b, .12, -.52], .09]], (x, y, q) => (x - .08) * s > -.02 && y < .38 && q < -.2],
        ['footB' + k, 'shinB' + k, [b, .08, -.51], [[[b, .05, -.5], [b, .03, -.42], .09]], (x, y, q) => (x - .08) * s > -.02 && y < .13 && q < -.2]]; })
    ], legs: ['L', 'BR', 'R', 'BL'], ankle: .08
  }
};
const segD = (x, y, z, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; let t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t); };

export function skin(geo, kind) {
  const R = RIGS[kind], p = geo.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), W = [];
    R.bones.forEach((b, j) => { if (b[4] && !b[4](x, y, z)) return; let w = 0; for (const s of b[3]) w = Math.max(w, 1 / Math.pow(Math.max(.02, segD(x, y, z, s[0], s[1]) / s[2]), 5)); W.push([w, j]); });
    W.sort((a, b) => b[0] - a[0]); const T4 = W.slice(0, 4), S = T4.reduce((s, q) => s + q[0], 0) || 1; T4.forEach((q, k) => { si[i * 4 + k] = q[1]; sw[i * 4 + k] = q[0] / S; });
  }
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new T.BufferAttribute(sw, 4)); return geo;
}

export class Beast {
  constructor(geo, mat, kind, scale) {
    const R = this.R = RIGS[kind]; this.kind = kind; this.scale = scale; this.b = {}; this.root = new T.Group();
    const list = R.bones.map(([name, par, j]) => { const o = new T.Bone(); o.name = name; o.j = j; this.b[name] = o; const q = par && this.b[par]; o.position.set(j[0] - (q ? q.j[0] : 0), j[1] - (q ? q.j[1] : 0), j[2] - (q ? q.j[2] : 0)); (q || this.root).add(o); o.home = o.position.clone(); o.par = q; return o; });
    const m = this.mesh = new T.SkinnedMesh(geo, mat); m.castShadow = true; m.frustumCulled = false; this.root.updateMatrixWorld(true); this.root.add(m); m.bind(new T.Skeleton(list), new T.Matrix4()); this.root.scale.setScalar(scale);
    this.leg = R.legs.map((k, i) => { const h = this.b['thigh' + k], s = this.b['shin' + k], f = this.b['foot' + k], v = (a, b) => [b.j[1] - a.j[1], b.j[2] - a.j[2]], t = v(h, s), q = v(s, f); return { h, s, f, L1: Math.hypot(...t), L2: Math.hypot(...q), r1: Math.atan2(t[1], -t[0]), r2: Math.atan2(q[1], -q[0]), ph: R.legs.length === 4 ? [0, .5, 3.14, 3.64][i] : i * Math.PI }; });
    this.mean = R.legs.length === 2 ? (this.leg[0].f.j[2] + this.leg[1].f.j[2]) / 2 : null; this.p = { pitch: 0, dip: 0, roll: 0, neck: 0, yaw: 0, jaw: 0, arms: 0, tail: 0, lift: 0 }; this.ph = Math.random() * 6; this.t = Math.random() * 9; this.step = 0;
  }
  // s: 0 to 1 how fast it is moving
  pose(dt, s, stride = .16) {
    const b = this.b, p = this.p, boss = this.kind === 'boss', quad = this.leg.length === 4; this.t += dt; const t = this.t, br = Math.sin(t * (boss ? 1.1 : 2.1)); const w = this.w = T.MathUtils.lerp(this.w ?? 0, s, 1 - Math.exp(-8 * dt));
    const old = Math.floor(this.ph / Math.PI); this.ph += dt * w * (boss ? 3 : quad ? 8 : 11); this.step = Math.floor(this.ph / Math.PI) !== old && w > .2 ? 1 : 0; const ph = this.ph, bob = Math.sin(ph * 2) * .012 * w;
    b.pelvis.position.set(b.pelvis.home.x + Math.cos(ph) * .012 * w, b.pelvis.home.y - p.dip + bob + br * .003, b.pelvis.home.z); b.pelvis.rotation.set(p.pitch, Math.sin(ph) * .05 * w, p.roll + Math.cos(ph) * .03 * w);
    b.chest.rotation.set(br * .012 + p.neck * .15, p.yaw * .25 - Math.sin(ph) * .05 * w, 0); b.neck.rotation.set(p.neck * .5 - p.pitch * .45 + br * .02, p.yaw * .4, 0); b.head.rotation.set(p.neck * .4 - p.pitch * .45 - bob * 2, p.yaw * .5, Math.sin(t * .7) * .04); if (b.jaw) b.jaw.rotation.x = p.jaw - .12 + Math.max(0, br) * .05;
    const fix = this.R.tailFix || 0; ['tail1', 'tail2', 'tail3', 'tail4'].forEach((n, i) => { if (b[n]) b[n].rotation.set(-p.pitch * .28 + p.tail * .2 + Math.sin(t * .9 - i) * .03, Math.sin(t * (boss ? .8 : 1.6) + ph * w - i * .75) * (.09 + .07 * w) + fix, 0); });
    for (const k of ['L', 'R']) { if (b['arm' + k]) { b['arm' + k].rotation.set(-p.arms + Math.sin(ph + (k === 'L' ? 0 : 3.14)) * .2 * w + br * .05, 0, 0); b['hand' + k].rotation.x = -p.arms * .5 + br * .06; } }
    // legs: keep feet on the ground whatever the body does
    const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
    for (const l of this.leg) {
      const a = ph + l.ph, parPitch = p.pitch + (l.h.par === b.chest ? b.chest.rotation.x : 0), ry = l.h.j[1] - b.pelvis.j[1], rz = l.h.j[2] - b.pelvis.j[2], hy = b.pelvis.position.y + ry * cp - rz * sp, hz = b.pelvis.position.z + ry * sp + rz * cp; const base = this.mean == null ? l.f.j[2] : T.MathUtils.lerp(l.f.j[2], this.mean - .02, Math.min(1, w * 1.4));
      const ty = l.f.j[1] + Math.max(0, Math.sin(a)) * stride * .55 * w + p.lift * (l === this.leg[0] ? 1 : .0), tz = base + Math.cos(a) * stride * -1 * w; let dy = ty - hy, dz = tz - hz, d = Math.hypot(dy, dz); const m = (l.L1 + l.L2) * .998; if (d > m) d = m; const q = Math.acos(T.MathUtils.clamp((l.L1 * l.L1 + d * d - l.L2 * l.L2) / (2 * l.L1 * d), -1, 1)), th = Math.atan2(dz, -dy), a1 = th + q, ky = -Math.cos(a1) * l.L1, kz = Math.sin(a1) * l.L1, n = d / Math.hypot(dy, dz), a2 = Math.atan2(dz * n - kz, -(dy * n - ky));
      const r1 = -(a1 - l.r1), r2 = -(a2 - l.r2); l.h.rotation.x = r1 - parPitch; l.s.rotation.x = r2 - r1; l.f.rotation.x = -r2 + Math.max(0, Math.sin(a)) * .5 * w;
    }
  }
}
