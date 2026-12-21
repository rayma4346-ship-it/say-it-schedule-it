// Input, game loop and screen flow.
{
const canvas = document.getElementById('game'), view = new MET.Renderer(canvas), ui = MET.ui, audio = MET.audio;
const keys = new Set(), STEP = 1 / 60;
let world, mode = 'title', acc = 0, last = 0, clock = 0, drag = null, endT = 0, picks = [];

const input = () => {
  if (drag) { const dx = drag.x - drag.x0, dy = drag.y - drag.y0, d = Math.hypot(dx, dy); return d < 8 ? { x: 0, y: 0 } : { x: dx / Math.max(50, d), y: dy / Math.max(50, d) }; }
  const k = (...n) => (n.some(x => keys.has(x)) ? 1 : 0);
  return { x: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), y: k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') };
};
const build = () => { world = new MET.World('skin', (Math.random() * 2 ** 32) >>> 0); world.viewR = view.viewR; view.setWorld(world); };
// A posed scene behind the title. It is drawn but never simulated.
const poster = () => {
  build(); view.poster = true;
  const w = world, c = w.colony;
  for (let i = 0; i < 9; i++) c.addCell(c.x + Math.cos(i * 0.7) * 42, c.y + Math.sin(i * 0.7) * 42);
  for (const x of c.cells) x.age = 2;
  for (const [t, x, y] of [['macrophage', 165, -95], ['tcell', 95, 70], ['tcell', -75, -100], ['neutrophil', 150, 30], ['neutrophil', 178, 52], ['neutrophil', 142, 62], ['neutrophil', 60, -120], ['neutrophil', 88, -132]]) w.addEnemy(t, c.x + x, c.y + y);
};
const start = () => {
  audio.start(); view.poster = false; build();
  ui.hide(); ui.clearToasts(); ui.startHud(world, view.zoom); mode = 'play'; acc = 0;
  ui.toast(world.stage.name, world.stage.intro, '#c23a86');
};
const resume = () => { ui.hide(); mode = 'play'; };
const pause = () => { if (mode === 'play') { mode = 'pause'; keys.clear(); drag = null; ui.pause(world, resume, start); } else if (mode === 'pause') resume(); };
const pick = id => { if (mode !== 'level') return; world.colony.mutate(id); resume(); };
const levelUp = () => {
  world.colony.pendingLevels--; picks = world.colony.offer();
  if (!picks.length) { for (const c of world.colony.cells) c.hp = c.hpMax; return; } // everything maxed: heal instead
  mode = 'level'; drag = null; audio.play('level'); ui.levelUp(world.colony, picks, pick);
};

const handle = ev => {
  view.on(ev); audio.play(ev.type);
  const d = ev.data;
  if (ev.type === 'meet') { if (d.boss) ui.clearToasts(); ui.toast(d.name, d.intro, d.color); }
  else if (ev.type === 'synergy') ui.toast('Synergy: ' + d.name, d.bio, '#2c7d4b');
  else if (ev.type === 'mature') ui.toast(d.d.name + ' matures', 'It is faster now, with more arms.', d.d.color);
};
const frame = now => {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  const running = mode === 'play' || mode === 'title';
  if (running || mode === 'dying') clock += dt;
  if (mode === 'play') {
    acc += dt;
    while (acc >= STEP && mode === 'play') {
      acc -= STEP; world.update(STEP, input());
      for (const ev of world.events.splice(0)) handle(ev);
      if (world.over) { mode = 'dying'; endT = 1.4; audio.play(world.over.win ? 'win' : 'lose'); }
      else if (world.colony.pendingLevels > 0) levelUp();
    }
    ui.hud(world);
  } else if (mode === 'dying' && (endT -= dt) <= 0) { mode = 'end'; ui.end(world, start); }
  view.draw(world, running || mode === 'dying' ? dt : 0, clock);
};

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code.startsWith('Arrow') && mode === 'play') e.preventDefault();
  if (!e.repeat) {
    if (e.code === 'KeyP' || e.code === 'Escape') pause();
    if (e.code === 'KeyM') { audio.on = !audio.on; ui.toast('Sound', audio.on ? 'On' : 'Off'); }
    const n = /^(?:Digit|Numpad)([1-3])$/.exec(e.code); if (n && mode === 'level' && picks[n[1] - 1]) pick(picks[n[1] - 1]);
  }
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (mode === 'play') pause(); });
canvas.addEventListener('pointerdown', e => { if (mode === 'play') { drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', e => { if (drag?.id === e.pointerId) { drag.x = e.clientX; drag.y = e.clientY; } });
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { drag = null; });
document.getElementById('pausebtn').onclick = e => { e.currentTarget.blur(); pause(); };
addEventListener('resize', () => { view.resize(); world.viewR = view.viewR; ui.scale(view.zoom); });

MET.debug = { get world() { return world; }, get mode() { return mode; }, pick }; // for tools and the console
poster(); ui.title(start); requestAnimationFrame(frame);
}
