// ENEMIES. One entry per immune cell. To add one:
//   1. add an entry here,
//   2. point `behaviour` at a function in src/behaviours.js (reuse or write one),
//   3. point `sprite` at a drawing in src/sprites.js,
//   4. use its id in a stage's `waves` in data/stages.js.
// Units: pixels and seconds. A colony cell has 30 health and is 28 px wide.
Object.assign(MET.data.enemies, {
  neutrophil: {
    name: 'Neutrophil',
    intro: 'First responders. They swarm in numbers, live fast, and can burst into sticky DNA nets.',
    behaviour: 'swarm', sprite: 'neutrophil', color: '#e0315f',
    r: 10, hp: 13, speed: 132, drops: 1, dropXp: 2,
    biteDamage: 4, biteEvery: 0.8,
    lifetime: 24,                         // real neutrophils are short-lived
    netChance: 0.16, netRadius: 52, netTime: 5, // NETs: neutrophil extracellular traps
    deathText: 'overwhelmed by a neutrophil swarm',
  },
  macrophage: {
    name: 'Macrophage',
    intro: 'Big eaters. One will swallow a cell whole. Kill it quickly to free the cell.',
    behaviour: 'engulf', sprite: 'macrophage', color: '#e8871e',
    r: 30, hp: 120, speed: 66, drops: 5, dropXp: 3,
    digestTime: 3, healOnMeal: 40, stunWhenRefused: 1.8,
    eatsDebris: true,                     // macrophages clear up dead cells, so they steal your XP
    deathText: 'engulfed by a macrophage',
  },
  tcell: {
    name: 'CD8+ T cell',
    intro: 'Precise killers. They search, latch on, and order the cell to self-destruct. Shoot them off in time.',
    behaviour: 'latch', sprite: 'tcell', color: '#2f55d4',
    r: 14, hp: 36, speed: 118, drops: 2, dropXp: 3,
    senseRange: 230, latchTime: 1.6, restTime: 1.4,
    deathText: 'killed by a CD8+ T cell',
  },
});
