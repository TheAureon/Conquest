'use strict';
// Low-poly 3D models built from primitives and merged into single geometries (vertex-colored).
// Units: +X is forward. Origin is on the ground at the unit's center. 1 unit = 1 tile.

const Models = (() => {
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), P = new THREE.Vector3();
  const col = (c) => new THREE.Color(c);

  class Builder {
    constructor() { this.parts = []; }
    add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      E.set(rx, ry, rz); Q.setFromEuler(E); P.set(x, y, z); S.set(1, 1, 1);
      M.compose(P, Q, S);
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(M);
      this.parts.push({ g, c: col(color) });
      return this;
    }
    box(w, h, d, c, x, y, z, ry = 0, rx = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz); }
    cyl(rt, rb, h, c, x, y, z, rx = 0, rz = 0, seg = 10, ry = 0) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y, z, rx, ry, rz); }
    sphere(r, c, x, y, z, seg = 10, half = false) {
      return this.add(new THREE.SphereGeometry(r, seg, Math.max(4, seg >> 1), 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI), c, x, y, z);
    }
    cone(r, h, c, x, y, z, seg = 8, rx = 0, rz = 0) { return this.add(new THREE.ConeGeometry(r, h, seg), c, x, y, z, rx, 0, rz); }
    torus(r, t, c, x, y, z, rx = Math.PI / 2) { return this.add(new THREE.TorusGeometry(r, t, 6, 20), c, x, y, z, rx, 0, 0); }
    oct(r, c, x, y, z, sy = 1, ry = 0) {
      const g = new THREE.OctahedronGeometry(r, 0); g.scale(1, sy, 1);
      return this.add(g, c, x, y, z, 0, ry, 0);
    }
    empty() { return !this.parts.length; }
    build() {
      if (!this.parts.length) return null;
      let n = 0;
      for (const p of this.parts) n += p.g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3);
      let o = 0;
      for (const p of this.parts) {
        const a = p.g.attributes.position.array, b = p.g.attributes.normal.array, k = p.g.attributes.position.count;
        pos.set(a, o * 3); nor.set(b, o * 3);
        for (let i = 0; i < k; i++) { cl[(o + i) * 3] = p.c.r; cl[(o + i) * 3 + 1] = p.c.g; cl[(o + i) * 3 + 2] = p.c.b; }
        o += k;
        p.g.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
      g.computeBoundingSphere();
      return g;
    }
  }

  const sh = (c, f) => Color.shade(c, f);
  const STEEL = '#3b424b', DARK = '#22272e', GLOW = '#8ff6ff';

  // ---------------------------------------------------------------- units
  function infantry(c, kind) {
    const body = new Builder(), glow = new Builder();
    const s = kind === 'exo' ? 1.45 : 1;
    body.cyl(0.07 * s, 0.08 * s, 0.2 * s, sh(c, -0.25), 0, 0.12 * s, 0);          // torso
    body.box(0.06 * s, 0.12 * s, 0.05 * s, DARK, 0, 0.05 * s, 0.045 * s);          // legs
    body.box(0.06 * s, 0.12 * s, 0.05 * s, DARK, 0, 0.05 * s, -0.045 * s);
    body.sphere(0.06 * s, kind === 'engineer' ? '#ffcc33' : sh(c, 0.1), 0, 0.28 * s, 0, 8);
    if (kind === 'engineer') {
      body.box(0.1, 0.1, 0.06, '#8a8f96', -0.08, 0.16, 0);                           // tool pack
      body.box(0.16, 0.025, 0.025, '#c9ced6', 0.1, 0.16, 0.07);                     // wrench
    } else if (kind === 'rocket') {
      body.cyl(0.035, 0.035, 0.3, '#3d4650', 0.02, 0.27, 0.06, 0, Math.PI / 2, 8);
      body.cyl(0.03, 0.03, 0.02, '#ff7a3d', 0.17, 0.27, 0.06, 0, Math.PI / 2, 8);
    } else if (kind === 'exo') {
      body.box(0.18, 0.12, 0.26, sh(c, -0.05), 0, 0.22, 0);                         // armor
      body.box(0.24, 0.05, 0.05, STEEL, 0.12, 0.16, 0.1);
      glow.box(0.04, 0.03, 0.08, GLOW, 0.07, 0.42, 0);
      glow.box(0.03, 0.03, 0.03, GLOW, 0.25, 0.16, 0.1);
    } else {
      body.box(0.22, 0.03, 0.03, DARK, 0.1, 0.16, 0.06);
    }
    return { body, glow, scale: 1.6 };
  }

  function unitModel(type, c) {
    let body = new Builder(), turret = null, glow = new Builder(), tglow = null, rotor = null, turretY = 0, rotorY = 0, scale = 1;
    switch (type) {
      case 'engineer': case 'rifleman': case 'rocket': case 'exo': {
        const m = infantry(c, type); body = m.body; glow = m.glow; scale = m.scale;
        break;
      }
      case 'buggy':
        body.box(0.46, 0.1, 0.28, sh(c, -0.2), 0, 0.14, 0);
        body.box(0.22, 0.1, 0.24, c, -0.03, 0.23, 0);
        body.box(0.06, 0.08, 0.22, '#9fd6ff', 0.1, 0.24, 0);
        for (const [x, z] of [[0.15, 0.16], [-0.15, 0.16], [0.15, -0.16], [-0.15, -0.16]]) body.cyl(0.07, 0.07, 0.06, '#1c2026', x, 0.07, z, Math.PI / 2, 0, 10);
        turret = new Builder(); turretY = 0.3;
        turret.cyl(0.05, 0.06, 0.06, sh(c, -0.35), 0, 0.02, 0);
        turret.box(0.24, 0.03, 0.03, DARK, 0.12, 0.04, 0);
        break;
      case 'tank': case 'artillery': {
        const art = type === 'artillery';
        body.box(0.62, 0.12, 0.12, DARK, 0, 0.07, 0.2);
        body.box(0.62, 0.12, 0.12, DARK, 0, 0.07, -0.2);
        body.box(0.58, 0.14, 0.34, sh(c, -0.2), 0, 0.17, 0);
        body.box(0.12, 0.05, 0.3, sh(c, -0.4), -0.26, 0.24, 0);
        turret = new Builder(); turretY = 0.24;
        if (art) {
          turret.box(0.24, 0.12, 0.24, c, -0.04, 0.06, 0);
          turret.cyl(0.035, 0.045, 0.62, STEEL, 0.3, 0.2, 0, 0, -Math.PI / 2 + 0.45, 10);
          turret.cyl(0.05, 0.05, 0.05, DARK, 0.56, 0.32, 0, 0, -Math.PI / 2 + 0.45, 10);
        } else {
          turret.cyl(0.15, 0.17, 0.11, c, 0, 0.06, 0, 0, 0, 12);
          turret.box(0.14, 0.05, 0.1, sh(c, 0.2), -0.03, 0.13, 0.05);
          turret.cyl(0.03, 0.035, 0.42, STEEL, 0.3, 0.07, 0, 0, Math.PI / 2, 10);
          turret.cyl(0.045, 0.045, 0.06, DARK, 0.5, 0.07, 0, 0, Math.PI / 2, 10);
        }
        break;
      }
      case 'hovertank':
        body.box(0.56, 0.1, 0.36, sh(c, -0.2), 0, 0.1, 0);
        body.box(0.2, 0.1, 0.48, sh(c, -0.3), -0.18, 0.1, 0);
        body.cone(0.2, 0.2, sh(c, -0.1), 0.34, 0.1, 0, 4, 0, -Math.PI / 2);
        glow.box(0.5, 0.02, 0.4, GLOW, 0, 0.03, 0);
        glow.box(0.04, 0.06, 0.1, GLOW, -0.3, 0.1, 0.16); glow.box(0.04, 0.06, 0.1, GLOW, -0.3, 0.1, -0.16);
        turret = new Builder(); turretY = 0.17;
        turret.box(0.24, 0.1, 0.22, c, -0.02, 0.05, 0);
        turret.box(0.32, 0.04, 0.04, STEEL, 0.2, 0.06, 0.07); turret.box(0.32, 0.04, 0.04, STEEL, 0.2, 0.06, -0.07);
        tglow = new Builder(); tglow.box(0.04, 0.045, 0.045, GLOW, 0.37, 0.06, 0.07).box(0.04, 0.045, 0.045, GLOW, 0.37, 0.06, -0.07);
        break;
      case 'titan':
        for (const z of [0.22, -0.22]) {
          body.box(0.16, 0.5, 0.14, STEEL, 0, 0.25, z);
          body.box(0.32, 0.08, 0.2, DARK, 0.06, 0.04, z);
        }
        body.box(0.5, 0.36, 0.62, sh(c, -0.25), 0, 0.66, 0);
        turret = new Builder(); turretY = 0.84;
        turret.box(0.42, 0.26, 0.46, c, 0, 0.06, 0);
        turret.box(0.2, 0.1, 0.2, sh(c, 0.25), 0.1, 0.22, 0);
        for (const z of [0.36, -0.36]) {
          turret.box(0.24, 0.18, 0.16, STEEL, 0.05, -0.04, z);
          turret.cyl(0.05, 0.06, 0.6, STEEL, 0.4, -0.04, z, 0, Math.PI / 2, 10);
        }
        tglow = new Builder();
        tglow.box(0.04, 0.05, 0.16, '#ff4747', 0.22, 0.14, 0);
        tglow.cyl(0.04, 0.04, 0.04, GLOW, 0.71, -0.04, 0.36, 0, Math.PI / 2, 8).cyl(0.04, 0.04, 0.04, GLOW, 0.71, -0.04, -0.36, 0, Math.PI / 2, 8);
        scale = 1.1;
        break;
      case 'drone':
        body.box(0.18, 0.08, 0.14, c, 0, 0, 0);
        body.box(0.5, 0.025, 0.04, DARK, 0, 0.01, 0, Math.PI / 4);
        body.box(0.5, 0.025, 0.04, DARK, 0, 0.01, 0, -Math.PI / 4);
        glow.box(0.03, 0.03, 0.05, '#ff4747', 0.1, 0, 0);
        rotor = new Builder(); rotorY = 0.04;
        for (const [x, z] of [[0.17, 0.17], [0.17, -0.17], [-0.17, 0.17], [-0.17, -0.17]]) rotor.box(0.16, 0.008, 0.025, '#d8dde3', x, 0, z);
        break;
      case 'gunship':
        body.box(0.7, 0.14, 0.18, sh(c, -0.15), 0, 0, 0);
        body.cone(0.1, 0.22, sh(c, -0.15), 0.45, 0, 0, 8, 0, -Math.PI / 2);
        body.box(0.12, 0.08, 0.14, '#9fd6ff', 0.3, 0.06, 0);
        body.box(0.16, 0.035, 0.7, DARK, 0.02, -0.03, 0);
        for (const z of [0.33, -0.33]) body.cyl(0.04, 0.04, 0.22, STEEL, 0.06, -0.06, z, 0, Math.PI / 2, 8);
        body.box(0.36, 0.05, 0.05, DARK, -0.5, 0.04, 0);
        body.box(0.06, 0.14, 0.18, c, -0.66, 0.08, 0);
        rotor = new Builder(); rotorY = 0.12;
        rotor.box(1.1, 0.01, 0.05, '#d8dde3', 0, 0, 0).box(0.05, 0.01, 1.1, '#d8dde3', 0, 0, 0);
        break;
    }
    if (scale === 1) scale = 1.3;
    return { body, turret, glow, tglow, rotor, turretY, rotorY, scale };
  }

  // ---------------------------------------------------------------- buildings (origin at footprint center)
  const CITY_TOWERS = [[-0.5, -0.45, 0.5, 0.42, 0.35], [0.45, -0.5, 0.55, 0.5, 0.55], [-0.5, 0.45, 0.45, 0.5, 0.45],
    [0.45, 0.42, 0.5, 0.5, 0.4], [0, 0, 0.45, 0.45, 0.8], [-0.1, 0.62, 0.32, 0.3, 0.3], [0.62, 0.05, 0.3, 0.35, 0.35]];

  function cityModel(c, level, capital, neutral) {
    const body = new Builder(), glow = new Builder();
    body.box(1.9, 0.08, 1.9, '#5a5e63', 0, 0.04, 0);
    body.box(1.7, 0.04, 1.7, '#6c7076', 0, 0.09, 0);
    if (level >= 3) {
      const wc = sh(c, -0.3);
      body.box(1.94, 0.18, 0.08, wc, 0, 0.12, 0.93).box(1.94, 0.18, 0.08, wc, 0, 0.12, -0.93);
      body.box(0.08, 0.18, 1.94, wc, 0.93, 0.12, 0).box(0.08, 0.18, 1.94, wc, -0.93, 0.12, 0);
    }
    const n = Math.min(CITY_TOWERS.length, 2 + level);
    const roof = neutral ? '#8d9196' : c;
    for (let i = 0; i < n; i++) {
      const [x, z, w, d, h0] = CITY_TOWERS[i];
      const h = h0 * (0.7 + level * 0.18) + (i === 4 ? level * 0.12 : 0);
      body.box(w, h, d, i % 2 ? '#9ba1a8' : '#b3b8be', x, 0.11 + h / 2, z);
      body.box(w * 0.9, 0.05, d * 0.9, sh(roof, i % 2 ? -0.15 : 0), x, 0.11 + h + 0.02, z);
      // window strips
      for (let k = 1; k * 0.16 < h - 0.05; k++) glow.box(w + 0.005, 0.03, d * 0.6, '#ffe8a8', x, 0.11 + k * 0.16, z);
    }
    if (capital) {
      body.cyl(0.05, 0.07, 1.6, '#2a2f36', 0.2, 0.8, -0.2, 0, 0, 8);
      body.box(0.04, 0.22, 0.34, c, 0.2, 1.45, -0.03);
      glow.sphere(0.07, '#ffffff', 0.2, 1.65, -0.2, 8);
    }
    return { body, glow };
  }

  function buildingModel(type, c, size) {
    const body = new Builder(), glow = new Builder();
    let turret = null, tglow = null, turretY = 0, spin = null, spinY = 0;
    const S = size;
    switch (type) {
      case 'barracks':
        body.box(S * 0.92, 0.08, S * 0.92, '#4a5058', 0, 0.04, 0);
        body.box(1.5, 0.5, 0.9, '#6b737c', 0, 0.33, -0.3);
        body.box(1.56, 0.08, 0.96, c, 0, 0.62, -0.3);
        for (let i = 0; i < 4; i++) body.box(0.26, 0.3, 0.05, DARK, -0.54 + i * 0.36, 0.23, 0.16);
        body.box(1.5, 0.05, 0.5, '#8a929b', 0, 0.1, 0.55);
        body.cyl(0.02, 0.02, 0.9, '#cccccc', 0.7, 0.5, 0.7, 0, 0, 6);
        body.box(0.02, 0.18, 0.3, c, 0.7, 0.86, 0.85);
        break;
      case 'factory':
        body.box(S * 0.94, 0.08, S * 0.94, '#4a4f55', 0, 0.04, 0);
        body.box(1.6, 0.6, 1.2, '#79808a', 0, 0.38, -0.2);
        for (let i = 0; i < 3; i++) body.box(0.5, 0.18, 1.2, sh(c, -0.15), -0.53 + i * 0.53, 0.75, -0.2, 0, 0, 0.35);
        body.box(0.8, 0.45, 0.05, '#2a2e34', 0, 0.3, 0.41);
        body.box(0.84, 0.05, 0.06, '#ffcc33', 0, 0.55, 0.42);
        body.cyl(0.1, 0.13, 1.1, '#3a3f46', 0.65, 0.6, -0.6, 0, 0, 10);
        break;
      case 'hangar':
        body.box(S * 0.94, 0.06, S * 0.94, '#3e434a', 0, 0.03, 0);
        body.add(new THREE.CylinderGeometry(0.75, 0.75, 1.6, 16, 1, false, 0, Math.PI), sh(c, -0.2), 0, 0.06, -0.15, Math.PI / 2, 0, Math.PI / 2);
        body.box(1.7, 0.02, 0.5, '#25292f', 0, 0.07, 0.68);
        for (let i = 0; i < 6; i++) glow.box(0.12, 0.02, 0.04, '#ffd23d', -0.7 + i * 0.28, 0.085, 0.68);
        glow.box(0.04, 0.6, 0.04, GLOW, 0.8, 0.36, 0.6);
        break;
      case 'lab':
        body.box(S * 0.9, 0.12, S * 0.9, '#c9d0d8', 0, 0.06, 0);
        body.cyl(0.7, 0.75, 0.3, sh(c, -0.15), 0, 0.27, 0, 0, 0, 16);
        glow.sphere(0.55, '#7fe0ff', 0, 0.42, 0, 16, true);
        spin = new Builder(); spinY = 0.75;
        spin.torus(0.78, 0.03, '#7ff6ff', 0, 0, 0);
        break;
      case 'extractor':
        body.box(0.9, 0.1, 0.9, '#41464e', 0, 0.05, 0);
        body.box(0.12, 0.7, 0.12, STEEL, -0.28, 0.4, -0.28).box(0.12, 0.7, 0.12, STEEL, 0.28, 0.4, -0.28);
        body.box(0.7, 0.1, 0.16, c, 0, 0.75, -0.28);
        glow.oct(0.18, '#c07bff', 0, 0.3, 0.1, 1.6);
        break;
      case 'depot':
        body.box(S * 0.94, 0.06, S * 0.94, '#4b5047', 0, 0.03, 0);
        for (const [x, z, s] of [[-0.45, -0.45, 0.55], [0.3, -0.5, 0.42], [-0.5, 0.35, 0.45], [0.35, 0.35, 0.7]]) {
          body.box(s, s * 0.8, s, '#8b7a55', x, 0.06 + s * 0.4, z);
          body.box(s + 0.02, 0.04, s + 0.02, '#4d4430', x, 0.06 + s * 0.6, z);
        }
        body.box(0.3, 0.1, 0.2, c, 0.35, 0.68, 0.35);
        break;
      case 'radar':
        body.box(S * 0.9, 0.1, S * 0.9, '#41464e', 0, 0.05, 0);
        body.cyl(0.12, 0.2, 0.8, sh(c, -0.2), 0, 0.5, 0, 0, 0, 10);
        spin = new Builder(); spinY = 0.95;
        spin.add(new THREE.SphereGeometry(0.6, 14, 6, 0, Math.PI * 2, 0, Math.PI / 3), '#c9d1da', 0.1, 0.1, 0, 0, 0, Math.PI / 2 + 0.4);
        spin.cyl(0.02, 0.02, 0.5, '#888', 0.22, 0.15, 0, 0, Math.PI / 2 - 0.4, 6);
        glow.sphere(0.06, '#ff4747', 0, 0.95, 0, 6);
        break;
      case 'turret': case 'plasmatower': {
        const pl = type === 'plasmatower';
        body.cyl(0.42, 0.46, 0.18, '#4a5058', 0, 0.09, 0, 0, 0, 12);
        if (pl) {
          body.cyl(0.16, 0.3, 1.1, sh(c, -0.2), 0, 0.7, 0, 0, 0, 8);
          turret = new Builder(); turretY = 1.3;
          turret.box(0.5, 0.1, 0.1, STEEL, 0.25, 0, 0);
          tglow = new Builder(); tglow.sphere(0.17, '#c9a8ff', 0, 0, 0, 10);
        } else {
          body.cyl(0.28, 0.32, 0.25, sh(c, -0.2), 0, 0.3, 0, 0, 0, 10);
          turret = new Builder(); turretY = 0.5;
          turret.box(0.3, 0.18, 0.3, c, 0, 0, 0);
          turret.box(0.36, 0.04, 0.04, DARK, 0.3, 0.02, 0.07).box(0.36, 0.04, 0.04, DARK, 0.3, 0.02, -0.07);
        }
        break;
      }
    }
    return { body, glow, turret, tglow, turretY, spin, spinY };
  }

  function depositModel() {
    const glow = new Builder();
    glow.oct(0.13, '#9b5cf0', -0.15, 0.15, 0.08, 2.0, 0.3);
    glow.oct(0.16, '#c693ff', 0.08, 0.22, -0.05, 2.2, 0.9);
    glow.oct(0.1, '#7b3fd1', 0.2, 0.12, 0.15, 1.8, 0.1);
    glow.oct(0.09, '#d9b8ff', -0.05, 0.1, 0.22, 1.6, 0.5);
    return glow.build();
  }

  function treeGeometry() {
    const b = new Builder();
    b.cyl(0.04, 0.06, 0.25, '#5a3d24', 0, 0.12, 0, 0, 0, 6);
    b.cone(0.26, 0.45, '#2f5e2b', 0, 0.42, 0, 7);
    b.cone(0.19, 0.35, '#3d7536', 0, 0.62, 0, 7);
    return b.build();
  }

  function rockGeometry() {
    const b = new Builder();
    b.oct(0.25, '#77716a', 0, 0.1, 0, 0.8, 0.4);
    b.oct(0.16, '#8c857c', 0.18, 0.06, 0.1, 0.7, 1.1);
    return b.build();
  }

  return { Builder, unitModel, cityModel, buildingModel, depositModel, treeGeometry, rockGeometry };
})();
