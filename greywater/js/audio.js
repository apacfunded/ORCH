// Playback and mixing. Recorded sounds (audio/manifest.json, entries marked ok) are used whenever they have arrived; until then, or if a file is
// missing, the same sound is sculpted by synth.js in a worker (or in small time slices when workers are not allowed).
// G.sfx(name, pos|null, {pitch, loud, dist}) -> {stop(fadeSeconds)} | undefined    G.voice(id, {via:'radio'|'self'|'near'|'pa', pos, loud}) -> seconds, 0 if there is no recording    G.voiceStop()
// G.hush 0..1 drains every bed.  G.tension 0..1 raises drone, strings, heartbeat and, above .7, the chase bed.  G.inside (set name) swaps the weather for a close concrete room.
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

// ------------------------------------------------------------------------------------------------------------------
// RECORDINGS: fetched a few at a time, this chapter's voices and the common effects first
// ------------------------------------------------------------------------------------------------------------------
const BASE = window.__audioBase || new URL('../audio/', import.meta.url).href, recs = {}, vo = {}, got = {}, bad = {}; let man = null, dec = null, line = [], busy = 0, planned = -1;
const COMMON = ['scare_loud', 'scare_sting', 'stepwet', 'step', '_wind', '_rain', 'heartbeat', '_drone', '_chase', 'scare_silent', 'lamp_on', 'fuse', 'freezer', 'paper', 'gasp', 'phew', 'run_breath', 'hit', '_idle', 'engine_start', 'engine_fail', '_rev', 'engine_die'];
const root = k => k.split('~')[0];
let opened = false;
async function openManifest() { if (opened) return; opened = true; const m = {}; try { const r = await fetch(BASE + 'manifest.json'); if (r.ok) for (const [k, v] of Object.entries(await r.json())) if (v.ok) m[k] = v; } catch { } man = m; plan(G.S?.chapter || G.S?.save?.chapter || 1); }
// Order of loading for chapter n. Voices of other chapters are dropped again to keep memory small.
function plan(n) {
  if (!man || n === planned) return; planned = n; const rank = (k, v) => v.kind === 'vo' ? +k[1] === n ? 0 : +k[1] === n + 1 ? 400 : 9999 : COMMON.includes(root(k)) ? 1 + COMMON.indexOf(root(k)) + (k.includes('~') ? 60 : 0) : 200;
  for (const k in vo) if (+k[1] !== n && +k[1] !== n + 1) { delete vo[k]; delete got[k]; } line = Object.entries(man).filter(([k]) => !got[k] && !bad[k]).map(([k, v]) => [rank(k, v), k]).filter(q => q[0] < 9999).sort((a, b) => a[0] - b[0]); pump();
}
const pump = () => { while (busy < 4 && line.length) { busy++; load(line.shift()[1]).then(() => { busy--; pump(); }); } };
const load = k => got[k] || (got[k] = (async () => {
  try { const r = await fetch(BASE + man[k].file); if (!r.ok) throw 0; dec ||= new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, G.touch ? 24000 : 32000); const raw = await r.arrayBuffer(); let b = await new Promise((y, n) => { const p = dec.decodeAudioData(raw, y, n); p?.catch?.(n); });
    if (man[k].kind === 'loop') b = seam(b); b.rec = true; if (man[k].kind === 'vo') vo[k] = b; else (recs[root(k)] ||= []).push(b); } catch { bad[k] = true; }
})());
// MP3 adds a little silence at both ends: cut it and fold the tail over the head, so loops have no gap
function seam(b) { const d = b.getChannelData(0), sr = b.sampleRate; let p = 0, a = 0, z = d.length; for (let i = 0; i < d.length; i += 7) p = Math.max(p, Math.abs(d[i])); const q = p * .01, m = sr * .12; while (a < m && Math.abs(d[a]) < q) a++; while (d.length - z < m && Math.abs(d[z - 1]) < q) z--; const x = Math.floor(Math.min(.3 * sr, (z - a) / 4)), n = z - a - x, o = new AudioBuffer({ length: n, sampleRate: sr, numberOfChannels: 1 }), e = o.getChannelData(0); for (let i = 0; i < n; i++) e[i] = d[a + i]; for (let i = 0; i < x; i++) { const k = i / x * Math.PI / 2; e[i] = d[a + i] * Math.sin(k) + d[a + n + i] * Math.cos(k); } return o; }
if (!/[?&]test\b/.test(location.search) && !window.__audioManual) setTimeout(openManifest, 400);
// Level of each recording in the mix (files are already balanced: voices -18 LUFS, most effects -16, scares about -11)
const RLV = { step: .55, stepwet: .68, clock_tick: .7, plug: .7, paper: .8, click: .85, whisper: 1.1, heartbeat: .9, heartbeat_fast: .9, hit: 1.3, gate: .8, fuse: .8, engine_start: .6, engine_fail: .6, engine_die: .75, flare: 1.2, crash: .8, knock3: 1.5, knock_back: 1.4, phew: .8, gasp: 1, run_breath: .65, chitter: .7, hum: .8, sleepers: 1.3, stepgiant: 1.2, door_slam: 1, steel_door: 1, horn_warden: 1.05, siren_all: .95, pa_feedback: 1, scare_loud: 1.05, scare_sting: 1, scare_metal: 1.05, scare_low: 1.1, scare_scream: 1, scare_silent: 1 };
const LOOPS = { _wind: 2.8, _rain: 3.6, _rev: 1.7, _idle: 1.45, _drone: 1.4, _room: 1.5, _chase: .85 };
// Story sounds the synth has no sculpture for, built from ones it has: [name, pitch, loud, delay]
const many = (n, count, gap, p, l) => Array.from({ length: count }, (_, i) => [n, p * (.85 + (i * 7 % 5) * .08), l * (.7 + (i * 3 % 4) * .1), i * gap * (1 + (i % 3) * .12)]);
const ALIAS = { scare_loud: [['stinger', 1, 1.5], ['hit', .7, 1.3], ['screech', .7, .8, .02]], scare_sting: [['stinger', 1.3, 1.5]], scare_silent: [['spotted', .55, .3]], scare_low: [['stinger', .5, 1.5], ['stepgiant', .7, 1.3]], scare_metal: [['crash', .7, 1.6], ['hit', .6, 1.2], ['gate', 1.5, .8]], scare_scream: [['screech', .8, 1.3], ['screech', 1.15, .9, .03], ['hit', .7, 1]],
  knock3: [['land', 1.5, 1.8], ['land', 1.5, 1.6, .74], ['land', 1.45, 1.9, 1.52]], knock_back: [['land', 1.9, 1], ['land', 1.9, .9, .58], ['land', 1.85, 1, 1.2]], bolt: [['door', 1.5, 1]], door_creak: [['_metal', 2.6, .3]], door_slam: [['door', .7, 1.6], ['land', .8, 1.6, .02]], steel_door: [['gate', .8, 1.5]], shutter_up: [['gate', 1.4, .9]], shutter_slam: [['crash', .9, .9], ['land', .7, 1.6]], freezer: [['door', 1, 1.5], ['land', 1, 1.5]], clock_tick: [['_tick', .55, 3]], horn_warden: [['horn', 1.1, 1]], nails: [['bones', 1.5, 1], ['crack', .8, 1, .2], ['bones', 1.3, 1, .5]], drag: [['splat', .5, .8], ['splat', .45, .7, .9]], ladder: [['land', 2.4, .9]], lamp_on: [['fuse', 1.3, .8]], lamps_out: [['fuse', .55, 1]],
  sleepers: many('breath', 8, 1.3, .6, .35), hum_lull: [['hum', 1.25, 1]], cry_mourner: [['weep', .95, .9], ['weep', .85, .8, 3]], choir: [['hum', .8, .8], ['hum', 1.07, .8, .1], ['hum', 1.27, .7, .2]], siren_all: [['siren', .9, 1]], pa_feedback: [['_shriek', 1.7, .8]], feet_many: many('stepwet', 14, .22, .9, 1), plug: [['_tick', 1.3, 3]], paper: [['splat', 3.2, .15]], hands_slap: many('land', 14, .13, 2, 1.3), phew: [['breath', 1.35, .6]], gasp: [['breath', 2.6, .8]], run_breath: many('breath', 4, .55, 2, .6), heartbeat_fast: many('heartbeat', 6, .42, 1.1, .9) };

