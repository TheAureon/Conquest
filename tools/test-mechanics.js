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
  for (let r = 3; r < 6; r++) for (const dy of [-r, r]) {
    const ty = cap.ty + 1 + dy; const tiles = [];
    for (let k = -Math.floor(len / 2); k < Math.ceil(len / 2); k++) tiles.push([cap.tx + 1 + k, ty]);
    if (tiles.every(([x, y]) => g.canPlace(0, 'wall', x, y))) return tiles;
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
const rg = g.cmdBuild(0, engs, 'gate', mid.tx, mid.ty); run(g, 20);
ok(rg.ok && rg.b.built, 'gate built');
ok(g.path.passable(mid.tx, mid.ty, 'ground', 0) && !g.path.passable(mid.tx, mid.ty, 'ground', 1), 'gate open for owner, closed for enemy');
ok(!g.path.passable(walls[0].tx, walls[0].ty, 'ground', 0), 'wall blocks owner too');
// enemy breach: box an enemy tank in with walls, order it out
const bx = Math.floor(cap.x / 32) - 8, by = Math.floor(cap.y / 32) - 8;
for (let y = by - 1; y <= by + 1; y++) for (let x = bx - 1; x <= bx + 1; x++) { const i = y * g.W + x; g.map.tiles[i] = T.GRASS; }
const ring = [];
for (let y = by - 2; y <= by + 2; y++) for (let x = bx - 2; x <= bx + 2; x++) { if (Math.max(Math.abs(x - bx), Math.abs(y - by)) !== 2) continue; const i = y * g.W + x; g.map.tiles[i] = T.GRASS; if (!g.blocked[i]) ring.push(g.placeBuilding('wall', 0, x, y, true)); }
const tank = g.spawnUnit('tank', 1, (bx + 0.5) * 32, (by + 0.5) * 32);
g.cmdMove(1, [tank.id], (bx + 8.5) * 32, (by + 0.5) * 32);
let breached = false;
for (let i = 0; i < 30 * 60; i++) { g.update(STEP); if (tank.breaching) breached = true; }
ok(breached && ring.some(w => w.dead) && Math.hypot(tank.x - (bx + 0.5) * 32, tank.y - (by + 0.5) * 32) > 64, 'walled-in enemy tank shot its way out (walls destroyed: ' + ring.filter(w => w.dead).length + ', moved ' + Math.round(Math.hypot(tank.x - (bx + 0.5) * 32, tank.y - (by + 0.5) * 32)) + 'px, order ' + tank.order.type + ', breaching ' + tank.breaching + ', path ' + (tank.path ? tank.path.length : 'none') + ', dead ' + !!tank.dead + ', target ' + (tank.target ? tank.target.type : '-') + ')');
if (!tank.dead) g.kill(tank, -1, null); run(g, 0.1);
// burning
const bar = g.placeBuilding('barracks', 0, 0, 0, true); bar.hp = bar.maxHp * 0.45; run(g, 2);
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
const mt = [Math.floor(cap.x / 32) + 6, Math.floor(cap.y / 32) + 6];
let mspot = null; for (let dy = -3; dy <= 3 && !mspot; dy++) for (let dx = -3; dx <= 3; dx++) if (g.canPlace(0, 'mine', mt[0] + dx, mt[1] + dy)) { mspot = [mt[0] + dx, mt[1] + dy]; break; }
const mine = g.placeBuilding('mine', 0, mspot[0], mspot[1], true);
const victim = g.spawnUnit('lighttank', 1, (mspot[0] + 0.5) * 32, (mspot[1] + 0.5) * 32);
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
for (let r = 2; r < 7 && !hs; r++) for (let dy = -r; dy <= r && !hs; dy++) for (let dx = -r; dx <= r; dx++) if (n.canPlace(0, 'harbor', ncap.tx + dx, ncap.ty + dy)) { hs = [ncap.tx + dx, ncap.ty + dy]; break; }
ok(!!hs, 'found coastal harbor spot on Archipelago');
const hb = n.placeBuilding('harbor', 0, hs[0], hs[1], true);
n.players[0].techs.add('naval');
ok(n.cmdTrain(0, hb.id, 'destroyer').ok && n.cmdTrain(0, hb.id, 'builderboat').ok, 'harbor trains ships');
run(n, 45);
const ships = n.units.filter(u => u.naval && u.owner === 0);
ok(ships.length === 2, 'ships spawned on water (' + ships.length + ')');
const sd = n.map.deposits.filter(d => d.kind === 'sea')[0];
const boat = ships.find(u => u.type === 'builderboat');
const rr = n.cmdBuild(0, [boat.id], 'oilrig', sd.x, sd.y);
ok(rr.ok, 'oil rig placed: ' + (rr.reason || 'ok'));
run(n, 60);
ok(rr.b && rr.b.built, 'builder boat built the oil rig (progress ' + (rr.b ? rr.b.progress.toFixed(2) : '-') + ')');
`, ctx);
