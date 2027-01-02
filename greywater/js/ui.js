// Menus, heads-up display, touch controls, the title scene and the anomaly files viewer.
import { THREE, G, P, BRIDGE_END, clamp, lerp, damp, smooth, angDiff, Batch, M } from './core.js';
import { DEFS, template } from './director.js';
import { Beast } from './beast.js';
import { LINES, NOTES, NAMES, RULES, CHAPTERS } from './script.js';

const $ = id => document.getElementById(id), v = new THREE.Vector3();
const KEY = 'greywater1', save = { best: 0, volume: .8, sens: 1, known: [], hints: [], subs: true, calm: null, warned: false, running: false, cp: null };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { } };
const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const show = (id, on) => { const e = $(id); if (e.hidden === on) e.hidden = !on; };
const text = (e, s) => { if (e._t !== s) { e._t = s; e.textContent = s; } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; save.calm ??= calm;
// "Fewer flashes" is enforced here, so no module can flash the screen past the limit while it is on.
const limit = (k, max) => { let n = G[k] || 0; Object.defineProperty(G, k, { enumerable: true, configurable: true, get: () => n, set: x => { n = G.calm ? Math.min(x, max) : x; } }); };
limit('flash', .1); limit('staticFx', .1); limit('shake', .45);
const HEIGHTS = [1.02, .86, 1.16, .94, 1.3, .9, 1.08, .8, 1.2];

const KEYS = [['Walk', 'W A S D or arrows'], ['Run', 'Shift'], ['Crouch', 'Ctrl or C'], ['Look', 'Mouse'], ['Use, take, hide, drive', 'E, or hold E'], ['Flashlight', 'F'], ['Throw a flare', 'Q or right click'], ['Car handbrake', 'Space'], ['Car view', 'C or V'], ['Show what to do', 'Tab'], ['Pause', 'Esc or P']];
const TOUCH = [['Walk or steer', 'Drag on the left half'], ['Look', 'Drag on the right half'], ['Run', 'Tap Run to switch it on or off'], ['Use, take, hide, drive', 'Tap or hold Use'], ['Flashlight', 'Light'], ['Throw a flare', 'Flare'], ['Car handbrake', 'Brake'], ['Car view', 'View'], ['Show what to do', 'Tap the top of the screen']];
const settingsHTML = '<label class="set">Sound <input type="range" data-set="volume" min="0" max="1" step=".05"></label><label class="set">Look speed <input type="range" data-set="sens" min=".3" max="2.5" step=".1"></label><label class="set tick"><input type="checkbox" data-set="subs"><span>Subtitles</span></label><label class="set tick"><input type="checkbox" data-set="calm"><span>Fewer flashes</span></label>';

// ---------------------------------------------------------------- title lettering
// Six Caps comes from Google Fonts. If that is blocked, the same kind of tall thin letters are drawn here instead.
const GLYPH = {
  A: 'M3 100L10 3L17 100M5 72H15', B: 'M3 4H9Q17 4 17 15V37Q17 48 9 48H3M9 48Q17 48 17 60V85Q17 96 9 96H3V4', C: 'M17 26V14Q17 4 10 4T3 14V86Q3 96 10 96T17 86V74', D: 'M3 4H8Q17 4 17 15V85Q17 96 8 96H3Z', E: 'M17 4H3V96H17M3 49H14', F: 'M17 4H3V100M3 49H14', G: 'M17 26V14Q17 4 10 4T3 14V86Q3 96 10 96T17 86V52H10',
  H: 'M3 0V100M17 0V100M3 49H17', I: 'M3 0V100', J: 'M17 0V86Q17 96 10 96T3 86V76', K: 'M3 0V100M17 0L4 52M8 40L17 100', L: 'M3 0V96H17', M: 'M3 100V2L13.5 62L24 2V100', N: 'M3 100V2L17 98V0', O: 'M10 4Q3 4 3 14V86Q3 96 10 96T17 86V14Q17 4 10 4Z', P: 'M3 100V4H9Q17 4 17 15V43Q17 54 9 54H3', Q: 'M10 4Q3 4 3 14V86Q3 96 10 96T17 86V14Q17 4 10 4ZM11 80L18 100',
  R: 'M3 100V4H9Q17 4 17 15V39Q17 50 9 50H3M9 50L17 100', S: 'M17 26V14Q17 4 10 4T3 14V29Q3 39 10 48T17 68V86Q17 96 10 96T3 86V74', T: 'M1 4H19M10 4V100', U: 'M3 0V86Q3 96 10 96T17 86V0', V: 'M3 0L10 97L17 0', W: 'M3 0L8 97L13.5 8L19 97L24 0', X: 'M3 0L17 100M17 0L3 100', Y: 'M3 0L10 54L17 0M10 52V100', Z: 'M3 4H17L3 96H17', '-': 'M2 52H12', "'": 'M3 0V20',
}, WIDE = { M: 27, W: 27, I: 6, '-': 14, "'": 6 }, draw = c => `<svg viewBox="0 0 ${WIDE[c] || 20} 100"><path d="${GLYPH[c]}"/></svg>`;
// Put words into a tall heading: real letters when the font is there, drawn ones when it is not.
const talls = new Set(); let noFont = null;
function tall(e, words) { e._w = words; talls.add(e); const up = words.toUpperCase(), can = noFont && [...up].every(c => c === ' ' || GLYPH[c]); e.classList.toggle('drawn', !!can); e._t = null; if (can) { e.setAttribute('aria-label', words); e.innerHTML = up.split(' ').map(w => `<span aria-hidden="true">${[...w].map(draw).join('')}</span>`).join(' '); } else { e.removeAttribute('aria-label'); e.textContent = words; } }
function fitTitle() {
  const t = $('title'), W = innerWidth, Hh = innerHeight; if (!t || !t.offsetWidth) return; t.style.fontSize = '100px'; let w = 0; for (const c of t.children) w += c.offsetWidth;
  t.style.fontSize = Math.round(Math.min(Hh * (Hh < 460 ? .44 : .6), (W <= 640 ? .9 : .62) * W / (w / 100))) + 'px';
}
function checkFont() { const set = bad => { if (noFont !== bad) { noFont = bad; document.body.classList.toggle('nofont', bad); [...$('title').children].forEach((e, i) => { const c = 'GREYWATER'[i]; e.innerHTML = bad ? draw(c) : c; }); for (const e of [...talls]) e.isConnected ? tall(e, e._w) : talls.delete(e); } fitTitle(); }; try { document.fonts.load('40px "Six Caps"', 'GREYWATER').then(f => set(!f.length), () => set(true)); } catch { set(true); } }

// ---------------------------------------------------------------- build
let cc, beeps = {};
export function buildUI() {
  $('ui').innerHTML = `
<section id="menu" class="layer" aria-label="Title screen" hidden><h1 id="title" aria-label="Greywater">${[...'GREYWATER'].map((c, i) => `<span aria-hidden="true" style="--h:${HEIGHTS[i]}">${c}</span>`).join('')}</h1>
<p id="tale">The All Clear</p>
<div class="row" id="mrow"><button class="btn main" data-do="resumeStory" id="mCont">Continue<small id="contT"></small></button><button class="btn main" data-do="newStory" id="mNew">New story</button><button class="btn" data-do="chapters">Chapters</button><button class="btn" data-do="start">Free roam</button><button class="btn" data-do="files">Anomaly files</button><button class="btn" data-do="controls">Controls</button></div>
<div class="row sets">${settingsHTML}<span id="best"></span></div></section>
<section id="warn" class="layer sheet solid" role="dialog" aria-label="Before you play" hidden><div class="slim"><p class="big">This game has flashing lights, sudden loud noises and jumpscares.</p><label class="set tick"><input type="checkbox" data-set="calm"><span>Fewer flashes</span></label><p class="dim">You can change this any time from the title or the pause screen.</p><div class="row"><button class="btn main" data-do="warned">Go to the title</button></div></div></section>
<section id="fresh" class="layer sheet solid" role="dialog" aria-label="Start a new story" hidden><div class="slim"><p class="big">Start again from chapter 1?</p><p class="dim">The notes you have found will be cleared. Finished chapters and endings stay.</p><div class="row"><button class="btn main" data-do="reallyNew">Start again</button><button class="btn" data-do="keepOld">Keep my story</button></div></div></section>
<section id="chaps" class="layer sheet solid" role="dialog" aria-label="Chapters" hidden><h2>Chapters</h2><div id="clist"></div><div id="ends"></div><div class="row"><button class="btn main" data-do="closeChaps">Back</button></div></section>
<div id="black"></div>
<section id="hud" class="layer" hidden><canvas id="compass" role="img" aria-label="Compass"></canvas><p id="goal"></p>
<dl id="bag"><dt class="roam">Fuses</dt><dd class="roam" id="nF"></dd><dt>Flares</dt><dd id="nL"></dd><dt class="gas">Gas cans</dt><dd class="gas" id="nG"></dd><dd id="hp"></dd></dl>
<p id="seen"></p><p id="seenN" style="opacity:0"></p><button id="pauseBtn" data-do="pause" aria-label="Pause"><svg width="18" height="20" aria-hidden="true"><path d="M3 2v16M15 2v16" stroke="#dde1d8" stroke-width="4"/></svg></button>
<div id="prompt" hidden><b><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="rgba(8,12,12,.55)" stroke="rgba(221,225,216,.35)" stroke-width="2"/><circle id="ringK" cx="22" cy="22" r="19" fill="none" stroke="#fff" stroke-width="3.5" stroke-dasharray="119.4" stroke-dashoffset="119.4" transform="rotate(-90 22 22)"/></svg><span style="position:relative">E</span></b><span id="promptT"></span></div>
<div id="low"><p id="say" role="status" style="opacity:0"></p><p id="hint" style="opacity:0"></p><div id="subs" aria-live="polite" hidden><p><span id="subW"></span><span id="subT"></span></p></div>
<div id="car" hidden><div><span>Fuel</span><span class="bar" id="fuel"><i></i></span></div><div class="roam"><span>Engine</span><span class="bar" id="eng"><i></i></span></div></div><div id="stam" style="opacity:0"><i></i></div></div>
<p id="saved" style="opacity:0"><svg width="18" height="14" aria-hidden="true"><path d="M1 7l5 5L17 1" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>Saved</p></section>
<section id="pad" class="layer" hidden aria-label="Touch controls"><div id="ring" hidden></div><div id="knob" hidden></div></section>
<section id="over" class="layer" hidden><div id="card" hidden><p id="cardN"></p><h2 id="cardT"></h2></div><p id="rule" role="status" hidden></p><div id="modal" role="dialog" aria-modal="true" hidden></div></section>
<section id="pause" class="layer sheet" role="dialog" aria-label="Paused" hidden><h2>Paused</h2><p id="pgoal"></p><div class="row"><button class="btn main" data-do="resume">Resume</button><button class="btn" data-do="start" id="pRoam">Restart</button><button class="btn" data-do="retry" id="pStory">Restart from checkpoint</button><button class="btn" data-do="controls">Controls</button><button class="btn" data-do="menu">Title screen</button></div><div class="row">${settingsHTML}</div></section>
<section id="controls" class="layer sheet" role="dialog" aria-label="Controls" style="z-index:5;background:#080b0b" hidden><h2>Controls</h2><dl class="keys">${(G.touch ? TOUCH : KEYS).map(k => `<div><dt>${k[0]}</dt><dd>${k[1]}</dd></div>`).join('')}</dl><p>Most of them hear you run, and many see your light. Red flares drive them back.</p><div class="row"><button class="btn main" data-do="back">Back</button></div></section>
<section id="end" class="layer sheet" role="dialog" aria-label="Run over" hidden><h2 id="endH"></h2><p id="endText"></p><dl class="stats" id="stats"></dl><div class="row"><button class="btn main" data-do="start">Try again</button><button class="btn" data-do="endfiles">Anomaly files</button><button class="btn" data-do="menu">Title screen</button></div></section>
<section id="died" class="layer sheet" role="dialog" aria-label="You were caught" hidden><div class="slim"><h2 id="diedH"></h2><p class="big" id="diedT"></p><div class="row"><button class="btn main" data-do="retry">Try again</button><button class="btn" data-do="menu">Title</button></div><p class="dim">You start from the last checkpoint.</p></div></section>
<section id="ending" class="layer sheet" role="dialog" aria-label="The end" hidden><h2 id="endgH"></h2><div id="endgT"></div><div id="endgE"></div><div class="row"><button class="btn main" data-do="menu">Title</button><button class="btn" data-do="again">Choose again</button><button class="btn" data-do="last">Play the last chapter again</button></div></section>
<section id="files" class="layer" aria-label="Anomaly files" hidden><div id="fhead"><h2>Anomaly files</h2><p id="fcount"></p></div><nav id="flist" aria-label="Anomalies"></nav><div id="fstage"></div><button id="fclose" class="btn" data-do="closefiles">Close</button>
<div id="finfo"><h2 id="fname"></h2><p id="fmeta"></p><p id="fblurb"></p><div class="row"><button class="btn" data-do="prev">Previous</button><button class="btn" data-do="next">Next</button><button class="btn" data-do="voice">Play its sound</button></div></div></section>`;
  $('ui').addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b) return; wake(); G.sfx('ui', null, { loud: .5 }); DO[b.dataset.do]?.(b); });
  $('ui').addEventListener('input', e => { const k = e.target.dataset.set; if (!k) return; save[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; applySettings(); store(); });
  addEventListener('pointerdown', wake); addEventListener('keydown', onKey); bindStory();
  cc = $('compass').getContext('2d'); applySettings(); buildPad(); bindStage();
  document.querySelectorAll('#ui h2').forEach(e => tall(e, e.textContent)); checkFont(); $('fonts')?.addEventListener('load', () => setTimeout(checkFont, 50)); setTimeout(checkFont, 4000); addEventListener('resize', fitTitle);
}
function wake() { try { G.mods?.audio?.initAudio?.(); } catch { } G.volume = save.volume; }
function applySettings() { G.volume = save.volume; if (G.settings) { G.settings.volume = save.volume; G.settings.sens = save.sens; } G.calm = !!save.calm; document.querySelectorAll('[data-set]').forEach(i => { if (i.type === 'checkbox') i.checked = !!save[i.dataset.set]; else i.value = save[i.dataset.set]; }); }
function onKey(e) {
  wake(); const st = G.state;
  if (!$('controls').hidden) { if (e.code === 'Escape') { e.preventDefault(); DO.back(); } return; }
  if (st === 'menu') { if (e.code === 'Escape') for (const [id, d] of [['warn', 'warned'], ['fresh', 'keepOld'], ['chaps', 'closeChaps']]) if (!$(id).hidden) { DO[d](); return; } return; }
  if (st === 'dead' && G.story && e.code === 'KeyE' && performance.now() - diedAt > 500) { DO.retry(); return; }
  if (st === 'files') { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.code]; if (d) { e.preventDefault(); pick(cur + d); } else if (e.code === 'Escape') DO.closefiles(); }
  else if (st === 'paused' && (e.code === 'Escape' || e.code === 'KeyP') && performance.now() - pausedAt > 250) DO.resume();
}

