// Menus, heads-up display, touch controls, the title scene and the anomaly files viewer.
import { THREE, G, P, BRIDGE_END, clamp, lerp, damp, smooth, angDiff, Batch, M } from './core.js';
import { DEFS, template } from './director.js';
import { Beast } from './beast.js';

const $ = id => document.getElementById(id), v = new THREE.Vector3();
const KEY = 'greywater1', save = { best: 0, volume: .8, sens: 1, known: [], hints: [] };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { } };
const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const show = (id, on) => { const e = $(id); if (e.hidden === on) e.hidden = !on; };
const text = (e, s) => { if (e._t !== s) { e._t = s; e.textContent = s; } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HEIGHTS = [1.02, .86, 1.16, .94, 1.3, .9, 1.08, .8, 1.2];

const KEYS = [['Walk', 'W A S D or arrows'], ['Run', 'Shift'], ['Crouch', 'Ctrl or C'], ['Look', 'Mouse'], ['Use, take, hide, drive', 'E, or hold E'], ['Flashlight', 'F'], ['Throw a flare', 'Q or right click'], ['Car handbrake', 'Space'], ['Car view', 'C or V'], ['Pause', 'Esc or P']];
const TOUCH = [['Walk or steer', 'Drag on the left half'], ['Look', 'Drag on the right half'], ['Run', 'Tap Run to switch it on or off'], ['Use, take, hide, drive', 'Tap or hold Use'], ['Flashlight', 'Light'], ['Throw a flare', 'Flare'], ['Car handbrake', 'Brake'], ['Car view', 'View']];
const settingsHTML = '<label class="set">Sound <input type="range" data-set="volume" min="0" max="1" step=".05"></label><label class="set">Look speed <input type="range" data-set="sens" min=".3" max="2.5" step=".1"></label>';

// ---------------------------------------------------------------- title lettering
// Six Caps comes from Google Fonts. If that is blocked, the same kind of tall thin letters are drawn here instead.
const GLYPH = { G: 'M17 26V14Q17 4 10 4T3 14V86Q3 96 10 96T17 86V52H10', R: 'M3 100V4H9Q17 4 17 15V39Q17 50 9 50H3M9 50L17 100', E: 'M17 4H3V96H17M3 49H14', Y: 'M3 0L10 54L17 0M10 52V100', W: 'M3 0L8 97L13.5 8L19 97L24 0', A: 'M3 100L10 3L17 100M5 72H15', T: 'M1 4H19M10 4V100' };
function fitTitle() {
  const t = $('title'), W = innerWidth, Hh = innerHeight; if (!t || !t.offsetWidth) return; t.style.fontSize = '100px'; let w = 0; for (const c of t.children) w += c.offsetWidth;
  t.style.fontSize = Math.round(Math.min(Hh * (Hh < 460 ? .6 : .66), (W <= 640 ? .9 : .62) * W / (w / 100))) + 'px';
}
let noFont = null;
function checkFont() { const set = bad => { if (noFont !== bad) { noFont = bad; document.body.classList.toggle('nofont', bad); [...$('title').children].forEach((e, i) => { const c = 'GREYWATER'[i]; e.innerHTML = bad ? `<svg viewBox="0 0 ${c === 'W' ? 27 : 20} 100"><path d="${GLYPH[c]}"/></svg>` : c; }); } fitTitle(); }; try { document.fonts.load('40px "Six Caps"', 'GREYWATER').then(f => set(!f.length), () => set(true)); } catch { set(true); } }

// ---------------------------------------------------------------- build
let cc, beeps = {};
export function buildUI() {
  $('ui').innerHTML = `
<section id="menu" class="layer" aria-label="Title screen" hidden><h1 id="title" aria-label="Greywater">${[...'GREYWATER'].map((c, i) => `<span aria-hidden="true" style="--h:${HEIGHTS[i]}">${c}</span>`).join('')}</h1>
<div class="row"><button class="btn main" data-do="start">Start</button><button class="btn" data-do="files">Anomaly files</button><button class="btn" data-do="controls">Controls</button><span class="push"></span>${settingsHTML}<span id="best"></span></div></section>
<section id="hud" class="layer" hidden><div id="black"></div><canvas id="compass" role="img" aria-label="Compass"></canvas><p id="goal"></p>
<dl id="bag"><dt>Fuses</dt><dd id="nF"></dd><dt>Flares</dt><dd id="nL"></dd><dt>Gas cans</dt><dd id="nG"></dd><dd id="hp"></dd></dl>
<p id="seen"></p><p id="seenN" style="opacity:0"></p><button id="pauseBtn" data-do="pause" aria-label="Pause"><svg width="18" height="20" aria-hidden="true"><path d="M3 2v16M15 2v16" stroke="#dde1d8" stroke-width="4"/></svg></button>
<div id="prompt" hidden><b><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="rgba(8,12,12,.55)" stroke="rgba(221,225,216,.35)" stroke-width="2"/><circle id="ringK" cx="22" cy="22" r="19" fill="none" stroke="#fff" stroke-width="3.5" stroke-dasharray="119.4" stroke-dashoffset="119.4" transform="rotate(-90 22 22)"/></svg><span style="position:relative">E</span></b><span id="promptT"></span></div>
<p id="say" role="status" style="opacity:0"></p><p id="hint" style="opacity:0"></p><div id="stam" style="opacity:0"><i></i></div>
<div id="car" hidden><div><span>Fuel</span><span class="bar" id="fuel"><i></i></span></div><div><span>Engine</span><span class="bar" id="eng"><i></i></span></div></div></section>
<section id="pad" class="layer" hidden aria-label="Touch controls"><div id="ring" hidden></div><div id="knob" hidden></div></section>
<section id="pause" class="layer sheet" role="dialog" aria-label="Paused" hidden><h2>Paused</h2><div class="row"><button class="btn main" data-do="resume">Resume</button><button class="btn" data-do="start">Restart</button><button class="btn" data-do="controls">Controls</button><button class="btn" data-do="menu">Title screen</button></div><div class="row">${settingsHTML}</div></section>
<section id="controls" class="layer sheet" role="dialog" aria-label="Controls" style="z-index:5;background:#080b0b" hidden><h2>Controls</h2><dl class="keys">${(G.touch ? TOUCH : KEYS).map(k => `<div><dt>${k[0]}</dt><dd>${k[1]}</dd></div>`).join('')}</dl><p>Find 4 fuses by the red smoke. Put them in the gate box at the bridge, north, then cross. They hear you run and they see your light. Flares drive them off.</p><div class="row"><button class="btn main" data-do="back">Back</button></div></section>
<section id="end" class="layer sheet" role="dialog" aria-label="Run over" hidden><h2 id="endH"></h2><p id="endText"></p><dl class="stats" id="stats"></dl><div class="row"><button class="btn main" data-do="start">Try again</button><button class="btn" data-do="endfiles">Anomaly files</button><button class="btn" data-do="menu">Title screen</button></div></section>
<section id="files" class="layer" aria-label="Anomaly files" hidden><div id="fhead"><h2>Anomaly files</h2><p id="fcount"></p></div><nav id="flist" aria-label="Anomalies"></nav><div id="fstage"></div><button id="fclose" class="btn" data-do="closefiles">Close</button>
<div id="finfo"><h2 id="fname"></h2><p id="fmeta"></p><p id="fblurb"></p><div class="row"><button class="btn" data-do="prev">Previous</button><button class="btn" data-do="next">Next</button><button class="btn" data-do="voice">Play its sound</button></div></div></section>`;
  $('ui').addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b) return; wake(); G.sfx('ui', null, { loud: .5 }); DO[b.dataset.do]?.(b); });
  $('ui').addEventListener('input', e => { const k = e.target.dataset.set; if (!k) return; save[k] = +e.target.value; applySettings(); store(); });
  addEventListener('pointerdown', wake); addEventListener('keydown', onKey);
  cc = $('compass').getContext('2d'); applySettings(); buildPad(); bindStage();
  checkFont(); $('fonts')?.addEventListener('load', () => setTimeout(checkFont, 50)); setTimeout(checkFont, 4000); addEventListener('resize', fitTitle);
}
function wake() { try { G.mods?.audio?.initAudio?.(); } catch { } G.volume = save.volume; }
function applySettings() { G.volume = save.volume; if (G.settings) { G.settings.volume = save.volume; G.settings.sens = save.sens; } document.querySelectorAll('[data-set]').forEach(i => { i.value = save[i.dataset.set]; }); }
function onKey(e) {
  wake(); const st = G.state;
  if (!$('controls').hidden) { if (e.code === 'Escape') { e.preventDefault(); DO.back(); } return; }
  if (st === 'files') { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.code]; if (d) { e.preventDefault(); pick(cur + d); } else if (e.code === 'Escape') DO.closefiles(); }
  else if (st === 'paused' && (e.code === 'Escape' || e.code === 'KeyP') && performance.now() - pausedAt > 250) DO.resume();
}

