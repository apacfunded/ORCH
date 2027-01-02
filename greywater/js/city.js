// The dead city of Greywater: ground, buildings, closing wall, waterfront, bridge, wet reflections, and all the spot lists.
// Everything built is two materials: FACADE (one texture array, chunked Batch) and GROUND (one mesh: streets, slabs, deck, water).
import { THREE, G, U, P, ROAD, L, WALK, BRIDGE_Z, BRIDGE_END, rng, clamp, roadOff, Batch, M } from './core.js';

const R = rng(7331), rr = R.range, TAU = Math.PI * 2;
const EDGE = L + ROAD + WALK;                 // building line of the closing wall (243.5)
const IN = P / 2 - ROAD - WALK;               // half size of a block interior (17.5)
const ALLEY = 3.5, KERB = .15, SHOP = 4.2, Y1 = KERB + SHOP;
const DECK = 7.5, DECK_FAR = BRIDGE_END - 110, WATER_Y = -5;
const OPEN = [[-3, 1, 'park'], [1, -1, 'plaza'], [2, 2, 'parking']];   // block i, j

// ------------------------------------------------------------------ textures
// Layers 0-4 are facades: 4x4 bays, each bay one window variant, shuffled per window in the shader. Alpha = how glassy.
// Layers 5, 6, 8 hold 2x3 shopfronts / alley walls / posters. Layer 7 holds 4x4 tileable raw materials mapped from world position.
const LAYERS = 9, C = { concrete: 0, metal: 1, tar: 2, brick: 3, rust: 4, wood: 5, stone: 6, paper: 7, rubble: 8, corr: 9, iron: 10, floor: 11, vent: 12, plaster: 13, paper2: 14, black: 15 };
const grey = (v, a = 1, t = [1, 1, 1]) => `rgba(${v * t[0] | 0},${v * t[1] | 0},${v * t[2] | 0},${a})`;
let grain;                                    // small noise canvas, used as an overlay
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); return x; }
function makeGrain() {
  const x = canvas(256), d = x.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { const v = R() < .5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = R() * R() * 60; }
  x.putImageData(d, 0, 0); grain = x.canvas;
}
function blotches(x, w, h, n, dark, a, r0 = 10, r1 = 60) {
  for (let i = 0; i < n; i++) { const r = rr(r0, r1), px = rr(0, w), py = rr(0, h); for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { if (px + ox + r < 0 || px + ox - r > w || py + oy + r < 0 || py + oy - r > h) continue; const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r); g.addColorStop(0, `rgba(${dark},${a})`); g.addColorStop(1, `rgba(${dark},0)`); x.fillStyle = g; x.fillRect(px + ox - r, py + oy - r, 2 * r, 2 * r); } }
}
function bricks(x, w, h, base, bw = 18.28, bh = 6.4) {
  x.fillStyle = grey(52, 1, [1, .97, .9]); x.fillRect(0, 0, w, h);
  for (let r = 0, y = 0; y < h - 1; r++, y += bh) for (let i = -1; i * bw < w; i++) { const v = rr(.62, 1.1) * (R() < .06 ? .5 : 1); x.fillStyle = `rgb(${base[0] * v | 0},${base[1] * v | 0},${base[2] * v | 0})`; x.fillRect(i * bw + (r & 1 ? bw / 2 : 0) + .6, y + .6, bw - 1.2, bh - 1.2); }
}
// One bay-sized piece of bare wall (256 px) for each facade style; its edges tile.
function wallTile(style) {
  const x = canvas(256);
  if (style === 0) bricks(x, 256, 256, [112, 70, 56]);
  else if (style === 1) { x.fillStyle = '#6f706a'; x.fillRect(0, 0, 256, 256); blotches(x, 256, 256, 16, '20,24,22', .22); blotches(x, 256, 256, 9, '150,150,140', .14); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 0, 256, 3); x.fillRect(0, 128, 256, 1); for (const a of [32, 96, 160, 224]) for (const b of [24, 104]) { x.beginPath(); x.arc(a, b, 2.4, 0, TAU); x.fill(); } }
  else if (style === 2) { x.fillStyle = '#23282a'; x.fillRect(0, 0, 256, 256); }
  else if (style === 3) { x.fillStyle = '#7d7566'; x.fillRect(0, 0, 256, 256); for (let y = 0, r = 0; y < 256; y += 32, r++) for (let i = -1; i < 4; i++) { const v = rr(104, 134); x.fillStyle = grey(v, 1, [1, .95, .84]); x.fillRect(i * 64 + (r & 1) * 32 + 1, y + 1, 62, 30); } blotches(x, 256, 256, 12, '30,28,22', .25); }
  else { x.fillStyle = '#7b7d74'; x.fillRect(0, 0, 256, 256); blotches(x, 256, 256, 14, '40,44,40', .2); for (let i = 0; i < 1400; i++) { x.fillStyle = grey(rr(70, 170), .35); x.fillRect(rr(0, 254), rr(0, 254), 2, 2); } x.fillStyle = 'rgba(12,12,10,.75)'; x.fillRect(0, 0, 256, 3); x.fillRect(0, 0, 3, 256); x.fillStyle = 'rgba(190,190,175,.18)'; x.fillRect(3, 3, 253, 2); }
  x.drawImage(grain, 0, 0); return x.canvas;
}
function boards(x, X, Y, w, h, cover = 1) {
  const n = Math.max(2, Math.round(h * cover / 24)); for (let i = 0; i < n; i++) { x.save(); x.translate(X + w / 2, Y + h * (1 - cover) * .5 + (i + .5) * h * cover / n); x.rotate(rr(-.07, .07)); const v = rr(62, 112); x.fillStyle = grey(v, 1, [1, .86, .68]); const bh = h * cover / n * rr(.74, .98); x.fillRect(-w / 2 - 5, -bh / 2, w + 10, bh); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(-w / 2 - 5, bh / 2 - 2, w + 10, 2); for (let k = 0; k < 3; k++) { x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(-w / 2, rr(-bh / 2, bh / 2), w, 1); } x.restore(); }
}
// A window. m is the mask canvas (how glassy). kind picks what is wrong with it.
function windowAt(x, m, X, Y, w, h, kind, frame, nx = 2, ny = 2) {
  x.fillStyle = '#0a0b0b'; x.fillRect(X - 5, Y - 6, w + 10, h + 9);              // reveal
  const g = x.createLinearGradient(X, Y, X + w * .5, Y + h); g.addColorStop(0, '#0c1011'); g.addColorStop(.55, '#1b2325'); g.addColorStop(1, '#0d1213'); x.fillStyle = g; x.fillRect(X, Y, w, h);
  m.fillStyle = '#e6e6e6'; m.fillRect(X, Y, w, h);
  x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip();
  x.fillStyle = `rgba(120,135,132,${rr(.04, .14)})`; x.beginPath(); const s = rr(0, w); x.moveTo(X + s, Y); x.lineTo(X + s + w * .35, Y); x.lineTo(X + s - w * .1, Y + h); x.lineTo(X + s - w * .45, Y + h); x.fill();
  const cloth = (a, b, v) => { for (let i = a; i < b; i += 5) { x.fillStyle = grey(v * (.7 + .3 * Math.sin(i * .9 + v)), .9, [1, .95, .82]); x.fillRect(X + i, Y, 5, h * rr(.9, 1)); } };
  if (kind === 6 || kind === 14) { cloth(0, w * .32, 74); cloth(w * .7, w, 74); }
  if (kind === 7) cloth(0, w, 62);
  if (kind === 12) for (let y = 0; y < h * .7; y += 6) { x.fillStyle = grey(78, .85, [1, 1, .9]); x.save(); x.translate(X, Y + y); x.rotate(y > h * .4 ? .09 : 0); x.fillRect(0, 0, w, 4); x.restore(); }
  if (kind === 8 || kind === 9 || kind === 13) {                                   // broken: black hole with shards left
    const cx = X + w * rr(.35, .65), cy = Y + h * rr(.35, .65); const path = c => { c.beginPath(); for (let i = 0; i < 13; i++) { const a = i / 13 * TAU, r = rr(.2, .62) * (kind === 13 ? 1.5 : 1); c.lineTo(cx + Math.cos(a) * r * w, cy + Math.sin(a) * r * h); } c.closePath(); c.fill(); };
    x.fillStyle = '#020303'; path(x); m.fillStyle = '#000'; if (kind === 13) m.fillRect(X, Y, w, h); else m.fillRect(cx - w * .3, cy - h * .3, w * .6, h * .6);
    x.strokeStyle = 'rgba(150,165,160,.35)'; x.lineWidth = 1; for (let i = 0; i < 7; i++) { const a = rr(0, TAU); x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * w, cy + Math.sin(a) * h); x.stroke(); }
  }
  x.restore();
  x.fillStyle = frame; for (let i = 1; i < nx; i++) x.fillRect(X + w * i / nx - 2, Y, 4, h); for (let i = 1; i < ny; i++) x.fillRect(X, Y + h * i / ny - 2, w, 4); x.fillRect(X - 3, Y, 4, h); x.fillRect(X + w - 1, Y, 4, h); x.fillRect(X, Y - 2, w, 4); x.fillRect(X, Y + h - 2, w, 4);
  if (kind === 9) { x.fillStyle = 'rgba(96,92,80,.9)'; x.beginPath(); x.moveTo(X + 6, Y + h * .5); x.quadraticCurveTo(X + w * .5, Y + h * .9, X + w * .35, Y + h + 46); x.lineTo(X + w * .15, Y + h + 30); x.fill(); }
  if (kind === 10) { boards(x, X, Y, w, h); m.fillStyle = '#000'; m.fillRect(X, Y, w, h); }
  if (kind === 11) { boards(x, X, Y, w, h, .5); m.fillStyle = '#000'; m.fillRect(X, Y + h * .25, w, h * .5); }
  if (kind === 15) { x.fillStyle = '#4b4842'; x.fillRect(X - 3, Y - 3, w + 6, h + 6); for (let y = 0; y < h; y += 13) for (let i = -1; i < w / 26; i++) { x.fillStyle = grey(rr(66, 92), 1, [1, .96, .9]); const a = Math.max(0, i * 26 + (y / 13 & 1) * 13), b = Math.min(w, (i + 1) * 26 + (y / 13 & 1) * 13 - 2); if (b > a) x.fillRect(X + a, Y + y, b - a, 11); } m.fillStyle = '#000'; m.fillRect(X, Y, w, h); }
  if (kind === 14) { const a = w * .6; x.fillStyle = '#77786f'; x.fillRect(X + w * .2, Y + h - 42, a, 40); x.fillStyle = '#2c2e2c'; for (let i = 0; i < 6; i++) x.fillRect(X + w * .2 + 5, Y + h - 37 + i * 5.5, a - 10, 3); m.fillStyle = '#000'; m.fillRect(X + w * .2, Y + h - 42, a, 40); }
}
function streaks(x, X, Y, w, len, n = 7) { for (let i = 0; i < n; i++) { const a = X + rr(0, w), l = len * rr(.35, 1), t = rr(2, 8); const g = x.createLinearGradient(0, Y, 0, Y + l); g.addColorStop(0, `rgba(8,10,8,${rr(.15, .45)})`); g.addColorStop(1, 'rgba(8,10,8,0)'); x.fillStyle = g; x.fillRect(a, Y, t, l); } }
function facade(x, m, style) {
  const tile = wallTile(style); for (let c = 0; c < 16; c++) {
    const ox = c % 4 * 256, oy = (c >> 2) * 256; x.save(); m.save(); x.beginPath(); x.rect(ox, oy, 256, 256); x.clip(); m.beginPath(); m.rect(ox, oy, 256, 256); m.clip(); x.translate(ox, oy); m.translate(ox, oy); x.drawImage(tile, 0, 0);
    if (style === 0) { x.fillStyle = '#77705f'; x.fillRect(70, 42, 116, 17); x.fillStyle = '#6a6455'; windowAt(x, m, 80, 60, 96, 136, c, '#3a3d36', 1, 2); x.fillStyle = '#7d7666'; x.fillRect(70, 197, 116, 10); x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(72, 207, 112, 4); streaks(x, 72, 208, 110, 48); }
    else if (style === 1) { windowAt(x, m, 16, 66, 224, 106, c, '#22272a', 4, 1); x.fillStyle = '#85857b'; x.fillRect(4, 176, 248, 9); x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(4, 185, 248, 5); streaks(x, 6, 186, 240, 70, 14); }
    else if (style === 2) {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const k = R(), X = a * 128 + 3, Y = b ? 176 : 3, W = 122, H = b ? 76 : 170; const v = rr(13, 26); const g = x.createLinearGradient(0, Y, 0, Y + H); g.addColorStop(0, grey(v * 1.5, 1, [.8, 1, 1])); g.addColorStop(1, grey(v * .7, 1, [.85, 1, 1])); x.fillStyle = g; x.fillRect(X, Y, W, H); m.fillStyle = '#fff'; m.fillRect(X, Y, W, H);
        if (c > 4 && k < .2) { x.fillStyle = '#020303'; x.fillRect(X, Y, W, H); m.fillStyle = '#000'; m.fillRect(X, Y, W, H); x.fillStyle = 'rgba(110,130,128,.5)'; for (let i = 0; i < 5; i++) { const p = X + rr(0, W); x.beginPath(); x.moveTo(p, Y + H); x.lineTo(p + rr(8, 24), Y + H); x.lineTo(p + rr(0, 20), Y + H - rr(15, 60)); x.fill(); } }
        else if (c > 7 && k < .32) { x.fillStyle = grey(84, 1, [1, .87, .7]); x.fillRect(X, Y, W, H); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(X + W / 2, Y, 2, H); m.fillStyle = '#000'; m.fillRect(X, Y, W, H); }
        else if (k > .8) { x.fillStyle = 'rgba(105,105,92,.4)'; x.fillRect(X, Y, W, H * rr(.2, .8)); } }
      x.fillStyle = '#383d3e'; x.fillRect(0, 0, 4, 256); x.fillRect(126, 0, 4, 256); x.fillRect(0, 173, 256, 4); x.fillRect(0, 0, 256, 4); streaks(x, 0, 0, 250, 240, 8);
    } else if (style === 3) {
      for (const X of [44, 140]) { x.fillStyle = '#8f8672'; x.fillRect(X - 10, 28, 92, 190); windowAt(x, m, X, 38, 72, 136, c, '#2e302b', 1, 3); x.fillStyle = '#4b463b'; x.fillRect(X, 180, 72, 34); x.strokeStyle = '#90866f'; x.lineWidth = 3; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(X + 6 + i * 9, 212); x.lineTo(X + 36, 184 + i * 7); x.lineTo(X + 66 - i * 9, 212); x.stroke(); } } streaks(x, 34, 218, 190, 38, 12);
    } else { const dbl = c % 3 === 0; windowAt(x, m, dbl ? 40 : 66, 62, dbl ? 176 : 124, 112, c, '#8a8b80', dbl ? 3 : 2, 1); x.fillStyle = '#8f9085'; x.fillRect(dbl ? 34 : 60, 176, dbl ? 188 : 136, 7); streaks(x, 50, 183, 150, 72, 9); if (c % 5 === 1) { x.fillStyle = 'rgba(20,16,10,.8)'; x.fillRect(rr(20, 50), rr(190, 220), rr(40, 90), rr(12, 28)); } }
    x.restore(); m.restore();
  }
}
function paint(x, txt, X, Y, size, col, font = 'Impact,"Arial Narrow",sans-serif', drip = true, maxW = 460) {
  x.save(); x.font = `${size}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = col; const w = Math.min(maxW, x.measureText(txt).width); x.translate(X, Y); if (drip) x.rotate(rr(-.05, .05)); x.fillText(txt, 0, 0, maxW); if (drip) for (let i = 0; i < 12; i++) x.fillRect(rr(-w / 2, w / 2), size * .2, rr(1, 3.5), rr(size * .3, size * 1.1)); x.restore();
}
const SHOPS = [['HOLLOWAY & SON', '#2c3a34', 0], ["MARROW'S BUTCHER", '#4a1f1b', 1], ['TIDE LAUNDRY', '#27434c', 2], ['ODELL PHARMACY', '#31402c', 3, 'THEY HEAR YOU'], ['THE LANTERN BAR', '#33261a', 1], ['FENWICK RADIO', '#3c3a33', 0], ['CORMORANT CAFE', '#4b3b22', 3, 'DONT LOOK UP'], ['VESPER FLORIST', '#3a2b3a', 2], ['PAWN  GOLD  PAWN', '#55491c', 0], ['LUCKY NOODLE', '#5a2018', 1], ['GREYWATER SAVINGS', '#3d4240', 3, 'STAY OFF THE ROOFS'], ['STATION HOTEL', '#3b2420', 2], ['DOVE & PIKE TAILORS', '#22303c', 3, 'KEEP QUIET']];
// 512 x 341 px = one 5.8 x 4.2 m bay of street front. kind: 0 shutter, 1 smashed, 2 grimy glass + few boards, 3 boarded + warning
function shop(x, m, [name, col, kind, warn]) {
  const W = 512, H = 341; x.fillStyle = '#4d4b45'; x.fillRect(0, 0, W, H); blotches(x, W, H, 14, '10,12,10', .35, 20, 90);
  x.fillStyle = col; x.fillRect(14, 8, W - 28, 66); x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(14, 70, W - 28, 7); x.fillStyle = 'rgba(255,255,240,.09)'; x.fillRect(14, 8, W - 28, 4);
  paint(x, name, W / 2, 41, 42, 'rgba(190,182,156,.78)', R() < .5 ? 'Georgia,serif' : 'Impact,"Arial Narrow",sans-serif', false, 440);
  for (let i = 0; i < 22; i++) { x.fillStyle = col; x.globalAlpha = .5; x.fillRect(rr(20, 480), rr(18, 62), rr(3, 26), rr(1, 5)); } x.globalAlpha = 1;
  const X = 26, Y = 84, w = W - 52, h = 222, dx = X + w * .68;
  if (kind === 0) { for (let y = 0; y < h + 18; y += 9) { const g = x.createLinearGradient(0, Y + y, 0, Y + y + 9); g.addColorStop(0, '#74746b'); g.addColorStop(.6, '#50514b'); g.addColorStop(1, '#232421'); x.fillStyle = g; x.fillRect(X, Y + y, w, 9); } blotches(x, W, H, 8, '70,38,18', .35, 15, 60); x.fillStyle = '#55544c'; x.fillRect(dx - 110, Y, 7, h + 18); paint(x, ['GONE', 'NO FOOD LEFT', 'X X X'][R() * 3 | 0], W * .4, 215, 58, 'rgba(150,146,130,.5)'); }
  else {
    windowAt(x, m, X, Y, w * .62, h, kind === 1 ? 13 : kind === 2 ? 11 : 10, '#35352f', 2, 1); windowAt(x, m, dx, Y, w * .3, h + 24, kind === 1 ? 8 : kind === 2 ? 1 : 10, '#35352f', 1, 2); x.fillStyle = '#2b2a26'; x.fillRect(X, Y + h + 3, w * .62, 28);
    if (kind === 1) { x.fillStyle = 'rgba(60,62,58,.9)'; x.fillRect(X + 30, Y + 160, 120, 8); x.fillRect(X + 40, Y + 168, 6, 54); x.fillRect(X + 190, Y + 120, 90, 6); x.fillRect(X + 230, Y + 126, 5, 96); }
  }
  if (warn) paint(x, warn, W * .46, 185, warn.length > 14 ? 54 : 74, 'rgba(150,26,14,.93)');
  blotches(x, W, H, 7, '4,6,5', .3, 30, 110); const g = x.createLinearGradient(0, 230, 0, H); g.addColorStop(0, 'rgba(8,8,6,0)'); g.addColorStop(1, 'rgba(8,8,6,.72)'); x.fillStyle = g; x.fillRect(0, 230, W, 111); streaks(x, 0, 74, W, 150, 16);
}
function backWall(x, m, k) {
  bricks(x, 512, 341, k ? [84, 78, 70] : [96, 66, 54], 19.7, 6.4); const dx = k ? 330 : 90; x.fillStyle = '#121311'; x.fillRect(dx - 6, 120, 92, 221); x.fillStyle = k ? '#3b4440' : '#4a3a30'; x.fillRect(dx, 126, 80, 215); blotches(x, 512, 341, 14, '10,12,10', .4, 20, 100); x.fillStyle = '#15130f'; x.fillRect(dx + 62, 236, 9, 14);
  for (const px of k ? [60, 82] : [300, 440]) { x.fillStyle = '#2f2c28'; x.fillRect(px, 0, 14, 341); x.fillStyle = 'rgba(150,140,120,.25)'; x.fillRect(px + 3, 0, 3, 341); for (let y = 30; y < 341; y += 90) { x.fillStyle = '#201d1a'; x.fillRect(px - 4, y, 22, 8); } }
  paint(x, k ? 'IT LEARNED MY NAME' : 'RUN AT THE FLARES', k ? 200 : 330, k ? 200 : 190, 40, 'rgba(165,160,140,.55)', undefined, true, 250); streaks(x, 0, 0, 512, 300, 24);
}
function poster(x, k) {
  const t = [['#8a8371', '#701a10', ['STAY OFF', 'THE ROOFS'], 'CIVIL DEFENCE NOTICE 4'], ['#2c3a3d', '#a39a7c', ['HARBOUR LIGHT', 'SLEEP WELL'], 'THE ONLY CIGARETTE THAT WATCHES OVER YOU'], ['#77705d', '#151512', ['DONT', 'LOOK UP'], 'IF IT STOPS MOVING IT HAS SEEN YOU']][k];
  x.fillStyle = t[0]; x.fillRect(0, 0, 512, 341); blotches(x, 512, 341, 18, '20,18,12', .3, 20, 120); if (k === 1) { x.fillStyle = 'rgba(190,176,130,.5)'; x.beginPath(); x.arc(400, 120, 74, 0, TAU); x.fill(); x.fillStyle = '#10181a'; x.beginPath(); x.ellipse(400, 130, 26, 40, 0, 0, TAU); x.fill(); x.fillRect(340, 168, 120, 173); }
  paint(x, t[2][0], k === 1 ? 180 : 256, 90, k === 1 ? 50 : 104, t[1], undefined, k !== 1, k === 1 ? 320 : 470); paint(x, t[2][1], k === 1 ? 180 : 256, 200, k === 1 ? 50 : 104, t[1], undefined, k !== 1, k === 1 ? 320 : 470); paint(x, t[3], 256, 302, 22, t[1], 'Arial,sans-serif', false, 470);
  for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(16,15,12,.85)'; const a = rr(0, 500), b = R() < .5 ? 0 : 300; x.beginPath(); x.moveTo(a, b); x.lineTo(a + rr(20, 80), b); x.lineTo(a + rr(0, 60), b + rr(-60, 60)); x.fill(); } streaks(x, 0, 0, 512, 320, 26);
}
function rawMaterials(x) {
  const put = (i, fn) => { const c = canvas(256); fn(c); c.drawImage(grain, 0, 0); x.drawImage(c.canvas, i % 4 * 256, (i >> 2) * 256); };
  const flat = (col, dark = '10,12,10', n = 14, a = .25) => c => { c.fillStyle = col; c.fillRect(0, 0, 256, 256); blotches(c, 256, 256, n, dark, a); };
  const lines = (base, step, hor, dk = .45) => c => { base(c); for (let i = 0; i < 256; i += step) { c.fillStyle = `rgba(0,0,0,${dk})`; hor ? c.fillRect(0, i, 256, 2) : c.fillRect(i, 0, 2, 256); c.fillStyle = `rgba(255,255,240,${rr(0, .1)})`; hor ? c.fillRect(0, i + 2, 256, step - 2) : c.fillRect(i + 2, 0, step - 2, 256); } };
  put(0, flat('#73736c')); put(1, flat('#3b3f3f')); put(2, flat('#2b2b29', '90,92,86', 10, .14)); put(3, c => bricks(c, 256, 256, [104, 68, 55], 14.22, 4.74)); put(4, flat('#54392a', '18,12,8', 22, .45)); put(5, lines(flat('#5f5140', '14,10,6'), 16, false)); put(6, flat('#857c6a', '30,28,22', 16, .25));
  put(7, c => { flat('#6e6a4c', '28,24,12', 12, .5)(c); c.fillStyle = 'rgba(60,40,30,.35)'; for (let i = 0; i < 256; i += 32) c.fillRect(i, 0, 11, 256); blotches(c, 256, 256, 6, '10,9,6', .55); });
  put(8, c => { flat('#4a4842')(c); for (let i = 0; i < 260; i++) { c.fillStyle = grey(rr(40, 120), .8, [1, .95, .88]); c.save(); c.translate(rr(12, 244), rr(12, 244)); c.rotate(rr(0, 3)); c.fillRect(-rr(2, 9), -rr(2, 7), rr(4, 18), rr(4, 12)); c.restore(); } });
  put(9, lines(flat('#5a5f5a', '60,34,18', 12, .4), 12, false, .5)); put(10, flat('#191b1b', '60,34,20', 9, .4)); put(11, lines(flat('#4b4136', '8,7,5', 12, .5), 20, true)); put(12, lines(flat('#6c6e66', '20,18,14'), 10, true, .7)); put(13, flat('#77756a', '24,26,22', 22, .32)); put(14, c => { flat('#4b5a58', '14,16,14', 14, .5)(c); c.fillStyle = 'rgba(160,160,130,.14)'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) c.fillRect(i * 32 + (j & 1) * 16, j * 32, 10, 10); }); put(15, flat('#060707'));
}
function makeAtlas() {
  const S = G.touch ? 512 : 1024, data = new Uint8Array(S * S * 4 * LAYERS), x = canvas(S), m = canvas(S); makeGrain();
  let n = 0; const cells = f => { for (let c = 0; c < 6; c++) { const ox = c % 2 * 512, oy = (c >> 1) * 341.333; x.save(); m.save(); for (const q of [x, m]) { q.translate(ox, oy); q.beginPath(); q.rect(0, 0, 512, 341.4); q.clip(); } f(n++); x.drawImage(grain, 0, 0, 512, 342); x.restore(); m.restore(); } };
  const slot = i => i < 13 ? shop(x, m, SHOPS[i]) : i < 15 ? backWall(x, m, i - 13) : poster(x, i - 15);
  for (let l = 0; l < LAYERS; l++) {
    x.setTransform(S / 1024, 0, 0, S / 1024, 0, 0); m.setTransform(S / 1024, 0, 0, S / 1024, 0, 0); m.fillStyle = '#000'; m.fillRect(0, 0, 1024, 1024);
    if (l < 5) facade(x, m, l); else if (l === 7) rawMaterials(x); else cells(slot);
    const a = new Uint32Array(x.getImageData(0, 0, S, S).data.buffer), b = l === 7 ? null : m.getImageData(0, 0, S, S).data, o = new Uint32Array(data.buffer, l * S * S * 4, S * S);
    for (let i = 0; i < a.length; i++) o[i] = (a[i] & 0xffffff) | (b ? b[i * 4] << 24 : 0);
  }
  const t = new THREE.DataArrayTexture(data, S, S, LAYERS); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// Tileable noise: R soft clouds, G fine grain, B cracks (1 on the crack), A a second cloud field
function makeNoise() {
  const S = 256, d = new Uint8Array(S * S * 4);
  const clouds = (base, oct) => { const out = new Float32Array(S * S); let amp = 1; for (let o = 0; o < oct; o++, amp *= .55) { const n = base << o, g = new Float32Array(n * n).map(() => R()); for (let y = 0; y < S; y++) { const v = y / S * n, j = v | 0; let fy = v - j; fy = fy * fy * (3 - 2 * fy); const j1 = (j + 1) % n; for (let x = 0; x < S; x++) { const u = x / S * n, i = u | 0, i1 = (i + 1) % n; let fx = u - i; fx = fx * fx * (3 - 2 * fx); out[y * S + x] += amp * ((g[j * n + i] * (1 - fx) + g[j * n + i1] * fx) * (1 - fy) + (g[j1 * n + i] * (1 - fx) + g[j1 * n + i1] * fx) * fy); } } } let mean = 0, sd = 0; for (const v of out) mean += v; mean /= out.length; for (const v of out) sd += (v - mean) ** 2; sd = Math.sqrt(sd / out.length); return out.map(v => clamp(.5 + (v - mean) / sd * .19)); };
  const a = clouds(4, 5), b = clouds(64, 2), c = clouds(5, 5), K = 7, pt = Array.from({ length: K * K }, () => [R(), R()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, u = (x / S + (a[i] - .5) * .12) * K, v = (y / S + (c[i] - .5) * .12) * K, iu = Math.floor(u), iv = Math.floor(v); let d1 = 9, d2 = 9; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const g = pt[((iv + q + K) % K) * K + (iu + p + K) % K], dd = Math.hypot(iu + p + g[0] - u, iv + q + g[1] - v); if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd; } d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = clamp(1 - (d2 - d1) * 14) * 255; d[i * 4 + 3] = c[i] * 255; }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ------------------------------------------------------------------ materials
const own = { uAtlas: { value: null }, uNoise: { value: null }, uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uSky: { value: new THREE.Color(.1, .11, .1) }, uOpen: { value: OPEN.map(([i, j, t]) => new THREE.Vector3((i + .5) * P, (j + .5) * P, { park: 1, plaza: 2, parking: 3 }[t])) } };
const VERT = s => s.replace('#include <common>', '#include <common>\nvarying vec3 vCW; varying vec3 vCN; varying vec2 vCU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCW=(modelMatrix*vec4(position,1.)).xyz; vCN=normal; vCU=uv;');
const HEAD = `#include <common>
precision highp sampler2DArray;
varying vec3 vCW; varying vec3 vCN; varying vec2 vCU;
uniform sampler2DArray uAtlas; uniform sampler2D uNoise,uRefl; uniform mat4 uReflM; uniform float uReflOn,uT,uN; uniform vec3 uSky; uniform vec3 uOpen[3];
float ch1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 ch3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
`;
function facadeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, own, { uT: U.uT, uN: U.uN }); s.vertexShader = VERT(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', HEAD).replace('#include <map_fragment>', `
  float cL=floor(vCU.x/64.); vec2 cq=vec2(vCU.x-cL*64.-8.,vCU.y), cg=floor(cq), cf=cq-cg; vec3 an=abs(vCN);
  vec2 wq=(an.y>.6?vCW.xz:an.x>an.z?vCW.zy:vCW.xy)*.25; vec2 d1=dFdx(cq),d2=dFdy(cq),w1=dFdx(wq),w2=dFdy(wq); vec3 tc; float fac=step(cL,4.5); float raw=step(6.5,cL)*step(cL,7.5);
  if(fac>.5){ float id=floor(ch1(cg+cL*17.3)*15.99); tc=vec3((mod(id,4.)+clamp(cf.x,.004,.996))*.25,(floor(id*.25)+clamp(1.-cf.y,.004,.996))*.25,cL); d1*=.25; d2*=.25; }
  else if(raw>.5){ vec2 k=clamp(fract(wq),.006,.994); tc=vec3((mod(cg.x,4.)+k.x)*.25,(floor(cg.x*.25)+1.-k.y)*.25,7.); d1=clamp(w1*.25,-.03,.03); d2=clamp(w2*.25,-.03,.03); }
  else tc=vec3(cq,cL);
  vec4 tx=textureGrad(uAtlas,tc,d1,d2); float glass=tx.a;
  vec2 gp=an.y>.6?vCW.xz:vec2(vCW.x+vCW.z,vCW.y); vec4 n1=texture2D(uNoise,gp*vec2(.021,.011)), n2=texture2D(uNoise,gp*vec2(.17,.014)), n3=texture2D(uNoise,gp*.9);
  float grime=mix(.7,1.06,smoothstep(.15,16.,vCW.y+(n1.r-.5)*12.)); grime*=mix(1.,.55+.75*n2.r,.75*step(an.y,.6)); grime*=.72+.56*n1.a; grime*=.86+.28*n3.g;
  diffuseColor.rgb*=tx.rgb*mix(grime,1.,glass*.7); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.72,.86,.66),smoothstep(.62,.8,n1.r)*.6);
  float streak=smoothstep(.5,.75,n2.r);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.88,.5,streak),.13,glass);')
      .replace('#include <emissivemap_fragment>', `
  vec3 vd=normalize(vCW-cameraPosition), rd=reflect(vd,normalize(vCN)); float fr=.05+.95*pow(1.-abs(dot(vd,normalize(vCN))),5.);
  totalEmissiveRadiance+=uSky*glass*(fr*.9+.05)*smoothstep(-.3,.5,rd.y+(n1.r-.5)*.5)*(.6+.7*ch1(cg+3.));
  if(fac>.5){ float h=ch1(cg*1.71+cL*5.+11.), dd=distance(vCW,cameraPosition); vec2 b=cf-vec2(cL>2.5&&cL<3.5?.315:.5,.4);
    float fig=max(smoothstep(.062,.05,length((b-vec2(0.,.13))*vec2(1.,.82))),smoothstep(.1,.085,length(max(abs(b*vec2(1.,1.))-vec2(.03,.16)+vec2(0.,-.0),0.)+vec2(0.,step(.0,b.y)*b.y*.55))))*smoothstep(17.,24.,dd);
    if(h<.0095){ float fl=h<.003?step(.25,texture2D(uNoise,vec2(uT*.31,h*90.)).r):1.; totalEmissiveRadiance+=vec3(1.,.72,.22)*(.55+.5*cf.y)*glass*fl*(.35+.65*uN)*.9*(h>.0055&&(cL<.5||cL>2.5)||h<.0012?1.-fig*.97:1.); }
    else if(h>.9962) totalEmissiveRadiance+=vec3(.5,.55,.5)*fig*glass*mix(.1,.03,uN); }`);
  }; return m;
}
function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .6, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, own, { uT: U.uT, uN: U.uN }); s.vertexShader = VERT(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', HEAD + `
float ro(float x){ return mod(x+29.,58.)-29.; }
float ln(float d,float w,float fw){ return (1.-smoothstep(w,w+fw,d))*min(1.,2.*w/fw+.15); }
vec2 rings(vec2 p){ vec2 g=floor(p),f=p-g-.5; vec3 h=ch3(g+floor(uT*.8+ch1(g+7.))*13.); float t=fract(uT*.8+ch1(g+7.)); vec2 o=f-(h.xy-.5)*.5; float d=length(o),q=d-t*.45; return o/max(d,.01)*sin(q*70.)*smoothstep(.07,0.,abs(q))*(1.-t); }`)
      .replace('#include <map_fragment>', `
  vec2 p=vCW.xz; float cd=distance(vCW,cameraPosition), fw=max(length(dFdx(p)),length(dFdy(p))); float rx=ro(p.x),rz=ro(p.y),ax=abs(rx),az=abs(rz);
  float water=step(vCW.y,-3.), deck=step(p.y,-244.02)*(1.-water), side=step(vCN.y,.5), up=step(.1,vCW.y);
  vec4 nA=texture2D(uNoise,p*.0117+.3), nB=texture2D(uNoise,p*.071), nC=texture2D(uNoise,p*.43), nD=texture2D(uNoise,p*1.7);
  float inter=step(ax,8.)*step(az,8.); float ns=deck>.5?1.:step(ax,8.); float along=ns>.5?p.y:p.x, lat=ns>.5?rx:rz, cross_=deck>.5?30.:ns>.5?az:ax, al=abs(lat); float pud=0., wet=.6, rough=.5, bump=1.; vec3 col; float gut=0.;
  if(up<.5||deck>.5){ // ---- asphalt
    col=vec3(.052,.054,.054)*(.55+.55*nB.r+.35*nA.a)*(.6+.8*nD.g);
    vec2 pg=floor(p/vec2(7.3,9.1)),pf=fract(p/vec2(7.3,9.1)); vec3 ph=ch3(pg); vec2 pe=abs(pf-.5)*2.; float pb=max(pe.x/(.3+.6*ph.y),pe.y/(.25+.6*ph.z)); float inp=step(.62,ph.x)*(1.-smoothstep(.98,1.,pb)); col*=mix(1.,ph.y>.5?.62:1.35,inp); col*=1.-.6*step(.62,ph.x)*smoothstep(.06,.0,abs(pb-1.))*step(fw,.2);
    float cr=texture2D(uNoise,p*.052+nB.ra*.02).b*smoothstep(.45,.7,nA.r+.1)+nC.b*.55*smoothstep(.55,.75,nB.a); cr*=smoothstep(.35,.05,fw); col*=1.-.8*min(cr,1.); bump+=cr*2.;
    float worn=smoothstep(.34,.62,nC.r*.5+nB.a*.5)*(.45+.55*nD.g), pt=0., yl=0., free=step(13.2,cross_)*(1.-inter);
    yl=max(ln(abs(al-.16),.06,fw),0.)*free; pt=ln(abs(al-3.9),.06,fw)*step(fract(along/7.),.42)*free; if(deck>.5) pt=max(pt,ln(abs(al-6.6),.07,fw));
    float cw=smoothstep(8.9,8.9+fw+.02,cross_)*(1.-smoothstep(11.9,11.9+fw+.02,cross_))*step(cross_,13.); float st=abs(fract(lat/1.15)-.5)*1.15; pt=max(pt,cw*mix(1.-smoothstep(.27,.27+fw+.02,st),.5,smoothstep(.3,1.,fw))*(1.-inter));
    pt=max(pt,ln(abs(cross_-12.75),.16,fw)*step(0.,lat*(ns>.5?-1.:1.)*sign(ns>.5?rz:rx)*-1.)*(1.-inter));
    col=mix(col,vec3(.34,.34,.31),pt*worn*.8); col=mix(col,vec3(.3,.21,.06),yl*worn*.75);
    vec2 mg=floor(p/29.); vec3 mh=ch3(mg+5.); float md=length(p-(mg+.5)*29.-(mh.xy-.5)*vec2(8.,9.)-vec2(14.5,-14.5)*step(.5,mh.z)); if(md<.5&&up<.5){ col=vec3(.035)*(1.+step(.5,fract(p.x*7.))*step(.5,fract(p.y*7.))*.8)*(1.+smoothstep(.06,0.,abs(md-.42))); rough=.35; }
    gut=smoothstep(4.5,7.9,al)*(1.-inter)*(1.-deck); col*=1.-.35*smoothstep(7.,7.8,al)*(1.-inter); if(deck>.5){ float ej=abs(fract(p.y/24.)-.5)*24.; col*=1.-.8*ln(ej,.12,fw); }
    col=mix(col,vec3(.07,.05,.03)*(.5+nD.g),smoothstep(.55,.8,nC.a*.6+gut*.35)*gut*.8);
    float w=nA.r*.55+nB.r*.45+gut*.1+inter*.02; pud=smoothstep(.5,.56,w); wet=smoothstep(.3,.5,w); rough=mix(.56,.3,wet);
  } else { // ---- raised slabs, alleys, open blocks
    float e=min(max(ax-8.,0.)+step(ax,8.)*99.,max(az-8.,0.)+step(az,8.)*99.); if(max(abs(p.x),p.y)>240.) e=max(abs(p.x),p.y)-240.; float inn=step(3.5,e);
    vec2 sq=p/1.75,sg=floor(sq),sf=abs(fract(sq)-.5)*1.75; float j=max(ln(.875-sf.x,.018,fw),ln(.875-sf.y,.018,fw)); vec3 sh=ch3(sg);
    col=vec3(.155,.152,.14)*(.6+.45*nB.r+.3*nA.a)*(.78+.34*sh.x)*(.75+.5*nD.g); col*=1.-.72*j; float ck=nC.b*step(.72,sh.y)*smoothstep(.25,.05,fw); col*=1.-.7*ck; col=mix(col,vec3(.03,.032,.02),step(.965,sh.z)*.8);
    if(e<.3){ col=vec3(.2,.2,.185)*(.6+.5*nB.r)*(.8+.4*nD.g); float kj=abs(fract(along*.4)-.5)/.4; col*=1.-.6*ln(.5/.4-kj,.02,fw); } bump+=ck+j;
    float ty=0.; for(int i=0;i<3;i++) if(max(abs(p.x-uOpen[i].x),abs(p.y-uOpen[i].y))<17.5) ty=uOpen[i].z;
    if(inn>.5){
      if(ty==1.){ float gr=smoothstep(.35,.6,nB.r*.6+nC.a*.4); col=mix(vec3(.05,.037,.024),vec3(.075,.077,.035),gr)*(.5+nD.g); vec2 b=abs(p-uOpen[0].xy); float path=1.-smoothstep(1.5,1.9,min(b.x,b.y)+(nC.r-.5)*.5); float rg=abs(length(b)-6.5); path=max(path,1.-smoothstep(1.2,1.5,rg)); col=mix(col,vec3(.13,.12,.105)*(.55+.5*nC.r)*(.7+.6*nD.g),path); bump=2.5; }
      else if(ty==2.){ vec2 q=p/1.2; float k=mod(floor(q.x)+floor(q.y),2.); vec2 f2=abs(fract(q)-.5)*1.2; col=mix(vec3(.17,.165,.15),vec3(.095,.1,.1),k)*(.55+.5*nB.r)*(.75+.5*nD.g)*(1.-.6*max(ln(.6-f2.x,.015,fw),ln(.6-f2.y,.015,fw))); }
      else { col=vec3(.06,.061,.058)*(.55+.9*nB.r)*(.65+.7*nD.g); if(ty==3.){ vec2 b=p-uOpen[2].xy; float row=abs(abs(b.y)-9.); float bl=ln(abs(fract(b.x/2.7)-.5)*2.7,.05,fw)*step(row,5.2)*step(abs(b.x),16.3); bl=max(bl,ln(abs(abs(b.y)-14.2),.05,fw)*step(abs(b.x),16.3)); col=mix(col,vec3(.33,.33,.3),bl*smoothstep(.3,.6,nC.r)*.8); col*=1.-.7*nC.b*smoothstep(.4,.7,nA.r)*smoothstep(.3,.05,fw); } }
    }
    float w=nA.r*.5+nB.r*.5-.03+inn*.03; pud=smoothstep(.55,.61,w)*step(.3,e)*(ty==1.?.5:1.); wet=smoothstep(.34,.58,w); rough=mix(.66,.36,wet); if(ty==1.) rough+=.2;
  }
  col*=mix(1.,.55,wet); col=mix(col,col*.35+vec3(.004,.005,.004),pud); rough=mix(rough,.06,pud);
  if(side>.5){ col=vec3(.12)*(.5+nB.r); pud=0.; wet=.3; rough=.7; }
  vec2 rp=vec2(0.); if(cd<32.) rp=(rings(p*1.9)+rings(p*2.7+4.3))*smoothstep(32.,8.,cd);
  vec2 g1=texture2D(uNoise,p*.35+uT*vec2(.021,.013)).ra-.5, g2=(vec2(nD.g,texture2D(uNoise,p.yx*1.7+.37).g)-.5)*bump;
  vec2 nn=mix(g2*.34*smoothstep(.3,.04,fw)+(nC.ra-.5)*.1,g1*.018+rp*.11,pud);
  if(water>.5){ vec2 w1=texture2D(uNoise,p*.021+uT*vec2(.006,.011)).ra-.5,w2=texture2D(uNoise,p*.093-uT*vec2(.017,.009)).ar-.5,w3=texture2D(uNoise,p*.4+uT*.05).ra-.5; nn=w1*.12+w2*.12+w3*.07*smoothstep(1.,.1,fw); col=vec3(.006,.009,.009); pud=1.; wet=1.; rough=.12; }
  diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;')
      .replace('#include <normal_fragment_maps>', 'if(side<.5) normal=normalize((viewMatrix*vec4(nn.x,1.,nn.y,0.)).xyz);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=uReflOn>.5?.12:.8;   // the mirror replaces the sky map')
      .replace('#include <opaque_fragment>', `
  { vec3 vd=(cameraPosition-vCW)/cd; float c=clamp(vd.y,0.,1.); float F=.03+.97*pow(1.-c,mix(5.,3.6,pud)); float k=side>.5?0.:F*mix(mix(.6,1.,wet),1.,pud);
    vec3 rf=uSky*.9;
    if(uReflOn>.5&&side<.5){ vec4 q=uReflM*vec4(p.x,0.,p.y,1.); vec2 s=q.xy/q.w; float near=clamp(14./cd,.25,1.6);
      s+=nn*mix(.10,.35,pud)*near*vec2(.6,1.)*(water>.5?.6:1.); float lod=mix(mix(3.6,2.5,wet),water>.5?1.6:.0,pud), str=mix(.032,water>.5?.02:.0016,pud), jt=(nD.g-.5)*str; rf=vec3(0.); float sw=0.;
      for(int i=-2;i<=2;i++){ float fi=float(i), ww=1.-abs(fi)*.27; rf+=min(textureLod(uRefl,clamp(s+vec2(jt*.3,fi*str+jt),.002,.998),lod).rgb,vec3(6.))*ww; sw+=ww; } rf/=sw; }
    outgoingLight=outgoingLight*(1.-k)+rf*k; }
  #include <opaque_fragment>`);
  }; return m;
}

