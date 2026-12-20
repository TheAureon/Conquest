'use strict';
// Mouse & keyboard: selection, commands, camera, control groups, build placement.

// "Select all ..." groups (the Select menu, ` key).
const SELECT_GROUPS = [
  { id: 'units', kind: 'unit', label: 'All units', icon: 'pop', f: () => true },
  { id: 'army', kind: 'unit', label: 'Army', icon: 'sword', f: (u) => !!u.def.weapon },
  { id: 'idle', kind: 'unit', label: 'Idle units', icon: 'pause', f: (u) => u.order.type === 'idle' && !u.target && !u.path },
  { id: 'ground', kind: 'unit', label: 'Ground units', icon: 'flag', f: (u) => !u.air && !u.naval },
  { id: 'inf', kind: 'unit', label: 'Infantry', icon: 'pop', f: (u) => !u.air && !u.naval && u.def.armor === 'inf' },
  { id: 'veh', kind: 'unit', label: 'Vehicles', icon: 'bolt', f: (u) => !u.air && !u.naval && u.def.armor !== 'inf' },
  { id: 'naval', kind: 'unit', label: 'Naval units', icon: 'anchor', f: (u) => u.naval },
  { id: 'air', kind: 'unit', label: 'Air units', icon: 'wing', f: (u) => u.air },
  { id: 'builders', kind: 'unit', label: 'Builders', icon: 'build', f: (u) => !!u.def.builder },
  { id: 'transports', kind: 'unit', label: 'Transports', icon: 'play', f: (u) => !!u.def.cargo },
  { id: 'blds', kind: 'building', label: 'All buildings', icon: 'hexa', f: (b) => !b.isCity },
  { id: 'cities', kind: 'building', label: 'Cities', icon: 'city', f: (b) => b.isCity },
  { id: 'prod', kind: 'building', label: 'Production', icon: 'gear', f: (b) => !b.isCity && !!b.def.produces },
  { id: 'def', kind: 'building', label: 'Defenses', icon: 'shield', f: (b) => !b.isCity && !!b.def.weapon },
  { id: 'walls', kind: 'building', label: 'Walls, gates & ramps', icon: 'hexa', f: (b) => !b.wallTower && !!(b.def.wall || b.def.ramp) },
  { id: 'eco', kind: 'building', label: 'Economy', icon: 'credits', f: (b) => !!(b.def.incC || b.def.incX) },
];

class Input {
  constructor(app) {
    this.app = app;
    this.canvas = document.getElementById('game');
    this.mini = document.getElementById('minimap');
    this.sel = new Set();
    this.groups = {};
    this.mode = null;
    this.placeType = null;
    this.keys = new Set();
    this.m = { sx: 0, sy: 0, wx: 0, wy: 0, down: false, btn: -1, ssx: 0, ssy: 0, drag: false, inside: false };
    this.box = null;
    this.hover = null;
    this.placement = null;
    this.lastClick = { t: 0, type: null };
    this.lastGroupKey = { k: null, t: 0 };
    this.bind();
  }

  get g() { return this.app.game; }
  get r() { return this.app.renderer; }

  reset() {
    this.sel.clear(); this.groups = {}; this.mode = null; this.placeType = null; this.box = null; this.placement = null;
  }

  // ---------------------------------------------------------------- selection helpers
  selected() {
    const g = this.g, out = [];
    if (!g) return out;
    for (const id of this.sel) {
      const e = g.ent(id);
      if (!e || e.dead || e.boarded) { this.sel.delete(id); continue; }
      if (e.owner !== g.humanId && e.kind === 'unit' && !this.r.tileVisible(e.x, e.y)) { this.sel.delete(id); continue; }
      out.push(e);
    }
    return out;
  }
  setSelection(list) {
    this.sel = new Set(list.map((e) => e.id));
    if (this.mode && this.mode !== 'orbital') this.setMode(null);
    UI.resetCard();
  }
  ownSel() { const me = this.g.humanId; return this.selected().filter((e) => e.owner === me); }

