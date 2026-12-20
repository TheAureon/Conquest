'use strict';
// DOM user interface: menus, game setup, HUD, command card, guide, panels and modals.

const UI = (() => {
  let App = null;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const settings = { master: 0.7, sfx: 0.8, ui: 0.8, edgeScroll: true, scrollSpeed: 1, alwaysBars: false, shadows: true, showGuide: true, sbCollapsed: false, leftCommand: true, shake: true };
  let modalKind = null, modalRefresh = null, modalPaused = false;
  let cardSlots = [], cardSig = '', selSig = null, hudT = 0, sbT = 0, notes = [], tipSlot = -1;
  let hintT = 0, guideDone = new Set(), guideSig = '';

  // ================================================================ icons
  const PATHS = {
    credits: '<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.2c-.6-.8-1.5-1.2-2.6-1.2-1.6 0-2.6.8-2.6 2s1 1.6 2.6 2 2.8.9 2.8 2.1-1.2 2-2.8 2c-1.2 0-2.2-.5-2.8-1.3M12 6.5v1.5M12 16v1.5"/>',
    xenite: '<path d="M12 2.5l6.5 7.5L12 21.5 5.5 10z"/><path d="M5.5 10h13M12 2.5l-2.5 7.5L12 21.5l2.5-11.5z"/>',
    pop: '<circle cx="12" cy="7.5" r="3.5"/><path d="M4.5 20.5c.8-4.2 3.8-6.5 7.5-6.5s6.7 2.3 7.5 6.5"/>',
    city: '<path d="M3 21h18M5 21V11l4-2.5V21M9 21V4h6v17M15 21v-9h4v9M11.5 7.5h1M11.5 11h1M11.5 14.5h1"/>',
    land: '<path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    play: '<path d="M8 5.5l11 6.5-11 6.5z"/>',
    research: '<path d="M9 3h6M10 3v6.2L4.6 18.4A1.8 1.8 0 006.2 21h11.6a1.8 1.8 0 001.6-2.6L14 9.2V3"/><path d="M7.2 15h9.6"/>',
    diplomacy: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.8 2.6 2.8 14.4 0 17M12 3.5c-2.8 2.6-2.8 14.4 0 17"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 114.2 1.9c-.9.7-1.8 1.2-1.8 2.7M12 17h.01"/>',
    orbital: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    attack: '<path d="M14 4h6v6L9 21l-6-6z"/><path d="M6.5 13.5l4 4"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    hold: '<path d="M12 3l7.5 3v6c0 4.6-3.1 7.7-7.5 9.3-4.4-1.6-7.5-4.7-7.5-9.3V6z"/>',
    repair: '<path d="M15 4.2a4.5 4.5 0 00-5.3 5.9L3.8 16a1.9 1.9 0 002.7 2.7l5.9-5.9a4.5 4.5 0 005.9-5.3l-2.6 2.6-2.4-.3-.3-2.4z"/>',
    upgrade: '<path d="M12 20V6M6 12l6-6 6 6M5 3.5h14"/>',
    cancel: '<path d="M6 6l12 12M18 6L6 18"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    warn: '<path d="M12 3.5l9.5 17h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v6M12 7.5h.01"/>',
    war: '<path d="M5 5l14 14M19 5L5 19M5 5h3.5M5 5v3.5M19 5h-3.5M19 5v3.5"/>',
    peace: '<path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0112 7.8a4.3 4.3 0 017.5 2.7c0 5.4-7.5 10-7.5 10z"/>',
    alliance: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
    neutral: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>',
    flag: '<path d="M5 21V3.5M5 4h12.5l-2.5 4 2.5 4H5"/>',
    sword: '<path d="M14.5 3.5H20.5V9.5L9 21 3 15z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
    speed: '<path d="M4 18a9 9 0 1116 0"/><path d="M12 14l4-5"/>',
    range: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    shield: '<path d="M12 3l7.5 3v6c0 4.6-3.1 7.7-7.5 9.3-4.4-1.6-7.5-4.7-7.5-9.3V6z"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    close: '<path d="M7 7l10 10M17 7L7 17"/>',
    chevron: '<path d="M7 10l5 5 5-5"/>',
    build: '<path d="M3 21h18M6 21V10h12v11M9 21v-5h6v5M4 10l8-6 8 6"/>',
    bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
    crate: '<path d="M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/><path d="M3.5 7.3L12 12l8.5-4.7M12 12v9.5M7.7 4.9l8.6 4.8"/>',
    anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M5 14a7 7 0 0 0 14 0"/>',
    hexa: '<path d="M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/><path d="M12 7l4.3 2.5v5L12 17l-4.3-2.5v-5z"/>',
    flame: '<path d="M12 2.5c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4.2 2-7 1.6 1 2.2 2.6 2.2 4.2 1.1-2.2.8-5.2.8-8.2z"/>',
    skull: '<path d="M12 3a8 8 0 0 0-8 8c0 3 1.5 4.6 3 5.5V20h10v-3.5c1.5-.9 3-2.5 3-5.5a8 8 0 0 0-8-8z"/><circle cx="9" cy="11" r="1.7"/><circle cx="15" cy="11" r="1.7"/><path d="M10 20v-2.5M14 20v-2.5"/>',
    wing: '<path d="M2.5 14c4.5 0 8.5-2.5 11.5-7 1.2 3 .3 6-1.8 8.3 3.3.2 6.3-1 9.3-3.8-2 5.3-7 8.5-12.3 8.5-3.2 0-5.5-2.2-6.7-6z"/>',
    diamond: '<path d="M6 4h12l3.5 5L12 20.5 2.5 9z"/><path d="M2.5 9h19M9 4l3 16.5L15 4"/>',
    crown: '<path d="M3 19h18M4 16l-1.5-9.5 5.5 4.5L12 4l4 7 5.5-4.5L20 16z"/>',
    comet: '<circle cx="16" cy="8" r="3.2"/><path d="M13.6 10.4L3.5 20.5M11.2 8.5L5 14.7M15.5 12.8l-6.2 6.2"/>',
    atom: '<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="9.5" ry="3.6"/><ellipse cx="12" cy="12" rx="9.5" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="3.6" transform="rotate(-60 12 12)"/>',
  };
  const ic = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || ''}</svg>`;
  function isTouch() { return document.body.classList.contains('touch'); }
  function injectIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach((el) => { if (!el.dataset.done) { el.innerHTML = ic(el.dataset.icon) + el.innerHTML; el.dataset.done = 1; } });
  }

  const SHORT = {
    engineer: 'Engineer', rifleman: 'Rifleman', rocket: 'Rockets', exo: 'Exo Trooper', buggy: 'Buggy', tank: 'Tank', artillery: 'Artillery',
    hovertank: 'Hover Tank', titan: 'Titan', drone: 'Drone', gunship: 'Gunship', barracks: 'Barracks', factory: 'Factory', hangar: 'Hangar',
    lab: 'Lab', admin: 'Admin Center', extractor: 'Extractor', depot: 'Depot', turret: 'Turret', plasmatower: 'Spire', radar: 'Radar',
    scout: 'Scout', gunner: 'Gunner', sniper: 'Sniper', medic: 'Medic', lighttank: 'Light Tank', transporter: 'Transporter',
    missiletruck: 'Missiles', chopper: 'Heli', builderboat: 'Builder Boat', speedboat: 'Speedboat', barge: 'Barge',
    destroyer: 'Destroyer', submarine: 'Submarine', harbor: 'Harbor', hospital: 'Hospital', farm: 'Farm', goldmine: 'Gold Mine',
    oilrig: 'Oil Rig', wall: 'Wall', gate: 'Gate', cannonturret: 'Cannon', samsite: 'Missile Def.', mine: 'Mine', navalmine: 'Naval Mine', city: 'City',
  };
  let buildPage = 0;
  const ARMOR_FRIENDLY = { inf: 'Infantry', light: 'Light vehicles', heavy: 'Tanks', air: 'Aircraft', bld: 'Buildings' };

  function strengths(w) {
    if (!w) return { strong: [], weak: [] };
    const m = DMG[w.type];
    const classes = ['inf', 'light', 'heavy', 'air', 'bld'].filter((c) => c !== 'air' || w.air).filter((c) => c === 'air' || c === 'bld' || w.ground);
    return {
      strong: classes.filter((c) => m[c] >= 1.15).map((c) => ARMOR_FRIENDLY[c]),
      weak: classes.filter((c) => m[c] <= 0.5).map((c) => ARMOR_FRIENDLY[c]),
    };
  }

  // ================================================================ settings
  function loadSettings() {
    if (isTouch()) settings.shadows = false; // phones: smoother without real-time shadows (can be turned back on)
    try { Object.assign(settings, JSON.parse(localStorage.getItem('gscd.settings') || '{}')); } catch (e) { /* storage unavailable */ }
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

  // ================================================================ init
  // Panels that redraw themselves react on mouse *press*, so a redraw between press and release can't swallow the click.
  const onPress = (el, fn) => el.addEventListener('pointerdown', (e) => { if (e.button === 0) fn(e); });

  function init(app) {
    App = app;
    Progress.load();
    loadSettings();
    injectIcons();
    document.body.addEventListener('click', (e) => { if (e.target.closest('button')) Sound.play('click'); });
    $('#menu').addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      Sound.init();
      const a = act.dataset.act;
      if (a === 'new') showSetup();
      if (a === 'quick') quickBattle();
      if (a === 'help') openHelp();
      if (a === 'settings') openSettings();
      if (a === 'career') openCareer();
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
      const a = act.dataset.act;
      if (a === 'research') openResearch();
      if (a === 'diplomacy') openDiplomacy();
      if (a === 'nation') openNation();
      if (a === 'select') toggleSelectMenu();
      if (a === 'menu') openPause();
      if (a === 'help') openHelp(true);
      if (a === 'orbital') App.input.startOrbital();
    });
    onPress($('#card'), (e) => {
      const b = e.target.closest('.cbtn');
      if (!b || b.classList.contains('empty')) return;
      cardShift = App.input.shiftLike(e);
      runSlot(+b.dataset.i);
      cardShift = false;
    });
    $('#card').addEventListener('mousemove', (e) => {
      const b = e.target.closest('.cbtn');
      if (!b || b.classList.contains('empty')) { hideTip(); return; }
      tipSlot = +b.dataset.i;
      showSlotTip(cardSlots[tipSlot], b);
    });
    $('#card').addEventListener('mouseleave', hideTip);
    onPress($('#build-tabs'), (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(+b.dataset.tab); });
    // generic [data-tip] tooltips
    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el || el.closest('#card')) return;
      showTextTip(el.dataset.tip, el);
    });
    document.addEventListener('mouseout', (e) => {
      const el = e.target.closest('[data-tip]');
      if (el && !el.contains(e.relatedTarget)) hideTip();
    });
    onPress($('#selection'), onSelectionClick);
    $('#selmenu').addEventListener('click', (e) => {
      if (e.target.id === 'sm-onscreen') { settings.selOnScreen = e.target.checked; saveSettings(); renderSelectMenu(); return; }
      const b = e.target.closest('[data-sel]');
      if (!b) return;
      const add = App.input.shiftLike(e);
      if (App.input.selectAll(b.dataset.sel, add, !!settings.selOnScreen) && !add) toggleSelectMenu(false);
      else renderSelectMenu();
    });
    document.addEventListener('mousedown', (e) => {
      if (selMenuOpen && !e.target.closest('#selmenu') && !e.target.closest('#select-btn')) toggleSelectMenu(false);
    });
    $('#notes').addEventListener('click', (e) => {
      const n = e.target.closest('.note');
      if (n && n.dataset.x) App.renderer.centerOn(+n.dataset.x, +n.dataset.y);
    });
    onPress($('#proposals'), (e) => {
      const b = e.target.closest('[data-pid]');
      if (!b) return;
      App.game.dip.respond(+b.dataset.pid, b.dataset.ans === 'yes');
      b.closest('.proposal').remove();
    });
    onPress($('#guide'), (e) => {
      if (e.target.closest('[data-guide=toggle]')) { settings.showGuide = !settings.showGuide; saveSettings(); guideSig = ''; updateGuide(true); }
    });
    onPress($('#scoreboard'), (e) => {
      if (e.target.closest('.sb-head')) { settings.sbCollapsed = !settings.sbCollapsed; saveSettings(); updateScoreboard(); }
      const row = e.target.closest('[data-player]');
      if (row) openDiplomacy();
    });
    $('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal' && modalKind !== 'end' && modalKind !== 'confirm') closeModal(); });
    buildSetup();
  }

  function showScreen(id) {
    for (const s of ['menu', 'setup']) $('#' + s).classList.toggle('hidden', s !== id);
    $('#hud').classList.toggle('hidden', id !== 'hud');
    if (id === 'menu') { renderBadge(); renderContracts(); }
    hideTip();
  }

  // ================================================================ setup (with map previews)
  const setup = { mode: 'conquest', map: 'random', slots: [] };
  const previewCache = new Map();

  function mapPreview(mapCfg, players, seed, size = 150) {
    const key = JSON.stringify(mapCfg) + players + ':' + seed;
    if (previewCache.has(key)) return previewCache.get(key);
    let url = '';
    try {
      const m = MapGen.build({ map: mapCfg, players: new Array(players).fill({}), seed });
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d');
      const sc = Math.min(size / m.w, size / m.h), ox = (size - m.w * sc) / 2, oy = (size - m.h * sc) / 2;
      const img = ctx.createImageData(m.w, m.h);
      for (let i = 0; i < m.w * m.h; i++) {
        const [r, g, b] = Color.parse(TERRAIN[m.tiles[i]].color);
        const v = 0.92 + Util.hash2(i % m.w, (i / m.w) | 0, 2) * 0.16;
        img.data[i * 4] = r * v; img.data[i * 4 + 1] = g * v; img.data[i * 4 + 2] = b * v; img.data[i * 4 + 3] = 255;
      }
      const tmp = document.createElement('canvas'); tmp.width = m.w; tmp.height = m.h;
      tmp.getContext('2d').putImageData(img, 0, 0);
      ctx.fillStyle = '#07101a'; ctx.fillRect(0, 0, size, size);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, ox, oy, m.w * sc, m.h * sc);
      ctx.fillStyle = '#c78bff';
      for (const d of m.deposits) ctx.fillRect(ox + d.x * sc, oy + d.y * sc, Math.max(1.5, sc), Math.max(1.5, sc));
      ctx.fillStyle = '#e9edf1';
      for (const v of m.villages) ctx.fillRect(ox + (v.x - 1) * sc, oy + (v.y - 1) * sc, Math.max(2.5, sc * 2), Math.max(2.5, sc * 2));
      m.playerSpawns.forEach((s, i) => {
        ctx.fillStyle = PLAYER_COLORS[i % 8]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(ox + s.x * sc, oy + s.y * sc, 4.5, 0, 7); ctx.fill(); ctx.stroke();
      });
      url = c.toDataURL();
    } catch (err) { console.error(err); }
    previewCache.set(key, url);
    return url;
  }

  function buildSetup() {
    const MODE_ICON = { conquest: 'flag', territory: 'land', fog: 'eye', domination: 'target' };
    const mc = $('#mode-cards');
    mc.innerHTML = Object.entries(MODES).map(([k, m]) => `<div class="card mode-card" data-mode="${k}"><div class="card-ic">${ic(MODE_ICON[k])}</div><b>${m.name}</b><small>${m.desc}</small></div>`).join('');
    mc.addEventListener('click', (e) => { const c = e.target.closest('[data-mode]'); if (c && lockedPick('mode', c.dataset.mode)) { setup.mode = c.dataset.mode; renderSetup(); } });
    const maps = [['random', 'Random Map', 'Generated fresh every game. Pick size and terrain below.', '2–8 players']]
      .concat(Object.entries(MapGen.PRESETS).map(([k, p]) => [k, p.name, p.desc, `${p.players} players · ${p.size}`]));
    const mp = $('#map-cards');
    mp.innerHTML = maps.map(([k, n, d, tag]) => `<div class="card map-card" data-map="${k}"><div class="thumb"><img alt=""></div><div><b>${n}</b><span class="tag">${tag}</span><small>${d}</small></div></div>`).join('');
    mp.addEventListener('click', (e) => { const c = e.target.closest('[data-map]'); if (c && lockedPick('map', c.dataset.map)) { setup.map = c.dataset.map; renderSetup(); } });
    for (const id of ['#opt-size', '#opt-style', '#opt-villages']) $(id).addEventListener('change', () => renderSetup());
    $('#opt-seed').addEventListener('change', () => renderSetup());
    $('#opt-gov').innerHTML = GOV_KEYS.map((k) => `<option value="${k}">${GOVS[k].name} — ${GOVS[k].fx[0]}</option>`).join('');
    $('#opt-nation').addEventListener('change', () => renderSetup());
    // preset previews are drawn lazily so the menu opens instantly
    setTimeout(() => {
      for (const [k, p] of Object.entries(MapGen.PRESETS)) {
        const img = mp.querySelector(`[data-map="${k}"] img`);
        if (img) img.src = mapPreview({ kind: 'preset', id: k }, p.players, 1);
      }
    }, 50);
    const names = Util.rng(Date.now() & 0xffff).shuffle(FACTION_NAMES.slice());
    for (let i = 0; i < 8; i++) setup.slots.push({ type: i === 0 ? 'human' : i < 4 ? 'normal' : 'closed', name: i === 0 ? 'Player' : names[i], color: PLAYER_COLORS[i] });
    $('#slots').addEventListener('change', (e) => {
      const r = e.target.closest('.slot'); if (!r) return;
      const i = +r.dataset.i;
      if (e.target.tagName === 'SELECT') setup.slots[i].type = e.target.value;
      if (e.target.tagName === 'INPUT') { setup.slots[i].name = e.target.value.slice(0, 24) || setup.slots[i].name; if (i === 0) Progress.setName(setup.slots[0].name); }
      renderSetup();
    });
    $('#slots').addEventListener('click', (e) => {
      const sw = e.target.closest('.swatch'); if (!sw) return;
      const i = +sw.closest('.slot').dataset.i;
      if (i === 0) { cycleMyColor(); renderSetup(); return; }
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
    applySetupLocks();
    document.querySelectorAll('#mode-cards .card').forEach((c) => c.classList.toggle('sel', c.dataset.mode === setup.mode));
    document.querySelectorAll('#map-cards .card').forEach((c) => c.classList.toggle('sel', c.dataset.map === setup.map));
    $('#random-opts').classList.toggle('hidden', setup.map !== 'random');
    $('#lbl-goal').classList.toggle('hidden', setup.mode !== 'territory');
    $('#lbl-gov').classList.toggle('hidden', $('#opt-nation').value !== 'yes');
    const max = maxPlayers();
    let open = 0;
    $('#slots').innerHTML = setup.slots.map((s, i) => {
      const avail = i < max;
      if (!avail) s.type = i === 0 ? 'human' : 'closed';
      const closed = s.type === 'closed';
      if (!closed) open++;
      const sel = i === 0 ? '<select disabled><option>You</option></select>'
        : `<select class="diff-${s.type}" ${avail ? '' : 'disabled'}>${['closed', 'easy', 'normal', 'hard', 'brutal'].map((t) => { const lk = t !== 'closed' && !Progress.isUnlocked('diff', t); return `<option value="${t}" ${s.type === t ? 'selected' : ''} ${lk ? 'disabled' : ''}>${t === 'closed' ? (avail ? 'Empty slot' : 'Map is full') : 'AI · ' + AI_DIFF[t].label + (lk ? ' · ' + Progress.lockText('diff', t).replace('Reach level', 'Lv') : '')}</option>`; }).join('')}</select>`;
      return `<div class="slot ${closed ? 'closed' : ''} ${i === 0 ? 'you' : ''}" data-i="${i}"><div class="swatch" style="background:${s.color}" data-tip="Click to change color"></div><input type="text" value="${esc(s.name)}" ${closed ? 'disabled' : ''}>${sel}</div>`;
    }).join('');
    $('#slot-count').textContent = `${open} of ${max}`;
    // random map preview
    const rimg = $('#map-cards [data-map="random"] img');
    if (rimg) {
      const seedTxt = $('#opt-seed').value.trim();
      rimg.src = mapPreview({ kind: 'random', size: $('#opt-size').value, style: $('#opt-style').value, villages: $('#opt-villages').value }, Math.max(2, open), seedTxt ? hashSeed(seedTxt) : 7);
    }
    $('#setup-summary').innerHTML = `${ic('flag')} <b>${MODES[setup.mode].name}</b> on <b>${setup.map === 'random' ? 'a random ' + $('#opt-size').value + ' map' : MapGen.PRESETS[setup.map].name}</b> with <b>${open}</b> nations`;
  }

  function showSetup() { syncProfileToSetup(); renderSetup(); showScreen('setup'); }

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
      skin: s.type === 'human' ? Progress.skin() : undefined, gov: s.type === 'human' ? $('#opt-gov').value : undefined,
    }));
    if (players.length < 2) { flashHint('Add at least one AI opponent.'); Sound.play('error'); return; }
    App.startGame({
      mode: setup.mode,
      map: setup.map === 'random'
        ? { kind: 'random', size: $('#opt-size').value, style: $('#opt-style').value, villages: $('#opt-villages').value }
        : { kind: 'preset', id: setup.map },
      players, startRes: $('#opt-res').value, dipStart: $('#opt-dip').value, alliances: $('#opt-alliances').value === 'yes',
      peaceTime: +$('#opt-peace').value, territoryGoal: +$('#opt-goal').value, seed: hashSeed($('#opt-seed').value.trim()),
      nationRules: $('#opt-nation').value === 'yes',
    });
  }

  function quickBattle() {
    const names = Util.rng(Date.now() & 0xffff).shuffle(FACTION_NAMES.slice());
    const P = Progress.profile, mine = P.cosmetics.color || PLAYER_COLORS[0];
    const cols = PLAYER_COLORS.filter((c) => c !== mine);
    App.startGame({
      mode: 'conquest', map: { kind: 'random', size: 'medium', style: 'continents', villages: 'normal' },
      players: [{ name: P.name, color: mine, type: 'human', skin: Progress.skin() },
        { name: names[0], color: cols[0], type: 'ai', difficulty: 'normal' },
        { name: names[1], color: cols[1], type: 'ai', difficulty: 'normal' },
        { name: names[2], color: cols[2], type: 'ai', difficulty: 'easy' }],
      startRes: 'normal', dipStart: 'neutral', alliances: true, peaceTime: 120, territoryGoal: 50, seed: (Math.random() * 1e9) >>> 0, nationRules: true,
    });
  }

  // ================================================================ game start
  function onGameStart() {
    if (selMenuOpen) toggleSelectMenu(false);
    showScreen('hud');
    document.body.classList.remove('spectating');
    closeModal();
    notes = []; $('#notes').innerHTML = ''; $('#proposals').innerHTML = '';
    cardSig = ''; selSig = null; guideSig = ''; guideDone = new Set(); tab = 4; renderTabs();
    const g = App.game;
    note(`${MODES[g.mode].name}: ${MODES[g.mode].desc}`, 'info');
    updateGuide(true);
    updateScoreboard();
  }

  // ================================================================ HUD update
  function update(dt) {
    const g = App.game;
    if (!g) return;
    hudT -= dt; sbT -= dt;
    if (hintT > 0) { hintT -= dt; if (hintT <= 0) $('#hint').classList.add('hidden'); }
    for (const n of notes) { n.t -= dt; if (n.t <= 0 && !n.gone) { n.gone = true; n.el.classList.add('out'); setTimeout(() => n.el.remove(), 500); } }
    notes = notes.filter((n) => n.t > -1);
    updateHoverTip();
    if (hudT > 0) return;
    hudT = 0.12;
    document.body.classList.toggle('spectating', !!g.humanDefeated);
    const me = g.humanId, p = g.players[me];
    if (p) {
      Juice.num($('#r-credits'), p.credits);
      $('#r-cinc').textContent = '+' + Util.rate(p.incomeC) + '/s';
      Juice.num($('#r-xenite'), p.xenite);
      $('#r-xinc').textContent = '+' + Util.rate(p.incomeX) + '/s';
      const pu = g.popUsed(me);
      $('#r-pop').textContent = Util.short(pu) + ' / ' + Util.short(p.popCap);
      $('#res-pop').classList.toggle('full', pu >= p.popCap);
      $('#r-cities').textContent = p.cities;
      $('#r-terr').textContent = (p.terr * 100).toFixed(1) + '%';
      $('#res-land').classList.toggle('hidden', g.mode !== 'territory');
      const ob = $('#orbital-btn');
      if (g.has(me, 'orbital') && p.alive) {
        ob.classList.remove('hidden');
        const cd = p.orbitalReady - g.time;
        $('#orb-label').textContent = cd > 0 ? `Orbital ${Math.ceil(cd)}s` : 'Orbital Strike';
        ob.disabled = cd > 0;
      } else ob.classList.add('hidden');
      $('#res-stab').classList.toggle('hidden', !g.nat);
      $('#nation-btn').classList.toggle('hidden', !g.nat);
      if (g.nat) {
        const n = p.nat, d = n.target - n.stab;
        $('#r-stab').textContent = Math.round(n.stab);
        $('#r-stab-d').textContent = Math.abs(d) < 0.5 ? '' : d > 0 ? '▲' : '▼';
        $('#res-stab').className = 'res stab ' + (n.stab >= 60 ? 'ok' : n.stab >= 35 ? 'mid' : 'low');
        $('#nat-badge').classList.toggle('hidden', !p.alive || !g.nat.ascensions.some((a) => g.nat.canAscend(me, a.id)));
      }
    }
    $('#r-time').textContent = Util.fmtTime(g.time);
    fitTopbar();
    fitNotes();
    document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', +b.dataset.speed === App.speed));
    $('#dip-badge').classList.toggle('hidden', !g.dip.proposals.some((pr) => pr.to === me));
    updateBanner();
    updateProposals();
    updateCard();
    updateSelection();
    if (sbT <= 0) { sbT = 0.5; updateScoreboard(); updateGuide(); if (modalRefresh) modalRefresh(); }
  }

  function updateBanner() {
    const g = App.game, el = $('#banner');
    let html = '', cls = '';
    if (g.dip.peaceLocked()) {
      html = `${ic('peace')} <b>Peace period</b> ${Util.fmtTime(g.cfg.peaceTime - g.time)} — nobody can declare war yet. Grab villages while you can!`;
      cls = 'calm';
    } else if (g.mode === 'territory') {
      const hold = g.players.filter((p) => p.alive && p.holdTime > 0).sort((a, b) => b.holdTime - a.holdTime)[0];
      if (hold) {
        const mine = g.coalition(hold.id).includes(g.humanId);
        const names = g.coalition(hold.id).map((id) => g.players[id].name).join(' + ');
        html = `${ic('clock')} <b>${esc(names)}</b> ${mine ? 'hold' : 'holds'} the goal — <b>${60 - hold.holdTime}s</b> ${mine ? 'to victory!' : 'until they win. Take land back!'}`;
        cls = mine ? 'good' : 'bad';
      }
    }
    el.innerHTML = html;
    el.className = cls;
    el.classList.toggle('hidden', !html);
  }

  function updateScoreboard() {
    const g = App.game, me = g.humanId;
    const terr = g.mode === 'territory';
    const goal = (g.cfg.territoryGoal || 50) / 100;
    const REL_IC = { war: 'war', peace: 'peace', alliance: 'alliance', neutral: 'neutral', self: 'star' };
    const objective = g.mode === 'territory' ? `Hold ${Math.round(goal * 100)}% of the land for 60s` : g.mode === 'domination' ? 'Destroy every rival Core (capital)' : g.mode === 'fog' ? 'Capture every rival city — under fog' : 'Capture every rival city';
    let html = `<div class="sb-head"><span>${ic('flag')} Nations</span><span class="sb-obj">${objective}</span>${ic('chevron', 'chev')}</div>`;
    if (!settings.sbCollapsed) {
      html += '<div class="sb-rows">';
      const ps = g.players.filter((p) => !p.dormant).sort((a, b) => (b.alive - a.alive) || (terr ? b.terr - a.terr : b.cities - a.cities));
      for (const p of ps) {
        const r = me >= 0 ? g.dip.get(me, p.id) : 'neutral';
        const val = terr ? (p.terr * 100).toFixed(0) + '%' : p.cities;
        html += `<div class="sb-row ${p.alive ? '' : 'dead'} ${p.id === me ? 'me' : ''}" data-player="${p.id}" data-tip="${p.id === me ? 'Your nation' : 'Click to open Diplomacy'}">
          <span class="sb-color" style="background:${p.color}"></span>
          <span class="sb-name">${esc(p.name)}${g.nat && p.alive && p.nat.overlord >= 0 ? '<em class="pup">Puppet</em>' : ''}${p.isHuman ? '' : `<em>${AI_DIFF[p.difficulty].label}</em>`}</span>
          <span class="sb-val">${terr ? '' : ic('city')}${val}</span>
          <span class="rel ${r}">${ic(r === 'self' ? Progress.emblem() : REL_IC[r])}${p.alive ? (r === 'self' ? 'You' : REL_LABEL[r]) : 'Out'}</span></div>`;
        if (terr && p.alive) html += `<div class="sb-bar"><i style="width:${Math.min(100, p.terr / goal * 100)}%;background:${p.color}"></i></div>`;
      }
      html += '</div>';
    }
    $('#scoreboard').innerHTML = html;
    $('#scoreboard').classList.toggle('collapsed', !!settings.sbCollapsed);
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
        const t = pr.terms, cn = (id) => { const c = g.ent(id); return c ? `<b>${esc(c.name)}</b>` : 'a city'; };
        const what = t ? (t.give ? `offers <b>peace</b> and hands you ${cn(t.give)}` : t.take ? `demands ${cn(t.take)} in exchange for <b>peace</b>` : t.puppet === 1 ? 'demands you become their <b>puppet state</b> (you follow their wars and pay 20% of your credit income) in exchange for peace' : 'offers to become your <b>puppet state</b> in exchange for peace')
          : 'offers a ' + (pr.kind === 'peace' ? '<b>Peace Treaty</b> — no fighting, and both of you earn trade income' : '<b>Alliance</b> — shared vision, and you win together');
        el.innerHTML = `<div class="prop-ic ${pr.kind}">${ic(pr.kind === 'peace' ? 'peace' : 'alliance')}</div><div class="prop-text"><span class="who" style="color:${from.color}">${esc(from.name)}</span> ${what}.<div class="timer-bar"><i></i></div></div>
          <button class="btn small good" data-pid="${pr.id}" data-ans="yes">${ic('check')}Accept</button><button class="btn small" data-pid="${pr.id}" data-ans="no">Decline</button>`;
        box.appendChild(el);
      }
      el.querySelector('.timer-bar i').style.width = Math.max(0, (pr.expires - g.time) / 30 * 100) + '%';
    }
    box.querySelectorAll('.proposal').forEach((el) => { if (!g.dip.proposals.some((p) => p.id === +el.dataset.prop)) el.remove(); });
  }

  // ================================================================ beginner guide
  function guideSteps(g, me) {
    const own = (type) => g.buildings.some((b) => !b.dead && b.owner === me && b.type === type);
    const p = g.players[me];
    const army = g.units.filter((u) => !u.dead && u.owner === me && u.def.weapon).length;
    const goal = g.mode === 'territory'
      ? { title: `Control ${g.cfg.territoryGoal || 50}% of the land`, how: 'Capture and grow cities to spread your borders. Hold the goal for 60 seconds — allies count too.' }
      : g.mode === 'domination' ? { title: 'Destroy the rival Cores', how: 'Each capital is a Core with heavy armor. Declare war (F3) and pound an enemy capital to zero — that nation falls.' }
      : { title: 'Conquer your rivals', how: 'Declare war (F3), bombard an enemy city below 25% HP, then walk infantry in to capture it.' };
    return [
      { title: 'Build a Barracks', how: `In the build bar (bottom right) open <b>Military</b>, click <b>Barracks</b>, then click near your city. An Engineer will build it.`, done: own('barracks') },
      { title: 'Capture a village', how: 'Drag a box around your soldiers, then <b>click a grey village</b>. They take it by standing next to it.', done: p.cities >= 2 },
      { title: 'Mine Xenite', how: `Open <b>Economy</b> → <b>Extractor</b> and click a glowing purple crystal near your city. Farms add credits.`, done: own('extractor') },
      { title: 'Train 6 soldiers', how: `Open <b>Infantry</b> and click <b>Rifleman</b> a few times. They appear at your Barracks.`, done: army >= 6 },
      { title: 'Grow a city', how: `Click your city and press <b>Grow</b> (<kbd>U</kbd>). Bigger cities earn more and get guns.`, done: g.buildings.some((b) => !b.dead && b.isCity && b.owner === me && b.level >= 3) },
      { title: 'Research a technology', how: `Build a <b>Lab</b> (Economy tab), then open Research with <kbd>F2</kbd>.`, done: p.techs.size > 0 || p.researching.size > 0 },
      { title: 'Make a friend', how: `Open Diplomacy (<kbd>F3</kbd>) and offer <b>Peace</b> — treaties pay trade income.`, done: g.dip.treatyCount(me) > 0 },
      { title: goal.title, how: goal.how, done: false, final: true },
    ];
  }

  function updateGuide(force) {
    const g = App.game, me = g.humanId, el = $('#guide');
    if (me < 0 || g.humanDefeated) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const steps = guideSteps(g, me);
    steps.forEach((s, i) => {
      if (s.done && !guideDone.has(i)) {
        guideDone.add(i);
        if (!force && guideSig) { note(`Step complete: ${s.title}`, 'good'); Sound.play('complete'); }
      }
      if (guideDone.has(i)) s.done = true; // once done, stays done
    });
    const doneN = steps.filter((s) => s.done).length;
    const cur = steps.findIndex((s) => !s.done);
    const sig = settings.showGuide + ':' + steps.map((s) => (s.done ? 1 : 0)).join('');
    if (sig === guideSig && !force) return;
    guideSig = sig;
    if (!settings.showGuide) {
      el.className = 'mini';
      el.innerHTML = `<button class="guide-open" data-guide="toggle">${ic('help')} Next steps <span>${doneN}/${steps.length - 1}</span></button>`;
      return;
    }
    el.className = '';
    let html = `<div class="guide-head"><span>${ic('flag')} Next steps</span><span class="guide-prog"><i style="width:${doneN / (steps.length - 1) * 100}%"></i></span><span class="guide-n">${doneN}/${steps.length - 1}</span><button class="iconbtn" data-guide="toggle" data-tip="Hide guide">${ic('close')}</button></div>`;
    html += '<ol class="guide-list">';
    steps.forEach((s, i) => {
      const state = s.done ? 'done' : i === cur ? 'cur' : 'todo';
      if (state === 'todo' && i > cur + 2 && !s.final) return;
      html += `<li class="${state}"><span class="gdot">${s.done ? ic('check') : s.final ? ic('flag') : i + 1}</span><div><b>${s.title}</b>${state === 'cur' ? `<p>${s.how}</p>` : ''}</div></li>`;
    });
    html += '</ol>';
    el.innerHTML = html;
  }

  // ================================================================ notifications
  const NOTE_IC = { info: 'info', good: 'check', warn: 'warn', bad: 'war' };
  function note(text, kind = 'info', pos = null, world = false) {
    const el = document.createElement('div');
    el.className = `note ${kind} ${world ? 'world' : ''}`;
    el.innerHTML = `${ic(world ? 'diplomacy' : NOTE_IC[kind] || 'info')}<span>${esc(text)}</span>${pos ? '<em>Go</em>' : ''}`;
    if (pos) { el.dataset.x = pos.x; el.dataset.y = pos.y; el.title = 'Click to jump there'; }
    $('#notes').prepend(el);
    notes.push({ el, t: world ? 7 : 9 });
    while (notes.length > 5) { const n = notes.shift(); n.el.remove(); }
  }

  // alerts stack upward from above the minimap: the older ones are hidden while they would cover the Next Steps panel
  function fitNotes() {
    const box = $('#notes'), gd = $('#guide');
    if (!box) return;
    const lim = gd && gd.offsetHeight ? gd.getBoundingClientRect().bottom + 6 : 58;
    let full = false;
    for (const el of box.children) { // newest first (it sits at the bottom)
      el.style.display = '';
      if (full || el.getBoundingClientRect().top < lim) { full = true; el.style.display = 'none'; }
    }
  }

  function flashHint(text, t = 2.5) {
    const h = $('#hint');
    h.innerHTML = ic('info') + esc(text); h.classList.remove('hidden');
    hintT = t;
  }
  function setHint(text) {
    const h = $('#hint');
    if (!text) { if (hintT <= 0) h.classList.add('hidden'); return; }
    h.innerHTML = ic('target') + (isTouch() ? `<span>${esc(text.replace('(Shift = place several)', '(turn on + to place several)'))} · tap ✕ to cancel</span>` : esc(text) + ' <kbd>Z</kbd> cancels'); h.classList.remove('hidden'); hintT = 0.2;
  }

  function onEvent(e) {
    const g = App.game;
    if (e.t === 'note') {
      note(e.text, e.kind, e.pos, e.world);
      if (e.pos && (e.kind === 'bad' || e.kind === 'warn')) App.renderer.ping(e.pos.x, e.pos.y);
      App.lastAlert = e.pos || App.lastAlert;
    } else if (e.t === 'gameover') {
      recordCareer(g);
      setTimeout(() => openEnd(e), 600);
      Sound.play(e.humanWon ? 'victory' : 'defeat');
    } else if (e.t === 'humanDefeated') {
      recordCareer(g);
      if (!g.over) setTimeout(() => openDefeated(), 600);
      Sound.play('defeat');
    } else if (e.t === 'diplo') {
      if (modalKind === 'diplomacy' && modalRefresh) modalRefresh();
      sbT = 0;
    }
  }

  // ================================================================ tooltips
  function placeTip(tip, anchor) {
    tip.classList.remove('hidden');
    const r = tip.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    let x = a.left + a.width / 2 - r.width / 2, y = a.top - r.height - 10;
    if (y < 46) y = a.bottom + 10;
    if (y + r.height > window.innerHeight - 4) y = Math.max(46, window.innerHeight - r.height - 4); // small screens: keep it on screen
    tip.style.left = Util.clamp(x, 8, window.innerWidth - r.width - 8) + 'px';
    tip.style.top = y + 'px';
  }
  function costHtml(cost, pop, time) {
    let h = '<div class="cost">';
    if (cost) { h += `<span class="c">${ic('credits')}${cost.c}</span>`; if (cost.x) h += `<span class="x">${ic('xenite')}${cost.x}</span>`; }
    if (pop) h += `<span class="p">${ic('pop')}${pop}</span>`;
    if (time) h += `<span class="tm">${ic('clock')}${time}s</span>`;
    return h + '</div>';
  }
  function showSlotTip(slot, anchor) {
    if (!slot) return;
    const tip = $('#tooltip');
    tip.innerHTML = `<h4>${esc(slot.title)}</h4>${slot.cost || slot.pop || slot.time ? costHtml(slot.cost, slot.pop, slot.time) : ''}<div class="desc">${slot.desc || ''}</div>${slot.locked ? `<div class="req">${ic('warn')}${esc(slot.locked)}</div>` : slot.poor ? `<div class="req">${ic('warn')}Not enough resources yet</div>` : ''}`;
    placeTip(tip, anchor);
  }
  function showTextTip(text, anchor) {
    const tip = $('#tooltip');
    tip.innerHTML = `<div class="desc">${text}</div>`;
    placeTip(tip, anchor);
  }
  function hideTip() { $('#tooltip').classList.add('hidden'); tipSlot = -1; }

  // The top bar compacts itself step by step (incomes, labels, padding, button text) instead of
  // letting the last resource boxes get cut off when the numbers grow or the window is narrow.
  let tbLevel = 0, tbRelax = 0;
  const TB_MAX = 5;
  function fitTopbar() {
    const bar = $('#topbar'), res = bar && bar.querySelector('.tb-res');
    if (!res || !res.offsetWidth) return;
    const over = () => res.scrollWidth > res.clientWidth + 1 || bar.scrollWidth > bar.clientWidth + 1;
    const set = (l) => { for (let i = 1; i <= TB_MAX; i++) bar.classList.toggle('tb-c' + i, i <= l); tbLevel = l; };
    while (over() && tbLevel < TB_MAX) set(tbLevel + 1);
    if (tbLevel > 0 && (tbRelax += 1) >= 15) { // now and then, check whether there is room again
      tbRelax = 0; const l = tbLevel; set(l - 1); if (over()) set(l);
    }
  }
  function updateHoverTip() {
    const g = App.game, inp = App.input, el = $('#hovertip');
    const e = inp.hover;
    if (!e || inp.m.down || inp.mode || !inp.m.inside || UI.isModalOpen()) { el.classList.add('hidden'); return; }
    const me = g.humanId;
    // in fog, show what the player last saw there, not what is there now
    const fogged = e.kind === 'building' && !g.isVisibleTo(e) && e.owner !== me;
    const owner = fogged ? e.seenOwner : e.owner;
    const p = owner >= 0 ? g.players[owner] : null;
    const rel = owner >= 0 && me >= 0 ? g.dip.get(me, owner) : null;
    let title = e.isCity ? e.name + (e.capital ? ' ★' : '') : e.def.name;
    let who = '', hint = '';
    if (owner < 0) { who = 'Neutral village'; hint = 'Select soldiers, then click it to capture.'; }
    else if (owner === me) {
      who = 'Yours';
      if (e.isCity) hint = `Level ${e.level} — click it, then press Grow (U).`;
      else if (e.def.mine) hint = 'Hidden from enemies.';
      else if (e.cargo) hint = `Carrying ${e.cargo.length}. Select ${e.def.cargo.carries === 'inf' ? 'infantry' : 'ground units'} and click it to board.`;
      else if (e.burning) hint = 'On fire! Repair it with an Engineer to put it out.';
      else if (e.kind === 'building' && !e.built) hint = 'Under construction — needs an Engineer.';
    } else {
      who = `<span style="color:${p.color}">${esc(p.name)}</span> · ${rel === 'war' ? '<b class="bad">At war</b>' : REL_LABEL[rel]}`;
      if (rel === 'war' && e.isCity && e.capital && g.mode === 'domination') hint = 'Enemy Core — destroy it to knock them out!';
      else if (rel === 'war') hint = e.isCity ? (e.hp <= e.maxHp * 0.25 ? 'Weakened! Walk infantry in to capture it.' : 'Bombard below 25% HP, then capture with infantry.') : 'Select units, then click it to attack.';
      else if (rel === 'alliance') hint = 'Your ally.';
      else hint = 'Attacking them will declare war.';
    }
    const hp = Math.round(e.hp / e.maxHp * 100);
    if (fogged) hint = 'Last seen here — hidden by fog.';
    el.innerHTML = `<b>${esc(title)}</b><span class="ht-who">${who}</span>${owner >= 0 && !fogged ? `<span class="ht-hp"><i style="width:${hp}%"></i></span>` : ''}${hint ? `<span class="ht-hint">${hint}</span>` : ''}`;
    el.classList.remove('hidden');
    el.style.left = Math.min(window.innerWidth - el.offsetWidth - 8, inp.m.sx + 18) + 'px';
    el.style.top = Math.max(48, inp.m.sy - el.offsetHeight - 12) + 'px';
  }

  // ================================================================ command card
  // ---------------------------------------------------------------- build bar (always available, Mini Empires-style)
  const TABS = [
    { id: 'infantry', label: 'Infantry', icon: 'pop', items: ['engineer', 'rifleman', 'scout', 'gunner', 'rocket', 'sniper', 'exo', 'medic'] },
    { id: 'vehicles', label: 'Vehicles', icon: 'speed', items: ['buggy', 'lighttank', 'transporter', 'tank', 'missiletruck', 'artillery', 'hovertank', 'titan'] },
    { id: 'airsea', label: 'Air & Sea', icon: 'bolt', items: ['drone', 'chopper', 'gunship', 'builderboat', 'speedboat', 'barge', 'destroyer', 'submarine'] },
    { id: 'economy', label: 'Economy', icon: 'credits', items: ['farm', 'extractor', 'goldmine', 'oilrig', 'depot', 'lab', 'radar', 'admin'] },
    { id: 'military', label: 'Military', icon: 'build', items: ['barracks', 'factory', 'hangar', 'harbor', 'hospital'] },
    { id: 'defense', label: 'Defense', icon: 'shield', items: ['wall', 'gate', 'ramp', 'turret', 'cannonturret', 'samsite', 'plasmatower', 'mine', 'navalmine'] },
  ];
  let tab = 0;

  function unitStatsDesc(def) {
    const w = def.weapon;
    let s = esc(def.desc);
    if (w) {
      const st = strengths(w);
      s += `<div class="tt-stats"><span>${ic('sword')}${w.dmg} dmg</span><span>${ic('range')}Range ${w.range}</span><span>${ic('shield')}${ARMOR_NAMES[def.armor]}</span></div>`;
      if (st.strong.length) s += `<div class="tt-good">${ic('check')}Strong vs ${st.strong.join(', ')}</div>`;
      if (st.weak.length) s += `<div class="tt-bad">${ic('warn')}Weak vs ${st.weak.join(', ')}</div>`;
      if (!w.air) s += `<div class="tt-bad">${ic('warn')}Cannot shoot aircraft</div>`;
    }
    return s;
  }

  function buildCard() {
    const g = App.game, me = g.humanId, inp = App.input;
    const slots = new Array(8).fill(null);
    if (me < 0 || g.humanDefeated) return slots;
    const p = g.players[me];
    TABS[tab].items.filter((type) => !(BUILDINGS[type] && BUILDINGS[type].nation && !g.nat)).forEach((type, i) => {
      const key = '';
      if (UNITS[type]) {
        const def = UNITS[type];
        const prodName = def.producer === 'city' ? 'city' : BUILDINGS[def.producer].name;
        const hasProducer = g.producersOf(me, type).length > 0;
        const owned = g.buildings.filter((b) => !b.dead && b.owner === me && (b.def.produces || []).includes(type));
        const noProd = !owned.length ? `Build a ${prodName} first` : owned.every((b) => b.isCity && b.upgrade) ? 'Your cities are busy growing' : `Your ${prodName} is still being built`;
        const locked = def.tech && !g.has(me, def.tech) ? `Research ${TECHS[def.tech].name} first` : !hasProducer ? noProd : null;
        const cnt = g.buildings.reduce((n, b) => n + (b.owner === me && !b.dead ? b.queue.filter((q) => q.type === type).length : 0), 0);
        slots[i] = {
          key, icon: Sprites.icon(type, p.color), title: def.name, label: SHORT[type] || def.name,
          desc: unitStatsDesc(def) + `<div class="tt-note">Trained at the ${prodName} you have selected (otherwise your least busy one). New units walk to its rally point. Shift+click with several buildings selected: one in each.</div>`,
          cost: def.cost, pop: def.pop, time: def.buildTime, locked, poor: !g.canAfford(me, def.cost), count: cnt || '',
          action: () => {
            if (locked) { flashHint(locked); Sound.play('error'); return; }
            const selB = inp.selected().filter((e) => e.kind === 'building' && e.owner === me).map((e) => e.id);
            if ((cardShift || inp.keys.has('Shift')) && selB.length > 1) {
              const r = g.cmdTrainEach(me, type, selB);
              if (!r.n) { flashHint(r.reason || 'None of the selected buildings can train that'); Sound.play('error'); } else { Sound.play('build'); flashHint(`Queued ${r.n} × ${def.name} — one in each building${r.reason ? ' (' + r.reason.toLowerCase() + ' for the rest)' : ''}`, 2); }
              return;
            }
            const r = g.cmdTrainAny(me, type, selB);
            if (!r.ok) { flashHint(r.reason || 'Cannot train'); Sound.play('error'); } else Sound.play('build');
          },
        };
      } else {
        const def = BUILDINGS[type];
        const locked = def.tech && !g.has(me, def.tech) ? `Research ${TECHS[def.tech].name} first` : null;
        const extra = def.incC ? `<div class="tt-good">${ic('credits')}+${def.incC} credits/s</div>` : def.incX ? `<div class="tt-good">${ic('xenite')}+${def.incX} xenite/s</div>` : '';
        const owned = g.buildings.filter((b) => !b.dead && b.owner === me && b.type === type).length;
        slots[i] = {
          key, icon: Sprites.icon(type, p.color), title: def.name, label: SHORT[type] || def.name,
          desc: esc(def.desc) + extra + (def.weapon ? `<div class="tt-stats"><span>${ic('sword')}${def.weapon.dmg} dmg</span><span>${ic('range')}Range ${def.weapon.range}</span><span>${def.weapon.air && def.weapon.ground ? 'Ground + air' : def.weapon.air ? 'Air only' : 'Ground only'}</span></div>` : '') +
            `<div class="tt-note">${def.line ? 'Click and drag to build a line.' : 'Click it, then click where to build. Your nearest free Engineer walks over and builds it — more Engineers build faster.'}</div>`,
          cost: def.cost, time: def.buildTime, locked, poor: !g.canAfford(me, def.cost), count: owned || '', owned: true,
          active: inp.mode === 'place' && inp.placeType === type,
          action: () => { if (locked) { flashHint(locked); Sound.play('error'); return; } inp.startPlacement(type); },
        };
      }
    });
    return slots;
  }

  function renderTabs() {
    $('#build-tabs').innerHTML = TABS.map((t, i) => `<button class="btab ${i === tab ? 'on' : ''}" data-tab="${i}" data-tip="${t.label}">${ic(t.icon)}<span>${t.label}</span></button>`).join('');
  }

  function setTab(i) { tab = i; cardSig = ''; renderTabs(); hideTip(); }

  function updateCard() {
    const g = App.game;
    cardSlots = buildCard();
    const sig = tab + '|' + cardSlots.map((s) => s ? `${s.title}|${s.locked ? 1 : 0}|${s.poor ? 1 : 0}|${s.count}|${s.active ? 1 : 0}` : '-').join(',') + g.players[Math.max(0, g.humanId)].color;
    if (sig === cardSig) return;
    const tabChanged = !cardSig.startsWith(tab + '|');
    cardSig = sig;
    if (tabChanged) renderTabs();
    $('#card').innerHTML = cardSlots.map((s, i) => {
      if (!s) return `<button class="cbtn empty" data-i="${i}" tabindex="-1"></button>`;
      const cls = ['cbtn', s.locked ? 'locked' : '', s.poor && !s.locked ? 'poor' : '', s.active ? 'on' : ''].join(' ');
      const cost = s.cost ? `<span class="ccost">${s.cost.c}${s.cost.x ? `<i>·${s.cost.x}</i>` : ''}</span>` : '';
      return `<button class="${cls}" data-i="${i}">${s.count ? `<span class="cnt ${s.owned ? 'own' : ''}">${s.count}</span>` : ''}<img src="${s.icon}" alt=""><span class="clabel">${esc(s.label)}</span>${cost}</button>`;
    }).join('');
    if (tabChanged) hideTip();
    else if (tipSlot >= 0) { const b = $(`#card .cbtn[data-i="${tipSlot}"]`); if (b && cardSlots[tipSlot]) showSlotTip(cardSlots[tipSlot], b); else hideTip(); }
  }

  function runSlot(i) {
    const s = cardSlots[i];
    if (s && s.action) s.action();
  }

  // keyboard: only a few action keys (U = grow city, G = unload). The build bar is mouse-only.
  function cardKey(key) {
    const k = key.toUpperCase();
    const act = selActions.find((a) => a.key === k);
    if (act) { if (!act.disabled) act.action(); selSig = null; return true; }
    return false;
  }

  // Retire (disband) units after a confirmation.
  function retireUnits(units) {
    const g = App.game, me = g.humanId;
    units = units.filter((u) => !u.dead && u.owner === me);
    if (!units.length) return;
    const all = units.concat(units.flatMap((u) => u.cargo || []));
    const back = all.reduce((t, u) => { t.c += u.def.cost.c * 0.25; t.x += (u.def.cost.x || 0) * 0.25; return t; }, { c: 0, x: 0 });
    const pop = all.reduce((t, u) => t + u.def.pop, 0);
    const aboard = all.length - units.length;
    const what = units.length === 1 ? `your <b>${esc(units[0].def.name)}</b>` : `<b>${units.length} units</b>`;
    confirm(`Retire ${what}${aboard ? ` and the ${aboard} unit${aboard > 1 ? 's' : ''} aboard` : ''}?<br><br>Frees ${pop} population and refunds ${ic('credits')}${Math.floor(back.c)}${back.x >= 1 ? ` ${ic('xenite')}${Math.floor(back.x)}` : ''} (25%).`, () => {
      const n = g.cmdRetire(me, units.map((u) => u.id));
      if (n) { Sound.play('click'); flashHint(`Retired ${n} unit${n > 1 ? 's' : ''}`, 1.5); }
    }, 'Retire');
  }

  // Actions for several selected buildings at once.
  function multiBuildingActions(own) {
    const g = App.game, me = g.humanId, p = g.players[me], acts = [];
    const ids = own.map((b) => b.id);
    const cities = own.filter((e) => e.isCity);
    if (cities.length) {
      const can = cities.filter((c) => g.growable(me, c));
      const cost = can.reduce((t, c) => { const k = g.upgradeInfo(c).cost; t.c += k.c; t.x += k.x || 0; return t; }, { c: 0, x: 0 });
      const cheapest = can.length ? Math.min(...can.map((c) => g.upgradeInfo(c).cost.c)) : 0;
      acts.push({ icon: 'upgrade', key: 'U', primary: true, label: `Grow all (${can.length})`, cost, disabled: !can.length || p.credits < cheapest,
        title: can.length ? `Grow every selected city that can grow (${can.length} of ${cities.length}), cheapest first, as far as your resources go.` : 'None of these cities can grow right now (max level, already growing, or research needed).',
        action: () => {
          const r = g.cmdUpgradeMany(me, ids);
          if (!r.n) { flashHint('Not enough resources to grow any of them'); Sound.play('error'); return; }
          Sound.play('build');
          flashHint(r.n < r.of ? `Growing ${r.n} of ${r.of} cities — not enough resources for the rest` : `Growing ${r.n} cit${r.n > 1 ? 'ies' : 'y'}`, 2);
        } });
      if (g.nat) {
        const rest = cities.filter((c) => !c.capital && (c.unrest || 0) >= 1 && g.nat.festivalCooldown(c) <= 0);
        const fc = rest.reduce((t, c) => t + g.nat.festivalCost(c), 0);
        acts.push({ icon: 'star', label: `Festival all (${rest.length})`, cost: { c: fc, x: 0 }, disabled: !rest.length || p.credits < Math.min(...rest.map((c) => g.nat.festivalCost(c))),
          title: rest.length ? `Hold a festival in every selected city with unrest (${rest.length}), most restless first, as far as your credits go: unrest −${NATION.festivalCut} each.` : 'No selected city has unrest, or their festivals are on cooldown.',
          action: () => {
            const r = g.nat.festivalMany(me, ids);
            if (!r.n) { flashHint('Not enough credits'); Sound.play('error'); return; }
            Sound.play('complete'); flashHint(r.n < r.of ? `Festivals in ${r.n} of ${r.of} cities — not enough credits for the rest` : `Festivals in ${r.n} cit${r.n > 1 ? 'ies' : 'y'}`, 2);
          } });
      }
    }
    const dmg = own.filter((b) => !b.built || b.hp < b.maxHp);
    if (dmg.length) acts.push({ icon: 'repair', label: `Repair all (${dmg.length})`, title: 'Send your nearest free Engineers to repair or finish every damaged or unfinished building selected',
      action: () => {
        const r = g.cmdRepairMany(me, ids);
        if (!r.n) { flashHint('No free Engineers — they are all busy building'); Sound.play('error'); } else { Sound.play('move'); flashHint(`${r.n} Engineer${r.n > 1 ? 's' : ''} on the way`, 1.5); }
      } });
    const queued = own.reduce((t, b) => t + (b.queue ? b.queue.length : 0), 0);
    if (queued) acts.push({ icon: 'cancel', label: `Clear queues (${queued})`, title: 'Cancel everything being trained in the selected buildings (full refund)',
      action: () => { const n = g.cmdClearQueues(me, ids); Sound.play('click'); flashHint(`Cancelled ${n} unit${n > 1 ? 's' : ''} — refunded`, 1.5); } });
    const labs = own.filter((b) => b.type === 'lab' && b.research);
    if (labs.length) acts.push({ icon: 'cancel', label: `Cancel research (${labs.length})`, title: 'Cancel research in the selected labs (full refund)', action: () => { for (const l of labs) g.cmdCancelResearch(me, l.id); Sound.play('click'); } });
    const dem = own.filter((b) => !b.isCity);
    if (dem.length) acts.push({ icon: 'trash', label: `Demolish all (${dem.length})`, title: 'Destroy every selected building except cities (unfinished ones refund 75%)',
      action: () => confirm(`Demolish <b>${dem.length}</b> building${dem.length > 1 ? 's' : ''}?`, () => { for (const b of dem) g.cmdDemolish(me, b.id); Sound.play('click'); }, 'Demolish') });
    return acts;
  }

  // ---------------------------------------------------------------- selection actions (Stop, Grow, Unload…)
  let selActions = [];
  let cardShift = false; // was the build-bar button Shift+clicked?
  function buildSelActions(sel) {
    const g = App.game, me = g.humanId, inp = App.input;
    const acts = [];
    const own = sel.filter((e) => e.owner === me);
    if (!own.length || me < 0) return acts;
    const units = own.filter((e) => e.kind === 'unit');
    if (units.length) {
      acts.push({ icon: 'stop', label: 'Stop', title: 'Cancel orders', action: () => g.cmdStop(me, units.map((u) => u.id)) });
      if (units.some((u) => u.def.weapon)) acts.push({ icon: 'hold', label: 'Hold', title: 'Stay put and only shoot what is in range', action: () => { g.cmdHold(me, units.map((u) => u.id)); Sound.play('move'); } });
      const transports = units.filter((u) => u.cargo && u.cargo.length);
      if (transports.length) acts.push({ icon: 'upgrade', key: 'G', label: `Unload ${transports.reduce((n, t) => n + t.cargo.length, 0)}`, title: 'Drop everyone off next to the transport (boats: next to the shore)', action: () => {
        if (!g.cmdUnload(me, transports.map((t) => t.id))) { flashHint('No room to unload here — move next to open land'); Sound.play('error'); } else Sound.play('move');
      } });
      if (units.some((u) => u.def.builder)) acts.push({ icon: 'repair', label: 'Repair', title: 'Click a damaged or unfinished building to repair or help build it', action: () => inp.setMode('repair') });
      const hurt = units.filter((u) => !u.air && !u.naval && u.hp < u.maxHp);
      if (hurt.length && g.buildings.some((b) => !b.dead && b.built && b.owner === me && b.def.healAura)) acts.push({ icon: 'peace', label: `To Hospital (${hurt.length})`, title: 'Send the damaged units to your nearest Hospital to heal',
        action: () => { const n = g.cmdToHospital(me, units.map((u) => u.id)); Sound.play('move'); flashHint(`${n} unit${n > 1 ? 's' : ''} heading to a Hospital`, 1.5); } });
      acts.push({ icon: 'trash', label: 'Retire', title: 'Disband the selected units (Delete): frees their population and refunds 25% of their cost', action: () => retireUnits(units) });
      return acts;
    }
    // several buildings selected: "do all" actions
    if (own.length > 1) return multiBuildingActions(own);
    const cities = own.filter((e) => e.isCity);
    if (cities.length > 1) {
      const can = cities.filter((c) => g.growable(me, c));
      const cost = can.reduce((t, c) => { const k = g.upgradeInfo(c).cost; t.c += k.c; t.x += k.x || 0; return t; }, { c: 0, x: 0 });
      const cheapest = can.length ? Math.min(...can.map((c) => g.upgradeInfo(c).cost.c)) : 0;
      const p = g.players[me];
      acts.push({ icon: 'upgrade', key: 'U', primary: true, label: `Grow all (${can.length})`, cost, disabled: !can.length || p.credits < cheapest,
        title: can.length ? `Grow every selected city that can grow (${can.length} of ${cities.length}), cheapest first, as far as your resources go.` : 'None of these cities can grow right now (max level, already growing, or research needed).',
        action: () => {
          const r = g.cmdUpgradeMany(me, cities.map((c) => c.id));
          if (!r.n) { flashHint('Not enough resources to grow any of them'); Sound.play('error'); return; }
          Sound.play('build');
          flashHint(r.n < r.of ? `Growing ${r.n} of ${r.of} cities — not enough resources for the rest` : `Growing ${r.n} cit${r.n > 1 ? 'ies' : 'y'}`, 2);
        } });
      return acts;
    }
    const b = own[0];
    if (!b.built) { acts.push({ icon: 'cancel', label: 'Cancel', title: 'Stop building and get 75% back', action: () => g.cmdDemolish(me, b.id) }); return acts; }
    if (b.isCity) {
      const nx = g.upgradeInfo(b);
      if (nx) {
        const locked = nx.tech && !g.has(me, nx.tech) ? `Research ${TECHS[nx.tech].name} first` : b.upgrade ? 'Already growing' : null;
        acts.push({ icon: 'upgrade', key: 'U', primary: true, label: `Grow to Lv ${b.level + 1}`, cost: nx.cost, disabled: !!locked || !g.canAfford(me, nx.cost),
          title: locked || `More income, population, defenses${g.mode === 'territory' ? ' and territory' : ' and a bigger build area'}. Training pauses while growing.`,
          action: () => { const r = g.cmdUpgrade(me, b.id); if (!r.ok) { flashHint(locked || r.reason || 'Cannot grow'); Sound.play('error'); } else Sound.play('build'); } });
      }
    }
    if (b.isCity && g.nat && !b.capital) {
      const fc = g.nat.festivalCost(b), cd = g.nat.festivalCooldown(b);
      acts.push({ icon: 'star', label: 'Festival', cost: { c: fc, x: 0 }, disabled: cd > 0 || g.players[me].credits < fc,
        title: cd > 0 ? `Another festival here in ${Math.ceil(cd)}s` : `Celebrate in ${esc(b.name)}: unrest −${NATION.festivalCut} at once (every ${NATION.festivalCd / 60} min per city)`,
        action: () => { const r = g.nat.festival(me, b.id); if (!r.ok) { flashHint(r.reason); Sound.play('error'); } else { Sound.play('complete'); flashHint(`Festival in ${b.name}: unrest −${NATION.festivalCut}`, 1.5); } } });
    }
    if (b.isCity && g.nat && !b.capital && g.mode !== 'domination') {
      const r = g.nat.canMoveCapital(me, b.id);
      acts.push({ icon: 'star', label: 'Make capital', cost: { c: g.nat.capitalCost(me), x: 0 }, disabled: !r.ok, title: r.ok ? 'Move your capital here (Nation rules)' : r.reason,
        action: () => { const r2 = g.nat.moveCapital(me, b.id); if (!r2.ok) { flashHint(r2.reason); Sound.play('error'); } else Sound.play('complete'); } });
    }
    if (b.type === 'lab') {
      acts.push({ icon: 'research', label: 'Research', title: 'Open the technology tree (F2)', primary: true, action: () => openResearch() });
      if (b.research) acts.push({ icon: 'cancel', label: 'Cancel', title: 'Cancel research (full refund)', action: () => g.cmdCancelResearch(me, b.id) });
    }
    if (!b.isCity) acts.push({ icon: 'trash', label: 'Demolish', title: 'Destroy this building (no refund)', action: () => confirm(`Demolish ${b.def.name}?`, () => g.cmdDemolish(me, b.id)) });
    return acts;
  }

  // ================================================================ selection panel
  function statusText(e) {
    const g = App.game;
    if (e.kind === 'unit') {
      const o = e.order.type;
      if (e.target && e.def.weapon) return `${ic('sword')}Fighting ${e.target.isCity ? e.target.name : e.target.def.name}`;
      if (o === 'build') return `${ic('build')}Building ${e.order.target ? e.order.target.def.name : ''}`;
      if (o === 'repair') return `${ic('repair')}Repairing`;
      return { idle: `${ic('pause')}Waiting for orders — click the ground to move`, move: `${ic('play')}Moving`, amove: `${ic('attack')}Advancing, ready to fight`, attack: `${ic('sword')}Attacking`, hold: `${ic('hold')}Holding position` }[o] || o;
    }
    if (e.isCity) {
      if (e.owner < 0) return `${ic('flag')}Neutral village — select soldiers and click it to capture`;
      if (e.owner !== g.humanId) return `${ic('city')}Level ${e.level} ${e.capital ? 'capital' : 'city'}`;
      if (e.upgrade) return `${ic('upgrade')}Growing to level ${e.level + 1}…`;
      if (e.queue.length) return `${ic('gear')}Training ${UNITS[e.queue[0].type].name}`;
      return `${ic('city')}Level ${e.level} ${e.capital ? 'capital' : 'city'} — earning credits`;
    }
    if (!e.built) {
      const has = g.units.some((u) => !u.dead && u.order && u.order.target === e);
      return has ? `${ic('build')}Under construction ${Math.round(e.progress * 100)}%` : `${ic('warn')}Waiting for an Engineer (${Math.round(e.progress * 100)}%)`;
    }
    if (e.queue.length) return `${ic('gear')}Training ${UNITS[e.queue[0].type].name}${e.queue.length > 1 ? ` (+${e.queue.length - 1} queued)` : ''}`;
    if (e.research) return `${ic('research')}Researching ${TECHS[e.research.key].name}`;
    if (e.def.produces) return `${ic('pause')}Idle — pick a unit to train below`;
    if (e.type === 'lab') return `${ic('pause')}Idle — open Research (F2)`;
    if (e.def.incC || e.def.incX) {
      const ok = !e.def.needsTerritory || g.mode !== 'territory' || g.terrOwner[g.centerTile(e)] === e.owner;
      return ok ? (e.def.incX ? `${ic('xenite')}Producing +${e.def.incX} Xenite/s` : `${ic('credits')}Producing +${e.def.incC} credits/s`) : `${ic('warn')}Stopped — it is outside your borders`;
    }
    return `${ic('check')}${esc(e.def.desc)}`;
  }

  // Nation rules: every city has its own unrest bar; at 100 it breaks away.
  function unrestRow(e) {
    const g = App.game;
    if (!g.nat || !e.isCity || e.owner < 0) return '';
    if (e.capital) return `<div class="unrest-row calm">${ic('star')}<span>Capital — never revolts</span></div>`;
    const u = e.unrest || 0, r = e.unrestRate || 0;
    const f = g.nat.unrestFactors(e);
    const tip = '<b>Unrest</b> — at 100 the city breaks away (sometimes as a new nation).<br>' + f.map(([l, v]) => `${esc(l)}: <b>${v > 0 ? '+' : ''}${v.toFixed(2)}/s</b>`).join('<br>');
    const colr = u > 70 ? 'var(--bad)' : u > 40 ? 'var(--warn)' : 'var(--good)';
    return `<div class="unrest-row" data-tip="${esc(tip)}"><span class="ulab">${ic('warn')}Unrest</span><span class="hpbar"><i style="width:${u}%;background:${colr}"></i></span><span class="uval">${Math.round(u)}<em class="${r > 0.01 ? 'bad' : r < -0.01 ? 'good' : ''}">${r > 0.01 ? '▲' : r < -0.01 ? '▼' : ''}${Math.abs(r) >= 0.01 ? Math.abs(r).toFixed(1) + '/s' : ''}</em></span></div>`;
  }
  const chip = (icon, label, val, cls = '') => `<span class="chip ${cls}">${ic(icon)}<em>${label}</em><b>${val}</b></span>`;

  function updateSelection() {
    const g = App.game, sel = App.input.selected();
    const el = $('#selection');
    const p0 = g.players[Math.max(0, g.humanId)];
    selActions = buildSelActions(sel);
    const sig = (g.humanDefeated ? 'X' : '') + Math.floor(p0.credits / 50) + '|' + App.input.mode + '|' + sel.map((e) => e.id + ':' + (e.cargo ? e.cargo.length : '') + Math.round(e.hp) + ':' + (e.queue ? e.queue.length + ':' + (e.queue[0] ? Math.round(e.queue[0].t) : '') : '') + (e.research ? Math.round(e.research.t) : '') + (e.upgrade ? Math.round(e.upgrade.t) : '') + (e.capture ? Math.round(e.capture.progress * 4) : '') + (e.order ? e.order.type + (e.target ? 1 : 0) : '') + (e.level || '') + e.owner + (e.built ? 1 : Math.round(e.progress * 100))).join(',');
    if (sig === selSig) return;
    selSig = sig;
    if (!sel.length) {
      el.innerHTML = g.humanId >= 0 && !g.humanDefeated ? `<div class="sel-empty"><div class="sel-empty-title">Nothing selected</div>
        ${isTouch() ? `<div class="tips"><span><kbd>Tap</kbd> a unit to select it · <kbd>Double-tap</kbd> selects all of that type</span><span><kbd>Hold</kbd> then drag to box-select, or use ${ic('target')} on the right</span><span><kbd>Tap</kbd> the ground to move, an enemy to attack</span><span><kbd>Drag</kbd> to move the camera · <kbd>Pinch</kbd> zoom · <kbd>Twist</kbd> rotate</span><span>Build &amp; train from the bar on the right ${ic('chevron', 'rot')}</span></div>` : `<div class="tips"><span><kbd>Drag</kbd> a box around your units to select them</span><span><kbd>Click</kbd> the ground to move, an enemy to attack</span>
        <span>Build &amp; train from the bar on the right ${ic('chevron', 'rot')}</span><span><kbd>Tab</kbd> selects your whole army</span><span><kbd>Z</kbd> deselects · <kbd>H</kbd> jumps home</span><span><kbd>WASD</kbd> move camera · <kbd>Q</kbd><kbd>E</kbd> rotate · <kbd>F1</kbd> help</span></div>`}</div>`
        : '<div class="sel-empty"><div class="sel-empty-title">Spectating</div><div class="tips"><span>Watch the war unfold with full vision.</span></div></div>';
      return;
    }
    if (sel.length > 1) {
      const groups = new Map();
      for (const e of sel) { const k = e.type; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
      const hp = sel.reduce((s, e) => s + e.hp, 0), max = sel.reduce((s, e) => s + e.maxHp, 0);
      const col = (e) => (e.owner >= 0 ? g.players[e.owner].color : NEUTRAL_COLOR);
      el.innerHTML = `<div class="sel-multi-head"><b>${sel.length} selected</b><span class="hpbar"><i style="width:${hp / max * 100}%"></i></span><span class="muted">Click a group to select only that type · Shift-click to remove it</span></div><div class="groups">` +
        [...groups.entries()].map(([type, list]) => {
          const dmg = list.some((e) => e.hp < e.maxHp * 0.5);
          return `<div class="grp ${dmg ? 'hurt' : ''}" data-type="${type}" data-tip="${esc(list[0].isCity ? 'Cities' : list[0].def.name)}"><img src="${Sprites.icon(type, col(list[0]), 40)}"><span class="gname">${SHORT[type] || (list[0].isCity ? 'City' : list[0].def.name)}</span><span class="gcnt">×${list.length}</span></div>`;
        }).join('') + '</div>';
      const mine = sel.every((e) => e.owner === g.humanId);
      const engs = sel.filter((e) => e.def.builder).length;
      const hint = !mine ? '' : engs === sel.length ? 'Engineers build everything and capture villages fast. Click a construction site to send them there.'
        : sel.some((e) => e.kind === 'building') ? 'Right-click the ground to set where new units gather.'
        : `Click the ground to move — they fight anything on the way · <kbd>Ctrl</kbd>+<kbd>1</kbd> saves this group`;
      if (hint) el.innerHTML += `<div class="sel-hint">${ic('info')}<span>${hint}</span></div>`;
      el.insertAdjacentHTML('beforeend', actionsHtml());
      return;
    }
    const e = sel[0];
    const col = e.owner >= 0 ? g.players[e.owner].color : NEUTRAL_COLOR;
    const mine = e.owner === g.humanId;
    const k = Math.max(0, e.hp / e.maxHp);
    const title = e.isCity ? `${esc(e.name)}${e.capital ? ' <span class="star">' + ic('star') + '</span>' : ''}` : esc(e.def.name);
    const ownerTag = mine ? '<span class="otag mine">Yours</span>' : e.owner < 0 ? '<span class="otag neutral">Neutral</span>' : `<span class="otag" style="border-color:${col};color:${col}">${esc(g.players[e.owner].name)}</span>`;
    let chips = '', side = '';
    if (e.kind === 'unit') {
      const w = e.def.weapon;
      if (w) chips += chip('sword', 'Damage', w.dmg) + chip('range', 'Range', w.range);
      chips += chip('shield', 'Armor', ARMOR_NAMES[e.def.armor]) + chip('speed', 'Speed', e.def.speed);
      if (e.def.capture) chips += chip('flag', 'Capture', e.def.capture + '×');
      if (e.kills) chips += chip('target', 'Kills', e.kills);
      if (e.vet) chips += chip('star', VETERANCY[e.vet][1], '+' + Math.round(VETERANCY[e.vet][2] * 100) + '% dmg', 'c');
      else if (e.def.weapon && mine) chips += chip('star', 'Next rank', (VETERANCY[1][0] - (e.kills || 0)) + ' kills');
      if (g.onWall(e)) chips += chip('shield', 'On the wall', '+1 range, −25% dmg', 'c');
      if (w) {
        const st = strengths(w);
        side = `<div class="matchup">${st.strong.length ? `<div class="good">${ic('check')}Strong vs ${st.strong.join(', ')}</div>` : ''}${st.weak.length ? `<div class="bad">${ic('warn')}Weak vs ${st.weak.join(', ')}</div>` : ''}${!w.air ? `<div class="bad">${ic('warn')}Can't hit aircraft</div>` : ''}</div>`;
      } else if (e.def.builder) side = e.naval ? `<div class="side-hint">Builds Offshore Oil Rigs on the glowing orange rings at sea, and Naval Mines.</div>` : `<div class="matchup"><div>${ic('build')}Builds structures — 3 pages of buildings</div><div>${ic('flag')}Captures villages 2× faster</div></div>`;
      else if (e.def.heal) side = `<div class="side-hint">${ic('peace')} Automatically heals the most injured friendly infantry nearby.</div>`;
      if (e.cargo) {
        const used = g.cargoUsed(e), cap = e.def.cargo.cap;
        side = `<div class="queue"><span class="qlabel">Aboard ${used}/${cap} — ${e.def.cargo.carries === 'inf' ? 'infantry only' : 'ground units'}</span><div class="qitems">${e.cargo.map((c) => `<div class="qitem" data-tip="${esc(c.def.name)}"><img src="${Sprites.icon(c.type, col, 38)}"></div>`).join('') || '<span class="muted" style="font-size:13px">Empty — select units and right-click this transport to board</span>'}</div></div>` + side;
      }
    } else if (e.isCity) {
      if (e.owner >= 0) {
        const lv = CITY.levels[e.level];
        chips += chip('credits', 'Income', '+' + (lv.income + (e.capital ? CITY.capitalIncome : 0)).toFixed(1) + '/s', 'c') + chip('pop', 'Supports', lv.pop + (e.capital ? CITY.capitalPop : 0)) + (g.mode === 'territory' ? chip('land', 'Borders', lv.radius) : chip('build', 'Build range', 8 + e.level)) + chip('star', 'Level', e.level + ' / 5');
      }
      if (e.capture.progress > 0) {
        const cp = g.players[e.capture.owner], need = e.owner < 0 ? 8 : 12;
        side = `<div class="capture"><span>${ic('flag')}Being captured by <b style="color:${cp ? cp.color : '#fff'}">${cp ? esc(cp.name) : '?'}</b></span><span class="hpbar"><i style="width:${e.capture.progress / need * 100}%;background:${cp ? cp.color : '#fff'}"></i></span></div>`;
      } else if (e.owner >= 0 && !mine && e.hp <= e.maxHp * 0.25) side = `<div class="capture bad">${ic('warn')}Weakened — infantry can capture it now!</div>`;
      else if (e.upgrade) side = `<div class="capture"><span>${ic('upgrade')}Growing — ${Math.ceil(e.upgrade.t)}s left</span><span class="hpbar"><i style="width:${(1 - e.upgrade.t / e.upgrade.total) * 100}%;background:var(--warn)"></i></span></div>`;
    } else if (e.def.weapon) {
      chips += chip('sword', 'Damage', e.def.weapon.dmg) + chip('range', 'Range', (g.weaponRange(e, e.def.weapon) / TILE).toFixed(1));
    } else if (e.def.popCap) chips += chip('pop', 'Population', '+' + e.def.popCap);
    if (mine && e.queue && e.queue.length) {
      side += '<div class="queue"><span class="qlabel">Queue — click to cancel</span><div class="qitems">' + e.queue.map((q, i) => `<div class="qitem" data-q="${i}" data-tip="Cancel ${UNITS[q.type].name} (refund)"><img src="${Sprites.icon(q.type, col, 38)}">${i === 0 ? `<div class="prog" style="width:${(1 - q.t / q.total) * 100}%"></div><span class="qt">${Math.ceil(q.t)}s</span>` : ''}</div>`).join('') + '</div></div>';
    }
    if (!side && mine) {
      const tips = {
        city: `Press <b>Grow</b> (<kbd>U</kbd>) for more income, population and defenses. Train units from the build bar — they come out of your buildings automatically.`,
        barracks: 'Train infantry here. Right-click the ground to set where new units gather.',
        factory: 'Build vehicles here. Tanks need Armored Warfare research.',
        hangar: 'Build aircraft here. They fly over water and mountains.',
        lab: 'Open Research (<kbd>F2</kbd>) to pick a technology.',
        extractor: 'Keeps mining while the crystal is inside your borders.',
        depot: 'Raises your population limit by 8.',
        turret: 'Shoots enemies in range automatically — ground and air.',
        plasmatower: 'Heavy defense tower. Shoots ground and air.',
        radar: 'Reveals a huge area — very useful in Fog of War.',
        admin: 'Seat of government: +3 cities before overextension, calms cities within 10 tiles, and counts like your capital for distance unrest.',
        ramp: 'Infantry walk up here onto your walls. Click a wall with infantry selected to send them up.',
        wall: 'Build a Ramp next to it so infantry can stand on top: they shoot further and take less damage.',
      };
      const t = !e.built ? 'Idle Engineers come and build this automatically. You can also select Engineers and click it.' : tips[e.type];
      if (t) side = `<div class="side-hint">${t}</div>`;
    } else if (!side && e.owner < 0) side = `<div class="side-hint">Move soldiers or Engineers next to this village and wait — it becomes yours. Enemy units nearby stop the capture.</div>`;
    else if (!side && e.owner >= 0 && !mine && e.isCity) side = `<div class="side-hint">${g.hostile(g.humanId, e.owner) ? 'Bombard it below 25% HP, then walk infantry in to capture it.' : 'You are not at war with them. Declare war in Diplomacy (F3) to attack.'}</div>`;
    if (e.research) side += `<div class="capture"><span>${ic('research')}${TECHS[e.research.key].name} — ${Math.ceil(e.research.t)}s</span><span class="hpbar"><i style="width:${(1 - e.research.t / e.research.total) * 100}%;background:var(--xenite)"></i></span></div>`;
    el.innerHTML = `<div class="sel-single">
      <div class="portrait" style="--pc:${col}"><img src="${Sprites.icon(e.type, col, 64)}">${e.isCity ? `<span class="lvl">Lv ${e.level}</span>` : ''}</div>
      <div class="sel-main">
        <div class="sel-name">${title}${ownerTag}</div>
        <div class="sel-status">${statusText(e)}</div>
        <div class="hp-row"><span class="hpbar big"><i style="width:${k * 100}%;background:${k > 0.6 ? 'var(--good)' : k > 0.25 ? 'var(--warn)' : 'var(--bad)'}"></i></span><span class="hptext">${Math.ceil(e.hp)} / ${Math.ceil(e.maxHp)}</span></div>
        ${unrestRow(e)}
        <div class="chips">${chips}</div>
      </div>
      <div class="sel-side">${side}</div></div>` + actionsHtml();
  }

  function actionsHtml() {
    if (!selActions.length) return '';
    return '<div class="sel-actions">' + selActions.map((a, i) => `<button class="sact ${a.primary ? 'primary' : ''}" data-act="${i}" ${a.disabled ? 'disabled' : ''} data-tip="${esc(a.title || '')}">${ic(a.icon)}<span>${a.label}</span>${a.cost ? `<em>${ic('credits')}${a.cost.c}${a.cost.x ? ' · ' + a.cost.x : ''}</em>` : ''}${a.key ? `<kbd>${a.key}</kbd>` : ''}</button>`).join('') + '</div>';
  }

  function onSelectionClick(ev) {
    const g = App.game, inp = App.input;
    const sa = ev.target.closest('.sact');
    if (sa) { const a = selActions[+sa.dataset.act]; if (a && !sa.disabled) { a.action(); selSig = null; hideTip(); } return; }
    const q = ev.target.closest('.qitem');
    if (q) { const e = inp.selected()[0]; if (e) g.cmdCancel(g.humanId, e.id, +q.dataset.q); selSig = ''; hideTip(); return; }
    const grp = ev.target.closest('.grp');
    if (grp) {
      const type = grp.dataset.type;
      if (ev.shiftKey) inp.setSelection(inp.selected().filter((e) => e.type !== type));
      else inp.setSelection(inp.selected().filter((e) => e.type === type));
      hideTip();
    }
  }

  // ================================================================ modals
  let lastModalHtml = '';
  function openModal(kind, html, refresh, pause) {
    modalKind = kind;
    lastModalHtml = '';
    $('#modal-box').onpointerdown = null;
    $('#modal-box').innerHTML = html;
    $('#modal-box').className = 'panel modal-' + kind;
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
    hideTip();
  }
  function isModalOpen() { return !!modalKind; }

  // ---------------------------------------------------------------- Select menu (` key)
  let selMenuOpen = false;
  function selectMenuOpen() { return selMenuOpen; }
  function toggleSelectMenu(force) {
    selMenuOpen = force === undefined ? !selMenuOpen : !!force;
    const el = $('#selmenu');
    el.classList.toggle('hidden', !selMenuOpen);
    $('#select-btn').classList.toggle('on', selMenuOpen);
    if (selMenuOpen) renderSelectMenu();
  }
  function renderSelectMenu() {
    const g = App.game, inp = App.input, me = g.humanId, el = $('#selmenu');
    if (!g || me < 0) return;
    const onScr = !!settings.selOnScreen;
    const row = (what, icon, label) => {
      const n = inp.matching(what, onScr).length;
      return `<button class="sm-item ${n ? '' : 'none'}" data-sel="${what}">${ic(icon)}<span>${label}</span><b>${n}</b></button>`;
    };
    let h = `<div class="sm-head">${ic('target')}<span>Select all</span><label class="sm-opt"><input type="checkbox" id="sm-onscreen" ${onScr ? 'checked' : ''}> Only on screen</label></div>`;
    h += '<div class="sm-cols"><div class="sm-col"><div class="sm-title">Units</div>';
    for (const gr of SELECT_GROUPS.filter((x) => x.kind === 'unit')) h += row(gr.id, gr.icon, gr.label);
    h += '</div><div class="sm-col"><div class="sm-title">Buildings</div>';
    for (const gr of SELECT_GROUPS.filter((x) => x.kind === 'building')) h += row(gr.id, gr.icon, gr.label);
    h += '</div></div>';
    // every type you own
    const ut = {}, bt = {};
    for (const u of g.units) if (!u.dead && !u.boarded && u.owner === me) ut[u.type] = (ut[u.type] || 0) + 1;
    for (const b of g.buildings) if (!b.dead && b.owner === me && !b.def.mine) { const t = b.isCity ? 'city' : b.type; bt[t] = (bt[t] || 0) + 1; }
    const col = g.players[me].color;
    const chipRow = (map, pre, names) => Object.keys(map).map((t) => `<button class="sm-type" data-sel="${pre}${t}" data-tip="All your ${esc(names(t))}"><img src="${Sprites.icon(t, col, 30)}"><b>${map[t]}</b></button>`).join('');
    if (Object.keys(ut).length) h += `<div class="sm-title">By unit type</div><div class="sm-types">${chipRow(ut, 'unit:', (t) => UNITS[t].name)}</div>`;
    if (Object.keys(bt).length) h += `<div class="sm-title">By building type</div><div class="sm-types">${chipRow(bt, 'bld:', (t) => (t === 'city' ? 'cities' : BUILDINGS[t].name))}</div>`;
    h += `<div class="sm-foot"><kbd>Shift</kbd>+click adds to the selection · <kbd>Ctrl</kbd>+<kbd>A</kbd> all units · <kbd>Tab</kbd> army</div>`;
    el.innerHTML = h;
    const btn = $('#select-btn').getBoundingClientRect();
    el.style.top = Math.round(btn.bottom + 6) + 'px';
    el.style.left = Math.round(Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, btn.left + btn.width / 2 - el.offsetWidth / 2))) + 'px';
  }
  function getModalKind() { return modalKind; }
  const closeBtn = (id) => `<button class="iconbtn" id="${id}" data-tip="Close (Esc)">${ic('close')}</button>`;

  function confirm(text, onYes, yesLabel = 'Confirm', danger = true) {
    openModal('confirm', `<h2>${ic('warn')} Are you sure?</h2><p class="confirm-text">${text}</p><div class="row-btns"><button class="btn" id="c-no">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="c-yes">${yesLabel}</button></div>`, null, true);
    $('#c-no').onclick = () => closeModal();
    $('#c-yes').onclick = () => { closeModal(); onYes(); };
  }

  function openPause() {
    openModal('pause', `<h2>${ic('pause')} Paused</h2><div class="mbuttons">
      <button class="btn big primary" id="p-resume">${ic('play')}Resume</button>
      <button class="btn big" id="p-settings">${ic('gear')}Settings</button>
      <button class="btn big" id="p-help">${ic('help')}How to Play</button>
      <button class="btn big danger" id="p-surrender">${ic('flag')}Surrender</button>
      <button class="btn big" id="p-quit">${ic('close')}Quit to Main Menu</button></div>`, null, true);
    $('#p-resume').onclick = closeModal;
    $('#p-settings').onclick = () => { closeModal(); openSettings(true); };
    $('#p-help').onclick = () => { closeModal(); openHelp(true); };
    const g = App.game;
    $('#p-surrender').disabled = !g || g.humanDefeated || g.over;
    $('#p-surrender').onclick = () => confirm('Surrender? Your cities will become neutral villages.', () => { App.game.humanSurrendered = true; App.game.surrender(App.game.humanId); }, 'Surrender');
    // once the game is decided (or you were knocked out and are only watching) the results are already saved
    $('#p-quit').onclick = () => (g && (g.over || g.humanDefeated) ? App.toMenu()
      : confirm('Quit to the main menu? This game will be lost.', () => App.toMenu(), 'Quit'));
    if (g && (g.over || g.humanDefeated)) $('#p-quit').innerHTML = ic('close') + 'End Game (results saved)';
  }

  function openSettings(inGame) {
    const row = (id, label, val, min, max, step) => `<div class="settings-row"><span>${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><span id="${id}-v" class="sv">${Math.round(val * 100)}%</span></div>`;
    const tog = (id, label, on, hint) => `<label class="settings-row toggle"><span>${label}<small>${hint}</small></span><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><i class="sw"></i></label>`;
    openModal('settings', `<h2>${ic('gear')} Settings ${closeBtn('s-x')}</h2>
      <h3 class="sect">Sound</h3>
      ${row('s-master', 'Master volume', settings.master, 0, 1, 0.05)}
      ${row('s-sfx', 'Battle sounds', settings.sfx, 0, 1, 0.05)}
      ${row('s-ui', 'Interface sounds', settings.ui, 0, 1, 0.05)}
      <h3 class="sect">Controls & display</h3>
      ${row('s-scroll', 'Scroll speed', settings.scrollSpeed, 0.4, 2.5, 0.1)}
      ${tog('s-left', 'Left-click gives orders', settings.leftCommand !== false, 'With units selected, left-click the ground or an enemy to command them (Mini Empires style). Right-click always works.')}
      ${tog('s-edge', 'Edge scrolling', settings.edgeScroll, 'Move the camera when the mouse touches the screen edge')}
      ${tog('s-shadows', 'Shadows', settings.shadows !== false, 'Turn off for better performance')}
      ${tog('s-shake', 'Screen shake & flashes', settings.shake !== false, 'Camera shake on explosions and screen flashes on big moments')}
      ${tog('s-bars', 'Always show health bars', settings.alwaysBars, 'Otherwise only damaged or selected units show them')}
      ${tog('s-guide', 'Show "Next steps" guide', settings.showGuide, 'Beginner checklist in the top-left corner')}
      <h3 class="sect">Career</h3>
      ${tog('s-unlock', 'Unlock all modes, maps & AI levels', Progress.profile.unlockAll, 'Skip the level requirements. Cosmetics still have to be earned; XP still counts.')}
      <div class="settings-row toggle"><span>Reset career<small>Start over at level 1: clears XP, stats, achievements and unlocks.</small></span><button class="btn small danger" id="s-reset">Reset</button></div>
      <div class="row-btns"><button class="btn primary" id="s-done">Done</button></div>`, null, inGame);
    const fill = (el) => el.style.setProperty('--fill', ((el.value - el.min) / (el.max - el.min) * 100) + '%');
    const bind = (id, key) => { const el = $('#' + id); fill(el); el.oninput = () => { fill(el); settings[key] = +el.value; $('#' + id + '-v').textContent = Math.round(el.value * 100) + '%'; saveSettings(); }; };
    bind('s-master', 'master'); bind('s-sfx', 'sfx'); bind('s-ui', 'ui'); bind('s-scroll', 'scrollSpeed');
    $('#s-edge').onchange = (e) => { settings.edgeScroll = e.target.checked; saveSettings(); };
    $('#s-left').onchange = (e) => { settings.leftCommand = e.target.checked; saveSettings(); };
    $('#s-shake').onchange = (e) => { settings.shake = e.target.checked; saveSettings(); if (App.renderer && !App.demo) App.renderer.shakeScale = settings.shake ? 1 : 0; };
    $('#s-bars').onchange = (e) => { settings.alwaysBars = e.target.checked; saveSettings(); };
    $('#s-shadows').onchange = (e) => { settings.shadows = e.target.checked; saveSettings(); };
    $('#s-guide').onchange = (e) => { settings.showGuide = e.target.checked; saveSettings(); guideSig = ''; };
    $('#s-unlock').onchange = (e) => { Progress.profile.unlockAll = e.target.checked; Progress.save(); };
    $('#s-reset').onclick = () => confirm('Reset your whole career? Level, XP, stats, achievements and unlocks will be lost.', () => { Progress.reset(); renderBadge(); flashHint('Career reset.'); }, 'Reset');
    $('#s-done').onclick = closeModal; $('#s-x').onclick = closeModal;
  }

  function openHelp(inGame) {
    const card = (icon, title, body) => `<div class="help-card"><div class="hc-ic">${ic(icon)}</div><div><h3>${title}</h3><p>${body}</p></div></div>`;
    openModal('help', `<h2>${ic('help')} How to Play ${closeBtn('h-close')}</h2><div class="help">
      <p class="help-intro"><b>GSCD — Glory, Supremacy, Conquest, Domination.</b> Grow your nation by capturing villages, growing cities, researching technology and outplaying rivals with diplomacy and force.</p>
      <div class="help-grid">
        ${card('credits', 'Earn resources', '<b class="c">Credits</b> come from your cities and from every peace treaty or alliance. <b class="x">Xenite</b> comes from Extractors built on purple crystals inside your borders.')}
        ${card('city', 'Grow your cities', 'Cities pay income and support your army. Click one and press <b>Grow</b> (<kbd>U</kbd>) — up to level 5. Select several (or all of them from the Select menu) and press <b>Grow all</b> to grow them together. You can build anywhere near your cities and buildings.')}
        ${card('flag', 'Capture villages', 'Drag a box around your soldiers, then click a grey village. They capture it by standing next to it. Enemy cities must be bombarded below 25% HP first.')}
        ${card('build', 'Build & train', 'Use the build bar at the bottom right. Click a building, then click where it goes — your nearest free Engineer goes and builds it. Train more Engineers at a city to build faster. Click a unit to train it at your nearest building.')}
        ${card('diplomacy', 'Make friends — or enemies', 'Everyone starts Neutral. Offer Peace for trade income, form Alliances to win together, or declare War. Breaking a treaty angers everyone.')}
 ${card('build', 'Walls & defenses', 'In the Defense tab, drag to build <b>Walls</b>; <b>Gates</b> let only you and allies through. Build a <b>Ramp</b> next to a wall and your infantry can stand on top (+1 range, less damage). Turrets, Missile Defense and hidden Mines guard your borders. Buildings below half health burn until repaired.')}
        ${card('diplomacy', 'Ships & transports', 'Build a <b>Harbor</b> on the coast for boats. Builder Boats claim offshore oil. Select units and click a Transporter, Helicopter or Barge to board; press <kbd>G</kbd> to unload.')}
        ${card('research', 'Research', 'Build a Research Lab and press <kbd>F2</kbd> to unlock tanks, aircraft, plasma weapons, Titan Walkers and Orbital Strikes.')}
        ${card('crown', 'Nation rules', 'When on (match setup), open Nation with <kbd>F4</kbd>: pick a government, set taxes, keep <b>stability</b> up (victories raise it) so the <b>unrest</b> of each city stays low (at 100 a city breaks away, sometimes as a new nation), move your capital, trade xenite on the world market and <b>Ascend</b> for permanent bonuses. In Diplomacy you can trade cities for peace and turn beaten rivals into <b>puppet states</b>.')}
      </div>
      <div class="help-cols"><div>
      ${isTouch() ? `<h3>Touch</h3>
      <table>
        <tr><td><kbd>Tap</kbd></td><td>Select · with units selected: move / attack / capture / board</td></tr>
        <tr><td><kbd>Double-tap</kbd></td><td>Select all of that type on screen</td></tr>
        <tr><td><kbd>Hold</kbd> + drag</td><td>Box-select (or turn on ${ic('target')} Box)</td></tr>
        <tr><td><kbd>Drag</kbd></td><td>Move the camera</td></tr>
        <tr><td><kbd>Pinch</kbd> · <kbd>Twist</kbd></td><td>Zoom · Rotate</td></tr>
        <tr><td>Building</td><td>Tap the build bar, then tap (or drag and lift) where it goes; drag a line for walls</td></tr>
        <tr><td>${ic('plus')} Add</td><td>Taps and boxes add to the selection, and you can place several buildings</td></tr>
        <tr><td>${ic('close')} · ${ic('city')} · ${ic('warn')}</td><td>Cancel / deselect · Capital · Last alert</td></tr>
        <tr><td>Minimap</td><td>Tap or drag to move the camera</td></tr>
      </table>` : ''}
      <h3>Mouse</h3>
      <table>
        <tr><td><kbd>Left-click</kbd> / drag</td><td>Select / box-select</td></tr>
        <tr><td><kbd>Left-click</kbd> (units selected)</td><td>Move / attack / capture / board</td></tr>
        <tr><td><kbd>Right-click</kbd></td><td>Same as above, or set a building's rally point</td></tr>
        <tr><td><kbd>Double-click</kbd></td><td>Select all of that type on screen</td></tr>
        <tr><td><kbd>Wheel</kbd></td><td>Zoom</td></tr>
        <tr><td><kbd>Middle-drag</kbd></td><td>Pan · with <kbd>Shift</kbd>: rotate</td></tr>
      </table></div><div>
      <h3>Keyboard</h3>
      <table>
        <tr><td><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / arrows</td><td>Move the camera</td></tr>
        <tr><td><kbd>Q</kbd> <kbd>E</kbd></td><td>Rotate the camera</td></tr>
        <tr><td><kbd>Z</kbd></td><td>Cancel / deselect</td></tr>
        <tr><td><kbd>U</kbd> · <kbd>G</kbd> · <kbd>Del</kbd></td><td>Grow city · Unload · Demolish</td></tr>
        <tr><td><kbd>Ctrl</kbd>+<kbd>1–9</kbd> / <kbd>1–9</kbd></td><td>Save / recall a group</td></tr>
        <tr><td><kbd>Tab</kbd> · <kbd>H</kbd> · <kbd>Space</kbd></td><td>Army · Capital · Last alert</td></tr>
        <tr><td><kbd>\`</kbd> · <kbd>Ctrl</kbd>+<kbd>A</kbd></td><td>Select menu (all units, infantry, air, cities, barracks…) · All units</td></tr>
        <tr><td><kbd>[ ]</kbd> · <kbd>Backspace</kbd></td><td>Rotate in steps · Reset camera</td></tr>
        <tr><td><kbd>F2</kbd> · <kbd>F3</kbd> · <kbd>F4</kbd></td><td>Research · Diplomacy · Nation</td></tr>
        <tr><td><kbd>P</kbd> · <kbd>Esc</kbd></td><td>Pause · Menu</td></tr>
      </table></div></div>
      <h3>Game modes</h3>
      <p>Borders only exist in <b>Territory</b> mode, where the land is split into hexagons. <b>Conquest</b>: capture every rival city. <b>Domination</b>: destroy every rival capital (their Core). <b>Territory</b>: your coalition holds the target share of land for 60 seconds. <b>Fog of War</b>: conquest where you only see what your forces see — build a Radar Array.</p>
      </div>`, null, inGame);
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
      let html = `<h2>${ic('research')} Research <span class="mh-sub">${labs.length ? `${labs.length} lab${labs.length > 1 ? 's' : ''} · <b class="${idle ? 'good' : ''}">${idle} free</b>` : '<b class="bad">No Research Lab</b>'} · <span class="c">${ic('credits')}<span id="r-cr"></span></span> <span class="x">${ic('xenite')}<span id="r-xn"></span></span></span>${closeBtn('r-close')}</h2>`;
      html += labs.length ? '<p class="mh-help">Click a technology to research it in a free lab. Each tier needs the one before it.</p>'
        : `<p class="mh-help warnbox">${ic('warn')}Build a Research Lab first: open <b>Economy</b> in the build bar and place one near a city.</p>`;
      html += '<div class="tech-tree">';
      for (let tier = 1; tier <= 4; tier++) {
        html += `<div class="tier"><h4>Tier ${tier}</h4>`;
        for (const [k, t] of Object.entries(TECHS)) {
          if (t.tier !== tier || (t.nation && !g.nat)) continue;
          const done = p.techs.has(k), busy = p.researching.has(k);
          const reqOk = t.req.every((r) => p.techs.has(r));
          const lab = labs.find((l) => l.research && l.research.key === k);
          const afford = g.canAfford(me, t.cost);
          const cls = done ? 'done' : busy ? 'busy' : !reqOk ? 'locked' : afford && idle ? 'ready' : '';
          html += `<div class="tech ${cls}" data-tech="${k}"><div class="tech-top"><b>${t.name}</b>${done ? `<span class="tstate good">${ic('check')}Done</span>` : busy ? '<span class="tstate">Researching…</span>' : ''}</div><small>${t.desc}</small>`;
          if (!done) html += `<div class="tc"><span class="c ${p.credits < t.cost.c ? 'short' : ''}">${ic('credits')}${t.cost.c}</span>${t.cost.x ? `<span class="x ${p.xenite < t.cost.x ? 'short' : ''}">${ic('xenite')}${t.cost.x}</span>` : ''}<span class="tm">${ic('clock')}${t.time}s</span></div>`;
          if (!reqOk && !done) html += `<div class="req">${ic('warn')}Needs ${t.req.filter((r) => !p.techs.has(r)).map((r) => TECHS[r].name).join(' + ')}</div>`;
          if (lab) html += `<div class="tprog" data-lab="${lab.id}"></div>`;
          html += '</div>';
        }
        html += '</div>';
      }
      html += '</div>';
      if (html !== lastModalHtml) { lastModalHtml = html; $('#modal-box').innerHTML = html; $('#r-close').onclick = closeModal; }
      if ($('#r-cr')) { $('#r-cr').textContent = Util.fmt(p.credits); $('#r-xn').textContent = Util.fmt(p.xenite); }
      document.querySelectorAll('#modal-box .tprog[data-lab]').forEach((el) => { const l = g.ent(+el.dataset.lab); if (l && l.research) el.style.width = (1 - l.research.t / l.research.total) * 100 + '%'; });
    };
    openModal('research', '', render, false);
    render();
    $('#modal-box').onpointerdown = (e) => {
      if (e.button !== 0) return;
      const t = e.target.closest('[data-tech]');
      if (!t || t.classList.contains('done')) return;
      const me = g.humanId;
      const lab = g.buildings.find((b) => !b.dead && b.owner === me && b.type === 'lab' && b.built && !b.research);
      if (!lab) { flashHint(g.buildings.some((b) => !b.dead && b.owner === me && b.type === 'lab') ? 'All labs are busy — build another or wait' : 'Build a Research Lab first'); Sound.play('error'); return; }
      const r = g.cmdResearch(me, lab.id, t.dataset.tech);
      if (!r.ok) { flashHint(r.reason); Sound.play('error'); } else Sound.play('build');
      render();
    };
  }

  // ---------------------------------------------------------------- nation (Nation rules)
  function sparkline(vals, w = 150, h = 34) {
    const lo0 = Math.min(...vals), hi0 = Math.max(...vals), mid = (lo0 + hi0) / 2, half = Math.max(0.4, (hi0 - lo0) / 2);
    const pts = vals.map((v, i) => `${(i / Math.max(1, vals.length - 1) * w).toFixed(1)},${(h / 2 - (v - mid) / half * (h / 2 - 3)).toFixed(1)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}"/></svg>`;
  }

  function openNation() {
    const g = App.game;
    if (!g || g.humanId < 0) return;
    if (!g.nat) { flashHint('Nation rules are off in this match'); return; }
    const render = () => {
      const me = g.humanId, p = g.players[me], n = p.nat, nat = g.nat, gv = GOVS[n.gov];
      const sc = n.stab >= 60 ? 'good' : n.stab >= 35 ? 'warn' : 'bad';
      let html = `<h2>${ic('crown')} ${esc(p.name)} <span class="mh-sub">${gv.name}${n.overlord >= 0 ? ` · puppet of <b style="color:${g.players[n.overlord].color}">${esc(g.players[n.overlord].name)}</b>` : ''}${nat.puppetsOf(me).length ? ` · ${nat.puppetsOf(me).length} puppet state${nat.puppetsOf(me).length > 1 ? 's' : ''}` : ''}</span>${closeBtn('n-close')}</h2>`;
      html += '<div class="nat-grid">';
      // stability
      html += `<section class="nat-card"><h3 class="sect">${ic('shield')} Stability</h3>
        <div class="stab-meter ${sc}"><i style="width:${Math.round(n.stab)}%"></i><span class="tgt" style="left:${Math.round(n.target)}%" data-tip="Where stability is heading"></span><span class="rv" style="left:${NATION.revoltBelow}%"></span></div>
        <div class="stab-nums"><b class="${sc}">${Math.round(n.stab)}</b><small>heading to <b>${Math.round(n.target)}</b> · credit income ×${nat.stabIncome(me).toFixed(2)}</small></div>
        <ul class="factors">${n.factors.map(([l, v]) => `<li><span>${esc(l)}</span><b class="${v > 0 ? 'good' : v < 0 ? 'bad' : ''}">${v > 0 ? '+' : ''}${v}</b></li>`).join('')}</ul>
        ${(() => {
          const lim = nat.cityLimit(me), ac = nat.adminCenters(me).length, over = Math.max(0, p.cities - lim);
          const parts = [`base ${NATION.cityLimit}`];
          if (ac) parts.push(`${ac} Administration Center${ac > 1 ? 's' : ''} +${ac * NATION.adminCities}`);
          if (g.has(me, 'administration')) parts.push(`Administration research +${NATION.techCities}`);
          if (gv.cities) parts.push(`${gv.name} +${gv.cities}`);
          return `<div class="empire ${over ? 'bad' : ''}"><b>${ic('city')}Empire: ${p.cities} / ${lim} cities</b>${over ? ` <span class="bad">over by ${over} (−${Math.min(15, over)} stability)</span>` : ''}<small>Limit: ${parts.join(' · ')}. Raise it with Administration Centers (+${NATION.adminCities} each, Economy tab), the Administration research (+${NATION.techCities}) or the Dominion government (+4).</small></div>`;
        })()}
        ${n.stab < NATION.revoltBelow ? `<p class="mh-help warnbox">${ic('warn')}Stability is very low: every city's unrest is climbing fast. Garrison them or lower taxes.</p>` : `<p class="hint-s">Victories (kills, captures, beaten rivals) raise stability and fade slowly. War exhaustion grows while you fight and fades in peace. Stability above ~52 calms your cities' unrest; below it, unrest grows.</p>`}
        ${n.tribute ? `<p class="hint-s">Paying ${ic('credits')}${n.tribute.toFixed(1)}/s tribute to your overlord.</p>` : ''}</section>`;
      // taxes + capital
      const cap = nat.capitalOf(me), cd = nat.capitalCooldown(me), cost = nat.capitalCost(me);
      html += `<section class="nat-card"><h3 class="sect">${ic('credits')} Taxes</h3>
        <div class="seg">${TAXES.map((t, i) => `<button class="segb ${i === n.tax ? 'on' : ''}" data-tax="${i}">${t.name}</button>`).join('')}</div>
        <p class="hint-s">Credit income ×${TAXES[n.tax].inc} · stability ${TAXES[n.tax].stab > 0 ? '+' : ''}${TAXES[n.tax].stab}</p>
        <h3 class="sect">${ic('star')} Capital</h3>
        <p class="hint-s">${cap ? `<b>${esc(cap.name)}</b> · level ${cap.level}${gv.capInc ? ` · +${gv.capInc} credits/s (${gv.name})` : ''}` : `<b class="bad">No capital</b> — −15 stability until you name one.`}</p>`;
      if (g.mode === 'domination') html += '<p class="hint-s">In Domination your capital is your Core and cannot move.</p>';
      else {
        const cities = g.buildings.filter((b) => !b.dead && b.isCity && b.owner === me && !b.capital).sort((a, b) => b.level - a.level);
        html += cities.length ? `<div class="cap-list">${cities.slice(0, 12).map((c) => `<button class="btn small" data-cap="${c.id}" ${cd > 0 || p.credits < cost ? 'disabled' : ''}>${ic('star')}${esc(c.name)}<em>Lv ${c.level}</em></button>`).join('')}</div>
          <p class="hint-s">Make another city your capital for ${ic('credits')}${cost}${cap ? ' (−5 stability)' : ''}${cd > 0 ? ` · ready in ${Math.ceil(cd)}s` : ''}.</p>` : '<p class="hint-s">Capture more cities to be able to move your capital.</p>';
      }
      html += '</section>';
      // per-city unrest
      const restless = g.buildings.filter((b) => !b.dead && b.isCity && b.owner === me && !b.capital).sort((a, b) => (b.unrest || 0) - (a.unrest || 0));
      if (restless.length) {
        html += `<section class="nat-card"><h3 class="sect">${ic('warn')} City unrest</h3><ul class="factors unrest-list">${restless.slice(0, 8).map((c) => {
          const u = c.unrest || 0, r = c.unrestRate || 0, cls = u > 70 ? 'bad' : u > 40 ? 'warn' : 'good';
          return `<li data-city="${c.id}" data-tip="Click to look at ${esc(c.name)}"><span>${esc(c.name)}</span><span class="hpbar"><i style="width:${u}%;background:var(--${cls})"></i></span><b class="${cls}">${Math.round(u)}${r > 0.01 ? ' ▲' : r < -0.01 ? ' ▼' : ''}</b></li>`;
        }).join('')}</ul>
        <p class="hint-s">At 100 unrest a city breaks away — as a free village, or sometimes as a new nation at war with you. Troops nearby, Hospitals, Administration Centers, Festivals (city action) and high stability calm it; recent conquest, distance from your capital or nearest Administration Center, and sieges stir it up.</p></section>`;
      }
      // market
      const m = nat.market, trend = m.hist.length > 1 ? m.price - m.hist[Math.max(0, m.hist.length - 7)] : 0;
      const mbtn = (kind, a) => { const q = nat.quote(kind, a), ok = kind === 'buy' ? p.credits >= q : p.xenite >= a; return `<button class="btn small" data-${kind}="${a}" ${ok ? '' : 'disabled'}>${ic('xenite')}${a}<em>${kind === 'buy' ? '−' : '+'}${q} ${ic('credits')}</em></button>`; };
      html += `<section class="nat-card"><h3 class="sect">${ic('xenite')} World market</h3>
        <div class="mk-price"><div><b>${m.price.toFixed(2)}</b><span class="${trend > 0.05 ? 'good' : trend < -0.05 ? 'bad' : ''}">${trend > 0.05 ? '▲' : trend < -0.05 ? '▼' : '■'}</span><small>credits per xenite</small></div>${sparkline(m.hist)}</div>
        <div class="mk-row"><span>Buy</span>${mbtn('buy', 50)}${mbtn('buy', 200)}</div>
        <div class="mk-row"><span>Sell</span>${mbtn('sell', 50)}${mbtn('sell', 200)}</div>
        <p class="hint-s">Every nation trades here: buying pushes the price up, selling pushes it down. It drifts back over time.</p></section>`;
      // government
      const gcd = nat.govCooldown(me);
      html += `<section class="nat-card span3"><h3 class="sect">${ic('hexa')} Government <small>${gcd > 0 ? `can change again in ${Math.ceil(gcd)}s` : 'changing costs 15 stability'}</small></h3><div class="gov-list">${GOV_KEYS.map((k) => {
        const G = GOVS[k], on = k === n.gov;
        return `<div class="gov ${on ? 'on' : ''} ${!on && gcd > 0 ? 'cool' : ''}" data-gov="${k}"><div class="gov-h">${ic(G.icon)}<b>${G.name}</b>${on ? `<span class="tstate good">${ic('check')}Current</span>` : ''}</div><small>${G.desc}</small><ul>${G.fx.map((f) => `<li>${f}</li>`).join('')}</ul></div>`;
      }).join('')}</div></section>`;
      // ascensions
      html += `<section class="nat-card span3"><h3 class="sect">${ic('crown')} Ascensions <small>reach a goal to re-form your nation for a permanent bonus</small></h3>${n.overlord >= 0 ? `<p class="mh-help warnbox">${ic('warn')}Puppet states cannot ascend. Declare independence in Diplomacy first.</p>` : ''}<div class="asc-list">${nat.ascensions.map((a) => {
        const done = n.asc.includes(a.id), [v, nn] = nat.ascProgress(me, a), ready = nat.canAscend(me, a.id);
        return `<div class="asc ${done ? 'done' : ready ? 'ready' : ''} ${a.region ? 'region' : ''}"><div class="asc-h">${ic(a.region ? 'land' : 'crown')}<b>${esc(a.name)}</b></div><small>${esc(a.goal)}</small><em>${esc(a.fx)}</em>
          <div class="ap"><i style="width:${Math.round(v / nn * 100)}%"></i></div><div class="asc-f">${done ? `<span class="tstate good">${ic('check')}Ascended</span>` : ready ? `<button class="btn small primary" data-asc="${a.id}">${ic('crown')}Ascend</button>` : `<span>${v} / ${nn}</span>`}</div></div>`;
      }).join('')}</div></section>`;
      html += '</div>';
      if (html === lastModalHtml) return;
      lastModalHtml = html;
      const sc0 = $('#modal-box').scrollTop;
      $('#modal-box').innerHTML = html;
      $('#modal-box').scrollTop = sc0;
      $('#n-close').onclick = closeModal;
      injectIcons($('#modal-box'));
    };
    openModal('nation', '', render, false);
    render();
    $('#modal-box').onpointerdown = (e) => {
      if (e.button !== 0) return;
      const me = g.humanId, nat = g.nat, b = e.target.closest('[data-tax],[data-cap],[data-buy],[data-sell],[data-gov],[data-asc],[data-city]');
      if (!b || b.disabled || !g.players[me].alive) return;
      if (b.dataset.city) { const c = g.ent(+b.dataset.city); if (c && !c.dead) { closeModal(); App.renderer.centerOn(c.x, c.y); App.input.setSelection([c]); } return; }
      const d = b.dataset;
      if (d.tax != null) { nat.setTax(me, +d.tax); Sound.play('click'); }
      else if (d.cap) { const r = nat.moveCapital(me, +d.cap); if (!r.ok) { flashHint(r.reason); Sound.play('error'); } else Sound.play('complete'); }
      else if (d.buy || d.sell) { const r = nat.trade(me, d.buy ? 'buy' : 'sell', +(d.buy || d.sell)); if (!r.ok) { flashHint(r.reason); Sound.play('error'); } else Sound.play('click'); }
      else if (d.gov) {
        if (d.gov === g.players[me].nat.gov) return;
        if (nat.govCooldown(me) > 0) { flashHint(`You can change government again in ${Math.ceil(nat.govCooldown(me))}s`); Sound.play('error'); return; }
        const G = GOVS[d.gov];
        confirm(`Become a <b>${G.name}</b>?<br><br>${G.fx.join(' · ')}<br><br>${ic('warn')} The transition costs 15 stability, and you can't change again for ${NATION.govCooldown / 60} minutes.`, () => { nat.setGov(me, d.gov); openNation(); }, 'Change government', false);
        return;
      } else if (d.asc) { if (nat.ascend(me, d.asc)) Sound.play('research'); }
      render();
    };
  }

  // ---------------------------------------------------------------- diplomacy
  function opinionLabel(v) { return v < -40 ? 'Hostile' : v < -10 ? 'Unfriendly' : v < 25 ? 'Neutral' : v < 60 ? 'Friendly' : 'Loyal'; }

  // Nation rules: peace terms, city gifts and puppet controls for one nation row.
  const dipSel = {};
  function cityOpts(g, owner, key) {
    const cs = g.buildings.filter((b) => !b.dead && b.isCity && b.owner === owner && g.dip.cityTradable(b.id, owner)).sort((a, b) => b.level - a.level);
    if (!cs.some((c) => c.id === dipSel[key])) dipSel[key] = cs.length ? cs[0].id : 0;
    return cs.length ? `<select data-sel="${key}">${cs.map((c) => `<option value="${c.id}" ${c.id === dipSel[key] ? 'selected' : ''}>${esc(c.name)} (Lv ${c.level})</option>`).join('')}</select>` : '';
  }
  function natActs(p, r) {
    const g = App.game, me = g.humanId, dip = g.dip, nat = g.nat;
    let h = '';
    if (nat.lordOf(p.id) === me) h += `<button class="btn small" data-d="release" data-p="${p.id}" data-tip="Free them: they become a normal nation at peace with you">Release puppet</button>`;
    if (nat.lordOf(me) === p.id) h += `<button class="btn small danger" data-d="indep" data-p="${p.id}" ${dip.peaceLocked() ? 'disabled data-tip="Not allowed during the peace period"' : ''}>${ic('war')}Declare independence</button>`;
    if (r === 'war' && dip.canPropose(me, p.id, 'peace')) {
      const cd = dip.proposalCooldown(me, p.id) > 0 ? 'disabled data-tip="Wait a little before asking again"' : '';
      const mine = cityOpts(g, me, 'give' + p.id), theirs = cityOpts(g, p.id, 'take' + p.id);
      h += '<div class="terms"><span class="terms-l">Peace terms</span>';
      if (mine) h += `<span class="term">${mine}<button class="btn small" data-d="pgive" data-p="${p.id}" ${cd} data-tip="Offer peace and hand them this city">Peace + give city</button></span>`;
      if (theirs) h += `<span class="term">${theirs}<button class="btn small" data-d="ptake" data-p="${p.id}" ${cd} data-tip="Peace only if they hand you this city. They accept when they are losing.">Demand city</button></span>`;
      h += `<button class="btn small" data-d="ppuppet" data-p="${p.id}" ${cd} data-tip="Peace only if they become your puppet state: they follow your wars and pay you 20% of their credit income. They accept only when badly beaten.">${ic('crown')}Demand puppet</button></div>`;
    } else if (r !== 'war' && p.alive && !nat.isPuppet(me)) {
      const mine = cityOpts(g, me, 'gift' + p.id), pup = nat.lordOf(p.id) === me;
      if (mine) h += `<span class="term gift">${mine}<button class="btn small" data-d="gcity" data-p="${p.id}" data-tip="${pup ? 'Hand this city to your puppet: they still pay you 20% of their income as tribute, and fight your wars' : 'Hand this city over for free — they will like you much more'}">${pup ? 'Gift to puppet' : 'Gift city'}</button></span>`;
    }
    return h;
  }

  function openDiplomacy() {
    const g = App.game;
    if (!g) return;
    const REL_IC = { war: 'war', peace: 'peace', alliance: 'alliance', neutral: 'neutral', self: 'star' };
    const render = () => {
      const me = g.humanId, dip = g.dip;
      const myP = me >= 0 ? g.players[me].power + 1 : 1;
      let html = `<h2>${ic('diplomacy')} Diplomacy ${closeBtn('d-close')}</h2>`;
      html += `<div class="rel-legend"><span class="rel war">${ic('war')}War</span> units fight <span class="rel neutral">${ic('neutral')}Neutral</span> no fighting, no trade <span class="rel peace">${ic('peace')}Peace</span> +0.6 credits/s trade <span class="rel alliance">${ic('alliance')}Alliance</span> shared vision &amp; victory</div>`;
      if (dip.peaceLocked()) html += `<p class="mh-help calmbox">${ic('peace')}Peace period: war can't be declared yet (see the timer at the top of the screen).</p>`;
      html += '<div class="nations">';
      for (const p of g.players) {
        if (p.id === me || p.dormant) continue;
        const r = me >= 0 ? dip.get(me, p.id) : 'neutral';
        const op = me >= 0 ? dip.op(p.id, me) : 0;
        const ratio = p.power / myP;
        const strength = ratio > 2 ? 'Much stronger' : ratio > 1.3 ? 'Stronger' : ratio > 0.77 ? 'Equal' : ratio > 0.45 ? 'Weaker' : 'Much weaker';
        let acts = '';
        const nat = g.nat;
        if (me >= 0 && p.alive && g.players[me].alive) {
          const cd = dip.proposalCooldown(me, p.id);
          const dis = cd > 0 ? 'disabled data-tip="Wait a little before asking again"' : '';
          if (dip.canPropose(me, p.id, 'peace')) acts += `<button class="btn small" data-d="peace" data-p="${p.id}" ${dis}>${ic('peace')}Offer Peace</button>`;
          if (dip.canPropose(me, p.id, 'alliance')) acts += `<button class="btn small good" data-d="alliance" data-p="${p.id}" ${dis}>${ic('alliance')}Offer Alliance</button>`;
          if (r === 'alliance') acts += `<button class="btn small" data-d="break" data-p="${p.id}">End Alliance</button>`;
          const warTip = dip.peaceLocked() ? 'Not allowed during the peace period' : nat && nat.isPuppet(me) ? 'Your overlord decides war and peace' : nat && nat.lordOf(p.id) === me ? 'Release your puppet first' : 'Not possible right now';
          if (r !== 'war' && !(nat && nat.lordOf(me) === p.id)) acts += `<button class="btn small danger" data-d="war" data-p="${p.id}" ${dip.canDeclareWar(me, p.id) ? '' : `disabled data-tip="${warTip}"`}>${ic('war')}Declare War</button>`;
          if (nat) acts += natActs(p, r);
          acts += `<span class="gifts"><button class="btn small" data-d="tc" data-p="${p.id}" data-tip="Gift 100 credits — improves their opinion of you">${ic('credits')}100</button><button class="btn small" data-d="tx" data-p="${p.id}" data-tip="Gift 50 xenite — improves their opinion of you">${ic('xenite')}50</button></span>`;
        }
        const opw = Math.round(Math.abs(op) / 2), opl = op >= 0 ? 50 : 50 - opw;
        html += `<div class="nation ${p.alive ? '' : 'dead'}" style="--pc:${p.color}">
          <div class="n-id"><span class="n-color"></span><div><b>${esc(p.name)}</b><small>${p.isHuman ? 'Human' : 'AI · ' + AI_DIFF[p.difficulty].label} · ${p.cities} cities · ${p.alive ? strength : 'Eliminated'}${g.nat && p.alive ? ` · ${GOVS[p.nat.gov].name}${p.nat.overlord === me ? ' · <b class="good">your puppet</b>' : p.nat.overlord >= 0 ? ` · puppet of ${esc(g.players[p.nat.overlord].name)}` : ''}` : ''}</small></div></div>
          <span class="rel ${r}">${ic(REL_IC[r])}${p.alive ? REL_LABEL[r] : 'Out'}</span>
          <div class="n-op" data-tip="How much they like you. Gifts, peace and shared enemies raise it; attacks and broken treaties lower it."><small>Opinion of you</small><span class="opbar"><i style="left:${opl}%;width:${opw}%;background:${op >= 0 ? 'var(--good)' : 'var(--bad)'}"></i></span><em>${opinionLabel(op)}</em></div>
          <div class="n-acts">${acts}</div></div>`;
      }
      html += '</div>';
      html += '<details class="world"><summary>World relations — who is at war with whom</summary><table class="matrix"><tr><th></th>';
      const real = g.players.filter((p) => !p.dormant);
      for (const p of real) html += `<th><span style="color:${p.color}">■</span></th>`;
      html += '</tr>';
      for (const a of real) {
        html += `<tr><th class="mname"><span style="color:${a.color}">■</span> ${esc(a.name)}</th>`;
        for (const b of real) {
          if (a.id === b.id) { html += '<td>—</td>'; continue; }
          const r = dip.get(a.id, b.id);
          html += `<td class="m-${r}" data-tip="${esc(a.name)} – ${esc(b.name)}: ${REL_LABEL[r]}">${!a.alive || !b.alive ? '·' : r === 'war' ? '⚔' : r === 'alliance' ? '★' : r === 'peace' ? '♥' : ''}</td>`;
        }
        html += '</tr>';
      }
      html += '</table></details>';
      if (html === lastModalHtml) return;
      lastModalHtml = html;
      const det = $('#modal-box details.world'), open = det && det.open;
      $('#modal-box').innerHTML = html;
      if (open) $('#modal-box details.world').open = true;
      $('#d-close').onclick = closeModal;
      injectIcons($('#modal-box'));
    };
    openModal('diplomacy', '', render, false);
    render();
    $('#modal-box').onchange = (e) => { const sel = e.target.closest('[data-sel]'); if (sel) dipSel[sel.dataset.sel] = +sel.value; };
    $('#modal-box').onpointerdown = (e) => {
      if (e.button !== 0) return;
      const b = e.target.closest('[data-d]');
      if (!b || b.disabled) return;
      const me = g.humanId, other = +b.dataset.p, d = b.dataset.d, dip = g.dip, name = g.players[other].name;
      if (d === 'peace' || d === 'alliance') {
        const r = dip.propose(me, other, d);
        if (r === 'accepted') note(`${name} accepted your ${d === 'peace' ? 'peace treaty' : 'alliance'}!`, 'good');
        else if (r === 'pending') note(`Offer sent to ${name}.`, 'info');
        else if (r === 'cooldown') flashHint('Wait before asking again.');
      } else if (d === 'war') {
        const rel = dip.get(me, other);
        confirm(rel === 'neutral' ? `Declare war on <b>${esc(name)}</b>? Your units will start fighting theirs.` : `Break your ${rel === 'alliance' ? 'alliance' : 'peace treaty'} with <b>${esc(name)}</b> and declare war? <br><br>${ic('warn')} Every nation will trust you less.`, () => { dip.declareWar(me, other); openDiplomacy(); }, 'Declare War');
        return;
      } else if (d === 'break') dip.breakAlliance(me, other);
      else if (d === 'pgive' || d === 'ptake' || d === 'ppuppet') {
        const terms = d === 'pgive' ? { give: dipSel['give' + other] } : d === 'ptake' ? { take: dipSel['take' + other] } : { puppet: 1 };
        const r = dip.propose(me, other, 'peace', terms);
        if (r === 'accepted') note(`${name} accepted your peace terms!`, 'good');
        else if (r === 'pending') note(`Terms sent to ${name}.`, 'info');
        else if (r === 'cooldown') flashHint('Wait before asking again.');
        else if (r === 'invalid') { flashHint('Those terms are not possible right now'); Sound.play('error'); }
      } else if (d === 'gcity') {
        const c = g.ent(dipSel['gift' + other]);
        if (c) { confirm(`Give <b>${esc(c.name)}</b> (level ${c.level}) to <b>${esc(name)}</b> for free?`, () => { if (!dip.giftCity(me, other, c.id)) flashHint('Cannot gift that city'); openDiplomacy(); }, 'Gift city', false); return; }
      } else if (d === 'release') g.nat.release(me, other);
      else if (d === 'indep') { confirm(`Declare independence from <b>${esc(name)}</b>? You will be at <b>war</b> with your former overlord.`, () => { g.nat.independence(me); openDiplomacy(); }, 'Declare independence'); return; }
      else if (d === 'tc') { if (!dip.tribute(me, other, 100, 0)) { flashHint('Not enough credits'); Sound.play('error'); } }
      else if (d === 'tx') { if (!dip.tribute(me, other, 0, 50)) { flashHint('Not enough xenite'); Sound.play('error'); } }
      render();
    };
  }

  // ---------------------------------------------------------------- end screens
  function statsTable() {
    const g = App.game;
    let h = '<table class="stats-table"><tr><th>Nation</th><th>Result</th><th>Most cities</th><th>Captured</th><th>Kills</th><th>Losses</th><th>Most land</th><th>Credits earned</th></tr>';
    const ps = g.players.filter((p) => !p.dormant).sort((a, b) => (b.alive - a.alive) || (b.eliminatedAt - a.eliminatedAt) || (b.cities - a.cities));
    for (const p of ps) {
      const st = g.winners && g.winners.includes(p.id) ? '<span class="good">Victorious</span>' : p.alive ? 'Survived' : `<span class="muted">Out at ${Util.fmtTime(p.eliminatedAt)}</span>`;
      h += `<tr class="${p.id === g.humanId ? 'me' : ''}"><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td><td>${st}</td><td>${p.stats.peakCities}</td><td>${p.stats.captured}</td><td>${p.stats.kills}</td><td>${p.stats.losses}</td><td>${(p.stats.peakTerr * 100).toFixed(1)}%</td><td>${Util.fmt(p.stats.earnedC)}</td></tr>`;
    }
    return h + '</table>';
  }

  function openEnd(e) {
    const g = App.game;
    const win = e.humanWon;
    const names = e.winners.map((id) => g.players[id].name).join(', ');
    const reason = { conquest: 'by conquest', alliance: 'as an alliance', territory: 'by holding the land' }[e.reason] || '';
    openModal('end', `<div class="end-title ${win ? 'win' : 'lose'}">${win ? 'VICTORY' : 'DEFEAT'}</div>
      <div class="end-sub">${esc(names)} won ${reason} after ${Util.fmtTime(g.time)}.</div>${reportHtml(g)}${statsTable()}
      <div class="row-btns"><button class="btn" id="e-career">${ic('star')}Career</button><span class="spacer"></span><button class="btn" id="e-watch">Keep Watching</button><button class="btn primary" id="e-menu">Main Menu</button></div>`, null, true);
    endButtons();
  }

  function openDefeated() {
    if (modalKind === 'end') return;
    const g = App.game;
    openModal('end', `<div class="end-title lose">${g.humanSurrendered ? 'SURRENDERED' : 'DEFEATED'}</div><div class="end-sub">Your nation has fallen. You can keep watching with full vision.</div>${reportHtml(g)}${statsTable()}
      <div class="row-btns"><button class="btn" id="e-career">${ic('star')}Career</button><span class="spacer"></span><button class="btn" id="e-watch">Spectate</button><button class="btn primary" id="e-menu">Main Menu</button></div>`, null, true);
    endButtons();
  }

  function endButtons() {
    $('#e-watch').onclick = closeModal;
    $('#e-menu').onclick = () => App.toMenu();
    $('#e-career').onclick = () => openCareer('overview', true);
    // animate the XP bar from where it was to where it is now
    const bar = $('#modal-box .xp-level .xpbar i');
    if (bar) requestAnimationFrame(() => setTimeout(() => { bar.style.width = bar.dataset.to; }, 120));
  }

  // ================================================================ career / progression
  function recordCareer(g) {
    if (!g || g.humanId < 0 || g.progressReport) return;
    g.progressReport = Progress.recordMatch(g, g.humanSurrendered);
  }

  function xpBar(frac, to) {
    return `<div class="xpbar"><i style="width:${(frac * 100).toFixed(1)}%" ${to !== undefined ? `data-to="${(to * 100).toFixed(1)}%"` : ''}></i></div>`;
  }

  // XP gained, level progress, achievements and unlocks — shown once at the end of a match
  function reportHtml(g) {
    const r = g.progressReport;
    if (!r || g.reportShown) return '';
    g.reportShown = true;
    const achXp = r.earned.reduce((a, x) => a + x.xp, 0);
    const lpBefore = Progress.levelProgress(r.xpBefore), lp = Progress.levelProgress();
    const up = r.after > r.before;
    let h = '<div class="xp-report"><div class="xp-lines">';
    for (const [label, v] of r.xb.lines) h += `<div><span>${esc(label)}</span><b>+${v}</b></div>`;
    h += `<div class="xp-mult"><span>${r.m.surrendered ? 'Difficulty bonus, halved for surrendering' : 'Difficulty &amp; nations bonus'}</span><b>×${r.xb.mult.toFixed(2)}</b></div>`;
    if (r.extra) for (const [label, v] of r.extra.lines) h += `<div class="xp-bonus"><span>${esc(label)}</span><b>+${v}</b></div>`;
    if (achXp) h += `<div><span>Achievements (${r.earned.length})</span><b>+${achXp}</b></div>`;
    h += `<div class="xp-total"><span>Experience earned</span><b>+${Util.fmt(r.xpGained)} XP</b></div></div>`;
    h += `<div class="xp-level"><div class="emb big">${ic(Progress.emblem())}<span>${lp.level}</span></div><div class="xpl-main">
      <div class="xpl-rank">${up ? `<em class="lvup">LEVEL UP</em> ` : ''}Level ${lp.level} · ${Progress.rankOf(lp.level)}</div>
      ${xpBar(up ? 0 : lpBefore.frac, lp.frac)}<small>${lp.need ? `${Util.fmt(lp.into)} / ${Util.fmt(lp.need)} XP to level ${lp.level + 1}` : 'Maximum level reached'}</small>`;
    if (r.earned.length) h += `<div class="xpl-chips">${r.earned.map((a) => `<span class="ach-chip" data-tip="${esc(a.desc)}">${ic('star')}${esc(a.name)}</span>`).join('')}</div>`;
    if (r.crates && (r.crates.supply || r.crates.elite)) h += `<div class="xpl-chips">${r.crates.supply ? `<span class="crate-chip">${ic('crate')}+${r.crates.supply} Supply Crate${r.crates.supply > 1 ? 's' : ''}</span>` : ''}${r.crates.elite ? `<span class="crate-chip elite">${ic('crate')}+${r.crates.elite} Elite Crate${r.crates.elite > 1 ? 's' : ''}</span>` : ''}</div>`;
    if (r.newUnlocks.length) h += `<div class="xpl-chips">${r.newUnlocks.map((u) => `<span class="unl-chip">${ic('check')}Unlocked: ${esc(u.label)}</span>`).join('')}</div>`;
    h += Retention.reportHtml(r.extra);
    h += '</div></div></div>';
    return h;
  }

  function renderContracts() {
    const el = $('#contracts');
    if (el) el.innerHTML = Retention.menuHtml();
  }

  function renderBadge() {
    const el = $('#profile-badge');
    if (!el) return;
    const P = Progress.profile, lp = Progress.levelProgress(), t = Progress.title();
    el.innerHTML = `<div class="emb">${ic(Progress.emblem())}<span>${lp.level}</span></div><div class="pb-main"><b>${esc(P.name)}</b>
      <small>${Progress.rankOf(lp.level)}${t ? ' · <i>' + esc(t) + '</i>' : ''}</small>${xpBar(lp.frac)}
      <small class="pb-xp">${lp.need ? `${Util.fmt(lp.into)} / ${Util.fmt(lp.need)} XP` : 'Max level'}</small></div>`;
    const n = (P.crates.supply || 0) + (P.crates.elite || 0);
    if (n) el.innerHTML += `<span class="pb-crates" data-tip="Unopened supply crates — open them in Career">${ic('crate')}${n}</span>`;
    const cb = document.querySelector('#menu .menu-buttons [data-act=career]');
    if (cb) cb.innerHTML = 'Career' + (n ? `<span class="mbadge">${ic('crate')}${n}</span>` : '');
  }

  // setup screen: lock what the player hasn't unlocked yet
  function lockedPick(kind, id) {
    if (Progress.isUnlocked(kind, id)) return true;
    flashHint(`${Progress.unlockLabel(kind, id)} — ${Progress.lockText(kind, id).toLowerCase()} to unlock. Earn XP by finishing matches.`, 3.5);
    Sound.play('error');
    return false;
  }
  function applySetupLocks() {
    if (!Progress.isUnlocked('mode', setup.mode)) setup.mode = 'conquest';
    if (!Progress.isUnlocked('map', setup.map)) setup.map = 'random';
    for (const [sel, kind, attr] of [['#mode-cards .card', 'mode', 'mode'], ['#map-cards .card', 'map', 'map']]) {
      document.querySelectorAll(sel).forEach((c) => {
        const id = c.dataset[attr], lk = !Progress.isUnlocked(kind, id);
        c.classList.toggle('locked', lk);
        if (lk) c.dataset.lock = Progress.lockText(kind, id).replace('Reach level', 'LV'); else delete c.dataset.lock;
      });
    }
    const size = $('#opt-size');
    for (const o of size.options) {
      o.dataset.base = o.dataset.base || o.textContent;
      const lk = !Progress.isUnlocked('size', o.value);
      o.disabled = lk; o.textContent = o.dataset.base + (lk ? ' · ' + Progress.lockText('size', o.value).replace('Reach level', 'Lv') : '');
    }
    if (size.selectedOptions[0] && size.selectedOptions[0].disabled) size.value = 'medium';
    for (const sl of setup.slots) if (sl.type !== 'closed' && sl.type !== 'human' && !Progress.isUnlocked('diff', sl.type)) sl.type = 'normal';
  }
  function syncProfileToSetup() {
    const P = Progress.profile, s0 = setup.slots[0];
    s0.name = P.name;
    const want = P.cosmetics.color || PLAYER_COLORS[0];
    if (want !== s0.color && Progress.nationColors().includes(want)) {
      const other = setup.slots.find((s, i) => i > 0 && s.color === want);
      if (other) other.color = PLAYER_COLORS.includes(s0.color) ? s0.color : PLAYER_COLORS.find((c) => !setup.slots.some((s) => s.color === c)) || s0.color;
      s0.color = want;
    }
  }
  function cycleMyColor() {
    const s0 = setup.slots[0], opts = Progress.nationColors();
    const taken = new Set(setup.slots.slice(1).map((s) => s.color));
    let k = opts.indexOf(s0.color);
    for (let n = 0; n < opts.length; n++) { k = (k + 1) % opts.length; if (!taken.has(opts[k])) break; }
    const prev = s0.color;
    s0.color = opts[k];
    // a standard colour that the player gave up becomes free for the AI again; nothing to do since AIs keep their own
    void prev;
    Progress.profile.cosmetics.color = s0.color; Progress.save();
  }

  // career window: overview, achievements, rewards & customisation
  let careerTab = 'overview';
  function openCareer(tabId, fromEnd) {
    careerTab = tabId || careerTab;
    const P = Progress.profile, lp = Progress.levelProgress(), st = P.stats;
    const doneN = Progress.ACH.filter((a) => P.ach[a.id]).length;
    const nCrates = (P.crates.supply || 0) + (P.crates.elite || 0);
    const tabs = [['overview', 'Overview'], ['achievements', `Achievements ${doneN}/${Progress.ACH.length}`], ['rewards', 'Rewards'], ['crates', `Crates${nCrates ? ` <span class="tabn">${nCrates}</span>` : ''}`]];
    crateSpin = false;
    if (careerTab !== 'crates') lastReveal = null;
    let h = `<h2>${ic('star')} Career ${closeBtn('cr-close')}</h2>
      <div class="cr-head"><div class="emb huge">${ic(Progress.emblem())}<span>${lp.level}</span></div><div class="cr-id">
        <input type="text" id="cr-name" value="${esc(P.name)}" maxlength="24" data-tip="Your commander name">
        <div class="cr-rank">${Progress.rankOf(lp.level)}${Progress.title() ? ` · <i>${esc(Progress.title())}</i>` : ''}</div>
        ${xpBar(lp.frac)}<small>${lp.need ? `Level ${lp.level} · ${Util.fmt(lp.into)} / ${Util.fmt(lp.need)} XP to level ${lp.level + 1}` : 'Maximum level'} · ${Util.fmt(P.xp)} XP total</small></div>
        <div class="cr-next">${nextUnlockHtml(lp.level)}</div></div>
      <div class="cr-tabs">${tabs.map(([k, l]) => `<button class="btab ${careerTab === k ? 'on' : ''}" data-ctab="${k}">${l}</button>`).join('')}</div>`;
    if (careerTab === 'overview') {
      const rate = st.matches ? Math.round(st.wins / st.matches * 100) + '%' : '—';
      const hrs = st.playTime / 3600;
      const stat = (icon, label, v) => `<div class="cr-stat">${ic(icon)}<b>${v}</b><small>${label}</small></div>`;
      h += `<div class="cr-stats">${stat('flag', 'Matches', st.matches)}${stat('star', 'Victories', st.wins)}${stat('target', 'Win rate', rate)}${stat('bolt', 'Best streak', st.bestStreak)}
        ${stat('sword', 'Enemies destroyed', Util.fmt(st.kills))}${stat('city', 'Cities captured', st.captured)}${stat('research', 'Technologies', st.researched)}${stat('clock', 'Time in command', hrs >= 1 ? hrs.toFixed(1) + ' h' : Math.round(st.playTime / 60) + ' min')}</div>`;
      h += '<h3 class="sect">Recent matches</h3>';
      if (!P.history.length) h += '<p class="muted">No matches yet — finish a match (win, lose or surrender) to earn XP.</p>';
      else {
        h += '<table class="stats-table"><tr><th>Mode</th><th>Result</th><th>Length</th><th>Nations</th><th>Kills</th><th>Captured</th><th>XP</th></tr>';
        for (const m of P.history) h += `<tr><td>${MODES[m.mode] ? MODES[m.mode].name : m.mode}</td><td>${m.won ? '<span class="good">Victory</span>' : m.surrendered ? '<span class="muted">Surrendered</span>' : '<span class="bad">Defeat</span>'}</td><td>${Util.fmtTime(m.time)}</td><td>${m.nations}</td><td>${m.kills}</td><td>${m.captured}</td><td class="c">+${Util.fmt(m.xp)}</td></tr>`;
        h += '</table>';
      }
    } else if (careerTab === 'achievements') {
      h += '<div class="ach-grid">';
      for (const a of Progress.ACH) {
        const done = !!P.ach[a.id];
        let prog = '';
        if (!done && a.prog) { const [v, n] = a.prog(st); prog = `${xpBar(Math.min(1, v / n))}<small>${Math.min(v, n)} / ${n}</small>`; }
        const rew = [a.xp ? `+${a.xp} XP` : '', a.title ? `Title “${a.title}”` : '', a.emblem ? `${Progress.EMBLEM_LABEL[a.emblem] || a.emblem} emblem` : ''].filter(Boolean).join(' · ');
        h += `<div class="ach ${done ? 'done' : ''}"><div class="ach-ic">${ic(done ? 'check' : 'star')}</div><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small>${prog}<em>${rew}</em></div></div>`;
      }
      h += '</div>';
    } else if (careerTab === 'crates') {
      h += cratesHtml();
    } else {
      const pick = (kind, ids, render) => ids.map((id) => {
        const ok = Progress.isUnlocked(kind, id);
        const cur = kind === 'color' ? P.cosmetics.color === Progress.colorHex(id) : kind === 'emblem' ? Progress.emblem() === id : kind === 'title' ? Progress.title() === id : kind === 'skin' ? Progress.skin() === id : (P.cosmetics.accent || 'cyan') === id;
        return `<button class="pick ${ok ? '' : 'locked'} ${cur ? 'on' : ''}" data-pk="${kind}" data-pid="${esc(id)}" data-tip="${esc(ok ? (kind === 'title' ? (id ? 'Title: ' + id : 'No title') : Progress.unlockLabel(kind, id)) : Progress.unlockLabel(kind, id) + ' — ' + Progress.lockText(kind, id))}">${render(id)}</button>`;
      }).join('');
      h += `<div class="cr-custom">
        <div><h3 class="sect">Emblem</h3><div class="picks">${pick('emblem', Progress.allOf('emblem'), (id) => ic(id))}</div></div>
        <div><h3 class="sect">Interface theme</h3><div class="picks">${pick('accent', Object.keys(Progress.ACCENTS), (id) => `<i class="sw-col" style="background:${Progress.ACCENTS[id].a}"></i>`)}</div></div>
        <div><h3 class="sect">Nation colour</h3><div class="picks">${pick('color', PLAYER_COLORS.concat(Object.keys(Progress.EXTRA_COLORS)), (id) => `<i class="sw-col" style="background:${Progress.colorHex(id)}"></i>`)}</div></div>
        <div><h3 class="sect">Title</h3><div class="picks titles">${pick('title', [''].concat(Progress.allOf('title')), (id) => id ? esc(id) : 'None')}</div></div>
        <div class="span2"><h3 class="sect">Army skin <small class="muted">— worn by your units and buildings in battle</small></h3><div class="picks skins">${pick('skin', Object.keys(Models.SKINS), (id) => `<img src="${skinPreview(id)}" alt=""><span>${esc(Models.SKINS[id].label)}</span>`)}</div></div></div>`;
      h += '<h3 class="sect">Level rewards</h3><div class="road">';
      const byLv = new Map();
      for (const [lv, k, id] of Progress.UNLOCKS) { if (!byLv.has(lv)) byLv.set(lv, []); byLv.get(lv).push(Progress.unlockLabel(k, id)); }
      for (const [lv, items] of [...byLv].sort((x, y) => x[0] - y[0])) {
        const got = lp.level >= lv;
        h += `<div class="road-step ${got ? 'got' : ''}"><div class="road-lv">${got ? ic('check') : ''}LV ${lv}<small>${Progress.rankOf(lv)}</small></div><div class="road-items">${items.map((t) => `<span>${esc(t)}</span>`).join('')}</div></div>`;
      }
      h += '</div>';
    }
    if (fromEnd) h += '<div class="row-btns"><button class="btn primary" id="cr-back">Back</button></div>';
    const wasOpen = modalKind === 'career';
    const scroll = wasOpen ? $('#modal-box').scrollTop : 0;
    openModal('career', h, null, !!(App.game && !App.demo));
    $('#modal-box').scrollTop = scroll;
    $('#cr-close').onclick = closeModal;
    if (fromEnd) $('#cr-back').onclick = () => {
      const g = App.game; closeModal();
      if (g.over) openEnd({ humanWon: g.winners.includes(g.humanId), winners: g.winners, reason: g.winReason }); else openDefeated();
    };
    $('#cr-name').onchange = (e) => { Progress.setName(e.target.value); e.target.value = Progress.profile.name; renderBadge(); };
    $('#cr-name').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); };
    $('#modal-box').onclick = (e) => {
      const t = e.target.closest('[data-ctab]');
      if (t) { openCareer(t.dataset.ctab, fromEnd); return; }
      if (e.target.closest('#reel')) { finishSpin(); return; }
      const op = e.target.closest('[data-open]');
      if (op && !op.disabled) { openCrateUI(op.dataset.open, fromEnd); return; }
      const cf = e.target.closest('[data-craft]');
      if (cf && !cf.disabled) { if (Progress.craftCrate(cf.dataset.craft)) { Sound.play('build'); lastReveal = null; openCareer('crates', fromEnd); } return; }
      const eq = e.target.closest('[data-equip]');
      if (eq) {
        const [kind, v] = eq.dataset.equip.split('|');
        if (kind === 'title') { Progress.profile.cosmetics.title = v; Progress.save(); } else Progress.setCosmetic(kind, v);
        if (lastReveal) lastReveal.equipped = true;
        renderBadge(); openCareer('crates', fromEnd); return;
      }
      const pk = e.target.closest('[data-pk]');
      if (pk) {
        const kind = pk.dataset.pk, id = pk.dataset.pid;
        if (!Progress.isUnlocked(kind, id)) { flashHint(`${Progress.unlockLabel(kind, id)}: ${Progress.lockText(kind, id).toLowerCase()}.`); Sound.play('error'); return; }
        if (kind === 'title') { Progress.profile.cosmetics.title = id; Progress.save(); } else Progress.setCosmetic(kind, id);
        renderBadge();
        openCareer('rewards', fromEnd);
      }
    };
  }
  // ---------------- supply crates
  // a battle tank in your nation colour wearing the skin, rendered from the real 3D model
  function skinPreview(id) {
    try { return App.renderer.icon('tank', Progress.profile.cosmetics.color || PLAYER_COLORS[0], 64, id === 'standard' ? '' : id); } catch (e) { return ''; }
  }
  let crateSpin = false, lastReveal = null, spinDone = null;
  function itemFace(it) {
    if (it.kind === 'emblem') return ic(it.v);
    if (it.kind === 'title') return `<span class="tface">${esc(it.v)}</span>`;
    if (it.kind === 'color') return `<i class="sw-col" style="background:${Progress.colorHex(it.v)}"></i>`;
    if (it.kind === 'skin') return `<img class="skinface" src="${skinPreview(it.v)}" alt="">`;
    const a = Progress.ACCENTS[it.v];
    return `<i class="sw-col theme" style="background:linear-gradient(135deg, ${a.a} 0 50%, ${a.lo} 50%)"></i>`;
  }
  const rcol = (it) => Progress.RARITY[it.rarity].color;
  function reelCard(it) {
    return `<div class="rcard" style="--rc:${rcol(it)}"><div class="rface">${itemFace(it)}</div><small>${esc(it.kind === 'title' ? 'Title' : Progress.itemLabel(it).replace(/ (emblem|nation colour|interface theme|army skin)$/, ''))}</small></div>`;
  }
  function cratesHtml() {
    const P = Progress.profile;
    let h = '';
    if (lastReveal) {
      const { res, type } = lastReveal, it = res.item, R = Progress.RARITY[it.rarity];
      const cur = it.kind === 'title' ? Progress.title() === it.v : it.kind === 'emblem' ? Progress.emblem() === it.v : it.kind === 'color' ? P.cosmetics.color === Progress.colorHex(it.v) : it.kind === 'skin' ? Progress.skin() === it.v : P.cosmetics.accent === it.v;
      h += `<div class="reveal r-${it.rarity}" style="--rc:${R.color}"><div class="rv-rar">${R.label}${res.pity ? ' · guaranteed drop' : ''}</div><div class="rv-face">${itemFace(it)}</div>
        <div class="rv-text"><b>${esc(Progress.itemLabel(it))}</b><small>${res.dup ? `Duplicate — recycled into <b>+${res.scrap} scrap</b>` : '<b class="good">New!</b> Added to your collection'}</small>
        <div class="rv-btns">${cur ? `<span class="muted">${ic('check')} Equipped</span>` : `<button class="btn small primary" data-equip="${it.kind}|${esc(it.v)}">Equip</button>`}
        ${P.crates[type] > 0 ? `<button class="btn small" data-open="${type}">${ic('crate')}Open another (${P.crates[type]})</button>` : ''}</div></div></div>`;
    }
    h += '<div class="reel-wrap hidden" id="reel-wrap"><div class="reel" id="reel" data-tip="Click to skip"><div class="reel-strip" id="reel-strip"></div><i class="reel-mark"></i></div></div>';
    h += '<div class="crate-row">';
    for (const [k, c] of Object.entries(Progress.CRATES)) {
      const n = P.crates[k] || 0;
      h += `<div class="crate-card c-${k}"><div class="crate-ic">${ic('crate')}${n ? `<span>${n}</span>` : ''}</div><div class="crate-info"><b>${c.label}</b>
        <div class="odds">${Progress.RAR_ORDER.filter((r) => c.odds[r]).map((r) => `<span style="--rc:${Progress.RARITY[r].color}">${Progress.RARITY[r].label} <b>${c.odds[r]}%</b></span>`).join('')}</div>
        <div class="crate-btns"><button class="btn small primary" data-open="${k}" ${n ? '' : 'disabled'}>${ic('crate')}Open</button><button class="btn small" data-craft="${k}" ${P.scrap >= c.craft ? '' : 'disabled'} data-tip="Build one from ${c.craft} scrap">Craft · ${c.craft} scrap</button></div></div></div>`;
    }
    const left = Progress.PITY - (P.pity || 0);
    h += `<div class="crate-side"><div class="scrap">${ic('gear')}<b>${Util.fmt(P.scrap)}</b><small>Scrap</small></div>
      <div class="pity">${ic('star')}<span>Epic or better guaranteed within <b>${left}</b> crate${left === 1 ? '' : 's'}</span></div>
      <small class="muted">Earn crates: 1 per victory and 1 per level up; every 5th level gives an Elite crate. Duplicates turn into scrap.</small></div></div>`;
    h += '<h3 class="sect">Collection</h3><div class="coll-sum">';
    for (const r of Progress.RAR_ORDER) {
      const all = Progress.ITEMS.filter((i) => i.rarity === r), got = all.filter((i) => Progress.hasItem(i.kind, i.v)).length;
      h += `<span style="--rc:${Progress.RARITY[r].color}">${Progress.RARITY[r].label} <b>${got}/${all.length}</b></span>`;
    }
    h += '</div><div class="coll">';
    for (const r of Progress.RAR_ORDER.slice().reverse()) for (const it of Progress.ITEMS.filter((i) => i.rarity === r)) {
      const own = Progress.hasItem(it.kind, it.v);
      h += `<div class="citem ${own ? 'own' : ''} ${it.kind === 'title' ? 'wide' : ''}" style="--rc:${rcol(it)}" data-tip="${esc(Progress.itemLabel(it))} — ${Progress.RARITY[it.rarity].label}${own ? '' : ' (not found yet)'}">${own || it.kind !== 'title' ? itemFace(it) : '<span class="tface">???</span>'}</div>`;
    }
    return h + '</div>';
  }
  function openCrateUI(type, fromEnd) {
    if (crateSpin) return;
    const res = Progress.openCrate(type);
    if (!res) return;
    lastReveal = null;
    openCareer('crates', fromEnd); // redraw counts, then spin on top
    crateSpin = true;
    $('#modal-box').classList.add('spinning');
    const wrap = $('#reel-wrap'), strip = $('#reel-strip'), reel = $('#reel');
    wrap.classList.remove('hidden');
    const WIN = 34, fill = Progress.reelItems(type, 40);
    fill[WIN] = res.item;
    strip.innerHTML = fill.map(reelCard).join('');
    const CW = 112, center = WIN * CW + 52 - reel.clientWidth / 2;
    strip.style.transition = 'none'; strip.style.transform = 'translateX(0)';
    void strip.offsetWidth;
    strip.style.transition = 'transform 4.8s cubic-bezier(.08,.72,.12,1)';
    strip.style.transform = `translateX(${-(center + (Math.random() - 0.5) * 80)}px)`;
    // ticking that slows down with the reel
    let d = 45, t = 0;
    const tick = () => { if (!crateSpin) return; Sound.play('click'); t += d; d *= 1.12; if (t < 4300) setTimeout(tick, d); };
    tick();
    spinDone = () => {
      if (!crateSpin) return;
      crateSpin = false;
      strip.style.transition = 'transform .25s'; strip.style.transform = `translateX(${-center}px)`;
      const winner = strip.children[WIN];
      if (winner) winner.classList.add('win');
      Sound.play(res.item.rarity === 'legendary' ? 'victory' : res.item.rarity === 'epic' ? 'capture' : 'complete');
      setTimeout(() => { if (modalKind === 'career') { lastReveal = { type, res }; openCareer('crates', fromEnd); renderBadge(); } }, 650);
    };
    strip.addEventListener('transitionend', () => spinDone && spinDone(), { once: true });
    setTimeout(() => spinDone && spinDone(), 5200);
  }
  function finishSpin() { if (crateSpin && spinDone) spinDone(); }

  function nextUnlockHtml(lvl) {
    const nxt = Progress.UNLOCKS.filter(([lv]) => lv > lvl);
    if (!nxt.length) return `<small>Every level reward unlocked</small>`;
    const lv = Math.min(...nxt.map((u) => u[0])); // the list is not in level order
    return `<small>Next at level ${lv}</small>${nxt.filter((u) => u[0] === lv).map(([, k, id]) => `<span>${esc(Progress.unlockLabel(k, id))}</span>`).join('')}`;
  }

  return {
    init, showScreen, onGameStart, openCareer, renderBadge, update, onEvent, cardKey, flashHint, setHint, note, settings,
    openResearch, openDiplomacy, openNation, openPause, openHelp, closeModal, isModalOpen, getModalKind, confirm,
    resetCard: () => { cardSig = ''; selSig = null; }, retireUnits,
    selectMenuOpen, toggleSelectMenu, fillIcons: injectIcons, hideTip,
  };
})();
