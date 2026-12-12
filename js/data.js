'use strict';
// Static game definitions: terrain, units, buildings, cities, technologies, AI difficulty.

// Unit veterancy: units that rack up kills are promoted. [kills needed, name, bonus damage]
const VETERANCY = [[0, '', 0], [3, 'Veteran', 0.1], [7, 'Elite', 0.2], [15, 'Hero', 0.35]];

const T = { DEEP: 0, SHALLOW: 1, SAND: 2, GRASS: 3, FOREST: 4, HILL: 5, MOUNTAIN: 6, ROAD: 7, WASTE: 8, FORD: 9 };

const TERRAIN = [
  { key: 'deep', name: 'Deep Water', ground: 0, hover: 1.15, naval: 1, color: '#1b4a73', land: false },
  { key: 'shallow', name: 'Shallows', ground: 0, hover: 1.15, naval: 0.85, color: '#2f72a0', land: false },
  { key: 'sand', name: 'Sand', ground: 0.9, hover: 1, color: '#c6b37a', land: true },
  { key: 'grass', name: 'Grassland', ground: 1, hover: 1, color: '#4c7a3a', land: true },
  { key: 'forest', name: 'Forest', ground: 0.7, hover: 0.75, color: '#3b6431', land: true },
  { key: 'hill', name: 'Hills', ground: 0.8, hover: 0.85, color: '#7d7653', land: true },
  { key: 'mountain', name: 'Mountains', ground: 0, hover: 0, color: '#6c665f', land: true },
  { key: 'road', name: 'Road', ground: 1.35, hover: 1.2, color: '#8a8272', land: true },
  { key: 'waste', name: 'Wasteland', ground: 1, hover: 1, color: '#6a5e4b', land: true },
  // the only water ground units can wade through: a few crossings between land masses
  { key: 'ford', name: 'Ford', ground: 0.55, hover: 1.15, naval: 0.85, color: '#5f9a9c', land: false },
];

// Damage multipliers: weapon type -> armor class
const DMG = {
  bullet: { inf: 1.0, light: 0.7, heavy: 0.3, air: 0.75, bld: 0.35 },
  rocket: { inf: 0.45, light: 1.2, heavy: 1.5, air: 1.3, bld: 0.9 },
  cannon: { inf: 0.6, light: 1.15, heavy: 1.0, air: 0, bld: 1.1 },
  shell: { inf: 1.1, light: 0.9, heavy: 0.65, air: 0, bld: 1.5 },
  plasma: { inf: 1.0, light: 1.05, heavy: 1.15, air: 1.0, bld: 1.0 },
  orbital: { inf: 1, light: 1, heavy: 1, air: 1, bld: 1 },
  snipe: { inf: 1.25, light: 0.35, heavy: 0.1, air: 0, bld: 0.1 },
  naval: { inf: 0.8, light: 1.1, heavy: 1.15, air: 0.7, bld: 1.3 },
  torpedo: { inf: 0, light: 1.3, heavy: 1.5, air: 0, bld: 1.0 },
  mine: { inf: 0.3, light: 1.2, heavy: 1.2, air: 0, bld: 0.5 },
};

const ARMOR_NAMES = { inf: 'Infantry', light: 'Light', heavy: 'Heavy', air: 'Air', bld: 'Structure' };

