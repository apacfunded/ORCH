import * as THREE from 'three';
import { makeCreature, shared, WATER } from './creature.js';
import { genesFrom, traits, nameOf, cross, hash, FIRST, BODY, LIVING } from './genes.js';
import { Sim, W, H } from './sim.js';
import { sfx, wake, toggle, isOn, depth } from './audio.js';
import { CA } from './ca.js';
if (CA && !genesFrom(CA)) throw new Error('That CA is not a Solana address');

// ---- fill these in at launch -------------------------------------------
const X_URL = 'https://x.com/mutanaworld';
// ------------------------------------------------------------------------

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.add('js');

/* ---------- small ui things ---------- */
const ca = $('#ca');
const copyCA = (b, label) => () => navigator.clipboard.writeText(CA).then(() => { b.textContent = 'Copied'; sfx.chord(); setTimeout(() => (b.textContent = label), 1500); }, () => { b.textContent = 'Hold the address to copy'; setTimeout(() => (b.textContent = label), 2500); });
if (CA) {
  ca.innerHTML = '<button type="button">Copy CA</button>'; ca.firstChild.onclick = copyCA(ca.firstChild, 'Copy CA');
  $('#cabox').hidden = false; $('#cabox code').textContent = CA; const b = $('#cabox button'); b.onclick = copyCA(b, 'Copy CA'); $('#cabox a').href = 'https://pump.fun/coin/' + CA;
  $('#p1').innerHTML = '<dt>Working now</dt><dd>Hatching, breeding, the living world and the family tree. The light follows the coin’s real trading volume, and a 20% drop in five minutes sends a meteor.</dd>'; $('#p2').remove(); $('#p3 dt').textContent = 'Next';
  $('#onchain').textContent = 'The coin is. Its address is at the top of this page. The world itself still runs in your browser and moves on-chain later.';
  $$('[data-meteor]').forEach((b) => (b.textContent = 'Test a meteor'));
} else ca.textContent = 'CA soon';
$$('.xl').forEach((a) => (X_URL ? (a.href = X_URL) : a.remove()));
const sb = $('#sound'); sb.setAttribute('aria-pressed', isOn());
sb.onclick = () => { const o = toggle(); sb.setAttribute('aria-pressed', o); if (o) setTimeout(() => sfx.chord(), 120); };
['pointerdown', 'keydown', 'touchend'].forEach((e) => addEventListener(e, wake, { passive: true }));
document.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && e.target.closest('.btn,.chips button,.nav a,summary') && !e.target.closest('.btn,.chips button,.nav a,summary').contains(e.relatedTarget)) sfx.tick(8 + Math.floor(Math.random() * 5)); });
document.addEventListener('click', (e) => { if (e.target.closest('.btn,.nav a,summary') && !e.target.closest('#song,#isong,[data-meteor]')) sfx.press(); });

/* ---------- renderer ---------- */
const canvas = $('#gl'); let R, glOK = true;
try { R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { glOK = false; canvas.remove(); $('#nogl').hidden = false; }
const small = () => innerWidth <= 820;
let dpr = Math.min(devicePixelRatio || 1, small() ? 2 : 1.75), vw = innerWidth, vh = innerHeight, chh = vh;
const cam = new THREE.PerspectiveCamera(22, 1, 0.1, 200); cam.position.z = 22;
const scene = new THREE.Scene(), bgScene = new THREE.Scene();
bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: shared, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: WATER + 'varying vec2 v;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}void main(){gl_FragColor=vec4(water(v),1.);\n#include <colorspace_fragment>\ngl_FragColor.rgb+=(h(gl_FragCoord.xy)-.5)/255.;}',
})));
if (R) R.autoClear = false;
const upp = () => (2 * Math.tan((cam.fov * Math.PI) / 360) * cam.position.z) / chh;

/* ---------- bubbles: they rise everywhere and burst from every tap ---------- */
const NB = 170, bp = new Float32Array(NB * 3), bs = new Float32Array(NB * 2), bub = [];
for (let i = 0; i < NB; i++) bub.push({ life: 0, x: 0, y: 0, r: 0, vx: 0, vy: 0, w: 0, max: 1 });
const bg2 = new THREE.BufferGeometry(); bg2.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bg2.setAttribute('s', new THREE.BufferAttribute(bs, 2));
const bubScene = new THREE.Scene(), bubMesh = new THREE.Points(bg2, new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, uniforms: { uRes: shared.uRes },
  vertexShader: 'attribute vec2 s;varying float a;uniform vec2 uRes;void main(){a=s.y;gl_Position=vec4(position.xy/uRes*2.-1.,0.,1.);gl_PointSize=s.x;}',
  fragmentShader: 'varying float a;void main(){vec2 p=gl_PointCoord*2.-1.;float d=length(p);if(d>1.)discard;float ring=smoothstep(.62,.9,d)*smoothstep(1.,.92,d);float hl=smoothstep(.3,.05,length(p-vec2(-.35,-.4)));gl_FragColor=vec4(1.,1.,1.,a*(ring*.75+hl*.95+.07));}',
})); bubMesh.frustumCulled = false; bubScene.add(bubMesh);
let bi = 0;
function bubble(x, y, r, vx, vy, life) { const b = bub[bi = (bi + 1) % NB]; Object.assign(b, { x, y, r, vx, vy, life, max: life, w: Math.random() * 6 }); }
export function burst(x, y, n = 14, f = 1) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = (40 + Math.random() * 190) * f; bubble(x, y, 3 + Math.random() ** 2 * 13 * f, Math.cos(a) * v, Math.sin(a) * v - 40, 0.7 + Math.random() * 1.1); } }
let ambient = 0;
function bubbles(dt, dy, rate) {
  ambient += dt * rate; while (ambient > 1) { ambient--; bubble(Math.random() * vw, chh + 20, 2 + Math.random() ** 3 * 11, 0, -30 - Math.random() * 50, 9 + Math.random() * 7); }
  bub.forEach((b, i) => {
    if (b.life > 0) { b.life -= dt; b.vx *= 1 - dt * 2.6; b.vy += (-46 - b.r * 4 - b.vy) * dt * 1.7; b.x += (b.vx + Math.sin(b.life * 3 + b.w) * 9) * dt; b.y += b.vy * dt - dy; }
    const k = b.life > 0 ? cl(b.life / 0.25) * cl((b.max - b.life) / 0.1) : 0;
    bp[i * 3] = b.x * dpr; bp[i * 3 + 1] = (chh - b.y) * dpr; bs[i * 2] = k ? b.r * 2 * dpr * (1 + (1 - cl(b.life / 0.2)) * 0.35) : 0; bs[i * 2 + 1] = k * 0.9;
  });
  bg2.attributes.position.needsUpdate = bg2.attributes.s.needsUpdate = true;
}