// Mix levels; how far big things carry; shortest gap between two of the same
const LV = { step: .36, stepwet: .42, _drum: 1.15, ui: .5, _tick: .22, pickup: .5, heartbeat: .7, breath: .55, whisper: .6, click: .7, chitter: .5, hum: .6, static: .32, flareburn: .5, flare: .8, door: .55, gas: .5, repair: .5, stinger: .85, death: 1, hit: .95, spotted: .75, land: .5, stepgiant: 1.1, horn: 1.1, groan: 1, thunder: .8, engine_start: .6, engine_fail: .6, engine_die: .7 };
const FAR = { stepgiant: 150, horn: 420, horn_warden: 320, siren_all: 900, steel_door: 260, pa_feedback: 500, bell_far: 600, shutter_slam: 110, feet_many: 80, choir: 90, nails: 110, lamp_on: 90, lamps_out: 120, knock3: 40, sleepers: 26, groan: 260, howl: 170, siren: 700, thunder: 1200, gate: 150, crash: 120, screech: 110, moan: 90, whistle: 160, _collapse: 700, _metal: 500, _call: 260 };
const GAP = { step: .12, stepwet: .12, stepgiant: .09, ui: .05, heartbeat: .25, stinger: 2.5, spotted: 1.5, static: .5, thunder: 2, siren: 2, _cough: .2, click: .15, chitter: .12, bones: .15, crack: .08, sleepers: 10.5, lamp_on: .05, lamps_out: .05, ladder: .2, nails: .15 };
const voices = [], last = {}, lastV = {}, _v = new THREE.Vector3();
const set = (p, v, tc = .12) => { if (p._v !== undefined && Math.abs(v - p._v) <= Math.abs(p._v) * .004 + 1e-5) return; p._v = v; p.setTargetAtTime(v, ctx.currentTime, tc); };
const node = (type, o, to) => { const n = ctx['create' + type](); for (const k in o) if (n[k] instanceof AudioParam) n[k].value = o[k]; else n[k] = o[k]; if (to) n.connect(to); return n; };

