// Runs AI-vs-AI games and checks engine invariants every few seconds.
// Usage: node tools/invariants.js [minutes] [players] [map] [mode] [seed]
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console, Math, performance, Date };
vm.createContext(ctx);
for (const f of ['util', 'data', 'map', 'path', 'diplomacy', 'nation', 'game', 'ai']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
const [mins, N, mapArg, mode, seed] = [+(process.argv[2] || 10), +(process.argv[3] || 6), process.argv[4] || 'random', process.argv[5] || 'conquest', +(process.argv[6] || 7)];
const players = []; const diffs = ['normal', 'hard', 'brutal', 'easy'];
for (let i = 0; i < N; i++) players.push({ name: 'AI' + i, color: '#ffffff', type: 'ai', difficulty: diffs[i % 4] });
const map = mapArg === 'random' ? { kind: 'random', size: 'medium', style: 'continents', villages: 'normal' } : mapArg.startsWith('r:') ? { kind: 'random', size: 'medium', style: mapArg.slice(2), villages: 'normal' } : { kind: 'preset', id: mapArg };
ctx.cfg = { mode, map, players, startRes: 'normal', dipStart: 'neutral', alliances: true, territoryGoal: 50, peaceTime: 90, seed, nationRules: !!process.env.NATION };
vm.runInContext(`
const g = new Game(cfg); const issues = new Map();
const flag = (k, msg) => { if (!issues.has(k)) issues.set(k, { n: 0, first: Util.fmtTime(g.time) + ' ' + msg }); issues.get(k).n++; };
let stuckTrack = new Map();
for (let i = 0; i < ${mins} * 60 * 30; i++) {
  g.update(STEP); g.events.length = 0;
  if (i % 90 !== 0) continue;
  const pop = new Array(g.players.length).fill(0);
  for (const u of g.units) {
    if (u.dead) { flag('deadInList', 'dead unit still in units list ' + u.type); continue; }
    if (!isFinite(u.x) || !isFinite(u.y)) flag('nan', 'NaN position ' + u.type);
    if (u.x < 0 || u.y < 0 || u.x > g.W * TILE || u.y > g.H * TILE) flag('oob', 'unit out of map ' + u.type);
    if (!isFinite(u.hp)) flag('nanhp', 'NaN hp ' + u.type);
    if (!g.entities.has(u.id)) flag('ent', 'unit missing from entities ' + u.type);
    if (!u.air) {
      const ti = g.tileOf(u.y) * g.W + g.tileOf(u.x);
      if (!g.path.passable(g.tileOf(u.x), g.tileOf(u.y), u.def.move, u.owner)) {
        const k = u.id; const c = (stuckTrack.get(k) || 0) + 1; stuckTrack.set(k, c);
        if (c > 3) flag('inside_' + u.def.move, u.type + ' standing on impassable tile (terrain ' + TERRAIN[g.map.tiles[ti]].key + ', blocked ' + g.blocked[ti] + ')');
      } else stuckTrack.delete(k = u.id);
    }
    pop[u.owner] += u.def.pop;
    if (u.cargo) for (const c of u.cargo) pop[u.owner] += c.def.pop;
    if (u.order && u.order.target && u.order.target.dead && u.order.type !== 'idle' && u.order.type !== 'attack' && u.order.type !== 'board') flag('deadOrderTarget', 'order targets dead entity ' + u.order.type);
  }
  for (const p of g.players) {
    if (p.popUnits !== pop[p.id]) flag('pop' , 'popUnits mismatch p' + p.id + ' ' + p.popUnits + ' vs ' + pop[p.id]);
    const q = g.buildings.filter(b => b.owner === p.id && !b.dead).reduce((s, b) => s + b.queue.reduce((a, x) => a + UNITS[x.type].pop, 0), 0);
    if (p.popQueued !== q) flag('popq', 'popQueued mismatch p' + p.id + ' ' + p.popQueued + ' vs ' + q);
    if (p.credits < -1 || p.xenite < -1) flag('neg', 'negative resources p' + p.id);
    if (!isFinite(p.credits)) flag('nancred', 'NaN credits');
    if (!p.alive && g.units.some(u => u.owner === p.id)) flag('ghostunits', 'eliminated player still has units');
  }
  const seenCell = new Map();
  for (const b of g.buildings) {
    if (b.dead) { flag('deadB', 'dead building in list'); continue; }
    if (!b.tiles || !b.tiles.length) flag('notiles', 'building without tiles ' + b.type);
    if (!b.def.mine) {
      if (seenCell.has(b.cell)) flag('dupcell', 'two buildings on one hex ' + b.type + '/' + seenCell.get(b.cell));
      seenCell.set(b.cell, b.type);
      if (g.hexBld[b.cell] !== b.id) flag('hexbld', 'hexBld out of sync ' + b.type);
      for (const t of b.tiles) if (g.collides(b) && !g.blocked[t]) flag('unblocked', 'building tile not blocked ' + b.type);
    }
    if (b.hp > b.maxHp + 0.01) flag('hpover', 'hp above max ' + b.type);
    if (!isFinite(b.hp)) flag('bnan', 'NaN hp building ' + b.type);
    if (b.isCity && b.owner >= 0 && !g.players[b.owner].alive) flag('deadcity', 'city owned by eliminated player');
    if (!b.built && !g.units.some(u => u.owner === b.owner && u.def.builder) && b.owner >= 0 && g.players[b.owner].alive) flag('orphansite', 'construction site with no builder alive ' + b.type);
  }
  if (g.over) break;
}
console.log('${mapArg} ${mode} ${N}p ${mins}m ended at', Util.fmtTime(g.time), g.over ? 'OVER ' + g.winReason : '');
if (!issues.size) console.log('  no invariant violations');
for (const [k, v] of issues) console.log('  ISSUE', k, 'x' + v.n, '-', v.first);
`, ctx);
