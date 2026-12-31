import * as T from 'three';
import { loadPack, buildWorld, height, ARENA, LAND } from './world.js';
import { loadActors, WEAPONS, ARMOR } from './actors.js';
import { makeFx } from './fx.js';
import { A } from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k, damp = (k, dt) => 1 - Math.exp(-k * dt);
const ang = a => ((a + Math.PI) % 6.28318 + 6.28318) % 6.28318 - Math.PI;
const rand = (a, b) => a + Math.random() * (b - a);
const TOUCH = matchMedia('(pointer:coarse)').matches, CALM = matchMedia('(prefers-reduced-motion:reduce)').matches;
const canvas = $('#game');

let renderer;
try { renderer = new T.WebGLRenderer({ canvas, antialias: !TOUCH, alpha: false, powerPreference: 'high-performance' }); }
catch { document.body.classList.add('nogl'); throw new Error('WebGL unavailable'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = .82; renderer.autoClear = false;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(70, 1, .12, 1500), vscene = new T.Scene(), vcam = new T.PerspectiveCamera(56, 1, .01, 20);
camera.rotation.order = 'YXZ';

const bar = $('#load i'), PK = window.KR || {}, pack = await loadPack(PK.pack, k => bar.style.transform = `scaleX(${k * .85})`).catch(e => { document.body.classList.add('failed'); throw e; });
const W = await buildWorld(scene, renderer, pack, TOUCH), AC = await loadActors(pack, W), fx = makeFx(scene, camera, $('#nums')); bar.style.transform = 'scaleX(1)';
vscene.environment = W.env; vscene.environmentIntensity = .85; const vsun = new T.DirectionalLight('#fff1d8', 3); vscene.add(vsun, vsun.target);

// weapon pictures for the shop and site, drawn once from the real models
const shots = {};
{
  const s = new T.Scene(), c = new T.PerspectiveCamera(30, 1, .1, 50); c.position.set(0, 0, 6.2); s.environment = W.env; const l = new T.DirectionalLight('#ffe8c8', 9); l.position.set(3, 4, 5); s.add(l); s.environmentIntensity = 2.2; renderer.setPixelRatio(1); renderer.setSize(320, 320, false); renderer.setClearColor('#17333a', 1);
  for (const w of WEAPONS) { const g = AC.make(w.id), o = new T.Group(); o.add(g); if (w.id === 'fangs') { const q = AC.make('fangs'); q.position.set(.16, -.05, -.05); o.add(q); } const b = new T.Box3().setFromObject(o), ce = b.getCenter(new T.Vector3()), z = b.getSize(new T.Vector3()); o.children.forEach(q => q.position.sub(ce)); const h = new T.Group(); h.add(o); h.rotation.set(.1, w.id === 'bow' ? 1.2 : -.5, w.id === 'bow' ? -.3 : -.72); h.scale.setScalar(3.2 / Math.max(z.x, z.y, z.z)); s.add(h); renderer.clear(); renderer.render(s, c); shots[w.id] = canvas.toDataURL('image/webp', .9); s.remove(h); }
}
const bm = AC.beast('boss', 15); scene.add(bm.root); const HURT = 7.2;
const guide = new T.Mesh(new T.ConeGeometry(.07, .22, 4).rotateX(1.57), new T.MeshStandardMaterial({ color: '#ffb52e', emissive: '#ff9a1e', emissiveIntensity: .8, roughness: .5 })); scene.add(guide);

// ---------- first person hands ----------
const hands = new T.Group(); vscene.add(hands); const HR = new T.Group(), HL = new T.Group(); hands.add(HR, HL); HR.add(AC.arm()); { const a = AC.arm(); a.scale.x = -1; HL.add(a); } let wR = null, wL = null, nock = null;
function setWeapon(id) { [wR, wL, nock].forEach(q => q?.removeFromParent()); wR = wL = nock = null; if (id === 'bow') { wL = AC.make('bow'); HL.add(wL); nock = AC.arrow(); HL.add(nock); } else { wR = AC.make(id); HR.add(wR); if (id === 'fangs') { wL = AC.make(id); HL.add(wL); } } HL.visible = id === 'bow' || id === 'fangs'; }

// ---------- save ----------
const fresh = () => ({ lvl: 1, xp: 0, gold: 0, weapon: 'sword', owned: ['sword'], armor: 0, potions: 2, pow: 0, vit: 0, spd: 0, luck: 0, tier: 1, clears: 0, best: 0, slain: 0, seen: 0 });
let S = fresh();
try { const j = JSON.parse(localStorage.getItem('kaiju-raid-1')); if (j && WEAPONS.some(w => w.id === j.weapon)) S = { ...S, ...j }; } catch { }
const save = () => { try { localStorage.setItem('kaiju-raid-1', JSON.stringify(S)); } catch { } };
const need = () => Math.round(30 + 34 * (S.lvl - 1) + 6 * (S.lvl - 1) ** 2);
const maxHp = () => 100 + 14 * (S.lvl - 1) + 30 * S.vit;
const wep = () => WEAPONS.find(w => w.id === S.weapon);
const dmgMul = () => (1 + .11 * (S.lvl - 1)) * (1 + .14 * S.pow);

// ---------- state ----------
let mode = 'title', time = 0, stop = 0, shake = 0, runStart = 0;
const P = { x: 0, y: 0, z: 0, yaw: Math.PI, hp: 100, inv: 0, atk: 0, atkT: 9, atkD: .4, combo: 0, comboT: 0, swing: 0, draw: 0, roll: 0, rollCd: 0, rx: 0, rz: 0, vx: 0, vz: 0, burst: 0, spin: 0, walk: 0, hurtT: 9, coin: 0, coinT: 0 };
let camYaw = Math.PI, camPitch = 0, lookIdle = 9, swayX = 0, swayY = 0, roll = 0, bobT = 0;
const camPos = new T.Vector3(), camTo = new T.Vector3(), look = new T.Vector3();
const keys = {}, stick = { x: 0, y: 0 }; let holdAtk = false;

setWeapon(S.weapon);

// ---------- mobs ----------
const KIND = {
  skitter: { b: 'raptor', scale: 1.3, hp: 30, dmg: 8, spd: 5.6, xp: 9, gold: 9, r: .8, range: 2.3, cd: 1.2, wind: .5, col: ['#8a7a63', '#fff3d0'] },
  spitter: { b: 'raptor', scale: 1.5, set: { color: '#86b56a' }, hp: 48, dmg: 11, spd: 3.6, xp: 15, gold: 15, r: .8, range: 14, cd: 2.2, wind: .6, col: ['#7d8a5a', '#fff3d0'] },
  brute: { b: 'brute', scale: 2.3, hp: 170, dmg: 21, spd: 3.8, xp: 40, gold: 42, r: 1.7, range: 3.6, cd: 1.7, wind: .8, col: ['#7a7068', '#fff3d0'] },
};
const mobs = [];
const addMob = (kind, zone) => { const m = { kind, zone, B: AC.beast(KIND[kind].b, KIND[kind].scale, KIND[kind].set || {}), k: KIND[kind], dead: true, re: 0, bar: null }; m.root = m.B.root; scene.add(m.root); mobs.push(m); m.root.visible = false; return m; };
const MEADOW = [18, 72], RUINS = [-20, 26];
for (let i = 0; i < (TOUCH ? 6 : 8); i++) addMob('skitter', MEADOW);
for (let i = 0; i < 3; i++) addMob('spitter', i < 2 ? [10, 45] : RUINS);
for (let i = 0; i < 3; i++) addMob('brute', RUINS);
const adds = [0, 1, 2, 3].map(() => { const m = addMob('skitter', null); m.add = true; return m; });
function place(m, x, z) {
  let n = 0; do { m.x = x ?? rand(-26, 26); m.z = z ?? rand(...m.zone); } while (x == null && ++n < 40 && (Math.hypot(m.x - P.x, m.z - P.z) < 13 || W.colliders.some(c => Math.hypot(c.x - m.x, c.z - m.z) < c.r + 1.5)));
  m.hx = m.x; m.hz = m.z; m.max = m.hp = m.k.hp * (1 + .5 * (S.tier - 1)); m.dead = false; m.yaw = rand(0, 6); m.cd = rand(.3, 1); m.w = 0; m.st = 'idle'; m.t = rand(0, 9); m.kx = m.kz = 0; m.fl = 0; m.born = 0; m.agg = false; m.root.visible = true;
}
const hostile = () => mobs.filter(m => !m.dead);

// ---------- boss ----------
const boss = { x: 0, z: -70, yaw: 0, hp: 1, max: 1, st: 'sleep', t: 0, n: 0, phase: 1, dead: false, on: false, fl: 0, act: '', aim: 0 };
const bossMax = () => Math.round(7800 * (1 + .65 * (S.tier - 1)));
const BR = 6.5;
function resetBoss() { Object.assign(boss, { x: 0, z: -72, yaw: 0, max: bossMax(), hp: bossMax(), st: 'sleep', t: 0, n: 0, phase: 1, dead: false, on: false, act: '' }); bm.root.visible = true; fx.clearWarn(); fx.clearShots(); fx.beam.visible = false; adds.forEach(a => { a.dead = true; a.dieT = 0; a.root.visible = false; }); $('#boss').classList.remove('on'); A.hot(0); }

// ---------- helpers ----------
const say = (t, cls = '') => { const e = $('#call'); e.textContent = t; e.className = 'on ' + cls; clearTimeout(say.t); say.t = setTimeout(() => e.className = '', 1500); };
const pan = m => clamp(-Math.sin(Math.atan2(m.x - P.x, m.z - P.z) - camYaw), -1, 1) * .8;
const kick = v => { if (!CALM) shake = Math.max(shake, v); };
function hurt(d) {
  if (P.inv > 0 || mode !== 'play' || P.hp <= 0) { if (P.roll > 0) fx.num(P.x, P.y + 2.4, P.z, 'Dodged', 'dodge'); return P.roll > 0; }
  d = Math.round(d * (1 - ARMOR[S.armor].cut) * (1 + .22 * (S.tier - 1))); P.hp -= d; P.inv = .55; P.hurtT = 0; kick(.35); A.hurt(); fx.num(P.x, P.y + 2.4, P.z, '-' + d, 'hurt'); 
  $('#vig').classList.remove('on'); void $('#vig').offsetWidth; $('#vig').classList.add('on'); navigator.vibrate?.(40);
  if (P.hp <= 0) { P.hp = 0; die(); } return true;
}
function die() { mode = 'dead'; fx.clearWarn(); A.hurt(); const pay = boss.on ? Math.round((1 - boss.hp / boss.max) * 200) : 0; S.gold += pay; save(); setTimeout(() => { if (mode !== 'dead') return; $('#deadnote').textContent = boss.on ? `Gorr had ${Math.ceil(boss.hp / boss.max * 100)}% health left. You earned ${pay} gold for the damage and keep all your gear.` : 'You keep your level, gold and gear.'; open('dead'); }, 900); }
function gainXp(n) { S.xp += n; let up = 0; while (S.xp >= need()) { S.xp -= need(); S.lvl++; up++; } if (up) { P.hp = maxHp(); A.level(); for (let i = 0; i < 40; i++) { const a = i * .157, d = 1.5 + Math.random(); fx.burst(P.x + Math.sin(a) * d, P.y + .2, P.z + Math.cos(a) * d, 1, '#ffd45e', .4, .09, 4.5, 1, 1); } ups += up; setTimeout(offer, 500); } save(); }
let ups = 0;
fx.onCoin = v => { S.gold += v; P.coinT > .8 && (P.coin = 0); P.coinT = 0; A.coin(P.coin++); const g = $('#gold'); g.classList.remove('bump'); void g.offsetWidth; g.classList.add('bump'); };

function hitMob(m, d, crit, kx, kz) {
  m.hp -= d; m.fl = 1; m.agg = true; m.kx += kx; m.kz += kz; fx.num(m.x, height(m.x, m.z) + 2.2 + m.k.r * .6, m.z, d, crit ? 'crit' : '');
  fx.burst(m.x + (P.x - m.x) * .3, height(m.x, m.z) + 1.1, m.z + (P.z - m.z) * .3, crit ? 14 : 7, ['#ffd45e', m.k.col[0]], 6, .1, 3, .35); if (Math.random() < .4) m.kind === 'brute' ? A.grunt(pan(m)) : A.growl(pan(m), .22); if (m.st === 'wind' && m.kind !== 'brute') { m.st = 'idle'; m.cd = .5; }
  if (m.hp <= 0) { m.dead = true; m.dieT = 1.1; m.re = 7; S.slain++; A.pop(); m.kind === 'brute' ? A.grunt(pan(m)) : A.growl(pan(m), .4); kick(.12); fx.burst(m.x, height(m.x, m.z) + .7, m.z, 12, m.k.col[0], 5, .3, 3, .8); if (!m.add) { const g = Math.round(m.k.gold * (1 + .2 * S.luck) * (1 + .4 * (S.tier - 1))), n = clamp(Math.round(g / 3), 3, 12); let left = g; for (let i = 0; i < n; i++) { const v = i === n - 1 ? left : Math.floor(g / n); left -= v; fx.coins(m.x, height(m.x, m.z) + 1, m.z, 1, v); } gainXp(m.k.xp); } }
}
function hitBoss(d, crit, x, y, z) {
  if (!boss.on || boss.dead || boss.st === 'intro') return;
  const down = boss.st === 'down'; if (down) d *= 2; d = Math.round(d); boss.hp -= d; boss.fl = 1; fx.num(x, y + 1, z, d, down || crit ? 'crit' : ''); fx.burst(x, y, z, down ? 14 : 7, down ? ['#ffb347', '#ff6a2a', '#ffd45e'] : ['#5b5650', '#ffd45e'], 7, .14, 5);
  P.burst = Math.min(100, P.burst + (down ? 2 : 3));
  const ph = boss.hp < boss.max * .33 ? 3 : boss.hp < boss.max * .66 ? 2 : 1; if (ph > boss.phase && boss.hp > 0) { boss.phase = ph; fx.clearWarn(); fx.beam.visible = false; boss.st = 'rage'; boss.t = 0; A.roar(); kick(.9); say(ph === 2 ? 'Gorr is angry' : 'Gorr is furious', 'hot'); adds.slice(0, ph + 1).forEach((a, i) => place(a, boss.x + Math.cos(i * 2.1) * 13, boss.z + Math.sin(i * 2.1) * 13 + 4)); }
  if (boss.hp <= 0) bossDown();
}
function bossDown() {
  boss.hp = 0; boss.dead = true; boss.st = 'dying'; boss.t = 0; fx.clearWarn(); fx.clearShots(); fx.beam.visible = false; stop = .25; A.roar(); A.boom(1); kick(1.3); A.hot(0); adds.forEach(a => { if (!a.dead) { a.dead = true; a.root.visible = false; } });
}
function winRaid() {
  const t = Math.round(time - runStart), g = Math.round(500 * S.tier); S.clears++; S.best = S.best ? Math.min(S.best, t) : t; const tier = S.tier; S.tier++; S.gold += g; save();
  mode = 'win'; A.win(); const f = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  $('#wtime').textContent = f; $('#wtier').textContent = tier; $('#wgold').textContent = '+' + g; $('#wlvl').textContent = S.lvl;
  $('#share').href = 'https://x.com/intent/post?text=' + encodeURIComponent(`I took down Gorr in ${f} on tier ${tier} of Kaiju Raid. Your turn.\n\nhttps://httpss.lol/kaiju`); open('win');
}

// ---------- combat ----------
function targetFor(reach) {
  let best = null, bd = 1e9; for (const m of mobs) if (!m.dead) { const d = Math.hypot(m.x - P.x, m.z - P.z) - m.k.r; if (d < reach && d < bd) { bd = d; best = m; } }
  if (boss.on && !boss.dead) { const d = Math.hypot(boss.x - P.x, boss.z - P.z) - BR; if (d < reach && d < bd + (boss.st === 'down' ? 6 : -1)) best = boss; } return best;
}
function attack() {
  if (P.atk > 0 || P.roll > 0 || P.spin > 0 || mode !== 'play') return;
  const w = wep(), sp = 1 + .07 * S.spd, t = targetFor(w.arc ? w.reach + 2.4 : w.reach);
  P.combo = P.comboT < .7 ? (P.combo + 1) % 3 : 0; P.comboT = 0; P.atkD = w.rate * (P.combo === 2 ? 1.2 : 1) / sp; P.atk = P.atkD; P.atkT = 0; P.struck = false;
  P.yaw = camYaw; P.tgt = t; if (t) { const a = ang(Math.atan2(t.x - P.x, t.z - P.z) - camYaw); P.assist = Math.abs(a) < (TOUCH ? .9 : .3) && t !== boss ? a : 0; } else P.assist = 0;
  if (w.arc) { const k = t && t !== boss && Math.hypot(t.x - P.x, t.z - P.z) > 2.2 ? 4.5 : 1.5; P.lx = Math.sin(P.yaw) * k; P.lz = Math.cos(P.yaw) * k; A.swing(w.rate > .7 ? .5 : w.rate < .3 ? 1.5 : 1); } else P.lx = P.lz = 0;
}
function strike() {
  P.struck = true; const w = wep(), big = P.combo === 2, base = w.dmg * dmgMul() * (big ? 1.5 : 1); let n = 0;
  if (!w.arc) {
    A.shoot(); let yaw = camYaw, pit = -camPitch; const t = P.tgt; if (t && t !== boss) { const d = Math.hypot(t.x - P.x, t.z - P.z), a = ang(Math.atan2(t.x - P.x, t.z - P.z) - camYaw), q = Math.atan2(height(t.x, t.z) + t.k.scale * .55 - P.y - 1.6, d); if (Math.abs(a) < (TOUCH ? .6 : .14)) { yaw += a; pit = q + d * .0016; } } else if (t === boss && TOUCH) { yaw = Math.atan2(boss.x - P.x, boss.z - P.z); pit = .22; }
    const cp = Math.cos(pit), vx = Math.sin(yaw) * cp, vz = Math.cos(yaw) * cp, vy = Math.sin(pit), sx = Math.sin(yaw), cz = Math.cos(yaw);
    fx.shot({ x: P.x + vx * .8, y: P.y + 1.55 + vy * .8, z: P.z + vz * .8, vx: vx * 58, vz: vz * 58, vy: vy * 58, g: 7, color: '#d9ccb0', r: .05, life: 1.4, obj: AC.arrow(), step: s => { for (const m of mobs) if (!m.dead && Math.hypot(m.x - s.x, m.z - s.z) < m.k.r + .6 && s.y < height(m.x, m.z) + m.k.scale * 1.15) { const c = Math.random() < .15; hitMob(m, Math.round(base * rand(.9, 1.1) * (c ? 1.8 : 1)), c || big, sx * 4, cz * 4); P.burst = Math.min(100, P.burst + 5); A.hit(big); return true; } if (boss.on && !boss.dead && Math.hypot(boss.x - s.x, boss.z - s.z) < 5 && s.y < 14) { hitBoss(base * rand(.9, 1.1), big, s.x, s.y, s.z); A.hit(big); return true; } }, end: () => { } }); return;
  }
  if (w.id !== 'spear') slashFx(w.id === 'hammer' ? (P.combo === 1 ? 1 : 2) : P.combo, w.id);
  for (const m of mobs) if (!m.dead) { const dx = m.x - P.x, dz = m.z - P.z, d = Math.hypot(dx, dz); if (d - m.k.r < w.reach && (Math.abs(ang(Math.atan2(dx, dz) - P.yaw)) < w.arc || d < 1.6)) { const c = Math.random() < .15, f = (big ? 11 : 6) / (m.kind === 'brute' ? 3 : 1); hitMob(m, Math.round(base * rand(.9, 1.1) * (c ? 1.8 : 1)), c || big, dx / d * f, dz / d * f); n++; P.burst = Math.min(100, P.burst + 5); } }
  if (boss.on && !boss.dead) { const dx = boss.x - P.x, dz = boss.z - P.z, d = Math.hypot(dx, dz); if (d - BR < w.reach && Math.abs(ang(Math.atan2(dx, dz) - P.yaw)) < 1.45) { hitBoss(base * rand(.9, 1.1), big, P.x + dx / d * 2.4, P.y + rand(1.4, 2.6), P.z + dz / d * 2.4); n++; } }
  if (n) { stop = big ? .075 : .035; kick(big ? .28 : .1); A.hit(big || w.id === 'hammer'); if (w.id === 'hammer') fx.wave(P.x + Math.sin(P.yaw) * 2, P.y, P.z + Math.cos(P.yaw) * 2, 4, 14, .8, '#ff8a4c'); }
}
function dodge() { if (P.rollCd > 0 || mode !== 'play' || P.roll > 0) return; const m = moveDir(); let x = m.x, z = m.z; if (!x && !z) { x = Math.sin(P.yaw); z = Math.cos(P.yaw); } const l = Math.hypot(x, z); P.rx = x / l; P.rz = z / l; P.roll = .42; P.rside = P.rx * -Math.cos(camYaw) + P.rz * Math.sin(camYaw); P.rollCd = .72; P.inv = Math.max(P.inv, .46); P.atk = 0; A.roll(); fx.burst(P.x, P.y + .2, P.z, 5, '#a08f70', 3, .2, 1.2); }
function burst() { if (P.burst < 100 || mode !== 'play' || P.spin > 0) { if (mode === 'play') A.no(); return; } P.burst = 0; P.spin = .9; P.spinN = 0; P.inv = 1.1; A.burst(); say('Raid Burst'); }
function potion() { if (mode !== 'play') return; if (!S.potions) { A.no(); say('No potions left. Buy more in the shop'); return; } if (P.hp >= maxHp()) { say('Health is already full'); return; } S.potions--; const h = Math.round(maxHp() * .5); P.hp = Math.min(maxHp(), P.hp + h); A.heal(); fx.num(P.x, P.y + 2.5, P.z, '+' + h, 'heal'); $('#healv').classList.remove('on'); void $('#healv').offsetWidth; $('#healv').classList.add('on'); save(); }
function moveDir() {
  let ix = stick.x + (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), iy = -stick.y + (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; } const s = Math.sin(camYaw), c = Math.cos(camYaw); return { x: s * iy - c * ix, z: c * iy + s * ix, l: Math.min(1, l), ix };
}

// ---------- update ----------
function updatePlayer(dt) {
  P.inv -= dt; P.rollCd -= dt; P.comboT += dt; P.hurtT += dt; P.coinT += dt; const m = moveDir(); let sp = (TOUCH ? 6.6 : 7) * (1 + .05 * S.spd), vx = m.x * sp, vz = m.z * sp;
  if (holdAtk || keys.KeyJ) attack();
  if (P.atk > 0) { P.atk -= dt; P.atkT += dt; const k = P.atkT / P.atkD; if (!P.struck && k > .32) strike(); const f = wep().arc ? .35 : .6; vx *= f; vz *= f; if (k < .45) { vx += P.lx; vz += P.lz; } }
  if (P.roll > 0) { P.roll -= dt; const k = 17 * (.45 + P.roll / .42 * .7); vx = P.rx * k; vz = P.rz * k; }
  if (P.spin > 0) { P.spin -= dt; const n = Math.floor((.9 - P.spin) / .15); if (n > P.spinN) { P.spinN = n; const d = (wep().dmg / Math.max(.3, wep().rate) * .55) * dmgMul() * 1.5, c = ['#ffc440', '#ff4b26', '#fff3d0']; fx.wave(P.x, P.y, P.z, 7.5, 24, 1.3, '#ffc440'); A.swing(1.2); kick(.25); mobs.forEach(q => { if (!q.dead) { const dx = q.x - P.x, dz = q.z - P.z, L = Math.hypot(dx, dz) || 1; if (L < 7.2) { hitMob(q, Math.round(d), true, dx / L * 5, dz / L * 5); A.hit(true); } } }); if (boss.on && Math.hypot(boss.x - P.x, boss.z - P.z) < BR + 6.5) { hitBoss(d * 1.4, true, lerp(P.x, boss.x, .4), P.y + 2.5, lerp(P.z, boss.z, .4)); A.hit(true); } } }
  const a = damp(P.roll > 0 ? 40 : 14, dt); P.vx = lerp(P.vx, vx, a); P.vz = lerp(P.vz, vz, a); P.x += P.vx * dt; P.z += P.vz * dt;
  P.yaw = camYaw; if (P.assist && P.atk > 0) { const q = P.assist * damp(9, dt); camYaw += q; P.assist -= q; }
  for (const c of W.colliders) { const dx = P.x - c.x, dz = P.z - c.z, d = Math.hypot(dx, dz), r = c.r + .45; if (d < r && d > .001) { P.x = c.x + dx / d * r; P.z = c.z + dz / d * r; } }
  if (!boss.dead) { const dx = P.x - boss.x, dz = P.z - boss.z, d = Math.hypot(dx, dz) || 1; if (d < BR) { P.x = boss.x + dx / d * BR; P.z = boss.z + dz / d * BR; } }
  const r = Math.hypot(P.x, P.z); if (r > LAND) { P.x *= LAND / r; P.z *= LAND / r; }
  P.y = height(P.x, P.z); const v = Math.hypot(P.vx, P.vz), st = Math.floor(P.walk / Math.PI); if (P.roll <= 0) P.walk += v * dt * 1.25; if (Math.floor(P.walk / Math.PI) !== st && v > 2) A.step(v > 5);
  // look around: turn gently with sideways movement, ease toward the boss when idle
  lookIdle += dt; if (TOUCH && lookIdle > .5) { if (boss.on && !boss.dead) camYaw += ang(Math.atan2(boss.x - P.x, boss.z - P.z) - camYaw) * damp(2.4, dt), camPitch += (-.24 - camPitch) * damp(1.6, dt); else camPitch += (-.02 - camPitch) * damp(.8, dt), camYaw -= m.ix * dt * 1.35 * m.l; }
}
const K = { // [x, y, z, pitch, yaw, roll, wristPitch, wristRoll]
  idle: [.27, -.25, -.5, .45, .3, .12, -1.2, .22], w0: [.42, -.05, -.42, .5, -.25, -.7, -.35, -.5], e0: [-.13, -.2, -.6, .3, .95, .5, -1.35, .75], w1: [-.12, -.1, -.46, .4, 1.1, .7, -.7, .8], e1: [.34, -.2, -.6, .4, -.2, -.5, -1.35, -.75], w2: [.2, .1, -.38, .95, .1, .1, .55, 0], e2: [.1, -.24, -.64, .1, .3, .2, -1.6, .15],
  spear: [.2, -.22, -.36, .3, .12, 0, -1.72, .04], sw: [.26, -.17, -.14, .25, .08, 0, -1.68, .04], se: [.07, -.14, -.74, .12, .1, 0, -1.62, .06], run: [.24, -.3, -.42, .75, .5, .3, -.75, .35] };
// slash trail in front of the eyes
const trail = new T.Mesh(new T.RingGeometry(.62, 1, 40, 1, .25, 2.64), new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: 1 }, c: { value: new T.Color() } }, vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 p;uniform float k;uniform vec3 c;void main(){float a=(atan(p.y,p.x)-.25)/2.64,r=(length(p)-.62)/.38,h=k*1.5;float t=smoothstep(h-.7,h,a)*step(a,h);gl_FragColor=vec4(mix(c,vec3(1.),r*.6)*t*pow(r,1.7)*sin(clamp(a,0.,1.)*3.14)*(1.-smoothstep(.6,1.,k))*.5,1.);}' })); trail.visible = false; trail.frustumCulled = false; vscene.add(trail); let tk = 1;
const slashFx = (c, id) => { tk = 0; trail.visible = true; trail.material.uniforms.c.value.set(id === 'katana' ? '#ff5a14' : '#cfe0e6'); trail.position.set(0, -.28, -.95); trail.scale.set(c === 1 ? -.95 : .95, .62, 1); trail.rotation.set(-.35, 0, c === 2 ? -1.25 : c === 1 ? -.22 : .22); };
const cur = K.idle.slice(), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), eo = k => 1 - Math.pow(1 - k, 3), Lh = [-.24, -.26, -.52, .42, -.28, -.1, -.95, -.1], DR = { v: 0 };
function poseHands(dt, t) {
  const w = wep(), v = Math.min(1, Math.hypot(P.vx, P.vz) / 6.5), bow = w.id === 'bow', sp = w.id === 'spear'; let g = sp ? K.spear : K.idle, snap_ = 12, side = 0;
  if (P.atk > 0 && !bow) { const k = clamp(P.atkT / P.atkD, 0, 1), c = w.id === 'hammer' ? (P.combo === 1 ? 1 : 2) : P.combo, a = sp ? K.sw : K['w' + c], b = sp ? K.se : K['e' + c], i = sp ? K.spear : K.idle; side = w.id === 'fangs' && P.combo === 1 ? 1 : 0; g = k < .27 ? mix(i, a, eo(k / .27)) : k < .55 ? mix(a, b, eo((k - .27) / .28)) : k < .7 ? b : mix(b, i, (k - .7) / .3); snap_ = 60; }
  else if (P.spin > 0) { const a = Math.sin(P.spin * 21); g = mix(K.w0, K.e0, a * .5 + .5); snap_ = 40; }
  if (tk < 1) { tk += dt * 4.8; trail.material.uniforms.k.value = tk; if (tk >= 1) trail.visible = false; }
  const tgt = side ? K.idle : g; for (let i = 0; i < 8; i++) cur[i] += (tgt[i] - cur[i]) * damp(snap_, dt); const bx = Math.cos(P.walk) * .014 * v, by = -Math.abs(Math.sin(P.walk)) * .018 * v + Math.sin(t * 1.6) * .003;
  hands.position.set(bx + swayX * .5, by + swayY * .5 - (P.roll > 0 ? .16 : 0), 0); hands.rotation.set(swayY * .8, swayX * .9, swayX * .5); const port = camera.aspect < 1, sx = port ? .62 : 1;
  const put = (H, c, W_, m) => { H.position.set(c[0] * sx, c[1] - (port ? .015 : 0), c[2] - (port ? .1 : 0)); H.rotation.set(c[3], c[4], c[5], 'YXZ'); if (W_) W_.rotation.set(c[6], 0, c[7]); };
  if (bow) { const k = P.atk > 0 ? P.atkT / P.atkD : 0, rel = P.atk > 0 && k > .32, d = P.atk > 0 ? (k < .32 ? eo(k / .32) : Math.max(0, 1 - (k - .32) / .1)) : .12; DR.v += (d - DR.v) * damp(40, dt); HL.position.set(-.1 * sx, -.12 - .03 * (1 - DR.v), -.62); HL.rotation.set(.1, -.1, .55, 'YXZ'); wL.rotation.set(0, .1, 0); const s = wL.string.geometry.attributes.position, pull = .2 + DR.v * .36; s.setXYZ(1, 0, 0, pull); s.needsUpdate = true; nock.visible = !rel || k > .75; nock.position.set(.025, .01, pull - .4); nock.rotation.set(0, .1, 0); HR.visible = true; HR.position.set(.05 * sx + DR.v * .07, -.15 - DR.v * .02, -.42 + DR.v * .26); HR.rotation.set(.35, .5, -1.1, 'YXZ'); return; }
  HR.visible = true; put(HR, cur, wR); if (w.id === 'fangs') { const L = side ? mix(g, g, 0) : Lh.map((q, i) => i === 1 || i === 2 || i === 3 || i === 6 ? K.idle[i] : q); const c = side ? [-K.idle[0] + (g[0] - K.idle[0]) * -1, g[1], g[2], g[3], -g[4], -g[5], g[6], -g[7]] : L; put(HL, c, wL); }
}
function updateMobs(dt, t) {
  for (const m of mobs) {
    if (m.dead) { if (m.dieT > 0) { m.dieT -= dt; const q = m.B.p, k = 1 - Math.max(0, m.dieT) / 1.1; q.roll = eo(Math.min(1, k * 2)) * 1.35; q.dip = eo(Math.min(1, k * 2)) * .32; q.jaw = .5; m.B.pose(dt, 0); m.root.position.y = height(m.x, m.z) - Math.max(0, k - .7) * 5; m.B.U.fl.value = 0; if (m.dieT <= 0) m.root.visible = false; } if (!m.add) { m.re -= dt; if (m.re <= 0) place(m); } continue; }
    m.born = Math.min(1, m.born + dt * 2.6); const dx = P.x - m.x, dz = P.z - m.z, d = Math.hypot(dx, dz), k = m.k; m.t += dt; m.cd -= dt; m.fl = Math.max(0, m.fl - dt * 7);
    const active = mode === 'play' && Math.hypot(P.x, P.z - 90) > 14 || m.add; if (active && (d < 13 || m.agg && d < 30)) { if (!m.agg && m.kind !== 'brute') A.growl(pan(m), .3); m.agg = true; } else m.agg = false;
    let mx = 0, mz = 0, face = null;
    if (m.st === 'wind') { m.w += dt; face = Math.atan2(dx, dz); if (m.w > k.wind) { m.st = 'hit'; m.w = 0; if (m.kind === 'spitter') { const L = d || 1, tm = L / 13; fx.shot({ x: m.x + dx / L * .8, y: height(m.x, m.z) + 1.8, z: m.z + dz / L * .8, vx: dx / L * 15, vz: dz / L * 15, vy: (P.y - height(m.x, m.z) - .6) / tm, color: '#b8e04a', r: .16, life: 1.6, step: s => Math.hypot(P.x - s.x, P.z - s.z) < .7 && Math.abs(P.y + 1.1 - s.y) < 1.4 && (hurt(k.dmg), true) }); A.pop(); } else { m.kx = dx / (d || 1) * 7; m.kz = dz / (d || 1) * 7; if (m.kind === 'brute') { fx.wave(m.x + dx / d * 1.6, height(m.x, m.z), m.z + dz / d * 1.6, 3.6, 12, .8, '#8b90ab'); A.stomp(.6); } if (d < k.range + .9) hurt(k.dmg); } } }
    else if (m.st === 'hit') { m.w += dt; if (m.w > .3) { m.st = 'idle'; m.cd = k.cd * rand(.8, 1.25); } }
    else if (m.agg) { face = Math.atan2(dx, dz); const want = m.kind === 'spitter' ? 8 : k.range - .4; if (d > want) { mx = dx / d; mz = dz / d; } else if (m.kind === 'spitter' && d < 4.5) { mx = -dx / d; mz = -dz / d; } if (d < k.range && m.cd <= 0) { m.st = 'wind'; m.w = 0; } }
    else { const wx = m.hx + Math.sin(m.t * .35) * 4 - m.x, wz = m.hz + Math.cos(m.t * .27) * 4 - m.z, L = Math.hypot(wx, wz); if (L > 1) { mx = wx / L * .4; mz = wz / L * .4; face = Math.atan2(wx, wz); } }
    for (const o of mobs) if (o !== m && !o.dead) { const ox = m.x - o.x, oz = m.z - o.z, L = Math.hypot(ox, oz), r = m.k.r + o.k.r; if (L < r && L > .01) { m.x += ox / L * (r - L) * .3; m.z += oz / L * (r - L) * .3; } }
    m.x += (mx * k.spd + m.kx) * dt; m.z += (mz * k.spd + m.kz) * dt; const q = damp(7, dt); m.kx -= m.kx * q; m.kz -= m.kz * q; const mv = Math.hypot(mx, mz); for (const c of W.colliders) { const cx = m.x - c.x, cz = m.z - c.z, L = Math.hypot(cx, cz), r = c.r + k.r * .6; if (L < r && L > .001) { m.x = c.x + cx / L * r; m.z = c.z + cz / L * r; } }
    if (face != null) m.yaw += ang(face - m.yaw) * damp(9, dt);
    const w = m.st === 'wind' ? m.w / k.wind : 0, mvs = Math.min(1, mv), y = height(m.x, m.z), q2 = m.B.p, e2 = damp(m.st === 'hit' ? 30 : 9, dt); m.root.position.set(m.x, y - (1 - m.born) * .6, m.z); m.root.rotation.y = m.yaw;
    const g = m.st === 'wind' ? { pitch: -.22 * w, dip: .06 * w, neck: -.35 * w, jaw: .55 * w, arms: .9 * w } : m.st === 'hit' ? { pitch: .34, dip: .04, neck: .25, jaw: m.w > .12 ? -.05 : .7, arms: .2 } : { pitch: mvs * .06, dip: 0, neck: m.agg ? .05 : 0, jaw: m.agg ? .22 : 0, arms: m.agg ? .4 : 0 }; for (const n in g) q2[n] += (g[n] * (m.kind === 'brute' && n !== 'neck' ? .6 : 1) - q2[n]) * e2; q2.roll += (m.fl * .12 - q2.roll) * e2; q2.yaw = m.kind === 'brute' ? -.35 : 0;
    m.B.pose(dt, mvs * (m.agg ? 1 : .5), m.agg ? .2 : .13); m.B.U.fl.value = m.fl > .4 ? .16 : w * .16 * (Math.sin(m.w * 38) > 0 ? 1 : .2);
  }
}