export function initAudio(context) {
  if (ctx) { if (ctx.state === 'suspended' && ctx.resume && !context) ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!context && !AC) return; try { ctx = context || new AC({ latencyHint: 'interactive' }); } catch { return; }
  G.volume ??= .8; A = {};
  A.vol = node('Gain', { gain: 0 }, ctx.destination); const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 1.5, y = Math.abs(x); curve[i] = y < .6 ? x : Math.sign(x) * (.6 + .36 * Math.tanh((y - .6) / .36)); }
  A.clip = node('WaveShaper', { curve }, A.vol); const pre = node('Gain', { gain: 1 / 1.5 }, A.clip); // everything ends in a fast limiter and a soft ceiling just under full scale: a scare is loud because the rest gets out of its way, never because it clips
  pre.gain.value = 1 / 1.5 / 1.1; A.lim = node('DynamicsCompressor', { threshold: -1.5, knee: 0, ratio: 20, attack: .001, release: .15 }, pre); A.trim = node('Gain', { gain: .66 }, A.lim); A.main = node('Gain', { gain: 1 }, A.trim); A.vo = node('Gain', { gain: .78 }, A.lim); A.hit = node('Gain', { gain: 1 }, A.lim);
  A.comp = node('DynamicsCompressor', { threshold: -12, knee: 12, ratio: 3, attack: .006, release: .28 }, A.main);
  A.near = node('Gain', { gain: .9 }, A.comp); A.muf = node('BiquadFilter', { type: 'lowpass', frequency: 16000, Q: .4 }, A.comp); A.world = node('Gain', { gain: 1 }, A.muf); A.bed = node('Gain', { gain: .0001 }, A.muf); A.mood = node('Gain', { gain: 1 }, A.comp); A.bedWet = node('Gain', { gain: 0 }); A.amb = node('Gain', { gain: 1 }, A.world); A.ambWet = node('Gain', { gain: 1 });
  A.rl = node('Gain', { gain: 1 }); A.rs = node('Gain', { gain: 1 }); const cl = node('Convolver', {}), cs = node('Convolver', {}); A.oL = node('Gain', { gain: 1 }, cl); A.oS = node('Gain', { gain: 1 }, cs); A.rl.connect(A.oL); A.rs.connect(A.oS); cl.connect(node('Gain', { gain: 1.5 }, A.muf)); cs.connect(node('Gain', { gain: .8 }, A.muf));
  A.setIR = (n, sr, d) => { const k = ctx.sampleRate / sr, len = Math.floor((d[0].length - 1) * k), b = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const o = b.getChannelData(c), s = d[c]; for (let i = 0; i < len; i++) { const p = i / k, j = p | 0; o[i] = s[j] + (s[j + 1] - s[j]) * (p - j); } } (n === '#long' ? cl : cs).buffer = b; };
  // indoors both sends go to one tight concrete room instead of the dead city
  const cr = node('Convolver', {}, node('Gain', { gain: .9 }, A.muf)); A.iL = node('Gain', { gain: 0 }, cr); A.iS = node('Gain', { gain: 0 }, cr); A.rl.connect(A.iL); A.rs.connect(A.iS); cr.buffer = concrete(); radioKit();
  A.bedWet.connect(A.rl); A.ambWet.connect(A.rl); begin(); openManifest(); for (const r of raw.splice(0)) keep(...r);
  if (!context) document.addEventListener('visibilitychange', () => document.hidden ? ctx.suspend() : ctx.resume()); if (ctx.state === 'suspended' && !context) ctx.resume();
}
function concrete() { const sr = ctx.sampleRate, n = Math.floor(sr * 1.15), b = ctx.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / sr, k = .2 + .75 * Math.exp(-t * 5); l += k * ((Math.random() * 2 - 1) - l); d[i] = l * Math.exp(-6.2 * t) * Math.min(1, t / .004); } for (let j = 0; j < 9; j++) d[Math.floor(sr * (.004 + .007 * j * (1 + Math.random() * .6)))] += (j % 2 ? -.8 : .9) * Math.exp(-j * .3); } return b; }
// ---- speech ----
let squelch, crackle; const talk = {}, TAIL = { radio: .3, self: 0, near: 0, pa: .8 };
function radioKit() { const sr = ctx.sampleRate, R = () => Math.random() * 2 - 1; squelch = ctx.createBuffer(1, Math.floor(sr * .13), sr); let d = squelch.getChannelData(0); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = R() * .5 * Math.exp(-t * 26) + (t < .004 ? R() : 0) + (t > .1 && t < .103 ? R() * .8 : 0); } crackle = ctx.createBuffer(1, sr * 3, sr); d = crackle.getChannelData(0); let a = 0, h = 0; for (let i = 0; i < d.length; i++) { if (Math.random() < 9 / sr) a = .5 + Math.random() * .5; a *= .992; if (!(i % 2000)) h = .12 + .1 * Math.random(); d[i] = R() * (h + a); } }
const soft = k => { const c = new Float32Array(513); for (let i = 0; i < 513; i++) c[i] = Math.tanh((i / 256 - 1) * k) / Math.tanh(k); return c; };
const raws = (b, to, t = 0, loop = false) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = loop; s.connect(to); s.start(ctx.currentTime + t); return s; };
function speak(h, b) {
  const L = h.loud, done = () => { if (h.over) return; h.over = true; h.tail?.(); if (talk[h.via] === h) delete talk[h.via]; };
  if (h.via === 'near' && h.pos) { const p = h.pos.pos || h.pos, v = play('vo', { buf: b, lv: 1.25, loud: L, pos: p, dist: 48, live: liveOf(p), hy: liveOf(p) ? (liveOf(p).tpl?.H || 1.8) * .85 : 0, bus: A.vo, fix: true, keep: true }); if (!v) return done(); h.src = v.src; h.v = v; v.src.addEventListener('ended', done); return; }
  const out = h.out = node('Gain', { gain: L }, A.vo);
  if (h.via === 'radio') { // a small speaker in your hand: narrow, slightly overdriven, hissing, with a squelch click at each end
    const g = node('Gain', { gain: .95 }, out), lp2 = node('BiquadFilter', { type: 'lowpass', frequency: 3000, Q: .8 }, g), sh = node('WaveShaper', { curve: soft(2.2) }, lp2), pk = node('BiquadFilter', { type: 'peaking', frequency: 1500, Q: .9, gain: 5 }, sh), lp = node('BiquadFilter', { type: 'lowpass', frequency: 3200, Q: .7 }, pk), hp2 = node('BiquadFilter', { type: 'highpass', frequency: 380, Q: .8 }, lp), hp = node('BiquadFilter', { type: 'highpass', frequency: 380, Q: .7 }, hp2);
    const n = node('Gain', { gain: .05 }, hp2), cl = node('Gain', { gain: .2 }, lp), hiss = raws(crackle, n, .03, true); raws(squelch, cl); h.src = raws(b, hp, .12); h.tail = () => { try { hiss.stop(ctx.currentTime + .05); } catch { } if (!h.cut) raws(squelch, cl, .03); };
  } else if (h.via === 'pa') { // every loudspeaker in the city, each one a street further away
    const sh = node('WaveShaper', { curve: soft(3) }), lp = node('BiquadFilter', { type: 'lowpass', frequency: 3400, Q: .9 }, sh), pk = node('BiquadFilter', { type: 'peaking', frequency: 1100, Q: 1.2, gain: 6 }, lp), hp = node('BiquadFilter', { type: 'highpass', frequency: 420, Q: .8 }, pk);
    [[0, 1, 0, 3400], [.23, .55, -.7, 2600], [.49, .42, .8, 2000], [.86, .3, -.4, 1500], [1.37, .2, .5, 1100]].forEach(([t, g, p, f]) => { const a = node('Gain', { gain: g * .7 }, out), to = ctx.createStereoPanner ? node('StereoPanner', { pan: p }, a) : a, l = node('BiquadFilter', { type: 'lowpass', frequency: f }, to), d = ctx.createDelay(2); d.delayTime.value = t; sh.connect(d); d.connect(l); }); h.wet = node('Gain', { gain: .55 * L }, A.rl); sh.connect(h.wet); h.src = raws(b, hp, .05);
  } else if (h.via === 'near') { const pk = node('BiquadFilter', { type: 'lowpass', frequency: 9000 }, out); h.wet = node('Gain', { gain: .22 * L }, A.rs); pk.connect(h.wet); h.src = raws(b, pk); }
  else { const c = node('BiquadFilter', { type: 'lowshelf', frequency: 220, gain: 2.5 }, out); h.wet = node('Gain', { gain: .05 * L }, A.rs); c.connect(h.wet); h.src = raws(b, c); }
  h.src.onended = done;
}
function hushLine(h, tc = .03) { if (!h || h.over) return; h.cut = true; const t = ctx.currentTime; if (h.v) { if (voices.includes(h.v)) end(h.v, tc); } else if (h.out) { h.out.gain.setTargetAtTime(0, t, tc); h.wet?.gain.setTargetAtTime(0, t, tc); try { h.src.stop(t + tc * 6); } catch { } } if (talk[h.via] === h) delete talk[h.via]; }
G.voice = (id, { via = 'self', pos = null, loud = 1 } = {}) => {
  const m = man?.[id]; if (!ctx || !m || bad[id]) return 0; if (!(via in TAIL)) via = 'self'; hushLine(talk[via]); const h = talk[via] = { id, via, pos, loud, t: ctx.currentTime, until: ctx.currentTime + m.dur + TAIL[via] + .1 };
  if (vo[id]) speak(h, vo[id]); else load(id).then(() => { if (talk[via] !== h) return; if (vo[id] && ctx.currentTime - h.t < 1.5) speak(h, vo[id]); else delete talk[via]; }); return m.dur + TAIL[via];
};
G.voiceStop = () => { if (ctx) for (const k in talk) hushLine(talk[k]); };
const liveOf = p => { for (const b of G.beasts) if (b.pos === p) return b; return null; };
const pick = n => { const b = recs[n] || bank[n]; if (!b) return null; let i = Math.floor(Math.random() * b.length); if (i === lastV[n] && b.length > 1) i = (i + 1) % b.length; lastV[n] = i; return b[i]; };
// Where a voice sits relative to the camera: level, direction, air, walls
function place(v, now) {
  const e = G.camera.matrixWorld.elements; if (v.live) { v.x = v.live.pos.x; v.y = v.live.pos.y + v.hy; v.z = v.live.pos.z; }
  const dx = v.x - e[12], dy = v.y - e[13], dz = v.z - e[14], h = Math.hypot(dx, dz), d = Math.hypot(h, dy), x = clamp(d / v.dist), side = h > .01 ? (dx * e[0] + dz * e[2]) / h : 0, front = h > .01 ? -(dx * e[8] + dz * e[10]) / h : 1, behind = clamp(-front);
  const g = v.loud * Math.pow(1 - x, 1.4) / (1 + 4 * x) * (v.wall ? .68 : 1) * (1 - .15 * behind), fc = (420 + 15000 * Math.exp(-d / 42)) * (v.wall ? .38 : 1) * (1 - .45 * behind), wet = v.loud * (1 - x) * (.07 + .5 * smooth(.05, .8, d / 130)) * (v.wall ? 1.15 : 1), sh = g * (d < 30 ? .2 : .05);
  v.g = g; const ps = [[v.gain.gain, g], [v.lp.frequency, clamp(fc, 250, 16000)], [v.pan.pan, side * clamp(h / 2.5) * .88], [v.wet.gain, wet], [v.sh.gain, sh]]; for (const [p, q] of ps) if (now) { p.value = q; p._v = q; } else set(p, q, .09);
}
// Play one buffer. pos null = inside your own head.
function play(name, o = {}) {
  const b = o.buf || pick(name); if (!b) return null; const t = ctx.currentTime, v = { name, loud: (o.lv ?? (b.rec ? RLV[name] ?? .9 : LV[name] ?? .8)) * (o.loud ?? 1), g: 1, keep: o.keep };
  if (o.pos) { const e = G.camera.matrixWorld.elements, p = o.pos; v.dist = o.dist; v.x = p.x; v.y = p.y; v.z = p.z; v.hy = o.hy || 0; v.live = o.live || null; v.y += v.live ? v.hy : 0; const d = Math.hypot(v.x - e[12], v.y - e[13], v.z - e[14]); if (d >= v.dist) return null; v.g = v.loud * (1 - d / v.dist) / (1 + 4 * d / v.dist); v.wall = d > 4 && d < 110 && !los(_v.set(e[12], e[13], e[14]), { x: v.x, y: Math.max(v.y, 1), z: v.z }); } else v.g = v.loud;
  if (voices.length >= 24) { let m = null; for (const q of voices) if (!q.keep && (!m || q.g < m.g)) m = q; if (!m || m.g >= v.g && !v.keep) return null; end(m, .04); }
  const s = v.src = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = clamp((o.pitch || 1) * (1 + (Math.random() - .5) * (o.fix ? 0 : .09)), .25, 4);
  v.gain = node('Gain', { gain: v.loud });
  if (o.pos) { v.lp = node('BiquadFilter', { type: 'lowpass', Q: .3 }); v.pan = ctx.createStereoPanner ? node('StereoPanner', {}) : { pan: { setTargetAtTime() {} } }; v.wet = node('Gain', { gain: 0 }, o.send || A.rl); v.sh = node('Gain', { gain: 0 }, A.rs); s.connect(v.lp); v.lp.connect(v.gain); const bus = o.bus || A.world; if (v.pan.connect) { v.gain.connect(v.pan); v.pan.connect(bus); } else v.gain.connect(bus); v.lp.connect(v.wet); v.lp.connect(v.sh); place(v, true); }
  else { s.connect(v.gain); v.gain.connect(o.to || A.near); if (o.wet) { v.wet = node('Gain', { gain: o.wet * v.loud }, A.rl); s.connect(v.wet); } }
  s.onended = () => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); for (const n of [v.gain, v.lp, v.pan, v.wet, v.sh]) n?.disconnect?.(); }; s.start(t + (o.delay || 0)); voices.push(v); return v;
}
function end(v, tc) { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); v.gain.gain.cancelScheduledValues(ctx.currentTime); v.gain.gain.setTargetAtTime(0, ctx.currentTime, tc); v.wet?.gain.setTargetAtTime(0, ctx.currentTime, tc); v.sh?.gain.setTargetAtTime(0, ctx.currentTime, tc); v.src.stop(ctx.currentTime + tc * 6); }
const burn = { pos: new THREE.Vector3(), life: 0 }, WET = { stinger: .25, death: .3, hit: .1, spotted: .25, thunder: .3, fuse: .15, heartbeat: 0 };
const handle = list => ({ stop: (tc = .15) => { for (const v of list) if (v && voices.includes(v)) end(v, tc); } });
G.sfx = (name, pos, o = {}) => {
  if (!ctx || G.state === 'paused' && name !== 'ui') return; const t = ctx.currentTime; if (t - (last[name] ?? -99) < (GAP[name] ?? .1)) return;
  if (name === 'flareburn' && pos) { const q = pos.pos || pos; burn.pos.set(q.x, q.y || 0, q.z); burn.life = t + 1.8; return; } // fires are one steady loop on the nearest flame, see updateAudio
  if (name === 'click' && !pos) name = '_tick'; else if (name === 'engine_fail' && G.player.car?.dying > 0) name = '_cough'; else if (name === 'stepwet' && G.inside) name = 'step';
  const scare = name.startsWith('scare_'), parts = recs[name] || bank[name] || !ALIAS[name] ? [[name, 1, 1, 0]] : ALIAS[name], out = [];
  if (scare) { // everything else drops away for the blow, then creeps back
    const g = A.main.gain, k = name === 'scare_silent'; g.cancelScheduledValues(t); g.setTargetAtTime(k ? .04 : .12, t, .008); g.setTargetAtTime(1, t + (k ? 1.6 : .7), k ? 1.2 : .8);
    for (const [n, p, l, d] of parts) out.push(play(n, { pitch: p * (o.pitch || 1), loud: l * (o.loud ?? 1), delay: d, to: A.hit, wet: .12, fix: true, keep: true })); last[name] = t; return handle(out);
  }
  const dist = o.dist || FAR[name] || 60, p = !pos ? null : pos.isVector3 || pos.x !== undefined ? pos : pos.pos || pos.position; if (pos && !p) return; const live = p && liveOf(p);
  for (const [n, k, l, d] of parts) { const q = { pitch: k * (o.pitch || 1), loud: l * (o.loud ?? 1), delay: d }; if (!p) q.wet = WET[name] ?? .05; else { q.pos = p; q.dist = dist; q.live = live; q.hy = live && !/step|land|nails|feet/.test(name) ? (live.tpl?.H || 2) * .8 : 0; } const v = play(n, q); if (v) out.push(v); }
  if (out.length) { last[name] = t; return handle(out); }
};

