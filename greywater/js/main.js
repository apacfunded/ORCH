// Boot order, main loop. Other modules are loaded here and hooked up through G.
import { THREE, G, U, damp, clamp } from './core.js';
import * as director from './director.js';
import * as story from './story.js';
const Q = new URLSearchParams(location.search), TEST = Q.has('test'), only = Q.get('only')?.split(',');
const load = async n => { if (only && !only.includes(n)) return {}; try { return await import('./' + n + '.js'); } catch (e) { console.error('module ' + n + ': ' + e.message); return {}; } };
const bar = (t, f) => { const e = document.getElementById('loadbar'); if (e) e.style.transform = `scaleX(${f})`; const s = document.getElementById('loadtext'); if (s) s.textContent = t; };
const rest = () => new Promise(r => setTimeout(r, 0));
async function boot() {
  const canvas = document.getElementById('view');
  const r = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.NoToneMapping; G.scene.add(G.camera); G.camera.rotation.order = 'YXZ';
  const mods = {}, names = ['atmosphere', 'city', 'props', 'cars', 'giants', 'heights', 'hunters', 'swarm', 'audio', 'player', 'ui', 'sets']; for (const n of names) mods[n] = await load(n); G.mods = mods;
  const step = async (t, f, fn) => { bar(t, f); await rest(); try { await fn?.(); } catch (e) { console.error(t, e); } };
  await step('Waking the city', .1, mods.atmosphere.installFog);
  await step('Raising the towers', .2, mods.city.buildCity);
  await step('Wrecking the streets', .4, mods.props.buildProps);
  await step('Draining the tanks', .5, mods.cars.buildCars);
  await step('Letting the fog in', .6, mods.atmosphere.buildAtmosphere);
  await step('Going below', .64, mods.sets.buildSets); await story.loadStory();
  await step('Finding you', .68, mods.player.buildPlayer);
  await step('', .7, mods.ui.buildUI);
  for (const n of ['giants', 'heights', 'hunters', 'swarm']) if (mods[n].DEFS) director.register(mods[n].DEFS);
  director.buildNav(); G.director = director;
  let p = 0; const first = TEST ? 1 : .35; while (p < first) { p = director.sculptSome(40); bar('They are here', .7 + .3 * p / first); await rest(); }
  const resize = () => { const s = [1, 1.25, 1.5][G.quality], dpr = Math.min(devicePixelRatio || 1, s) * (G.resScale || 1); r.setPixelRatio(dpr); r.setSize(innerWidth, innerHeight, false); G.camera.aspect = innerWidth / innerHeight; G.camera.updateProjectionMatrix(); mods.atmosphere.resize?.(Math.round(innerWidth * dpr), Math.round(innerHeight * dpr)); }; addEventListener('resize', resize); G.resize = resize; resize();
  const tick = (dt, draw = true) => {
    G.dt = dt; G.t += dt; U.uT.value = G.t; U.uN.value = G.night;
    if (G.state !== 'paused') { mods.player.updatePlayer?.(dt); mods.cars.updateCars?.(dt); story.updateStory(dt); mods.sets.updateSets?.(dt); director.updateBeasts(dt); mods.city.updateCity?.(dt); mods.props.updateProps?.(dt); }
    for (const k of ['staticFx', 'hurtFx', 'shake', 'flash']) G[k] = damp(G[k], 0, k === 'shake' ? 3.5 : 2.2, dt);
    mods.atmosphere.updateAtmosphere?.(dt); mods.audio.updateAudio?.(dt); mods.ui.updateUI?.(dt);
    G.camera.updateMatrixWorld(); if (draw) mods.atmosphere.render ? mods.atmosphere.render() : r.render(G.scene, G.camera);
  };
  // indoor materials are compiled behind the menu, so going underground does not stall
  G.warm = async () => { const rt = new THREE.WebGLRenderTarget(4, 4), old = r.getRenderTarget(); try { r.setRenderTarget(rt); const jobs = ['house', 'shelter', 'tent'].map(n => G.sets?.[n] && r.compileAsync(G.sets[n].group, G.camera, G.scene)); r.setRenderTarget(old); await Promise.all(jobs); } catch (e) { console.error('warm', e); } rt.dispose(); };
  if (!TEST) setTimeout(G.warm, 1500);
  bar('', 1); document.body.classList.add('ready'); mods.ui.ready?.();
  if (TEST) { window.__tick = dt => tick(dt, false); window.__step = (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) tick(dt, i === n - 1); return r.info.render; }; window.__ready = true; return; }
  let prev = performance.now(), slow = 0, cnt = 0, acc = 0;
  const loop = now => { requestAnimationFrame(loop); const real = (now - prev) / 1000; prev = now; if (document.hidden) return; tick(Math.min(real, .05)); if (real > .7) { cnt = acc = slow = 0; return; } // a paused or background tab is not a slow computer
    cnt++; acc += real; if (acc > 2) { const fps = cnt / acc; cnt = acc = 0; slow = fps < 42 ? slow + 1 : 0; if (slow >= 2) { slow = 0; if (G.quality > 0) { G.quality--; mods.atmosphere.setQuality?.(G.quality); } else G.resScale = Math.max(.55, (G.resScale || 1) * .85); resize(); } } };
  requestAnimationFrame(loop);
}
boot().catch(e => { console.error(e); bar('This browser could not start the game: ' + e.message, 1); });
