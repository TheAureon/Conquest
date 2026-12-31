'use strict';
// Core simulation: entities, orders, combat, economy, territory, fog, capture, victory.
// Deterministic-ish and DOM-free so it can run headless (see tools/sim.js).

const STEP = 1 / 30;

const CAPTURE_R = 2.3; // tiles from city center

class Game {
  constructor(cfg) {
    this.cfg = cfg;
    this.seed = cfg.seed >>> 0;
    this.rng = Util.rng(this.seed ^ 0xabcdef);
    this.time = 0;
    this.nextId = 1;
    this.events = [];
    this.entities = new Map();
    this.units = [];
    this.buildings = [];
    this.projectiles = [];
    this.strikes = [];
    this.over = false;
    this.winners = null;
    this.mode = cfg.mode;
    this.fogOn = cfg.mode === 'fog';
    this.deadFlag = false;
    this.ecoT = 0; this.vicT = 1; this.fogT = 0; this.sepT = 0;
    this.noteThrottle = new Map();
    this.nat = null; // Nation rules (js/nation.js), created below when cfg.nationRules is on

    const m = MapGen.build(cfg);
    this.map = m;
    const W = m.w, H = m.h, N = W * H;
    this.W = W; this.H = H;
    this.blocked = new Uint8Array(N);
    this.bldAt = new Int32Array(N);
    this.depositAt = new Int16Array(N).fill(-1);
    m.deposits.forEach((d, i) => { this.depositAt[d.y * W + d.x] = i; });
    // hexagon grid: every building occupies exactly one hex
    this.hexCols = m.hexCols; this.hexRows = m.hexRows;
    this.cellOf = m.cellOf; this.cellTiles = m.cellTiles;
    this.hexBld = new Int32Array(m.hexCols * m.hexRows);
    this.hexDep = new Int16Array(m.hexCols * m.hexRows).fill(-1);
    m.deposits.forEach((d, i) => { this.hexDep[d.cell] = i; });
    this.terrOwner = new Int8Array(N).fill(-1);
    this.terrInf = new Float32Array(N);
    this.terrVersion = 0; this.terrDirty = true; this.borderSegs = [];
    this.landTiles = 0;
    for (let i = 0; i < N; i++) { const t = TERRAIN[m.tiles[i]]; if (t.land && t.ground > 0) this.landTiles++; }
    this.visible = new Uint8Array(N);
    this.explored = new Uint8Array(N);
    this.fogVersion = 0;
    this.circles = [];
    this.path = new Pathfinder(this);
    this.pathQueue = [];
    this.hash = new Util.SpatialHash(W * TILE, H * TILE, 128);
    this._q = []; this._q2 = [];

    const res = START_RES[cfg.startRes] || START_RES.normal;
    this.players = cfg.players.map((pc, i) => ({
      id: i, name: pc.name, color: pc.color, skin: pc.skin || null, isHuman: pc.type === 'human',
      difficulty: pc.difficulty || 'normal',
      credits: res.c, xenite: res.x, popUnits: 0, popQueued: 0, popCap: 10,
      techs: new Set(), researching: new Set(), alive: true, capitalId: 0, cities: 0,
      incomeC: 0, incomeX: 0, incomeMult: pc.type === 'human' ? 1 : AI_DIFF[pc.difficulty || 'normal'].income,
      orbitalReady: 0, terr: 0, holdTime: 0, power: 0, eliminatedAt: 0,
      stats: { kills: 0, losses: 0, captured: 0, built: 0, earnedC: 0, earnedX: 0, peakTerr: 0, peakCities: 0, dmg: 0, researched: 0, orbitals: 0, alliances: 0, peaces: 0, maxLevel: 1, citiesLost: 0, trained: {}, ascensions: 0, puppets: 0 },
    }));
    // Nation rules: spare slots that a city breaking away can turn into a new nation mid-game
    if (cfg.nationRules) for (let k = 0; k < NATION.rebelSlots; k++) {
      const id = this.players.length;
      this.players.push({
        id, name: 'Rebels', color: REBEL_COLORS[k % REBEL_COLORS.length], skin: null, isHuman: false, difficulty: 'normal',
        credits: 0, xenite: 0, popUnits: 0, popQueued: 0, popCap: 10, techs: new Set(), researching: new Set(), alive: false, dormant: true, rebel: true,
        capitalId: 0, cities: 0, incomeC: 0, incomeX: 0, incomeMult: 1, orbitalReady: 0, terr: 0, holdTime: 0, power: 0, eliminatedAt: 0,
        stats: { kills: 0, losses: 0, captured: 0, built: 0, earnedC: 0, earnedX: 0, peakTerr: 0, peakCities: 0, dmg: 0, researched: 0, orbitals: 0, alliances: 0, peaces: 0, maxLevel: 1, citiesLost: 0, trained: {}, ascensions: 0, puppets: 0 },
      });
    }
    this.humanId = this.players.findIndex((p) => p.isHuman);
    this.humanDefeated = false;
    this.dip = new Diplomacy(this);
    this.borders = new Uint8Array(this.players.length * this.players.length);

    const names = Util.rng(this.seed + 5).shuffle(CITY_NAMES.slice());
    let ni = 0;
    const nextName = () => { const nm = names[ni % names.length] + (ni >= names.length ? ' ' + (2 + Math.floor(ni / names.length)) : ''); ni++; return nm; };
    m.playerSpawns.forEach((s, i) => {
      const c = this.createCity(i, s.x, s.y, 2, true, nextName());
      this.players[i].capitalId = c.id;
    });
    for (const v of m.villages) {
      const [vc, vr] = HEX.cell(v.x, v.y), vi = vr * this.hexCols + vc;
      if (vc < 0 || vr < 0 || vc >= this.hexCols || vr >= this.hexRows || this.hexBld[vi] || this.hexDep[vi] >= 0) continue;
      if (this.cellTiles[vi].some((i) => TERRAIN[m.tiles[i]].ground <= 0)) continue;
      this.createCity(-1, v.x, v.y, 1, false, nextName());
    }

    this.computeTerritory();
    this.updateEconomy();
    for (const p of this.players) {
      if (p.dormant) continue;
      const c = this.ent(p.capitalId);
      const start = [['engineer', -1.6, 1.8], ['engineer', 1.6, 1.8], ['rifleman', -1.6, -1.8], ['rifleman', 1.6, -1.8]];
      for (const [type, ox, oy] of start) this.spawnUnit(type, p.id, c.x + ox * TILE, c.y + oy * TILE);
    }
    if (cfg.nationRules) { this.nat = new Nation(this); this.updateEconomy(); }
    this.updateFog();
    this.ais = this.players.map((p) => (p.isHuman ? null : new AIPlayer(this, p.id, p.difficulty)));
  }

  // ------------------------------------------------------------------ helpers
  ent(id) { return this.entities.get(id); }
  emit(e) { this.events.push(e); }
  tileIdx(x, y) { return y * this.W + x; }
  tileOf(px) { return Math.floor(px / TILE); }
  has(pid, tech) { return pid >= 0 && this.players[pid].techs.has(tech); }
  popUsed(pid) { const p = this.players[pid]; return p.popUnits + p.popQueued; }
  canAfford(pid, cost) { const p = this.players[pid]; return p.credits >= cost.c && p.xenite >= (cost.x || 0); }
  pay(pid, cost) { const p = this.players[pid]; p.credits -= cost.c; p.xenite -= cost.x || 0; }
  refund(pid, cost, f = 1) { const p = this.players[pid]; p.credits += cost.c * f; p.xenite += (cost.x || 0) * f; }
  techOk(pid, type) { const d = UNITS[type] || BUILDINGS[type]; return !d.tech || this.has(pid, d.tech); }
  techAvailable(pid, key) {
    const p = this.players[pid], t = TECHS[key];
    if (t.nation && !this.nat) return false;
    return !p.techs.has(key) && !p.researching.has(key) && t.req.every((r) => p.techs.has(r));
  }
  allied(a, b) { return this.dip.allied(a, b); }
  hostile(a, b) { return this.dip.hostile(a, b); }
  isHumanTeam(pid) { return this.humanId >= 0 && pid >= 0 && this.dip.allied(pid, this.humanId); }

  // pid: recipient (-1 = everyone). Only the human's notes matter for UI.
  note(pid, text, kind = 'info', pos = null, world = false) {
    if (this.humanId < 0 && !world) return;
    if (pid !== -1 && pid !== this.humanId) return;
    this.emit({ t: 'note', text, kind, pos, world });
  }
  throttledNote(key, delay, pid, text, kind, pos) {
    const last = this.noteThrottle.get(key) || -999;
    if (this.time - last < delay) return;
    this.noteThrottle.set(key, this.time);
    this.note(pid, text, kind, pos);
    if (pid === this.humanId) this.emit({ t: 'sound', s: 'alert' });
  }

  cityMaxHp(c) {
    if (c.owner < 0) return CITY.villageHp;
    let hp = CITY.levels[c.level].hp * (this.has(c.owner, 'fortify') ? 1.4 : 1);
    if (this.mode === 'domination' && c.capital) hp *= 2.5;
    if (this.nat) hp *= this.nat.cityHpMult(c.owner);
    return hp;
  }

  // ------------------------------------------------------------------ creation
  // hex helpers ------------------------------------------------------------
  cellIndex(col, row) { return col < 0 || row < 0 || col >= this.hexCols || row >= this.hexRows ? -1 : row * this.hexCols + col; }
  cellOfPoint(px, py) { const [c, r] = HEX.cell(px / TILE, py / TILE); return this.cellIndex(c, r); }
  centerTile(b) { return Util.clamp(Math.floor(b.y / TILE), 0, this.H - 1) * this.W + Util.clamp(Math.floor(b.x / TILE), 0, this.W - 1); }
  hexFootprint(col, row) {
    const idx = this.cellIndex(col, row);
    const tiles = idx >= 0 ? this.cellTiles[idx] : [];
    const [hx, hy] = HEX.center(col, row);
    let tx = Infinity, ty = Infinity;
    for (const i of tiles) { tx = Math.min(tx, i % this.W); ty = Math.min(ty, (i / this.W) | 0); }
    return { idx, tiles, x: hx * TILE, y: hy * TILE, tx: tiles.length ? tx : Math.floor(hx), ty: tiles.length ? ty : Math.floor(hy) };
  }

  createCity(owner, cx, cy, level, capital, name) {
    const def = BUILDINGS.city;
    const [col, row] = HEX.cell(cx, cy);
    const fp = this.hexFootprint(col, row);
    const c = {
      id: this.nextId++, kind: 'building', type: 'city', def, owner, tx: fp.tx, ty: fp.ty, size: 2, col, row, cell: fp.idx, tiles: fp.tiles,
      x: fp.x, y: fp.y, radius: TILE * HEX.size, hp: 0, maxHp: 0, built: true, progress: 1,
      queue: [], rally: null, research: null, cd: 0, target: null, retargetT: 0, lastHit: -99, lastAttacker: -1,
      isCity: true, level, capital, name, capture: { owner: -1, progress: 0 }, capT: 0, upgrade: null,
      turretAngle: 0, seen: false, seenOwner: owner, seenLevel: level,
    };
    c.maxHp = this.cityMaxHp(c); c.hp = c.maxHp;
    this.markFootprint(c, true);
    this.entities.set(c.id, c);
    this.buildings.push(c);
    this.terrDirty = true;
    return c;
  }

  // Only cities, walls, gates and wall towers physically block units; other buildings can be walked over.
  collides(b) { return !!(b.isCity || b.def.wall || b.wallTower); }
  wallLike(b) { return !!(b.def.wall || b.wallTower); }
  markFootprint(b, on) {
    const block = on && this.collides(b) ? 1 : 0;
    for (const i of b.tiles) {
      if (on || this.bldAt[i] === b.id) this.blocked[i] = block;
      this.bldAt[i] = on ? b.id : 0;
    }
    if (b.cell >= 0) this.hexBld[b.cell] = on ? b.id : 0;
  }