// ---------------------------------------------------------------- moving between screens
let pausedAt = 0, opener = null, filesFrom = 'menu';
const focus = id => { const b = $(id).querySelector('.btn.main'); if (b && !G.touch) b.focus({ preventScroll: true }); };
function screens() { const s = G.state; show('menu', s === 'menu'); show('hud', s === 'play' || s === 'dying'); document.body.classList.toggle('touch', G.touch); show('pause', s === 'paused'); $('hud').classList.toggle('bare', s === 'dying'); show('end', s === 'dead' || s === 'won'); show('files', s === 'files'); show('pad', G.touch && s === 'play'); }
const DO = {
  start() { endPuppet(); G.resetRun?.(); G.state = 'play'; hintT = 0; $('say').style.opacity = 0; $('hint').style.opacity = 0; fade = 1; screens(); document.activeElement?.blur?.(); G.grab?.(); if (!G.resetRun) G.director?.populate(); G.say('The bridge is the only way out. Its gate needs 4 fuses.', 6); },
  resume() { G.state = 'play'; screens(); document.activeElement?.blur?.(); G.grab?.(); },
  pause() { G.pause(); },
  menu() { goMenu(); focus('menu'); },
  controls(b) { opener = b; show('controls', true); focus('controls'); },
  back() { show('controls', false); opener?.focus?.({ preventScroll: true }); },
  files() { filesFrom = 'menu'; openFiles(); }, endfiles() { filesFrom = G.state; openFiles(Math.max(0, DEFS.findIndex(d => d.id === G.killer?.id))); },
  closefiles() { closeFiles(); G.state = filesFrom; screens(); focus(filesFrom === 'menu' ? 'menu' : 'end'); },
  prev() { pick(cur - 1); }, next() { pick(cur + 1); },
  voice() { const d = DEFS[cur]; if (d) G.sfx(d.voice || 'moan', null, { loud: 1, pitch: d.kind === 'giant' || d.kind === 'colossus' ? .8 : 1 }); },
};
G.pause = () => { if (G.state !== 'play') return; G.state = 'paused'; pausedAt = performance.now(); document.exitPointerLock?.(); screens(); focus('pause'); };
G.onEnd = won => {
  const t = G.runTime || 0, best = save.best, p = G.player; if (won && (!best || t < best)) { save.best = t; store(); }
  document.exitPointerLock?.(); const k = G.killer; $('end').classList.toggle('won', won); text($('endH'), won ? 'You got out' : k ? k.name : 'You died'); text($('endText'), won ? 'You crossed the bridge. Nothing followed you over.' : k ? 'This is what took you. ' + k.blurb : 'Something took you.');
  $('stats').innerHTML = [['Time', time(t)], ['Fuses', `${Math.min(p.fuses, 4)}/4`], ['Anomalies seen', `${G.seen.size}/${DEFS.length}`], ...(save.best ? [['Best escape', time(save.best)]] : [])].map(s => `<div><dt>${s[0]}</dt><dd>${s[1]}</dd></div>`).join('');
  screens(); focus('end');
};
G.onSeen = d => { if (!save.known.includes(d.id)) { save.known.push(d.id); store(); } G.sfx('spotted', null, { loud: .5 }); const e = $('seenN'); text(e, d.name); e.style.opacity = 1; seenT = 3; };
export function ready() { goMenu(); focus('menu'); }

