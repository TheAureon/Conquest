'use strict';
// Nation rules (the "Nation rules" switch in match setup): governments, stability & war exhaustion,
// tax, capital relocation, a world market for xenite, puppet states, Ascensions (formable nations),
// victories that lift stability, and per-city unrest: a restless city can break away, sometimes as a new nation.
// Game only creates a Nation when cfg.nationRules is on, and every hook checks for it, so the classic
// game plays exactly as before when the switch is off.

const GOVS = {
  balanced: { name: 'Balanced', icon: 'hexa', desc: 'The classic nation. No bonuses, no drawbacks.', fx: ['No special rules'] },
  federation: { name: 'Federation', icon: 'peace', desc: 'A trading democracy that thrives in peace.', income: 1.12, trade: 1.5, stab: 8, exhaust: 1.3,
    fx: ['+12% credit income', '+50% trade income from treaties', '+8 stability', 'War exhaustion builds 30% faster'] },
  collective: { name: 'Collective', icon: 'pop', desc: 'Everything for the war effort: fast, numerous armies.', train: 1.25, pop: 1.15, income: 0.95,
    fx: ['Units train 25% faster', '+15% population cap', '−5% credit income'] },
  junta: { name: 'Junta', icon: 'war', desc: 'Military rule. Hits harder, and does not tire of war.', dmg: 1.1, exhaust: 0.5, stab: -4, opinion: -10,
    fx: ['+10% weapon damage', 'War exhaustion builds 50% slower', '−4 stability', 'Other nations like you less'] },
  dominion: { name: 'Dominion', icon: 'city', desc: 'Strong cities and a proud capital.', cityHp: 1.3, upgrade: 1.4, capInc: 3, cities: 4,
    fx: ['Cities have +30% HP', 'Cities grow 40% faster', '+3 credits/s from the capital', 'Hold 4 more cities before overextension'] },
};
const GOV_KEYS = Object.keys(GOVS);

const TAXES = [
  { name: 'Very low', inc: 0.8, stab: 8 },
  { name: 'Low', inc: 0.9, stab: 4 },
  { name: 'Normal', inc: 1, stab: 0 },
  { name: 'High', inc: 1.15, stab: -8 },
  { name: 'Very high', inc: 1.3, stab: -16 },
];

const NATION = {
  baseStab: 62, startStab: 70, revoltBelow: 25, govCooldown: 180, capCooldown: 120,
  capCost: 300, capCostNone: 100, puppetTribute: 0.2, marketBase: 4, marketMin: 1.5, marketMax: 14, spread: 0.08,
  rebelSlots: 3, vicMax: 15, vicDecay: 0.03, unrestWarn: 70,
  cityLimit: 8, adminCities: 3, techCities: 4, adminRange: 10, festivalCut: 30, festivalCd: 120,
};

// Ascensions: reach a goal to re-form your nation for a permanent bonus. The nation keeps its name.
const ASCENSIONS = [
  { id: 'commonwealth', name: 'Commonwealth', goal: 'Rule 6 cities.', fx: '+10% credit income', bonus: { income: 1.1 },
    prog: (g, pid) => [g.players[pid].cities, 6] },
  { id: 'union', name: 'Grand Union', goal: 'Have 5 cities at level 3 or higher.', fx: '+15% xenite income, +5 stability', bonus: { xen: 1.15, stab: 5 },
    prog: (g, pid) => [g.buildings.filter((b) => !b.dead && b.isCity && b.owner === pid && b.level >= 3).length, 5] },
  { id: 'hegemony', name: 'Hegemony', goal: 'Hold 2 cities that were once rival capitals.', fx: '+10% weapon damage', bonus: { dmg: 1.1 },
    prog: (g, pid) => [g.buildings.filter((b) => !b.dead && b.isCity && b.owner === pid && b.origCap >= 0 && b.origCap !== pid).length, 2] },
  { id: 'imperium', name: 'Imperium', goal: 'Rule 35% of all cities and villages on the map.', fx: '+15% credit income, +10 stability', bonus: { income: 1.15, stab: 10 },
    prog: (g, pid) => [g.players[pid].cities, Math.max(8, Math.ceil(g.buildings.filter((b) => !b.dead && b.isCity).length * 0.35))] },
];

