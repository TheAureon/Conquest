'use strict';
// Game feel ("juice") for the player: hit-stop, kill streaks with rising-pitch confirms, big slam
// callouts for captures and Cores, floating text, screen flashes and rolling resource counters.
// Purely presentational: it reads game events and never changes the simulation.

const Juice = (() => {
  let hitstop = 0, hitScale = 1;      // real-time seconds of slow motion left, and how slow
  let streak = 0, streakT = 0, best = 0; // player kills chained within STREAK_WINDOW seconds
  let calloutT = 0, maxVet = 0, retT = 0;
  const STREAK_WINDOW = 3.2;
  const TIERS = [[3, 'TRIPLE KILL'], [5, 'MULTI KILL'], [8, 'RAMPAGE'], [12, 'WAR MACHINE'], [20, 'ANNIHILATION'], [35, 'APOCALYPSE']];
  const nums = new Map(); // element → { shown, target }

  const $ = (s) => document.querySelector(s);

  function ensureDom() {
    if ($('#juice-flash')) return;
    const hud = document.getElementById('hud') || document.body;
    const mk = (id) => { const d = document.createElement('div'); d.id = id; hud.appendChild(d); return d; };
    mk('juice-flash');
    mk('juice-callout').innerHTML = '<b></b><small></small>';
    mk('juice-combo').innerHTML = '<b></b><span>KILL STREAK</span><i></i>';
  }

  // slow the simulation for a moment (the strongest hit wins; they don't stack)
  function stop(sec, scale = 0.1) {
    if (sec >= hitstop) { hitstop = sec; hitScale = scale; }
  }
  function timeScale() { return hitstop > 0 ? hitScale : 1; }

  function flash(color = '#ffffff', strength = 0.35) {
    const f = $('#juice-flash');
    if (!f || UI.settings.shake === false) return;
    f.style.background = color;
    f.style.transition = 'none'; f.style.opacity = strength;
    void f.offsetWidth; // restart the fade
    f.style.transition = 'opacity .45s ease-out'; f.style.opacity = 0;
  }

  function callout(title, sub = '', color = '#ffd34d', big = false) {
    const c = $('#juice-callout');
    if (!c) return;
    c.querySelector('b').textContent = title;
    c.querySelector('small').textContent = sub;
    c.style.setProperty('--jc', color);
    c.classList.remove('show', 'big'); void c.offsetWidth;
    c.classList.add('show'); if (big) c.classList.add('big');
    calloutT = big ? 2.4 : 1.7;
    Sound.play('slam');
  }

  function renderCombo() {
    const el = $('#juice-combo');
    if (!el) return;
    const on = streak >= 2 && streakT > 0;
    el.classList.toggle('on', on);
    if (!on) return;
    el.querySelector('i').style.width = (streakT / STREAK_WINDOW * 100) + '%';
  }

  function bumpCombo() {
    const el = $('#juice-combo');
    if (!el) return;
    el.querySelector('b').textContent = '×' + streak;
    el.style.setProperty('--heat', Math.min(1, streak / 20));
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  }

  function onKill(e, g, R) {
    streak = streakT > 0 ? streak + 1 : 1;
    streakT = STREAK_WINDOW;
    best = Math.max(best, streak);
    // each chained kill confirms a little higher: the "one more" hook
    const pitch = Math.min(2.2, 1 + (streak - 1) * 0.06);
    Sound.play(e.big ? 'killBig' : 'kill', undefined, undefined, pitch);
    if (R.tileVisible(e.x, e.y)) {
      R.floatText(e.x, e.y, e.unit ? (streak > 1 ? '✕' + streak : '✕') : '☠ ' + e.name, e.unit ? '#ffe27a' : '#ff9a4d', e.unit ? 14 + Math.min(10, streak) : 17, 1.1);
    }
    if (e.big) stop(0.06, 0.15);
    if (streak >= 2) bumpCombo();
    const tier = TIERS.find((t) => t[0] === streak);
    if (tier) {
      callout(tier[1], streak + ' kills', streak >= 12 ? '#ff5a3d' : '#ffd34d', streak >= 12);
      Sound.play('streak');
      stop(0.12, 0.2);
      if (streak >= 8) R.addTrauma(0.25, R.cam.x / TILE, R.cam.y / TILE);
    }
    void g;
  }

  function onEvent(e, app) {
    const g = app.game, R = app.renderer, me = g.humanId;
    if (me < 0 || !R) return;
    switch (e.t) {
      case 'killed':
        if (e.killer === me && e.owner !== me) onKill(e, g, R);
        break;
      case 'captured': {
        const pc = g.players[e.owner];
        if (e.owner === me) {
          callout('CITY CAPTURED', e.c && e.c.name, pc ? pc.color : '#5dff8a');
          stop(0.18, 0.12);
          flash(pc ? pc.color : '#ffffff', 0.22);
          R.floatText(e.c.x, e.c.y, '+ ' + e.c.name, '#7dffa4', 20, 1.8, 2);
          Sound.play('coin');
        } else if (e.old === me) {
          callout('CITY LOST', e.c && e.c.name, '#ff5050');
          flash('#ff2020', 0.18);
        }
        break;
      }
      case 'promoted':
        if (e.owner === me) {
          maxVet = Math.max(maxVet, e.rank);
          const name = VETERANCY[e.rank][1].toUpperCase();
          R.floatText(e.x, e.y, '▲ ' + name, '#ffd34d', 18, 1.6, 1.6);
          Sound.play('research');
          if (e.rank >= 3) callout('HERO PROMOTED', e.u.def.name + ' · ' + e.u.kills + ' kills', '#ffd34d');
        }
        break;
      case 'coreDestroyed':
        if (e.att === me) { callout('CORE DESTROYED', g.players[e.loser].name + ' has fallen', '#ffb020', true); stop(0.35, 0.08); flash('#ffffff', 0.55); }
        else if (e.loser === me) flash('#ff0000', 0.4);
        break;
      case 'fx':
        if (e.fx === 'levelup' && e.owner === me && e.level) R.floatText(e.x, e.y, 'LEVEL ' + e.level, '#ffd34d', 22, 1.8, 2.2);
        else if (e.fx === 'built' && e.owner === me && !e.wall) { R.floatText(e.x, e.y, '✓ ' + e.name, '#9fe8ff', 14, 1.2, 1.4); Sound.play('pop', e.x, e.y); }
        else if (e.fx === 'orbital') { flash('#dffcff', 0.3); stop(0.1, 0.15); }
        break;
      case 'gameover':
        stop(0.7, 0.25); // final blow in slow motion before the end screen
        if (e.humanWon) flash('#fff6c0', 0.4);
        break;
      default:
    }
  }

  // a number that rolls toward its value instead of snapping, and pulses on big gains or spending
  function num(el, value) {
    if (!el) return;
    let n = nums.get(el);
    if (!n) { n = { shown: value, target: value }; nums.set(el, n); el.textContent = Util.short(value); return; }
    const d = value - n.target;
    n.target = value;
    const box = el.closest('.res') || el;
    if (d >= 40) pulse(box, 'gain');
    else if (d <= -15) pulse(box, 'spend');
  }
  function pulse(el, cls) {
    el.classList.remove('gain', 'spend'); void el.offsetWidth; el.classList.add(cls);
  }

  function update(dt) {
    if (hitstop > 0) hitstop = Math.max(0, hitstop - dt);
    if ((retT -= dt) <= 0 && typeof Retention !== 'undefined' && typeof App !== 'undefined' && !App.demo) { retT = 1; Retention.tick(App.game); }
    if (streakT > 0) { streakT -= dt; if (streakT <= 0) streak = 0; }
    renderCombo();
    if (calloutT > 0) { calloutT -= dt; if (calloutT <= 0) { const c = $('#juice-callout'); if (c) c.classList.remove('show', 'big'); } }
    for (const [el, n] of nums) {
      if (!el.isConnected) { nums.delete(el); continue; }
      if (Math.abs(n.target - n.shown) < 0.5) { n.shown = n.target; } else n.shown += (n.target - n.shown) * Math.min(1, dt * 9);
      el.textContent = Util.short(Math.round(n.shown));
    }
  }

  function reset() {
    hitstop = 0; streak = 0; streakT = 0; best = 0; calloutT = 0; maxVet = 0; retT = 1; nums.clear();
    const c = $('#juice-callout'); if (c) c.classList.remove('show', 'big');
  }

  return { ensureDom, onEvent, update, stop, timeScale, flash, callout, num, reset, get best() { return best; }, get maxVet() { return maxVet; } };
})();