// ---------------------------------------------------------------- title scene: the live city, slowly walking up the street while something crosses it
let pup = null, pupT = 0, menuT = 0, pupN = 0;
function goMenu() { endPuppet(); G.resetRun ? G.resetRun() : G.director?.populate(); G.state = 'menu'; G.night = .3; menuT = pupT = 0; fade = 1; text($('best'), save.best ? 'Best escape ' + time(save.best) : ''); screens(); fitTitle(); }
function endPuppet() { if (pup && G.beasts.includes(pup)) { pup.dead = false; pup.mem = {}; try { pup.def.spawn(pup); } catch { } } pup = null; }
const CROSS = 2 * P;                                       // the cross street it walks along
function menuScene(dt) {
  menuT += dt; const cam = G.camera, k = .5 - .5 * Math.cos(menuT * .035), z = lerp(160, 146, k);
  cam.position.set(2.6 + Math.sin(menuT * .21) * .12, 1.62 + Math.sin(menuT * .9) * .018, z); G.player.pos.set(2.6, 0, z + 12);
  if (!pup && (pupT -= dt) <= 0) { const big = G.beasts.filter(b => b.ready && !b.dead && b.def.kind === 'giant' && (b.up?.y ?? 1) > .9); if (big.length) { pup = big[pupN++ % big.length]; pup.dead = true; pup.side = pupN & 1 ? 1 : -1; pup.setVisible(true); pup.hunting = false; pup.pitch = pup.roll = 0; pup.place(pup.side * 30, 0, CROSS); pup.voiceT = 3; } else pupT = .5; }
  let yaw = innerWidth > innerHeight ? .27 : 0, pitch = .16;
  if (pup) { const b = pup, H = b.tpl.H * b.scale, s = clamp(H * .11, .9, 2.1), near = 1 - smooth(2, 9, Math.abs(b.pos.x)), slow = lerp(1, .35, near); b.vel.set(-b.side * s * slow, 0, 0); b.pos.addScaledVector(b.vel, dt); b.yaw = -b.side * Math.PI / 2; b.reach = damp(b.reach, 0, 2, dt); near > .3 ? b.target.copy(cam.position) : b.target.set(b.pos.x - b.side * 30, H * .5, b.pos.z); b.def.anim?.(b, dt);
    if ((b.voiceT -= dt) < 0) { b.voiceT = 11; G.sfx(b.def.voice || 'moan', b.pos, { loud: .9, pitch: .85, dist: 160 }); } const d = cam.position.z - b.pos.z; pitch = clamp(Math.atan2(H * .55, d), .1, .3); if (b.pos.x * b.side < -34) { endPuppet(); pupT = 4; } }
  menuScene.p = damp(menuScene.p ?? .16, pitch, .4, dt); cam.rotation.set(menuScene.p, yaw + Math.sin(menuT * .13) * .025, Math.sin(menuT * .3) * .004); if (Math.abs(cam.fov - 62) > .01) { cam.fov = 62; cam.updateProjectionMatrix(); }
  // now and then one of the letters grows
  if (!calm && (menuScene.t = (menuScene.t ?? 5) - dt) < 0) { menuScene.t = 7; const e = $('title').children, i = Math.floor(Math.random() * e.length); e[i].style.setProperty('--h', (.8 + Math.random() * .55).toFixed(2)); }
}

