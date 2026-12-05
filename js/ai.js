'use strict';
// Computer opponents: economy, expansion, research, army management, defense and diplomacy.

const TECH_ORDER = ['rocketry', 'armor', 'logistics', 'urban', 'administration', 'exo', 'artillery', 'naval', 'aerospace', 'fortify',
  'plasma', 'hover', 'gunship', 'nanite', 'titan', 'orbital'];

class AIPlayer {
  constructor(game, pid, diff) {
    this.g = game;
    this.pid = pid;
    this.d = AI_DIFF[diff] || AI_DIFF.normal;
    this.rng = Util.rng(game.seed + pid * 7919 + 13);
    this.thinkT = this.rng() * 1.5;
    this.dipT = 6 + this.rng() * 6;
    this.aggr = this.d.aggression * (0.7 + this.rng() * 0.6);
    this.techOrder = TECH_ORDER.slice();
    for (let i = 0; i < 4; i++) {
      const k = this.rng.int(0, this.techOrder.length - 2);
      const t = this.techOrder[k]; this.techOrder[k] = this.techOrder[k + 1]; this.techOrder[k + 1] = t;
    }
    this.expansions = new Map(); // villageId -> {ids, t}
    this.badVillages = new Map(); // villageId -> until time
    this.attack = null;
    this.lastWarTime = 0;
    this.lastAttackEnd = 0;
  }

  get p() { return this.g.players[this.pid]; }