const pose = { ua: [0, 0], ux: 0, fa: [0, 0], az: [.25, .25], lean: 0, dip: 0, jaw: 0, hx: 0, hy: 0 };
function to(o, dt, s = 7) { for (const k in o) { if (Array.isArray(o[k])) o[k].forEach((v, i) => pose[k][i] = lerp(pose[k][i], v, damp(s, dt))); else pose[k] = lerp(pose[k], o[k], damp(s, dt)); } }
const REST = () => ({ ua: [0, 0], lean: 0, dip: 0, jaw: .06, hx: 0 });
function pick(d) { const o = d > 17 ? ['beam', 'meteor', 'beam', 'wave'] : ['slam', 'slam', 'wave', 'beam', 'meteor']; let a; do a = o[Math.random() * o.length | 0]; while (a === boss.act && Math.random() < .75); return a; }
function updateBoss(dt, t) {
  const b = boss, dx = P.x - b.x, dz = P.z - b.z, d = Math.hypot(dx, dz), toP = Math.atan2(dx, dz), fast = 1 + (b.phase - 1) * .2 + (S.tier - 1) * .06; b.t += dt; b.fl = Math.max(0, b.fl - dt * 8); let walk = 0;
  const inA = Math.hypot(P.x - ARENA.x, P.z - ARENA.z) < 33;
  if (mode === 'play' && !b.on && !b.dead && inA) { b.on = true; b.st = 'intro'; b.t = 0; runStart = time; $('#boss').classList.add('on'); $('#tip').classList.remove('on'); $('#btier').textContent = 'Tier ' + S.tier; A.hot(1); A.roar(); kick(.9); say('Gorr wakes up', 'hot'); }
  if (b.on && !b.dead && mode === 'play' && Math.hypot(P.x - ARENA.x, P.z - ARENA.z) > 52) { resetBoss(); say('You left the crater. Gorr healed'); return; }
  if (b.st === 'sleep') { to({ ...REST(), hy: mode === 'title' ? titleLook : clamp(ang(toP - b.yaw), -.6, .6), jaw: .08 + Math.max(0, Math.sin(t * .9)) * .1 }, dt, 3); if (mode !== 'title') b.yaw += ang(toP - b.yaw) * damp(.5, dt); }
  else if (b.st === 'intro' || b.st === 'rage') { to({ ua: [-.9, -.9], az: [1.1, 1.1], fa: [-.7, -.7], lean: -.32, jaw: .75, hx: -.35, hy: 0, dip: 0 }, dt, 6); if (b.t > .3 && Math.floor(b.t * 8) !== Math.floor((b.t - dt) * 8)) { fx.wave(b.x, 1.2, b.z, 30, 34, 2.5, '#ffb347'); kick(.4); } if (b.t > 1.6) { b.st = 'idle'; b.t = 0; b.n = 0; } }
  else if (b.st === 'idle') { to({ ...REST(), hy: clamp(ang(toP - b.yaw), -.5, .5) }, dt, 5); b.yaw += ang(toP - b.yaw) * damp(2.2 * fast, dt); if (d > 11) { walk = 3.4 * fast; b.x += Math.sin(b.yaw) * walk * dt; b.z += Math.cos(b.yaw) * walk * dt; const L = Math.hypot(b.x, b.z + 66); if (L > 24) { b.x *= 24 / L; b.z = -66 + (b.z + 66) * 24 / L; } }
    if (b.t > 1.15 / fast) { b.t = 0; if (b.n >= 3) { b.st = 'down'; b.n = 0; A.boom(.9); kick(.6); say('Gorr is down. Hit now for double damage', 'gold'); } else { b.n++; b.act = pick(d); b.st = b.act; startAct(b, toP, d, fast); } } }
  else if (b.st === 'slam') { const T0 = b.T; if (b.t < T0) { const o = b.side; to({ ua: o ? [-.3, -2.75] : [-2.75, -.3], fa: o ? [-.4, -.5] : [-.5, -.4], lean: -.2, jaw: .3 }, dt, 7); b.yaw += ang(b.aim - b.yaw) * damp(5, dt); } else { const o = b.side; to({ ua: o ? [.2, -.75] : [-.75, .2], fa: o ? [-.3, -.1] : [-.1, -.3], lean: .62, dip: 1.1 }, dt, 26); if (b.t > T0 + .65 / fast) { if (b.rep-- > 0) { b.t = 0; b.side ^= 1; slam(b, fast); } else next(b); } } }
  else if (b.st === 'wave') { if (b.t < b.T) to({ ua: [-2.8, -2.8], fa: [-.5, -.5], lean: -.35, dip: -1.2, jaw: .4 }, dt, 6); else { to({ ua: [-.7, -.7], fa: [0, 0], lean: .7, dip: 1.6 }, dt, 28); if (!b.hit) { b.hit = 1; A.boom(1); kick(.9); fx.burst(b.x, 1.6, b.z, 30, ['#6b5f57', '#ff8a4c', '#4a4440'], 15, .5, 9, .9); b.wn = 0; } if (b.wn < b.phase && b.t > b.T + b.wn * .62) { if (b.wn++) { A.boom(.5); kick(.4); } fx.wave(b.x, 1.2, b.z, 40, 17, 2.2, '#ff7a3a', () => hurt(24)); } if (b.t > b.T + .4 + b.phase * .6) next(b); } }
  else if (b.st === 'beam') {
    if (b.t < b.T) { to({ ua: [.5, .5], fa: [-.8, -.8], az: [.7, .7], lean: -.2, jaw: .35, hx: -.25, hy: 0 }, dt, 6); b.yaw += ang(b.aim - b.yaw) * damp(8, dt); if (Math.random() < .5) { mouth(V); fx.burst(V.x + rand(-2, 2), V.y + rand(-1, 1), V.z + rand(-2, 2), 1, '#ffb347', .5, .25, 0, .3, 0); } }
    else { to({ lean: .3, jaw: .85, hx: .42 }, dt, 16); mouth(V); const L = 34, ex = b.x + Math.sin(b.aim) * L, ez = b.z + Math.cos(b.aim) * L, k = b.t - b.T, B = fx.beam; if (!B.visible && k < .75) A.beam(); B.visible = k < .75; B.position.copy(V); B.lookAt(ex, 1.6, ez); B.scale.set(1.9 + Math.sin(t * 60) * .25, 1.9 + Math.cos(t * 53) * .25, V.distanceTo(V2.set(ex, 1.6, ez))); if (k < .75) { kick(.3); fx.burst(lerp(b.x, ex, rand(.3, 1)), 1.5, lerp(b.z, ez, rand(.3, 1)), 2, ['#ff6a2a', '#ffd45e'], 5, .32, 6, .6); const rx = P.x - b.x, rz = P.z - b.z, al = rx * Math.sin(b.aim) + rz * Math.cos(b.aim), ac = Math.abs(rx * Math.cos(b.aim) - rz * Math.sin(b.aim)); if (al > 0 && al < L && ac < 2.9 && !b.hit && hurt(30)) b.hit = 1; } if (k > 1.15) next(b); }
  }
  else if (b.st === 'meteor') { to({ ua: [-2.4, -2.4], az: [.6, .6], lean: -.4, hx: -.5, jaw: .6 }, dt, 5); if (b.t > b.T) next(b); }
  else if (b.st === 'down') { to({ ua: [.35, .35], fa: [-1.1, -1.1], az: [.5, .5], lean: .72, dip: 3.4, jaw: .35 + Math.sin(t * 6) * .1, hx: .5, hy: 0 }, dt, 8); if (Math.random() < .3) fx.burst(b.x + rand(-4, 4), 7, b.z + rand(-4, 4), 1, '#ffd45e', 1, .2, 3, .8, 2); if (b.t > 5.2) { b.st = 'idle'; b.t = 0; A.roar(); } }
  else if (b.st === 'dying') { to({ ua: [.6, .6], fa: [-.3, -.3], az: [1.2, 1.2], lean: 1.15, dip: 4.6, jaw: .8, hx: .6 }, dt, 2.2); if (Math.random() < .6) { const x = b.x + rand(-6, 6), z = b.z + rand(-6, 6); fx.burst(x, rand(2, 13), z, 9, ['#ff6a2a', '#ffd45e', '#fff3d0'], 8, .4, 6, .8); if (Math.random() < .18) { A.boom(.5); kick(.5); } } if (b.t > 2.6 && bm.root.visible) { bm.root.visible = false; A.boom(1); kick(1.4); stop = .12; for (let i = 0; i < 6; i++) fx.burst(b.x + rand(-5, 5), rand(2, 6), b.z + rand(-5, 5), 45, ['#ff6a2a', '#ffd45e', '#4a4440', '#2e2a28'], 17, .8, 12, 1.6); fx.wave(b.x, 1.2, b.z, 40, 34, 5, '#ffc440'); fx.coins(b.x, 4, b.z, 45, 0); } if (b.t > 4.4 && mode === 'play') { b.st = 'gone'; winRaid(); } }
  // pose the model
  poseBoss(b, dt, t, walk);
}
function poseBoss(b, dt, t, walk) {
  const q = bm.p; q.pitch = clamp(pose.lean, -.5, .75) * .62; q.dip = pose.dip * .05; q.jaw = pose.jaw; q.neck = pose.hx + (pose.lean < 0 ? .15 : 0); q.yaw = pose.hy; q.arms = pose.az[0] * .9 - .2; q.tail = pose.lean; q.roll = b.st === 'dying' ? Math.min(1.25, b.t * .75) : pose.dip > 3 ? .1 : 0; q.lift = b.st === 'slam' && b.t < b.T ? Math.min(.11, b.t * .3) : 0;
  bm.root.position.set(b.x, 1.2, b.z); bm.root.rotation.y = b.yaw; bm.pose(dt, walk ? .85 : 0, .15); if (bm.step) { A.stomp(.8); kick(.16); fx.burst(b.x + Math.sin(b.yaw) * 2, 1.4, b.z + Math.cos(b.yaw) * 2, 8, '#6b5f57', 7, .5, 3); }
  bm.U.fl.value = b.fl > .4 ? .16 : 0; bm.U.gl.value = (b.st === 'down' ? 1.6 + Math.sin(t * 14) * .8 : .8 + Math.sin(t * 1.4) * .25) + (b.phase - 1) * .5;
}
const V = new T.Vector3(), V2 = new T.Vector3();
const mouth = v => { bm.root.updateMatrixWorld(true); return bm.b.head.localToWorld(v.set(0, -.03, .2)); };
const next = b => { b.st = 'idle'; b.t = 0; fx.beam.visible = false; };
function slam(b, f) { b.T = .98 / f; const lead = .25, x = P.x + P.vx * lead, z = P.z + P.vz * lead, dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 1, r = clamp(d, 8, 19), X = b.x + dx / d * r, Z = b.z + dz / d * r; b.aim = Math.atan2(dx, dz); fx.warn(X, 1.2, Z, 6, b.T, () => { A.boom(.9); kick(.75); fx.wave(X, 1.2, Z, 8, 22, 2.4, '#ff8a4c'); fx.burst(X, 1.5, Z, 26, ['#6b5f57', '#4a4440', '#ff8a4c'], 11, .42, 9, .8); if (Math.hypot(P.x - X, P.z - Z) < 6.2) hurt(27); }); }
function startAct(b, toP, d, f) {
  b.hit = 0; b.aim = toP; if (b.act === 'slam') { b.side = Math.random() * 2 | 0; b.rep = b.phase - 1; slam(b, f); }
  if (b.act === 'wave') { b.T = 1.05 / f; say('Dodge through the wave', 'hot'); }
  if (b.act === 'beam') { b.T = 1.25 / f; fx.warnLane(b.x, 1.2, b.z, toP, 34, 2.7, b.T);  }
  if (b.act === 'meteor') { const n = 6 + b.phase * 2; b.T = 1.9; A.roar(); for (let i = 0; i < n; i++) { const c = i % 3 === 0, x = c ? P.x + rand(-2, 2) : P.x + rand(-15, 15), z = c ? P.z + rand(-2, 2) : P.z + rand(-15, 15), tm = 1.15 + i * .13; fx.warn(x, 1.2, z, 3.6, tm, () => { A.boom(.35); kick(.25); fx.wave(x, 1.2, z, 5, 18, 1.6, '#ff7a3a'); fx.burst(x, 1.5, z, 14, ['#ff6a2a', '#ffd45e', '#4a4440'], 8, .3, 8); if (Math.hypot(P.x - x, P.z - z) < 3.8) hurt(20); }); const ox = (b.x - x) * .8, oz = (b.z - z) * .8; fx.shot({ x: x + ox, y: 41, z: z + oz, vx: -ox / tm, vz: -oz / tm, vy: -40 / tm, color: '#ff8a3c', meteor: 1, r: .85, life: tm, step: () => false }); } }
}

