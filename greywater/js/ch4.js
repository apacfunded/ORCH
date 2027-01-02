// Chapter 4, Three Nights: the shelter, Lull, Teddy, the exchange, Lights Out, the ladder.
import { THREE, G, clamp, lerp, damp, angDiff } from './core.js';
import { V, crawler, light } from './ch3.js';
export const MON = ['lull', 'scuttle', 'periscope'];
const PI = Math.PI, v = V(), w = V(), R = Math.random, UP = V(0, 1, 0);
const TOP = 23.7;                                   // where your boots are at the top of the ladder
const DOORS = [-62, -72, -82, -92];

// ---------------------------------------------------------------- Lull: walks and hums, then stops and breathes, and listens
function lull(S, A, route, at = 0) {
  const p = G.player, b = S.actor('lull', { x: A.x + route[at].x, z: A.z + route[at].z, look: false }); if (!b) return null;
  const L = { b, hum: true, t: 0, i: at, hold: 0, n: 0, calm: 0, look: 0, grace: 0, ears: true, snd: null, mode: 'walk', vol: .9 }; S.onEnd(() => L.snd?.stop?.(.2));
  L.sing = on => { if (on) L.snd = S.sfx('hum_lull', b.pos, { loud: L.vol, dist: 60 }); else { L.snd?.stop?.(.06); L.snd = null; } };
  const say = t => S.goal(t, L.mark?.pos, L.mark?.name);
  b.brain = (q, dt) => {
    if (L.mode === 'chase') return; L.t -= dt; L.calm -= dt; L.grace -= dt; L.look -= dt; const d = Math.hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z), sp = Math.hypot(p.vel.x, p.vel.z);
    if (L.t <= 0) {
      L.hum = !L.hum; L.t = L.hum ? 5.6 : 3.1; L.sing(L.hum); if (!L.hum) { L.grace = .6; S.sfx('breath', q.pos, { loud: 1, dist: 45, pitch: .9 }); }
      if (L.ears) { S.quiet(!L.hum, .35); say(L.hum ? L.goalMove : 'Stop. She is listening.'); }
    }
    q.mem.hum = L.hum ? 1 : 0; q.reach = damp(q.reach, L.look > 0 ? .35 : 0, 3, dt);               // rocking while she hums, head up while she listens
    if (L.look > 0 || !L.hum && d < 9) q.target.copy(G.camera.position); else q.target.set(q.pos.x + Math.sin(q.yaw) * 6, .6, q.pos.z + Math.cos(q.yaw) * 6);
    if (L.ears && L.calm <= 0) {
      const heard = !L.hum && L.grace <= 0 && sp > .45 && d < 30 || p.sprint && sp > 4.5 && d < 20 || L.hum && !p.crouch && sp > 1.5 && d < 3.6;
      if (heard) {
        L.n++; L.calm = 2.4; L.look = 3.5; L.forget = 14; G.shake = Math.max(G.shake, .3); if (L.n > 1) return L.take();
        S.sfx('gasp', q.pos, { loud: 1, pitch: .7, dist: 60 }); L.hum = false; L.grace = 1; L.t = 3.6; L.sing(false); say('She heard you. Do not move.');
      }
      if (d < 1.5) return L.take();
    }
    if (L.n && (L.forget -= dt) < 0) L.n = 0; if (L.ears) S.tension(clamp(.15 + .6 * (1 - d / 22) + L.n * .25));
    // one heave at a time, only while she hums
    q.vel.set(0, 0, 0); if (L.look > 0) { q.yaw += angDiff(q.yaw, Math.atan2(p.pos.x - q.pos.x, p.pos.z - q.pos.z)) * (1 - Math.exp(-1.5 * dt)); return; }
    if (L.hum && (L.hold -= dt) > 0 && L.turn !== undefined) q.yaw += angDiff(q.yaw, L.turn) * (1 - Math.exp(-1.8 * dt)); if (!L.hum || L.hold > 0) return; const g = route[L.i]; v.set(A.x + g.x - q.pos.x, 0, A.z + g.z - q.pos.z); const l = v.length(); if (l < .15) { L.hold = g.hold || 0; L.turn = g.turn; L.i = (L.i + 1) % route.length; return; }
    v.multiplyScalar(1 / l); const k = Math.max(0, Math.sin(q.t * 2.6)), a = angDiff(q.yaw, Math.atan2(v.x, v.z)); q.yaw += a * (1 - Math.exp(-2.6 * dt)); q.vel.copy(v).multiplyScalar(Math.min(l / dt, Math.abs(a) > 1 ? .2 : 1.55 * (.3 + 1.9 * k * k))); q.pos.addScaledVector(q.vel, dt); q.pos.y = G.ground(q.pos.x, q.pos.z);
  };
  // the second time she comes, and she does not let go
  L.take = () => { if (L.mode === 'chase') return; L.mode = 'chase'; L.ears = false; L.sing(false); S.quiet(true, .1); S.tension(1); S.goal(null); S.scare('low', { shake: .8 }); S.sfx('screech', b.pos, { loud: 1, pitch: .6 }); S.chase(b, { speed: 7.6, near: 0, far: 9, catchAt: 1.9, grace: .5 }); };
  return L;
}