// ---------------------------------------------------------------- moving between screens
let pausedAt = 0, opener = null, filesFrom = 'menu';
const focusMenu = () => { const b = $(save.running ? 'mCont' : 'mNew'); if (!G.touch) b.focus({ preventScroll: true }); };
const focus = id => { const b = $(id).querySelector('.btn.main'); if (b && !G.touch) b.focus({ preventScroll: true }); };
function screens() {
  const s = G.state, st = !!G.story, live = s === 'play' || s === 'dying'; show('menu', s === 'menu'); show('hud', live); show('over', s === 'play'); show('pause', s === 'paused'); show('files', s === 'files'); show('pad', G.touch && s === 'play');
  show('end', !st && (s === 'dead' || s === 'won')); show('died', st && s === 'dead'); show('ending', st && s === 'won'); if (s !== 'menu') for (const i of ['warn', 'fresh', 'chaps']) show(i, false); show('pRoam', !st); show('pStory', st);
  const h = $('hud').classList; h.toggle('bare', s === 'dying'); h.toggle('story', st); document.body.classList.toggle('touch', G.touch); document.body.classList.toggle('story', st); text($('pgoal'), st && G.objective || '');
}
const DO = {
  start() { if (G.story) G.quitStory?.(); endPuppet(); G.resetRun?.(); G.state = 'play'; hintT = 0; $('say').style.opacity = 0; $('hint').style.opacity = 0; fade = 1; screens(); document.activeElement?.blur?.(); G.grab?.(); if (!G.resetRun) G.director?.populate(); G.say('The bridge is the only way out. Its gate needs 4 fuses.', 6); },
  resume() { G.state = 'play'; screens(); document.activeElement?.blur?.(); G.grab?.(); },
  pause() { G.pause(); },
  menu() { goMenu(); focusMenu(); },
  // story
  resumeStory() { const n = S().save?.chapter || 1, cp = save.cp?.n === n ? save.cp.id : null; begin(n, cp); if (cp) G.ui.card(`Chapter ${n}`, CHAPTERS[n - 1].title); },
  newStory() { const k = S().save; if (save.running && k && (k.chapter > 1 || Object.keys(k.keys).some(q => q.startsWith('note_')))) { show('fresh', true); if (!G.touch) document.querySelector('[data-do=keepOld]').focus(); } else DO.reallyNew(); },
  reallyNew() { const k = S().save; if (k) { k.keys = {}; k.chapter = 1; } begin(1); },
  keepOld() { show('fresh', false); focusMenu(); },
  chapters() { drawChapters(); show('chaps', true); focus('chaps'); }, closeChaps() { show('chaps', false); focusMenu(); },
  chapter(b) { begin(+b.dataset.n); }, last() { begin(6); }, again() { DO.retry(); },
  retry() { closeOver(); G.retryStory?.(); G.state === 'play' && G.grab?.(); document.activeElement?.blur?.(); },
  warned() { save.warned = true; store(); show('warn', false); focusMenu(); },
  controls(b) { opener = b; show('controls', true); focus('controls'); },
  back() { show('controls', false); opener?.focus?.({ preventScroll: true }); },
  files() { filesFrom = 'menu'; openFiles(); }, endfiles() { filesFrom = G.state; openFiles(Math.max(0, DEFS.findIndex(d => d.id === G.killer?.id))); },
  closefiles() { closeFiles(); G.state = filesFrom; screens(); filesFrom === 'menu' ? focusMenu() : focus('end'); },
  prev() { pick(cur - 1); }, next() { pick(cur + 1); },
  voice() { const d = DEFS[cur]; if (d) G.sfx(d.voice || 'moan', null, { loud: 1, pitch: d.kind === 'giant' || d.kind === 'colossus' ? .8 : 1 }); },
};
G.pause = () => { if (G.state !== 'play' || performance.now() < holdPause) return; G.state = 'paused'; pausedAt = performance.now(); document.exitPointerLock?.(); screens(); focus('pause'); };
G.onEnd = won => {
  if (G.story) { if (!won) storyDeath(); return; }
  const t = G.runTime || 0, best = save.best, p = G.player; if (won && (!best || t < best)) { save.best = t; store(); }
  document.exitPointerLock?.(); const k = G.killer; $('end').classList.toggle('won', won); tall($('endH'), won ? 'You got out' : k ? k.name : 'You died'); text($('endText'), won ? 'You crossed the bridge. Nothing followed you over.' : k ? 'This is what took you. ' + k.blurb : 'Something took you.');
  $('stats').innerHTML = [['Time', time(t)], ['Fuses', `${Math.min(p.fuses, 4)}/4`], ['Anomalies seen', `${G.seen.size}/${DEFS.length}`], ...(save.best ? [['Best escape', time(save.best)]] : [])].map(s => `<div><dt>${s[0]}</dt><dd>${s[1]}</dd></div>`).join('');
  screens(); focus('end');
};
G.onSeen = d => { if (!save.known.includes(d.id)) { save.known.push(d.id); store(); } if (G.story) return; G.sfx('spotted', null, { loud: .5 }); const e = $('seenN'); text(e, d.name); e.style.opacity = 1; seenT = 3; };
export function ready() { goMenu(); if (!save.warned) { show('warn', true); focus('warn'); } else focusMenu(); }

