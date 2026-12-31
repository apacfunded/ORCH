import * as T from 'three';
import { buildWorld, height, ARENA, CAMP, LAND, FOG } from './world.js';
import { makeHero, makeMob, makeBoss, makeWeapon, WEAPONS, ARMOR } from './actors.js';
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
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(58, 1, .1, 900);

// weapon pictures for the shop and site, drawn once by the game engine itself
const shots = {};
{
  const s = new T.Scene(), c = new T.PerspectiveCamera(30, 1, .1, 50); c.position.set(0, 0, 6.2);
  s.add(new T.HemisphereLight(0xffffff, 0x557070, 2.4)); const l = new T.DirectionalLight(0xffe8c8, 2.6); l.position.set(3, 4, 5); s.add(l);
  renderer.setPixelRatio(1); renderer.setSize(300, 300, false); renderer.setClearColor('#17333a', 1);
  const m = new T.MeshToonMaterial({ vertexColors: true });
  for (const w of WEAPONS) { const g = makeWeapon(w.id, m); g.rotation.set(-Math.PI / 2, 0, 0); const o = new T.Group(); o.add(g); const b = new T.Box3().setFromObject(o), ce = b.getCenter(new T.Vector3()), z = b.getSize(new T.Vector3()); g.position.sub(ce); const h = new T.Group(); h.add(o); h.rotation.set(.25, -.55, -.7); h.scale.setScalar(3.1 / Math.max(z.x, z.y, z.z)); s.add(h); renderer.render(s, c); shots[w.id] = canvas.toDataURL('image/webp', .9); s.remove(h); }
}

const W = buildWorld(scene), hero = makeHero(), bm = makeBoss(), fx = makeFx(scene, camera, $('#nums'));
scene.add(hero.root, bm.root); hero.root.scale.setScalar(1.05);
const guide = new T.Mesh(new T.ConeGeometry(.28, .8, 4).rotateX(1.57), new T.MeshBasicMaterial({ color: '#ffc440' })); scene.add(guide);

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
const P = { x: 0, y: 0, z: 0, yaw: Math.PI, hp: 100, inv: 0, atk: 0, atkT: 9, atkD: .4, combo: 0, comboT: 0, swing: 0, roll: 0, rollCd: 0, rx: 0, rz: 0, vx: 0, vz: 0, burst: 0, spin: 0, walk: 0, hurtT: 9, coin: 0, coinT: 0 };
let camYaw = Math.PI, camPitch = .3, camD = 7, lookIdle = 9;
const camPos = new T.Vector3(), camTo = new T.Vector3(), look = new T.Vector3();
const keys = {}, stick = { x: 0, y: 0 }; let holdAtk = false;

hero.setWeapon(S.weapon);

// ---------- mobs ----------
const KIND = {
  skitter: { name: 'Skitter', hp: 30, dmg: 8, spd: 4.2, xp: 9, gold: 9, r: .8, range: 1.7, cd: 1.2, wind: .5, col: ['#e8694a', '#f0d6a8'] },
  spitter: { name: 'Spitter', hp: 48, dmg: 11, spd: 2.8, xp: 15, gold: 15, r: .7, range: 13, cd: 2.2, wind: .6, col: ['#3f8f7d', '#d6e8a0'] },
  brute: { name: 'Brute', hp: 170, dmg: 21, spd: 3.1, xp: 40, gold: 42, r: 1.4, range: 3, cd: 1.7, wind: .75, col: ['#6a6f8c', '#8b90ab'] },
};
const mobs = [];
const addMob = (kind, zone) => { const m = { kind, zone, ...makeMob(kind), k: KIND[kind], dead: true, re: 0, bar: null }; scene.add(m.root); mobs.push(m); m.root.visible = false; return m; };
const MEADOW = [18, 72], RUINS = [-20, 26];
for (let i = 0; i < 8; i++) addMob('skitter', MEADOW);
for (let i = 0; i < 4; i++) addMob('spitter', i < 2 ? [10, 45] : RUINS);
for (let i = 0; i < 4; i++) addMob('brute', RUINS);
const adds = [0, 1, 2, 3].map(() => { const m = addMob('skitter', null); m.add = true; return m; });
function place(m, x, z) {
  let n = 0; do { m.x = x ?? rand(-26, 26); m.z = z ?? rand(...m.zone); } while (x == null && ++n < 40 && (Math.hypot(m.x - P.x, m.z - P.z) < 13 || W.colliders.some(c => Math.hypot(c.x - m.x, c.z - m.z) < c.r + 1.5)));
  m.hx = m.x; m.hz = m.z; m.max = m.hp = m.k.hp * (1 + .5 * (S.tier - 1)); m.dead = false; m.yaw = rand(0, 6); m.cd = rand(.3, 1); m.w = 0; m.st = 'idle'; m.t = rand(0, 9); m.kx = m.kz = 0; m.fl = 0; m.born = 0; m.agg = false; m.root.visible = true; m.root.scale.setScalar(.01);
}
const hostile = () => mobs.filter(m => !m.dead);

// ---------- boss ----------
const boss = { x: 0, z: -70, yaw: 0, hp: 1, max: 1, st: 'sleep', t: 0, n: 0, phase: 1, dead: false, on: false, fl: 0, act: '', aim: 0 };
const bossMax = () => Math.round(9500 * (1 + .65 * (S.tier - 1)));
const BR = 6;
function resetBoss() { Object.assign(boss, { x: 0, z: -72, yaw: 0, max: bossMax(), hp: bossMax(), st: 'sleep', t: 0, n: 0, phase: 1, dead: false, on: false, act: '' }); bm.root.visible = true; fx.clearWarn(); fx.clearShots(); fx.beam.visible = false; adds.forEach(a => { a.dead = true; a.root.visible = false; }); $('#boss').classList.remove('on'); A.hot(0); }