// ------------------------------------------------------------------ geometry helpers (all go into one Batch)
let B, main, fine, X = null; const tmp = new THREE.Matrix4(), geos = new Map(), pv = new THREE.Vector3();
function geo(kind, cell) {                    // unit box/cylinder/cone whose uv only says which raw material to use
  const k = kind + cell; let g = geos.get(k); if (g) return g; g = kind === 'b' ? new THREE.BoxGeometry(1, 1, 1) : kind === 'c' ? new THREE.CylinderGeometry(.5, .5, 1, 9) : kind === 'k' ? new THREE.CylinderGeometry(.05, .58, 1, 9) : new THREE.CylinderGeometry(.5, .5, 1, 5, 1, true);
  const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 7 * 64 + 8 + cell + .5, .5); geos.set(k, g); return g;
}
const put = (g, m, col) => B.add(g, X ? tmp.copy(X).multiply(m) : m, col);
const box = (x, y, z, sx, sy, sz, cell, col = 0xffffff, rx = 0, ry = 0, rz = 0) => put(geo('b', cell), M(x, y, z, sx, sy, sz, rx, ry, rz), col);
const span = (x0, x1, y0, y1, z0, z1, cell, col) => box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, cell, col);
const cyl = (kind, x, y, z, r, h, cell, col = 0xffffff) => put(geo(kind, cell), M(x, y, z, r * 2, h, r * 2), col);
const qa = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), mm = new THREE.Matrix4();
function beam(a, b, t, cell, col = 0xffffff, kind = 'b') { va.set(...a); vb.set(...b).sub(va); const l = vb.length(); qa.setFromUnitVectors(up, vb.normalize()); va.addScaledVector(vb, l / 2); put(geo(kind, cell), mm.compose(va, qa, sc.set(t, l, t)), col); }
function quad(a, b, c, d, uv, col) { if (X) [a, b, c, d] = [a, b, c, d].map(q => pv.set(...q).applyMatrix4(X).toArray()); B.quad(a, b, c, d, uv, col); }
// vertical quad from (xa,za) to (xb,zb), counter-clockwise seen from outside
const vquad = (xa, za, xb, zb, y0, y1, uv, col) => quad([xa, y0, za], [xb, y0, zb], [xb, y1, zb], [xa, y1, za], uv, col);
const rawUV = cell => { const u = 7 * 64 + 8 + cell + .5; return [[u, .5], [u, .5], [u, .5], [u, .5]]; };
const slotUV = i => { const l = i < 6 ? 5 : i < 12 ? 6 : 8, c = i % 6, u = l * 64 + 8 + (c % 2) * .5, v = (c >> 1) / 3, e = .002; return [[u + e, v + 1 / 3 - e], [u + .5 - e, v + 1 / 3 - e], [u + .5 - e, v + e], [u + e, v + e]]; };
const detail = f => (...a) => { const o = B; B = fine; f(...a); B = o; };   // small parts: a second Batch, hidden once the fog has eaten them
const STYLE = [ // bay width, floor height, trim material, tints
  { bw: 3.2, fh: 3.3, trim: C.stone, tint: [0xffffff, 0xd8c8bc, 0xb9b0a8, 0xe8d0b8, 0x9c9c9a] }, { bw: 4.2, fh: 3.5, trim: C.concrete, tint: [0xffffff, 0xc8ccc4, 0xa4aaa6, 0xd8d0c0] },
  { bw: 3.5, fh: 3.7, trim: C.metal, tint: [0xffffff, 0xd0e4e0, 0xd8ccb8] }, { bw: 3.6, fh: 3.6, trim: C.stone, tint: [0xffffff, 0xd0ccc0, 0xb4b4ac, 0xe4d4b8] }, { bw: 3.3, fh: 3.0, trim: C.plaster, tint: [0xffffff, 0xc0ccc4, 0xd8c8b0, 0xa8aca8] }];
