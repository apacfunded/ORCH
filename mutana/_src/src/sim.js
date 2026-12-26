import { rng, G, body, BODY, LIVING, FIRST, nameOf } from './genes.js';
export const W = 42, H = 26;
const { hypot, atan2, sin, cos, PI, min, max, floor, random } = Math;

export class Sim {
  constructor(seed = 7, cap = 80) { this.cap = cap; this.on = {}; this.reset(seed); }
  reset(seed) {
    this.r = rng(seed); this.t = 0; this.light = 0.5; this.dust = 0; this.list = []; this.food = []; this.nid = 1; this.nsp = 1; this.species = new Map(); this.acc = 0; this.births = 0; this.tick = 0; this.lastSample = 0;
    this.on.reset && this.on.reset();
    this.spawn(FIRST.slice(), 0, 0, null, 3);
    for (let i = 0; i < 40; i++) this.addFood();
  }
  emit(k, a, b) { this.on[k] && this.on[k](a, b); }
  addFood(x, z) { if (this.food.length < 260) this.food.push({ x: x ?? (this.r() - 0.5) * W, z: z ?? (this.r() - 0.5) * H, y: (this.r() - 0.5) * 1.6, a: 0 }); }
  spawn(genes, x, z, parent, energy, mine) {
    const b = body(genes);
    const c = {
      id: this.nid++, genes, b, x, z, y: (this.r() - 0.5) * 1.5, d: this.r() * PI * 2, e: energy, age: 0, gen: parent ? parent.gen + 1 : 1, kids: 0, ate: 0, mine: !!mine, parent: parent && parent.id,
      speed: 0.7 + genes[G.speed] * 0.07 + min(6, b.finPairs) * 0.16 * (0.6 + b.finLen * 0.5) + (b.tail ? 0.3 : 0), sense: 1.9 + b.eyes * 1.1 + genes[G.sense] * 0.09 + b.feelers * 0.3,
      hunter: genes[G.diet] >= 12 && b.jaws > 0, max: 55 + genes[G.life] * 6, scan: floor(this.r() * 5), tx: null, turn: 0, vel: 0,
    };
    c.size = b.size; c.cost = 0.10 + 0.07 * b.size + 0.028 * c.speed + 0.004 * (b.finPairs + b.eyes * 2 + b.jaws * 2 + b.spikes);
    this.classify(c, parent); this.list.push(c); this.births++; this.emit('birth', c, parent); return c;
  }
  classify(c, parent) {
    const ps = parent && this.species.get(parent.sp); let far = !ps;
    if (ps) { let n = 0; for (let i = 0; i < BODY; i++) if (Math.abs(c.genes[i] - ps.genes[i]) > 1) n++; far = n >= 5; }
    if (far) {
      const s = { id: this.nsp++, parent: ps ? ps.id : 0, born: this.t, died: null, n: 0, peak: 0, genes: c.genes.slice(), name: nameOf(c.genes), hist: [[this.t, 1]], kids: [], mine: c.mine };
      this.species.set(s.id, s); if (ps) ps.kids.push(s.id); c.sp = s.id; if (s.id > 1) this.emit('species', s, c);
    } else c.sp = ps.id;
    const s = this.species.get(c.sp); s.n++; s.peak = max(s.peak, s.n); s.died = null;
  }
  mutate(g) {
    const c = g.slice(), n = 1 + (this.r() < 0.55 ? 1 : 0) + (this.r() < 0.2 ? 1 : 0);
    for (let k = 0; k < n; k++) { const i = floor(this.r() * (this.r() < 0.8 ? LIVING : 64)); c[i] = this.r() < 0.5 ? floor(this.r() * 16) : max(0, min(15, c[i] + (this.r() < 0.5 ? -1 : 1) * (1 + floor(this.r() * 3)))); }
    return c;
  }
  kill(c, why) {
    c.dead = why; const s = this.species.get(c.sp); s.n--; if (s.n <= 0) s.died = this.t;
    if (why !== 'eaten') for (let i = 0; i < 2; i++) this.addFood(c.x + this.r() - 0.5, c.z + this.r() - 0.5);
    this.emit('death', c, why);
  }
  meteor() {
    this.dust = 1; const n = this.list.length; let k = 0;
    for (const c of this.list) { const near = 1 - min(1, hypot(c.x, c.z) / 24); if (!c.dead && this.r() < 0.5 + near * 0.35 + (c.size - 1) * 0.3 && n - k > 3) { this.kill(c, 'meteor'); k++; } }
    this.food = this.food.filter(() => this.r() < 0.35); this.list = this.list.filter((c) => !c.dead); return k;
  }
  step(dt) {
    this.t += dt; this.tick++; this.dust = max(0, this.dust - dt / 16);
    const L = this.light * (1 - this.dust * 0.85); this.acc += dt * (0.9 + L * 17);
    while (this.acc > 1) { this.acc--; this.addFood(); }
    const F = this.food, list = this.list;
    for (const f of F) f.a += dt;
    for (let n = 0, m = list.length; n < m; n++) {
      const c = list[n]; if (c.dead) continue;
      c.age += dt; const grown = min(1, c.age / 5);
      if ((this.tick + c.scan) % 4 === 0) {
        let best = c.sense * c.sense, t = null;
        for (const f of F) { const d = (f.x - c.x) ** 2 + (f.z - c.z) ** 2; if (d < best) { best = d; t = f; } }
        if (c.hunter && grown === 1) { best = c.sense * c.sense * 2.4; for (const o of list) if (o !== c && !o.dead && o.sp !== c.sp && o.size < c.size * 1.1) { const d = (o.x - c.x) ** 2 + (o.z - c.z) ** 2; if (d < best) { best = d; t = o; } } }
        c.t = t;
      }
      let want = c.d;
      if (c.t && !c.t.dead) want = atan2(c.t.z - c.z, c.t.x - c.x); else { c.turn += (this.r() - 0.5) * dt * 5; c.turn *= 0.97; want = c.d + c.turn; }
      if (Math.abs(c.x) > W / 2 - 1.5 || Math.abs(c.z) > H / 2 - 1.5) want = atan2(-c.z, -c.x) + 0.3;
      let dd = want - c.d; dd = atan2(sin(dd), cos(dd)); c.d += max(-2.6 * dt, min(2.6 * dt, dd * 4 * dt)); c.bank = (c.bank || 0) * 0.92 + dd * 0.08;
      const sp = c.speed * (c.t ? 1 : 0.55); c.vel += (sp - c.vel) * dt * 2; c.x += cos(c.d) * c.vel * dt; c.z += sin(c.d) * c.vel * dt;
      if (c.t && !c.t.dead) {
        const reach = 0.42 + c.size * 0.32, d = hypot(c.t.x - c.x, c.t.z - c.z);
        c.y += ((c.t.y || 0) - c.y) * dt * 1.4;
        if (d < reach) {
          if (c.t.genes) { this.kill(c.t, 'eaten'); c.e += 1.9; } else { const i = F.indexOf(c.t); if (i >= 0) { F.splice(i, 1); c.e += 1; } c.t.dead = 1; }
          c.ate++; this.emit('eat', c, c.t); c.t = null;
        }
      }
      const few = list.length < 10; c.e -= c.cost * dt * (few ? 0.55 : 1) * (1 + max(0, list.length - this.cap * 0.8) / this.cap * 2);
      if (c.e > (few ? 2.7 : 3.4) + c.genes[G.litter] * 0.06 && c.age > 6 && list.length < this.cap) {
        const k = this.spawn(this.mutate(c.genes), c.x - cos(c.d) * 0.8, c.z - sin(c.d) * 0.8, c, c.e * 0.45, c.mine); k.d = c.d + PI * 0.7; c.e *= 0.5; c.kids++;
      }
      if (c.e <= 0) { if (list.reduce((a, o) => a + !o.dead, 0) > 2) this.kill(c, 'hunger'); else c.e = 0.5; } else if (c.age > c.max && list.length > 3) this.kill(c, 'age');
    }
    this.list = list.filter((c) => !c.dead);
    if (this.t - this.lastSample > 2) {
      this.lastSample = this.t;
      for (const s of this.species.values()) if (s.died === null) s.hist.push([this.t, s.n]);
      if (this.species.size > 160) for (const [id, s] of this.species) if (s.died !== null && s.peak < 4 && !s.kids.some((k) => this.species.has(k))) { this.species.delete(id); if (this.species.size < 130) break; }
    }
  }
  get kinds() { let n = 0; for (const s of this.species.values()) if (s.n > 0) n++; return n; }
}