/* ---------- creatures that live in the page ---------- */
const ptr = { x: innerWidth / 2, y: innerHeight / 2, sx: 0, sy: 0 };
addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY; }, { passive: true });
class Actor {
  constructor(genes, stage, opt = {}) { this.stage = stage; this.o = { yaw: 0.45, pitch: 0.62, roll: 0.1, fill: 0.94, ...opt }; this.pulse = 0; this.pv = 0; this.sq = 1; this.spin = 0; this.sv = 0; this.off = [0, 0]; this.sc = 1; if (genes) this.set(genes, opt.morph ?? 1, opt.grow ?? 1.3); }
  set(genes, morph = 1, grow = 1.3) { if (this.c) { scene.remove(this.c.mesh); this.c.dispose(); } this.genes = genes; this.c = makeCreature(genes, { morph, grow }); this.c.mesh.visible = false; scene.add(this.c.mesh); }
  // hatch: fold back to a cell, swap genes, grow each part with its own note
  hatch(genes) {
    this.anim = { t: 0, genes, swapped: !this.c, last: -1, from: this.c ? this.c.u.uMorph.value : 0 };
    if (!this.c) this.set(genes, 0, 0); sfx.gulp();
  }
  poke() { this.pv += 7; this.sv += (Math.random() < 0.5 ? -1 : 1) * 3.4; }
  frame(dt, rect) {
    if (!this.c) return;
    const u = this.c.u, m = this.c.mesh;
    if (this.anim) {
      const a = this.anim; a.t += dt;
      if (!a.swapped) { const k = ss(0, 0.42, a.t); u.uMorph.value = lerp(a.from, 0, k); u.uGrow.value = lerp(1.2, 0, k); if (a.t > 0.5) { a.swapped = true; a.t = 0; this.set(a.genes, 0, 0); this.pv += 5; return; } } else {
        u.uMorph.value = ss(0.15, 1.0, a.t); u.uGrow.value = cl((a.t - 0.55) / 1.75) * 1.25; if (a.t > 2.5) this.anim = null;
        this.births(u.uGrow.value, a);
      }
    }
    m.visible = !!rect && rect.bottom > -80 && rect.top < chh + 80 && rect.width > 4; if (!m.visible) return;
    this.pv += (-this.pulse * 130 - this.pv * 9) * dt; this.pulse += this.pv * dt; this.sv += (-this.spin * 26 - this.sv * 4.2) * dt; this.spin += this.sv * dt;
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, k = upp(), mo = u.uMorph.value, s = Math.min(rect.width, rect.height * lerp(1, 1.35, mo));
    const span = lerp(1.9, Math.max(this.c.span, 1.7), mo), size = (s * k * this.o.fill * this.sc) / span;
    u.uT.value += dt * (calm ? 0.3 : 1); u.uPulse.value = this.pulse; const t = u.uT.value;
    const lx = cl((ptr.x - cx) / vw, -1, 1), ly = cl((ptr.y - cy) / chh, -1, 1); this.lx = lerp(this.lx || 0, lx, dt * 3); this.ly = lerp(this.ly || 0, ly, dt * 3);
    m.position.set((cx - vw / 2) * k + this.off[0], -(cy - chh / 2) * k + this.off[1] + Math.sin(t * 0.7) * 0.05 * size, 0);
    m.scale.set(size * (1 + this.pulse * 0.16), size * (1 - this.pulse * 0.1), size * (1 + this.pulse * 0.16));
    m.rotation.set(this.o.pitch * mo + this.ly * 0.4, this.o.yaw * mo + Math.sin(t * 0.33) * 0.22 * mo + this.lx * 0.55 + this.spin, this.o.roll * mo + Math.sin(t * 0.5) * 0.05);
    u.uDeep.value = this.o.deep || 0;
  }
  births(g, a) { const arr = (this.marks ||= new Map()); let l = arr.get(this.genes); if (!l) { l = [...new Set(Array.from({ length: this.c.mesh.geometry.attributes.aA.count }, (_, i) => +this.c.mesh.geometry.attributes.aA.getW(i).toFixed(2)))].filter((x) => x > 0).sort((x, y) => x - y).filter((x, i, z) => !i || x - z[i - 1] > 0.029 || i === z.length - 1); arr.clear(); arr.set(this.genes, l); } const n = l.filter((x) => x <= g).length; if (n !== (a.last < 0 ? 0 : a.last)) { if (n > a.last) { sfx.pop(2 + (n % 11), 0.15); this.pv += 0.9; } a.last = n; } }
}
const HERO = FIRST.slice(); [2, 0, 7, 0, 9, 6, 10, 6, 9, 7, 7, 12, 10, 9, 6, 4, 9, 9, 7, 9, 5, 9, 4, 10, 0, 9, 1, 8, 6].forEach((v, i) => (HERO[i] = v));
const stage = (n) => $(`[data-stage=${n}]`);
const S = Object.fromEntries(['hero', 'evo', 'pet', 'ma', 'pa', 'kid', 'view'].map((n) => [n, stage(n)]));
const SAMPLES = [...(CA ? [['Mutana', CA]] : []), ['Jupiter', 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'], ['BONK', 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'], ['USDC', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'], ['Token Program', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'], ['Wrapped SOL', 'So11111111111111111111111111111111111111112']];
let A = {};
let evoP = 0, lastBirth = 0;

/* ---------- gene strips, song ---------- */
function strip(el, g, from) { if (el.children.length !== 64) el.innerHTML = '<i></i>'.repeat(64); [...el.children].forEach((b, i) => setTimeout(() => { b.style.setProperty('--v', g[i]); b.className = from ? (from[i] === 2 ? 'mu' : from[i] ? 'p1' : '') : i < BODY ? '' : i < LIVING ? 'b' : 'c'; if (i % 4 === 0) sfx.tick(5 + (g[i] % 10)); }, calm ? 0 : i * 14)); }
let singing = null;
function sing(g, el, actor, btn) {
  if (singing) { clearTimeout(singing.id); singing.btn.textContent = 'Play its song'; const same = singing.btn === btn; singing = null; if (same) return; }
  let i = 0; btn.textContent = 'Stop'; const me = (singing = { btn }), step = 128 + (g[9] % 6) * 14;
  const go = () => {
    if (singing !== me) return; if (i >= 64) { btn.textContent = 'Play its song'; singing = null; sfx.chord(); return; }
    const v = g[i], rest = v < 3 && i % 4; if (!rest) { sfx.note(v % 12, i % 4 ? 0.13 : 0.2, (i / 64) - 0.5); if (i % 8 === 0) sfx.note((g[i] % 5) - 5, 0.16); if (actor) { actor.pv += 1.7; } }
    const b = el.children[i]; if (b) { b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 170); } i++; me.id = setTimeout(go, step);
  }; go();
}

