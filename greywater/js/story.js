// Chapter engine for THE ALL CLEAR. Chapters are plain async functions that wait on GAME time, so pausing, dying and restarting are safe.
import { THREE, G, clamp, damp, angDiff } from './core.js';
import { Beast } from './beast.js';
import { template, DEFS } from './director.js';
import { LINES, NOTES, NAMES, RULES, CHAPTERS } from './script.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), a = V(), b = V();
let gen = 0, waits = [], trig = [], acts = [], ticks = [], actors = [], mods = {}, cur = null, talk = null, look = null, undo = [];
const SAVE = 'greywater-story'; export const save = { chapter: 1, done: [], keys: {}, endings: [] }; try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE) || '{}')); } catch { }
const store = () => { try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { } };
const ui = () => G.ui || {}, d2 = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

export const S = G.S = {
  save, LINES, NOTES, get chapter() { return cur?.n; }, get checkpointId() { return S._cp; }, flags: {},     // flags live for one chapter attempt; save.keys (S.keep) for the whole story
  // ---- time ---- (all resolve in game time; after death or restart old ones simply never resolve)
  wait: s => new Promise(r => waits.push({ t: s, r })),
  until: (fn, max = 1e9) => new Promise(r => waits.push({ fn, max, t: 0, r })),            // resolves true, or false after max seconds
  tick: fn => { ticks.push(fn); return () => { ticks = ticks.filter(f => f !== fn); }; },    // fn(dt) every frame; returns a stopper
  onEnd: fn => { undo.push(fn); },                                                           // cleanup when the chapter ends or restarts
  // ---- talking and reading ----
  // Say a line by id. Lines queue. Resolves when it has been said. opts: {pos (world source), loud, cut:true interrupts}
  say(id, o = {}) { const l = LINES[id]; if (!l) { console.error('no line ' + id); return S.wait(.1); } if (o.cut) talk = null; const g = gen, prev = talk; const p = (async () => { if (prev) await prev; if (g !== gen) return new Promise(() => { }); let t = G.voice ? G.voice(id, { via: l.via, pos: o.pos, loud: o.loud }) : 0; if (!(t > 0)) t = 1.1 + l.text.length * .055; ui().subtitle?.(NAMES[l.who], l.text, t + .4, l.who, id); await S.wait(t + (o.gap ?? .35)); })(); talk = p; return p; },
  async talk(...ids) { for (const i of ids) await S.say(i); },
  hush() { talk = null; G.voiceStop?.(); ui().subtitle?.(null); },
  async note(id) { const n = NOTES[id]; G.sfx('ui', null, {}); S.freeze(true); if (n.vo) G.voice?.(n.vo, { via: 'near' }); await (ui().note ? ui().note(n) : S.wait(2)); S.freeze(false); save.keys['note_' + id] = true; store(); },
  rule(id) { if (save.keys['rule_' + id] || !RULES[id]) return; save.keys['rule_' + id] = true; store(); ui().rule?.(RULES[id]); },
  keep(k, v = true) { save.keys[k] = v; store(); }, has: k => !!save.keys[k],
  // ---- goals ---- text is one short plain sentence. pos = Vector3/{x,z} marker on the compass, or null
  goal(text, pos = null, name = 'Here') { G.objective = text; G.markers = pos ? [{ pos, name }] : []; },
  mark(pos, name, col) { (G.markers ||= []).push({ pos, name, col }); },
  // ---- world hooks ----
  // Fire once when the player enters. where: {x,z,r} or {x0,x1,z0,z1}
  trigger(where, run, { repeat = false } = {}) { const t = { where, run, repeat }; trig.push(t); return t; },
  enter: where => new Promise(r => trig.push({ where, run: r })),
  // Something to use. Resolves when done. opts {r, hold, priority, when:()=>bool}
  use: (pos, label, o = {}) => new Promise(r => acts.push({ pos, label, r: o.r || 2.4, hold: o.hold || 0, priority: o.priority ?? 5, when: o.when, done: r })),
  drop(list) { if (list === 'triggers') trig = []; if (list === 'uses') acts = []; },
  // ---- the player ----
  put(x, z, yaw = 0, y) { const p = G.player; if (p.car) G.mods.cars.exitCar?.(); p.hidden = null; p.pos.set(x, y ?? G.ground(x, z), z); p.vel.set(0, 0, 0); p.yaw = yaw; p.pitch = 0; },
  freeze(on) { G.frozen = on; },
  lookAt(pos, secs = .6, hold = 0) { look = { pos: pos.isVector3 ? pos : V(pos.x, pos.y ?? 1.6, pos.z), t: secs + hold, k: 3.2 / secs }; return S.wait(secs + hold); },     // turns the camera, player keeps control after
  seeing(pos, r = .8) { G.camera.getWorldDirection(a); b.copy(pos).sub(G.camera.position); return a.dot(b) / (b.length() || 1) > r; },  // is pos near the middle of the screen
  dist: pos => d2(G.player.pos, pos.pos || pos),
  light(on) { G.player.light = on; },
  // ---- checkpoints ---- call at the top of each section; dying restarts the chapter function with S.checkpointId set to the last one
  checkpoint(id) { if (S._cp !== id) { S._cp = id; G.player.hp = 3; ui().saved?.(); } },
  // Sculpt creatures before you need them (one per frame, no hitch). Call early, e.g. while a line plays.
  async preload(...ids) { for (const i of ids) { const d = DEFS.find(q => q.id === i); if (d && !d._tpl) { template(d); await S.wait(.05); } } },
  // Ladder: the player holds forward to climb from y0 to y1 at x,z (facing yaw). Resolves at the top. G.climb.k is progress 0..1.
  climb(x, z, y0, y1, yaw, speed = 1.5) { G.climb = { x, z, y0, y1, y: y0, yaw, speed, k: 0 }; S.onEnd(() => { G.climb = null; }); return S.until(() => G.climb && G.climb.k >= 1).then(() => { G.climb = null; }); },
  // ---- creatures as actors ---- brain: 'puppet' (only moves when told) | 'own' (the design's normal behaviour) | function(b,dt)
  actor(id, { x = 0, y = null, z = 0, yaw = 0, brain = 'puppet', index = 0, scale = 1, up = null, look = true } = {}) {
    const d = DEFS.find(q => q.id === id); if (!d) { console.error('no creature ' + id); return null; } const def = Object.create(d); def.stay = true; def.free = true; const B = new Beast(template(d), def); B.index = index; B.scale = scale; B.story = true; B.hunting = false; if (up) B.up.copy(up);
    if (brain === 'own') d.spawn(B); else if (d.init) d.init(B); B.place(x, y ?? G.ground(x, z), z); B.yaw = yaw; B.brain = brain; B.goalP = null;
    def.think = (q, dt) => { if (look && q.brain !== 'own') q.target.copy(G.camera.position); if (q.brain === 'own') return d.think(q, dt); q.vel.set(0, 0, 0); if (typeof q.brain === 'function') q.brain(q, dt); if (q.path) follow(q, dt); d.anim?.(q, dt); };
    G.beasts.push(B); actors.push(B); return B;
  },
  // Walk a puppet through points [{x,z}]. Resolves on arrival. opts {speed, turn, face:true}
  walk(B, pts, speed = 1.5, o = {}) { return new Promise(r => { B.path = { pts: pts.slice(), speed, turn: o.turn ?? 5, face: o.face !== false, fly: !!o.fly, r }; }); },
  stop(B) { B.path = null; },
  gone(B) { const i = G.beasts.indexOf(B); if (i >= 0) { B.def.remove?.(B); B.dispose(); G.beasts.splice(i, 1); } actors = actors.filter(q => q !== B); },
  clear() { for (const q of actors.slice()) S.gone(q); },
  // Scripted chase: follows the PLAYER'S own trail (never cuts corners through walls). Keeps between near and far metres, catches if the player stalls. Resolves when S.endChase(B).
  chase(B, { speed = 5.6, near = 3, far = 16, catchAt = 1.7, dmg = 3, grace = 1.2, fly = false } = {}) { B.hunting = true; B.trail = []; let g = grace; B.path = null; B.brain = (q, dt) => { const p = G.player.pos, L = B.trail; if (!L.length || d2(L[L.length - 1], p) > 1) L.push({ x: p.x, z: p.z, y: p.y }); while (L.length > 1 && d2(L[0], q.pos) < 1.1) L.shift(); const d = d2(q.pos, p); g -= dt; const t = d < 3.5 ? p : L[0] || p; let sp = speed * (d > far ? 1.7 : d < near && G.player.sprint ? .86 : 1); if (g > 0) sp *= .25; a.set(t.x - q.pos.x, 0, t.z - q.pos.z); const l = a.length() || 1; a.multiplyScalar(1 / l); q.vel.copy(a).multiplyScalar(sp); q.pos.addScaledVector(a, Math.min(sp * dt, l)); if (!fly) q.pos.y = damp(q.pos.y, G.ground(q.pos.x, q.pos.z), 10, dt); q.yaw += angDiff(q.yaw, Math.atan2(a.x, a.z)) * (1 - Math.exp(-9 * dt)); q.reach = damp(q.reach, d < 4 ? 1 : 0, 6, dt); if (d < catchAt && g <= 0) S.kill(q, dmg); }; return S.until(() => B.chaseOver); },
  endChase(B) { B.chaseOver = true; B.hunting = false; B.brain = 'puppet'; B.path = null; },
  kill(B, dmg = 3) { if (G.state !== 'play') return; G.forceHurt = true; G.hurt(dmg, B); G.forceHurt = false; },
  ambient(ids) { for (const id of ids) { const d = DEFS.find(q => q.id === id); if (d) S.actor(id, { brain: 'own' }); } },   // far-off colossi and giants that live their own life
  // ---- fear toolbox ----
  // The hit itself. kind: 'loud' | 'sting' | 'silent' | 'low' | 'metal' | 'scream'. Always leave 20+ quiet seconds after one.
  scare(kind = 'loud', { shake = .8, flash = 0, stat = .25 } = {}) { G.sfx('scare_' + kind, null, { loud: 1 }); G.shake = Math.max(G.shake, kind === 'silent' ? 0 : shake); G.staticFx = Math.max(G.staticFx, stat); if (flash) G.flash = flash; G.lastScare = G.t; },
  quiet(on = true, secs = 2) { G.hushTo = on ? 0 : 1; G.hushK = 1 / secs; },             // drains all ambience away: the strongest warning there is
  tension(v) { G.tension = v; },                                                            // 0..1 drives the music and heartbeat bed
  black(on, secs = .4) { ui().fade?.(on ? 1 : 0, secs); return S.wait(secs); },
  sfx: (n, pos = null, o = {}) => G.sfx(n, pos, o),
  night(v) { G.nightTo = v; },
  // ---- places ---- interiors built by sets.js, far away from the city
  async inside(name, x, z, yaw = 0) { await S.black(true, .35); const s = G.sets?.[name]; if (!s) console.error('no set ' + name); G.enterSet?.(name); if (s) S.put(s.at.x + x, s.at.z + z, yaw); await S.wait(.15); S.black(false, .6); return s; },
  async outside(x, z, yaw = 0) { await S.black(true, .35); G.enterSet?.(null); S.put(x, z, yaw); await S.wait(.15); S.black(false, .6); },
  // Fuse box i (0..3) with Teddy's red flare beside it. Resolves when the fuse is fitted.
  box(i, x, z, yaw = 0, { hold = 2, when } = {}) { const bx = G.boxAt(i, x, z, yaw); const p = V(x, 0, z); return S.use(p, 'Fit the fuse', { hold, r: 2.6, when }).then(() => { G.boxLit(i); G.player.fuses = Math.max(G.player.fuses, i + 1); G.sfx('fuse', p, { loud: 1 }); G.shake = Math.max(G.shake, .25); return bx; }); },
  lamps(on, x, z, r = 60) { G.lampsOn?.(on, x, z, r); },                                    // street lamps near x,z come on or die
  choice: opts => { S.freeze(true); return (ui().choice ? ui().choice(opts) : Promise.resolve(opts[0].id)).then(v => { S.freeze(false); return v; }); },
  ending(id, title, text) { if (!save.endings.includes(id)) save.endings.push(id); save.chapter = 1; store(); S.tension(0); G.state = 'won'; ui().ending?.({ id, title, text, endings: save.endings }); },
};
function follow(q, dt) { const P = q.path, t = P.pts[0]; if (!t) { q.path = null; P.r(); return; } a.set(t.x - q.pos.x, P.fly && t.y !== undefined ? t.y - q.pos.y : 0, t.z - q.pos.z); const l = a.length(), s = P.speed * dt; if (l <= s + .02) { q.pos.x = t.x; q.pos.z = t.z; P.pts.shift(); return; } a.multiplyScalar(1 / l); q.vel.copy(a).multiplyScalar(P.speed); q.pos.addScaledVector(a, s); if (!P.fly) q.pos.y = damp(q.pos.y, G.ground(q.pos.x, q.pos.z), 10, dt); if (P.face) q.yaw += angDiff(q.yaw, Math.atan2(a.x, a.z)) * (1 - Math.exp(-P.turn * dt)); }
const inW = w => { const p = G.player.pos; return w.r !== undefined ? Math.hypot(p.x - w.x, p.z - w.z) < w.r : p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1; };

