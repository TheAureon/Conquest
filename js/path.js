'use strict';
// A* pathfinding on the tile grid with terrain costs, building blocking, gates, wall breaching and path smoothing.
// Movement classes: 'ground', 'foot' (infantry: ground that can also walk on top of friendly walls),
// 'hover', 'naval' ('air' never paths).
// Wall tops are a second level: 'foot' units only step between the ground and a wall top through a Ramp.

class Pathfinder {
  constructor(game) {
    this.g = game;
    const n = game.W * game.H;
    this.gs = new Float32Array(n);
    this.from = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.gen = 0;
    this.heap = new Util.Heap(8192);
  }

  speedAt(i, cls) { return this.speeds(cls)[this.g.map.tiles[i]]; }
  // speed on each terrain type for a movement class, looked up once instead of millions of times
  speeds(cls) {
    if (cls === this.spCls) return this.spTab;
    this.tabs = this.tabs || {};
    this.spCls = cls;
    return this.spTab = this.tabs[cls] || (this.tabs[cls] = TERRAIN.map((t) => (cls === 'hover' ? t.hover : cls === 'naval' ? (t.naval || 0) : t.ground)));
  }

  // 0 = blocked, 1 = open, 2 = hostile wall that can be breached (only when an owner is given)
  pass(x, y, cls, owner) {
    const g = this.g;
    if (x < 0 || y < 0 || x >= g.W || y >= g.H) return 0;
    const i = y * g.W + x;
    if (this.speedAt(i, cls) <= 0) return 0;
    if (!g.blocked[i]) return 1;
    if (owner === undefined || owner < 0) return 0;
    const b = g.entities.get(g.bldAt[i]);
    if (!b || !(b.def.wall || b.wallTower)) return 0;
    if (b.def.gate && b.built && g.allied(owner, b.owner)) return 1;
    if (cls === 'foot' && b.built && g.allied(owner, b.owner)) return 1; // walk along the top of a friendly wall
    if (cls !== 'naval' && g.hostile(owner, b.owner)) return 2;
    return 0;
  }

  passable(x, y, cls, owner) { return this.pass(x, y, cls, owner) === 1; }