/* ---------- hatch a wallet ---------- */
let pet = SAMPLES[0][1], petG = genesFrom(pet);
function show(addr, label, quiet) {
  pet = addr; petG = genesFrom(addr); if (!quiet && A.pet) A.pet.hatch(petG);
  $('#pname').textContent = nameOf(petG); strip($('#pstrip'), petG); $('#ptraits').innerHTML = traits(petG).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $$('#samples button').forEach((b) => b.classList.toggle('at', b.dataset.a === addr));
}
SAMPLES.forEach(([n, a]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.dataset.a = a; b.onclick = () => { $('#w2').value = a; msg2('Hatching ' + n + '.'); show(a); }; $('#samples').append(b); });
const msg2 = (t) => ($('#w2').closest('form').querySelector('.msg').textContent = t);
$$('[data-hatch]').forEach((f) => (f.onsubmit = (e) => {
  e.preventDefault(); const i = $('input', f), m = $('.msg', f), v = i.value.trim();
  if (!genesFrom(v)) { sfx.bad(); f.firstElementChild.nextElementSibling.classList.remove('shake'); void f.offsetWidth; $('.field', f).classList.add('shake'); m.textContent = v ? 'That address didn’t decode. Solana addresses are 32 to 44 letters and numbers.' : 'Paste a Solana address first. It starts growing right away.'; i.focus(); return; }
  i.blur(); $('#w2').value = v; msg2('This one is yours. Nobody else has it.'); const inView = f.closest('#hatch'); (small() || !inView) && $('.spec').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }); setTimeout(() => show(v), inView && !small() ? 0 : 750);
}));
$('#song').onclick = () => sing(petG, $('#pstrip'), A.pet, $('#song'));

/* ---------- breeding ---------- */
let kid = null, mating = null;
$('#crossf').onsubmit = (e) => {
  e.preventDefault(); const a = genesFrom($('#wa').value), b = genesFrom($('#wb').value), m = $('#cmsg');
  if (!a || !b) { sfx.bad(); m.textContent = `The ${!a ? 'first' : 'second'} address didn’t decode. Check it’s a full Solana address.`; $(!a ? '#wa' : '#wb').focus(); return; }
  if (A.ma) { if (hash(A.ma.genes) !== hash(a)) A.ma.set(a); if (hash(A.pa.genes) !== hash(b)) A.pa.set(b); }
  kid = cross(a, b); mating = { t: 0 }; sfx.whoosh(); m.textContent = 'Mixing 64 genes.'; $('#kname').textContent = '';
  small() && $('.ring').scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (!glOK) born();
};
function born() { $('#kname').textContent = nameOf(kid.genes); strip($('#kstrip'), kid.genes, kid.from); const n = kid.from.filter((x) => x === 0).length, p = kid.from.filter((x) => x === 1).length; $('#cmsg').textContent = `${n} genes from the first wallet, ${p} from the second, 2 that nobody has.`; }

/* ---------- the living world ---------- */
const sim = new Sim((Date.now() / 1000) | 0, small() ? 52 : 84); sim.light = 0.55;
for (let i = 0; i < 260 * 12 || ((sim.list.length < 30 || sim.kinds < 9) && i < 7500); i++) sim.step(1 / 12);
const wScene = new THREE.Scene(), wcam = new THREE.PerspectiveCamera(30, 1, 0.1, 300), bodies = new Map(), dying = [];
const view = { x: 0, z: 0, d: 39, tx: 0, tz: 0, td: 39, follow: null, shake: 0 };
const fgeo = new THREE.BufferGeometry(), fpos = new Float32Array(300 * 3), fa = new Float32Array(300); fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3)); fgeo.setAttribute('a', new THREE.BufferAttribute(fa, 1));
const fmat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 1 }, t: shared.uTime }, vertexShader: 'attribute float a;uniform float k,t;varying float v;void main(){vec4 p=modelViewMatrix*vec4(position+vec3(0.,sin(t+position.x*3.)*.15,0.),1.);gl_Position=projectionMatrix*p;v=min(1.,a);gl_PointSize=k*v/-p.z;}', fragmentShader: 'varying float v;void main(){float d=length(gl_PointCoord*2.-1.);float c=smoothstep(.42,.3,d);gl_FragColor=vec4(mix(vec3(.75,1.,.45),vec3(1.,1.,.85),c),(c*.95+pow(max(0.,1.-d),2.)*.55)*v);}' });
const fpts = new THREE.Points(fgeo, fmat); fpts.frustumCulled = false; wScene.add(fpts);
const rock = new THREE.Group(); rock.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 2), new THREE.MeshBasicMaterial({ color: '#fff0c4' })));
const glowM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);p.xy+=position.xy;gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec2 v;void main(){float d=length(v);gl_FragColor=vec4(vec3(1.,.5,.15)*pow(max(0.,1.-d),2.4)*2.2,1.);}' });
rock.add(new THREE.Mesh(new THREE.PlaneGeometry(11, 11), glowM));
const trail = []; for (let i = 1; i < 12; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(7 - i * 0.5, 7 - i * 0.5), glowM); m.position.set(i * 0.8, i * 1.15, -i * 0.65); rock.add(m); trail.push(m); } rock.visible = false; wScene.add(rock);
const wave = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform float a;void main(){float d=length(v);gl_FragColor=vec4(vec3(1.,.72,.42)*smoothstep(.72,.95,d)*smoothstep(1.,.96,d)*a,1.);}' }));
wave.rotation.x = -Math.PI / 2; wave.visible = false; wScene.add(wave);
let fall = null, ring = 0, simOn = false, rate = 1, simAcc = 0;
const cloud = new THREE.Vector3();
const toScreen = (x, y, z) => { cloud.set(x, y, z).project(wcam); return [(cloud.x * 0.5 + 0.5) * vw, (-cloud.y * 0.5 + 0.5) * chh]; };
sim.on.eat = (c) => { if (simOn) { const m = bodies.get(c.id); if (m) m.bump = 1; sfx.eat(c.genes[0] % 12, c.x / W * 1.6); } };
sim.on.birth = (c) => { if (simOn && c.gen > 1) { const [x, y] = toScreen(c.x, c.y, c.z); burst(x, y, 3, 0.35); if (Math.random() < 0.5) sfx.drop(c.genes[5] % 9 + 2, 0.06); } };
sim.on.death = (c, why) => { const m = bodies.get(c.id); if (m) { bodies.delete(c.id); m.die = 0; m.why = why; dying.push(m); } if (view.follow === c) follow(null, why); };
sim.on.reset = () => { for (const m of bodies.values()) { wScene.remove(m.c.mesh); m.c.dispose(); } bodies.clear(); view.follow = null; };
function meteor(btn) { if (fall) return; fall = { t: 0 }; $$('[data-meteor]').forEach((b) => (b.disabled = true)); wake(); sfx.fall(); }
$$('[data-meteor]').forEach((b) => (b.onclick = () => meteor(b)));
function setLight(v) { sim.light = v / 100; const usd = v < 1 ? 0 : Math.round(40 * 10 ** (v / 100 * 3.1) / 10) * 10; ['#vol', '#vol2'].forEach((q) => { const i = $(q); i.value = v; i.style.setProperty('--f', v + '%'); i.style.setProperty('--g', v / 100); }); ['#volo', '#volo2'].forEach((q) => ($(q).textContent = '$' + usd.toLocaleString('en-US'))); }
let lastV = 55; ['#vol', '#vol2'].forEach((q) => ($(q).oninput = (e) => { const v = +e.target.value; setLight(v); if (Math.abs(v - lastV) > 3) { lastV = v; sfx.tick(Math.round(v / 6)); } })); setLight(55);

