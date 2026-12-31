import * as T from 'three';
const O = new T.Object3D(), Cc = new T.Color(), V = new T.Vector3();
const R = (a = 1) => (Math.random() - .5) * 2 * a;

export function makeFx(scene, camera, dom) {
  const F = {};
  // particles
  const N = 420, pm = new T.InstancedMesh(new T.OctahedronGeometry(1, 0), new T.MeshBasicMaterial(), N), P = [];
  pm.frustumCulled = false; pm.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(pm);
  O.scale.setScalar(0); O.updateMatrix();
  for (let i = 0; i < N; i++) { P.push({ l: 0 }); pm.setMatrixAt(i, O.matrix); pm.setColorAt(i, Cc.set('#fff')); }
  let pi = 0;
  F.burst = (x, y, z, n, color, sp = 6, size = .14, up = 3, life = .6, grav = 14) => {
    for (let i = 0; i < n; i++) { const p = P[pi]; p.x = x; p.y = y; p.z = z; const a = Math.random() * 6.28, s = sp * (.4 + Math.random() * .8); p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = up * (.3 + Math.random()); p.l = p.m = life * (.6 + Math.random() * .7); p.s = size * (.6 + Math.random() * .8); p.g = grav; pm.setColorAt(pi, Cc.set(Array.isArray(color) ? color[i % color.length] : color)); pi = (pi + 1) % N; }
    pm.instanceColor.needsUpdate = true;
  };
  // coins that fly to the player
  const M = 70, cm = new T.InstancedMesh(new T.CylinderGeometry(.2, .2, .07, 10).rotateX(1.57), new T.MeshBasicMaterial({ color: '#ffc440' }), M), Q = [];
  cm.frustumCulled = false; scene.add(cm); O.scale.setScalar(0); O.updateMatrix(); for (let i = 0; i < M; i++) { Q.push({ on: 0 }); cm.setMatrixAt(i, O.matrix); }
  F.coins = (x, y, z, n, val) => { for (let i = 0; i < n; i++) { const c = Q.find(q => !q.on); if (!c) { F.onCoin?.(val); continue; } Object.assign(c, { on: 1, x, y, z, vx: R(5), vy: 5 + Math.random() * 4, vz: R(5), t: -i * .02, val }); } };
  // slash arcs
  const slashes = []; for (let i = 0; i < 5; i++) {
    const m = new T.Mesh(new T.RingGeometry(.45, 1, 28, 1, 0, Math.PI), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { k: { value: 1 }, c: { value: new T.Color() } }, vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 p;uniform float k;uniform vec3 c;void main(){float a=atan(p.y,p.x)/3.1416,r=(length(p)-.45)/.55;float h=k*1.7;float t=smoothstep(h-.75,h,a)*step(a,h);gl_FragColor=vec4(mix(c,vec3(1.),smoothstep(.55,.95,r)),t*smoothstep(0.,.75,r)*(1.-smoothstep(.75,1.,k)));}' }));
    m.visible = false; const g = new T.Group(); g.add(m); m.rotation.x = -1.57; scene.add(g); slashes.push({ g, m, t: 1 });
  }
  let si = 0;
  F.slash = (x, y, z, yaw, reach, color, kind) => { const s = slashes[si++ % 5]; s.t = 0; s.m.visible = true; s.g.position.set(x, y, z); s.g.scale.setScalar(reach); s.g.rotation.set(0, yaw + Math.PI, 0); s.m.rotation.set(-1.57, kind === 2 ? 1.35 : kind ? .28 : -.28, 0); s.m.scale.set(kind === 1 ? -1 : 1, 1, 1); s.m.material.uniforms.c.value.set(color); };
  // ground warnings
  const mk = (geo, frag) => { const m = new T.Mesh(geo, new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { k: { value: 0 }, c: { value: new T.Color('#ff4b26') } }, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform float k;uniform vec3 c;void main(){${frag}}` })); m.rotation.x = -1.57; m.visible = false; m.renderOrder = 2; const g = new T.Group(); g.add(m); scene.add(g); return { g, m, on: 0 }; };
  const circ = [], pl = new T.PlaneGeometry(2, 2);
  for (let i = 0; i < 14; i++) circ.push(mk(pl, 'float r=length(u);if(r>1.)discard;float e=smoothstep(.93,.95,r);float f=step(r,k);gl_FragColor=vec4(mix(c,vec3(1.,.85,.5),e),.22+.38*f+.4*e);'));
  const lane = mk(pl, 'float e=max(step(.94,abs(u.x)),step(.985,abs(u.y)));float f=step((u.y+1.)*.5,k);gl_FragColor=vec4(mix(c,vec3(1.,.85,.5),e),.22+.38*f+.4*e);');
  const act = [];
  F.warn = (x, y, z, r, time, cb) => { const w = circ.find(q => !q.on); if (!w) return; w.on = 1; w.m.visible = true; w.g.position.set(x, y + .06, z); w.g.scale.set(r, 1, r); w.g.rotation.y = 0; act.push({ w, t: 0, time, cb }); };
  F.warnLane = (x, y, z, yaw, len, wid, time, cb) => { const w = lane; w.on = 1; w.m.visible = true; w.g.position.set(x + Math.sin(yaw) * len / 2, y + .06, z + Math.cos(yaw) * len / 2); w.g.rotation.y = yaw + Math.PI; w.g.scale.set(wid, 1, len / 2); act.push({ w, t: 0, time, cb }); };
  F.clearWarn = () => { act.forEach(a => { a.w.on = 0; a.w.m.visible = false; }); act.length = 0; waves.forEach(w => { w.on = 0; w.m.visible = false; }); };
  // shockwaves
  const waves = []; for (let i = 0; i < 5; i++) { const m = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 56, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { a: { value: 1 }, c: { value: new T.Color('#ff7a3a') } }, vertexShader: 'varying float y;void main(){y=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;uniform float a;uniform vec3 c;void main(){gl_FragColor=vec4(mix(vec3(1.,.9,.6),c,y),pow(1.-y,1.4)*a);}' })); m.visible = false; scene.add(m); waves.push({ m, on: 0 }); }
  F.wave = (x, y, z, max, speed, h, color, hit) => { const w = waves.find(q => !q.on); if (!w) return; Object.assign(w, { on: 1, x, z, r: .5, max, speed, h, hit, done: 0 }); w.m.visible = true; w.m.position.set(x, y, z); w.m.material.uniforms.c.value.set(color); };
  // shots
  const shots = [], sg = new T.IcosahedronGeometry(1, 1); for (let i = 0; i < 26; i++) { const m = new T.Mesh(sg, new T.MeshBasicMaterial({ color: '#fff' })); m.visible = false; scene.add(m); shots.push({ m, on: 0 }); }
  F.shot = o => { const s = shots.find(q => !q.on); if (!s) return; Object.assign(s, { vy: 0, life: 3, r: .3, tick: 0 }, o, { on: 1 }); s.m.visible = true; s.m.material.color.set(s.color); s.m.scale.setScalar(s.r); s.m.position.set(s.x, s.y, s.z); };
  F.clearShots = () => shots.forEach(s => { s.on = 0; s.m.visible = false; });
  // boss beam
  const beam = new T.Mesh(new T.CylinderGeometry(1, .55, 1, 14, 1, true).translate(0, .5, 0).rotateX(1.57), new T.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: .9, side: T.DoubleSide })); beam.visible = false; scene.add(beam);
  const core = new T.Mesh(beam.geometry, new T.MeshBasicMaterial({ color: '#fff3d0' })); core.scale.set(.5, .5, 1); beam.add(core); F.beam = beam;
  // damage numbers
  const nums = []; for (let i = 0; i < 26; i++) { const e = document.createElement('b'); e.className = 'num'; dom.appendChild(e); nums.push({ e, t: 9 }); }
  let ni = 0;
  F.num = (x, y, z, txt, cls = '') => { const n = nums[ni++ % 26]; Object.assign(n, { t: 0, x: x + R(.5), y, z: z + R(.5), dx: R(26) }); n.e.textContent = txt; n.e.className = 'num ' + cls; };
  F.hideNums = () => nums.forEach(n => { n.t = 9; n.e.style.opacity = 0; });

  F.update = (dt, pl, groundY) => {
    let any = false;
    for (let i = 0; i < N; i++) { const p = P[i]; if (p.l <= 0) continue; any = true; p.l -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < groundY(p.x, p.z) + .05 && p.vy < 0) { p.vy *= -.35; p.vx *= .6; p.vz *= .6; } const s = p.l <= 0 ? 0 : p.s * Math.min(1, p.l / p.m * 1.6); O.position.set(p.x, p.y, p.z); O.rotation.set(p.l * 9, p.l * 7, 0); O.scale.setScalar(s); O.updateMatrix(); pm.setMatrixAt(i, O.matrix); }
    if (any) pm.instanceMatrix.needsUpdate = true;
    let ca = false;
    for (let i = 0; i < M; i++) { const c = Q[i]; if (!c.on) continue; ca = true; c.t += dt; if (c.t < .45) { c.vy -= 20 * dt; c.x += c.vx * dt; c.y = Math.max(groundY(c.x, c.z) + .25, c.y + c.vy * dt); c.z += c.vz * dt; } else { V.set(pl.x - c.x, pl.y + 1 - c.y, pl.z - c.z); const d = V.length(), s = Math.min(d, (8 + (c.t - .45) * 42) * dt); V.multiplyScalar(s / (d || 1)); c.x += V.x; c.y += V.y; c.z += V.z; if (d < .7) { c.on = 0; F.onCoin?.(c.val); } } O.position.set(c.x, c.y, c.z); O.rotation.set(0, c.t * 9, 0); O.scale.setScalar(c.on ? 1 : 0); O.updateMatrix(); cm.setMatrixAt(i, O.matrix); }
    if (ca) cm.instanceMatrix.needsUpdate = true;
    for (const s of slashes) if (s.t < 1) { s.t += dt * 4.6; s.m.material.uniforms.k.value = s.t; if (s.t >= 1) s.m.visible = false; }
    for (let i = act.length - 1; i >= 0; i--) { const a = act[i]; if (!a) continue; a.t += dt; a.w.m.material.uniforms.k.value = Math.min(1, a.t / a.time); if (a.t >= a.time) { act.splice(i, 1); a.w.on = 0; a.w.m.visible = false; a.cb?.(); } }
    for (const w of waves) if (w.on) { w.r += w.speed * dt; const k = w.r / w.max; w.m.scale.set(w.r, w.h * (1 - k * .5), w.r); w.m.position.y = groundY(w.x, w.z) + w.h * (1 - k * .5) / 2; w.m.material.uniforms.a.value = 1 - k * k; if (w.hit && !w.done && Math.abs(Math.hypot(pl.x - w.x, pl.z - w.z) - w.r) < 1) { if (w.hit()) w.done = 1; } if (k >= 1) { w.on = 0; w.m.visible = false; } }
    for (const s of shots) if (s.on) { s.life -= dt; s.vy -= (s.g || 0) * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.m.position.set(s.x, s.y, s.z); s.m.rotation.x += dt * 9; s.tick += dt; if (s.tick > .03) { s.tick = 0; F.burst(s.x, s.y, s.z, 1, s.color, .6, s.r * .6, .3, .35, 0); } if (s.life <= 0 || s.step(s) || s.y < groundY(s.x, s.z) - .2) { s.on = 0; s.m.visible = false; s.end?.(s); } }
    const w = innerWidth, h = innerHeight;
    for (const n of nums) if (n.t < .9) { n.t += dt; V.set(n.x, n.y + n.t * 1.4, n.z).project(camera); const k = n.t / .9, sc = n.t < .1 ? .6 + n.t * 9 : Math.max(1, 1.5 - (n.t - .1) * 3); n.e.style.transform = `translate(${((V.x + 1) * w / 2 + n.dx * k).toFixed(1)}px,${((1 - V.y) * h / 2).toFixed(1)}px) translate(-50%,-50%) scale(${sc.toFixed(2)})`; n.e.style.opacity = V.z > 1 || n.t >= .9 ? 0 : k > .6 ? (1 - k) * 2.5 : 1; }
  };
  return F;
}