const UNITS = {
  engineer: {
    name: 'Engineer', desc: 'Builds and repairs structures. Captures villages twice as fast as soldiers.',
    cost: { c: 50, x: 0 }, pop: 1, hp: 50, armor: 'inf', speed: 1.8, sight: 5, move: 'ground', radius: 6,
    capture: 2, buildTime: 10, producer: 'city', builder: true,
    builds: ['barracks', 'factory', 'hangar', 'harbor', 'hospital', 'lab', 'depot', 'radar', 'farm', 'extractor', 'goldmine', 'wall', 'gate', 'ramp', 'turret', 'cannonturret', 'samsite', 'plasmatower', 'mine', 'admin'],
  },
  rifleman: {
    name: 'Rifleman', desc: 'Cheap, versatile infantry. Good against infantry, can hit aircraft.',
    cost: { c: 60, x: 0 }, pop: 1, hp: 70, armor: 'inf', speed: 1.7, sight: 6, move: 'ground', radius: 6,
    capture: 1, buildTime: 8, producer: 'barracks',
    weapon: { type: 'bullet', proj: 'bullet', dmg: 7, range: 4.5, cd: 0.8, ground: true, air: true },
  },
  rocket: {
    name: 'Rocket Trooper', desc: 'Anti-armor infantry with guided rockets. Strong vs vehicles and aircraft.',
    cost: { c: 90, x: 15 }, pop: 1, hp: 60, armor: 'inf', speed: 1.5, sight: 6.5, move: 'ground', radius: 6,
    capture: 1, buildTime: 10, producer: 'barracks', tech: 'rocketry',
    weapon: { type: 'rocket', proj: 'rocket', dmg: 26, range: 5.5, cd: 2.2, ground: true, air: true },
  },
  exo: {
    name: 'Exo Trooper', desc: 'Power-armored soldier with a plasma rifle. Tough and deadly.',
    cost: { c: 140, x: 40 }, pop: 2, hp: 230, armor: 'light', speed: 2.0, sight: 7, move: 'ground', radius: 7,
    capture: 1.5, buildTime: 14, producer: 'barracks', tech: 'exo',
    weapon: { type: 'plasma', proj: 'plasma', dmg: 15, range: 4.5, cd: 0.7, ground: true, air: true },
  },
  buggy: {
    name: 'Recon Buggy', desc: 'Fast scout with a machine gun. Great sight range.',
    cost: { c: 80, x: 0 }, pop: 1, hp: 120, armor: 'light', speed: 3.6, sight: 9, move: 'ground', radius: 8,
    capture: 0.5, buildTime: 9, producer: 'factory',
    weapon: { type: 'bullet', proj: 'bullet', dmg: 6, range: 4, cd: 0.35, ground: true, air: true },
  },
  tank: {
    name: 'Battle Tank', desc: 'Main battle tank. Heavy armor and a powerful cannon. Cannot hit aircraft.',
    cost: { c: 200, x: 30 }, pop: 3, hp: 450, armor: 'heavy', speed: 1.6, sight: 7, move: 'ground', radius: 11,
    capture: 0.5, buildTime: 18, producer: 'factory', tech: 'armor', turret: true,
    weapon: { type: 'cannon', proj: 'cannon', dmg: 46, range: 5.5, cd: 2.0, ground: true, air: false },
  },
  artillery: {
    name: 'Artillery', desc: 'Long-range howitzer with splash damage. Fragile and has a minimum range.',
    cost: { c: 220, x: 50 }, pop: 3, hp: 170, armor: 'light', speed: 1.2, sight: 6, move: 'ground', radius: 10,
    capture: 0, buildTime: 20, producer: 'factory', tech: 'artillery', turret: true,
    weapon: { type: 'shell', proj: 'shell', dmg: 60, range: 11, minRange: 3, cd: 4.5, splash: 1.3, ground: true, air: false },
  },
  hovertank: {
    name: 'Hover Tank', desc: 'Anti-gravity tank with plasma cannons. Crosses water at speed.',
    cost: { c: 260, x: 70 }, pop: 3, hp: 330, armor: 'heavy', speed: 2.5, sight: 7, move: 'hover', radius: 11,
    capture: 0.5, buildTime: 20, producer: 'factory', tech: 'hover', turret: true,
    weapon: { type: 'plasma', proj: 'plasma', dmg: 32, range: 5.5, cd: 1.4, ground: true, air: false },
  },
  titan: {
    name: 'Titan Walker', desc: 'Colossal war mech. Devastating plasma cannons hit ground and air.',
    cost: { c: 650, x: 220 }, pop: 8, hp: 2400, armor: 'heavy', speed: 1.0, sight: 9, move: 'ground', radius: 18,
    capture: 1, buildTime: 45, producer: 'factory', tech: 'titan', turret: true,
    weapon: { type: 'plasma', proj: 'plasma', dmg: 95, range: 7, cd: 2.4, splash: 1.0, ground: true, air: true },
  },
  drone: {
    name: 'Strike Drone', desc: 'Fast, cheap aircraft. Flies over any terrain.',
    cost: { c: 120, x: 30 }, pop: 1, hp: 90, armor: 'air', speed: 4.2, sight: 8, move: 'air', radius: 7,
    capture: 0, buildTime: 10, producer: 'hangar', tech: 'aerospace',
    weapon: { type: 'bullet', proj: 'bullet', dmg: 8, range: 3.5, cd: 0.5, ground: true, air: true },
  },
  gunship: {
    name: 'Gunship', desc: 'Heavy attack aircraft firing rocket salvos.',
    cost: { c: 300, x: 90 }, pop: 3, hp: 400, armor: 'air', speed: 2.6, sight: 8, move: 'air', radius: 13,
    capture: 0, buildTime: 22, producer: 'hangar', tech: 'gunship',
    weapon: { type: 'rocket', proj: 'rocket', dmg: 34, range: 5, cd: 1.6, ground: true, air: true },
  },
  // ---- added infantry
  scout: {
    name: 'Scout', desc: 'Fast, cheap infantry with long sight. Great for finding villages and spotting enemies.',
    cost: { c: 40, x: 0 }, pop: 1, hp: 45, armor: 'inf', speed: 2.6, sight: 10, move: 'ground', radius: 6,
    capture: 1, buildTime: 6, producer: 'barracks',
    weapon: { type: 'bullet', proj: 'bullet', dmg: 4, range: 3.5, cd: 0.6, ground: true, air: true },
  },
  gunner: {
    name: 'Gunner', desc: 'Heavy machine gunner. Shreds infantry.',
    cost: { c: 85, x: 0 }, pop: 1, hp: 95, armor: 'inf', speed: 1.4, sight: 6.5, move: 'ground', radius: 6.5,
    capture: 1, buildTime: 9, producer: 'barracks',
    weapon: { type: 'bullet', proj: 'bullet', dmg: 5, range: 5, cd: 0.25, ground: true, air: true },
  },
  sniper: {
    name: 'Sniper', desc: 'Very long range. One or two shots kill infantry, but useless against armor.',
    cost: { c: 110, x: 10 }, pop: 1, hp: 50, armor: 'inf', speed: 1.5, sight: 9.5, move: 'ground', radius: 6,
    capture: 1, buildTime: 12, producer: 'barracks',
    weapon: { type: 'snipe', proj: 'bullet', sound: 'sniper', dmg: 48, range: 8.5, cd: 3, ground: true, air: false },
  },
  medic: {
    name: 'Medic', desc: 'Heals nearby friendly infantry. Trained at the Hospital.',
    cost: { c: 70, x: 0 }, pop: 1, hp: 60, armor: 'inf', speed: 1.8, sight: 6, move: 'ground', radius: 6,
    capture: 1, buildTime: 9, producer: 'hospital', heal: { rate: 8, range: 3.5, inf: true },
  },
  // ---- added vehicles
  lighttank: {
    name: 'Light Tank', desc: 'Fast, cheap tank. Good for raids and early fights.',
    cost: { c: 130, x: 10 }, pop: 2, hp: 260, armor: 'light', speed: 2.4, sight: 7, move: 'ground', radius: 9,
    capture: 0.5, buildTime: 12, producer: 'factory', turret: true,
    weapon: { type: 'cannon', proj: 'cannon', dmg: 22, range: 5, cd: 1.2, ground: true, air: false },
  },
  transporter: {
    name: 'Transporter', desc: 'Armored carrier. Carries up to 6 infantry. Right-click it with infantry to board.',
    cost: { c: 120, x: 0 }, pop: 2, hp: 320, armor: 'light', speed: 2.4, sight: 7, move: 'ground', radius: 10,
    capture: 0, buildTime: 12, producer: 'factory', cargo: { cap: 6, carries: 'inf' },
    weapon: { type: 'bullet', proj: 'bullet', dmg: 5, range: 4, cd: 0.4, ground: true, air: true },
  },
  missiletruck: {
    name: 'Missile Truck', desc: 'Long-range guided missiles with splash. Hits ground and air.',
    cost: { c: 240, x: 60 }, pop: 3, hp: 200, armor: 'light', speed: 1.6, sight: 7, move: 'ground', radius: 10,
    capture: 0, buildTime: 18, producer: 'factory', tech: 'rocketry', turret: true,
    weapon: { type: 'rocket', proj: 'rocket', dmg: 40, range: 9, minRange: 2, cd: 3.5, splash: 0.8, ground: true, air: true },
  },
  chopper: {
    name: 'Transport Helicopter', desc: 'Flies up to 4 infantry over water and mountains. Unarmed.',
    cost: { c: 200, x: 40 }, pop: 2, hp: 260, armor: 'air', speed: 3.2, sight: 8, move: 'air', radius: 13,
    capture: 0, buildTime: 16, producer: 'hangar', tech: 'aerospace', cargo: { cap: 4, carries: 'inf' },
  },
  // ---- naval (built at the Harbor)
  builderboat: {
    name: 'Builder Boat', desc: 'Builds Offshore Oil Rigs and Naval Mines on the water.',
    cost: { c: 80, x: 0 }, pop: 1, hp: 140, armor: 'light', speed: 2.4, sight: 6, move: 'naval', radius: 10,
    capture: 0, buildTime: 10, producer: 'harbor', builder: true, builds: ['oilrig', 'navalmine'],
  },
  speedboat: {
    name: 'Speedboat', desc: 'Fast patrol boat with a machine gun.',
    cost: { c: 110, x: 0 }, pop: 1, hp: 170, armor: 'light', speed: 4.0, sight: 9, move: 'naval', radius: 10,
    capture: 0, buildTime: 10, producer: 'harbor',
    weapon: { type: 'bullet', proj: 'bullet', dmg: 7, range: 4.5, cd: 0.35, ground: true, air: true },
  },
  barge: {
    name: 'Barge', desc: 'Naval transport. Carries up to 10 population of ground units across water.',
    cost: { c: 140, x: 0 }, pop: 2, hp: 480, armor: 'heavy', speed: 1.8, sight: 6, move: 'naval', radius: 14,
    capture: 0, buildTime: 14, producer: 'harbor', cargo: { cap: 10, carries: 'ground' },
  },
  destroyer: {
    name: 'Destroyer', desc: 'Warship with a long-range naval gun. Bombards the coast and detects submarines.',
    cost: { c: 380, x: 100 }, pop: 4, hp: 1100, armor: 'heavy', speed: 2.0, sight: 9, move: 'naval', radius: 18,
    capture: 0, buildTime: 28, producer: 'harbor', tech: 'naval', turret: true, detector: true,
    weapon: { type: 'naval', proj: 'cannon', dmg: 48, range: 8, cd: 1.8, ground: true, air: true },
  },
  submarine: {
    name: 'Submarine', desc: 'Stealthy: enemies only see it up close (Destroyers spot it from afar). Torpedoes ships and coastal buildings.',
    cost: { c: 300, x: 90 }, pop: 3, hp: 500, armor: 'heavy', speed: 2.2, sight: 7, move: 'naval', radius: 14,
    capture: 0, buildTime: 24, producer: 'harbor', tech: 'naval', stealth: true,
    weapon: { type: 'torpedo', proj: 'torpedo', sound: 'torpedo', dmg: 70, range: 5, cd: 2.5, ground: true, air: false, navalOnly: true },
  },
};