// ---------- goals ----------
let near = null;
function goal() {
  const c = (() => { let b = null, d = 1e9; for (const m of mobs) if (!m.dead && !m.add) { const q = Math.hypot(m.x - P.x, m.z - P.z) + (S.lvl < 3 && m.kind === 'brute' ? 60 : 0); if (q < d) { d = q; b = m; } } return b; })();
  if (boss.on) return [boss.st === 'down' ? 'Hit Gorr now for double damage' : 'Dodge the red marks, then hit Gorr', null];
  const cheap = WEAPONS.filter(w => !S.owned.includes(w.id)).sort((a, b) => a.cost - b.cost)[0];
  if (S.slain < 5) return [`Hunt raptors in the meadow  ${S.slain}/5`, c];
  if (S.owned.length < 2) return S.gold >= 120 ? [`Open the shop and buy a weapon${TOUCH ? '' : ' (B)'}`, W.shop] : [`Earn gold for a new weapon  ${S.gold}/120`, c];
  if (S.lvl < 7 && !S.clears) return [`Reach level 7 to face Gorr  ${S.lvl}/7`, c];
  if (cheap && S.gold >= cheap.cost && S.lvl >= cheap.lvl) return [`You can afford the ${cheap.name}`, { x: 0, z: ARENA.z + 20 }];
  return [`Go to the crater and fight Gorr`, { x: 0, z: ARENA.z + 20 }];
}