// ---------------------------------------------------------------- Lights Out
// The dark is a line that moves down the corridor. Lamps behind it die, the Scuttle ride in it, and touching it is the end.
const half = z => z > -62 ? 1.6 : z > -72 ? 5 : z > -82 ? 4.5 : z > -92 ? 5 : 2.6;
function darkness(S, A, set) {
  const p = G.player, D = { z: 1.5, v: 0, go: false, stop: -99, pack: [], min: 4.3, base: 6.6, hit: false, feet: 0 }, lamps = set.all.filter(l => l.z > -94 && !/^(stairs|teddy|door|climb|sky)/.test(l.name));
  D.spawn = n => { for (let i = 0; i < n; i++) {
    // walls and ceiling too: the whole corridor fills up
    const kind = i % 9, wall = kind === 3 || kind === 7 ? -1 : kind === 4 || kind === 8 ? 1 : 0, roof = kind === 2 || kind === 6, b = crawler(S, A.x + (R() - .5) * 2.4, A.z + D.z + 2 + i * .4, { i }); if (!b) return; const back = .2 + (i * 7 % 14) / 14 * 6 + R() * .6; b.lane = (R() - .5) * 2; D.pack.push(b);
    b.brain = (q, dt) => {
      const lz = q.pos.z - A.z, h = half(lz), want = Math.max(D.z + back, D.stop + .25 + back * .5), sp = clamp((lz - want) * 5, -2, 13), x = wall ? wall * (h - .03) : q.lane * Math.min(h - .4, 2.6), y = wall ? .9 + .8 * Math.sin(i * 2.1 + lz * .3) : roof ? 2.77 : .03;
      if ((q.n -= dt) < 0) { q.n = .2 + R() * .6; q.lane = clamp(q.lane + (R() - .5) * .9, -1, 1); q.off = R() < .3 ? (R() - .5) * 2.4 : 0; if (R() < .22) S.sfx('chitter', q.pos, { loud: .6, pitch: 1 + R() * .6, dist: 30 }); }
      if (wall) q.up.set(-wall, .01, 0).normalize(); else if (roof) q.up.set(.03, -1, 0).normalize(); else q.up.copy(UP);
      const ox = q.pos.x; q.pos.z -= sp * dt; q.pos.x = damp(q.pos.x, A.x + x, 7, dt); q.pos.y = damp(q.pos.y, y, 9, dt); q.vel.set((q.pos.x - ox) / dt, 0, -sp); q.yaw = damp(q.yaw, PI + q.off, 10, dt); q.hunting = D.go;
    };
  } };
  S.tick(dt => {
    const pz = p.pos.z - A.z, gap = D.gap = D.z - pz; if (D.go) { D.v = damp(D.v, clamp(D.base + (gap - 5) * .6, D.min, 12), 3, dt); D.z = Math.max(D.z - D.v * dt, D.stop); }
    for (const l of lamps) if (l.on && !l.dying && l.z > D.z + .4) { l.dying = true; l.die(.35); S.sfx('lamps_out', l.pos, { loud: clamp(1.1 - Math.abs(l.z - pz) / 60, .25, 1), pitch: .95 + R() * .1 }); }
    if (!D.go) return; S.tension(clamp(1.1 - gap / 30, .6, 1)); if ((D.feet -= dt) < 0) { D.feet = 1.6; S.sfx('feet_many', V(A.x, .3, A.z + D.z + 1), { loud: clamp(1.15 - gap / 26, .35, 1), dist: 90 }); } G.shake = Math.max(G.shake, .1 * clamp(1 - gap / 10));
    if (!D.hit && gap < .75 && G.state === 'play') { D.hit = true; let n = D.pack[0], m = 1e9; for (const b of D.pack) { const d = b.pos.distanceTo(p.pos); if (d < m && b.up.y > .5) { m = d; n = b; } } S.kill(n); }
  });
  return D;
}
// A shutter that is always just open enough for somebody who keeps running: its gap follows your distance and never goes back up.
function falling(S, A, set, z, need, rest, from = 2.38) {
  const d = set.doors['s' + -z], p = G.player, f = { d, done: false, gap: from }; d.set(from / d.h);
  S.tick(dt => {
    if (f.done) return; const dist = p.pos.z - A.z - z, want = need + Math.max(0, dist - .9) * .17; f.gap = Math.max(Math.min(f.gap, Math.max(want, f.gap - 1.5 * dt)) - .03 * dt, Math.min(need, .64)); d.set(f.gap / d.h);
    if (dist < 2 && dist > -.7) { if (f.gap < 1.38 && !p.sprint) p.crouch = true; if (f.gap < 1.8) p.eye = Math.min(p.eye, Math.max(.42, f.gap - .5)); } // duck: the camera goes under it
    if (dist > -.75) return; f.done = true; p.crouch = false; p.stamina = Math.min(1, p.stamina + .45); let k = d.k; if (rest) S.sfx('shutter_slam', d.pos, { loud: 1 }); G.shake = Math.max(G.shake, .55);
    const off = S.tick(t => { k = Math.max(rest / d.h, k - 5 * t); d.set(k); if (k <= rest / d.h + .001) { off(); if (!rest) { S.sfx('shutter_slam', d.pos, { loud: 1 }); d.knock(1); } } });
  });
  return f;
}

