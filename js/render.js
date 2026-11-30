'use strict';
// Canvas renderer: cached terrain chunks, territory overlay & borders, entities, effects, fog, minimap.

const CHUNK = 16;

class Renderer {
  constructor(canvas, minimap) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mini = minimap;
    this.mctx = minimap.getContext('2d');
    this.cam = { x: 0, y: 0, zoom: 1 };
    this.particles = [];
    this.tracers = [];
    this.marks = [];
    this.rubble = [];
    this.warnings = [];
    this.shake = 0;
    this.game = null;
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.vw = window.innerWidth; this.vh = window.innerHeight;
    this.canvas.width = Math.floor(this.vw * dpr); this.canvas.height = Math.floor(this.vh * dpr);
    this.canvas.style.width = this.vw + 'px'; this.canvas.style.height = this.vh + 'px';
  }

  setGame(g) {
    this.game = g;
    this.chunks = new Map();
    this.particles = []; this.tracers = []; this.marks = []; this.rubble = []; this.warnings = [];
    this.terrCanvas = document.createElement('canvas');
    this.terrCanvas.width = g.W; this.terrCanvas.height = g.H;
    this.terrVer = -1;
    this.fogCanvas = document.createElement('canvas');
    this.fogCanvas.width = g.W; this.fogCanvas.height = g.H;
    this.fogVer = -1;
    this.miniBase = document.createElement('canvas');
    this.miniBase.width = g.W; this.miniBase.height = g.H;
    const mc = this.miniBase.getContext('2d'), img = mc.createImageData(g.W, g.H);
    for (let i = 0; i < g.W * g.H; i++) {
      const [r, gg, b] = Color.parse(TERRAIN[g.map.tiles[i]].color);
      const v = 0.9 + Util.hash2(i % g.W, (i / g.W) | 0, 3) * 0.2;
      img.data[i * 4] = r * v; img.data[i * 4 + 1] = gg * v; img.data[i * 4 + 2] = b * v; img.data[i * 4 + 3] = 255;
    }
    for (const d of g.map.deposits) { const i = d.y * g.W + d.x; img.data[i * 4] = 200; img.data[i * 4 + 1] = 120; img.data[i * 4 + 2] = 255; }
    mc.putImageData(img, 0, 0);
    this.miniT = 0;
  }

  // ---------------------------------------------------------------- camera
  screenToWorld(sx, sy) { return { x: this.cam.x + sx / this.cam.zoom, y: this.cam.y + sy / this.cam.zoom }; }
  worldToScreen(wx, wy) { return { x: (wx - this.cam.x) * this.cam.zoom, y: (wy - this.cam.y) * this.cam.zoom }; }
  clampCam() {
    const g = this.game; if (!g) return;
    const vw = this.vw / this.cam.zoom, vh = this.vh / this.cam.zoom;
    const mw = g.W * TILE, mh = g.H * TILE;
    const pad = 200;
    this.cam.x = mw + pad * 2 < vw ? (mw - vw) / 2 : Util.clamp(this.cam.x, -pad, mw - vw + pad);
    this.cam.y = mh + pad * 2 < vh ? (mh - vh) / 2 : Util.clamp(this.cam.y, -pad, mh - vh + pad + 120);
  }
  centerOn(x, y) { this.cam.x = x - this.vw / this.cam.zoom / 2; this.cam.y = y - this.vh / this.cam.zoom / 2; this.clampCam(); }
  zoomAt(sx, sy, f) {
    const before = this.screenToWorld(sx, sy);
    this.cam.zoom = Util.clamp(this.cam.zoom * f, 0.35, 2.2);
    this.cam.x = before.x - sx / this.cam.zoom; this.cam.y = before.y - sy / this.cam.zoom;
    this.clampCam();
  }

  // ---------------------------------------------------------------- terrain chunks
  chunk(cx, cy) {
    const key = cy * 1000 + cx;
    let c = this.chunks.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = CHUNK * TILE;
    const ctx = c.getContext('2d');
    const g = this.game, m = g.map;
    for (let ty = 0; ty < CHUNK; ty++) for (let tx = 0; tx < CHUNK; tx++) {
      const x = cx * CHUNK + tx, y = cy * CHUNK + ty;
      if (x >= g.W || y >= g.H) continue;
      this.drawTile(ctx, m, x, y, tx * TILE, ty * TILE);
    }
    this.chunks.set(key, c);
    return c;
  }

  drawTile(ctx, m, x, y, px, py) {
    const W = m.w, H = m.h;
    const t = m.tiles[y * W + x];
    const at = (xx, yy) => (xx < 0 || yy < 0 || xx >= W || yy >= H ? t : m.tiles[yy * W + xx]);
    const h = (k) => Util.hash2(x * 3 + k, y * 7 - k, 91);
    const info = TERRAIN[t];
    let base = info.color;
    if (t === T.FOREST) base = TERRAIN[T.GRASS].color;
    ctx.fillStyle = Color.shade(base, (h(0) - 0.5) * 0.08);
    ctx.fillRect(px, py, TILE, TILE);
    const water = (tt) => tt === T.DEEP || tt === T.SHALLOW;
    switch (t) {
      case T.DEEP:
      case T.SHALLOW: {
        ctx.strokeStyle = t === T.DEEP ? 'rgba(120,180,230,0.18)' : 'rgba(170,220,250,0.22)';
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 2; k++) {
          const wx = px + h(k + 1) * 22, wy = py + 6 + h(k + 5) * 20;
          ctx.beginPath(); ctx.moveTo(wx, wy); ctx.quadraticCurveTo(wx + 4, wy - 3, wx + 8, wy); ctx.stroke();
        }
        if (t === T.SHALLOW) { ctx.fillStyle = 'rgba(210,200,150,0.12)'; ctx.fillRect(px + h(9) * 24, py + h(10) * 24, 6, 4); }
        // foam next to land
        ctx.fillStyle = 'rgba(230,245,255,0.25)';
        if (!water(at(x, y - 1))) ctx.fillRect(px, py, TILE, 3);
        if (!water(at(x, y + 1))) ctx.fillRect(px, py + TILE - 3, TILE, 3);
        if (!water(at(x - 1, y))) ctx.fillRect(px, py, 3, TILE);
        if (!water(at(x + 1, y))) ctx.fillRect(px + TILE - 3, py, 3, TILE);
        if (t === T.DEEP) {
          ctx.fillStyle = 'rgba(80,150,200,0.25)';
          if (at(x, y - 1) === T.SHALLOW) ctx.fillRect(px, py, TILE, 6);
          if (at(x, y + 1) === T.SHALLOW) ctx.fillRect(px, py + TILE - 6, TILE, 6);
          if (at(x - 1, y) === T.SHALLOW) ctx.fillRect(px, py, 6, TILE);
          if (at(x + 1, y) === T.SHALLOW) ctx.fillRect(px + TILE - 6, py, 6, TILE);
        }
        break;
      }
      case T.GRASS:
      case T.WASTE:
      case T.SAND: {
        for (let k = 0; k < 4; k++) {
          ctx.fillStyle = h(k + 20) > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
          ctx.fillRect(px + h(k + 30) * 28, py + h(k + 40) * 28, 2 + h(k) * 3, 2);
        }
        if (t === T.WASTE) {
          ctx.strokeStyle = 'rgba(30,20,10,0.25)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(px + h(50) * 32, py + h(51) * 32); ctx.lineTo(px + h(52) * 32, py + h(53) * 32); ctx.lineTo(px + h(54) * 32, py + h(55) * 32); ctx.stroke();
        }
        break;
      }
      case T.FOREST: {
        const n = 3 + Math.floor(h(3) * 2);
        for (let k = 0; k < n; k++) {
          const tx2 = px + 5 + h(k + 60) * 22, ty2 = py + 5 + h(k + 70) * 22, r = 6 + h(k + 80) * 4;
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(tx2 + 2, ty2 + 3, r, 0, 7); ctx.fill();
          ctx.fillStyle = Color.shade('#2e5a2a', (h(k + 90) - 0.5) * 0.2); ctx.beginPath(); ctx.arc(tx2, ty2, r, 0, 7); ctx.fill();
          ctx.fillStyle = 'rgba(140,200,110,0.28)'; ctx.beginPath(); ctx.arc(tx2 - r * 0.3, ty2 - r * 0.3, r * 0.5, 0, 7); ctx.fill();
        }
        break;
      }
      case T.HILL: {
        ctx.strokeStyle = 'rgba(255,240,200,0.18)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px + 16 + (h(4) - 0.5) * 8, py + 22, 10, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
        ctx.beginPath(); ctx.arc(px + 16 + (h(4) - 0.5) * 8, py + 24, 12, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
        break;
      }
      case T.MOUNTAIN: {
        const cx = px + 16 + (h(5) - 0.5) * 6, top = py + 2 + h(6) * 6;
        ctx.fillStyle = '#58534d'; ctx.beginPath(); ctx.moveTo(px - 2, py + TILE); ctx.lineTo(cx, top); ctx.lineTo(px + TILE + 2, py + TILE); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#8c857c'; ctx.beginPath(); ctx.moveTo(px - 2, py + TILE); ctx.lineTo(cx, top); ctx.lineTo(cx - 2, py + TILE); ctx.closePath(); ctx.fill();
        if (h(7) > 0.45) { ctx.fillStyle = '#e8ecef'; ctx.beginPath(); ctx.moveTo(cx - 5, top + 7); ctx.lineTo(cx, top); ctx.lineTo(cx + 5, top + 7); ctx.closePath(); ctx.fill(); }
        break;
      }
      case T.ROAD: {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(px, py, TILE, 2); ctx.fillRect(px, py + TILE - 2, TILE, 2);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(px + 13, py + 14, 6, 3);
        break;
      }
    }
    // soft edges from neighbouring land types
    if (TERRAIN[t].land && t !== T.MOUNTAIN) {
      const sand = 'rgba(200,180,120,0.5)';
      if (water(at(x, y - 1))) { ctx.fillStyle = sand; ctx.fillRect(px, py, TILE, 4); }
      if (water(at(x, y + 1))) { ctx.fillStyle = sand; ctx.fillRect(px, py + TILE - 4, TILE, 4); }
      if (water(at(x - 1, y))) { ctx.fillStyle = sand; ctx.fillRect(px, py, 4, TILE); }
      if (water(at(x + 1, y))) { ctx.fillStyle = sand; ctx.fillRect(px + TILE - 4, py, 4, TILE); }
    }
  }

  // ---------------------------------------------------------------- overlays
  updateTerritory() {
    const g = this.game;
    if (this.terrVer === g.terrVersion) return;
    this.terrVer = g.terrVersion;
    const ctx = this.terrCanvas.getContext('2d');
    const img = ctx.createImageData(g.W, g.H);
    const cols = g.players.map((p) => Color.parse(p.color));
    for (let i = 0; i < g.W * g.H; i++) {
      const o = g.terrOwner[i];
      if (o < 0) continue;
      const c = cols[o];
      img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 46;
    }
    ctx.putImageData(img, 0, 0);
    // border paths per owner
    this.borderPaths = g.players.map(() => new Path2D());
    const s = g.borderSegs, ins = 2;
    for (let k = 0; k < s.length; k += 4) {
      const o = s[k], x = s[k + 1] * TILE, y = s[k + 2] * TILE, d = s[k + 3];
      const p = this.borderPaths[o];
      if (d === 0) { p.moveTo(x + TILE - ins, y); p.lineTo(x + TILE - ins, y + TILE); }
      else if (d === 1) { p.moveTo(x + ins, y); p.lineTo(x + ins, y + TILE); }
      else if (d === 2) { p.moveTo(x, y + TILE - ins); p.lineTo(x + TILE, y + TILE - ins); }
      else { p.moveTo(x, y + ins); p.lineTo(x + TILE, y + ins); }
    }
  }

  updateFog() {
    const g = this.game;
    if (this.fogVer === g.fogVersion) return;
    this.fogVer = g.fogVersion;
    const ctx = this.fogCanvas.getContext('2d');
    const img = ctx.createImageData(g.W, g.H);
    for (let i = 0; i < g.W * g.H; i++) {
      img.data[i * 4 + 3] = g.visible[i] ? 0 : g.explored[i] ? 135 : 255;
      img.data[i * 4] = 6; img.data[i * 4 + 1] = 9; img.data[i * 4 + 2] = 14;
    }
    ctx.putImageData(img, 0, 0);
  }

  fogActive() { const g = this.game; return g.fogOn && g.humanId >= 0 && !g.humanDefeated; }
  tileVisible(x, y) {
    if (!this.fogActive()) return true;
    const g = this.game, tx = Util.clamp(Math.floor(x / TILE), 0, g.W - 1), ty = Util.clamp(Math.floor(y / TILE), 0, g.H - 1);
    return g.visible[ty * g.W + tx] === 1;
  }
  tileExplored(x, y) {
    if (!this.fogActive()) return true;
    const g = this.game, tx = Util.clamp(Math.floor(x / TILE), 0, g.W - 1), ty = Util.clamp(Math.floor(y / TILE), 0, g.H - 1);
    return g.explored[ty * g.W + tx] === 1;
  }

  // ---------------------------------------------------------------- events -> effects
  onEvent(e) {
    if (e.t !== 'fx') return;
    const P = this.particles;
    const add = (o) => { if (P.length < 2500) P.push(o); };
    switch (e.fx) {
      case 'tracer': this.tracers.push({ ...e, life: 0.07, max: 0.07 }); break;
      case 'muzzle': add({ x: e.x, y: e.y, vx: 0, vy: 0, life: 0.08, max: 0.08, size: e.kind === 'cannon' ? 7 : 4, color: e.kind === 'plasma' ? '#a8f6ff' : '#ffe08a', glow: true }); break;
      case 'explosion':
      case 'death': {
        const s = e.size || 1;
        if (e.fx === 'death') {
          for (let i = 0; i < 6; i++) add({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, life: 0.5, max: 0.5, size: 2, color: '#8a1c1c' });
          this.rubble.push({ x: e.x, y: e.y, life: 12, size: 4, blood: true });
          break;
        }
        add({ x: e.x, y: e.y, vx: 0, vy: 0, life: 0.18, max: 0.18, size: 14 * s, color: '#fff2c0', glow: true, grow: 1.5 });
        for (let i = 0; i < 8 * s; i++) {
          const a = Math.random() * 6.28, sp = (30 + Math.random() * 90) * s;
          add({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.4, max: 0.8, size: (3 + Math.random() * 4) * s, color: Math.random() < 0.5 ? '#ff9a3c' : '#ffcf4a', glow: true, drag: 3 });
        }
        for (let i = 0; i < 5 * s; i++) {
          const a = Math.random() * 6.28, sp = (10 + Math.random() * 30) * s;
          add({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10, life: 1 + Math.random() * 1.2, max: 2.2, size: (5 + Math.random() * 6) * s, color: 'rgba(60,60,60,0.5)', smoke: true, grow: 1.2, drag: 1 });
        }
        if (s >= 1.4) { this.rubble.push({ x: e.x, y: e.y, life: 20, size: 8 * s }); this.shake = Math.min(8, this.shake + s * 1.5); }
        break;
      }
      case 'plasmaHit':
        add({ x: e.x, y: e.y, vx: 0, vy: 0, life: 0.25, max: 0.25, size: 10, color: '#9ff8ff', glow: true, grow: 1.6 });
        for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28; add({ x: e.x, y: e.y, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, life: 0.3, max: 0.3, size: 2.5, color: '#d4fbff', glow: true, drag: 4 }); }
        break;
      case 'spark':
        for (let i = 0; i < 3; i++) add({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 70, vy: -Math.random() * 70, life: 0.35, max: 0.35, size: 1.8, color: '#ffe27a', glow: true, grav: 160 });
        break;
      case 'rubble': this.rubble.push({ x: e.x, y: e.y, life: 40, size: e.size * 18 }); break;
      case 'capture':
      case 'levelup':
        this.marks.push({ x: e.x, y: e.y, life: 1.2, max: 1.2, color: this.game.players[e.owner] ? this.game.players[e.owner].color : '#ffffff', ring: true, big: true });
        break;
      case 'orbitalWarn': this.warnings.push({ x: e.x, y: e.y, life: e.dur, max: e.dur }); break;
      case 'orbital':
        add({ x: e.x, y: e.y, vx: 0, vy: 0, life: 0.6, max: 0.6, size: ORBITAL.radius * TILE * 1.1, color: '#e6fbff', glow: true, grow: 1.2 });
        this.beams = this.beams || [];
        this.beams.push({ x: e.x, y: e.y, life: 0.7, max: 0.7 });
        for (let i = 0; i < 40; i++) {
          const a = Math.random() * 6.28, sp = 60 + Math.random() * 200;
          add({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.6, max: 1.2, size: 4 + Math.random() * 6, color: Math.random() < 0.5 ? '#8ff3ff' : '#ffffff', glow: true, drag: 2 });
        }
        this.rubble.push({ x: e.x, y: e.y, life: 30, size: ORBITAL.radius * TILE });
        this.shake = 14;
        break;
    }
  }

  addMoveMark(x, y, attack) { this.marks.push({ x, y, life: 0.5, max: 0.5, color: attack ? '#ff5050' : '#5dff8a' }); }

  updateFx(dt) {
    for (const p of this.particles) {
      p.life -= dt;
      if (p.drag) { p.vx *= 1 - Math.min(1, p.drag * dt); p.vy *= 1 - Math.min(1, p.drag * dt); }
      if (p.grav) p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const a of [this.tracers, this.marks, this.rubble, this.warnings, this.beams || []]) for (const t of a) t.life -= dt;
    this.tracers = this.tracers.filter((t) => t.life > 0);
    this.marks = this.marks.filter((t) => t.life > 0);
    this.rubble = this.rubble.filter((t) => t.life > 0);
    this.warnings = this.warnings.filter((t) => t.life > 0);
    if (this.beams) this.beams = this.beams.filter((t) => t.life > 0);
    this.shake = Math.max(0, this.shake - dt * 25);
    // rocket smoke trails
    for (const pr of this.game.projectiles) {
      if (pr.kind === 'rocket' && Math.random() < 0.8) this.particles.push({ x: pr.x, y: pr.y, vx: 0, vy: 0, life: 0.5, max: 0.5, size: 3, color: 'rgba(200,200,200,0.4)', smoke: true, grow: 1.5 });
    }
  }

  // ---------------------------------------------------------------- main draw
  render(dt, ui) {
    const g = this.game, ctx = this.ctx, cam = this.cam, z = cam.zoom, dpr = this.dpr;
    if (!g) return;
    this.updateFx(dt);
    this.updateTerritory();
    if (this.fogActive()) this.updateFog();
    const t = g.time;
    const sx = this.shake ? (Math.random() - 0.5) * this.shake : 0, sy = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1622'; ctx.fillRect(0, 0, this.vw, this.vh);
    ctx.setTransform(z * dpr, 0, 0, z * dpr, (-cam.x * z + sx) * dpr, (-cam.y * z + sy) * dpr);
    const vx0 = cam.x, vy0 = cam.y, vx1 = cam.x + this.vw / z, vy1 = cam.y + this.vh / z;
    const inView = (x, y, r) => x + r > vx0 && x - r < vx1 && y + r > vy0 && y - r < vy1;

    // terrain
    const cs = CHUNK * TILE;
    const c0 = Math.max(0, Math.floor(vx0 / cs)), c1 = Math.min(Math.ceil(g.W / CHUNK) - 1, Math.floor(vx1 / cs));
    const r0 = Math.max(0, Math.floor(vy0 / cs)), r1 = Math.min(Math.ceil(g.H / CHUNK) - 1, Math.floor(vy1 / cs));
    ctx.imageSmoothingEnabled = z < 1;
    for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) ctx.drawImage(this.chunk(cx, cy), cx * cs, cy * cs);

    // rubble
    for (const r of this.rubble) {
      if (!inView(r.x, r.y, r.size)) continue;
      ctx.fillStyle = r.blood ? `rgba(90,20,20,${Math.min(0.5, r.life / 12)})` : `rgba(25,22,20,${Math.min(0.45, r.life / 20)})`;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.size, 0, 7); ctx.fill();
    }

    // territory
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.terrCanvas, 0, 0, g.W * TILE, g.H * TILE);
    ctx.lineWidth = 3 / Math.max(0.6, z);
    if (this.borderPaths) {
      g.players.forEach((p, i) => {
        ctx.strokeStyle = Color.rgba(p.color, 0.85);
        ctx.stroke(this.borderPaths[i]);
      });
    }

    // deposits
    for (let i = 0; i < g.map.deposits.length; i++) {
      const d = g.map.deposits[i];
      const x = (d.x + 0.5) * TILE, y = (d.y + 0.5) * TILE;
      if (!inView(x, y, 20) || g.blocked[d.y * g.W + d.x]) continue;
      if (!this.tileExplored(x, y)) continue;
      Sprites.deposit(ctx, x, y, t, i);
    }

    // buildings
    const sel = ui.selected;
    for (const b of g.buildings) {
      if (b.dead) continue;
      const S = b.size * TILE;
      if (!inView(b.x, b.y, S)) continue;
      const vis = this.tileVisible(b.x, b.y);
      if (!vis && !(b.seen && this.tileExplored(b.x, b.y))) continue;
      const owner = vis ? b.owner : b.seenOwner;
      const color = owner >= 0 ? g.players[owner].color : NEUTRAL_COLOR;
      ctx.save(); ctx.translate(b.tx * TILE, b.ty * TILE);
      if (!vis) ctx.globalAlpha = 0.7;
      Sprites.building(ctx, vis ? b : { ...b, owner, level: b.seenLevel || b.level, isGhost: true }, color, t);
      ctx.restore();
      if (sel.has(b.id)) {
        ctx.strokeStyle = '#5dff8a'; ctx.lineWidth = 2 / z;
        const x0 = b.tx * TILE - 3, y0 = b.ty * TILE - 3, L = 10;
        ctx.beginPath();
        for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x0 + S + 6, y0, -1, 1], [x0, y0 + S + 6, 1, -1], [x0 + S + 6, y0 + S + 6, -1, -1]]) {
          ctx.moveTo(cx + dx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * L);
        }
        ctx.stroke();
        if (b.rally && b.owner === g.humanId) {
          ctx.strokeStyle = 'rgba(93,255,138,0.6)'; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.rally.x, b.rally.y); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = '#5dff8a'; ctx.fillRect(b.rally.x - 1, b.rally.y - 14, 2, 14);
          ctx.beginPath(); ctx.moveTo(b.rally.x + 1, b.rally.y - 14); ctx.lineTo(b.rally.x + 10, b.rally.y - 10); ctx.lineTo(b.rally.x + 1, b.rally.y - 6); ctx.fill();
        }
        if (b.def.weapon || (b.isCity && b.level >= 2)) {
          const w = b.isCity ? CITY.weapon : b.def.weapon;
          ctx.strokeStyle = 'rgba(255,90,90,0.25)'; ctx.lineWidth = 1.5 / z;
          ctx.beginPath(); ctx.arc(b.x, b.y, g.weaponRange(b, w) + S / 2, 0, 7); ctx.stroke();
        }
      }
    }

    // ground units
    const units = [];
    for (const u of g.units) {
      if (u.dead || !inView(u.x, u.y, 30)) continue;
      if (!this.tileVisible(u.x, u.y)) continue;
      units.push(u);
    }
    for (const u of units) {
      if (u.air) continue;
      if (sel.has(u.id)) { ctx.strokeStyle = '#5dff8a'; ctx.lineWidth = 1.5 / z; ctx.beginPath(); ctx.ellipse(u.x, u.y + 2, u.radius + 4, (u.radius + 4) * 0.8, 0, 0, 7); ctx.stroke(); }
      ctx.save(); ctx.translate(u.x, u.y);
      Sprites.unit(ctx, u.type, g.players[u.owner].color, u.angle, u.def.turret ? u.tAngle : u.angle, t, u);
      ctx.restore();
    }

    // projectiles
    for (const pr of g.projectiles) {
      if (!inView(pr.x, pr.y, 20) || !this.tileVisible(pr.x, pr.y)) continue;
      if (pr.kind === 'shell') {
        const k = Util.clamp(1 - Math.hypot(pr.tx - pr.x, pr.ty - pr.y) / (pr.total || 1), 0, 1);
        const hgt = Math.sin(k * Math.PI) * (pr.total || 100) * 0.25;
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(pr.x, pr.y, 3, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffdc7a'; ctx.beginPath(); ctx.arc(pr.x, pr.y - hgt, 3.5, 0, 7); ctx.fill();
      } else if (pr.kind === 'plasma') {
        const col = pr.owner >= 0 ? g.players[pr.owner].color : '#9ff8ff';
        ctx.fillStyle = Color.rgba(col, 0.35); ctx.beginPath(); ctx.arc(pr.x, pr.y, 7, 0, 7); ctx.fill();
        ctx.fillStyle = '#e6fdff'; ctx.beginPath(); ctx.arc(pr.x, pr.y, 3.2, 0, 7); ctx.fill();
      } else if (pr.kind === 'rocket') {
        ctx.save(); ctx.translate(pr.x, pr.y); ctx.rotate(pr.angle);
        ctx.fillStyle = '#d8dde3'; ctx.fillRect(-4, -1.3, 8, 2.6);
        ctx.fillStyle = '#ffb347'; ctx.fillRect(-7, -1.2, 3, 2.4);
        ctx.restore();
      } else {
        ctx.fillStyle = '#fff0b0'; ctx.beginPath(); ctx.arc(pr.x, pr.y, 2.6, 0, 7); ctx.fill();
      }
    }
    // tracers
    ctx.lineWidth = 1.4;
    for (const tr of this.tracers) {
      if (!this.tileVisible(tr.x1, tr.y1) && !this.tileVisible(tr.x2, tr.y2)) continue;
      ctx.strokeStyle = `rgba(255,230,150,${tr.life / tr.max})`;
      ctx.beginPath(); ctx.moveTo(tr.x1, tr.y1); ctx.lineTo(tr.x2, tr.y2); ctx.stroke();
    }

    // air units (shadow + body)
    for (const u of units) {
      if (!u.air) continue;
      const lift = 14 + Math.sin(u.bob * 2) * 2;
      ctx.save(); ctx.translate(u.x + lift * 0.5, u.y + lift);
      ctx.globalAlpha = 0.25; ctx.scale(0.9, 0.9);
      Sprites.unit(ctx, u.type, '#000000', u.angle, u.angle, t, u);
      ctx.restore();
      if (sel.has(u.id)) { ctx.strokeStyle = '#5dff8a'; ctx.lineWidth = 1.5 / z; ctx.beginPath(); ctx.ellipse(u.x, u.y, u.radius + 5, u.radius + 5, 0, 0, 7); ctx.stroke(); }
      ctx.save(); ctx.translate(u.x, u.y);
      Sprites.unit(ctx, u.type, g.players[u.owner].color, u.angle, u.angle, t, u);
      ctx.restore();
    }

    // particles
    for (const p of this.particles) {
      if (!inView(p.x, p.y, p.size * 2)) continue;
      const k = p.life / p.max;
      const sz = p.size * (p.grow ? 1 + (1 - k) * p.grow : 1);
      if (p.glow) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = k; }
      else ctx.globalAlpha = Math.min(1, k * 1.2);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, sz, 0, 7); ctx.fill();
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    // orbital beams & warnings
    for (const w of this.warnings) {
      const k = 1 - w.life / w.max, R = ORBITAL.radius * TILE;
      ctx.strokeStyle = `rgba(255,70,70,${0.4 + 0.4 * Math.sin(t * 20)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(w.x, w.y, R, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,70,70,0.12)'; ctx.beginPath(); ctx.arc(w.x, w.y, R * k, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(160,240,255,0.5)'; ctx.lineWidth = 2 + k * 6;
      ctx.beginPath(); ctx.moveTo(w.x, w.y - 2000); ctx.lineTo(w.x, w.y); ctx.stroke();
    }
    for (const b of this.beams || []) {
      const k = b.life / b.max;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(180,245,255,${k})`; ctx.fillRect(b.x - 30 * k, b.y - 3000, 60 * k, 3000);
      ctx.globalCompositeOperation = 'source-over';
    }
    // move marks
    for (const m of this.marks) {
      const k = m.life / m.max;
      ctx.strokeStyle = Color.rgba(m.color.startsWith('#') ? m.color : '#ffffff', k); ctx.lineWidth = (m.big ? 4 : 2) / Math.max(z, 0.5);
      ctx.beginPath(); ctx.arc(m.x, m.y, (m.big ? 60 : 12) * (1.3 - k), 0, 7); ctx.stroke();
    }

    // fog
    if (this.fogActive()) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.fogCanvas, 0, 0, g.W * TILE, g.H * TILE);
    }

    // health bars & labels
    const showAll = ui.settings && ui.settings.alwaysBars;
    ctx.textAlign = 'center';
    for (const u of units) {
      if (!(sel.has(u.id) || u.hp < u.maxHp || showAll || ui.hover === u)) continue;
      const by = u.y - u.radius - (u.air ? 10 : 6);
      this.bar(ctx, u.x, by, Math.max(16, u.radius * 2), u.hp / u.maxHp, z);
    }
    for (const b of g.buildings) {
      if (b.dead || !inView(b.x, b.y, 80)) continue;
      const vis = this.tileVisible(b.x, b.y);
      if (!vis && !(b.seen && this.tileExplored(b.x, b.y))) continue;
      const S = b.size * TILE;
      if (b.isCity) this.cityLabel(ctx, b, vis, z);
      else if (vis && (sel.has(b.id) || b.hp < b.maxHp || !b.built || ui.hover === b)) {
        this.bar(ctx, b.x, b.ty * TILE - 6, S - 6, b.hp / b.maxHp, z);
        if (!b.built) this.bar(ctx, b.x, b.ty * TILE - 1, S - 6, b.progress, z, '#ffd23d');
        else if (b.queue.length) { const q = b.queue[0]; this.bar(ctx, b.x, b.ty * TILE + S + 4, S - 6, 1 - q.t / q.total, z, '#5ab4ff'); }
        else if (b.research) this.bar(ctx, b.x, b.ty * TILE + S + 4, S - 6, 1 - b.research.t / b.research.total, z, '#c08aff');
      }
    }

    // placement ghost
    if (ui.placement) {
      const pl = ui.placement, def = BUILDINGS[pl.type];
      for (let y = 0; y < def.size; y++) for (let x = 0; x < def.size; x++) {
        ctx.fillStyle = pl.valid ? 'rgba(80,255,120,0.3)' : 'rgba(255,60,60,0.35)';
        ctx.fillRect((pl.tx + x) * TILE, (pl.ty + y) * TILE, TILE, TILE);
      }
      ctx.save(); ctx.globalAlpha = 0.55; ctx.translate(pl.tx * TILE, pl.ty * TILE);
      Sprites.building(ctx, { type: pl.type, size: def.size, built: true, progress: 1, turretAngle: 0, tx: 0, queue: [] }, g.players[g.humanId].color, t);
      ctx.restore();
      if (def.weapon) { ctx.strokeStyle = 'rgba(255,90,90,0.4)'; ctx.beginPath(); ctx.arc((pl.tx + def.size / 2) * TILE, (pl.ty + def.size / 2) * TILE, def.weapon.range * TILE, 0, 7); ctx.stroke(); }
    }
    if (ui.orbitalAim) {
      ctx.strokeStyle = 'rgba(255,80,80,0.8)'; ctx.lineWidth = 2 / z;
      ctx.beginPath(); ctx.arc(ui.mouseWorld.x, ui.mouseWorld.y, ORBITAL.radius * TILE, 0, 7); ctx.stroke();
    }

    // screen space: selection box
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (ui.box) {
      const b = ui.box;
      ctx.strokeStyle = '#5dff8a'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(93,255,138,0.08)';
      ctx.fillRect(b.x, b.y, b.w, b.h); ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h);
    }
    this.miniT -= dt;
    if (this.miniT <= 0) { this.miniT = 0.15; this.renderMinimap(); }
    else this.drawMiniCam();
  }

  bar(ctx, x, y, w, k, z, col) {
    const h = 4 / Math.max(0.7, z) * 0.9;
    w = w / Math.max(0.7, z) * Math.max(0.7, z);
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = col || (k > 0.6 ? '#4ee07a' : k > 0.3 ? '#ffcf3d' : '#ff4d4d');
    ctx.fillRect(x - w / 2, y, w * Util.clamp(k, 0, 1), h);
  }

  cityLabel(ctx, c, vis, z) {
    const g = this.game;
    const owner = vis ? c.owner : c.seenOwner;
    const color = owner >= 0 ? g.players[owner].color : NEUTRAL_COLOR;
    const fs = Math.max(10, 12 / Math.max(z, 0.6));
    const y = c.ty * TILE - 8;
    ctx.font = `600 ${fs}px Rajdhani, "Segoe UI", sans-serif`;
    const lvl = vis ? c.level : (c.seenLevel || c.level);
    const name = c.name + (c.capital ? ' ★' : '');
    const w = ctx.measureText(name).width + 14 + lvl * 7;
    ctx.fillStyle = 'rgba(8,12,18,0.75)';
    Sprites.rrect(ctx, c.x - w / 2, y - fs - 2, w, fs + 6, 4); ctx.fill();
    ctx.fillStyle = color; ctx.fillRect(c.x - w / 2, y - fs - 2, 3, fs + 6);
    ctx.fillStyle = '#eef3f8'; ctx.textAlign = 'left';
    ctx.fillText(name, c.x - w / 2 + 7, y);
    for (let i = 0; i < lvl; i++) { ctx.fillStyle = color; ctx.fillRect(c.x + w / 2 - 6 - (lvl - i) * 7 + 3, y - fs * 0.6, 5, 5); }
    ctx.textAlign = 'center';
    if (!vis) return;
    if (c.hp < c.maxHp && c.owner >= 0) this.bar(ctx, c.x, c.ty * TILE + 66, 56, c.hp / c.maxHp, z, c.hp <= c.maxHp * 0.25 ? '#ff4d4d' : null);
    if (c.capture.progress > 0) {
      const need = c.owner < 0 ? 8 : 12, cc = g.players[c.capture.owner];
      this.bar(ctx, c.x, c.ty * TILE + 72, 56, c.capture.progress / need, z, cc ? cc.color : '#fff');
    }
    if (c.upgrade) this.bar(ctx, c.x, c.ty * TILE + 72, 56, 1 - c.upgrade.t / c.upgrade.total, z, '#ffd23d');
    else if (c.queue.length && c.owner === g.humanId) { const q = c.queue[0]; this.bar(ctx, c.x, c.ty * TILE + 72, 56, 1 - q.t / q.total, z, '#5ab4ff'); }
  }

  // ---------------------------------------------------------------- minimap
  renderMinimap() {
    const g = this.game, ctx = this.mctx, mw = this.mini.width, mh = this.mini.height;
    const sc = Math.min(mw / g.W, mh / g.H);
    const ox = (mw - g.W * sc) / 2, oy = (mh - g.H * sc) / 2;
    this.miniScale = sc; this.miniOx = ox; this.miniOy = oy;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, mw, mh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.miniBase, ox, oy, g.W * sc, g.H * sc);
    for (let k = 0; k < 3; k++) ctx.drawImage(this.terrCanvas, ox, oy, g.W * sc, g.H * sc);
    ctx.globalAlpha = 1;
    const fog = this.fogActive();
    for (const b of g.buildings) {
      if (b.dead) continue;
      const vis = !fog || this.tileVisible(b.x, b.y);
      if (!vis && !(b.seen && this.tileExplored(b.x, b.y))) continue;
      const o = vis ? b.owner : b.seenOwner;
      ctx.fillStyle = o >= 0 ? g.players[o].color : '#c8ccd0';
      const s = b.isCity ? Math.max(3, 2.6 * sc) : Math.max(2, b.size * sc);
      ctx.fillRect(ox + b.x / TILE * sc - s / 2, oy + b.y / TILE * sc - s / 2, s, s);
      if (b.isCity) { ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(ox + b.x / TILE * sc - s / 2, oy + b.y / TILE * sc - s / 2, s, s); }
    }
    for (const u of g.units) {
      if (u.dead || (fog && !this.tileVisible(u.x, u.y))) continue;
      ctx.fillStyle = Color.shade(g.players[u.owner].color, 0.25);
      ctx.fillRect(ox + u.x / TILE * sc - 1, oy + u.y / TILE * sc - 1, 2, 2);
    }
    if (fog) { ctx.imageSmoothingEnabled = true; ctx.drawImage(this.fogCanvas, ox, oy, g.W * sc, g.H * sc); }
    for (const w of this.warnings) { ctx.strokeStyle = '#ff4040'; ctx.beginPath(); ctx.arc(ox + w.x / TILE * sc, oy + w.y / TILE * sc, 5, 0, 7); ctx.stroke(); }
    for (const p of (this.pings || [])) { ctx.strokeStyle = `rgba(255,80,80,${p.life})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ox + p.x / TILE * sc, oy + p.y / TILE * sc, 4 + (1 - p.life) * 12, 0, 7); ctx.stroke(); }
    if (this.pings) { for (const p of this.pings) p.life -= 0.05; this.pings = this.pings.filter((p) => p.life > 0); }
    this.miniSnapshot = ctx.getImageData(0, 0, mw, mh);
    this.drawMiniCam(true);
  }

  ping(x, y) { (this.pings = this.pings || []).push({ x, y, life: 1 }); }

  drawMiniCam(fresh) {
    const ctx = this.mctx, g = this.game;
    if (!this.miniSnapshot) return;
    if (!fresh) ctx.putImageData(this.miniSnapshot, 0, 0);
    const sc = this.miniScale, ox = this.miniOx, oy = this.miniOy;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
    ctx.strokeRect(ox + this.cam.x / TILE * sc + 0.5, oy + this.cam.y / TILE * sc + 0.5, this.vw / this.cam.zoom / TILE * sc, this.vh / this.cam.zoom / TILE * sc);
    void g;
  }

  miniToWorld(mx, my) {
    const sc = this.miniScale || 1;
    return { x: (mx - this.miniOx) / sc * TILE, y: (my - this.miniOy) / sc * TILE };
  }
}