// ---------- helpers ----------
const say = (t, cls = '') => { const e = $('#call'); e.textContent = t; e.className = 'on ' + cls; clearTimeout(say.t); say.t = setTimeout(() => e.className = '', 1500); };
const kick = v => { if (!CALM) shake = Math.max(shake, v); };
function hurt(d) {
  if (P.inv > 0 || mode !== 'play' || P.hp <= 0) { if (P.roll > 0) fx.num(P.x, P.y + 2.4, P.z, 'Dodged', 'dodge'); return P.roll > 0; }
  d = Math.round(d * (1 - ARMOR[S.armor].cut) * (1 + .22 * (S.tier - 1))); P.hp -= d; P.inv = .55; P.hurtT = 0; kick(.35); A.hurt(); fx.num(P.x, P.y + 2.4, P.z, '-' + d, 'hurt'); fx.burst(P.x, P.y + 1.2, P.z, 8, '#ff4b26', 5, .1);
  $('#vig').classList.remove('on'); void $('#vig').offsetWidth; $('#vig').classList.add('on'); navigator.vibrate?.(40);
  if (P.hp <= 0) { P.hp = 0; die(); } return true;
}
function die() { mode = 'dead'; fx.clearWarn(); A.boom(.6); const pay = boss.on ? Math.round((1 - boss.hp / boss.max) * 200) : 0; S.gold += pay; save(); setTimeout(() => { if (mode !== 'dead') return; $('#deadnote').textContent = boss.on ? `Gorr had ${Math.ceil(boss.hp / boss.max * 100)}% health left. You earned ${pay} gold for the damage and keep all your gear.` : 'You keep your level, gold and gear.'; open('dead'); }, 900); }
function gainXp(n) { S.xp += n; let up = 0; while (S.xp >= need()) { S.xp -= need(); S.lvl++; up++; } if (up) { P.hp = maxHp(); A.level(); fx.wave(P.x, P.y, P.z, 7, 13, 2.4, '#ffc440'); fx.burst(P.x, P.y + 1, P.z, 34, ['#ffc440', '#fff3d0', '#7be0c3'], 7, .15, 9, .9); ups += up; setTimeout(offer, 500); } save(); }
let ups = 0;
fx.onCoin = v => { S.gold += v; P.coinT > .8 && (P.coin = 0); P.coinT = 0; A.coin(P.coin++); const g = $('#gold'); g.classList.remove('bump'); void g.offsetWidth; g.classList.add('bump'); };

function hitMob(m, d, crit, kx, kz) {
  m.hp -= d; m.fl = 1; m.agg = true; m.kx += kx; m.kz += kz; fx.num(m.x, height(m.x, m.z) + 2.2 + m.k.r * .6, m.z, d, crit ? 'crit' : '');
  fx.burst(m.x, height(m.x, m.z) + 1, m.z, crit ? 12 : 6, m.k.col, 6, .13); if (m.st === 'wind' && m.kind !== 'brute') { m.st = 'idle'; m.cd = .5; }
  if (m.hp <= 0) { m.dead = true; m.root.visible = false; m.re = 7; S.slain++; A.pop(); kick(.12); fx.burst(m.x, height(m.x, m.z) + .9, m.z, 20, [...m.k.col, '#fff3d0'], 8, .22, 7, .7); if (!m.add) { const g = Math.round(m.k.gold * (1 + .2 * S.luck) * (1 + .4 * (S.tier - 1))), n = clamp(Math.round(g / 3), 3, 12); let left = g; for (let i = 0; i < n; i++) { const v = i === n - 1 ? left : Math.floor(g / n); left -= v; fx.coins(m.x, height(m.x, m.z) + 1, m.z, 1, v); } gainXp(m.k.xp); } }
}
function hitBoss(d, crit, x, y, z) {
  if (!boss.on || boss.dead || boss.st === 'intro') return;
  const down = boss.st === 'down'; if (down) d *= 2; d = Math.round(d); boss.hp -= d; boss.fl = 1; fx.num(x, y + 1, z, d, down || crit ? 'crit' : ''); fx.burst(x, y, z, down ? 14 : 7, down ? ['#ffb347', '#ff6a2a', '#fff3d0'] : ['#5f6875', '#ff8a4c'], 7, .17, 5);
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
  if (t) P.yaw = Math.atan2(t.x - P.x, t.z - P.z); else if (Math.hypot(P.vx, P.vz) < 1) P.yaw = camYaw; P.tgt = t;
  if (w.arc) { const k = t && t !== boss ? 5 : 3.2; P.lx = Math.sin(P.yaw) * k; P.lz = Math.cos(P.yaw) * k; A.swing(w.rate > .7 ? .5 : w.rate < .3 ? 1.5 : 1); } else P.lx = P.lz = 0;
}
function strike() {
  P.struck = true; const w = wep(), big = P.combo === 2, base = w.dmg * dmgMul() * (big ? 1.5 : 1); let n = 0;
  if (!w.arc) {
    A.shoot(); const sx = Math.sin(P.yaw), cz = Math.cos(P.yaw), x = P.x + sx * 1.2, z = P.z + cz * 1.2, y = P.y + 1.35; let vy = 0; if (P.tgt === boss) vy = 8; fx.burst(x, y, z, 5, ['#ffd86a', '#ff5a36'], 4, .12);
    fx.shot({ x, y, z, vx: sx * 34, vz: cz * 34, vy, color: '#ff7a3a', r: big ? .42 : .28, life: .85, step: s => { for (const m of mobs) if (!m.dead && Math.hypot(m.x - s.x, m.z - s.z) < m.k.r + .7) { const c = Math.random() < .15; hitMob(m, Math.round(base * rand(.9, 1.1) * (c ? 1.8 : 1)), c || big, sx * 5, cz * 5); P.burst = Math.min(100, P.burst + 5); A.hit(big); return true; } if (boss.on && !boss.dead && Math.hypot(boss.x - s.x, boss.z - s.z) < BR - 1) { hitBoss(base * rand(.9, 1.1), big, s.x, s.y, s.z); A.hit(big); return true; } } }); return;
  }
  fx.slash(P.x + Math.sin(P.yaw) * .5, P.y + 1.15, P.z + Math.cos(P.yaw) * .5, P.yaw, w.reach * (big ? 1.15 : 1), w.color, w.id === 'hammer' ? 0 : P.combo);
  for (const m of mobs) if (!m.dead) { const dx = m.x - P.x, dz = m.z - P.z, d = Math.hypot(dx, dz); if (d - m.k.r < w.reach && (Math.abs(ang(Math.atan2(dx, dz) - P.yaw)) < w.arc || d < 1.6)) { const c = Math.random() < .15, f = (big ? 11 : 6) / (m.kind === 'brute' ? 3 : 1); hitMob(m, Math.round(base * rand(.9, 1.1) * (c ? 1.8 : 1)), c || big, dx / d * f, dz / d * f); n++; P.burst = Math.min(100, P.burst + 5); } }
  if (boss.on && !boss.dead) { const dx = boss.x - P.x, dz = boss.z - P.z, d = Math.hypot(dx, dz); if (d - BR < w.reach && Math.abs(ang(Math.atan2(dx, dz) - P.yaw)) < 1.3) { hitBoss(base * rand(.9, 1.1), big, P.x + dx / d * (d - BR + 1.6), P.y + rand(1.5, 3), P.z + dz / d * (d - BR + 1.6)); n++; } }
  if (n) { stop = big ? .075 : .035; kick(big ? .28 : .1); A.hit(big || w.id === 'hammer'); if (w.id === 'hammer') fx.wave(P.x + Math.sin(P.yaw) * 2, P.y, P.z + Math.cos(P.yaw) * 2, 4, 14, .8, '#ff8a4c'); }
}
function dodge() { if (P.rollCd > 0 || mode !== 'play' || P.roll > 0) return; const m = moveDir(); let x = m.x, z = m.z; if (!x && !z) { x = Math.sin(P.yaw); z = Math.cos(P.yaw); } const l = Math.hypot(x, z); P.rx = x / l; P.rz = z / l; P.yaw = Math.atan2(P.rx, P.rz); P.roll = .42; P.rollCd = .72; P.inv = Math.max(P.inv, .46); P.atk = 0; A.roll(); fx.burst(P.x, P.y + .2, P.z, 7, '#d9c9a6', 3, .16, 1.5); }
function burst() { if (P.burst < 100 || mode !== 'play' || P.spin > 0) { if (mode === 'play') A.no(); return; } P.burst = 0; P.spin = .9; P.spinN = 0; P.inv = 1.1; A.boom(.7); say('Raid Burst'); }
function potion() { if (mode !== 'play') return; if (!S.potions) { A.no(); say('No potions left. Buy more in the shop'); return; } if (P.hp >= maxHp()) { say('Health is already full'); return; } S.potions--; const h = Math.round(maxHp() * .5); P.hp = Math.min(maxHp(), P.hp + h); A.heal(); fx.num(P.x, P.y + 2.5, P.z, '+' + h, 'heal'); fx.burst(P.x, P.y + .6, P.z, 16, ['#7be0c3', '#e9f2ec'], 2.4, .13, 6, .8, 2); save(); }
function moveDir() {
  let ix = stick.x + (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), iy = -stick.y + (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; } const s = Math.sin(camYaw), c = Math.cos(camYaw); return { x: s * iy - c * ix, z: c * iy + s * ix, l: Math.min(1, l), ix };
}