  update(dt) {
    if (!this.p.alive) return;
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = this.d.think;
      this.scan();
      this.economy();
      this.research();
      this.production();
      this.military();
      this.orbital();
    }
    this.dipT -= dt;
    if (this.dipT <= 0) { this.dipT = 8 + this.rng() * 5; this.diplomacy(); }
  }

  scan() {
    const g = this.g, me = this.pid;
    this.cities = []; this.blds = []; this.byType = {}; this.units = []; this.engineers = []; this.army = []; this.boats = []; this.navy = []; this.medics = [];
    for (const b of g.buildings) {
      if (b.dead || b.owner !== me) continue;
      if (b.isCity) this.cities.push(b);
      else { this.blds.push(b); this.byType[b.type] = (this.byType[b.type] || 0) + 1; }
    }
    for (const u of g.units) {
      if (u.dead || u.owner !== me) continue;
      this.units.push(u);
      if (u.def.builder) (u.naval ? this.boats : this.engineers).push(u);
      else if (u.naval) { if (u.def.weapon) this.navy.push(u); }
      else if (u.def.weapon) this.army.push(u);
      else if (u.def.heal) this.medics.push(u);
    }
    this.capital = this.cities.find((c) => c.capital) || this.cities[0];
    this.enemies = g.players.filter((o) => o.alive && g.hostile(me, o.id)).map((o) => o.id);
    this.atWar = this.enemies.length > 0;
    if (this.atWar) this.lastWarTime = g.time;
    // enemy composition
    let heavy = 0, air = 0, tot = 0;
    for (const u of g.units) {
      if (u.dead || !this.enemies.includes(u.owner) || !u.def.weapon) continue;
      tot++; if (u.def.armor === 'heavy') heavy++; if (u.air) air++;
    }
    this.enemyHeavy = tot ? heavy / tot : 0;
    this.enemyAir = tot ? air / tot : 0;
  }

  value(u) { return u.def.cost.c + u.def.cost.x * 1.5; }

  // ---------------------------------------------------------------- economy
  economy() {
    const g = this.g, me = this.pid, p = this.p;
    if (!this.capital) return;
    // engineers
    const engQueued = this.cities.reduce((s, c) => s + c.queue.filter((q) => q.type === 'engineer').length, 0);
    const wantEng = Math.min(6, 2 + Math.floor(this.cities.length / 3));
    if (this.engineers.length + engQueued < wantEng) {
      const c = this.cities.find((x) => !x.upgrade && x.queue.length === 0) || this.capital;
      g.cmdTrain(me, c.id, 'engineer');
    }
    const plan = this.buildPlan();
    for (const e of this.engineers) {
      if (e.order.type === 'build' || e.order.type === 'repair') continue;
      if (e.aiTask && e.aiTask.kind === 'capture') {
        const v = g.ent(e.aiTask.id);
        if (v && !v.dead && v.owner < 0 && g.time - e.aiTask.t < 90) continue;
        e.aiTask = null;
      }
      const unf = this.blds.find((b) => !b.built && !this.engineers.some((o) => o.order.target === b));
      if (unf) { g.cmdAssist(me, [e.id], unf.id); continue; }
      const dmg = this.blds.concat(this.cities).find((b) => b.built && b.hp < b.maxHp * 0.6 && g.time - b.lastHit > 6 && Math.hypot(b.x - e.x, b.y - e.y) < 30 * TILE);
      if (dmg) { g.cmdAssist(me, [e.id], dmg.id); continue; }
      let placed = false;
      while (plan.length && !placed) {
        const type = plan.shift();
        if (!g.canAfford(me, BUILDINGS[type].cost)) break;
        const spot = this.findSpot(type);
        if (spot) {
          const r = g.cmdBuild(me, [e.id], type, spot[0], spot[1]);
          if (r.ok) { placed = true; this.byType[type] = (this.byType[type] || 0) + 1; this.blds.push(r.b); }
        }
      }
      if (placed) continue;
      const v = this.nearestVillage(e, 20, true);
      if (v) { g.cmdMove(me, [e.id], v.x, v.y); e.aiTask = { kind: 'capture', id: v.id, t: g.time }; continue; }
      if (e.order.type === 'idle' && this.capital && Math.hypot(e.x - this.capital.x, e.y - this.capital.y) > 12 * TILE) {
        g.cmdMove(me, [e.id], this.capital.x + 50, this.capital.y + 50);
      }
    }
    // builder boats: claim offshore oil
    const harbor = this.blds.find((b) => b.type === 'harbor' && b.built);
    const sea = this.freeDeposits('sea');
    if (harbor && sea.length && this.boats.length < 1 && !harbor.queue.some((q) => q.type === 'builderboat')) g.cmdTrain(me, harbor.id, 'builderboat');
    for (const bt of this.boats) {
      if (bt.order.type === 'build' || bt.order.type === 'repair' || bt.pathPending) continue;
      const free = sea.filter((d) => !g.hexBld[d.cell]);
      if (!free.length || !g.canAfford(me, BUILDINGS.oilrig.cost)) break;
      free.sort((a, b) => Math.hypot(a.x * TILE - bt.x, a.y * TILE - bt.y) - Math.hypot(b.x * TILE - bt.x, b.y * TILE - bt.y));
      g.cmdBuild(me, [bt.id], 'oilrig', free[0].col, free[0].row);
    }

    // city upgrades
    const reserve = this.d.reserve + (this.atWar ? 150 : 0);
    if (!this.atWar || this.army.length >= this.d.minArmy * 0.6) {
      const order = this.cities.slice().sort((a, b) => (b.capital - a.capital) || (a.level - b.level));
      for (const c of order) {
        if (c.upgrade || c.level >= CITY.maxLevel) continue;
        const nx = CITY.levels[c.level + 1];
        if (nx.tech && !g.has(me, nx.tech)) continue;
        if (p.credits >= nx.cost.c + reserve && p.xenite >= nx.cost.x) { g.cmdUpgrade(me, c.id); break; }
      }
    }
  }

  buildPlan() {
    const g = this.g, me = this.pid, p = this.p, c = this.byType, t = g.time, nc = this.cities.length;
    const plan = [];
    const need = (type, n) => { if ((c[type] || 0) < n && g.techOk(me, type)) plan.push(type); };
    need('barracks', 1);
    // Nation rules: an empire at (or over) its city limit builds an Administration Center first
    if (g.nat && nc >= g.nat.cityLimit(me) - 1) need('admin', (c.admin || 0) + 1);
    if (this.freeDeposits('xen').length) plan.push('extractor');
    need('farm', Math.min(6, 1 + nc));
    if (this.freeDeposits('gold').length) plan.push('goldmine');
    if (t > 45 || p.credits > 450) need('lab', 1);
    if (t > 80 || nc >= 3) need('factory', 1);
    if (p.popCap - g.popUsed(me) < 6 && p.popCap < 200 && (c.depot || 0) < 12) plan.push('depot');
    if (this.freeDeposits('xen').length > 1) plan.push('extractor');
    if (this.waterMap() && (t > 150 || nc >= 4)) need('harbor', 1);
    if (this.atWar && t > 240) need('hospital', 1);
    if (this.atWar && this.enemyHeavy > 0.25) need('cannonturret', Math.min(4, Math.floor(nc / 2)));
    if (this.atWar && this.enemyAir > 0.15) need('samsite', Math.min(4, Math.floor(nc / 2)));
    if (this.atWar && this.d.aggression >= 1 && (c.mine || 0) < 4) plan.push('mine');
    if (nc >= 4) need('barracks', 2);
    if (nc >= 6) need('factory', 2);
    if (g.has(me, 'aerospace')) need('hangar', 1);
    if (nc >= 9) need('hangar', 2);
    if (this.atWar && this.d.aggression >= 0.8) need('turret', Math.min(8, Math.floor(nc / 2)));
    if (this.atWar && g.has(me, 'plasma')) need('plasmatower', Math.floor(nc / 3));
    if (g.fogOn && t > 200) need('radar', 1);
    if (nc >= 8) need('lab', 2);
    if (p.credits > 800) { need('barracks', Math.min(4, 1 + Math.floor(nc / 3))); need('factory', Math.min(3, 1 + Math.floor(nc / 4))); }
    if (p.credits > 1500) { need('turret', Math.min(10, nc)); if (g.has(me, 'aerospace')) need('hangar', 2); }
    return plan;
  }

  freeDeposits(kind = 'xen') {
    const g = this.g, me = this.pid, out = [];
    for (const d of g.map.deposits) {
      if (d.kind !== kind) continue;
      const i = d.y * g.W + d.x;
      if ((kind === 'sea' || g.inZone(me, i)) && !g.hexBld[d.cell]) out.push(d);
    }
    return out;
  }

  waterMap() {
    if (this._water === undefined) {
      const g = this.g; let w = 0;
      for (let i = 0; i < g.W * g.H; i++) if (!TERRAIN[g.map.tiles[i]].land) w++;
      this._water = w / (g.W * g.H) > 0.12;
    }
    return this._water;
  }

  mineSpot() {
    const g = this.g, me = this.pid, front = this.frontierCity();
    if (!front) return null;
    let foe = null, bd = Infinity;
    for (const c of g.buildings) if (c.isCity && !c.dead && c.owner >= 0 && g.hostile(me, c.owner)) { const d = Math.hypot(c.x - front.x, c.y - front.y); if (d < bd) { bd = d; foe = c; } }
    if (!foe) return null;
    const ang = Math.atan2(foe.y - front.y, foe.x - front.x);
    for (let k = 0; k < 12; k++) {
      const r = 5 + this.rng() * 4, a = ang + (this.rng() - 0.5) * 1.2;
      const [mc, mr] = HEX.cell(front.x / TILE + Math.cos(a) * r, front.y / TILE + Math.sin(a) * r);
      if (g.canPlace(me, 'mine', mc, mr)) return [mc, mr];
    }
    return null;
  }

  findSpot(type) {
    const g = this.g, me = this.pid, def = BUILDINGS[type];
    if (def.mine) return this.mineSpot();
    if (def.onDeposit) {
      const f = this.freeDeposits(def.onDeposit);
      if (!f.length) return null;
      f.sort((a, b) => this.distToCity(a.x, a.y) - this.distToCity(b.x, b.y));
      return [f[0].col, f[0].row];
    }
    let cities = this.cities.slice();
    if (def.admin && this.capital) {
      // regional seats go out where the empire is far from its capital
      const cap = this.capital;
      cities.sort((a, b) => Math.hypot(b.x - cap.x, b.y - cap.y) - Math.hypot(a.x - cap.x, a.y - cap.y));
    } else if (def.weapon) {
      const front = this.frontierCity();
      cities = front ? [front] : cities;
    } else {
      this.rng.shuffle(cities);
      if (this.capital && this.rng() < 0.6) cities.unshift(this.capital);
    }
    for (const c of cities.slice(0, 4)) {
      for (let r = 2; r <= 4; r++) {
        const ring = this.rng.shuffle(HEX.ring(c.col, c.row, r));
        for (const [hc, hr] of ring) if (g.canPlace(me, type, hc, hr) && this.clearRing(hc, hr)) return [hc, hr];
      }
    }
    return null;
  }

  // keep paths open: a new building needs at least 4 walkable neighbouring hexes and must not touch a deposit hex
  clearRing(col, row) {
    const g = this.g;
    let open = 0;
    for (const [c, r] of HEX.neighbors(col, row)) {
      const n = g.cellIndex(c, r);
      if (n < 0 || !g.cellTiles[n].length) continue;
      if (g.hexDep[n] >= 0 && !g.hexBld[n]) return false;
      const t0 = g.cellTiles[n][0];
      if (!g.hexBld[n] && (TERRAIN[g.map.tiles[t0]].ground > 0 || !TERRAIN[g.map.tiles[t0]].land)) open++;
    }
    return open >= 4;
  }

  distToCity(x, y) {
    let best = Infinity;
    for (const c of this.cities) best = Math.min(best, Math.hypot(c.x / TILE - x, c.y / TILE - y));
    return best;
  }

  nearestVillage(from, maxTiles, forEngineer) {
    const g = this.g;
    let best = null, bd = maxTiles * TILE;
    for (const v of g.buildings) {
      if (!v.isCity || v.dead || v.owner >= 0) continue;
      if ((this.badVillages.get(v.id) || 0) > g.time) continue;
      if (this.expansions.has(v.id)) continue;
      if (forEngineer && this.engineers.some((e) => e.aiTask && e.aiTask.id === v.id)) continue;
      const d = Math.hypot(v.x - from.x, v.y - from.y);
      if (d < bd && !this.dangerNear(v.x, v.y)) { bd = d; best = v; }
    }
    return best;
  }

  dangerNear(x, y) {
    const g = this.g, q = [];
    g.hash.query(x, y, 9 * TILE, q);
    return q.some((e) => !e.dead && e.owner >= 0 && g.hostile(this.pid, e.owner) && (e.kind === 'unit' ? !!e.def.weapon : !!(e.def.weapon || (e.isCity && e.level >= 2))));
  }

  frontierCity() {
    if (!this.cities.length) return null;
    const g = this.g;
    const foes = g.buildings.filter((b) => b.isCity && !b.dead && b.owner >= 0 && b.owner !== this.pid && (this.atWar ? g.hostile(this.pid, b.owner) : !g.allied(this.pid, b.owner)));
    if (!foes.length) return this.capital;
    let best = this.capital, bd = Infinity;
    for (const c of this.cities) {
      for (const f of foes) {
        const d = Math.hypot(c.x - f.x, c.y - f.y);
        if (d < bd) { bd = d; best = c; }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- research
  research() {
    const g = this.g, me = this.pid, p = this.p;
    const labs = this.blds.filter((b) => b.type === 'lab' && b.built && !b.research);
    for (const lab of labs) {
      const key = this.techOrder.find((k) => g.techAvailable(me, k));
      if (!key) return;
      const cost = TECHS[key].cost;
      if (p.credits >= cost.c + this.d.reserve * 0.3 && p.xenite >= cost.x) g.cmdResearch(me, lab.id, key);
    }
  }

  // ---------------------------------------------------------------- production
  production() {
    const g = this.g, me = this.pid, p = this.p;
    if (g.popUsed(me) >= p.popCap - 1) return;
    let reserve = this.d.reserve * (this.army.length > 25 ? 1.6 : this.atWar ? 0.3 : 0.7);
    // save up for research and city growth unless we are under pressure
    const pressed = this.underThreat || (this.atWar && this.army.length < this.d.minArmy * 0.5);
    if (!pressed) reserve += this.savingFor();
    const prods = this.blds.filter((b) => b.built && b.def.produces && b.queue.length < (p.credits > 1000 ? 4 : 2));
    for (const b of prods) {
      const type = this.chooseUnit(b.type);
      if (!type) continue;
      const cost = UNITS[type].cost;
      if (p.credits >= cost.c + reserve && p.xenite >= cost.x) g.cmdTrain(me, b.id, type);
    }
  }

  savingFor() {
    const g = this.g, me = this.pid;
    let save = 0;
    if (this.blds.some((b) => b.type === 'lab' && b.built && !b.research)) {
      const key = this.techOrder.find((k) => g.techAvailable(me, k));
      if (key) save += TECHS[key].cost.c * 0.9;
    }
    if (this.capital && !this.capital.upgrade && this.capital.level < CITY.maxLevel) {
      const nx = CITY.levels[this.capital.level + 1];
      if (!nx.tech || g.has(me, nx.tech)) save += nx.cost.c * (this.atWar ? 0.3 : 0.6);
    }
    return save;
  }

  chooseUnit(btype) {
    const g = this.g, me = this.pid, p = this.p;
    const opts = BUILDINGS[btype].produces.filter((t) => g.techOk(me, t));
    if (!opts.length) return null;
    const cnt = (t) => this.army.filter((u) => u.type === t).length;
    const w = {
      rifleman: 3, rocket: 2.2, exo: 2.6, buggy: cnt('buggy') < 2 ? 1.6 : 0.3, tank: 3, artillery: cnt('artillery') < 4 ? 1.3 : 0.4,
      hovertank: 2.6, titan: p.credits > 900 && p.xenite > 300 ? 1.4 : 0, drone: 2, gunship: 2.2,
      scout: cnt('scout') < 1 ? 1 : 0.1, gunner: 2, sniper: cnt('sniper') < 3 ? 1 : 0.3, lighttank: 2, missiletruck: 1.2,
      transporter: 0, chopper: 0, barge: 0, builderboat: 0,
      medic: this.medics.length < Math.floor(this.army.length / 6) ? 1 : 0,
      speedboat: 1, destroyer: 2.2, submarine: 1.2,
    };
    if (btype === 'harbor' && (!this.waterMap() || this.navy.length > Math.max(3, this.army.length * 0.25))) return null;
    if (this.enemyAir > 0.2) w.missiletruck *= 2;
    if (this.enemyHeavy > 0.3) { w.rocket *= 2; w.tank *= 1.3; w.rifleman *= 0.6; }
    if (this.enemyAir > 0.2) { w.rocket *= 1.6; w.rifleman *= 1.3; w.drone *= 1.3; }
    if (g.techOk(me, 'exo')) w.rifleman *= 0.5;
    if (p.xenite > 400) { for (const t of opts) if (UNITS[t].cost.x >= 40) w[t] = (w[t] || 1) * 1.8; }
    if (g.techOk(me, 'hovertank')) w.tank *= 0.6;
    if (g.map.name === 'Archipelago' && g.techOk(me, 'hovertank')) w.hovertank *= 2;
    let total = 0;
    const list = [];
    for (const t of opts) {
      const c = UNITS[t].cost;
      if (c.x > p.xenite) continue;
      const wt = w[t] === undefined ? 1 : w[t];
      if (wt <= 0) continue;
      total += wt; list.push(t);
    }
    if (!list.length || total <= 0) return null;
    let r = this.rng() * total;
    for (const t of list) { r -= w[t] === undefined ? 1 : w[t]; if (r <= 0) return t; }
    return list[list.length - 1];
  }

  // ---------------------------------------------------------------- military
  military() {
    const g = this.g, me = this.pid;
    if (!this.cities.length) return;
    const alive = (id) => { const u = g.ent(id); return u && !u.dead ? u : null; };
    // clear finished tasks
    for (const u of this.army) {
      const t = u.aiTask;
      if (!t) continue;
      if (t.kind === 'defend' && g.time > t.until) u.aiTask = null;
      if (t.kind === 'expand') {
        const v = g.ent(t.id);
        if (!v || v.dead || v.owner >= 0 || g.time - t.t > 100) u.aiTask = null;
      }
      if (t.kind === 'attack' && (!this.attack || this.attack.id !== t.aid)) u.aiTask = null;
    }
    for (const [vid, e] of this.expansions) {
      const v = g.ent(vid);
      e.ids = e.ids.filter((id) => { const u = alive(id); return u && u.aiTask && u.aiTask.kind === 'expand' && u.aiTask.id === vid; });
      if (!v || v.dead || v.owner >= 0 || !e.ids.length) {
        if (v && v.owner < 0 && g.time - e.t > 95) this.badVillages.set(vid, g.time + 240);
        this.expansions.delete(vid);
      }
    }

    // --- defense
    let threat = null;
    for (const b of this.cities.concat(this.blds)) {
      if (g.time - b.lastHit < 6 && b.lastAttacker >= 0 && g.hostile(me, b.lastAttacker)) {
        if (!threat || b.isCity) threat = b;
      }
    }
    this.underThreat = !!threat;
    if (threat) {
      const defenders = this.army.filter((u) => (!u.aiTask || u.aiTask.kind !== 'attack' || threat.capital) && Math.hypot(u.x - threat.x, u.y - threat.y) < 45 * TILE);
      const ids = defenders.filter((u) => !u.aiTask || u.aiTask.kind !== 'defend').map((u) => u.id);
      if (ids.length) {
        g.cmdMove(me, ids, threat.x, threat.y + TILE * 2, true);
        for (const id of ids) g.ent(id).aiTask = { kind: 'defend', until: g.time + 25 };
      }
    }

    // --- garrison restless cities (Nation rules)
    if (g.nat && !threat) {
      const restless = this.cities.filter((c) => (c.unrest || 0) > 55 && (c.unrestRate || 0) > 0).sort((a, b) => b.unrest - a.unrest)[0];
      if (restless) {
        const near = this.army.filter((u) => Math.hypot(u.x - restless.x, u.y - restless.y) < TILE * 5).length;
        const free = this.army.filter((u) => !u.aiTask && !u.air && Math.hypot(u.x - restless.x, u.y - restless.y) >= TILE * 5)
          .sort((a, b) => Math.hypot(a.x - restless.x, a.y - restless.y) - Math.hypot(b.x - restless.x, b.y - restless.y)).slice(0, Math.max(0, 5 - near));
        if (free.length) {
          g.cmdMove(me, free.map((u) => u.id), restless.x, restless.y + TILE * 2, true);
          for (const u of free) u.aiTask = { kind: 'defend', until: g.time + 60 };
        }
      }
    }

    // --- expansion
    const maxExp = this.d.expansions + (g.time < 300 ? 1 : 0);
    if (this.expansions.size < maxExp) {
      const free = this.army.filter((u) => !u.aiTask && u.def.capture > 0 && !u.air);
      if (free.length >= 2) {
        const v = this.nearestVillage(this.capital, 70, false);
        if (v) {
          free.sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y));
          const squad = free.slice(0, g.time < 240 ? 2 : 3);
          g.cmdMove(me, squad.map((u) => u.id), v.x, v.y, true);
          for (const u of squad) u.aiTask = { kind: 'expand', id: v.id, t: g.time };
          this.expansions.set(v.id, { ids: squad.map((u) => u.id), t: g.time });
        }
      }
    }
    for (const [vid, e] of this.expansions) {
      const v = g.ent(vid);
      for (const id of e.ids) {
        const u = g.ent(id);
        if (u && u.order.type === 'idle' && Math.hypot(u.x - v.x, u.y - v.y) > 2 * TILE) g.cmdMove(me, [id], v.x, v.y, true);
      }
    }

    // --- attack
    const minArmy = Math.min(26, this.d.minArmy + Math.floor(g.time / 240));
    if (this.attack) this.manageAttack(minArmy);
    else if (this.atWar && g.time - this.lastAttackEnd > 25) {
      const pool = this.army.filter((u) => !u.aiTask);
      const power = pool.reduce((s, u) => s + this.value(u), 0);
      if (pool.length >= minArmy) {
        const tgt = this.pickTargetCity(pool);
        if (tgt) {
          const defense = this.defenseAt(tgt);
          if (power >= defense * this.d.attackRatio) this.launchAttack(pool, tgt);
        }
      }
    }

    // --- navy: hunt enemy ships and coastal buildings
    if (this.navy.length) {
      const idleNavy = this.navy.filter((u) => u.order.type === 'idle' && !u.target);
      if (idleNavy.length) {
        let tgt = null, bd = Infinity;
        const c0 = idleNavy[0];
        for (const e of g.units) {
          if (e.dead || !e.naval || !g.hostile(me, e.owner)) continue;
          const d = Math.hypot(e.x - c0.x, e.y - c0.y);
          if (d < bd) { bd = d; tgt = e; }
        }
        if (!tgt && this.atWar && idleNavy.length >= 3) {
          for (const b of g.buildings) {
            if (b.dead || b.owner < 0 || !g.hostile(me, b.owner) || b.def.mine) continue;
            if (!this.coastal(b)) continue;
            const d = Math.hypot(b.x - c0.x, b.y - c0.y);
            if (d < bd) { bd = d; tgt = b; }
          }
        }
        if (tgt && bd < 60 * TILE) g.cmdMove(me, idleNavy.map((u) => u.id), tgt.x, tgt.y, true);
      }
    }
    // --- medics follow the army
    if (this.medics.length && this.army.length) {
      const a = this.attack ? this.attack.ids.map((id) => g.ent(id)).filter(Boolean) : this.army;
      if (a.length) {
        const cx = a.reduce((s2, u) => s2 + u.x, 0) / a.length, cy = a.reduce((s2, u) => s2 + u.y, 0) / a.length;
        const lag = this.medics.filter((m) => m.order.type === 'idle' && Math.hypot(m.x - cx, m.y - cy) > 5 * TILE);
        if (lag.length) g.cmdMove(me, lag.map((m) => m.id), cx, cy);
      }
    }

    // --- rally idle units at the frontier
    const front = this.frontierCity();
    if (front) {
      const rx = front.x, ry = front.y + TILE * 3;
      const idle = this.army.filter((u) => !u.aiTask && u.order.type === 'idle' && Math.hypot(u.x - rx, u.y - ry) > 7 * TILE);
      if (idle.length) g.cmdMove(me, idle.map((u) => u.id), rx, ry, true);
      for (const b of this.blds) if (b.def.produces && b.type !== 'harbor' && (!b.rally || Math.hypot(b.rally.x - rx, b.rally.y - ry) > 3 * TILE)) b.rally = { x: rx + (this.rng() - 0.5) * 60, y: ry + (this.rng() - 0.5) * 60 };
    }
  }

  coastal(b) {
    if (b._coastal === undefined) {
      const g = this.g; b._coastal = false;
      for (let y = b.ty - 4; y <= b.ty + b.size + 4 && !b._coastal; y++) for (let x = b.tx - 4; x <= b.tx + b.size + 4; x++) {
        if (x < 0 || y < 0 || x >= g.W || y >= g.H) continue;
        if (!TERRAIN[g.map.tiles[y * g.W + x]].land) { b._coastal = true; break; }
      }
    }
    return b._coastal;
  }

  pickTargetCity(pool) {
    const g = this.g;
    let cx = 0, cy = 0;
    for (const u of pool) { cx += u.x; cy += u.y; }
    cx /= pool.length; cy /= pool.length;
    let best = null, bs = Infinity;
    for (const c of g.buildings) {
      if (!c.isCity || c.dead || c.owner < 0 || !g.hostile(this.pid, c.owner)) continue;
      const d = Math.hypot(c.x - cx, c.y - cy) / TILE;
      const s = d + this.defenseAt(c) / 60 + (c.capital ? (g.mode === 'domination' ? -40 : -8) : 0);
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }

  defenseAt(c) {
    const g = this.g, q = [];
    g.hash.query(c.x, c.y, 13 * TILE, q);
    let v = c.owner >= 0 ? c.level * 120 : 0;
    for (const e of q) {
      if (e.dead || e.owner < 0 || !g.hostile(this.pid, e.owner)) continue;
      if (e.kind === 'unit' && e.def.weapon) v += this.value(e);
      else if (e.kind === 'building' && e.def.weapon && !e.isCity) v += e.def.cost.c * 1.5 + e.def.cost.x * 2;
    }
    return v;
  }

  launchAttack(pool, tgt) {
    const id = (this.attackSeq = (this.attackSeq || 0) + 1);
    this.attack = { id, target: tgt.id, ids: pool.map((u) => u.id), start: this.g.time, initial: pool.length, reissue: 0 };
    for (const u of pool) u.aiTask = { kind: 'attack', aid: id };
    this.g.cmdMove(this.pid, this.attack.ids, tgt.x, tgt.y, true);
  }

  manageAttack(minArmy) {
    const g = this.g, me = this.pid, a = this.attack;
    a.ids = a.ids.filter((id) => { const u = g.ent(id); return u && !u.dead && u.aiTask && u.aiTask.aid === a.id; });
    let tgt = g.ent(a.target);
    if (a.ids.length < Math.max(2, a.initial * 0.25) || g.time - a.start > 420) { this.endAttack(); return; }
    if (!tgt || tgt.dead || tgt.owner === me || !g.hostile(me, tgt.owner)) {
      const units = a.ids.map((id) => g.ent(id));
      tgt = this.pickTargetCity(units);
      if (!tgt) { this.endAttack(); return; }
      a.target = tgt.id; a.reissue = 0;
    }
    // reinforcements
    const fresh = this.army.filter((u) => !u.aiTask);
    if (fresh.length >= Math.max(4, minArmy / 3)) {
      for (const u of fresh) { u.aiTask = { kind: 'attack', aid: a.id }; a.ids.push(u.id); }
      g.cmdMove(me, fresh.map((u) => u.id), tgt.x, tgt.y, true);
    }
    a.reissue -= this.d.think;
    if (a.reissue <= 0) {
      a.reissue = 8;
      const idle = a.ids.filter((id) => { const u = g.ent(id); return u.order.type === 'idle' && !u.target; });
      if (idle.length) g.cmdMove(me, idle, tgt.x, tgt.y, true);
    }
  }

  endAttack() {
    if (!this.attack) return;
    for (const id of this.attack.ids) { const u = this.g.ent(id); if (u) u.aiTask = null; }
    this.attack = null;
    this.lastAttackEnd = this.g.time;
  }

  orbital() {
    const g = this.g, me = this.pid, p = this.p;
    if (!this.d.orbital || !g.has(me, 'orbital') || g.time < p.orbitalReady) return;
    let best = null, bv = 700;
    const q = [];
    const cands = g.units.filter((u) => !u.dead && g.hostile(me, u.owner) && u.def.weapon);
    for (let i = 0; i < Math.min(40, cands.length); i++) {
      const c = cands[Math.floor(this.rng() * cands.length)];
      g.hash.query(c.x, c.y, ORBITAL.radius * TILE, q);
      let v = 0, own = false;
      for (const e of q) {
        if (e.dead || e.owner < 0) continue;
        if (g.allied(me, e.owner)) { if (e.kind === 'unit') own = true; continue; }
        if (g.hostile(me, e.owner)) v += e.kind === 'unit' ? this.value(e) : 150;
      }
      if (!own && v > bv) { bv = v; best = c; }
    }
    if (best) g.cmdOrbital(me, best.x, best.y);
  }

  // ---------------------------------------------------------------- diplomacy
  evaluateProposal(from, kind, terms) {
    const g = this.g, dip = g.dip, me = this.pid;
    const op = dip.op(me, from);
    const myP = this.p.power + 1, theirP = g.players[from].power + 1;
    if (kind === 'peace' && terms) {
      const warDur = dip.duration(me, from);
      if (terms.puppet === 2) return true; // they submit to us
      if (terms.puppet === 1 && !((myP < theirP * 0.35 && this.p.cities <= 3) || myP < theirP * 0.2)) return false;
      if (terms.take && !((myP < theirP * 0.6 && warDur >= 45) || (myP < theirP * 0.85 && warDur > 180))) return false;
      if (terms.puppet === 1 || terms.take) return true;
      if (terms.give) return warDur >= 30 && (myP < theirP * 0.9 || op + 35 + (myP < theirP ? 15 : -10) - this.aggr * 15 > 0);
    }
    if (kind === 'peace') {
      if (dip.get(me, from) === 'neutral') return op > -20;
      if (myP < theirP * 0.6) return true;
      const warDur = dip.duration(me, from);
      if (warDur < 60) return false;
      return op + (warDur > 240 ? 20 : 0) - this.aggr * 15 + (myP < theirP ? 15 : -10) > 0;
    }
    if (kind === 'alliance') {
      let score = op - 35 - this.aggr * 8;
      if (dip.sharedEnemy(me, from)) score += 25;
      if (theirP > myP * 0.8) score += 10;
      if (dip.get(me, from) === 'peace') score += 10;
      return score > 0;
    }
    return false;
  }

  // Nation rules: taxes, the market, a lost capital and peace terms.
  nation() {
    const g = this.g, nat = g.nat, me = this.pid, p = this.p;
    if (!nat || !p.alive) return;
    const n = p.nat;
    const restless = g.buildings.some((c) => !c.dead && c.isCity && c.owner === me && (c.unrest || 0) > 65);
    for (const c of g.buildings) {
      if (c.dead || !c.isCity || c.owner !== me || (c.unrest || 0) < 75) continue;
      if (p.credits > nat.festivalCost(c) + this.d.reserve) nat.festival(me, c.id);
    }
    if ((n.stab < 38 || restless) && n.tax > 0) nat.setTax(me, n.tax - 1);
    else if (n.stab > 72 && n.tax < (this.d.aggression > 1.1 ? 4 : 3) && n.target > 60) nat.setTax(me, n.tax + 1);
    if (!nat.hasCapital(me)) {
      const best = g.buildings.filter((b) => !b.dead && b.isCity && b.owner === me).sort((a, b) => b.level - a.level)[0];
      if (best && nat.canMoveCapital(me, best.id).ok) nat.moveCapital(me, best.id);
    }
    if (p.xenite > 600 && p.credits < 200 && nat.market.price > 2.5) nat.trade(me, 'sell', 100);
    else if (p.xenite < 60 && p.credits > 900 && nat.market.price < 7) nat.trade(me, 'buy', 50);
  }

  // Pick the city we would most easily part with (or demand): low level, far from its capital.
  spareCity(owner) {
    const g = this.g, cap = g.buildings.find((b) => !b.dead && b.isCity && b.owner === owner && b.capital);
    const pool = g.buildings.filter((b) => !b.dead && b.isCity && b.owner === owner && g.dip.cityTradable(b.id, owner));
    pool.sort((a, b) => (a.level - b.level) || ((cap ? Math.hypot(b.x - cap.x, b.y - cap.y) - Math.hypot(a.x - cap.x, a.y - cap.y) : 0)));
    return pool[0] || null;
  }

  termsDiplomacy(o, myP, oP) {
    const g = this.g, dip = g.dip, me = this.pid;
    if (!g.nat || dip.proposalCooldown(me, o.id) > 0 || dip.duration(me, o.id) < 90) return false;
    if (myP < oP * 0.4) {
      const c = this.spareCity(me);
      if (c) { dip.propose(me, o.id, 'peace', { give: c.id }); return true; }
    }
    if (myP > oP * 2.5 && o.cities <= 3 && this.rng() < 0.2) { dip.propose(me, o.id, 'peace', { puppet: 1 }); return true; }
    if (myP > oP * 1.8 && this.rng() < 0.15) {
      const c = this.spareCity(o.id);
      if (c) { dip.propose(me, o.id, 'peace', { take: c.id }); return true; }
    }
    return false;
  }

  diplomacy() {
    const g = this.g, dip = g.dip, me = this.pid;
    if (!this.p.alive) return;
    this.nation();
    if (g.nat && g.nat.isPuppet(me)) return; // our overlord decides war and peace
    const myP = this.p.power + 1;
    const nWars = dip.atWarCount(me);
    const others = g.players.filter((o) => o.alive && o.id !== me);
    for (const o of others) {
      const rel = dip.get(me, o.id), op = dip.op(me, o.id), oP = o.power + 1;
      if (rel === 'war') {
        if (this.termsDiplomacy(o, myP, oP)) continue;
        const dur = dip.duration(me, o.id);
        if (dur > 90 && (myP < oP * 0.55 || (op > -15 && this.rng() < 0.12) || (nWars > 1 && this.rng() < 0.2))) dip.propose(me, o.id, 'peace');
      } else if (rel === 'alliance') {
        if (op < -10) dip.breakAlliance(me, o.id);
      } else {
        if (g.cfg.alliances !== false && op > 45 && (dip.sharedEnemy(me, o.id) || oP > myP) && this.rng() < 0.25) {
          dip.propose(me, o.id, 'alliance');
          continue;
        }
        if (!dip.canDeclareWar(me, o.id)) continue;
        const neighbor = g.borders[me * dip.n + o.id] || this.nearestCityDist(o.id) < 30;
        let want = 0;
        if (op < -30) want += 0.25;
        if (neighbor) want += 0.12;
        if (myP > oP * 1.4) want += 0.2;
        if (rel === 'peace') want *= op < -40 ? 0.5 : 0.08;
        if (nWars === 0 && g.time - this.lastWarTime > 150) want += 0.15;
        if (nWars >= 2) want *= 0.2;
        if (g.allied(me, o.id)) want = 0;
        want *= this.aggr;
        if (this.rng() < want * 0.5) { dip.declareWar(me, o.id); break; }
      }
    }
  }

  nearestCityDist(other) {
    let best = Infinity;
    for (const c of this.g.buildings) {
      if (!c.isCity || c.dead || c.owner !== other) continue;
      for (const m of this.cities) best = Math.min(best, Math.hypot(c.x - m.x, c.y - m.y) / TILE);
    }
    return best;
  }
}