const BUILDINGS = {
  city: {
    name: 'City', desc: 'Generates credits, claims territory and supports population.', size: 2, hp: 800,
    sight: 7, produces: ['engineer'], cost: { c: 0, x: 0 },
  },
  barracks: {
    name: 'Barracks', desc: 'Trains infantry.', cost: { c: 150, x: 0 }, hp: 900, size: 2, buildTime: 20,
    sight: 6, produces: ['rifleman', 'scout', 'gunner', 'rocket', 'sniper', 'exo'],
  },
  factory: {
    name: 'War Factory', desc: 'Builds ground and hover vehicles.', cost: { c: 250, x: 40 }, hp: 1300, size: 2,
    buildTime: 30, sight: 6, produces: ['buggy', 'lighttank', 'transporter', 'tank', 'missiletruck', 'artillery', 'hovertank', 'titan'],
  },
  hangar: {
    name: 'Hangar', desc: 'Builds aircraft.', cost: { c: 300, x: 80 }, hp: 1000, size: 2, buildTime: 30,
    sight: 7, produces: ['drone', 'chopper', 'gunship'], tech: 'aerospace',
  },
  extractor: {
    name: 'Xenite Extractor', desc: 'Built on a Xenite deposit inside your territory. Produces Xenite.',
    cost: { c: 100, x: 0 }, hp: 500, size: 1, buildTime: 15, sight: 4, onDeposit: 'xen', incX: 0.7, needsTerritory: true,
  },
  lab: {
    name: 'Research Lab', desc: 'Researches new technologies.', cost: { c: 200, x: 40 }, hp: 800, size: 2,
    buildTime: 25, sight: 6, research: true,
  },
  depot: {
    name: 'Supply Depot', desc: '+8 population capacity.', cost: { c: 100, x: 0 }, hp: 600, size: 2,
    buildTime: 15, sight: 5, popCap: 8,
  },
  turret: {
    name: 'Defense Turret', desc: 'Automated machine-gun turret. Hits ground and air.', cost: { c: 150, x: 0 },
    hp: 700, size: 1, buildTime: 15, sight: 7,
    weapon: { type: 'bullet', proj: 'bullet', dmg: 10, range: 6, cd: 0.5, ground: true, air: true },
  },
  plasmatower: {
    name: 'Plasma Spire', desc: 'Advanced defense tower firing heavy plasma bolts.', cost: { c: 300, x: 120 },
    hp: 1100, size: 1, buildTime: 25, sight: 8, tech: 'plasma',
    weapon: { type: 'plasma', proj: 'plasma', dmg: 42, range: 7, cd: 1.3, ground: true, air: true },
  },
  radar: {
    name: 'Radar Array', desc: 'Huge sight radius. Essential in Fog of War.', cost: { c: 150, x: 30 }, hp: 600,
    size: 2, buildTime: 20, sight: 16,
  },
  harbor: {
    name: 'Harbor', desc: 'Builds ships. Must be built on the coast, next to water.', cost: { c: 200, x: 0 }, hp: 1200,
    size: 2, buildTime: 25, sight: 7, coastal: true, produces: ['builderboat', 'speedboat', 'barge', 'destroyer', 'submarine'],
  },
  hospital: {
    name: 'Hospital', desc: 'Heals nearby units over time and trains Medics.', cost: { c: 180, x: 20 }, hp: 900,
    size: 2, buildTime: 22, sight: 6, produces: ['medic'], healAura: { range: 5, rate: 0.03 },
  },
  farm: {
    name: 'Farm', desc: 'Cheap steady credits (+0.8/s) while inside your borders.', cost: { c: 75, x: 0 }, hp: 350,
    size: 2, buildTime: 10, sight: 3, incC: 0.8, needsTerritory: true,
  },
  goldmine: {
    name: 'Gold Mine', desc: 'Built on a gold deposit inside your borders. +1.6 credits/s.', cost: { c: 150, x: 0 }, hp: 600,
    size: 1, buildTime: 18, sight: 4, onDeposit: 'gold', incC: 1.6, needsTerritory: true,
  },
  oilrig: {
    name: 'Offshore Oil Rig', desc: 'Built by a Builder Boat on an offshore deposit. +1 xenite/s — no borders needed.', cost: { c: 150, x: 0 }, hp: 700,
    size: 1, buildTime: 20, sight: 5, onDeposit: 'sea', onWater: true, incX: 1.0,
  },
  wall: {
    name: 'Wall', desc: 'Blocks all movement. Drag to build a line. Enemies must destroy it to pass.', cost: { c: 15, x: 0 }, hp: 600,
    size: 1, buildTime: 3, sight: 2, wall: true, line: true,
  },
  gate: {
    name: 'Gate', desc: 'Part of a wall that lets you and your allies through, but blocks enemies.', cost: { c: 40, x: 0 }, hp: 800,
    size: 1, buildTime: 6, sight: 3, wall: true, gate: true,
  },
  admin: {
    name: 'Administration Center', desc: 'Nation rules only. A regional seat of government: each one lets you hold 3 more cities before overextension, calms the unrest of cities within 10 tiles, and counts like your capital for distance unrest. Must be at least 12 tiles from your capital and other Administration Centers.',
    cost: { c: 300, x: 60 }, hp: 1200, size: 2, buildTime: 30, sight: 6, admin: true, nation: true,
  },
  ramp: {
    name: 'Ramp', desc: 'Cheap stairs up onto your walls. Build it next to a wall and it turns to face it. Infantry on walls shoot further and take less damage.',
    cost: { c: 20, x: 0 }, hp: 350, size: 1, buildTime: 3, sight: 2, ramp: true,
  },
  cannonturret: {
    name: 'Cannon Turret', desc: 'Anti-tank turret. Heavy cannon, ground targets only.', cost: { c: 200, x: 20 },
    hp: 900, size: 1, buildTime: 18, sight: 7,
    weapon: { type: 'cannon', proj: 'cannon', dmg: 40, range: 6.5, cd: 1.8, ground: true, air: false },
  },
  samsite: {
    name: 'Missile Defense', desc: 'Long-range anti-air missiles. Only shoots aircraft.', cost: { c: 220, x: 40 },
    hp: 700, size: 1, buildTime: 18, sight: 9, tech: 'rocketry',
    weapon: { type: 'rocket', proj: 'rocket', dmg: 36, range: 9, cd: 1.6, ground: false, air: true },
  },
  mine: {
    name: 'Anti-Tank Mine', desc: 'Hidden from enemies. Explodes under enemy vehicles. Can be placed anywhere on land.', cost: { c: 40, x: 0 },
    hp: 60, size: 1, buildTime: 4, sight: 1, mine: 'land', mineDmg: 260,
  },
  navalmine: {
    name: 'Naval Mine', desc: 'Hidden from enemies. Explodes when an enemy ship comes close. Built by Builder Boats.', cost: { c: 60, x: 0 },
    hp: 80, size: 1, buildTime: 5, sight: 1, mine: 'sea', mineDmg: 320, onWater: true,
  },
};


