'use strict';
// GSCD boot & main loop. A live AI-vs-AI battle plays behind the main menu.

const App = {
  game: null, renderer: null, input: null, speed: 1, prevSpeed: 1, pauseCount: 0, acc: 0, last: 0, demo: false, lastAlert: null,

  init() {
    this.renderer = new Renderer(document.getElementById('game'), document.getElementById('minimap'), document.getElementById('overlay'));
    this.renderer.shadows = UI.settings.shadows !== false;
    // build-bar and panel icons wear the player's army skin when drawn in their colour
    Sprites.iconProvider = (t, c, sz) => {
      const g = this.game, me = g && !this.demo && g.humanId >= 0 ? g.players[g.humanId] : null;
      return this.renderer.icon(t, c, sz, me && me.color === c ? me.skin : '');
    };
    this.input = new Input(this);
    UI.init(this);
    window.addEventListener('resize', () => { this.renderer.resize(); this.renderer.clampCam(); });
    this.startDemo();
    requestAnimationFrame((t) => this.loop(t));
    window.gscd = this; // handy for debugging from the console
  },

  startDemo() {
    const n = 6, names = Util.rng(7).shuffle(FACTION_NAMES.slice());
    const players = [];
    for (let i = 0; i < n; i++) players.push({ name: names[i], color: PLAYER_COLORS[i], type: 'ai', difficulty: i % 2 ? 'hard' : 'normal' });
    this.game = new Game({
      mode: 'conquest', map: { kind: 'random', size: 'small', style: 'continents', villages: 'many' }, players,
      startRes: 'high', dipStart: 'war', alliances: true, peaceTime: 0, territoryGoal: 50, seed: (Math.random() * 1e9) >>> 0,
    });
    this.demo = true;
    this.renderer.setGame(this.game);
    this.renderer.shakeScale = 0.3; // keep the menu backdrop calm
    this.renderer.cam.dist = 30; this.renderer.cam.yaw = 0;
    this.renderer.centerOn(this.game.W * TILE / 2, this.game.H * TILE / 2);
    this.demoT = 0;
    // fast-forward so the menu shows an active battlefield
    for (let i = 0; i < 30 * 150; i++) this.game.update(STEP);
    this.game.events.length = 0;
    UI.showScreen('menu');
  },

  startGame(cfg) {
    try {
      this.game = new Game(cfg);
    } catch (err) {
      console.error(err);
      UI.flashHint('Could not create the map: ' + err.message, 5);
      return;
    }
    this.demo = false;
    this.renderer.setGame(this.game);
    this.renderer.shakeScale = UI.settings.shake === false ? 0 : 1;
    Juice.ensureDom(); Juice.reset(); Retention.onMatchStart();
    this.input.reset();
    this.speed = 1; this.pauseCount = 0; this.acc = 0; this.lastAlert = null;
    this.renderer.cam.dist = 22; this.renderer.cam.yaw = 0;
    const me = this.game.humanId;
    const cap = this.game.ent(this.game.players[me].capitalId);
    this.renderer.centerOn(cap.x, cap.y);
    this.lastAlert = { x: cap.x, y: cap.y };
    UI.onGameStart();
    Sound.init();
  },

  toMenu() {
    UI.closeModal();
    this.pauseCount = 0;
    this.startDemo();
  },

  setSpeed(s) { if (s === 0 && this.speed !== 0) this.prevSpeed = this.speed; this.speed = s; },
  pushPause() { this.pauseCount++; },
  popPause() { this.pauseCount = Math.max(0, this.pauseCount - 1); },

  loop(ts) {
    const dt = Math.min(0.1, (ts - (this.last || ts)) / 1000);
    this.last = ts;
    const g = this.game;
    if (g) {
      const eff = this.demo ? (document.getElementById('setup').classList.contains('hidden') ? 1 : 0) : this.pauseCount > 0 ? 0 : this.speed * Juice.timeScale();
      this.acc += dt * eff;
      let steps = 0;
      while (this.acc >= STEP && steps < 12) { this.renderer.remember(); g.update(STEP); this.acc -= STEP; steps++; }
      if (steps >= 12) this.acc = 0;
      for (const e of g.events) {
        this.renderer.onEvent(e);
        if (this.demo) continue;
        if (e.t === 'sound') Sound.play(e.s, e.x, e.y);
        else { UI.onEvent(e); Juice.onEvent(e, this); }
      }
      g.events.length = 0;
      if (this.demo) {
        this.demoT += dt;
        const R = this.renderer, cx = g.W * TILE / 2, cy = g.H * TILE / 2;
        R.cam.yaw = this.demoT * 0.04;
        R.centerOn(cx + Math.cos(this.demoT * 0.05) * g.W * TILE * 0.22, cy + Math.sin(this.demoT * 0.07) * g.H * TILE * 0.2);
        if (g.over && this.demoT > 5) this.startDemo();
      } else this.input.update(dt);
      // the setup screen covers the whole view: don't spend time rendering the demo battle behind it
      const hidden = this.demo && !document.getElementById('setup').classList.contains('hidden');
      if (!hidden) this.renderer.render(eff ? dt * Math.min(eff, 1.5) : 0, this.input.uiState(), Math.min(1, this.acc / STEP));
      if (!this.demo) { UI.update(dt); Juice.update(this.pauseCount > 0 ? 0 : dt); }
    }
    requestAnimationFrame((t) => this.loop(t));
  },
};

window.addEventListener('load', () => App.init());