// ---------- HUD ----------
const H = { hp: $('#hp i'), hpt: $('#hp b'), xp: $('#xp i'), lvl: $('#lvl'), gold: $('#gold b'), goal: $('#goal'), bh: $('#bossbar i'), bl: $('#bossbar u'), pot: $('#bpot em'), burst: $('#bburst'), roll: $('#broll'), shop: $('#bshop') }; const last = {}; let ghost = 1;
const set = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
function hud(dt) {
  set('hp', Math.ceil(P.hp) + '/' + maxHp(), v => { H.hpt.textContent = v; H.hp.style.transform = `scaleX(${P.hp / maxHp()})`; }); set('xp', S.xp + '/' + need(), () => H.xp.style.transform = `scaleX(${S.xp / need()})`); set('lvl', S.lvl, v => H.lvl.textContent = v); set('gold', S.gold, v => H.gold.textContent = v.toLocaleString()); set('pot', S.potions, v => H.pot.textContent = v);
  set('burst', Math.round(P.burst), v => { H.burst.style.setProperty('--k', v / 100); H.burst.classList.toggle('full', v >= 100); }); set('roll', P.rollCd > 0, v => H.roll.classList.toggle('cd', v)); set('low', P.hp / maxHp() < .3 && P.hp > 0, v => $('#hud').classList.toggle('low', v)); set('shop', boss.on, v => H.shop.disabled = v);
  if (boss.on) { const k = boss.hp / boss.max; ghost = lerp(ghost, k, damp(3, dt)); H.bh.style.transform = `scaleX(${k})`; H.bl.style.transform = `scaleX(${ghost})`; } else ghost = 1;
  const [txt, tg] = goal(); set('goal', txt, v => H.goal.textContent = v); guide.visible = !!tg && mode === 'play'; if (tg) { const a = Math.atan2(tg.x - P.x, tg.z - P.z), d = Math.hypot(tg.x - P.x, tg.z - P.z); { const q = clamp(ang(a - camYaw), -.55, .55) + camYaw; guide.position.set(P.x + Math.sin(q) * 2.1, P.y + 1.02 + Math.sin(time * 5) * .03, P.z + Math.cos(q) * 2.1); } guide.rotation.set(0, a, 0); guide.scale.setScalar(d < 4 ? .001 : 1); }
}