// ---------------------------------------------------------------- the Periscope in the shaft
function neck(S, A) {
  const b = S.actor('periscope', { x: A.x + 1.35, z: A.z - 99, y: 0, scale: .86, look: false }); if (!b) return null; const N = { b, mode: 'up', near: 0 }, p = G.player, q = b.mem.shaft = { x: A.x + 1.35, z: A.z - 99, y0: -2, y1: 30, head: 31, hx: A.x + 1.75, hz: A.z - 97.9 };
  b.brain = (o, dt) => {
    const py = p.pos.y, low = py - 1.75, under = N.mode === 'below' || N.mode === 'face'; if (N.mode === 'down') { q.head = Math.max(q.head - 9 * dt, low); b.mem.hy = q.head; if (q.head <= low) N.mode = 'below'; }
    if (under) { N.near = damp(N.near, N.mode === 'face' ? 1 : 0, 16, dt); q.head = lerp(low, G.camera.position.y - 1.42, N.near); if (N.near > .02) b.mem.hy = q.head; } if (N.mode === 'gone') q.head = low - 7;
    q.hx = damp(q.hx, A.x + (under ? .1 : 1.75), under ? 1.6 : 3, dt); q.hz = damp(q.hz, A.z - (N.mode === 'face' ? 99.5 : under ? 99.05 : 97.9), N.mode === 'face' ? 12 : 1.6, dt);
    if (under) b.target.copy(G.camera.position); else b.target.set(q.hx, 90, q.hz);                     // it goes past without looking at you
  };
  return N;
}

