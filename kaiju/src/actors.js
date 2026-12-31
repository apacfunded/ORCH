import * as T from 'three';
import { part, bone, lump, toon, B, C, S, K } from './world.js';

export const WEAPONS = [
  { id: 'sword', name: 'Field Sword', dmg: 12, rate: .42, reach: 3.2, arc: 1.5, cost: 0, lvl: 1, color: '#e9f2ec', note: 'Steady and reliable' },
  { id: 'fangs', name: 'Skitter Fangs', dmg: 9, rate: .23, reach: 2.9, arc: 1.4, cost: 120, lvl: 2, color: '#7be0c3', note: 'Fastest hits in the shop' },
  { id: 'spear', name: 'Pylon Spear', dmg: 21, rate: .45, reach: 4.8, arc: .8, cost: 240, lvl: 3, color: '#ffc440', note: 'Long reach, stay safe' },
  { id: 'hammer', name: 'Wrecking Hammer', dmg: 48, rate: .82, reach: 3.9, arc: 2.6, cost: 420, lvl: 4, color: '#ff8a4c', note: 'Slow, hits everything around' },
  { id: 'cannon', name: 'Flare Cannon', dmg: 24, rate: .4, reach: 26, arc: 0, cost: 650, lvl: 5, color: '#ff5a36', note: 'Shoots from far away' },
  { id: 'cleaver', name: 'Kaiju Cleaver', dmg: 66, rate: .56, reach: 4.6, arc: 2, cost: 1300, lvl: 8, color: '#ff4b26', note: 'Cut from a fallen giant' },
];
export const ARMOR = [
  { name: 'Canvas Jacket', cut: 0, cost: 0 },
  { name: 'Plated Vest', cut: .18, cost: 160 },
  { name: 'Shellguard', cut: .34, cost: 480 },
  { name: 'Basalt Suit', cut: .48, cost: 1100 },
];

export function makeWeapon(id, mat) {
  const p = {
    sword: () => [part(C(.05, .05, .4, 6), '#5b3a2a', [0, 0, 0]), part(B(.42, .08, .14), '#ffc440', [0, .22, 0]), part(B(.17, 1.25, .05), '#dfe9e8', [0, .88, 0]), part(K(.12, .3, 4), '#dfe9e8', [0, 1.64, 0], [0, .78, 0], [1, 1, .4], true), part(B(.05, 1.1, .07), '#9db4b6', [0, .84, 0])],
    fangs: () => [part(C(.06, .06, .4, 6), '#2f6f6b', [0, 0, 0]), part(K(.16, 1.1, 5), '#f3e9d6', [.06, .72, 0], [0, 0, -.14], [1, 1, .6], true), part(K(.1, .7, 5), '#7be0c3', [-.14, .5, 0], [0, 0, .25], [1, 1, .6], true), part(K(.12, .8, 5), '#f3e9d6', [.04, -.55, 0], [0, 0, Math.PI + .14], [1, 1, .6], true)],
    spear: () => [part(C(.05, .05, 2.6, 6), '#6b4a35', [0, .5, 0]), part(C(.09, .09, .2, 8), '#e2472b', [0, 1.7, 0]), part(K(.17, .85, 4), '#ffc440', [0, 2.2, 0], [0, .78, 0], [1, 1, .45], true), part(B(.5, .07, .07), '#9db4b6', [0, 1.82, 0])],
    hammer: () => [part(C(.06, .07, 1.9, 6), '#6b4a35', [0, .45, 0]), part(B(.62, .62, 1.15), '#8a979a', [0, 1.45, 0]), part(B(.7, .7, .18), '#ff8a4c', [0, 1.45, .5]), part(B(.7, .7, .18), '#ff8a4c', [0, 1.45, -.5]), part(C(.1, .1, .8, 6), '#4c5659', [0, 1.45, 0])],
    cannon: () => [part(C(.18, .22, 1.3, 10), '#4c5d62', [0, .6, 0]), part(C(.27, .2, .3, 10), '#ff5a36', [0, 1.35, 0]), part(C(.14, .14, .1, 10), '#ffd86a', [0, 1.52, 0]), part(B(.16, .4, .3), '#5b3a2a', [0, .1, -.25]), part(C(.12, .12, .5, 8), '#ffc440', [.26, .5, 0])],
    cleaver: () => [part(C(.07, .07, .7, 6), '#3a2a2c', [0, 0, 0]), part(lump(1, .12, 4), '#4a3d42', [.14, 1.15, 0], [0, 0, 0], [.42, .95, .12], true), part(K(.2, .7, 4), '#4a3d42', [.12, 2.05, 0], [0, 0, -.2], [1.3, 1, .4], true), part(lump(1, .1, 9), '#ff5a2a', [.42, 1.15, 0], [0, 0, 0], [.16, .85, .06], true), part(K(.1, .4, 4), '#f3e9d6', [-.25, .7, 0], [0, 0, 1.2], 1, true), part(K(.1, .4, 4), '#f3e9d6', [-.27, 1.3, 0], [0, 0, 1.2], 1, true)],
  }[id]();
  const m = bone(p, mat, .025), g = new T.Group(); g.add(m); m.rotation.x = Math.PI / 2; return g;
}