// ---------- panels ----------
const unlock = () => { if (document.pointerLockElement) { skipPause = true; document.exitPointerLock(); } }; let skipPause = false;
const lock = () => { if (!TOUCH) { try { canvas.requestPointerLock?.()?.catch?.(() => { }); } catch { } } };
function open(id) { holdAtk = false; stick.x = stick.y = 0; $('#knob').style.transform = ''; Object.keys(keys).forEach(k => keys[k] = false); unlock(); $$('.panel').forEach(p => p.classList.toggle('on', p.id === id)); setTimeout(() => $('#' + id + ' [data-first]')?.focus({ preventScroll: true }), 60); }
function close() { $$('.panel').forEach(p => p.classList.remove('on')); mode = 'play'; lock(); last.t = 0; }
function pause() { if (mode !== 'play') return; mode = 'pause'; open('pause'); }
const PERKS = [['pow', 'Power', '+14% damage'], ['vit', 'Health', '+30 max health'], ['spd', 'Speed', 'Move and attack faster'], ['luck', 'Luck', '+20% gold']];
function offer() { if (!ups || mode !== 'play' || P.hp <= 0) return; mode = 'level'; $('#lvto').textContent = S.lvl - ups + 1; const ps = PERKS.slice().sort(() => Math.random() - .5).slice(0, 3); $('#perks').innerHTML = ps.map((p, i) => `<button data-p="${p[0]}" ${i ? '' : 'data-first'}><kbd>${i + 1}</kbd><b>${p[1]}</b><span>${p[2]}</span><small>Rank ${S[p[0]]}</small></button>`).join(''); open('level'); }
$('#perks').onclick = e => { const b = e.target.closest('button'); if (!b || mode !== 'level') return; S[b.dataset.p]++; ups--; if (b.dataset.p === 'vit') P.hp += 30; A.buy(); save(); close(); P.inv = Math.max(P.inv, .8); if (ups) setTimeout(offer, 250); };
function shop() { if (mode !== 'play' && mode !== 'pause') return; if (boss.on) { A.no(); say('The shop is closed during the boss fight'); return; } mode = 'shop'; drawShop(); open('shop'); A.tap(); }
const pips = v => `<i style="--v:${clamp(v, .06, 1)}"></i>`;
const stats = w => `<dl><dt>Damage</dt><dd>${pips(w.dmg / 66)}</dd><dt>Speed</dt><dd>${pips(.2 / w.rate)}</dd><dt>Reach</dt><dd>${pips(Math.min(w.reach, 7) / 7)}</dd></dl>`;
function drawShop() {
  $('#sgold').textContent = S.gold.toLocaleString();
  const top = $('#shop .scroll').scrollTop; $('#sweps').innerHTML = WEAPONS.map(w => { const own = S.owned.includes(w.id), eq = S.weapon === w.id, lk = S.lvl < w.lvl && !own, no = !own && !lk && S.gold < w.cost; return `<li class="${eq ? 'eq' : ''}"><img src="${shots[w.id]}" alt="" width="300" height="300"><h4>${w.name}</h4><p>${w.note}</p>${stats(w)}<button data-w="${w.id}" ${eq || lk || no ? 'disabled' : ''} class="${own ? 'alt' : ''}">${eq ? 'Equipped' : own ? 'Equip' : lk ? 'Unlocks at level ' + w.lvl : no ? w.cost + ' gold' : 'Buy for ' + w.cost}</button></li>`; }).join('');
  const nx = ARMOR[S.armor + 1]; $('#sarm').innerHTML = `<h4>${nx ? nx.name : ARMOR[S.armor].name}</h4><p>${nx ? `Take ${nx.cut * 100 | 0}% less damage` : 'Best armor in the shop'}</p><button data-a ${!nx || S.gold < nx.cost ? 'disabled' : ''}>${nx ? (S.gold < nx.cost ? nx.cost + ' gold' : 'Buy for ' + nx.cost) : 'Equipped'}</button>`;
  $('#spot').innerHTML = `<h4>Potion</h4><p>Heals half your health. You have ${S.potions}</p><button data-h ${S.gold < 30 || S.potions >= 9 ? 'disabled' : ''}>${S.potions >= 9 ? 'Bag is full' : S.gold < 30 ? '30 gold' : 'Buy for 30'}</button>`; $('#shop .scroll').scrollTop = top;
}
$('#shop').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset; if (d.w) { const w = WEAPONS.find(q => q.id === d.w); if (!S.owned.includes(w.id)) { S.gold -= w.cost; S.owned.push(w.id); } S.weapon = w.id; setWeapon(w.id); A.buy(); } else if ('a' in d) { S.gold -= ARMOR[++S.armor].cost; A.buy(); } else if ('h' in d) { S.gold -= 30; S.potions++; A.buy(); } else return; save(); drawShop(); });