// ---------------------------------------------------------------- short messages and first-time hints
let sayT = 0, seenT = 0, hintT = 0, hintNow = null, fade = 0; const done = new Set();
G.say = (s, secs = 3.5) => { const e = $('say'); if (!e) return; text(e, s); e.style.opacity = 1; sayT = secs; };
const H = (id, key, touch, when, until) => ({ id, s: () => G.touch ? touch : key, when, until });
const HINTS = [
  H('walk', 'W A S D to walk. Hold Shift to run.', 'Drag on the left to walk, on the right to look.', () => G.runTime > 2, 'walk'),
  H('drag', 'Hold the left mouse button and drag to look around.', '', () => !G.touch && G.freeLook?.() && G.runTime > 1.5, 'x'),
  H('light', 'F switches the flashlight. They see you from further away when it is on.', 'Light switches the flashlight. They see you from further away when it is on.', () => G.runTime > 24, 'light'),
  H('flare', 'Q throws a flare. Small ones run from it. Giants stop and stare.', 'Flare throws a flare. Small ones run from it. Giants stop and stare.', () => G.fear > .35 && G.player.flares > 0, 'flare'),
  H('car', 'The cars with blinking lights still run. They need gas and they break down.', 'The cars with blinking lights still run. They need gas and they break down.', () => G.runTime > 12 && near.car && near.carD < 28, 'x'),
  H('hide', 'You can hide in dead cars, but not for long.', 'You can hide in dead cars, but not for long.', () => G.fear < .3 && G.runTime > 50 && G.prompt?.label === 'Hide in the car', 'hide'),
];
G.did = id => { done.add(id); };
function hints(dt) {
  if ((sayT -= dt) < 0) $('say').style.opacity = 0; if ((seenT -= dt) < 0) $('seenN').style.opacity = 0;
  if (hintNow) { if ((hintT -= dt) < 0 || done.has(hintNow.until) && hintT < 6) { $('hint').style.opacity = 0; save.hints.push(hintNow.id); store(); hintNow = null; hintT = 3; } return; }
  if ((hintT -= dt) > 0) return; for (const h of HINTS) { if (save.hints.includes(h.id) || done.has(h.until) || !h.when()) continue; hintNow = h; hintT = 8; text($('hint'), h.s()); $('hint').style.opacity = 1; return; }
}