const facesOf = (x0, x1, z0, z1) => ({ s: [x0, z1, x1, z1, 0, 1], n: [x1, z0, x0, z0, 0, -1], e: [x1, z1, x1, z0, 1, 0], w: [x0, z0, x0, z1, -1, 0] });
const blink = [];                             // rooftop red lights
const shade = (hex, k) => { const c = new THREE.Color(hex); return c.multiplyScalar(k).getHex(); };
function facadeUV(st, bays, floors) { const u = st * 64 + 8 + (rr(0, 40) | 0), v = rr(0, 400) | 0; return [[u, v], [u + bays, v], [u + bays, v + floors], [u, v + floors]]; }

// ------------------------------------------------------------------ parts
const fireEscape = detail((f, y0, floors, fh) => {
  const [xa, za, xb, zb, nx, nz] = f, w = Math.hypot(xb - xa, zb - za), tx = (xb - xa) / w, tz = (zb - za) / w, c = rr(3.5, w - 3.5), t = C.iron; let dir = 1;
  const at = (u, y, o, su, sy, so, rz = 0) => { const x = xa + tx * (c + u) + nx * o, z = za + tz * (c + u) + nz * o; if (nx) box(x, y, z, so, sy, su, t, 0xffffff, rz * nx); else box(x, y, z, su, sy, so, t, 0xffffff, 0, 0, rz * nz); };
  for (let k = 0; k < floors; k++) { const y = y0 + k * fh + .1; at(0, y, .62, 3.6, .07, 1.2); at(0, y + 1, 1.2, 3.6, .05, .05); at(0, y + .55, 1.2, 3.6, .04, .04); for (const u of [-1.78, -.6, .6, 1.78]) at(u, y + .5, 1.2, .05, 1, .05); for (const u of [-1.78, 1.78]) at(u, y + 1, .62, .05, .05, 1.2); if (k < floors - 1) { const l = Math.hypot(2.6, fh); at(0, y + fh / 2, .75, l, .07, .55, Math.atan2(fh, 2.6) * dir); at(0, y + fh / 2 + .8, 1.03, l, .04, .04, Math.atan2(fh, 2.6) * dir); dir = -dir; } }
  at(1.3, y0 - 1.1, .9, .06, 2.4, .06); at(.9, y0 - 1.1, .9, .06, 2.4, .06); for (let i = 0; i < 6; i++) at(1.1, y0 - 2.1 + i * .4, .9, .4, .04, .04);
});
const roofClutter = detail((x0, x1, z0, z1, y, big, tall) => {
  const w = x1 - x0, d = z1 - z0, px = () => rr(x0 + 1.8, x1 - 1.8), pz = () => rr(z0 + 1.8, z1 - 1.8); if (w < 6 || d < 6) return;
  const hx = rr(x0 + 3, x1 - 3), hz = rr(z0 + 3, z1 - 3); box(hx, y + 1.5, hz, 3.6, 3, 3, C.plaster, 0xb0b0a8); box(hx, y + 3.08, hz, 4, .18, 3.4, C.metal);
  for (let i = 0, n = 2 + R() * 4; i < n; i++) { const a = px(), b = pz(), s = rr(.9, 1.9); box(a, y + .6 * s, b, 1.3 * s, 1 * s, 1 * s, C.vent, 0xffffff, 0, R() < .5 ? 0 : Math.PI / 2); } for (let i = 0; i < 3; i++) cyl('c', px(), y + .7, pz(), .18, 1.4, C.rust);
  if (big && R() < .62) { const a = rr(x0 + 3, x1 - 3), b = rr(z0 + 3, z1 - 3), r = rr(1.5, 2.2), h = rr(2.6, 3.8), ly = rr(2.4, 4.5); for (const i of [-1, 1]) for (const j of [-1, 1]) beam([a + i * r * .8, y, b + j * r * .8], [a + i * r * .6, y + ly, b + j * r * .6], .16, C.iron); beam([a - r * .8, y + .3, b - r * .8], [a + r * .6, y + ly, b - r * .6], .07, C.iron); beam([a + r * .8, y + .3, b + r * .8], [a - r * .6, y + ly, b + r * .6], .07, C.iron); cyl('c', a, y + ly + h / 2, b, r, h, C.wood); for (const q of [.15, .5, .85]) cyl('c', a, y + ly + h * q, b, r + .05, .09, C.iron); cyl('k', a, y + ly + h + .65, b, r, 1.3, C.tar, 0xffffff); }
  if (tall || R() < .22) { const a = px(), b = pz(), h = tall ? rr(9, 19) : rr(5, 9), t = R() < .2 ? rr(-.22, .22) : 0; const top = [a + t * h, y + h, b]; beam([a, y, b], top, .17, C.iron); for (let k = .45; k < 1; k += .17) { const q = [a + t * h * k, y + h * k, b]; beam([q[0] - 1.1 * (1.2 - k), q[1], q[2]], [q[0] + 1.1 * (1.2 - k), q[1], q[2]], .06, C.iron); } for (const s of [-1, 1]) beam([a + s * 2.2, y, b + 1.6], [a + t * h * .7, y + h * .7, b], .035, C.iron); if (tall) blink.push([...top]); }
});
function billboard(x, z, y, nx, nz, w, h, slot) { const tx = nz, tz = -nx; for (const s of [-.4, 0, .4]) { beam([x + tx * w * s - nx * .3, y, z + tz * w * s - nz * .3], [x + tx * w * s - nx * .3, y + h + 2, z + tz * w * s - nz * .3], .16, C.rust); beam([x + tx * w * s - nx * 2.6, y, z + tz * w * s - nz * 2.6], [x + tx * w * s - nx * .3, y + h * .7 + 2, z + tz * w * s - nz * .3], .1, C.rust); } const a = [x - tx * w / 2, z - tz * w / 2], b = [x + tx * w / 2, z + tz * w / 2]; vquad(a[0], a[1], b[0], b[1], y + 2, y + 2 + h, slotUV(slot), 0xffffff); vquad(b[0], b[1], a[0], a[1], y + 2, y + 2 + h, rawUV(C.corr), 0x888888); }
// Street level: bays with their own shopfront, pilasters, lintel, awnings and blade signs
const lastShop = [];
const streetFront = detail((f, shops, tint) => {
  const [xa, za, xb, zb, nx, nz] = f, w = Math.hypot(xb - xa, zb - za), n = Math.max(1, Math.round(w / 5.83)), tx = (xb - xa) / w, tz = (zb - za) / w, bw = w / n; const pos = (u, o) => [xa + tx * u + nx * o, za + tz * u + nz * o];
  const bx = (u, y, o, su, sy, so, cell, col, tilt = 0) => { const [x, z] = pos(u, o); if (nx) box(x, y, z, so, sy, su, cell, col, 0, 0, -tilt * nx); else box(x, y, z, su, sy, so, cell, col, tilt * nz); };
  for (let i = 0; i < n; i++) {
    B = main; let s; if (shops) { do s = R() * 13 | 0; while (lastShop.includes(s)); lastShop.push(s); if (lastShop.length > 4) lastShop.shift(); } else s = 13 + (R() * 2 | 0); const a = pos(i * bw, 0), b = pos((i + 1) * bw, 0); vquad(a[0], a[1], b[0], b[1], KERB, Y1, slotUV(s), shops ? 0xffffff : 0xb0b0b0); B = fine;
    if (!shops) continue; const u = (i + .5) * bw;
    if (i) bx(i * bw, KERB + SHOP / 2, .1, .5, SHOP, .32, C.stone, tint);
    const k = R(); if (k < .3) { const t = R() < .25 ? .9 : .42; bx(u, 3.1 - (t > .5 ? .3 : 0), .62, bw - .9, .06, 1.35, C.corr, [0x9a5a48, 0x6a7a70, 0x8a8468][R() * 3 | 0], t); } else if (k < .5) { bx(u + bw * .38, 4.9, .75, .14, 1.9, 1.05, C.metal, [0x7a3a30, 0x4a6a70, 0x8c8050][R() * 3 | 0]); bx(u + bw * .38, 5.5, .35, .06, .06, .7, C.iron, 0xffffff); } else if (k < .6) bx(u, 3.75, .12, bw - .8, .5, .2, C.metal, 0x555555);
  }
  bx(w / 2, Y1, .16, w + .3, .34, .42, C.stone, tint);
});
function solidFor(x0, x1, z0, z1, h, y0) { const s = { x0, x1, z0, z1, h }; if (y0) s.y0 = y0; G.solids.push(s); }