/* ---------- the real chart: volume is light, a sharp drop is a meteor ---------- */
if (CA) {
  const sl = ['#vol', '#vol2'].map((q) => $(q)), note = $('#lmsg'); let fails = 0, lastDrop = null, live = false, aim = 55, cur = 55;
  const show = (usd) => ['#volo', '#volo2'].forEach((q) => ($(q).textContent = '$' + Math.round(usd).toLocaleString('en-US')));
  const manual = () => { live = false; sl.forEach((i) => { i.disabled = false; }); setLight(+sl[0].value); note.textContent = 'The chart isn’t loading right now, so this is running on pretend trades. Trying again soon.'; };
  let perMin = 0; const poll = async () => {
    if (document.hidden) return;
    try {
      const j = await (await fetch('https://api.dexscreener.com/latest/dex/tokens/' + CA, { cache: 'no-store' })).json(), ps = (j.pairs || []).filter((p) => p.baseToken && p.baseToken.address === CA); if (!ps.length) throw 0;
      perMin = ps.reduce((a, p) => a + ((p.volume && p.volume.m5) || 0), 0) / 5; const main = ps.sort((a, b) => ((b.volume && b.volume.m5) || 0) - ((a.volume && a.volume.m5) || 0))[0], drop = (main.priceChange && main.priceChange.m5) || 0;
      aim = perMin < 1 ? 3 : cl((Math.log10(perMin / 40) / 3.1) * 100, 6, 100); if (!live) { live = true; cur = aim; sl.forEach((i) => { i.disabled = true; }); }
      if (lastDrop !== null && lastDrop > -20 && drop <= -20) meteor(); lastDrop = drop; fails = 0;
      note.textContent = 'Live from the coin’s chart, updated every 20 seconds. The dollar amount is the average over the last five minutes.';
    } catch { if (++fails >= 2 || !live) manual(); }
  };
  setInterval(() => { if (live) { cur += (aim - cur) * 0.12; setLight(cur); show(perMin); } }, 200); poll(); setInterval(poll, 20000); document.addEventListener('visibilitychange', poll);
}

function follow(c, why) {
  const was = view.follow; view.follow = c; const p = $('#insp'); p.hidden = !c;
  $('#whint').textContent = !c && was && why ? `${nameOf(was.genes)} died. ${{ hunger: 'It starved.', age: 'Old age.', eaten: 'It got eaten.', meteor: 'The meteor.' }[why] || ''} Tap another.` : 'Tap a creature to follow it. Drag to move, pinch or scroll to get closer.';
  if (c) { $('#iname').textContent = nameOf(c.genes); strip($('#istrip'), c.genes); view.td = Math.min(view.td, 13); line(); } else if (was) view.td = Math.max(view.td, 26);
}
function line() { const c = view.follow; if (c) $('#iline').textContent = `${c.mine ? 'Your line. ' : ''}Generation ${c.gen}. ${Math.floor(c.age)} million years old. ${c.ate} ${c.ate === 1 ? 'meal' : 'meals'}, ${c.kids} ${c.kids === 1 ? 'child' : 'children'}.`; }
$('#unfollow').onclick = () => { follow(null); sfx.drop(3); }; $('#isong').onclick = () => { const c = view.follow; if (c) sing(c.genes, $('#istrip'), { set pv(v) { const m = bodies.get(c.id); if (m) m.bump = 1; }, get pv() { return 0; } }, $('#isong')); };
$('#speed').onclick = () => { rate = rate === 1 ? 4 : rate === 4 ? 12 : 1; $('#speed').textContent = `Speed ${rate}×`; };
$('#again').onclick = () => { follow(null); sim.reset((Math.random() * 1e9) | 0); setLight(55); view.x = view.z = view.tx = view.tz = 0; view.d = 6; view.td = 15; sfx.chord(); $('#whint').textContent = 'One cell again. Speed it up if you can’t wait a billion years.'; };
$('#release').onclick = () => { const c = sim.spawn(petG.slice(), 0, 0, null, 3.4, true); location.hash = '#/world'; setTimeout(() => { if (!c.dead) follow(c); sfx.chord(); }, 60); };

