// Builds creature designs a few at a time, puts them in the city and runs them.
import { THREE, G, L, clamp, los } from './core.js';
import { Beast } from './beast.js';
import { distP, playerEye, buildNav } from './ai.js';
export const DEFS = [];                     // every design, filled by main.js
const queue = [], a = new THREE.Vector3(), b2 = new THREE.Vector3(), look = new THREE.Vector3(); let seenT = new Map();
export function register(list) { for (const d of list) if (d && !DEFS.find(x => x.id === d.id)) { DEFS.push(d); queue.push(d); } }
export const template = d => d._tpl || (d._tpl = d.tpl());
// Sculpt for up to ms milliseconds. Returns 0..1 progress.
export function sculptSome(ms) { const t = performance.now(); while (queue.length && performance.now() - t < ms) { const d = queue.shift(); try { template(d); } catch (e) { console.error('design failed: ' + d.id, e); DEFS.splice(DEFS.indexOf(d), 1); } } return 1 - queue.length / Math.max(DEFS.length, 1); }
export function spawn(d, i = 0) { const b = new Beast(template(d), d); b.index = i; b.hunting = false; d.spawn(b);
  // opening: the first thing you see is a giant crossing the street in front of you
  if (d.id === 'bloat' && i === 0 && !G.story && G.state !== 'menu' && (G.runTime || 0) < 3) { b.mem = {}; b.place(-21, 0, 174); b.yaw = Math.PI / 2; b.mem.node = { x: 1, z: 3 }; b.mem.from = { x: 0, z: 3 }; b.mem.lane = 0; }
  G.beasts.push(b); return b; }
// Menu cast, then the full cast for the number of fuses found.
export function populate() { for (const d of DEFS) if ((d.wake || 0) <= G.player.fuses && !d._out) { d._out = true; for (let i = 0; i < (d.count || 1); i++) pending.push([d, i]); } }
const pending = [];
export function clearBeasts() { for (const b of G.beasts) { b.def.remove && b.def.remove(b); b.dispose(); } G.beasts.length = 0; pending.length = 0; for (const d of DEFS) d._out = false; seenT.clear(); }
export function updateBeasts(dt) {
  sculptSome(5); for (let i = 0; i < 2 && pending.length; i++) { const k = pending.findIndex(p => p[0]._tpl); if (k < 0) break; const [d, n] = pending.splice(k, 1)[0]; try { spawn(d, n); } catch (e) { console.error('spawn failed: ' + d.id, e); } }
  let fear = 0; playerEye(a); G.camera.getWorldDirection(look);
  for (const b of G.beasts) {
    const d = distP(b); b.dist = d; if (!b.dead) { try { b.def.think(b, dt); } catch (e) { if (!b.err) { b.err = 1; console.error('think failed: ' + b.def.id, e); } } }
    b.headPos(b2).sub(a); const hd = b2.length(), facing = b2.dot(look) / (hd || 1); b.onScreen = facing > .5;
    // animation runs at a lower rate when far away or off screen
    b.acc = (b.acc || 0) + dt; const every = !b.ready || d < 60 ? 0 : facing < .3 ? .12 : d < 130 ? .03 : .06; if (b.visible && b.acc >= every) { b.pose(b.acc); b.acc = 0; }
    b.mesh.visible = b.visible && (b.story || d < 115 || !/hunter|swarm/.test(b.def.kind)); const span = b.tpl.H * b.scale; if (G.state !== 'files' && !b.def.keepDetail) { b.mesh.geometry = d > 16 + span * .7 ? b.tpl.low : b.tpl.geom; b.mesh.castShadow = d < 26 + span && b.def.kind !== 'colossus' && (b.def.kind !== 'swarm' || d < 13); }
    if (b.hunting) fear = Math.max(fear, clamp(1 - d / 45)); else if (b.def.kind !== 'colossus') fear = Math.max(fear, .45 * clamp(1 - d / 22));
    if (G.state === 'play' && b.visible && !G.seen.has(b.def.id) && facing > .86 && hd < (b.def.seeAt || ({ colossus: 900, giant: 95, heights: 70, swarm: 22 }[b.def.kind] || 38))) { const s = (seenT.get(b.def.id) || 0) + dt; seenT.set(b.def.id, s); if (s > .5 && (b.def.kind === 'colossus' || los(a, b.headPos(b2)))) { G.seen.add(b.def.id); G.onSeen && G.onSeen(b.def); } }
    // things left far behind come back into the fog ahead
    if (G.state === 'play' && d > (b.def.kind === 'giant' ? 210 : 165) && !b.def.stay && b.def.kind !== 'colossus') { b.far = (b.far || 0) + dt; if (b.far > 4) { b.far = 0; b.mem = {}; b.hunting = false; b.def.spawn(b); b.ready = false; for (const k of b.chains) k.init = false; } }
  }
  G.fear += (fear - G.fear) * (1 - Math.exp(-3 * dt));
}
export { buildNav };