// ---------------------------------------------------------------- title scene: the live city, slowly walking up the street while something crosses it
let pup = null, pupT = 0, menuT = 0, pupN = 0;
function goMenu() { closeOver(); if (G.story) { G.quitStory?.(); G.hush = 1; G.tension = 0; } fb.v = fb.to = 0; endPuppet(); G.resetRun ? G.resetRun() : G.director?.populate(); G.state = 'menu'; G.night = .3; menuT = pupT = 0; fade = 1; text($('best'), save.best ? 'Best escape ' + time(save.best) : ''); menuWords(); screens(); fitTitle(); }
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
let hintSet = HINTS;
function hints(dt) {
  if ((sayT -= dt) < 0) $('say').style.opacity = 0; if ((seenT -= dt) < 0) $('seenN').style.opacity = 0;
  if (hintNow) { if ((hintT -= dt) < 0 || done.has(hintNow.until) && hintT < 6) { $('hint').style.opacity = 0; save.hints.push(hintNow.id); store(); hintNow = null; hintT = 3; } return; }
  if ((hintT -= dt) > 0) return; for (const h of hintSet) { if (save.hints.includes(h.id) || done.has(h.until) || !h.when()) continue; hintNow = h; hintT = 8; text($('hint'), h.s()); $('hint').style.opacity = 1; return; }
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
  if (G.story) { for (const m of G.markers || []) { const q = m.pos?.pos || m.pos; if (q) add(q, m.name || 'Here', m.col || '#ff8a6c', 0); } } else {
  let nf = null; if (G.fuseBoxes && p.fuses < 4) for (const b of G.fuseBoxes) if (!b.taken) { add(b.pos, 'Fuse', '#ff5436', 1); const m = marks[marks.length - 1]; if (!nf || m.d < nf.d) nf = m; } if (nf) nf.pri = 0;
  if (p.fuses >= 4 || G.gateFilled) { if (!G.gateOpen) { if (G.gatePos) add(G.gatePos(), 'Gate', '#fff', 0); } else marks.push({ a: Math.atan2(-p.pos.x, p.pos.z - BRIDGE_END), d: Math.max(0, p.pos.z - BRIDGE_END - 15), name: 'Out', col: '#fff', pri: 0 }); }
  if (near.gas && near.gasD < 160 && p.gas < 2) add(near.gas, 'Gas', '#e6b057', 2); if (near.car && !p.car && near.carD < 170) add(near.car, 'Car', '#b9cfd4', 2); }
  marks.sort((a, b) => a.pri - b.pri || a.d - b.d);
  for (const m of marks) { let px = X(m.a); const out = px < 12 || px > W - 12; if (out && m.pri > 0) continue; const s = `${m.name} ${Math.round(m.d)} m`; x.font = '600 13px Barlow,sans-serif'; const w = x.measureText(s).width / 2 + 5;
    if (out) { const s2 = angDiff(head, m.a) < 0 ? -1 : 1; px = s2 < 0 ? 8 : W - 8; x.fillStyle = m.col; x.beginPath(); x.moveTo(px + s2 * 6, 25); x.lineTo(px - s2 * 4, 18); x.lineTo(px - s2 * 4, 32); x.fill(); } else bar(px, m.pri < 2 ? 17 : 21, 31, m.pri < 2 ? 4 : 3, m.col);
    const tx = clamp(px, w, W - w); if (used.some(u => Math.abs(u.x - tx) < u.w + w)) continue; used.push({ x: tx, w }); word(s, tx, 45, m.col, '600 13px Barlow,sans-serif'); }
}
function goal() {
  const p = G.player, f = G.gateFilled || 0; if (G.gateOpen) return G.gateT < 6 ? 'The gate is opening. Stay alive.' : 'Cross the bridge.'; if (f >= 4) return 'Pull the lever at the gate.';
  if (p.hidden) return 'Wait here until they pass.'; if (p.fuses >= 4) return near.gate < 12 ? 'Put the fuses in the gate box.' : 'Take the fuses north to the bridge gate.'; return p.fuses === 0 ? 'Find 4 fuses. Follow the red smoke.' : p.fuses === 3 ? 'Find the last fuse.' : `Find ${4 - p.fuses} more fuses.`;
}
let frame = 0, stamA = 0;
function hud(dt) {
  const p = G.player, st = !!G.story; if (!st) scan(dt); hintSet = st ? STORY_HINTS : HINTS; if (st) storyHud(dt); near.gate = G.gatePos ? flat(G.gatePos()) : 1e9; if (frame++ % 2 === 0) compass();
  if (!st) { $('goal').style.opacity = 1; show('compass', true); text($('goal'), goal()); } text($('nF'), `${Math.min(p.fuses, 4)}/4`); text($('nL'), String(p.flares)); text($('nG'), String(p.gas)); $('bag').classList.toggle('nogas', st && !p.gas); text($('hp'), p.hp >= 3 ? '' : p.hp === 2 ? 'Hurt' : 'Badly hurt'); text($('seen'), `Seen ${G.seen.size}/${DEFS.length}`);
  const q = G.prompt, e = $('prompt'); show('prompt', !!q); if (q) { text($('promptT'), q.label + (G.touch || q.off || !q.hold ? '' : '')); e.classList.toggle('off', !!q.off); $('ringK').style.strokeDashoffset = 119.4 * (1 - q.k); }
  stamA = damp(stamA, p.stamina < .985 && !p.car && !p.hidden ? 1 : 0, 6, dt); const s = $('stam'); s.style.opacity = stamA.toFixed(2); s.firstElementChild.style.transform = `scaleX(${p.stamina.toFixed(3)})`; s.classList.toggle('low', p.stamina < .25);
  show('car', !!p.car); if (p.car) for (const [id, k] of [['fuel', p.car.fuel], ['eng', p.car.cond]]) { const b = $(id); b.firstElementChild.style.transform = `scaleX(${clamp(k || 0).toFixed(3)})`; b.classList.toggle('low', k < .2); }
  if (G.touch) { const u = beeps; u.use.classList.toggle('on', !!q && !q.off); u.run.classList.toggle('on', p.car ? G.stick.brake : G.stick.run); u.light.classList.toggle('on', p.light); u.crouch.classList.toggle('on', p.crouch); text(u.run, p.car ? 'Brake' : 'Run'); text(u.crouch, p.car ? 'View' : 'Crouch'); $('prompt').querySelector('b').hidden = true; $('ringK') && q && u.use.style.setProperty('background', q.k > 0 ? `conic-gradient(#fff ${q.k * 360}deg,rgba(221,225,216,.55) 0)` : ''); if (!q) u.use.style.background = ''; }
  if (!st || storyHintsOk()) hints(dt); else if (sayT > 0) { if ((sayT -= dt) < 0) $('say').style.opacity = 0; }
}