function world(dt, rect) {
  // rect: part of the screen the water fills
  if (!calm) view.shake = Math.max(0, view.shake - dt * 1.3); else view.shake = 0;
  simAcc = Math.min(simAcc + dt * rate, 0.6); let n = 0; while (simAcc > 1 / 30 && n++ < 14) { sim.step(1 / 30); simAcc -= 1 / 30; }
  if (view.follow) { view.tx = view.follow.x; view.tz = view.follow.z + (small() ? view.d * 0.13 : 0); }
  const e = 1 - Math.exp(-dt * 4); view.x = lerp(view.x, view.tx, e); view.z = lerp(view.z, view.tz, e); view.d = lerp(view.d, view.td, e);
  const q = view.shake ** 2 * 1.4, asp = vw / chh, dist = view.d * (asp < 1 ? 1.12 : 1);
  wcam.aspect = asp; wcam.position.set(view.x + (Math.random() - 0.5) * q, dist * 0.86, view.z + dist * 0.5 + (Math.random() - 0.5) * q); wcam.lookAt(view.x, 0, view.z); wcam.updateProjectionMatrix(); wcam.updateMatrixWorld();
  let made = 0;
  for (const c of sim.list) {
    let m = bodies.get(c.id);
    if (!m) { if (made++ > 3) continue; const k = makeCreature(c.genes, { hi: false }); k.u.uDeep.value = 0.7; wScene.add(k.mesh); m = { c: k, bump: 0, s: 0, wob: 0 }; bodies.set(c.id, m); }
    m.bump = Math.max(0, m.bump - dt * 3.2); m.c.u.uT.value += dt * (0.7 + c.vel * 0.5); m.c.u.uPulse.value = m.bump * 0.5; const grown = 0.45 + 0.55 * cl(c.age / 5); m.s = lerp(m.s, c.size * grown, 1 - Math.exp(-dt * 7));
    const o = m.c.mesh, s = m.s * 0.8 * (1 + Math.sin(m.bump * Math.PI) * 0.22); o.scale.setScalar(s); o.position.set(c.x, c.y, c.z); o.rotation.set(0, -c.d, 0); o.rotateX(cl((c.bank || 0) * 0.8, -0.8, 0.8));
  }
  for (let i = dying.length - 1; i >= 0; i--) { const m = dying[i], o = m.c.mesh; m.die += dt * (m.why === 'eaten' ? 4 : 0.9); const k = 1 - cl(m.die); o.scale.setScalar(Math.max(0.001, m.s * 0.8 * k)); o.position.y -= dt * 1.6; o.rotateZ(dt * 1.2); if (m.die >= 1) { wScene.remove(o); m.c.dispose(); dying.splice(i, 1); } }
  sim.food.forEach((f, i) => { fpos[i * 3] = f.x; fpos[i * 3 + 1] = f.y; fpos[i * 3 + 2] = f.z; fa[i] = f.a; }); fgeo.setDrawRange(0, sim.food.length); fgeo.attributes.position.needsUpdate = fgeo.attributes.a.needsUpdate = true; fmat.uniforms.k.value = chh * dpr * 0.75;
  if (fall) {
    fall.t += dt; const k = cl(fall.t / 1.05); rock.visible = k < 1; const r = (1 - k) ** 1.2; rock.position.set(view.x + r * 20, r * 30, view.z - r * 16); rock.scale.setScalar(0.5 + k * 0.9);
    if (k >= 1 && !fall.hit) { fall.hit = true; const before = sim.list.length, dead = sim.meteor(); ring = 0.001; wave.position.set(view.x, 0.2, view.z); shared.uFlash.value = 1; view.shake = 1; sfx.boom(); const [x, y] = toScreen(view.x, 0, view.z); burst(x, y, 60, 2.6); if (navigator.vibrate) try { navigator.vibrate([90, 40, 160]); } catch {} const t = `${dead} of ${before} died. The big ones went first. Watch who takes over.`; $('#lmsg').textContent = t; $('#whint').textContent = t; }
    if (fall.t > 3.6) { fall = null; $$('[data-meteor]').forEach((b) => (b.disabled = false)); }
  }
  if (ring) { ring += dt * 0.75; wave.visible = ring < 1; wave.scale.setScalar(2 + ring * 34); wave.material.uniforms.a.value = (1 - ring) * 1.6; if (ring >= 1) ring = 0; }
  shared.uFlash.value *= Math.exp(-dt * 2.4); if (shared.uFlash.value < 0.004) shared.uFlash.value = 0;
  R.setScissorTest(true); const y0 = Math.max(0, chh - rect.bottom), hgt = Math.min(chh, chh - rect.top) - y0; R.setScissor(0, y0, vw, Math.max(0, hgt)); R.clearDepth(); R.render(wScene, wcam); R.setScissorTest(false);
}

/* drag, zoom, tap */
const pts = new Map(); let pinch = 0, moved = 0;
const pick = (x, y) => { let b = null, d = small() ? 46 : 40; for (const c of sim.list) { const [a, z] = toScreen(c.x, c.y, c.z), q = Math.hypot(a - x, z - y); if (q < d) { d = q; b = c; } } return b; };
canvas.addEventListener('pointerdown', (e) => { if (mode !== 'world') return; canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; });
canvas.addEventListener('pointermove', (e) => {
  const p = pts.get(e.pointerId); if (!p || mode !== 'world') return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) view.td = cl(view.td * pinch / d, 6, 54); pinch = d; } else if (moved > 6) { if (view.follow) follow(null); const k = view.d * 0.54 / chh; view.tx = cl(view.tx - dx * k, -W / 2, W / 2); view.tz = cl(view.tz - dy * k * 1.15, -H / 2, H / 2); view.x = lerp(view.x, view.tx, 0.6); view.z = lerp(view.z, view.tz, 0.6); }
});
const up = (e) => { if (!pts.delete(e.pointerId)) return; pinch = 0; if (moved < 7 && e.type === 'pointerup') { const c = pick(e.clientX, e.clientY); if (c) { follow(c); sfx.drop(6); const m = bodies.get(c.id); if (m) m.bump = 1; } else { burst(e.clientX, e.clientY, 9, 0.7); sfx.bubbles(5); sim.addFood(); } } };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { if (mode === 'world') { e.preventDefault(); view.td = cl(view.td * Math.exp(e.deltaY * 0.0011), 6, 54); } }, { passive: false });

/* taps on the page */
[['hero', 'hero'], ['evo', 'hero'], ['pet', 'pet'], ['ma', 'ma'], ['pa', 'pa'], ['kid', 'kid']].forEach(([s, a]) => S[s].addEventListener('click', (e) => { A[a] && A[a].poke(); burst(e.clientX, e.clientY, 16); sfx.gulp(); }));
$('#light').addEventListener('click', (e) => { if (e.target.closest('.deck')) return; const c = pick(e.clientX, e.clientY); burst(e.clientX, e.clientY, 10, 0.7); if (c) { const m = bodies.get(c.id); if (m) m.bump = 1; sfx.gulp(); } else sfx.bubbles(5); });

