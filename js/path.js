'use strict';
// A* pathfinding on the tile grid with terrain costs, building blocking, gates, wall breaching and path smoothing.
// Movement classes: 'ground', 'hover', 'naval' ('air' never paths).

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

  speedAt(i, cls) {
    const t = TERRAIN[this.g.map.tiles[i]];
    return cls === 'hover' ? t.hover : cls === 'naval' ? (t.naval || 0) : t.ground;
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
    if (cls !== 'naval' && g.hostile(owner, b.owner)) return 2;
    return 0;
  }

  passable(x, y, cls, owner) { return this.pass(x, y, cls, owner) === 1; }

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
      const p = this.nearestPassable(tx, ty, cls, 12, sx, sy, owner);
      if (!p) return null;
      tx = p[0]; ty = p[1];
    }
    if (sx === tx && sy === ty) return [[tx, ty]];
    const gen = ++this.gen;
    const gs = this.gs, from = this.from, seen = this.seen, closed = this.closed, heap = this.heap;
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
        const p = this.pass(nx, ny, cls, owner);
        if (!p) continue;
        if (dx !== 0 && dy !== 0 && (this.pass(cx + dx, cy, cls, owner) !== 1 || this.pass(cx, cy + dy, cls, owner) !== 1)) continue;
        const ni = ny * W + nx;
        if (closed[ni] === gen) continue;
        const step = (dx !== 0 && dy !== 0 ? 1.4142 : 1) / this.speedAt(ni, cls) + (p === 2 ? 14 : 0);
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
    const sp0 = this.speedAt(y0 * this.g.W + x0, cls);
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const cx = x0 + 0.5 + dx * k, cy = y0 + 0.5 + dy * k;
      for (const o of [0, 1, -1]) {
        const tx = Math.floor(cx + px * o), ty = Math.floor(cy + py * o);
        if (this.pass(tx, ty, cls, owner) !== 1) return false;
        if (o === 0 && this.speedAt(ty * this.g.W + tx, cls) < sp0 - 0.25) return false;
      }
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
