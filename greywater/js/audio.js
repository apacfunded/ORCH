// Playback and mixing. The sounds themselves are sculpted in synth.js, in a worker (or in small time slices when workers are not allowed).
import { THREE, G, clamp, lerp, smooth, los, roadOff, BRIDGE_Z } from './core.js';
import { synth } from './synth.js';
// ------------------------------------------------------------------------------------------------------------------
// PLAYBACK
// ------------------------------------------------------------------------------------------------------------------
const kit = synth(), bank = {}, raw = [], JOBS = [['#long', 0], ['#short', 0], ...kit.jobs]; let ctx = null, A = null, began = false;
const IR = () => G.touch ? 2 : 3.4, irGen = n => n === '#long' ? kit.impulse(24000, IR(), .35, 9) : kit.impulse(24000, .5, .9, 5);
function keep(n, v, sr, data) { if (!ctx) return raw.push([n, v, sr, data]); if (n[0] === '#') return A.setIR(n, sr, data); const b = ctx.createBuffer(1, data.length, sr); b.copyToChannel(data, 0); (bank[n] || (bank[n] = [])).push(b); }
// Sculpt everything in a worker; if that is not allowed here, do it in ~8 ms slices on the main thread.
function begin() {
  if (began) return; began = true; let got = 0;
  const slices = () => { const q = JOBS.slice(got); let it = null, job; const go = () => { const t = performance.now(); while (performance.now() - t < 8) { if (!it) { if (!(job = q.shift())) return; it = job[0][0] === '#' ? irGen(job[0]) : kit.render(...job); } const r = it.next(); if (r.done) { it = null; const v = r.value; job[0][0] === '#' ? keep(job[0], 0, 24000, v) : keep(job[0], job[1], v.sr, v.data); } } setTimeout(go, 12); }; go(); };
  try {
    const code = `const kit=(${synth.toString()})();for(const [n,v] of ${JSON.stringify(JOBS)}){const it=n[0]==='#'?(n==='#long'?kit.impulse(24000,${IR()},.35,9):kit.impulse(24000,.5,.9,5)):kit.render(n,v);let r;do r=it.next();while(!r.done);const x=r.value;n[0]==='#'?postMessage([n,0,24000,x],x.map(a=>a.buffer)):postMessage([n,v,x.sr,x.data],[x.data.buffer]);}`;
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), w = new Worker(url); let dead = false;
    w.onmessage = e => { got++; keep(...e.data); if (got === JOBS.length) { w.terminate(); URL.revokeObjectURL(url); } }; w.onerror = e => { e.preventDefault?.(); if (!dead) { dead = true; w.terminate(); slices(); } };
  } catch { slices(); }
}
if (!/[?&]test\b/.test(location.search) && !window.__audioManual) setTimeout(begin, 0);

// Mix levels; how far big things carry; shortest gap between two of the same
const LV = { step: .36, stepwet: .42, _drum: 1.15, ui: .5, _tick: .22, pickup: .5, heartbeat: .7, breath: .55, whisper: .6, click: .7, chitter: .5, hum: .6, static: .32, flareburn: .5, flare: .8, door: .55, gas: .5, repair: .5, stinger: .85, death: 1, hit: .95, spotted: .75, land: .5, stepgiant: 1.1, horn: 1.1, groan: 1, thunder: .8, engine_start: .6, engine_fail: .6, engine_die: .7 };
const FAR = { stepgiant: 150, horn: 420, groan: 260, howl: 170, siren: 700, thunder: 1200, gate: 150, crash: 120, screech: 110, moan: 90, whistle: 160, _collapse: 700, _metal: 500, _call: 260 };
const GAP = { step: .12, stepwet: .12, stepgiant: .09, ui: .05, heartbeat: .25, stinger: 2.5, spotted: 1.5, static: .5, thunder: 2, siren: 2, _cough: .2, click: .15, chitter: .12, bones: .15, crack: .08 };
const voices = [], last = {}, lastV = {}, _v = new THREE.Vector3();
const set = (p, v, tc = .12) => { if (p._v !== undefined && Math.abs(v - p._v) <= Math.abs(p._v) * .004 + 1e-5) return; p._v = v; p.setTargetAtTime(v, ctx.currentTime, tc); };
const node = (type, o, to) => { const n = ctx['create' + type](); for (const k in o) if (n[k] instanceof AudioParam) n[k].value = o[k]; else n[k] = o[k]; if (to) n.connect(to); return n; };

