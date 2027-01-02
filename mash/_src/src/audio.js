// All sound is synthesised here. Nothing to download, nothing to license.
let ctx, master, sfxBus, musBus, verb, noiseBuf, started = false;
const store = { get(k, d) { try { const v = localStorage.getItem('mash.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('mash.' + k, JSON.stringify(v)); } catch {} } };
export { store };
let muted = store.get('muted', false);
let musicOff = store.get('nomusic', false);

function boot() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC({ latencyHint: 'interactive' });
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.16;
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.85;
  musBus = ctx.createGain(); musBus.gain.value = musicOff ? 0 : 0.34;
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 1.7, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8); }
  verb.buffer = ir;
  const vg = ctx.createGain(); vg.gain.value = 0.32; verb.connect(vg); vg.connect(comp);
  sfxBus.connect(comp); musBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
  const n = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) nd[i] = Math.random() * 2 - 1;
}
export function unlock() { boot(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); started = true; }
['pointerdown', 'keydown', 'touchend'].forEach(e => addEventListener(e, unlock, { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : started && ctx.resume(); });
export const isMuted = () => muted;
export function setMuted(v) { muted = v; store.set('muted', v); if (master) master.gain.setTargetAtTime(v ? 0 : 0.9, ctx.currentTime, 0.02); }
export const isMusicOff = () => musicOff;
export function setMusicOff(v) { musicOff = v; store.set('nomusic', v); if (musBus) musBus.gain.setTargetAtTime(v ? 0 : 0.34, ctx.currentTime, 0.05); }

const ok = () => ctx && ctx.state === 'running' && !muted;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function env(g, t, a, peak, d, end = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); }
function out(g, o = {}) {
  let n = g;
  if (o.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); n.connect(p); n = p; }
  n.connect(o.bus || sfxBus);
  if (o.wet) { const w = ctx.createGain(); w.gain.value = o.wet; n.connect(w); w.connect(verb); }
}
export function tone(o) {
  if (!ok()) return;
  const t = (o.at || ctx.currentTime) + (o.delay || 0), g = ctx.createGain(), os = ctx.createOscillator();
  os.type = o.type || 'sine'; os.frequency.setValueAtTime(o.f, t);
  if (o.to) os.frequency.exponentialRampToValueAtTime(Math.max(8, o.to), t + (o.slide || o.d || 0.1));
  env(g, t, o.a ?? 0.002, o.v ?? 0.2, o.d ?? 0.1);
  if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; os.connect(f); f.connect(g); } else os.connect(g);
  out(g, o); os.start(t); os.stop(t + (o.a ?? 0.002) + (o.d ?? 0.1) + 0.03);
}
export function noise(o) {
  if (!ok()) return;
  const t = (o.at || ctx.currentTime) + (o.delay || 0), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.playbackRate.value = o.rate || 1;
  f.type = o.ft || 'bandpass'; f.Q.value = o.q ?? 0.8; f.frequency.setValueAtTime(o.f || 1000, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.slide || o.d));
  env(g, t, o.a ?? 0.001, o.v ?? 0.2, o.d ?? 0.1);
  s.connect(f); f.connect(g); out(g, o); s.start(t, Math.random()); s.stop(t + (o.a ?? 0.001) + (o.d ?? 0.1) + 0.03);
}
const PENTA = [0, 2, 4, 7, 9];
export const scaleNote = (i, root = 72) => root + PENTA[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);
const r = (a, b) => a + Math.random() * (b - a);
let last = {};
const gate = (k, ms) => { const n = performance.now(); if (n - (last[k] || 0) < ms) return false; last[k] = n; return true; };

