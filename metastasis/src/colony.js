// The player's colony: a loose clump of cells around a point you steer.
{
const { TAU, clamp, dist } = MET;

MET.BASE_STATS = {
  speed: 172, cellHp: 30, regen: 0.9,
  maxCells: 10,                 // oxygen limit without extra blood vessels
  divTime: 8.5, divCost: 13, energyMax: 100, upkeep: 0.36, starve: 2.6,
  damage: 7, fireEvery: 1.1, range: 265, shotSpeed: 430,
  magnet: 95, xpGain: 1, spawnRate: 1,
  uvResist: 0, uvXp: 0, divFail: 0, apopResist: 0, exhaust: 0, dontEatMe: 0,
  vesselEvery: 0, vesselLeak: 0, vesselBoost: 0, doubleDiv: 0, giants: false,
};

MET.Colony = class {
  constructor(world, x, y) {
    this.w = world; this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    this.cells = []; this.mut = {}; this.syn = [];
    this.energy = 70; this.xp = 0; this.level = 1; this.pendingLevels = 0;
    this.div = 0; this.vesselT = 4; this.peak = 0; this.divisions = 0;
    this.stats = { ...MET.BASE_STATS };
    for (let i = 0; i < 4; i++) this.addCell(x + Math.cos(i * TAU / 4) * 18, y + Math.sin(i * TAU / 4) * 18);
  }
  get xpNeed() { return 18 + (this.level - 1) * 28; }

  addCell(x, y) {
    const c = { x, y, vx: 0, vy: 0, r: 14, hp: this.stats.cellHp, hpMax: this.stats.cellHp, cool: this.w.rng(),
      seed: this.w.rng() * 99, age: 0, flash: 0, heldBy: null, dying: 0, giant: false, power: 1 };
    this.cells.push(c);
    this.peak = Math.max(this.peak, this.cells.length);
    return c;
  }

  // Take a mutation (or another rank of it), then rebuild stats and synergies.
  mutate(id) {
    this.mut[id] = (this.mut[id] || 0) + 1;
    const s = { ...MET.BASE_STATS }, had = this.syn.map(x => x.id);
    for (const [k, r] of Object.entries(this.mut)) MET.data.mutations[k].apply(s, r);
    this.syn = MET.data.synergies.filter(x => x.needs.every(n => this.mut[n]));
    for (const x of this.syn) { x.apply(s); if (!had.includes(x.id)) this.w.emit('synergy', x); }
    this.stats = s;
    for (const c of this.cells) {
      const max = s.cellHp * (c.giant ? 2 : 1);
      c.hp += Math.max(0, max - c.hpMax); c.hpMax = max;
    }
  }

  // Three different choices, skipping anything already at its top rank.
  offer() {
    const open = Object.keys(MET.data.mutations).filter(k => (this.mut[k] || 0) < MET.data.mutations[k].maxRank);
    return this.w.rng.shuffle(open).slice(0, 3);
  }

  gainXp(n) {
    this.xp += n * this.stats.xpGain;
    while (this.xp >= this.xpNeed) { this.xp -= this.xpNeed; this.level++; this.pendingLevels++; }
  }

  nearVessel(c) { return this.w.sprouts.some(v => dist(v, c) < v.r + 40); }

  update(dt, input) {
    const w = this.w, s = this.stats, cells = this.cells;
    // --- steering
    const slow = w.slowAt(this.x, this.y), free = cells.some(c => !c.heldBy);
    const len = Math.hypot(input.x, input.y), k = len > 1 ? 1 / len : 1, sp = free ? s.speed * slow : 0;
    this.vx += (input.x * k * sp - this.vx) * Math.min(1, dt * 11);
    this.vy += (input.y * k * sp - this.vy) * Math.min(1, dt * 11);
    const ox = this.x, oy = this.y;
    this.x = clamp(this.x + this.vx * dt, 40, w.stage.size.w - 40);
    this.y = clamp(this.y + this.vy * dt, w.top + 30, w.stage.size.h - 40);
    const mx = this.x - ox, my = this.y - oy;

    // --- clump physics: carried along, pulled to the middle, pushed apart
    for (const c of cells) {
      if (c.heldBy) continue;
      const dx = this.x - c.x, dy = this.y - c.y, d = Math.hypot(dx, dy) || 1;
      const pull = Math.min(d * 3.2, 330);
      c.vx += (dx / d * pull - c.vx) * Math.min(1, dt * 7);
      c.vy += (dy / d * pull - c.vy) * Math.min(1, dt * 7);
      c.x += mx * 0.86 + c.vx * dt; c.y += my * 0.86 + c.vy * dt;
    }
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i], b = cells[j];
      if (a.heldBy || b.heldBy) continue;
      let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      const min = a.r + b.r - 1;
      if (d >= min) continue;
      if (d < 0.01) { dx = 1; dy = 0; d = 1; }
      const push = (min - d) * Math.min(0.5, dt * 9);
      a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push;
    }

    // --- metabolism
    this.energy = Math.max(0, this.energy - s.upkeep * cells.length * dt);
    this.starving = this.energy <= 0;
    for (const c of [...cells]) {
      c.age += dt; c.flash = Math.max(0, c.flash - dt);
      if (c.dying > 0) { if ((c.dying -= dt) <= 0) w.killCell(c, c.dyingCause); continue; }
      if (this.starving) w.hurtCell(c, s.starve * dt, 'starved: not enough glucose', true);
      else if (c.hp < c.hpMax) c.hp = Math.min(c.hpMax, c.hp + s.regen * dt);
    }

    // --- division
    this.hypoxic = cells.length >= s.maxCells;
    if (!this.hypoxic && this.energy > 15 && cells.length) {
      this.div += dt / s.divTime;
      if (this.div >= 1) { this.div = 0; this.divide(); }
    }

    // --- vessels
    if (s.vesselEvery && (this.vesselT -= dt) <= 0) { this.vesselT = s.vesselEvery; w.addSprout(this.x, this.y); }

    // --- fire: every cell picks its own nearest target
    for (const c of cells) {
      if (c.heldBy || c.dying > 0 || (c.cool -= dt) > 0) continue;
      const e = w.nearestEnemy(c.x, c.y, s.range);
      if (!e) { c.cool = 0.08; continue; }
      c.cool = s.fireEvery * w.rng.range(0.88, 1.12) / (s.vesselBoost && this.nearVessel(c) ? 1 + s.vesselBoost : 1);
      const d = dist(c, e) || 1, lead = d / s.shotSpeed;
      const a = Math.atan2(e.y + e.vy * lead - c.y, e.x + e.vx * lead - c.x) + w.rng.range(-0.05, 0.05);
      w.shots.push({ x: c.x, y: c.y, vx: Math.cos(a) * s.shotSpeed, vy: Math.sin(a) * s.shotSpeed,
        damage: s.damage * c.power * (1 + 0.04 * (this.level - 1)), life: 0.85, r: c.giant ? 7 : 5 });
      w.emit('shoot', c);
    }
  }

  divide() {
    const w = this.w, s = this.stats, ready = this.cells.filter(c => !c.heldBy && !(c.dying > 0));
    if (!ready.length) return;
    const p = ready.reduce((a, b) => (b.hp > a.hp ? b : a));
    if (!(s.vesselBoost && this.nearVessel(p))) this.energy -= s.divCost;
    if (w.rng.chance(s.divFail)) {
      if (s.giants && !p.giant) {
        p.giant = true; p.r = 19; p.power = 2; p.hpMax *= 2; p.hp = p.hpMax;
        w.emit('text', { x: p.x, y: p.y, text: 'Giant cell' });
      } else {
        w.emit('text', { x: p.x, y: p.y, text: 'Division failed' });
        w.hurtCell(p, 12, 'tore itself apart dividing');
      }
      return;
    }
    const n = w.rng.chance(s.doubleDiv) ? 2 : 1;
    for (let i = 0; i < n && this.cells.length < s.maxCells; i++) {
      const a = w.rng() * TAU, c = this.addCell(p.x + Math.cos(a) * 5, p.y + Math.sin(a) * 5);
      this.divisions++; w.emit('divide', c);
    }
  }
};
}
