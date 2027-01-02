// Car bodies, wheels, paint and glass for cars.js. Geometry and textures only, no game logic.
import { THREE, clamp, lerp, smooth, rng, Batch, boxGeo, M } from './core.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, R = rng(7741);

// ---------------------------------------------------------------- body types
// top: body line [z, y] nose to tail. ws/rw: windscreen and rear window [z at the bottom, z at the roof]. ax: axles. doors: seam positions.
export const TYPES = {
  sedan: { L: 4.7, hw: .9, r: .33, ax: [-1.43, 1.4], belt: .93, roof: 1.43, hr: .63, ws: [-.88, -.12], rw: [1.62, .98], pb: .38, doors: [-.78, .38, 1.28],
    top: [[-2.35, .52], [-2.33, .66], [-2.2, .745], [-1.5, .85], [-.9, .925], [0, .94], [1.3, .965], [1.7, .99], [2.2, .97], [2.32, .88], [2.35, .6]] },
  hatch: { L: 3.95, hw: .86, r: .31, ax: [-1.27, 1.25], belt: .95, roof: 1.5, hr: .64, ws: [-.92, -.2], rw: [1.86, 1.42], pb: .42, doors: [-.82, .42, 1.0],
    top: [[-1.975, .54], [-1.95, .7], [-1.8, .79], [-1.3, .88], [-.95, .945], [0, .96], [1.3, .985], [1.85, .97], [1.95, .85], [1.975, .58]] },
  pickup: { L: 5.3, hw: .95, r: .385, ax: [-1.66, 1.6], belt: 1.07, roof: 1.76, hr: .7, ws: [-1.02, -.48], rw: [.66, .5], pb: .5, doors: [-.9, .52], bed: [.8, 2.56],
    top: [[-2.65, .68], [-2.63, .9], [-2.5, .98], [-1.7, 1.03], [-1.05, 1.07], [0, 1.08], [.7, 1.08], [.78, 1.1], [2.58, 1.1], [2.64, 1.06], [2.65, .66]] },
  van: { L: 4.95, hw: .97, r: .345, ax: [-1.68, 1.55], belt: 1.12, roof: 2.08, hr: .82, ws: [-1.78, -1.0], rw: [2.42, 2.3], pb: .05, doors: [-1.12, .05, 1.1], panel: true,
    top: [[-2.475, .62], [-2.45, .84], [-2.3, .96], [-1.85, 1.1], [-1.7, 1.125], [0, 1.13], [2.3, 1.13], [2.44, 1.12], [2.475, .6]] },
};
export const along = (k, z) => { if (z <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (z <= k[i][0]) return lerp(k[i - 1][1], k[i][1], (z - k[i - 1][0]) / (k[i][0] - k[i - 1][0])); return k[k.length - 1][1]; };
const planW = (t, z) => { const a = 1 - clamp((z + t.L / 2) / .6), b = 1 - clamp((t.L / 2 - z) / .5); return t.hw * (1 - .15 * a * a - .08 * b * b); };
function sill(t, z) { let y = .25 + .07 * smooth(t.L / 2 - .5, t.L / 2, Math.abs(z)); for (const a of t.ax) { const d = Math.abs(z - a), q = t.r + .065; if (d < q) y = Math.max(y, t.r + Math.sqrt(q * q - d * d)); } return y; }
// Half cross-section: 7 points from the sill up over the shoulder to the centre line.
function section(t, z) { const w = planW(t, z), yb = sill(t, z), yt = Math.max(along(t.top, z), yb + .05), cr = .035; return [[w * .92, yb], [w * .975, lerp(yb, yt, .3)], [w, lerp(yb, yt, .66)], [w * .985, yt - .075], [w * .93, yt - .01], [w * .5, yt + cr * .8], [0, yt + cr]]; }

// Collects triangles by role (paint, trim, rubber, metal, inner, lamp, red, plate, glass), bends them, then makes geometry.
export class Build {
  constructor() { this.r = {}; this.xf = null; this.v = V(); }
  pts(role, pts, idx, uv) { const r = this.r[role] || (this.r[role] = { p: [], i: [], u: [] }), o = r.p.length / 3; pts.forEach((p, k) => { const v = this.v.set(p[0], p[1], p[2]); if (this.xf) v.applyMatrix4(this.xf); r.p.push(v.x, v.y, v.z); const q = uv ? uv[k] : null; r.u.push(q ? q[0] : 0, q ? q[1] : 0); }); for (const i of idx) r.i.push(o + i); }
  quad(role, a, b, c, d, uv) { this.pts(role, [a, b, c, d], [0, 1, 2, 0, 2, 3], uv); }
  geo(role, g, m) { const p = g.attributes.position, pts = [], v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); pts.push([v.x, v.y, v.z]); } this.pts(role, pts, g.index ? Array.from(g.index.array) : pts.map((_, i) => i)); }
  box(role, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) { this.geo(role, boxGeo, M(x, y, z, sx, sy, sz, rx, ry, rz)); }
  // grid of points g[i][j]; flip turns it inside out
  grid(role, g, flip, skip) { const n = g[0].length, idx = []; for (let i = 0; i + 1 < g.length; i++) for (let j = 0; j + 1 < n; j++) { if (skip && skip(i, j)) continue; const a = i * n + j, b = a + 1, c = a + n, d = c + 1; flip ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); } this.pts(role, g.flat(), idx); }
  // four corners (counter-clockwise from outside) given thickness t inwards; the inside may have another role
  slab(role, a, b, c, d, t, inner = role) { const u = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), w = V(d[0] - a[0], d[1] - a[1], d[2] - a[2]), n = u.cross(w).normalize().multiplyScalar(-t), k = p => [p[0] + n.x, p[1] + n.y, p[2] + n.z], q = [a, b, c, d], s = q.map(k); this.quad(role, a, b, c, d); this.quad(inner, s[3], s[2], s[1], s[0]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(role, q[i], s[i], s[j], q[j]); } }
  // same, mirrored for the left side
  side(sx, role, a, b, c, d, t, inner) { sx > 0 ? this.slab(role, a, b, c, d, t, inner) : this.slab(role, d, c, b, a, t, inner); }
  finish(warp) {
    const out = {}; for (const k in this.r) { const r = this.r[k]; if (warp) for (let i = 0; i < r.p.length; i += 3) { this.v.set(r.p[i], r.p[i + 1], r.p[i + 2]); warp(this.v); r.p[i] = this.v.x; r.p[i + 1] = this.v.y; r.p[i + 2] = this.v.z; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(r.p, 3)); g.setIndex(r.i); g.computeVertexNormals();
      if (k !== 'glass') { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const x = r.p[i * 3], y = r.p[i * 3 + 1], z = r.p[i * 3 + 2], up = Math.abs(n.getY(i)) > .75; r.u[i * 2] = z * .2 + .5 + (x < 0 ? .37 : 0); r.u[i * 2 + 1] = up ? .5 + x * .22 : y * .45; } }
      g.setAttribute('uv', new THREE.Float32BufferAttribute(r.u, 2)); out[k] = g; } return out;
  }
}
// ---------------------------------------------------------------- wheel
export function wheel(b, r, w, seg, flat, sides = [1, -1]) {   // axle along x, centred on 0
  const prof = [[.6, .5], [.68, .52], [.93, .48], [1, .36], [1, -.36], [.93, -.48], [.68, -.52], [.6, -.5]], g = []; const fl = (y, x) => flat && y < -r * .68 ? [-r * .68 + (y + r * .68) * .12, x * 1.25] : [y, x];
  for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, row = []; for (const [q, x] of prof) { const [y, xx] = fl(Math.cos(a) * r * q, x * w); row.push([xx, y, Math.sin(a) * r * q]); } g.push(row); } b.grid('rubber', g, false);
  for (const s of sides) { const disc = [[s * w * .22, 0, 0]], idx = []; for (let i = 0; i < seg; i++) { const a = i / seg * TAU; disc.push([s * w * .3, Math.cos(a) * r * .62, Math.sin(a) * r * .62]); idx.push(0, ...(s < 0 ? [1 + i, 1 + (i + 1) % seg] : [1 + (i + 1) % seg, 1 + i])); } b.pts('trim', disc, idx); }
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; for (const s of sides) b.box('metal', s * w * .36, Math.cos(a) * r * .33, Math.sin(a) * r * .33, .025, r * .6, r * .17, a); } b.box('metal', 0, 0, 0, w * .86, r * .22, r * .22, .78);
}
// ---------------------------------------------------------------- whole car
// o: {drive, door:-1|0|1 open door side, hood:true, smash:0..1, crush:0..1, dents, flat, rand}
export function carGeo(name, o = {}) {
  const t = TYPES[name], b = new Build(), rd = o.rand || R, { L: len, hw, belt, roof, hr } = t, hb = hw * .925, half = len / 2, dz = [t.doors[0], t.doors[1]];
  // stations along the length, tighter round the wheel arches and seams
  let zs = [-half, half, ...t.top.map(q => q[0]), ...t.doors, t.ws[0], t.rw[0], ...(t.bed || [])]; for (let z = -half; z < half; z += o.drive ? .3 : .45) zs.push(z); for (const a of t.ax) { const q = t.r + .065; for (const c of o.drive ? [1.02, .995, .9, .68, .36, 0, -.36, -.68, -.9, -.995, -1.02] : [1.01, .99, .8, .42, 0, -.42, -.8, -.99, -1.01]) zs.push(a + q * c); }
  zs.sort((a, c) => a - c); zs = zs.filter((z, i) => !i || z - zs[i - 1] > (o.drive ? .008 : .005));
  const secs = zs.map(z => section(t, z)), hoodZ = [t.ws[0] - .02, -half + .22];
  for (const s of [1, -1]) b.grid('paint', zs.map((z, i) => secs[i].map(q => [q[0] * s, q[1], z])), s < 0, (i, j) => { const m = (zs[i] + zs[i + 1]) / 2; if (j >= 4 && (m > t.ws[0] && m < t.rw[0] || t.bed && m > t.bed[0] && m < t.bed[1] || o.hood && m < hoodZ[0] && m > hoodZ[1])) return true; return o.door === s && j > 0 && j < 4 && m > dz[0] && m < dz[1]; });
  for (const e of [0, zs.length - 1]) for (let j = 0; j < 6; j++) { const p = secs[e][j], q = secs[e][j + 1], z = zs[e], k = [[p[0], p[1], z], [-p[0], p[1], z], [-q[0], q[1], z], [q[0], q[1], z]]; e ? b.quad('paint', k[1], k[0], k[3], k[2]) : b.quad('paint', ...k); }
  // underbody, arches, seams, handles, sill strips
  b.box('inner', 0, .3, 0, hw * 1.62, .1, len * .9); for (const a of t.ax) b.box('inner', 0, .52, a, hw * 1.66, .42, .86 * (t.r / .33)); if (!o.hood) b.box('inner', 0, .52, (-half + t.ws[0]) / 2, hw * 1.5, .4, t.ws[0] + half - .5);
  const P3 = (s, z, j, out = .004) => { const q = section(t, z)[j]; return [s * (q[0] + out), q[1], z]; };
  for (const s of [1, -1]) { for (const z of t.doors) for (let j = 1; j < 4; j++) { if (o.door === s && z <= dz[1]) continue; const a = P3(s, z - .008, j), c = P3(s, z + .008, j), d = P3(s, z + .008, j + 1), e = P3(s, z - .008, j + 1); s > 0 ? b.quad('rubber', c, a, e, d) : b.quad('rubber', a, c, d, e); }
    for (let i = 0; i + 1 < t.doors.length; i++) if (!(o.door === s && !i)) { const z = t.doors[i + 1] - .16, q = section(t, z); b.box('trim', s * (q[3][0] + .012), q[3][1] - .05, z, .03, .03, .17); }
    b.box('trim', s * hw * .955, .3, (t.ax[0] + t.ax[1]) / 2, .05, .1, t.ax[1] - t.ax[0] - t.r * 2 - .2); { const q = section(t, 0); b.box('trim', s * (hw + .004), lerp(q[1][1], q[2][1], .6), (t.ax[0] + t.ax[1]) / 2, .018, .055, t.ax[1] - t.ax[0] - t.r * 2 - .22); } }
  // nose and tail: bumpers, grille, lamps, plates
  const big = name === 'pickup' || name === 'van', bar = (z0, y, h, dir, role) => { const g = []; for (let i = 0; i <= 8; i++) { const u = [-1, -.94, -.84, -.5, 0, .5, .84, .94, 1][i], x = u * hw * .99, z = z0 - dir * (.03 * u * u + .3 * Math.max(0, (Math.abs(u) - .8) / .2) ** 2); g.push([[x, y - h / 2, z - dir * .12], [x, y - h / 2, z], [x, y - h * .1, z + dir * .03], [x, y + h / 2, z], [x, y + h / 2, z - dir * .12]]); } b.grid(role, g, dir > 0); };
  const bm = big ? 'metal' : 'trim', by = name === 'pickup' ? .52 : .42; bar(-half - .07, by, .2, -1, bm); bar(half + .07, by + .03, .2, 1, bm); bar(-half - .03, .3, .1, -1, 'rubber');
  const fy = along(t.top, -half + .03) - (big ? .1 : .055), lh = big ? .2 : .13; b.box('rubber', 0, fy - .01, -half + .035, hw * .98, lh * .92, .09); for (let i = 0; i < 4; i++) b.box('metal', 0, fy - lh * .42 + i * lh * .27, -half - .012, hw * .95, .012, .012); b.box('metal', 0, fy, -half - .018, .11, .055, .02);
  for (const s of [1, -1]) { b.box('trim', s * hw * .695, fy, -half + .075, hw * .37, lh * 1.16, .13, 0, -s * .17); b.box('lamp', s * hw * .67, fy, -half + .05, hw * .24, lh * .92, .13, 0, -s * .17); b.box('amber', s * hw * .84, fy, -half + .1, hw * .075, lh * .85, .13, 0, -s * .3);
    const ty = along(t.top, half - .05) - (big ? .22 : .12); big ? b.box('red', s * hw * .84, ty, half - .02, hw * .14, .34, .09) : b.box('red', s * hw * .7, ty, half - .035, hw * .42, .12, .09, 0, s * .1); big || b.box('amber', s * hw * .86, ty, half - .045, hw * .1, .122, .09, 0, s * .1);
    b.box('trim', s * (hw + .1), belt + .07, t.ws[0] + .24, .2, .13, .09, 0, s * .2); b.box('metal', s * (hw + .1), belt + .07, t.ws[0] + .29, .16, .1, .012, 0, s * .2); }
  b.box('plate', 0, by + .01, -half - .105, .46, .1, .01); b.box('plate', 0, by + (big ? .03 : .22), half + (big ? .105 : .004), .46, .1, .012); b.box('metal', hw * .55, .22, half - .02, .06, .05, .2);
  // greenhouse
  const sideP = (s, z, y) => [s * lerp(hb, hr, (y - belt) / (roof - belt)), y, z], fz = y => lerp(t.ws[0], t.ws[1], (y - belt) / (roof - belt)), rz = y => lerp(t.rw[0], t.rw[1], (y - belt) / (roof - belt)), yl = belt - .03, yh = roof - .05;
  const pane = (a, c, d, e, hole) => { const w = rd(); if (w < (o.smash || 0) * .45) return; const cr = w < (o.smash || 0), u0 = cr ? .5 : 0; b.quad('glass', a, c, d, e, [[u0 + .01, .01], [u0 + .49, .01], [u0 + .49, .99], [u0 + .01, .99]]); };
  for (const s of [1, -1]) {
    const post = (z0, z1, w0, w1) => b.side(s, 'paint', sideP(s, z1 + w0, yl), sideP(s, z1, yl), sideP(s, z0, yh), sideP(s, z0 + w1, yh), .05, 'inner'); // from the belt (z1) up to the roof (z0)
    post(fz(yh), fz(yl) - .02, .09, .075); b.side(s, 'paint', sideP(s, rz(yl) + .02, yl), sideP(s, rz(yl) - (big ? .1 : .2), yl), sideP(s, rz(yh) - (big ? .08 : .12), yh), sideP(s, rz(yh), yh), .05, 'inner');
    b.side(s, 'paint', sideP(s, rz(yh) + .005, yh - .015), sideP(s, fz(yh) - .01, yh - .015), sideP(s, fz(roof) - .01, roof + .012), sideP(s, rz(roof) + .01, roof + .012), .06, 'inner');
    if (t.panel) { b.side(s, 'paint', sideP(s, rz(yl), yl), sideP(s, t.pb, yl), sideP(s, t.pb, yh), sideP(s, rz(yh), yh), .03, 'inner'); b.side(s, 'trim', sideP(s * 1.006, rz(yl) - .3, 1.5), sideP(s * 1.006, t.pb + .3, 1.5), sideP(s * 1.006, t.pb + .3, 1.53), sideP(s * 1.006, rz(yl) - .3, 1.53), .01); }
    else if (name !== 'pickup') b.side(s, 'trim', sideP(s, t.pb + .1, yl), sideP(s, t.pb, yl), sideP(s, t.pb, yh), sideP(s, t.pb + .08, yh), .045, 'inner');
    const inx = .985, W = (z, y) => sideP(s * inx, z, y), win = (z0l, z1l, z0h, z1h) => s > 0 ? pane(W(z1l, yl), W(z0l, yl), W(z0h, yh), W(z1h, yh)) : pane(W(z0l, yl), W(z1l, yl), W(z1h, yh), W(z0h, yh));
    const pbz = name === 'pickup' ? rz(yl) - .08 : t.pb; if (o.door !== s) win(fz(yl) + .04, pbz, fz(yh) + .05, pbz); if (!t.panel && name !== 'pickup') win(t.pb + .07, rz(yl) - .15, t.pb + .06, rz(yh) - .1);
  }
  const bow = .1, arc = (y, x, z, f) => [x, y, z + f * bow * (1 - (x / hb) ** 2)], scr = (zf, f, c0) => { const q = c0, n = 4, hl = hb * .955, hh = hr * .955; const w = rd(); if (w < (o.smash || 0) * .35) return; const u0 = w < (o.smash || 0) ? .5 : 0; for (let i = 0; i < n; i++) { const a = i / n * 2 - 1, c = (i + 1) / n * 2 - 1, k = [arc(yl, a * hl, zf(yl), f), arc(yl, c * hl, zf(yl), f), arc(yh, c * hh, zf(yh), f * .5), arc(yh, a * hh, zf(yh), f * .5)], uv = [[u0 + .01 + .48 * i / n, .01], [u0 + .01 + .48 * (i + 1) / n, .01], [u0 + .01 + .48 * (i + 1) / n, .99], [u0 + .01 + .48 * i / n, .99]]; f < 0 ? b.quad('glass', k[1], k[0], k[3], k[2], [uv[1], uv[0], uv[3], uv[2]]) : b.quad('glass', ...k, uv); } };
  if (!o.drive) scr(fz, -1); scr(rz, 1);
  const rg = [], rn = []; for (let i = 0; i <= 7; i++) { const k = i / 7, row = [], low = []; for (let j = 0; j <= 8; j++) { const u = j / 8 * 2 - 1, edge = Math.max(0, Math.abs(k * 2 - 1) - .8) * .16, z = lerp(fz(roof) - .03 - .05 * (1 - u * u), rz(roof) + .03 + .04 * (1 - u * u), k), y = roof + .015 + .045 * (1 - u ** 4) - edge; row.push([u * hr * .99, y, z]); low.push([u * hr * .95, y - .055, z]); } rg.push(row); rn.push(low); } b.grid('paint', rg, false); b.grid('inner', rn, true);
  b.slab('paint', [-hr * .97, yh - .02, fz(yh) - .03], [hr * .97, yh - .02, fz(yh) - .03], [hr * .97, roof + .025, fz(roof) - .035], [-hr * .97, roof + .025, fz(roof) - .035], -.05, 'inner'); b.slab('paint', [-hr * .97, yh - .02, rz(yh) + .03], [hr * .97, yh - .02, rz(yh) + .03], [hr * .97, roof + .02, rz(roof) + .035], [-hr * .97, roof + .02, rz(roof) + .035], .05, 'inner');
  if (name === 'van') for (const s of [1, -1]) b.box('metal', s * hr * .86, roof + .09, .9, .03, .03, 2.2); if (name === 'pickup') { const [z0, z1] = t.bed; b.box('trim', 0, .68, (z0 + z1) / 2, hw * 1.7, .05, z1 - z0); for (const s of [1, -1]) { b.box('paint', s * hw * .87, .9, (z0 + z1) / 2, .05, .42, z1 - z0); b.box('trim', s * hw * .9, 1.115, (z0 + z1) / 2, .13, .03, z1 - z0); b.box('trim', s * hw * .7, .82, t.ax[1], .28, .24, .8); } b.box('paint', 0, .88, z1 + .02, hw * 1.8, .44, .05); b.box('paint', 0, .88, z0 - .03, hw * 1.8, .44, .05); b.box('paint', 0, .9, rz(yl), hb * 1.9, .5, .05); }
  // inside: seats, dash, door cards
  const cz = t.ws[0], sz = cz + 1.28, sy = belt - .46; b.box('inner', 0, sy - .12, (cz + t.rw[0]) / 2, hb * 1.9, .06, t.rw[0] - cz); b.box('inner', 0, belt - .2, cz + (o.drive ? .02 : .16), hb * 1.9, .34, o.drive ? .1 : .38);
  for (const s of [1, -1]) { b.box('seat', s * .38, sy + .05, sz - .1, .5, .17, .52, -.08); b.box('seat', s * .38, sy + .4, sz + .2, .48, .62, .14, .2); b.box('seat', s * .38, sy + .8, sz + .3, .26, .17, .09, .2); if (o.door !== s) b.box('inner', s * hb * .965, belt - .28, (cz + t.rw[0]) / 2, .05, .5, t.rw[0] - cz - .1); }
  if (!big) { b.box('seat', 0, sy + .05, sz + .78, hb * 1.7, .17, .45); b.box('seat', 0, sy + .36, sz + 1.02, hb * 1.7, .55, .14, .22); b.box('inner', 0, belt - .05, t.rw[0] - .18, hb * 1.85, .05, .5); }
  if (!o.drive) { const g = new THREE.TorusGeometry(.18, .016, 5, 14); b.geo('trim', g, M(-.38, belt - .04, cz + .5, 1, 1, 1, -.4)); }
  // open door, hinged at its front edge
  if (o.door) { const s = o.door, dl = dz[1] - dz[0], a = s * (.8 + rd() * .35), h = V(s * hw * .97, 0, dz[0]); b.xf = new THREE.Matrix4().makeRotationY(a).setPosition(h); const X = s * .02, y0 = .34, D = (z, y, lean = 0) => [X - s * lean, y, z], lx = (y) => (hb - hr) * (y - belt) / (roof - belt);
    b.side(s, 'paint', D(dl, y0), D(0, y0), D(0, belt), D(dl, belt), .075, 'inner'); b.box('trim', X + s * .01, belt - .13, dl - .15, .03, .03, .16); const f0 = fz(yh) - dz[0]; for (const [p, q, r2, k] of [[dl, dl - .05, dl, dl - .05], [.06, 0, f0 + .07, f0]]) b.side(s, 'trim', D(p, belt), D(q, belt), D(k, yh, lx(yh)), D(r2, yh, lx(yh)), .035); b.side(s, 'trim', D(dl, yh - .05, lx(yh)), D(f0, yh - .05, lx(yh)), D(f0, yh, lx(yh)), D(dl, yh, lx(yh)), .035);
    b.box('trim', X + s * .12, belt + .07, .16, .2, .13, .09); b.xf = null; }
  if (o.hood) { const hl = hoodZ[0] - hoodZ[1]; b.box('inner', 0, .5, (hoodZ[0] + hoodZ[1]) / 2, hw * 1.7, .05, hl); b.box('metal', .05, .64, (hoodZ[0] + hoodZ[1]) / 2, .5, .3, .55); b.box('rubber', -.1, .8, (hoodZ[0] + hoodZ[1]) / 2, .3, .06, .4, 0, .3); b.box('trim', .52, .66, hoodZ[0] - .3, .22, .2, .3); b.xf = new THREE.Matrix4().makeRotationX(.95).setPosition(0, belt + .02, hoodZ[0]); b.slab('paint', [-hw * .9, 0, 0], [hw * .9, 0, 0], [hw * .84, 0, -hl], [-hw * .84, 0, -hl], .035, 'inner'); b.xf = null; }
  // dents and crushed roof
  const dents = []; for (let i = 0; i < (o.dents || 0); i++) { const a = rd() * TAU; dents.push([Math.cos(a) * hw, .35 + rd() * .6, Math.sin(a) * half, .1 + rd() * .17, .35 + rd() * .4]); } const cx = (rd() - .5) * .9, cc = lerp(t.ws[1], t.rw[1], .2 + rd() * .6);
  const warp = !o.drive && (v => { const body = v.y > .3; if (body) for (const d of dents) { const g = d[3] * Math.exp(-((v.x - d[0]) ** 2 + (v.y - d[1]) ** 2 + (v.z - d[2]) ** 2) / (d[4] * d[4])); v.x -= Math.sign(d[0]) * g * (.5 + .5 * Math.sin(v.z * 9)) * Math.min(1, Math.abs(v.x) * 3); v.z -= Math.sign(d[2]) * g * Math.abs(d[2]) / half; v.y += g * .25 * Math.sin(v.z * 14 + v.x * 11); } if (o.crush && v.y > belt - .05) { const k = (v.y - belt) * o.crush * (.45 + .55 * Math.exp(-((v.x - cx) ** 2 * 2.2 + (v.z - cc) ** 2 * .8))); v.y -= k; v.x += k * .25; } });
  if (!o.drive) for (const a of t.ax) for (const s of [1, -1]) { const w = new Build(); wheel(w, t.r, .2, 11, o.flat, [s]); const g = w.finish(), m = M(s * (hw - .12), t.r, a, 1, 1, 1, 0, (a < 0 ? o.steer || 0 : 0)).clone(); for (const k in g) b.geo(k, g[k], m); }
  return b.finish(warp);
}
export const ROLE = { trim: 0x202224, rubber: 0x0c0c0d, metal: 0x74777a, inner: 0x121212, seat: 0x2a2622, lamp: 0xb4bbb4, amber: 0x8a4a12, red: 0x6e1212, plate: 0x8e8d7c };
export const PAINT = [0x8a9899, 0xaaa99d, 0x7e3a2e, 0x516770, 0x9c8758, 0x627157, 0x3b4c63, 0xb3b09b, 0x5a5552, 0x788b80, 0x8c5f4a, 0x45474a];
export function addCar(batch, glass, geo, m, paint) { const k = m.clone(); for (const r in geo) r === 'glass' ? glass.add(geo[r], k, 0xffffff) : batch.add(geo[r], k, r === 'paint' ? paint : ROLE[r]); }
export class One extends Batch { bin() { return super.bin(1, 1); } } // everything into a single mesh