// ---------------------------------------------------------------- touch controls
function buildPad() {
  if (!G.touch) return; const pad = $('pad'), st = G.stick || (G.stick = { x: 0, y: 0 }), ring = $('ring'), knob = $('knob'); let move = null, look = null, ox = 0, oy = 0, lx = 0, ly = 0;
  const btn = (id, label, r, b, size, down, up) => { const e = document.createElement('button'); e.className = 'tb'; e.textContent = label; e.style.cssText = `right:calc(${r}px + env(safe-area-inset-right));bottom:calc(${b}px + env(safe-area-inset-bottom));width:${size}px;height:${size}px`; e.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); e.setPointerCapture(ev.pointerId); wake(); down(); }); const off = ev => { ev.stopPropagation(); up?.(); }; e.addEventListener('pointerup', off); e.addEventListener('pointercancel', off); pad.appendChild(e); beeps[id] = e; };
  btn('use', 'Use', 20, 92, 76, () => { st.use = true; G.act?.use(); }, () => { st.use = false; }); btn('run', 'Run', 106, 62, 64, () => { if (G.player.car) st.brake = true; else st.run = !st.run; }, () => { st.brake = false; }); btn('flare', 'Flare', 110, 138, 60, () => G.act?.flare()); btn('light', 'Light', 28, 180, 60, () => G.act?.light()); btn('crouch', 'Crouch', 34, 20, 62, () => G.act?.crouch());
  const at = (e, x, y) => { e.style.left = x + 'px'; e.style.top = y + 'px'; };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); wake(); if (G.story && e.clientY < 120) goalT = 5; pad.setPointerCapture(e.pointerId); if (e.clientX < innerWidth * .45 && move === null) { move = e.pointerId; ox = e.clientX; oy = e.clientY; at(ring, ox, oy); at(knob, ox, oy); ring.hidden = knob.hidden = false; } else if (look === null) { look = e.pointerId; lx = e.clientX; ly = e.clientY; } });
  pad.addEventListener('pointermove', e => { if (e.pointerId === move) { let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy), k = d > 56 ? 56 / d : 1; dx *= k; dy *= k; at(knob, ox + dx, oy + dy); const dead = a => Math.abs(a) < .12 ? 0 : a; st.x = dead(dx / 56); st.y = dead(-dy / 56); } else if (e.pointerId === look) { G.look?.((e.clientX - lx) * 2.6, (e.clientY - ly) * 2.2); lx = e.clientX; ly = e.clientY; } });
  const end = e => { if (e.pointerId === move) { move = null; st.x = st.y = 0; ring.hidden = knob.hidden = true; } if (e.pointerId === look) look = null; }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end); pad.addEventListener('lostpointercapture', end);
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
  const n = DEFS.length; cur = ((i % n) + n) % n; const d = DEFS[cur]; dropBody(); tall($('fname'), d.name); text($('fblurb'), d.blurb || '');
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
  fade = Math.max(0, fade - dt * .8); if (s === 'play' || s === 'won') runFade(dt); if (s === 'play') runStory(dt);
  const b = $('black'), o = s === 'dying' ? G.blackout || 0 : s === 'dead' ? (G.story ? 1 : 0) : s === 'play' || s === 'paused' || s === 'won' ? Math.max(s === 'play' ? fade : 0, fb.v) : 0; if (b._o !== o) { b._o = o; b.style.opacity = o; } $('hud').classList.toggle('dark', s === 'play' && (o > .85 || cardT > 0));
}

