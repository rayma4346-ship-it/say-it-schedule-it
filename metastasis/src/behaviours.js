// ENEMY AI. Each function gets (enemy, world, dt). `e.d` is its data entry.
{
const { TAU, dist, clamp } = MET;

const steer = (e, tx, ty, speed, dt, grip = 5) => {
  const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
  e.vx += (dx / d * speed - e.vx) * Math.min(1, dt * grip);
  e.vy += (dy / d * speed - e.vy) * Math.min(1, dt * grip);
};
const brake = (e, dt) => { e.vx *= 1 - Math.min(1, dt * 6); e.vy *= 1 - Math.min(1, dt * 6); };
const move = (e, dt) => { e.x += e.vx * dt; e.y += e.vy * dt; };

// Neutrophil: weave in from all sides, nip, and die young.
MET.behaviours.swarm = (e, w, dt) => {
  const c = w.nearestCell(e.x, e.y);
  if (c) {
    const d = dist(e, c), wob = Math.sin(e.t * 3 + e.seed) * Math.min(d * 0.5, 90), a = Math.atan2(c.y - e.y, c.x - e.x);
    steer(e, c.x - Math.sin(a) * wob, c.y + Math.cos(a) * wob, e.d.speed * e.haste, dt, 4);
    e.bite = Math.max(0, (e.bite || 0) - dt);
    if (d < e.r + c.r + 3 && !e.bite) {
      e.bite = e.d.biteEvery; w.hurtCell(c, e.d.biteDamage, e.d.deathText);
      e.vx *= -0.8; e.vy *= -0.8;
    }
  }
  move(e, dt);
  if (e.t > e.d.lifetime) w.killEnemy(e, true);
};

// Macrophage: slow walk, then swallow one cell. Dies or finishes: either way it lets go.
MET.behaviours.engulf = (e, w, dt) => {
  if (e.stun > 0) { e.stun -= dt; brake(e, dt); move(e, dt); return; }
  if (e.meal) {
    const c = e.meal;
    if (!w.colony.cells.includes(c)) { e.meal = null; return; }
    c.x += (e.x - c.x) * Math.min(1, dt * 7); c.y += (e.y - c.y) * Math.min(1, dt * 7);
    // Backs off with its catch.
    steer(e, e.x * 2 - w.colony.x, e.y * 2 - w.colony.y, e.d.speed * 0.45, dt); move(e, dt);
    e.digest += dt / e.d.digestTime;
    if (e.digest >= 1) {
      e.meal = null; c.heldBy = null; e.stun = 1.2; e.hp = Math.min(e.hpMax, e.hp + e.d.healOnMeal);
      w.killCell(c, e.d.deathText);
    }
    return;
  }
  const c = w.nearestCell(e.x, e.y);
  if (!c) return;
  const junk = e.d.eatsDebris && dist(e, c) > 130 && w.pickups.find(p => p.kind === 'debris' && dist(p, e) < 130);
  const goal = junk || c;
  steer(e, goal.x, goal.y, e.d.speed * e.haste, dt, 3); move(e, dt);
  if (junk && dist(junk, e) < e.r) { junk.gone = true; e.hp = Math.min(e.hpMax, e.hp + 6); }
  if (dist(e, c) < e.r + c.r - 4) {
    if (w.rng.chance(w.colony.stats.dontEatMe)) {
      e.stun = e.d.stunWhenRefused; w.emit('text', { x: e.x, y: e.y - e.r, text: 'Don\'t eat me!' });
    } else { e.meal = c; c.heldBy = e; e.digest = 0; w.emit('grab', e); }
  }
};

// CD8+ T cell: wander-search, latch on, then trigger apoptosis if left alone long enough.
MET.behaviours.latch = (e, w, dt) => {
  const slow = e.exhausted ? 0.4 : 1;
  if (e.rest > 0) { e.rest -= dt; brake(e, dt); move(e, dt); return; }
  if (e.target) {
    const c = e.target;
    if (!w.colony.cells.includes(c) || c.heldBy) { e.target = null; return; }
    const a = Math.atan2(e.y - c.y, e.x - c.x), r = c.r + e.r - 3;
    e.x += (c.x + Math.cos(a) * r - e.x) * Math.min(1, dt * 14);
    e.y += (c.y + Math.sin(a) * r - e.y) * Math.min(1, dt * 14);
    e.vx = e.vy = 0;
    e.latch += dt / e.d.latchTime * slow;
    if (e.latch >= 1) {
      e.target = null; e.rest = e.d.restTime / slow;
      if (w.rng.chance(w.colony.stats.apopResist)) {
        w.emit('text', { x: c.x, y: c.y - 18, text: 'Apoptosis blocked' }); w.hurtCell(c, 6, e.d.deathText);
      } else if (!(c.dying > 0)) { c.dying = 0.9; c.dyingCause = e.d.deathText; w.emit('apoptosis', c); }
    }
    return;
  }
  const c = w.nearestCell(e.x, e.y, x => !(x.dying > 0));
  if (!c) { brake(e, dt); move(e, dt); return; }
  const d = dist(e, c);
  if (d < e.d.senseRange) steer(e, c.x, c.y, e.d.speed * e.haste * slow, dt, 5);
  else { // zig-zag scan, drifting toward the colony
    const a = Math.atan2(c.y - e.y, c.x - e.x) + Math.sin(e.t * 1.7 + e.seed) * 1.15;
    steer(e, e.x + Math.cos(a) * 99, e.y + Math.sin(a) * 99, e.d.speed * 0.8 * slow, dt, 4);
  }
  move(e, dt);
  if (d < e.r + c.r + 2) {
    e.target = c; e.latch = 0; w.emit('latch', e);
    if (!e.exhausted && w.rng.chance(w.colony.stats.exhaust)) {
      e.exhausted = true; w.emit('text', { x: e.x, y: e.y - 18, text: 'Exhausted' });
    }
  }
};

// Boss: Langerhans cell. Drift, pick an attack, rest, repeat.
MET.behaviours.langerhans = (e, w, dt) => {
  const A = e.d.attacks, M = e.d.mature, col = w.colony;
  if (!e.mature && e.hp < e.hpMax * M.below) { e.mature = true; w.emit('mature', e); }
  const fast = e.mature ? M.speed : 1, d = dist(e, col), aim = Math.atan2(col.y - e.y, col.x - e.x);
  e.act = e.act || { kind: 'rest', t: 2 };
  const act = e.act;
  act.t -= dt;

  const c = w.nearestCell(e.x, e.y);
  e.bump = Math.max(0, (e.bump || 0) - dt);
  if (c && dist(e, c) < e.r + c.r && !e.bump) { e.bump = e.d.contactEvery; w.hurtCell(c, e.d.contactDamage, e.d.deathText); }

  const rest = () => { e.act = { kind: 'rest', t: e.d.restBetweenAttacks * (e.mature ? M.rest : 1) }; };
  if (act.kind === 'rest') {
    if (d > e.d.keepDistance) steer(e, col.x, col.y, e.d.speed * fast * (d > 500 ? 2.2 : 1), dt, 3); else brake(e, dt);
    if (act.t <= 0 && d < 520) {
      const kinds = ['lash', 'granules', 'present'].filter(k => k !== e.last && (k !== 'lash' || d < 330));
      const k = e.last = w.rng.shuffle(kinds)[0];
      if (k === 'lash') {
        const n = A.lash.arms + (e.mature ? M.extraArms : 0);
        e.act = { kind: 'lash', t: A.lash.warn / (e.mature ? 1.2 : 1), full: A.lash.warn,
          arms: Array.from({ length: n }, (_, i) => aim + i * TAU / n + (i ? w.rng.range(-0.12, 0.12) : 0)) };
      } else if (k === 'granules') e.act = { kind: 'granules', t: 0.5, left: A.granules.volleys };
      else { e.act = { kind: 'present', t: A.present.time, full: A.present.time, hp0: e.hp }; w.emit('present', e); }
    }
  } else if (act.kind === 'lash') {
    brake(e, dt);
    if (act.t <= 0) {
      const L = A.lash;
      for (const c of [...col.cells]) if (act.arms.some(a =>
        MET.segDist(c, e.x, e.y, e.x + Math.cos(a) * L.length, e.y + Math.sin(a) * L.length) < L.width + c.r * 0.6))
        w.hurtCell(c, L.damage, e.d.deathText);
      w.emit('lash', e); e.act = { kind: 'strike', t: 0.28, arms: act.arms };
    }
  } else if (act.kind === 'strike') { if (act.t <= 0) rest(); }
  else if (act.kind === 'granules') {
    brake(e, dt);
    if (act.t <= 0) {
      const G = A.granules, n = G.perVolley + (e.mature ? M.extraGranules : 0);
      for (let i = 0; i < n; i++) {
        const a = aim + (n > 1 ? (i / (n - 1) - 0.5) * G.spread : 0);
        w.enemyShots.push({ x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * G.speed, vy: Math.sin(a) * G.speed,
          r: 8, life: 4, damage: G.damage, cause: 'hit by the boss\'s granules' });
      }
      w.emit('granules', e);
      if (--act.left > 0) act.t = G.gap; else rest();
    }
  } else if (act.kind === 'present') {
    brake(e, dt);
    if (act.hp0 - e.hp > e.hpMax * A.present.interruptAt) {
      w.emit('text', { x: e.x, y: e.y - e.r - 14, text: 'Interrupted!' }); e.act = { kind: 'stunned', t: A.present.stun };
    } else if (act.t <= 0) {
      for (let i = 0; i < A.present.count; i++) {
        const a = i * TAU / A.present.count + e.t;
        w.addEnemy(A.present.summon, e.x + Math.cos(a) * 80, e.y + Math.sin(a) * 80);
      }
      w.emit('summon', e); rest();
    }
  } else if (act.t <= 0) rest();
  move(e, dt);
  e.x = clamp(e.x, 60, w.stage.size.w - 60); e.y = clamp(e.y, w.top + 50, w.stage.size.h - 60);
};
}