export function makeHero() {
  const mat = toon({ emissive: 0x000000 }), root = new T.Group(), hips = new T.Group(); root.add(hips); hips.position.y = .82;
  const torso = bone([
    part(C(.34, .4, .72, 10), '#f1e4c8', [0, .38, 0]), part(C(.41, .41, .14, 10), '#6b4a35', [0, .04, 0]), part(B(.16, .12, .06), '#ffc440', [0, .04, .4]),
    part(B(.5, .6, .28), '#2f6f6b', [0, .42, -.38]), part(C(.12, .12, .5, 8), '#e2472b', [0, .8, -.4], [0, 0, 1.57]), part(B(.07, .66, .06), '#6b4a35', [.2, .4, .33], [-.08, 0, 0]), part(B(.07, .66, .06), '#6b4a35', [-.2, .4, .33], [-.08, 0, 0])], mat, .03);
  hips.add(torso);
  const head = bone([
    part(S(.4, 16, 12), '#eebb94', [0, .28, .02]), part(new T.SphereGeometry(.46, 16, 8, 0, 6.3, 0, 1.45), '#2a8f8a', [0, .32, 0]), part(C(.49, .49, .07, 16), '#226f6c', [0, .35, .03]),
    part(B(.6, .2, .1), '#33464b', [0, .5, .38], [-.35, 0, 0]), part(S(.12, 10, 8), '#ffc440', [.15, .52, .42], [0, 0, 0], [1, .8, .5]), part(S(.12, 10, 8), '#ffc440', [-.15, .52, .42], [0, 0, 0], [1, .8, .5]),
    part(S(.05, 8, 6), '#22292b', [.14, .24, .39]), part(S(.05, 8, 6), '#22292b', [-.14, .24, .39]), part(K(.1, .4, 6), '#e2472b', [0, .86, -.05], [-.4, 0, 0])], mat, .03);
  head.position.y = .84; torso.add(head);
  const scarf = bone([part(new T.TorusGeometry(.3, .11, 6, 14), '#e2472b', [0, 0, 0], [1.57, 0, 0])], mat, .02); scarf.position.y = .84; torso.add(scarf);
  const tail = []; let par = torso; for (let i = 0; i < 3; i++) { const s = bone([part(B(.24 - i * .03, .06, .42), '#e2472b', [0, 0, -.2])], mat, .015); s.position.set(i ? 0 : .12, i ? 0 : .86, i ? -.38 : -.26); par.add(s); par = s; tail.push(s); }
  const arm = s => { const a = bone([part(C(.13, .12, .56, 8), '#f1e4c8', [0, -.24, 0]), part(S(.16, 10, 8), '#f1e4c8', [0, .02, 0]), part(S(.15, 10, 8), '#6b4a35', [0, -.58, 0])], mat, .025); a.position.set(s * .46, .68, 0); torso.add(a); return a; };
  const leg = s => { const l = bone([part(C(.16, .15, .5, 8), '#3b4f55', [0, -.2, 0]), part(B(.27, .3, .42), '#6b4a35', [0, -.62, .06])], mat, .025); l.position.set(s * .2, 0, 0); hips.add(l); return l; };
  const h = { root, hips, torso, head, tail, mat, armL: arm(1), armR: arm(-1), legL: leg(1), legR: leg(-1), wmat: toon() };
  h.hand = new T.Group(); h.hand.position.y = -.6; h.armR.add(h.hand);
  h.setWeapon = id => { h.hand.clear(); h.hand.add(makeWeapon(id, h.wmat)); };
  return h;
}

