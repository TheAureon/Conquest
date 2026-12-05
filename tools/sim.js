// Headless simulation: node tools/sim.js [minutes] [players] [map] [mode]
// Runs an all-AI game with no rendering to test the engine and AI.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console, Math, performance, Date };
vm.createContext(ctx);
for (const f of ['util', 'data', 'map', 'path', 'diplomacy', 'nation', 'game', 'ai']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8') + `\n;globalThis.__${f}=1;`, ctx, { filename: f + '.js' });
}
const mins = +(process.argv[2] || 15), N = +(process.argv[3] || 6), mapArg = process.argv[4] || 'random', mode = process.argv[5] || 'conquest';
const diffs = ['easy', 'normal', 'hard', 'brutal'];
const players = [];
for (let i = 0; i < N; i++) players.push({ name: 'AI' + i, color: '#ffffff', type: 'ai', difficulty: diffs[i % 4] });
const map = mapArg === 'random' ? { kind: 'random', size: 'medium', style: 'continents', villages: 'normal' } : { kind: 'preset', id: mapArg };
const cfg = { mode, map, players, startRes: 'normal', dipStart: 'neutral', alliances: true, territoryGoal: 50, peaceTime: 120, seed: +(process.argv[6] || 12345) };
const code = `
const g = new Game(${JSON.stringify(cfg)});
let t0 = Date.now(), steps = ${mins} * 60 * 30, notes = [];
for (let i = 0; i < steps; i++) {
  g.update(STEP);
  for (const e of g.events) if (e.t === 'note' && e.world) notes.push(Util.fmtTime(g.time) + ' ' + e.text);
  g.events.length = 0;
  if (i % (30 * 120) === 0 || g.over) {
    console.log('t=' + Util.fmtTime(g.time), g.players.map(p => p.name + '[' + p.difficulty[0] + ']' + (p.alive ? '' : 'X') + ' c' + p.cities + ' u' + g.units.filter(u => u.owner === p.id).length + ' $' + Math.floor(p.credits) + ' x' + Math.floor(p.xenite) + ' pop' + g.popUsed(p.id) + '/' + p.popCap + ' tech' + p.techs.size + ' ter' + Math.round(p.terr * 100)).join(' | '));
  }
  if (g.over) { console.log('GAME OVER', g.winReason, g.winners); break; }
}
console.log('sim ms', Date.now() - t0, 'units', g.units.length, 'blds', g.buildings.length);
console.log(notes.slice(-25).join('\\n'));
`;
vm.runInContext(code, ctx);
