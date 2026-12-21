// Shared namespace and helpers. Loaded first; every other file hangs off MET.
globalThis.MET = {
  data: { enemies: {}, bosses: {}, mutations: {}, synergies: [], stages: {} },
  behaviours: {}, // enemy AI, looked up by the `behaviour` name in data/enemies.js
  hazards: {},    // stage hazards, looked up by the `type` name in data/stages.js
  maps: {},       // map generators, looked up by a stage's `map` name
  painters: {},   // background art, looked up by a stage's `painter` name
  sprites: {},    // enemy art, looked up by the `sprite` name in data/enemies.js
};
MET.TAU = Math.PI * 2;
MET.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
MET.lerp = (a, b, t) => a + (b - a) * t;
MET.dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Small seeded random generator, so a run can be replayed from its seed.
MET.makeRng = seed => {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.int = (lo, hi) => Math.floor(next.range(lo, hi + 1));
  next.chance = p => next() < p;
  next.shuffle = list => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = next.int(0, i); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  return next;
};
// Distance from point p to the segment a-b.
MET.segDist = (p, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = MET.clamp(((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p.x - ax - dx * t, p.y - ay - dy * t);
};