export const sfx = {
  hover(i = 0) { if (!gate('hov', 28)) return; tone({ f: mtof(scaleNote(i, 76)), v: 0.05, d: 0.09, type: 'triangle', wet: 0.3 }); noise({ f: 5200, v: 0.02, d: 0.015 }); },
  click() { noise({ f: 2600, v: 0.22, d: 0.02, q: 1.4 }); tone({ f: 210, to: 90, v: 0.3, d: 0.06 }); tone({ f: 1250, v: 0.05, d: 0.03, type: 'square' }); },
  // Arcade button: down-clunk then a lighter up-tick.
  plungeDown(i = 0) { noise({ f: 1500, v: 0.38, d: 0.035, q: 1 }); tone({ f: 170, to: 62, v: 0.55, d: 0.1 }); const f = mtof(scaleNote(i, 60)); tone({ f, v: 0.2, d: 0.5, type: 'triangle', wet: 0.45 }); tone({ f: f * 2, v: 0.09, d: 0.32, wet: 0.5 }); tone({ f: f * 3.01, v: 0.03, d: 0.14 }); },
  plungeUp() { noise({ f: 3600, v: 0.12, d: 0.02, q: 2 }); tone({ f: 320, to: 460, v: 0.09, d: 0.03 }); },
  coin(i = 0, pan) { const f = mtof(scaleNote(Math.min(i, 17), 74)); tone({ f, v: 0.11, d: 0.07, type: 'square', lp: 5000, pan }); tone({ f: f * 1.5, v: 0.13, d: 0.24, type: 'triangle', delay: 0.05, wet: 0.35, pan }); },
  pop(i = 0, pan) { if (!gate('pop', 14)) return; const f = mtof(scaleNote(Math.min(i, 22), 64)); tone({ f: f * 0.7, to: f * 1.5, v: 0.16, d: 0.06, pan }); noise({ f: 2400, v: 0.04, d: 0.02, pan }); },
  bad() { tone({ f: 190, to: 90, v: 0.26, d: 0.28, type: 'sawtooth', lp: 900 }); tone({ f: 143, to: 68, v: 0.22, d: 0.3, type: 'square', lp: 600 }); },
  hit(p = 1) { if (!gate('hit', 22)) return; noise({ f: 1700 * p, to: 500, v: 0.3, d: 0.07 }); tone({ f: 240 * p, to: 70, v: 0.34, d: 0.09 }); },
  slice() { if (!gate('slice', 50)) return; noise({ f: 2600, to: 7200, v: 0.15, d: 0.13, q: 1.6, a: 0.02 }); tone({ f: 980, to: 420, v: 0.05, d: 0.12, type: 'sawtooth', lp: 3200 }); },
  thud(v = 1) { tone({ f: 120, to: 34, v: 0.7 * v, d: 0.28 }); noise({ f: 380, v: 0.3 * v, d: 0.12, ft: 'lowpass', q: 0.2 }); },
  boom(v = 1, pan) { if (!gate('boom', 45)) return; tone({ f: 150, to: 26, v: 0.85 * v, d: 0.6, pan }); noise({ f: 2400, to: 120, v: 0.6 * v, d: 0.7, ft: 'lowpass', q: 0.3, wet: 0.5, pan }); noise({ f: 4200, v: 0.16 * v, d: 0.05 }); },
  crumble(v = 1, pan) { if (!gate('crm', 40)) return; for (let i = 0; i < 5; i++) noise({ f: r(300, 1700), v: 0.2 * v, d: r(0.03, 0.09), delay: i * 0.028 + r(0, 0.02), q: 2, pan }); tone({ f: 90, to: 38, v: 0.45 * v, d: 0.22, pan }); },
  rifle() { noise({ f: 3800, to: 600, v: 0.5, d: 0.11, ft: 'lowpass', q: 0.5, wet: 0.3 }); noise({ f: 1400, v: 0.34, d: 0.035, q: 0.7 }); tone({ f: 190, to: 48, v: 0.5, d: 0.085 }); tone({ f: 2700, v: 0.03, d: 0.02, type: 'square', delay: 0.045 }); },
  gunFar(pan) { if (!gate('gf', 40)) return; noise({ f: 1500, to: 300, v: 0.14, d: 0.12, ft: 'lowpass', wet: 0.5, pan }); },
  hitmark() { tone({ f: 2100, v: 0.13, d: 0.025, type: 'square', lp: 6000 }); noise({ f: 5200, v: 0.09, d: 0.02 }); },
  headshot() { tone({ f: 2637, v: 0.2, d: 0.32, type: 'triangle', wet: 0.5 }); tone({ f: 3951, v: 0.11, d: 0.24, delay: 0.015, wet: 0.5 }); noise({ f: 6200, v: 0.16, d: 0.03 }); },
  kill() { tone({ f: 660, v: 0.15, d: 0.07, type: 'triangle' }); tone({ f: 990, v: 0.17, d: 0.18, type: 'triangle', delay: 0.055, wet: 0.35 }); },
  reload(step) { const f = [900, 1500, 700][step] || 1000; noise({ f, v: 0.24, d: 0.03, q: 3 }); tone({ f: f / 4, v: 0.14, d: 0.03, type: 'square', lp: 1600 }); },
  empty() { noise({ f: 2600, v: 0.14, d: 0.015, q: 4 }); },
  splash(pan) { noise({ f: 900, to: 3800, v: 0.26, d: 0.2, a: 0.01, pan }); noise({ f: 2400, to: 380, v: 0.28, d: 0.6, delay: 0.1, wet: 0.35, pan }); },
  whoosh(v = 1, pan) { noise({ f: 480, to: 2600, v: 0.24 * v, d: 0.24, a: 0.06, q: 1.2, pan }); },
  swish(pan) { if (!gate('sw', 60)) return; noise({ f: 1100, to: 3800, v: 0.22, d: 0.15, a: 0.03, q: 1.6, pan }); },
  boost() { noise({ f: 300, to: 5200, v: 0.34, d: 0.55, a: 0.04, q: 0.7, wet: 0.3 }); tone({ f: 110, to: 440, v: 0.24, d: 0.42, type: 'sawtooth', lp: 1500 }); tone({ f: 660, to: 1320, v: 0.08, d: 0.3, type: 'triangle', wet: 0.5 }); },
  ring(i = 0) { const f = mtof(scaleNote(Math.min(i, 19), 69)); [1, 1.5, 2].forEach((m, k) => tone({ f: f * m, v: 0.12 / (k + 1), d: 0.55, type: 'triangle', delay: k * 0.03, wet: 0.7 })); noise({ f: 3800, v: 0.06, d: 0.12 }); },
  gateGood(i = 0) { [0, 4, 7, 12].forEach((s, k) => tone({ f: mtof(67 + s + Math.min(i, 9)), v: 0.13, d: 0.2, type: 'triangle', delay: k * 0.035, wet: 0.35 })); },
  level() { [0, 4, 7, 12, 16, 19].forEach((s, k) => { tone({ f: mtof(67 + s), v: 0.15, d: 0.34, type: 'triangle', delay: k * 0.06, wet: 0.5 }); tone({ f: mtof(79 + s), v: 0.045, d: 0.2, type: 'square', lp: 4200, delay: k * 0.06 }); }); },
  win() { [[0, 4, 7], [5, 9, 12], [7, 11, 14], [12, 16, 19, 24]].forEach((c, k) => c.forEach(s => tone({ f: mtof(60 + s), v: 0.11, d: k === 3 ? 1.1 : 0.2, type: k === 3 ? 'triangle' : 'square', lp: 3400, delay: k * 0.15, wet: 0.5 }))); },
  lose() { [7, 5, 3, 0].forEach((s, k) => tone({ f: mtof(55 + s), v: 0.18, d: 0.32, type: 'triangle', delay: k * 0.15, wet: 0.4 })); tone({ f: 85, to: 36, v: 0.5, d: 0.7, delay: 0.45 }); },
  tick(i = 0) { tone({ f: 880 + i * 26, v: 0.07, d: 0.025, type: 'square', lp: 5000 }); },
  count(go) { tone({ f: go ? 1046 : 523, v: 0.25, d: go ? 0.55 : 0.16, type: 'square', lp: 2800, wet: 0.35 }); },
  honk() { [233, 294].forEach(f => tone({ f: f * r(0.97, 1.03), to: f * 0.84, v: 0.3, d: 0.24, type: 'sawtooth', lp: 1700 })); noise({ f: 1100, v: 0.09, d: 0.2, q: 3 }); },
  bell() { [2093, 2637].forEach((f, k) => tone({ f, v: 0.13, d: 0.55, delay: k * 0.09, type: 'triangle', wet: 0.5 })); },
  stomp(v = 1) { tone({ f: 70, to: 22, v: 0.95 * v, d: 0.5 }); noise({ f: 210, v: 0.5 * v, d: 0.24, ft: 'lowpass', q: 0.3, wet: 0.5 }); },
  heart(v = 1) { tone({ f: 62, to: 38, v: 0.7 * v, d: 0.11 }); tone({ f: 56, to: 34, v: 0.5 * v, d: 0.13, delay: 0.17 }); },
  roar(p = 1, v = 1) {
    if (!ok()) return;
    const t = ctx.currentTime, g = ctx.createGain(), f = ctx.createBiquadFilter(), sh = ctx.createWaveShaper(), c = new Float32Array(257);
    for (let i = 0; i < 257; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 5); } sh.curve = c;
    f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(300 * p, t); f.frequency.linearRampToValueAtTime(950 * p, t + 0.28); f.frequency.exponentialRampToValueAtTime(190 * p, t + 1.3);
    env(g, t, 0.07, 0.75 * v, 1.25);
    [58, 73, 111].forEach(q => { const o = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(q * p * 1.25, t); o.frequency.exponentialRampToValueAtTime(q * p * 0.66, t + 1.3); l.frequency.value = r(22, 37); lg.gain.value = q * 0.25; l.connect(lg); lg.connect(o.frequency); o.connect(sh); o.start(t); l.start(t); o.stop(t + 1.45); l.stop(t + 1.45); });
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; const ng = ctx.createGain(); ng.gain.value = 0.5; n.connect(ng); ng.connect(sh); n.start(t); n.stop(t + 1.45);
    sh.connect(f); f.connect(g); out(g, { wet: 0.55 });
  },
};

