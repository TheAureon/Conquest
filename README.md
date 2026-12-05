# GSCD — Glory, Supremacy, Conquest, Domination

A 3D real-time strategy game for up to 8 nations, playable in the browser. It mixes modern and sci-fi warfare,
Polytopia-style cities, territory and diplomacy, and Mini Empires-style city capturing.

The whole map is made of **hexagons**: every hex has one terrain type, and every building, city, deposit and wall takes exactly one hex. Units move freely in real time across them.

The world is rendered in 3D with [Three.js](https://threejs.org) (vendored in `vendor/`, so it works offline). You get hex-tile
terrain with mountain peaks, coastlines and forests, low-poly units and buildings, real-time shadows, particle effects,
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
| **Domination** | Every capital is an armored **Core**. Destroy a rival's Core and their whole nation falls. |
| **Territory** | The land is split into **hexagons**; each belongs to the nearest strong city. Your coalition must hold a share of the land (40–75%) for 60 seconds. This is the only mode with borders. |
| **Fog of War** | Conquest, but you only see what your units, buildings and allies see. |

## Core concepts

- **Cities** generate Credits, support population and claim territory. You can grow them to level 5 for more income, a bigger radius, more HP and defensive guns. Select several cities (for example Select → Cities) and press **Grow all** (`U`) to grow every one that can, cheapest first, as far as your resources go.
- **Villages** (grey) are neutral. Walk ground units next to one to capture it. Engineers capture twice as fast.
- **Enemy cities** must first be bombarded below 25% HP. Then infantry can walk in and capture them.
- **Building (Mini Empires-style)**:
  - Pick a building from the build bar (bottom right) and click where it goes. Your nearest free Engineer walks over and builds it (Builder Boats for things on water). Idle Engineers automatically pick up unfinished sites, and more Engineers build faster.
  - Outside Territory mode you can build anywhere near your cities and buildings; that area lights up while you place.
  - In Territory mode you build inside your hexagon borders.
- **Training**: click a unit in the build bar and it's trained at the building you have selected (the least busy one if you selected several). With no producer selected, it goes to your least-busy building that makes it.
- **Commanding**: select units (drag a box), then **left-click** the ground to move or an enemy to attack. Units fight anything they meet on the way. Right-click works too.
- **Retire**: select units and press **Retire** (or `Delete`) to disband them. They free their population and refund 25% of their cost, and units aboard a retired transport go with it. Retiring doesn't count as a loss.
- **Do all** (with several of your things selected):
  - Buildings: **Grow all** (`U`), **Festival all** (Nation rules; most restless first, as far as credits go), **Repair all** (sends your nearest free Engineers, spread over every damaged or unfinished building), **Clear queues** (full refund), **Cancel research**, **Demolish all** (except cities, after a confirmation).
  - **Shift+click** a unit in the build bar to queue one in **each** selected building that can make it.
  - Units: **Stop**, **Hold**, **Retire**, and **To Hospital** (sends the damaged ones to your nearest Hospital).
- **Select all**: the **Select** button (or the `` ` `` key) opens a menu to grab everything of a kind at once: all units, army, idle units, ground units, infantry, vehicles, naval, air, builders, transports; all buildings, cities, production buildings, defenses, walls/gates/ramps, economy; or any single unit or building type you own. Click a group to select it (Shift+click adds to your selection); "Only on screen" limits it to what you can see. All other keys (WASD, Z, Q/E…) keep working as usual while the menu is open. `Ctrl+A` selects all units.
- **Economy**:
  - **Credits** come from cities, Farms, Gold Mines (on gold deposits) and trade with your treaty partners.
  - **Xenite** comes from Extractors on purple crystals, Offshore Oil Rigs at sea, and a trickle from cities.
- **Walls & Gates**:
  - Engineers drag to build lines of walls.
  - Gates let only you and your allies through.
  - Enemies shoot their way through walls that block their path.
  - Walls block direct fire: units and turrets can't shoot through an enemy wall, so they hit the wall first. Artillery shells and aircraft fire over them.
  - You can build turrets and other defenses on top of your own walls. The wall becomes a wall tower that keeps blocking like a wall.
  - Gates turn automatically to line up with the walls next to them.
  - **Ramps** (cheap) go next to one of your walls and turn to face it on their own. Infantry walk up a ramp onto your walls and along the wall tops (click a wall to send them up). On a wall they get +1 range and take 25% less damage (except from artillery). Vehicles can't climb, and units only get on or off a wall through a ramp.
- **Collision**: only cities, walls, gates and wall towers block movement. Units walk around and between every other building.
- **Fire**: buildings below half health catch fire and keep burning until an Engineer repairs them.
- **Mines**: Anti-Tank Mines and Naval Mines are invisible to enemies and explode under enemy vehicles or ships.
- **Healing**: Medics heal nearby infantry, and Hospitals heal every unit around them.
- **Transports**:
  - The Transporter (APC), Transport Helicopter and Barge carry troops.
  - Right-click one with units selected to board, and press `G` to unload.
- **Naval**:
  - Build a **Harbor** on the coast.
  - Builder Boats claim offshore oil.
  - Submarines are stealthy; enemies only see them up close, and Destroyers spot them from further away.
- **Diplomacy** (F3) covers War, Neutral, Peace and Alliance:
  - Every peace treaty or alliance adds +0.6 credits/s of trade income.
  - Allies share vision and win together.
  - Breaking a treaty lowers every nation's opinion of you.
  - AI nations remember damage, captured cities and tributes.
- **Research** (F2) has a 15-technology tree over 4 tiers.

## Units (24)

| Infantry (Barracks / Hospital) | Vehicles (War Factory) | Aircraft (Hangar) | Ships (Harbor) |
|---|---|---|---|
| Rifleman, Scout, Gunner, Rocket Trooper, Sniper, Exo Trooper, Medic | Recon Buggy, Light Tank, Transporter, Battle Tank, Missile Truck, Artillery, Hover Tank, Titan Walker | Strike Drone, Transport Helicopter, Gunship | Builder Boat, Speedboat, Barge, Destroyer, Submarine |

Engineers are trained at cities. Weapon types (bullet, sniper, rocket, cannon, shell, plasma, naval gun, torpedo) deal
different damage against infantry, light, heavy, air and structure armor.

## Buildings (20)

| Base | Economy | Defense |
|---|---|---|
| Barracks, War Factory, Hangar, Harbor, Hospital, Research Lab, Supply Depot, Radar Array | Farm, Xenite Extractor, Gold Mine, Offshore Oil Rig | Wall, Gate, Ramp, Defense Turret, Cannon Turret, Missile Defense, Plasma Spire, Anti-Tank Mine, Naval Mine |

Cities can't be built; you capture villages and grow them.

## Maps

There are six handmade maps, plus a procedural generator with four sizes (80–176 tiles) and four terrain styles.

| Map | Players | Description |
|---|---|---|
| Crossroads | 4 | Four quadrants split by rivers, joined by bridges |
| Twin Rivers | 6 | Two meandering rivers around a rich central valley |
| The Ring | 8 | A mountain fortress whose central crater holds rich deposits |
| Archipelago | 8 | Islands linked by a few walkable fords; hover tanks and aircraft dominate |
| Highlands | 6 | Six valleys walled by mountain ridges with narrow passes |
| World | 8 | A stylised Earth: seven continents linked by straits and island chains |

The procedural terrain styles:
- **Continents**: large landmasses with mountain chains and rivers, ringed by ocean.
- **Lakes**: one big landmass dotted with inland lakes and lush shores.
- **Highlands**: ridges, plateaus and hills cut by passes, with a few mountain tarns.
- **Islands**: a home isle per player plus scattered isles in deep sea. Some isles need boats, hover units, aircraft or transports.

Shallow water is no longer walkable. Ground units only cross water at the few sandy **fords**, which appear only where land would otherwise be cut off. Harbors and other water buildings still go on shallow water as before.

## Nation rules

A switch in match setup (**on** by default; set it to *Off (classic)* for the original game). Inspired by nation-sim games, it adds a layer of statecraft on top of everything else. Open it with **Nation** (`F4`):

- **Government**: pick one at setup and change it mid-match (3-minute cooldown, costs 15 stability).
  - **Balanced**: the classic nation.
  - **Federation**: +12% credits, +50% treaty trade, +8 stability, faster war exhaustion.
  - **Collective**: units train 25% faster, +15% population cap, −5% credits.
  - **Junta**: +10% damage, half the war exhaustion, −4 stability, rivals like you less.
  - **Dominion**: cities +30% HP, grow 40% faster, +3 credits/s from the capital.
- **Stability** (0–100, shown in the top bar): it drifts toward a target made of your government, taxes, treaties, war exhaustion, capital, empire size, Hospitals and Ascensions. Above 50 it boosts income and below 50 it cuts it. **Victories** raise it: kills, destroyed buildings, captured cities (most of all capitals), beaten rivals and new puppets add a bonus that fades slowly. Losing cities (above all your capital) shakes it. War exhaustion builds while you fight and lose units, and fades in peace.
- **Holding a big empire**: every city past your limit costs 1 stability (up to −15). The limit starts at 8 cities and the Nation window shows where you stand. Ways to raise it and keep cities calm:
  - **Administration Center** (Economy tab, Nation rules only): a regional seat of government. Each one adds 3 cities to your limit, calms the unrest of cities within 10 tiles, and counts like your capital when measuring distance unrest. It must be at least 12 tiles from your capital and your other centers.
  - **Administration** research (tier 2, after Urban Planning): +4 cities to the limit, and distance unrest is halved.
  - **Dominion** government: +4 cities to the limit.
  - **Festival** (city action): pay credits (60 + 40 per city level) to cut a city's unrest by 30 at once. Once every 2 minutes per city.
- **City unrest**: every city (except your capital) has its own unrest bar, shown in the city panel, on the map label once it passes 30, and in the Nation window. Low national stability, recent conquest, being a former rival capital, distance from your capital and sieges push it up; troops nearby, a Hospital and high stability calm it. At 100 the city breaks away: it becomes a free village, or sometimes a **new nation** at war with you (taking nearby restless cities with it). The new nation gets a name from the usual faction list, troops and an AI.
- **Taxes**: five levels from Very low (−20% credits, +8 stability) to Very high (+30% credits, −16 stability).
- **Capital**: move it to another city (300 credits, 2-minute cooldown), or name a new one for 100 if yours fell. Cities also get a **Make capital** button. Domination Cores can't move.
- **World market**: buy or sell xenite for credits. Every nation trades there, so prices rise and fall with supply and demand.
- **Ascensions**: hit a goal to re-form your nation for a permanent bonus (your nation keeps its name). The goals are Commonwealth, Grand Union, Hegemony and Imperium, plus "United <continent>" on the World map.
- **Peace terms & puppets** (Diplomacy, while at war):
  - offer peace and give a city;
  - demand one of theirs;
  - demand that they become your **puppet state**: puppets join your wars, pay you 20% of their credit income and can't ascend, and they can declare independence later.
  - you can **gift cities to your puppets** (Diplomacy → Gift to puppet) to hand them territory you can't hold; they keep paying tribute.
  - puppets count as part of their overlord's side: when every remaining side is allied, everyone left (puppets included) wins together.
  - Outside war you can gift cities. The AI uses all of this too.

## Career progression

Progress carries over between matches (saved in your browser). Nothing here changes a match while you play it.

- **XP & levels** — every finished match (win, loss or surrender) earns XP: participation, victory, time in command, enemies destroyed, cities captured and technologies, multiplied by AI difficulty and the number of nations. Surrendering halves it. Quitting a match from the pause menu earns nothing. 50 levels with military ranks from *Recruit* to *Supreme Commander*.
- **Content unlocks** — new players start with Conquest and Territory, Random and Crossroads maps, Easy/Normal AI and small/medium maps. Fog of War (lv 2), Hard AI (lv 3), Domination (lv 4), The Ring and large maps (lv 5), Brutal AI (lv 7), huge maps (lv 9)... *Settings → Unlock all modes, maps & AI levels* skips the requirements.
- **Achievements** — 36 challenges (win on Brutal, win without losing a city, rule 15 cities, research everything...) that give bonus XP, titles and emblems.
- **Cosmetics** — emblems, titles, interface colour themes and extra nation colours, chosen in **Career → Rewards**.
- **Supply crates** — random cosmetic loot (no gameplay power, nothing to buy). Earn 1 crate per victory and per level up, an Elite crate every 5th level, and one welcome crate. 45 crate-only items: emblems, titles, nation colours and interface themes in four rarities. Odds are shown in game (Supply: Common 65% · Rare 25% · Epic 8% · Legendary 2%; Elite: Rare 60% · Epic 30% · Legendary 10%). Every 10th crate is guaranteed Epic or better if you haven't had one; duplicates become scrap, and scrap crafts new crates.
- **Army skins** — your units, buildings, cities and build icons wear a skin chosen in Career → Rewards; team colours always stay visible. Standard, Desert (Lv 6), Arctic (Lv 14) and Carbon (Lv 24) unlock by level; Woodland Camo and Urban Digital (Rare), Tiger Stripe, Neon Runner and Hazard (Epic), and Gilded, Chrome and Inferno (Legendary) drop from crates.

## Controls

| Input | Action |
|---|---|
| Drag | Box-select |
| Left click (units selected) | Move, attack, capture or board (Mini Empires-style; can be turned off in Settings) |
| Right click | Same, or set a building's rally point |
| Double-click / Ctrl+click | Select all units of that type on screen |
| `W A S D` / arrows | Move the camera |
| `Q` / `E` | Rotate the camera |
| `Z` | Cancel placement / deselect |
| `U` | Grow the selected city |
| `Ctrl+1-9`, `1-9` | Set / recall a control group (double-tap to jump the camera to it) |
| Arrows, screen edges, middle-drag | Scroll |
| Mouse wheel | Zoom |
| `[` `]`, PgUp/PgDn, Shift+middle-drag | Rotate the camera (`Backspace` resets) |
| `Space` / `H` / `Tab` | Last alert / capital / select army |
| `` ` `` / `Ctrl+A` | Select menu / select all units |
| `G` | Unload a selected transport |
| `F2` / `F3` / `F10` / `P` | Research / Diplomacy / Menu / Pause |

## Code layout

```
index.html        page shell
css/style.css     UI styles
js/util.js        RNG, noise, heap, spatial hash, colors
js/data.js        all unit, building, tech, terrain and AI definitions (tweak balance here)
js/map.js         handmade maps + procedural generator + connectivity fixing
js/path.js        A* pathfinding with path smoothing
js/diplomacy.js   relations, opinions, proposals, tribute, peace terms
js/nation.js      Nation rules: governments, stability, taxes, capital, market, puppets, Ascensions
js/game.js        simulation: combat, economy, territory, capture, fog, victory
js/ai.js          computer opponents (economy, expansion, attacks, diplomacy)
vendor/three.min.js  Three.js r149 (MIT)
js/models.js      low-poly 3D models built from merged primitives
js/render3d.js    WebGL renderer: terrain, water, props, units, particles, fog shader, overlay labels, minimap
js/sprites.js     2D vector icons for the command card and panels
js/sound.js       WebAudio-synthesized sound effects
js/progress.js    career progression: XP, levels, achievements, unlocks (localStorage)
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