function spawnCamp() { Object.assign(P, { x: 0, z: 84, yaw: Math.PI, hp: maxHp(), inv: 1, assist: 0, atk: 0, roll: 0, spin: 0, vx: 0, vz: 0, burst: 0, hurtT: 9 }); P.y = height(0, 84); camYaw = Math.PI; camPitch = -.02; lookIdle = 9; resetBoss(); snap = true; }
let snap = true;
const wipe = f => { const w = $('#wipe'); w.classList.add('on'); setTimeout(() => { f(); requestAnimationFrame(() => setTimeout(() => w.classList.remove('on'), 60)); }, CALM ? 0 : 340); };
export function play() { if (mode !== 'title') return; A.start(PK, pack.raw('roar.mp3')); A.tap(); lock(); wipe(() => { scrollTo(0, 0); document.body.classList.add('playing'); mobs.forEach(m => m.add || place(m)); spawnCamp(); mode = 'play'; size(); if (!S.seen) { S.seen = 1; $('#tip').classList.add('on'); setTimeout(() => $('#tip').classList.remove('on'), 9000); } if (ups) offer(); }); }
function quit() { save(); unlock(); wipe(() => { $$('.panel').forEach(p => p.classList.remove('on')); document.body.classList.remove('playing'); mode = 'title'; title(); size(); fx.hideNums(); }); }
function title() { mobs.forEach(m => { m.dead = true; m.root.visible = false; }); resetBoss(); Object.assign(P, { x: 17, z: 44, yaw: Math.PI, vx: 0, vz: 0, atk: 0, roll: 0, spin: 0, inv: 0, hurtT: 9 }); P.y = height(P.x, P.z); guide.visible = false; boss.x = 17; boss.z = 13; boss.yaw = -1.0; snap = true; }
let titleLook = 0, mx = 0, my = 0;

