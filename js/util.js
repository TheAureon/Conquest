'use strict';
// Shared helpers: RNG, noise, math, heap, spatial hash, colors.
const TILE = 32;

// Pointy-top hexagon grid (odd-r offset coordinates). Sizes are in tiles: one hex covers about 4 tiles.
const HEX = {
  size: 1.25,
  axial(x, y) {
    const S = HEX.size;
    const q = (Math.sqrt(3) / 3 * x - y / 3) / S, r = (2 / 3 * y) / S, s = -q - r;
    let rq = Math.round(q), rr = Math.round(r);
    const rs = Math.round(s);
    const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
    if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
    return [rq, rr];
  },
  cell(x, y) { const [q, r] = HEX.axial(x, y); return [q + (r - (r & 1)) / 2, r]; },
  center(col, row) { const S = HEX.size, q = col - (row - (row & 1)) / 2; return [S * Math.sqrt(3) * (q + row / 2), S * 1.5 * row]; },
  toCube(col, row) { const q = col - (row - (row & 1)) / 2; return [q, row, -q - row]; },
  fromCube(q, r) { return [q + (r - (r & 1)) / 2, r]; },
  dist(c1, r1, c2, r2) {
    const [q1, s1, z1] = HEX.toCube(c1, r1), [q2, s2, z2] = HEX.toCube(c2, r2);
    return (Math.abs(q1 - q2) + Math.abs(s1 - s2) + Math.abs(z1 - z2)) / 2;
  },
  neighbors(col, row) {
    return (row & 1)
      ? [[col + 1, row], [col + 1, row - 1], [col, row - 1], [col - 1, row], [col, row + 1], [col + 1, row + 1]]
      : [[col + 1, row], [col, row - 1], [col - 1, row - 1], [col - 1, row], [col - 1, row + 1], [col, row + 1]];
  },
  ring(col, row, rad) {
    if (rad === 0) return [[col, row]];
    const out = [];
    for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad - 1; dc <= rad + 1; dc++) {
      const c = col + dc, r = row + dr;
      if (HEX.dist(col, row, c, r) === rad) out.push([c, r]);
    }
    return out;
  },
  line(c1, r1, c2, r2) {
    const n = HEX.dist(c1, r1, c2, r2);
    const [aq, ar] = HEX.toCube(c1, r1), [bq, br] = HEX.toCube(c2, r2);
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = n === 0 ? 0 : i / n;
      const q = aq + (bq - aq) * t + 1e-6, r = ar + (br - ar) * t + 1e-6, s = -q - r;
      let rq = Math.round(q), rr = Math.round(r);
      const rs = Math.round(s);
      const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
      if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
      out.push(HEX.fromCube(rq, rr));
    }
    return out;
  },
  dims(w, h) { return [Math.ceil(w / (Math.sqrt(3) * HEX.size)) + 3, Math.ceil(h / (1.5 * HEX.size)) + 3]; },
};