// ---------------------------------------------------------------- the chapter
export default async function (S, cp) {
  const p = G.player; await S.black(true, 0); const set = G.enterSet('shelter'), A = set.at, W = (x, y, z) => V(A.x + x, y, A.z + z), pt = (n, y) => { const q = set.pts[n]; return W(q.x, y ?? q.y ?? 1.5, q.z); };
  const go = (x, z, yaw) => S.put(A.x + x, A.z + z, yaw), box = (x0, x1, z0, z1) => ({ x0: A.x + x0, x1: A.x + x1, z0: A.z + z0, z1: A.z + z1 }), last = { pos: pt('door4'), name: 'Last bunk room' };
  // lamps and doors keep their state between attempts: set every one of them
  G.night = .8; S.night(.8); set.doors.entry.set(cp ? 0 : 1); for (const z of DOORS) set.doors['s' + -z].set(1); for (const l of set.all) { l.fx = null; l.dying = false; if (!/^door/.test(l.name)) l.on = true; } set.doorLamps.forEach((l, i) => { if (!l.smashed) l.on = i < 4; });
  const plate = (id, n) => { S.use(pt(n), 'Read the plate', { r: 1.9, priority: 1 }).then(async () => { await S.note(id); await S.wait(.4); plate(id, n); }); }; plate('card1', 'rules1'); plate('card2', 'rules2');
  let bed = 0; S.tick(dt => { if ((bed -= dt) < 0) { bed = 11; for (const n of ['bunk1', 'bunk2', 'bunk3', 'bunk4']) S.sfx('sleepers', pt(n, .6), { loud: .8 }); } });
  // her round: up the corridor to look in on bunk room 1, then bunk room 2, then bunk room 3
  const route = [{ x: 0, z: -33 }, { x: 0, z: -24 }, { x: -.2, z: -10.2, hold: 3.2, turn: PI / 2 }, { x: 0, z: -21 }, { x: -1, z: -22 }, { x: -5.4, z: -22, hold: 5 }, { x: -1, z: -22 }, { x: 0, z: -23 }, { x: 0, z: -33 }, { x: 1, z: -34 }, { x: 5.2, z: -34, hold: 6 }, { x: 1, z: -34 }]; let L = null;
  const wander = (at, vol, ears) => { L = lull(S, A, route, at); L.goalMove = 'Move while she hums.'; L.mark = last; L.vol = vol; L.ears = ears; S.flags.lull = L; return L; };

  if (!cp) {
    go(0, 6, 0); S.goal(null); S.tension(.05); await S.wait(.4); S.black(false, 1.4); await S.wait(1.6); set.doors.entry.close(1.1); await S.wait(1.3); G.shake = .3; S.goal('Find Teddy.', last.pos, last.name); S.preload(...MON);
    let on = true, hum = null; const sing = () => { if (on) { hum = S.sfx('hum_lull', W(0, 1, -38), { loud: .5, dist: 90 }); S.wait(9).then(sing); } }; S.wait(3).then(sing);
    S.trigger(box(-1.6, 1.6, -9, -4.4), async () => { await S.lookAt(W(-1.5, 1.45, -6), .9, .3); await S.say('w4_windows'); S.lookAt(W(-.95, .1, -6), .8, .5); });
    await S.enter(box(-1.6, 1.6, -62, -9.2)); await S.lookAt(W(4, .7, -11.5), .8, .2); await S.say('w4_beds'); await S.enter(box(-1.6, 1.6, -62, -11.4)); on = false; hum?.stop?.(.5); S.flags.walked = true; cp = 'lull';
  }
  if (cp === 'lull') {
    S.checkpoint('lull'); if (!S.flags.walked) { go(0, -12, 0); S.black(false, .8); } await S.preload('lull'); wander(0, .9, false); L.i = 1; L.hum = false; S.goal(null);
    // she crosses under the lamp at the far end, and you learn the rule while she is still far away
    await S.wait(.5); S.lookAt(W(0, 1.2, -33), .9, .8); await S.wait(.9); S.rule('lull'); if (!S.has('met_lull')) { await S.say('r4_lull'); S.keep('met_lull'); } else await S.wait(1); await S.until(() => L.hum && L.t > 2, 9); S.goal('Hide in bunk room 1. Let her go by.', pt('bunk1'), 'Bunk room 1'); L.ears = true; L.calm = .5; L.goalMove = 'Hide. Move only while she hums.'; L.mark = { pos: pt('bunk1'), name: 'Bunk room 1' };
    S.until(() => L.i >= 4, 90).then(() => { L.goalMove = 'Get past. Move while she hums.'; L.mark = last; });
    await S.enter(box(-10, -2, -50.5, -41.5)); if (L.mode === 'chase') return new Promise(() => { }); cp = 'teddy'; S.flags.past = true;
  }
  if (cp === 'teddy') {
    S.checkpoint('teddy'); if (!S.flags.past) { go(-3, -46, PI / 2); S.black(false, .8); await S.preload('lull'); wander(10, .45, false); } L = S.flags.lull; L.ears = false; L.vol = .45; S.tension(.05); S.quiet(false, 2);
    const bedside = pt('teddy'); S.goal('Teddy is in the last bed.', bedside, 'Teddy'); await S.use(pt('teddyBed'), 'Wake Teddy', { r: 2.2, hold: .5 }); S.freeze(true); S.lookAt(pt('teddyFace', .72), .8, 2); await S.wait(.8); await S.say('w4_teddy'); await S.wait(1.6); S.freeze(false); S.goal('He is holding a photo.', bedside, 'Photo');
    await S.use(pt('photo'), 'Take the photo', { r: 2.4 }); S.sfx('paper', null, { loud: .6 }); await S.note('photo'); S.keep('photo'); S.goal(null); await S.wait(2.6); cp = 'phone'; S.flags.met = true;
  }
  if (cp === 'phone') {
    // somewhere a telephone rings
    S.checkpoint('phone'); if (!S.flags.met) { go(-3, -46, -PI / 2); S.black(false, .8); await S.preload('lull'); wander(10, .4, false); } L = S.flags.lull; L.vol = .4; let ringing = true, bell = null; const ring = () => { if (ringing) { bell = S.sfx('phone_ring', pt('headset'), { loud: 1, dist: 70 }); S.wait(4.2).then(ring); } }; ring(); S.goal('Find the telephone.', pt('door5'), 'Exchange');
    await S.enter(box(4.6, 12, -60, -52)); ringing = false; bell?.stop?.(.05); S.tension(0); await S.lookAt(pt('chair', .9), .9, 1); S.goal('Look at the lamps.', pt('lamps'), 'Lamps');
    await S.use(W(10.4, 1.5, -56), 'Look at the lamps', { r: 2.6 }); S.freeze(true); const gold = light(S, A.x + 10.7, 2.2, A.z - 56, 0xffb04a, 2.5, 4); await S.lookAt(W(11.15, 2.5, -58), 1, .6); for (const z of [-57, -56, -55]) { S.sfx('plug', W(11, 2.4, z), { loud: .6 }); await S.lookAt(W(11.15, 2.45, z), .55, .35); } await S.lookAt(W(11.15, 2.5, -54), .6, .7); S.freeze(false);
    S.goal('Read the list.', pt('relief'), 'List'); await S.use(pt('relief'), 'Read the list', { r: 2.5, priority: 7 }); S.sfx('paper', null, { loud: .5 }); await S.note('relief'); S.goal(null); gold.power = 1.2;
    // nobody moves. Let her say it.
    await S.wait(1.8); await S.say('w4_what'); await S.wait(1.8); S.lookAt(pt('headset', 1.05), 2, 2.5); await S.say('r4_clear'); await S.wait(2.2); await S.say('w4_no'); await S.wait(1.8); S.lookAt(pt('chair', .8), 1.6, 2); await S.say('r4_three'); await S.wait(2.6);
    L.sing(false); S.gone(L.b); S.quiet(true, .15); S.tension(0); await S.wait(3.4); cp = 'dark'; S.flags.heard = true;
  }
  if (cp === 'dark') {
    S.checkpoint('dark'); if (!S.flags.heard) { go(3.4, -56, PI / 2); S.black(false, .7); S.quiet(true, .1); } await S.preload(...MON); S.goal('Get out. Back to the stairs.', W(0, 1, -2), 'Stairs'); p.stamina = 1; const shaft = W(0, 1, -97);
    const D = darkness(S, A, set), her = S.actor('lull', { x: A.x, z: A.z - 7.4, yaw: PI, brain: q => { q.mem.hum = 0; } });
    await S.enter(box(-1.6, 1.6, -61, 0)); const t0 = G.t; await S.until(() => p.pos.z - A.z > -31 || G.t - t0 > 13); const from = Math.max(p.pos.z - A.z, -50);
    // the far lamp goes. Then the next one. Then she is not under it any more.
    D.z = -1; await S.lookAt(W(0, 1.5, -7), .5, .6); await S.wait(.7); D.z = -5.5; await S.wait(.45); S.gone(her); await S.wait(.9); D.z = -10; D.spawn(14); S.sfx('crack', W(0, 1, -12), { loud: 1 }); await S.wait(.9);
    for (let z = -14.5; z > from + 15; z -= 4.5) { D.z = z; await S.wait(.5); } D.z = Math.min(D.z, from + 14); await S.wait(.25);
    S.scare('low', { shake: .5 }); S.sfx('screech', W(0, 1, D.z), { loud: 1, pitch: 1.4, dist: 120 }); S.quiet(false, .2); D.stop = -61.6; D.v = 2.5; D.go = true; S.goal('RUN. Stay in the light.', shaft, 'Air shaft'); S.wait(.5).then(() => G.sfx('gasp', null, { loud: .8 })); S.sfx('shutter_up', set.doors.s62.pos, { loud: 1, pitch: .8, dist: 90 });
    const s2 = set.doors.s72, s3 = set.doors.s82; s3.set(0); const f1 = falling(S, A, set, -62, 1.85, .45), f2 = falling(S, A, set, -72, 1.4, 0); await S.until(() => f1.done); D.stop = -71.55; D.v = Math.min(D.v, 3.5); await S.until(() => f2.done);
    // it shuts. Quiet. You think you are safe.
    D.go = false; D.z = -71.4; S.quiet(true, .2); S.tension(.3); S.goal(null); G.sfx('phew', null, { loud: .8 }); await S.wait(.9); S.rule('scuttle'); await S.wait(1.6); S.goal('Lift the shutter.', s3.pos, 'Shutter');
    let sn = 0; const slap = S.tick(dt => { if ((sn -= dt) < 0) { sn = .55 + R() * .6; s2.knock(1); S.sfx('hands_slap', s2.pos, { loud: 1 }); G.shake = Math.max(G.shake, .22); S.tension(.8); } });
    await S.use(W(0, 1, -81.6), 'Lift the shutter', { hold: 2.4, r: 2.4, priority: 8 }); slap(); S.quiet(false, .1); S.sfx('shutter_up', s3.pos, { loud: 1 }); S.scare('metal', { shake: .7 }); let k2 = 0; const bent = S.tick(dt => { k2 = Math.min(.5, k2 + 1.2 * dt); s2.set(k2); if (k2 >= .5) bent(); });
    D.z = -71.6; D.stop = -81.6; D.v = 1.5; D.base = 6; D.go = true; S.goal('Under it. Go.', shaft, 'Air shaft'); const f3 = falling(S, A, set, -82, 1.05, .45, 1.12), f4 = falling(S, A, set, -92, .7, 0, 1.9); await S.until(() => f3.done); D.stop = -91.55; D.base = 6.6; D.z = Math.min(D.z, p.pos.z - A.z + 7); await S.until(() => f4.done);
    D.go = false; D.z = -91.4; S.goal(null); S.tension(.5); S.scare('metal', { shake: .9 }); for (let i = 0; i < 5; i++) S.wait(.25 + i * .55).then(() => { set.doors.s92.knock(1 - i * .15); S.sfx('hands_slap', set.doors.s92.pos, { loud: 1 - i * .15 }); });
    S.lookAt(W(0, .8, -92), .5, .6); await S.wait(3.4); S.quiet(true, 1.2); S.tension(.1); G.sfx('phew', null, { loud: .8 }); await S.wait(2); for (const b of D.pack.splice(0)) S.gone(b); cp = 'shaft'; S.flags.ran = true;
  }
  if (cp === 'shaft') {
    S.checkpoint('shaft'); if (!S.flags.ran) { for (const l of set.all) if (l.z > -92 && !/^door/.test(l.name)) l.on = false; set.doors.s92.set(0); go(0, -93.6, 0); S.black(false, .9); } await S.preload('periscope'); S.quiet(false, 4); S.tension(.15); S.goal('Climb out.', W(0, 1, -99), 'Ladder');
    const N = neck(S, A); await S.use(W(0, 1, -99.3), 'Climb', { r: 2, hold: .2 }); S.goal('Hold forward to climb.'); p.crouch = false; let scared = false, breath = 0, said = 0; const done = S.climb(A.x, A.z - 99.12, .03, TOP, 0, 1.3), step = (n, k, f) => { if (said === n && G.climb.k > k) { said++; f(); } };
    S.tick(dt => {
      const c = G.climb; if (!c || !N) return; step(0, .12, () => S.goal('Keep climbing.')); step(1, .34, () => { S.rule('periscope'); S.sfx('bones', W(1, c.y, -99), { loud: .5 }); });
      step(2, .48, () => { N.mode = 'down'; S.quiet(true, 1.5); S.sfx('drag', W(1.1, c.y + 2, -99), { loud: .9, pitch: .7 }); }); step(3, .62, () => { S.say('r4_eyes'); S.goal('Keep climbing. Do not look down.'); });
      if (N.mode !== 'below') return; if ((breath -= dt) < 0) { breath = 2.7; S.sfx('breath', W(.1, c.y - .6, -98.9), { loud: .95, pitch: .8 }); S.tension(.6); }
      if (scared || p.pitch > -.72) return; // they looked
      scared = true; N.mode = 'face'; c.speed = 0; S.scare('loud', { shake: G.calm ? .4 : 1, stat: .35 }); S.sfx('screech', W(0, c.y, -99), { loud: 1, pitch: .7 }); S.keep('looked_down'); const lit = light(S, A.x - .3, c.y + 1.3, A.z - 98.9, 0xffd9b0, 2.2, 5); S.wait(1.4).then(() => { lit.on = false; }); S.hush(); S.goal(null); const hold = S.tick(dt => { p.pitch = damp(p.pitch, -1.38, 16, dt); p.yaw = damp(p.yaw, 0, 16, dt); });
      S.wait(1.25).then(async () => { hold(); N.mode = 'gone'; c.y = Math.max(c.y - 1.6, 10); S.sfx('hands_slap', null, { loud: .6 }); G.shake = .6; S.lookAt(W(0, c.y + 6, -99.7), .6); await S.wait(.6); c.speed = 1.5; S.quiet(false, 3); S.tension(.3); S.goal('Keep climbing.'); });
    });
    await done; S.goal(null); S.freeze(true); S.sfx('gate', null, { loud: .5 }); await S.black(true, 1.1); S.quiet(true, .5); await S.wait(1.4);
  }
}