  // Height level of tile i for a foot unit of `owner`: 0 ground, 1 wall top, 2 ramp (joins both levels).
  level(i, owner) {
    const g = this.g;
    const id = g.bldAt[i];
    if (!id) return 0;
    const b = g.entities.get(id);
    if (!b || !b.built || b.dead || owner === undefined || owner < 0 || !g.allied(owner, b.owner)) return 0;
    if (b.def.ramp) return 2;
    return g.blocked[i] && g.wallLike(b) && !b.def.gate ? 1 : 0;
  }
  // Can a unit of class cls step from tile a to the neighbouring tile b?
  stepOK(a, b, cls, owner) {
    if (cls !== 'foot') return true;
    const la = this.level(a, owner), lb = this.level(b, owner);
    return la === lb || la === 2 || lb === 2;
  }
  nearestPassable(tx, ty, cls, maxR = 10, fromX, fromY, owner) {
    if (this.passable(tx, ty, cls, owner)) return [tx, ty];
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx, y = ty + dy;
        if (!this.passable(x, y, cls, owner)) continue;
        const d = fromX !== undefined ? Math.hypot(x - fromX, y - fromY) : Math.hypot(dx, dy);
        if (d < bd) { bd = d; best = [x, y]; }
      }
      if (best) return best;
    }
    return null;
  }

  // Returns array of [x,y] tiles from start to goal (smoothed), or null.
  find(sx, sy, tx, ty, cls, owner, maxNodes = 30000) {
    const g = this.g, W = g.W;
    if (!this.passable(tx, ty, cls, owner)) {
      // infantry on the ground stop next to a blocked goal on the ground, not on a wall top they can't reach
      const near = cls === 'foot' && this.level(sy * g.W + sx, owner) !== 1 ? 'ground' : cls;
      const p = this.nearestPassable(tx, ty, near, 12, sx, sy, owner) || this.nearestPassable(tx, ty, cls, 12, sx, sy, owner);
      if (!p) return null;
      tx = p[0]; ty = p[1];
    }
    if (sx === tx && sy === ty) return [[tx, ty]];
    const gen = ++this.gen;
    const gs = this.gs, from = this.from, seen = this.seen, closed = this.closed, heap = this.heap;
    const foot = cls === 'foot', tiles = g.map.tiles, blocked = g.blocked, sp = this.speeds(cls), N = g.H;
    // same answer as pass(), but open ground (nearly every tile) is settled right here
    const pass = (x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= N) return 0;
      const i = y * W + x;
      if (sp[tiles[i]] <= 0) return 0;
      return blocked[i] ? this.pass(x, y, cls, owner) : 1;
    };
    heap.clear();
    const start = sy * W + sx, goal = ty * W + tx;
    const H = (x, y) => {
      const dx = Math.abs(x - tx), dy = Math.abs(y - ty);
      return (dx + dy + (1.4142 - 2) * Math.min(dx, dy)) * 0.82;
    };
    gs[start] = 0; seen[start] = gen; from[start] = -1;
    heap.push(start, H(sx, sy));
    let best = start, bestH = H(sx, sy), exp = 0, found = false;
    while (heap.size) {
      const cur = heap.pop();
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      if (cur === goal) { found = true; break; }
      if (++exp > maxNodes) break;
      const cx = cur % W, cy = (cur / W) | 0;
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0], dy = DIRS[d][1];
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= g.H || closed[ny * W + nx] === gen) continue; // cheapest test first
        const p = pass(nx, ny);
        if (!p) continue;
        if (dx !== 0 && dy !== 0 && (pass(cx + dx, cy) !== 1 || pass(cx, cy + dy) !== 1)) continue;
        const ni = ny * W + nx;
        if (foot) {
          if (!this.stepOK(cur, ni, cls, owner)) continue;
          if (dx !== 0 && dy !== 0 && (!this.stepOK(cur, cy * W + cx + dx, cls, owner) || !this.stepOK(cur, (cy + dy) * W + cx, cls, owner))) continue;
        }
        const step = (dx !== 0 && dy !== 0 ? 1.4142 : 1) / sp[tiles[ni]] + (p === 2 ? 14 : 0);
        const ng = gs[cur] + step;
        if (seen[ni] !== gen || ng < gs[ni]) {
          seen[ni] = gen; gs[ni] = ng; from[ni] = cur;
          const h = H(nx, ny);
          heap.push(ni, ng + h);
          if (h < bestH) { bestH = h; best = ni; }
        }
      }
    }
    const end = found ? goal : best;
    const raw = [];
    for (let c = end; c >= 0; c = from[c]) {
      raw.push([c % W, (c / W) | 0]);
      if (c === start) break;
    }
    raw.reverse();
    return this.smooth(raw, cls, owner);
  }

  lineClear(x0, y0, x1, y1, cls, owner) {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const steps = Math.ceil(len / 0.3);
    const px = -dy / (len || 1) * 0.32, py = dx / (len || 1) * 0.32;
    const W = this.g.W;
    const sp0 = this.speedAt(y0 * W + x0, cls);
    const foot = cls === 'foot';
    let prev = foot ? this.level(y0 * W + x0, owner) : 0;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const cx = x0 + 0.5 + dx * k, cy = y0 + 0.5 + dy * k;
      let lc = 0;
      for (let n = 0; n < 3; n++) {
        const o = n === 2 ? -1 : n;
        const tx = Math.floor(cx + px * o), ty = Math.floor(cy + py * o);
        if (this.pass(tx, ty, cls, owner) !== 1) return false;
        if (o === 0 && this.speedAt(ty * W + tx, cls) < sp0 - 0.25) return false;
        if (!foot) continue;
        const l = this.level(ty * W + tx, owner);
        if (o === 0) { if (!(l === prev || l === 2 || prev === 2)) return false; lc = l; }
        else if (!(l === lc || l === 2 || lc === 2)) return false;
      }
      prev = lc;
    }
    return true;
  }

  smooth(path, cls, owner) {
    if (path.length <= 2) return path;
    const out = [path[0]];
    let i = 0;
    while (i < path.length - 1) {
      let j = Math.min(path.length - 1, i + 14);
      while (j > i + 1 && !this.lineClear(path[i][0], path[i][1], path[j][0], path[j][1], cls, owner)) j--;
      out.push(path[j]);
      i = j;
    }
    return out;
  }
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
