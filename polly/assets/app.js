import { THREE, View, glReady, solo, build, makeStages, loadGLB, exportGLB, stats, setWire, levelFor, LEVELS, RM, rng, hash, normalize } from './mesh3d.js?v=5';
import { COINS, GRAD_MC, MASCOT_GLB, usd, pct, find, fakeId } from './data.js?v=5';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BASE = document.body.dataset.base || './';
const PAGE = document.body.dataset.page;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('polly.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('polly.' + k, JSON.stringify(v)); } catch (e) { } }
};
const GL = glReady();

/* ================= shell ================= */
const LINKS = [['home', '', 'Home'], ['coins', 'coins/', 'Coins'], ['launch', 'launch/', 'Launch'], ['mint', 'mint/', 'Mint NFTs'], ['models', 'models/', 'My models'], ['how', 'how/', 'How it works']];
document.body.insertAdjacentHTML('afterbegin', `
<div class="bgfx" aria-hidden="true"><div class="glow"></div><div class="grid"></div><div class="vig"></div></div>
<a class="sr" href="#main">Skip to content</a>
<header class="hdr"><div class="wrap">
  <a class="logo" href="${BASE}"><img src="${BASE}assets/logo.png" alt="" width="34" height="34"><span>Polly</span></a>
  <nav class="nav" id="nav" aria-label="Main"><span class="pill" aria-hidden="true"></span>${LINKS.map(([k, h, t]) => `<a href="${BASE}${h}"${k === PAGE ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  <div class="hdr-r"><a class="tick" href="${BASE}coin/?c=POLLY"><b>$POLLY</b><span id="tkMc">$412K</span><em id="tkCh">+18.4%</em></a>
  <a class="btn btn-p btn-s" href="${BASE}launch/">Launch a coin</a>
  <button class="menu" aria-label="Open menu" aria-expanded="false" aria-controls="nav"><span></span></button></div>
</div><div class="bar"></div></header>`);
document.body.insertAdjacentHTML('beforeend', `
<footer class="ftr"><div class="wrap">
  <div class="ftr-top"><a class="logo" href="${BASE}"><img src="${BASE}assets/logo.png" alt="" width="34" height="34"><span>Polly</span></a>
  <div class="ftr-links">${LINKS.map(([k, h, t]) => `<a href="${BASE}${h}">${t}</a>`).join('')}</div></div>
  <div class="wordmark" aria-hidden="true">POLLY</div>
  <div class="ftr-b"><p class="note">Example data until launch. Nothing here is financial advice.</p><p class="note">3D models on chain · Solana</p></div>
</div></footer><div class="toast" role="status" aria-live="polite"></div>`);

const hdr = $('.hdr'), nav = $('#nav'), pill = $('.pill', nav), menu = $('.menu');
menu.addEventListener('click', () => { const o = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', o); });
const cur = $('a[aria-current]', nav);
function pillTo(a, on) { if (!a) { pill.style.width = '0'; return; } pill.style.left = a.offsetLeft + 'px'; pill.style.width = a.offsetWidth + 'px'; pill.classList.toggle('on', !!on); }
requestAnimationFrame(() => pillTo(cur, true));
$$('a', nav).forEach(a => a.addEventListener('mouseenter', () => pillTo(a, a === cur)));
nav.addEventListener('mouseleave', () => pillTo(cur, true));
addEventListener('resize', () => pillTo(cur, true));

let tT; const toastEl = $('.toast');
export const toast = m => { toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => toastEl.classList.remove('on'), 3200); };

/* scroll-driven vars: header state, progress bar, grid floor slide */
const root = document.documentElement;
const scrollHooks = [];
function onScroll() {
  const y = scrollY, max = Math.max(1, document.body.scrollHeight - innerHeight);
  hdr.classList.toggle('solid', y > 20);
  root.style.setProperty('--sp', (y / max).toFixed(4));
  root.style.setProperty('--gy', (y * 0.35).toFixed(1) + 'px');
  scrollHooks.forEach(f => f(y));
}
addEventListener('scroll', () => requestAnimationFrame(onScroll), { passive: true });
addEventListener('pointermove', e => { root.style.setProperty('--mx', e.clientX + 'px'); root.style.setProperty('--my', e.clientY + 'px'); }, { passive: true });

/* footer wordmark lights up under the pointer */
const wm = $('.wordmark');
wm.addEventListener('pointermove', e => { const r = wm.getBoundingClientRect(); wm.style.setProperty('--fx', (e.clientX - r.left) / r.width * 100 + '%'); wm.style.setProperty('--fy', (e.clientY - r.top) / r.height * 100 + '%'); });

/* reveal + split headlines + counters */
$$('[data-split]').forEach(el => {
  const walk = n => [...n.childNodes].forEach(c => {
    if (c.nodeType === 3) {
      const f = document.createDocumentFragment();
      c.textContent.split(/(\s+)/).forEach(w => { if (!w) return; if (/^\s+$/.test(w)) { f.append(document.createTextNode(w)); return; } const o = document.createElement('span'); o.className = 'w'; const i = document.createElement('span'); i.textContent = w; o.append(i); f.append(o); });
      c.replaceWith(f);
    } else if (c.nodeType === 1 && c.tagName !== 'BR') walk(c);
  });
  walk(el); el.classList.add('split', 'rv');
});
$$('.split').forEach(el => $$('.w>span', el).forEach((s, i) => s.style.transitionDelay = i * 0.06 + 's'));
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); e.target.dispatchEvent(new Event('reveal')); } }), { threshold: 0.12 });
const observe = () => $$('.rv:not(.in)').forEach(el => io.observe(el));
observe();
const cio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { cio.unobserve(e.target); e.target.dispatchEvent(new Event('count')); } }), { threshold: 0.3 });
$$('[data-count]').forEach(el => cio.observe(el));
$$('[data-count]').forEach(el => el.addEventListener('count', () => {
  const to = +el.dataset.count, pre = el.dataset.pre || '', suf = el.dataset.suf || '', t0 = performance.now(), d = RM ? 1 : 1600;
  const f = now => { const k = clamp((now - t0) / d, 0, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = pre + Math.round(to * e).toLocaleString('en-US') + suf; if (k < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}));
function sectionProgress(el) { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1); }

/* ================= shared 3D helpers ================= */
let mascotPromise = null;
function mascot() {
  if (!mascotPromise) {
    mascotPromise = MASCOT_GLB.includes('__') ? Promise.reject(new Error('no glb')) : loadGLB(MASCOT_GLB);
    mascotPromise.catch(() => { });
  }
  return mascotPromise;
}
const MESH_SPEC = COINS[0];
function model(c, level) {
  const l = level ?? levelFor(c.mc);
  return build(c, l);
}
/* attach a model to a view; POLLY gets the real GLB mascot once it loads */
function show(view, c, level) {
  view.set(model(c, level));
  if (c.shape === 'mascot' && (level ?? levelFor(c.mc)) >= 2) mascot().then(m => { if (view.coin === c && (view.level ?? 2) >= 2) { const k = m.clone(true); k.userData.shared = true; view.set(k); } }).catch(() => { });
  view.coin = c; view.level = level ?? levelFor(c.mc);
}
/* the real GLB mascot, re-tinted for an NFT finish (keeps its eye texture) */
function tintedMascot(m, spec, level) {
  const k = m.clone(true);
  const F = { clay: [0.75, 0], glass: [0.12, 0.25], chrome: [0.18, 1], gold: [0.15, 1] }[spec.style] || [0.2, 0.4];
  k.traverse(n => { if (n.isMesh) n.material = [].concat(n.material).map(o => { const c = o.clone(); c.color = new THREE.Color(spec.style === 'gold' ? '#f3c35a' : spec.color).lerp(new THREE.Color('#ffffff'), spec.style === 'clay' ? 0.15 : 0.35); c.roughness = F[0]; c.metalness = F[1]; return c; }); if (n.isMesh && n.material.length === 1) n.material = n.material[0]; });
  const g = new THREE.Group(); g.add(k); normalize(k, 2);
  if (level === 3) { const h = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.02, 8, 120), new THREE.MeshBasicMaterial({ color: 0xf3c35a })); h.rotation.x = Math.PI / 2.3; g.add(h); }
  g.userData.shared = true; return g;
}
function put(view, spec, level) {
  view.set(build(spec, level)); const tok = (view._tok = (view._tok || 0) + 1);
  if (spec.shape === 'mascot' && level >= 2) mascot().then(m => { if (view._tok === tok) view.set(tintedMascot(m, spec, level)); }).catch(() => { });
}
const lvBadge = l => `<span class="badge ${l >= 3 ? 'l3' : l >= 2 ? 'l2' : ''}">LV${l} · ${LEVELS[l].name}</span>`;
const stBadge = s => s === 'Bitcoin' ? '<span class="badge btc">₿ On chain</span>' : '<span class="badge ar">Arweave</span>';
function card(c) {
  const l = levelFor(c.mc), w = clamp(c.mc / GRAD_MC * 100, 2, 100);
  return `<a class="ccard" href="${BASE}coin/?c=${c.ticker}" data-t="${c.ticker}">
    <div class="v" data-view>${''}<span class="lv">${lvBadge(l)}</span><span class="st">${stBadge(c.store)}</span></div>
    <div class="b"><div class="row"><h4>${esc(c.name)}</h4><span class="ch ${c.ch >= 0 ? 'up' : 'dn'}">${pct(c.ch)}</span></div>
    <div class="row" style="margin-top:8px"><span class="tk">$${c.ticker} · ${c.age}</span><span class="mc">${usd(c.mc)}</span></div>
    <div class="prog" title="${w >= 100 ? 'Graduated' : Math.round(w) + '% to graduation'}"><i style="--w:${w}%"></i></div></div></a>`;
}
function mountCards(scope, opts = {}) {
  $$('.ccard', scope).forEach(a => {
    const c = find(a.dataset.t), el = $('[data-view]', a);
    if (!GL || !c) return;
    const v = new View(el, Object.assign({ drag: false, spin: 0.5, size: 2, dist: 4.6, tilt: 0.12 }, opts));
    show(v, c);
    a.addEventListener('mouseenter', () => v.vel = 4);
  });
}

/* ================= pages ================= */
const pages = {
  home() {
    /* hero: mascot follows the pointer, orbiting coins, scroll spins it away */
    const hv = $('.hero-view');
    if (GL && hv) {
      const v = new View(hv, { follow: 1, spin: 0.22, size: 1.9, dist: 6.2, tilt: 0.05, startRot: -0.35 });
      show(v, MESH_SPEC, 2);
      const ring = new THREE.Group(); ring.rotation.set(0.42, 0, -0.12); v.scene.add(ring);
      const orb = ['CHROME', 'FROGT', 'SHROOM', 'SHOT', 'FACET', 'QUACK'].map(find);
      orb.forEach((c, i) => {
        const m = model(c, 2); normalize(m, 0.34); const g = new THREE.Group(); g.add(m);
        const a = i / orb.length * Math.PI * 2; g.position.set(Math.cos(a) * 1.65, 0, Math.sin(a) * 1.65); g.userData.spin = 0.6 + i * 0.1; ring.add(g);
      });
      let hp = 0;
      scrollHooks.push(y => { hp = clamp(y / innerHeight, 0, 1.2); });
      v.onFrame = (dt, t) => {
        ring.rotation.y += dt * (0.25 + hp * 1.5) * (RM ? 0.2 : 1);
        ring.children.forEach(g => { g.rotation.y += dt * g.userData.spin; g.position.y = Math.sin(t * 1.3 + g.position.x) * 0.12; });
        v.extraY = hp * 3.2; v.extraX = hp * 0.4;
        const s = 1 - hp * 0.22; v.root.scale.setScalar(s); ring.scale.setScalar(1 + hp * 0.5);
        v.root.position.y = hp * 0.5;
      };
      hv.addEventListener('click', () => { v.vel = 9; });
    }
    $('.hero-copy').style.setProperty('--hp', 0);
    scrollHooks.push(y => { const p = clamp(y / innerHeight, 0, 1); $('.hero-copy').style.opacity = 1 - p * 1.3; $('.hero-copy').style.transform = `translateY(${p * -80}px)`; });

    /* marquee */
    const mq = $('.marq-t');
    if (mq) { const items = COINS.slice(0, 14).map(c => `<span><b>$${c.ticker}</b>${usd(c.mc)} <em class="${c.ch >= 0 ? 'up' : 'dn'}" style="font-style:normal">${pct(c.ch)}</em></span>`).join(''); mq.innerHTML = items + items; }

    /* pinned story: image -> points -> wire -> solid -> blocks */
    const story = $('.story'), sStage = $('.story-stage .v'), steps = $$('.steps li');
    if (story && sStage) {
      let sv = null, stages = null;
      const names = ['IMAGE', 'POINTS', 'WIREFRAME', 'RENDER', 'ON CHAIN'];
      const make = src => { normalize(src, 2.1); const s = makeStages(src); s.userData.shared = true; sv.set(s, false); stages = s; const st = stats(src); $('#sTris').textContent = st.tris.toLocaleString('en-US') + ' tris'; };
      if (GL) {
        sv = new View(sStage, { drag: false, spin: 0.3, size: 2.1, dist: 4.5, tilt: 0.08 });
        make(build(MESH_SPEC, 2));
        mascot().then(m => make(m.clone(true))).catch(() => { });
      }
      const img = $('.story-img');
      let sp = 0;
      const upd = () => {
        const p = sectionProgress(story); sp = p;
        const s = p * 4.6 - 0.75;
        story.style.setProperty('--p', p.toFixed(3));
        img.style.setProperty('--io', clamp(-s * 1.6, 0, 1).toFixed(3));
        img.style.setProperty('--scan', (clamp(p / 0.16, 0, 1) * 100).toFixed(1) + '%');
        const idx = s < -0.35 ? 0 : s < 0.5 ? 1 : s < 1.5 ? 2 : s < 2.5 ? 3 : 4;
        steps.forEach((li, i) => li.classList.toggle('on', i === idx));
        $('#sName').textContent = names[idx];
        if (sv) sv.extraY = p * 4;
        if (stages) stages.userData.set(s, performance.now() / 1000);
      };
      scrollHooks.push(upd); upd();
      if (sv) sv.onFrame = (dt, t) => { if (stages) stages.userData.set(sp * 4.6 - 0.75, t); };
    }

    /* try it: type a ticker */
    const tIn = $('#tryIn'), tv = $('.try-stage .v');
    if (tIn) {
      let shape = 'coin', v = GL ? new View(tv, { spin: 0.6, size: 2.1, dist: 4.6, tilt: 0.1 }) : null;
      const shapes = ['coin', 'blob', 'cat', 'frog', 'ghost', 'crystal', 'rocket', 'duck', 'mush'];
      $('.shapes').innerHTML = shapes.map(s => `<button type="button" aria-pressed="${s === shape}" data-s="${s}">${s === 'mush' ? 'shroom' : s}</button>`).join('');
      const pal = ['#3fe0c0', '#ff7ab8', '#ffd23f', '#a78bff', '#5aa9ff', '#ff7a3d', '#b6f23a', '#e8eef3'];
      const styles = ['glass', 'chrome', 'clay'];
      let tmr;
      const go = () => {
        const tk = (tIn.value || 'POLLY').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'POLLY';
        const h = hash(tk);
        const spec = { name: tk, ticker: tk, shape, color: pal[h % pal.length], style: styles[(h >> 3) % 3] };
        const obj = build(spec, 2); const st = stats(obj);
        if (v) { v.set(obj); v.vel = 6; }
        $('#mTris').textContent = st.tris.toLocaleString('en-US');
        $('#mKb').textContent = st.kb + ' KB';
        $('#mCost').textContent = '~$' + Math.max(1, Math.round(st.kb * 1000 / 4 * 3 * 100000 / 1e8));
        $('#tryTag').innerHTML = `<span class="badge l2">$${esc(tk)} · ${spec.style}</span>`;
      };
      tIn.addEventListener('input', () => { tIn.value = tIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); clearTimeout(tmr); tmr = setTimeout(go, 90); });
      $('.shapes').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; shape = b.dataset.s; $$('.shapes button').forEach(x => x.setAttribute('aria-pressed', x === b)); go(); });
      go();
    }

    /* trending rail slides sideways with scroll */
    const rail = $('.rail'), railSec = $('#trending');
    if (rail) {
      rail.innerHTML = COINS.slice(0, 10).map(card).join('');
      mountCards(rail);
      scrollHooks.push(() => {
        const r = railSec.getBoundingClientRect(), p = clamp((innerHeight - r.top) / (innerHeight + r.height), 0, 1);
        const span = Math.max(0, rail.scrollWidth - innerWidth + 48);
        rail.style.transform = `translateX(${-p * span}px)`;
      });
    }

    /* pick from three */
    const three = $('#threeHome');
    if (three) {
      const base = find('CHROME');
      const vars = [{ label: 'Chrome', spec: { ...base, style: 'chrome' } }, { label: 'Glass', spec: { ...base, style: 'glass', color: '#9fd8ff' } }, { label: 'Token', spec: { ...base, shape: 'coin', color: '#c9d3db' } }];
      three.innerHTML = vars.map((x, i) => `<button class="pick rv d${i}" type="button" aria-pressed="${i === 0}"><span class="ck" aria-hidden="true">✓</span><div class="v"></div><div class="f"><b>${x.label}</b><span>${stats(build(x.spec, 2)).tris.toLocaleString('en-US')} tris</span></div></button>`).join('');
      $$('.pick', three).forEach((b, i) => {
        if (GL) { const v = new View($('.v', b), { drag: false, spin: 0.45 + i * 0.1, size: 2, dist: 4.6 }); v.set(build(vars[i].spec, 2)); b.addEventListener('mouseenter', () => v.vel = 5); }
        b.addEventListener('click', () => { $$('.pick', three).forEach(x => x.setAttribute('aria-pressed', x === b)); toast(`${vars[i].label} picked. That's the one that goes on chain.`); });
      });
      observe();
    }

    /* levels: scroll scrubs the slider until you grab it */
    const lvSec = $('#levels'), rng_ = $('#lvRange');
    if (lvSec) {
      const spec = find('SHROOM');
      const v = GL ? new View($('.lv-stage .v'), { spin: 0.4, size: 2.1, dist: 4.5 }) : null;
      let curL = -1, touched = false;
      const ticks = $$('.lv-ticks button');
      const setMc = mc => {
        const l = levelFor(mc);
        $('#lvMc').textContent = usd(mc);
        if (l !== curL) { curL = l; if (v) { v.set(build(spec, l)); v.vel = 5; } $('.lv-stage .big').textContent = LEVELS[l].name; ticks.forEach((b, i) => b.setAttribute('aria-pressed', i === l)); }
      };
      rng_.addEventListener('input', () => { touched = true; setMc(+rng_.value * 1000); });
      ticks.forEach((b, i) => b.addEventListener('click', () => { touched = true; const mc = LEVELS[i].mc; rng_.value = mc / 1000; setMc(mc); }));
      scrollHooks.push(() => {
        if (touched) return;
        const r = lvSec.getBoundingClientRect(), p = clamp((innerHeight * 0.85 - r.top) / (r.height * 0.9), 0, 1);
        rng_.value = Math.round(p * 300); setMc(+rng_.value * 1000);
      });
      setMc(0);
    }
    onScroll();
  },

  coins() {
    const grid = $('#grid'), q = $('#q'), sort = $('#sort');
    let filter = 'all';
    const K = { all: () => true, trending: c => c.ch > 10, new: c => /m$|^[1-9]h$/.test(c.age), grad: c => c.mc >= GRAD_MC * 0.6 && c.mc < GRAD_MC * 4, btc: c => c.store === 'Bitcoin', ar: c => c.store === 'Arweave' };
    const S = { mc: (a, b) => b.mc - a.mc, ch: (a, b) => b.ch - a.ch, holders: (a, b) => b.holders - a.holders, vol: (a, b) => b.vol - a.vol };
    const mine = store.get('mine', []);
    const all = [...mine.map(m => ({ ...m, mine: true })), ...COINS];
    const render = () => {
      const term = q.value.trim().toLowerCase();
      const list = all.filter(K[filter]).filter(c => !term || c.name.toLowerCase().includes(term) || c.ticker.toLowerCase().includes(term)).sort(S[sort.value]);
      grid.innerHTML = list.length ? list.map(card).join('') : '<p class="empty">No coins match that. Try another name or filter.</p>';
      $$('.ccard', grid).forEach(a => { const c = all.find(x => x.ticker === a.dataset.t); if (GL && c) { const v = new View($('[data-view]', a), { drag: false, spin: 0.5, size: 2, dist: 4.6 }); show(v, c); a.addEventListener('mouseenter', () => v.vel = 4); } });
      $('#count').textContent = list.length + ' coins';
    };
    $('.seg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.f; $$('.seg button').forEach(x => x.setAttribute('aria-pressed', x === b)); render(); });
    q.addEventListener('input', render); sort.addEventListener('change', render);
    render();
    const tot = COINS.reduce((a, c) => a + c.mc, 0), vol = COINS.reduce((a, c) => a + c.vol, 0);
    $('#kCoins').textContent = all.length; $('#kMc').textContent = usd(tot); $('#kVol').textContent = usd(vol); $('#kBtc').textContent = COINS.filter(c => c.store === 'Bitcoin').length;
    // live jitter
    setInterval(() => {
      const c = COINS[Math.floor(Math.random() * COINS.length)]; const d = (Math.random() - 0.42) * 0.04;
      c.mc = Math.max(1000, Math.round(c.mc * (1 + d))); c.ch = +(c.ch + d * 100).toFixed(1);
      const a = $(`.ccard[data-t="${c.ticker}"]`, grid); if (!a) return;
      $('.mc', a).textContent = usd(c.mc); const ch = $('.ch', a); ch.textContent = pct(c.ch); ch.className = 'ch ' + (c.ch >= 0 ? 'up' : 'dn');
      $('.prog i', a).style.setProperty('--w', clamp(c.mc / GRAD_MC * 100, 2, 100) + '%');
      a.animate([{ borderColor: d >= 0 ? '#3fe0c0' : '#ff6b78' }, { borderColor: '#182629' }], { duration: 900 });
    }, 1800);
  },

  coin() {
    const qs = new URLSearchParams(location.search).get('c');
    const mine = store.get('mine', []);
    const c = find(qs) || mine.find(m => m.ticker === (qs || '').toUpperCase()) || COINS[0];
    document.title = `${c.name} ($${c.ticker}) · Polly`;
    const L = levelFor(c.mc), supply = 1e9, price = c.mc / supply;
    $('#cName').textContent = c.name; $('#cTk').textContent = `$${c.ticker} · by ${c.dev || 'you'} · ${c.age || 'just now'}`;
    $('#cDesc').textContent = c.desc || '';
    $('#cMc').textContent = usd(c.mc); const ch = $('#cCh'); ch.textContent = pct(c.ch || 0); ch.className = (c.ch || 0) >= 0 ? 'up mono' : 'dn mono';
    $('#cVol').textContent = usd(c.vol || 0); $('#cHold').textContent = (c.holders || 1).toLocaleString('en-US'); $('#cLv').innerHTML = lvBadge(L);
    $('#cSt').innerHTML = stBadge(c.store);
    const w = clamp(c.mc / GRAD_MC * 100, 0, 100);
    $('#bondP').style.setProperty('--w', w + '%'); $('#bondT').textContent = w >= 100 ? 'Graduated' : Math.round(w) + '% to graduation';
    $('#bondN').textContent = w >= 100 ? usd(c.mc) : usd(GRAD_MC - c.mc) + ' left';

    /* viewer */
    const vEl = $('#viewer .v'), viewer = $('#viewer');
    let v = null, wire = false, auto = true, lvl = L;
    const refresh = () => { if (!v) return; show(v, c, lvl); setTimeout(() => { if (wire && v.obj) setWire(v.obj, true); }, 0); const st = stats(build(c, lvl)); $('#sTri').textContent = st.tris.toLocaleString('en-US'); $('#sKb').textContent = st.kb + ' KB'; };
    if (GL) { v = new View(vEl, { spin: 0.35, size: 2.2, dist: 4.5, follow: 0.4 }); }
    const chips = $('#lvChips');
    chips.innerHTML = LEVELS.map((x, i) => `<button class="ib" type="button" aria-pressed="${i === L}" data-l="${i}" title="Preview level ${i}">LV${i}</button>`).join('');
    chips.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; lvl = +b.dataset.l; $$('button', chips).forEach(x => x.setAttribute('aria-pressed', x === b)); refresh(); if (lvl > L) toast(`Preview: unlocks at ${usd(LEVELS[lvl].mc)} market cap`); });
    $('#tAuto').addEventListener('click', e => { auto = !auto; e.currentTarget.setAttribute('aria-pressed', auto); if (v) v.o.spin = auto ? 0.35 : 0; });
    $('#tWire').addEventListener('click', e => { wire = !wire; e.currentTarget.setAttribute('aria-pressed', wire); if (v && v.obj) setWire(v.obj, wire); });
    $('#tFull').addEventListener('click', () => { const on = viewer.classList.toggle('full'); document.body.style.overflow = on ? 'hidden' : ''; solo(on ? v : null); $('#tFull').textContent = on ? 'Close' : 'Full screen'; });
    addEventListener('keydown', e => { if (e.key === 'Escape' && viewer.classList.contains('full')) $('#tFull').click(); });
    $('#tGlb').addEventListener('click', async () => { if (!v || !v.obj) return; const n = await exportGLB(v.obj, `${c.ticker.toLowerCase()}-lv${lvl}.glb`); toast(`Downloaded ${c.ticker}.glb · ${Math.round(n / 1024)} KB`); });
    refresh();
    const av = $('.ctitle .av'); if (GL) { const a = new View(av, { drag: false, spin: 0.8, size: 2, dist: 4.4 }); show(a, c); }

    /* specs */
    const id = fakeId(c.ticker + c.name);
    $('#sStore').textContent = c.store === 'Bitcoin' ? 'Bitcoin inscription' : 'Arweave';
    $('#sId').textContent = c.store === 'Bitcoin' ? id.slice(0, 64) + 'i0' : id.slice(0, 43);
    $('#sLv').textContent = `LV${L} ${LEVELS[L].name}` + (L < 3 ? ` · next at ${usd(LEVELS[L + 1].mc)}` : '');

    /* trade box */
    let side = 'buy';
    const amt = $('#amt'), SOL = 180;
    const recv = () => { const a = +amt.value || 0; $('#recv').textContent = side === 'buy' ? Math.round(a * SOL / price).toLocaleString('en-US') + ' ' + c.ticker : (a * price / SOL).toFixed(4) + ' SOL'; };
    $('.tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; side = b.dataset.side; $$('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b)); $('.tabs').classList.toggle('sell', side === 'sell'); $('#unit').textContent = side === 'buy' ? 'SOL' : c.ticker; $('#tradeBtn').textContent = side === 'buy' ? `Buy $${c.ticker}` : `Sell $${c.ticker}`; amt.value = side === 'buy' ? '0.5' : '1000000'; $('.quick').innerHTML = (side === 'buy' ? ['0.1', '0.5', '1', '5'] : ['25%', '50%', '75%', '100%']).map(x => `<button type="button">${x}</button>`).join(''); recv(); });
    $('.quick').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; amt.value = side === 'buy' ? b.textContent : Math.round(4e6 * parseInt(b.textContent) / 100); recv(); });
    amt.addEventListener('input', recv); recv();
    $('#tradeBtn').addEventListener('click', () => toast('Trading opens at launch. Connect a wallet then.'));

    /* chart */
    const cv = $('#chart canvas'), tip = $('#chart .tip');
    let series = [];
    const gen = (n, vol) => { const R = rng(c.ticker + n); let p = price * 0.25; const out = []; for (let i = 0; i < n; i++) { p *= 1 + (R() - 0.46) * vol; out.push(p); } const k = price / out[n - 1]; return out.map(x => x * k); };
    const draw = (hover = -1) => {
      const dpr = Math.min(2, devicePixelRatio), W = cv.clientWidth, H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
      const x = cv.getContext('2d'); x.scale(dpr, dpr);
      const mn = Math.min(...series), mx = Math.max(...series), pad = 12;
      const X = i => pad + i / (series.length - 1) * (W - pad * 2), Y = p => pad + (1 - (p - mn) / (mx - mn || 1)) * (H - pad * 2 - 18);
      x.strokeStyle = '#182629'; x.lineWidth = 1; for (let i = 0; i < 4; i++) { const yy = pad + i * (H - pad * 2 - 18) / 3; x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke(); }
      const up = series[series.length - 1] >= series[0], col = up ? '#3fe0c0' : '#ff6b78';
      const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, up ? 'rgba(63,224,192,.28)' : 'rgba(255,107,120,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.beginPath(); series.forEach((p, i) => i ? x.lineTo(X(i), Y(p)) : x.moveTo(X(i), Y(p))); x.lineTo(X(series.length - 1), H); x.lineTo(X(0), H); x.fillStyle = gr; x.fill();
      x.beginPath(); series.forEach((p, i) => i ? x.lineTo(X(i), Y(p)) : x.moveTo(X(i), Y(p))); x.strokeStyle = col; x.lineWidth = 2; x.stroke();
      const li = series.length - 1; x.fillStyle = col; x.beginPath(); x.arc(X(li), Y(series[li]), 4, 0, 7); x.fill();
      if (hover >= 0) { x.strokeStyle = '#71878a'; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(X(hover), 0); x.lineTo(X(hover), H); x.stroke(); x.setLineDash([]); x.fillStyle = '#ecf6f4'; x.beginPath(); x.arc(X(hover), Y(series[hover]), 5, 0, 7); x.fill(); }
      return { X, Y };
    };
    const setTf = tf => { series = gen({ '1H': 60, '6H': 90, '1D': 120, 'All': 160 }[tf], { '1H': 0.02, '6H': 0.035, '1D': 0.05, 'All': 0.08 }[tf]); draw(); };
    $('#tf').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#tf button').forEach(x => x.setAttribute('aria-pressed', x === b)); setTf(b.textContent); });
    cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); const i = clamp(Math.round((e.clientX - r.left - 12) / (r.width - 24) * (series.length - 1)), 0, series.length - 1); const { X, Y } = draw(i); tip.style.opacity = 1; tip.textContent = `MC ${usd(series[i] * supply)}`; tip.style.left = clamp(X(i) + 10, 0, r.width - 120) + 'px'; tip.style.top = clamp(Y(series[i]) - 40, 0, r.height - 30) + 'px'; });
    cv.addEventListener('pointerleave', () => { tip.style.opacity = 0; draw(); });
    addEventListener('resize', () => draw());
    setTf('1D');

    /* trades + holders */
    const feed = $('#feed');
    const R = rng(c.ticker);
    const wal = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz123456789'; let s = ''; for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)]; return s + '…' + a[Math.floor(Math.random() * a.length)] + a[Math.floor(Math.random() * a.length)]; };
    const row = (fresh) => { const b = Math.random() > 0.38, s = +(Math.random() * (b ? 2.5 : 1.8) + 0.05).toFixed(2); return `<li class="${fresh ? 'new' : ''}"><span class="side ${b ? 'b' : 's'}">${b ? 'BUY' : 'SELL'}</span><span class="w">${wal()}</span><span>${s} SOL</span><span class="t">${fresh ? 'now' : Math.floor(Math.random() * 59 + 1) + 'm'}</span></li>`; };
    feed.innerHTML = Array.from({ length: 12 }, () => row(false)).join('');
    setInterval(() => { feed.insertAdjacentHTML('afterbegin', row(true)); if (feed.children.length > 30) feed.lastElementChild.remove(); }, 2600);
    let left = 100; const hs = [{ n: 'Bonding curve', p: Math.max(4, 100 - w) }];
    left -= hs[0].p; for (let i = 0; i < 9; i++) { const p = +(left * (0.18 + R() * 0.12)).toFixed(2); hs.push({ n: wal(), p }); left -= p; }
    $('#hold').innerHTML = hs.map((h, i) => `<li><span class="note">${i + 1}</span><span><span style="display:flex;justify-content:space-between;margin-bottom:6px"><span>${h.n}</span></span><span class="bar"><i style="width:${Math.min(100, h.p * 1.4)}%"></i></span></span><span style="text-align:right">${h.p.toFixed(1)}%</span></li>`).join('');
    $('.ptabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('.ptabs button').forEach(x => x.setAttribute('aria-selected', x === b)); $$('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.p); });
  },

  launch() {
    const f = { name: $('#fName'), ticker: $('#fTk'), desc: $('#fDesc'), file: $('#fFile') };
    const state = { img: null, imgUrl: null, colors: ['#3fe0c0', '#a78bff', '#c9d3db'], picked: 0, store: 'Arweave', level: true, seed: 0, variants: [] };
    let pv = GL ? new View($('.pv .v'), { spin: 0.5, size: 2.1, dist: 4.5, follow: 0.3 }) : null;
    const tk = () => (f.ticker.value || 'COIN').toUpperCase();
    const nm = () => f.name.value.trim() || 'Your coin';
    const curSpec = () => state.variants[state.picked] || { name: nm(), ticker: tk(), shape: 'coin', color: state.colors[0], style: 'chrome', img: state.img };
    const updPreview = () => {
      $('#pvName').textContent = nm(); $('#pvTk').textContent = '$' + tk();
      const spec = curSpec(); spec.name = nm(); spec.ticker = tk();
      if (pv) pv.set(build(spec, 2));
      const st = stats(build(spec, 2));
      $('#pvShape').textContent = state.variants.length ? ['Character', 'Crystal', 'Token'][state.picked] : 'Not generated yet';
      $('#pvTris').textContent = st.tris.toLocaleString('en-US');
      $('#pvStore').textContent = state.store === 'Bitcoin' ? 'Bitcoin inscription' : 'Arweave';
      $('#pvCost').textContent = state.store === 'Bitcoin' ? `~${(0.02 + st.kb * 0.0021).toFixed(3)} SOL` : '~0.02 SOL';
      $('#pvLv').textContent = state.level ? 'On' : 'Off';
      steps();
    };
    const steps = () => {
      const s1 = f.name.value.trim() && f.ticker.value.trim(), s2 = state.variants.length > 0;
      const sp = $$('.stepper span');
      sp[0].className = s1 ? 'done' : 'on'; sp[1].className = s2 ? 'done' : s1 ? 'on' : ''; sp[2].className = s2 ? 'on' : ''; sp[3].className = s2 ? 'on' : '';
      $('#c2').classList.toggle('locked', !s1); $('#c3').classList.toggle('locked', !s2);
      $('#goBtn').disabled = !(s1 && s2);
      $('#goBtn').textContent = !s1 ? 'Add a name and ticker' : !s2 ? 'Generate your models' : `Launch $${tk()}`;
    };
    f.ticker.addEventListener('input', () => { f.ticker.value = f.ticker.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10); updPreview(); });
    f.name.addEventListener('input', updPreview);

    /* image upload: read colors to tint the models */
    const drop = $('.drop');
    const readImg = file => {
      if (!file || !file.type.startsWith('image/')) { toast('That file isn’t an image. Try a PNG, JPG or GIF.'); return; }
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => {
        state.img = im; state.imgUrl = url;
        $('.drop .th').innerHTML = `<img src="${url}" alt="Your coin image">`; $('.drop b').textContent = file.name.slice(0, 40);
        const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 24, 24);
        const d = x.getImageData(0, 0, 24, 24).data, px = [];
        for (let i = 0; i < d.length; i += 4) { const col = new THREE.Color(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255); const hsl = {}; col.getHSL(hsl); px.push({ col, s: hsl.s * (1 - Math.abs(hsl.l - 0.5) * 1.6), l: hsl.l }); }
        px.sort((a, b) => b.s - a.s);
        const avg = new THREE.Color(); px.forEach(p => avg.add(p.col)); avg.multiplyScalar(1 / px.length);
        state.colors = ['#' + px[0].col.getHexString(), '#' + (px[Math.floor(px.length * 0.15)] || px[0]).col.getHexString(), '#' + avg.getHexString()];
        $('#scanImg').src = url;
        if (state.variants.length) generate(); else updPreview();
      };
      im.src = url;
    };
    f.file.addEventListener('change', () => readImg(f.file.files[0]));
    ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => readImg(e.dataTransfer.files[0]));
    drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.file.click(); } });

    /* generate three models */
    const holder = $('#three');
    const charShapes = ['blob', 'cat', 'frog', 'ghost', 'duck', 'mush'];
    const generate = () => {
      const h = hash(tk() + nm()) + state.seed;
      const ch = charShapes[h % charShapes.length];
      state.variants = [
        { name: nm(), ticker: tk(), shape: ch, color: state.colors[0], style: 'glass', seed: state.seed },
        { name: nm(), ticker: tk(), shape: (h >> 2) % 2 ? 'crystal' : 'gem', color: state.colors[1], style: 'chrome', seed: state.seed },
        { name: nm(), ticker: tk(), shape: 'coin', color: state.colors[2], style: 'chrome', img: state.img, seed: state.seed }
      ];
      state.picked = 0;
      holder.innerHTML = state.variants.map((s, i) => `<button class="pick" type="button" aria-pressed="${i === 0}"><span class="ck" aria-hidden="true">✓</span><div class="v"></div><div class="f"><b>${['Character', 'Crystal', 'Token'][i]}</b><span>${stats(build(s, 2)).tris.toLocaleString('en-US')} tris</span></div></button>`).join('');
      $$('.pick', holder).forEach((b, i) => {
        if (GL) { const v = new View($('.v', b), { spin: 0.6, size: 2, dist: 4.6 }); v.set(build(state.variants[i], 2)); v.vel = 8; }
        b.addEventListener('click', () => { state.picked = i; $$('.pick', holder).forEach(x => x.setAttribute('aria-pressed', x === b)); updPreview(); if (pv) pv.vel = 7; });
      });
      $('#regen').hidden = false;
      updPreview();
    };
    $('#genBtn').addEventListener('click', () => {
      const scan = $('.scan');
      $('#scanImg').src = state.imgUrl || BASE + 'assets/mascot.jpg';
      scan.classList.add('on'); holder.innerHTML = ''; $('#genBtn').disabled = true;
      const lbl = $('.scan .lbl'), msgs = ['Reading depth…', 'Building triangles…', 'Baking textures…'];
      let i = 0; lbl.textContent = msgs[0];
      const t = setInterval(() => { i++; if (i < msgs.length) lbl.textContent = msgs[i]; }, 650);
      setTimeout(() => { clearInterval(t); scan.classList.remove('on'); $('#genBtn').disabled = false; $('#genBtn').textContent = 'Generate again'; generate(); toast('3 models ready. Pick one.'); }, RM ? 300 : 2000);
    });
    $('#regen').addEventListener('click', () => { state.seed++; generate(); toast('New set of 3.'); });

    /* storage + level */
    $$('.tier').forEach(b => b.addEventListener('click', () => { state.store = b.dataset.s; $$('.tier').forEach(x => x.setAttribute('aria-pressed', x === b)); updPreview(); }));
    $('#lvSw').addEventListener('click', e => { state.level = !state.level; e.currentTarget.setAttribute('aria-checked', state.level); updPreview(); });

    /* launch (demo) */
    let ov3 = null;
    $('#goBtn').addEventListener('click', () => {
      const ov = $('.overlay'), li = $$('.ov-steps li'); ov.classList.add('on');
      $('.ov-box h3').textContent = 'Launching $' + tk(); $('#ovDone').hidden = true;
      if (GL && !ov3) ov3 = new View($('.ov-box .v'), { drag: false, spin: 2, size: 1.9, dist: 4.4 }); if (ov3) { ov3.set(build(curSpec(), 0)); solo(ov3); }
      li.forEach(x => x.className = '');
      const run = i => {
        if (i > 0) li[i - 1].className = 'done';
        if (ov3) ov3.set(build(curSpec(), Math.min(3, i)));
        if (i >= li.length) {
          const spec = curSpec();
          const mine = store.get('mine', []);
          mine.unshift({ name: nm(), ticker: tk(), shape: spec.shape, color: spec.color, style: spec.style, mc: 0, ch: 0, vol: 0, holders: 1, age: 'now', store: state.store, dev: 'you', desc: f.desc.value.trim() });
          store.set('mine', mine.slice(0, 12));
          $('.ov-box h3').textContent = '$' + tk() + ' is live (demo)'; $('#ovDone').hidden = false; $('#ovCoin').href = `${BASE}coin/?c=${tk()}`;
          return;
        }
        li[i].className = 'on'; setTimeout(() => run(i + 1), RM ? 200 : 900);
      };
      run(0);
    });
    $('#ovClose').addEventListener('click', () => { $('.overlay').classList.remove('on'); solo(null); });
    updPreview();
  },

  models() {
    const box = $('#vault');
    const demo = ['CHROME', 'FROGT', 'SHARD'].map(find).map(c => ({ ...c, demo: true }));
    const viewerWrap = $('#mviewer');
    let big = null, bigWire = false;
    const open = c => {
      viewerWrap.hidden = false; viewerWrap.classList.add('full'); document.body.style.overflow = 'hidden';
      $('#mvName').textContent = `${c.name} · $${c.ticker}`;
      if (GL) { if (!big) big = new View($('.v', viewerWrap), { spin: 0.3, size: 2.2, dist: 4.4 }); show(big, c); solo(big); }
      bigWire = false; $('#mvWire').setAttribute('aria-pressed', 'false');
      $('#mvGlb').onclick = async () => { if (big && big.obj) { const n = await exportGLB(big.obj, c.ticker.toLowerCase() + '.glb'); toast(`Downloaded ${c.ticker}.glb · ${Math.round(n / 1024)} KB`); } };
    };
    const close = () => { viewerWrap.hidden = true; viewerWrap.classList.remove('full'); document.body.style.overflow = ''; solo(null); };
    $('#mvClose').addEventListener('click', close);
    addEventListener('keydown', e => { if (e.key === 'Escape' && !viewerWrap.hidden) close(); });
    $('#mvWire').addEventListener('click', e => { bigWire = !bigWire; e.currentTarget.setAttribute('aria-pressed', bigWire); if (big && big.obj) setWire(big.obj, bigWire); });

    const render = () => {
      const connected = store.get('wallet', false);
      if (!connected) {
        box.innerHTML = `<div class="connect rv"><div class="v" id="cv"></div><h3 style="margin-top:10px">Connect to see your models</h3><p class="lead" style="margin:10px auto 0;font-size:16px">Every coin you launch or hold shows up here in 3D.</p><button class="btn btn-p" id="conn" style="margin-top:24px" type="button">Connect wallet</button><div class="slots"><div>Slot 1</div><div>Slot 2</div><div>Slot 3</div></div></div>`;
        if (GL) { const v = new View($('#cv'), { spin: 0.4, size: 2, dist: 4.5 }); show(v, COINS[0], 2); }
        $('#conn').addEventListener('click', () => { store.set('wallet', true); toast('Connected (demo wallet).'); render(); });
        observe(); $('#mHead').textContent = 'Your 3D models'; return;
      }
      const mine = store.get('mine', []);
      const list = [...mine.map(m => ({ ...m, yours: true })), ...demo].slice(0, Math.max(3, mine.length));
      $('#mHead').textContent = mine.length ? `Your ${list.length} models` : 'Your 3 models';
      box.innerHTML = `<div class="tools"><p class="note">${mine.length ? 'Coins you launched plus example holdings.' : 'Example holdings. Launch a coin to add your own.'}</p><button class="btn btn-g btn-s" id="disc" type="button">Disconnect</button></div><div class="vault">${list.map((c, i) => {
        const l = levelFor(c.mc);
        return `<article class="mcard rv d${i % 3}" data-i="${i}"><div class="v"><span class="lv" style="position:absolute;left:12px;top:12px;z-index:4">${lvBadge(l)}</span><span style="position:absolute;right:12px;top:12px;z-index:4">${stBadge(c.store)}</span></div>
        <div class="b"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3>${esc(c.name)}</h3><span class="mono" style="color:var(--dim);font-size:13px">$${esc(c.ticker)}</span></div>
        <p class="note" style="margin-top:6px">${c.yours ? 'Launched by you' : 'Holding · example'} · ${usd(c.mc)}</p>
        <div class="acts"><button class="ib" data-a="view" type="button">View</button><button class="ib" data-a="glb" type="button">Download .glb</button><a class="ib" href="${BASE}coin/?c=${encodeURIComponent(c.ticker)}">Coin page</a></div></div></article>`;
      }).join('')}</div>`;
      $$('.mcard', box).forEach(el => {
        const c = list[+el.dataset.i];
        let v = null; if (GL) { v = new View($('.v', el), { spin: 0.45, size: 2, dist: 4.6 }); show(v, c); }
        el.addEventListener('click', async e => {
          const a = e.target.closest('[data-a]'); if (!a) return;
          if (a.dataset.a === 'view') open(c);
          if (a.dataset.a === 'glb' && v && v.obj) { const n = await exportGLB(v.obj, c.ticker.toLowerCase() + '.glb'); toast(`Downloaded ${c.ticker}.glb · ${Math.round(n / 1024)} KB`); }
        });
      });
      $('#disc').addEventListener('click', () => { store.set('wallet', false); render(); });
      observe();
    };
    render();
  },

  mint() {
    /* Polly Genesis: 1,111 deterministic 3D NFTs, each redeemable for $POLLY */
    const RAR = [
      { n: 'Common', p: 0.65, amt: 250000, styles: ['clay'] },
      { n: 'Uncommon', p: 0.25, amt: 500000, styles: ['glass'] },
      { n: 'Rare', p: 0.09, amt: 1000000, styles: ['chrome'] },
      { n: 'Legend', p: 0.01, amt: 5000000, styles: ['gold'] }
    ];
    const COLORS = [['Mint', '#3fe0c0'], ['Ice', '#9fd8ff'], ['Bubblegum', '#ff7ab8'], ['Sun', '#ffd23f'], ['Violet', '#a78bff'], ['Lime', '#b6f23a'], ['Ember', '#ff7a3d'], ['Pearl', '#e8eef3']];
    const BODIES = [['Polly', 'mascot'], ['Blob', 'blob'], ['Cat', 'cat'], ['Frog', 'frog'], ['Ghost', 'ghost'], ['Duck', 'duck']];
    const nft = id => {
      const R = rng('genesis' + id); const x = R();
      let acc = 0, r = RAR[0]; for (const q of RAR) { acc += q.p; if (x < acc) { r = q; break; } }
      const [cn, col] = COLORS[Math.floor(R() * COLORS.length)], [bn, shape] = BODIES[Math.floor(R() * BODIES.length)];
      return { id, rar: r.n, amt: r.amt, color: cn, body: bn, finish: r.n === 'Legend' ? 'Gold' : r.styles[0][0].toUpperCase() + r.styles[0].slice(1),
        spec: { shape, color: col, style: r.styles[0], ticker: 'POLLY', seed: id }, level: r.n === 'Legend' ? 3 : 2 };
    };
    const fmtM = v => v >= 1e6 ? (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M' : (v / 1e3) + 'K';
    const label = n => `#${String(n.id).padStart(4, '0')}`;

    /* mint box */
    let qty = 1, minted = store.get('genesisMinted', 412);
    const mine = () => store.get('genesis', []);
    const setMinted = () => { $('#minted').textContent = minted.toLocaleString('en-US'); $('#mintProg').style.setProperty('--w', (minted / 1111 * 100).toFixed(1) + '%'); };
    const setQty = d => { qty = clamp(qty + d, 1, 5); $('#qty').textContent = qty; $('#mintBtn').textContent = `Mint ${qty} · ${(qty * 0.3).toFixed(1)} SOL`; };
    $('#qMinus').addEventListener('click', () => setQty(-1)); $('#qPlus').addEventListener('click', () => setQty(1));
    setMinted();

    /* reveal stage */
    const rev = $('.reveal'), rv = GL ? new View($('.v', rev), { spin: 0.5, size: 2, dist: 4.6, follow: 0.4 }) : null;
    const idle = () => { if (rv) { rv.set(build({ shape: 'mascot', color: '#3fe0c0', style: 'glass' }, 0)); } };
    idle();
    const showNft = n => {
      $('#rvNum').textContent = label(n);
      const b = $('#rvRar'); b.textContent = n.rar; b.className = 'badge r-' + n.rar;
      $('#rvTraits').innerHTML = `<dt>Body</dt><dd>${n.body}</dd><dt>Finish</dt><dd>${n.finish}</dd><dt>Color</dt><dd>${n.color}</dd>`;
      $('#rvAmt').textContent = fmtM(n.amt) + ' $POLLY';
      rev.className = 'reveal in r-' + n.rar;
    };
    const wait = ms => new Promise(r => setTimeout(r, RM ? 0 : ms));
    let busy = false;
    $('#mintBtn').addEventListener('click', async () => {
      if (busy) return; if (minted + qty > 1111) { toast('Not that many left. Try fewer.'); return; }
      busy = true; $('#mintBtn').disabled = true;
      const got = [];
      for (let k = 0; k < qty; k++) {
        const n = nft(minted + 1); minted++; got.push(n);
        $('#rvRar').textContent = 'Revealing…'; $('#rvRar').className = 'badge'; $('#rvTraits').innerHTML = ''; $('#rvAmt').textContent = '—'; $('#rvNum').textContent = label(n);
        for (let l = 0; l <= n.level; l++) { if (rv) { put(rv, n.spec, l); rv.vel = 14 - l * 3; } await wait(l === n.level ? 0 : 520); }
        const burst = $('.burst'); burst.style.setProperty('--c', { Common: 'rgba(157,177,174,.35)', Uncommon: 'rgba(63,224,192,.5)', Rare: 'rgba(167,139,255,.55)', Legend: 'rgba(243,195,90,.6)' }[n.rar]);
        burst.classList.remove('go'); void burst.offsetWidth; burst.classList.add('go');
        showNft(n); setMinted();
        await wait(qty > 1 ? 900 : 0);
      }
      store.set('genesis', [...got.map(n => n.id), ...mine()].slice(0, 40)); store.set('genesisMinted', minted);
      toast(got.length === 1 ? `You minted ${label(got[0])} · ${got[0].rar} (demo)` : `You minted ${got.length} NFTs (demo)`);
      busy = false; $('#mintBtn').disabled = false; renderMine(); renderHolders();
    });

    /* reserve ticker */
    let reserve = 148200000;
    const tickR = () => { reserve += Math.round(Math.random() * 40000); $('#reserve').textContent = reserve.toLocaleString('en-US'); };
    tickR(); setInterval(tickR, 2200);

    /* rarity cards */
    $('#rarities').innerHTML = RAR.map((r, i) => `<article class="rcard rv d${i} r-${r.n}"><div class="v"></div><div class="b"><span class="badge r-${r.n}">${r.n} · ${Math.round(r.p * 100) || 1}%</span><b>${fmtM(r.amt)} $POLLY</b><span>${r.n === 'Legend' ? 'Gold body + halo' : r.styles[0] + ' body'}</span></div></article>`).join('');
    $$('#rarities .rcard').forEach((el, i) => { if (!GL) return; const v = new View($('.v', el), { spin: 0.5, size: 2, dist: 4.6, drag: true }); put(v, { shape: 'mascot', color: ['#e8eef3', '#3fe0c0', '#a78bff', '#f3c35a'][i], style: RAR[i].styles[0] }, i === 3 ? 3 : 2); });

    /* redeem */
    let sel = null, rdv = null, total = store.get('genesisRedeemed', 0);
    const rdStage = $('.rd-stage .v');
    $('#rdTotal').textContent = total.toLocaleString('en-US') + ' $POLLY';
    function renderMine() {
      const ids = mine(); const box = $('#mine');
      box.innerHTML = ids.map(id => { const n = nft(id); return `<button class="nft" type="button" data-id="${id}" aria-pressed="false"><div class="v"></div><div class="f"><span>${label(n)}</span><span class="badge r-${n.rar}" style="padding:3px 6px">${n.rar}</span></div></button>`; }).join('');
      $$('.nft', box).forEach(b => {
        const n = nft(+b.dataset.id);
        if (GL) { const v = new View($('.v', b), { drag: false, spin: 0.6, size: 2, dist: 4.8 }); put(v, n.spec, n.level); }
        b.addEventListener('click', () => pick(n, b));
      });
      const first = $('.nft', box); if (first && !sel) first.click();
      if (!ids.length) { sel = null; $('#rdEmpty').hidden = false; $('#rdBtn').disabled = true; $('#rdAmt').textContent = '—'; if (rdv) rdv.set(null); }
    }
    function pick(n, b) {
      sel = n; $$('#mine .nft').forEach(x => x.setAttribute('aria-pressed', x === b));
      $('#rdEmpty').hidden = true; $('#rdBtn').disabled = false; $('#rdAmt').textContent = fmtM(n.amt) + ' $POLLY';
      if (GL) { if (!rdv) rdv = new View(rdStage, { spin: 0.4, size: 2, dist: 4.6 }); put(rdv, n.spec, n.level); rdv.vel = 5; }
    }
    $('#rdBtn').addEventListener('click', async () => {
      if (!sel) return; $('#rdBtn').disabled = true;
      for (let l = sel.level - 1; l >= 0; l--) { if (rdv) { put(rdv, sel.spec, l); rdv.vel = 10; } await wait(450); }
      if (rdv) rdv.set(null);
      total += sel.amt; store.set('genesisRedeemed', total); $('#rdTotal').textContent = total.toLocaleString('en-US') + ' $POLLY';
      toast(`Burned ${label(sel)} · +${fmtM(sel.amt)} $POLLY (demo)`);
      store.set('genesis', mine().filter(id => id !== sel.id)); sel = null; renderMine(); renderHolders();
    });
    renderMine();

    /* holders leaderboard + live mints feed */
    const WA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz123456789';
    const wname = i => { const R = rng('w' + i); let a = '', b = ''; for (let k = 0; k < 4; k++) a += WA[Math.floor(R() * WA.length)]; for (let k = 0; k < 3; k++) b += WA[Math.floor(R() * WA.length)]; return a + '…' + b; };
    const RANK = { Common: 0, Uncommon: 1, Rare: 2, Legend: 3 };
    const holdersData = () => {
      const H = new Map(), Rr = rng('holders');
      for (let id = 1; id <= 412; id++) { const w = Math.floor(Math.pow(Rr(), 2.2) * 150); if (!H.has(w)) H.set(w, []); H.get(w).push(id); }
      const list = [...H.entries()].map(([w, ids]) => ({ name: wname(w), ids }));
      const mineIds = mine(); if (mineIds.length) list.push({ name: 'You', ids: mineIds, you: true });
      return list.map(h => { const ns = h.ids.map(nft); return { ...h, n: ns.length, val: ns.reduce((a, x) => a + x.amt, 0), best: ns.reduce((a, x) => RANK[x.rar] > RANK[a] ? x.rar : a, 'Common') }; }).sort((a, b) => b.val - a.val);
    };
    function renderHolders() {
      const list = holdersData(), tot = list.reduce((a, h) => a + h.n, 0), totV = list.reduce((a, h) => a + h.val, 0);
      $('#hCount').textContent = list.length; $('#hMinted').textContent = minted.toLocaleString('en-US'); $('#hValue').textContent = fmtM(totV) + ' $POLLY';
      $('#hBody').innerHTML = list.slice(0, 50).map((h, i) => `<tr class="${h.you ? 'you' : ''}"><td>${i + 1}</td><td>${h.name}</td><td>${h.n}</td><td><span class="badge r-${h.best}" style="padding:3px 7px">${h.best}</span></td><td>${fmtM(h.val)}</td><td class="hide-s"><span class="sh"><i style="width:${Math.max(3, h.n / tot * 100 * 4).toFixed(1)}%"></i></span></td></tr>`).join('');
    }
    const feedRow = (n, fresh) => `<li class="${fresh ? 'new' : ''}"><span class="w">${wname(Math.floor(Math.random() * 400))} minted ${label(n)}</span><span class="badge r-${n.rar}" style="padding:3px 7px">${n.rar}</span><span class="t">${fresh ? 'now' : Math.floor(Math.random() * 50 + 1) + 'm'}</span></li>`;
    $('#mFeed').innerHTML = Array.from({ length: 8 }, (_, i) => feedRow(nft(412 - i), false)).join('');
    setInterval(() => { $('#mFeed').insertAdjacentHTML('afterbegin', feedRow(nft(1 + Math.floor(Math.random() * 1111)), true)); const f = $('#mFeed'); if (f.children.length > 14) f.lastElementChild.remove(); }, 4200);
    renderHolders();
    /* collection gallery */
    let rf = 'all', shown = 24;
    const ALL = Array.from({ length: 1111 }, (_, i) => nft(i + 1));
    const renderGal = () => {
      const list = ALL.filter(n => rf === 'all' || n.rar === rf);
      $('#ngrid').innerHTML = list.slice(0, shown).map(n => `<div class="nft" data-id="${n.id}" style="cursor:default"><div class="v"></div><div class="f"><span>${label(n)}</span><span class="badge r-${n.rar}" style="padding:3px 6px">${n.rar}</span></div></div>`).join('');
      $$('#ngrid .nft').forEach(el => { const n = ALL[+el.dataset.id - 1]; if (!GL) return; const v = new View($('.v', el), { spin: 0.5, size: 2, dist: 4.8 }); put(v, n.spec, n.level); });
      $('#more').hidden = shown >= list.length;
    };
    $('#rf').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; rf = b.dataset.r; shown = 24; $$('#rf button').forEach(x => x.setAttribute('aria-pressed', x === b)); renderGal(); });
    $('#more').addEventListener('click', () => { shown += 24; renderGal(); });
    renderGal();
    observe();
  },

  how() {
    const el = $('#howV');
    if (GL && el) { const v = new View(el, { spin: 0.35, size: 2.1, dist: 4.5, follow: 0.6 }); show(v, find('FACET'), 3); }
    $$('.hcard [data-v]').forEach((e, i) => { if (!GL) return; const v = new View(e, { drag: false, spin: 0.6, size: 2, dist: 4.6 }); v.set(build(find(['BLOB', 'FACET', 'CHROME', 'SHOT'][i]), i)); });
  }
};

/* POLLY ticker in the header breathes */
setInterval(() => { const c = COINS[0]; c.mc = Math.round(c.mc * (1 + (Math.random() - 0.45) * 0.01)); $('#tkMc').textContent = usd(c.mc); }, 3000);

(pages[PAGE] || (() => { }))();
onScroll();