class Nation {
  constructor(g) {
    this.g = g;
    this.rng = Util.rng(g.seed + 4242);
    this.t = 0; this.slowT = 0;
    this.market = { price: NATION.marketBase, hist: [], histT: 0, traded: 0 };
    for (let i = 0; i < 40; i++) this.market.hist.push(NATION.marketBase);
    for (const p of g.players) {
      const pc = g.cfg.players[p.id] || {};
      let gov = GOVS[pc.gov] ? pc.gov : null;
      if (!gov) gov = p.isHuman ? 'balanced' : this.aiGov(p);
      p.nat = this.freshNat(gov);
      const c = g.ent(p.capitalId);
      if (c) c.origCap = p.id;
    }
    for (const p of g.players) if (GOVS[p.nat.gov].opinion) for (const o of g.players) g.dip.addOp(o.id, p.id, GOVS[p.nat.gov].opinion);
    // map regions (the World map names its continents) become regional Ascensions
    this.regions = [];
    const m = g.map;
    if (m.regionGrid && m.regionNames) {
      const by = m.regionNames.map((name) => ({ name, cities: [] }));
      for (const c of g.buildings) {
        if (!c.isCity) continue;
        const tx = Util.clamp(Math.floor(c.x / TILE), 0, g.W - 1), ty = Util.clamp(Math.floor(c.y / TILE), 0, g.H - 1);
        const r = m.regionGrid[ty * g.W + tx];
        if (r >= 0 && by[r]) { by[r].cities.push(c.id); c.region = r; }
      }
      this.regions = by.filter((r) => r.cities.length >= 3);
    }
    this.ascensions = ASCENSIONS.concat(this.regions.map((r) => ({
      id: 'region:' + r.name, name: `United ${r.name}`, goal: `Rule every city in ${r.name} (${r.cities.length}).`,
      fx: '+10% credit income, +5 stability', bonus: { income: 1.1, stab: 5 }, region: true,
      prog: (g2, pid) => [r.cities.filter((id) => { const c = g2.ent(id); return c && !c.dead && c.owner === pid; }).length, r.cities.length],
    })));
    for (const c of g.buildings) if (c.isCity && c.owner >= 0) { const r = c.hp / c.maxHp; c.maxHp = g.cityMaxHp(c); c.hp = c.maxHp * r; }
  }

  freshNat(gov) {
    return { gov, govT: -999, stab: NATION.startStab, target: NATION.startStab, exh: 0, vic: 0, tax: 2, capT: -999, overlord: -1, asc: [],
      factors: [], tribute: 0, told: {} };
  }

  aiGov(p) {
    const r = this.rng();
    const aggr = (AI_DIFF[p.difficulty] || AI_DIFF.normal).aggression;
    if (r < 0.15) return 'balanced';
    if (r < 0.15 + 0.2 * aggr) return 'junta';
    return ['federation', 'collective', 'dominion'][this.rng.int(0, 2)];
  }

  // ---------------------------------------------------------------- modifiers
  gov(pid) { return GOVS[this.g.players[pid].nat.gov]; }
  ascBonus(pid, k) {
    let v = k === 'stab' ? 0 : 1;
    for (const id of this.g.players[pid].nat.asc) {
      const a = this.ascensions.find((x) => x.id === id);
      if (a && a.bonus[k] != null) v = k === 'stab' ? v + a.bonus[k] : v * a.bonus[k];
    }
    return v;
  }
  dmgMult(pid) { return pid >= 0 ? (this.gov(pid).dmg || 1) * this.ascBonus(pid, 'dmg') : 1; }
  trainMult(pid) { return pid >= 0 ? this.gov(pid).train || 1 : 1; }
  upgradeMult(pid) { return pid >= 0 ? this.gov(pid).upgrade || 1 : 1; }
  cityHpMult(pid) { return pid >= 0 ? this.gov(pid).cityHp || 1 : 1; }
  stabIncome(pid) {
    const s = this.g.players[pid].nat.stab;
    return s >= 50 ? 1 + (s - 50) / 500 : 1 - (50 - s) / 100;
  }
  hasCapital(pid) { return this.g.buildings.some((b) => !b.dead && b.isCity && b.owner === pid && b.capital); }
  capitalOf(pid) { return this.g.buildings.find((b) => !b.dead && b.isCity && b.owner === pid && b.capital) || null; }
  puppetsOf(pid) { return this.g.players.filter((p) => p.alive && p.nat.overlord === pid).map((p) => p.id); }
  lordOf(pid) { return pid >= 0 ? this.g.players[pid].nat.overlord : -1; }
  isPuppet(pid) { return pid >= 0 && this.g.players[pid].nat.overlord >= 0; }

