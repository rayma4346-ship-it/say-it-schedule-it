// Balance check: plays many runs with simple bots, with no graphics.
//   node tools/sim.js [runs] [bot]     (runs are split across CPU cores)
const fs = require('fs'), path = require('path'), vm = require('vm');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const skip = /render|sprites|painters|audio|ui\.js|main\.js/;
for (const [, f] of html.matchAll(/<script src="([^"]+)"/g)) if (!skip.test(f)) vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), f);

const bots = {
  idle: () => ({ x: 0, y: 0 }),
  // Runs from danger, heads for food, side-steps UV. Weaker than an attentive person.
  forager(w) {
    const c = w.colony; let x = 0, y = 0, best = null, bs = 1e9;
    for (const p of w.pickups) { const d = MET.dist(p, c), s = p.kind === 'debris' ? d * 0.7 : d; if (s < bs) { bs = s; best = p; } }
    if (best) { const d = MET.dist(best, c) || 1; x += (best.x - c.x) / d; y += (best.y - c.y) / d; }
    for (const e of w.enemies) {
      const d = MET.dist(e, c) || 1, reach = { macrophage: 190, tcell: 170, langerhans: 170 }[e.type] || 90;
      if (d < reach) { const k = 2.2 * (1 - d / reach); x -= (e.x - c.x) / d * k; y -= (e.y - c.y) / d * k; }
    }
    for (const h of w.hazards) for (const b of h.bands) if (Math.abs(b.x - c.x) < b.w / 2 + 50) x += (c.x < b.x ? -1 : 1) * 2.5;
    const { w: W, h: H } = w.stage.size;
    if (c.x < 200) x += 1; if (c.x > W - 200) x -= 1; if (c.y < 250) y += 1; if (c.y > H - 200) y -= 1;
    return { x, y };
  },
};
// Reacts half as often, ignores the UV warning, and only notices danger up close.
bots.beginner = w => {
  const i = bots.forager({ colony: w.colony, pickups: w.pickups, stage: w.stage, hazards: [], enemies: w.enemies.filter(e => MET.dist(e, w.colony) < 110) });
  return Math.floor(w.t * 2) % 2 && w.input ? w.input : i;
};
function play(bot, seed) {
  const w = new MET.World('skin', seed), log = {}; let n = 0;
  while (!w.over && w.t < 600) {
    if (n++ % 6 === 0) w.input = bots[bot](w);
    w.update(1 / 60, w.input); w.events.length = 0;
    while (w.colony.pendingLevels > 0) { w.colony.pendingLevels--; const o = w.colony.offer(); if (o[0]) w.colony.mutate(o[0]); }
    if (n % 3600 === 0 || n === 60 * 238) log[Math.round(w.t)] = `${w.colony.cells.length}c/L${w.colony.level}/${w.enemies.length}e`;
    for (const o of [...w.colony.cells, ...w.enemies]) if (!Number.isFinite(o.x + o.y + o.hp)) throw Error('bad number at ' + w.t + ' seed ' + seed);
  }
  return { win: !!w.over?.win, cause: w.over?.cause || '-', t: w.t, level: w.colony.level, peak: w.colony.peak, mut: w.colony.mut, log };
}
function report(bot, r) {
  const runs = r.length, avg = k => (r.reduce((a, b) => a + b[k], 0) / runs).toFixed(1);
  const causes = {}; r.filter(x => !x.win).forEach(x => (causes[x.cause] = (causes[x.cause] || 0) + 1));
  const boss = r.filter(x => x.win).map(x => x.t - 240);
  console.log(`\n${bot}: won ${r.filter(x => x.win).length}/${runs}, reached boss ${r.filter(x => x.t > 240).length}, avg time ${avg('t')} s, level ${avg('level')}, peak cells ${avg('peak')}, boss fight ${(boss.reduce((a, b) => a + b, 0) / (boss.length || 1)).toFixed(0)} s`);
  console.log('  deaths:', causes);
  for (const x of r.slice(0, 3)) console.log('  ', JSON.stringify(x.log));
  if (bot !== 'idle') console.log('  wins with rank 2+: ' + Object.keys(MET.data.mutations).map(id => {
    const h = r.filter(x => (x.mut[id] || 0) >= 2); return `${id} ${h.filter(x => x.win).length}/${h.length}`;
  }).join(', '));
}
if (isMainThread) {
  const runs = +process.argv[2] || 40, n = Math.min(runs, require('os').cpus().length), only = process.argv[3];
  const names = Object.keys(bots).filter(b => !only || b === only);
  Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, no) => {
    const seeds = Array.from({ length: runs }, (_, i) => 1000 + i).filter((_, i) => i % n === k);
    new Worker(__filename, { workerData: { names, seeds } }).on('message', ok).on('error', no);
  }))).then(parts => { for (const b of names) report(b, parts.flatMap(p => p[b])); }).catch(e => { console.error(e); process.exit(1); });
} else {
  parentPort.postMessage(Object.fromEntries(workerData.names.map(b => [b, workerData.seeds.map(s => play(b, s))])));
}
