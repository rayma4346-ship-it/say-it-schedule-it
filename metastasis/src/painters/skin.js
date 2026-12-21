// Skin tissue, painted once as if stained with H&E: purple nuclei, pink collagen.
MET.painters.skin = (g, w) => {
  const { TAU, dot, blob, paint } = MET, { w: W, h: H } = w.stage.size, m = w.map, rng = MET.makeRng(m.seed);
  g.fillStyle = '#f9d3dc'; g.fillRect(0, 0, W, H);
  // Dermis: wavy collagen bundles and thin fibroblast nuclei
  for (let i = 0; i < 1100; i++) {
    const x = rng() * W, y = rng.range(760, H), a = rng.range(-0.45, 0.45), l = rng.range(60, 230), b = rng.range(-28, 28);
    g.strokeStyle = ['#f3b3c4', '#f6c1cd', '#efa6bb', '#fbdfe4'][i % 4]; g.globalAlpha = 0.55; g.lineWidth = rng.range(4, 15); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + Math.cos(a) * l * 0.3, y + b, x + Math.cos(a) * l * 0.7, y - b + Math.sin(a) * l, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 0.5;
  for (let i = 0; i < 230; i++) { g.save(); g.translate(rng() * W, rng.range(900, H)); g.rotate(rng.range(-0.5, 0.5)); g.fillStyle = '#a878b4'; g.beginPath(); g.ellipse(0, 0, 12, 3, 0, 0, TAU); g.fill(); g.restore(); }
  // Sweat gland coils
  for (let i = 0; i < 4; i++) {
    const cx = (i + 0.5) * W / 4 + rng.range(-120, 120), cy = rng.range(1250, H - 160);
    for (let j = 0; j < 7; j++) {
      const x = cx + rng.range(-62, 62), y = cy + rng.range(-50, 50), r = rng.range(19, 28);
      dot(g, x, y, r, '#dcb0d6'); for (let k = 0; k < 9; k++) dot(g, x + Math.cos(k * TAU / 9) * r * 0.68, y + Math.sin(k * TAU / 9) * r * 0.68, 3.6, '#9a68ae'); dot(g, x, y, r * 0.3, '#fff3f6');
    }
  }
  g.globalAlpha = 1;
  // Epidermis: brick-like keratinocytes, flatter toward the surface
  const edge = () => { g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, m.border(W)); for (let x = W; x >= 0; x -= 8) g.lineTo(x, m.border(x)); g.closePath(); };
  edge(); g.fillStyle = '#efe0f5'; g.fill(); g.save(); g.clip();
  for (let y = 100, row = 0; y < 990; row++) {
    const deep = Math.min(1, (y - 90) / 330), ch = 15 + 27 * deep, cw = 66 - 17 * deep;
    for (let x = (row % 2) * cw / 2 - cw; x < W + cw; x += cw) {
      const px = x + rng.range(-5, 5), py = y + rng.range(-3, 3);
      g.save(); g.translate(px, py); g.rotate(rng.range(-0.1, 0.1)); g.scale(cw / 48, ch / 48);
      blob(g, 22.5, 0, rng() * 9, 0.05, 0, 9); paint(g, ['#dcc4ea', '#d8bde8', '#e0cbed'][rng.int(0, 2)]); g.restore();
      g.fillStyle = deep < 0.35 ? '#a57fc0' : '#b591cd';
      g.beginPath(); g.ellipse(px, py, 7 + 2 * (1 - deep), 2.5 + 5 * deep, rng.range(-0.3, 0.3), 0, TAU); g.fill();
      if (deep < 0.4) for (let k = 0; k < 4; k++) dot(g, px + rng.range(-20, 20), py + rng.range(-5, 5), 1.7, '#7c52a0'); // granular layer
    }
    y += ch * 0.92;
  }
  g.restore();
  // Basal layer: tall cells standing on the membrane, some holding melanin
  for (let x = 0; x < W; x += 17) {
    const y = m.border(x), a = Math.atan2(m.border(x + 4) - m.border(x - 4), 8);
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.ellipse(0, -19, 8.6, 20, 0, 0, TAU); paint(g, '#c9a3dd', '#e9d6f3', 1.5);
    g.beginPath(); g.ellipse(0, -16, 5.4, 9.5, 0, 0, TAU); g.fillStyle = '#8656a8'; g.fill();
    if (rng.chance(0.3)) for (let k = 0; k < 6; k++) dot(g, rng.range(-6, 6), rng.range(-34, -24), 2, '#8a5636');
    g.restore();
  }
  // Basement membrane
  g.beginPath(); for (let x = -10; x <= W + 10; x += 8) g.lineTo(x, m.border(x)); g.lineJoin = 'round';
  g.strokeStyle = '#c23a86'; g.lineWidth = 11; g.stroke(); g.strokeStyle = '#ee8abb'; g.lineWidth = 4; g.stroke();
  // Dead, flaking surface layer
  g.fillStyle = '#fffafc'; g.fillRect(0, 0, W, 34);
  for (let i = 0; i < 8; i++) {
    g.beginPath(); for (let x = -10; x <= W + 10; x += 18) g.lineTo(x, 28 + i * 9 + Math.sin(x / 90 + i * 1.7) * 5 + rng.range(-1.5, 1.5));
    g.strokeStyle = i % 2 ? '#f08fae' : '#e2708f'; g.lineWidth = 6.5; g.stroke();
  }
  // Capillaries
  for (const v of m.vessels) for (const [c, lw] of [['#c8506a', 44], ['#f3a9b4', 36], ['#fde6e6', 25]]) {
    g.beginPath(); v.forEach(p => g.lineTo(p.x, p.y)); g.strokeStyle = c; g.lineWidth = lw; g.stroke();
  }
};