export async function loadStory() { for (const c of CHAPTERS) { try { mods[c.n] = await import('./' + c.file + '.js'); } catch (e) { console.error('chapter ' + c.n + ': ' + e.message); } } }
function wipe() { gen++; for (const f of undo) { try { f(); } catch (e) { console.error(e); } } undo = []; waits = []; trig = []; acts = []; ticks = []; talk = null; look = null; S.clear(); G.lampsReset?.(); G.voiceStop?.(); ui().subtitle?.(null); G.frozen = false; G.markers = []; G.hushTo = 1; G.hushK = 1; G.tension = 0; }
// Start chapter n from the top, or from a checkpoint.
export async function play(n, cp = null) {
  wipe(); const g = gen, c = CHAPTERS[n - 1], m = mods[n]; cur = c; G.story = true; S._cp = cp; S.flags = {}; G.mods.player.resetRun(); G.player.fuses = n - 1 > 3 ? 3 : n - 1; G.player.flares = 3; G.enterSet?.(null); save.chapter = n; store(); G.state = 'play'; ui().screens?.(); ui().fade?.(1, 0);
  if (!m) { ui().say?.('This chapter is missing.'); return; } if (!cp) ui().card?.(`Chapter ${n}`, c.title);
  try { await m.default(S, cp); if (g !== gen) return; if (!save.done.includes(n)) save.done.push(n); store(); if (n < 6 && G.state === 'play') { await S.black(true, 1.2); play(n + 1); } } catch (e) { console.error('chapter ' + n, e); }
}
export const retry = () => play(cur?.n || 1, S._cp);
export function quit() { wipe(); cur = null; G.story = false; G.objective = null; G.enterSet?.(null); }
G.playStory = play; G.retryStory = retry; G.quitStory = quit;
export function updateStory(dt) {
  if (!G.story || G.state !== 'play') return; const p = G.player;
  for (const w of waits.slice()) { w.t += w.fn ? dt : -dt; let r; if (w.fn) { try { r = w.fn(); } catch (e) { console.error(e); r = true; } if (r || w.t > w.max) { waits.splice(waits.indexOf(w), 1); w.r(!!r); } } else if (w.t <= 0) { waits.splice(waits.indexOf(w), 1); w.r(); } }
  for (const t of trig.slice()) { const i = inW(t.where); if (i && !t.was) { if (!t.repeat) trig = trig.filter(q => q !== t); t.run(); } t.was = i; }
  for (const f of ticks.slice()) { try { f(dt); } catch (e) { console.error(e); ticks = ticks.filter(q => q !== f); } }
  for (const u of acts) if ((!u.when || u.when()) && d2(u.pos, p.pos) < u.r + 1) G.interact.push({ pos: u.pos, r: u.r, label: u.label, hold: u.hold, priority: u.priority, run: () => { acts = acts.filter(q => q !== u); u.done(); } });
  if (look) { const e = G.camera.position, L = look; const yw = Math.atan2(-(L.pos.x - e.x), -(L.pos.z - e.z)), pt = Math.atan2(L.pos.y - e.y, Math.hypot(L.pos.x - e.x, L.pos.z - e.z)), k = 1 - Math.exp(-L.k * 1.6 * dt); p.yaw += angDiff(p.yaw, yw) * k; p.pitch += (clamp(pt, -1.3, 1.3) - p.pitch) * k; if ((L.t -= dt) <= 0) look = null; }
  G.hush = damp(G.hush ?? 1, G.hushTo ?? 1, (G.hushK || 1) * 2.5, dt); if (G.nightTo !== undefined) G.night = damp(G.night, G.nightTo, .5, dt);
}