// A whole building. street: which faces ('nsew') look at a street; skip: faces never seen.
function building(x0, x1, z0, z1, h, st, { street = 'nsew', skip = '', setbacks = true, register = true } = {}) {
  const S = STYLE[st], tint = R.pick(S.tint), F = facesOf(x0, x1, z0, z1), w = x1 - x0, d = z1 - z0, floors = Math.max(2, Math.round((h - Y1) / S.fh)); h = Y1 + floors * S.fh;
  for (const k in F) if (!skip.includes(k)) streetFront(F[k], street.includes(k), tint);
  // tiers: [floor where it ends, inset]
  let tiers = [[floors, 0]]; const inset = Math.min(w, d); if (setbacks && floors > 9 && inset > 15 && st !== 4 && R() < .8) { const a = Math.round(floors * rr(.42, .62)), i1 = rr(2, 3.4); tiers = [[a, 0], [floors, i1]]; if (floors > 17 && inset > 24 && R() < .75) tiers = [[a, 0], [Math.round(floors * rr(.72, .84)), i1], [floors, i1 + rr(2.5, 4)]]; }
  let f0 = 0; const busy = {}; let bx;
  tiers.forEach(([f1, ins], t) => {
    const a0 = x0 + ins, a1 = x1 - ins, c0 = z0 + ins, c1 = z1 - ins, ya = Y1 + f0 * S.fh, yb = Y1 + f1 * S.fh, FF = facesOf(a0, a1, c0, c1), nf = f1 - f0, last = t === tiers.length - 1; bx = [a0, a1, c0, c1, yb];
    for (const k in FF) {
      if (skip.includes(k)) continue; const [xa, za, xb, zb, nx, nz] = FF[k], fw = Math.hypot(xb - xa, zb - za), bays = Math.max(1, Math.round(fw / S.bw)), st_ = street.includes(k);
      const blank = !st_ && skip && st !== 2;   // party walls of the closing row are bare brick
      vquad(xa, za, xb, zb, ya, yb, blank ? rawUV(C.brick) : facadeUV(st, bays, nf), shade(tint, st_ ? 1 : .8));
      const rib = (u, su, so, y0 = ya, y1 = yb, cell = S.trim) => { const q = u / fw, x = xa + (xb - xa) * q + nx * so / 2, z = za + (zb - za) * q + nz * so / 2; box(x, (y0 + y1) / 2, z, nx ? so : su, y1 - y0, nx ? su : so, cell, tint); };
      const band = (y, sy, so) => rib(fw / 2, fw + so * 2, so, y - sy / 2, y + sy / 2);
      if (st === 3) for (let i = 0; i <= bays; i += 2) rib(clamp(i * fw / bays, .35, fw - .35), .7, .38, ya, yb + (last ? 1.6 : .8));
      if (st === 2) for (let i = 0; i <= bays; i += 3) rib(clamp(i * fw / bays, .1, fw - .1), .16, .3);
      if (st === 0 || st === 3) for (let i = 4; i < nf; i += 5) band(ya + i * S.fh, .22, .22);
      if (st === 1) for (let i = 1; i < nf; i += nf > 14 ? 2 : 1) if (st_) band(ya + i * S.fh, .3, .3);
      if (st === 4 && t === 0 && st_ && !skip) { busy[k] = 1; for (let c = 1; c < bays - 1; c += 3) for (let i = 1; i < nf; i++) { if (R() < .12) continue; const u = (c + .5) * fw / bays, y = ya + i * S.fh, x = xa + (xb - xa) * u / fw, z = za + (zb - za) * u / fw; box(x + nx * .6, y, z + nz * .6, nx ? 1.2 : 2.8, .14, nx ? 2.8 : 1.2, C.concrete, tint); box(x + nx * 1.16, y + .5, z + nz * 1.16, nx ? .07 : 2.8, .95, nx ? 2.8 : .07, C.corr, tint, 0, 0, 0); } }
      if (!blank) { band(yb - .2, .5, st === 2 ? .12 : .5); if (st === 0 || st === 3) band(yb - .75, .3, .28); }
      if (st === 0 && t === 0 && !busy[k] && nf < 16 && fw > 11 && R() < (st_ ? .38 : .55)) { busy[k] = 1; fireEscape(FF[k], ya + S.fh * .15, Math.min(nf, 9), S.fh); }
      if (t === 0 && st_ && !busy[k] && fw > 12 && nf > 4 && R() < .07) { busy[k] = 1; const u = rr(.3, .7), cx = xa + (xb - xa) * u + nx * .4, cz = za + (zb - za) * u + nz * .4, hw = 4.6, tx = (xb - xa) / fw, tz = (zb - za) / fw, y = ya + S.fh * rr(1, 2.5); vquad(cx - tx * hw, cz - tz * hw, cx + tx * hw, cz + tz * hw, y, y + 6.1, slotUV(R() < .5 ? 15 : 17), 0xffffff); }
      if (register && t === 0 && !busy[k] && yb > 11 && fw > 9) G.walls.push({ x: (xa + xb) / 2, z: (za + zb) / 2, nx, nz, w: fw, h: yb });
    }
    quad([a0, yb, c1], [a1, yb, c1], [a1, yb, c0], [a0, yb, c0], rawUV(C.tar));
    const pk = rr(.6, 1.2), o = .15; for (const [p0, p1, q0, q1] of [[a0, a1, c0, c0 + .3], [a0, a1, c1 - .3, c1], [a0, a0 + .3, c0, c1], [a1 - .3, a1, c0, c1]]) span(p0 - o * 0, p1, yb, yb + pk, q0, q1, S.trim, tint);
    if (register) solidFor(a0, a1, c0, c1, yb, t ? ya : 0); f0 = f1;
  });
  const [a0, a1, c0, c1, y] = bx, tall = h > 62;
  if (st === 3 && tall) { let s = Math.min(a1 - a0, c1 - c0) * .55, yy = y; for (let i = 0; i < 3; i++) { const q = rr(3, 5); box((a0 + a1) / 2, yy + q / 2, (c0 + c1) / 2, s, q, s, C.stone, tint); yy += q; s *= .62; } beam([(a0 + a1) / 2, yy, (c0 + c1) / 2], [(a0 + a1) / 2, yy + 13, (c0 + c1) / 2], .35, C.iron); blink.push([(a0 + a1) / 2, yy + 13.2, (c0 + c1) / 2]); }
  else if (st === 2 && tall) { span(a0 + 3, a1 - 3, y, y + 4.5, c0 + 3, c1 - 3, C.vent, 0x8a8a88); roofClutter(a0 + 3, a1 - 3, c0 + 3, c1 - 3, y + 4.5, false, true); }
  else roofClutter(a0, a1, c0, c1, y, st === 0 || st === 3, tall);
  if (!skip && h < 45 && Math.min(w, d) > 12 && R() < .22) { const k = street[R() * street.length | 0], [xa, za, xb, zb, nx, nz] = facesOf(a0, a1, c0, c1)[k]; billboard((xa + xb) / 2 - nx * .8, (za + zb) / 2 - nz * .8, y, nx, nz, 10.5, 7, 15 + (R() * 3 | 0)); }
  if (register && y < 200 && !skip) G.roofs.push({ x0: a0 + .5, x1: a1 - .5, z0: c0 + .5, z1: c1 - .5, h: y }); return y;
}
// A building with one corner (cx,cz = +-1) ripped off: slabs, wallpapered rooms, bent rebar.
function torn(x0, x1, z0, z1, h, st, cx, cz, street) {
  const S = STYLE[st], tint = R.pick(S.tint), F = facesOf(x0, x1, z0, z1), n = Math.round((h - Y1) / S.fh), f0 = 1 + (R() * 2 | 0), slope = rr(1.9, 2.7); h = Y1 + n * S.fh; for (const k in F) streetFront(F[k], street.includes(k), tint);
  const ex = cx > 0 ? x1 : x0, ez = cz > 0 ? z1 : z0, w = x1 - x0, d = z1 - z0, cut = []; for (let f = 0; f <= n; f++) cut[f] = f < f0 ? -1 : 6 + (f - f0) * slope + rr(-1.6, 1.6);
  for (const k in F) { const [xa, za, xb, zb] = F[k], fw = Math.hypot(xb - xa, zb - za), bays = Math.round(fw / S.bw), uv = facadeUV(st, 1, 1), u0 = uv[0][0] - R() * 0, v0 = uv[0][1]; for (let f = 0; f < n; f++) { let run = -1; const flush = (a, b) => { const A = [xa + (xb - xa) * a / bays, za + (zb - za) * a / bays], E = [xa + (xb - xa) * b / bays, za + (zb - za) * b / bays], y = Y1 + f * S.fh; vquad(A[0], A[1], E[0], E[1], y, y + S.fh, [[u0 + a, v0 + f], [u0 + b, v0 + f], [u0 + b, v0 + f + 1], [u0 + a, v0 + f + 1]], tint); vquad(E[0], E[1], A[0], A[1], y, y + S.fh, rawUV(C.plaster), 0x909090); }; for (let i = 0; i <= bays; i++) { const q = (i + .5) / bays, x = xa + (xb - xa) * q, z = za + (zb - za) * q, ok = i < bays && Math.abs(x - ex) + Math.abs(z - ez) > cut[f] + (ch(i, f) - .5) * 2.4; if (ok && run < 0) run = i; if (!ok && run >= 0) { flush(run, i); run = -1; } } } }
  for (let f = f0; f <= n; f++) { const y = Y1 + f * S.fh, c = f === n ? cut[n] : Math.min(cut[f], cut[Math.max(f - 1, 0)] + 1.5), N = 9; for (let i = 0; i < N; i++) { const dz = (i + .5) * d / N, lim = clamp(c - dz + rr(-.7, .7), 0, w); if (lim > w - .5) continue; const z = ez - cz * dz, a = ex - cx * lim, b = ex - cx * w; span(Math.min(a, b), Math.max(a, b), y - .28, y, z - d / N / 2, z + d / N / 2, f === n ? C.tar : C.floor, 0xffffff); if (lim > .5) { if (R() < .6) for (let r = 0; r < 2; r++) beam([a, y - .15, z + rr(-1.5, 1.5)], [a + cx * rr(.6, 2), y - rr(.1, 1.4), z + rr(-1.8, 1.8)], .045, C.rust); if (R() < .14) box(a + cx * .8, y - 1.2, z, 2, .25, 2.2, C.concrete, 0xffffff, rr(-.3, .3), 0, -cx * rr(.8, 1.3)); } } }
  for (let f = f0; f < n; f++) { const y = Y1 + f * S.fh, c = cut[f], cell = R() < .5 ? C.paper : C.paper2; for (const k of [.36, .72]) { const dz = d * k, lx = clamp(c - dz + .8, 0, w), z = ez - cz * dz, a = ex - cx * lx, b = ex - cx * w; if (lx < w - 2) span(Math.min(a, b), Math.max(a, b), y, y + S.fh - .28, z - .08, z + .08, cell, 0xffffff); const dx = w * k, lz = clamp(c - dx + .8, 0, d), x = ex - cx * dx, a2 = ez - cz * lz, b2 = ez - cz * d; if (lz < d - 2) span(x - .08, x + .08, y, y + S.fh - .28, Math.min(a2, b2), Math.max(a2, b2), cell, 0xffffff); } for (const [p, q] of [[.33, .33], [.66, .33], [.33, .66], [.66, .66]]) if (w * p + d * q > c - 2) box(ex - cx * w * p, y + S.fh / 2, ez - cz * d * q, .5, S.fh, .5, C.concrete); }
  for (let i = 0; i < 26; i++) { const s = rr(.25, .9), a = rr(0, 12), b = rr(0, 12); box(ex - cx * a, Y1 + rr(.1, .9) + f0 * S.fh - (f0 > 1 ? S.fh : 0), ez - cz * b, s * 1.6, s, s * 1.2, C.rubble, 0xffffff, rr(-.6, .6), rr(0, 3), rr(-.5, .5)); } for (let i = 0; i < 14; i++) { const s = rr(.15, .42); box(ex + cx * rr(.3, 3), KERB + s * .3, ez + cz * rr(-9, 3), s * 1.7, s, s * 1.3, C.rubble, 0xffffff, rr(-.5, .5), rr(0, 3), rr(-.5, .5)); }
  solidFor(x0, x1, z0, z1, Y1 + f0 * S.fh); solidFor(cx > 0 ? x0 : x0 + 10, cx > 0 ? x1 - 10 : x1, cz > 0 ? z0 : z0 + 10, cz > 0 ? z1 - 10 : z1, h, Y1);
}
const ch = (i, f) => { const s = Math.sin(i * 127.1 + f * 311.7) * 43758.5; return s - Math.floor(s); };
// The opening image: a tower that fell across the main street and is held up by its neighbour.
function leaning(x0, x1, z0, z1) {
  const y = building(x0, x1, z0, z1, 11, 1, { street: 'nsew', setbacks: false, register: false }); solidFor(x0, x1, z0, z1, y); const th = .385;
  X = new THREE.Matrix4().makeTranslation(x1, y - .6, 0).multiply(new THREE.Matrix4().makeRotationZ(-th)).multiply(new THREE.Matrix4().makeTranslation(-x1, 0, 0));
  const S = STYLE[1], n = 21, H = n * S.fh, F = facesOf(x0, x1, z0 + 1, z1 - 1); for (const k in F) { const [xa, za, xb, zb, nx, nz] = F[k], fw = Math.hypot(xb - xa, zb - za); vquad(xa, za, xb, zb, 0, H, facadeUV(1, Math.round(fw / S.bw), n), 0xc8ccc4); for (let i = 1; i < n; i += 2) box((xa + xb) / 2 + nx * .15, i * S.fh, (za + zb) / 2 + nz * .15, nx ? .3 : fw + .6, .3, nx ? fw + .6 : .3, C.concrete, 0xc8ccc4); }
  quad([x0, 0, z0 + 1], [x1, 0, z0 + 1], [x1, 0, z1 - 1], [x0, 0, z1 - 1], rawUV(C.rubble)); quad([x0, H, z1 - 1], [x1, H, z1 - 1], [x1, H, z0 + 1], [x0, H, z0 + 1], rawUV(C.tar)); roofClutter(x0, x1, z0 + 1, z1 - 1, H, false, true); blink.length && blink[blink.length - 1] && (blink[blink.length - 1] = pv.set(...blink[blink.length - 1]).applyMatrix4(X).toArray());
  for (let i = 0; i < 20; i++) { const z = rr(z0 + 2, z1 - 2), x = rr(x0, x1); beam([x, 0, z], [x + rr(-1, 1), -rr(1, 3.5), z + rr(-1, 1)], .07, C.rust); } X = null;
  for (let i = 0; i < 46; i++) { const s = rr(.5, 2.2), x = rr(x0 + 1, x1 - 2); box(x, y + s * .3 + (x1 - x) * rr(0, .28), rr(z0 + 2, z1 - 2), s * 1.5, s, s * 1.2, C.rubble, 0xffffff, rr(-.7, .7), rr(0, 3), rr(-.7, .7)); } for (let i = 0; i < 40; i++) { const s = rr(.12, .45); box(x1 + rr(.5, 12), s * .3 + .03, rr(z0, z1), s * 1.7, s, s * 1.3, C.rubble, 0xffffff, rr(-.5, .5), rr(0, 3), rr(-.5, .5)); }
}
function alleyStuff(x0, x1, z0, z1, alongZ) { // pipes and cables slung between the two walls
  for (let i = 0; i < 4; i++) { const t = rr(.15, .85), y = rr(6, 13), t2 = t + rr(-.05, .05); const a = alongZ ? [x0, y, z0 + (z1 - z0) * t] : [x0 + (x1 - x0) * t, y, z0], b = alongZ ? [x1, y + rr(-.6, .6), z0 + (z1 - z0) * t2] : [x0 + (x1 - x0) * t2, y + rr(-.6, .6), z1]; beam(a, b, i ? .06 : .35, i ? C.iron : C.rust); }
}