// Continuous voices: engine, wind, skid, beam.
export function loop(kind) {
  let nodes = null;
  function make() {
    if (nodes || !ctx) return;
    const g = ctx.createGain(); g.gain.value = 0; g.connect(sfxBus);
    const f = ctx.createBiquadFilter(); f.connect(g);
    const src = [];
    if (kind === 'engine') { f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 2; [[1, 'sawtooth', .5], [0.5, 'square', .4], [2.01, 'sawtooth', .16]].forEach(([m, type, v]) => { const o = ctx.createOscillator(), vg = ctx.createGain(); vg.gain.value = v; o.type = type; o.frequency.value = 60 * m; o.connect(vg); vg.connect(f); o.start(); src.push([o, m]); }); }
    else if (kind === 'beam') { f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.9; [[1, 'sawtooth'], [1.5, 'sawtooth'], [2.02, 'square']].forEach(([m, type]) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = 110 * m; o.connect(f); o.start(); src.push([o, m]); }); }
    else { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; f.type = 'bandpass'; f.Q.value = kind === 'skid' ? 7 : 0.6; f.frequency.value = kind === 'skid' ? 1500 : 500; n.connect(f); n.start(); src.push([n, 0]); }
    nodes = { g, f, src };
  }
  return {
    set(v, freq, cut) { if (!ok() && !nodes) return; make(); if (!nodes) return; const t = ctx.currentTime; nodes.g.gain.setTargetAtTime(v, t, 0.05); if (freq) nodes.src.forEach(([o, m]) => m && o.frequency.setTargetAtTime(freq * m, t, 0.04)); if (cut) nodes.f.frequency.setTargetAtTime(cut, t, 0.05); },
    stop() { if (!nodes) return; const n = nodes; nodes = null; n.g.gain.setTargetAtTime(0, ctx.currentTime, 0.06); setTimeout(() => { n.src.forEach(([o]) => { try { o.stop(); } catch {} }); n.g.disconnect(); }, 500); },
  };
}

