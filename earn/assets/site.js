(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const APY = 0.05, YEAR = 365 * 86400;
  const C = { violet: '#9a7dff', green: '#1fb574', amber: '#cf7f22', gray: '#7d7a99' };
  const fmt = (v, d = 2) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sol = (v, d) => fmt(v, d == null ? (Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 1 ? 2 : 4) : d) + ' SOL';

  /* nav */
  const menu = $('.menu'), nav = $('.nav');
  if (menu) menu.addEventListener('click', () => { const o = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', o); });

  /* reveal */
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); e.target.dispatchEvent(new Event('reveal')); } }), { threshold: .12 });
  $$('.rv').forEach(el => io.observe(el));

  /* toast */
  let tT; const toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl);
  const toast = m => { toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => toastEl.classList.remove('on'), 3200); };

  /* tooltip */
  const tip = document.createElement('div'); tip.className = 'tip'; document.body.appendChild(tip);
  const showTip = (html, x, y) => { tip.innerHTML = html; tip.style.opacity = 1; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = clamp(x + 14, 8, innerWidth - w - 8) + 'px'; tip.style.top = clamp(y - h - 12, 8, innerHeight - h - 8) + 'px'; };
  const hideTip = () => { tip.style.opacity = 0; };
  addEventListener('scroll', hideTip, { passive: true });

  /* ---------- charts ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a = {}, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; return e; };
  const ticks = (lo, hi, n = 4) => Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n);
  const onResize = fn => { let w = 0, t; new ResizeObserver(e => { const nw = Math.round(e[0].contentRect.width); if (nw && nw !== w) { w = nw; clearTimeout(t); t = setTimeout(fn, 60); } }).observe(fn.host); };

  function lineChart(host, cfg) {
    const draw = () => {
      const W = host.clientWidth || 600, H = cfg.height || 260, m = { l: 58, r: cfg.endLabels ? 14 : 14, t: 16, b: 30 };
      const n = cfg.x.length, all = cfg.series.flatMap(s => s.data);
      let lo = cfg.yMin != null ? cfg.yMin : Math.min(...all), hi = Math.max(...all);
      if (hi - lo < 1e-9) hi = lo + 1; const pad = (hi - lo) * .1; hi += pad; if (cfg.yMin == null) lo -= pad * .4;
      const X = i => m.l + (W - m.l - m.r) * (n === 1 ? 0 : i / (n - 1)), Y = v => H - m.b - (H - m.t - m.b) * ((v - lo) / (hi - lo));
      const yf = cfg.yFmt || (v => fmt(v, 2));
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': cfg.label || 'Line chart' });
      ticks(lo, hi).forEach(v => { svg.append(el('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }), el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, yf(v))); });
      const xi = [0, Math.round((n - 1) / 2), n - 1];
      xi.forEach((i, k) => svg.append(el('text', { x: X(i), y: H - 8, 'text-anchor': k === 0 ? 'start' : k === 2 ? 'end' : 'middle' }, cfg.x[i])));
      const path = d => d.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('');
      if (cfg.fill) { const a = cfg.series[0].data, b = cfg.series[1] ? cfg.series[1].data : a.map(() => lo); svg.append(el('path', { d: path(a) + b.map((v, i) => 'L' + X(n - 1 - i).toFixed(1) + ' ' + Y(b[n - 1 - i]).toFixed(1)).join('') + 'Z', fill: cfg.fill, opacity: .16 })); }
      cfg.series.forEach(s => { const p = el('path', { d: path(s.data), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }); if (s.dash) p.setAttribute('stroke-dasharray', '5 5'); svg.append(p); if (!RM && cfg.animate !== false) { const L = p.getTotalLength ? 2000 : 0; if (!s.dash) { p.style.strokeDasharray = L; p.style.strokeDashoffset = L; p.getBoundingClientRect(); p.style.transition = 'stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)'; requestAnimationFrame(() => p.style.strokeDashoffset = 0); setTimeout(() => { p.style.strokeDasharray = ''; }, 1300); } } });
      const cross = el('line', { y1: m.t, y2: H - m.b, stroke: C.gray, 'stroke-width': 1, opacity: 0 }); svg.append(cross);
      const dots = cfg.series.map(s => { const c = el('circle', { r: 5, fill: s.color, stroke: cfg.surface || '#151238', 'stroke-width': 2, opacity: 0 }); svg.append(c); return c; });
      const hit = el('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: 'transparent' }); svg.append(hit);
      const move = e => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * (W / r.width); const i = clamp(Math.round((px - m.l) / (W - m.l - m.r) * (n - 1)), 0, n - 1); cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('opacity', .7); dots.forEach((d, k) => { d.setAttribute('cx', X(i)); d.setAttribute('cy', Y(cfg.series[k].data[i])); d.setAttribute('opacity', 1); }); showTip(`<b>${cfg.x[i]}</b><br>` + cfg.series.map(s => `<i style="background:${s.color}"></i>${s.name}: <b>${yf(s.data[i])}</b>`).join('<br>'), e.clientX, e.clientY); };
      const out = () => { cross.setAttribute('opacity', 0); dots.forEach(d => d.setAttribute('opacity', 0)); hideTip(); };
      hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', out);
      host.replaceChildren(svg);
    };
    draw.host = host; host.classList.add('chart'); draw(); onResize(draw); return { redraw: c => { if (c) Object.assign(cfg, c); draw(); } };
  }

  function barChart(host, cfg) {
    const draw = () => {
      const W = host.clientWidth || 600, H = cfg.height || 220, m = { l: 58, r: 10, t: 14, b: 30 }, n = cfg.values.length;
      const hi = Math.max(...cfg.values) * 1.12 || 1, Y = v => H - m.b - (H - m.t - m.b) * (v / hi), bw = (W - m.l - m.r) / n, w = clamp(bw - 2, 2, 22);
      const yf = cfg.yFmt || (v => fmt(v, 2));
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': cfg.label || 'Bar chart' });
      ticks(0, hi).forEach(v => svg.append(el('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }), el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, yf(v))));
      [0, Math.round((n - 1) / 2), n - 1].forEach((i, k) => svg.append(el('text', { x: m.l + bw * (i + .5), y: H - 8, 'text-anchor': k === 0 ? 'start' : k === 2 ? 'end' : 'middle' }, cfg.labels[i])));
      cfg.values.forEach((v, i) => {
        const x = m.l + bw * i + (bw - w) / 2, y = Y(v), h = H - m.b - y, r = Math.min(4, w / 2, h);
        const b = el('path', { d: `M${x} ${H - m.b}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${H - m.b}Z`, fill: cfg.color || C.violet });
        const hitr = el('rect', { x: m.l + bw * i, y: m.t, width: bw, height: H - m.t - m.b, fill: 'transparent' });
        const mv = e => { b.setAttribute('opacity', .7); showTip(`<b>${cfg.labels[i]}</b><br><i style="background:${cfg.color || C.violet}"></i>${cfg.name || 'Value'}: <b>${yf(v)}</b>`, e.clientX, e.clientY); };
        hitr.addEventListener('pointermove', mv); hitr.addEventListener('pointerdown', mv); hitr.addEventListener('pointerleave', () => { b.setAttribute('opacity', 1); hideTip(); });
        if (!RM) { b.style.transformOrigin = `0 ${H - m.b}px`; b.style.transform = 'scaleY(0)'; b.style.transition = `transform .7s cubic-bezier(.2,.8,.2,1) ${Math.min(i * 12, 500)}ms`; requestAnimationFrame(() => requestAnimationFrame(() => b.style.transform = 'none')); }
        svg.append(b, hitr);
      });
      host.replaceChildren(svg);
    };
    draw.host = host; host.classList.add('chart'); draw(); onResize(draw); return { redraw: c => { if (c) Object.assign(cfg, c); draw(); } };
  }

  function spark(host, data, color = C.violet) {
    const W = 240, H = 44, lo = Math.min(...data), hi = Math.max(...data), n = data.length;
    const X = i => i / (n - 1) * W, Y = v => H - 4 - (H - 8) * ((v - lo) / ((hi - lo) || 1));
    const d = data.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('');
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', style: 'width:100%;height:100%' });
    svg.append(el('path', { d: d + `L${W} ${H}L0 ${H}Z`, fill: color, opacity: .14 }), el('path', { d, fill: 'none', stroke: color, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
    host.replaceChildren(svg);
  }

  function hbar(host, items, onPick) {
    const max = Math.max(...items.map(i => i.value));
    host.classList.add('hbar');
    host.replaceChildren(...items.map(it => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<span>$${it.label}</span><span class="t"><i style="background:${it.color || C.violet}"></i></span><span class="v">${it.text}</span>`; b.setAttribute('aria-label', `${it.label}: ${it.text}. Open details`); b.addEventListener('click', () => onPick && onPick(it)); requestAnimationFrame(() => requestAnimationFrame(() => $('.t i', b).style.width = (it.value / max * 100) + '%')); return b; }));
  }

  /* ---------- example data (simulated) ---------- */
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const defs = [
    ['pond', 'Pond', 'POND', 412, 64, 1840, 'Graduated', '#9a7dff'], ['kettle', 'Kettle', 'KETTLE', 58, 9, 312, 'On curve', '#5fdca4'],
    ['moss', 'Moss', 'MOSS', 1260, 88, 5210, 'Graduated', '#f0b45c'], ['lantern', 'Lantern', 'LANTERN', 31, 3, 96, 'On curve', '#ff9ec7'],
    ['dune', 'Dune', 'DUNE', 207, 41, 977, 'Graduated', '#7fd0ff'], ['orbit', 'Orbit', 'ORBIT', 3480, 90, 12400, 'Graduated', '#c8b6ff']];
  const coins = defs.map(([id, name, tk, liq, age, holders, status, hue], k) => {
    const r = rng(k * 97 + 13), days = age, L = [], Hh = []; let v = Math.max(8, liq * (.18 + r() * .2)), h = Math.max(20, holders * .08);
    for (let i = 0; i < days; i++) { const t = (i + 1) / days; v += (liq - v) * (.06 + .1 * t) + (r() - .5) * liq * .07; v = Math.max(5, v); h += (holders - h) * (.05 + .08 * t) + (r() - .4) * holders * .01; L.push(i === days - 1 ? liq : v); Hh.push(Math.round(i === days - 1 ? holders : h)); }
    const yd = L.map(x => x * APY / 365), cum = []; yd.reduce((a, x, i) => (cum[i] = a + x), 0);
    return { id, name, tk, liq, age, holders, status, hue, L, Hh, yd, cum, earned: cum[cum.length - 1], labels: L.map((_, i) => 'Day ' + (i + 1)) };
  });

  /* ---------- ambient liquid background ---------- */
  function liquid(cv, opt = {}) {
    const ctx = cv.getContext('2d'); let W, H, D, drops = [], rips = [], t0 = performance.now(), last = 0, on = true, px = -1;
    const lvl = opt.level || .62;
    const size = () => { D = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * D; cv.height = H * D; ctx.setTransform(D, 0, 0, D, 0, 0); };
    const surf = (x, t) => H * lvl + Math.sin(x * .008 + t * .9) * 10 + Math.sin(x * .017 - t * 1.3) * 6 + (px >= 0 ? Math.exp(-Math.pow((x - px) / 120, 2)) * -14 * Math.sin(t * 5) : 0);
    const frame = now => {
      if (!on) return; const t = (now - t0) / 1000; ctx.clearRect(0, 0, W, H);
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b0920'); g.addColorStop(1, '#130f3a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      [[.22, 26, '#3b2aa8'], [.34, 12, '#5a3fe0'], [.5, 0, '#6f4df5']].forEach(([a, off, col], k) => { ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 8) ctx.lineTo(x, surf(x + k * 140, t + k * 1.7) - off); ctx.lineTo(W, H); ctx.closePath(); const gg = ctx.createLinearGradient(0, H * lvl - 30, 0, H); gg.addColorStop(0, col); gg.addColorStop(1, '#0b0920'); ctx.globalAlpha = a; ctx.fillStyle = gg; ctx.fill(); });
      ctx.globalAlpha = 1;
      if (now - last > (opt.rate || 520) && !RM) { last = now; drops.push({ x: W * (.08 + Math.random() * .84), y: -10, v: 120 + Math.random() * 80, r: 2.5 + Math.random() * 2.5 }); }
      drops = drops.filter(d => { d.v += 520 / 60; d.y += d.v / 60; const sy = surf(d.x, t); if (d.y >= sy) { rips.push({ x: d.x, y: sy, a: 1, r: 4 }); return false; } ctx.beginPath(); ctx.fillStyle = '#5fdca4'; ctx.shadowColor = '#1fb574'; ctx.shadowBlur = 14; ctx.arc(d.x, d.y, d.r, 0, 7); ctx.fill(); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(95,220,164,.25)'; ctx.fillRect(d.x - .75, d.y - 26, 1.5, 22); return true; });
      rips = rips.filter(r => { r.r += 1.6; r.a -= .018; if (r.a <= 0) return false; ctx.beginPath(); ctx.strokeStyle = `rgba(95,220,164,${r.a * .8})`; ctx.lineWidth = 1.5; ctx.ellipse(r.x, r.y, r.r * 1.8, r.r * .45, 0, 0, 7); ctx.stroke(); return true; });
      if (!RM) requestAnimationFrame(frame);
    };
    size(); addEventListener('resize', size);
    cv.parentElement.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); px = e.clientX - r.left; });
    cv.parentElement.addEventListener('pointerleave', () => px = -1);
    cv.parentElement.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(); for (let i = 0; i < 5; i++) drops.push({ x: e.clientX - r.left + (Math.random() - .5) * 60, y: e.clientY - r.top - Math.random() * 40, v: 60, r: 3 + Math.random() * 2 }); });
    new IntersectionObserver(e => { const v = e[0].isIntersecting; if (v && !on) { on = true; requestAnimationFrame(frame); } else if (!v) on = false; }).observe(cv);
    requestAnimationFrame(frame);
  }
  $$('canvas[data-liquid]').forEach(c => liquid(c, { level: +c.dataset.liquid || .62, rate: +c.dataset.rate || 520 }));

  /* hero video: fade in over the canvas once it can play */
  $$('video[data-fade]').forEach(v => { v.style.opacity = 0; v.style.transition = 'opacity 1.2s'; const ok = () => { v.style.opacity = 1; }; v.addEventListener('playing', ok); v.addEventListener('error', () => v.remove()); if (RM) { v.removeAttribute('autoplay'); v.pause(); } });

  /* ---------- live ticking counter ---------- */
  $$('[data-live]').forEach(box => {
    const out = $('.num span', box), rate = $('[data-rate]', box), pills = $$('.pill', box); let pool = +box.dataset.live, acc = 0, last = performance.now();
    const set = p => { pool = p; pills.forEach(b => b.setAttribute('aria-pressed', +b.dataset.pool === p)); if (rate) rate.textContent = `${sol(pool * APY / 365, 4)} a day · ${sol(pool * APY, 2)} a year at a 5% example rate`; };
    pills.forEach(b => b.addEventListener('click', () => set(+b.dataset.pool)));
    const tick = now => { acc += pool * APY / YEAR * (now - last) / 1000; last = now; out.textContent = acc.toFixed(9); requestAnimationFrame(tick); };
    set(pool); requestAnimationFrame(tick);
  });

  /* ---------- scroll scrub ---------- */
  $$('.scrub').forEach(sec => {
    const v = $('video', sec), cv = $('canvas', sec), ctx = cv.getContext('2d'), gain = $('.gain', sec), day = $('.day', sec), cap = $('.cap', sec), bar = $('.bar i', sec);
    const caps = ['A coin launches. Buyers pay SOL and the pool holds it as JitoSOL.', 'Every epoch, about every two days, staking yield lands in the pool.', 'No trades needed. The SOL behind the coin keeps growing.', 'One year in, the pool holds about 25 more SOL than a plain one.'];
    let p = 0, target = 0, ready = false, lastCap = -1;
    if (v) { v.addEventListener('loadeddata', () => { ready = true; v.style.opacity = 1; const pr = v.play(); if (pr) pr.then(() => v.pause()).catch(() => {}); }); v.addEventListener('error', () => { ready = false; v.remove(); }); }
    const tank = q => { const D = Math.min(devicePixelRatio || 1, 2), W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== W * D) { cv.width = W * D; cv.height = H * D; } ctx.setTransform(D, 0, 0, D, 0, 0); ctx.clearRect(0, 0, W, H); const tw = Math.min(W * .34, 340), th = Math.min(H * .62, 520), x = W > 700 ? W * .76 - tw / 2 : W / 2 - tw / 2, y = W > 700 ? (H - th) / 2 : H * .5; const lv = .08 + q * .84, t = performance.now() / 1000; ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, tw, th, 26); ctx.clip(); ctx.fillStyle = 'rgba(154,125,255,.06)'; ctx.fillRect(x, y, tw, th); const top = y + th * (1 - lv); ctx.beginPath(); ctx.moveTo(x, y + th); for (let i = 0; i <= tw; i += 6) ctx.lineTo(x + i, top + Math.sin(i * .03 + t * 2) * 5); ctx.lineTo(x + tw, y + th); const g = ctx.createLinearGradient(0, top, 0, y + th); g.addColorStop(0, '#9a7dff'); g.addColorStop(1, '#3b2aa8'); ctx.fillStyle = g; ctx.fill(); ctx.restore(); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x, y, tw, th, 26); ctx.stroke(); const dy = (t * 260) % (top - y + 60); ctx.fillStyle = '#5fdca4'; ctx.shadowColor = '#1fb574'; ctx.shadowBlur = 16; ctx.beginPath(); ctx.arc(x + tw / 2, y - 40 + dy, 5, 0, 7); ctx.fill(); ctx.shadowBlur = 0; };
    const loop = () => {
      const r = sec.getBoundingClientRect(); target = clamp(-r.top / (r.height - innerHeight), 0, 1); p += (target - p) * (RM ? 1 : .14);
      if (r.bottom > 0 && r.top < innerHeight) {
        if (ready && v && v.duration) { const t = p * (v.duration - .08); if (Math.abs(v.currentTime - t) > .04 && !v.seeking) v.currentTime = t; } else tank(p);
        const d = Math.max(1, Math.round(p * 365)), g = 500 * (Math.pow(1 + APY, d / 365) - 1);
        gain.textContent = '+' + g.toFixed(2) + ' SOL'; day.textContent = `Day ${d} · example 500 SOL pool`; bar.style.width = (p * 100) + '%';
        const ci = Math.min(3, Math.floor(p * 4)); if (ci !== lastCap) { lastCap = ci; cap.textContent = caps[ci]; }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });

  /* ---------- tabs / steppers (generic) ---------- */
  $$('[data-tabs]').forEach(g => { const btns = $$('[data-tab]', g), panels = $$('[data-panel]', g.dataset.tabs ? $(g.dataset.tabs) : g); const pick = id => { btns.forEach(b => { const on = b.dataset.tab === id; b.setAttribute('aria-pressed', on); b.setAttribute('aria-selected', on); }); panels.forEach(pn => pn.classList.toggle('on', pn.dataset.panel === id)); g.dispatchEvent(new CustomEvent('tab', { detail: id })); }; btns.forEach(b => b.addEventListener('click', () => pick(b.dataset.tab))); });

  window.Earn = { $, $$, APY, C, fmt, sol, toast, lineChart, barChart, spark, hbar, coins, RM, clamp };
})();