/* ---------- family tree ---------- */
const tc = $('#tc'), T = tc.getContext('2d'); let lanes = [], tsel = null, thov = null;
function drawTree() {
  const w = tc.clientWidth, h = tc.clientHeight, D = Math.min(2, devicePixelRatio || 1); if (tc.width !== Math.round(w * D) || tc.height !== Math.round(h * D)) { tc.width = w * D; tc.height = h * D; } T.setTransform(D, 0, 0, D, 0, 0); T.clearRect(0, 0, w, h);
  const all = [...sim.species.values()], keep = new Set(); for (const s of all) if (s.n > 0 || s.peak >= 4 || s.mine) { let k = s; while (k && !keep.has(k.id)) { keep.add(k.id); k = sim.species.get(k.parent); } }
  const kids = new Map(), roots = []; for (const s of all) if (keep.has(s.id)) { if (sim.species.has(s.parent)) (kids.get(s.parent) || kids.set(s.parent, []).get(s.parent)).push(s); else roots.push(s); }
  lanes = []; const walk = (s) => { const k = (kids.get(s.id) || []).sort((a, b) => b.born - a.born); k.forEach((c, i) => i % 2 && walk(c)); lanes.push({ s }); k.forEach((c, i) => i % 2 || walk(c)); }; roots.forEach(walk);
  const pad = small() ? 20 : Math.max(20, Math.min(72, innerWidth * 0.05)), gap = h / (lanes.length + 1), X = (t) => pad + (w - pad - 34) * (t / Math.max(20, sim.t)), pos = new Map(); lanes.forEach((l, i) => { l.y = pos.has(l.s.id) ? 0 : (i + 1) * gap; l.sy = l.s.dy = l.s.dy === undefined ? l.y : lerp(l.s.dy, l.y, 0.12); pos.set(l.s.id, l); });
  T.lineCap = 'round'; T.lineJoin = 'round';
  const top = Math.max(1, ...all.map((s) => s.peak)), wd = (n) => 1.6 + Math.sqrt(n / top) * Math.min(26, gap * 0.95);
  for (const l of lanes) {
    const s = l.s, on = s === tsel || s === thov; s.col ||= '#' + makeColor(s.genes); T.globalAlpha = s.n > 0 ? 1 : on ? 0.9 : 0.42; T.strokeStyle = T.fillStyle = s.col;
    const p = pos.get(s.parent), x0 = X(s.born), x1 = X(s.n > 0 ? sim.t : s.died ?? sim.t);
    if (p) { T.lineWidth = 2.4; T.beginPath(); T.moveTo(x0 - 1, p.sy); T.bezierCurveTo(x0 + 2, p.sy, x0 - 2, l.sy, x0 + 12, l.sy); T.stroke(); }
    const pts = s.hist.length > 90 ? s.hist.filter((_, i) => i % Math.ceil(s.hist.length / 90) === 0) : s.hist, xs = (t) => Math.max(x0 + (p ? 10 : 0), X(t));
    T.beginPath(); T.moveTo(xs(s.born), l.sy); pts.forEach(([t, n]) => T.lineTo(xs(t), l.sy - wd(n) / 2)); T.lineTo(x1, l.sy - (s.n ? wd(s.n) / 2 : 0.8)); T.lineTo(x1, l.sy + (s.n ? wd(s.n) / 2 : 0.8)); for (let i = pts.length - 1; i >= 0; i--) T.lineTo(xs(pts[i][0]), l.sy + wd(pts[i][1]) / 2); T.closePath(); T.fill(); T.lineWidth = 1.4; T.stroke();
    if (on) { T.globalAlpha = 1; T.strokeStyle = '#fff'; T.lineWidth = 2; T.stroke(); }
    l.x0 = x0; l.x1 = x1;
    if (s.n > 0) { const r = 4 + Math.sqrt(s.n) * 1.5 + (calm ? 0 : Math.sin(performance.now() / 400 + s.id) * 0.8); T.globalAlpha = 0.28; T.beginPath(); T.arc(x1 + 4, l.sy, r + 5, 0, 7); T.fillStyle = s.col; T.fill(); T.globalAlpha = 1; T.fillStyle = '#fff'; T.beginPath(); T.arc(x1 + 4, l.sy, Math.max(3, r * 0.6), 0, 7); T.fill(); }
  } T.globalAlpha = 1;
}
import { colors } from './creature.js';
const makeColor = (g) => { const c = colors(g).head.clone(); const h = {}; c.getHSL(h); c.setHSL(h.h, h.s, Math.max(0.6, h.l)); return c.getHexString(); };
const hit = (e) => { const r = tc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let b = null, d = 26; for (const l of lanes) { const q = Math.abs(l.sy - y) + Math.max(0, l.x0 - x, x - l.x1 - 14); if (q < d) { d = q; b = l.s; } } return b; };
tc.onpointermove = (e) => { const s = hit(e); if (s !== thov) { thov = s; if (s && e.pointerType === 'mouse') sfx.tick(4 + (s.id % 9)); } }; tc.onpointerleave = () => (thov = null);
tc.onclick = (e) => { const s = hit(e); if (s) chooseKind(s); };
function chooseKind(s, quiet) { tsel = s; $('#tname').textContent = s.name; if (!quiet) { sfx.drop(s.id % 9); if (A.view) A.view.hatch(s.genes); } kindLine(); }
function kindLine() { const s = tsel; if (s) $('#tline').textContent = `Split off ${Math.floor(sim.t - s.born)} million years ago. ${s.n > 0 ? `${s.n} alive now, ${s.peak} at its peak.` : `Gone ${Math.floor(sim.t - (s.died ?? sim.t))} million years ago. ${s.peak} at its peak.`}`; }

/* ---------- pictures ---------- */
$('#save').onclick = async () => {
  if (!glOK || !A.pet) return; const n = 1200, a = A.pet, m = a.c.mesh, keep = { p: m.position.clone(), s: m.scale.clone(), r: m.rotation.clone(), v: m.visible }, st = shared.uScroll.value, vh0 = shared.uVH.value;
  const c2 = new THREE.PerspectiveCamera(22, 1, 0.1, 200); c2.position.z = 22; const others = scene.children.map((o) => [o, o.visible]); others.forEach(([o]) => (o.visible = o === m));
  R.setPixelRatio(1); R.setSize(n, n, false); shared.uRes.value.set(n, n); shared.uScroll.value = secY.hatch + 300; shared.uVH.value = 700; m.position.set(0, 0.35, 0); m.scale.setScalar(6.6 / Math.max(1.7, a.c.span)); m.rotation.set(0.62, 0.5, 0.12);
  R.clear(); R.render(bgScene, cam); R.clearDepth(); R.render(scene, c2);
  const o = document.createElement('canvas'); o.width = o.height = n; const x = o.getContext('2d'); x.drawImage(canvas, 0, 0); others.forEach(([q, v]) => (q.visible = v)); m.position.copy(keep.p); m.scale.copy(keep.s); m.rotation.copy(keep.r); shared.uScroll.value = st; shared.uVH.value = vh0; size();
  x.fillStyle = '#f1fbf7'; x.font = '500 64px FD'; x.textAlign = 'left'; x.fillText(nameOf(petG), 64, 1052); x.font = '500 32px FS'; x.globalAlpha = 0.8; x.fillText(pet.slice(0, 6) + '…' + pet.slice(-6), 64, 1108); x.textAlign = 'right'; x.globalAlpha = 1; x.font = '600 40px FD'; x.fillText('Mutana', 1136, 1108);
  o.toBlob(async (b) => { const f = new File([b], 'mutana-' + nameOf(petG).toLowerCase().replace(' ', '-') + '.png', { type: 'image/png' }); sfx.chord(); if (small() && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } } const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = f.name; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 4000); }, 'image/png');
};