// ---------- update ----------
function updatePlayer(dt) {
  P.inv -= dt; P.rollCd -= dt; P.comboT += dt; P.hurtT += dt; P.coinT += dt; const m = moveDir(); let sp = 8 * (1 + .05 * S.spd), vx = m.x * sp, vz = m.z * sp;
  if (holdAtk || keys.KeyJ) attack();
  if (P.atk > 0) { P.atk -= dt; P.atkT += dt; const k = P.atkT / P.atkD; if (!P.struck && k > .32) strike(); const f = wep().arc ? .35 : .6; vx *= f; vz *= f; if (k < .45) { vx += P.lx; vz += P.lz; } }
  if (P.roll > 0) { P.roll -= dt; const k = 17 * (.45 + P.roll / .42 * .7); vx = P.rx * k; vz = P.rz * k; }
  if (P.spin > 0) { P.spin -= dt; P.yaw += dt * 24; const n = Math.floor((.9 - P.spin) / .15); if (n > P.spinN) { P.spinN = n; const d = (wep().dmg / Math.max(.3, wep().rate) * .55) * dmgMul() * 1.5, c = ['#ffc440', '#ff4b26', '#fff3d0']; fx.slash(P.x, P.y + 1.1, P.z, P.yaw, 6.4, c[n % 3], n % 2); fx.wave(P.x, P.y, P.z, 7.5, 24, 1.3, '#ffc440'); A.swing(1.2); kick(.25); mobs.forEach(q => { if (!q.dead) { const dx = q.x - P.x, dz = q.z - P.z, L = Math.hypot(dx, dz) || 1; if (L < 7.2) { hitMob(q, Math.round(d), true, dx / L * 5, dz / L * 5); A.hit(true); } } }); if (boss.on && Math.hypot(boss.x - P.x, boss.z - P.z) < BR + 6.5) { hitBoss(d * 1.4, true, lerp(P.x, boss.x, .4), P.y + 2.5, lerp(P.z, boss.z, .4)); A.hit(true); } } }
  const a = damp(P.roll > 0 ? 40 : 14, dt); P.vx = lerp(P.vx, vx, a); P.vz = lerp(P.vz, vz, a); P.x += P.vx * dt; P.z += P.vz * dt;
  if (P.atk <= 0 && P.roll <= 0 && P.spin <= 0 && m.l > .1) P.yaw += ang(Math.atan2(m.x, m.z) - P.yaw) * damp(14, dt);
  for (const c of W.colliders) { const dx = P.x - c.x, dz = P.z - c.z, d = Math.hypot(dx, dz), r = c.r + .45; if (d < r && d > .001) { P.x = c.x + dx / d * r; P.z = c.z + dz / d * r; } }
  if (!boss.dead) { const dx = P.x - boss.x, dz = P.z - boss.z, d = Math.hypot(dx, dz) || 1; if (d < BR) { P.x = boss.x + dx / d * BR; P.z = boss.z + dz / d * BR; } }
  const r = Math.hypot(P.x, P.z); if (r > LAND) { P.x *= LAND / r; P.z *= LAND / r; }
  P.y = height(P.x, P.z); const v = Math.hypot(P.vx, P.vz), st = Math.floor(P.walk / Math.PI); P.walk += v * dt * 1.55; if (Math.floor(P.walk / Math.PI) !== st && v > 4) fx.burst(P.x, P.y + .1, P.z, 2, '#d9c9a6', 1.2, .09, 1, .4);
  // look around: turn gently with sideways movement, ease toward the boss when idle
  lookIdle += dt; if (lookIdle > (TOUCH ? .5 : 1.2)) { if (boss.on && !boss.dead) camYaw += ang(Math.atan2(boss.x - P.x, boss.z - P.z) - camYaw) * damp(2.4, dt); else camYaw -= m.ix * dt * 1.35 * m.l; }
}
function poseHero(dt, t) {
  const h = hero, v = Math.min(1, Math.hypot(P.vx, P.vz) / 7), s = Math.sin(P.walk) * v, c = Math.cos(P.walk) * v; h.root.position.set(P.x, P.y, P.z); h.root.rotation.y = P.yaw;
  h.hips.rotation.set(0, 0, 0); h.hips.position.y = .82 + Math.abs(c) * .1 * v + Math.sin(t * 2.2) * .015; h.legL.rotation.x = s * .95; h.legR.rotation.x = -s * .95; h.torso.rotation.set(v * .16, 0, 0); h.head.rotation.set(-v * .1, Math.sin(t * .7) * .08 * (1 - v), 0);
  h.armL.rotation.set(-s * .8, 0, .16); h.armR.rotation.set(s * .3 - .75, 0, -.2); h.hand.rotation.set(-.45, 0, 0);
  if (P.atk > 0) {
    const k = clamp(P.atkT / P.atkD, 0, 1), w = wep(), e = k < .28 ? -Math.sin(k / .28 * 1.57) * .7 : lerp(-.7, 1, 1 - Math.pow(1 - clamp((k - .28) / .32, 0, 1), 3)), ret = k > .72 ? 1 - (k - .72) / .28 : 1;
    if (!w.arc) { h.armR.rotation.set(-1.57 + (k > .3 ? .5 * ret * (1 - k) : 0), 0, 0); h.hand.rotation.set(1.57, 0, 0); h.torso.rotation.y = -.15; }
    else if (w.id === 'spear') { h.armR.rotation.set(-1.5, 0, 0); h.hand.position.z = 0; h.hand.rotation.set(1.57, 0, 0); h.torso.rotation.set(.2 * e, -.6 * e * ret, 0); h.hand.position.y = -.6 - e * .55 * ret; }
    else if (P.combo === 2 || w.id === 'hammer') { h.armR.rotation.set(-1.35 + -e * -1.0 * 1 - .75, 0, 0); h.armL.rotation.set(-1.35 + e - .75, 0, -.3); h.torso.rotation.x = .1 + e * .4 * ret; h.hand.rotation.set(.9, 0, 0); }
    else { const d = P.combo ? -1 : 1; h.torso.rotation.y = -d * e * 1.15 * ret; h.armR.rotation.set(-1.45, 0, d * e * .3); h.hand.rotation.set(1.5, 0, 0); h.armL.rotation.set(.5, 0, .5); }
  }
  if (wep().id !== 'spear' || P.atk <= 0) h.hand.position.set(0, -.6, 0);
  if (P.spin > 0) { h.armR.rotation.set(-1.57, 0, -.2); h.armL.rotation.set(0, 0, 1.4); h.hand.rotation.set(1.57, 0, 0); }
  if (P.roll > 0) { const k = 1 - P.roll / .42; h.hips.rotation.x = k * 6.283; h.hips.position.y = .62; h.legL.rotation.x = h.legR.rotation.x = -1.3; h.torso.rotation.x = .7; }
  if (mode === 'dead') { h.hips.rotation.x = -1.5; h.hips.position.y = .35; }
  h.tail.forEach((q, i) => { q.rotation.x = (i ? -.05 : -1.15 + v * .95) + Math.sin(t * (4 + v * 6) - i * .9) * (.1 + v * .16); q.rotation.y = Math.sin(t * 3 - i) * .13; });
  const f = P.hurtT < .16 ? .8 : 0; h.mat.emissive.setRGB(f, f * .3, f * .2); h.root.visible = !(P.inv > 0 && P.hurtT < .6 && P.hurtT > .16 && Math.floor(t * 22) % 2);
}
function updateMobs(dt, t) {
  for (const m of mobs) {
    if (m.dead) { if (!m.add) { m.re -= dt; if (m.re <= 0) place(m); } continue; }
    m.born = Math.min(1, m.born + dt * 2.6); const dx = P.x - m.x, dz = P.z - m.z, d = Math.hypot(dx, dz), k = m.k; m.t += dt; m.cd -= dt; m.fl = Math.max(0, m.fl - dt * 7);
    const active = mode === 'play' && Math.hypot(P.x, P.z - 90) > 14 || m.add; if (active && (d < 13 || m.agg && d < 30)) m.agg = true; else m.agg = false;
    let mx = 0, mz = 0, face = null;
    if (m.st === 'wind') { m.w += dt; face = Math.atan2(dx, dz); if (m.w > k.wind) { m.st = 'hit'; m.w = 0; if (m.kind === 'spitter') { const L = d || 1, tm = L / 13; fx.shot({ x: m.x + dx / L * .8, y: height(m.x, m.z) + 1.3, z: m.z + dz / L * .8, vx: dx / L * 13, vz: dz / L * 13, vy: (P.y - height(m.x, m.z)) / tm, color: '#c8e85a', r: .28, life: 1.6, step: s => Math.hypot(P.x - s.x, P.z - s.z) < .75 && Math.abs(P.y + 1 - s.y) < 1.6 && (hurt(k.dmg), true) }); A.pop(); } else { m.kx = dx / (d || 1) * 7; m.kz = dz / (d || 1) * 7; if (m.kind === 'brute') { fx.wave(m.x + dx / d * 1.6, height(m.x, m.z), m.z + dz / d * 1.6, 3.6, 12, .8, '#8b90ab'); A.boom(.3); } if (d < k.range + .9) hurt(k.dmg); } } }
    else if (m.st === 'hit') { m.w += dt; if (m.w > .3) { m.st = 'idle'; m.cd = k.cd * rand(.8, 1.25); } }
    else if (m.agg) { face = Math.atan2(dx, dz); const want = m.kind === 'spitter' ? 8 : k.range - .4; if (d > want) { mx = dx / d; mz = dz / d; } else if (m.kind === 'spitter' && d < 4.5) { mx = -dx / d; mz = -dz / d; } if (d < k.range && m.cd <= 0) { m.st = 'wind'; m.w = 0; } }
    else { const wx = m.hx + Math.sin(m.t * .35) * 4 - m.x, wz = m.hz + Math.cos(m.t * .27) * 4 - m.z, L = Math.hypot(wx, wz); if (L > 1) { mx = wx / L * .4; mz = wz / L * .4; face = Math.atan2(wx, wz); } }
    for (const o of mobs) if (o !== m && !o.dead) { const ox = m.x - o.x, oz = m.z - o.z, L = Math.hypot(ox, oz), r = m.k.r + o.k.r; if (L < r && L > .01) { m.x += ox / L * (r - L) * .3; m.z += oz / L * (r - L) * .3; } }
    m.x += (mx * k.spd + m.kx) * dt; m.z += (mz * k.spd + m.kz) * dt; const q = damp(7, dt); m.kx -= m.kx * q; m.kz -= m.kz * q; const mv = Math.hypot(mx, mz); for (const c of W.colliders) { const cx = m.x - c.x, cz = m.z - c.z, L = Math.hypot(cx, cz), r = c.r + k.r * .6; if (L < r && L > .001) { m.x = c.x + cx / L * r; m.z = c.z + cz / L * r; } }
    if (face != null) m.yaw += ang(face - m.yaw) * damp(9, dt);
    const w = m.st === 'wind' ? m.w / k.wind : 0, hop = m.kind === 'brute' ? Math.abs(Math.sin(m.t * 5)) * .1 : Math.abs(Math.sin(m.t * 9)) * .16; m.root.position.set(m.x, height(m.x, m.z), m.z); m.root.rotation.y = m.yaw; const pop = 1 + Math.sin(m.born * Math.PI) * .25; m.root.scale.setScalar(Math.max(.01, m.born * pop));
    m.body.position.y = hop * mv; m.body.rotation.z = Math.sin(m.t * 9) * .07 * mv; m.body.rotation.x = -w * .35 + (m.st === 'hit' ? .35 : 0); m.body.scale.set(1 + w * .14 + m.fl * .16, 1 - w * .12 - m.fl * .14, 1 + w * .14 + m.fl * .1);
    if (m.claws) { m.claws.position.y = w * (m.kind === 'brute' ? 1.1 : .5); m.claws.position.z = m.st === 'hit' ? .5 : -w * .2; }
    const e = m.fl > .3 ? .9 : w * .55 * (Math.sin(m.w * 38) > 0 ? 1 : .3); m.mat.emissive.setRGB(e, m.fl > .3 ? e : e * .35, m.fl > .3 ? e : e * .1);
  }
}