export function initAudio(context) {
  if (ctx) { if (ctx.state === 'suspended' && ctx.resume && !context) ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!context && !AC) return; try { ctx = context || new AC({ latencyHint: 'interactive' }); } catch { return; }
  G.volume ??= .8; A = {};
  A.vol = node('Gain', { gain: 0 }, ctx.destination); const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 1.5, y = Math.abs(x); curve[i] = y < .6 ? x : Math.sign(x) * (.6 + .36 * Math.tanh((y - .6) / .36)); }
  A.clip = node('WaveShaper', { curve }, A.vol); const pre = node('Gain', { gain: 1 / 1.5 }, A.clip); A.comp = node('DynamicsCompressor', { threshold: -12, knee: 12, ratio: 3, attack: .006, release: .28 }, pre);
  A.near = node('Gain', { gain: .9 }, A.comp); A.muf = node('BiquadFilter', { type: 'lowpass', frequency: 16000, Q: .4 }, A.comp); A.world = node('Gain', { gain: 1 }, A.muf); A.bed = node('Gain', { gain: .0001 }, A.muf); A.mood = node('Gain', { gain: 1 }, A.comp);
  A.rl = node('Gain', { gain: 1 }); A.rs = node('Gain', { gain: 1 }); const cl = node('Convolver', {}), cs = node('Convolver', {}); A.rl.connect(cl); A.rs.connect(cs); cl.connect(node('Gain', { gain: 1.5 }, A.muf)); cs.connect(node('Gain', { gain: .8 }, A.muf));
  A.setIR = (n, sr, d) => { const k = ctx.sampleRate / sr, len = Math.floor((d[0].length - 1) * k), b = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const o = b.getChannelData(c), s = d[c]; for (let i = 0; i < len; i++) { const p = i / k, j = p | 0; o[i] = s[j] + (s[j + 1] - s[j]) * (p - j); } } (n === '#long' ? cl : cs).buffer = b; };
  begin(); for (const r of raw.splice(0)) keep(...r);
  if (!context) document.addEventListener('visibilitychange', () => document.hidden ? ctx.suspend() : ctx.resume()); if (ctx.state === 'suspended' && !context) ctx.resume();
}
const pick = n => { const b = bank[n]; if (!b) return null; let i = Math.floor(Math.random() * b.length); if (i === lastV[n] && b.length > 1) i = (i + 1) % b.length; lastV[n] = i; return b[i]; };
// Where a voice sits relative to the camera: level, direction, air, walls
function place(v, now) {
  const e = G.camera.matrixWorld.elements; if (v.live) { v.x = v.live.pos.x; v.y = v.live.pos.y + v.hy; v.z = v.live.pos.z; }
  const dx = v.x - e[12], dy = v.y - e[13], dz = v.z - e[14], h = Math.hypot(dx, dz), d = Math.hypot(h, dy), x = clamp(d / v.dist), side = h > .01 ? (dx * e[0] + dz * e[2]) / h : 0, front = h > .01 ? -(dx * e[8] + dz * e[10]) / h : 1, behind = clamp(-front);
  const g = v.loud * Math.pow(1 - x, 1.4) / (1 + 4 * x) * (v.wall ? .68 : 1) * (1 - .15 * behind), fc = (420 + 15000 * Math.exp(-d / 42)) * (v.wall ? .38 : 1) * (1 - .45 * behind), wet = v.loud * (1 - x) * (.07 + .5 * smooth(.05, .8, d / 130)) * (v.wall ? 1.15 : 1), sh = g * (d < 30 ? .2 : .05);
  v.g = g; const ps = [[v.gain.gain, g], [v.lp.frequency, clamp(fc, 250, 16000)], [v.pan.pan, side * clamp(h / 2.5) * .88], [v.wet.gain, wet], [v.sh.gain, sh]]; for (const [p, q] of ps) if (now) { p.value = q; p._v = q; } else set(p, q, .09);
}
// Play one buffer. pos null = inside your own head.
function play(name, o = {}) {
  const b = pick(name); if (!b) return null; const t = ctx.currentTime, v = { name, loud: (LV[name] ?? .8) * (o.loud ?? 1), g: 1 };
  if (o.pos) { const e = G.camera.matrixWorld.elements, p = o.pos; v.dist = o.dist; v.x = p.x; v.y = p.y; v.z = p.z; v.hy = o.hy || 0; v.live = o.live || null; v.y += v.live ? v.hy : 0; const d = Math.hypot(v.x - e[12], v.y - e[13], v.z - e[14]); if (d >= v.dist) return null; v.g = v.loud * (1 - d / v.dist) / (1 + 4 * d / v.dist); v.wall = d > 4 && d < 110 && !los(_v.set(e[12], e[13], e[14]), { x: v.x, y: Math.max(v.y, 1), z: v.z }); } else v.g = v.loud;
  if (voices.length >= 24) { let m = voices[0]; for (const q of voices) if (q.g < m.g) m = q; if (m.g >= v.g) return null; end(m, .04); }
  const s = v.src = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = clamp((o.pitch || 1) * (1 + (Math.random() - .5) * (o.fix ? 0 : .09)), .25, 4);
  v.gain = node('Gain', { gain: v.loud });
  if (o.pos) { v.lp = node('BiquadFilter', { type: 'lowpass', Q: .3 }); v.pan = ctx.createStereoPanner ? node('StereoPanner', {}) : { pan: { setTargetAtTime() {} } }; v.wet = node('Gain', { gain: 0 }, A.rl); v.sh = node('Gain', { gain: 0 }, A.rs); s.connect(v.lp); v.lp.connect(v.gain); if (v.pan.connect) { v.gain.connect(v.pan); v.pan.connect(A.world); } else v.gain.connect(A.world); v.lp.connect(v.wet); v.lp.connect(v.sh); place(v, true); }
  else { s.connect(v.gain); v.gain.connect(o.to || A.near); if (o.wet) { v.wet = node('Gain', { gain: o.wet * v.loud }, A.rl); s.connect(v.wet); } }
  s.onended = () => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); for (const n of [v.gain, v.lp, v.pan, v.wet, v.sh]) n?.disconnect?.(); }; s.start(t + (o.delay || 0)); voices.push(v); return v;
}
function end(v, tc) { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); v.gain.gain.cancelScheduledValues(ctx.currentTime); v.gain.gain.setTargetAtTime(0, ctx.currentTime, tc); v.wet?.gain.setTargetAtTime(0, ctx.currentTime, tc); v.sh?.gain.setTargetAtTime(0, ctx.currentTime, tc); v.src.stop(ctx.currentTime + tc * 6); }
const burn = { pos: new THREE.Vector3(), life: 0 }, WET = { stinger: .25, death: .3, hit: .1, spotted: .25, thunder: .3, fuse: .15, heartbeat: 0 };
G.sfx = (name, pos, o = {}) => {
  if (!ctx || G.state === 'paused' && name !== 'ui') return; const t = ctx.currentTime; if (t - (last[name] ?? -9) < (GAP[name] ?? .1)) return;
  if (name === 'flareburn' && pos) { const q = pos.pos || pos; burn.pos.set(q.x, q.y || 0, q.z); burn.life = t + 1.8; return; } // fires are one steady loop on the nearest flame, see updateAudio
  if (name === 'click' && !pos) name = '_tick'; else if (name === 'engine_fail' && G.player.car?.dying > 0) name = '_cough';
  const dist = o.dist || FAR[name] || 60; if (!pos) { if (play(name, { pitch: o.pitch, loud: o.loud, wet: WET[name] ?? .05 })) last[name] = t; return; }
  const p = pos.isVector3 || pos.x !== undefined ? pos : pos.pos || pos.position; if (!p) return; let live = null; for (const b of G.beasts) if (b.pos === p) { live = b; break; }
  if (play(name, { pos: p, pitch: o.pitch, loud: o.loud, dist, live, hy: live && !/step|land/.test(name) ? (live.tpl?.H || 2) * .8 : 0 })) last[name] = t;
};

