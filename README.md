# GSCD — Glory, Supremacy, Conquest, Domination

A 3D real-time strategy game for up to 8 nations, playable in the browser. It mixes modern and sci-fi warfare,
Polytopia-style cities, territory and diplomacy, and Mini Empires-style city capturing.

The world is rendered in 3D with [Three.js](https://threejs.org) (vendored in `vendor/`, so it works offline). You get heightmap
terrain with mountains, coastlines and forests, low-poly units and buildings, real-time shadows, particle effects,
and shader-based fog of war.

## Play

Open `index.html` in a modern browser with WebGL. There's no build step, no install, and no server required.
(Fonts load from Google Fonts when online; the game falls back to system fonts offline.)

- **Quick Battle**: a random medium map, you vs 3 AI nations.
- **New Game**: pick the mode, the map, up to 7 AI opponents (Easy / Normal / Hard / Brutal) and the rules.

## Game modes

| Mode | Goal |
|---|---|
| **Conquest** | Capture every rival city. The last nation, or the last alliance, standing wins. |
| **Territory** | Your coalition must control a share of the land (40–75%) and hold it for 60 seconds. |
| **Fog of War** | Conquest, but you only see what your units, buildings and allies see. |

## Core concepts

- **Cities** generate Credits, support population and claim territory. You can grow them to level 5 for more income, a bigger radius, more HP and defensive guns.
- **Villages** (grey) are neutral. Walk ground units next to one to capture it. Engineers capture twice as fast.
- **Enemy cities** must first be bombarded below 25% HP. Then infantry can walk in and capture them.
- **Territory**: you can only build inside your borders. Xenite Extractors only produce while their deposit is inside your territory.
- **Resources**: Credits come from cities and from trade with your treaty partners. Xenite comes from extractors, plus a trickle from cities.
- **Diplomacy** (F3) covers War, Neutral, Peace and Alliance:
  - Every peace treaty or alliance adds +0.6 credits/s of trade income.
  - Allies share vision and win together.
  - Breaking a treaty lowers every nation's opinion of you.
  - AI nations remember damage, captured cities and tributes, and propose treaties or declare war based on their opinion and relative strength.
- **Research** (F2) has a 14-technology tree over 4 tiers. It unlocks rockets, tanks, artillery, drones, exo-troopers, plasma weapons, hover tanks, gunships, nanite repair, Titan Walkers and Orbital Strikes.

## Units

| Infantry (Barracks) | Vehicles (War Factory) | Aircraft (Hangar) |
|---|---|---|
| Rifleman, Rocket Trooper, Exo Trooper | Recon Buggy, Battle Tank, Artillery, Hover Tank, Titan Walker | Strike Drone, Gunship |

Engineers are trained at cities. Weapon types (bullet, rocket, cannon, shell, plasma) deal different damage
against infantry, light, heavy, air and structure armor.

## Maps

There are five handmade maps, plus a procedural generator with four sizes (80–176 tiles) and four terrain styles.

| Map | Players | Description |
|---|---|---|
| Crossroads | 4 | Four quadrants split by rivers, joined by bridges |
| Twin Rivers | 6 | Two meandering rivers around a rich central valley |
| The Ring | 8 | A mountain fortress whose central crater holds rich deposits |
| Archipelago | 8 | Islands linked by shallow fords; hover tanks and aircraft dominate |
| Highlands | 6 | Six valleys walled by mountain ridges with narrow passes |

The procedural terrain styles are Continents, Lakes, Highlands and Islands.

## Controls

| Input | Action |
|---|---|
| Left click / drag | Select / box-select |
| Right click | Move, attack, capture, repair, or set the rally point |
| Double-click / Ctrl+click | Select all units of that type on screen |
| `Q W E R T` / `A S D F G` / `Z X C V B` | Command card buttons |
| `A` + click | Attack-move |
| `Ctrl+1-9`, `1-9` | Set / recall a control group (double-tap to jump the camera to it) |
| Arrows, screen edges, middle-drag | Scroll |
| Mouse wheel | Zoom |
| `[` `]`, PgUp/PgDn, Shift+middle-drag | Rotate the camera (`Backspace` resets) |
| `Space` / `H` / `Tab` | Last alert / capital / select army |
| `F2` / `F3` / `F10` / `P` | Research / Diplomacy / Menu / Pause |

## Code layout

```
index.html        page shell
css/style.css     UI styles
js/util.js        RNG, noise, heap, spatial hash, colors
js/data.js        all unit, building, tech, terrain and AI definitions (tweak balance here)
js/map.js         handmade maps + procedural generator + connectivity fixing
js/path.js        A* pathfinding with path smoothing
js/diplomacy.js   relations, opinions, proposals, tribute
js/game.js        simulation: combat, economy, territory, capture, fog, victory
js/ai.js          computer opponents (economy, expansion, attacks, diplomacy)
vendor/three.min.js  Three.js r149 (MIT)
js/models.js      low-poly 3D models built from merged primitives
js/render3d.js    WebGL renderer: terrain, water, props, units, particles, fog shader, overlay labels, minimap
js/sprites.js     2D vector icons for the command card and panels
js/sound.js       WebAudio-synthesized sound effects
js/ui.js          menus, HUD, command card, panels
js/input.js       mouse/keyboard handling
js/main.js        boot and main loop
tools/sim.js      headless all-AI simulation for testing and balancing
```

The simulation in `js/game.js` never touches the DOM, so you can run whole AI-vs-AI games in Node:

```bash
node tools/sim.js 15 8 ring conquest
```

The arguments are `minutes players map mode seed`. Use `random` or a preset id for the map.

## Roadmap

- Online multiplayer (the simulation is already separate from rendering and input)
- Save / load
- Naval units