const CITY = {
  levels: [
    null,
    { hp: 800, income: 2.0, pop: 6, radius: 3 },
    { hp: 1300, income: 3.5, pop: 10, radius: 4, cost: { c: 200, x: 0 }, time: 20 },
    { hp: 1800, income: 5.0, pop: 14, radius: 5, cost: { c: 400, x: 50 }, time: 25 },
    { hp: 2400, income: 6.5, pop: 18, radius: 6, cost: { c: 700, x: 150 }, time: 30, tech: 'urban' },
    { hp: 3000, income: 8.0, pop: 22, radius: 7, cost: { c: 1100, x: 300 }, time: 35, tech: 'urban' },
  ],
  capitalIncome: 2, capitalPop: 6, xenPerLevel: 0.12, villageHp: 400, maxLevel: 5,
  weapon: { type: 'bullet', proj: 'bullet', dmg: 6, range: 6, cd: 0.6, ground: true, air: true },
};

const TECHS = {
  rocketry: { name: 'Rocketry', tier: 1, cost: { c: 150, x: 0 }, time: 30, req: [], desc: 'Unlocks Rocket Troopers.' },
  armor: { name: 'Armored Warfare', tier: 1, cost: { c: 200, x: 50 }, time: 40, req: [], desc: 'Unlocks Battle Tanks.' },
  logistics: { name: 'Logistics', tier: 1, cost: { c: 200, x: 40 }, time: 35, req: [], desc: 'Ground units +15% speed. +10 population cap.' },
  fortify: { name: 'Fortifications', tier: 1, cost: { c: 150, x: 50 }, time: 30, req: [], desc: 'Buildings and cities +40% HP. Turrets +1.5 range.' },
  urban: { name: 'Urban Planning', tier: 1, cost: { c: 250, x: 60 }, time: 40, req: [], desc: 'Cities can grow to level 4 and 5. +10% city income.' },
  artillery: { name: 'Ballistics', tier: 2, cost: { c: 250, x: 80 }, time: 45, req: ['armor'], desc: 'Unlocks Artillery.' },
  aerospace: { name: 'Aerospace', tier: 2, cost: { c: 300, x: 100 }, time: 50, req: ['logistics'], desc: 'Unlocks the Hangar and Strike Drones.' },
  exo: { name: 'Exoskeletons', tier: 2, cost: { c: 250, x: 100 }, time: 45, req: ['rocketry'], desc: 'Unlocks Exo Troopers.' },
  plasma: { name: 'Plasma Weapons', tier: 3, cost: { c: 400, x: 150 }, time: 60, req: ['exo'], desc: '+15% damage for all units and defenses. Unlocks Plasma Spire.' },
  gunship: { name: 'Gunships', tier: 3, cost: { c: 350, x: 120 }, time: 50, req: ['aerospace'], desc: 'Unlocks Gunships.' },
  hover: { name: 'Hover Drives', tier: 3, cost: { c: 350, x: 150 }, time: 55, req: ['armor', 'plasma'], desc: 'Unlocks Hover Tanks, which cross water.' },
  nanite: { name: 'Nanite Repair', tier: 3, cost: { c: 400, x: 200 }, time: 60, req: ['plasma'], desc: 'Units and buildings self-repair out of combat.' },
  titan: { name: 'Titan Project', tier: 4, cost: { c: 600, x: 300 }, time: 80, req: ['hover', 'nanite'], desc: 'Unlocks the Titan Walker.' },
  administration: { name: 'Administration', tier: 2, cost: { c: 250, x: 80 }, time: 45, req: ['urban'], nation: true, desc: 'Nation rules: hold 4 more cities before overextension, and distance from your capital stirs only half as much unrest.' },
  naval: { name: 'Naval Warfare', tier: 2, cost: { c: 250, x: 80 }, time: 45, req: [], desc: 'Unlocks Destroyers and Submarines.' },
  orbital: { name: 'Orbital Strike', tier: 4, cost: { c: 700, x: 350 }, time: 90, req: ['gunship', 'plasma'], desc: 'Call down an orbital bombardment every 120 seconds.' },
};