const pose = { ua: [0, 0], ux: 0, fa: [0, 0], az: [.25, .25], lean: 0, dip: 0, jaw: 0, hx: 0, hy: 0 };
function to(o, dt, s = 7) { for (const k in o) { if (Array.isArray(o[k])) o[k].forEach((v, i) => pose[k][i] = lerp(pose[k][i], v, damp(s, dt))); else pose[k] = lerp(pose[k], o[k], damp(s, dt)); } }
const REST = () => ({ ua: [-.15, -.15], fa: [-.45, -.45], az: [.2, .2], lean: .08, dip: 0, jaw: .08, hx: 0 });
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
  else if (b.st === 'wave') { if (b.t < b.T) to({ ua: [-2.8, -2.8], fa: [-.5, -.5], lean: -.35, dip: -1.2, jaw: .4 }, dt, 6); else { to({ ua: [-.7, -.7], fa: [0, 0], lean: .7, dip: 1.6 }, dt, 28); if (!b.hit) { b.hit = 1; A.boom(1); kick(.9); fx.burst(b.x, 1.6, b.z, 30, ['#5a4a48', '#ff8a4c', '#8e8478'], 15, .5, 9, .9); b.wn = 0; } if (b.wn < b.phase && b.t > b.T + b.wn * .62) { if (b.wn++) { A.boom(.5); kick(.4); } fx.wave(b.x, 1.2, b.z, 40, 17, 2.2, '#ff7a3a', () => hurt(24)); } if (b.t > b.T + .4 + b.phase * .6) next(b); } }
  else if (b.st === 'beam') {
    if (b.t < b.T) { to({ ua: [.5, .5], fa: [-.8, -.8], az: [.7, .7], lean: -.2, jaw: .35, hx: -.25, hy: 0 }, dt, 6); b.yaw += ang(b.aim - b.yaw) * damp(8, dt); if (Math.random() < .5) { bm.mouth.getWorldPosition(V); fx.burst(V.x + rand(-2, 2), V.y + rand(-1, 1), V.z + rand(-2, 2), 1, '#ffb347', .5, .25, 0, .3, 0); } }
    else { to({ lean: .3, jaw: .85, hx: .42 }, dt, 16); bm.mouth.getWorldPosition(V); const L = 34, ex = b.x + Math.sin(b.aim) * L, ez = b.z + Math.cos(b.aim) * L, k = b.t - b.T, B = fx.beam; if (!B.visible && k < .75) A.beam(); B.visible = k < .75; B.position.copy(V); B.lookAt(ex, 1.6, ez); B.scale.set(1.7 + Math.sin(t * 60) * .25, 1.7 + Math.cos(t * 53) * .25, V.distanceTo(V2.set(ex, 1.6, ez))); if (k < .75) { kick(.3); fx.burst(lerp(b.x, ex, rand(.3, 1)), 1.5, lerp(b.z, ez, rand(.3, 1)), 2, ['#ff6a2a', '#ffd45e'], 5, .32, 6, .6); const rx = P.x - b.x, rz = P.z - b.z, al = rx * Math.sin(b.aim) + rz * Math.cos(b.aim), ac = Math.abs(rx * Math.cos(b.aim) - rz * Math.sin(b.aim)); if (al > 0 && al < L && ac < 2.9 && !b.hit && hurt(30)) b.hit = 1; } if (k > 1.15) next(b); }
  }
  else if (b.st === 'meteor') { to({ ua: [-2.4, -2.4], az: [.6, .6], lean: -.4, hx: -.5, jaw: .6 }, dt, 5); if (b.t > b.T) next(b); }
  else if (b.st === 'down') { to({ ua: [.35, .35], fa: [-1.1, -1.1], az: [.5, .5], lean: .72, dip: 3.4, jaw: .35 + Math.sin(t * 6) * .1, hx: .35, hy: 0 }, dt, 8); if (Math.random() < .3) fx.burst(b.x + rand(-4, 4), 8, b.z + rand(-4, 4), 1, '#ffd45e', 1, .22, 3, .8, 2); if (b.t > 5.2) { b.st = 'idle'; b.t = 0; A.roar(); } }
  else if (b.st === 'dying') { to({ ua: [.6, .6], fa: [-.3, -.3], az: [1.2, 1.2], lean: 1.15, dip: 5.4, jaw: .9, hx: .4 }, dt, 2.2); if (Math.random() < .6) { const x = b.x + rand(-6, 6), z = b.z + rand(-6, 6); fx.burst(x, rand(2, 13), z, 9, ['#ff6a2a', '#ffd45e', '#fff3d0'], 8, .4, 6, .8); if (Math.random() < .18) { A.boom(.5); kick(.5); } } if (b.t > 2.6 && bm.root.visible) { bm.root.visible = false; A.boom(1); kick(1.4); stop = .12; for (let i = 0; i < 5; i++) fx.burst(b.x, 5, b.z, 40, ['#ff6a2a', '#ffd45e', '#5f6875', '#363b46'], 20, .75, 15, 1.5); fx.wave(b.x, 1.2, b.z, 40, 34, 5, '#ffc440'); fx.coins(b.x, 4, b.z, 45, 0); } if (b.t > 4.4 && mode === 'play') { b.st = 'gone'; winRaid(); } }
  // pose the model
  const m = bm, br = Math.sin(t * 1.3), wk = walk ? Math.sin(t * 5.2) : 0; m.root.position.set(b.x, 1.15 + Math.abs(wk) * .3, b.z); m.root.rotation.y = b.yaw; m.pel.position.y = 6 - pose.dip + br * .1; m.pel.rotation.z = wk * .05; m.torso.rotation.x = pose.lean; m.torso.scale.setScalar(1 + br * .012); m.torso.rotation.y = wk * .1;
  m.head.rotation.set(pose.hx - pose.lean * .6 + br * .03, pose.hy, 0); m.jaw.rotation.x = pose.jaw;
  [m.armL, m.armR].forEach((a, i) => { const s = i ? -1 : 1; a.u.rotation.set(pose.ua[i] - pose.lean * .5 + s * wk * .3 + br * .03, 0, s * pose.az[i]); a.f.rotation.x = pose.fa[i]; });
  const bend = clamp(pose.dip / 6, -.1, 1); m.legL.rotation.set(-bend * 1.1 + wk * .35, .25, .1); m.legR.rotation.set(-bend * 1.1 - wk * .35, -.25, -.1); m.legL.position.y = m.legR.position.y = pose.dip * .45; m.tails.forEach((q, i) => q.rotation.set(i ? .06 : -.1, Math.sin(t * 1.1 - i * .7) * .22, 0));
  if (walk && Math.floor(t * 5.2 / 3.1416) !== Math.floor((t - dt) * 5.2 / 3.1416)) { A.boom(.22); kick(.1); fx.burst(b.x, 1.4, b.z, 6, '#5a4a48', 6, .3, 3); }
  const e = b.fl > .35 ? .35 : 0; m.mat.emissive.setRGB(e, e * .8, e * .7); const g = b.st === 'down' ? 1.2 + Math.sin(t * 14) * .5 : .85 + br * .12 + (b.phase - 1) * .15; m.glow.color.setRGB(g, g, g);
}
const V = new T.Vector3(), V2 = new T.Vector3();
const next = b => { b.st = 'idle'; b.t = 0; fx.beam.visible = false; };
function slam(b, f) { b.T = .98 / f; const lead = .25, x = P.x + P.vx * lead, z = P.z + P.vz * lead, dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 1, r = clamp(d, 8, 19), X = b.x + dx / d * r, Z = b.z + dz / d * r; b.aim = Math.atan2(dx, dz); fx.warn(X, 1.2, Z, 6, b.T, () => { A.boom(.9); kick(.75); fx.wave(X, 1.2, Z, 8, 22, 2.4, '#ff8a4c'); fx.burst(X, 1.5, Z, 26, ['#5a4a48', '#8e8478', '#ff8a4c'], 11, .42, 9, .8); if (Math.hypot(P.x - X, P.z - Z) < 6.2) hurt(27); }); }
function startAct(b, toP, d, f) {
  b.hit = 0; b.aim = toP; if (b.act === 'slam') { b.side = Math.random() * 2 | 0; b.rep = b.phase - 1; slam(b, f); }
  if (b.act === 'wave') { b.T = 1.05 / f; say('Dodge through the wave', 'hot'); }
  if (b.act === 'beam') { b.T = 1.25 / f; fx.warnLane(b.x, 1.2, b.z, toP, 34, 2.7, b.T);  }
  if (b.act === 'meteor') { const n = 6 + b.phase * 2; b.T = 1.9; A.roar(); for (let i = 0; i < n; i++) { const c = i % 3 === 0, x = c ? P.x + rand(-2, 2) : P.x + rand(-15, 15), z = c ? P.z + rand(-2, 2) : P.z + rand(-15, 15), tm = 1.15 + i * .13; fx.warn(x, 1.2, z, 3.6, tm, () => { A.boom(.35); kick(.25); fx.wave(x, 1.2, z, 5, 18, 1.6, '#ff7a3a'); fx.burst(x, 1.5, z, 14, ['#ff6a2a', '#ffd45e', '#4a3d42'], 8, .3, 8); if (Math.hypot(P.x - x, P.z - z) < 3.8) hurt(20); }); const ox = (b.x - x) * .8, oz = (b.z - z) * .8; fx.shot({ x: x + ox, y: 31, z: z + oz, vx: -ox / tm, vz: -oz / tm, vy: -30 / tm, color: '#ff8a3c', r: .8, life: tm, step: () => false }); } }
}

