// MUTATIONS. `apply(stats, rank)` edits the colony's stats (see BASE_STATS in
// src/colony.js). Stats are rebuilt from scratch on each pick, so order doesn't matter.
//   good / bad : text for the player, given the rank being bought (leave out `bad` if there is no drawback)
//   bio        : the one-line real-world explanation
{ // block scope keeps these helpers out of other files
const pct = v => Math.round(v * 100) + '%';
const byRank = (...v) => r => v[r - 1];

const bclResist = byRank(0.4, 0.6, 0.75), pdl1 = byRank(0.4, 0.65, 0.85), cd47 = byRank(0.4, 0.65, 0.85);
const uv = byRank(0.5, 0.7, 0.85), unstable = byRank(0.12, 0.16, 0.2), xpUp = byRank(0.2, 0.35, 0.5);

Object.assign(MET.data.mutations, {
  kras: {
    name: 'KRAS G12D', kind: 'Growth', color: '#ef5b3c', maxRank: 3,
    good: r => `Divide ${pct(1 - 0.76 ** r)} faster and fire ${pct(0.12 * r)} faster.`,
    bad: r => `Cells burn ${pct(0.22 * r)} more glucose.`,
    bio: 'KRAS is a growth switch. The G12D change jams it in the "on" position.',
    apply(s, r) { s.divTime *= 0.76 ** r; s.fireEvery /= 1 + 0.12 * r; s.upkeep *= 1 + 0.22 * r; },
  },
  tp53: {
    name: 'TP53 loss', kind: 'Genome', color: '#8b46c9', maxRank: 3,
    good: r => `Take ${pct(uv(r))} less UV damage, gain ${pct(xpUp(r))} more XP, and earn XP from UV.`,
    bad: r => `Unstable: ${pct(unstable(r))} of divisions fail and hurt the cell.`,
    bio: 'p53 stops or kills cells with damaged DNA. Without it, errors pile up and get passed on.',
    apply(s, r) { s.uvResist = uv(r); s.xpGain *= 1 + xpUp(r); s.uvXp = 1.5 * r; s.divFail = unstable(r); },
  },
  bcl2: {
    name: 'BCL-2 overexpression', kind: 'Survival', color: '#2c9d5b', maxRank: 3,
    good: r => `${pct(bclResist(r))} chance to survive a T cell's kill order. Cells have ${6 * r} more health.`,
    bad: r => `Divide ${pct(0.08 * r)} slower.`,
    bio: 'BCL-2 guards the mitochondria, blocking apoptosis. It also slows entry into the cell cycle.',
    apply(s, r) { s.apopResist = bclResist(r); s.cellHp += 6 * r; s.divTime *= 1 + 0.08 * r; },
  },
  pdl1: {
    name: 'PD-L1 upregulation', kind: 'Immune evasion', color: '#2f7fd4', maxRank: 3,
    good: r => `${pct(pdl1(r))} chance that a T cell latching on becomes exhausted: slow and nearly harmless.`,
    bio: 'PD-L1 presses the PD-1 brake that T cells use to avoid attacking healthy tissue.',
    apply(s, r) { s.exhaust = pdl1(r); },
  },
  cd47: {
    name: 'CD47 overexpression', kind: 'Immune evasion', color: '#e09a12', maxRank: 3,
    good: r => `${pct(cd47(r))} chance that a macrophage refuses to eat a cell and is stunned.`,
    bio: 'CD47 is a "don\'t eat me" signal, read by the SIRP-alpha receptor on macrophages.',
    apply(s, r) { s.dontEatMe = cd47(r); },
  },
  vegf: {
    name: 'VEGF secretion', kind: 'Blood supply', color: '#d42f3f', maxRank: 3,
    good: r => `Sprout a vessel that makes glucose every ${[20, 16, 12][r - 1]} s. Colony limit +${4 * r}.`,
    bad: r => `Each new vessel lets in ${1 + r} neutrophils.`,
    bio: 'Tumours stall at about 1 to 2 mm without new vessels. VEGF makes blood vessels sprout toward them.',
    apply(s, r) { s.vesselEvery = [20, 16, 12][r - 1]; s.maxCells += 4 * r; s.vesselLeak = 1 + r; },
  },
});

// SYNERGIES switch on when every mutation in `needs` is owned at any rank.
MET.data.synergies.push(
  {
    id: 'senescence', name: 'Senescence bypass', needs: ['kras', 'tp53'],
    good: '35% of divisions make two new cells.',
    bio: 'Overactive RAS normally triggers a p53-driven shutdown called senescence. With p53 gone, nothing stops it.',
    apply(s) { s.doubleDiv = 0.35; },
  },
  {
    id: 'giants', name: 'Polyploid giants', needs: ['tp53', 'bcl2'],
    good: 'Failed divisions make a giant cell: double health, double damage.',
    bio: 'Cells that botch division but can\'t die may live on as giants with extra sets of chromosomes.',
    apply(s) { s.giants = true; },
  },
  {
    id: 'cold', name: 'Cold tumour', needs: ['pdl1', 'cd47'],
    good: 'Immune reinforcements arrive 25% less often.',
    bio: 'Blocking both T cells and macrophages leaves a tumour the immune system barely enters.',
    apply(s) { s.spawnRate *= 0.75; },
  },
  {
    id: 'addiction', name: 'Fed by the flow', needs: ['kras', 'vegf'],
    good: 'Near your vessels, fire 40% faster and divide for free.',
    bio: 'KRAS signalling raises VEGF output, so the growth drive builds its own supply line.',
    apply(s) { s.vesselBoost = 0.4; },
  },
);
}
