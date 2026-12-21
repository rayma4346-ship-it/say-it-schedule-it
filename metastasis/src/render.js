// Draws a World onto the canvas. Reads game state, never changes it.
{
const { TAU, clamp, dist, dot, blob, paint } = MET;
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

MET.Renderer = class {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.fx = []; this.shake = 0; this.cam = { x: 0, y: 0 }; this.resize(); }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    this.c.width = w * dpr; this.c.height = h * dpr; this.dpr = dpr; this.w = w; this.h = h;
    this.zoom = clamp(Math.sqrt(w * h / (1180 * 680)), 0.55, 2.2); // same amount of tissue on any screen
    this.viewR = Math.hypot(w, h) / 2 / this.zoom + 50;
  }
  setWorld(w) {
    const { w: W, h: H } = w.stage.size;
    this.bg = document.createElement('canvas'); this.bg.width = W; this.bg.height = H;
    MET.painters[w.stage.painter](this.bg.getContext('2d'), w);
    this.fx = []; this.cam = { x: w.colony.x, y: w.colony.y };
  }
  burst(x, y, color, n, v = 110) {
    if (this.fx.length > 500) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = v * (0.3 + Math.random()); this.fx.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 2 + Math.random() * 4, color, t: 0, life: 0.35 + Math.random() * 0.35 }); }
  }
  on({ type, data: d }) {
    if (type === 'hit') this.burst(d.x, d.y, '#c5e832', 3, 70);
    else if (type === 'kill') this.burst(d.x, d.y, d.d.color, d.d.boss ? 90 : 5 + d.r / 3, d.d.boss ? 320 : 120);
    else if (type === 'cellDeath') { this.burst(d.x, d.y, '#1aa897', 14); this.bump(5); }
    else if (type === 'divide') this.fx.push({ ring: 1, x: d.x, y: d.y, color: '#04696a', t: 0, life: 0.45 });
    else if (type === 'text') this.fx.push({ text: d.text, x: d.x, y: d.y, vx: 0, vy: -26, t: 0, life: 1.1 });
    else if (type === 'lash' || type === 'uv') this.bump(6);
    else if (type === 'boss' || type === 'mature') this.bump(12);
  }
  bump(n) { if (!calm) this.shake = Math.max(this.shake, n); }

  draw(w, dt, t) {
    const g = this.g, z = this.zoom * (this.poster ? 1.75 : 1), col = w.colony, { w: W, h: H } = w.stage.size;
    const hw = this.w / 2 / z, hh = this.h / 2 / z, k = Math.min(1, dt * 6);
    this.cam.x += (col.x - this.cam.x) * k; this.cam.y += (col.y - this.cam.y) * k;
    this.shake = Math.max(0, this.shake - dt * 26);
    const cx = (W > hw * 2 ? clamp(this.cam.x - (this.poster && this.w > 640 ? hw * 0.42 : 0), hw, W - hw) : W / 2) + (Math.random() - 0.5) * this.shake;
    const cy = (H > hh * 2 ? clamp(this.cam.y, hh, H - hh) : H / 2) + (Math.random() - 0.5) * this.shake;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = '#fffafc'; g.fillRect(0, 0, this.w, this.h);
    g.translate(this.w / 2, this.h / 2); g.scale(z, z); g.translate(-cx, -cy);
    const x0 = clamp(Math.floor(cx - hw - 2), 0, W), y0 = clamp(Math.floor(cy - hh - 2), 0, H), sw = Math.min(W - x0, Math.ceil(hw * 2 + 6)), sh = Math.min(H - y0, Math.ceil(hh * 2 + 6));
    g.drawImage(this.bg, x0, y0, sw, sh, x0, y0, sw, sh);
    const on = (o, pad = 60) => Math.abs(o.x - cx) < hw + pad && Math.abs(o.y - cy) < hh + pad;

    // red blood cells drifting through the capillaries
    for (const [i, v] of w.map.vessels.entries()) for (let j = 0; j < v.length - 1; j++) {
      const f = (t * 0.7 + j * 0.37) % 1, a = v[j], b = v[j + 1], p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f + Math.sin(j * 5 + i) * 6 };
      if (on(p)) { dot(g, p.x, p.y, 7.5, '#dc4a55'); dot(g, p.x, p.y, 3.2, '#ef8b8b'); }
    }
    for (const v of w.sprouts) if (on(v, 150)) this.sprout(g, v, t);
    for (const n of w.nets) if (on(n)) this.net(g, n);

    for (const p of w.pickups) if (on(p)) this.pickup(g, p, t);
    for (const e of w.enemies) if (e.act?.arms) this.arms(g, e);
    for (const e of w.enemies) if (!e.meal && !e.d.boss && on(e)) this.enemy(g, e, t);
    for (const c of col.cells) if (!c.heldBy) MET.drawColonyCell(g, c, t, !col.starving);
    for (const e of w.enemies) if (e.target) this.synapse(g, e);
    for (const e of w.enemies) if ((e.meal || e.d.boss) && on(e, 150)) { this.enemy(g, e, t); if (e.meal) { g.globalAlpha = 0.8; MET.drawColonyCell(g, e.meal, t, true); g.globalAlpha = 1; } }

    for (const s of w.shots) { dot(g, s.x, s.y, s.r + 1.8, '#3f5200'); dot(g, s.x, s.y, s.r, '#d3f03c'); }
    for (const s of w.enemyShots) { g.save(); g.translate(s.x, s.y); g.rotate(t * 7); MET.racket(g, 1.05); g.restore(); }
    for (const h of w.hazards) if (h.def.type === 'uv') this.uv(g, h, w, t);
    this.effects(g, dt);

    // arrow to an off-screen boss
    if (w.boss && !w.boss.dead && !on(w.boss, -10)) {
      const a = Math.atan2(w.boss.y - cy, w.boss.x - cx), q = Math.min((hw - 40) / Math.abs(Math.cos(a) || 1e-6), (hh - 60) / Math.abs(Math.sin(a) || 1e-6));
      g.save(); g.translate(cx + Math.cos(a) * q, cy + Math.sin(a) * q); g.rotate(a); g.beginPath(); g.moveTo(18, 0); g.lineTo(-10, 13); g.lineTo(-10, -13); g.closePath(); paint(g, '#ffd84a', '#3d1057', 3); g.restore();
    }
    // eyepiece edge
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const R = Math.hypot(this.w, this.h) / 2, v = g.createRadialGradient(this.w / 2, this.h / 2, R * 0.68, this.w / 2, this.h / 2, R);
    v.addColorStop(0, '#2b0f3a00'); v.addColorStop(1, '#2b0f3a73'); g.fillStyle = v; g.fillRect(0, 0, this.w, this.h);
  }

  enemy(g, e, t) {
    g.save(); g.translate(e.x, e.y); MET.sprites[e.d.sprite](g, e, t); g.restore();
    if (e.hp < e.hpMax && e.r > 12 && !e.d.boss) {
      const b = e.r * 1.6; g.fillStyle = '#2b0f3a'; g.fillRect(e.x - b / 2 - 1, e.y - e.r - 13, b + 2, 6); g.fillStyle = '#fff'; g.fillRect(e.x - b / 2, e.y - e.r - 12, b * Math.max(0, e.hp / e.hpMax), 4);
    }
  }
  synapse(g, e) { // T cell latched on: ring fills until the kill order
    const c = e.target; g.lineCap = 'round';
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(c.x, c.y, c.r + 6, -TAU / 4, -TAU / 4 + TAU * e.latch); g.stroke();
    g.strokeStyle = '#1a2f8a'; g.lineWidth = 3.5; g.stroke();
  }
  arms(g, e) {
    const a = e.act, L = e.d.attacks.lash, hit = a.kind === 'strike', p = hit ? 1 : clamp(1 - a.t / a.full, 0, 1);
    for (const r of a.arms) {
      g.save(); g.translate(e.x, e.y); g.rotate(r);
      if (hit) { g.beginPath(); g.moveTo(0, -L.width); g.lineTo(L.length, 0); g.lineTo(0, L.width); g.closePath(); paint(g, '#c33fa0', '#3d1057', 3); }
      else { g.fillStyle = '#e0202055'; g.fillRect(0, -L.width, L.length, L.width * 2); g.fillStyle = '#e0202077'; g.fillRect(0, -L.width, L.length * p, L.width * 2); g.strokeStyle = '#a30f0f'; g.lineWidth = 2; g.strokeRect(0, -L.width, L.length, L.width * 2); }
      g.restore();
    }
  }
  pickup(g, p, t) {
    if (p.kind === 'glucose') { // six-sided, like the sugar ring
      const b = Math.sin(t * 3 + p.seed) * 1.5; g.beginPath();
      for (let i = 0; i < 6; i++) g.lineTo(p.x + Math.cos(i * TAU / 6 + p.seed) * p.r, p.y + b + Math.sin(i * TAU / 6 + p.seed) * p.r);
      g.closePath(); paint(g, '#fff27a', '#6b5200', 2);
    } else { g.globalAlpha = p.life < 4 ? 0.5 : 1; dot(g, p.x, p.y, p.r + 1.5, '#2b0f3a'); dot(g, p.x, p.y, p.r, p.color); dot(g, p.x - 1.5, p.y - 1.5, 1.6, '#fff'); g.globalAlpha = 1; }
  }
  sprout(g, v, t) {
    const grow = clamp(v.t / 1.2, 0, 1), rng = MET.makeRng(v.seed); g.globalAlpha = clamp((v.life - v.t) / 2, 0, 1);
    dot(g, v.x, v.y, v.r * grow, '#ff5a6a26'); g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + rng() * 0.6, l = v.r * grow * rng.range(0.75, 1), b = a + rng.range(-0.7, 0.7);
      const mx = v.x + Math.cos(b) * l * 0.55, my = v.y + Math.sin(b) * l * 0.55, ex = v.x + Math.cos(a) * l, ey = v.y + Math.sin(a) * l;
      g.beginPath(); g.moveTo(v.x, v.y); g.quadraticCurveTo(mx, my, ex, ey); g.strokeStyle = '#9c1f33'; g.lineWidth = 12; g.stroke(); g.strokeStyle = '#f0717c'; g.lineWidth = 7; g.stroke();
      const f = (t * 0.6 + i * 0.2) % 1, q = 1 - f; dot(g, q * q * v.x + 2 * q * f * mx + f * f * ex, q * q * v.y + 2 * q * f * my + f * f * ey, 3.6, '#b71c30');
    }
    g.globalAlpha = 1;
  }
  net(g, n) {
    const rng = MET.makeRng(n.seed * 1000); g.globalAlpha = Math.min(0.9, (n.life - n.t)); g.strokeStyle = '#7a3fa8'; g.lineWidth = 1.8;
    dot(g, n.x, n.y, n.r, '#ffffff66'); g.beginPath();
    for (let i = 0; i < 16; i++) { const a = rng() * TAU, b = a + rng.range(1.6, 4.2); g.moveTo(n.x + Math.cos(a) * n.r, n.y + Math.sin(a) * n.r); g.quadraticCurveTo(n.x + rng.range(-24, 24), n.y + rng.range(-24, 24), n.x + Math.cos(b) * n.r, n.y + Math.sin(b) * n.r); }
    g.stroke(); g.globalAlpha = 1;
  }
  uv(g, h, w, t) {
    for (const b of h.bands) {
      const bottom = w.map.border(b.x) + 260, x = b.x - b.w / 2, live = b.t >= 0, fade = g.createLinearGradient(0, bottom - 420, 0, bottom);
      const a = live ? 0.62 + Math.sin(t * 30) * 0.05 : 0.14 + 0.1 * Math.sin(t * 14);
      fade.addColorStop(0, `rgba(92,40,255,${a})`); fade.addColorStop(1, 'rgba(92,40,255,0)'); g.fillStyle = fade; g.fillRect(x, 0, b.w, bottom);
      if (live) { const f = g.createLinearGradient(0, bottom - 420, 0, bottom); f.addColorStop(0, '#e9e0ffbb'); f.addColorStop(1, '#e9e0ff00'); g.fillStyle = f; for (let i = 0; i < 4; i++) g.fillRect(x + ((i * 0.27 + t * 0.35) % 1) * (b.w - 10), 0, 8, bottom); }
      else { g.strokeStyle = '#4516d8'; g.lineWidth = 4; g.setLineDash([16, 12]); g.lineDashOffset = -t * 60; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, bottom - 120); g.moveTo(x + b.w, 0); g.lineTo(x + b.w, bottom - 120); g.stroke(); g.setLineDash([]); }
    }
  }
  effects(g, dt) {
    for (const f of this.fx) {
      f.t += dt; const k = 1 - f.t / f.life; if (k <= 0) continue;
      if (f.ring) { g.globalAlpha = k; g.strokeStyle = f.color; g.lineWidth = 4 * k + 1; g.beginPath(); g.arc(f.x, f.y, 14 + (1 - k) * 24, 0, TAU); g.stroke(); }
      else {
        f.x += f.vx * dt; f.y += f.vy * dt;
        if (f.text) { g.globalAlpha = Math.min(1, k * 2.5); g.font = '700 16px Rubik, system-ui, sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#fff'; g.strokeText(f.text, f.x, f.y); g.fillStyle = '#2b0f3a'; g.fillText(f.text, f.x, f.y); }
        else { f.vx *= 1 - 3 * dt; f.vy *= 1 - 3 * dt; g.globalAlpha = k; dot(g, f.x, f.y, f.r * k, f.color); }
      }
    }
    g.globalAlpha = 1; this.fx = this.fx.filter(f => f.t < f.life);
  }
};
}