  // Turrets can be mounted on one of your finished wall segments: the wall becomes a wall tower.
  wallUnder(pid, type, idx) {
    const def = BUILDINGS[type];
    if (!def || !def.weapon || def.wall || def.onWater || def.mine || idx < 0) return null;
    const w = this.entities.get(this.hexBld[idx]);
    return w && !w.dead && w.type === 'wall' && w.built && w.owner === pid ? w : null;
  }

  placeBuilding(type, owner, col, row, built) {
    const def = BUILDINGS[type];
    let maxHp = def.hp * (this.has(owner, 'fortify') ? 1.4 : 1);
    const fp = this.hexFootprint(col, row);
    const wall = this.wallUnder(owner, type, fp.idx);
    if (wall) {
      // the wall is absorbed into the tower (no explosion, no refund)
      wall.dead = true; this.deadFlag = true;
      this.markFootprint(wall, false);
      maxHp += wall.maxHp * 0.5;
    }
    const b = {
      id: this.nextId++, kind: 'building', type, def, owner, tx: fp.tx, ty: fp.ty, size: def.size, col, row, cell: fp.idx, tiles: fp.tiles,
      x: fp.x, y: fp.y, radius: TILE * HEX.size,
      hp: built ? maxHp : maxHp * 0.1, maxHp, built, progress: built ? 1 : 0, queue: [], rally: null,
      research: null, cd: 0, target: null, retargetT: 0, lastHit: -99, lastAttacker: -1, isCity: false,
      turretAngle: 0, seen: false, seenOwner: owner, wallTower: !!wall,
    };
    if (b.wallTower && !built) b.hp = maxHp * 0.5;
    if (!def.mine) this.markFootprint(b, true);
    this.zoneDirty = true;
    this.entities.set(b.id, b);
    this.buildings.push(b);
    if (def.mine) return b;
    // push units out of the footprint
    for (const u of this.units) {
      if (u.air || u.dead) continue;
      if (!this.path.passable(this.tileOf(u.x), this.tileOf(u.y), u.mcls, u.owner)) this.unstick(u);
    }
    return b;
  }

  spawnUnit(type, owner, x, y) {
    const def = UNITS[type];
    const u = {
      id: this.nextId++, kind: 'unit', type, def, owner, x, y, hp: def.hp, maxHp: def.hp, radius: def.radius,
      angle: this.rng() * Math.PI * 2, tAngle: 0, order: { type: 'idle', ax: x, ay: y }, path: null, pathI: 0,
      pathPending: false, dest: null, arrived: true, target: null, cd: 0, lastHit: -99, lastAttacker: -1,
      stuckT: 0, stuckN: 0, lastX: x, lastY: y, repathT: 0, retargetT: this.rng() * 0.4, air: def.move === 'air',
      kills: 0, bob: this.rng() * 6, aiTask: null, moving: false, fireT: -9,
      naval: def.move === 'naval', cargo: def.cargo ? [] : null, healT: 0,
      mcls: def.move === 'ground' && def.armor === 'inf' ? 'foot' : def.move, // infantry can climb onto walls via ramps
    };
    this.entities.set(u.id, u);
    this.units.push(u);
    this.players[owner].popUnits += def.pop;
    return u;
  }

  // ------------------------------------------------------------------ main update
  update(dt) {
    this.time += dt;
    this.hash.clear();
    for (const u of this.units) if (!u.dead) this.hash.insert(u);
    for (const b of this.buildings) if (!b.dead) this.hash.insert(b);
    this.processPaths();
    this.ecoT -= dt;
    if (this.ecoT <= 0) { this.ecoT = 1; this.updateEconomy(); }
    for (const p of this.players) {
      if (!p.alive) continue;
      p.credits += p.incomeC * dt; p.xenite += p.incomeX * dt;
      p.stats.earnedC += p.incomeC * dt; p.stats.earnedX += p.incomeX * dt;
    }
    for (let i = 0; i < this.buildings.length; i++) { const b = this.buildings[i]; if (!b.dead) this.updateBuilding(b, dt); }
    for (let i = 0; i < this.units.length; i++) { const u = this.units[i]; if (!u.dead) this.updateUnit(u, dt); }
    this.separate(dt);
    this.updateProjectiles(dt);
    this.updateStrikes(dt);
    this.mineT = (this.mineT || 0) - dt;
    if (this.mineT <= 0) { this.mineT = 0.2; this.updateMines(); }
    if (this.deadFlag) this.cleanup();
    if (this.terrDirty) this.computeTerritory();
    this.fogT -= dt;
    if (this.fogT <= 0) { this.fogT = 0.25; this.updateFog(); }
    this.dip.update(dt);
    if (this.nat) this.nat.update(dt);
    for (const ai of this.ais) if (ai) ai.update(dt);
    this.vicT -= dt;
    if (this.vicT <= 0) { this.vicT = 1; this.checkVictory(); }
  }

  cleanup() {
    this.deadFlag = false;
    this.units = this.units.filter((u) => { if (u.dead || u.boarded) this.entities.delete(u.id); return !u.dead && !u.boarded; });
    this.buildings = this.buildings.filter((b) => { if (b.dead) this.entities.delete(b.id); return !b.dead; });
  }

  // ------------------------------------------------------------------ economy & territory
  updateEconomy() {
    const ps = this.players;
    for (const p of ps) { p._c = 0; p._x = 0; p._pop = 0; p._cities = 0; p._power = 0; }
    let walls = 0;
    for (const b of this.buildings) {
      if (!b.dead && b.built && (b.def.wall || b.wallTower)) walls++;
      if (b.dead || b.owner < 0) continue;
      const p = ps[b.owner];
      if (b.isCity) {
        const lv = CITY.levels[b.level];
        p._c += lv.income * (p.techs.has('urban') ? 1.1 : 1) + (b.capital ? CITY.capitalIncome : 0);
        p._pop += lv.pop + (b.capital ? CITY.capitalPop : 0);
        p._x += CITY.xenPerLevel * b.level;
        p._cities++;
        p._power += 150 + b.level * 120;
      } else if (b.built) {
        if (b.def.incC || b.def.incX) {
          const ok = !b.def.needsTerritory || this.mode !== 'territory' || this.terrOwner[this.centerTile(b)] === b.owner;
          if (ok) { p._c += b.def.incC || 0; p._x += b.def.incX || 0; }
        }
        if (b.def.popCap) p._pop += b.def.popCap;
        if (b.def.weapon) p._power += b.def.cost.c * 0.6;
      }
    }
    for (const u of this.units) {
      if (u.dead || !u.def.weapon) continue;
      ps[u.owner]._power += (u.def.cost.c + u.def.cost.x * 1.5) * (0.4 + 0.6 * u.hp / u.maxHp);
    }
    for (const p of ps) {
      if (!p.alive) { p.incomeC = p.incomeX = 0; p.cities = 0; p.power = 0; continue; }
      p.incomeC = (p._c + this.dip.treatyCount(p.id) * 0.6) * p.incomeMult;
      p.incomeX = p._x * p.incomeMult;
      p.popCap = p._pop + (p.techs.has('logistics') ? 10 : 0); // no hard limit: every depot and city level counts
      p.cities = p._cities;
      if (this.nat) this.nat.adjustIncome(p, this.dip.treatyCount(p.id));
      p.power = p._power;
      p.stats.peakCities = Math.max(p.stats.peakCities, p.cities);
    }
    if (this.nat) this.nat.applyTribute();
    this.wallCount = walls;
  }

