'use strict';
// GSCD career progression: lives between matches (saved in the browser), never changes a match in progress.
// XP and levels with military ranks, achievements, cosmetic unlocks and content unlocks (modes, maps, AI levels, map sizes).

const Progress = (() => {
  const KEY = 'gscd.profile';
  const MAX_LEVEL = 50;

  // ------------------------------------------------------------------ levels & ranks
  // XP needed to go from level L to L+1: 300 + 100·L  (lv2 at 400 XP, lv10 at 7,200, lv50 at 137,200)
  const stepXp = (lvl) => 300 + 100 * lvl;
  function xpForLevel(lvl) { let t = 0; for (let i = 1; i < lvl; i++) t += stepXp(i); return t; }
  function levelOf(xp) { let l = 1; while (l < MAX_LEVEL && xp >= xpForLevel(l + 1)) l++; return l; }

  const RANKS = [
    [1, 'Recruit'], [3, 'Private'], [5, 'Corporal'], [8, 'Sergeant'], [12, 'Lieutenant'], [16, 'Captain'],
    [20, 'Major'], [25, 'Colonel'], [30, 'Brigadier'], [35, 'General'], [42, 'Marshal'], [50, 'Supreme Commander'],
  ];
  function rankOf(lvl) { let r = RANKS[0][1]; for (const [l, n] of RANKS) if (lvl >= l) r = n; return r; }

  // ------------------------------------------------------------------ cosmetics
  const ACCENTS = {
    cyan: { label: 'Cyan', rgb: '60,195,255', a: '#3cc3ff', a2: '#1d8fd6', hi: '#27a3ee', lo: '#1468b4', pale: '#8fe4ff' },
    amber: { label: 'Amber', rgb: '255,176,46', a: '#ffb02e', a2: '#c97a0c', hi: '#e89a1c', lo: '#9a5a08', pale: '#ffd88a' },
    emerald: { label: 'Emerald', rgb: '62,224,140', a: '#3ee08c', a2: '#17a05c', hi: '#22b86c', lo: '#0f7442', pale: '#9df5c4' },
    crimson: { label: 'Crimson', rgb: '255,78,96', a: '#ff4e60', a2: '#c4223a', hi: '#dd3049', lo: '#8c1426', pale: '#ffa3ae' },
    violet: { label: 'Violet', rgb: '176,120,255', a: '#b078ff', a2: '#7a3fe0', hi: '#8e52ee', lo: '#5326a8', pale: '#d8bcff' },
    gold: { label: 'Gold', rgb: '255,214,92', a: '#ffd65c', a2: '#c79a1c', hi: '#d9aa2a', lo: '#8f6a0e', pale: '#ffeaa6' },
    white: { label: 'Supreme', rgb: '232,242,255', a: '#e8f2ff', a2: '#8ea6c4', hi: '#a9bdd8', lo: '#5d7391', pale: '#ffffff' },
    // found in crates
    ice: { label: 'Glacier', rgb: '140,236,255', a: '#8cecff', a2: '#3fb4d6', hi: '#5cc8e6', lo: '#23799a', pale: '#d2f7ff' },
    toxic: { label: 'Toxic', rgb: '150,255,40', a: '#96ff28', a2: '#5cc80a', hi: '#6fd816', lo: '#3c8a04', pale: '#d0ff9a' },
    magenta: { label: 'Neon', rgb: '255,64,200', a: '#ff40c8', a2: '#c8189a', hi: '#e02cb2', lo: '#8c0c6a', pale: '#ffa8e6' },
    inferno: { label: 'Inferno', rgb: '255,98,36', a: '#ff6224', a2: '#d1380a', hi: '#e84a14', lo: '#8f2304', pale: '#ffb08a' },
  };
  const EXTRA_COLORS = { arctic: ['Arctic', '#eaf2ff'], lime: ['Lime', '#a8f03c'], indigo: ['Indigo', '#6a4cff'], chrome: ['Chrome', '#9fb0c2'], ember: ['Ember', '#ff3d00'],
    teal: ['Teal Steel', '#1fb5a0'], copper: ['Copper', '#c87533'], royal: ['Royal', '#7b2cff'], toxicg: ['Toxic', '#7dff00'], aurum: ['Aurum', '#ffcc1a'] };

  // ------------------------------------------------------------------ unlock table (level rewards)
  // kind: mode | map | diff | size | accent | emblem | color
  const UNLOCKS = [
    [1, 'mode', 'conquest'], [1, 'mode', 'territory'], [1, 'map', 'random'], [1, 'map', 'crossroads'], [1, 'map', 'world'], [1, 'diff', 'easy'], [1, 'diff', 'normal'],
    [1, 'size', 'small'], [1, 'size', 'medium'], [1, 'accent', 'cyan'], [1, 'emblem', 'star'], [1, 'skin', 'standard'],
    [2, 'mode', 'fog'], [2, 'map', 'twinrivers'], [2, 'emblem', 'shield'],
    [3, 'diff', 'hard'], [3, 'map', 'highlands'], [3, 'color', 'arctic'],
    [4, 'mode', 'domination'], [4, 'map', 'archipelago'], [4, 'accent', 'amber'],
    [5, 'map', 'ring'], [5, 'size', 'large'], [5, 'emblem', 'bolt'],
    [6, 'skin', 'desert'], [7, 'diff', 'brutal'], [7, 'emblem', 'sword'],
    [9, 'size', 'huge'],
    [10, 'accent', 'emerald'], [10, 'emblem', 'target'],
    [12, 'color', 'lime'], [14, 'skin', 'arctic'], [24, 'skin', 'carbon'], [15, 'accent', 'crimson'], [18, 'emblem', 'orbital'], [20, 'accent', 'violet'],
    [22, 'color', 'indigo'], [25, 'emblem', 'city'], [30, 'accent', 'gold'], [35, 'color', 'chrome'], [40, 'emblem', 'diplomacy'],
    [45, 'color', 'ember'], [50, 'accent', 'white'], [50, 'emblem', 'research'],
  ];
  const SIZE_LABEL = { small: 'Small maps', medium: 'Medium maps', large: 'Large maps', huge: 'Huge maps' };
  const EMBLEM_LABEL = { star: 'Star', shield: 'Shield', bolt: 'Bolt', sword: 'Sword', target: 'Crosshair', orbital: 'Orbital', city: 'Citadel', diplomacy: 'Globe', research: 'Flask', flag: 'Banner', war: 'Crossed Blades', peace: 'Dove', alliance: 'Chain', eye: 'Watcher', land: 'Territory',
    xenite: 'Crystal', credits: 'Coin', gear: 'Cog', build: 'Bastion', range: 'Radar', repair: 'Wrench', anchor: 'Anchor', hexa: 'Hexagon', speed: 'Gauge',
    flame: 'Flame', skull: 'Skull', wing: 'Wing', diamond: 'Diamond', crown: 'Crown', comet: 'Comet', atom: 'Atom' };
  function unlockLabel(kind, id) {
    if (kind === 'mode') return (MODES[id] ? MODES[id].name : id) + ' mode';
    if (kind === 'map') return id === 'random' ? 'Random maps' : ((MapGen.PRESETS[id] || {}).name || id) + ' map';
    if (kind === 'diff') return (AI_DIFF[id] ? AI_DIFF[id].label : id) + ' AI';
    if (kind === 'size') return SIZE_LABEL[id] || id;
    if (kind === 'accent') return ACCENTS[id].label + ' interface theme';
    if (kind === 'emblem') return (EMBLEM_LABEL[id] || id) + ' emblem';
    if (kind === 'color') return EXTRA_COLORS[id] ? EXTRA_COLORS[id][0] + ' nation colour' : 'Standard nation colour';
    if (kind === 'skin') return (Models.SKINS[id] ? Models.SKINS[id].label : id) + ' army skin';
    return id;
  }

  // ------------------------------------------------------------------ achievements
  // m = this match (filled in by matchContext), t = career totals after this match
  const NAVAL = ['speedboat', 'barge', 'destroyer', 'submarine', 'builderboat'];
  const AIR = ['drone', 'chopper', 'gunship'];
  const sumOf = (tr, keys) => keys.reduce((a, k) => a + (tr[k] || 0), 0);
  const ACH_RAW = [
    // first steps
    { id: 'first_match', name: 'Boots on the Ground', desc: 'Finish your first match.', xp: 100, check: (m, t) => t.matches >= 1 },
    { id: 'first_win', name: 'First Victory', desc: 'Win a match.', xp: 250, title: 'Victor', check: (m) => m.won },
    { id: 'wins5', name: 'Proven Commander', desc: 'Win 5 matches.', xp: 400, prog: (t) => [t.wins, 5] },
    { id: 'wins25', name: 'Warlord', desc: 'Win 25 matches.', xp: 1200, title: 'Warlord', prog: (t) => [t.wins, 25] },
    { id: 'matches50', name: 'Lifer', desc: 'Finish 50 matches.', xp: 1000, title: 'Lifer', prog: (t) => [t.matches, 50] },
    // difficulty
    { id: 'beat_hard', name: 'Hard Target', desc: 'Win against a Hard AI.', xp: 400, check: (m) => m.won && m.maxDiff >= 2 },
    { id: 'beat_brutal', name: 'Brutal Truth', desc: 'Win against a Brutal AI.', xp: 800, title: 'Unbreakable', emblem: 'war', check: (m) => m.won && m.maxDiff >= 3 },
    { id: 'all_brutal', name: 'Legend', desc: 'Win against 3 or more AIs, all on Brutal.', xp: 2000, title: 'Legend', check: (m) => m.won && m.ais >= 3 && m.minDiff >= 3 },
    { id: 'eight_nations', name: 'World War', desc: 'Win a match with 8 nations.', xp: 600, check: (m) => m.won && m.nations >= 8 },
    // modes
    { id: 'win_conquest', name: 'Conqueror', desc: 'Win a Conquest match.', xp: 200, check: (m) => m.won && m.mode === 'conquest' },
    { id: 'win_territory', name: 'Cartographer', desc: 'Win a Territory match.', xp: 300, emblem: 'land', check: (m) => m.won && m.mode === 'territory' },
    { id: 'win_fog', name: 'Through the Fog', desc: 'Win a Fog of War match.', xp: 300, emblem: 'eye', check: (m) => m.won && m.mode === 'fog' },
    { id: 'win_domination', name: 'Core Breaker', desc: 'Win a Domination match.', xp: 300, check: (m) => m.won && m.mode === 'domination' },
    { id: 'all_modes', name: 'Grand Strategist', desc: 'Win in every game mode.', xp: 1000, title: 'Grand Strategist', prog: (t) => [Object.keys(MODES).filter((k) => (t.winsByMode[k] || 0) > 0).length, Object.keys(MODES).length] },
    // style
    { id: 'flawless', name: 'Flawless', desc: 'Win without losing a single city.', xp: 600, title: 'the Untouched', check: (m) => m.won && m.real && m.s.citiesLost === 0 },
    { id: 'blitz', name: 'Blitzkrieg', desc: 'Win in under 15 minutes.', xp: 500, title: 'Blitz', check: (m) => m.won && m.real && m.time < 15 * 60 },
    { id: 'marathon', name: 'War of Attrition', desc: 'Play a single match for over 45 minutes.', xp: 300, check: (m) => m.time > 45 * 60 },
    { id: 'lone_wolf', name: 'Lone Wolf', desc: 'Win a match of 4+ nations with alliances allowed, without ever allying.', xp: 500, title: 'Lone Wolf', check: (m) => m.won && m.real && m.nations >= 4 && m.alliancesOn && m.s.alliances === 0 },
    { id: 'allied_win', name: 'Brothers in Arms', desc: 'Win as part of an alliance.', xp: 400, emblem: 'alliance', check: (m) => m.won && m.reason === 'alliance' },
    { id: 'peacemaker', name: 'Peacemaker', desc: 'Sign 3 peace treaties in one match.', xp: 300, emblem: 'peace', check: (m) => m.s.peaces >= 3 },
    { id: 'diplomat', name: 'Diplomat', desc: 'Form 2 alliances in one match.', xp: 300, title: 'Diplomat', check: (m) => m.s.alliances >= 2 },
    // nation rules
    { id: 'ascend', name: 'Rise of an Empire', desc: 'Ascend your nation (Nation rules).', xp: 400, check: (m) => (m.s.ascensions || 0) >= 1 },
    { id: 'ascend3', name: 'Manifest Destiny', desc: 'Ascend 3 times in one match.', xp: 800, title: 'the Ascendant', check: (m) => (m.s.ascensions || 0) >= 3 },
    { id: 'puppeteer', name: 'Puppet Master', desc: 'Turn a rival into your puppet state.', xp: 500, title: 'Puppet Master', check: (m) => (m.s.puppets || 0) >= 1 },
    // empire
    { id: 'conqueror10', name: 'City Taker', desc: 'Capture 10 cities in one match.', xp: 400, check: (m) => m.s.captured >= 10 },
    { id: 'empire15', name: 'Empire', desc: 'Rule 15 cities at the same time.', xp: 600, title: 'Emperor', check: (m) => m.s.peakCities >= 15 },
    { id: 'metropolis', name: 'Metropolis', desc: 'Grow a city to level 5.', xp: 300, check: (m) => m.s.maxLevel >= 5 },
    { id: 'landgrab', name: 'Manifest Destiny', desc: 'Control 40% of the map.', xp: 500, emblem: 'flag', check: (m) => m.s.peakTerr >= 0.4 },
    { id: 'tycoon', name: 'Tycoon', desc: 'Earn 20,000 credits in one match.', xp: 400, title: 'Tycoon', check: (m) => m.s.earnedC >= 20000 },
    { id: 'scientist', name: 'Singularity', desc: 'Research every technology in one match.', xp: 600, title: 'Scientist', check: (m) => m.s.researched >= Object.keys(TECHS).length },
    // military
    { id: 'kills100', name: 'Executioner', desc: 'Destroy 100 enemy units in one match.', xp: 500, title: 'Executioner', check: (m) => m.s.kills >= 100 },
    { id: 'kills1000', name: 'Thousand Wrecks', desc: 'Destroy 1,000 enemy units in your career.', xp: 1000, prog: (t) => [t.kills, 1000] },
    { id: 'titan', name: 'Colossus', desc: 'Field a Titan Walker.', xp: 400, check: (m) => (m.s.trained.titan || 0) >= 1 },
    { id: 'orbital5', name: 'Rain of Fire', desc: 'Call 5 Orbital Strikes in one match.', xp: 500, title: 'Skyfall', check: (m) => m.s.orbitals >= 5 },
    { id: 'admiral', name: 'Admiral', desc: 'Launch 10 ships in one match.', xp: 400, title: 'Admiral', check: (m) => sumOf(m.s.trained, NAVAL) >= 10 },
    { id: 'air_force', name: 'Air Superiority', desc: 'Train 15 aircraft in one match.', xp: 400, title: 'Ace', check: (m) => sumOf(m.s.trained, AIR) >= 15 },
    // career
    { id: 'level10', name: 'Seasoned', desc: 'Reach level 10.', xp: 0, title: 'Seasoned', check: (m, t, lvl) => lvl >= 10 },
    { id: 'level25', name: 'Elite', desc: 'Reach level 25.', xp: 0, title: 'Elite', check: (m, t, lvl) => lvl >= 25 },
    { id: 'level50', name: 'Supreme', desc: 'Reach level 50.', xp: 0, title: 'the Supreme', check: (m, t, lvl) => lvl >= 50 },
  ];

  const ACH = ACH_RAW.map((a) => Object.assign(a, { xp: Math.round(a.xp * 0.4 / 10) * 10 }));

  // ------------------------------------------------------------------ profile storage
  function fresh() {
    return {
      v: 1, name: 'Commander', xp: 0, unlockAll: false,
      cosmetics: { accent: 'cyan', emblem: 'star', title: '', color: PLAYER_COLORS[0], skin: 'standard' },
      stats: { matches: 0, wins: 0, losses: 0, surrenders: 0, kills: 0, captured: 0, researched: 0, playTime: 0, streak: 0, bestStreak: 0, winsByMode: {}, winsByDiff: {} },
      ach: {}, history: [],
      crates: { supply: 1, elite: 0 }, scrap: 0, pity: 0, opened: 0, items: {}, // everyone starts with one welcome crate
    };
  }
  let P = fresh();
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && raw.v === 1) {
        const f = fresh();
        P = Object.assign(f, raw);
        P.cosmetics = Object.assign(f.cosmetics, raw.cosmetics || {});
        P.stats = Object.assign(fresh().stats, raw.stats || {});
        P.crates = Object.assign(f.crates, raw.crates || {});
        P.items = raw.items || {};
      }
    } catch (e) { /* storage unavailable: play with a fresh profile */ }
    applyCosmetics();
    return P;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* ignore */ } }
  function reset() { P = fresh(); save(); applyCosmetics(); }

  // ------------------------------------------------------------------ unlock queries
  const level = () => levelOf(P.xp);
  function unlockLevel(kind, id) {
    const u = UNLOCKS.find((x) => x[1] === kind && x[2] === id);
    return u ? u[0] : null;
  }
  function achReward(kind, id) { return ACH.find((a) => (kind === 'title' ? a.title === id : a[kind] === id)); }
  // true if this content/cosmetic can be used right now
  function isUnlocked(kind, id) {
    if (kind === 'title') { if (!id) return true; const a = achReward('title', id); return !!(a && P.ach[a.id]) || hasItem(kind, id); }
    const lv = unlockLevel(kind, id);
    if (lv !== null && level() >= lv) return true;
    if (kind === 'emblem' || kind === 'color' || kind === 'accent' || kind === 'skin') { const a = achReward(kind, id); if ((a && P.ach[a.id]) || hasItem(kind, id)) return true; }
    if (P.unlockAll && ['mode', 'map', 'diff', 'size'].includes(kind)) return true;
    return lv === null && !achReward(kind, id) && !crateItem(kind, id); // content with no rule is always available
  }
  // what's needed to unlock something, as text
  function lockText(kind, id) {
    const lv = unlockLevel(kind, id);
    if (lv !== null) return `Reach level ${lv}`;
    const a = achReward(kind, id);
    if (a) return `Achievement: ${a.name}`;
    const it = crateItem(kind, id);
    return it ? `Found in crates (${RARITY[it.rarity].label})` : '';
  }
  function owned(kind) {
    const ids = new Set();
    for (const [lv, k, id] of UNLOCKS) if (k === kind && level() >= lv) ids.add(id);
    for (const a of ACH) if (P.ach[a.id] && a[kind]) ids.add(a[kind]);
    for (const it of ITEMS) if (it.kind === kind && P.items[it.id]) ids.add(it.v);
    return [...ids];
  }
  function allOf(kind) {
    const ids = new Set();
    for (const [, k, id] of UNLOCKS) if (k === kind) ids.add(id);
    for (const a of ACH) if (a[kind]) ids.add(a[kind]);
    for (const it of ITEMS) if (it.kind === kind) ids.add(it.v);
    return [...ids];
  }
  function colorHex(id) { return EXTRA_COLORS[id] ? EXTRA_COLORS[id][1] : id; }
  // colours the player may pick for their nation: the 8 standard ones + unlocked extras
  function nationColors() { return PLAYER_COLORS.concat(owned('color').map(colorHex)); }

  // ------------------------------------------------------------------ cosmetics
  function applyCosmetics() {
    if (typeof document === 'undefined') return;
    const key = isUnlocked('accent', P.cosmetics.accent) ? P.cosmetics.accent : 'cyan';
    const a = ACCENTS[key], st = document.documentElement.style;
    st.setProperty('--accent', a.a); st.setProperty('--accent-2', a.a2); st.setProperty('--acc-rgb', a.rgb);
    st.setProperty('--acc-hi', a.hi); st.setProperty('--acc-lo', a.lo); st.setProperty('--acc-pale', a.pale);
  }
  function setCosmetic(kind, id) {
    if (kind === 'title' ? !isUnlocked('title', id) : !isUnlocked(kind, id)) return false;
    P.cosmetics[kind] = kind === 'color' ? colorHex(id) : id;
    save(); applyCosmetics();
    return true;
  }
  function emblem() { return isUnlocked('emblem', P.cosmetics.emblem) ? P.cosmetics.emblem : 'star'; }
  function title() { return P.cosmetics.title && isUnlocked('title', P.cosmetics.title) ? P.cosmetics.title : ''; }
  function skin() { const k = P.cosmetics.skin || 'standard'; return isUnlocked('skin', k) ? k : 'standard'; }
  function setName(n) { n = String(n || '').trim().slice(0, 24); if (n) { P.name = n; save(); } }

  // ------------------------------------------------------------------ end of match
  const DIFF_N = { easy: 0, normal: 1, hard: 2, brutal: 3 };
  const DIFF_MULT = { easy: 0.6, normal: 1, hard: 1.4, brutal: 1.9 };

  function matchContext(g, surrendered) {
    const me = g.humanId, p = g.players[me];
    const ais = g.players.filter((x) => !x.isHuman && !x.rebel);
    const dn = ais.map((x) => DIFF_N[x.difficulty] || 0);
    return {
      won: !!(g.over && g.winners && g.winners.includes(me)), surrendered: !!surrendered, mode: g.mode, reason: g.winReason || '',
      time: g.time, nations: g.players.filter((x) => !x.rebel).length, ais: ais.length, maxDiff: Math.max(0, ...dn), minDiff: dn.length ? Math.min(...dn) : 0,
      real: ais.length >= 2 && Math.max(0, ...dn) >= 1, // a 'real' fight: 2+ AIs, at least one on Normal or harder
      diffs: ais.map((x) => x.difficulty), alliancesOn: g.cfg.alliances !== false, s: p.stats, unlockAll: P.unlockAll,
    };
  }

  function xpBreakdown(m) {
    const lines = [];
    const add = (label, v) => { v = Math.round(v); if (v) lines.push([label, v]); };
    const min = m.time / 60;
    add('Match played', min >= 1 ? 100 : 25);
    if (m.won) add('Victory', 400);
    add(`Time in command (${Math.floor(min)} min)`, Math.min(300, min * 10));
    add(`Enemies destroyed (${m.s.kills})`, Math.min(400, m.s.kills * 2));
    add(`Cities captured (${m.s.captured})`, Math.min(500, m.s.captured * 25));
    add(`Technologies (${m.s.researched})`, m.s.researched * 10);
    if (m.s.ascensions) add(`Ascensions (${m.s.ascensions})`, m.s.ascensions * 50);
    if (m.s.puppets) add(`Puppet states (${m.s.puppets})`, m.s.puppets * 60);
    const base = lines.reduce((a, l) => a + l[1], 0);
    const avg = m.diffs.length ? m.diffs.reduce((a, d) => a + (DIFF_MULT[d] || 1), 0) / m.diffs.length : 1;
    let mult = avg * (1 + 0.05 * Math.max(0, m.nations - 2));
    if (m.surrendered) mult *= 0.5;
    mult = Math.round(mult * 100) / 100;
    return { lines, base, mult, total: Math.round(base * mult) };
  }

  // Award XP, update career stats and check achievements. Returns a report for the end screen.
  function recordMatch(g, surrendered) {
    const m = matchContext(g, surrendered);
    const before = level(), xpBefore = P.xp;
    const xb = xpBreakdown(m);
    const t = P.stats;
    t.matches++; t.kills += m.s.kills; t.captured += m.s.captured; t.researched += m.s.researched; t.playTime += m.time;
    if (m.won) {
      t.wins++; t.streak++; t.bestStreak = Math.max(t.bestStreak, t.streak);
      t.winsByMode[m.mode] = (t.winsByMode[m.mode] || 0) + 1;
      for (const d of new Set(m.diffs)) t.winsByDiff[d] = (t.winsByDiff[d] || 0) + 1;
    } else { t.losses++; t.streak = 0; if (surrendered) t.surrenders++; }
    // daily streak, first win of the day, contracts and personal records
    const extra = typeof Retention !== 'undefined' ? Retention.onMatchEnd(m, xb.total) : null;
    P.xp += xb.total + (extra ? extra.total : 0);
    // achievements (career-level ones are checked after XP so "reach level N" can fire)
    const earned = [];
    for (let pass = 0; pass < 2; pass++) {
      for (const a of ACH) {
        if (P.ach[a.id]) continue;
        const ok = a.prog ? (() => { const [v, n] = a.prog(t); return v >= n; })() : a.check(m, t, level());
        if (ok) { P.ach[a.id] = Date.now(); P.xp += a.xp; earned.push(a); }
      }
    }
    const after = level();
    // supply crates: one per victory and per level gained; every 5th level gives an Elite crate instead
    const crates = { supply: (m.won ? 1 : 0) + (extra ? extra.crates.supply : 0), elite: extra ? extra.crates.elite : 0 };
    for (let l = before + 1; l <= after; l++) { if (l % 5 === 0) crates.elite++; else crates.supply++; }
    P.crates.supply += crates.supply; P.crates.elite += crates.elite;
    const newUnlocks = UNLOCKS.filter(([lv]) => lv > before && lv <= after).map(([lv, k, id]) => ({ lv, kind: k, id, label: unlockLabel(k, id) }));
    for (const a of earned) for (const k of ['title', 'emblem', 'color', 'accent', 'skin']) if (a[k]) newUnlocks.push({ lv: 0, kind: k, id: a[k], label: k === 'title' ? `Title “${a[k]}”` : unlockLabel(k, a[k]) });
    P.history.unshift({ at: Date.now(), mode: m.mode, won: m.won, surrendered: !!surrendered, time: Math.round(m.time), nations: m.nations, kills: m.s.kills, captured: m.s.captured, xp: P.xp - xpBefore });
    P.history.length = Math.min(P.history.length, 20);
    save();
    return { m, xb, extra, earned, xpGained: P.xp - xpBefore, xpBefore, before, after, newUnlocks, crates };
  }

  function levelProgress(xp = P.xp) {
    const l = levelOf(xp);
    if (l >= MAX_LEVEL) return { level: l, into: 0, need: 0, frac: 1 };
    const a = xpForLevel(l), b = xpForLevel(l + 1);
    return { level: l, into: xp - a, need: b - a, frac: (xp - a) / (b - a) };
  }

  // ------------------------------------------------------------------ supply crates (cosmetic loot)
  const RARITY = {
    common: { label: 'Common', color: '#b4c2d2', scrap: 10 },
    rare: { label: 'Rare', color: '#3c9dff', scrap: 25 },
    epic: { label: 'Epic', color: '#b45cff', scrap: 60 },
    legendary: { label: 'Legendary', color: '#ffb020', scrap: 150 },
  };
  const RAR_ORDER = ['common', 'rare', 'epic', 'legendary'];
  const CRATES = {
    supply: { label: 'Supply Crate', odds: { common: 65, rare: 25, epic: 8, legendary: 2 }, craft: 100 },
    elite: { label: 'Elite Crate', odds: { common: 0, rare: 60, epic: 30, legendary: 10 }, craft: 300 },
  };
  const PITY = 10; // at least one Epic or Legendary in every 10 crates
  const ITEMS = [];
  const addItems = (rarity, kind, list) => { for (const v of list) ITEMS.push({ id: kind + ':' + v, kind, v, rarity }); };
  addItems('common', 'emblem', ['xenite', 'credits', 'gear', 'build', 'range', 'repair']);
  addItems('common', 'title', ['Grunt', 'Rookie', 'Tactician', 'Quartermaster', 'Pathfinder', 'Sapper', 'Sentinel', 'Outrider']);
  addItems('rare', 'emblem', ['anchor', 'hexa', 'speed']);
  addItems('rare', 'title', ['Iron Fist', 'Night Owl', 'the Shadow', 'Vanguard', 'Hammer of War']);
  addItems('rare', 'color', ['teal', 'copper']);
  addItems('rare', 'accent', ['ice']);
  addItems('rare', 'skin', ['woodland', 'urban']);
  addItems('epic', 'emblem', ['flame', 'skull', 'wing', 'diamond']);
  addItems('epic', 'title', ['Stormbringer', 'the Relentless', 'Kingmaker', 'Iron Tide']);
  addItems('epic', 'color', ['royal', 'toxicg']);
  addItems('epic', 'accent', ['toxic', 'magenta']);
  addItems('epic', 'skin', ['tiger', 'neon', 'hazard']);
  addItems('legendary', 'emblem', ['crown', 'comet', 'atom']);
  addItems('legendary', 'title', ['Godslayer', 'the Eternal', 'Architect of Ruin']);
  addItems('legendary', 'color', ['aurum']);
  addItems('legendary', 'accent', ['inferno']);
  addItems('legendary', 'skin', ['gold', 'chrome', 'inferno']);
  function crateItem(kind, v) { return ITEMS.find((i) => i.kind === kind && i.v === v); }
  function hasItem(kind, v) { return !!(P.items && P.items[kind + ':' + v]); }
  function itemLabel(it) {
    if (it.kind === 'emblem') return (EMBLEM_LABEL[it.v] || it.v) + ' emblem';
    if (it.kind === 'title') return `Title “${it.v}”`;
    if (it.kind === 'color') return EXTRA_COLORS[it.v][0] + ' nation colour';
    if (it.kind === 'skin') return Models.SKINS[it.v].label + ' army skin';
    return ACCENTS[it.v].label + ' interface theme';
  }
  function rollRarity(type, rnd = Math.random) {
    const o = CRATES[type].odds;
    let r = rnd() * 100;
    for (const k of RAR_ORDER) { if (r < o[k]) return k; r -= o[k]; }
    return 'common';
  }
  const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length)];
  // open a crate: returns { item, dup, scrap, pity } or null if none left
  function openCrate(type) {
    if (!CRATES[type] || !(P.crates[type] > 0)) return null;
    P.crates[type]--; P.opened = (P.opened || 0) + 1;
    let rar = rollRarity(type), pity = false;
    if (rar === 'epic' || rar === 'legendary') P.pity = 0;
    else if ((P.pity || 0) + 1 >= PITY) { rar = Math.random() < 0.8 ? 'epic' : 'legendary'; P.pity = 0; pity = true; }
    else P.pity = (P.pity || 0) + 1;
    const item = pick(ITEMS.filter((i) => i.rarity === rar));
    const dup = !!P.items[item.id];
    const scrap = dup ? RARITY[rar].scrap : 0;
    if (dup) P.scrap += scrap; else P.items[item.id] = Date.now();
    save();
    return { item, dup, scrap, pity };
  }
  function craftCrate(type) {
    const c = CRATES[type];
    if (!c || P.scrap < c.craft) return false;
    P.scrap -= c.craft; P.crates[type]++;
    save();
    return true;
  }
  // random filler items for the opening reel (same odds as the crate, so the reel "feels" honest)
  function reelItems(type, n) { const out = []; for (let i = 0; i < n; i++) { const r = rollRarity(type); out.push(pick(ITEMS.filter((x) => x.rarity === r))); } return out; }

  return {
    RARITY, RAR_ORDER, CRATES, PITY, ITEMS, itemLabel, openCrate, craftCrate, reelItems, hasItem,
    load, save, reset, get profile() { return P; }, level, levelProgress, levelOf, xpForLevel, rankOf, MAX_LEVEL, RANKS,
    ACH, UNLOCKS, ACCENTS, EXTRA_COLORS, EMBLEM_LABEL, unlockLabel, isUnlocked, lockText, owned, allOf, colorHex, nationColors,
    setCosmetic, emblem, title, skin, setName, applyCosmetics, recordMatch, xpBreakdown, matchContext,
  };
})();
