'use strict';
// Touch controls for phones and tablets.
//
//   tap                 select / command (same as a left-click)
//   double-tap          select every unit of that type on screen
//   drag (one finger)   pan the camera
//   hold, then drag     draw a selection box (or turn on Box in the touch bar)
//   pinch / twist       zoom / rotate the camera (two fingers also pan)
//   build placement     drag to aim the site, lift your finger to place it (walls: drag a line)
//
// The touch bar (right side) stands in for the keys a phone doesn't have: box select, add to
// selection (Shift), cancel / deselect (Z), jump home (H), jump to the last alert (Space), fullscreen.

const TouchCtl = {
  enabled: false,
  init() {
    // touch gestures work on any touch screen; the touch layout (body.touch) is for devices where touch is the main input
    const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.enabled = coarse || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    document.body.classList.toggle('touch', coarse);
    return this.enabled;
  },
};

const TAP_SLOP = 10;    // px a finger may wander and still count as a tap
const HOLD_MS = 380;    // hold this long without moving to start a selection box

Input.prototype.bindTouch = function () {
  if (!TouchCtl.init()) return;
  this.t = { state: null, id: -1, x0: 0, y0: 0, x: 0, y: 0, timer: 0, pinch: null };
  this.touchBox = false;   // Box toggle: one-finger drags draw a selection box instead of panning
  this.touchAdd = false;   // Add toggle: works like holding Shift
  this.r.pickSlop = 14;    // fingers are less precise than a mouse pointer
  const c = this.canvas, opt = { passive: false };
  c.addEventListener('touchstart', (e) => this.onTouchStart(e), opt);
  c.addEventListener('touchmove', (e) => this.onTouchMove(e), opt);
  c.addEventListener('touchend', (e) => this.onTouchEnd(e), opt);
  c.addEventListener('touchcancel', (e) => this.onTouchEnd(e, true), opt);
  // minimap: touch or drag to move the camera
  const mini = this.mini;
  const miniGo = (e) => {
    if (!this.active()) return;
    e.preventDefault();
    const tt = e.touches[0]; if (!tt) return;
    const rc = mini.getBoundingClientRect();
    const w = this.r.miniToWorld((tt.clientX - rc.left) * (mini.width / rc.width), (tt.clientY - rc.top) * (mini.height / rc.height));
    this.r.centerOn(w.x, w.y);
  };
  mini.addEventListener('touchstart', miniGo, opt);
  mini.addEventListener('touchmove', miniGo, opt);
  this.buildTouchBar();
  // Tooltips appear on tap (from the emulated mouse events); hide them again after a moment.
  let tipTimer = 0;
  document.addEventListener('touchend', () => {
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => UI.hideTip(), 2200);
  }, { passive: true });
};

// portrait prompt (shown by css/mobile.css during a match on a phone held upright)
document.addEventListener('click', (e) => { if (e.target.id === 'rotate-dismiss') document.body.classList.add('portrait-ok'); });

Input.prototype.shiftLike = function (e) { return !!(e && e.shiftKey) || !!this.touchAdd; };

Input.prototype.buildTouchBar = function () {
  const hud = document.getElementById('hud');
  const bar = document.createElement('div');
  bar.id = 'touchbar';
  const fs = document.fullscreenEnabled || document.webkitFullscreenEnabled;
  const btn = (act, icon, label, tip) => `<button class="tchb" data-tact="${act}" data-icon="${icon}" aria-label="${label}" data-tip="${tip}"></button>`;
  bar.innerHTML = btn('box', 'target', 'Box select', 'Box select: drag to draw a box around units')
    + btn('add', 'plus', 'Add to selection', 'Add: taps and boxes add to the selection (like Shift)')
    + btn('cancel', 'close', 'Cancel', 'Cancel what you are doing, or deselect')
    + btn('home', 'city', 'Capital', 'Jump to your capital')
    + btn('alert', 'warn', 'Last alert', 'Jump to the last alert')
    + (fs ? btn('fs', 'expand', 'Fullscreen', 'Fullscreen') : '');
  hud.appendChild(bar);
  if (window.UI && UI.fillIcons) UI.fillIcons(bar);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tact]');
    if (!b || !this.active()) return;
    const a = b.dataset.tact, g = this.g;
    if (a === 'box') { this.touchBox = !this.touchBox; b.classList.toggle('on', this.touchBox); }
    else if (a === 'add') { this.touchAdd = !this.touchAdd; b.classList.toggle('on', this.touchAdd); }
    else if (a === 'cancel') {
      if (UI.selectMenuOpen()) UI.toggleSelectMenu(false);
      if (this.mode) this.setMode(null);
      else if (this.sel.size) this.setSelection([]);
    } else if (a === 'home') {
      const me = g.humanId, cap = g.buildings.find((x) => !x.dead && x.isCity && x.owner === me && x.capital) || g.buildings.find((x) => !x.dead && x.isCity && x.owner === me);
      if (cap) this.r.centerOn(cap.x, cap.y);
    } else if (a === 'alert') {
      if (this.app.lastAlert) this.r.centerOn(this.app.lastAlert.x, this.app.lastAlert.y);
    } else if (a === 'fs') {
      const d = document, el = d.documentElement;
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) Promise.resolve(req.call(el, { navigationUI: 'hide' })).then(() => {
          if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
        }).catch(() => {});
      }
    }
  });
};