const Util = (() => {
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rng(seed) {
    const r = mulberry32(seed);
    r.int = (a, b) => a + Math.floor(r() * (b - a + 1));
    r.range = (a, b) => a + r() * (b - a);
    r.pick = (arr) => arr[Math.floor(r() * arr.length)];
    r.chance = (p) => r() < p;
    r.shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    };
    return r;
  }

  function hash2(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function valueNoise(seed) {
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
      const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
  }

  function fbm(noise, x, y, oct = 4) {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) {
      s += noise(x * f + i * 17.3, y * f - i * 9.1) * amp;
      norm += amp; amp *= 0.5; f *= 2;
    }
    return s / norm;
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  // ease-out with overshoot: 0 → ~1.1 → 1 (for pop-in animations)
  const backOut = (t, s = 1.70158) => { const u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; };
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  function angleDiff(a, b) {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function turnTo(a, b, maxStep) {
    const d = angleDiff(a, b);
    if (Math.abs(d) <= maxStep) return b;
    return a + Math.sign(d) * maxStep;
  }
  function fmtTime(s) {
    s = Math.max(0, Math.floor(s));
    const m = Math.floor(s / 60), ss = s % 60;
    return m + ':' + (ss < 10 ? '0' : '') + ss;
  }
  function fmt(n) { return Math.floor(n).toLocaleString('en-US'); }
  // Compact numbers for tight spots (top bar): 99,999 · 123.4k · 2.35M · 1.20B
  function short(n) {
    const a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a < 100000) return s + Math.floor(a).toLocaleString('en-US');
    if (a < 1e6) return s + (a / 1e3).toFixed(1) + 'k';
    if (a < 1e9) return s + (a / 1e6).toFixed(2) + 'M';
    return s + (a / 1e9).toFixed(2) + 'B';
  }
  // income rates: one decimal while small, compact when large
  function rate(n) { return Math.abs(n) < 1000 ? n.toFixed(1) : short(n); }

  class Heap {
    constructor(cap = 4096) { this.idx = new Int32Array(cap); this.pri = new Float32Array(cap); this.size = 0; }
    clear() { this.size = 0; }
    grow() {
      const ni = new Int32Array(this.idx.length * 2); ni.set(this.idx); this.idx = ni;
      const np = new Float32Array(this.pri.length * 2); np.set(this.pri); this.pri = np;
    }
    push(i, p) {
      if (this.size >= this.idx.length) this.grow();
      let n = this.size++;
      while (n > 0) {
        const parent = (n - 1) >> 1;
        if (this.pri[parent] <= p) break;
        this.idx[n] = this.idx[parent]; this.pri[n] = this.pri[parent];
        n = parent;
      }
      this.idx[n] = i; this.pri[n] = p;
    }
    pop() {
      const top = this.idx[0];
      const last = --this.size;
      if (last > 0) {
        const li = this.idx[last], lp = this.pri[last];
        let n = 0;
        for (;;) {
          let c = 2 * n + 1;
          if (c >= last) break;
          if (c + 1 < last && this.pri[c + 1] < this.pri[c]) c++;
          if (this.pri[c] >= lp) break;
          this.idx[n] = this.idx[c]; this.pri[n] = this.pri[c];
          n = c;
        }
        this.idx[n] = li; this.pri[n] = lp;
      }
      return top;
    }
  }

  class SpatialHash {
    constructor(w, h, cell) {
      this.cell = cell;
      this.cols = Math.ceil(w / cell) + 1;
      this.rows = Math.ceil(h / cell) + 1;
      this.cells = [];
      for (let i = 0; i < this.cols * this.rows; i++) this.cells.push([]);
    }
    clear() { for (const c of this.cells) c.length = 0; }
    insert(e) {
      const cx = clamp((e.x / this.cell) | 0, 0, this.cols - 1);
      const cy = clamp((e.y / this.cell) | 0, 0, this.rows - 1);
      this.cells[cy * this.cols + cx].push(e);
    }
    // Entities whose radius overlaps the circle (x,y,r). Buildings have a large radius so we pad the search.
    query(x, y, r, out) {
      out.length = 0;
      const pad = 80;
      const x0 = clamp(((x - r - pad) / this.cell) | 0, 0, this.cols - 1);
      const x1 = clamp(((x + r + pad) / this.cell) | 0, 0, this.cols - 1);
      const y0 = clamp(((y - r - pad) / this.cell) | 0, 0, this.rows - 1);
      const y1 = clamp(((y + r + pad) / this.cell) | 0, 0, this.rows - 1);
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          const cell = this.cells[cy * this.cols + cx];
          for (let i = 0; i < cell.length; i++) {
            const e = cell[i];
            const dx = e.x - x, dy = e.y - y, rr = r + e.radius;
            if (dx * dx + dy * dy <= rr * rr) out.push(e);
          }
        }
      }
      return out;
    }
  }

  return { rng, hash2, valueNoise, fbm, clamp, lerp, backOut, dist, angleDiff, turnTo, fmtTime, fmt, short, rate, Heap, SpatialHash };
})();

const Color = (() => {
  const cache = new Map();
  function parse(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  // f in [-1, 1]: negative darkens, positive lightens
  function shade(hex, f) {
    const key = hex + '|' + f.toFixed(3);
    let v = cache.get(key);
    if (v) return v;
    const [r, g, b] = parse(hex);
    const m = (c) => Math.round(f < 0 ? c * (1 + f) : c + (255 - c) * f);
    v = `rgb(${m(r)},${m(g)},${m(b)})`;
    cache.set(key, v);
    return v;
  }
  function rgba(hex, a) {
    const key = hex + '@' + a.toFixed(3);
    let v = cache.get(key);
    if (v) return v;
    const [r, g, b] = parse(hex);
    v = `rgba(${r},${g},${b},${a})`;
    cache.set(key, v);
    return v;
  }
  return { parse, shade, rgba };
})();