// ---- continuous layers ----
const loops = {}, want = ['_wind', '_rain', '_roof', '_drone', '_strings', '_trem', '_idle', '_rev', '_tyres', '_room', '_chase', 'flareburn'];
// one looping layer = two copies of a buffer at unrelated offsets and speeds, left and right, so it is wide and never audibly repeats
function layer(name) { const b = (recs[name] || bank[name])?.[0]; if (!b) return; const old = loops[name]; if (old) { old.g.gain.setTargetAtTime(0, ctx.currentTime, .2); for (const s of old.src) s.stop(ctx.currentTime + 1.2); } const mono = /_idle|_rev|flare/.test(name), l = loops[name] = { rec: !!b.rec, f: node('BiquadFilter', { type: 'lowpass', frequency: 12000, Q: .3 }), g: node('Gain', { gain: 0 }), src: [], k: [1, .917] }; l.f.connect(l.g); l.g.connect(name === '_roof' || name === '_idle' || name === '_rev' ? A.near : /_strings|_trem|_chase/.test(name) ? A.mood : A.bed); if (/_wind|_strings|_trem|_drone/.test(name)) l.g.connect(A.bedWet);
  for (let i = 0; i < (mono ? 1 : 2); i++) { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = l.k[i]; if (mono || !ctx.createStereoPanner) { s.connect(l.f); if (name === 'flareburn' && ctx.createStereoPanner) { l.pan = node('StereoPanner', {}); l.f.disconnect(); l.f.connect(l.pan); l.pan.connect(l.g); } } else s.connect(node('StereoPanner', { pan: i ? .75 : -.75 }, l.f)); s.start(0, Math.random() * b.duration); l.src.push(s); } }