// ---------------------------------------------------------------- what the compass points at
const near = { gas: null, gasD: 0, car: null, carD: 0 }, flat = a => Math.hypot(a.x - G.player.pos.x, a.z - G.player.pos.z); let nearT = 0, canLights = null;
function scan(dt) {
  if ((nearT -= dt) > 0) return; nearT = .4; near.gas = near.car = null; near.gasD = near.carD = 1e9; const p = G.player;
  // cars.js marks every gas can with its own small red light; those are the live positions
  const cans = G.gasCans || (canLights?.length ? canLights : canLights = G.lights.filter(l => l.dist === 7 && l.color === 0xff2412));
  for (const c of cans) { if (c.on === false || c.taken) continue; const d = flat(c.pos); if (d < near.gasD) { near.gasD = d; near.gas = c.pos; } }
  for (const s of G.gasStations || []) { const q = s.pos || s, d = flat(q); if (d < near.gasD) { near.gasD = d; near.gas = q; } }
  for (const c of G.cars) { if (c === p.car || c.state !== 'ok' || !(c.fuel > .02)) continue; const d = flat(c.pos); if (d < near.carD) { near.carD = d; near.car = c.pos; } }
}
const marks = [], used = [];
function compass() {
  const c = $('compass'), r = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth, Hh = 50; if (!W) return; if (c.width !== Math.round(W * r)) { c.width = Math.round(W * r); c.height = Hh * r; } const x = cc; x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, W, Hh);
  G.camera.getWorldDirection(v); const head = Math.atan2(v.x, -v.z), half = Math.min(1.15, W / 300), mid = W / 2, X = a => mid + angDiff(head, a) / half * mid; x.textAlign = 'center'; x.lineJoin = 'round';
  const word = (s, px, y, col, font) => { x.font = font; x.strokeStyle = 'rgba(4,7,7,.8)'; x.lineWidth = 3.5; x.strokeText(s, px, y); x.fillStyle = col; x.fillText(s, px, y); }, bar = (px, y0, y1, w, col) => { x.fillStyle = 'rgba(4,7,7,.6)'; x.fillRect(px - w / 2 - 1, y0 - 1, w + 2, y1 - y0 + 2); x.fillStyle = col; x.fillRect(px - w / 2, y0, w, y1 - y0); };
  for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, px = X(a); if (px < 6 || px > W - 6) continue; x.globalAlpha = smooth(0, .18, Math.min(px, W - px) / W); if (i % 6 === 0) word('NESW'[i / 6], px, 15, '#e6eae1', '600 15px Barlow,sans-serif'); else bar(px, i % 3 ? 7 : 4, 13, 1, 'rgba(221,225,216,.7)'); } x.globalAlpha = 1;
  const p = G.player, add = (pos, name, col, pri) => marks.push({ a: Math.atan2(pos.x - p.pos.x, -(pos.z - p.pos.z)), d: flat(pos), name, col, pri }); marks.length = used.length = 0;
  let nf = null; if (G.fuseBoxes && p.fuses < 4) for (const b of G.fuseBoxes) if (!b.taken) { add(b.pos, 'Fuse', '#ff5436', 1); const m = marks[marks.length - 1]; if (!nf || m.d < nf.d) nf = m; } if (nf) nf.pri = 0;
  if (p.fuses >= 4 || G.gateFilled) { if (!G.gateOpen) { if (G.gatePos) add(G.gatePos(), 'Gate', '#fff', 0); } else marks.push({ a: Math.atan2(-p.pos.x, p.pos.z - BRIDGE_END), d: Math.max(0, p.pos.z - BRIDGE_END - 15), name: 'Out', col: '#fff', pri: 0 }); }
  if (near.gas && near.gasD < 160 && p.gas < 2) add(near.gas, 'Gas', '#e6b057', 2); if (near.car && !p.car && near.carD < 170) add(near.car, 'Car', '#b9cfd4', 2);
  marks.sort((a, b) => a.pri - b.pri || a.d - b.d);
  for (const m of marks) { let px = X(m.a); const out = px < 12 || px > W - 12; if (out && m.pri > 0) continue; const s = `${m.name} ${Math.round(m.d)} m`; x.font = '600 13px Barlow,sans-serif'; const w = x.measureText(s).width / 2 + 5;
    if (out) { const s2 = angDiff(head, m.a) < 0 ? -1 : 1; px = s2 < 0 ? 8 : W - 8; x.fillStyle = m.col; x.beginPath(); x.moveTo(px + s2 * 6, 25); x.lineTo(px - s2 * 4, 18); x.lineTo(px - s2 * 4, 32); x.fill(); } else bar(px, m.name === 'Fuse' ? 17 : 21, 31, m.name === 'Fuse' ? 4 : 3, m.col);
    const tx = clamp(px, w, W - w); if (used.some(u => Math.abs(u.x - tx) < u.w + w)) continue; used.push({ x: tx, w }); word(s, tx, 45, m.col, '600 13px Barlow,sans-serif'); }
}
function goal() {
  const p = G.player, f = G.gateFilled || 0; if (G.gateOpen) return G.gateT < 6 ? 'The gate is opening. Stay alive.' : 'Cross the bridge.'; if (f >= 4) return 'Pull the lever at the gate.';
  if (p.hidden) return 'Wait here until they pass.'; if (p.fuses >= 4) return near.gate < 12 ? 'Put the fuses in the gate box.' : 'Take the fuses north to the bridge gate.'; return p.fuses === 0 ? 'Find 4 fuses. Follow the red smoke.' : p.fuses === 3 ? 'Find the last fuse.' : `Find ${4 - p.fuses} more fuses.`;
}
let frame = 0, stamA = 0;
function hud(dt) {
  const p = G.player; scan(dt); near.gate = G.gatePos ? flat(G.gatePos()) : 1e9; if (frame++ % 2 === 0) compass();
  text($('goal'), goal()); text($('nF'), `${Math.min(p.fuses, 4)}/4`); text($('nL'), String(p.flares)); text($('nG'), String(p.gas)); text($('hp'), p.hp >= 3 ? '' : p.hp === 2 ? 'Hurt' : 'Badly hurt'); text($('seen'), `Seen ${G.seen.size}/${DEFS.length}`);
  const q = G.prompt, e = $('prompt'); show('prompt', !!q); if (q) { text($('promptT'), q.label + (G.touch || q.off || !q.hold ? '' : '')); e.classList.toggle('off', !!q.off); $('ringK').style.strokeDashoffset = 119.4 * (1 - q.k); }
  stamA = damp(stamA, p.stamina < .985 && !p.car && !p.hidden ? 1 : 0, 6, dt); const s = $('stam'); s.style.opacity = stamA.toFixed(2); s.firstElementChild.style.transform = `scaleX(${p.stamina.toFixed(3)})`; s.classList.toggle('low', p.stamina < .25);
  show('car', !!p.car); if (p.car) for (const [id, k] of [['fuel', p.car.fuel], ['eng', p.car.cond]]) { const b = $(id); b.firstElementChild.style.transform = `scaleX(${clamp(k || 0).toFixed(3)})`; b.classList.toggle('low', k < .2); }
  if (G.touch) { const u = beeps; u.use.classList.toggle('on', !!q && !q.off); u.run.classList.toggle('on', p.car ? G.stick.brake : G.stick.run); u.light.classList.toggle('on', p.light); u.crouch.classList.toggle('on', p.crouch); text(u.run, p.car ? 'Brake' : 'Run'); text(u.crouch, p.car ? 'View' : 'Crouch'); $('prompt').querySelector('b').hidden = true; $('ringK') && q && u.use.style.setProperty('background', q.k > 0 ? `conic-gradient(#fff ${q.k * 360}deg,rgba(221,225,216,.55) 0)` : ''); if (!q) u.use.style.background = ''; }
  hints(dt);
}