  // Called from Game.updateEconomy after the classic income is computed.
  adjustIncome(p, treaties) {
    if (!p.alive) return;
    const gv = this.gov(p.id), n = p.nat;
    let c = p._c + (gv.capInc && this.hasCapital(p.id) ? gv.capInc : 0);
    c *= (gv.income || 1) * this.ascBonus(p.id, 'income') * TAXES[n.tax].inc * this.stabIncome(p.id);
    c += treaties * 0.6 * (gv.trade || 1);
    p.incomeC = c * p.incomeMult;
    p.incomeX = p._x * this.ascBonus(p.id, 'xen') * Math.min(1, this.stabIncome(p.id)) * p.incomeMult;
    if (gv.pop) p.popCap = Math.round(p.popCap * gv.pop);
  }
  // Puppets send part of their credit income to their overlord.
  applyTribute() {
    for (const p of this.g.players) {
      p.nat.tribute = 0;
      const lord = p.nat.overlord;
      if (!p.alive || lord < 0 || !this.g.players[lord].alive) continue;
      const t = p.incomeC * NATION.puppetTribute;
      p.incomeC -= t; this.g.players[lord].incomeC += t; p.nat.tribute = t;
    }
  }

  // ---------------------------------------------------------------- per-second simulation
  update(dt) {
    this.t -= dt;
    this.marketTick(dt);
    if (this.t > 0) return;
    this.t = 1;
    const g = this.g;
    for (const p of g.players) if (p.alive) this.stabilityTick(p);
    this.unrestTick();
    for (const p of g.players) if (p.alive && p.nat.overlord >= 0) this.syncPuppet(p.id);
    this.slowT -= 1;
    if (this.slowT <= 0) {
      this.slowT = 5;
      for (const p of g.players) {
        if (!p.alive) continue;
        for (const a of this.ascensions) {
          if (!this.canAscend(p.id, a.id)) continue;
          if (!p.isHuman) { this.ascend(p.id, a.id); break; }
          if (!p.nat.told[a.id]) { p.nat.told[a.id] = 1; g.note(p.id, `You can ascend to ${a.name}! Open Nation (F4) to re-form your nation.`, 'good'); g.emit({ t: 'sound', s: 'complete' }); }
        }
        // AI puppets that outgrow their overlord break free
        const lord = p.nat.overlord;
        if (!p.isHuman && lord >= 0 && p.power > g.players[lord].power * 1.1 && this.rng() < 0.3) this.independence(p.id);
      }
    }
  }

  stabilityTick(p) {
    const g = this.g, n = p.nat, gv = GOVS[n.gov], pid = p.id;
    const wars = g.dip.atWarCount(pid);
    if (wars > 0) n.exh = Math.max(0, Math.min(30, n.exh + 0.03 * wars * (gv.exhaust || 1) - 0.012));
    else n.exh = Math.max(0, n.exh - 0.15);
    n.vic = Math.max(0, n.vic - NATION.vicDecay);
    const f = [];
    const add = (label, v) => { v = Math.round(v * 10) / 10; if (v) f.push([label, v]); };
    add('Base', NATION.baseStab);
    add(`${gv.name} government`, gv.stab || 0);
    add(`${TAXES[n.tax].name} taxes`, TAXES[n.tax].stab);
    add('Treaties', Math.min(12, g.dip.treatyCount(pid) * 3));
    add('War exhaustion', -n.exh);
    add('Victories', n.vic);
    if (!this.hasCapital(pid)) add('No capital', -15);
    const lim = this.cityLimit(pid);
    add(`Overextended empire (limit ${lim} cities)`, -Math.min(15, Math.max(0, p.cities - lim)));
    add('Hospitals', Math.min(6, 2 * g.buildings.filter((b) => !b.dead && b.built && b.owner === pid && b.type === 'hospital').length));
    add('Ascensions', this.ascBonus(pid, 'stab'));
    if (n.overlord >= 0) add('Foreign rule', -5);
    add('Puppet states', Math.min(6, this.puppetsOf(pid).length * 2));
    n.factors = f;
    n.target = Util.clamp(f.reduce((s, x) => s + x[1], 0), 0, 100);
    const d = n.target - n.stab;
    n.stab = Util.clamp(n.stab + Math.sign(d) * Math.min(Math.abs(d), 0.4), 0, 100);
  }

