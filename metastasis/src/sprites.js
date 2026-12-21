// Drawings for cells. Each sprite gets (ctx, enemy, t) with the origin at the enemy.
{
const { TAU } = MET;

// A soft, wobbling closed outline. `spike` adds bumps for pseudopods.
const blob = MET.blob = (g, r, t, seed, wob = 0.06, spike = 0, n = 14) => {
  const p = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const k = r * (1 + wob * Math.sin(a * 2 + t * 2 + seed) + wob * 0.8 * Math.sin(a * 3 - t * 1.6 + seed * 2) + spike * Math.max(0, Math.sin(a * 5 + seed + t * 0.7)));
    p.push([Math.cos(a) * k, Math.sin(a) * k]);
  }
  g.beginPath();
  g.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
  for (let i = 0; i < n; i++) { const q = p[(i + 1) % n]; g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + q[0]) / 2, (p[i][1] + q[1]) / 2); }
  g.closePath();
};
const paint = (g, fill, line, w = 2.5) => { g.fillStyle = fill; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = w; g.stroke(); } };
const dot = MET.dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fill(); };
MET.paint = paint;

MET.sprites.neutrophil = (g, e, t) => {
  blob(g, e.r, t * 2, e.seed, 0.1); paint(g, e.flash ? '#fff' : '#ff8fa8', '#8d1238', 2);
  g.rotate(Math.sin(t + e.seed) * 0.5 + e.seed); // three-lobed nucleus
  g.strokeStyle = '#8d1238'; g.lineWidth = 2; g.beginPath(); g.moveTo(-4, 2); g.lineTo(0, -4); g.lineTo(4, 2); g.stroke();
  for (const [x, y] of [[-4, 2], [0, -4], [4, 2]]) dot(g, x, y, 3, '#8d1238');
};

MET.sprites.macrophage = (g, e, t) => {
  const full = e.meal ? 1.16 : 1;
  blob(g, e.r * full, t * (e.stun > 0 ? 0.2 : 1), e.seed, 0.07, 0.24, 26);
  g.globalAlpha *= 0.94; paint(g, e.flash ? '#fff' : e.stun > 0 ? '#d9b48a' : '#f7a840', '#8a4305', 3); g.globalAlpha = 1;
  for (let i = 0; i < 6; i++) { const a = i * 2.4 + e.seed; dot(g, Math.cos(a) * e.r * 0.6, Math.sin(a) * e.r * 0.6, 3 + i % 3, '#ffd79a'); } // vacuoles
  g.save(); g.translate(e.meal ? -14 : -5, e.meal ? -12 : -3); g.rotate(e.seed); // kidney-shaped nucleus
  g.strokeStyle = '#8a4305'; g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.arc(0, 4, 8, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); g.restore();
  if (e.meal) { // digestion ring
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, e.r + 13, -TAU / 4, -TAU / 4 + TAU * e.digest); g.stroke();
    g.strokeStyle = '#b3261e'; g.lineWidth = 2.5; g.stroke();
  }
};

MET.sprites.tcell = (g, e, t) => {
  for (let i = 0; i < 12; i++) { // receptors
    const a = i / 12 * TAU + t * 0.4; g.strokeStyle = e.exhausted ? '#6d7690' : '#1a2f8a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(Math.cos(a) * e.r * 0.9, Math.sin(a) * e.r * 0.9); g.lineTo(Math.cos(a) * (e.r + 4), Math.sin(a) * (e.r + 4)); g.stroke();
  }
  blob(g, e.r, t, e.seed, 0.04); paint(g, e.flash ? '#fff' : e.exhausted ? '#c0c7d8' : '#8fb0ff', e.exhausted ? '#6d7690' : '#1a2f8a', 2.5);
  dot(g, 1, 0, e.r * 0.68, e.exhausted ? '#8d96ad' : '#2f55d4'); dot(g, -2, -3, e.r * 0.2, '#ffffff66');
};