/* ---------- the water column: each section has its own depth ---------- */
const col = (h) => new THREE.Color(h), secY = {}; let stops = [], evoTop = 0, evoH = 1, docH = 0;
function layout() {
  vw = document.documentElement.clientWidth; vh = innerHeight; const y = (q) => { const r = $(q).getBoundingClientRect(); return [r.top + scrollY, r.height]; };
  if (mode !== 'home') return; const [e0, eh] = y('#evolve'), [w0] = y('#hatch'), [b0, bh] = y('#breed'), [l0, lh] = y('#light'), [p0, ph] = y('#chain'), [f0, fh] = y('footer'); evoTop = e0; evoH = eh; secY.hatch = w0; secY.light = l0;
  stops = [[0, '#e0f1e8'], [e0 * 0.95, '#b7e0d9'], [e0 + eh * 0.34, '#86cdc9'], [e0 + eh * 0.52, '#1c7480'], [e0 + eh * 0.9, '#0c4a5b'], [b0 + bh * 0.4, '#0a3448'], [l0 + 120, '#07222f'], [l0 + lh - 30, '#07222f'], [p0 + 60, '#ff8259'], [f0 + fh * 0.7, '#ffd3b0']].map(([a, h]) => ({ y: a, c: col(h), h }));
  document.body.style.background = `linear-gradient(${stops.map((s) => `${s.h} ${Math.round(s.y)}px`).join(',')})`; if (glOK) document.body.style.background = 'none';
  $$('[data-auto]').forEach((el) => { if (el.closest('.pin')) return; const r = el.getBoundingClientRect(); el.classList.toggle('on-dark', lum(r.top + scrollY + r.height * 0.5) < 0.27); });
}
const tmp = new THREE.Color();
function at(y) { tmp.copy(stops[0].c); for (let i = 0; i < stops.length - 1; i++) tmp.lerp(stops[i + 1].c, ss(stops[i].y, stops[i + 1].y, y)); return tmp; }
const lum = (y) => { const c = at(y); return c.r * 0.21 + c.g * 0.72 + c.b * 0.07; };
const sunC = col('#1a7f86'), nightC = col('#030e18'), deepA = col('#0b4a5a'), dustC = col('#6b1c08');
function water() {
  const L = sim.light * (1 - sim.dust);
  for (let i = 0; i < 10; i++) {
    const v = shared.uStops.value[i];
    if (mode === 'home') { const s = stops[i]; tmp.copy(s.c); if (i === 6 || i === 7) { tmp.copy(nightC).lerp(i === 6 ? sunC : deepA, 0.12 + L * 0.62).lerp(dustC, sim.dust * 0.65); } v.set(tmp.r, tmp.g, tmp.b, s.y); } else { tmp.copy(nightC).lerp(i ? deepA : sunC, 0.18 + (mode === 'tree' ? 0.3 : L * 0.75)).lerp(dustC, mode === 'tree' ? 0 : sim.dust * 0.7); v.set(tmp.r, tmp.g, tmp.b, i * chh / 2); }
  }
}

/* ---------- scroll story ---------- */
const AGES = [[0, 4200], [0.13, 4200], [0.2, 2330], [0.29, 2330], [0.36, 1630], [0.43, 1630], [0.49, 539], [0.62, 539], [0.655, 521], [0.76, 521], [0.8, 505], [1, 505]];
const CUTS = [0.13, 0.3, 0.45, 0.635, 0.78], steps = $$('.steps li'), ageEl = $('#age'); let stepN = -1, ageShown = '';
function story() {
  let i = 0; while (i < AGES.length - 2 && evoP > AGES[i + 1][0]) i++; const [a, b] = [AGES[i], AGES[i + 1]], v = lerp(a[1], b[1], ss(a[0], b[0], evoP)), s = Math.round(v).toLocaleString('en-US'); if (s !== ageShown) { ageEl.textContent = ageShown = s; if (evoP > 0.01 && evoP < 0.99) sfx.tick(10 + (Math.round(v / 40) % 4)); }
  const n = CUTS.filter((c) => evoP >= c).length; if (n !== stepN) { steps.forEach((l, k) => { l.classList.toggle('on', k === n); l.classList.toggle('past', k < n); }); if (stepN >= 0 && evoP > 0) { sfx.note(n + 3, 0.16); if (n === 1) for (let k = 0; k < 40; k++) bubble(Math.random() * vw, chh + Math.random() * 200, 3 + Math.random() ** 2 * 15, 0, -110 - Math.random() * 90, 5 + Math.random() * 5); } stepN = n; }
  $('.rail i').style.transform = `scaleY(${evoP})`;
  if (!A.hero) return; const u = A.hero.c.u; u.uMorph.value = ss(0.29, 0.44, evoP); const g = cl((evoP - 0.4) / 0.5) * 1.1; u.uGrow.value = g; if (!A.hero.mk) A.hero.mk = { last: -1 }; A.hero.births(g, A.hero.mk);
}

/* ---------- views ---------- */
let mode = 'home', homeY = 0;
function route() {
  const h = location.hash, m = h.startsWith('#/world') ? 'world' : h.startsWith('#/tree') ? 'tree' : 'home', was = mode; if (m !== 'home' && was === 'home') homeY = scrollY;
  mode = m; document.body.classList.toggle('view-on', m !== 'home'); $('#home').hidden = m !== 'home'; $('#world').hidden = m !== 'world'; $('#tree').hidden = m !== 'tree';
  $$('.nav nav a').forEach((a) => a.classList.toggle('at', a.getAttribute('href') === '#/' + m)); if (singing) { clearTimeout(singing.id); singing.btn.textContent = 'Play its song'; singing = null; }
  canvas.style.zIndex = m === 'world' ? 1 : 0; canvas.style.touchAction = m === 'world' ? 'none' : ''; $('#world').style.zIndex = 2;
  if (m === 'home') { document.title = 'Mutana. A living world on Solana'; view.td = small() ? 38 : 39; view.tx = view.tz = 0; view.follow = null; $('#insp').hidden = true; if (was !== 'home') { const t = h.length > 2 && $(h.replace('/', '')); document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, homeY); if (t) t.scrollIntoView(); document.documentElement.style.scrollBehavior = ''; } } else { $('.nav').classList.add('on-dark'); document.title = m === 'world' ? 'The world. Mutana' : 'The family tree. Mutana'; if (was === 'home') sfx.whoosh(); }
  if (m === 'world') { view.td = small() ? 36 : 40; view.d = 54; view.tx = view.tz = 0; }
  if (m === 'tree' && glOK) { const b = [...sim.species.values()].sort((a, c) => c.n - a.n)[0]; tsel = null; if (b) { chooseKind(b, true); A.view.set(b.genes, 0, 0); A.view.hatch(b.genes); } }
  layout();
}
addEventListener('hashchange', route);