Input.prototype.onTouchStart = function (e) {
  e.preventDefault();
  if (!this.active()) return;
  Sound.init();
  if (UI.selectMenuOpen()) UI.toggleSelectMenu(false);
  const t = this.t, m = this.m;
  if (e.touches.length >= 2) {
    // a second finger turns any one-finger gesture into a camera gesture
    clearTimeout(t.timer);
    if (t.state === 'place') { m.down = false; this.lineStart = null; }
    this.box = null;
    t.state = 'multi';
    t.pinch = this.pinchInfo(e.touches);
    return;
  }
  const tt = e.changedTouches[0];
  t.id = tt.identifier; t.x0 = t.x = tt.clientX; t.y0 = t.y = tt.clientY;
  m.sx = tt.clientX; m.sy = tt.clientY;
  if (this.mode === 'place' && this.placeType) {
    // aim the construction site with the finger, place it on release
    t.state = 'place';
    m.down = true; m.btn = 0; m.ssx = tt.clientX; m.ssy = tt.clientY; m.drag = false;
    if (BUILDINGS[this.placeType].line) {
      const w0 = this.r.screenToWorld(tt.clientX, tt.clientY);
      this.lineStart = HEX.cell(w0.x / TILE, w0.y / TILE);
    }
    this.updatePlacement();
    return;
  }
  t.state = 'pending';
  clearTimeout(t.timer);
  if (!this.mode) {
    t.timer = setTimeout(() => {
      if (t.state !== 'pending') return;
      t.state = 'box';
      this.box = { x: t.x, y: t.y, w: 0, h: 0 };
      if (navigator.vibrate) navigator.vibrate(15);
    }, HOLD_MS);
  }
};

Input.prototype.touchById = function (list, id) {
  for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
  return null;
};

Input.prototype.pinchInfo = function (touches) {
  const a = touches[0], b = touches[1];
  return {
    mx: (a.clientX + b.clientX) / 2, my: (a.clientY + b.clientY) / 2,
    d: Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)),
    ang: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX),
  };
};

Input.prototype.onTouchMove = function (e) {
  e.preventDefault();
  if (!this.active()) return;
  const t = this.t, m = this.m, r = this.r;
  if (t.state === 'multi' && e.touches.length >= 2) {
    const p = this.pinchInfo(e.touches), q = t.pinch;
    r.panScreen(p.mx - q.mx, p.my - q.my);
    r.zoomAt(p.mx, p.my, p.d / q.d);
    let da = p.ang - q.ang;
    if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
    if (Math.abs(da) < 0.5) r.rotate(da); // the map turns with the fingers
    t.pinch = p;
    return;
  }
  const tt = this.touchById(e.touches, t.id);
  if (!tt) return;
  const dx = tt.clientX - t.x, dy = tt.clientY - t.y;
  t.x = tt.clientX; t.y = tt.clientY;
  if (t.state === 'pending' && Math.abs(t.x - t.x0) + Math.abs(t.y - t.y0) > TAP_SLOP) {
    clearTimeout(t.timer);
    t.state = this.touchBox && !this.mode ? 'box' : 'pan';
    if (t.state === 'pan') r.panScreen(t.x - t.x0, t.y - t.y0);
    return;
  }
  if (t.state === 'pan') r.panScreen(dx, dy);
  else if (t.state === 'box') this.box = { x: Math.min(t.x0, t.x), y: Math.min(t.y0, t.y), w: Math.abs(t.x - t.x0), h: Math.abs(t.y - t.y0) };
  else if (t.state === 'place') { m.sx = t.x; m.sy = t.y; this.updatePlacement(); }
};

Input.prototype.onTouchEnd = function (e, cancelled) {
  e.preventDefault();
  const t = this.t, m = this.m;
  if (!this.active()) { t.state = null; return; }
  if (t.state === 'multi') {
    // lifting one of two fingers: keep panning with the one that is left
    if (e.touches.length === 1) {
      const tt = e.touches[0];
      t.state = 'pan'; t.id = tt.identifier; t.x = t.x0 = tt.clientX; t.y = t.y0 = tt.clientY;
    } else if (!e.touches.length) t.state = null;
    return;
  }
  if (!this.touchById(e.changedTouches, t.id)) return;
  clearTimeout(t.timer);
  const st = t.state;
  t.state = null;
  if (cancelled) { this.box = null; m.down = false; this.lineStart = null; return; }
  const x = t.x, y = t.y, add = this.shiftLike();
  m.sx = x; m.sy = y;
  if (st === 'place') {
    this.updatePlacement(); // while the finger still counts as down, so a wall line keeps its tiles
    m.down = false;
    const w = this.r.screenToWorld(x, y);
    this.modeClick(w.x, w.y, add, x, y);
    return;
  }
  if (st === 'box') {
    const b = this.box; this.box = null;
    if (b && b.w + b.h > 8) this.boxSelect(b, add);
    return;
  }
  if (st !== 'pending') return;
  // a tap
  if (this.mode) { const w = this.r.screenToWorld(x, y); this.modeClick(w.x, w.y, add, x, y); }
  else this.clickSelect(x, y, add, false);
};

