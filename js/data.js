'use strict';
// Static game definitions: terrain, units, buildings, cities, technologies, AI difficulty.

const T = { DEEP: 0, SHALLOW: 1, SAND: 2, GRASS: 3, FOREST: 4, HILL: 5, MOUNTAIN: 6, ROAD: 7, WASTE: 8 };

const TERRAIN = [
  { key: 'deep', name: 'Deep Water', ground: 0, hover: 1.15, color: '#1b4a73', land: false },
  { key: 'shallow', name: 'Shallows', ground: 0.55, hover: 1.15, color: '#2f72a0', land: false },
  { key: 'sand', name: 'Sand', ground: 0.9, hover: 1, color: '#c6b37a', land: true },
  { key: 'grass', name: 'Grassland', ground: 1, hover: 1, color: '#4c7a3a', land: true },
  { key: 'forest', name: 'Forest', ground: 0.7, hover: 0.75, color: '#3b6431', land: true },
  { key: 'hill', name: 'Hills', ground: 0.8, hover: 0.85, color: '#7d7653', land: true },
  { key: 'mountain', name: 'Mountains', ground: 0, hover: 0, color: '#6c665f', land: true },
  { key: 'road', name: 'Road', ground: 1.35, hover: 1.2, color: '#8a8272', land: true },
  { key: 'waste', name: 'Wasteland', ground: 1, hover: 1, color: '#6a5e4b', land: true },
];

// Damage multipliers: weapon type -> armor class
const DMG = {
  bullet: { inf: 1.0, light: 0.7, heavy: 0.3, air: 0.75, bld: 0.35 },
  rocket: { inf: 0.45, light: 1.2, heavy: 1.5, air: 1.3, bld: 0.9 },
  cannon: { inf: 0.6, light: 1.15, heavy: 1.0, air: 0, bld: 1.1 },
  shell: { inf: 1.1, light: 0.9, heavy: 0.65, air: 0, bld: 1.5 },
  plasma: { inf: 1.0, light: 1.05, heavy: 1.15, air: 1.0, bld: 1.0 },
  orbital: { inf: 1, light: 1, heavy: 1, air: 1, bld: 1 },
};

const ARMOR_NAMES = { inf: 'Infantry', light: 'Light', heavy: 'Heavy', air: 'Air', bld: 'Structure' };

const UNITS = {
  engineer: {
    name: 'Engineer', desc: 'Builds and repairs structures. Captures villages twice as fast as soldiers.',
    cost: { c: 50, x: 0 }, pop: 1, hp: 50, armor: 'inf', speed: 1.8, sight: 5, move: 'ground', radius: 6,
    capture: 2, buildTime: 10, producer: 'city', builder: true,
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
};

const BUILDINGS = {
  city: {
    name: 'City', desc: 'Generates credits, claims territory and supports population.', size: 2, hp: 800,
    sight: 7, produces: ['engineer'], cost: { c: 0, x: 0 },
  },
  barracks: {
    name: 'Barracks', desc: 'Trains infantry.', cost: { c: 150, x: 0 }, hp: 900, size: 2, buildTime: 20,
    sight: 6, produces: ['rifleman', 'rocket', 'exo'],
  },
  factory: {
    name: 'War Factory', desc: 'Builds ground and hover vehicles.', cost: { c: 250, x: 40 }, hp: 1300, size: 2,
    buildTime: 30, sight: 6, produces: ['buggy', 'tank', 'artillery', 'hovertank', 'titan'],
  },
  hangar: {
    name: 'Hangar', desc: 'Builds aircraft.', cost: { c: 300, x: 80 }, hp: 1000, size: 2, buildTime: 30,
    sight: 7, produces: ['drone', 'gunship'], tech: 'aerospace',
  },
  extractor: {
    name: 'Xenite Extractor', desc: 'Built on a Xenite deposit inside your territory. Produces Xenite.',
    cost: { c: 100, x: 0 }, hp: 500, size: 1, buildTime: 15, sight: 4, onDeposit: true, xen: 0.7,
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
};

const BUILD_MENU = ['barracks', 'factory', 'hangar', 'lab', 'extractor', 'depot', 'turret', 'plasmatower', 'radar'];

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
};

const CARD_KEYS = ['Q', 'W', 'E', 'R', 'T', 'A', 'S', 'D', 'F', 'G', 'Z', 'X', 'C', 'V', 'B'];