  // How many cities a nation holds before overextension: 8, +3 per Administration Center,
  // +4 with the Administration research, +4 under Dominion.
  adminCenters(pid) { return this.g.buildings.filter((b) => !b.dead && b.built && b.owner === pid && b.def.admin); }
  cityLimit(pid) {
    return NATION.cityLimit + this.adminCenters(pid).length * NATION.adminCities + (this.g.has(pid, 'administration') ? NATION.techCities : 0) + (this.gov(pid).cities || 0);
  }

  // Festival: spend credits to calm one city at once.
  festivalCost(c) { return 60 + 40 * c.level; }
  festivalCooldown(c) { return Math.max(0, NATION.festivalCd - (this.g.time - (c.festT ?? -999))); }
  festival(pid, cityId) {
    const g = this.g, c = g.ent(cityId), p = g.players[pid];
    if (!c || c.dead || !c.isCity || c.owner !== pid) return { ok: false, reason: 'Not your city' };
    if (c.capital) return { ok: false, reason: 'Your capital never revolts' };
    if (this.festivalCooldown(c) > 0) return { ok: false, reason: `Another festival in ${Math.ceil(this.festivalCooldown(c))}s` };
    if (p.credits < this.festivalCost(c)) return { ok: false, reason: 'Not enough credits' };
    p.credits -= this.festivalCost(c);
    c.festT = g.time;
    c.unrest = Math.max(0, (c.unrest || 0) - NATION.festivalCut);
    g.emit({ t: 'fx', fx: 'levelup', x: c.x, y: c.y, owner: pid });
    return { ok: true };
  }

  // Festivals in several cities, most restless first, as far as the money goes.
  festivalMany(pid, ids) {
    const list = ids.map((id) => this.g.ent(id)).filter((c) => c && !c.dead && c.isCity && c.owner === pid && !c.capital && (c.unrest || 0) >= 1 && this.festivalCooldown(c) <= 0);
    list.sort((a, b) => b.unrest - a.unrest);
    let n = 0;
    for (const c of list) if (this.festival(pid, c.id).ok) n++;
    return { n, of: list.length };
  }

  // Military success: kills, captures and eliminations lift stability (decays slowly).
  victory(pid, v) {
    if (pid < 0) return;
    const n = this.g.players[pid].nat;
    n.vic = Math.min(NATION.vicMax, n.vic + v);
  }

  // ---------------------------------------------------------------- per-city unrest
  // Every city has its own unrest bar (0-100). National stability, recent conquest, distance from the
  // capital and sieges push it up; garrisons, hospitals and a high stability bring it down. At 100 the
  // city breaks away: it becomes a free village, or sometimes a brand-new nation.
  unrestFactors(c) {
    const g = this.g, pid = c.owner, f = [];
    if (pid < 0 || c.capital) return f;
    const n = g.players[pid].nat;
    const add = (label, v) => { if (Math.abs(v) >= 0.01) f.push([label, Math.round(v * 100) / 100]); };
    add('National stability', (52 - n.stab) * 0.025);
    if (c.conqT != null) add('Recently conquered', 0.6 * Math.max(0, 1 - (g.time - c.conqT) / 300));
    if (c.origCap >= 0 && c.origCap !== pid) add('Former rival capital', 0.15);
    const cap = this.capitalOf(pid), admins = this.adminCenters(pid);
    if (!cap) add('No capital', 0.3);
    else {
      // distance to the nearest seat of government: the capital or an Administration Center
      const d = Math.min(...[cap].concat(admins).map((s) => Math.hypot(c.x - s.x, c.y - s.y) / TILE));
      const far = Util.clamp((d - 14) / 60, 0, 0.35) * (g.has(pid, 'administration') ? 0.5 : 1);
      add(admins.length ? 'Far from the capital or an Administration Center' : 'Far from the capital', far);
    }
    if (admins.some((s) => Math.hypot(c.x - s.x, c.y - s.y) < TILE * NATION.adminRange)) add('Administration Center', -0.2);
    if (c.hp < c.maxHp * 0.5 && g.time - c.lastHit < 10) add('Under siege', 0.3);
    let gar = 0, hosp = false;
    for (const u of g.units) if (!u.dead && u.owner === pid && u.def.weapon && !u.air && Math.hypot(u.x - c.x, u.y - c.y) < TILE * 5) gar++;
    for (const b of g.buildings) if (!b.dead && b.built && b.owner === pid && b.type === 'hospital' && Math.hypot(b.x - c.x, b.y - c.y) < TILE * 7) { hosp = true; break; }
    add('Garrison', -Math.min(0.6, gar * 0.1));
    if (hosp) add('Hospital', -0.15);
    return f;
  }
  unrestTick() {
    const g = this.g;
    for (const c of g.buildings) {
      if (c.dead || !c.isCity) continue;
      if (c.owner < 0 || c.capital) { c.unrest = 0; c.unrestRate = 0; continue; }
      const f = this.unrestFactors(c);
      const r = f.reduce((s, x) => s + x[1], 0);
      c.unrestRate = r;
      c.unrest = Util.clamp((c.unrest || 0) + r, 0, 100);
      if (c.unrest >= NATION.unrestWarn && !c.unrestTold) {
        c.unrestTold = true;
        if (c.owner === g.humanId) { g.note(c.owner, `${c.name} is restless (unrest ${Math.round(c.unrest)}). Station troops there or raise stability.`, 'warn', { x: c.x, y: c.y }); g.emit({ t: 'sound', s: 'alert' }); }
      } else if (c.unrest < NATION.unrestWarn - 15) c.unrestTold = false;
      if (c.unrest >= 100) this.revolt(c);
    }
  }