// ---- continuous layers ----
const loops = {}, want = ['_wind', '_rain', '_roof', '_drone', '_strings', '_trem', '_idle', '_rev', '_tyres', 'flareburn'];
// one looping layer = two copies of a buffer at unrelated offsets and speeds, left and right, so it is wide and never audibly repeats
function layer(name) { const b = bank[name]?.[0]; if (!b) return; const mono = /_idle|_rev|flare/.test(name), l = loops[name] = { f: node('BiquadFilter', { type: 'lowpass', frequency: 12000, Q: .3 }), g: node('Gain', { gain: 0 }), src: [], k: [1, .917] }; l.f.connect(l.g); l.g.connect(name === '_roof' || name === '_idle' || name === '_rev' ? A.near : /_strings|_trem/.test(name) ? A.mood : A.bed); if (/_wind|_strings|_trem|_drone/.test(name)) l.g.connect(node('Gain', { gain: .22 }, A.rl));
  for (let i = 0; i < (mono ? 1 : 2); i++) { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = l.k[i]; if (mono || !ctx.createStereoPanner) { s.connect(l.f); if (name === 'flareburn' && ctx.createStereoPanner) { l.pan = node('StereoPanner', {}); l.f.disconnect(); l.f.connect(l.pan); l.pan.connect(l.g); } } else s.connect(node('StereoPanner', { pan: i ? .75 : -.75 }, l.f)); s.start(0, Math.random() * b.duration); l.src.push(s); } }
