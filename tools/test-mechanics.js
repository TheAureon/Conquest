const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console, Math, performance, Date };
vm.createContext(ctx);
for (const f of ['util', 'data', 'map', 'path', 'diplomacy', 'game', 'ai']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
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
`, ctx);