$$('[data-play]').forEach(b => b.onclick = play);
$('#presume').onclick = $('#sclose').onclick = () => { A.tap(); close(); }; $('#pquit').onclick = $('#wquit').onclick = quit; $('#pshop').onclick = shop; $('#bshop').onclick = shop; $('#bpause').onclick = pause;
$('#preset').onclick = e => { const b = e.currentTarget; if (b.dataset.sure) { S = fresh(); S.seen = 1; ups = 0; setWeapon('sword'); save(); delete b.dataset.sure; b.textContent = 'Start over'; mobs.forEach(m => m.add || place(m)); spawnCamp(); close(); } else { b.dataset.sure = 1; b.textContent = 'Tap again to erase your progress'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Start over'; }, 3500); } };
$('#dretry').onclick = $('#wagain').onclick = () => wipe(() => { spawnCamp(); close(); });
$$('[data-sound]').forEach(b => b.onclick = () => { A.start(PK, pack.raw('roar.mp3')); const on = A.toggle(); $$('[data-sound]').forEach(q => { q.classList.toggle('off', !on); q.setAttribute('aria-pressed', on); q.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on'); }); });

// ---------- input ----------
addEventListener('keydown', e => {
  if (mode === 'title') return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && mode === 'play') e.preventDefault(); if (e.repeat) return;
  if (mode === 'level' && /^(Digit|Numpad)[123]$/.test(e.code)) { $$('#perks button')[+e.code.slice(-1) - 1]?.click(); return; }
  if (mode === 'shop' && (e.code === 'Escape' || e.code === 'KeyB')) { close(); return; } if (mode === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { close(); return; } if (mode !== 'play') return;
  keys[e.code] = true; if (e.code === 'Space' || e.code === 'ShiftLeft') dodge(); if (e.code === 'KeyE') burst(); if (e.code === 'KeyQ') potion(); if (e.code === 'KeyB') shop(); if (e.code === 'Escape' || e.code === 'KeyP') pause();
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { Object.keys(keys).forEach(k => keys[k] = false); holdAtk = false; });
document.addEventListener('visibilitychange', () => { A.hush(document.hidden); if (document.hidden) { save(); pause(); } });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) { if (!skipPause) pause(); skipPause = false; } });
const turn = (dx, dy, s) => { camYaw -= dx * s; camPitch = clamp(camPitch + dy * s * .85, -1.25, 1.2); lookIdle = 0; swayX = clamp(swayX + dx * s * .12, -.09, .09); swayY = clamp(swayY + dy * s * .1, -.07, .07); };
addEventListener('mousemove', e => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; if (mode === 'play' && !TOUCH) { if (document.pointerLockElement) { if (Math.abs(e.movementX) < 300) turn(e.movementX, e.movementY, .0024); } else turn(e.movementX, e.movementY, .0035); } });
canvas.addEventListener('mousedown', e => { if (mode !== 'play' || TOUCH) return; if (!document.pointerLockElement) lock(); if (e.button === 0) holdAtk = true; if (e.button === 2) dodge(); }); addEventListener('mouseup', () => holdAtk = false); canvas.addEventListener('contextmenu', e => e.preventDefault());
{ // touch: left side moves, right side looks
  let sid = null, lid = null, sx = 0, sy = 0, lx = 0, ly = 0; const pad = $('#pad'), knob = $('#knob'), z = $('#touch');
  z.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || mode !== 'play') return; if (e.clientX < innerWidth * .45 && sid == null) { sid = e.pointerId; sx = e.clientX; sy = e.clientY; pad.style.left = sx + 'px'; pad.style.top = sy + 'px'; pad.classList.add('on'); } else if (lid == null) { lid = e.pointerId; lx = e.clientX; ly = e.clientY; } try { z.setPointerCapture(e.pointerId); } catch { } });
  z.addEventListener('pointermove', e => { if (e.pointerId === sid) { let x = e.clientX - sx, y = e.clientY - sy; const L = Math.hypot(x, y), R = 52; if (L > R) { x *= R / L; y *= R / L; } knob.style.transform = `translate(${x}px,${y}px)`; stick.x = x / R; stick.y = y / R; } else if (e.pointerId === lid) { turn(e.clientX - lx, e.clientY - ly, .0065); lx = e.clientX; ly = e.clientY; } });
  const up = e => { if (e.pointerId === sid) { sid = null; stick.x = stick.y = 0; knob.style.transform = ''; pad.classList.remove('on'); } if (e.pointerId === lid) lid = null; }; z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up);
  const press = (s, f, u) => { const b = $(s); b.addEventListener('pointerdown', e => { e.preventDefault(); f(); }); if (u) ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => b.addEventListener(n, u)); b.addEventListener('contextmenu', e => e.preventDefault()); };
  press('#batk', () => holdAtk = true, () => holdAtk = false); press('#broll', dodge); press('#bburst', burst); press('#bpot', potion);
}