// ---------- goals ----------
let near = null;
function goal() {
  const c = (() => { let b = null, d = 1e9; for (const m of mobs) if (!m.dead && !m.add) { const q = Math.hypot(m.x - P.x, m.z - P.z) + (S.lvl < 3 && m.kind === 'brute' ? 60 : 0); if (q < d) { d = q; b = m; } } return b; })();
  if (boss.on) return [boss.st === 'down' ? 'Hit Gorr now for double damage' : 'Dodge the red marks, then hit Gorr', null];
  const cheap = WEAPONS.filter(w => !S.owned.includes(w.id)).sort((a, b) => a.cost - b.cost)[0];
  if (S.slain < 5) return [`Beat skitters in the meadow  ${S.slain}/5`, c];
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
  const [txt, tg] = goal(); set('goal', txt, v => H.goal.textContent = v); guide.visible = !!tg && mode === 'play'; if (tg) { const a = Math.atan2(tg.x - P.x, tg.z - P.z), d = Math.hypot(tg.x - P.x, tg.z - P.z); guide.position.set(P.x + Math.sin(a) * 1.9, P.y + .35 + Math.sin(time * 5) * .06, P.z + Math.cos(a) * 1.9); guide.rotation.set(0, a, 0); guide.scale.setScalar(d < 4 ? .001 : 1); }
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
$('#shop').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset; if (d.w) { const w = WEAPONS.find(q => q.id === d.w); if (!S.owned.includes(w.id)) { S.gold -= w.cost; S.owned.push(w.id); } S.weapon = w.id; hero.setWeapon(w.id); A.buy(); } else if ('a' in d) { S.gold -= ARMOR[++S.armor].cost; A.buy(); } else if ('h' in d) { S.gold -= 30; S.potions++; A.buy(); } else return; save(); drawShop(); });