/* ---------- size and loop ---------- */
function size() { vw = document.documentElement.clientWidth; vh = innerHeight; if (!R) { chh = vh; return; } chh = canvas.clientHeight || vh; R.setPixelRatio(dpr); R.setSize(vw, chh, false); shared.uRes.value.set(vw * dpr, chh * dpr); shared.uVH.value = chh; cam.aspect = vw / chh; cam.updateProjectionMatrix(); }
const relayout = () => { size(); layout(); }; let rw = innerWidth; addEventListener('resize', () => { if (small() && innerWidth === rw && mode === 'home') { size(); return; } rw = innerWidth; relayout(); }); addEventListener('load', relayout); document.fonts && document.fonts.ready.then(relayout); new ResizeObserver(() => layout()).observe($('#home'));
const rectOf = (el) => el.getBoundingClientRect();
const mix = (a, b, t) => ({ left: lerp(a.left, b.left, t), top: lerp(a.top, b.top, t), width: lerp(a.width, b.width, t), height: lerp(a.height, b.height, t), get right() { return this.left + this.width; }, get bottom() { return this.top + this.height; } });
let last = performance.now(), slow = 0, lastY = scrollY, stat = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; if (document.hidden) return;
  tick(dt); slow = lerp(slow, raw, 0.04); if (slow > 0.03 && dpr > 1 && now > 6000) { dpr = Math.max(1, dpr - 0.25); slow = 0.016; size(); }
}
function tick(dt) {
  const y = mode === 'home' ? scrollY : 0, dy = y - lastY; lastY = y; shared.uTime.value += dt * (calm ? 0.2 : 1); shared.uScroll.value = y;
  if (mode === 'home') { const p = cl((y - evoTop) / (evoH - vh)); evoP = Math.abs(p - evoP) < 0.0004 ? p : lerp(evoP, p, 1 - Math.exp(-dt * 9)); story(); const l = lum(y + vh * 0.35); $$('.pin [data-auto]').forEach((e) => e.classList.toggle('on-dark', l < 0.27)); depth(1 - ss(0, secY.light || 1, y)); }
  if (!glOK) { if ((stat += dt) > 0.25) { stat = 0; stats(); if (mode === 'tree') drawTree(); for (let i = 0; i < 7; i++) sim.step(1 / 30); } return; }
  water(); R.clear(); R.render(bgScene, cam);
  let act = false;
  if (mode === 'home') {
    const a = rectOf(S.hero), b = rectOf(S.evo), k = ss(evoTop - vh * 0.75, evoTop, y); A.hero.frame(dt, k >= 1 ? b : mix(a, b, k));
    A.pet.frame(dt, rectOf(S.pet));
    const ra = rectOf(S.ma), rb = rectOf(S.pa), rk = rectOf(S.kid); let q = 0;
    if (mating) { const m = mating; m.t += dt; q = ss(0, 0.9, m.t) * (1 - ss(1.25, 2.2, m.t)); if (m.t > 1.05 && !m.done) { m.done = 1; A.kid.set(kid.genes, 0, 0); A.kid.anim = { t: 0, genes: kid.genes, swapped: true, last: -1, from: 0 }; A.kid.pv += 9; burst(rk.left + rk.width / 2, rk.top + rk.height / 2, 34, 1.5); sfx.chord(); born(); } if (m.t > 2.3) mating = null; const th = m.t * 5; A.ma.off = [Math.cos(th) * 0.5 * q, Math.sin(th) * 0.4 * q]; A.pa.off = [-Math.cos(th) * 0.5 * q, -Math.sin(th) * 0.4 * q]; A.ma.sc = A.pa.sc = 1 - q * 0.45; }
    A.ma.frame(dt, mix(ra, rk, q * 0.86)); A.pa.frame(dt, mix(rb, rk, q * 0.86)); A.kid.sc = kid && (!mating || mating.done) ? 1 : 0.42 * (1 - q); A.kid.frame(dt, rk);
    A.view.c && (A.view.c.mesh.visible = false);
    const lr = rectOf($('#light')); if (lr.top < chh && lr.bottom > 0) { act = true; world(dt, lr); }
  } else { for (const n in A) if (n !== 'view') A[n].c.mesh.visible = false; if (mode === 'tree') { A.view.frame(dt, rectOf(S.view)); for (let i = 0; i < 1; i++) sim.step(Math.min(dt, 1 / 30)); drawTree(); } else { A.view.c && (A.view.c.mesh.visible = false); act = true; world(dt, { top: 0, bottom: chh }); } }
  simOn = act; if (!act && shared.uFlash.value) shared.uFlash.value = 0;
  if (mode !== 'world') { R.clearDepth(); R.render(scene, cam); }
  bubbles(dt, dy, mode === 'home' ? 1.5 + 5 * ss(0.12, 0.2, evoP) * (1 - ss(0.5, 0.9, evoP)) : 1.4); R.render(bubScene, cam);
  if ((stat += dt) > 0.2) { stat = 0; stats(); line(); kindLine(); }
}
function stats() { $$('[data-alive]').forEach((e) => (e.textContent = sim.list.length)); $('[data-kinds]').textContent = sim.kinds; $('[data-myr]').textContent = Math.floor(sim.t).toLocaleString('en-US'); }

if (glOK) {
  R.setClearColor('#0b3a4d', 1);
  A = { hero: new Actor(HERO, S.hero, { morph: 0, grow: 0, fill: 0.93 }), pet: new Actor(petG, S.pet, { deep: 0.35, fill: 1.02 }), ma: new Actor(genesFrom($('#wa').value), S.ma, { yaw: 0.35, deep: 0.35 }), pa: new Actor(genesFrom($('#wb').value), S.pa, { yaw: 2.75, deep: 0.35 }), kid: new Actor(FIRST, S.kid, { morph: 0, grow: 0, deep: 0.35 }), view: new Actor(FIRST, S.view, { deep: 0.4 }) };
}
show(pet, '', true); size(); route(); requestAnimationFrame(frame);
window.__luca = { sim, view, tick, A, get mode() { return mode; } };