  shock(pid, v) {
    if (pid < 0) return;
    const n = this.g.players[pid].nat;
    n.stab = Util.clamp(n.stab + v, 0, 100);
  }

  // A city whose unrest is full breaks away: sometimes as a new nation, otherwise as a free village.
  revolt(c) {
    const g = this.g, pid = c.owner;
    if (pid < 0 || c.capital) return;
    c.unrest = 0; c.unrestTold = false; c.conqT = null;
    if (this.rng() < (c.level >= 2 ? 0.6 : 0.3) && this.breakaway(c)) return;
    const po = g.players[pid];
    for (const q of c.queue) po.popQueued -= UNITS[q.type].pop;
    c.owner = -1; c.level = 1; c.capital = false; c.queue = []; c.upgrade = null; c.rally = null; c.target = null;
    c.capture = { owner: -1, progress: 0 };
    c.maxHp = g.cityMaxHp(c); c.hp = c.maxHp;
    po.stats.citiesLost++;
    g.terrDirty = true; g.ecoT = 0;
    this.shock(pid, 4);
    g.emit({ t: 'fx', fx: 'capture', x: c.x, y: c.y, owner: -1 });
    g.emit({ t: 'captured', c, old: pid, owner: -1 });
    if (pid === g.humanId) { g.note(pid, `Unrest! ${c.name} revolted and broke away. Garrison restless cities or raise stability (F4).`, 'bad', { x: c.x, y: c.y }); g.emit({ t: 'sound', s: 'alert' }); }
    else if (g.humanId >= 0 && (!g.fogOn || c.seen)) g.note(-1, `${c.name} revolted against ${po.name}.`, 'info', { x: c.x, y: c.y }, true);
    g.checkElimination(pid);
  }