// ---------------------------------------------------------------- touch controls
function buildPad() {
  if (!G.touch) return; const pad = $('pad'), st = G.stick || (G.stick = { x: 0, y: 0 }), ring = $('ring'), knob = $('knob'); let move = null, look = null, ox = 0, oy = 0, lx = 0, ly = 0;
  const btn = (id, label, r, b, size, down, up) => { const e = document.createElement('button'); e.className = 'tb'; e.textContent = label; e.style.cssText = `right:calc(${r}px + env(safe-area-inset-right));bottom:calc(${b}px + env(safe-area-inset-bottom));width:${size}px;height:${size}px`; e.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); e.setPointerCapture(ev.pointerId); wake(); down(); }); const off = ev => { ev.stopPropagation(); up?.(); }; e.addEventListener('pointerup', off); e.addEventListener('pointercancel', off); pad.appendChild(e); beeps[id] = e; };
  btn('use', 'Use', 20, 92, 76, () => { st.use = true; G.act?.use(); }, () => { st.use = false; }); btn('run', 'Run', 106, 62, 64, () => { if (G.player.car) st.brake = true; else st.run = !st.run; }, () => { st.brake = false; }); btn('flare', 'Flare', 110, 138, 60, () => G.act?.flare()); btn('light', 'Light', 28, 180, 60, () => G.act?.light()); btn('crouch', 'Crouch', 34, 20, 62, () => G.act?.crouch());
  const at = (e, x, y) => { e.style.left = x + 'px'; e.style.top = y + 'px'; };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); wake(); pad.setPointerCapture(e.pointerId); if (e.clientX < innerWidth * .45 && move === null) { move = e.pointerId; ox = e.clientX; oy = e.clientY; at(ring, ox, oy); at(knob, ox, oy); ring.hidden = knob.hidden = false; } else if (look === null) { look = e.pointerId; lx = e.clientX; ly = e.clientY; } });
  pad.addEventListener('pointermove', e => { if (e.pointerId === move) { let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy), k = d > 56 ? 56 / d : 1; dx *= k; dy *= k; at(knob, ox + dx, oy + dy); const dead = a => Math.abs(a) < .12 ? 0 : a; st.x = dead(dx / 56); st.y = dead(-dy / 56); } else if (e.pointerId === look) { G.look?.((e.clientX - lx) * 2.6, (e.clientY - ly) * 2.2); lx = e.clientX; ly = e.clientY; } });
  const end = e => { if (e.pointerId === move) { move = null; st.x = st.y = 0; ring.hidden = knob.hidden = true; } if (e.pointerId === look) look = null; }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
}

