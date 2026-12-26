// Everything you hear is made here, live. No samples.
const P = [0, 2, 4, 7, 9]; // major pentatonic
let ctx, out, wet, padF, padG, on = true, lastEat = 0;
try { on = localStorage.getItem('mutana-sound') !== 'off'; } catch {}
export const hz = (n, base = 196) => base * 2 ** ((P[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);
export const isOn = () => on;
function init() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); out = ctx.createGain(); out.gain.value = on ? 0.85 : 0;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; out.connect(lim).connect(ctx.destination);
  const len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l = 0; for (let i = 0; i < len; i++) { const k = 0.12 + 0.6 * (1 - i / len) ** 2; l += ((Math.random() * 2 - 1) - l) * k; d[i] = l * (1 - i / len) ** 2.8; } }
  const cv = ctx.createConvolver(); cv.buffer = ir; wet = ctx.createGain(); wet.gain.value = 0.55; wet.connect(cv).connect(out);
  // the sea: three slow voices through a filter that moves with the scroll
  padF = ctx.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 500; padF.Q.value = 0.4; padG = ctx.createGain(); padG.gain.value = 0; padF.connect(padG); padG.connect(out); padG.connect(wet);
  [98, 146.83, 246.94, 293.66].forEach((f, i) => {
    for (const det of [-5, 6]) { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = i < 2 ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = det; g.gain.value = 0.16 / (i + 1); l.frequency.value = 0.04 + i * 0.023; lg.gain.value = 0.07 / (i + 1); l.connect(lg).connect(g.gain); o.connect(g).connect(padF); o.start(); l.start(); }
  });
  padG.gain.setTargetAtTime(0.16, ctx.currentTime, 2.5);
}
export function wake() { if (!on) return; init(); if (ctx && ctx.state !== 'running') ctx.resume(); }
export function toggle() { on = !on; try { localStorage.setItem('mutana-sound', on ? 'on' : 'off'); } catch {} if (on) wake(); if (ctx) out.gain.setTargetAtTime(on ? 0.85 : 0, ctx.currentTime, 0.08); return on; }
const ok = () => ctx && on && ctx.state === 'running';
function voice(f, { type = 'sine', at = 0, a = 0.004, d = 0.3, v = 0.2, to, send = 0.4, bend = 0.06, pan = 0 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + bend);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0004, t + a + d);
  let n = g; if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); n = p; }
  const s = ctx.createGain(); s.gain.value = send; o.connect(g); n.connect(out); n.connect(s); s.connect(wet); o.start(t); o.stop(t + a + d + 0.05);
}
function noise(d, f0, f1, v, at = 0, q = 0.8, type = 'lowpass') {
  const n = ctx.sampleRate * d, b = ctx.createBuffer(1, n, ctx.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + at; s.buffer = b; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + d * 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(f).connect(g); g.connect(out); g.connect(wet); s.start(t);
}
export const sfx = {
  drop(n = 5, v = 0.24) { if (!ok()) return; const f = hz(n, 294); voice(f * 0.62, { to: f * 1.5, bend: 0.07, d: 0.16, v, send: 0.5 }); },
  tick(n = 12) { if (!ok()) return; voice(hz(n, 294), { d: 0.045, v: 0.05, send: 0.15 }); },
  pop(n, v = 0.2) { if (!ok()) return; const f = hz(n, 220); voice(f * 0.5, { to: f, bend: 0.045, d: 0.34, v, send: 0.6 }); voice(f * 2, { d: 0.12, v: v * 0.28, at: 0.02 }); },
  note(n, v = 0.2, pan = 0) { if (!ok()) return; const f = hz(n, 196); voice(f, { type: 'triangle', d: 0.75, v, send: 0.7, pan }); voice(f * 2, { d: 0.35, v: v * 0.35, send: 0.5, pan }); voice(f * 4.01, { d: 0.09, v: v * 0.12, pan }); },
  press() { if (!ok()) return; voice(180, { to: 90, bend: 0.05, d: 0.08, v: 0.22, send: 0.1 }); voice(hz(9, 294), { d: 0.14, v: 0.1, at: 0.025 }); },
  bad() { if (!ok()) return; voice(196, { type: 'triangle', d: 0.16, v: 0.16 }); voice(174.6, { type: 'triangle', d: 0.26, v: 0.16, at: 0.11 }); },
  bubbles(k = 6) { if (!ok()) return; for (let i = 0; i < k; i++) { const f = 380 + Math.random() * 900; voice(f, { to: f * 1.7, bend: 0.05, d: 0.07, v: 0.07, at: i * 0.045 + Math.random() * 0.03, pan: Math.random() - 0.5 }); } },
  whoosh() { if (!ok()) return; noise(0.7, 240, 1500, 0.11, 0, 1.2, 'bandpass'); },
  gulp() { if (!ok()) return; voice(420, { to: 130, bend: 0.13, d: 0.18, v: 0.26, send: 0.4 }); sfx.bubbles(4); },
  chord() { if (!ok()) return; [0, 2, 4, 5, 7, 9].forEach((n, i) => voice(hz(n, 196), { type: 'triangle', d: 1.7, v: 0.1, at: i * 0.055, send: 0.9 })); },
  eat(n, pan) { if (!ok()) return; const t = performance.now(); if (t - lastEat < 110) return; lastEat = t; voice(hz(n, 392), { d: 0.16, v: 0.045, send: 0.8, pan }); },
  fall() { if (!ok()) return; voice(1500, { to: 140, bend: 1, d: 1.05, v: 0.09, a: 0.2, send: 0.6 }); noise(1.1, 500, 3800, 0.12, 0, 0.8, 'bandpass'); },
  boom() { if (!ok()) return; voice(120, { to: 27, bend: 0.7, d: 2.4, v: 0.95, send: 0.5 }); noise(2.8, 1600, 60, 0.75); padG.gain.cancelScheduledValues(ctx.currentTime); padG.gain.setTargetAtTime(0.015, ctx.currentTime, 0.05); padG.gain.setTargetAtTime(0.16, ctx.currentTime + 2.2, 2.5); },
};
export function depth(x) { if (ok()) padF.frequency.setTargetAtTime(260 + 1100 * x, ctx.currentTime, 0.6); }
