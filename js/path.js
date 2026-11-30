'use strict';
// A* pathfinding on the tile grid with terrain costs, building blocking and path smoothing.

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
    return cls === 'hover' ? t.hover : t.ground;
  }

  passable(x, y, cls) {
    const g = this.g;
    if (x < 0 || y < 0 || x >= g.W || y >= g.H) return false;
    const i = y * g.W + x;
    if (g.blocked[i]) return false;
    return this.speedAt(i, cls) > 0;
  }

  nearestPassable(tx, ty, cls, maxR = 10, fromX, fromY) {
    if (this.passable(tx, ty, cls)) return [tx, ty];
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx, y = ty + dy;
        if (!this.passable(x, y, cls)) continue;
        const d = fromX !== undefined ? Math.hypot(x - fromX, y - fromY) : Math.hypot(dx, dy);
        if (d < bd) { bd = d; best = [x, y]; }
      }
      if (best) return best;
    }
    return null;
  }

  // Returns array of [x,y] tiles from start to goal (smoothed), or null.
  find(sx, sy, tx, ty, cls, maxNodes = 30000) {
    const g = this.g, W = g.W;
    if (!this.passable(tx, ty, cls)) {
      const p = this.nearestPassable(tx, ty, cls, 12, sx, sy);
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
        if (!this.passable(nx, ny, cls)) continue;
        if (dx !== 0 && dy !== 0 && (!this.passable(cx + dx, cy, cls) || !this.passable(cx, cy + dy, cls))) continue;
        const ni = ny * W + nx;
        if (closed[ni] === gen) continue;
        const step = (dx !== 0 && dy !== 0 ? 1.4142 : 1) / this.speedAt(ni, cls);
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
    return this.smooth(raw, cls);
  }

  lineClear(x0, y0, x1, y1, cls) {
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
        if (!this.passable(tx, ty, cls)) return false;
        // avoid smoothing off roads into slow terrain
        if (o === 0 && this.speedAt(ty * this.g.W + tx, cls) < sp0 - 0.25) return false;
      }
    }
    return true;
  }

  smooth(path, cls) {
    if (path.length <= 2) return path;
    const out = [path[0]];
    let i = 0;
    while (i < path.length - 1) {
      let j = Math.min(path.length - 1, i + 14);
      while (j > i + 1 && !this.lineClear(path[i][0], path[i][1], path[j][0], path[j][1], cls)) j--;
      out.push(path[j]);
      i = j;
    }
    return out;
  }
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