const cache = {};
export function makeMob(kind) {
  const mat = toon({ emissive: 0x000000 }), root = new T.Group(), body = new T.Group(); root.add(body);
  const defs = {
    skitter: () => [[
      part(new T.SphereGeometry(.7, 10, 6, 0, 6.3, 0, 1.57), '#d9583a', [0, .4, 0], [0, 0, 0], [1.15, .95, 1], true), part(C(.78, .6, .22, 10), '#f0d6a8', [0, .34, 0]),
      part(S(.13), '#fff8e8', [.22, .92, .5]), part(S(.13), '#fff8e8', [-.22, .92, .5]), part(S(.07), '#22292b', [.22, .94, .61]), part(S(.07), '#22292b', [-.22, .94, .61]),
      ...[-1, 1].flatMap(s => [-.4, 0, .4].map(z => part(C(.06, .04, .6, 5), '#a83f28', [s * .86, .22, z], [0, 0, s * .8])))
    ], [part(lump(1, .1, 2), '#e8694a', [.72, .4, .6], [0, 0, 0], [.27, .24, .38], true), part(lump(1, .1, 3), '#e8694a', [-.72, .4, .6], [0, 0, 0], [.27, .24, .38], true)]],
    spitter: () => [[
      part(S(.6, 12, 10), '#3f8f7d', [0, .95, 0], [0, 0, 0], [.9, 1.15, .9]), part(S(.44, 12, 8), '#d6e8a0', [0, .8, .26], [0, 0, 0], [.9, 1, .7]), part(C(.18, .28, .3, 8), '#ff7a4c', [0, 1.2, .56], [1.4, 0, 0]),
      part(S(.12), '#fff8e8', [.28, 1.5, .34]), part(S(.12), '#fff8e8', [-.28, 1.5, .34]), part(S(.06), '#22292b', [.28, 1.5, .45]), part(S(.06), '#22292b', [-.28, 1.5, .45]),
      part(K(.12, .5, 5), '#ffc440', [0, 1.8, 0]), part(K(.1, .4, 5), '#ffc440', [0, 1.55, -.42], [-.8, 0, 0]), part(B(.28, .3, .46), '#2f6f62', [.3, .15, .08]), part(B(.28, .3, .46), '#2f6f62', [-.3, .15, .08])
    ], []],
    brute: () => [[
      part(lump(1, .1, 3), '#6a6f8c', [0, 1.7, 0], [0, 0, 0], [1.25, 1.1, .95], true), part(lump(1, .22, 7), '#4a4d5e', [0, 2.3, -.4], [0, 0, 0], [1.2, .7, .8], true), part(lump(1, .08, 5), '#8b90ab', [0, 1.95, .85], [0, 0, 0], [.55, .5, .45], true),
      part(S(.09), '#ffc440', [.2, 2.05, 1.27]), part(S(.09), '#ffc440', [-.2, 2.05, 1.27]), part(K(.13, .6, 5), '#f3e9d6', [.4, 2.5, .9], [.3, 0, -.4]), part(K(.13, .6, 5), '#f3e9d6', [-.4, 2.5, .9], [.3, 0, .4]),
      part(C(.3, .36, .9, 7), '#5a5f7a', [.5, .45, 0]), part(C(.3, .36, .9, 7), '#5a5f7a', [-.5, .45, 0])
    ], [part(C(.26, .3, 1.3, 7), '#6a6f8c', [1.35, 1.2, .3], [-.2, 0, .1]), part(C(.26, .3, 1.3, 7), '#6a6f8c', [-1.35, 1.2, .3], [-.2, 0, -.1]), part(lump(1, .15, 4), '#4a4d5e', [1.4, .5, .5], [0, 0, 0], .52, true), part(lump(1, .15, 6), '#4a4d5e', [-1.4, .5, .5], [0, 0, 0], .52, true)]]
  };
  const c = cache[kind] ||= (() => { const [a, b] = defs[kind](), m = toon(); return [bone(a, m, .035), b.length ? bone(b, m, .035) : null]; })();
  const mk = src => { const m = src.clone(true); m.material = mat; body.add(m); return m; };
  mk(c[0]); const claws = c[1] ? mk(c[1]) : null;
  return { root, body, claws, mat };
}