const ORBITAL = { cooldown: 120, delay: 2.5, radius: 3.2, dmg: 450 };

const AI_DIFF = {
  easy: { label: 'Easy', think: 2.0, income: 0.7, minArmy: 10, attackRatio: 1.6, expansions: 1, aggression: 0.5, reserve: 250, orbital: false },
  normal: { label: 'Normal', think: 1.2, income: 1.0, minArmy: 8, attackRatio: 1.2, expansions: 2, aggression: 0.8, reserve: 150, orbital: true },
  hard: { label: 'Hard', think: 0.7, income: 1.2, minArmy: 7, attackRatio: 1.0, expansions: 3, aggression: 1.0, reserve: 100, orbital: true },
  brutal: { label: 'Brutal', think: 0.5, income: 1.6, minArmy: 6, attackRatio: 0.9, expansions: 4, aggression: 1.2, reserve: 80, orbital: true },
};

const START_RES = { low: { c: 300, x: 50 }, normal: { c: 600, x: 150 }, high: { c: 1500, x: 400 } };

const PLAYER_COLORS = ['#3d8bff', '#ff4d4d', '#3ddc84', '#ffd23d', '#b061ff', '#ff8c2e', '#2ee6e6', '#ff5fb4'];
// nations that break away mid-game (Nation rules)
const REBEL_COLORS = ['#c28a4a', '#a6d63a', '#eef0f2'];
const COLOR_NAMES = ['Blue', 'Red', 'Green', 'Yellow', 'Purple', 'Orange', 'Cyan', 'Pink'];
const NEUTRAL_COLOR = '#9aa0a6';