MET.sprites.langerhans = (g, e, t) => {
  const act = e.act || {}, glow = act.kind === 'present', n = 9;
  if (glow) for (let i = 3; i; i--) dot(g, 0, 0, e.r + 16 * i + Math.sin(t * 9) * 5, '#ffd84a30');
  const body = e.flash ? '#fff' : act.kind === 'stunned' ? '#a99bb5' : e.mature ? '#c33fa0' : '#9a4fc4', line = '#3d1057';
  for (let i = 0; i < n; i++) { // dendrites
    const a = i / n * TAU + e.seed, len = e.r * (e.mature ? 2.1 : 1.8) + Math.sin(t * 2 + i * 2) * 9, b = a + Math.sin(t * 1.4 + i) * 0.22;
    const tip = [Math.cos(b) * len, Math.sin(b) * len], w = 13;
    g.beginPath(); g.moveTo(Math.cos(a - 0.3) * e.r * 0.85, Math.sin(a - 0.3) * e.r * 0.85);
    g.quadraticCurveTo(Math.cos(a - 0.05) * e.r * 1.15, Math.sin(a - 0.05) * e.r * 1.15, ...tip);
    g.quadraticCurveTo(Math.cos(a + 0.05) * e.r * 1.15, Math.sin(a + 0.05) * e.r * 1.15, Math.cos(a + 0.3) * e.r * 0.85, Math.sin(a + 0.3) * e.r * 0.85);
    paint(g, body, line, 3);
    if (glow) { dot(g, ...tip, 6, '#ffd84a'); g.strokeStyle = line; g.lineWidth = 1.5; g.stroke(); }
  }
  blob(g, e.r, t, e.seed, 0.05, 0, 18); paint(g, body, null);
  g.strokeStyle = '#3d105755'; g.lineWidth = 3; g.stroke();
  dot(g, 4, 2, e.r * 0.52, line); g.strokeStyle = body; g.lineWidth = 5; g.lineCap = 'round'; // cleft nucleus
  g.beginPath(); g.moveTo(-6, -22); g.quadraticCurveTo(6, -6, 2, 8); g.stroke();
  for (let i = 0; i < 5; i++) { g.save(); g.rotate(i * 1.25 + 2); g.translate(e.r * 0.74, 0); g.rotate(i + t); MET.racket(g, 0.6); g.restore(); }
};
// Birbeck granules really are shaped like tennis rackets.
MET.racket = (g, k = 1) => {
  g.strokeStyle = '#3d1057'; g.lineWidth = 5 * k; g.lineCap = 'round'; g.beginPath(); g.moveTo(-13 * k, 0); g.lineTo(0, 0); g.stroke();
  g.beginPath(); g.ellipse(7 * k, 0, 8.5 * k, 6.5 * k, 0, 0, TAU); paint(g, '#ffd84a', '#3d1057', 2.5 * k);
};

// Your cells: teal, with the large uneven nucleus typical of cancer.
MET.drawColonyCell = (g, c, t, fed) => {
  g.save(); g.translate(c.x, c.y);
  let r = c.r * Math.min(1, 0.45 + c.age * 1.4);
  if (c.dying > 0) { // apoptosis: shrink and break into blebs
    const k = c.dying / 0.9;
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + c.seed; dot(g, Math.cos(a) * r * (1.5 - k * 0.7), Math.sin(a) * r * (1.5 - k * 0.7), 5, '#3f7f7b'); }
    r *= 0.45 + k * 0.4;
  }
  const hurt = MET.clamp(1 - c.hp / c.hpMax, 0, 1);
  blob(g, r, t * 1.4, c.seed, 0.06 + hurt * 0.05); paint(g, c.flash ? '#fff' : c.dying > 0 ? '#7ba19c' : fed ? '#21cdb8' : '#7fb5a8', '#04403f', 2.5);
  g.rotate(c.seed);
  blob(g, r * 0.56, t * 0.5, c.seed * 3, 0.13); paint(g, '#0b6d72', null);
  dot(g, r * 0.16, -r * 0.1, r * 0.15, '#bff7e6'); dot(g, -r * 0.2, r * 0.16, r * 0.1, '#bff7e6');
  g.rotate(-c.seed);
  if (hurt > 0.12) { // health arc
    g.lineWidth = 3; g.strokeStyle = '#04403f'; g.beginPath(); g.arc(0, 0, r + 4.5, 0, TAU); g.stroke();
    g.lineWidth = 2; g.strokeStyle = hurt > 0.6 ? '#ff5a4a' : '#eafff6'; g.beginPath(); g.arc(0, 0, r + 4.5, -TAU / 4, -TAU / 4 + TAU * Math.max(0, 1 - hurt)); g.stroke();
  }
  g.restore();
};
}