// ---------- camera and drawing ----------
let pr = Math.min(devicePixelRatio || 1, TOUCH ? 1.5 : 1.75), low = 0; const heroEl = $('#hero');
function size() { const p = document.body.classList.contains('playing'), w = p ? innerWidth : heroEl.clientWidth, h = p ? innerHeight : heroEl.clientHeight; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = vcam.aspect = w / h; const port = w < h; camera.fov = p ? (port ? 82 : 72) : port ? 74 : 56; vcam.fov = port ? 62 : 52; camera.clearViewOffset(); camera.updateProjectionMatrix(); vcam.updateProjectionMatrix(); }
addEventListener('resize', size);
function cam(dt, t) {
  swayX *= Math.exp(-7 * dt); swayY *= Math.exp(-7 * dt); W.sun.visible = true;
  if (mode === 'title') { const port = camera.aspect < 1, X = port ? 12 : 13, Z = port ? 47 : 40; camTo.set(X + mx * .5, height(X, Z) + 2.1 + Math.sin(t * .8) * .03, Z); if (snap) camPos.copy(camTo); camPos.lerp(camTo, damp(3, dt)); snap = false; camera.position.copy(camPos); look.set((port ? 15 : 11) + mx * 1.4, 8.6 + (port ? 1.2 : 0) - my * .6, 0); camera.lookAt(look); return; }
  const v = Math.min(1, Math.hypot(P.vx, P.vz) / 6.5), dead = mode === 'dead'; bobT = lerp(bobT, P.roll > 0 ? -.75 * Math.sin((1 - P.roll / .42) * 3.14) : dead ? -1.25 : 0, damp(dead ? 4 : 20, dt)); roll = lerp(roll, dead ? .9 : P.roll > 0 ? P.rside * -.16 : -moveDir().ix * .012, damp(dead ? 4 : 12, dt));
  camTo.set(P.x, P.y + 1.72 + bobT - Math.abs(Math.sin(P.walk)) * .055 * v, P.z); if (snap) camPos.copy(camTo); camPos.x = camTo.x; camPos.z = camTo.z; camPos.y += (camTo.y - camPos.y) * damp(22, dt); snap = false; camera.position.copy(camPos); let sx = 0, sy = 0; if (shake > 0) { const s = shake * shake * .05; sx = rand(-s, s); sy = rand(-s, s); shake = Math.max(0, shake - dt * 2.4); }
  const atkK = P.atk > 0 ? Math.sin(clamp(P.atkT / P.atkD, 0, 1) * 3.14) : 0; camera.rotation.set(-camPitch + sy - atkK * .012, camYaw + Math.PI + sx + (P.combo === 1 ? -1 : 1) * atkK * .012, roll + sx * .6);
}
function step(dt) {
  time += dt; if (mode === 'play' || mode === 'dead' || mode === 'win') { let d = dt; if (stop > 0) { stop -= dt; d = dt * .06; } if (mode === 'dead') d *= .5; if (mode === 'play') updatePlayer(d); updateMobs(d, time); updateBoss(d, time); fx.update(d, P, height); hud(dt); } else if (mode === 'title') { updateBoss(dt, time); fx.update(dt, P, height); }
  if (mode !== 'pause' && mode !== 'shop' && mode !== 'level' && mode !== 'title') poseHands(dt, time);
}
const Q = new T.Quaternion(); let prev = 0, vis = true, slow = 0, fr = 0, emb = 0; new IntersectionObserver(e => vis = e[0].isIntersecting).observe(heroEl);
function frame(now) {
  if (DEBUG && window.HOLD) return; requestAnimationFrame(frame); const raw = (now - prev) / 1000; prev = now; if (mode === 'title' && !vis || document.hidden) return; const dt = Math.min(raw, .05);
  step(dt); cam(dt, time);
  if (mode === 'title') { emb += dt; if (emb > .12) { emb = 0; mouth(V); fx.burst(boss.x + rand(-3, 6), rand(6, 13), boss.z + rand(-3, 3), 1, '#ff8a4c', .5, .07, 1.6, 2, -.4); } }
  W.sun.target.position.set(P.x, P.y, P.z); if (boss.on || mode === 'title') W.sun.target.position.lerp(V.set(boss.x, 0, boss.z), mode === 'title' ? .7 : .5); W.sun.position.copy(W.sun.target.position).add(V.set(.52, .75, .6).normalize().multiplyScalar(70)); W.update(time, P.x, P.z, camera.position.x, camera.position.y, camera.position.z); fx.volcano(time, W.crater); renderer.clear(); renderer.render(scene, camera);
  if (mode !== 'title' && mode !== 'win' && mode !== 'dead') { vsun.position.set(.52, .75, .6).applyQuaternion(Q.copy(camera.quaternion).invert()).multiplyScalar(5); renderer.clearDepth(); renderer.render(vscene, vcam); }
  // drop detail automatically if a device is struggling
  if (raw < .2) { slow += raw; if (++fr >= 50) { const a = slow / fr; slow = fr = 0; if (a > .021 && low < 5) { low++; if (low === 3) W.sun.castShadow = false; if (low === 1 || low === 3) W.grass.geometry.instanceCount = W.grassN * (low === 1 ? .6 : .35) | 0; pr = Math.max(.6, pr * .84); size(); } } }
}
// weapon pictures on the site
$$('[data-wimg]').forEach(i => { i.src = shots[i.dataset.wimg]; });
title(); { // boss portrait for the page
  renderer.setPixelRatio(1); renderer.setSize(900, 840, false); renderer.setClearColor(0, 1); const c = new T.PerspectiveCamera(46, 900 / 840, .1, 1500); boss.x = 0; boss.z = 24; boss.yaw = 1.0; pose.jaw = .55; pose.lean = -.05; updateBoss(.001, 1); pose.jaw = .55; poseBoss(boss, .001, 1, 0); const y = height(14, 52); c.position.set(14, y + 1.5, 52); c.lookAt(1.2, 8.6, 25); W.sun.target.position.set(2, 0, 26); W.sun.position.set(2, 0, 26).add(V.set(.52, .75, .6).normalize().multiplyScalar(70)); W.update(2, 9, 43, c.position.x, c.position.y, c.position.z); fx.volcano(20, W.crater); renderer.clear(); renderer.render(scene, c); const im = $('#gorrimg'); if (im) im.src = canvas.toDataURL('image/jpeg', .86); if (DEBUG) window.gorrShot = im?.src;
} title(); size(); try { renderer.compile(scene, camera); renderer.compile(vscene, vcam); } catch { } document.body.classList.add('ready'); if (DEBUG && location.search.includes('hold')) window.HOLD = 1; requestAnimationFrame(frame);
setInterval(() => mode === 'play' && save(), 10000);
if (S.lvl > 1) $$('[data-play] span').forEach(b => b.textContent = 'Continue at level ' + S.lvl);
if (DEBUG) window.G = { draw(n = 1) { for (let i = 0; i < n; i++) { step(1 / 60); cam(1 / 60, time); } window.HOLD = 0; const r = requestAnimationFrame; window.requestAnimationFrame = () => 0; frame(prev + 16); window.requestAnimationFrame = r; window.HOLD = 1; }, resetBoss, P, boss, bm, pose, mobs, hands, vscene, vcam, K, keys, step, cam, camera, renderer, scene, W, fx, get S() { return S; }, get mode() { return mode; }, set mode(v) { mode = v; }, attack, dodge, burst, potion, shop, close, play, gainXp, hitBoss, moveDir, setYaw: v => camYaw = v, setPitch: v => camPitch = v, setWeapon: v => { S.weapon = v; setWeapon(v); }, targetFor };
