'use strict';
// DOM user interface: menus, game setup, HUD, command card, panels and modals.

const UI = (() => {
  let App = null;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const settings = { master: 0.7, sfx: 0.8, ui: 0.8, edgeScroll: true, scrollSpeed: 1, alwaysBars: false, shadows: true };
  let modalKind = null, modalRefresh = null, modalPaused = false;
  let cardSlots = [], cardSig = '', selSig = '', hudT = 0, sbT = 0, notes = [];
  let hintT = 0;

  // ================================================================ settings
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('gscd.settings') || '{}');
      Object.assign(settings, s);
    } catch (e) { /* storage unavailable */ }
    applySettings();
  }
  function saveSettings() {
    try { localStorage.setItem('gscd.settings', JSON.stringify(settings)); } catch (e) { /* ignore */ }
    applySettings();
  }
  function applySettings() {
    Sound.settings.master = settings.master; Sound.settings.sfx = settings.sfx; Sound.settings.ui = settings.ui;
    Sound.apply();
    if (App && App.renderer) App.renderer.shadows = settings.shadows !== false;
  }

  // ================================================================ init / menu
  function init(app) {
    App = app;
    loadSettings();
    document.body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) Sound.play('click');
    });
    $('#menu').addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      Sound.init();
      const a = act.dataset.act;
      if (a === 'new') showSetup();
      if (a === 'quick') quickBattle();
      if (a === 'help') openHelp();
      if (a === 'settings') openSettings();
    });
    $('#setup').addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'back') showScreen('menu');
      if (act.dataset.act === 'start') startFromSetup();
    });
    $('#topbar').addEventListener('click', (e) => {
      const sp = e.target.closest('[data-speed]');
      if (sp) { App.setSpeed(+sp.dataset.speed); return; }
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'research') openResearch();
      if (act.dataset.act === 'diplomacy') openDiplomacy();
      if (act.dataset.act === 'menu') openPause();
    });
    $('#orbital-btn').addEventListener('click', () => App.input.startOrbital());
    $('#card').addEventListener('click', (e) => {
      const b = e.target.closest('.cbtn');
      if (!b || b.classList.contains('empty')) return;
      runSlot(+b.dataset.i);
    });
    $('#card').addEventListener('mousemove', (e) => {
      const b = e.target.closest('.cbtn');
      if (!b || b.classList.contains('empty')) { hideTip(); return; }
      showTip(cardSlots[+b.dataset.i], e.clientX, e.clientY);
    });
    $('#card').addEventListener('mouseleave', hideTip);
    $('#selection').addEventListener('click', onSelectionClick);
    $('#notes').addEventListener('click', (e) => {
      const n = e.target.closest('.note');
      if (n && n.dataset.x) App.renderer.centerOn(+n.dataset.x, +n.dataset.y);
    });
    $('#proposals').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pid]');
      if (!b) return;
      App.game.dip.respond(+b.dataset.pid, b.dataset.ans === 'yes');
      b.closest('.proposal').remove();
    });
    $('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal' && modalKind !== 'end' && modalKind !== 'confirm') closeModal(); });
    buildSetup();
  }

  function showScreen(id) {
    for (const s of ['menu', 'setup']) $('#' + s).classList.toggle('hidden', s !== id);
    $('#hud').classList.toggle('hidden', id !== 'hud');
  }

  // ================================================================ setup
  const setup = { mode: 'conquest', map: 'random', slots: [] };
  function buildSetup() {
    const mc = $('#mode-cards');
    mc.innerHTML = Object.entries(MODES).map(([k, m]) => `<div class="card" data-mode="${k}"><b>${m.name}</b><small>${m.desc}</small></div>`).join('');
    mc.addEventListener('click', (e) => { const c = e.target.closest('[data-mode]'); if (c) { setup.mode = c.dataset.mode; renderSetup(); } });
    const maps = [['random', 'Random Map', 'Procedurally generated. Choose size and terrain below.', '2–8 players']]
      .concat(Object.entries(MapGen.PRESETS).map(([k, p]) => [k, p.name, p.desc, `${p.players} players · ${p.size}`]));
    const mp = $('#map-cards');
    mp.innerHTML = maps.map(([k, n, d, tag]) => `<div class="card" data-map="${k}"><b>${n}</b><span class="tag">${tag}</span><small>${d}</small></div>`).join('');
    mp.addEventListener('click', (e) => { const c = e.target.closest('[data-map]'); if (c) { setup.map = c.dataset.map; renderSetup(); } });
    const names = Util.rng(Date.now() & 0xffff).shuffle(FACTION_NAMES.slice());
    for (let i = 0; i < 8; i++) {
      setup.slots.push({ type: i === 0 ? 'human' : i < 4 ? 'normal' : 'closed', name: i === 0 ? 'Player' : names[i], color: PLAYER_COLORS[i] });
    }
    $('#slots').addEventListener('change', (e) => {
      const r = e.target.closest('.slot'); if (!r) return;
      const i = +r.dataset.i;
      if (e.target.tagName === 'SELECT') setup.slots[i].type = e.target.value;
      if (e.target.tagName === 'INPUT') setup.slots[i].name = e.target.value.slice(0, 24) || setup.slots[i].name;
      renderSetup();
    });
    $('#slots').addEventListener('click', (e) => {
      const sw = e.target.closest('.swatch'); if (!sw) return;
      const i = +sw.closest('.slot').dataset.i;
      const used = new Set(setup.slots.map((s) => s.color));
      let k = PLAYER_COLORS.indexOf(setup.slots[i].color);
      for (let n = 0; n < 8; n++) { k = (k + 1) % 8; if (!used.has(PLAYER_COLORS[k])) break; }
      const other = setup.slots.find((s) => s.color === PLAYER_COLORS[k]);
      if (other) other.color = setup.slots[i].color;
      setup.slots[i].color = PLAYER_COLORS[k];
      renderSetup();
    });
  }

  function maxPlayers() { return setup.map === 'random' ? 8 : MapGen.PRESETS[setup.map].players; }

  function renderSetup() {
    document.querySelectorAll('#mode-cards .card').forEach((c) => c.classList.toggle('sel', c.dataset.mode === setup.mode));
    document.querySelectorAll('#map-cards .card').forEach((c) => c.classList.toggle('sel', c.dataset.map === setup.map));
    $('#random-opts').classList.toggle('hidden', setup.map !== 'random');
    $('#lbl-goal').classList.toggle('hidden', setup.mode !== 'territory');
    const max = maxPlayers();
    let open = 0;
    $('#slots').innerHTML = setup.slots.map((s, i) => {
      const avail = i < max;
      if (!avail) s.type = i === 0 ? 'human' : 'closed';
      const closed = s.type === 'closed';
      if (!closed) open++;
      const sel = i === 0 ? '<select disabled><option>You</option></select>'
        : `<select ${avail ? '' : 'disabled'}>${['closed', 'easy', 'normal', 'hard', 'brutal'].map((t) => `<option value="${t}" ${s.type === t ? 'selected' : ''}>${t === 'closed' ? (avail ? 'Closed' : 'Unavailable') : 'AI ' + AI_DIFF[t].label}</option>`).join('')}</select>`;
      return `<div class="slot ${closed ? 'closed' : ''}" data-i="${i}"><span class="num">${i + 1}</span><input type="text" value="${esc(s.name)}" ${closed ? 'disabled' : ''}>${sel}<div class="swatch" style="background:${s.color}"></div></div>`;
    }).join('');
    $('#slot-count').textContent = `(${open}/${max})`;
  }

  function showSetup() { renderSetup(); showScreen('setup'); }

  function hashSeed(s) {
    if (!s) return (Math.random() * 1e9) >>> 0;
    if (/^\d+$/.test(s)) return (+s) >>> 0;
    let h = 2166136261;
    for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
  }

  function startFromSetup() {
    const players = setup.slots.filter((s) => s.type !== 'closed').map((s) => ({
      name: s.name, color: s.color, type: s.type === 'human' ? 'human' : 'ai', difficulty: s.type === 'human' ? undefined : s.type,
    }));
    if (players.length < 2) { flashHint('Add at least one AI opponent.'); Sound.play('error'); return; }
    const cfg = {
      mode: setup.mode,
      map: setup.map === 'random'
        ? { kind: 'random', size: $('#opt-size').value, style: $('#opt-style').value, villages: $('#opt-villages').value }
        : { kind: 'preset', id: setup.map },
      players, startRes: $('#opt-res').value, dipStart: $('#opt-dip').value, alliances: $('#opt-alliances').value === 'yes',
      peaceTime: +$('#opt-peace').value, territoryGoal: +$('#opt-goal').value, seed: hashSeed($('#opt-seed').value.trim()),
    };
    App.startGame(cfg);
  }

  function quickBattle() {
    const names = Util.rng(Date.now() & 0xffff).shuffle(FACTION_NAMES.slice());
    App.startGame({
      mode: 'conquest', map: { kind: 'random', size: 'medium', style: 'continents', villages: 'normal' },
      players: [{ name: 'Player', color: PLAYER_COLORS[0], type: 'human' },
        { name: names[0], color: PLAYER_COLORS[1], type: 'ai', difficulty: 'normal' },
        { name: names[1], color: PLAYER_COLORS[2], type: 'ai', difficulty: 'normal' },
        { name: names[2], color: PLAYER_COLORS[3], type: 'ai', difficulty: 'easy' }],
      startRes: 'normal', dipStart: 'neutral', alliances: true, peaceTime: 120, territoryGoal: 50, seed: (Math.random() * 1e9) >>> 0,
    });
  }

  // ================================================================ game start
  function onGameStart() {
    showScreen('hud');
    closeModal();
    notes = []; $('#notes').innerHTML = ''; $('#proposals').innerHTML = '';
    cardSig = ''; selSig = '';
    const g = App.game;
    note(`${MODES[g.mode].name}: ${MODES[g.mode].desc}`, 'info');
    if (g.cfg.peaceTime > 0 && g.cfg.dipStart !== 'war') note(`Peace period: no wars can be declared for ${Math.round(g.cfg.peaceTime / 60)} minutes. Expand quickly!`, 'warn');
    note('Tip: send units to grey villages to capture them. Select an Engineer to build.', 'info');
  }

  // ================================================================ HUD update
  function update(dt) {
    const g = App.game;
    if (!g) return;
    hudT -= dt; sbT -= dt;
    if (hintT > 0) { hintT -= dt; if (hintT <= 0) $('#hint').classList.add('hidden'); }
    for (const n of notes) { n.t -= dt; if (n.t <= 0 && !n.gone) { n.gone = true; n.el.style.opacity = 0; setTimeout(() => n.el.remove(), 600); } }
    notes = notes.filter((n) => n.t > -1);
    if (hudT > 0) return;
    hudT = 0.12;
    const me = g.humanId, p = g.players[me];
    if (p) {
      $('#r-credits').textContent = Util.fmt(p.credits);
      $('#r-cinc').textContent = '+' + p.incomeC.toFixed(1);
      $('#r-xenite').textContent = Util.fmt(p.xenite);
      $('#r-xinc').textContent = '+' + p.incomeX.toFixed(1);
      const pu = g.popUsed(me);
      $('#r-pop').textContent = pu + '/' + p.popCap;
      $('#r-pop').style.color = pu >= p.popCap ? 'var(--bad)' : '';
      $('#r-cities').textContent = p.cities;
      $('#r-terr').textContent = (p.terr * 100).toFixed(1) + '%';
      const ob = $('#orbital-btn');
      if (g.has(me, 'orbital') && p.alive) {
        ob.classList.remove('hidden');
        const cd = p.orbitalReady - g.time;
        ob.textContent = cd > 0 ? `Orbital ${Math.ceil(cd)}s` : 'Orbital (O)';
        ob.disabled = cd > 0;
      } else ob.classList.add('hidden');
    }
    $('#r-time').textContent = Util.fmtTime(g.time);
    document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', +b.dataset.speed === App.speed));
    $('#dip-badge').classList.toggle('hidden', !g.dip.proposals.some((pr) => pr.to === me));
    updateProposals();
    updateCard();
    updateSelection();
    if (sbT <= 0) { sbT = 0.5; updateScoreboard(); if (modalRefresh) modalRefresh(); }
  }

  function relClass(r) { return r; }

  function updateScoreboard() {
    const g = App.game, me = g.humanId;
    const terr = g.mode === 'territory';
    const goal = (g.cfg.territoryGoal || 50) / 100;
    let html = `<div class="sb-title"><span>${MODES[g.mode].name}</span><span>${terr ? 'Goal ' + Math.round(goal * 100) + '%' : 'Cities'}</span></div>`;
    const ps = g.players.slice().sort((a, b) => (b.alive - a.alive) || (b.cities - a.cities) || (b.terr - a.terr));
    let hold = null;
    for (const p of ps) {
      const r = me >= 0 ? g.dip.get(me, p.id) : 'neutral';
      html += `<div class="sb-row ${p.alive ? '' : 'dead'}"><span class="dot" style="background:${p.color}"></span><span>${esc(p.name)}${p.isHuman ? '' : ` <span class="muted">${AI_DIFF[p.difficulty].label[0]}</span>`}</span><span>${terr ? (p.terr * 100).toFixed(0) + '%' : p.cities}</span><span class="rel ${relClass(r)}">${REL_LABEL[r]}</span></div>`;
      if (terr && p.alive) html += `<div class="sb-bar"><i style="width:${Math.min(100, p.terr / goal * 100)}%;background:${p.color}"></i><span class="goal" style="left:100%"></span></div>`;
      if (p.holdTime > 0 && p.alive && (!hold || p.holdTime > hold.holdTime)) hold = p;
    }
    if (hold) {
      const co = g.coalition(hold.id).map((id) => g.players[id].name).join(' + ');
      html += `<div class="sb-hold">${esc(co)} holds the goal: ${60 - hold.holdTime}s</div>`;
    }
    if (g.dip.peaceLocked()) html += `<div class="sb-hold" style="color:var(--accent)">Peace period: ${Util.fmtTime(g.cfg.peaceTime - g.time)}</div>`;
    $('#scoreboard').innerHTML = html;
  }

  function updateProposals() {
    const g = App.game;
    const box = $('#proposals');
    for (const pr of g.dip.proposals) {
      if (pr.to !== g.humanId) continue;
      let el = box.querySelector(`[data-prop="${pr.id}"]`);
      if (!el) {
        el = document.createElement('div');
        el.className = 'proposal'; el.dataset.prop = pr.id;
        const from = g.players[pr.from];
        el.innerHTML = `<div><span class="who" style="color:${from.color}">${esc(from.name)}</span> proposes ${pr.kind === 'peace' ? 'a <b>Peace Treaty</b>' : 'an <b>Alliance</b>'}.<div class="timer-bar"></div></div>
          <button class="btn small good" data-pid="${pr.id}" data-ans="yes">Accept</button><button class="btn small danger" data-pid="${pr.id}" data-ans="no">Decline</button>`;
        box.appendChild(el);
      }
      el.querySelector('.timer-bar').style.width = Math.max(0, (pr.expires - g.time) / 30 * 100) + '%';
    }
    box.querySelectorAll('.proposal').forEach((el) => { if (!g.dip.proposals.some((p) => p.id === +el.dataset.prop)) el.remove(); });
  }

  // ================================================================ notifications
  function note(text, kind = 'info', pos = null, world = false) {
    const el = document.createElement('div');
    el.className = `note ${kind} ${world ? 'world' : ''}`;
    el.textContent = text;
    if (pos) { el.dataset.x = pos.x; el.dataset.y = pos.y; el.title = 'Click to jump there'; }
    $('#notes').appendChild(el);
    notes.push({ el, t: world ? 6 : 8 });
    while (notes.length > 7) { const n = notes.shift(); n.el.remove(); }
  }

  function flashHint(text, t = 2.5) {
    const h = $('#hint');
    h.textContent = text; h.classList.remove('hidden');
    hintT = t;
  }
  function setHint(text) {
    const h = $('#hint');
    if (!text) { if (hintT <= 0) h.classList.add('hidden'); return; }
    h.textContent = text; h.classList.remove('hidden'); hintT = 0.2;
  }

  function onEvent(e) {
    const g = App.game;
    if (e.t === 'note') {
      note(e.text, e.kind, e.pos, e.world);
      if (e.pos && (e.kind === 'bad' || e.kind === 'warn')) App.renderer.ping(e.pos.x, e.pos.y);
      App.lastAlert = e.pos || App.lastAlert;
    } else if (e.t === 'gameover') {
      setTimeout(() => openEnd(e), 600);
      Sound.play(e.humanWon ? 'victory' : 'defeat');
    } else if (e.t === 'humanDefeated') {
      if (!g.over) setTimeout(() => openDefeated(), 600);
      Sound.play('defeat');
    } else if (e.t === 'diplo') {
      if (modalKind === 'diplomacy' && modalRefresh) modalRefresh();
    }
  }

  // ================================================================ tooltip
  function costHtml(cost, pop, time) {
    let h = '<div class="cost">';
    if (cost) { h += `<span class="c">● ${cost.c}</span>`; if (cost.x) h += `<span class="x">◆ ${cost.x}</span>`; }
    if (pop) h += `<span class="p">⚑ ${pop}</span>`;
    if (time) h += `<span class="tm">⏱ ${time}s</span>`;
    return h + '</div>';
  }
  function showTip(slot, x, y) {
    if (!slot) return;
    const tip = $('#tooltip');
    tip.innerHTML = `<h4>${esc(slot.title)} <span class="muted">[${slot.key}]</span></h4>${slot.cost || slot.pop || slot.time ? costHtml(slot.cost, slot.pop, slot.time) : ''}<div class="desc">${slot.desc || ''}</div>${slot.locked ? `<div class="req">${esc(slot.locked)}</div>` : ''}`;
    tip.classList.remove('hidden');
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - r.width - 8, x + 12) + 'px';
    tip.style.top = Math.max(8, y - r.height - 12) + 'px';
  }
  function hideTip() { $('#tooltip').classList.add('hidden'); }

  // ================================================================ command card
  function unitStatsDesc(def) {
    const w = def.weapon;
    let s = esc(def.desc);
    if (w) s += `<br><span class="muted">${ARMOR_NAMES[def.armor]} armor · ${w.dmg} ${w.type} dmg · range ${w.range}${w.air ? (w.ground ? ' · hits air' : ' · air only') : ' · ground only'}</span>`;
    return s;
  }

  function buildCard() {
    const g = App.game, me = g.humanId, inp = App.input;
    const slots = new Array(15).fill(null);
    if (me < 0 || g.humanDefeated) return slots;
    const own = inp.selected().filter((e) => e.owner === me);
    if (!own.length) return slots;
    const p = g.players[me];
    const units = own.filter((e) => e.kind === 'unit');
    const put = (i, s) => { slots[i] = Object.assign({ key: CARD_KEYS[i] }, s); };
    if (units.length) {
      const armed = units.some((u) => u.def.weapon);
      const engs = units.filter((u) => u.def.builder);
      if (armed) {
        put(5, { glyph: '⚔', title: 'Attack Move', desc: 'Move and engage any enemies on the way. Click a target location.', active: inp.mode === 'amove', action: () => inp.setMode('amove') });
        put(7, { glyph: '⛨', title: 'Hold Position', desc: 'Stay in place and only fire at enemies in range.', action: () => { g.cmdHold(me, units.map((u) => u.id)); Sound.play('move'); } });
      }
      put(6, { glyph: '■', title: 'Stop', desc: 'Cancel current orders.', action: () => { g.cmdStop(me, units.map((u) => u.id)); } });
      if (engs.length) {
        const order = [['barracks', 0], ['factory', 1], ['hangar', 2], ['lab', 3], ['extractor', 4], ['depot', 10], ['turret', 11], ['plasmatower', 12], ['radar', 13]];
        for (const [type, i] of order) {
          const def = BUILDINGS[type];
          const locked = def.tech && !g.has(me, def.tech) ? `Requires ${TECHS[def.tech].name}` : null;
          put(i, {
            icon: Sprites.icon(type, p.color), title: def.name, desc: esc(def.desc) + (def.weapon ? `<br><span class="muted">${def.weapon.dmg} dmg · range ${def.weapon.range}</span>` : ''),
            cost: def.cost, time: def.buildTime, locked, poor: !g.canAfford(me, def.cost), active: inp.mode === 'place' && inp.placeType === type,
            action: () => { if (locked) { flashHint(locked); Sound.play('error'); return; } inp.startPlacement(type); },
          });
        }
        put(8, { glyph: '✚', title: 'Repair', desc: 'Repair a damaged friendly building or city, or help finish construction.', active: inp.mode === 'repair', action: () => inp.setMode('repair') });
      }
      return slots;
    }
    const b = own[0];
    const same = own.filter((e) => e.type === b.type && e.built);
    if (!b.built) {
      put(14, { glyph: '✖', title: 'Cancel Construction', desc: 'Cancel and refund 75% of the cost.', action: () => { g.cmdDemolish(me, b.id); } });
      return slots;
    }
    const train = (type) => {
      const best = same.filter((x) => !(x.isCity && x.upgrade)).sort((a, c) => a.queue.length - c.queue.length)[0];
      if (!best) { flashHint('Busy upgrading'); Sound.play('error'); return; }
      const r = g.cmdTrain(me, best.id, type);
      if (!r.ok) { flashHint(r.reason || 'Cannot train'); Sound.play('error'); } else Sound.play('build');
    };
    const prod = b.def.produces || [];
    prod.forEach((type, i) => {
      const def = UNITS[type];
      const locked = def.tech && !g.has(me, def.tech) ? `Requires ${TECHS[def.tech].name}` : null;
      const cnt = same.reduce((s, x) => s + x.queue.filter((q) => q.type === type).length, 0);
      put(i, {
        icon: Sprites.icon(type, p.color), title: def.name, desc: unitStatsDesc(def), cost: def.cost, pop: def.pop, time: def.buildTime,
        locked, poor: !g.canAfford(me, def.cost), count: cnt || '', action: () => { if (locked) { flashHint(locked); Sound.play('error'); return; } train(type); },
      });
    });
    if (b.isCity) {
      const nx = g.upgradeInfo(b);
      if (nx) {
        const locked = nx.tech && !g.has(me, nx.tech) ? `Requires ${TECHS[nx.tech].name}` : b.upgrade ? 'Upgrade in progress' : null;
        put(1, {
          glyph: '▲', title: `Grow City to Level ${b.level + 1}`, cost: nx.cost, time: nx.time,
          desc: `Income ${CITY.levels[b.level].income} → ${nx.income}/s · Pop +${nx.pop - CITY.levels[b.level].pop} · Territory radius ${nx.radius} · HP ${nx.hp}${b.level + 1 >= 2 ? ' · Defensive guns' : ''}. Production pauses while growing.`,
          locked, poor: !g.canAfford(me, nx.cost), action: () => { const r = g.cmdUpgrade(me, b.id); if (!r.ok) { flashHint(r.reason || 'Cannot upgrade'); Sound.play('error'); } else Sound.play('build'); },
        });
      }
    }
    if (b.type === 'lab') {
      put(0, { glyph: '⚗', title: 'Research', desc: 'Open the technology tree (F2).', action: () => openResearch() });
      if (b.research) put(9, { glyph: '✖', title: 'Cancel Research', desc: 'Cancel and refund.', action: () => g.cmdCancelResearch(me, b.id) });
    }
    if (!b.isCity) put(14, { glyph: '✖', title: 'Demolish', desc: 'Destroy this building. No refund.', action: () => confirm(`Demolish ${b.def.name}?`, () => { for (const x of same) g.cmdDemolish(me, x.id); }) });
    return slots;
  }

  function updateCard() {
    const g = App.game;
    cardSlots = buildCard();
    const sig = cardSlots.map((s) => s ? `${s.title}|${s.locked ? 1 : 0}|${s.poor ? 1 : 0}|${s.count}|${s.active ? 1 : 0}` : '-').join(',') + g.players[Math.max(0, g.humanId)].color;
    if (sig === cardSig) return;
    cardSig = sig;
    $('#card').innerHTML = cardSlots.map((s, i) => {
      if (!s) return `<button class="cbtn empty" data-i="${i}"></button>`;
      const cls = ['cbtn', s.locked ? 'locked' : '', s.poor && !s.locked ? 'poor' : '', s.active ? 'on' : ''].join(' ');
      const inner = s.icon ? `<img src="${s.icon}" alt="">` : `<span class="glyph">${s.glyph}</span>`;
      return `<button class="${cls}" data-i="${i}"><span class="key">${s.key}</span>${inner}${s.count ? `<span class="cnt">${s.count}</span>` : ''}</button>`;
    }).join('');
  }

  function runSlot(i) {
    const s = cardSlots[i];
    if (s && s.action) s.action();
  }

  function cardKey(key) {
    const i = CARD_KEYS.indexOf(key.toUpperCase());
    if (i < 0) return false;
    cardSlots = buildCard();
    if (!cardSlots[i]) return false;
    runSlot(i);
    cardSig = '';
    return true;
  }

  // ================================================================ selection panel
  function orderText(u) {
    const o = u.order.type;
    if (u.target && u.def.weapon) return 'Engaging';
    return { idle: 'Idle', move: 'Moving', amove: 'Attack-moving', attack: 'Attacking', hold: 'Holding position', build: 'Constructing', repair: 'Repairing' }[o] || o;
  }

  function updateSelection() {
    const g = App.game, sel = App.input.selected();
    const el = $('#selection');
    const sig = sel.map((e) => e.id + ':' + Math.round(e.hp) + ':' + (e.queue ? e.queue.length + ':' + (e.queue[0] ? Math.round(e.queue[0].t) : '') : '') + (e.research ? Math.round(e.research.t) : '') + (e.upgrade ? Math.round(e.upgrade.t) : '') + (e.capture ? Math.round(e.capture.progress * 4) : '') + (e.order ? e.order.type + (e.target ? 1 : 0) : '') + (e.level || '') + e.owner + (e.built ? 1 : Math.round(e.progress * 100))).join(',');
    if (sig === selSig) return;
    selSig = sig;
    if (!sel.length) {
      const p = g.players[g.humanId];
      el.innerHTML = p ? `<div class="sel-sub">Nothing selected.<br>Left-click or drag to select · Right-click to command · Arrows / edges to scroll · Wheel to zoom · [ ] to rotate<br>Press <b>F2</b> for Research, <b>F3</b> for Diplomacy.</div>` : '<div class="sel-sub">Spectating.</div>';
      return;
    }
    if (sel.length > 1) {
      el.innerHTML = `<div class="sel-sub" style="margin-bottom:6px">${sel.length} selected</div><div class="multi">` + sel.slice(0, 48).map((e) => {
        const col = e.owner >= 0 ? g.players[e.owner].color : NEUTRAL_COLOR;
        const k = e.hp / e.maxHp;
        return `<div class="mu" data-id="${e.id}" title="${esc(e.def.name)}"><img src="${Sprites.icon(e.type, col, 36)}"><i style="width:${k * 34}px;background:${k > 0.6 ? 'var(--good)' : k > 0.3 ? 'var(--warn)' : 'var(--bad)'}"></i></div>`;
      }).join('') + '</div>';
      return;
    }
    const e = sel[0];
    const col = e.owner >= 0 ? g.players[e.owner].color : NEUTRAL_COLOR;
    const ownerName = e.owner >= 0 ? g.players[e.owner].name : 'Neutral';
    const k = Math.max(0, e.hp / e.maxHp);
    const title = e.isCity ? `${esc(e.name)}${e.capital ? ' ★' : ''}` : esc(e.def.name);
    let sub = e.owner === g.humanId ? '' : `<span style="color:${col}">${esc(ownerName)}</span> · `;
    if (e.isCity) sub += e.owner < 0 ? 'Neutral village — move ground units here to capture' : `Level ${e.level} ${e.capital ? 'Capital' : 'City'}`;
    else if (e.kind === 'unit') sub += orderText(e);
    else sub += e.built ? e.def.desc : `Under construction ${Math.round(e.progress * 100)}%`;
    let html = `<div class="sel-head"><img src="${Sprites.icon(e.type, col, 56)}"><div><div class="sel-name">${title}</div><div class="sel-sub">${sub}</div>
      <div class="hpbar"><i style="width:${k * 100}%;background:${k > 0.6 ? 'var(--good)' : k > 0.25 ? 'var(--warn)' : 'var(--bad)'}"></i></div><div class="sel-sub">${Math.ceil(e.hp)} / ${Math.ceil(e.maxHp)} HP</div></div></div>`;
    html += '<div class="stats">';
    if (e.kind === 'unit') {
      const w = e.def.weapon;
      html += `<span>Armor <b>${ARMOR_NAMES[e.def.armor]}</b></span>`;
      if (w) html += `<span>Damage <b>${w.dmg}</b> ${w.type}</span><span>Range <b>${w.range}</b></span><span>Targets <b>${w.ground && w.air ? 'Ground+Air' : w.air ? 'Air' : 'Ground'}</b></span>`;
      html += `<span>Speed <b>${e.def.speed}</b></span><span>Sight <b>${e.def.sight}</b></span>`;
      if (e.def.capture) html += `<span>Capture <b>${e.def.capture}</b></span>`;
      if (e.kills) html += `<span>Kills <b>${e.kills}</b></span>`;
    } else if (e.isCity) {
      if (e.owner >= 0) {
        const lv = CITY.levels[e.level];
        html += `<span>Income <b>${(lv.income + (e.capital ? CITY.capitalIncome : 0)).toFixed(1)}/s</b></span><span>Pop <b>+${lv.pop + (e.capital ? CITY.capitalPop : 0)}</b></span><span>Radius <b>${lv.radius}</b></span>`;
        if (e.hp <= e.maxHp * 0.25) html += `<span style="color:var(--bad)"><b>Capturable!</b></span>`;
      }
      if (e.capture.progress > 0) {
        const cp = g.players[e.capture.owner];
        html += `<span>Capture <b style="color:${cp ? cp.color : '#fff'}">${Math.round(e.capture.progress / (e.owner < 0 ? 8 : 12) * 100)}%</b></span>`;
      }
      if (e.upgrade) html += `<span>Growing <b>${Math.round((1 - e.upgrade.t / e.upgrade.total) * 100)}%</b></span>`;
    } else if (e.def.weapon) {
      html += `<span>Damage <b>${e.def.weapon.dmg}</b></span><span>Range <b>${(g.weaponRange(e, e.def.weapon) / TILE).toFixed(1)}</b></span>`;
    } else if (e.def.onDeposit) {
      const active = g.terrOwner[e.ty * g.W + e.tx] === e.owner;
      html += `<span>Output <b style="color:${active ? 'var(--xenite)' : 'var(--bad)'}">${active ? '+' + e.def.xen + ' xenite/s' : 'Inactive — outside your territory'}</b></span>`;
    } else if (e.def.popCap) html += `<span>Population <b>+${e.def.popCap}</b></span>`;
    html += '</div>';
    if (e.owner === g.humanId && e.queue && e.queue.length) {
      html += '<div class="queue">' + e.queue.map((q, i) => `<div class="qitem" data-q="${i}" title="Click to cancel"><img src="${Sprites.icon(q.type, col, 38)}">${i === 0 ? `<div class="prog" style="width:${(1 - q.t / q.total) * 100}%"></div>` : ''}</div>`).join('') + '</div>';
    }
    if (e.research) html += `<div class="queue"><span class="sel-sub">Researching <b style="color:var(--xenite)">${TECHS[e.research.key].name}</b> — ${Math.ceil(e.research.t)}s</span></div>`;
    el.innerHTML = html;
  }

  function onSelectionClick(ev) {
    const g = App.game, inp = App.input;
    const q = ev.target.closest('.qitem');
    if (q) { const e = inp.selected()[0]; if (e) g.cmdCancel(g.humanId, e.id, +q.dataset.q); selSig = ''; return; }
    const mu = ev.target.closest('.mu');
    if (mu) {
      const id = +mu.dataset.id;
      if (ev.shiftKey) inp.setSelection(inp.selected().filter((e) => e.id !== id));
      else { const e = g.ent(id); if (e) { inp.setSelection([e]); App.renderer.centerOn(e.x, e.y); } }
    }
  }

  // ================================================================ modals
  function openModal(kind, html, refresh, pause) {
    modalKind = kind;
    $('#modal-box').innerHTML = html;
    $('#modal').classList.remove('hidden');
    modalRefresh = refresh || null;
    if (pause && !modalPaused) { modalPaused = true; App.pushPause(); }
    hideTip();
  }
  function closeModal() {
    if (modalPaused) { modalPaused = false; App.popPause(); }
    modalKind = null; modalRefresh = null;
    $('#modal').classList.add('hidden');
    $('#modal-box').innerHTML = '';
  }
  function isModalOpen() { return !!modalKind; }
  function getModalKind() { return modalKind; }

  function confirm(text, onYes, yesLabel = 'Confirm', danger = true) {
    const prev = { kind: modalKind };
    openModal('confirm', `<h2>Confirm</h2><p style="max-width:420px">${text}</p><div class="row-btns"><button class="btn" id="c-no">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="c-yes">${yesLabel}</button></div>`, null, true);
    $('#c-no').onclick = () => closeModal();
    $('#c-yes').onclick = () => { closeModal(); onYes(); };
    void prev;
  }

  function openPause() {
    openModal('pause', `<h2>Paused</h2><div class="mbuttons">
      <button class="btn big primary" id="p-resume">Resume</button>
      <button class="btn big" id="p-settings">Settings</button>
      <button class="btn big" id="p-help">How to Play</button>
      <button class="btn big danger" id="p-surrender">Surrender</button>
      <button class="btn big" id="p-quit">Quit to Main Menu</button></div>`, null, true);
    $('#p-resume').onclick = closeModal;
    $('#p-settings').onclick = () => { closeModal(); openSettings(true); };
    $('#p-help').onclick = () => { closeModal(); openHelp(true); };
    const g = App.game;
    $('#p-surrender').disabled = !g || g.humanDefeated || g.over;
    $('#p-surrender').onclick = () => confirm('Surrender? Your cities will become neutral villages.', () => App.game.surrender(App.game.humanId), 'Surrender');
    $('#p-quit').onclick = () => confirm('Quit to the main menu? This game will be lost.', () => App.toMenu(), 'Quit');
  }

  function openSettings(inGame) {
    const row = (id, label, val, min, max, step) => `<div class="settings-row"><span>${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><span id="${id}-v">${val}</span></div>`;
    openModal('settings', `<h2>Settings</h2>
      ${row('s-master', 'Master volume', settings.master, 0, 1, 0.05)}
      ${row('s-sfx', 'Battle sounds', settings.sfx, 0, 1, 0.05)}
      ${row('s-ui', 'Interface sounds', settings.ui, 0, 1, 0.05)}
      ${row('s-scroll', 'Scroll speed', settings.scrollSpeed, 0.4, 2.5, 0.1)}
      <div class="settings-row"><span>Edge scrolling</span><input type="checkbox" id="s-edge" ${settings.edgeScroll ? 'checked' : ''}><span></span></div>
      <div class="settings-row"><span>Shadows</span><input type="checkbox" id="s-shadows" ${settings.shadows !== false ? 'checked' : ''}><span></span></div>
      <div class="settings-row"><span>Always show health bars</span><input type="checkbox" id="s-bars" ${settings.alwaysBars ? 'checked' : ''}><span></span></div>
      <div class="row-btns"><button class="btn primary" id="s-done">Done</button></div>`, null, inGame);
    const bind = (id, key) => { const el = $('#' + id); el.oninput = () => { settings[key] = +el.value; $('#' + id + '-v').textContent = el.value; saveSettings(); }; };
    bind('s-master', 'master'); bind('s-sfx', 'sfx'); bind('s-ui', 'ui'); bind('s-scroll', 'scrollSpeed');
    $('#s-edge').onchange = (e) => { settings.edgeScroll = e.target.checked; saveSettings(); };
    $('#s-bars').onchange = (e) => { settings.alwaysBars = e.target.checked; saveSettings(); };
    $('#s-shadows').onchange = (e) => { settings.shadows = e.target.checked; saveSettings(); };
    $('#s-done').onclick = closeModal;
  }

  function openHelp(inGame) {
    openModal('help', `<h2>How to Play <button class="btn small" id="h-close">Close</button></h2><div class="help">
      <p><b>GSCD — Glory, Supremacy, Conquest, Domination</b> is a 3D real-time strategy game for up to 8 nations. Grow your empire by capturing villages, upgrading cities, researching technology and outmaneuvering rivals with diplomacy and force.</p>
      <div class="help-cols"><div>
      <h3>Economy</h3>
      <p><b style="color:var(--credits)">Credits</b> come from your cities (more at higher levels) and from every peace treaty or alliance (trade). <b style="color:var(--xenite)">Xenite</b> is mined by Extractors built on purple crystal deposits <i>inside your territory</i>, plus a trickle from cities.</p>
      <h3>Cities & Territory</h3>
      <p>Each city claims territory around it. You can only build inside your territory. Select a city to train Engineers or <b>grow</b> it: larger cities earn more, support more population, claim more land and get defensive guns.</p>
      <h3>Capturing</h3>
      <p>Move ground units next to a grey <b>village</b> to capture it — Engineers capture fastest. Enemy cities must first be bombarded below 25% HP, then infantry walk in to capture. Enemy units nearby stop the capture.</p>
      <h3>Diplomacy (F3)</h3>
      <p>Nations start <b>Neutral</b>: units don't fight. Declare war to attack. Propose <b>Peace</b> (no fighting, +trade income) or an <b>Alliance</b> (shared vision, shared victory). Breaking a treaty angers every nation. AI nations remember how you treat them — tribute improves their opinion.</p>
      </div><div>
      <h3>Controls</h3>
      <table>
        <tr><td><kbd>Left click / drag</kbd></td><td>Select units / box select</td></tr>
        <tr><td><kbd>Right click</kbd></td><td>Move, attack, capture, set rally point</td></tr>
        <tr><td><kbd>Double click</kbd></td><td>Select all of that type on screen</td></tr>
        <tr><td><kbd>Shift</kbd></td><td>Add to selection / keep placing</td></tr>
        <tr><td><kbd>Q W E R T / A S D F G / Z X C V B</kbd></td><td>Command card buttons</td></tr>
        <tr><td><kbd>A</kbd> then click</td><td>Attack-move</td></tr>
        <tr><td><kbd>Ctrl+1–9</kbd> / <kbd>1–9</kbd></td><td>Set / recall control group</td></tr>
        <tr><td><kbd>Arrows</kbd>, edges, middle-drag</td><td>Scroll the map</td></tr>
        <tr><td><kbd>Wheel</kbd></td><td>Zoom</td></tr>
        <tr><td><kbd>[</kbd> <kbd>]</kbd> / <kbd>PgUp</kbd> <kbd>PgDn</kbd> / Shift+middle-drag</td><td>Rotate camera (<kbd>Backspace</kbd> resets)</td></tr>
        <tr><td><kbd>Space</kbd></td><td>Jump to last alert</td></tr>
        <tr><td><kbd>H</kbd></td><td>Jump to your capital</td></tr>
        <tr><td><kbd>Tab</kbd></td><td>Select all army units</td></tr>
        <tr><td><kbd>F2</kbd> / <kbd>F3</kbd></td><td>Research / Diplomacy</td></tr>
        <tr><td><kbd>P</kbd> / <kbd>F10</kbd> / <kbd>Esc</kbd></td><td>Pause / Menu</td></tr>
      </table>
      <h3>Game Modes</h3>
      <p><b>Conquest</b>: capture every rival city. <b>Territory</b>: your coalition must hold the target share of land for 60 seconds. <b>Fog of War</b>: conquest where you only see what your forces see — build a Radar Array.</p>
      </div></div></div>`, null, inGame);
    $('#h-close').onclick = closeModal;
  }

  // ---------------------------------------------------------------- research
  function openResearch() {
    const g = App.game;
    if (!g || g.humanId < 0) return;
    const render = () => {
      const me = g.humanId, p = g.players[me];
      const labs = g.buildings.filter((b) => !b.dead && b.owner === me && b.type === 'lab' && b.built);
      const idle = labs.filter((l) => !l.research).length;
      let html = `<h2>Research <span class="muted" style="font-size:15px;font-family:Rajdhani">Labs: ${labs.length} (${idle} idle) · <span style="color:var(--credits)">● ${Util.fmt(p.credits)}</span> <span style="color:var(--xenite)">◆ ${Util.fmt(p.xenite)}</span></span><button class="btn small" id="r-close">Close</button></h2>`;
      if (!labs.length) html += '<p style="color:var(--warn)">Build a Research Lab with an Engineer to research technologies.</p>';
      html += '<div class="tech-tree">';
      for (let tier = 1; tier <= 4; tier++) {
        html += `<div class="tier"><h4>Tier ${tier}</h4>`;
        for (const [k, t] of Object.entries(TECHS)) {
          if (t.tier !== tier) continue;
          const done = p.techs.has(k), busy = p.researching.has(k);
          const reqOk = t.req.every((r) => p.techs.has(r));
          const lab = labs.find((l) => l.research && l.research.key === k);
          const cls = done ? 'done' : busy ? 'busy' : !reqOk ? 'locked' : '';
          html += `<div class="tech ${cls}" data-tech="${k}"><b>${t.name}${done ? ' ✓' : ''}</b><small>${t.desc}</small>`;
          if (!done) html += `<div class="tc"><span class="c">● ${t.cost.c}</span>${t.cost.x ? `<span class="x">◆ ${t.cost.x}</span>` : ''}<span class="tm">⏱ ${t.time}s</span></div>`;
          if (!reqOk && !done) html += `<div class="req">Requires ${t.req.filter((r) => !p.techs.has(r)).map((r) => TECHS[r].name).join(', ')}</div>`;
          if (lab) html += `<div class="tprog" style="width:${(1 - lab.research.t / lab.research.total) * 100}%"></div>`;
          html += '</div>';
        }
        html += '</div>';
      }
      html += '</div>';
      $('#modal-box').innerHTML = html;
      $('#r-close').onclick = closeModal;
    };
    openModal('research', '', render, false);
    render();
    $('#modal-box').onclick = (e) => {
      const t = e.target.closest('[data-tech]');
      if (!t) return;
      const me = g.humanId;
      const lab = g.buildings.find((b) => !b.dead && b.owner === me && b.type === 'lab' && b.built && !b.research);
      if (!lab) { flashHint(g.buildings.some((b) => !b.dead && b.owner === me && b.type === 'lab') ? 'All labs are busy' : 'Build a Research Lab first'); Sound.play('error'); return; }
      const r = g.cmdResearch(me, lab.id, t.dataset.tech);
      if (!r.ok) { flashHint(r.reason); Sound.play('error'); } else Sound.play('build');
      render();
    };
  }

  // ---------------------------------------------------------------- diplomacy
  function opinionLabel(v) { return v < -40 ? 'Hostile' : v < -10 ? 'Unfriendly' : v < 25 ? 'Neutral' : v < 60 ? 'Friendly' : 'Loyal'; }

  function openDiplomacy() {
    const g = App.game;
    if (!g) return;
    const render = () => {
      const me = g.humanId, dip = g.dip;
      const myP = me >= 0 ? g.players[me].power + 1 : 1;
      let html = `<h2>Diplomacy <button class="btn small" id="d-close">Close</button></h2>`;
      if (dip.peaceLocked()) html += `<p style="color:var(--accent)">Peace period: war cannot be declared for another ${Util.fmtTime(g.cfg.peaceTime - g.time)}.</p>`;
      html += `<table class="dip-table"><tr><th>Nation</th><th>Relation</th><th>Their opinion of you</th><th>Strength</th><th>Cities</th><th>Actions</th></tr>`;
      for (const p of g.players) {
        if (p.id === me) continue;
        const r = me >= 0 ? dip.get(me, p.id) : 'neutral';
        const op = me >= 0 ? dip.op(p.id, me) : 0;
        const ratio = p.power / myP;
        const strength = ratio > 2 ? 'Overwhelming' : ratio > 1.3 ? 'Stronger' : ratio > 0.77 ? 'Equal' : ratio > 0.45 ? 'Weaker' : 'Feeble';
        let acts = '';
        if (me >= 0 && p.alive && g.players[me].alive) {
          const cd = dip.proposalCooldown(me, p.id);
          const dis = cd > 0 ? `disabled title="Wait ${Math.ceil(cd)}s"` : '';
          if (dip.canPropose(me, p.id, 'peace')) acts += `<button class="btn small" data-d="peace" data-p="${p.id}" ${dis}>Propose Peace</button>`;
          if (dip.canPropose(me, p.id, 'alliance')) acts += `<button class="btn small good" data-d="alliance" data-p="${p.id}" ${dis}>Propose Alliance</button>`;
          if (r === 'alliance') acts += `<button class="btn small" data-d="break" data-p="${p.id}">End Alliance</button>`;
          if (r !== 'war') acts += `<button class="btn small danger" data-d="war" data-p="${p.id}" ${dip.canDeclareWar(me, p.id) ? '' : 'disabled'}>Declare War</button>`;
          acts += `<button class="btn small" data-d="tc" data-p="${p.id}" title="Send 100 credits">+100 ●</button><button class="btn small" data-d="tx" data-p="${p.id}" title="Send 50 xenite">+50 ◆</button>`;
        }
        const opw = Math.abs(op) / 2, opl = op >= 0 ? 50 : 50 - opw;
        html += `<tr class="${p.alive ? '' : 'dead'}"><td><span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${p.color}"></span> <b>${esc(p.name)}</b> <span class="muted">${p.isHuman ? '' : AI_DIFF[p.difficulty].label}</span></td>
          <td><span class="rel ${r}" style="padding:1px 6px;border-radius:3px">${p.alive ? REL_LABEL[r] : 'Eliminated'}</span></td>
          <td><span class="opbar"><i style="left:${opl}%;width:${opw}%;background:${op >= 0 ? 'var(--good)' : 'var(--bad)'}"></i></span> <span class="muted">${opinionLabel(op)}</span></td>
          <td>${p.alive ? strength : '—'}</td><td>${p.cities}</td><td>${acts}</td></tr>`;
      }
      html += '</table>';
      // relations matrix
      html += '<h3 style="margin:16px 0 0;color:var(--accent);font-size:14px;letter-spacing:2px">WORLD RELATIONS</h3><table class="matrix"><tr><th></th>';
      for (const p of g.players) html += `<th><span style="color:${p.color}">■</span></th>`;
      html += '</tr>';
      for (const a of g.players) {
        html += `<tr><th style="text-align:left;padding-right:6px;white-space:nowrap"><span style="color:${a.color}">■</span> ${esc(a.name)}</th>`;
        for (const b of g.players) {
          if (a.id === b.id) { html += '<td>—</td>'; continue; }
          const r = dip.get(a.id, b.id);
          html += `<td class="m-${r}" title="${esc(a.name)} – ${esc(b.name)}: ${REL_LABEL[r]}">${!a.alive || !b.alive ? '·' : r === 'war' ? '⚔' : r === 'alliance' ? '★' : r === 'peace' ? '☮' : ''}</td>`;
        }
        html += '</tr>';
      }
      html += '</table><div class="legend"><span class="l-war">War</span><span class="l-neutral">Neutral</span><span class="l-peace">Peace (+0.6 credits/s each)</span><span class="l-alliance">Alliance (shared vision & victory)</span></div>';
      $('#modal-box').innerHTML = html;
      $('#d-close').onclick = closeModal;
    };
    openModal('diplomacy', '', render, false);
    render();
    $('#modal-box').onclick = (e) => {
      const b = e.target.closest('[data-d]');
      if (!b || b.disabled) return;
      const me = g.humanId, other = +b.dataset.p, d = b.dataset.d, dip = g.dip, name = g.players[other].name;
      if (d === 'peace' || d === 'alliance') {
        const r = dip.propose(me, other, d);
        if (r === 'accepted') note(`${name} accepted your ${d === 'peace' ? 'peace treaty' : 'alliance'}!`, 'good');
        else if (r === 'pending') note(`Proposal sent to ${name}.`, 'info');
        else if (r === 'cooldown') flashHint('Wait before proposing again.');
      } else if (d === 'war') {
        const rel = dip.get(me, other);
        confirm(rel === 'neutral' ? `Declare war on <b>${esc(name)}</b>?` : `Break your ${rel === 'alliance' ? 'alliance' : 'peace treaty'} with <b>${esc(name)}</b> and declare war? Every nation will trust you less.`, () => { dip.declareWar(me, other); render(); }, 'Declare War');
        return;
      } else if (d === 'break') dip.breakAlliance(me, other);
      else if (d === 'tc') { if (!dip.tribute(me, other, 100, 0)) { flashHint('Not enough credits'); Sound.play('error'); } }
      else if (d === 'tx') { if (!dip.tribute(me, other, 0, 50)) { flashHint('Not enough xenite'); Sound.play('error'); } }
      render();
    };
  }

  // ---------------------------------------------------------------- end screens
  function statsTable() {
    const g = App.game;
    let h = '<table class="dip-table"><tr><th>Nation</th><th>Status</th><th>Peak cities</th><th>Captured</th><th>Kills</th><th>Losses</th><th>Peak land</th><th>Credits earned</th></tr>';
    const ps = g.players.slice().sort((a, b) => (b.alive - a.alive) || (b.eliminatedAt - a.eliminatedAt) || (b.cities - a.cities));
    for (const p of ps) {
      const st = g.winners && g.winners.includes(p.id) ? '<span style="color:var(--good)">Victorious</span>' : p.alive ? 'Survived' : `Eliminated ${Util.fmtTime(p.eliminatedAt)}`;
      h += `<tr><td><span style="color:${p.color}">■</span> ${esc(p.name)}</td><td>${st}</td><td>${p.stats.peakCities}</td><td>${p.stats.captured}</td><td>${p.stats.kills}</td><td>${p.stats.losses}</td><td>${(p.stats.peakTerr * 100).toFixed(1)}%</td><td>${Util.fmt(p.stats.earnedC)}</td></tr>`;
    }
    return h + '</table>';
  }

  function openEnd(e) {
    const g = App.game;
    const win = e.humanWon;
    const names = e.winners.map((id) => g.players[id].name).join(', ');
    const reason = { conquest: 'by conquest', alliance: 'as an alliance', territory: 'by territorial control' }[e.reason] || '';
    openModal('end', `<div class="end-title ${win ? 'win' : 'lose'}">${win ? 'VICTORY' : 'DEFEAT'}</div>
      <div class="end-sub">${esc(names)} won ${reason} after ${Util.fmtTime(g.time)}.</div>${statsTable()}
      <div class="row-btns"><button class="btn" id="e-watch">Keep Watching</button><button class="btn primary" id="e-menu">Main Menu</button></div>`, null, true);
    $('#e-watch').onclick = closeModal;
    $('#e-menu').onclick = () => App.toMenu();
  }

  function openDefeated() {
    if (modalKind === 'end') return;
    openModal('end', `<div class="end-title lose">DEFEATED</div><div class="end-sub">Your nation has fallen. You can keep watching the war unfold with full vision.</div>${statsTable()}
      <div class="row-btns"><button class="btn" id="e-watch">Spectate</button><button class="btn primary" id="e-menu">Main Menu</button></div>`, null, true);
    $('#e-watch').onclick = closeModal;
    $('#e-menu').onclick = () => App.toMenu();
  }

  return {
    init, showScreen, onGameStart, update, onEvent, cardKey, flashHint, setHint, note, settings,
    openResearch, openDiplomacy, openPause, openHelp, closeModal, isModalOpen, getModalKind, confirm,
    resetCard: () => { cardSig = ''; selSig = ''; },
  };
})();