  // Everything of yours matching a group id ('units', 'cities', ...) or a type ('unit:rifleman', 'bld:barracks').
  matching(what, onScreen) {
    const g = this.g, me = g.humanId;
    let kind, f;
    if (what.startsWith('unit:')) { kind = 'unit'; const t = what.slice(5); f = (u) => u.type === t; }
    else if (what.startsWith('bld:')) { kind = 'building'; const t = what.slice(4); f = (b) => (t === 'city' ? b.isCity : b.type === t && !b.isCity); }
    else { const gr = SELECT_GROUPS.find((x) => x.id === what); if (!gr) return []; kind = gr.kind; f = gr.f; }
    const vis = (o) => { const p = this.r.worldToScreen(o.x, o.y, 0.2); return !p.behind && p.x >= 0 && p.y >= 0 && p.x <= this.r.vw && p.y <= this.r.vh; };
    const pool = kind === 'unit' ? g.units : g.buildings;
    return pool.filter((o) => !o.dead && !o.boarded && o.owner === me && !(o.def && o.def.mine) && f(o) && (!onScreen || vis(o)));
  }
  selectAll(what, add, onScreen) {
    const list = this.matching(what, onScreen);
    if (!list.length) { UI.flashHint('You have none of those' + (onScreen ? ' on screen' : '')); Sound.play('error'); return 0; }
    this.setSelection(add ? this.ownSel().filter((e) => e.kind === list[0].kind).concat(list.filter((e) => !this.sel.has(e.id))) : list);
    Sound.play('select');
    return list.length;
  }

  setMode(m) {
    this.mode = m;
    if (m !== 'place') { this.placeType = null; this.placement = null; }
    UI.resetCard();
  }
  startPlacement(type) {
    const g = this.g;
    if (!g || g.humanId < 0 || g.humanDefeated) return;
    this.mode = 'place'; this.placeType = type; this.lineStart = null;
    if (this.t) { this.m.sx = this.r.vw / 2; this.m.sy = this.r.vh * 0.45; } // touch: show the site mid-screen until a finger aims it
    UI.resetCard();
  }
  startOrbital() {
    const g = this.g, me = g.humanId;
    if (me < 0 || !g.has(me, 'orbital')) return;
    if (g.time < g.players[me].orbitalReady) { UI.flashHint('Orbital Strike is recharging'); Sound.play('error'); return; }
    this.setMode('orbital');
  }

  // entity under a screen position (3D picking)
  pickAt(sx, sy) { return this.r.pick(sx, sy); }