// ------------------------------------------------------------------ the plan
function buildBlocks() {
  const special = { '0,2': 'host', '-1,2': 'lean', '-1,-1': 'torn', '1,1': 'torn', '-3,-3': 'torn', '-2,3': 'torn', '3,-2': 'torn', '-1,0': 'single', '0,-2': 'single', '0,0': 'twin', '0,3': 'twin', '-1,3': 'four', '0,1': 'four', '-1,-2': 'twin', '0,-4': 'twin', '-1,-4': 'four' };
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) {
    const cx = (i + .5) * P, cz = (j + .5) * P, o = OPEN.find(q => q[0] === i && q[1] === j), x0 = cx - IN, x1 = cx + IN, z0 = cz - IN, z1 = cz + IN; if (o) { G.openBlocks.push({ x0, x1, z0, z1, type: o[2] }); continue; }
    const mid = clamp(1 - Math.hypot(cx, cz + 20) / 265), H = (a = 1) => 14 + (rr(4, 26) + mid * rr(22, 84)) * a, k = R(), kind = special[i + ',' + j] || (k < .36 ? 'single' : k < .68 ? 'twin' : 'four'), a = ALLEY / 2;
    const style = h => h > 60 ? R.pick([2, 3, 1, 3, 2]) : h > 34 ? R.pick([0, 1, 3, 4, 2, 0]) : R.pick([0, 0, 4, 1, 3]);
    if (kind === 'host') building(x0, x1, z0, z1, 67, 3, { setbacks: false });
    else if (kind === 'lean') { leaning(cx - 1, x1, z0, z1); const h = H(.6); building(x0, cx - 1 - ALLEY, z0, z1, h, 0, { street: 'nsw' }); alleyStuff(cx - 1 - ALLEY, cx - 1, z0, z1, true); }
    else if (kind === 'single') { const h = clamp(H(1.15), 26, 110); building(x0, x1, z0, z1, h, style(h)); }
    else if (kind === 'torn') { const c = -Math.sign(cx) || 1, d = R() < .5 ? 1 : -1; torn(x0, x1, z0, z1, rr(30, 46), R.pick([0, 4, 1]), c, d, 'nsew'); }
    else if (kind === 'twin') { const h1 = clamp(H(), 16, 100), h2 = clamp(H(), 16, 100); if (R() < .5) { building(x0, cx - a, z0, z1, h1, style(h1), { street: 'nsw' }); building(cx + a, x1, z0, z1, h2, style(h2), { street: 'nse' }); alleyStuff(cx - a, cx + a, z0, z1, true); } else { building(x0, x1, z0, cz - a, h1, style(h1), { street: 'new' }); building(x0, x1, cz + a, z1, h2, style(h2), { street: 'sew' }); alleyStuff(x0, x1, cz - a, cz + a, false); } }
    else for (const s of [-1, 1]) for (const t of [-1, 1]) { const h = clamp(H(.7), 13, 62), sx = s < 0 ? [x0, cx - a] : [cx + a, x1], sz = t < 0 ? [z0, cz - a] : [cz + a, z1]; building(...sx, ...sz, h, style(h), { street: (t < 0 ? 'n' : 's') + (s < 0 ? 'w' : 'e') }); if (t < 0) alleyStuff(...sx, cz - a, cz + a, false); }
  }
  // closing wall: east, west, south
  const D = 15, row = (a, b, f) => { let p = a; while (p < b) { let w = rr(13, 26); if (b - p - w < 12) w = b - p; f(p, p + w, rr(22, 46) + (R() < .22 ? rr(14, 32) : 0)); p += w; } }, st = h => h > 52 ? R.pick([2, 3, 1]) : R.pick([0, 0, 1, 3, 4, 0]);
  row(-L - 12, EDGE + D, (a, b, h) => building(EDGE, EDGE + D, a, b, h, st(h), { street: 'w', skip: 'e', setbacks: false })); row(-L - 12, EDGE + D, (a, b, h) => building(-EDGE - D, -EDGE, a, b, h, st(h), { street: 'e', skip: 'w', setbacks: false })); row(-EDGE, EDGE, (a, b, h) => building(a, b, EDGE, EDGE + D, h, st(h), { street: 'n', skip: 's', setbacks: false }));
}
function buildWaterfront() {
  const z = BRIDGE_Z, W = EDGE + 15, I = C.iron;
  for (const s of [-1, 1]) { const a = Math.min(s * DECK, s * W), b = Math.max(s * DECK, s * W); span(a, b, WATER_Y - 3, KERB - .02, z - .5, z + .02, C.concrete, 0x9a9a92); span(a, b, KERB, .5, z - .35, z + .05, C.concrete, 0xb0b0a8); solidFor(a, b, z - 1.5, z + .1, 1.4);
    for (let x = DECK + .2; x < W; x += 2.6) { if (ch(x | 0, 3) < .07) continue; box(s * x, .9, z - .15, .09, .9, .09, I); } for (const y of [.85, 1.3]) for (let x = DECK; x < W; x += 20.8) { const e = Math.min(x + 20.8, W); box(s * (x + e) / 2, y, z - .15, e - x, .06, .06, I); } for (let x = 30; x < W; x += 34) cyl('c', s * x, .5, z + 1, .2, .7, C.rust); }
  // deck: girders, kerbs, rails, towers, cables
  const Z0 = z, Z1 = DECK_FAR, T = [-292, -396], TH = 56, cabX = DECK + .55; for (const s of [-1, 1]) {
    for (let a = Z0; a > Z1; a -= 58) { const b = Math.max(a - 58, Z1); span(Math.min(s * (DECK - .1), s * (DECK + 1)), Math.max(s * (DECK - .1), s * (DECK + 1)), -2.2, .28, b, a, C.rust, 0xb0b0b0); for (const y of [.75, 1.15]) box(s * (DECK + .05), y, (a + b) / 2, .08, .08, a - b, I); } for (let q = Z0 - 1.4; q > Z1; q -= 2.9) box(s * (DECK + .05), .7, q, .1, .95, .1, I); solidFor(Math.min(s * (DECK - .1), s * (DECK + 1.2)), Math.max(s * (DECK - .1), s * (DECK + 1.2)), Z1, Z0, 1.35);
    for (const t of T) { box(s * (DECK + 1.3), TH / 2 - 6, t, 2, TH + 12, 3, C.stone, 0x8c8c88); box(s * (DECK + 1.3), TH + .5, t, 2.6, 1, 3.6, C.stone, 0x8c8c88); blink.push([s * (DECK + 1.3), TH + 1.6, t]); solidFor(Math.min(s * DECK, s * (DECK + 2.4)), Math.max(s * DECK, s * (DECK + 2.4)), t - 1.5, t + 1.5, TH); }
    const span_ = (za, ya, zb, yb, sag) => { let p = null; const n = Math.max(4, Math.round(Math.abs(zb - za) / 6.5)); for (let i = 0; i <= n; i++) { const t = i / n, q = [s * cabX, ya + (yb - ya) * t - sag * 4 * t * (1 - t), za + (zb - za) * t]; if (p) beam(p, q, .34, I, 0xffffff, 'o'); if (i && i < n && q[1] > 1.5 && ch(i, za | 0) > .06) beam([q[0], .2, q[2]], q, .075, I, 0xffffff, 'o'); p = q; } };
    span_(Z0 - 2, 1.5, T[0], TH, 6); span_(T[0], TH, T[1], TH, TH - 6); span_(T[1], TH, Z1, 2, 10);
  }
  for (const t of T) { box(0, TH - 3, t, DECK * 2 + 1, 3.4, 2, C.stone, 0x8c8c88); box(0, TH * .55, t, DECK * 2 + 1, 2.4, 1.8, C.stone, 0x8c8c88); beam([-DECK, TH * .57, t], [DECK, TH - 5, t], .7, C.rust); beam([DECK, TH * .57, t], [-DECK, TH - 5, t], .7, C.rust); box(0, -4, t, DECK * 2 + 6, 3, 6, C.concrete, 0x888888); }
  for (let q = Z0 - 6; q > Z1; q -= 12) box(0, -1.6, q, DECK * 2, 1, .5, C.rust); G.gateSpot = new THREE.Vector3(0, 0, -240);
}
function buildGround() {
  const g = new Batch(groundMaterial(), 1e6), I = new THREE.Matrix4(), flat = (x0, x1, z0, z1, y, n = 1, m = 1) => { const q = new THREE.PlaneGeometry(x1 - x0, z1 - z0, n, m); q.rotateX(-Math.PI / 2); q.translate((x0 + x1) / 2, y, (z0 + z1) / 2); g.add(q, I); };
  flat(-EDGE, EDGE, BRIDGE_Z, EDGE, 0, 16, 16); flat(-DECK, DECK, DECK_FAR, BRIDGE_Z, 0, 1, 10); flat(-900, 900, -1200, BRIDGE_Z, WATER_Y, 12, 12);
  const s = P / 2 - ROAD, r = 2.6, sh = new THREE.Shape(); sh.moveTo(-s + r, -s); sh.lineTo(s - r, -s); sh.absarc(s - r, -s + r, r, -Math.PI / 2, 0); sh.lineTo(s, s - r); sh.absarc(s - r, s - r, r, 0, Math.PI / 2); sh.lineTo(-s + r, s); sh.absarc(-s + r, s - r, r, Math.PI / 2, Math.PI); sh.lineTo(-s, -s + r); sh.absarc(-s + r, -s + r, r, Math.PI, Math.PI * 1.5);
  const slab = new THREE.ExtrudeGeometry(sh, { depth: KERB, bevelEnabled: false, curveSegments: 5 }); slab.rotateX(-Math.PI / 2); for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { const q = slab.clone(); q.translate((i + .5) * P, 0, (j + .5) * P); g.add(q, I); }
  const o = L + ROAD, strip = (x0, x1, z0, z1) => { const q = new THREE.BoxGeometry(x1 - x0, KERB, z1 - z0); q.translate((x0 + x1) / 2, KERB / 2, (z0 + z1) / 2); g.add(q, I); }; strip(-EDGE, -o, -o, EDGE); strip(o, EDGE, -o, EDGE); strip(-o, o, o, EDGE); strip(-EDGE, -DECK, BRIDGE_Z, -o); strip(DECK, EDGE, BRIDGE_Z, -o);
  [ground] = g.build(G.scene, { cast: false }); ground.frustumCulled = false; ground.name = 'ground';
  G.ground = (x, z) => { if (z < BRIDGE_Z) return Math.abs(x) < DECK + 1 ? 0 : WATER_Y; if (Math.abs(x) > o || z > o) return KERB; if (z < -o) return Math.abs(x) > DECK ? KERB : 0; const a = Math.abs(roadOff(x)) - ROAD, b = Math.abs(roadOff(z)) - ROAD; if (a < 0 || b < 0) return 0; return a < r && b < r && (r - a) ** 2 + (r - b) ** 2 > r * r ? 0 : KERB; };
}
let ground, blinkers, shells = [], details = [];
// Hide chunks the fog has already swallowed
function cull(list, max) { const c = G.camera.position; for (const m of list) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - c.x, s.center.z - c.z) - s.radius < max; } }
function buildBlinkers() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(blink.flat(), 3)); g.setAttribute('ph', new THREE.Float32BufferAttribute(blink.map(() => R()), 1)); g.computeBoundingSphere();
  blinkers = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uN: U.uN }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float ph; uniform float uT; varying float a; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; float d=length(m.xyz); float b=fract(uT*.29+ph); a=(smoothstep(0.,.12,b)*smoothstep(.5,.2,b)*.95+.05)*exp(-d*.0055); gl_PointSize=clamp(1500./d,4.,26.); }', fragmentShader: 'uniform float uN; varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; float g=exp(-d*d*5.)*.5+smoothstep(.3,.1,d)*1.6; gl_FragColor=vec4(vec3(1.,.07,.03)*g*a*(1.-step(1.,d))*(1.2+uN),1.); }' })); G.scene.add(blinkers);
}