export function makeBoss() {
  const mat = toon({ emissive: 0x000000 }), glow = new T.MeshBasicMaterial({ vertexColors: true }), R = '#4d5561', R2 = '#5f6875', D = '#363b46', H = '#ff6a2a', Bn = '#f0ddb8';
  const root = new T.Group(), pel = new T.Group(); pel.position.y = 6; root.add(pel);
  const I = .13;
  const vent = (x, y, z, s, rx) => [part(C(.45 * s, 1.1 * s, 1.7 * s, 7), D, [x, y, z], [rx, 0, 0], 1, true)];
  const vs = [[0, 8.6, -3.6, 1.7, -.5], [2.6, 7, -3.4, 1.3, -.7], [-2.6, 7, -3.4, 1.3, -.7], [0, 4.8, -4.6, 1.4, -1], [2.2, 3.6, -3.9, 1, -1.1], [-2.2, 3.6, -3.9, 1, -1.1]];
  const torso = bone([
    part(lump(2, .07, 2), R, [0, 5.4, 0], [0, 0, 0], [5, 4.7, 4], true), part(lump(2, .07, 5), R2, [0, 1.6, .2], [0, 0, 0], [3.7, 3.6, 3.2], true),
    part(lump(2, .16, 8), D, [0, 6, -2.2], [0, 0, 0], [4.7, 4.6, 3], true), part(lump(1, .12, 3), R2, [4.3, 7.6, 0], [0, 0, 0], [2.3, 1.9, 2.1], true), part(lump(1, .12, 6), R2, [-4.3, 7.6, 0], [0, 0, 0], [2.3, 1.9, 2.1], true),
    ...[0, 1, 2].flatMap(i => [-1, 1].map(s => part(lump(1, .06, i + 2), '#c9a27a', [s * 1.25, 2.2 + i * 1.75, 3.0 + i * .42], [-.15, 0, 0], [1.3, .82, .62], true))),
    ...vs.flatMap(v => vent(...v))], mat, I);
  pel.add(torso);
  const vents = new T.Mesh(bone([...vs.map(([x, y, z, s, rx]) => part(S(.5 * s, 8, 6), H, [x, y + Math.cos(rx) * .75 * s, z + Math.sin(rx) * .75 * s])), part(lump(1, .1, 1), '#ffb347', [0, 4.9, 4.05], [0, 0, 0], [.9, 1.2, .5], true)], glow, 0).geometry, glow); torso.add(vents);
  const head = new T.Group(); head.position.set(0, 8.4, 3); torso.add(head);
  const skull = bone([
    part(lump(2, .06, 4), R2, [0, .9, 1.1], [0, 0, 0], [2.4, 1.9, 2.3], true), part(lump(1, .1, 7), D, [0, 1.95, 2.3], [.25, 0, 0], [1.9, .42, .9], true), part(lump(1, .06, 3), '#737d8b', [0, .3, 2.7], [0, 0, 0], [1.7, .95, 1.2], true),
    part(K(.6, 5, 7), Bn, [2, 3.6, .8], [.35, 0, -.55], 1, true), part(K(.6, 5, 7), Bn, [-2, 3.6, .8], [.35, 0, .55], 1, true), part(K(.42, 2.4, 6), Bn, [0, 3, 2.3], [.7, 0, 0], 1, true), part(K(.35, 1.8, 6), Bn, [2.5, 1.2, .6], [0, 0, -1.3], 1, true), part(K(.35, 1.8, 6), Bn, [-2.5, 1.2, .6], [0, 0, 1.3], 1, true),
    ...[-1.1, -.4, .4, 1.1].map(x => part(K(.2, .7, 5), Bn, [x, -.55, 3.3], [Math.PI, 0, 0], 1, true))], mat, I);
  const eyes = bone([[1, 1.15, 3.05, .3], [-1, 1.15, 3.05, .3], [1.65, 1.35, 2.55, .2], [-1.65, 1.35, 2.55, .2]].map(([x, y, z, s]) => part(S(s, 8, 6), '#ffd45e', [x, y, z])), glow, 0); head.add(skull, eyes);
  const jaw = bone([part(lump(1, .06, 2), R, [0, -.4, 1.5], [0, 0, 0], [1.6, .65, 1.7], true), ...[-1.1, -.55, 0, .55, 1.1].map(x => part(K(.18, .65, 5), Bn, [x, .15, 2.7], [0, 0, 0], 1, true))], mat, I); jaw.position.set(0, -.5, .4); head.add(jaw);
  const mouth = new T.Object3D(); mouth.position.set(0, -.2, 4); head.add(mouth);
  const arm = s => {
    const u = new T.Group(); u.position.set(s * 5, 7.4, .3); torso.add(u);
    u.add(bone([part(lump(1, .08, 4), R, [0, -2.3, 0], [0, 0, 0], [1.5, 2.8, 1.5], true)], mat, I));
    const f = new T.Group(); f.position.y = -4.4; u.add(f);
    f.add(bone([part(lump(2, .08, 6), R2, [0, -2.1, 0], [0, 0, 0], [1.95, 2.9, 1.9], true), part(lump(1, .16, 9), D, [s * .7, -1.6, -.4], [0, 0, 0], [1.7, 2.1, 1.7], true), part(lump(1, .1, 2), R, [0, -4.7, .2], [0, 0, 0], [2, 1.4, 1.9], true), ...[-1, 0, 1].map(i => part(K(.38, 1.3, 5), Bn, [i * 1, -5.2, 1.7], [1.9, 0, 0], 1, true)), part(K(.6, 2.4, 5), Bn, [s * 1.7, .2, -.8], [-.5, 0, -s * .8], 1, true)], mat, I));
    return { u, f };
  };
  const leg = s => { const l = bone([part(lump(1, .08, 3), R, [0, -1.6, 0], [0, 0, 0], [1.9, 2.7, 1.9], true), part(lump(1, .1, 5), D, [0, -4.9, .5], [0, 0, 0], [2, 1.2, 2.3], true), ...[-1, 0, 1].map(i => part(K(.4, 1.2, 5), Bn, [i * 1.1, -5.3, 2.6], [1.7, 0, 0], 1, true))], mat, I); l.position.set(s * 2.5, 0, 0); pel.add(l); return l; };
  const tails = []; let par = pel; for (let i = 0; i < 4; i++) { const k = 1 - i * .2, t = bone([part(lump(1, .12, i + 3), i % 2 ? R : D, [0, 0, -1.5 * k], [0, 0, 0], [1.6 * k, 1.4 * k, 2.1 * k], true), part(K(.45 * k, 1.8 * k, 5), Bn, [0, 1.6 * k, -1.5 * k], [-.4, 0, 0], 1, true)], mat, I); t.position.set(0, i ? 0 : .4, i ? -2.6 * (k + .2) : -2.4); par.add(t); par = t; tails.push(t); }
  return { root, pel, torso, head, jaw, mouth, mat, glow, armL: arm(1), armR: arm(-1), legL: leg(1), legR: leg(-1), tails };
}