// Little step sequencer. A song is {bpm, root, prog, bass, kick, snare, hat, lead, wave, pad}
export function playSong(song) {
  let step = 0, next = 0, timer, intensity = 0.4, dead = false;
  function sched() {
    if (dead) return;
    if (ctx && ctx.state === 'running') {
      if (next < ctx.currentTime) next = ctx.currentTime + 0.06;
      while (next < ctx.currentTime + 0.18) { if (!musicOff && !muted) hitStep(step, next); next += 60 / song.bpm / 4; step++; }
    }
    timer = setTimeout(sched, 60);
  }
  function hitStep(s, at) {
    const i = s % 16, bar = Math.floor(s / 16), ch = song.prog[bar % song.prog.length], root = song.root + ch[0], B = musBus;
    const on = (p, k) => p && p[k % p.length] !== '.' && p[k % p.length] !== ' ';
    if (on(song.kick, i)) tone({ at, f: 145, to: 42, v: 0.75, d: 0.17, bus: B });
    if (intensity > 0.25 && on(song.snare, i)) { noise({ at, f: 1900, v: 0.34, d: 0.11, bus: B, wet: 0.15 }); tone({ at, f: 210, to: 130, v: 0.2, d: 0.07, bus: B }); }
    if (intensity > 0.15 && on(song.hat, i)) noise({ at, f: 8200, ft: 'highpass', v: i % 4 === 2 ? 0.15 : 0.075, d: 0.03, bus: B });
    if (song.bass[i] !== '.') { const n = root - 24 + (song.bass[i] === 'o' ? 12 : song.bass[i] === '5' ? 7 : 0); tone({ at, f: mtof(n), v: 0.44, d: 0.16, type: song.wave || 'sawtooth', lp: 380 + intensity * 900, bus: B }); }
    if (i === 0 && song.pad) ch[1].forEach(x => tone({ at, f: mtof(song.root + ch[0] + x), v: 0.06, a: 0.25, d: 60 / song.bpm * 4.2, type: 'sawtooth', lp: 1100, bus: B, wet: 0.5 }));
    if (song.lead && intensity > 0.45 && song.lead[s % song.lead.length] !== '.') { const k = parseInt(song.lead[s % song.lead.length], 36); tone({ at, f: mtof(scaleNote(k, song.root + 12 + ch[0] * 0)), v: 0.11, d: 0.19, type: song.leadWave || 'square', lp: 2600, bus: B, wet: 0.45 }); }
  }
  sched();
  return { intensity(v) { intensity = v; }, stop() { dead = true; clearTimeout(timer); } };
}
const MIN = [0, 3, 7], MAJ = [0, 4, 7];
export const SONGS = {
  drive: { bpm: 118, root: 57, prog: [[0, MIN], [-4, MAJ], [3, MAJ], [-2, MAJ]], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x.xox.xox.xox.xo', lead: '4...5...7.5.....4...2...0.......', pad: 1, leadWave: 'sawtooth' },
  toy: { bpm: 138, root: 60, prog: [[0, MAJ], [-3, MIN], [5, MAJ], [7, MAJ]], kick: 'x.....x.x.......', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', bass: 'x...5...o...5...', wave: 'triangle', lead: '0.2.4.5.4.2.0...2.4.5.7.5.4.2...', leadWave: 'triangle' },
  war: { bpm: 112, root: 50, prog: [[0, MIN], [0, MIN], [-4, MAJ], [-2, MAJ]], kick: 'x..x..x.x..x..x.', snare: '....x..x....x...', hat: 'x.xxx.xxx.xxx.xx', bass: 'x.xx..x.x.xx..xo', pad: 1 },
  pits: { bpm: 126, root: 45, prog: [[0, MIN], [1, MAJ], [0, MIN], [-2, MAJ]], kick: 'x..xx..xx..xx..x', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', bass: 'xx.xxx.xxx.xxo.o', pad: 1, lead: '0...1.0.....2.1.0...........4.2.', leadWave: 'sawtooth' },
  float: { bpm: 92, root: 57, prog: [[0, [0, 4, 7, 11]], [-3, [0, 3, 7, 10]], [-7, [0, 4, 7, 11]], [-5, MAJ]], kick: 'x.........x.....', snare: '........x.......', hat: '..x...x...x...x.', bass: 'x.....5...o.....', wave: 'triangle', pad: 1, lead: '4.....5...7.....9.....7...5.....', leadWave: 'sine' },
  stomp: { bpm: 104, root: 48, prog: [[0, MAJ], [0, MAJ], [5, MAJ], [-2, MAJ]], kick: 'x...x...x...x...', snare: '....x.......x.x.', hat: '..x...x...x...xx', bass: 'x..xo..xx..xo.5.', wave: 'square', lead: '0..2..4.5..4..2.', leadWave: 'square' },
  village: { bpm: 128, root: 62, prog: [[0, MAJ], [5, MAJ], [-3, MIN], [7, MAJ]], kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: 'x...5...x...5...', wave: 'triangle', lead: '4.5.7...5.4.2...4.2.0...2.......', leadWave: 'triangle' },
  dread: { bpm: 60, root: 36, prog: [[0, [0, 1, 7]], [0, [0, 6, 7]], [-1, [0, 1, 8]]], kick: '................', snare: '................', hat: '................', bass: 'x...............', pad: 1 },
  crowd: { bpm: 122, root: 60, prog: [[0, MAJ], [7, MAJ], [-3, MIN], [5, MAJ]], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: '..x...x...x...x.', wave: 'sawtooth', lead: '7.....5.4.......5.....4.2.......', leadWave: 'triangle', pad: 1 },
};