  // The city (and any restless cities of the same nation close by) declares itself a new nation,
  // at war with its old ruler. Uses one of the spare rebel slots made at game start.
  breakaway(c) {
    const g = this.g, old = c.owner;
    const slot = g.players.find((p) => p.dormant || (p.rebel && !p.alive && !g.units.some((u) => u.owner === p.id)));
    if (!slot) return false;
    const used = new Set(g.players.filter((p) => !p.dormant).map((p) => p.name));
    const free = FACTION_NAMES.filter((nm) => !used.has(nm));
    const name = free.length ? free[this.rng.int(0, free.length - 1)] : `Free ${c.name}`;
    const po = g.players[old];
    Object.assign(slot, {
      name, alive: true, dormant: false, rebel: true, rebelOf: old, credits: 500, xenite: 100, popUnits: 0, popQueued: 0,
      techs: new Set([...po.techs].filter(() => this.rng() < 0.5)), researching: new Set(), capitalId: c.id, cities: 0,
      eliminatedAt: 0, holdTime: 0, orbitalReady: 0, incomeMult: AI_DIFF.normal.income,
    });
    for (const k of Object.keys(slot.stats)) slot.stats[k] = k === 'trained' ? {} : k === 'maxLevel' ? 1 : 0;
    slot.nat = this.freshNat(this.aiGov(slot));
    const join = [c].concat(g.buildings.filter((b) => b !== c && !b.dead && b.isCity && b.owner === old && !b.capital
      && (b.unrest || 0) >= 60 && Math.hypot(b.x - c.x, b.y - c.y) < TILE * 14));
    for (const x of join) {
      for (const q of x.queue) po.popQueued -= UNITS[q.type].pop;
      x.owner = slot.id; x.queue = []; x.upgrade = null; x.rally = null; x.target = null; x.capture = { owner: -1, progress: 0 };
      x.capital = x === c; x.unrest = 0; x.unrestTold = false; x.conqT = null;
      x.maxHp = g.cityMaxHp(x); x.hp = Util.clamp(x.hp, x.maxHp * 0.6, x.maxHp);
      po.stats.citiesLost++;
      g.emit({ t: 'fx', fx: 'capture', x: x.x, y: x.y, owner: slot.id });
      g.emit({ t: 'captured', c: x, old, owner: slot.id });
    }
    // relations: at war with the old ruler, neutral with everyone else
    for (const o of g.players) {
      if (o.id === slot.id || o.dormant) continue;
      g.dip.set(slot.id, o.id, o.id === old ? 'war' : 'neutral');
      g.dip.opinion[slot.id * g.dip.n + o.id] = o.id === old ? -60 : 0;
      g.dip.opinion[o.id * g.dip.n + slot.id] = o.id === old ? -40 : 0;
    }
    for (const [t, ox, oy] of [['rifleman', -1.5, 1.6], ['rifleman', 1.5, 1.6], ['gunner', 0, -1.9], ['rifleman', -1.5, -1.6], ['engineer', 1.5, -1.6]]) {
      const tx = g.tileOf(c.x + ox * TILE), ty = g.tileOf(c.y + oy * TILE);
      const sp = g.path.nearestPassable(tx, ty, 'ground', 4);
      if (sp) g.spawnUnit(t, slot.id, (sp[0] + 0.5) * TILE, (sp[1] + 0.5) * TILE);
    }
    g.ais[slot.id] = new AIPlayer(g, slot.id, 'normal');
    this.shock(old, -6);
    g.terrDirty = true; g.ecoT = 0;
    const extra = join.length > 1 ? ` with ${join.length - 1} more cit${join.length > 2 ? 'ies' : 'y'}` : '';
    if (old === g.humanId) { g.note(old, `${c.name} broke away${extra} and declared itself a new nation: ${name}! They are at war with us.`, 'bad', { x: c.x, y: c.y }); g.emit({ t: 'sound', s: 'war' }); }
    else if (g.humanId >= 0) g.note(-1, `${c.name} broke away from ${po.name}${extra} as the new nation ${name}.`, 'warn', { x: c.x, y: c.y }, true);
    g.checkElimination(old);
    return true;
  }

  // ---------------------------------------------------------------- event hooks
  onUnitLost(pid, def) {
    if (pid < 0) return;
    const n = this.g.players[pid].nat;
    n.exh = Math.min(30, n.exh + (def.cost.c + (def.cost.x || 0) * 1.5) / 1200 * (GOVS[n.gov].exhaust || 1));
  }
  onCityTransfer(old, owner, wasCapital, c) {
    if (old >= 0) {
      this.shock(old, wasCapital ? -20 : -5);
      if (wasCapital && old === this.g.humanId) this.g.note(old, 'Our capital has fallen! Name a new capital in Nation (F4) to restore order.', 'bad');
    }
    if (owner >= 0) this.victory(owner, old >= 0 ? (wasCapital ? 8 : 3) : 0.5);
    if (c) { c.conqT = old >= 0 ? this.g.time : null; c.unrest = old >= 0 ? 25 : 0; c.unrestTold = false; }
  }
  onWar(a, b, prev) {
    this.shock(a, prev === 'peace' || prev === 'alliance' ? -10 : -4);
    this.shock(b, 3);
  }
  onPeace(a, b) {
    for (const p of [a, b]) { const n = this.g.players[p].nat; n.exh = Math.max(0, n.exh - 5); }
  }
  onEliminate(pid) {
    for (const p of this.g.players) if (p.alive && p.id !== pid && this.g.dip.hostile(p.id, pid)) this.victory(p.id, 6);
    for (const p of this.g.players) if (p.nat.overlord === pid) this.freePuppet(p.id, 'peace');
    this.g.players[pid].nat.overlord = -1;
  }