// ---------------------------------------------------------------- anomaly files: a second small scene drawn instead of the city
let fs = null, cur = 0, body = null, real = null, orbit = .5, tilt = .07, zoom = 1, spinT = 0, walkT = 0, box = new THREE.Box3(), size = 3, mid = 1, wide = 1;
const KIND = { giant: 'Giant', colossus: 'Colossus', heights: 'Lives on the buildings', hunter: 'Street hunter', swarm: 'Small crawler' };
function makeStudio() {
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, .02, 900); cam.layers.enableAll?.();
  const key = new THREE.DirectionalLight(0xfff0dc, 3.1), rim = new THREE.DirectionalLight(0xa9cdd2, 2.6), hemi = new THREE.HemisphereLight(0xb9c6c4, 0x2b2824, .75); key.castShadow = true; key.shadow.mapSize.setScalar(1024); key.shadow.bias = -.0008; key.shadow.normalBias = .04; s.add(key, key.target, rim, rim.target, hemi);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 q;void main(){float d=length(q);gl_FragColor=vec4(vec3(.235,.245,.235)*(1.-.35*d),pow(1.-min(d,1.),1.6));}' })); floor.renderOrder = -2;
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .6 })); shade.receiveShadow = true; shade.position.y = .003; s.add(floor, shade);
  // a person, 1.75 m, for scale
  const B = new Batch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), Infinity), man = new THREE.Group(), cap = (x, y, z, r, l, c, rx = 0, rz = 0, sx = 1, sz = 1) => B.add(new THREE.CapsuleGeometry(r, l, 5, 12), M(x, y, z, sx, 1, sz, rx, 0, rz), c);
  const coat = 0x3f4a50, leg = 0x23282b, skinC = 0xa98a72; for (const k of [-1, 1]) { cap(k * .09, .67, 0, .072, .3, leg, .03, k * .03); cap(k * .105, .28, .01, .055, .36, leg, -.03, k * .02); B.add(new THREE.SphereGeometry(.06, 10, 8), M(k * .11, .05, .05, .85, .7, 1.9), 0x16191b); cap(k * .225, 1.25, 0, .05, .24, coat, .05, k * .16); cap(k * .262, .98, .04, .042, .2, coat, -.18, k * .05); B.add(new THREE.SphereGeometry(.042, 8, 8), M(k * .27, .81, .065, .8, 1.3, 1), skinC); }
  cap(0, 1.17, 0, .15, .32, coat, 0, 0, 1.12, .76); cap(0, .9, 0, .14, .1, coat, 0, 0, 1.05, .8); cap(0, 1.5, 0, .05, .06, skinC); B.add(new THREE.SphereGeometry(.1, 16, 12), M(0, 1.64, .01, .86, 1.14, .98), skinC); B.add(new THREE.SphereGeometry(.108, 14, 10, 0, 7, 0, 1.75), M(0, 1.655, -.006, .88, 1.08, .98, -.25), 0x1f1a17); B.build(man); man.children.forEach(m => m.matrixAutoUpdate = true); s.add(man);
  const qs = new THREE.Scene(), blit = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D t;vec3 f(vec3 c){return clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);}void main(){vec3 c=f(texture2D(t,u).rgb*1.15);c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(.41666))-.055,step(.0031308,c));float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5);gl_FragColor=vec4(c+(n-.5)*.012,1.);}' }); const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blit); quad.frustumCulled = false; qs.add(quad);
  fs = { s, cam, key, rim, floor, shade, man, qs, blit, rt: null, clear: new THREE.Color(.024, .027, .027), old: new THREE.Color() };
}
function openFiles(i = cur) {
  if (!DEFS.length) { G.say('Nothing to show yet.'); return; } if (!fs) makeStudio(); G.state = 'files'; screens(); const list = $('flist'); text($('fcount'), `${DEFS.length} anomalies. You have seen ${DEFS.filter(d => save.known.includes(d.id)).length}.`);
  list.innerHTML = DEFS.map((d, n) => `<button data-n="${n}">${esc(d.name)}${save.known.includes(d.id) ? '<small>Seen</small>' : ''}</button>`).join(''); list.onclick = e => { const b = e.target.closest('[data-n]'); if (b) pick(+b.dataset.n); };
  // swap the renderer hook so the city is neither drawn nor lit while this is open
  const m = G.mods; if (m && !real) { real = m.atmosphere; m.atmosphere = { ...real, updateAtmosphere() { }, render: drawFiles }; } pick(i);
}
function dropBody() { if (!body) return; fs.s.remove(body.mesh); body.def.remove?.(body); body.dispose(); body = null; }
function closeFiles() { dropBody(); if (real) { G.mods.atmosphere = real; real = null; } fs?.rt?.dispose(); if (fs) fs.rt = null; }
function pick(i) {
  const n = DEFS.length; cur = ((i % n) + n) % n; const d = DEFS[cur]; dropBody(); text($('fname'), d.name); text($('fblurb'), d.blurb || '');
  document.querySelectorAll('#flist button').forEach((b, k) => { const on = k === cur; b.setAttribute('aria-current', on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  try { const t = template(d); body = new Beast(t, d); fs.s.add(body.mesh); body.mesh.frustumCulled = false; body.place(0, 0, 0); body.index = 0; d.bench?.(body); body.target.set(0, 1.6, 20); body.pose(.016); text($('fmeta'), `${KIND[d.kind] || ''}, ${t.H < 1 ? Math.round(t.H * 100) + ' cm' : t.H.toFixed(t.H < 10 ? 1 : 0) + ' m'} tall`); } catch (e) { console.error('viewer: ' + d.id, e); body = null; text($('fmeta'), 'This one would not hold still.'); }
  orbit = .55; tilt = .07; zoom = 1; spinT = 0; walkT = 0; size = 0;
}
function measure() { const b = body, o = b.pos; let h = .3, lo = 0, w = .2; for (const p of b.bp) { h = Math.max(h, p.y - o.y); lo = Math.min(lo, p.y - o.y); w = Math.max(w, Math.hypot(p.x - o.x, p.z - o.z)); } const r = b.tpl.headR * b.scale; const hh = h + r * .9; return [hh, w + r * .4, lo]; }
function filesScene(dt) {
  if (!body) return; const b = body, f = fs, H = b.tpl.H * b.scale; walkT += dt; spinT += dt; const wall = b.up.y < .9, go = !wall && walkT % 11 > 4.5; const sp = go ? clamp(H * .16, .35, 2.6) : 0; b.vel.set(0, 0, damp(b.vel.z, sp, 3, dt)); b.pos.z += b.vel.z * dt; if (spinT > 1.5 && !calm) orbit += dt * .22;
  const c = f.cam; b.target.copy(c.position); b.reach = damp(b.reach, walkT % 11 > 2.5 && walkT % 11 < 4.5 ? .8 : 0, 3, dt); try { b.def.anim?.(b, dt); } catch { } b.pose(dt);
  const [h, w, lo] = measure(), k = size ? 1 - Math.exp(-2 * dt) : 1; mid += ((h + lo) / 2 - mid) * k; wide += (w - wide) * k; size += (h - lo - size) * k;
  // keep the creature inside the free part of the window
  const W = innerWidth, V = innerHeight, r = $('fstage').getBoundingClientRect(), small = W <= 640, top = small ? 90 : 20, fh = Math.max($('finfo').getBoundingClientRect().top - r.top - top, 80), fw = Math.max(r.width, 80); c.aspect = W / V; const tan = Math.tan(c.fov * Math.PI / 360), manH = 1.9, needH = Math.max(size, manH) * 1.12, needW = (wide * 2 + Math.min(wide, 1.5)) * 1.08; const D = Math.max(needH / (2 * tan * fh / V), needW / (2 * tan * c.aspect * fw / W)) * zoom + wide * .6;
  const fy = lo < -.4 ? lo : 0, y = Math.max(mid, fy + Math.min(needH * .5 - .1, .95)); v.set(b.pos.x, b.pos.y + y, b.pos.z); c.position.set(v.x + Math.sin(orbit) * Math.cos(tilt) * D, Math.max(v.y + Math.sin(tilt) * D, b.pos.y * (fy ? 1 : 0) + fy + .15), v.z + Math.cos(orbit) * Math.cos(tilt) * D); c.near = Math.max(.02, D * .02); c.far = D * 12 + 50; c.setViewOffset(W, V, W / 2 - (r.left + fw / 2), V / 2 - (r.top + top + fh / 2), W, V); c.lookAt(v); c.updateMatrixWorld();
  const R = Math.max(size, wide, 2); f.man.position.set(b.pos.x + wide + .55, b.pos.y * (fy ? 1 : 0) + fy, b.pos.z + wide * .25); f.man.rotation.y = -1.1; f.floor.position.set(b.pos.x, f.man.position.y, b.pos.z); f.floor.scale.setScalar(R * 3.4); f.shade.position.set(b.pos.x, f.man.position.y + .003, b.pos.z); f.shade.scale.setScalar(R * 7);
  const a = orbit + .75; f.key.position.set(b.pos.x + Math.sin(a) * R * 2, R * 2.3, b.pos.z + Math.cos(a) * R * 2); f.key.target.position.copy(v); f.key.target.updateMatrixWorld(); f.rim.position.set(b.pos.x - Math.sin(orbit + .5) * R * 2, R * 1.4, b.pos.z - Math.cos(orbit + .5) * R * 2); f.rim.target.position.copy(v); f.rim.target.updateMatrixWorld(); const S = f.key.shadow.camera, e = R * 1.5; if (S.right !== e) { S.left = S.bottom = -e; S.right = S.top = e; S.near = .1; S.far = R * 8; S.updateProjectionMatrix(); }
}
function drawFiles() {
  const r = G.renderer, f = fs, d = r.getDrawingBufferSize(new THREE.Vector2()); if (!f.rt || f.rt.width !== d.x || f.rt.height !== d.y) { f.rt?.dispose(); f.rt = new THREE.WebGLRenderTarget(d.x, d.y, { type: THREE.HalfFloatType, samples: G.quality ? 4 : 0 }); f.blit.uniforms.t.value = f.rt.texture; }
  f.s.environment = G.scene.environment; f.s.environmentIntensity = .9; r.getClearColor(f.old); const a = r.getClearAlpha(); r.info.reset(); r.setClearColor(f.clear, 1); r.setRenderTarget(f.rt); r.clear(); r.render(f.s, f.cam); r.setRenderTarget(null); r.render(f.qs, f.cam); r.setClearColor(f.old, a);
}
function bindStage() {
  const s = $('fstage'), pts = new Map(); let gap = 0; s.addEventListener('pointerdown', e => { s.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
  s.addEventListener('pointermove', e => { const o = pts.get(e.pointerId); if (!o) return; spinT = -3; if (pts.size === 1) { orbit -= (e.clientX - o[0]) * .008; tilt = clamp(tilt + (e.clientY - o[1]) * .005, -.15, 1.1); } o[0] = e.clientX; o[1] = e.clientY; if (pts.size === 2) { const [a, b] = [...pts.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom = clamp(zoom * gap / g, .3, 1.8); gap = g; } });
  const up = e => { pts.delete(e.pointerId); gap = 0; }; s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up); s.addEventListener('wheel', e => { e.preventDefault(); zoom = clamp(zoom * (1 + clamp(e.deltaY, -100, 100) * .0012), .3, 1.8); }, { passive: false });
}

// ---------------------------------------------------------------- every frame
export function updateUI(dt) {
  const s = G.state; if (updateUI.s !== s) { updateUI.s = s; screens(); }
  if (s === 'menu') menuScene(dt); else if (s === 'files') filesScene(dt); else if (s === 'play') { const want = (innerWidth < innerHeight ? 86 : 72) + (G.player.sprint ? 4 : 0), c = G.camera; if (Math.abs(c.fov - want) > .05) { c.fov = damp(c.fov, want, 6, dt); c.updateProjectionMatrix(); } hud(dt); }
  fade = Math.max(0, fade - dt * .8); const b = $('black'), o = s === 'dying' ? G.blackout || 0 : s === 'play' ? fade : 0; if (b._o !== o) { b._o = o; b.style.opacity = o; }
}