  // ---------------------------------------------------------------- binding
  bind() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    this.mini.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (this.active()) this.r.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    c.addEventListener('mouseenter', () => { this.m.inside = true; });
    c.addEventListener('mouseleave', () => { this.m.inside = false; });
    document.addEventListener('mouseleave', () => { this.m.inside = false; });
    window.addEventListener('blur', () => { this.keys.clear(); this.m.inside = false; });
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => { this.keys.delete(e.key); this.keys.delete(e.key.toLowerCase()); this.keys.delete(e.key.toUpperCase()); });
    // minimap
    let miniDrag = false;
    const miniPos = (e) => { const rc = this.mini.getBoundingClientRect(); return this.r.miniToWorld((e.clientX - rc.left) * (this.mini.width / rc.width), (e.clientY - rc.top) * (this.mini.height / rc.height)); };
    this.mini.addEventListener('mousedown', (e) => {
      if (!this.active()) return;
      const w = miniPos(e);
      if (e.button === 0) { miniDrag = true; this.r.centerOn(w.x, w.y); }
      else if (e.button === 2) this.command(w.x, w.y, null);
    });
    window.addEventListener('mousemove', (e) => { if (miniDrag) { const w = miniPos(e); this.r.centerOn(w.x, w.y); } });
    window.addEventListener('mouseup', () => { miniDrag = false; });
    if (this.bindTouch) this.bindTouch(); // js/touch.js: phones and tablets
  }

  active() { return !!this.g && !this.app.demo; }

  onDown(e) {
    if (!this.active()) return;
    Sound.init();
    const m = this.m;
    m.down = true; m.btn = e.button; m.ssx = e.clientX; m.ssy = e.clientY; m.drag = false;
    m.lx = e.clientX; m.ly = e.clientY;
    if (e.button === 1) e.preventDefault();
    if (e.button === 0 && this.mode === 'place' && this.placeType && BUILDINGS[this.placeType].line) {
      const w0 = this.r.screenToWorld(e.clientX, e.clientY);
      this.lineStart = HEX.cell(w0.x / TILE, w0.y / TILE);
    }
    const w = this.r.screenToWorld(e.clientX, e.clientY);
    if (e.button === 2) {
      if (this.mode) { this.setMode(null); m.down = false; return; }
      this.command(w.x, w.y, this.pickAt(e.clientX, e.clientY));
      m.down = false;
    }
  }

  onMove(e) {
    const m = this.m;
    m.sx = e.clientX; m.sy = e.clientY;
    if (!this.g) return;
    if (m.down && m.btn === 1) {
      const dx = e.clientX - (m.lx ?? e.clientX), dy = e.clientY - (m.ly ?? e.clientY);
      m.lx = e.clientX; m.ly = e.clientY;
      if (e.altKey || e.shiftKey) this.r.rotate(dx * 0.008);
      else this.r.panScreen(dx, dy);
      return;
    }
    if (m.down && m.btn === 0 && !this.mode) {
      if (Math.abs(e.clientX - m.ssx) + Math.abs(e.clientY - m.ssy) > 6) m.drag = true;
      if (m.drag) this.box = { x: Math.min(m.ssx, e.clientX), y: Math.min(m.ssy, e.clientY), w: Math.abs(e.clientX - m.ssx), h: Math.abs(e.clientY - m.ssy) };
    }
  }

  onUp(e) {
    const m = this.m;
    if (!m.down) return;
    m.down = false;
    if (!this.active() || e.button !== 0 || m.btn !== 0) { this.box = null; return; }
    const w = this.r.screenToWorld(e.clientX, e.clientY);
    if (this.mode) { this.modeClick(w.x, w.y, e.shiftKey, e.clientX, e.clientY); return; }
    if (m.drag && this.box) {
      this.boxSelect(this.box, e.shiftKey);
      this.box = null;
      return;
    }
    this.box = null;
    this.clickSelect(e.clientX, e.clientY, e.shiftKey, e.ctrlKey || e.metaKey);
  }

  boxSelect(b, add) {
    const g = this.g, me = g.humanId;
    const inBox = (e) => {
      const p = this.r.worldToScreen(e.x, e.y, e.air ? 2 : 0.15);
      return !p.behind && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
    };
    let list = g.units.filter((u) => !u.dead && u.owner === me && inBox(u));
    if (!list.length) list = g.buildings.filter((bb) => !bb.dead && bb.owner === me && inBox(bb));
    if (!list.length && !add) { this.setSelection([]); return; }
    if (add) list = this.selected().filter((e) => e.owner === me).concat(list);
    this.setSelection(list);
    if (list.length) Sound.play('select');
  }

  clickSelect(sx, sy, shift, ctrl) {
    const g = this.g, me = g.humanId;
    const e = this.pickAt(sx, sy);
    const now = performance.now();
    // Mini Empires-style: with your units selected, a left-click on the ground or an enemy gives an order
    if (UI.settings.leftCommand !== false && !shift && !ctrl && me >= 0) {
      const units = this.ownSel().filter((u) => u.kind === 'unit');
      if (units.length) {
        const ownTarget = e && e.owner === me;
        const boardable = ownTarget && e.kind === 'unit' && e.def.cargo && units.some((u) => u !== e && g.canCarry(e, u));
        const repairable = ownTarget && e.kind === 'building' && units.some((u) => u.def.builder) && (!e.built || e.hp < e.maxHp);
        if (!ownTarget || boardable || repairable) {
          const w = this.r.screenToWorld(sx, sy);
          this.command(w.x, w.y, e);
          return;
        }
      }
    }
    if (!e) { if (!shift) this.setSelection([]); return; }
    const dbl = now - this.lastClick.t < 320 && this.lastClick.type === e.type && e.owner === me;
    this.lastClick = { t: now, type: e.type };
    if ((dbl || ctrl) && e.owner === me) {
      const onScreen = (o) => { const p = this.r.worldToScreen(o.x, o.y, 0.2); return !p.behind && p.x >= 0 && p.y >= 0 && p.x <= this.r.vw && p.y <= this.r.vh; };
      const pool = e.kind === 'unit' ? g.units : g.buildings;
      this.setSelection(pool.filter((o) => !o.dead && o.owner === me && o.type === e.type && onScreen(o)));
      Sound.play('select');
      return;
    }
    if (shift && e.owner === me && this.selected().every((s) => s.owner === me)) {
      const cur = this.selected();
      if (this.sel.has(e.id)) this.setSelection(cur.filter((s) => s.id !== e.id));
      else this.setSelection(cur.concat([e]));
    } else this.setSelection([e]);
    Sound.play('select');
  }

  modeClick(wx, wy, shift, sx, sy) {
    const g = this.g, me = g.humanId;
    const own = this.ownSel();
    if (this.mode === 'amove') {
      const t = this.pickAt(sx, sy);
      if (t && t.owner >= 0 && g.hostile(me, t.owner)) { g.cmdAttack(me, own.map((u) => u.id), t.id); this.r.addMoveMark(t.x, t.y, true); }
      else { g.cmdMove(me, own.map((u) => u.id), wx, wy, true); this.r.addMoveMark(wx, wy, true); }
      Sound.play('attack');
      if (!shift) this.setMode(null);
    } else if (this.mode === 'place') {
      const pl = this.placement;
      if (!pl) return;
      const engs = own.filter((u) => u.kind === 'unit' && u.def.builder && u.def.builds.includes(this.placeType)).map((u) => u.id);
      const r = pl.tiles && pl.tiles.length > 1
        ? g.cmdBuildLine(me, engs, this.placeType, pl.tiles.filter((t) => t[2]).map((t) => [t[0], t[1]]))
        : g.cmdBuild(me, engs, this.placeType, pl.col, pl.row);
      this.lineStart = null;
      if (!r.ok) { UI.flashHint(r.reason || 'Cannot build there'); Sound.play('error'); return; }
      Sound.play('build');
      if (r.n > 1) UI.flashHint(`Placed ${r.n} ${BUILDINGS[this.placeType].name}s`, 1.5);
      else if (r.waiting) UI.flashHint('Construction site placed — it starts when an Engineer is free', 2.5);
      if (!shift) this.setMode(null);
    } else if (this.mode === 'repair') {
      const t = this.pickAt(sx, sy);
      const engs = own.filter((u) => u.kind === 'unit' && u.def.builder).map((u) => u.id);
      if (t && t.kind === 'building' && g.cmdAssist(me, engs, t.id)) { Sound.play('move'); this.r.addMoveMark(t.x, t.y, false); }
      else { UI.flashHint('Select a damaged or unfinished friendly building'); Sound.play('error'); }
      if (!shift) this.setMode(null);
    } else if (this.mode === 'orbital') {
      if (g.cmdOrbital(me, wx, wy)) { this.setMode(null); }
    }
  }

  // Right-click / minimap command
  command(wx, wy, t) {
    const g = this.g, me = g.humanId;
    if (me < 0 || g.humanDefeated) return;
    const own = this.ownSel();
    const units = own.filter((e) => e.kind === 'unit');
    if (units.length) {
      const ids = units.map((u) => u.id);
      if (t && t.owner >= 0 && t.owner !== me && !g.allied(t.owner, me)) {
        if (g.hostile(me, t.owner)) {
          g.cmdAttack(me, ids, t.id); this.r.addMoveMark(t.x, t.y, true); Sound.play('attack');
        } else {
          const rel = g.dip.get(me, t.owner), name = g.players[t.owner].name;
          if (!g.dip.canDeclareWar(me, t.owner)) { UI.flashHint(g.dip.peaceLocked() ? 'War cannot be declared during the peace period' : 'Cannot attack'); Sound.play('error'); g.cmdMove(me, ids, wx, wy); return; }
          UI.confirm(rel === 'neutral' ? `Attacking <b>${name}</b> will declare war on them. Continue?` : `You have ${rel === 'alliance' ? 'an alliance' : 'a peace treaty'} with <b>${name}</b>. Breaking it will make every nation trust you less. Declare war?`, () => {
            if (g.dip.declareWar(me, t.owner)) g.cmdAttack(me, ids, t.id);
          }, 'Declare War');
        }
        return;
      }
      if (t && t.kind === 'unit' && t.owner === me && t.def.cargo && units.some((u) => u !== t && g.canCarry(t, u))) {
        const n = g.cmdBoard(me, ids.filter((id) => id !== t.id), t.id);
        if (n) { this.r.addMoveMark(t.x, t.y, false); Sound.play('move'); UI.flashHint(`${n} unit${n > 1 ? 's' : ''} boarding the ${t.def.name}`, 1.5); }
        else { UI.flashHint('Not enough room aboard'); Sound.play('error'); }
        return;
      }
      const engs = units.filter((u) => u.def.builder);
      if (t && t.kind === 'building' && engs.length && (t.owner === me || g.allied(t.owner, me)) && (!t.built || t.hp < t.maxHp)) {
        g.cmdAssist(me, engs.map((u) => u.id), t.id);
        const rest = units.filter((u) => !u.def.builder).map((u) => u.id);
        if (rest.length) g.cmdMove(me, rest, wx, wy);
        this.r.addMoveMark(t.x, t.y, false); Sound.play('move');
        return;
      }
      g.cmdMove(me, ids, wx, wy, true); // units fight anything they meet on the way
      this.r.addMoveMark(wx, wy, false);
      Sound.play('move');
      return;
    }
    const prods = own.filter((e) => e.kind === 'building' && e.def.produces);
    if (prods.length) {
      for (const b of prods) g.cmdRally(me, b.id, wx, wy);
      this.r.addMoveMark(wx, wy, false);
      Sound.play('move');
    }
  }

  // ---------------------------------------------------------------- keyboard
  onKey(e) {
    const g = this.g;
    const k = e.key;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    // Escape closes windows everywhere, including the main menu
    if (k === 'Escape' && UI.isModalOpen() && UI.getModalKind() !== 'end' && (!this.active() || !this.mode)) { UI.closeModal(); return; }
    if (!this.active()) return;
    if (UI.selectMenuOpen() && !UI.isModalOpen() && (k === 'Escape' || k === '`' || k === '~')) { e.preventDefault(); UI.toggleSelectMenu(false); return; }
    if (['F1', 'F2', 'F3', 'F4', 'F10', 'Tab'].includes(k)) e.preventDefault();
    if ((k === 'z' || k === 'Z') && !e.ctrlKey && !e.metaKey && !UI.isModalOpen()) {
      // Z: cancel what you're doing, or deselect
      if (this.mode) { this.setMode(null); return; }
      if (this.sel.size) { this.setSelection([]); Sound.play('click'); }
      return;
    }
    if (k === 'Escape') {
      if (this.mode) { this.setMode(null); return; }
      if (UI.isModalOpen()) { if (UI.getModalKind() !== 'end') UI.closeModal(); return; }
      if (this.sel.size) { this.setSelection([]); return; }
      UI.openPause(); return;
    }
    if ((k === '`' || k === '~') && !UI.isModalOpen()) { e.preventDefault(); UI.toggleSelectMenu(); return; }
    if ((k === 'a' || k === 'A') && (e.ctrlKey || e.metaKey) && !UI.isModalOpen()) { e.preventDefault(); this.selectAll('units', e.shiftKey); return; }
    if (UI.isModalOpen()) {
      if ((k === 'F2' && UI.getModalKind() === 'research') || (k === 'F3' && UI.getModalKind() === 'diplomacy') || (k === 'F4' && UI.getModalKind() === 'nation')) UI.closeModal();
      return;
    }
    this.keys.add(k);
    if (k === 'F2') { UI.openResearch(); return; }
    if (k === 'F3') { UI.openDiplomacy(); return; }
    if (k === 'F4') { UI.openNation(); return; }
    if (k === 'F10' || k === 'F1') { if (k === 'F1') UI.openHelp(true); else UI.openPause(); return; }
    if (k === 'p' || k === 'P' || k === 'Pause') { this.app.setSpeed(this.app.speed === 0 ? (this.app.prevSpeed || 1) : 0); return; }
    if (/^[0-9]$/.test(k)) { this.groupKey(+k, e); return; }
    if (k === ' ') { e.preventDefault(); if (this.app.lastAlert) this.r.centerOn(this.app.lastAlert.x, this.app.lastAlert.y); return; }
    if (k === 'h' || k === 'H' || k === 'Home') {
      const me = g.humanId, cap = g.buildings.find((b) => !b.dead && b.isCity && b.owner === me && b.capital) || g.buildings.find((b) => !b.dead && b.isCity && b.owner === me);
      if (cap) { this.r.centerOn(cap.x, cap.y); if (k !== 'Home') this.setSelection([cap]); }
      return;
    }
    if (k === 'Tab') { this.setSelection(g.units.filter((u) => !u.dead && u.owner === g.humanId && u.def.weapon)); return; }
    if (k === 'o' || k === 'O') { this.startOrbital(); return; }
    if (k === '[' || k === ',') { this.r.rotate(-Math.PI / 8); return; }
    if (k === ']' || k === '.') { this.r.rotate(Math.PI / 8); return; }
    if (k === 'Backspace') { this.r.cam.yaw = 0; this.r.cam.dist = 22; this.r.updateCamera(); return; }
    if (k === 'Delete') {
      const us = this.ownSel().filter((u) => u.kind === 'unit');
      if (us.length) { UI.retireUnits(us); return; }
      const bl = this.ownSel().filter((b) => b.kind === 'building' && !b.isCity);
      if (bl.length) UI.confirm(`Demolish ${bl.length} building(s)?`, () => { for (const b of bl) g.cmdDemolish(g.humanId, b.id); });
      return;
    }
    if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) UI.cardKey(k);
  }

  groupKey(n, e) {
    const g = this.g;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      this.groups[n] = this.ownSel().map((x) => x.id);
      UI.flashHint(`Control group ${n} set (${this.groups[n].length})`, 1.2);
      return;
    }
    const ids = (this.groups[n] || []).filter((id) => { const x = g.ent(id); return x && !x.dead; });
    if (e.shiftKey) { this.groups[n] = Array.from(new Set(ids.concat(this.ownSel().map((x) => x.id)))); return; }
    if (!ids.length) return;
    const now = performance.now();
    this.setSelection(ids.map((id) => g.ent(id)));
    if (this.lastGroupKey.k === n && now - this.lastGroupKey.t < 350) {
      const es = ids.map((id) => g.ent(id));
      const cx = es.reduce((s, x) => s + x.x, 0) / es.length, cy = es.reduce((s, x) => s + x.y, 0) / es.length;
      this.r.centerOn(cx, cy);
    }
    this.lastGroupKey = { k: n, t: now };
  }

  // ---------------------------------------------------------------- per-frame
  update(dt) {
    const g = this.g, r = this.r, m = this.m;
    if (!g) return;
    const sp = 900 * UI.settings.scrollSpeed * dt / r.zoom;
    let dx = 0, dy = 0;
    const K = (a, b) => this.keys.has(a) || this.keys.has(b) || this.keys.has(b.toUpperCase());
    if (!UI.isModalOpen()) {
      if (K('ArrowLeft', 'a')) dx -= sp;
      if (K('ArrowRight', 'd')) dx += sp;
      if (K('ArrowUp', 'w')) dy -= sp;
      if (K('ArrowDown', 's')) dy += sp;
      if (K('q', 'q')) r.rotate(-dt * 1.6);
      if (K('e', 'e')) r.rotate(dt * 1.6);
    }
    if (UI.settings.edgeScroll && m.inside && !m.down && !UI.isModalOpen() && document.hasFocus()) {
      const E = 6;
      if (m.sx <= E) dx -= sp; else if (m.sx >= r.vw - E) dx += sp;
      if (m.sy <= E) dy -= sp; else if (m.sy >= r.vh - E) dy += sp;
    }
    if (this.keys.has('PageUp')) r.rotate(-dt * 1.5);
    if (this.keys.has('PageDown')) r.rotate(dt * 1.5);
    if (dx || dy) r.panDir(dx, dy);
    const w = r.screenToWorld(m.sx, m.sy);
    m.wx = w.x; m.wy = w.y;
    this.hover = m.inside ? this.pickAt(m.sx, m.sy) : null;
    this.updatePlacement();
    const hints = { amove: 'Attack-move: left-click where to go — units fight anything on the way.', repair: 'Repair: click a damaged or unfinished friendly building.', orbital: 'Orbital Strike: click the target area.', place: this.placeType ? this.placeHint() : '' };
    UI.setHint(this.mode ? hints[this.mode] : null);
    this.canvas.style.cursor = this.mode === 'amove' || this.mode === 'orbital' ? 'crosshair' : this.hover && this.hover.owner >= 0 && g.humanId >= 0 && g.hostile(g.humanId, this.hover.owner) && this.ownSel().some((u) => u.kind === 'unit') ? 'crosshair' : 'default';
    const vr = r.viewRect();
    Sound.setListener(vr.x, vr.y, Math.min(vr.w, 4000), Math.min(vr.h, 3000));
  }

  // the construction site under the pointer (or finger)
  updatePlacement() {
    const g = this.g, m = this.m;
    if (this.mode !== 'place' || !this.placeType) return;
    const w = this.r.screenToWorld(m.sx, m.sy);
    m.wx = w.x; m.wy = w.y;
    const def = BUILDINGS[this.placeType];
    const [col, row] = HEX.cell(w.x / TILE, w.y / TILE);
    this.placement = { type: this.placeType, col, row, valid: g.canPlace(g.humanId, this.placeType, col, row) };
    if (def.line && m.down && this.lineStart) {
      const [sc, sr] = this.lineStart;
      const tiles = HEX.line(sc, sr, col, row).slice(0, 40).map(([c, r]) => [c, r, g.canPlace(g.humanId, this.placeType, c, r)]);
      this.placement.tiles = tiles;
      this.placement.cost = tiles.filter((t) => t[2]).length * def.cost.c;
    }
  }

  placeHint() {
    const def = BUILDINGS[this.placeType], pl = this.placement;
    const where = this.g.mode === 'territory' ? 'inside your borders' : 'in the lit-up area near your cities';
    if (def.line) return pl && pl.tiles ? `${pl.tiles.filter((t) => t[2]).length} walls · ${pl.cost} credits — release to build` : `Click and drag to draw a line of walls ${where}`;
    if (def.onDeposit === 'xen') return `Place the ${def.name} on a purple crystal ${where}`;
    if (def.onDeposit === 'gold') return `Place the Gold Mine on a gold deposit ${where}`;
    if (def.onDeposit === 'sea') return 'Place the Oil Rig on an orange ring out at sea';
    if (def.mine === 'land') return 'Place the mine on open land — enemies won\'t see it';
    if (def.mine === 'sea') return 'Place the naval mine on open water';
    if (def.coastal) return `Place the Harbor on the coast ${where}`;
    return `Place the ${def.name} ${where} (Shift = place several)`;
  }

  uiState() {
    return {
      selected: this.sel, hover: this.hover, box: this.box, placement: this.mode === 'place' ? this.placement : null,
      orbitalAim: this.mode === 'orbital', mouseWorld: { x: this.m.wx, y: this.m.wy }, settings: UI.settings,
    };
  }
}