// ------------------------------------------------------------------ where things go
function buildSpots() {
  const taken = [], free = (x, z, r) => !taken.some(t => Math.hypot(t[0] - x, t[1] - z) < r + t[2]) && Math.hypot(x, z - 203) > r + 7 && !(Math.abs(x) < 9 && z < -226), take = (x, z, r) => taken.push([x, z, r]);
  // fuses: on the wide pavement or in the road edge by it, one per district
  for (const [k, z] of [[-3, 139], [3, 150], [-1, 92], [2, 80], [-4, 24], [0, 33], [3, 18], [-2, -24], [1, -36], [4, -30], [-3, -88], [0, -98], [2, -150], [-1, -142], [-4, -152], [4, 92]]) { const s = k >= 4 ? -1 : k <= -4 ? 1 : k & 1 ? 1 : -1, x = k * P + s * 9.9; G.fuseSpots.push({ x, z }); take(x, z, 2.2); }
  for (const [a, b, v] of [[-1, .5, 0], [1, -1.5, 0], [0, 2.5, 1], [-2, -2.5, 0], [3, .5, 1], [-3, -.5, 1]]) { const p = a * P + 9.9, q = (b) * P + 4; const s = v ? { x: q, z: p, yaw: Math.PI } : { x: p, z: q, yaw: -Math.PI / 2 }; G.busStops.push(s); take(s.x, s.z, 3); }
  for (let k = -4; k <= 4; k++) for (let j = -4; j < 4; j++) for (const v of [0, 1]) for (const s of [-1, 1]) { const a = k * P + s * 9, b = (j + .5) * P + s * 13.5, x = v ? b : a, z = v ? a : b; if (z < BRIDGE_Z || !free(x, z, .6)) continue; G.lampSpots.push({ x, z, lit: R() < .15 }); take(x, z, .4); }
  let n = 0; for (let t = 0; t < 2600 && n < 112; t++) { // parked along kerbs, some skewed in the road; a 6 m lane always stays open
    const v = R() < .5, k = (rr(-4, 5) | 0), a = k * P, b = ((rr(-4, 4) | 0) + .5) * P + rr(-15, 15), skew = R() < .24, s = R() < .5 ? -1 : 1, o = s * (skew ? rr(2.6, 4.4) : 6.55), x = v ? b : a + o, z = v ? a + o : b, r = skew ? 5.5 : 2.9; if (!free(x, z, r)) continue;
    const base = (v ? Math.PI / 2 : 0) + (R() < .5 ? Math.PI : 0); G.carSpots.push({ x, z, yaw: base + (skew ? rr(-.9, .9) : rr(-.05, .05)), skew }); take(x, z, skew ? 8 : 2.7); n++; }
  const scatter = (list, N, gap, r) => { for (let t = 0; t < 3000 && list.length < N; t++) { const v = R() < .5, a = (rr(-4, 5) | 0) * P + (R() < .5 ? -1 : 1) * 10.2, b = ((rr(-4, 4) | 0) + .5) * P + rr(-17, 17), x = v ? b : a, z = v ? a : b; if (Math.abs(x) > 242 || Math.abs(z) > 242 || !free(x, z, r) || list.some(q => Math.hypot(q.x - x, q.z - z) < gap)) continue; list.push({ x, z }); take(x, z, r); } };
  const near = (x, z) => { if (free(x, z, .7)) take(x, z, .7); return { x, z }; }; G.gasSpots.push(near(10.2, 181)); G.flareSpots.push(near(-10.2, 186)); scatter(G.gasSpots, 24, 62, .9); scatter(G.flareSpots, 16, 78, .9);
}

