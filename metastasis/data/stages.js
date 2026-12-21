// STAGES. Look, map, hazards, waves and boss for each organ.
//   waves: { type, from, to, every, count:[min,max] } in seconds of stage time.
Object.assign(MET.data.stages, {
  skin: {
    name: 'Skin', stain: 'H&E stain', painter: 'skin', map: 'skin',
    size: { w: 2600, h: 1900 }, start: { x: 1300, y: 560 },
    intro: 'Epidermis: UV light, little food. Dermis, below: blood vessels, more food, more immune cells.',
    // glucose: how much lies around, how fast it returns, share found near blood vessels
    food: { amount: 70, perSecond: 1.7, nearVessels: 0.5 },
    hazards: [
      { type: 'uv', first: 22, every: [13, 19], width: 190, warn: 1.8, time: 2.4, damage: 15 },
    ],
    waves: [
      { type: 'neutrophil', from: 6, to: 60, every: 7, count: [4, 6] },
      { type: 'neutrophil', from: 60, to: 150, every: 7, count: [9, 13] },
      { type: 'neutrophil', from: 150, to: 240, every: 6, count: [14, 18] },
      { type: 'macrophage', from: 40, to: 130, every: 11, count: [1, 2] },
      { type: 'macrophage', from: 130, to: 240, every: 9, count: [2, 4] },
      { type: 'tcell', from: 85, to: 160, every: 10, count: [2, 3] },
      { type: 'tcell', from: 160, to: 240, every: 7.5, count: [4, 6] },
    ],
    deepWaves: 1.25,                      // waves are this much bigger while you are in the dermis
    boss: 'langerhans', bossAt: 240,
    bossWaves: [{ type: 'neutrophil', every: 8, count: [7, 10] }],
    healthGrowth: 1.6,                    // immune cells have +160% health by the time the boss arrives
    clearText: 'You broke through the skin. The bloodstream is close.',
  },
});