// ---------------------------------------------------------------- textures and materials
export const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
export let mBody, mGlass, mCock;
export function materials() {
  const spots = (x, w, h, n, col, r0, r1) => { for (let i = 0; i < n; i++) { const r = R.range(r0, r1), a = R() * w, b = h - R() * R() * h, g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); } };
  const grime = canvas(512, 512, (x, w, h) => { x.fillStyle = '#d8d6d0'; x.fillRect(0, 0, w, h); const g = x.createLinearGradient(0, h, 0, h * .35); g.addColorStop(0, 'rgba(46,38,28,.92)'); g.addColorStop(.5, 'rgba(74,64,50,.5)'); g.addColorStop(1, 'rgba(90,84,70,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); spots(x, w, h, 60, 'rgba(70,62,50,.35)', 10, 70); spots(x, w, h, 46, 'rgba(92,44,20,.8)', 3, 20); spots(x, w, h, 30, 'rgba(40,20,12,.8)', 2, 9); for (let i = 0; i < 240; i++) { const a = R() * w, b = R() * h * .8, l = R.range(20, 130); x.fillStyle = `rgba(${R() < .3 ? '96,50,24' : '50,46,38'},${R.range(.05, .28)})`; x.fillRect(a, b, R.range(1, 4), l); } for (let i = 0; i < 1500; i++) { x.fillStyle = R() < .5 ? 'rgba(20,18,14,.25)' : 'rgba(255,255,250,.14)'; x.fillRect(R() * w, R() * h, R.range(1, 2.5), R.range(1, 2.5)); } x.strokeStyle = 'rgba(235,235,225,.3)'; for (let i = 0; i < 26; i++) { const a = R() * w, b = R() * h; x.beginPath(); x.moveTo(a, b); x.lineTo(a + R.range(-60, 60), b + R.range(-8, 8)); x.stroke(); } }); grime.colorSpace = THREE.SRGBColorSpace;
  const rough = canvas(256, 256, (x, w, h) => { x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, w, h); const g = x.createLinearGradient(0, h, 0, h * .3); g.addColorStop(0, 'rgba(230,230,230,.9)'); g.addColorStop(1, 'rgba(200,200,200,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); spots(x, w, h, 70, 'rgba(240,240,240,.6)', 4, 30); });
  mBody = new THREE.MeshStandardMaterial({ map: grime, roughnessMap: rough, roughness: 1, metalness: .18, vertexColors: true, side: THREE.DoubleSide });
  const gl = canvas(1024, 512, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(30,36,36,.62)'; x.fillRect(0, 0, w, h); for (const o of [0, 512]) { for (let i = 0; i < 90; i++) { const a = o + R() * 512, b = R() * h, r = R.range(20, 90), g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, 'rgba(120,118,104,.12)'); g.addColorStop(1, 'rgba(120,118,104,0)'); x.fillStyle = g; x.fillRect(Math.max(o, a - r), b - r, Math.min(r * 2, o + 512 - a + r), r * 2); } for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(140,136,120,${R.range(.04, .16)})`; x.fillRect(o + R() * 508, R() * h, R.range(1, 4), R.range(20, 160)); } }
    const cx = 790, cy = 210, ray = []; for (let i = 0; i < 26; i++) ray.push(i / 26 * TAU + R.range(-.1, .1)); x.save(); x.beginPath(); x.rect(514, 0, 510, h); x.clip(); x.strokeStyle = 'rgba(206,216,210,.75)'; for (const a of ray) { x.lineWidth = R.range(.8, 2.2); x.beginPath(); x.moveTo(cx, cy); let px = cx, py = cy; for (let d = 0; d < 9; d++) { px += Math.cos(a + R.range(-.16, .16)) * 52; py += Math.sin(a + R.range(-.16, .16)) * 52; x.lineTo(px, py); } x.stroke(); } for (let r = 26; r < 400; r *= 1.38) { x.lineWidth = 1; x.beginPath(); ray.forEach((a, i) => { const q = r * R.range(.86, 1.12); x[i && R() > .12 ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q); }); x.stroke(); } spots(x, 0, 0, 0); x.globalCompositeOperation = 'destination-out'; x.beginPath(); ray.forEach((a, i) => { const q = R.range(34, 105); x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q); }); x.fill(); x.restore(); }); gl.colorSpace = THREE.SRGBColorSpace; gl.wrapS = gl.wrapT = THREE.ClampToEdgeWrapping;
  mGlass = new THREE.MeshStandardMaterial({ map: gl, transparent: true, roughness: .12, metalness: .3, side: THREE.DoubleSide, depthWrite: false });
  mCock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .05, emissive: 0x0b0d0e, side: THREE.DoubleSide });
}