// ================================================================ story mode
// Everything the chapter engine asks for. Timers run on game time (updateUI), so pausing holds them.
const S = () => G.S || {}, fb = { v: 0, from: 0, to: 0, t: 0, secs: .4, idle: 0 };
let holdPause = 0, diedAt = 0, goalT = 0, goalS = null, goalA = 0, savedT = 0, subT = 0, cardT = 0, cardL = 0, ruleT = 0, modal = null; const rules = [], spoken = new Map();
const ENDS = ['Relief', 'Quiet Hour', 'Roll Call'], norm = q => String(q).toLowerCase().replace(/[^a-z]/g, ''), hasEnd = (name, list) => list.some(i => { const a = norm(i), b = norm(name); return a && (b.startsWith(a) || a.startsWith(b.slice(0, 5))); });
function begin(n, cp = null) { endPuppet(); fade = 0; hintT = 0; $('say').style.opacity = $('hint').style.opacity = 0; try { for (const f of ['500 30px Caveat', '400 30px "La Belle Aurore"', '400 20px "Special Elite"']) document.fonts.load(f, 'Wren'); } catch { } document.activeElement?.blur?.(); G.playStory?.(n, cp); G.grab?.(); }

// ---------------------------------------------------------------- title menu words, chapter list, endings
function menuWords() { const n = S().save?.chapter || 1, on = !!save.running; show('mCont', on); $('mNew').classList.toggle('main', !on); text($('contT'), on ? `Chapter ${n}, ${CHAPTERS[n - 1].title}` : ''); }
const endsHTML = list => `<p>Endings found: ${ENDS.filter(e => hasEnd(e, list)).length} of 3</p><ul>${ENDS.map(e => hasEnd(e, list) ? `<li class="got">${e}</li>` : '<li>Not found</li>').join('')}</ul>`;
function drawChapters() { const k = S().save || { done: [], chapter: 1, endings: [] }; $('clist').innerHTML = CHAPTERS.map(c => { const done = k.done.includes(c.n), open = done || c.n === 1 || k.done.includes(c.n - 1) || c.n <= k.chapter; return `<button data-do="chapter" data-n="${c.n}"${open ? '' : ' disabled'}><small>${c.n}</small><b>${esc(c.title)}</b><small>${done ? 'Finished' : open ? 'Play' : 'Locked'}</small></button>`; }).join(''); $('clist').querySelectorAll('b').forEach(e => tall(e, e.textContent)); $('ends').innerHTML = endsHTML(k.endings); }

