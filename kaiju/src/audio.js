// every sound is synthesized, nothing to download
let ac, out, mus, noise, on = true, timer, step = 0, next = 0, hot = 0;
export const A = {
  start() {
    if (ac) { ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const cp = ac.createDynamicsCompressor(); cp.threshold.value = -16; cp.connect(ac.destination);
    out = ac.createGain(); out.gain.value = on ? .8 : 0; out.connect(cp); mus = ac.createGain(); mus.gain.value = .5; mus.connect(out);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    next = ac.currentTime + .1; timer = setInterval(beat, 90);
  },
  toggle() { on = !on; if (out) out.gain.setTargetAtTime(on ? .8 : 0, ac.currentTime, .05); return on; },
  hush(v) { if (ac) v ? ac.suspend() : ac.resume(); },
  hot(v) { hot = v; },
  swing(p = 1) { nz(.13, 900 * p, 3200 * p, .16, 1.2); },
  hit(big) { nz(.09, big ? 900 : 1900, 300, big ? .5 : .32, .8); tone('triangle', big ? 170 : 260, big ? 45 : 90, big ? .22 : .11, big ? .6 : .35); if (big) tone('square', 90, 40, .12, .12); },
  pop() { tone('sine', 320, 900, .12, .22); nz(.12, 2600, 800, .16, 1); },
  coin(i = 0) { const f = 1050 * Math.pow(1.0595, i % 9); tone('sine', f, f, .07, .13); tone('sine', f * 1.5, f * 1.5, .16, .1, .05); },
  roll() { nz(.22, 500, 1500, .16, .8); },
  hurt() { tone('sawtooth', 210, 80, .2, .22); nz(.12, 700, 200, .3, .7); },
  shoot() { tone('square', 620, 130, .14, .14); nz(.12, 1600, 400, .25, .8); },
  level() { [523, 659, 784, 1047].forEach((f, i) => { tone('triangle', f, f, .32, .24, i * .085); tone('sine', f * 2, f * 2, .3, .07, i * .085); }); },
  buy() { tone('triangle', 660, 660, .1, .22); tone('triangle', 990, 990, .25, .22, .09); nz(.05, 4000, 3000, .1, 1); },
  no() { tone('square', 170, 140, .13, .1); },
  tap() { tone('sine', 700, 560, .05, .12); },
  heal() { tone('sine', 440, 880, .28, .2); tone('sine', 660, 1320, .32, .1, .06); },
  boom(v = 1) { tone('sine', 105, 28, .75, .8 * v); nz(.6, 700, 60, .55 * v, .6); },
  roar() { for (const [f, d] of [[92, 0], [61, .05], [138, .02]]) { const o = ac?.createOscillator(); if (!o) return; const g = ac.createGain(), l = ac.createBiquadFilter(), v = ac.createOscillator(), vg = ac.createGain(), t = ac.currentTime + d; o.type = 'sawtooth'; o.frequency.setValueAtTime(f * .7, t); o.frequency.linearRampToValueAtTime(f * 1.5, t + .3); o.frequency.exponentialRampToValueAtTime(f * .55, t + 1.7); v.frequency.value = 27; vg.gain.value = f * .22; v.connect(vg).connect(o.frequency); l.type = 'lowpass'; l.frequency.setValueAtTime(300, t); l.frequency.linearRampToValueAtTime(1500, t + .35); l.frequency.linearRampToValueAtTime(240, t + 1.7); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.32, t + .15); g.gain.exponentialRampToValueAtTime(.001, t + 1.8); o.connect(l).connect(g).connect(out); o.start(t); v.start(t); o.stop(t + 1.9); v.stop(t + 1.9); } nz(1.4, 500, 180, .4, .7); },
  beam() { tone('sawtooth', 130, 340, .9, .22); nz(.95, 1200, 2400, .35, .5); },
  win() { [392, 523, 659, 784, 1047, 1319].forEach((f, i) => { tone('triangle', f, f, .7, .22, i * .13); tone('sawtooth', f / 2, f / 2, .5, .06, i * .13); }); }
};
function env(g, v, d, t) { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); }
function tone(type, a, b, d, v, del = 0, dest) { if (!ac) return; const t = ac.currentTime + del, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + d); env(g, v, d, t); o.connect(g).connect(dest || out); o.start(t); o.stop(t + d + .02); }
function nz(d, a, b, v, q, del = 0, dest) { if (!ac) return; const t = ac.currentTime + del, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(b, t + d); env(g, v, d, t); s.connect(f).connect(g).connect(dest || out); s.start(t, Math.random() * .5); s.stop(t + d + .02); }
// drums and plucks: calm in the meadow, driving in the boss fight
const mel = [0, 3, 7, 10, 12, 10, 7, 3], root = [110, 110, 87.3, 98];
function beat() {
  if (!ac || ac.state !== 'running') return;
  if (next < ac.currentTime) next = ac.currentTime + .05;
  while (next < ac.currentTime + .2) {
    const d = next - ac.currentTime, s = step % 16, r = root[(step >> 4) % 4];
    if (hot) { if (s % 4 === 0 || s === 6 || s === 14) { tone('sine', 120, 42, .28, .5, d, mus); } if (s % 2) nz(.04, 6000, 5000, .08, 1, d, mus); if (s === 4 || s === 12) nz(.14, 1500, 700, .3, .7, d, mus); if (s % 2 === 0) tone('sawtooth', r / 2, r / 2, .16, .09, d, mus); if (s === 0) tone('sawtooth', r * 2, r * 2.01, 1.1, .05, d, mus); }
    else { if (s % 4 === 0) { const f = r * 2 * Math.pow(2, mel[(step >> 2) * 3 % 8] / 12); tone('triangle', f, f, .8, .13, d, mus); tone('sine', f * 2, f * 2, .5, .04, d, mus); } if (s === 0) tone('sine', r, r, 1.7, .16, d, mus); if (s === 0 || s === 10) tone('sine', 90, 50, .2, .2, d, mus); }
    step++; next += hot ? .125 : .16;
  }
}