const mixLoop = (n, g, f, r = 1, tc = .25) => { const l = loops[n]; if (!l) return; set(l.g.gain, l.rec ? g * (LOOPS[n] || 1) : g, tc); set(l.f.frequency, f, tc); for (let i = 0; i < l.src.length; i++) set(l.src[i].playbackRate, r * (l.src.length > 1 ? l.k[i] : 1), Math.min(tc, .12)); };
const DIST = [['_metal', 3], ['groan', 3], ['_collapse', 2], ['_call', 2], ['siren', 1.3], ['thunder', 2], ['horn', 1.6], ['howl', 1.5], ['whistle', .8]];
let acc = 0, tDist = 9, tBeat = 0, tDrum = 0, tShriek = 1, tTick = 0, tPant = 0, tGap = 0, tock = false, gust = .5, gustT = .5, tGust = 0, chase = 0, miss = 1, tMiss = 0, rpm = 24, lastFar = '', px = 0, pz = 0, moveV = 0;
export function updateAudio(dt) {
  if (!ctx || !A) return; const p = G.player, st = G.state, play_ = st === 'play', hidden = !!p.hidden && play_, car = play_ ? p.car : null; acc += dt;
  const hush = clamp(G.hush ?? 1), ten = play_ ? clamp(G.tension || 0) : 0, room = G.inside || null, held = st === 'paused'; if (G.S?.chapter && G.S.chapter !== planned) plan(G.S.chapter);
  let speaking = false; for (const k in talk) { const h = talk[k]; if (held !== !!h.held && h.src) { h.held = held; h.src.playbackRate.value = held ? 0 : 1; if (h.out) h.out.gain.value = held ? 0 : h.loud; } if (held) h.until += dt; if (h.until > ctx.currentTime) speaking = true; }
  // ---- timed events, every frame ----
  let ch = 0; if (play_) for (const b of G.beasts) if (b.hunting && !b.dead) { const d = b.dist ?? Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z); if (d < 35) ch = Math.max(ch, 1 - d / 55); }
  ch = Math.max(ch, smooth(.7, 1, ten)); chase += (ch - chase) * (1 - Math.exp(-dt * (ch > chase ? 2.5 : .7)));
  if (play_ || st === 'menu') {
    if (room || hush < .6) tDist = Math.max(tDist, 5); if ((tDist -= dt * (G.story ? .6 : 1)) <= 0) { tDist = (st === 'menu' ? 20 : 15) + Math.random() * lerp(25, 15, G.night); let w = Math.random() * 17.2, n = '_metal'; for (const [k, q] of DIST) if ((w -= q) <= 0) { n = k; break; } if (n === lastFar) n = n === '_metal' ? 'groan' : '_metal'; lastFar = n; const a = Math.random() * 6.283, R = n === '_call' || n === 'whistle' ? 70 + Math.random() * 50 : 150 + Math.random() * 130; _v.set(G.camera.position.x + Math.sin(a) * R, 14, G.camera.position.z + Math.cos(a) * R); const v = play(n, { pos: { x: _v.x, y: 14, z: _v.z }, dist: R * 2.6, pitch: n === 'groan' || n === 'horn' ? lerp(.8, .62, G.night) : lerp(1, .84, G.night), loud: n === 'thunder' ? 1.3 : 1, bus: A.amb, send: A.ambWet }); if (v) last[n] = ctx.currentTime; }
  }
  if (play_) {
    tGap -= dt; for (const b of G.beasts) { const vo = b.def?.voice; if (!vo || b.dead || b.visible === false || hush < .4 && !b.hunting || b.story && b.brain === 'puppet') continue; const big = b.def.kind === 'giant', col = b.def.kind === 'colossus', R = col ? 330 : big ? 150 : b.def.kind === 'heights' ? 85 : 55, d = b.dist ?? 999; if (d > R) continue;
      b._vt = (b._vt ?? 1 + Math.random() * 9) - dt * (b.hunting ? 2.6 : 1) * (1.5 - d / R); if (b._vt > 0 || tGap > 0) continue; b._vt = 6 + Math.random() * (big || col ? 15 : 10); tGap = .9 + Math.random(); b._vp ??= (col ? .68 : big ? .8 : b.def.kind === 'swarm' ? 1.3 : 1) * (.9 + Math.random() * .2);
      if (ctx.currentTime - (last[vo] ?? -9) > .3 && play(vo, { pos: b.pos, live: b, hy: (b.tpl?.H || 2) * .8, dist: Math.max(R, FAR[vo] || 0), pitch: b._vp, loud: b.hunting ? .95 : .7 })) last[vo] = ctx.currentTime; }
    const f = Math.max(G.fear, ten > .3 ? ten * .9 : 0, hidden ? .45 : 0, p.hp === 1 ? .35 : 0); if ((tBeat -= dt) <= 0 && f > .22) { tBeat = lerp(1.15, .46, f); play('heartbeat', { loud: lerp(.25, 1, f) * (.4 + .6 * hush), pitch: lerp(.92, 1.15, f) }); }
    if (chase > .12 && !loops._chase) { if ((tDrum -= dt) <= 0) { const r = Math.random(); tDrum = (r < .3 ? .27 : r < .75 ? .5 : .95) * (.85 + Math.random() * .4) * lerp(1.3, .9, chase); play('_drum', { loud: clamp(chase * 1.3) * (.55 + Math.random() * .45), pitch: .8 + Math.random() * .25, wet: .12, to: A.mood }); } if ((tShriek -= dt) <= 0) { tShriek = lerp(6, 3, chase) + Math.random() * 3; play('_shriek', { loud: .25 + .4 * chase, pitch: .75 + Math.random() * .5, wet: .25, to: A.mood }); } } else tShriek = .6;
    if (!car && p.stamina < .45 || hidden) { if ((tPant -= dt) <= 0) { const run = !hidden && !!recs.run_breath; tPant = hidden ? 3.2 + Math.random() : run ? 2.8 : lerp(1.25, 2.2, p.stamina * 2); if (run) play('run_breath', { loud: lerp(1, .4, p.stamina * 2) }); else play('breath', { loud: hidden ? .4 : lerp(.6, .25, p.stamina * 2), pitch: hidden ? 1.15 : lerp(1.9, 1.4, p.stamina * 2) }); } } else tPant = .2;
  }
  // indicator relay of a car you are in or next to
  let hz = car && (car.hazard || car.hazards) ? .8 : 0; if (!hz && play_) for (const c of G.cars) if ((c.hazard || c.hazards) && c.pos && Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) < 7) { hz = .3; break; } if (hz && (tTick -= dt) <= 0) { tTick = .435; tock = !tock; play('_tick', { loud: hz, pitch: tock ? 1 : .8, fix: true }); }
  // sputtering ignition
  const cRaw = car ? car.cond ?? car.health ?? 1 : 1, cond = clamp(cRaw > 1.5 ? cRaw / 100 : cRaw), fRaw = car ? car.fuel ?? car.gas ?? 1 : 1, low = fRaw <= 0 ? 1 : fRaw < .06 ? .8 : 0, rough = car?.dying > 0 ? 1 : clamp(Math.max((.55 - cond) * 1.9, low)); if ((tMiss -= dt) <= 0) { const bad = Math.random() < rough * .6; miss = bad ? .12 + Math.random() * .4 : 1; tMiss = bad ? .04 + Math.random() * .12 : .05 + Math.random() * .5 * (1.15 - rough); }
  { const q = Math.hypot(p.pos.x - px, p.pos.z - pz) / Math.max(dt, .001); px = p.pos.x; pz = p.pos.z; if (q < 80) moveV += (q - moveV) * (1 - Math.exp(-6 * dt)); }
  if (acc < .05) return; const T = acc; acc = 0;
  // ---- mix, 20 times a second ----
  for (const n of want) if (!loops[n] ? recs[n] || bank[n] : !loops[n].rec && recs[n]) layer(n);
  for (const v of voices) if (v.lp) place(v, false);
  const menu = st === 'menu' || st === 'files', dead = st === 'dead', dying = st === 'dying', paused = st === 'paused', N = G.night, fear = play_ ? Math.max(G.fear, ten * .85) : 0, D = speaking ? 1 : 0, dtc = speaking ? .12 : .5;
  set(A.vol.gain, clamp(G.volume ?? .8) * (paused ? .45 : 1), .08); set(A.muf.frequency, paused ? 420 : hidden ? 620 : dead ? 500 : dying ? 1500 : car ? 5200 : 16000, .15); const hq = .012 + .988 * hush * hush; set(A.bed.gain, (dying ? .25 : dead ? .35 : menu ? .6 : 1) * hq * (1 - .55 * D), hush < .9 ? .1 : dtc); set(A.world.gain, (dead ? .3 : 1) * (1 - .3 * D), dtc); set(A.mood.gain, play_ ? (hidden ? .7 : 1) * hq * (1 - .4 * D) : 0, dying ? .5 : hush < .9 ? .1 : .25);
  set(A.bedWet.gain, .22 * hq * (1 - .55 * D), hush < .9 ? .1 : dtc); set(A.amb.gain, hq, hush < .9 ? .1 : .5); set(A.ambWet.gain, hq, hush < .9 ? .1 : .5); set(A.oL.gain, room ? 0 : 1, .05); set(A.oS.gain, room ? 0 : 1, .05); set(A.iL.gain, room ? .8 : 0, .05); set(A.iS.gain, room ? 1.5 : 0, .05);
  // wind: funnels along streets, opens at crossings, howls on the bridge, dies against walls
  const c = G.camera.position, ox = Math.abs(roadOff(c.x)), oz = Math.abs(roadOff(c.z)), cross = smooth(16, 4, ox) * smooth(16, 4, oz), street = Math.max(smooth(12, 5, ox), smooth(12, 5, oz)), bridge = smooth(BRIDGE_Z + 25, BRIDGE_Z - 20, c.z), open = clamp(.35 + .25 * street + .4 * cross + bridge, 0, 1.5) + clamp(c.y / 60) * .5;
  if ((tGust -= T) <= 0) { tGust = 2 + Math.random() * 6; gustT = Math.random(); } gust += (gustT - gust) * (1 - Math.exp(-.7 * T));
  // indoors the weather stays outside: a house lets some through, canvas lets most, concrete none
  const air = !room ? 1 : room === 'tent' ? .5 : room === 'house' ? .22 : 0, dull = !room ? 1 : room === 'tent' ? .5 : .14;
  mixLoop('_room', room ? room === 'shelter' ? .5 : .28 : 0, 9000, 1, .3); mixLoop('_chase', chase > .1 ? .9 * smooth(.08, .6, chase) : 0, lerp(1800, 12000, chase), lerp(.9, 1.05, chase), chase > .1 ? .25 : .8);
  mixLoop('_wind', air * (.08 + .24 * open) * (.45 + gust) * (menu ? 1.1 : 1), dull * lerp(500, 3600, clamp(open * .6 + gust * .4)), .82 + .3 * gust + .1 * bridge, .5);
  mixLoop('_rain', .27 * air, dull * lerp(7000, 9500, open), 1, .5); mixLoop('_roof', (hidden ? .5 : car ? .32 : room === 'tent' ? .4 : room === 'house' ? .1 : 0) * hq, hidden ? 3800 : 6000, 1, .15);
  mixLoop('_drone', (.15 + .2 * N + .14 * fear) * (dead ? 1.5 : 1) * (1 + .7 * ten), lerp(190, 520, clamp(N * .6 + fear * .5)), lerp(1.06, .8, N) * (1 + .03 * Math.sin(G.t * .11)), .8);
  // tension: strings creep in well before you understand why
  mixLoop('_strings', .3 * smooth(.12, .75, fear) + .07 * N * (.5 + .5 * Math.sin(G.t * .07)) * (play_ ? 1 : 0), lerp(700, 4200, fear), .9 + .16 * fear, .5); mixLoop('_trem', .26 * smooth(.42, 1, fear) + .1 * chase, lerp(1500, 7000, fear), .86 + .26 * fear, .4);
  // engine
  if (car?.cut > 0) miss = .08; const on = car && (car.on ?? car.running ?? car.engine ?? true) && !car.dead && !car.broken, sp = Math.abs(typeof car?.speed === 'number' ? car.speed : typeof car?.v === 'number' ? car.v : moveV); let goal = 24; if (on) { const e = [0, 5.5, 11, 18, 40]; let i = 0; while (i < 3 && sp > e[i + 1]) i++; goal = i ? lerp(46, 88, clamp((sp - e[i]) / (e[i + 1] - e[i]))) : lerp(24, 82, sp / 5.5); goal *= 1 - .3 * (1 - miss) * rough; } rpm += (goal - rpm) * (1 - Math.exp(-5 * T)); const x = smooth(34, 62, rpm), eg = on ? miss : 0;
  mixLoop('_idle', .42 * eg * (1 - x), 2200 + 900 * x, clamp(rpm / 25, .5, 2.4), .035); mixLoop('_rev', .5 * eg * x, lerp(1600, 4200, clamp(rpm / 90)), clamp(rpm / 80, .4, 1.5), .035); mixLoop('_tyres', car ? .4 * smooth(1, 16, sp) : 0, 1200 + sp * 260, .8 + sp * .02, .12);
  // nearest burning flare
  let fl = null, fd = 45; for (const f of G.flares) { const d = Math.hypot(f.pos.x - c.x, f.pos.z - c.z); if (d < fd && (f.life ?? 1) > 0) { fd = d; fl = f; } } if (burn.life > ctx.currentTime) { const d = Math.hypot(burn.pos.x - c.x, burn.pos.z - c.z); if (d < fd) { fd = d; fl = burn; } } mixLoop('flareburn', fl ? .42 * Math.pow(1 - fd / 45, 1.5) / (1 + fd * .12) : 0, 1200 + 9000 * Math.exp(-fd / 18), 1, .12); if (fl && loops.flareburn?.pan) { const e = G.camera.matrixWorld.elements; set(loops.flareburn.pan.pan, clamp(((fl.pos.x - c.x) * e[0] + (fl.pos.z - c.z) * e[2]) / (fd + .5), -1, 1) * .8 * clamp(fd / 2)); }
}
export const _dbg = { bank, recs, vo, talk, load, get man() { return man; }, get loading() { return line.length + busy; }, voices, loops, kit, keep, get nodes() { return A; } };