  // ---------------------------------------------------------------- government, tax, capital
  govCooldown(pid) { return Math.max(0, NATION.govCooldown - (this.g.time - this.g.players[pid].nat.govT)); }
  setGov(pid, key) {
    const g = this.g, p = g.players[pid];
    if (!GOVS[key] || p.nat.gov === key || this.govCooldown(pid) > 0) return false;
    const was = GOVS[p.nat.gov];
    if (was.opinion) for (const o of g.players) g.dip.addOp(o.id, pid, -was.opinion);
    p.nat.gov = key; p.nat.govT = g.time;
    if (GOVS[key].opinion) for (const o of g.players) g.dip.addOp(o.id, pid, GOVS[key].opinion);
    this.shock(pid, -15);
    for (const c of g.buildings) if (!c.dead && c.isCity && c.owner === pid) { const r = c.hp / c.maxHp; c.maxHp = g.cityMaxHp(c); c.hp = c.maxHp * r; }
    g.ecoT = 0;
    g.note(pid, `New government: ${GOVS[key].name}. The transition shakes stability.`, 'good');
    if (pid !== g.humanId) g.note(-1, `${p.name} is now a ${GOVS[key].name}.`, 'info', null, true);
    return true;
  }
  setTax(pid, k) {
    const p = this.g.players[pid];
    p.nat.tax = Util.clamp(k | 0, 0, TAXES.length - 1);
    this.g.ecoT = 0;
  }
  capitalCooldown(pid) { return Math.max(0, NATION.capCooldown - (this.g.time - this.g.players[pid].nat.capT)); }
  capitalCost(pid) { return this.hasCapital(pid) ? NATION.capCost : NATION.capCostNone; }
  canMoveCapital(pid, cityId) {
    const g = this.g, c = g.ent(cityId);
    if (g.mode === 'domination') return { ok: false, reason: 'Cores cannot move in Domination' };
    if (!c || c.dead || !c.isCity || c.owner !== pid) return { ok: false, reason: 'Not your city' };
    if (c.capital) return { ok: false, reason: 'Already your capital' };
    if (this.capitalCooldown(pid) > 0) return { ok: false, reason: `Wait ${Math.ceil(this.capitalCooldown(pid))}s` };
    if (g.players[pid].credits < this.capitalCost(pid)) return { ok: false, reason: 'Not enough credits' };
    return { ok: true };
  }
  moveCapital(pid, cityId) {
    const r = this.canMoveCapital(pid, cityId);
    if (!r.ok) return r;
    const g = this.g, p = g.players[pid], c = g.ent(cityId);
    const had = this.capitalOf(pid);
    p.credits -= this.capitalCost(pid);
    if (had) { had.capital = false; this.shock(pid, -5); }
    c.capital = true; p.capitalId = c.id; p.nat.capT = g.time;
    for (const x of [had, c]) if (x) { const k = x.hp / x.maxHp; x.maxHp = g.cityMaxHp(x); x.hp = x.maxHp * k; }
    g.ecoT = 0; g.terrDirty = true;
    g.note(pid, `${c.name} is our new capital.`, 'good', { x: c.x, y: c.y });
    g.emit({ t: 'fx', fx: 'levelup', x: c.x, y: c.y, owner: pid });
    return { ok: true };
  }

  // ---------------------------------------------------------------- world market (xenite <-> credits)
  marketTick(dt) {
    const m = this.market;
    m.price += (NATION.marketBase - m.price) * 0.012 * dt;
    m.price *= 1 + (this.rng() - 0.5) * 0.006 * dt;
    m.price = Util.clamp(m.price, NATION.marketMin, NATION.marketMax);
    m.histT -= dt;
    if (m.histT <= 0) { m.histT = 5; m.hist.push(m.price); if (m.hist.length > 60) m.hist.shift(); }
  }
  quote(kind, amt) {
    const p = this.market.price;
    return kind === 'buy' ? Math.ceil(p * (1 + NATION.spread) * amt) : Math.floor(p * (1 - NATION.spread) * amt);
  }
  trade(pid, kind, amt) {
    const g = this.g, p = g.players[pid], m = this.market;
    if (kind === 'buy') {
      const cost = this.quote('buy', amt);
      if (p.credits < cost) return { ok: false, reason: 'Not enough credits' };
      p.credits -= cost; p.xenite += amt;
      m.price = Math.min(NATION.marketMax, m.price * (1 + 0.0004 * amt));
    } else {
      if (p.xenite < amt) return { ok: false, reason: 'Not enough xenite' };
      p.xenite -= amt; p.credits += this.quote('sell', amt);
      m.price = Math.max(NATION.marketMin, m.price * (1 - 0.0004 * amt));
    }
    m.traded += amt;
    return { ok: true };
  }

