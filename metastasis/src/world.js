// One run: owns everything alive and steps it forward. No drawing or DOM here,
// so tools/sim.js can run it headless. It reports events through `emit`.
{
const { TAU, clamp, dist } = MET;

MET.World = class {
  constructor(stageId, seed) {
    this.seed = seed; this.rng = MET.makeRng(seed);
    this.stage = MET.data.stages[stageId];
    this.map = MET.maps[this.stage.map](this, this.rng);
    this.top = this.map.top;
    this.t = 0; this.kills = 0; this.over = null; this.boss = null; this.viewR = 800;
    this.enemies = []; this.shots = []; this.enemyShots = []; this.pickups = []; this.sprouts = []; this.nets = [];
    this.events = []; this.seen = new Set();
    this.hazards = this.stage.hazards.map(def => ({ def, next: def.first, bands: [] }));
    this.waves = this.stage.waves.map(d => ({ d, next: d.from }));
    this.foodDue = 0;
    this.colony = new MET.Colony(this, this.stage.start.x, this.stage.start.y);
    for (let i = 0; i < this.stage.food.amount; i++) this.addFood();
    for (let i = 0; i < 7; i++) { // a first meal in reach
      const a = this.rng() * TAU, r = this.rng.range(80, 240);
      this.pickups.push(this.glucose(this.colony.x + Math.cos(a) * r, this.colony.y + Math.sin(a) * r));
    }
  }
  emit(type, data) { this.events.push({ type, data }); }

  // ---------- lookups
  nearestCell(x, y, ok) {
    let best = null, bd = 1e9;
    for (const c of this.colony.cells) {
      if (c.heldBy || (ok && !ok(c))) continue;
      const d = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  nearestEnemy(x, y, range) {
    let best = null, bd = range;
    for (const e of this.enemies) {
      let d = Math.hypot(e.x - x, e.y - y) - e.r;
      if (d > range) continue;
      if (e.meal || e.target) d -= 60; // save cells that are being killed first
      else if (e.d.boss) d -= 110;      // then favour the boss over the crowd
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  slowAt(x, y) {
    return this.map.slow(x, y) * (this.nets.some(n => Math.hypot(n.x - x, n.y - y) < n.r + 10) ? 0.55 : 1);
  }

  // ---------- adding things
  glucose(x, y) { return { kind: 'glucose', x, y, vx: 0, vy: 0, r: 7, energy: 9, xp: 1, seed: this.rng() * 9 }; }
  addFood() {
    const { w, h } = this.stage.size; let x, y;
    if (this.rng.chance(this.stage.food.nearVessels) && this.map.vessels.length) {
      const v = this.map.vessels[this.rng.int(0, this.map.vessels.length - 1)], p = v[this.rng.int(2, v.length - 3)];
      x = p.x + this.rng.range(-70, 70); y = p.y + this.rng.range(-70, 70);
    } else { x = this.rng.range(40, w - 40); y = this.rng.range(this.top + 20, h - 40); }
    this.pickups.push(this.glucose(clamp(x, 40, w - 40), clamp(y, this.top + 20, h - 40)));
  }
  addSprout(x, y) {
    const a = this.rng() * TAU, v = { x: x + Math.cos(a) * 70, y: y + Math.sin(a) * 70, r: 105, t: 0, life: 17, feed: 1, leak: 3.5, seed: this.rng() * 1e6 };
    v.x = clamp(v.x, 60, this.stage.size.w - 60); v.y = clamp(v.y, this.top + 60, this.stage.size.h - 60);
    this.sprouts.push(v); this.emit('sprout', v);
  }
  addEnemy(type, x, y, d = MET.data.enemies[type]) {
    const grow = 1 + this.stage.healthGrowth * Math.min(1, this.t / this.stage.bossAt);
    const hp = d.hp * (d.boss ? 1 : grow);
    const e = { type, d, x, y, vx: 0, vy: 0, r: d.r, hp, hpMax: hp, t: 0, seed: this.rng() * 99, flash: 0, haste: this.rng.range(0.88, 1.14), stun: 0, rest: 0 };
    this.enemies.push(e);
    if (!this.seen.has(type)) { this.seen.add(type); this.emit('meet', d); }
    return e;
  }
  // A point just outside the camera and inside the tissue.
  edgePoint(angle) {
    const { w, h } = this.stage.size, c = this.colony;
    for (let i = 0; i < 24; i++) {
      const a = angle + (i % 2 ? 1 : -1) * i * 0.27, x = c.x + Math.cos(a) * this.viewR, y = c.y + Math.sin(a) * this.viewR;
      if (x > 20 && x < w - 20 && y > this.top && y < h - 20) return { x, y };
    }
    return { x: clamp(c.x + this.viewR, 20, w - 20), y: clamp(c.y, this.top, h - 20) };
  }
  spawnWave(d) {
    let n = this.rng.int(...d.count);
    if (this.map.deep(this.colony.x, this.colony.y)) n = Math.round(n * this.stage.deepWaves + this.rng() * 0.3);
    const p = this.edgePoint(this.rng() * TAU);
    for (let i = 0; i < n && this.enemies.length < 130; i++) this.addEnemy(d.type, p.x + this.rng.range(-55, 55), p.y + this.rng.range(-55, 55));
  }

  // ---------- damage
  hurtCell(c, n, cause, quiet) {
    if (this.over || c.hp <= 0) return;
    c.hp -= n;
    if (!quiet) { c.flash = 0.14; this.emit('hurt', c); }
    if (c.hp <= 0) this.killCell(c, cause);
  }
  killCell(c, cause) {
    const i = this.colony.cells.indexOf(c);
    if (i < 0) return;
    this.colony.cells.splice(i, 1);
    if (c.heldBy) c.heldBy.meal = null;
    this.emit('cellDeath', c);
    if (!this.colony.cells.length && !this.over) this.over = { win: false, cause };
  }
  hurtEnemy(e, n, quiet) {
    if (e.dead) return;
    e.hp -= n; if (!quiet) e.flash = 0.09;
    if (e.hp <= 0) this.killEnemy(e);
  }
  killEnemy(e, natural) {
    if (e.dead) return;
    e.dead = true;
    if (e.meal) { e.meal.heldBy = null; this.emit('text', { x: e.x, y: e.y - 20, text: 'Freed!' }); }
    if (!natural) {
      this.kills++;
      for (let i = 0; i < e.d.drops; i++) {
        const a = this.rng() * TAU, v = this.rng.range(20, 60 + e.r * 2);
        this.pickups.push({ kind: 'debris', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 5, energy: 1.5, xp: e.d.dropXp, color: e.d.color, seed: this.rng() * 9, life: 30 });
      }
    }
    if (e.d.netChance && this.rng.chance(e.d.netChance)) this.nets.push({ x: e.x, y: e.y, r: e.d.netRadius, t: 0, life: e.d.netTime, seed: e.seed });
    this.emit('kill', e);
    if (e === this.boss && !this.over) this.over = { win: true };
  }

  // ---------- main step
  update(dt, input) {
    if (this.over) return;
    this.t += dt;
    const col = this.colony, st = this.stage;
    col.update(dt, input);
    for (const h of this.hazards) MET.hazards[h.def.type].update(h, this, dt);

    // waves and boss
    if (!this.boss) for (const v of this.waves) {
      if (this.t < v.next || this.t > v.d.to) continue;
      v.next = this.t + v.d.every / col.stats.spawnRate * this.rng.range(0.85, 1.15); this.spawnWave(v.d);
    }
    if (!this.boss && this.t >= st.bossAt) {
      const d = MET.data.bosses[st.boss], p = this.edgePoint(this.rng() * TAU);
      this.boss = this.addEnemy(st.boss, p.x, p.y, d);
      this.waves = st.bossWaves.map(d => ({ d, next: this.t + d.every }));
      this.emit('boss', d);
    } else if (this.boss) for (const v of this.waves) if (this.t >= v.next) {
      v.next = this.t + v.d.every / col.stats.spawnRate; this.spawnWave(v.d);
    }

    // enemies
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      e.t += dt; e.flash = Math.max(0, e.flash - dt);
      MET.behaviours[e.d.behaviour](e, this, dt);
      if (!e.d.boss && dist(e, col) > this.viewR * 1.6) Object.assign(e, this.edgePoint(this.rng() * TAU));
    }
    const es = this.enemies = this.enemies.filter(e => !e.dead);
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) { // don't stack up
      const a = es[i], b = es[j], dx = b.x - a.x, dy = b.y - a.y, min = (a.r + b.r) * 0.92;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy) || 1;
      if (d < min) {
        const p = (min - d) * 0.25, wa = b.r / (a.r + b.r);
        a.x -= dx / d * p * wa; a.y -= dy / d * p * wa; b.x += dx / d * p * (1 - wa); b.y += dy / d * p * (1 - wa);
      }
    }

    // shots
    for (const s of this.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      const e = es.find(e => !e.dead && Math.hypot(e.x - s.x, e.y - s.y) < e.r + s.r);
      if (e) { s.life = 0; this.hurtEnemy(e, s.damage); this.emit('hit', s); }
    }
    this.shots = this.shots.filter(s => s.life > 0);
    for (const s of this.enemyShots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      const c = col.cells.find(c => !c.heldBy && Math.hypot(c.x - s.x, c.y - s.y) < c.r + s.r - 2);
      if (c) { s.life = 0; this.hurtCell(c, s.damage, s.cause); }
    }
    this.enemyShots = this.enemyShots.filter(s => s.life > 0);

    // vessels grown by VEGF: feed you, but leak neutrophils
    for (const v of this.sprouts) {
      v.t += dt;
      if ((v.feed -= dt) <= 0) { v.feed = 1.7; const a = this.rng() * TAU, r = this.rng.range(15, 80); this.pickups.push(this.glucose(v.x + Math.cos(a) * r, v.y + Math.sin(a) * r)); }
      if (v.leak > 0 && (v.leak -= dt) <= 0) for (let i = 0; i < col.stats.vesselLeak; i++) this.addEnemy('neutrophil', v.x + i * 8, v.y);
    }
    this.sprouts = this.sprouts.filter(v => v.t < v.life);
    for (const n of this.nets) n.t += dt;
    this.nets = this.nets.filter(n => n.t < n.life);

    // pickups
    this.foodDue += st.food.perSecond * dt;
    while (this.foodDue >= 1) { this.foodDue--; if (this.pickups.length < st.food.amount * 2.2) this.addFood(); }
    for (const p of this.pickups) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt;
      if (p.life && (p.life -= dt) <= 0) p.gone = true;
      if (Math.abs(p.x - col.x) > 330 || Math.abs(p.y - col.y) > 330) continue;
      const c = this.nearestCell(p.x, p.y);
      if (!c || p.gone) continue;
      const d = dist(p, c);
      if (d < col.stats.magnet) { const k = 420 * (1.25 - d / col.stats.magnet) * dt; p.x += (c.x - p.x) / (d || 1) * k; p.y += (c.y - p.y) / (d || 1) * k; }
      if (d < c.r + p.r) {
        p.gone = true; col.energy = Math.min(col.stats.energyMax, col.energy + p.energy);
        col.gainXp(p.xp); this.emit('eat', p);
      }
    }
    this.pickups = this.pickups.filter(p => !p.gone);
  }
};
}