// ---------------------------------------------------------------- objective, hints
const STORY_HINTS = [
  H('s_walk', 'W A S D to walk. Move the mouse to look. Hold Shift to run.', 'Drag on the left to walk, on the right to look.', () => G.runTime > 1 && !G.frozen && !G.prompt, 'walk'),
  H('s_drag', 'Hold the left mouse button and drag to look around.', '', () => !G.touch && G.freeLook?.() && G.runTime > 3 && !G.prompt, 'x'),
  H('s_run', '', 'Tap Run to run. Tap it again to walk.', () => G.touch && done.has('walk') && G.runTime > 10, 'run'),
  H('s_use', 'Hold E until the ring is full.', 'Hold Use until the button fills.', () => G.prompt?.hold && !G.prompt.off, 'x'),
  H('s_light', 'F turns the flashlight off and on.', 'Light turns the flashlight off and on.', () => S().has?.('rule_line') || G.runTime > 60, 'light'),
  H('s_goal', 'Tab shows what to do.', 'Tap the top of the screen to see what to do.', () => G.objective && goalT < -3 && G.runTime > 20, 'goal'),
  H('s_car', 'W drives, S backs up, Space is the handbrake. E gets out.', 'Drag up to drive, down to back up. Brake stops you.', () => !!G.player.car, 'x'),
  H('s_flare', 'Q throws a flare. Red light drives them back.', 'Flare throws a flare. Red light drives them back.', () => G.player.flares > 0 && (G.fear > .5 || G.runTime > 100 && !G.player.car), 'flare'),
];
const quietNow = () => !modal && cardT <= 0 && fb.v < .5, storyHintsOk = () => { const ok = S().chapter === 1 && quietNow(); if (!ok && hintNow) { $('hint').style.opacity = 0; hintNow = null; hintT = 1; } return ok && ruleT <= 0; };
function storyHud(dt) {
  if (G.objective !== goalS) { goalS = G.objective; if (goalS) { goalT = 5; text($('goal'), goalS); } else goalT = 0; }
  if (quietNow()) goalT -= dt; goalA = damp(goalA, goalT > 0 && quietNow() && goalS ? 1 : 0, 5, dt); $('goal').style.opacity = goalA.toFixed(2); show('compass', !!G.markers?.length && !modal); $('goal').classList.toggle('top', !G.markers?.length);
  if ((savedT -= dt) < 0) $('saved').style.opacity = 0;
}
function storyDeath() { diedAt = performance.now(); closeOver(); document.exitPointerLock?.(); const k = G.killer; tall($('diedH'), k ? k.name : 'You were caught'); text($('diedT'), k ? RULES[k.id] || k.blurb : ''); screens(); focus('died'); }

// ---------------------------------------------------------------- subtitles
// The engine may pass the line id last. Without it the line is found by its words; two lines share the same words on purpose, so the second time round is the second one.
const RADIO = '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M3 6h9v9H3zM5 6V1M5.5 9h4M5.5 12h4M14.500 7q2 3 0 6M17 5q3.500 5 0 10" fill="none" stroke="currentColor" stroke-width="1.600"/></svg>';
function lineOf(name, words, id) { if (LINES[id]) return LINES[id]; const all = Object.values(LINES).filter(l => l.text === words && NAMES[l.who] === name); if (all.length < 2) return all[0]; const k = spoken.get(words) || { i: -1, t: -99 }; k.i = G.t - k.t < 8 ? Math.min(k.i + 1, all.length - 1) : 0; k.t = G.t; spoken.set(words, k); return all[k.i]; }
function subtitle(name, words, secs = 3, who = '', id) {
  const e = $('subs'); if (!name || !words) { subT = 0; e.hidden = true; return; } const l = lineOf(name, words, id), via = l?.via || (who === 'R' ? 'radio' : ''), silent = Math.abs(secs - 1.5 - words.length * .055) < 1e-3; fb.idle = 0;
  if (!save.subs && !silent) { e.hidden = true; return; }                                  // a line without a recording is always shown
  e.className = via; $('subW').innerHTML = (via === 'radio' ? RADIO : '') + esc(name) + ' ' + (via === 'radio' ? '<i>on the radio</i>' : via === 'pa' ? '<i>on the loudspeakers</i>' : via === 'near' && who === 'R' ? '<i>close to you</i>' : ''); text($('subT'), words); e.hidden = false; subT = secs;
}