  computeTerritory() {
    const W = this.W, H = this.H, own = this.terrOwner, inf = this.terrInf;
    own.fill(-1); inf.fill(-1e9);
    this.zoneDirty = true;
    if (this.mode === 'territory') this.hexTerritory();
    else for (const c of this.buildings) {
      if (!c.isCity || c.dead || c.owner < 0) continue;
      const r = CITY.levels[c.level].radius, cx = c.x / TILE, cy = c.y / TILE;
      const bonus = c.capital ? 0.5 : 0;
      for (let y = Math.max(0, Math.floor(cy - r - 1)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) {
        for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.sqrt(dx * dx + dy * dy);
          if (d > r + 0.3) continue;
          const v = r - d + bonus, i = y * W + x;
          if (v > inf[i]) { inf[i] = v; own[i] = c.owner; }
        }
      }
    }
    // neutral villages keep their own footprint
    for (const c of this.buildings) {
      if (!c.isCity || c.dead || c.owner >= 0) continue;
      for (const i of c.tiles) own[i] = -1;
    }
    const n = this.players.length;
    const counts = new Array(n).fill(0);
    this.borders.fill(0);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x, o = own[i];
        if (o < 0) continue;
        const t = TERRAIN[this.map.tiles[i]];
        if (t.land && t.ground > 0) counts[o]++;
        const right = x + 1 < W ? own[i + 1] : -2;
        const down = y + 1 < H ? own[i + W] : -2;
        if (right >= 0 && right !== o) { this.borders[o * n + right] = 1; this.borders[right * n + o] = 1; }
        if (down >= 0 && down !== o) { this.borders[o * n + down] = 1; this.borders[down * n + o] = 1; }
      }
    }
    this.borderSegs = [];
    for (const p of this.players) {
      p.terrTiles = counts[p.id];
      p.terr = counts[p.id] / Math.max(1, this.landTiles);
      p.stats.peakTerr = Math.max(p.stats.peakTerr, p.terr);
    }
    this.terrVersion++;
    this.terrDirty = false;
  }

  // Territory mode: every hexagon cell belongs to the city with the strongest claim on its center.
  hexTerritory() {
    const W = this.W, H = this.H, own = this.terrOwner;
    const cols = this.hexCols, rows = this.hexRows;
    if (!this.hexCells) this.hexCells = new Int8Array(cols * rows);
    const cells = this.hexCells;
    cells.fill(-1);
    const cities = this.buildings.filter((c) => c.isCity && !c.dead && c.owner >= 0);
    // each city only looks at the hexagons it can reach (checking every city for every hexagon froze the game for a moment)
    const bv = this.hexClaim || (this.hexClaim = new Float64Array(cols * rows));
    bv.fill(-1e9);
    for (const c of cities) {
      const r = CITY.levels[c.level].radius + 0.6, bonus = c.capital ? 0.5 : 0, cx = c.x / TILE, cy = c.y / TILE;
      const rr = Math.ceil(r / (1.5 * HEX.size)) + 1, rc = Math.ceil(r / (Math.sqrt(3) * HEX.size)) + 1;
      for (let row = Math.max(0, c.row - rr); row <= Math.min(rows - 1, c.row + rr); row++) {
        for (let col = Math.max(0, c.col - rc); col <= Math.min(cols - 1, c.col + rc); col++) {
          const [hx, hy] = HEX.center(col, row), d = Math.hypot(hx - cx, hy - cy);
          if (d > r) continue;
          const v = r - d + bonus, i = row * cols + col;
          if (v > bv[i]) { bv[i] = v; cells[i] = c.owner; }
        }
      }
    }
    for (let i = 0; i < W * H; i++) own[i] = cells[this.cellOf[i]];
    this.hexVersion = (this.hexVersion || 0) + 1;
  }

  // Build zone: where a player may place buildings. Territory mode uses hex territory;
  // other modes allow building anywhere near your own cities and finished buildings.
  zoneOf(pid) {
    if (this.zoneDirty || !this.zones) {
      if (!this.zones) this.zones = this.players.map(() => new Uint8Array(this.W * this.H));
      this.zoneStale = this.players.map(() => true);
      this.zoneDirty = false;
      this.zoneVersion = (this.zoneVersion || 0) + 1;
    }
    if (this.zoneStale[pid]) { this.zoneStale[pid] = false; this.computeZone(pid); }
    return this.zones[pid];
  }
  // Only the nation being asked about is worked out: doing all of them at once made the game stutter.
  computeZone(pid) {
    const z = this.zones[pid], cols = this.hexCols;
    if (!z) return;
    z.fill(0);
    if (this.mode === 'territory') {
      for (let i = 0; i < z.length; i++) if (this.terrOwner[i] === pid) z[i] = 1;
      return;
    }
    if (!this.cellXY) { // hexagon centers, worked out once
      this.cellXY = new Float64Array(cols * this.hexRows * 2);
      for (let c = 0; c < cols * this.hexRows; c++) { const [x, y] = HEX.center(c % cols, (c / cols) | 0); this.cellXY[c * 2] = x; this.cellXY[c * 2 + 1] = y; }
    }
    const xy = this.cellXY;
    for (const b of this.buildings) {
      if (b.owner !== pid || b.dead || b.def.mine || b.def.wall || (!b.isCity && !b.built)) continue;
      const r = b.isCity ? 8 + b.level : 5;
      const bx = b.x / TILE, by = b.y / TILE;
      const rr = Math.ceil(r / (1.5 * HEX.size)) + 1, rc = Math.ceil(r / (Math.sqrt(3) * HEX.size)) + 1;
      const c0 = Math.max(0, b.col - rc), c1 = Math.min(cols - 1, b.col + rc);
      for (let row = Math.max(0, b.row - rr); row <= Math.min(this.hexRows - 1, b.row + rr); row++) {
        for (let c = row * cols + c0; c <= row * cols + c1; c++) {
          const ts = this.cellTiles[c];
          if (!ts.length || z[ts[0]]) continue; // off the map, or already covered by another building
          const dx = xy[c * 2] - bx, dy = xy[c * 2 + 1] - by;
          if (dx * dx + dy * dy > r * r) continue;
          for (const i of ts) z[i] = 1;
        }
      }
    }
  }
  inZone(pid, i) { return pid >= 0 && this.zoneOf(pid)[i] === 1; }

  circleOffsets(r) {
    r = Math.round(r);
    if (!this.circles[r]) {
      const a = [];
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + r) a.push(dx, dy);
      this.circles[r] = a;
    }
    return this.circles[r];
  }

  viewerTeam(pid) { return this.humanId >= 0 && !this.humanDefeated ? this.allied(pid, this.humanId) : false; }

  updateFog() {
    if (!this.fogOn || this.humanId < 0 || this.humanDefeated) {
      return;
    }
    const W = this.W, H = this.H, vis = this.visible, exp = this.explored;
    vis.fill(0);
    const stamp = (x, y, r) => {
      const cx = Math.floor(x / TILE), cy = Math.floor(y / TILE), off = this.circleOffsets(r);
      for (let k = 0; k < off.length; k += 2) {
        const tx = cx + off[k], ty = cy + off[k + 1];
        if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
        const i = ty * W + tx; vis[i] = 1; exp[i] = 1;
      }
    };
    for (const u of this.units) if (!u.dead && this.viewerTeam(u.owner)) stamp(u.x, u.y, u.def.sight);
    for (const b of this.buildings) {
      if (b.dead || b.owner < 0 || !this.viewerTeam(b.owner)) continue;
      stamp(b.x, b.y, b.isCity ? b.def.sight + b.level : b.built ? b.def.sight : 3);
    }
    for (const b of this.buildings) {
      if (b.dead) continue;
      if (vis[this.centerTile(b)]) {
        b.seen = true; b.seenOwner = b.owner; b.seenLevel = b.level;
      }
    }
    this.fogVersion++;
  }

  isVisibleTo(e) {
    if (!this.fogOn || this.humanId < 0 || this.humanDefeated) return true;
    const tx = Util.clamp(Math.floor(e.x / TILE), 0, this.W - 1), ty = Util.clamp(Math.floor(e.y / TILE), 0, this.H - 1);
    return this.visible[ty * this.W + tx] === 1;
  }

  // ------------------------------------------------------------------ placement
  // Can `pid` place a `type` building on hex (col,row)? Every building takes exactly one hexagon.
  canPlace(pid, type, col, row) {
    const def = BUILDINGS[type];
    if (!def || type === 'city') return false;
    const idx = this.cellIndex(col, row);
    if (idx < 0) return false;
    const tiles = this.cellTiles[idx];
    if (tiles.length && this.wallUnder(pid, type, idx)) return true;
    if (!tiles.length || this.hexBld[idx]) return false;
    for (const i of tiles) {
      const t = TERRAIN[this.map.tiles[i]];
      if (def.onWater) { if (t.land) return false; }
      else if (!t.land || t.ground <= 0) return false;
      if (this.blocked[i]) return false;
    }
    if (def.mine) return !this.mineAt(col, row);
    const ct = tiles[0];
    if (!def.onWater && !this.inZone(pid, ct)) return false;
    const dep = this.hexDep[idx];
    if (def.onDeposit) { if (dep < 0 || this.map.deposits[dep].kind !== def.onDeposit) return false; }
    else if (dep >= 0) return false;
    if (this.mineAt(col, row)) return false;
    if (def.ramp && !this.rampSpot(pid, col, row)) return false;
    if (def.nation && !this.nat) return false;
    if (def.admin && !this.adminSpot(pid, col, row)) return false;
    if (def.coastal) {
      const coast = HEX.neighbors(col, row).some(([c, r]) => {
        const n = this.cellIndex(c, r);
        return n >= 0 && this.cellTiles[n].length && !TERRAIN[this.map.tiles[this.cellTiles[n][0]]].land;
      });
      if (!coast) return false;
    }
    return true;
  }

  // Administration Centers spread out: at least 12 tiles from your capital and your other centers.
  adminSpot(pid, col, row) {
    const [x, y] = HEX.center(col, row);
    return !this.buildings.some((b) => !b.dead && b.owner === pid && (b.def.admin || (b.isCity && b.capital)) && Math.hypot(b.x / TILE - x, b.y / TILE - y) < 12);
  }

  // A ramp must touch one of your walls (or wall towers), not a gate.
  rampSpot(pid, col, row) {
    return HEX.neighbors(col, row).some(([c, r]) => {
      const n = this.cellIndex(c, r);
      const b = n >= 0 ? this.entities.get(this.hexBld[n]) : null;
      return b && !b.dead && b.owner === pid && this.wallLike(b) && !b.def.gate;
    });
  }

  mineAt(col, row) { return this.buildings.some((b) => !b.dead && b.def.mine && b.col === col && b.row === row); }

  placeReason(type) {
    const def = BUILDINGS[type];
    const where = this.mode === 'territory' ? 'inside your borders' : 'near your cities or buildings';
    if (def.onDeposit === 'xen') return `Must be on a purple Xenite crystal ${where}`;
    if (def.onDeposit === 'gold') return `Must be on a gold deposit ${where}`;
    if (def.onDeposit === 'sea') return 'Must be on an offshore deposit (dark rings on the water)';
    if (def.mine === 'land') return 'Mines go on open land';
    if (def.mine === 'sea') return 'Naval mines go on open water';
    if (def.ramp) return `Ramps go next to one of your walls, ${where}`;
    if (def.admin) return `Administration Centers must be 12+ tiles from your capital and other centers, ${where}`;
    if (def.coastal) return `Harbors must be on the coast, ${where}`;
    return `Cannot build there — must be open land ${where}`;
  }

  // ------------------------------------------------------------------ commands
  ownedUnits(pid, ids) {
    const out = [];
    for (const id of ids) { const u = this.ent(id); if (u && !u.dead && !u.boarded && u.kind === 'unit' && u.owner === pid) out.push(u); }
    return out;
  }

  cmdMove(pid, ids, x, y, amove = false) {
    const us = this.ownedUnits(pid, ids);
    if (!us.length) return;
    x = Util.clamp(x, 4, this.W * TILE - 4); y = Util.clamp(y, 4, this.H * TILE - 4);
    const n = us.length;
    const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    // sort so units keep relative formation
    let cx = 0, cy = 0;
    for (const u of us) { cx += u.x; cy += u.y; }
    cx /= n; cy /= n;
    const ang = Math.atan2(y - cy, x - cx);
    const fx = Math.cos(ang), fy = Math.sin(ang);
    us.sort((a, b) => {
      const ra = (a.x - cx) * -fy + (a.y - cy) * fx, rb = (b.x - cx) * -fy + (b.y - cy) * fx;
      const fa = (a.x - cx) * fx + (a.y - cy) * fy, fb = (b.x - cx) * fx + (b.y - cy) * fy;
      return (Math.round(fb / 40) - Math.round(fa / 40)) || (ra - rb);
    });
    us.forEach((u, i) => {
      let tx = x, ty = y;
      if (n > 1) {
        const col = i % cols, row = Math.floor(i / cols);
        const sp = TILE * (u.air ? 1.1 : 0.85);
        const ox = (col - (cols - 1) / 2) * sp, oy = (row - (rows - 1) / 2) * sp;
        tx = x + ox * -fy - oy * fx; ty = y + ox * fx - oy * fy;
      }
      u.order = { type: amove && u.def.weapon ? 'amove' : 'move', tx, ty };
      u.target = null;
      u.aiTask = pid === this.humanId ? null : u.aiTask;
      this.requestPath(u, tx, ty);
    });
  }

  cmdAttack(pid, ids, targetId) {
    const t = this.ent(targetId);
    if (!t || t.dead || !this.hostile(pid, t.owner)) return false;
    const us = this.ownedUnits(pid, ids);
    const rest = [];
    for (const u of us) {
      if (u.def.weapon && this.canHit(u.def.weapon, t)) { u.order = { type: 'attack', target: t }; u.target = t; u.repathT = 0; }
      else rest.push(u.id);
    }
    if (rest.length) this.cmdMove(pid, rest, t.x, t.y, true);
    return true;
  }

  cmdStop(pid, ids) {
    for (const u of this.ownedUnits(pid, ids)) {
      u.order = { type: 'idle', ax: u.x, ay: u.y }; u.path = null; u.pathPending = false; u.target = null;
    }
  }

  // Retire (disband) units: they leave the field, free their population and refund a quarter of their cost.
  // Units aboard a retired transport retire with it. Not counted as losses (no war exhaustion).
  cmdRetire(pid, ids) {
    let n = 0;
    const p = this.players[pid];
    const out = (u) => {
      u.dead = true; u.hp = 0; this.deadFlag = true; n++;
      p.popUnits -= u.def.pop;
      this.refund(pid, u.def.cost, 0.25);
    };
    for (const u of this.ownedUnits(pid, ids)) {
      if (u.cargo) { for (const c of u.cargo) out(c); u.cargo = []; }
      out(u);
      this.emit({ t: 'fx', fx: 'capture', x: u.x, y: u.y, owner: pid });
    }
    return n;
  }

  cmdHold(pid, ids) {
    for (const u of this.ownedUnits(pid, ids)) {
      u.order = { type: 'hold' }; u.path = null; u.pathPending = false; u.target = null;
    }
  }

  cmdBuild(pid, ids, type, tx, ty) {
    const def = BUILDINGS[type];
    if (!def || !this.techOk(pid, type)) return { ok: false, reason: `Requires ${TECHS[def.tech].name}` };
    if (!this.canPlace(pid, type, tx, ty)) return { ok: false, reason: this.placeReason(type) };
    if (!this.canAfford(pid, def.cost)) return { ok: false, reason: 'Not enough resources' };
    const boat = UNITS.builderboat.builds.includes(type);
    if (!this.units.some((u) => !u.dead && u.owner === pid && u.def.builder && u.def.builds.includes(type))) {
      return { ok: false, reason: boat ? 'You need a Builder Boat for this — train one at a Harbor (Air & Sea tab)' : 'You need an Engineer to build — train one at a city (Infantry tab)' };
    }
    this.pay(pid, def.cost);
    const b = this.placeBuilding(type, pid, tx, ty, false);
    let engs = this.ownedUnits(pid, ids).filter((u) => u.def.builder && u.def.builds.includes(type));
    if (!engs.length && ids.length === 0) engs = this.nearestBuilders(pid, type, b.x, b.y, def.size > 1 ? 2 : 1);
    for (const e of engs) this.assignBuild(e, b);
    return { ok: true, b, waiting: engs.length === 0 };
  }

  // idle builders closest to a spot (used when the player builds from the build bar)
  nearestBuilders(pid, type, x, y, n) {
    const free = this.units.filter((u) => !u.dead && u.owner === pid && u.def.builder && u.def.builds.includes(type) &&
      (u.order.type === 'idle' || (u.order.type === 'move' && !u.aiTask)) && Math.hypot(u.x - x, u.y - y) < 40 * TILE);
    free.sort((a, c) => Math.hypot(a.x - x, a.y - y) - Math.hypot(c.x - x, c.y - y));
    return free.slice(0, n);
  }

  producersOf(pid, type) {
    const def = UNITS[type];
    return this.buildings.filter((b) => !b.dead && b.owner === pid && b.built && (b.def.produces || []).includes(type) && !(b.isCity && b.upgrade));
  }

  // Train a unit at whichever of your buildings can make it and has the shortest queue.
  // `prefer`: ids of the buildings the player has selected. If any of them can make the unit, it is
  // trained there (the least busy of them) instead of at some other building.
  cmdTrainAny(pid, type, prefer) {
    const def = UNITS[type];
    const ps = this.producersOf(pid, type);
    if (prefer && prefer.length) {
      const sel = ps.filter((b) => prefer.includes(b.id));
      if (sel.length) { sel.sort((a, c) => a.queue.length - c.queue.length); return this.cmdTrain(pid, sel[0].id, type); }
    }
    if (!ps.length) {
      const mine = this.buildings.filter((b) => !b.dead && b.owner === pid && (b.def.produces || []).includes(type));
      const name = def.producer === 'city' ? 'city' : BUILDINGS[def.producer].name;
      if (!mine.length) return { ok: false, reason: `Build a ${name} first` };
      if (mine.every((b) => b.isCity && b.upgrade)) return { ok: false, reason: 'Your cities are busy growing — try again in a moment' };
      return { ok: false, reason: `Your ${name} is still being built` };
    }
    ps.sort((a, c) => a.queue.length - c.queue.length);
    return this.cmdTrain(pid, ps[0].id, type);
  }

  // Build a line of walls (or any 1x1 building) along a list of tiles.
  cmdBuildLine(pid, ids, type, tiles) {
    let n = 0, first = null, reason = null;
    for (const [tx, ty] of tiles) {
      const r = this.cmdBuild(pid, n === 0 ? ids : [], type, tx, ty);
      if (r.ok) { n++; if (!first) first = r.b; } else if (!reason) reason = r.reason;
    }
    return { ok: n > 0, n, reason, b: first };
  }

  cargoUsed(t) { return t.cargo.reduce((s, u) => s + u.def.pop, 0); }
  canCarry(t, u) {
    const c = t.def.cargo;
    if (!c || u === t || u.air || u.naval || u.def.cargo) return false;
    if (c.carries === 'inf' && u.def.armor !== 'inf') return false;
    if (u.type === 'titan') return false;
    return this.cargoUsed(t) + u.def.pop <= c.cap;
  }

  cmdBoard(pid, ids, tId) {
    const t = this.ent(tId);
    if (!t || t.dead || t.owner !== pid || !t.def.cargo) return 0;
    let n = 0, used = this.cargoUsed(t);
    for (const u of this.ownedUnits(pid, ids)) {
      if (!this.canCarry(t, u) || used + u.def.pop > t.def.cargo.cap) continue;
      used += u.def.pop; n++;
      u.order = { type: 'board', target: t }; u.target = null;
      this.requestPath(u, t.x, t.y);
    }
    return n;
  }

  loadUnit(t, u) {
    if (!this.canCarry(t, u)) { this.setIdle(u); return false; }
    t.cargo.push(u);
    u.boarded = true; u.path = null; u.target = null; u.order = { type: 'idle', ax: u.x, ay: u.y };
    this.deadFlag = true;
    this.emit({ t: 'unitBoarded', u, t });
    if (t.owner === this.humanId) this.emit({ t: 'sound', s: 'select' });
    return true;
  }

  // Unload all cargo onto nearby land. Returns number unloaded.
  cmdUnload(pid, ids) {
    let total = 0;
    for (const t of this.ownedUnits(pid, ids)) {
      if (!t.cargo || !t.cargo.length) continue;
      const cx = this.tileOf(t.x), cy = this.tileOf(t.y);
      const spots = [];
      for (let r = 0; r <= 3 && spots.length < t.cargo.length; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (this.path.passable(cx + dx, cy + dy, 'ground', pid)) spots.push([cx + dx, cy + dy]);
        }
      }
      if (!spots.length) continue;
      const out = t.cargo.splice(0, t.cargo.length);
      out.forEach((u, i) => {
        const [sx, sy] = spots[i % spots.length];
        u.boarded = false; u.dead = false;
        u.x = (sx + 0.5) * TILE + (this.rng() - 0.5) * 12; u.y = (sy + 0.5) * TILE + (this.rng() - 0.5) * 12;
        u.order = { type: 'idle', ax: u.x, ay: u.y }; u.path = null; u.pathPending = false; u.target = null;
        this.entities.set(u.id, u); if (!this.units.includes(u)) this.units.push(u);
        total++;
      });
    }
    return total;
  }

  assignBuild(e, b) {
    e.order = { type: b.built ? 'repair' : 'build', target: b };
    e.target = null;
    this.requestPath(e, b.x, b.y);
  }

  cmdAssist(pid, ids, bId) {
    const b = this.ent(bId);
    if (!b || b.dead || (b.owner !== pid && !this.allied(b.owner, pid))) return false;
    if (b.built && b.hp >= b.maxHp) return false;
    let n = 0;
    for (const e of this.ownedUnits(pid, ids)) if (e.def.builder && (b.built || e.def.builds.includes(b.type))) { this.assignBuild(e, b); n++; }
    return n > 0;
  }

  cmdTrain(pid, bId, type) {
    const b = this.ent(bId), def = UNITS[type];
    if (!b || b.dead || b.owner !== pid || !b.built || !def) return { ok: false };
    if (!(b.def.produces || []).includes(type)) return { ok: false };
    if (!this.techOk(pid, type)) return { ok: false, reason: `Requires ${TECHS[def.tech].name}` };
    if (b.queue.length >= 6) return { ok: false, reason: 'Queue is full' };
    if (!this.canAfford(pid, def.cost)) return { ok: false, reason: 'Not enough resources' };
    const p = this.players[pid];
    if (this.popUsed(pid) + def.pop > p.popCap) return { ok: false, reason: 'Population cap reached — upgrade cities or build Supply Depots' };
    this.pay(pid, def.cost);
    p.popQueued += def.pop;
    b.queue.push({ type, t: def.buildTime, total: def.buildTime });
    return { ok: true };
  }

  // ---- bulk commands for multi-selections ("do all")
  // Queue one `type` in every listed building that can make it. Returns how many were queued.
  cmdTrainEach(pid, type, ids) {
    let n = 0, reason = null;
    for (const id of ids) {
      const b = this.ent(id);
      if (!b || !(b.def.produces || []).includes(type)) continue;
      const r = this.cmdTrain(pid, id, type);
      if (r.ok) n++; else if (r.reason) reason = r.reason;
    }
    return { n, reason };
  }
  // Send the nearest free builders to every damaged or unfinished building in the list (one each, then spread the rest).
  cmdRepairMany(pid, ids) {
    const need = ids.map((id) => this.ent(id)).filter((b) => b && !b.dead && b.kind === 'building' && b.owner === pid && (!b.built || b.hp < b.maxHp));
    if (!need.length) return { n: 0, of: 0 };
    const free = this.units.filter((u) => !u.dead && u.owner === pid && u.def.builder && !u.naval && u.order.type !== 'build' && u.order.type !== 'repair');
    let n = 0;
    for (let k = 0; free.length && k < need.length * 3; k++) {
      const b = need[k % need.length];
      free.sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y));
      const e = free.find((u) => b.built || u.def.builds.includes(b.type));
      if (!e) continue;
      free.splice(free.indexOf(e), 1);
      this.assignBuild(e, b); n++;
    }
    return { n, of: need.length };
  }
  // Cancel everything queued in the listed buildings (full refund).
  cmdClearQueues(pid, ids) {
    let n = 0;
    for (const id of ids) {
      const b = this.ent(id);
      if (!b || b.owner !== pid || !b.queue) continue;
      while (b.queue.length) { this.cmdCancel(pid, id, b.queue.length - 1); n++; }
    }
    return n;
  }
  // Send damaged units to the nearest Hospital.
  cmdToHospital(pid, ids) {
    const hs = this.buildings.filter((b) => !b.dead && b.built && b.owner === pid && b.def.healAura);
    if (!hs.length) return -1;
    let n = 0;
    for (const u of this.ownedUnits(pid, ids)) {
      if (u.air || u.naval || u.hp >= u.maxHp) continue;
      const h = hs.reduce((a, b) => (Math.hypot(b.x - u.x, b.y - u.y) < Math.hypot(a.x - u.x, a.y - u.y) ? b : a));
      const ang = this.rng() * Math.PI * 2;
      this.cmdMove(pid, [u.id], h.x + Math.cos(ang) * TILE * 2.2, h.y + Math.sin(ang) * TILE * 2.2);
      n++;
    }
    return n;
  }

  cmdCancel(pid, bId, idx) {
    const b = this.ent(bId);
    if (!b || b.owner !== pid || idx < 0 || idx >= b.queue.length) return;
    const q = b.queue.splice(idx, 1)[0];
    this.refund(pid, UNITS[q.type].cost);
    this.players[pid].popQueued -= UNITS[q.type].pop;
  }

  cmdResearch(pid, labId, key) {
    const lab = this.ent(labId), t = TECHS[key];
    if (!lab || lab.dead || lab.owner !== pid || lab.type !== 'lab' || !lab.built || lab.research) return { ok: false, reason: 'Lab is busy' };
    if (!this.techAvailable(pid, key)) return { ok: false, reason: 'Not available' };
    if (!this.canAfford(pid, t.cost)) return { ok: false, reason: 'Not enough resources' };
    this.pay(pid, t.cost);
    lab.research = { key, t: t.time, total: t.time };
    this.players[pid].researching.add(key);
    return { ok: true };
  }

  cmdCancelResearch(pid, labId) {
    const lab = this.ent(labId);
    if (!lab || lab.owner !== pid || !lab.research) return;
    this.refund(pid, TECHS[lab.research.key].cost);
    this.players[pid].researching.delete(lab.research.key);
    lab.research = null;
  }

  upgradeInfo(c) {
    if (!c.isCity || c.level >= CITY.maxLevel) return null;
    return CITY.levels[c.level + 1];
  }

  cmdUpgrade(pid, cityId) {
    const c = this.ent(cityId);
    if (!c || c.dead || !c.isCity || c.owner !== pid || c.upgrade) return { ok: false };
    const nx = this.upgradeInfo(c);
    if (!nx) return { ok: false, reason: 'Maximum level' };
    if (nx.tech && !this.has(pid, nx.tech)) return { ok: false, reason: `Requires ${TECHS[nx.tech].name}` };
    if (!this.canAfford(pid, nx.cost)) return { ok: false, reason: 'Not enough resources' };
    this.pay(pid, nx.cost);
    c.upgrade = { t: nx.time, total: nx.time };
    return { ok: true };
  }

  // Grow several cities at once, cheapest first, as far as the money goes. Returns how many started.
  growable(pid, c) {
    const nx = this.upgradeInfo(c);
    return !!nx && !c.dead && c.isCity && c.owner === pid && !c.upgrade && (!nx.tech || this.has(pid, nx.tech));
  }
  cmdUpgradeMany(pid, ids) {
    const list = ids.map((id) => this.ent(id)).filter((c) => c && this.growable(pid, c));
    list.sort((a, b) => this.upgradeInfo(a).cost.c - this.upgradeInfo(b).cost.c);
    let n = 0;
    for (const c of list) if (this.cmdUpgrade(pid, c.id).ok) n++;
    return { n, of: list.length };
  }

  cmdRally(pid, bId, x, y) {
    const b = this.ent(bId);
    if (b && b.owner === pid) b.rally = { x, y };
  }

  cmdOrbital(pid, x, y) {
    const p = this.players[pid];
    if (!this.has(pid, 'orbital') || this.time < p.orbitalReady) return false;
    p.orbitalReady = this.time + ORBITAL.cooldown; p.stats.orbitals++;
    this.strikes.push({ x, y, owner: pid, t: ORBITAL.delay });
    this.emit({ t: 'fx', fx: 'orbitalWarn', x, y, dur: ORBITAL.delay });
    this.emit({ t: 'sound', s: 'orbital', x, y });
    return true;
  }

  cmdDemolish(pid, bId) {
    const b = this.ent(bId);
    if (!b || b.dead || b.owner !== pid || b.isCity) return;
    if (!b.built) this.refund(pid, b.def.cost, 0.75);
    const restore = b.wallTower && !b.built;
    this.kill(b, -1, null);
    if (restore) { this.cleanup(); this.placeBuilding('wall', pid, b.col, b.row, true); }
  }

  // ------------------------------------------------------------------ paths & movement
  requestPath(u, x, y) {
    u.dest = { x, y };
    u.arrived = false;
    u.stuckN = 0;
    if (u.air) { u.path = [{ x, y }]; u.pathI = 0; u.pathPending = false; return; }
    if (!u.pathPending) { u.pathPending = true; this.pathQueue.push(u); }
  }

  processPaths() {
    const q = this.pathQueue;
    if (!q.length) return;
    const now = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
    const t0 = now();
    let n = 0, i = 0;
    while (i < q.length && (n < 2 || now() - t0 < 4)) {
      const u = q[i++];
      if (u.dead || !u.pathPending) continue;
      this.computePath(u);
      n++;
    }
    q.splice(0, i);
  }

  computePath(u) {
    u.pathPending = false;
    u.pathI = 0;
    const d = u.dest;
    const sx = this.tileOf(u.x), sy = this.tileOf(u.y);
    const tx = Util.clamp(this.tileOf(d.x), 0, this.W - 1), ty = Util.clamp(this.tileOf(d.y), 0, this.H - 1);
    const tp = this.path.find(sx, sy, tx, ty, u.mcls, u.owner);
    if (!tp) { u.path = null; u.arrived = true; return; }
    const pts = tp.map(([x, y]) => ({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE }));
    const last = tp[tp.length - 1];
    if (last[0] === tx && last[1] === ty) pts[pts.length - 1] = { x: d.x, y: d.y };
    if (pts.length > 1) pts.shift();
    u.path = pts;
  }

  speedMult(u) {
    if (u.air) return 1;
    const i = Util.clamp(this.tileOf(u.y), 0, this.H - 1) * this.W + Util.clamp(this.tileOf(u.x), 0, this.W - 1);
    const t = TERRAIN[this.map.tiles[i]];
    const s = u.def.move === 'hover' ? t.hover : u.def.move === 'naval' ? (t.naval || 0.5) : t.ground;
    return Math.max(0.4, s) * (this.has(u.owner, 'logistics') ? 1.15 : 1);
  }

  moveAlong(u, dt) {
    if (u.pathPending) return;
    if (!u.path || u.pathI >= u.path.length) { u.arrived = true; u.path = null; return; }
    const wp = u.path[u.pathI];
    const dx = wp.x - u.x, dy = wp.y - u.y, d = Math.hypot(dx, dy);
    const step = u.def.speed * TILE * this.speedMult(u) * dt;
    if (d > 0.5) u.angle = Util.turnTo(u.angle, Math.atan2(dy, dx), dt * (u.air ? 5 : 7));
    u.moving = true;
    const nx = d <= step ? wp.x : u.x + (dx / d) * step, ny = d <= step ? wp.y : u.y + (dy / d) * step;
    if (!u.air) {
      const ntx = this.tileOf(nx), nty = this.tileOf(ny);
      const otx = this.tileOf(u.x), oty = this.tileOf(u.y);
      if ((ntx !== otx || nty !== oty) && !this.path.passable(ntx, nty, u.mcls, u.owner)) {
        const wall = this.entities.get(this.bldAt[nty * this.W + ntx]);
        const w = u.def.weapon;
        if (wall && this.wallLike(wall) && this.hostile(u.owner, wall.owner) && w && w.ground && !w.navalOnly) {
          u.target = wall; u.breaching = true;   // shoot through enemy walls
        } else if (!u.pathPending) {
          u.stuckT += dt * 2;
        }
        return;
      }
      if ((ntx !== otx || nty !== oty) && u.mcls === 'foot' && !this.path.stepOK(oty * this.W + otx, nty * this.W + ntx, 'foot', u.owner)) {
        u.stuckT += dt * 2;   // can't jump on or off a wall without a ramp
        return;
      }
    }
    if (d <= step) {
      u.x = wp.x; u.y = wp.y; u.pathI++;
      if (u.pathI >= u.path.length) { u.arrived = true; u.path = null; }
    } else {
      u.x = nx; u.y = ny;
    }
    // stuck detection
    u.stuckT += dt;
    if (u.stuckT > 1.2) {
      const moved = Math.hypot(u.x - u.lastX, u.y - u.lastY);
      u.lastX = u.x; u.lastY = u.y; u.stuckT = 0;
      if (moved < 6 && u.path && u.dest) {
        u.stuckN++;
        if (u.stuckN > 3) { u.path = null; u.arrived = true; }
        else { const sn = u.stuckN; this.requestPath(u, u.dest.x, u.dest.y); u.stuckN = sn; }
      }
    }
  }

  chaseTo(u, x, y, dt) {
    u.repathT -= dt;
    const far = !u.dest || Math.hypot(u.dest.x - x, u.dest.y - y) > TILE * 1.5;
    if (!u.pathPending && (far || u.repathT <= 0 || (!u.path && u.arrived))) {
      if (far || u.repathT <= 0) { this.requestPath(u, x, y); u.repathT = 1.0 + this.rng() * 0.6; }
    }
    this.moveAlong(u, dt);
  }

  setIdle(u) {
    u.order = { type: 'idle', ax: u.x, ay: u.y };
    u.path = null;
  }

  unstick(u) {
    const tx = this.tileOf(u.x), ty = this.tileOf(u.y);
    // foot units on the ground are put back on the ground, not on top of a nearby wall
    const cls = u.mcls === 'foot' && !this.onWall(u) ? 'ground' : u.mcls;
    const p = this.path.nearestPassable(tx, ty, cls, 6, undefined, undefined, u.owner) || this.path.nearestPassable(tx, ty, u.mcls, 6, undefined, undefined, u.owner);
    if (p) { u.x = (p[0] + 0.5) * TILE; u.y = (p[1] + 0.5) * TILE; }
  }

  separate(dt) {
    const q = this._q;
    for (const u of this.units) {
      if (u.dead) continue;
      this.hash.query(u.x, u.y, u.radius + 20, q);
      for (const o of q) {
        if (o === u || o.kind !== 'unit' || o.air !== u.air || o.dead || o.id < u.id) continue;
        let dx = o.x - u.x, dy = o.y - u.y;
        let d = Math.hypot(dx, dy);
        const min = (u.radius + o.radius) * 0.85;
        if (d >= min) continue;
        if (d < 0.01) { dx = this.rng() - 0.5; dy = this.rng() - 0.5; d = Math.hypot(dx, dy); }
        const push = Math.min((min - d) * 0.5, 60 * dt);
        const nx = dx / d, ny = dy / d;
        const wu = u.moving && !o.moving ? 0.25 : !u.moving && o.moving ? 0.75 : 0.5;
        this.shift(u, -nx * push * 2 * wu, -ny * push * 2 * wu);
        this.shift(o, nx * push * 2 * (1 - wu), ny * push * 2 * (1 - wu));
      }
      u.moving = false;
    }
    this.sepT -= dt;
    if (this.sepT <= 0) {
      this.sepT = 0.5;
      for (const u of this.units) {
        if (u.dead || u.air) continue;
        if (!this.path.passable(this.tileOf(u.x), this.tileOf(u.y), u.mcls, u.owner)) this.unstick(u);
      }
    }
  }

  shift(u, dx, dy) {
    const nx = u.x + dx, ny = u.y + dy;
    if (u.air) { u.x = Util.clamp(nx, 0, this.W * TILE - 1); u.y = Util.clamp(ny, 0, this.H * TILE - 1); return; }
    const tx = this.tileOf(nx), ty = this.tileOf(ny);
    if (!this.path.passable(tx, ty, u.mcls, u.owner)) return;
    if (u.mcls === 'foot') {
      const ox = this.tileOf(u.x), oy = this.tileOf(u.y);
      if ((ox !== tx || oy !== ty) && !this.path.stepOK(oy * this.W + ox, ty * this.W + tx, 'foot', u.owner)) return;
    }
    u.x = nx; u.y = ny;
  }

  // Is this infantry unit standing on top of a friendly wall?
  onWall(u) {
    if (u.kind !== 'unit' || u.mcls !== 'foot') return false;
    const tx = this.tileOf(u.x), ty = this.tileOf(u.y);
    if (tx < 0 || ty < 0 || tx >= this.W || ty >= this.H) return false;
    return this.path.level(ty * this.W + tx, u.owner) === 1;
  }

  // ------------------------------------------------------------------ combat helpers
  canHit(w, t) {
    if (t.kind === 'unit' && t.air) return w.air;
    if (w.navalOnly) return t.kind === 'building' || t.naval;
    return w.ground;
  }

  // stealth units (submarines) are only targetable up close or by detectors
  detected(t, s) {
    if (!t.def.stealth) return true;
    const r = (s.def && s.def.detector ? 8 : 3.5) * TILE;
    return Math.hypot(t.x - s.x, t.y - s.y) <= r;
  }

  canTarget(shooterOwner, w, t) {
    return !t.dead && t.owner >= 0 && this.hostile(shooterOwner, t.owner) && this.canHit(w, t);
  }

  edgeDist(x, y, t) {
    if (t.kind === 'building') return Math.max(0, Math.hypot(t.x - x, t.y - y) - TILE * HEX.size * 0.9);
    return Math.max(0, Math.hypot(t.x - x, t.y - y) - t.radius);
  }

  weaponRange(s, w) {
    let r = w.range;
    if (s.kind === 'building' && this.has(s.owner, 'fortify')) r += 1.5;
    else if (s.kind === 'unit' && this.onWall(s)) r += 1;   // the high ground
    return r * TILE;
  }

  // Walls block direct fire: a ground shot can't pass a wall, gate or wall tower that doesn't belong to
  // the shooter or its allies. Artillery shells arc over walls; aircraft and shots at aircraft fly over.
  fireBlocker(s, t, w) {
    if (!this.wallCount || s.air || (t.kind === 'unit' && t.air) || w.proj === 'shell') return null;
    const dx = t.x - s.x, dy = t.y - s.y, n = Math.floor(Math.hypot(dx, dy) / (TILE * 0.4));
    let last = -2;
    const own = s.kind === 'building' ? s.cell : -3;
    const tcell = t.kind === 'unit' && this.onWall(t) ? this.cellOfPoint(t.x, t.y) : -3; // a soldier on a wall can be shot at
    for (let k = 1; k < n; k++) {
      const ci = this.cellOfPoint(s.x + dx * k / n, s.y + dy * k / n);
      if (ci === last || ci < 0 || ci === own || ci === tcell) continue;
      last = ci;
      const id = this.hexBld[ci];
      if (!id) continue;
      const b = this.entities.get(id);
      if (!b || b.dead || b === t || !this.wallLike(b) || !b.built || this.allied(b.owner, s.owner)) continue;
      return b;
    }
    return null;
  }

  findTarget(s, w, radius) {
    const q = this._q2;
    this.hash.query(s.x, s.y, radius, q);
    let best = null, bs = Infinity;
    for (const t of q) {
      if (t === s || !this.canTarget(s.owner, w, t)) continue;
      if (t.kind === 'building' && (t.def.mine || t.def.wall)) continue;
      if (t.def.stealth && !this.detected(t, s)) continue;
      const d = this.edgeDist(s.x, s.y, t);
      if (d > radius) continue;
      if (w.minRange && d < w.minRange * TILE) continue;
      let score = d;
      if (this.wallCount) {
        const bl = this.fireBlocker(s, t, w);
        if (bl) {
          // can't see past the wall: aim at the wall itself if it's an enemy's
          if (!this.hostile(s.owner, bl.owner) || bl.def.mine) continue;
          const bd = this.edgeDist(s.x, s.y, bl) * 1.6 + 2;
          if (bd < bs && bd <= radius) { bs = bd; best = bl; }
          continue;
        }
      }
      if (t.kind === 'unit') { if (!t.def.weapon) score *= 1.4; }
      else if (t.isCity) score = score * 2.2 + (t.hp <= 0 ? 300 : 0);
      else score = score * (t.def.weapon ? 1.2 : 2.5);
      if (score < bs) { bs = score; best = t; }
    }
    return best;
  }

  cityCapturableBy(c, pid) {
    if (!c.isCity || c.owner === pid || pid < 0) return false;
    if (this.mode === 'domination' && c.capital) return false; // Cores must be destroyed, not captured
    return c.owner < 0 || (this.hostile(pid, c.owner) && c.hp <= c.maxHp * 0.25);
  }

  fire(s, t, w) {
    s.cd = w.cd * (0.9 + this.rng() * 0.2);
    s.fireT = this.time;
    const mult = this.has(s.owner, 'plasma') ? 1.15 : 1;
    const dmg = w.dmg * mult;
    const muzzle = s.kind === 'unit' ? s.radius * 0.9 : 10;
    const ang = Math.atan2(t.y - s.y, t.x - s.x);
    const mx = s.x + Math.cos(ang) * muzzle, my = s.y + Math.sin(ang) * muzzle;
    this.emit({ t: 'sound', s: w.sound || w.proj, x: s.x, y: s.y });
    if (w.proj === 'bullet') {
      const sp = t.radius * 0.6;
      this.emit({ t: 'fx', fx: 'tracer', x1: mx, y1: my, x2: t.x + (this.rng() - 0.5) * sp, y2: t.y + (this.rng() - 0.5) * sp, owner: s.owner, a1: !!s.air, a2: t.kind === 'unit' && t.air });
      this.applyDamage(t, dmg, w.type, s.owner, s);
      return;
    }
    const speeds = { rocket: 400, cannon: 560, plasma: 460, shell: 280 };
    const pr = {
      kind: w.proj, x: mx, y: my, sx: mx, sy: my, tx: t.x, ty: t.y, target: t, speed: speeds[w.proj] || 400,
      dmg, wtype: w.type, splash: w.splash || 0, owner: s.owner, src: s, age: 0, angle: ang,
      homing: w.proj !== 'shell', air: t.kind === 'unit' && t.air, sair: !!s.air,
    };
    if (w.proj === 'shell') pr.total = Math.hypot(t.x - mx, t.y - my);
    this.projectiles.push(pr);
    this.emit({ t: 'fx', fx: 'muzzle', x: mx, y: my, kind: w.proj, owner: s.owner, air: !!s.air });
  }

  updateProjectiles(dt) {
    for (const pr of this.projectiles) {
      if (pr.homing && pr.target && !pr.target.dead) { pr.tx = pr.target.x; pr.ty = pr.target.y; }
      const dx = pr.tx - pr.x, dy = pr.ty - pr.y, d = Math.hypot(dx, dy), step = pr.speed * dt;
      pr.age += dt;
      if (d <= step || pr.age > 5) {
        pr.x = pr.tx; pr.y = pr.ty; pr.dead = true; this.impact(pr);
      } else {
        pr.x += (dx / d) * step; pr.y += (dy / d) * step; pr.angle = Math.atan2(dy, dx);
      }
    }
    if (this.projectiles.length) this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  impact(pr) {
    if (pr.splash > 0) this.splashDamage(pr.x, pr.y, pr.splash * TILE, pr.dmg, pr.wtype, pr.owner, pr.src, pr.air);
    else if (pr.target && !pr.target.dead) this.applyDamage(pr.target, pr.dmg, pr.wtype, pr.owner, pr.src);
    const size = pr.kind === 'shell' ? 1.2 : pr.kind === 'cannon' ? 0.8 : pr.kind === 'rocket' ? 0.6 : 0.5;
    this.emit({ t: 'fx', fx: pr.kind === 'plasma' ? 'plasmaHit' : 'explosion', x: pr.x, y: pr.y, size, owner: pr.owner, air: pr.air && pr.splash <= 0 });
    if (pr.kind === 'shell' || pr.kind === 'cannon') this.emit({ t: 'sound', s: 'impact', x: pr.x, y: pr.y });
  }

  splashDamage(x, y, r, dmg, wtype, owner, src, airOnly) {
    const q = this._q;
    this.hash.query(x, y, r, q);
    const list = q.slice();
    for (const t of list) {
      if (t.dead || t.owner < 0 || !this.hostile(owner, t.owner)) continue;
      if (t.kind === 'unit' && t.air !== !!airOnly && wtype !== 'orbital' && wtype !== 'plasma') continue;
      const d = this.edgeDist(x, y, t);
      if (d > r) continue;
      this.applyDamage(t, dmg * (1 - 0.5 * d / r), wtype, owner, src);
    }
  }

  applyDamage(t, raw, wtype, att, src) {
    if (t.dead) return;
    const armor = t.kind === 'unit' ? t.def.armor : 'bld';
    let dmg = raw * DMG[wtype][armor];
    if (this.nat && att >= 0) dmg *= this.nat.dmgMult(att);
    if (src && src.vet) dmg *= 1 + VETERANCY[src.vet][2];
    if (t.kind === 'unit' && wtype !== 'shell' && wtype !== 'orbital' && this.onWall(t)) dmg *= 0.75; // cover on the wall
    if (dmg <= 0) return;
    t.hp -= dmg;
    t.lastHit = this.time;
    t.lastAttacker = att;
    if (att >= 0) this.players[att].stats.dmg += dmg;
    if (att >= 0 && t.owner >= 0) this.dip.onDamage(att, t.owner, dmg);
    if (t.kind === 'unit' && src && !src.dead && t.def.weapon && !t.target && t.order.type === 'idle' && this.canTarget(t.owner, t.def.weapon, src)) {
      t.target = src;
    }
    if (t.owner === this.humanId && this.humanId >= 0) {
      const rx = Math.floor(t.x / (TILE * 14)), ry = Math.floor(t.y / (TILE * 14));
      if (t.isCity) this.throttledNote('city' + t.id, 20, t.owner, `${t.name} is under attack!`, 'bad', { x: t.x, y: t.y });
      else this.throttledNote('atk' + rx + ',' + ry, 25, t.owner, t.kind === 'unit' ? 'Our forces are under attack!' : `Our ${t.def.name} is under attack!`, 'warn', { x: t.x, y: t.y });
    }
    if (t.hp <= 0) {
      if (t.isCity) {
        t.hp = 0;
        if (this.mode === 'domination' && t.capital && att >= 0 && t.owner >= 0 && this.hostile(att, t.owner)) this.destroyCore(t, att);
      } else this.kill(t, att, src);
    }
  }

  destroyCore(c, att) {
    const loser = c.owner;
    this.emit({ t: 'fx', fx: 'explosion', x: c.x, y: c.y, size: 4, owner: loser });
    this.emit({ t: 'fx', fx: 'rubble', x: c.x, y: c.y, size: 3 });
    this.emit({ t: 'sound', s: 'orbitalBoom', x: c.x, y: c.y });
    this.note(-1, `${this.players[att].name} destroyed the Core of ${this.players[loser].name}!`, loser === this.humanId ? 'bad' : att === this.humanId ? 'good' : 'info', { x: c.x, y: c.y }, true);
    this.players[att].stats.captured++;
    this.emit({ t: 'coreDestroyed', x: c.x, y: c.y, att, loser });
    this.surrender(loser);
  }

  // promote a unit when its kill count reaches the next veterancy rank: bonus damage and a field repair
  promote(u) {
    let r = u.vet || 0;
    while (r + 1 < VETERANCY.length && u.kills >= VETERANCY[r + 1][0]) r++;
    if (r === (u.vet || 0)) return;
    u.vet = r;
    u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.3);
    this.emit({ t: 'promoted', u, rank: r, x: u.x, y: u.y, owner: u.owner });
  }

  kill(e, killer, src) {
    if (e.dead) return;
    e.dead = true; e.hp = 0;
    this.deadFlag = true;
    const p = this.players[e.owner];
    if (e.kind === 'unit') {
      p.popUnits -= e.def.pop;
      p.stats.losses++;
      if (this.nat) { this.nat.onUnitLost(e.owner, e.def); if (killer >= 0 && killer !== e.owner) this.nat.victory(killer, (e.def.cost.c + (e.def.cost.x || 0) * 1.5) / 1600); }
      if (killer >= 0) this.players[killer].stats.kills++;
      if (src && src.kind === 'unit') { src.kills = (src.kills || 0) + 1; if (!src.dead) this.promote(src); }
      if (e.cargo) for (const c of e.cargo) { c.dead = true; p.popUnits -= c.def.pop; p.stats.losses++; if (killer >= 0) this.players[killer].stats.kills++; }
      if (e.cargo && e.cargo.length && e.owner === this.humanId) this.note(this.humanId, `Our ${e.def.name} was destroyed with ${e.cargo.length} units aboard!`, 'bad', { x: e.x, y: e.y });
      const big = e.def.armor === 'heavy' || e.air;
      this.emit({ t: 'fx', fx: e.def.armor === 'inf' ? 'death' : 'explosion', x: e.x, y: e.y, size: big ? 1.6 : 1, owner: e.owner, air: e.air });
      if (e.def.armor !== 'inf') this.emit({ t: 'sound', s: big ? 'bigboom' : 'boom', x: e.x, y: e.y });
      this.emit({ t: 'killed', x: e.x, y: e.y, owner: e.owner, killer, unit: true, big, name: e.def.name });
    } else {
      if (!e.def.mine) this.markFootprint(e, false);
      this.zoneDirty = true;
      for (const q of e.queue) { p.popQueued -= UNITS[q.type].pop; }
      e.queue = [];
      if (e.research) { p.researching.delete(e.research.key); e.research = null; }
      this.emit({ t: 'fx', fx: 'explosion', x: e.x, y: e.y, size: 1.5 + e.size, owner: e.owner });
      this.emit({ t: 'fx', fx: 'rubble', x: e.x, y: e.y, size: e.size });
      this.emit({ t: 'sound', s: 'bigboom', x: e.x, y: e.y });
      if (killer >= 0) this.emit({ t: 'killed', x: e.x, y: e.y, owner: e.owner, killer, unit: false, big: !e.def.wall, name: e.def.name });
      if (e.owner === this.humanId && killer >= 0) this.note(this.humanId, `Our ${e.def.name} was destroyed.`, 'bad', { x: e.x, y: e.y });
      if (this.nat && killer >= 0 && killer !== e.owner && !e.def.wall) this.nat.victory(killer, 0.4);
      this.terrDirty = this.terrDirty || !!e.def.onDeposit;
    }
  }

  // ------------------------------------------------------------------ units
  updateUnit(u, dt) {
    const def = u.def, w = def.weapon;
    if (u.cd > 0) u.cd -= dt;
    if (u.hp < u.maxHp && this.time - u.lastHit > 6 && this.has(u.owner, 'nanite')) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.02 * dt);
    if (u.target && (u.target.dead || !w || !this.canTarget(u.owner, w, u.target))) { u.target = null; if (u.breaching) { u.breaching = false; if (u.dest) this.requestPath(u, u.dest.x, u.dest.y); } }
    if (def.heal) this.medicHeal(u, dt);
    const o = u.order;
    if (u.breaching && u.target && o.type !== 'attack') { this.engage(u, dt, false); if (!u.target) u.breaching = false; return; }
    switch (o.type) {
      case 'move':
        this.moveAlong(u, dt);
        if (u.arrived && !u.pathPending) this.setIdle(u);
        break;
      case 'board': {
        const t = o.target;
        if (!t || t.dead || !this.canCarry(t, u)) { this.setIdle(u); break; }
        const reach = (t.radius + u.radius) + (t.naval ? TILE * 1.4 : TILE * 0.5);
        if (Math.hypot(t.x - u.x, t.y - u.y) <= reach) this.loadUnit(t, u);
        else this.chaseTo(u, t.x, t.y, dt);
        break;
      }
      case 'amove':
        if (w) this.acquire(u, w, def.sight * TILE, dt);
        if (u.target) this.engage(u, dt, true);
        else {
          if (u.chasing) { u.chasing = false; this.requestPath(u, o.tx, o.ty); }
          this.moveAlong(u, dt);
          if (u.arrived && !u.pathPending) this.setIdle(u);
        }
        break;
      case 'attack':
        if (!o.target || o.target.dead || !w || !this.canTarget(u.owner, w, o.target)) { this.setIdle(u); break; }
        u.target = o.target;
        this.engage(u, dt, true);
        break;
      case 'hold':
        if (w) this.acquire(u, w, this.weaponRange(u, w), dt);
        if (u.target) this.engage(u, dt, false);
        break;
      case 'build':
      case 'repair':
        this.doBuild(u, dt);
        break;
      default: { // idle
        if (def.builder && !u.path && !u.pathPending) this.findWork(u, dt);
        if (w) this.acquire(u, w, def.sight * TILE, dt);
        if (u.target) {
          const leash = Math.hypot(u.x - o.ax, u.y - o.ay);
          if (leash > (def.sight + 4) * TILE) {
            u.target = null;
            u.order = { type: 'move', tx: o.ax, ty: o.ay };
            this.requestPath(u, o.ax, o.ay);
          } else this.engage(u, dt, true);
        } else if (u.path || u.pathPending) {
          this.moveAlong(u, dt);
        }
      }
    }
    if (u.air) u.bob += dt;
  }

  // an idle builder walks over to the nearest unfinished construction site of its owner
  findWork(u, dt) {
    u.workT = (u.workT || 0) - dt;
    if (u.workT > 0) return;
    u.workT = 1 + this.rng() * 0.5;
    let best = null, bd = 30 * TILE;
    for (const b of this.buildings) {
      if (b.dead || b.built || b.owner !== u.owner || !u.def.builds.includes(b.type)) continue;
      const d = Math.hypot(b.x - u.x, b.y - u.y);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) this.assignBuild(u, best);
  }

  medicHeal(u, dt) {
    u.healT -= dt;
    if (u.healT > 0) return;
    u.healT = 0.5;
    const h = u.def.heal, q = this._q2;
    this.hash.query(u.x, u.y, h.range * TILE, q);
    let best = null, bk = 1;
    for (const o of q) {
      if (o.kind !== 'unit' || o.dead || o === u || !this.allied(o.owner, u.owner) || o.air) continue;
      if (h.inf && o.def.armor !== 'inf') continue;
      const k = o.hp / o.maxHp;
      if (k < bk) { bk = k; best = o; }
    }
    if (!best) return;
    best.hp = Math.min(best.maxHp, best.hp + h.rate * 0.5);
    this.emit({ t: 'fx', fx: 'heal', x: best.x, y: best.y });
  }

  acquire(u, w, radius, dt) {
    u.retargetT -= dt;
    if (u.retargetT > 0 && u.target) return;
    if (u.retargetT > 0) return;
    u.retargetT = 0.35 + this.rng() * 0.2;
    if (u.order.type === 'attack') return;
    const cur = u.target;
    const t = this.findTarget(u, w, radius);
    if (!cur) u.target = t;
    else if (t && t !== cur) {
      // switch if current is a building/city and a unit is available, or current is out of range
      const r = this.weaponRange(u, w);
      if ((cur.kind === 'building' && t.kind === 'unit') || this.edgeDist(u.x, u.y, cur) > r) u.target = t;
    }
  }

  engage(u, dt, chase) {
    const t = u.target, w = u.def.weapon;
    if (!t || !w) return;
    // capture behaviour: infantry walk into weakened hostile cities
    if (t.isCity && u.def.capture > 0 && !u.air && this.cityCapturableBy(t, u.owner)) {
      const d = Math.hypot(t.x - u.x, t.y - u.y);
      if (d > CAPTURE_R * TILE * 0.75) { u.chasing = true; this.chaseTo(u, t.x, t.y + TILE * 1.4, dt); }
      else { u.path = null; }
      return;
    }
    const d = this.edgeDist(u.x, u.y, t), range = this.weaponRange(u, w);
    const ang = Math.atan2(t.y - u.y, t.x - u.x);
    if (d <= range && (!w.minRange || d >= w.minRange * TILE)) {
      u.path = null; u.pathPending = false;
      if (u.def.turret) {
        u.tAngle = Util.turnTo(u.tAngle, ang, dt * 4);
        if (!u.moving) u.angle = Util.turnTo(u.angle, ang, dt * 1.5);
      } else u.angle = Util.turnTo(u.angle, ang, dt * 8);
      const aimed = Math.abs(Util.angleDiff(u.def.turret ? u.tAngle : u.angle, ang)) < 0.35;
      if (u.cd <= 0 && aimed) {
        const bl = this.fireBlocker(u, t, w);
        if (!bl) this.fire(u, t, w);
        else if (this.hostile(u.owner, bl.owner)) u.target = bl;
        else u.target = null;
      }
    } else if (chase) {
      if (w.minRange && d < w.minRange * TILE) { u.target = null; return; }
      u.chasing = true;
      this.chaseTo(u, t.x, t.y, dt);
      if (u.def.turret) u.tAngle = Util.turnTo(u.tAngle, ang, dt * 3);
    } else {
      u.target = null;
    }
  }

  doBuild(u, dt) {
    const b = u.order.target;
    const repair = u.order.type === 'repair';
    if (!b || b.dead || (b.owner !== u.owner && !this.allied(b.owner, u.owner)) || (repair && b.hp >= b.maxHp) || (!repair && b.built)) {
      // automatically help with nearby unfinished construction
      const next = this.buildings.find((o) => !o.dead && o.owner === u.owner && !o.built && u.def.builds.includes(o.type) && Math.hypot(o.x - u.x, o.y - u.y) < 8 * TILE);
      if (next && !repair) { this.assignBuild(u, next); return; }
      this.setIdle(u);
      return;
    }
    const d = this.edgeDist(u.x, u.y, b);
    if (d > TILE * 0.9) { this.chaseTo(u, b.x, b.y, dt); return; }
    u.path = null;
    u.angle = Util.turnTo(u.angle, Math.atan2(b.y - u.y, b.x - u.x), dt * 6);
    if (this.rng() < dt * 3) this.emit({ t: 'fx', fx: 'spark', x: b.x + (this.rng() - 0.5) * b.size * TILE, y: b.y + (this.rng() - 0.5) * b.size * TILE });
    if (!repair) {
      const bt = b.def.buildTime;
      b.progress += dt / bt;
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * dt / bt);
      if (b.progress >= 1) this.completeBuilding(b);
    } else {
      if (this.time - b.lastHit < 1.5 && b.isCity) return; // can't repair a city under fire
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.04 * dt);
    }
  }

  completeBuilding(b) {
    b.built = true; b.progress = 1;
    this.zoneDirty = true;
    const p = this.players[b.owner];
    p.stats.built++;
    this.emit({ t: 'fx', fx: 'built', x: b.x, y: b.y, size: b.size, owner: b.owner, name: b.def.name, wall: !!(b.def.wall || b.def.mine) });
    if (b.owner === this.humanId && !b.def.wall && !b.def.mine) {
      this.note(this.humanId, `${b.def.name} complete.`, 'good', { x: b.x, y: b.y });
      this.emit({ t: 'sound', s: 'complete' });
    }
    if (b.def.onDeposit || b.def.popCap) this.ecoT = 0;
  }

  // ------------------------------------------------------------------ buildings
  updateBuilding(b, dt) {
    if (!b.built) return; // construction sites only progress while a builder works on them
    const owner = b.owner;
    if (b.isCity) { this.updateCity(b, dt); if (owner < 0) return; }
    else {
      if (b.hp < b.maxHp && this.time - b.lastHit > 8 && this.has(owner, 'nanite')) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.01 * dt);
      // structures below half health catch fire and keep burning until repaired
      b.burning = !b.def.mine && b.hp < b.maxHp * 0.5;
      if (b.burning) {
        b.hp -= b.maxHp * 0.006 * dt;
        if (b.hp <= 0) { this.kill(b, b.lastAttacker, null); return; }
      }
      if (b.def.healAura) {
        b.healT = (b.healT || 0) - dt;
        if (b.healT <= 0) {
          b.healT = 1;
          const q = this._q2, a = b.def.healAura;
          this.hash.query(b.x, b.y, a.range * TILE, q);
          for (const o of q) {
            if (o.kind !== 'unit' || o.dead || !this.allied(o.owner, owner) || o.hp >= o.maxHp) continue;
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * a.rate * (o.def.armor === 'inf' ? 2 : 1));
            if (this.rng() < 0.5) this.emit({ t: 'fx', fx: 'heal', x: o.x, y: o.y });
          }
        }
      }
    }
    // production
    if (b.queue.length && !(b.isCity && b.upgrade)) {
      const q = b.queue[0];
      q.t -= dt * (this.nat ? this.nat.trainMult(owner) : 1);
      if (q.t <= 0) {
        b.queue.shift();
        this.players[owner].popQueued -= UNITS[q.type].pop;
        this.spawnFrom(b, q.type);
      }
    }
    // research
    if (b.research) {
      b.research.t -= dt;
      if (b.research.t <= 0) { const k = b.research.key; b.research = null; this.completeTech(owner, k); }
    }
    // weapons
    let w = b.def.weapon;
    if (b.isCity) w = b.level >= 2 ? CITY.weapon : null;
    if (w) {
      if (b.cd > 0) b.cd -= dt;
      b.retargetT -= dt;
      if (b.target && (b.target.dead || !this.canTarget(owner, w, b.target) || this.edgeDist(b.x, b.y, b.target) > this.weaponRange(b, w))) b.target = null;
      if (!b.target && b.retargetT <= 0) { b.retargetT = 0.4; b.target = this.findTarget(b, w, this.weaponRange(b, w)); }
      if (b.target) {
        const ang = Math.atan2(b.target.y - b.y, b.target.x - b.x);
        b.turretAngle = Util.turnTo(b.turretAngle, ang, dt * 5);
        if (b.cd <= 0 && this.fireBlocker(b, b.target, w)) { b.target = null; b.retargetT = 0.6; }
        else if (b.cd <= 0) {
          if (b.isCity) { const cw = Object.assign({}, w, { dmg: w.dmg + b.level * 3 }); this.fire(b, b.target, cw); }
          else this.fire(b, b.target, w);
        }
      }
    }
  }

  spawnFrom(b, type) {
    const def = UNITS[type];
    let x = b.x, y = b.y;
    if (def.move !== 'air') {
      const ring = [];
      for (let r = 1; r <= 3 && !ring.length; r++) {
        for (const [c, rw] of HEX.ring(b.col, b.row, r)) {
          const n = this.cellIndex(c, rw);
          if (n < 0) continue;
          for (const i of this.cellTiles[n]) {
            const tx = i % this.W, ty = (i / this.W) | 0;
            if (this.path.passable(tx, ty, def.move, b.owner)) ring.push([tx, ty]);
          }
        }
      }
      if (ring.length) {
        const tgt = b.rally || { x: b.x, y: b.y + 100 };
        ring.sort((a, c) => Math.hypot((a[0] + 0.5) * TILE - tgt.x, (a[1] + 0.5) * TILE - tgt.y) - Math.hypot((c[0] + 0.5) * TILE - tgt.x, (c[1] + 0.5) * TILE - tgt.y));
        const pick = ring[Math.min(ring.length - 1, Math.floor(this.rng() * 2))];
        x = (pick[0] + 0.5) * TILE + (this.rng() - 0.5) * 8; y = (pick[1] + 0.5) * TILE + (this.rng() - 0.5) * 8;
      } else return; // nowhere to place: refund silently
    }
    const u = this.spawnUnit(type, b.owner, x, y);
    const st = this.players[b.owner].stats;
    st.unitsBuilt = (st.unitsBuilt || 0) + 1; st.trained[type] = (st.trained[type] || 0) + 1;
    if (b.rally) {
      u.order = { type: def.weapon ? 'amove' : 'move', tx: b.rally.x, ty: b.rally.y };
      this.requestPath(u, b.rally.x, b.rally.y);
    }
    if (b.owner === this.humanId) this.emit({ t: 'sound', s: 'ready' });
    this.emit({ t: 'unitSpawned', u, b });
  }

  updateMines() {
    const q = this._q2;
    for (const m of this.buildings) {
      if (m.dead || !m.def.mine || !m.built) continue;
      this.hash.query(m.x, m.y, TILE * 0.9, q);
      const hit = q.find((u) => u.kind === 'unit' && !u.dead && !u.air && this.hostile(m.owner, u.owner) &&
        (m.def.mine === 'sea' ? u.naval : !u.naval && u.def.armor !== 'inf') && Math.hypot(u.x - m.x, u.y - m.y) < TILE * 0.9);
      if (!hit) continue;
      this.splashDamage(m.x, m.y, TILE * 1.3, m.def.mineDmg, 'mine', m.owner, m, false);
      this.emit({ t: 'fx', fx: 'explosion', x: m.x, y: m.y, size: 1.6, owner: m.owner });
      this.emit({ t: 'sound', s: 'bigboom', x: m.x, y: m.y });
      if (hit.owner === this.humanId) this.throttledNote('mine' + m.id, 5, hit.owner, 'One of our units hit a mine!', 'bad', { x: m.x, y: m.y });
      this.kill(m, -1, null);
    }
  }

  completeTech(pid, key) {
    const p = this.players[pid];
    p.techs.add(key); p.researching.delete(key); p.stats.researched++;
    if (key === 'fortify') {
      for (const b of this.buildings) if (!b.dead && b.owner === pid) { b.maxHp *= 1.4; b.hp *= 1.4; }
    }
    if (key === 'orbital') p.orbitalReady = this.time;
    this.ecoT = 0;
    if (pid === this.humanId) {
      this.note(pid, `Research complete: ${TECHS[key].name}`, 'good');
      this.emit({ t: 'sound', s: 'research' });
    }
    this.emit({ t: 'tech', pid, key });
  }

  updateCity(c, dt) {
    if (c.hp < c.maxHp && this.time - c.lastHit > 10) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.01 * dt);
    if (c.upgrade) {
      c.upgrade.t -= dt * (this.nat ? this.nat.upgradeMult(c.owner) : 1);
      if (c.upgrade.t <= 0) {
        c.upgrade = null;
        c.level++;
        if (c.owner >= 0) this.players[c.owner].stats.maxLevel = Math.max(this.players[c.owner].stats.maxLevel, c.level);
        const old = c.maxHp; c.maxHp = this.cityMaxHp(c); c.hp += c.maxHp - old;
        this.terrDirty = true; this.ecoT = 0;
        if (c.owner === this.humanId) { this.note(c.owner, `${c.name} grew to level ${c.level}!`, 'good', { x: c.x, y: c.y }); this.emit({ t: 'sound', s: 'complete' }); }
        this.emit({ t: 'fx', fx: 'levelup', x: c.x, y: c.y, owner: c.owner, level: c.level });
      }
    }
    c.capT -= dt;
    if (c.capT > 0) return;
    const step = 0.25;
    c.capT = step;
    const q = this._q;
    this.hash.query(c.x, c.y, CAPTURE_R * TILE, q);
    const power = new Map();
    let defended = false;
    for (const u of q) {
      if (u.kind !== 'unit' || u.dead || u.air) continue;
      if (Math.hypot(u.x - c.x, u.y - c.y) > CAPTURE_R * TILE) continue;
      if (c.owner >= 0 && this.allied(u.owner, c.owner)) { defended = true; continue; }
      if (u.def.capture > 0 && this.cityCapturableBy(c, u.owner)) power.set(u.owner, (power.get(u.owner) || 0) + u.def.capture);
    }
    if (!power.size) {
      if (c.capture.progress > 0) c.capture.progress = Math.max(0, c.capture.progress - step * 1.5);
      return;
    }
    if (defended) return;
    let leader = -1, lp = 0;
    for (const [pid, pw] of power) if (pw > lp) { lp = pw; leader = pid; }
    for (const [pid] of power) if (pid !== leader && this.hostile(pid, leader)) return; // contested
    if (c.capture.owner !== leader && !this.allied(c.capture.owner, leader)) { c.capture.owner = leader; c.capture.progress = 0; }
    c.capture.progress += Math.min(lp, 4) * step;
    if (c.capture.progress >= (c.owner < 0 ? 8 : 12)) this.transferCity(c, leader);
  }

  transferCity(c, newOwner) {
    const old = c.owner, wasCapital = !!c.capital;
    c.owner = newOwner;
    c.capture = { owner: -1, progress: 0 };
    if (this.nat) this.nat.onCityTransfer(old, newOwner, wasCapital && old >= 0, c);
    if (old >= 0) {
      const po = this.players[old];
      for (const q of c.queue) { po.popQueued -= UNITS[q.type].pop; }
      c.level = Math.max(1, c.level - 1);
      c.capital = false;
      po.stats.citiesLost++;
      this.dip.onCityCaptured(newOwner, old);
    }
    c.queue = []; c.upgrade = null; c.rally = null; c.target = null;
    c.maxHp = this.cityMaxHp(c); c.hp = c.maxHp * 0.4;
    c.lastHit = this.time;
    this.players[newOwner].stats.captured++;
    this.terrDirty = true; this.ecoT = 0;
    this.emit({ t: 'fx', fx: 'capture', x: c.x, y: c.y, owner: newOwner });
    this.emit({ t: 'captured', c, old, owner: newOwner });
    const pn = this.players[newOwner].name;
    if (newOwner === this.humanId) {
      this.note(newOwner, `${old < 0 ? 'Village' : 'City'} captured: ${c.name}`, 'good', { x: c.x, y: c.y });
      this.emit({ t: 'sound', s: 'capture' });
    } else if (old === this.humanId && this.humanId >= 0) {
      this.note(old, `${c.name} has fallen to ${pn}!`, 'bad', { x: c.x, y: c.y });
      this.emit({ t: 'sound', s: 'alert' });
    } else if (old >= 0 && this.humanId >= 0 && (!this.fogOn || c.seen)) {
      this.note(-1, `${pn} captured ${c.name} from ${this.players[old].name}.`, 'info', { x: c.x, y: c.y }, true);
    }
    if (old >= 0) this.checkElimination(old);
  }

  // Peaceful handover (peace terms, gifts): the city keeps its level and nobody is angered.
  cedeCity(c, newOwner) {
    const old = c.owner;
    if (!c || c.dead || !c.isCity || old < 0 || old === newOwner || c.capital) return false;
    const po = this.players[old];
    for (const q of c.queue) po.popQueued -= UNITS[q.type].pop;
    const k = c.hp / c.maxHp;
    c.owner = newOwner; c.queue = []; c.upgrade = null; c.rally = null; c.target = null;
    c.capture = { owner: -1, progress: 0 };
    c.maxHp = this.cityMaxHp(c); c.hp = c.maxHp * k;
    po.stats.citiesLost++;
    if (this.nat) { this.nat.shock(old, -3); this.nat.shock(newOwner, 2); }
    this.terrDirty = true; this.ecoT = 0;
    this.emit({ t: 'fx', fx: 'capture', x: c.x, y: c.y, owner: newOwner });
    this.emit({ t: 'captured', c, old, owner: newOwner });
    if (newOwner === this.humanId) { this.note(newOwner, `${po.name} handed ${c.name} over to us.`, 'good', { x: c.x, y: c.y }); this.emit({ t: 'sound', s: 'capture' }); }
    else if (old === this.humanId) this.note(old, `${c.name} was handed over to ${this.players[newOwner].name}.`, 'warn', { x: c.x, y: c.y });
    else if (this.humanId >= 0) this.note(-1, `${po.name} ceded ${c.name} to ${this.players[newOwner].name}.`, 'info', { x: c.x, y: c.y }, true);
    this.checkElimination(old);
    return true;
  }

  checkElimination(pid) {
    const p = this.players[pid];
    if (!p.alive) return;
    if (this.buildings.some((b) => !b.dead && b.isCity && b.owner === pid)) return;
    this.eliminate(pid);
  }

  eliminate(pid) {
    const p = this.players[pid];
    p.alive = false;
    p.eliminatedAt = this.time;
    if (this.nat) this.nat.onEliminate(pid);
    for (const u of this.units) if (!u.dead && u.owner === pid) this.kill(u, -1, null);
    for (const b of this.buildings) if (!b.dead && b.owner === pid && !b.isCity) this.kill(b, -1, null);
    this.dip.proposals = this.dip.proposals.filter((pr) => pr.from !== pid && pr.to !== pid);
    this.note(-1, `${p.name} has been eliminated!`, pid === this.humanId ? 'bad' : 'info', null, true);
    this.emit({ t: 'sound', s: 'war' });
    if (pid === this.humanId) {
      this.humanDefeated = true;
      this.emit({ t: 'humanDefeated' });
    }
    this.terrDirty = true;
  }

  surrender(pid) {
    for (const c of this.buildings) if (!c.dead && c.isCity && c.owner === pid) {
      c.owner = -1; c.level = 1; c.capital = false; c.queue = []; c.upgrade = null;
      c.maxHp = this.cityMaxHp(c); c.hp = c.maxHp;
    }
    this.eliminate(pid);
    this.players[pid].popQueued = 0;
  }

  updateStrikes(dt) {
    for (const s of this.strikes) {
      s.t -= dt;
      if (s.t <= 0) {
        s.done = true;
        this.splashDamage(s.x, s.y, ORBITAL.radius * TILE, ORBITAL.dmg, 'orbital', s.owner, null, false);
        // also hits aircraft
        const q = this._q; this.hash.query(s.x, s.y, ORBITAL.radius * TILE, q);
        for (const t of q.slice()) if (t.kind === 'unit' && t.air && this.hostile(s.owner, t.owner)) this.applyDamage(t, ORBITAL.dmg * 0.6, 'orbital', s.owner, null);
        this.emit({ t: 'fx', fx: 'orbital', x: s.x, y: s.y });
        this.emit({ t: 'sound', s: 'orbitalBoom', x: s.x, y: s.y });
      }
    }
    if (this.strikes.length) this.strikes = this.strikes.filter((s) => !s.done);
  }

  // ------------------------------------------------------------------ victory
  coalition(pid) {
    return this.players.filter((p) => p.alive && this.allied(pid, p.id)).map((p) => p.id);
  }

  checkVictory() {
    if (this.over) return;
    const alive = this.players.filter((p) => p.alive);
    // puppets stand with their overlord: what counts is whether every remaining side is allied
    const side = (id) => (this.nat && this.nat.lordOf(id) >= 0 ? this.nat.lordOf(id) : id);
    const allAllied = alive.every((a) => alive.every((b) => side(a.id) === side(b.id) || this.allied(side(a.id), side(b.id))));
    if (alive.length <= 1 || allAllied) { this.endGame(alive.map((p) => p.id), alive.length <= 1 ? 'conquest' : 'alliance'); return; }
    if (this.mode === 'territory') {
      const goal = (this.cfg.territoryGoal || 50) / 100;
      const done = new Set();
      for (const p of alive) {
        if (done.has(p.id)) continue;
        const co = this.coalition(p.id).filter((id) => this.coalition(id).length === this.coalition(p.id).length);
        const share = co.reduce((s, id) => s + this.players[id].terr, 0);
        for (const id of co) done.add(id);
        if (share >= goal) {
          for (const id of co) this.players[id].holdTime += 1;
          if (this.players[p.id].holdTime >= 60) { this.endGame(co, 'territory'); return; }
          if (this.players[p.id].holdTime === 1) {
            const isMine = co.includes(this.humanId);
            this.note(-1, isMine ? `Your coalition controls ${Math.round(share * 100)}% of the land! Hold it for 60 seconds.` : `${this.players[p.id].name} controls ${Math.round(share * 100)}% of the land! Stop them within 60 seconds!`, isMine ? 'good' : 'bad', null, true);
            this.emit({ t: 'sound', s: 'alert' });
          }
        } else for (const id of co) this.players[id].holdTime = 0;
      }
    }
  }

  endGame(winners, reason) {
    this.over = true;
    this.winners = winners;
    this.winReason = reason;
    this.emit({ t: 'gameover', winners, reason, humanWon: winners.includes(this.humanId) });
  }
}
