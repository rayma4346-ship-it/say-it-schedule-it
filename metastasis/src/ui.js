// HUD, toasts and full-screen panels (title, mutation choice, pause, results).
{
const $ = id => document.getElementById(id);
const M = MET.data.mutations;
const pips = (r, max) => `<span class="pips" aria-label="rank ${r} of ${max}">${Array.from({ length: max }, (_, i) => `<i${i < r ? ' class="on"' : ''}></i>`).join('')}</span>`;
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const keys = '<p class="keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move &nbsp; <kbd>P</kbd> pause &nbsp; <kbd>M</kbd> sound</p>';

MET.ui = {
  show(html, cls = '') { const s = $('screen'); s.className = 'open ' + cls; s.innerHTML = html; s.scrollTop = 0; },
  hide() { $('screen').className = ''; $('screen').innerHTML = ''; },

  title(onStart) {
    this.show(`<div class="title"><h1>Metastasis</h1>
      <p class="lead">You are a few cells that stopped following the rules. Grow, mutate, and survive the immune system.</p>
      <button id="go" class="main">Start in the skin</button>
      <ul class="how"><li><b class="glu"></b>Eat glucose to divide. Run out and you starve.</li><li><b class="cell"></b>Each cell is health and firepower. They shoot by themselves.</li><li><b class="deb"></b>Kill immune cells for the XP to mutate.</li></ul>
      ${keys}<p class="touch">On a touch screen, drag anywhere to move.</p></div>`, 'cover');
    $('go').onclick = onStart; $('go').focus();
  },

  levelUp(col, ids, onPick) {
    const cards = ids.map((id, i) => {
      const m = M[id], r = (col.mut[id] || 0) + 1;
      const syn = MET.data.synergies.filter(s => s.needs.includes(id) && !col.syn.includes(s) && s.needs.every(n => n === id || col.mut[n]));
      return `<button class="card" data-id="${id}" style="--c:${m.color}"><span class="kind">${m.kind}${pips(r, m.maxRank)}</span><h3>${m.name}</h3>
        <p class="good">${m.good(r)}</p><p class="${m.bad ? 'bad' : 'none'}">${m.bad ? m.bad(r) : `No drawback in the ${MET.debug.world.stage.name.toLowerCase()}.`}</p>
        ${syn.map(s => `<p class="syn"><b>Synergy: ${s.name}.</b> ${s.good}</p>`).join('')}
        <p class="bio">${m.bio}</p><kbd>${i + 1}</kbd></button>`;
    }).join('');
    this.show(`<div class="pick"><h2>Mutation ${col.level - col.pendingLevels - 1}: choose one</h2><div class="cards">${cards}</div></div>`);
    $('screen').querySelectorAll('.card').forEach(b => { b.onclick = () => onPick(b.dataset.id); });
  },

  build(col) {
    const own = Object.entries(col.mut);
    return (own.length ? `<ul class="list">${own.map(([id, r]) => `<li style="--c:${M[id].color}"><b>${M[id].name}</b>${pips(r, M[id].maxRank)}<span>${M[id].good(r)}</span></li>`).join('')}</ul>` : '<p>No mutations yet.</p>')
      + col.syn.map(s => `<p class="syn"><b>${s.name}.</b> ${s.good} <span>${s.bio}</span></p>`).join('');
  },
  pause(w, onResume, onQuit) {
    this.show(`<div class="panel"><h2>Paused</h2>${this.build(w.colony)}${keys}<div class="acts"><button id="go" class="main">Resume</button><button id="quit">Restart run</button></div></div>`);
    $('go').onclick = onResume; $('quit').onclick = onQuit; $('go').focus();
  },
  end(w, onAgain) {
    const o = w.over, c = w.colony, cause = o.cause ? o.cause[0].toUpperCase() + o.cause.slice(1) : '';
    this.show(`<div class="panel ${o.win ? 'win' : ''}"><h2>${o.win ? 'Skin invaded' : 'Colony lost'}</h2>
      <p>${o.win ? w.stage.clearText + ' That is the end of this prototype.' : `Your last cell died. Cause: ${cause}.`}</p>
      <dl><div><dt>Time</dt><dd>${clock(w.t)}</dd></div><div><dt>Largest colony</dt><dd>${c.peak}</dd></div><div><dt>Divisions</dt><dd>${c.divisions}</dd></div><div><dt>Immune cells killed</dt><dd>${w.kills}</dd></div></dl>
      ${this.build(c)}<div class="acts"><button id="go" class="main">Play again</button></div></div>`);
    $('go').onclick = onAgain;
  },

  toast(title, text, color = '#2b0f3a') {
    const d = document.createElement('div'); d.style.setProperty('--c', color);
    d.innerHTML = '<b></b><span></span>'; d.children[0].textContent = title; d.children[1].textContent = text;
    $('toasts').append(d); while ($('toasts').children.length > 2) $('toasts').firstChild.remove();
    setTimeout(() => d.remove(), 7000);
  },
  clearToasts() { $('toasts').innerHTML = ''; },

  hud(w) {
    const c = w.colony, s = c.stats, left = w.stage.bossAt - w.t;
    const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; }, bar = (id, v) => { $(id).style.width = MET.clamp(v * 100, 0, 100) + '%'; };
    set('cells', `${c.cells.length} / ${s.maxCells} cells`);
    set('status', c.starving ? 'Starving! Find glucose' : c.hypoxic ? (c.mut.vegf ? 'Size limit reached' : 'Low oxygen: VEGF raises the limit') : c.energy <= 15 ? 'Too hungry to divide' : '');
    $('status').className = c.starving ? 'alert' : '';
    bar('energy', c.energy / s.energyMax); $('energy').parentNode.classList.toggle('low', c.energy < 22);
    bar('xp', c.xp / c.xpNeed); set('level', `XP, level ${c.level}`); bar('div', c.hypoxic ? 1 : c.div);
    set('time', clock(w.t)); set('next', w.boss ? '' : `Boss in ${clock(Math.max(0, left))}`);
    $('bossbar').hidden = !w.boss; if (w.boss) { set('bossname', `${w.boss.d.name}: ${w.boss.d.title}`); bar('bosshp', w.boss.hp / w.boss.hpMax); }
    const key = JSON.stringify(c.mut);
    if (key !== this.key) { this.key = key; $('genes').innerHTML = Object.entries(c.mut).map(([id, r]) => `<span style="--c:${M[id].color}">${M[id].name.split(' ')[0]}${pips(r, M[id].maxRank)}</span>`).join('') + c.syn.map(x => `<span class="s">${x.name}</span>`).join(''); }
  },
  startHud(w, zoom) { $('hud').hidden = false; this.key = null; $('stain').textContent = `${w.stage.name}, ${w.stage.stain}`; this.scale(zoom); },
  scale(zoom) { document.querySelector('#slide i').style.width = 93 * zoom + 'px'; }, // a 28 px cell is about 15 µm
};
}