function spawnCamp() { Object.assign(P, { x: 0, z: 84, yaw: Math.PI, hp: maxHp(), inv: 1, atk: 0, roll: 0, spin: 0, vx: 0, vz: 0, burst: 0, hurtT: 9 }); P.y = height(0, 84); camYaw = Math.PI; camPitch = .3; lookIdle = 9; resetBoss(); snap = true; }
let snap = true;
const wipe = f => { const w = $('#wipe'); w.classList.add('on'); setTimeout(() => { f(); requestAnimationFrame(() => setTimeout(() => w.classList.remove('on'), 60)); }, CALM ? 0 : 340); };
export function play() { if (mode !== 'title') return; A.start(); A.tap(); lock(); wipe(() => { scrollTo(0, 0); document.body.classList.add('playing'); mobs.forEach(m => m.add || place(m)); spawnCamp(); mode = 'play'; size(); if (!S.seen) { S.seen = 1; $('#tip').classList.add('on'); setTimeout(() => $('#tip').classList.remove('on'), 9000); } if (ups) offer(); }); }
function quit() { save(); unlock(); wipe(() => { $$('.panel').forEach(p => p.classList.remove('on')); document.body.classList.remove('playing'); mode = 'title'; title(); size(); fx.hideNums(); }); }
function title() { mobs.forEach(m => { m.dead = true; m.root.visible = false; }); resetBoss(); Object.assign(P, { x: 3, z: -38, yaw: Math.PI, vx: 0, vz: 0, atk: 0, roll: 0, spin: 0, inv: 0, hurtT: 9 }); P.y = height(P.x, P.z); guide.visible = false; boss.z = -70; boss.yaw = 0; snap = true; }
let titleLook = 0, mx = 0, my = 0;