// ------------------------------------------------------------------ wet reflections: the scene mirrored in the plane y = 0
const mirror = { rt: null, cam: new THREE.PerspectiveCamera(), n: 0, w: 0, h: 0 }, plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4(), look = new THREE.Vector3(), hidden = [], seenM = new Float32Array(5);
function renderReflection() {
  const r = G.renderer, cam = G.camera; if (!ground || G.quality === 0) { own.uReflOn.value = 0; return; } const e = cam.matrixWorld.elements; cam.updateMatrixWorld();
  const jump = Math.abs(e[8] - seenM[0]) + Math.abs(e[9] - seenM[1]) + Math.abs(e[10] - seenM[2]) > .12 || Math.abs(e[12] - seenM[3]) + Math.abs(e[14] - seenM[4]) > .5; // fast turn: do not skip
  if (mirror.rt && mirror.n++ % 2 && !jump) return; seenM[0] = e[8]; seenM[1] = e[9]; seenM[2] = e[10]; seenM[3] = e[12]; seenM[4] = e[14];
  const w = G.quality > 1 ? 512 : 384, h = Math.max(128, Math.round(w / Math.max(.6, cam.aspect))); if (!mirror.rt || mirror.w !== w || mirror.h !== h) { mirror.rt?.dispose(); mirror.w = w; mirror.h = h; mirror.n = 1; mirror.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }); own.uRefl.value = mirror.rt.texture; }
  const v = mirror.cam; v.position.setFromMatrixPosition(cam.matrixWorld); if (v.position.y < .05) return; v.position.y *= -1;
  v.up.set(e[4], -e[5], e[6]); look.set(-e[8], e[9], -e[10]).add(v.position); v.lookAt(look); v.near = cam.near; v.far = cam.far; v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix);
  own.uReflM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
  // oblique near plane, so nothing below the street shows up
  plane.normal.set(0, 1, 0); plane.constant = -.02; plane.applyMatrix4(v.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const pe = v.projectionMatrix.elements; qv.set((Math.sign(clip.x) + pe[8]) / pe[0], (Math.sign(clip.y) + pe[9]) / pe[5], -1, (1 + pe[10]) / pe[14]); clip.multiplyScalar(2 / clip.dot(qv)); pe[2] = clip.x; pe[6] = clip.y; pe[10] = clip.z + 1; pe[14] = clip.w; v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
  hidden.length = 0; ground.visible = false; cull(shells, 130); cull(details, 35); cam.traverse(o => { if ((o.isMesh || o.isSprite || o.isPoints) && o.visible) { o.visible = false; hidden.push(o); } });
  // street furniture and cars beyond 55 m do not earn their triangles in a blurry mirror (glows stay)
  for (const b of G.beasts) if (b.mesh.visible && b.dist > ({ hunter: 38, swarm: 18, colossus: 0 }[b.def.kind] ?? 130)) hidden.push(b.mesh);
  G.scene.traverseVisible(o => { const s = o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.material.isMeshStandardMaterial && o.material !== shells[0].material && o.geometry.boundingSphere; if (s && look.copy(s.center).applyMatrix4(o.matrixWorld).distanceTo(cam.position) - s.radius > 55) hidden.push(o); }); for (const o of hidden) o.visible = false;
  const sm = r.shadowMap, au = sm.autoUpdate, nu = sm.needsUpdate, old = r.getRenderTarget(); sm.autoUpdate = sm.needsUpdate = false; r.setRenderTarget(mirror.rt); r.clear(); r.render(G.scene, v); r.setRenderTarget(old); sm.autoUpdate = au; sm.needsUpdate = nu; ground.visible = true; cull(shells, 1e4); cull(details, G.quality ? 105 : 70); for (const o of hidden) o.visible = true; own.uReflOn.value = 1;
}

export function buildCity() {
  const t0 = performance.now(); G.openBlocks = []; own.uNoise.value = makeNoise(); own.uAtlas.value = makeAtlas(); const t1 = performance.now();
  const mat = facadeMaterial(); B = main = new Batch(mat, 116); fine = new Batch(mat, 116); buildGround(); buildBlocks(); buildWaterfront(); shells = main.build(G.scene); details = fine.build(G.scene); const meshes = [...shells, ...details]; buildBlinkers(); buildSpots(); for (const g of geos.values()) g.dispose(); geos.clear();
  G.renderReflection = renderReflection; G.cityInfo = { texMs: Math.round(t1 - t0), ms: Math.round(performance.now() - t0), meshes: meshes.length, tris: meshes.reduce((a, m) => a + m.geometry.index.count / 3, 0) };
}
const dusk = new THREE.Color(.12, .122, .112), dark = new THREE.Color(.012, .028, .031);
export function updateCity() { own.uSky.value.lerpColors(dusk, dark, clamp(G.night)); if (!G.quality) cull(details, 70); }
