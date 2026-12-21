// Rules that only the skin has: its map (rete ridges, capillaries) and UV light.
{
const { TAU } = MET;

MET.maps.skin = (w, rng) => {
  const { w: W, h: H } = w.stage.size, p1 = rng() * TAU, p2 = rng() * TAU;
  // Wavy line between epidermis and dermis.
  const border = x => 850 + 62 * Math.sin(x / 165 + p1) + 28 * Math.sin(x / 67 + p2);
  const vessels = [];
  for (let i = 0; i < 3; i++) {
    let y = 1080 + i * 270 + rng.range(-50, 50), v = 0; const pts = [];
    for (let x = -60; x <= W + 60; x += 40) {
      v = MET.clamp(v + rng.range(-9, 9), -24, 24); y += v;
      if (y < border(x) + 90) { y = border(x) + 90; v = 8; }
      if (y > H - 90) { y = H - 90; v = -8; }
      pts.push({ x, y });
    }
    vessels.push(pts);
  }
  return {
    top: 95, border, vessels, seed: rng() * 1e9,
    deep: (x, y) => y > border(x) + 20,
    slow: (x, y) => (Math.abs(y - border(x)) < 24 ? 0.42 : 1), // basement membrane
  };
};

// UV: a warning band, then burning light. Fades with depth, like real UVB.
MET.hazards.uv = {
  update(h, w, dt) {
    const d = h.def;
    if ((h.next -= dt) <= 0) {
      h.next = w.rng.range(...d.every);
      h.bands.push({ x: w.colony.x + w.rng.range(-130, 130), t: -d.warn, w: d.width });
      w.emit('uvWarn');
    }
    for (const b of h.bands) {
      const was = b.t; b.t += dt;
      if (was < 0 && b.t >= 0) w.emit('uv');
      if (b.t < 0 || b.t > d.time) continue;
      const hit = o => Math.abs(o.x - b.x) < b.w / 2 ? d.damage * dt * this.depth(w, o) : 0;
      const s = w.colony.stats; let burnt = false;
      for (const c of [...w.colony.cells]) {
        const n = hit(c);
        if (n) { burnt = true; w.hurtCell(c, n * (1 - s.uvResist), 'burned by UV light', true); }
      }
      if (burnt && s.uvXp) w.colony.gainXp(s.uvXp * dt);
      for (const e of [...w.enemies]) { const n = hit(e); if (n) w.hurtEnemy(e, n * (e.d.uvMultiplier || 1), true); }
    }
    h.bands = h.bands.filter(b => b.t < d.time);
  },
  depth: (w, o) => MET.clamp(1 - (o.y - w.map.border(o.x) + 60) / 320, 0, 1),
};
}