const FACTION_NAMES = ['Iron Coalition', 'Nova Directive', 'Crimson Pact', 'Azure Syndicate', 'Obsidian Order',
  'Solar Union', 'Verdant Accord', 'Titan League', 'Helix Republic', 'Onyx Dominion', 'Aurora Collective',
  'Vanguard Federation', 'Cobalt Alliance', 'Ember Concord'];

const CITY_NAMES = ['Neo Valis', 'Port Kessel', 'Arcadia', 'Ironhold', 'New Tycho', 'Sable Point', 'Vantor',
  'Cobalt Bay', 'Helios', 'Kepler Ridge', 'Redstone', 'Ostrava', 'Nimbus', 'Fort Arden', 'Lumen', 'Cascade',
  'Ember Falls', 'Polaris', 'Halcyon', 'Brightwater', 'Marrow', 'Delta Prime', 'Grayhaven', 'Quasar',
  'Stonegate', 'Veridian', 'Westmarch', 'Zenith', 'Echo Station', 'Frontier', 'Juno', 'Kairos', 'Lyra',
  'Meridian', 'Orion', 'Pinecrest', 'Radiant', 'Sentinel', 'Thule', 'Umbra', 'Vesper', 'Wolfden', 'Yarrow',
  'Zephyr', 'Altamira', 'Bastion', 'Corvus', 'Dunmore', 'Eastwatch', 'Ferro', 'Gallia', 'Harbor Nine',
  'Ion Gate', 'Jadeport', 'Kronos', 'Lowmarsh', 'Mirage', 'Northpoint', 'Obelisk', 'Pyre', 'Quillon',
  'Rook', 'Solace', 'Tarsis', 'Uplink', 'Vale', 'Warden', 'Xeno Hub', 'Ysolde', 'Zircon', 'Aegis',
  'Blackwell', 'Cinder', 'Dawnfield', 'Elara', 'Fathom', 'Glimmer', 'Hollow Peak', 'Ingot', 'Jericho',
  'Kestrel', 'Lantern', 'Monolith', 'Nexus', 'Outpost Six', 'Prism', 'Rift', 'Spire', 'Tundra', 'Vector'];

const MODES = {
  conquest: { name: 'Conquest', desc: 'Capture or destroy every rival city. The last nation (or alliance) standing wins.' },
  territory: { name: 'Territory', desc: 'Control a share of the map\'s land (with your allies) and hold it for 60 seconds.' },
  fog: { name: 'Fog of War', desc: 'Conquest under fog of war. You only see what your forces and allies see.' },
  domination: { name: 'Domination', desc: 'Every capital is a Core with extra armor. Destroy a rival\'s Core and their nation falls.' },
};