  // ---------------------------------------------------------------- ascensions
  ascProgress(pid, a) { const [v, n] = a.prog(this.g, pid); return [Math.min(v, n), n]; }
  canAscend(pid, id) {
    const p = this.g.players[pid], a = this.ascensions.find((x) => x.id === id);
    if (!a || !p.alive || p.nat.asc.includes(id) || p.nat.overlord >= 0) return false;
    const [v, n] = this.ascProgress(pid, a);
    return v >= n;
  }
  ascend(pid, id) {
    if (!this.canAscend(pid, id)) return false;
    const g = this.g, p = g.players[pid], a = this.ascensions.find((x) => x.id === id);
    p.nat.asc.push(id);
    p.stats.ascensions = (p.stats.ascensions || 0) + 1;
    this.shock(pid, 10);
    g.ecoT = 0;
    const cap = this.capitalOf(pid);
    if (cap) g.emit({ t: 'fx', fx: 'levelup', x: cap.x, y: cap.y, owner: pid });
    g.note(-1, `${p.name} has ascended to ${a.name}!`, pid === g.humanId ? 'good' : 'info', null, true);
    g.emit({ t: 'sound', s: 'research' });
    return true;
  }

  // ---------------------------------------------------------------- puppets
  setPuppet(sub, lord) {
    const g = this.g, ps = g.players[sub];
    ps.nat.overlord = lord;
    for (const p of g.players) if (p.nat.overlord === sub) this.freePuppet(p.id, 'peace'); // no puppets of puppets
    g.dip.set(sub, lord, 'alliance');
    this.victory(lord, 5);
    g.players[lord].stats.puppets = (g.players[lord].stats.puppets || 0) + 1;
    this.syncPuppet(sub);
    g.note(-1, `${ps.name} is now a puppet state of ${g.players[lord].name}.`, sub === g.humanId ? 'bad' : lord === g.humanId ? 'good' : 'info', null, true);
    g.emit({ t: 'sound', s: 'peace' });
  }
  freePuppet(sub, rel) {
    const g = this.g, ps = g.players[sub], lord = ps.nat.overlord;
    if (lord < 0) return;
    ps.nat.overlord = -1;
    if (g.players[lord].alive) g.dip.set(sub, lord, rel);
  }
  release(lord, sub) {
    const g = this.g;
    if (g.players[sub].nat.overlord !== lord) return false;
    this.freePuppet(sub, 'peace');
    g.dip.addOp(sub, lord, 25);
    g.note(-1, `${g.players[lord].name} released ${g.players[sub].name} from puppet rule.`, 'info', null, true);
    return true;
  }
  independence(sub) {
    const g = this.g, lord = g.players[sub].nat.overlord;
    if (lord < 0 || g.dip.peaceLocked()) return false;
    this.freePuppet(sub, 'war');
    g.dip.addOp(lord, sub, -40);
    this.shock(sub, -5);
    g.note(-1, `${g.players[sub].name} declared independence from ${g.players[lord].name}!`, sub === g.humanId || lord === g.humanId ? 'warn' : 'info', null, true);
    g.emit({ t: 'sound', s: 'war' });
    return true;
  }
  // A puppet follows its overlord: at war with its enemies, at peace with everyone else.
  syncPuppet(sub) {
    const g = this.g, dip = g.dip, lord = g.players[sub].nat.overlord;
    if (lord < 0) return;
    if (!g.players[lord].alive) { this.freePuppet(sub, 'peace'); return; }
    if (dip.get(sub, lord) !== 'alliance') dip.set(sub, lord, 'alliance');
    for (const o of g.players) {
      if (!o.alive || o.id === sub || o.id === lord) continue;
      const lr = dip.get(lord, o.id), sr = dip.get(sub, o.id);
      if (o.nat.overlord === lord) { if (sr !== 'alliance') dip.set(sub, o.id, 'alliance'); continue; }
      if (lr === 'war' && sr !== 'war') dip.set(sub, o.id, 'war');
      else if (lr !== 'war' && sr === 'war') dip.set(sub, o.id, 'peace');
      else if (lr !== 'alliance' && sr === 'alliance') dip.set(sub, o.id, 'peace');
    }
  }
}
