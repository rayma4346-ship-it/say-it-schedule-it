// BOSSES. Same idea as enemies.js: numbers here, behaviour by name.
Object.assign(MET.data.bosses, {
  langerhans: {
    name: 'Langerhans cell', title: 'Sentinel of the skin',
    intro: 'The skin\'s own dendritic cell. It shows your antigens to T cells. Hurt it while it glows to interrupt. UV light harms it too.',
    behaviour: 'langerhans', sprite: 'langerhans', color: '#6a2c91', boss: true,
    r: 44, hp: 3000, speed: 58, drops: 20, dropXp: 3,
    keepDistance: 170, restBetweenAttacks: 1.7,
    contactDamage: 7, contactEvery: 0.9,
    uvMultiplier: 3,                      // UV really does deplete Langerhans cells
    attacks: {
      lash: { arms: 7, length: 300, width: 13, warn: 1.0, damage: 19 },
      granules: { volleys: 3, perVolley: 5, spread: 1.0, speed: 185, damage: 12, gap: 0.55 }, // Birbeck granules
      present: { time: 3.2, summon: 'tcell', count: 4, interruptAt: 0.07, stun: 2.4 },
    },
    // Below this share of health it "matures": faster, angrier.
    mature: { below: 0.5, speed: 1.5, rest: 0.65, extraArms: 3, extraGranules: 2 },
    deathText: 'speared by the Langerhans cell',
  },
});