$$('[data-play]').forEach(b => b.onclick = play);
$('#presume').onclick = $('#sclose').onclick = () => { A.tap(); close(); }; $('#pquit').onclick = $('#wquit').onclick = quit; $('#pshop').onclick = shop; $('#bshop').onclick = shop; $('#bpause').onclick = pause;
$('#preset').onclick = e => { const b = e.currentTarget; if (b.dataset.sure) { S = fresh(); S.seen = 1; ups = 0; hero.setWeapon('sword'); save(); delete b.dataset.sure; b.textContent = 'Start over'; mobs.forEach(m => m.add || place(m)); spawnCamp(); close(); } else { b.dataset.sure = 1; b.textContent = 'Tap again to erase your progress'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Start over'; }, 3500); } };
$('#dretry').onclick = $('#wagain').onclick = () => wipe(() => { spawnCamp(); close(); });
$$('[data-sound]').forEach(b => b.onclick = () => { A.start(); const on = A.toggle(); $$('[data-sound]').forEach(q => { q.classList.toggle('off', !on); q.setAttribute('aria-pressed', on); q.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on'); }); });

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
const turn = (dx, dy, s) => { camYaw -= dx * s; camPitch = clamp(camPitch + dy * s * .7, -.05, 1.05); lookIdle = 0; };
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
function size() { const p = document.body.classList.contains('playing'), w = p ? innerWidth : heroEl.clientWidth, h = p ? innerHeight : heroEl.clientHeight; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 70 : 58; camera.clearViewOffset(); if (!p && w > 900) camera.setViewOffset(w, h, -w * .17, 0, w, h); camera.updateProjectionMatrix(); }
addEventListener('resize', size);
function cam(dt, t) {
  if (mode === 'title') { const port = camera.aspect < 1; titleLook = clamp(mx * .4, -.4, .4); camTo.set(port ? 1.5 + mx : 5.5 + mx * 1.6 + Math.sin(t * .2) * .6, 3 + my * -.5 + (port ? .6 : 0), port ? -27 : -30.5); look.set(port ? .5 : 1, port ? 7.6 : 7.2, -70); if (snap) camPos.copy(camTo); camPos.lerp(camTo, damp(3, dt)); snap = false; camera.position.copy(camPos); camera.lookAt(look); return; }
  const fight = boss.on && !boss.dead, port = camera.aspect < 1; camD = lerp(camD, (fight ? 10.5 : 7) * (port ? 1.12 : 1), damp(2.5, dt)); const cp = Math.cos(camPitch), fx_ = Math.sin(camYaw), fz = Math.cos(camYaw); let D = camD;
  for (let k = 1; k <= 8; k++) { const q = camD * k / 8, x = P.x - fx_ * q * cp, z = P.z - fz * q * cp, y = P.y + 1.5 + q * Math.sin(camPitch); if (W.colliders.some(c => c.h && y < c.h && Math.hypot(c.x - x, c.z - z) < c.r + .5)) { D = Math.max(2.2, camD * (k - 1) / 8); break; } }
  camTo.set(P.x - fx_ * D * cp, P.y + 1.5 + D * Math.sin(camPitch), P.z - fz * D * cp); camTo.y = Math.max(camTo.y, height(camTo.x, camTo.z) + .6); if (snap) camPos.copy(camTo); camPos.lerp(camTo, damp(18, dt)); snap = false; camera.position.copy(camPos);
  look.set(P.x + fx_ * 3, P.y + 1.7 + (fight ? 2.6 : 0), P.z + fz * 3); if (shake > 0) { const s = shake * shake * .55; camera.position.x += rand(-s, s); camera.position.y += rand(-s, s); look.x += rand(-s, s) * .6; look.y += rand(-s, s) * .6; shake = Math.max(0, shake - dt * 2.4); } camera.lookAt(look);
}
function step(dt) {
  time += dt; if (mode === 'play' || mode === 'dead' || mode === 'win') { let d = dt; if (stop > 0) { stop -= dt; d = dt * .06; } if (mode === 'dead') d *= .5; if (mode === 'play') updatePlayer(d); updateMobs(d, time); updateBoss(d, time); fx.update(d, P, height); hud(dt); } else if (mode === 'title') { updateBoss(dt, time); fx.update(dt, P, height); }
  if (mode !== 'pause' && mode !== 'shop' && mode !== 'level') poseHero(dt, time);
}
let prev = 0, vis = true, slow = 0, fr = 0, emb = 0; new IntersectionObserver(e => vis = e[0].isIntersecting).observe(heroEl);
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - prev) / 1000; prev = now; if (mode === 'title' && !vis || document.hidden) return; const dt = Math.min(raw, .05);
  step(dt); cam(dt, time);
  if (mode === 'title') { emb += dt; if (emb > .12) { emb = 0; fx.burst(rand(-22, 22), rand(1, 4), rand(-66, -38), 1, ['#ff8a4c', '#ffd45e'], .8, .09, 2.4, 3, -.5); } }
  W.sun.target.position.set(P.x, P.y, P.z); if (boss.on || mode === 'title') W.sun.target.position.lerp(V.set(boss.x, 0, boss.z), .5); W.sun.position.copy(W.sun.target.position).add(V.set(-26, 44, 26)); W.update(time, P.x, P.z, camera.position.x, camera.position.z); renderer.render(scene, camera);
  // drop detail automatically if a device is struggling
  if (raw < .2) { slow += raw; if (++fr >= 50) { const a = slow / fr; slow = fr = 0; if (a > .021 && low < 5) { low++; if (low === 2) { renderer.shadowMap.enabled = false; W.sun.castShadow = false; } if (low === 1 || low === 3) W.grass.geometry.instanceCount = W.grassN * (low === 1 ? .55 : .25) | 0; pr = Math.max(.6, pr * .84); size(); } } }
}
// weapon pictures on the site
$$('[data-wimg]').forEach(i => { i.src = shots[i.dataset.wimg]; });
title(); size(); try { renderer.compile(scene, camera); } catch { } document.body.classList.add('ready'); requestAnimationFrame(frame);
setInterval(() => mode === 'play' && save(), 10000);
if (S.lvl > 1) $$('[data-play] span').forEach(b => b.textContent = 'Continue at level ' + S.lvl);
if (DEBUG) window.G = { resetBoss, P, boss, mobs, keys, step, cam, camera, renderer, scene, W, fx, get S() { return S; }, get mode() { return mode; }, set mode(v) { mode = v; }, attack, dodge, burst, potion, shop, close, play, gainXp, hitBoss, moveDir, setYaw: v => camYaw = v, setPitch: v => camPitch = v, setWeapon: v => { S.weapon = v; hero.setWeapon(v); }, targetFor };
