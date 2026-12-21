// Tiny synthesised sound effects. M toggles them.
MET.audio = {
  on: true, last: {},
  start() { try { this.ctx ||= new AudioContext(); this.ctx.resume().catch(() => {}); } catch { this.on = false; } },
  tone(f0, f1, time, vol, type = 'sine', delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + time);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + time);
  },
  play(name) {
    if (!this.on || !this.ctx) return;
    const now = performance.now(), gap = { shoot: 90, hit: 70, eat: 45, hurt: 90, kill: 50 }[name] || 0;
    if (now - (this.last[name] || -1e9) < gap) return;
    this.last[name] = now;
    const s = {
      shoot: () => this.tone(620, 340, 0.06, 0.012, 'triangle'), eat: () => this.tone(520, 880, 0.08, 0.03),
      kill: () => this.tone(210, 70, 0.13, 0.05, 'triangle'), hurt: () => this.tone(170, 80, 0.12, 0.07, 'square'),
      cellDeath: () => this.tone(300, 45, 0.4, 0.11, 'sawtooth'), divide: () => { this.tone(330, 440, 0.12, 0.06); this.tone(495, 660, 0.14, 0.05, 'sine', 0.08); },
      grab: () => this.tone(120, 60, 0.35, 0.12, 'sawtooth'), latch: () => this.tone(900, 700, 0.12, 0.04, 'square'),
      uvWarn: () => { this.tone(1200, 1500, 0.18, 0.03); this.tone(1200, 1500, 0.18, 0.03, 'sine', 0.3); }, uv: () => this.tone(95, 180, 1.6, 0.06, 'sawtooth'),
      level: () => [392, 494, 587, 784].forEach((f, i) => this.tone(f, f, 0.22, 0.06, 'triangle', i * 0.07)),
      synergy: () => [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.4, 0.06, 'triangle', 0.2 + i * 0.09)),
      boss: () => [98, 92, 73].forEach((f, i) => this.tone(f, f * 0.9, 0.6, 0.14, 'sawtooth', i * 0.32)),
      present: () => this.tone(300, 900, 1.2, 0.05), lash: () => this.tone(700, 60, 0.2, 0.12, 'sawtooth'), mature: () => this.tone(60, 240, 0.9, 0.13, 'sawtooth'),
      win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.5, 0.07, 'triangle', i * 0.13)), lose: () => [330, 262, 196, 131].forEach((f, i) => this.tone(f, f * 0.97, 0.5, 0.07, 'triangle', i * 0.2)),
    }[name];
    if (s) s();
  },
};
