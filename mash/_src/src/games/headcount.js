import { THREE, mat, glow, mesh, box, sph, cyl, canvasTex, rbox, clamp, lerp, damp, rand, pick, TAU, sfx } from '../core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const CAP = 420, ECAP = 420, W = 4.6;
function beanGeo() {
  const col = (g, r, gg, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gg; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const b = col(new THREE.CapsuleGeometry(0.2, 0.3, 5, 12), 1, 1, 1); b.translate(0, 0.46, 0);
  const l = col(new THREE.CapsuleGeometry(0.075, 0.1, 3, 7), .8, .8, .8), l2 = l.clone(); l.translate(-0.1, 0.11, 0.07); l2.translate(0.1, 0.11, -0.07);
  const v = col(new THREE.SphereGeometry(0.135, 10, 7), 3, 3, 3); v.scale(1.1, 0.72, 0.6); v.translate(0, 0.62, -0.145);
  const k = col(new THREE.BoxGeometry(0.2, 0.26, 0.14), .7, .7, .7); k.translate(0, 0.45, 0.2);
  return mergeGeometries([b, l, l2, v, k].map(g => g.index ? g.toNonIndexed() : g));
}
export default {
  id: 'headcount', song: 'crowd', touch: { stick: false, drag: true },
  create(G) {
    const S = G.scene; G.sky({ top: '#4aa3ff', mid: '#cfe9ff', bot: '#8cc9ff', sun: [0.5, 0.55, -0.6], sunColor: '#fff3d0', sunPow: 1.1, clouds: 0.85, env: 0.85, fog: [60, 170], fogColor: '#bfe0ff' });
    G.sun('#fff1d8', 2.6, [0.45, 1, 0.35], 22); G.fxInit(700, 300); G.bloom.strength = 0.22; G.bloom.threshold = 1.1; G.baseFov = 56; G.portraitFov = 1.42; G.g.sat.value = 1.16;
    const geo = beanGeo(), bm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0, envMapIntensity: 1.2 });
    const mk = n => { const o = new THREE.InstancedMesh(geo, bm, n); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.setColorAt(0, new THREE.Color(1, 1, 1)); S.add(o); return o; };
    const A = mk(CAP), E = mk(ECAP), blue = new THREE.Color('#1478ff'), red = new THREE.Color('#ff2d3f'), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), V = new THREE.Vector3(), SC = new THREE.Vector3();
    const deckT = canvasTex(256, 256, (c, w) => { c.fillStyle = '#f4f7fc'; c.fillRect(0, 0, w, w); c.fillStyle = '#e4eaf4'; c.fillRect(0, 0, w, 8); c.fillRect(0, 0, 6, w); }, { repeat: [2, 60] });
    const deck = new THREE.Group(); S.add(deck);
    const slab = mesh(rbox(W * 2 + 1, 0.9, 300, 0.25), mat('#ffffff', { map: deckT, roughness: 0.35 }), 0, -0.46, -140); deck.add(slab);
    for (const s of [-1, 1]) { deck.add(mesh(rbox(0.34, 0.5, 300, 0.16), mat('#1478ff', { roughness: 0.25 }), s * (W + 0.4), 0.2, -140)); for (let i = 0; i < 16; i++) { const p = cyl(0.5, 0.35, 40, mat('#e7edf8'), s * (W - 0.6), -21, -i * 19); deck.add(p); } }
    const labelTex = {}, label = (t, c) => labelTex[t + c] ||= canvasTex(256, 192, (x, w, h) => { x.clearRect(0, 0, w, h); x.font = '900 118px Archivo, Arial Black, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(t, w / 2, h / 2 + 6); });
    const pm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#cfe4ff', emissiveIntensity: 0.35 }), puffs = Array.from({ length: 26 }, (_, i) => { const g = new THREE.Group(), s = i % 2 ? 1 : -1; for (let k = 0; k < 6; k++) { const o = mesh(new THREE.IcosahedronGeometry(rand(2, 4.4), 3), pm, (k - 2.5) * 2.7, rand(-0.6, 1.2), rand(-2, 2), false); o.scale.y = 0.72; g.add(o); } g.position.set(s * rand(15, 52), rand(-16, -3) + (i % 5 === 0 ? 14 : 0), 20 - i * 10); S.add(g); return g; });
    let items = [], ag = [], N, Nf, x, z, speed, level, endZ, peak, fight, gates, demo, want, lead, tnum;
    const counter = document.createElement('div'); counter.className = 'hc-num';
    const spiral = i => { const r = 0.27 * Math.sqrt(i + 0.4), a = i * 2.39996; return [Math.cos(a) * r, Math.sin(a) * r * 0.92]; };
    const SP = Array.from({ length: CAP }, (_, i) => spiral(i));
    function gate(gx, gz, op, v, move) {
      const good = op === '+' || op === '×', c = good ? '#19b3ff' : '#ff3b52', g = new THREE.Group(); g.position.set(gx, 0, gz);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 2.7), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.72, side: 2, depthWrite: false, fog: false })); p.position.y = 1.45; g.add(p);
      for (const s of [-1, 1]) g.add(mesh(new THREE.CapsuleGeometry(0.12, 2.7, 4, 10), mat(c, { roughness: 0.2, emissive: c, emissiveIntensity: 0.4 }), s * 2.1, 1.45, 0)); const top = mesh(new THREE.CapsuleGeometry(0.12, 4.1, 4, 10), mat(c, { roughness: 0.2, emissive: c, emissiveIntensity: 0.4 }), 0, 2.85, 0); top.rotation.z = Math.PI / 2; g.add(top);
      const t = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.25), new THREE.MeshBasicMaterial({ map: label((op === '-' ? '−' : op) + v), transparent: true, depthWrite: false, fog: false, color: new THREE.Color(2.2, 2.2, 2.2) })); t.position.set(0, 1.5, 0.06); t.renderOrder = 5; g.add(t); S.add(g); items.push({ k: 'gate', g, x: gx, z: gz, op, v, c, move, good, p });
    }
    function build() {
      items.forEach(i => S.remove(i.g)); items = []; let q = z - 26; const L = level, rows = 7 + Math.min(L, 4); let est = Math.max(N, 4);
      for (let r = 0; r < rows; r++) {
        const t = r % 3;
        if (t === 0 || r === 1) {
          const mulG = Math.random() < 0.45 && est < 260, v = mulG ? pick([2, 2, 3]) : Math.round(rand(8, 26) * (1 + L * 0.25)), side = pick([-1, 1]); est = mulG ? est * v : est + v;
          gate(side * 2.3, q, mulG ? '×' : '+', v, L > 1 && Math.random() < 0.3);
          const o = Math.random(); if (o < 0.4) gate(-side * 2.3, q, '-', Math.round(rand(5, 25) * (1 + L * 0.2))); else if (o < 0.62) gate(-side * 2.3, q, '÷', 2); else gate(-side * 2.3, q, '+', Math.round(rand(2, 9)));
        } else if (t === 1) {
          const n = L > 2 && Math.random() < 0.5 ? 2 : 1; for (let i = 0; i < n; i++) { const g = new THREE.Group(), sa = new THREE.Group(); const disc = cyl(1.05, 1.05, 0.12, mat('#dfe6f2', { metalness: 0.9, roughness: 0.2 }), 0, 0, 0, 30); disc.rotation.x = Math.PI / 2; sa.add(disc); for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, b = box(0.22, 0.34, 0.1, mat('#ff3b52', { roughness: 0.3 }), Math.cos(a) * 1.08, Math.sin(a) * 1.08, 0); b.rotation.z = a + 0.5; sa.add(b); } sa.position.y = 0.55; g.add(sa); g.position.set(0, 0, q - i * 4); S.add(g); const rail = box(W * 2, 0.04, 0.2, mat('#39435c'), 0, 0.02, q - i * 4); items.push({ k: 'deco', g: rail, z: q }); S.add(rail); items.push({ k: 'saw', g, sa, x: 0, z: q - i * 4, ph: rand(TAU) + i * 2, sp: 1 + L * 0.13 + rand(0.4) }); }
        } else { const n = Math.max(3, Math.round(est * rand(0.22, 0.45))); est -= n; items.push(foe(n, rand(-1.4, 1.4), q)); }
        q -= 20;
      }
      q -= 6; const f = foe(Math.max(6, Math.round(est * clamp(0.5 + L * 0.05, 0, 0.8))), 0, q, true); items.push(f); endZ = q - 12;
      const arch = new THREE.Group(); for (const s of [-1, 1]) arch.add(mesh(rbox(1, 6, 1, 0.3), mat('#ffc928', { roughness: 0.25 }), s * (W + 0.3), 3, 0)); arch.add(mesh(rbox(W * 2 + 1.8, 1.3, 1.1, 0.35), mat('#ffc928', { roughness: 0.25 }), 0, 6, 0)); for (let i = 0; i < 20; i++) arch.add(box(0.5, 0.05, 0.5, mat(i % 2 ? '#ffffff' : '#171a22'), (i % 10 - 4.5) * 0.92, 0.02, (i / 10 | 0) * 0.5)); arch.position.z = endZ; S.add(arch); items.push({ k: 'deco', g: arch, z: endZ });
    }
    function foe(n, fx, fz, boss) { const g = new THREE.Group(); S.add(g); const d = document.createElement('div'); d.className = 'hc-num red'; G.el.extra.append(d); return { k: 'foe', g, n, nf: n, x: fx, z: fz, boss, d, adv: 0 }; }
    function setN(v) { v = Math.round(clamp(v, 0, 9999)); N = v; peak = Math.max(peak, N); const vis = Math.min(N, CAP); while (ag.length < vis) { const i = ag.length, s = SP[i]; ag.push({ x: x + s[0] * 0.3, z: z + rand(0.6), y: rand(0.5, 1.6), vy: rand(1, 4), ph: rand(TAU), pop: 0 }); } while (ag.length > vis) { ag.pop(); } }
    function killAgent(i, c) { const a = ag[i]; G.burst(a.x, 0.5, a.z, c || '#1478ff', 5, 5, { size: 0.2, i: 1.2 }); G.smoke(a.x, 0.3, a.z, '#9cc8ff', 1, 1, { size: 0.5 }); ag.splice(i, 1); N--; sfx.pop(rand(4) | 0, a.x / 6); }
    function draw() {
      const t = G.time * 13; ag.forEach((a, i) => { const h = Math.abs(Math.sin(t + a.ph)) * 0.16; EU.set(-0.16, Math.sin(t + a.ph) * 0.2, Math.sin(t * 0.5 + a.ph) * 0.12); Q.setFromEuler(EU); const s = 1 + a.pop * 0.5; M.compose(V.set(a.x, a.y + h, a.z), Q, SC.set(s, s * (0.92 + h * 0.7), s)); A.setMatrixAt(i, M); A.setColorAt(i, blue); }); A.count = ag.length; A.instanceMatrix.needsUpdate = true; A.instanceColor.needsUpdate = true;
      let k = 0; for (const f of items) if (f.k === 'foe' && f.n > 0 && f.z > z - 90) { const m = Math.min(f.n, 200); for (let i = 0; i < m && k < ECAP; i++) { const s = SP[i], h = Math.abs(Math.sin(t * 0.8 + i)) * 0.12; EU.set(0.1, Math.PI + Math.sin(i) * 0.4, 0); Q.setFromEuler(EU); M.compose(V.set(f.x + s[0], h, f.z + s[1]), Q, SC.set(1, 1, 1)); E.setMatrixAt(k, M); E.setColorAt(k++, red); } } E.count = k; E.instanceMatrix.needsUpdate = true; E.instanceColor.needsUpdate = true;
    }
    return {
      reset(d) { demo = d; G.el.extra.append(counter); items.forEach(i => S.remove(i.g)); items = []; N = 0; ag = []; x = 0; z = 0; want = 0; lead = null; speed = 9.5; level = 0; peak = 0; fight = 0; gates = 0; tnum = 0; setN(d ? 14 : 5); build(); G.sub('LEVEL 1'); },
      auto() { const o = { x: 0, a: false }; let best = null; for (const i of items) if (i.k === 'gate' && i.z < z - 0.5 && i.z > z - 24) { const v = i.op === '+' ? i.v : i.op === '×' ? N * (i.v - 1) : i.op === '-' ? -i.v : -N / 2; if (!best || (i.z > best.z + 1) || (Math.abs(i.z - best.z) < 1 && v > best.s)) best = { z: i.z, s: v, x: i.x }; } const saw = items.find(i => i.k === 'saw' && i.z < z + 1 && i.z > z - 7); let tx = best ? best.x : 0; if (saw) tx = saw.x > 0 ? -3 : 3; o.x = clamp((tx - x) * 0.8, -1, 1); return o; },
      update(dt, I) {
        const rad = 0.27 * Math.sqrt(Math.min(N, CAP)), lim = Math.max(0.6, W - Math.min(rad, 3.4) * 0.72);
        if (I.dx !== undefined && I.down && G.state === 'play') want += I.dx * 0.018 * (G.w < 700 ? 1.3 : 0.8); if (G.touch && I.down) { if (lead !== null) want += (I.px - lead) * 5.2; lead = I.px; } else lead = null;
        want = clamp(want + I.x * 10 * dt, -lim, lim); x = damp(x, want, 14, dt);
        const foeNow = items.find(f => f.k === 'foe' && f.n > 0 && f.z + 0.27 * Math.sqrt(Math.min(f.n, 200)) + 0.2 > z - rad * 0.9 && f.z < z + 2);
        if (foeNow) {
          fight += dt * (18 + Math.min(N, foeNow.n) * 1.6); foeNow.x = damp(foeNow.x, x, 3, dt); foeNow.z += dt * 1.4; z -= dt * 0.8; let c = 0;
          while (fight > 1 && N > 0 && foeNow.n > 0) { fight--; foeNow.n--; c++; if (ag.length) { let b = 0, bz = 1e9; for (let t = 0; t < 7; t++) { const i = Math.random() * ag.length | 0; if (ag[i].z < bz) { bz = ag[i].z; b = i; } } const a = ag[b]; if (c < 5) { G.burst(a.x, 0.6, a.z - 0.3, '#ff2d3f', 5, 6, { size: 0.19, i: 1.3 }); } if (N > CAP) { N--; } else killAgent(b); } G.add(3); }
          G.shake(0.16); if (foeNow.n <= 0) { foeNow.d.remove(); G.add(50 + level * 10); G.hitstop(0.05); G.shake(0.45); sfx.gateGood(level + 2); G.float(foeNow.x, 2, foeNow.z, 'WIPED', '#fff', 1.5); }
        } else z -= speed * dt;
        // agents follow slots
        for (let i = ag.length - 1; i >= 0; i--) { const a = ag[i], s = SP[i], k = 1 - Math.exp(-9 * dt); a.x = clamp(lerp(a.x, x + s[0], k), -W, W); a.z = lerp(a.z - (foeNow ? 0 : speed * dt), z + s[1], k); if (a.y > 0 || a.vy > 0) { a.vy -= 26 * dt; a.y = Math.max(0, a.y + a.vy * dt); if (!a.y) a.vy = 0; } a.pop *= 1 - Math.min(1, dt * 7); }
        for (const it of items) {
          if (it.k === 'gate') { if (it.move) { it.x = it.g.position.x = Math.sin(G.time * 1.3 + it.z) * 2.3; } it.p.material.opacity = 0.7 + Math.sin(G.time * 5) * 0.08; if (!it.done && z < it.z) { const pair = items.filter(o => o.k === 'gate' && Math.abs(o.z - it.z) < 1); const hit = pair.reduce((a, b) => Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b); pair.forEach(o => { o.done = true; }); const h = hit, old = N; S.remove(h.g); let n = h.op === '+' ? N + h.v : h.op === '×' ? N * h.v : h.op === '-' ? N - h.v : Math.ceil(N / h.v); setN(n); ag.forEach(a => a.pop = 1); gates = h.good ? gates + 1 : 0; G.combo(gates, 'GATE STREAK', 1); if (h.good) { sfx.gateGood(gates); const d = N - old; for (let k = 0; k < Math.min(14, d); k++) setTimeout(() => sfx.pop(k + 3), k * 26); G.add(d * 5 * Math.max(1, gates)); G.burst(h.x, 1.4, z, '#35c3ff', 34, 9, { size: 0.24 }); G.pulse(0.02); G.fovKick(5); navigator.vibrate?.(12); G.float(x, 2.6, z, '+' + d, '#bfefff', 1.7); } else { sfx.bad(); G.shake(0.5); G.flash('#ff3b52', 0.22); G.float(x, 2.6, z, String(N - old), '#ff8b98', 1.6); } if (N <= 0) { G.end({ stats: [['Peak crowd', peak], ['Level', level + 1]] }); return; } } }
          else if (it.k === 'saw') { it.x = Math.sin(G.time * it.sp + it.ph) * (W - 1); it.g.position.x = it.x; it.sa.rotation.z -= dt * 13; if (Math.abs(it.z - z) < rad + 1.5) for (let i = ag.length - 1; i >= 0; i--) { const a = ag[i]; if (Math.abs(a.z - it.z) < 0.34 && Math.abs(a.x - it.x) < 1.15 && N > 0) { killAgent(i); G.shake(0.22); if (Math.random() < 0.3) sfx.slice(); } } }
          else if (it.k === 'foe') { const p = it.n > 0 && it.z < z + 3 && it.z > z - 55 && (G.state !== 'attract' || G.opts.capture) && G.project(it.x, 1.9 + Math.sqrt(it.n) * 0.04, it.z); it.d.style.display = p ? '' : 'none'; if (p) { it.d.style.transform = `translate(${p[0]}px,${p[1]}px) translate(-50%,-50%) scale(${clamp(16 / (z - it.z + 12), 0.4, 1.2)})`; if (it.sn !== it.n) it.d.textContent = it.sn = it.n; } }
        }
        if (N <= 0) { G.shake(0.8); G.end({ stats: [['Peak crowd', peak], ['Level', level + 1]] }); draw(); return; }
        if (z < endZ) { level++; speed = Math.min(15, 9.5 + level * 0.8); G.add(200 * level + N * 2); G.toast('LEVEL ' + (level + 1), N + ' still standing'); G.sub('LEVEL ' + (level + 1)); sfx.level(); for (let i = 0; i < 60; i++) G.burst(rand(-4, 4), rand(3, 6), z - rand(2, 8), pick(['#ffc928', '#1478ff', '#ff2d3f', '#2bd67b']), 1, 6, { life: 2.4, grav: 5, streak: 0, size: 0.34, i: 1.1 }); items.filter(i => i.d).forEach(i => i.d.remove()); build(); }
        deck.position.z = Math.floor(z / 19) * 19 + 40; draw(); G.aim(x, 0, z - 6); G.music(clamp(0.35 + N / 160));
        const back = 7.6 + Math.min(rad, 5) * 1.15; G.camera.position.set(damp(G.camera.position.x, x * 0.55, 6, dt), 5 + rad * 0.85, z + back); G.camera.lookAt(x * 0.5, 0.6, z - 7.5); puffs.forEach(p => { if (p.position.z > z + 30) p.position.z -= 260; });
        G.camera.updateMatrixWorld(); const p = G.project(x, 1.7 + rad * 0.12, z - rad * 0.2); tnum = damp(tnum, N, 12, dt); if (p) { counter.style.display = G.state === 'attract' && !G.opts.capture ? 'none' : ''; counter.style.transform = `translate(${p[0]}px,${p[1]}px) translate(-50%,-50%)`; counter.textContent = Math.round(Math.abs(tnum - N) < 1 ? N : tnum); }
      },
    };
  },
};
