'use strict';
// Map generation: handmade maps (drawn with primitives) and procedural maps.
// All spawn / village coordinates are 2x2 city "centers": the city occupies tiles (x-1..x, y-1..y).

const MapGen = (() => {
  function newMap(w, h, fill) {
    return { w, h, tiles: new Uint8Array(w * h).fill(fill), spawns: [], villages: [], deposits: [], name: '', maxPlayers: 8 };
  }
  const inb = (m, x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h;
  const get = (m, x, y) => (inb(m, x, y) ? m.tiles[y * m.w + x] : T.MOUNTAIN);
  function set(m, x, y, t) { if (inb(m, x, y)) m.tiles[y * m.w + x] = t; }

  function circle(m, cx, cy, r, t, filter) {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy <= r2 && inb(m, x, y) && (!filter || filter(get(m, x, y)))) set(m, x, y, t);
      }
    }
  }
  function rect(m, x0, y0, w, h, t, filter) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      if (inb(m, x, y) && (!filter || filter(get(m, x, y)))) set(m, x, y, t);
    }
  }
  function line(m, x0, y0, x1, y1, width, t, filter) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      circle(m, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, width / 2, t, filter);
    }
  }
  function scatter(m, t, scale, threshold, seed, filter) {
    const n = Util.valueNoise(seed);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      if (Util.fbm(n, x * scale, y * scale, 3) > threshold && (!filter || filter(get(m, x, y)))) set(m, x, y, t);
    }
  }
  const polar = (cx, cy, r, deg) => [Math.round(cx + r * Math.cos(deg * Math.PI / 180)), Math.round(cy + r * Math.sin(deg * Math.PI / 180))];
  const isGrass = (t) => t === T.GRASS;
  const isLand = (t) => TERRAIN[t].land && t !== T.MOUNTAIN;

  // ---------------------------------------------------------------- handmade maps
  function crossroads() {
    const S = 96, m = newMap(S, S, T.GRASS);
    m.name = 'Crossroads'; m.maxPlayers = 4;
    scatter(m, T.FOREST, 0.1, 0.62, 11, isGrass);
    scatter(m, T.HILL, 0.08, 0.66, 12, isGrass);
    line(m, 48, 0, 48, 95, 10, T.SHALLOW); line(m, 0, 48, 95, 48, 10, T.SHALLOW);
    line(m, 48, 0, 48, 95, 5, T.DEEP); line(m, 0, 48, 95, 48, 5, T.DEEP);
    circle(m, 48, 48, 9, T.SHALLOW); circle(m, 48, 48, 7, T.DEEP);
    for (const b of [18, 32, 64, 78]) { line(m, 41, b, 55, b, 3, T.ROAD); line(m, b, 41, b, 55, 3, T.ROAD); }
    const quad = (fn) => { fn((x, y) => [x, y]); fn((x, y) => [95 - x, y]); fn((x, y) => [x, 95 - y]); fn((x, y) => [95 - x, 95 - y]); };
    quad((f) => {
      let [a, b] = f(30, 20); circle(m, a, b, 2.2, T.MOUNTAIN);
      [a, b] = f(20, 30); circle(m, a, b, 2.2, T.MOUNTAIN);
      [a, b] = f(6, 6); circle(m, a, b, 3, T.HILL);
      // roads from spawn to bridges
      const [sx, sy] = f(14, 14), [bx, by] = f(32, 42), [cx, cy] = f(42, 32);
      line(m, sx, sy, bx, by, 2, T.ROAD, isLand); line(m, sx, sy, cx, cy, 2, T.ROAD, isLand);
    });
    m.spawns = [[14, 14], [82, 82], [82, 14], [14, 82]];
    const qv = [[30, 9], [9, 30], [30, 31], [40, 20], [20, 40], [40, 40]];
    for (const [x, y] of qv) for (const [a, b] of [[x, y], [96 - x, y], [x, 96 - y], [96 - x, 96 - y]]) m.villages.push([a, b]);
    const qd = [[33, 27], [27, 34], [38, 9], [9, 38], [42, 36]];
    for (const [x, y] of qd) for (const [a, b] of [[x, y], [95 - x, y], [x, 95 - y], [95 - x, 95 - y]]) m.deposits.push([a, b]);
    return m;
  }

  function twinRivers() {
    const W = 128, H = 80, m = newMap(W, H, T.GRASS);
    m.name = 'Twin Rivers'; m.maxPlayers = 6;
    scatter(m, T.FOREST, 0.1, 0.6, 21, isGrass);
    scatter(m, T.HILL, 0.09, 0.67, 22, isGrass);
    for (let y = 0; y < H; y++) {
      const c1 = 40 + 3 * Math.sin(y * 0.15), c2 = 87 - 3 * Math.sin(y * 0.15);
      for (const c of [c1, c2]) {
        for (let x = Math.floor(c - 4); x <= Math.ceil(c + 4); x++) set(m, x, y, Math.abs(x - c) <= 2 ? T.DEEP : T.SHALLOW);
      }
    }
    for (const fy of [9, 40, 71]) rect(m, 30, fy - 1, 68, 3, T.FORD, (t) => t === T.DEEP || t === T.SHALLOW);
    for (const by of [24, 56]) { line(m, 33, by, 47, by, 3, T.ROAD); line(m, 80, by, 94, by, 3, T.ROAD); }
    circle(m, 58, 40, 2.5, T.MOUNTAIN); circle(m, 70, 40, 2.5, T.MOUNTAIN);
    circle(m, 64, 18, 3, T.HILL); circle(m, 64, 62, 3, T.HILL);
    line(m, 47, 24, 80, 24, 2, T.ROAD, isLand); line(m, 47, 56, 80, 56, 2, T.ROAD, isLand);
    // spawn order alternates sides so any player count is balanced
    m.spawns = [[8, 14], [120, 66], [8, 66], [120, 14], [8, 40], [120, 40]];
    const lv = [[24, 7], [26, 26], [22, 40], [26, 54], [24, 73], [16, 27], [16, 53]];
    for (const [x, y] of lv) { m.villages.push([x, y]); m.villages.push([128 - x, y]); }
    m.villages.push([54, 10], [74, 10], [64, 40], [54, 70], [74, 70], [64, 28], [64, 52]);
    const ld = [[28, 30], [28, 50], [20, 12], [20, 68]];
    for (const [x, y] of ld) { m.deposits.push([x, y]); m.deposits.push([127 - x, y]); }
    m.deposits.push([60, 36], [68, 44], [60, 44], [68, 36], [64, 14], [64, 66]);
    return m;
  }

  function theRing() {
    const S = 128, C = 64, m = newMap(S, S, T.GRASS);
    m.name = 'The Ring'; m.maxPlayers = 8;
    scatter(m, T.FOREST, 0.1, 0.6, 31, isGrass);
    scatter(m, T.HILL, 0.08, 0.68, 32, isGrass);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - C + 0.5, y - C + 0.5);
      if (d > 65) set(m, x, y, T.DEEP); else if (d > 62) set(m, x, y, T.SHALLOW); else if (d > 61) set(m, x, y, T.SAND);
    }
    circle(m, C, C, 25, T.MOUNTAIN);
    circle(m, C, C, 15, T.GRASS);
    circle(m, C, C, 7, T.SHALLOW); circle(m, C, C, 5, T.DEEP);
    for (let k = 0; k < 4; k++) {
      const a = 22.5 + k * 90; const [x0, y0] = polar(C, C, 12, a), [x1, y1] = polar(C, C, 28, a);
      line(m, x0, y0, x1, y1, 3.2, T.ROAD);
    }
    const order = [0, 4, 2, 6, 1, 5, 3, 7];
    for (const i of order) m.spawns.push(polar(C, C, 50, -90 + i * 45));
    for (let k = 0; k < 16; k++) m.villages.push(polar(C, C, 37, -90 + 11.25 + k * 22.5));
    for (let k = 0; k < 8; k++) m.villages.push(polar(C, C, 57, -90 + 22.5 + k * 45));
    for (let k = 0; k < 4; k++) m.villages.push(polar(C, C, 10.5, 67.5 + k * 90));
    for (let k = 0; k < 4; k++) m.deposits.push(polar(C, C, 11, k * 90 + 20));
    for (let k = 0; k < 8; k++) m.deposits.push(polar(C, C, 33, -90 + 22.5 + k * 45));
    return m;
  }

  function archipelago() {
    const S = 128, C = 64, m = newMap(S, S, T.DEEP);
    m.name = 'Archipelago'; m.maxPlayers = 8;
    const island = (x, y, r) => { circle(m, x, y, r + 2, T.SHALLOW); circle(m, x, y, r + 1, T.SAND); circle(m, x, y, r, T.GRASS); };
    const sp = [], sm = [], mid = [];
    for (let k = 0; k < 8; k++) {
      sp.push(polar(C, C, 47, -90 + k * 45));
      sm.push(polar(C, C, 52, -90 + 22.5 + k * 45));
      mid.push(polar(C, C, 27, -90 + 22.5 + k * 45));
    }
    const ford = (a, b) => line(m, a[0], a[1], b[0], b[1], 3, T.FORD, (t) => t === T.DEEP || t === T.SHALLOW);
    for (let k = 0; k < 8; k++) {
      ford(sp[k], sm[k]); ford(sm[k], sp[(k + 1) % 8]); ford(sm[k], mid[k]); ford(mid[k], [C, C]);
    }
    island(C, C, 15);
    for (const p of sp) island(p[0], p[1], 10);
    for (const p of sm) island(p[0], p[1], 5);
    for (const p of mid) island(p[0], p[1], 5);
    scatter(m, T.FOREST, 0.12, 0.6, 41, isGrass);
    scatter(m, T.HILL, 0.1, 0.66, 42, isGrass);
    circle(m, C, C, 3, T.HILL);
    const order = [0, 4, 2, 6, 1, 5, 3, 7];
    for (const i of order) m.spawns.push(sp[i]);
    for (let k = 0; k < 8; k++) {
      m.villages.push(polar(C, C, 54, -90 + k * 45 + 7));
      m.villages.push(sm[k]); m.villages.push(mid[k]);
      m.deposits.push(polar(C, C, 27, -90 + 22.5 + k * 45 + 7));
    }
    for (let k = 0; k < 4; k++) { m.villages.push(polar(C, C, 9, 45 + k * 90)); m.deposits.push(polar(C, C, 7, k * 90)); }
    return m;
  }

  function highlands() {
    const S = 112, C = 56, m = newMap(S, S, T.GRASS);
    m.name = 'Highlands'; m.maxPlayers = 6;
    scatter(m, T.HILL, 0.07, 0.56, 51, isGrass);
    scatter(m, T.FOREST, 0.11, 0.62, 52, isGrass);
    scatter(m, T.WASTE, 0.06, 0.7, 53, isGrass);
    for (let k = 0; k < 6; k++) {
      const a = k * 60;
      for (let r = 17; r <= 62; r += 0.5) {
        if ((r > 29 && r < 34) || (r > 45 && r < 50)) continue;
        const [x, y] = polar(C, C, r, a);
        circle(m, x, y, 1.6, T.MOUNTAIN);
      }
    }
    circle(m, C, C, 13, T.GRASS, (t) => t !== T.MOUNTAIN);
    circle(m, C, C, 3, T.MOUNTAIN);
    const order = [0, 3, 1, 4, 2, 5];
    for (const i of order) m.spawns.push(polar(C, C, 40, 30 + i * 60));
    for (let k = 0; k < 6; k++) {
      const a = 30 + k * 60;
      m.villages.push(polar(C, C, 24, a), polar(C, C, 51, a + 12), polar(C, C, 40, a - 18), polar(C, C, 40, a + 18));
      m.deposits.push(polar(C, C, 9, a), polar(C, C, 30, a + 8));
    }
    return m;
  }

  const PRESETS = {
    crossroads: { name: 'Crossroads', players: 4, size: '96x96', desc: 'Four quadrants divided by rivers with bridges. Classic 1v1 to 4-way.', make: crossroads },
    twinrivers: { name: 'Twin Rivers', players: 6, size: '128x80', desc: 'Two meandering rivers split the land. A rich central valley.', make: twinRivers },
    ring: { name: 'The Ring', players: 8, size: '128x128', desc: 'Eight nations circle a mountain fortress with a treasure-filled crater.', make: theRing },
    archipelago: { name: 'Archipelago', players: 8, size: '128x128', desc: 'Island nations linked by shallow fords. Hover tanks and air rule here.', make: archipelago },
    highlands: { name: 'Highlands', players: 6, size: '112x112', desc: 'Six valleys walled by mountain ridges with narrow passes.', make: highlands },
    world: { name: 'World', players: 8, size: '168x104', desc: 'A stylised Earth. Seven continents linked by straits and island chains.', make: world },
  };

  // A stylised Earth: seven named continents (they become regional Ascensions under Nation rules).
  function world() {
    const W = 168, H = 104, m = newMap(W, H, T.DEEP);
    m.name = 'World'; m.maxPlayers = 8;
    const NAMES = ['North America', 'South America', 'Europe', 'Africa', 'Asia', 'Oceania', 'Arctic'];
    // [region, cx, cy, rx, ry]
    const B = [
      [0, 30, 26, 19, 12], [0, 18, 18, 11, 7], [0, 40, 36, 10, 8], [0, 46, 45, 5, 4], [0, 50, 51, 3, 3], [0, 44, 17, 7, 6],
      [1, 56, 61, 10, 9], [1, 58, 72, 7, 10], [1, 55, 85, 4, 8],
      [2, 88, 25, 9, 7], [2, 97, 20, 8, 8], [2, 91, 13, 4, 5], [2, 80, 33, 4, 4], [2, 77, 21, 2.5, 3.5],
      [3, 90, 51, 13, 10], [3, 97, 63, 9, 10], [3, 99, 75, 6, 6], [3, 110, 74, 2, 4],
      [4, 120, 21, 22, 11], [4, 137, 29, 15, 11], [4, 114, 37, 9, 6], [4, 121, 45, 5, 7], [4, 136, 46, 5, 6], [4, 151, 30, 2.5, 5],
      [5, 141, 76, 12, 8], [5, 157, 86, 2.5, 4], [5, 136, 60, 7, 2.5],
      [6, 64, 9, 8, 5],
    ];
    const reg = new Int8Array(W * H).fill(-1);
    const n1 = Util.valueNoise(61), n2 = Util.valueNoise(62), n3 = Util.valueNoise(63);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let best = -9, br = -1;
      for (const [r, cx, cy, rx, ry] of B) {
        const v = 1 - Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (v > best) { best = v; br = r; }
      }
      const e = best + (Util.fbm(n1, x / 9, y / 9, 4) - 0.5) * 0.55;
      const i = y * W + x;
      if (e > 0.02) reg[i] = br;
      let t;
      if (e < -0.16) t = T.DEEP;
      else if (e < 0.02) t = T.SHALLOW;
      else if (e < 0.08) t = T.SAND;
      else {
        const moist = Util.fbm(n2, x / 12, y / 12, 3);
        const desert = (br === 3 && y < 56) || (br === 4 && y > 30 && y < 42 && x < 120) || (br === 5 && x < 146);
        if (y < 9 || y > 95) t = T.WASTE;
        else if (desert) t = moist > 0.62 ? T.GRASS : T.WASTE;
        else t = moist > 0.58 ? T.FOREST : moist < 0.3 ? T.WASTE : T.GRASS;
        if (e > 0.45 && Util.fbm(n3, x / 7, y / 7, 3) > 0.6) t = T.HILL;
      }
      m.tiles[i] = t;
    }
    // mountain ranges
    line(m, 16, 16, 28, 40, 2.2, T.HILL, isLand); line(m, 18, 20, 26, 36, 1.2, T.MOUNTAIN, isLand);      // western cordillera
    line(m, 50, 56, 52, 88, 2, T.HILL, isLand); line(m, 51, 60, 52, 84, 1.1, T.MOUNTAIN, isLand);       // southern spine
    line(m, 112, 40, 132, 38, 2.4, T.HILL, isLand); line(m, 115, 39, 129, 38, 1.2, T.MOUNTAIN, isLand); // roof of the world
    line(m, 108, 12, 108, 30, 1.6, T.HILL, isLand);
    line(m, 86, 30, 100, 30, 1.4, T.HILL, isLand);
    // straits and land bridges so every continent can be reached on foot (fords) as well as by sea
    const ford = (pts) => { for (let k = 0; k + 1 < pts.length; k++) line(m, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], 3, T.FORD, (t) => t === T.DEEP || t === T.SHALLOW); };
    ford([[44, 17], [56, 10], [64, 9], [72, 12], [77, 20]]);          // north Atlantic island chain
    ford([[50, 51], [54, 55]]);                                       // isthmus
    ford([[80, 34], [82, 41]]);                                       // strait to Africa
    ford([[103, 44], [110, 40]]);                                     // land bridge to Asia
    ford([[136, 50], [136, 60], [140, 68]]);                          // island chain to Oceania
    ford([[143, 28], [151, 30]]);                                     // eastern isles
    // spawn order keeps any player count spread out
    m.spawns = [[28, 26], [134, 30], [92, 22], [57, 66], [96, 58], [141, 76], [114, 18], [40, 37]];
    const rng = Util.rng(64);
    const land = (x, y) => { const t = get(m, x, y); return isLand(t) && t !== T.HILL && get(m, x - 1, y - 1) !== T.DEEP && isLand(get(m, x - 1, y)) && isLand(get(m, x, y - 1)); };
    for (let tries = 0; m.villages.length < 64 && tries < 8000; tries++) {
      const x = rng.int(4, W - 5), y = rng.int(4, H - 5);
      if (!land(x, y)) continue;
      if (m.spawns.some(([a, b]) => Math.hypot(a - x, b - y) < 9)) continue;
      if (m.villages.some(([a, b]) => Math.hypot(a - x, b - y) < 8)) continue;
      m.villages.push([x, y]);
    }
    for (const [vx, vy] of m.villages) {
      if (!rng.chance(0.45)) continue;
      const a = rng() * Math.PI * 2, r = rng.range(2.5, 3.5);
      m.deposits.push([Math.round(vx + Math.cos(a) * r), Math.round(vy + Math.sin(a) * r)]);
    }
    for (let k = 0, tries = 0; k < 22 && tries < 3000; tries++) {
      const x = rng.int(3, W - 4), y = rng.int(3, H - 4);
      if (!isLand(get(m, x, y)) || m.spawns.some(([a, b]) => Math.hypot(a - x, b - y) < 8) || m.deposits.some(([a, b]) => Math.hypot(a - x, b - y) < 5)) continue;
      m.deposits.push([x, y]); k++;
    }
    m.regionGrid = reg; m.regionNames = NAMES;
    return m;
  }

  // ---------------------------------------------------------------- procedural
  const SIZES = { small: 80, medium: 112, large: 144, huge: 176 };
  const STYLES = { continents: 'Continents', lakes: 'Lakes', highlands: 'Highlands', islands: 'Islands' };

  function procedural(opts) {
    const size = SIZES[opts.size] || 112;
    const seed = opts.seed >>> 0;
    const N = Math.max(2, opts.players);
    const rng = Util.rng(seed);
    const m = newMap(size, size, T.GRASS);
    m.name = 'Random ' + (STYLES[opts.style] || 'Continents');
    const style = opts.style || 'continents';
    const C = size / 2;

    // spawns spread on a ring
    const R = size * (N <= 2 ? 0.34 : 0.37);
    const a0 = rng() * Math.PI * 2;
    for (let i = 0; i < N; i++) {
      const a = a0 + (i * Math.PI * 2) / N + rng.range(-0.12, 0.12);
      const r = R + rng.range(-size * 0.03, size * 0.03);
      m.spawns.push([Math.round(Util.clamp(C + Math.cos(a) * r, 7, size - 7)), Math.round(Util.clamp(C + Math.sin(a) * r, 7, size - 7))]);
    }

    // Each style has its own recipe. Domain warping bends the noise so coasts and ridges look natural.
    const n1 = Util.valueNoise(seed + 1), n2 = Util.valueNoise(seed + 2), n3 = Util.valueNoise(seed + 3), n4 = Util.valueNoise(seed + 4), nw = Util.valueNoise(seed + 5);
    const S = size;
    const warp = (x, y, k) => [x + (Util.fbm(nw, x / 26, y / 26, 3) - 0.5) * k, y + (Util.fbm(nw, x / 26 + 37, y / 26 + 91, 3) - 0.5) * k];
    const ridge = (x, y, sc) => 1 - Math.abs(2 * Util.fbm(n3, x / sc, y / sc, 4) - 1);
    const edgeD = (x, y) => Math.min(x, y, S - 1 - x, S - 1 - y) / (S / 2); // 0 at the border, 1 in the middle
    const landBy = (moist) => (moist > 0.6 ? T.FOREST : moist < 0.31 ? T.WASTE : T.GRASS);
    // islands: a home island for every nation plus scattered isles of all sizes
    const isles = [];
    if (style === 'islands') {
      m.spawnLinksOnly = true;
      for (const [sx, sy] of m.spawns) isles.push([sx, sy, S * 0.1 + rng.range(1, 3)]);
      const want = Math.round(S / 8);
      for (let tries = 0; isles.length < m.spawns.length + want && tries < 800; tries++) {
        const r = rng.range(2.5, S * 0.07), x = rng.range(r + 3, S - r - 3), y = rng.range(r + 3, S - r - 3);
        if (isles.some(([a, b, rr]) => Math.hypot(a - x, b - y) < rr + r + 4)) continue;
        isles.push([x, y, r]);
      }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let minSp = 1e9;
      for (const [sx, sy] of m.spawns) minSp = Math.min(minSp, Math.hypot(x - sx, y - sy));
      const moist = Util.fbm(n2, x / 14, y / 14, 3);
      let t;
      if (style === 'continents') {
        // a few large land masses in an open ocean, with mountain chains and rivers
        const [wx, wy] = warp(x, y, 22);
        let e = (Util.fbm(n1, wx / 36, wy / 36, 5) - 0.5) * 2.1 + 0.56;
        e -= Math.max(0, 0.4 - edgeD(x, y)) * 1.6;
        if (minSp < 12) e = Math.max(e, 0.5 + 0.16 * (1 - minSp / 12));
        if (e < 0.3) t = T.DEEP;
        else if (e < 0.36) t = T.SHALLOW;
        else if (e < 0.39) t = T.SAND;
        else {
          t = landBy(moist);
          const rg = ridge(wx, wy, 28);
          if (minSp > 8 && e > 0.52 && rg > 0.93) t = T.MOUNTAIN;
          else if (minSp > 6 && e > 0.47 && rg > 0.85) t = T.HILL;
          if (minSp > 8 && e > 0.42 && e < 0.8 && Math.abs(Util.fbm(n4, wx / 32, wy / 32, 3) - 0.5) < 0.011) t = T.SHALLOW; // rivers
        }
      } else if (style === 'lakes') {
        // rolling land all the way to the edges, dotted with lakes and lush shores
        const [wx, wy] = warp(x, y, 14);
        const lk = Util.fbm(n4, wx / 13, wy / 13, 4);
        if (minSp > 9 && lk > 0.69) t = T.DEEP;
        else if (minSp > 8 && lk > 0.64) t = T.SHALLOW;
        else if (minSp > 8 && lk > 0.62) t = T.SAND;
        else {
          t = landBy(moist + Math.max(0, lk - 0.45) * 0.9);
          if (minSp > 7 && ridge(wx, wy, 20) > 0.94 && lk < 0.5) t = T.HILL;
        }
      } else if (style === 'highlands') {
        // ridges of peaks split the land into valleys joined by passes; a few mountain tarns
        const [wx, wy] = warp(x, y, 16);
        const rg = ridge(wx, wy, 19), hi = Util.fbm(n1, wx / 24, wy / 24, 4);
        t = moist > 0.56 ? T.FOREST : T.GRASS;
        if (hi > 0.56) t = moist < 0.4 ? T.WASTE : T.HILL;
        if (minSp > 8 && rg > 0.965) t = T.MOUNTAIN;
        else if (minSp > 6 && rg > 0.925) t = T.HILL;
        if (minSp > 8 && hi > 0.7 && rg > 0.8) t = T.MOUNTAIN;
        if (minSp > 10 && rg < 0.75 && Util.fbm(n4, x / 11, y / 11, 3) > 0.74) t = T.SHALLOW;
        if (edgeD(x, y) < 0.035 && minSp > 8) t = T.MOUNTAIN;
      } else {
        // islands: archipelago in a deep sea, beaches, jungle and volcanic peaks
        const [wx, wy] = warp(x, y, 9);
        let e = -1;
        for (const [ix, iy, r] of isles) e = Math.max(e, 1 - Math.hypot(wx - ix, wy - iy) / r);
        e += (Util.fbm(n1, x / 7, y / 7, 3) - 0.5) * 0.4;
        if (minSp < S * 0.08) e = Math.max(e, 0.35);
        if (e < -0.25) t = T.DEEP;
        else if (e < 0) t = T.SHALLOW;
        else if (e < 0.12) t = T.SAND;
        else {
          t = moist > 0.5 ? T.FOREST : T.GRASS;
          if (e > 0.62 && minSp > 6) t = e > 0.8 && minSp > 8 ? T.MOUNTAIN : T.HILL;
        }
      }
      m.tiles[y * size + x] = t;
    }

    // villages
    const density = opts.villages === 'few' ? 400 : opts.villages === 'many' ? 190 : 270;
    const target = Math.round((size * size) / density) + N;
    const okSpot = (x, y) => {
      for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 0; dx++) {
        const t = get(m, x + dx, y + dy);
        if (!isLand(t)) return false;
      }
      return true;
    };
    let tries = 0;
    while (m.villages.length < target && tries++ < 6000) {
      const x = rng.int(4, size - 5), y = rng.int(4, size - 5);
      if (!okSpot(x, y)) continue;
      if (m.spawns.some(([a, b]) => Math.hypot(a - x, b - y) < 10)) continue;
      if (m.villages.some(([a, b]) => Math.hypot(a - x, b - y) < 8)) continue;
      m.villages.push([x, y]);
    }
    // deposits near villages + scattered
    for (const [vx, vy] of m.villages) {
      if (!rng.chance(0.45)) continue;
      const a = rng() * Math.PI * 2, r = rng.range(2.5, 3.5);
      m.deposits.push([Math.round(vx + Math.cos(a) * r), Math.round(vy + Math.sin(a) * r)]);
    }
    let extra = N * 2 + Math.round(size / 20); tries = 0;
    while (extra > 0 && tries++ < 3000) {
      const x = rng.int(3, size - 4), y = rng.int(3, size - 4);
      if (!isLand(get(m, x, y))) continue;
      if (m.spawns.some(([a, b]) => Math.hypot(a - x, b - y) < 8)) continue;
      if (m.deposits.some(([a, b]) => Math.hypot(a - x, b - y) < 5)) continue;
      m.deposits.push([x, y]); extra--;
    }
    return m;
  }

  // ---------------------------------------------------------------- post-processing
  function flatten(m, cx, cy, r) {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (!inb(m, x, y)) continue;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > r + 0.3) continue;
      const t = get(m, x, y);
      if (t === T.MOUNTAIN || t === T.DEEP || t === T.FOREST || t === T.HILL || ((t === T.SHALLOW || t === T.FORD) && d < r - 0.5)) set(m, x, y, T.GRASS);
    }
    for (let y = cy - 1; y <= cy; y++) for (let x = cx - 1; x <= cx; x++) set(m, x, y, T.GRASS);
  }

  function components(m) {
    const W = m.w, H = m.h, lab = new Int32Array(W * H).fill(-1);
    let c = 0;
    const q = new Int32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (lab[i] >= 0 || TERRAIN[m.tiles[i]].ground <= 0) continue;
      let h = 0, t = 0; q[t++] = i; lab[i] = c;
      while (h < t) {
        const cur = q[h++], x = cur % W, y = (cur / W) | 0;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of nb) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const ni = ny * W + nx;
          if (lab[ni] >= 0 || TERRAIN[m.tiles[ni]].ground <= 0) continue;
          lab[ni] = c; q[t++] = ni;
        }
      }
      c++;
    }
    return lab;
  }

  // Carve fords/passes so every point of interest is reachable by ground from the first spawn.
  // ---------------------------------------------------------------- hexagons
  function buildHexIndex(m) {
    const [cols, rows] = HEX.dims(m.w, m.h);
    m.hexCols = cols; m.hexRows = rows;
    m.cellOf = new Int32Array(m.w * m.h);
    m.cellTiles = [];
    for (let i = 0; i < cols * rows; i++) m.cellTiles.push([]);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      const [c, r] = HEX.cell(x + 0.5, y + 0.5);
      const idx = r * cols + c;
      m.cellOf[y * m.w + x] = idx;
      m.cellTiles[idx].push(y * m.w + x);
    }
  }
  const cellAt = (m, x, y) => { const [c, r] = HEX.cell(x, y); return r * m.hexCols + c; };
  function setCell(m, idx, t) { for (const i of m.cellTiles[idx]) m.tiles[i] = t; }
  function cellType(m, idx) { const ts = m.cellTiles[idx]; return ts.length ? m.tiles[ts[0]] : T.DEEP; }

  // Every hexagon gets one terrain type: the most common one among its tiles.
  function hexify(m) {
    const cnt = new Uint16Array(TERRAIN.length);
    for (let idx = 0; idx < m.cellTiles.length; idx++) {
      const ts = m.cellTiles[idx];
      if (!ts.length) continue;
      cnt.fill(0);
      for (const i of ts) cnt[m.tiles[i]]++;
      let best = 0;
      for (let t = 1; t < TERRAIN.length; t++) if (cnt[t] > cnt[best]) best = t;
      for (const i of ts) m.tiles[i] = best;
    }
  }

  function ensureConnectivity(m, points) {
    const W = m.w, H = m.h;
    for (let guard = 0; guard < 60; guard++) {
      const lab = components(m);
      const main = lab[points[0][1] * W + points[0][0]];
      const bad = points.find(([x, y]) => lab[y * W + x] !== main);
      if (!bad) return;
      // Dijkstra from bad point to nearest main tile
      const dist = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1);
      const heap = new Util.Heap();
      const s = bad[1] * W + bad[0]; dist[s] = 0; heap.push(s, 0);
      let goal = -1;
      while (heap.size) {
        const cur = heap.pop();
        if (lab[cur] === main) { goal = cur; break; }
        const x = cur % W, y = (cur / W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1) continue;
          const ni = ny * W + nx, t = m.tiles[ni];
          const c = TERRAIN[t].ground > 0 ? 1 : t === T.SHALLOW ? 2.5 : t === T.DEEP ? 3.5 : 5;
          const nd = dist[cur] + c;
          if (nd < dist[ni]) { dist[ni] = nd; from[ni] = cur; heap.push(ni, nd); }
        }
      }
      if (goal < 0) return;
      for (let cur = goal; cur >= 0; cur = from[cur]) {
        const idx = m.cellOf[cur], t = cellType(m, idx);
        if (t === T.DEEP || t === T.SHALLOW) setCell(m, idx, T.FORD);
        else if (t === T.MOUNTAIN) setCell(m, idx, T.HILL);
      }
    }
  }

  function finalize(m, seed) {
    const rng = Util.rng(seed ^ 0x5bd1e995);
    const W = m.w;
    // dedupe / clamp villages
    const vill = [];
    for (const [x, y] of m.villages) {
      if (x < 2 || y < 2 || x > m.w - 3 || y > m.h - 3) continue;
      if (m.spawns.some(([a, b]) => Math.abs(a - x) < 5 && Math.abs(b - y) < 5)) continue;
      if (vill.some(([a, b]) => Math.abs(a - x) < 4 && Math.abs(b - y) < 4)) continue;
      vill.push([x, y]);
    }
    m.villages = vill;
    for (const [x, y] of m.spawns) flatten(m, x, y, 3);
    for (const [x, y] of m.villages) flatten(m, x, y, 2);
    // guarantee two deposits near each spawn
    const inCity = (x, y) => [...m.spawns, ...m.villages].some(([a, b]) => x >= a - 2 && x <= a + 1 && y >= b - 2 && y <= b + 1);
    for (const [sx, sy] of m.spawns) {
      let have = m.deposits.filter(([x, y]) => Math.hypot(x + 0.5 - sx, y + 0.5 - sy) < 4.6).length;
      let tries = 0;
      while (have < 2 && tries++ < 200) {
        const a = rng() * Math.PI * 2, r = rng.range(2.9, 4.0);
        const x = Math.floor(sx + Math.cos(a) * r), y = Math.floor(sy + Math.sin(a) * r);
        if (inCity(x, y) || m.deposits.some(([a2, b2]) => Math.abs(a2 - x) + Math.abs(b2 - y) < 2)) continue;
        m.deposits.push([x, y]); have++;
      }
    }
    // clean deposits
    const deps = [];
    for (const [x, y] of m.deposits) {
      if (!inb(m, x, y) || inCity(x, y)) continue;
      if (deps.some(([a, b]) => a === x && b === y)) continue;
      const t = get(m, x, y);
      if (t !== T.ROAD && t !== T.SAND) set(m, x, y, T.GRASS);
      deps.push([x, y]);
    }
    // gold deposits on land (Mini Empires-style gold mines)
    const occupied = (x, y) => deps.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < 3) || inCity(x, y);
    const nGold = m.spawns.length + Math.round((m.w * m.h) / 2600);
    for (let tries = 0, made = 0; made < nGold && tries < 4000; tries++) {
      const x = rng.int(3, m.w - 4), y = rng.int(3, m.h - 4);
      const t = get(m, x, y);
      if (!TERRAIN[t].land || TERRAIN[t].ground <= 0 || occupied(x, y)) continue;
      if (m.spawns.some(([a, b]) => Math.hypot(a - x, b - y) < 6)) continue;
      if (t === T.FOREST || t === T.HILL) set(m, x, y, T.GRASS);
      deps.push([x, y, 'gold']); made++;
    }
    // ---- snap everything to hexagons
    buildHexIndex(m);
    hexify(m);
    const landOk = (t) => TERRAIN[t].land && TERRAIN[t].ground > 0 && t !== T.FOREST && t !== T.HILL;
    const cityCells = new Set();
    for (const [x, y] of m.spawns) {
      const [c, r] = HEX.cell(x, y);
      cityCells.add(r * m.hexCols + c);
      for (const [nc, nr] of [[c, r], ...HEX.neighbors(c, r)]) {
        if (nc < 0 || nr < 0 || nc >= m.hexCols || nr >= m.hexRows) continue;
        const idx = nr * m.hexCols + nc;
        if (!landOk(cellType(m, idx))) setCell(m, idx, T.GRASS);
      }
    }
    for (const [x, y] of m.villages) {
      const idx = cellAt(m, x, y);
      cityCells.add(idx);
      if (!landOk(cellType(m, idx))) setCell(m, idx, T.GRASS);
    }
    const depCells = new Set();
    const snapped = [];
    for (const [x, y, kind] of deps) {
      const idx = cellAt(m, x + 0.5, y + 0.5);
      if (cityCells.has(idx) || depCells.has(idx) || !m.cellTiles[idx].length) continue;
      depCells.add(idx);
      const t = cellType(m, idx);
      if (!(TERRAIN[t].land && TERRAIN[t].ground > 0)) setCell(m, idx, T.GRASS);
      const col = idx % m.hexCols, row = (idx / m.hexCols) | 0, [hx, hy] = HEX.center(col, row);
      snapped.push([Math.min(m.w - 1, Math.floor(hx)), Math.min(m.h - 1, Math.floor(hy)), kind]);
    }
    m.deposits = snapped;
    // island maps only guarantee a walking route between the home islands; the small isles need boats,
    // hover units, aircraft or transports (keeps the number of fords low)
    const pts = (m.spawnLinksOnly ? m.spawns : [...m.spawns, ...m.villages, ...m.deposits]).map(([x, y]) => [Math.min(m.w - 1, Math.floor(x)), Math.min(m.h - 1, Math.floor(y))]);
    ensureConnectivity(m, pts);
    // offshore oil deposits: water tiles near a coast
    const isWater = (x, y) => { const t = get(m, x, y); return t === T.DEEP || t === T.SHALLOW; };
    const nearLand = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inb(m, x + dx, y + dy) && !isWater(x + dx, y + dy)) return true; return false; };
    let water = 0;
    for (let i = 0; i < m.w * m.h; i++) if (m.tiles[i] === T.DEEP || m.tiles[i] === T.SHALLOW) water++;
    const nSea = Math.min(40, Math.round(water / 260));
    const sea = [];
    for (let tries = 0; sea.length < nSea && tries < 6000; tries++) {
      const x = rng.int(2, m.w - 3), y = rng.int(2, m.h - 3);
      if (!isWater(x, y) || !isWater(x + 1, y) || !isWater(x - 1, y) || !isWater(x, y + 1) || !isWater(x, y - 1)) continue;
      if (!nearLand(x, y, 5) || nearLand(x, y, 1)) continue;
      const sidx = cellAt(m, x + 0.5, y + 0.5);
      if (depCells.has(sidx)) continue;
      const sc = sidx % m.hexCols, sr = (sidx / m.hexCols) | 0;
      if (![[sc, sr], ...HEX.neighbors(sc, sr)].every(([c2, r2]) => c2 >= 0 && r2 >= 0 && c2 < m.hexCols && r2 < m.hexRows && m.cellTiles[r2 * m.hexCols + c2].length && !TERRAIN[cellType(m, r2 * m.hexCols + c2)].land)) continue;
      depCells.add(sidx);
      if (sea.some(([a, b]) => Math.hypot(a - x, b - y) < 7)) continue;
      sea.push([x, y, 'sea']);
    }
    m.deposits = m.deposits.concat(sea).map(([x, y, kind]) => {
      const idx = cellAt(m, x + 0.5, y + 0.5), col = idx % m.hexCols, row = (idx / m.hexCols) | 0, [hx, hy] = HEX.center(col, row);
      const tx = Math.min(m.w - 1, Math.max(0, Math.floor(hx))), ty = Math.min(m.h - 1, Math.max(0, Math.floor(hy)));
      return { x: tx, y: ty, kind: kind || 'xen', col, row, cell: idx };
    });
    m.villages = m.villages.map(([x, y]) => ({ x, y }));
    m.spawns = m.spawns.map(([x, y]) => ({ x, y }));
    void W;
    return m;
  }

  // cfg.map = { kind:'preset', id } | { kind:'random', size, style, villages }
  function build(cfg) {
    const nPlayers = cfg.players.length;
    let m;
    if (cfg.map.kind === 'preset') {
      m = PRESETS[cfg.map.id].make();
    } else {
      m = procedural({ size: cfg.map.size, style: cfg.map.style, villages: cfg.map.villages, seed: cfg.seed, players: nPlayers });
    }
    finalize(m, cfg.seed);
    // choose spawns (presets list them in balanced order), shuffle player assignment
    const chosen = m.spawns.slice(0, nPlayers);
    const unused = m.spawns.slice(nPlayers);
    Util.rng(cfg.seed + 99).shuffle(chosen);
    m.playerSpawns = chosen;
    // unused spawns of preset maps become extra villages
    for (const s of unused) m.villages.push(s);
    return m;
  }

  return { build, PRESETS, SIZES, STYLES };
})();