const mixLoop = (n, g, f, r = 1, tc = .25) => { const l = loops[n]; if (!l) return; set(l.g.gain, g, tc); set(l.f.frequency, f, tc); for (let i = 0; i < l.src.length; i++) set(l.src[i].playbackRate, r * (l.src.length > 1 ? l.k[i] : 1), Math.min(tc, .12)); };
const DIST = [['_metal', 3], ['groan', 3], ['_collapse', 2], ['_call', 2], ['siren', 1.3], ['thunder', 2], ['horn', 1.6], ['howl', 1.5], ['whistle', .8]];
let acc = 0, tDist = 9, tBeat = 0, tDrum = 0, tShriek = 1, tTick = 0, tPant = 0, tGap = 0, tock = false, gust = .5, gustT = .5, tGust = 0, chase = 0, miss = 1, tMiss = 0, rpm = 24, lastFar = '', px = 0, pz = 0, moveV = 0;
export function updateAudio(dt) {
  if (!ctx || !A) return; const p = G.player, st = G.state, play_ = st === 'play', hidden = !!p.hidden && play_, car = play_ ? p.car : null; acc += dt;
  // ---- timed events, every frame ----
  let ch = 0; if (play_) for (const b of G.beasts) if (b.hunting && !b.dead) { const d = b.dist ?? Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z); if (d < 35) ch = Math.max(ch, 1 - d / 55); }
  chase += (ch - chase) * (1 - Math.exp(-dt * (ch > chase ? 2.5 : .7)));
  if (play_ || st === 'menu') {
    if ((tDist -= dt) <= 0) { tDist = (st === 'menu' ? 20 : 15) + Math.random() * lerp(25, 15, G.night); let w = Math.random() * 17.2, n = '_metal'; for (const [k, q] of DIST) if ((w -= q) <= 0) { n = k; break; } if (n === lastFar) n = n === '_metal' ? 'groan' : '_metal'; lastFar = n; const a = Math.random() * 6.283, R = n === '_call' || n === 'whistle' ? 70 + Math.random() * 50 : 150 + Math.random() * 130; _v.set(G.camera.position.x + Math.sin(a) * R, 14, G.camera.position.z + Math.cos(a) * R); const v = play(n, { pos: { x: _v.x, y: 14, z: _v.z }, dist: R * 2.6, pitch: n === 'groan' || n === 'horn' ? lerp(.8, .62, G.night) : lerp(1, .84, G.night), loud: n === 'thunder' ? 1.3 : 1 }); if (v) last[n] = ctx.currentTime; }
  }
  if (play_) {
    tGap -= dt; for (const b of G.beasts) { const vo = b.def?.voice; if (!vo || b.dead || b.visible === false) continue; const big = b.def.kind === 'giant', col = b.def.kind === 'colossus', R = col ? 330 : big ? 150 : b.def.kind === 'heights' ? 85 : 55, d = b.dist ?? 999; if (d > R) continue;
      b._vt = (b._vt ?? 1 + Math.random() * 9) - dt * (b.hunting ? 2.6 : 1) * (1.5 - d / R); if (b._vt > 0 || tGap > 0) continue; b._vt = 6 + Math.random() * (big || col ? 15 : 10); tGap = .9 + Math.random(); b._vp ??= (col ? .68 : big ? .8 : b.def.kind === 'swarm' ? 1.3 : 1) * (.9 + Math.random() * .2);
      if (ctx.currentTime - (last[vo] ?? -9) > .3 && play(vo, { pos: b.pos, live: b, hy: (b.tpl?.H || 2) * .8, dist: Math.max(R, FAR[vo] || 0), pitch: b._vp, loud: b.hunting ? .95 : .7 })) last[vo] = ctx.currentTime; }
    const f = Math.max(G.fear, hidden ? .45 : 0, p.hp === 1 ? .35 : 0); if ((tBeat -= dt) <= 0 && f > .22) { tBeat = lerp(1.15, .46, f); play('heartbeat', { loud: lerp(.25, 1, f), pitch: lerp(.92, 1.15, f) }); }
    if (chase > .12) { if ((tDrum -= dt) <= 0) { const r = Math.random(); tDrum = (r < .3 ? .27 : r < .75 ? .5 : .95) * (.85 + Math.random() * .4) * lerp(1.3, .9, chase); play('_drum', { loud: clamp(chase * 1.3) * (.55 + Math.random() * .45), pitch: .8 + Math.random() * .25, wet: .12, to: A.mood }); } if ((tShriek -= dt) <= 0) { tShriek = lerp(6, 3, chase) + Math.random() * 3; play('_shriek', { loud: .25 + .4 * chase, pitch: .75 + Math.random() * .5, wet: .25, to: A.mood }); } } else tShriek = .6;
    if (!car && p.stamina < .45 || hidden) { if ((tPant -= dt) <= 0) { tPant = hidden ? 3.2 + Math.random() : lerp(1.25, 2.2, p.stamina * 2); play('breath', { loud: hidden ? .4 : lerp(.6, .25, p.stamina * 2), pitch: hidden ? 1.15 : lerp(1.9, 1.4, p.stamina * 2) }); } } else tPant = .2;
  }
  // indicator relay of a car you are in or next to
  let hz = car && (car.hazard || car.hazards) ? .8 : 0; if (!hz && play_) for (const c of G.cars) if ((c.hazard || c.hazards) && c.pos && Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) < 7) { hz = .3; break; } if (hz && (tTick -= dt) <= 0) { tTick = .435; tock = !tock; play('_tick', { loud: hz, pitch: tock ? 1 : .8, fix: true }); }
  // sputtering ignition
  const cRaw = car ? car.cond ?? car.health ?? 1 : 1, cond = clamp(cRaw > 1.5 ? cRaw / 100 : cRaw), fRaw = car ? car.fuel ?? car.gas ?? 1 : 1, low = fRaw <= 0 ? 1 : fRaw < .06 ? .8 : 0, rough = car?.dying > 0 ? 1 : clamp(Math.max((.55 - cond) * 1.9, low)); if ((tMiss -= dt) <= 0) { const bad = Math.random() < rough * .6; miss = bad ? .12 + Math.random() * .4 : 1; tMiss = bad ? .04 + Math.random() * .12 : .05 + Math.random() * .5 * (1.15 - rough); }
  { const q = Math.hypot(p.pos.x - px, p.pos.z - pz) / Math.max(dt, .001); px = p.pos.x; pz = p.pos.z; if (q < 80) moveV += (q - moveV) * (1 - Math.exp(-6 * dt)); }
  if (acc < .05) return; const T = acc; acc = 0;
  // ---- mix, 20 times a second ----
  for (const n of want) if (!loops[n] && bank[n]) layer(n);
  for (const v of voices) if (v.lp) place(v, false);
  const menu = st === 'menu' || st === 'files', dead = st === 'dead', dying = st === 'dying', paused = st === 'paused', N = G.night, fear = play_ ? G.fear : 0;
  set(A.vol.gain, Math.pow(clamp(G.volume ?? .8), 1.6) * (paused ? .45 : 1), .08); set(A.muf.frequency, paused ? 420 : hidden ? 620 : dead ? 500 : dying ? 1500 : car ? 5200 : 16000, .15); set(A.bed.gain, dying ? .25 : dead ? .35 : menu ? .6 : 1, .3); set(A.world.gain, dead ? .3 : 1, .3); set(A.mood.gain, play_ ? hidden ? .7 : 1 : 0, dying ? .5 : .25);
  // wind: funnels along streets, opens at crossings, howls on the bridge, dies against walls
  const c = G.camera.position, ox = Math.abs(roadOff(c.x)), oz = Math.abs(roadOff(c.z)), cross = smooth(16, 4, ox) * smooth(16, 4, oz), street = Math.max(smooth(12, 5, ox), smooth(12, 5, oz)), bridge = smooth(BRIDGE_Z + 25, BRIDGE_Z - 20, c.z), open = clamp(.35 + .25 * street + .4 * cross + bridge, 0, 1.5) + clamp(c.y / 60) * .5;
  if ((tGust -= T) <= 0) { tGust = 2 + Math.random() * 6; gustT = Math.random(); } gust += (gustT - gust) * (1 - Math.exp(-.7 * T));
  mixLoop('_wind', (.08 + .24 * open) * (.45 + gust) * (menu ? 1.1 : 1), lerp(500, 3600, clamp(open * .6 + gust * .4)), .82 + .3 * gust + .1 * bridge, .5);
  mixLoop('_rain', .27, lerp(7000, 9500, open), 1, .5); mixLoop('_roof', hidden ? .5 : car ? .32 : 0, hidden ? 3800 : 6000, 1, .15);
  mixLoop('_drone', (.15 + .2 * N + .14 * fear) * (dead ? 1.5 : 1), lerp(190, 520, clamp(N * .6 + fear * .5)), lerp(1.06, .8, N) * (1 + .03 * Math.sin(G.t * .11)), .8);
  // tension: strings creep in well before you understand why
  mixLoop('_strings', .3 * smooth(.12, .75, fear) + .07 * N * (.5 + .5 * Math.sin(G.t * .07)) * (play_ ? 1 : 0), lerp(700, 4200, fear), .9 + .16 * fear, .5); mixLoop('_trem', .26 * smooth(.42, 1, fear) + .1 * chase, lerp(1500, 7000, fear), .86 + .26 * fear, .4);
  // engine
  if (car?.cut > 0) miss = .08; const on = car && (car.on ?? car.running ?? car.engine ?? true) && !car.dead && !car.broken, sp = Math.abs(typeof car?.speed === 'number' ? car.speed : typeof car?.v === 'number' ? car.v : moveV); let goal = 24; if (on) { const e = [0, 5.5, 11, 18, 40]; let i = 0; while (i < 3 && sp > e[i + 1]) i++; goal = i ? lerp(46, 88, clamp((sp - e[i]) / (e[i + 1] - e[i]))) : lerp(24, 82, sp / 5.5); goal *= 1 - .3 * (1 - miss) * rough; } rpm += (goal - rpm) * (1 - Math.exp(-5 * T)); const x = smooth(34, 62, rpm), eg = on ? miss : 0;
  mixLoop('_idle', .42 * eg * (1 - x), 2200 + 900 * x, clamp(rpm / 25, .5, 2.4), .035); mixLoop('_rev', .5 * eg * x, lerp(1600, 4200, clamp(rpm / 90)), clamp(rpm / 80, .4, 1.5), .035); mixLoop('_tyres', car ? .4 * smooth(1, 16, sp) : 0, 1200 + sp * 260, .8 + sp * .02, .12);
  // nearest burning flare
  let fl = null, fd = 45; for (const f of G.flares) { const d = Math.hypot(f.pos.x - c.x, f.pos.z - c.z); if (d < fd && (f.life ?? 1) > 0) { fd = d; fl = f; } } if (burn.life > ctx.currentTime) { const d = Math.hypot(burn.pos.x - c.x, burn.pos.z - c.z); if (d < fd) { fd = d; fl = burn; } } mixLoop('flareburn', fl ? .42 * Math.pow(1 - fd / 45, 1.5) / (1 + fd * .12) : 0, 1200 + 9000 * Math.exp(-fd / 18), 1, .12); if (fl && loops.flareburn?.pan) { const e = G.camera.matrixWorld.elements; set(loops.flareburn.pan.pan, clamp(((fl.pos.x - c.x) * e[0] + (fl.pos.z - c.z) * e[2]) / (fd + .5), -1, 1) * .8 * clamp(fd / 2)); }
}
export const _dbg = { bank, voices, loops, kit, keep, get nodes() { return A; } };