// ---------------------------------------------------------------- notes: each one drawn as the thing it is
let grain = null;
function makeGrain() {
  if (grain) return; const n = 220, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), d = x.createImageData(n, n); for (let i = 0; i < n * n; i++) { const k = Math.random(); d.data.set([40, 30, 18, k > .5 ? (k - .5) * 46 : 0], i * 4); } x.putImageData(d, 0, 0);
  for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(${i & 1 ? '60,45,25' : '255,250,235'},${.05 + Math.random() * .1})`; x.lineWidth = .6; x.beginPath(); const a = Math.random() * n, b = Math.random() * n; x.moveTo(a, b); x.quadraticCurveTo(a + 8, b + Math.random() * 12 - 6, a + Math.random() * 26 - 8, b + Math.random() * 20 - 10); x.stroke(); }
  grain = c.toDataURL(); document.documentElement.style.setProperty('--grain', `url(${grain})`);
}
// words sit a little crooked, like a hand wrote them; the same note always looks the same
const hand = (line, r) => line.split(' ').map(q => `<span style="transform:translateY(${((r() - .5) * 3).toFixed(1)}px) rotate(${((r() - .5) * 2.6).toFixed(1)}deg)">${esc(q)}</span>`).join(' ');
const SEAL = '<svg class="seal" viewBox="0 0 60 60" aria-hidden="true"><g fill="none" stroke="currentColor"><circle cx="30" cy="30" r="27" stroke-width="2"/><circle cx="30" cy="30" r="22"/><path d="M12 38q6-5 12 0t12 0t12 0M14 43q5-4 10 0t11 0t11 0M17 33V22h6v11M27 33V14h6v19M37 33V19h6v14" stroke-width="2"/></g></svg>';
const CHIPS = '<svg class="chips" viewBox="0 0 400 240" preserveAspectRatio="none" aria-hidden="true"><g fill="#1b1512" stroke="#8a4a26" stroke-width="2.500"><path d="M0 62l14-6 9 9-4 13 7 8-11 11-15 2zM366 240l5-16 13-5 4-13 12-4v38zM182 0l6 8 12 1 5-9zM312 0l9 15 17-3 6 9 14-6 3-15z"/><path d="M84 214l8-5 9 4-2 9-11 3zM352 96l6 2 1 8-7 1z"/></g></svg>';
function noteHTML(n) {
  const key = Object.keys(NOTES).find(k => NOTES[k] === n) || '', st = n.style || 'paper', lines = String(n.body || '').split('\n'); let seed = 7 + (n.body || '').length; const r = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; }; for (let i = 0; i < 4; i++) r();
  const ink = st === 'hand' || st === 'photo' || st === 'paper', body = lines.map((l, i) => { const c = l.split(/\s{3,}/); return `<p${key === 'relief' && i === lines.length - 1 ? ' class="new"' : ''}>${ink ? hand(l, r) : c.length > 1 && !/^\[/.test(l) ? `<span>${esc(c[0])}</span><span>${esc(c[1])}</span>` : esc(l)}</p>`; }).join('');
  const top = { ordinance: SEAL, vote: SEAL, form: SEAL }[key] || '', over = (st === 'plate' ? CHIPS + '<i class="sc a"></i><i class="sc b"></i><i class="sc c"></i><i class="sc d"></i>' : '') + (key === 'fridge' ? '<i class="magnet"></i>' : '') + (key === 'vote' ? '<i class="stamp">Closed</i>' : '') + (st === 'poster' ? '<i class="tape a"></i><i class="tape b"></i>' : '');
  return `<div class="np n-${st} k-${key}"><i class="bg"></i>${over}<div class="ink">${top}${n.title ? `<h3>${ink ? hand(n.title, r) : esc(n.title)}</h3>` : ''}${body}</div><i class="lit"></i></div>`;
}
function openModal(html, label, m) { closeModal(); modal = { at: performance.now(), t: 0, i: -1, ...m }; const e = $('modal'); e.className = m.kind; e.setAttribute('aria-label', label); e.innerHTML = html; e.querySelectorAll('.n-poster h3').forEach(h => tall(h, h.textContent)); e.hidden = false; document.body.classList.add('reading'); G.stick && (G.stick.x = G.stick.y = 0, G.stick.use = false); }
function closeModal(v, ok) { const m = modal; if (!m) return; modal = null; document.body.classList.remove('reading'); $('modal').hidden = true; $('modal').innerHTML = ''; if (ok) m.r(v); }
function note(n) {
  if (!n) return Promise.resolve(); if (n === NOTES.form) return form(n.title);
  makeGrain(); G.sfx('paper', null, { loud: .5 }); return new Promise(r => openModal(noteHTML(n) + `<p class="close">${G.touch ? 'Tap to close' : 'E or click to close'}</p>`, n.title || 'Note', { kind: 'note', r }));
}

// ---------------------------------------------------------------- choices
const freeMouse = () => { if (document.pointerLockElement) { holdPause = performance.now() + 600; document.exitPointerLock(); } };
function choice(opts) {
  if (!opts?.length) return Promise.resolve(); if (opts.length === 1) return form(opts[0].title, opts[0].id, opts[0].label); freeMouse();
  return new Promise(r => openModal(`<div class="opts">${opts.map((o, i) => `<button data-pick="${i}"${o.off ? ' disabled' : ''}><small>${i + 1}</small><b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</button>`).join('')}</div>`, 'Choose', { kind: 'choice', r, opts }));
}
// The ballot. One question, one box.
function form(title, id = 'yes', label = 'Yes') { makeGrain(); freeMouse(); return new Promise(r => openModal(`<div class="np n-typed k-form"><i class="bg"></i><div class="ink">${SEAL}<h3>${esc(title || NOTES.form.title)}</h3><button data-pick="0" class="box"><svg viewBox="0 0 60 60" aria-hidden="true"><rect x="4" y="4" width="52" height="52"/><path d="M13 14Q30 30 48 49M47 11Q28 30 12 50"/></svg><span>${esc(label)}</span></button></div><i class="lit"></i></div>`, title || NOTES.form.title, { kind: 'form', r, opts: [{ id }] })); }
function choose(i) { const m = modal, o = m?.opts?.[i]; if (!o || o.off || m.picked || performance.now() - m.at < 600) return; m.picked = o; G.sfx(m.kind === 'form' ? 'paper' : 'ui', null, { loud: .7 }); $('modal').querySelector(`[data-pick="${i}"]`).classList.add('picked'); $('modal').classList.add('done'); m.t = m.kind === 'form' ? 1.6 : .7; G.grab?.(); }
function light(d) { const m = modal, n = m.opts.length; for (let k = 0; k < n; k++) { m.i = (m.i + d + n) % n; if (m.i < 0) m.i = 0; if (!m.opts[m.i].off) break; } $('modal').querySelectorAll('[data-pick]').forEach((b, k) => { if (k === m.i) b.focus(); }); }

function bindStory() {
  const mine = () => modal && G.state === 'play', stop = e => { e.stopImmediatePropagation(); e.preventDefault(); }, shut = () => { if (performance.now() - modal.at > 350) closeModal(undefined, true); };
  addEventListener('keydown', e => {
    if (G.state !== 'play') return; if (!modal) { if (e.code === 'Tab' && G.story) { goalT = 5; done.add('goal'); } return; }
    stop(e); wake(); if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP') { if (modal.kind === 'note') return shut(); holdPause = 0; return G.pause(); }
    if (modal.kind === 'note') { if (/^(KeyE|Enter|Space|NumpadEnter)$/.test(e.code)) shut(); return; }
    const d = +e.key; if (d) choose(d - 1); else if (/^(ArrowDown|ArrowRight|KeyS|KeyD)$/.test(e.code) || e.code === 'Tab' && !e.shiftKey) light(1); else if (/^(ArrowUp|ArrowLeft|KeyW|KeyA|Tab)$/.test(e.code)) light(modal.i < 0 ? 0 : -1); else if (/^(KeyE|Enter|Space|NumpadEnter)$/.test(e.code)) { if (modal.opts.length === 1) choose(0); else if (modal.i >= 0) choose(modal.i); }
  }, true);
  for (const t of ['pointerdown', 'mousedown', 'mousemove', 'contextmenu', 'touchstart']) addEventListener(t, e => { if (!mine() || t === 'touchstart' && modal.kind !== 'note') return; if (t === 'touchstart') { e.stopImmediatePropagation(); return; } if (modal.kind !== 'note') { if (t !== 'pointerdown') e.stopImmediatePropagation(); return; } stop(e); if (t === 'pointerdown') { wake(); if (!e.button) shut(); } }, { capture: true, passive: false });
  $('modal').addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b && mine()) { e.stopPropagation(); choose(+b.dataset.pick); } });
}
function closeOver() { closeModal(); cardT = ruleT = subT = savedT = 0; rules.length = 0; for (const i of ['card', 'rule', 'subs']) show(i, false); goalS = null; goalT = goalA = 0; }

// ---------------------------------------------------------------- fades, cards, rules
function runFade(dt) { if (fb.v === fb.to) return; fb.t += dt; const k = fb.secs > 0 ? clamp(fb.t / fb.secs) : 1; fb.v = k >= 1 ? fb.to : lerp(fb.from, fb.to, k); }
const ease = (t, len, a = .6, b = .7) => clamp(Math.min(t / a, (len - t) / b));
function runStory(dt) {
  if (subT > 0 && (subT -= dt) <= 0) show('subs', false);
  if (cardT > 0) { cardT -= dt; $('card').style.opacity = ease(cardL - cardT, cardL).toFixed(3); if (cardT <= 0) show('card', false); }
  else if (ruleT > 0) { if (!modal) ruleT -= dt; $('rule').style.opacity = ease(5.5 - ruleT, 5.5, .35).toFixed(3); if (ruleT <= 0) show('rule', false); }
  else if (rules.length && quietNow()) { const t = rules.shift(), key = G.touch ? 'Crouch button' : 'Ctrl or C'; $('rule').innerHTML = esc(t) + (/crouch/i.test(t) ? `<small>${key}</small>` : ''); ruleT = 5.5; $('rule').style.opacity = 0; show('rule', true); }
  if (modal?.picked && (modal.t -= dt) <= 0) closeModal(modal.picked.id, true);
  // never leave anyone in the dark: if a chapter forgets to fade back in, do it here
  if (G.story && fb.v > .9 && !modal && subT <= 0 && cardT <= 0) { if ((fb.idle += dt) > 18) { fb.idle = 0; fadeTo(0, 1); } } else fb.idle = 0;
}
const fadeTo = (to, secs = .4) => { if (!(secs > 0)) { fb.v = fb.to = to; return; } Object.assign(fb, { from: fb.v, to, t: 0, secs }); };

G.ui = {
  subtitle, note, choice, fade: fadeTo,
  rule(t) { if (t) rules.push(t); },
  card(title, sub) { text($('cardN'), title || ''); tall($('cardT'), sub || ''); cardT = cardL = 4.2; $('card').style.opacity = 0; show('card', true); },
  saved() { const k = S(); if (k.chapter && k.checkpointId) { save.cp = { n: k.chapter, id: k.checkpointId }; store(); } $('saved').style.opacity = 1; savedT = 2.2; },
  say(t) { fadeTo(0, .5); G.say(t, 8); },
  // called by the engine each time a chapter (re)starts
  screens() { closeOver(); const k = S(); if (!k.checkpointId) save.cp = null; save.running = true; store(); hintT = 0; hintNow = null; sayT = 0; $('say').style.opacity = $('hint').style.opacity = 0; fade = 0; updateUI.s = G.state; screens(); },
  ending({ title, text: body, endings = [] }) {
    closeOver(); save.running = false; save.cp = null; store(); document.exitPointerLock?.(); tall($('endgH'), title || 'The end'); $('endgT').innerHTML = String(body || '').split(/\n+/).map(p => `<p>${esc(p)}</p>`).join(''); $('endgE').innerHTML = endsHTML(endings); screens(); focus('ending');
  },
};
