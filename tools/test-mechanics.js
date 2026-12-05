const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console, Math, performance, Date };
vm.createContext(ctx);
for (const f of ['util', 'data', 'map', 'path', 'diplomacy', 'nation', 'game', 'ai']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
vm.runInContext(`
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const mk = (mode, map) => new Game({ mode, map: map || { kind: 'random', size: 'small', style: 'continents', villages: 'few' }, seed: 99,
  players: [{ name: 'A', color: '#3d8bff', type: 'human' }, { name: 'B', color: '#ff4d4d', type: 'human' }], startRes: 'high', dipStart: 'war', alliances: true, peaceTime: 0 });
const run = (g, s) => { for (let i = 0; i < s * 30; i++) g.update(STEP); g.events.length = 0; };
// make the game think both are AI-less humans: disable AIs
let g = mk('conquest');
g.ais = [null, null];
const cap = g.ent(g.players[0].capitalId);
// find a clear horizontal strip near capital inside territory for a wall line
function findStrip(len) {
  for (let r = 2; r < 6; r++) for (const [c0, r0] of HEX.ring(cap.col, cap.row, r)) {
    const cells = []; for (let k = 0; k < len; k++) cells.push([c0 + k, r0]);
    if (cells.every(([c, rw]) => g.canPlace(0, 'wall', c, rw))) return cells;
  }
}
const strip = findStrip(5);
ok(!!strip, 'found wall strip');
const engs = g.units.filter(u => u.owner === 0 && u.type === 'engineer').map(u => u.id);
const r = g.cmdBuildLine(0, engs, 'wall', strip);
ok(r.ok && r.n === 5, 'placed 5 wall foundations');
run(g, 40);
const walls = g.buildings.filter(b => b.type === 'wall' && b.owner === 0);
ok(walls.length === 5 && walls.every(w => w.built), 'all walls built by engineers (' + walls.filter(w => w.built).length + '/5)');
// gate replaces middle: demolish middle wall, build gate
const mid = walls[2]; g.cmdDemolish(0, mid.id); run(g, 0.1);
const rg = g.cmdBuild(0, engs, 'gate', mid.col, mid.row); run(g, 20);
ok(rg.ok && rg.b.built, 'gate built');
const gt = rg.b.tiles[0], gx = gt % g.W, gy = (gt / g.W) | 0;
ok(g.path.passable(gx, gy, 'ground', 0) && !g.path.passable(gx, gy, 'ground', 1), 'gate open for owner, closed for enemy');
const wt = walls[0].tiles[0];
ok(!g.path.passable(wt % g.W, (wt / g.W) | 0, 'ground', 0), 'wall blocks owner too');
// enemy breach: box an enemy tank in with a ring of wall hexes, order it out
const bc = cap.col - 7, br = cap.row - 7;
for (let rad = 0; rad <= 2; rad++) for (const [c, rw] of HEX.ring(bc, br, rad)) { const n = g.cellIndex(c, rw); if (n >= 0) for (const i of g.cellTiles[n]) g.map.tiles[i] = T.GRASS; }
const ring = HEX.ring(bc, br, 1).filter(([c, rw]) => !g.hexBld[g.cellIndex(c, rw)]).map(([c, rw]) => g.placeBuilding('wall', 0, c, rw, true));
const [bxc, byc] = HEX.center(bc, br); const bx = bxc - 0.5, by = byc - 0.5;
const tank = g.spawnUnit('tank', 1, (bx + 0.5) * 32, (by + 0.5) * 32);
g.cmdMove(1, [tank.id], (bx + 8.5) * 32, (by + 0.5) * 32);
let breached = false;
for (let i = 0; i < 30 * 60; i++) { g.update(STEP); if (tank.breaching) breached = true; }
ok(breached && ring.some(w => w.dead) && Math.hypot(tank.x - (bx + 0.5) * 32, tank.y - (by + 0.5) * 32) > 64, 'walled-in enemy tank shot its way out (walls destroyed: ' + ring.filter(w => w.dead).length + ', moved ' + Math.round(Math.hypot(tank.x - (bx + 0.5) * 32, tank.y - (by + 0.5) * 32)) + 'px, order ' + tank.order.type + ', breaching ' + tank.breaching + ', path ' + (tank.path ? tank.path.length : 'none') + ', dead ' + !!tank.dead + ', target ' + (tank.target ? tank.target.type : '-') + ')');
if (!tank.dead) g.kill(tank, -1, null); run(g, 0.1);
// builders: sites never build themselves; idle Engineers pick them up; no Engineers = can't place
{
  let site = null; for (let r = 2; r < 7 && !site; r++) for (const [c, rw] of HEX.ring(cap.col, cap.row, r)) if (g.canPlace(0, 'depot', c, rw)) { site = [c, rw]; break; }
  const engList = g.units.filter((u) => u.owner === 0 && u.type === 'engineer');
  for (const e of engList) { e.order = { type: 'hold' }; e.path = null; }
  const rs = g.cmdBuild(0, [], 'depot', site[0], site[1]);
  run(g, 8);
  ok(rs.ok && rs.b.progress === 0, 'construction site does not build itself (progress ' + rs.b.progress.toFixed(2) + ')');
  for (const e of engList) g.setIdle(e);
  run(g, 30);
  ok(rs.b.built, 'idle Engineers walked over and built it');
  const saved = engList.map((e) => e);
  for (const e of saved) { e.dead = true; } g.deadFlag = true; run(g, 0.1);
  let s2 = null; for (let r = 2; r < 7 && !s2; r++) for (const [c, rw] of HEX.ring(cap.col, cap.row, r)) if (g.canPlace(0, 'farm', c, rw)) { s2 = [c, rw]; break; }
  const rn = g.cmdBuild(0, [], 'farm', s2[0], s2[1]);
  ok(!rn.ok && /Engineer/.test(rn.reason), 'cannot place without Engineers: ' + rn.reason);
  for (const e of saved) { e.dead = false; g.units.push(e); g.entities.set(e.id, e); }
}
// burning
let bspot = null; for (let r = 2; r < 7 && !bspot; r++) for (const [c, rw] of HEX.ring(cap.col, cap.row, r)) if (g.canPlace(0, 'barracks', c, rw)) { bspot = [c, rw]; break; }
const bar = g.placeBuilding('barracks', 0, bspot[0], bspot[1], true); bar.hp = bar.maxHp * 0.45; run(g, 2);
ok(bar.burning && bar.hp < bar.maxHp * 0.45, 'damaged building burns');
// transport: APC + 3 riflemen
const apc = g.spawnUnit('transporter', 0, cap.x + 100, cap.y + 100);
const inf = [0, 1, 2].map(i => g.spawnUnit('rifleman', 0, cap.x + 60 + i * 10, cap.y + 120));
const nb = g.cmdBoard(0, inf.map(u => u.id), apc.id); run(g, 6);
ok(nb === 3 && apc.cargo.length === 3 && !g.units.includes(inf[0]), 'infantry boarded transporter (' + apc.cargo.length + ')');
const popBefore = g.popUsed(0);
const nu = g.cmdUnload(0, [apc.id]); run(g, 0.2);
ok(nu === 3 && inf.every(u => u.dead || g.units.includes(u)), 'unloaded 3 (nu=' + nu + ', pop ' + popBefore + '->' + g.popUsed(0) + ', dead aboard=' + inf.filter(u => u.dead).length + ')');
// mine
let mspot = null; for (let r = 3; r < 8 && !mspot; r++) for (const [c, rw] of HEX.ring(cap.col, cap.row, r)) if (g.canPlace(0, 'mine', c, rw)) { mspot = [c, rw]; break; }
const mine = g.placeBuilding('mine', 0, mspot[0], mspot[1], true);
const victim = g.spawnUnit('lighttank', 1, mine.x, mine.y);
run(g, 1);
ok(mine.dead && victim.hp < victim.maxHp, 'mine exploded under enemy vehicle (hp ' + Math.round(victim.hp) + '/' + victim.maxHp + ')');
// medic
const med = g.spawnUnit('medic', 0, cap.x - 120, cap.y - 120); const hurt = g.spawnUnit('rifleman', 0, cap.x - 110, cap.y - 120); hurt.hp = 20;
run(g, 4);
ok(hurt.hp > 40, 'medic healed rifleman (' + Math.round(hurt.hp) + ')');
// domination: core destruction eliminates player
let d = mk('domination');
d.ais = [null, null];
const core = d.ent(d.players[1].capitalId);
ok(core.maxHp > 3000, 'core has boosted HP (' + core.maxHp + ')');
ok(!d.cityCapturableBy(core, 0), 'core cannot be captured');
d.applyDamage(core, 1e6, 'orbital', 0, null);
run(d, 1.5);
ok(!d.players[1].alive && d.over, 'destroying the Core eliminates the nation and ends the game');
// naval: harbor placement & boat path
let n = mk('conquest', { kind: 'preset', id: 'archipelago' }); n.ais = [null, null];
const cap0 = n.ent(n.players[0].capitalId);
const vill = n.buildings.filter(b => b.isCity && b.owner < 0).sort((a, b) => Math.hypot(a.x - cap0.x, a.y - cap0.y) - Math.hypot(b.x - cap0.x, b.y - cap0.y))[0];
n.transferCity(vill, 0); n.computeTerritory();
const ncap = vill;
let hs = null;
for (let r = 1; r < 5 && !hs; r++) for (const [c, rw] of HEX.ring(ncap.col, ncap.row, r)) if (n.canPlace(0, 'harbor', c, rw)) { hs = [c, rw]; break; }
ok(!!hs, 'found coastal harbor spot on Archipelago');
const hb = n.placeBuilding('harbor', 0, hs[0], hs[1], true);
n.players[0].techs.add('naval');
ok(n.cmdTrain(0, hb.id, 'destroyer').ok && n.cmdTrain(0, hb.id, 'builderboat').ok, 'harbor trains ships');
run(n, 45);
const ships = n.units.filter(u => u.naval && u.owner === 0);
ok(ships.length === 2, 'ships spawned on water (' + ships.length + ')');
const sd = n.map.deposits.filter(d => d.kind === 'sea')[0];
const boat = ships.find(u => u.type === 'builderboat');
const rr = n.cmdBuild(0, [boat.id], 'oilrig', sd.col, sd.row);
ok(rr.ok, 'oil rig placed: ' + (rr.reason || 'ok'));
run(n, 60);
ok(rr.b && rr.b.built, 'builder boat built the oil rig (progress ' + (rr.b ? rr.b.progress.toFixed(2) : '-') + ')');

// ---------------------------------------------------------------- Nation rules
ok(g.nat === null, 'classic game has no nation rules');
const mkN = (gov, n = 3) => { const ng = new Game({ mode: 'conquest', map: { kind: 'random', size: 'medium', style: 'continents', villages: 'many' }, seed: 7, nationRules: true,
  players: Array.from({ length: n }, (_, i) => ({ name: 'N' + i, color: PLAYER_COLORS[i], type: 'human', gov: i === 0 ? gov : 'balanced' })), startRes: 'high', dipStart: 'war', alliances: true, peaceTime: 0 });
  ng.ais = ng.ais.map(() => null); return ng; };
let N = mkN('federation');
ok(!!N.nat && N.players[0].nat.gov === 'federation', 'nation rules on, starting government applied');
N.updateEconomy();
const fedInc = N.players[0].incomeC, balInc = N.players[1].incomeC;
ok(fedInc > balInc * 1.05, 'Federation earns more credits (' + fedInc.toFixed(2) + ' vs ' + balInc.toFixed(2) + ')');
N.nat.setTax(1, 4); N.updateEconomy();
ok(N.players[1].incomeC > balInc * 1.2, 'very high taxes raise income');
run(N, 5);
ok(N.players[1].nat.target < N.players[0].nat.target, 'high taxes lower target stability');
// villages for city tests
const villages = N.buildings.filter((b) => b.isCity && b.owner < 0);
for (let k = 0; k < 3; k++) N.transferCity(villages[k], 0);
for (let k = 3; k < 5; k++) N.transferCity(villages[k], 1);
ok(N.players[0].nat.vic > 0, 'capturing counts as a victory (raises stability)');
// capital move
const oldCap = N.ent(N.players[0].capitalId), newCapId = villages[0].id, cr0 = N.players[0].credits;
const mv = N.nat.moveCapital(0, newCapId);
ok(mv.ok && N.ent(newCapId).capital && !oldCap.capital && N.players[0].credits === cr0 - NATION.capCost, 'capital moved for ' + NATION.capCost + ' credits');
ok(!N.nat.canMoveCapital(0, oldCap.id).ok, 'capital move has a cooldown');
// market
const pr0 = N.nat.market.price, x0 = N.players[0].xenite;
ok(N.nat.trade(0, 'buy', 200).ok && N.players[0].xenite === x0 + 200 && N.nat.market.price > pr0, 'buying xenite raises the price');
const pr1 = N.nat.market.price;
ok(N.nat.trade(0, 'sell', 200).ok && N.nat.market.price < pr1, 'selling xenite lowers the price');
// government change
ok(N.nat.setGov(0, 'junta') && !N.nat.setGov(0, 'dominion'), 'government changes, then cools down');
// peace with a ceded city
N.dip.lastProp.fill(-999);
const give = villages[1].id;
ok(N.dip.propose(0, 1, 'peace', { give }) === 'pending', 'peace terms proposed to a human');
const prop = N.dip.proposals.find((q) => q.from === 0 && q.to === 1);
N.dip.respond(prop.id, true);
ok(N.dip.get(0, 1) === 'peace' && N.ent(give).owner === 1, 'peace accepted and the city was ceded');
// puppet
N.dip.set(0, 2, 'war'); N.dip.set(1, 2, 'neutral'); N.dip.lastProp.fill(-999);
N.dip.propose(0, 2, 'peace', { puppet: 1 });
N.dip.respond(N.dip.proposals.find((q) => q.from === 0 && q.to === 2).id, true);
ok(N.nat.lordOf(2) === 0 && N.dip.get(0, 2) === 'alliance', 'rival became a puppet state');
N.updateEconomy();
ok(N.players[2].nat.tribute > 0, 'puppet pays tribute (' + N.players[2].nat.tribute.toFixed(2) + '/s)');
ok(!N.dip.canDeclareWar(2, 1), 'puppets cannot declare their own wars');
N.dip.set(0, 1, 'neutral'); N.dip.declareWar(0, 1);
run(N, 1.2);
ok(N.dip.get(2, 1) === 'war', 'puppet joins its overlords war');
ok(N.nat.independence(2) && N.nat.lordOf(2) === -1 && N.dip.get(2, 0) === 'war', 'puppet can declare independence');
// revolt
const p1 = N.players[1];
const before = N.buildings.filter((b) => !b.dead && b.isCity && b.owner === 1).length;
const rc1 = N.buildings.find((b) => !b.dead && b.isCity && b.owner === 1 && !b.capital);
for (const u of N.units) if (u.owner === 1) { u.x = 5; u.y = 5; } // no garrison
p1.nat.stab = 0; rc1.unrest = 90;
N.nat.unrestTick();
ok(rc1.unrestRate > 0.5 && rc1.unrest > 90, 'each city has its own unrest that low stability pushes up (' + rc1.unrestRate.toFixed(2) + '/s)');
N.nat.rng = () => 0.99; // force the free-village outcome
rc1.unrest = 100; N.nat.unrestTick();
ok(N.buildings.filter((b) => !b.dead && b.isCity && b.owner === 1).length === before - 1 && rc1.owner === -1, 'a city at full unrest revolted');
// breakaway nation
N.nat.rng = Util.rng(5);
const rc2 = N.buildings.find((b) => !b.dead && b.isCity && b.owner === 1 && !b.capital);
const slots = N.players.filter((p) => p.dormant).length;
ok(slots === NATION.rebelSlots && !N.players.find((p) => p.dormant).alive, 'spare slots wait for breakaway nations');
if (rc2) {
  ok(N.nat.breakaway(rc2) && N.players[rc2.owner].rebel, 'a restless city became a new nation');
  const reb = N.players[rc2.owner];
  ok(reb.alive && !reb.dormant && rc2.capital && N.dip.get(reb.id, 1) === 'war' && N.units.some((u) => u.owner === reb.id) && FACTION_NAMES.includes(reb.name), 'the new nation (' + reb.name + ') has a capital, troops and is at war with its old ruler');
  run(N, 3);
  ok(reb.alive && N.ais[reb.id], 'the new nation is run by an AI');
}
// victories lift stability
const v0 = N.players[0].nat.vic;
N.nat.victory(0, 4); N.nat.stabilityTick(N.players[0]);
ok(N.players[0].nat.vic > v0 && N.players[0].nat.factors.some((f) => f[0] === 'Victories' && f[1] > 0), 'victories add stability');
// gift + ascension
for (const v of N.buildings.filter((b) => b.isCity && b.owner < 0).slice(0, 6)) N.transferCity(v, 0);
N.updateEconomy();
ok(N.nat.canAscend(0, 'commonwealth'), 'Commonwealth ascension available with 6+ cities');
const nm0 = N.players[0].name;
ok(N.nat.ascend(0, 'commonwealth') && N.players[0].name === nm0 && N.players[0].stats.ascensions === 1, 'ascended and kept the nation name: ' + N.players[0].name);
// ways to hold a big empire
{
  const E = new Game({ mode: 'conquest', map: { kind: 'random', size: 'large', style: 'continents', villages: 'normal' }, seed: 31, nationRules: true,
    players: [{ name: 'A', color: '#3d8bff', type: 'human' }, { name: 'B', color: '#ff4d4d', type: 'human' }], startRes: 'high', dipStart: 'neutral', alliances: true, peaceTime: 0 });
  E.ais = [null, null];
  const pl = E.players[0], cap = E.ent(pl.capitalId);
  ok(E.nat.cityLimit(0) === 8, 'base city limit before overextension is 8');
  ok(!mk('conquest').techAvailable(0, 'administration') && E.techAvailable(0, 'administration') === false && TECHS.administration.req[0] === 'urban', 'Administration research only exists under Nation rules (needs Urban Planning)');
  pl.techs.add('urban');
  ok(E.techAvailable(0, 'administration'), 'Administration research available after Urban Planning');
  // far-away cities
  const far = E.buildings.filter((b) => b.isCity && b.owner < 0).sort((a, b) => Math.hypot(b.x - cap.x, b.y - cap.y) - Math.hypot(a.x - cap.x, a.y - cap.y)).slice(0, 12);
  for (const v of far) E.transferCity(v, 0);
  E.updateEconomy();
  const c = far[0];
  ok(!E.canPlace(0, 'admin', cap.col + 1, cap.row + 2), 'Administration Centers cannot go next to the capital');
  let spot = null;
  for (let r = 2; r < 5 && !spot; r++) for (const [hc, hr] of HEX.ring(c.col, c.row, r)) if (!spot && E.canPlace(0, 'admin', hc, hr)) spot = [hc, hr];
  ok(!!spot, 'an Administration Center can go near a distant city');
  for (const u of E.units) if (u.owner === 0) { u.x = cap.x; u.y = cap.y; }
  const before = E.nat.unrestFactors(c).reduce((t, f) => t + f[1], 0);
  const ad = E.placeBuilding('admin', 0, spot[0], spot[1], true);
  E.nat.stabilityTick(pl);
  const after = E.nat.unrestFactors(c).reduce((t, f) => t + f[1], 0);
  ok(E.nat.cityLimit(0) === 11 && after < before - 0.15, 'an Administration Center raises the limit to 11 and calms nearby cities (' + before.toFixed(2) + ' -> ' + after.toFixed(2) + '/s)');
  ok(!E.canPlace(0, 'admin', spot[0] + 1, spot[1]), 'Administration Centers must be spread out');
  pl.techs.add('administration'); pl.nat.gov = 'dominion';
  ok(E.nat.cityLimit(0) === 19, 'Administration research and Dominion raise the limit further (' + E.nat.cityLimit(0) + ')');
  E.nat.stabilityTick(pl);
  ok(!pl.nat.factors.some((f) => /Overextended/.test(f[0])), 'no overextension penalty with ' + pl.cities + ' cities under a limit of 19');
  // festival
  c.unrest = 80; pl.credits = 1000;
  const fr = E.nat.festival(0, c.id);
  ok(fr.ok && c.unrest === 50 && pl.credits === 1000 - E.nat.festivalCost(c), 'Festival cuts a city unrest by 30 for credits');
  ok(!E.nat.festival(0, c.id).ok, 'Festivals have a cooldown per city');
  ok(!E.nat.festival(0, cap.id).ok, 'no festivals needed in the capital');
  const others = far.slice(1, 5); others.forEach((x, i) => { x.unrest = 20 + i * 10; }); others[3].festT = E.time;
  pl.credits = E.nat.festivalCost(others[2]) + E.nat.festivalCost(others[1]) + 1;
  const fm = E.nat.festivalMany(0, others.map((x) => x.id).concat([cap.id]));
  ok(fm.of === 3 && fm.n === 2 && others[2].unrest === 10 && others[1].unrest === 0 && others[0].unrest === 20, 'Festival all: most restless first, skips cooldowns and the capital, stops when credits run out');

}
// victory: allies plus each other's puppets win together; gifting to a puppet
{
  const V = new Game({ mode: 'conquest', map: { kind: 'random', size: 'medium', style: 'continents', villages: 'normal' }, seed: 8, nationRules: true,
    players: Array.from({ length: 4 }, (_, i) => ({ name: 'V' + i, color: PLAYER_COLORS[i], type: i ? 'ai' : 'human', difficulty: 'normal' })), startRes: 'normal', dipStart: 'neutral', alliances: true, peaceTime: 0 });
  V.ais = V.ais.map(() => null);
  V.dip.set(0, 1, 'alliance'); V.nat.setPuppet(2, 0); V.nat.setPuppet(3, 1);
  V.dip.set(2, 3, 'peace'); V.dip.set(2, 1, 'peace'); V.dip.set(3, 0, 'peace');
  const g2 = V.buildings.find((b) => b.isCity && b.owner < 0); V.transferCity(g2, 0);
  ok(V.dip.giftCity(0, 2, g2.id) && g2.owner === 2, 'you can gift a city to your puppet');
  V.checkVictory();
  ok(V.over && V.winners.length === 4 && V.winReason === 'alliance', 'two allies and their puppets win together even when the puppets are not allied with each other');
}
// world map regions
const W8 = new Game({ mode: 'conquest', map: { kind: 'preset', id: 'world' }, seed: 3, nationRules: true, players: Array.from({ length: 8 }, (_, i) => ({ name: 'W' + i, color: PLAYER_COLORS[i], type: 'ai', difficulty: 'normal' })), startRes: 'normal', dipStart: 'neutral', alliances: true, peaceTime: 0 });
ok(W8.nat.regions.length >= 5, 'world map has regional ascensions: ' + W8.nat.regions.map((r) => r.name).join(', '));
run(W8, 120);
ok(W8.players.filter((p) => !p.dormant).every((p) => p.alive && p.nat.stab >= 0 && p.nat.stab <= 100), 'world map with 8 AIs runs under nation rules');

// ---------------------------------------------------------------- training, collision, walls, water
let G = mk('conquest'); G.ais = [null, null];
const gc = G.ent(G.players[0].capitalId);
const spots = []; for (let r = 2; r < 6 && spots.length < 4; r++) for (const [c, rw] of HEX.ring(gc.col, gc.row, r)) if (G.canPlace(0, 'barracks', c, rw) && spots.length < 4) spots.push([c, rw]);
const bA = G.placeBuilding('barracks', 0, spots[0][0], spots[0][1], true), bB = G.placeBuilding('barracks', 0, spots[1][0], spots[1][1], true);
G.cmdTrain(0, bB.id, 'rifleman'); // make B the busier one
G.cmdTrainAny(0, 'rifleman', [bB.id]);
ok(bB.queue.length === 2 && bA.queue.length === 0, 'unit trained at the selected barracks, not the least busy one');
G.cmdTrainAny(0, 'rifleman', []);
ok(bA.queue.length === 1, 'with nothing selected the least busy barracks is used');
ok(!G.blocked[bA.tiles[0]] && G.blocked[gc.tiles[0]], 'barracks has no collision; cities do');
// walls block enemy fire; own walls don't
const sh = G.spawnUnit('rifleman', 1, bA.x - TILE * 4.4, bA.y), tg = G.spawnUnit('rifleman', 0, bA.x + TILE * 0.0, bA.y);
const [wc, wr] = HEX.cell((sh.x + tg.x) / 2 / TILE, sh.y / TILE);
const wl = G.placeBuilding('wall', 0, wc, wr, true); G.updateEconomy();
ok(G.collides(wl) && G.blocked[wl.tiles[0]], 'walls have collision');
const blk = G.fireBlocker(sh, tg, sh.def.weapon);
ok(blk === wl, 'an enemy wall blocks the line of fire');
const sh2 = G.spawnUnit('rifleman', 0, sh.x, sh.y);
const tg2 = G.spawnUnit('rifleman', 1, tg.x, tg.y + 2);
ok(!G.fireBlocker(sh2, tg2, sh2.def.weapon), 'your own wall does not block your shots');
ok(G.findTarget(sh, sh.def.weapon, TILE * 8) !== tg, 'enemy behind a wall is not targeted through it');
ok(!G.fireBlocker(sh, tg, UNITS.artillery.weapon), 'artillery shells arc over walls');
// wall tower
ok(G.canPlace(0, 'turret', wc, wr) && !G.canPlace(1, 'turret', wc, wr) && !G.canPlace(0, 'barracks', wc, wr), 'turrets (only) can be mounted on your own wall');
const twr = G.placeBuilding('turret', 0, wc, wr, false); G.cleanup();
ok(twr.wallTower && wl.dead && G.blocked[twr.tiles[0]] && G.hexBld[twr.cell] === twr.id, 'the wall became a wall tower that still blocks');
G.cmdDemolish(0, twr.id); G.cleanup();
const back = G.ent(G.hexBld[twr.cell]);
ok(back && back.type === 'wall' && back.built, 'cancelling an unfinished wall tower puts the wall back');
// ramps: infantry walk onto walls only through a ramp
{
  const R = mk('conquest'); R.ais = [null, null];
  const rc = R.ent(R.players[0].capitalId);
  let line = null;
  for (let r = 3; r < 7 && !line; r++) for (const [c0, r0] of HEX.ring(rc.col, rc.row, r)) {
    const cells = [[c0, r0], [c0 + 1, r0], [c0 + 2, r0]];
    const below = [c0 + 1, r0 + 2];
    if (!line && cells.every(([c, rw]) => R.canPlace(0, 'wall', c, rw)) && R.canPlace(0, 'barracks', below[0], below[1])) line = cells;
  }
  ok(!!line, 'found a spot for a wall and ramp');
  const ws = line.map(([c, rw]) => R.placeBuilding('wall', 0, c, rw, true));
  R.updateEconomy();
  const nb = HEX.neighbors(line[1][0], line[1][1]).find(([c, rw]) => R.canPlace(0, 'ramp', c, rw) && !line.some(([a, b]) => a === c && b === rw));
  ok(!R.canPlace(0, 'ramp', rc.col + 9, rc.row + 9) || !!nb, 'ramps must touch your wall');
  const sol = R.spawnUnit('rifleman', 0, 0, 0), tank = R.spawnUnit('tank', 0, 0, 0);
  const st = R.cellTiles[R.cellIndex(nb[0], nb[1])][0];
  sol.x = (st % R.W + 0.5) * TILE; sol.y = (((st / R.W) | 0) + 0.5) * TILE;
  const wt = ws[1].tiles[0], wx = wt % R.W, wy = (wt / R.W) | 0;
  ok(R.path.passable(wx, wy, 'foot', 0) && !R.path.passable(wx, wy, 'ground', 0) && !R.path.passable(wx, wy, 'foot', 1), 'wall tops are walkable for your infantry only');
  const noRamp = R.path.find(st % R.W, (st / R.W) | 0, wx, wy, 'foot', 0);
  const endA = noRamp && noRamp[noRamp.length - 1];
  ok(!endA || endA[0] !== wx || endA[1] !== wy, 'without a ramp infantry cannot climb the wall');
  const ramp = R.placeBuilding('ramp', 0, nb[0], nb[1], true);
  ok(!R.blocked[ramp.tiles[0]], 'ramps have no collision');
  const viaRamp = R.path.find(st % R.W, (st / R.W) | 0, wx, wy, 'foot', 0);
  const endB = viaRamp && viaRamp[viaRamp.length - 1];
  ok(endB && endB[0] === wx && endB[1] === wy, 'with a ramp infantry can path onto the wall');
  sol.order = { type: 'move' }; R.requestPath(sol, (wx + 0.5) * TILE, (wy + 0.5) * TILE);
  run(R, 15);
  ok(R.onWall(sol), 'rifleman walked up the ramp and stands on the wall');
  ok(R.weaponRange(sol, sol.def.weapon) > sol.def.weapon.range * TILE, 'infantry on walls shoot further');
  const tp = R.path.find(st % R.W, (st / R.W) | 0, wx, wy, 'ground', 0);
  const endT = tp && tp[tp.length - 1];
  ok(!endT || endT[0] !== wx || endT[1] !== wy, 'tanks cannot go onto walls');
}
// grow all selected cities
{
  const U = mk('conquest'); U.ais = [null, null];
  const vs = U.buildings.filter((b) => b.isCity && b.owner < 0).slice(0, 3);
  for (const v of vs) U.transferCity(v, 0);
  const cs = U.buildings.filter((b) => b.isCity && b.owner === 0);
  U.players[0].credits = 450; U.players[0].xenite = 0;
  const r = U.cmdUpgradeMany(0, cs.map((c) => c.id));
  ok(r.n === 2 && r.of === cs.length && U.players[0].credits === 50, 'Grow all: grows the cheapest cities first as far as the money goes (' + r.n + ' of ' + r.of + ')');
  U.players[0].credits = 9999; U.players[0].xenite = 999;
  const r2 = U.cmdUpgradeMany(0, cs.map((c) => c.id));
  ok(cs.every((c) => c.upgrade || !U.upgradeInfo(c)), 'Grow all: with enough money every selected city grows (' + r2.n + ' more)');
}
// population cap has no hard limit
{
  const P = mk('conquest'); P.ais = [null, null];
  const pc = P.ent(P.players[0].capitalId);
  let k = 0;
  for (let r = 2; r < 14 && k < 30; r++) for (const [c, rw] of HEX.ring(pc.col, pc.row, r)) if (k < 30 && P.canPlace(0, 'depot', c, rw)) { P.placeBuilding('depot', 0, c, rw, true); k++; }
  P.updateEconomy();
  ok(k === 30 && P.players[0].popCap > 200, 'population cap keeps growing past 200 with more depots (' + P.players[0].popCap + ')');
}
// retire units
{
  const Q = mk('conquest'); Q.ais = [null, null];
  const pl = Q.players[0], c0 = pl.credits, pop0 = pl.popUnits, ex0 = Q.nat ? 0 : 0;
  const tr = Q.spawnUnit('transporter', 0, 100, 100), rf = Q.spawnUnit('rifleman', 0, 100, 100);
  Q.loadUnit(tr, rf); Q.cleanup();
  const popWith = pl.popUnits, losses = pl.stats.losses;
  const n = Q.cmdRetire(0, [tr.id]); Q.cleanup();
  ok(n === 2 && pl.popUnits === pop0 && tr.dead && rf.dead && !Q.units.includes(tr), 'retiring a transport retires it and the units aboard, freeing their population');
  ok(Math.abs(pl.credits - c0 - (120 + 60) * 0.25) < 0.01 && pl.stats.losses === losses, 'retiring refunds 25% and does not count as a loss');
  ok(Q.cmdRetire(1, [Q.units.find((u) => u.owner === 0).id]) === 0, 'you cannot retire units of another nation');
}
// "do all" bulk commands
{
  const D = mk('conquest'); D.ais = [null, null];
  const dc = D.ent(D.players[0].capitalId);
  const sp = []; for (let r = 2; r < 7 && sp.length < 3; r++) for (const [c, rw] of HEX.ring(dc.col, dc.row, r)) if (sp.length < 3 && D.canPlace(0, 'barracks', c, rw)) sp.push([c, rw]);
  const bs = sp.map(([c, rw]) => D.placeBuilding('barracks', 0, c, rw, true));
  D.players[0].credits = 5000;
  const te = D.cmdTrainEach(0, 'rifleman', bs.map((b) => b.id).concat([dc.id]));
  ok(te.n === 3 && bs.every((b) => b.queue.length === 1) && !dc.queue.length, 'Train in each: one rifleman queued in every selected barracks (and none in the city)');
  const cr = D.players[0].credits, pq = D.players[0].popQueued;
  ok(D.cmdClearQueues(0, bs.map((b) => b.id)) === 3 && bs.every((b) => !b.queue.length) && D.players[0].credits === cr + 180 && D.players[0].popQueued === pq - 3, 'Clear queues: cancels all training with a refund');
  bs[0].hp = bs[0].maxHp * 0.5; bs[1].hp = bs[1].maxHp * 0.3;
  const rr = D.cmdRepairMany(0, bs.map((b) => b.id));
  const engs = D.units.filter((u) => u.owner === 0 && u.type === 'engineer');
  ok(rr.of === 2 && rr.n === engs.length && engs.every((e) => e.order.type === 'repair' && (e.order.target === bs[0] || e.order.target === bs[1])) && engs.some((e) => e.order.target === bs[0]) && engs.some((e) => e.order.target === bs[1]), 'Repair all: free engineers spread over every damaged building');
  const hs = []; for (let r = 2; r < 7 && !hs.length; r++) for (const [c, rw] of HEX.ring(dc.col, dc.row, r)) if (!hs.length && D.canPlace(0, 'hospital', c, rw)) hs.push(D.placeBuilding('hospital', 0, c, rw, true));
  const hurt = D.units.filter((u) => u.owner === 0 && u.type === 'rifleman');
  hurt[0].hp = 10;
  ok(D.cmdToHospital(0, hurt.map((u) => u.id)) === 1 && hurt[0].order.type === 'move' && hurt[1].order.type !== 'move', 'To Hospital: only damaged units are sent to the Hospital');
}
// water
ok(TERRAIN[T.SHALLOW].ground === 0 && TERRAIN[T.FORD].ground > 0 && !TERRAIN[T.FORD].land, 'shallow water is not walkable; fords are (and count as water for harbors)');
for (const style of ['continents', 'lakes', 'highlands', 'islands']) {
  const gm = new Game({ mode: 'conquest', map: { kind: 'random', size: 'medium', style, villages: 'normal' }, seed: 21, players: Array.from({ length: 4 }, (_, i) => ({ name: 'S' + i, color: PLAYER_COLORS[i], type: 'ai', difficulty: 'normal' })), startRes: 'normal', dipStart: 'neutral', alliances: true, peaceTime: 0 });
  const tl = gm.map.tiles, cnt = new Array(TERRAIN.length).fill(0); for (const t of tl) cnt[t]++;
  const c0 = gm.ent(gm.players[0].capitalId), reach = gm.players.slice(1).every((p) => { const c = gm.ent(p.capitalId); return !!gm.path.find(Math.floor(c0.x / TILE), Math.floor(c0.y / TILE) + 2, Math.floor(c.x / TILE), Math.floor(c.y / TILE) + 2, 'ground'); });
  const water = (cnt[T.DEEP] + cnt[T.SHALLOW] + cnt[T.FORD]) / tl.length, mtn = cnt[T.MOUNTAIN] / tl.length, hill = cnt[T.HILL] / tl.length;
  const fit = style === 'islands' ? water > 0.55 : style === 'continents' ? water > 0.25 && water < 0.6 : style === 'lakes' ? water > 0.08 && water < 0.35 : (mtn + hill) > 0.25 && water < 0.06;
  ok(reach && fit && cnt[T.FORD] / tl.length < 0.02, style + ': capitals reachable on foot, ' + Math.round(water * 100) + '% water, ' + Math.round((mtn + hill) * 100) + '% hills/mountains, ' + cnt[T.FORD] + ' ford tiles');
}
`, ctx);
