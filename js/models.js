'use strict';
// Low-poly 3D models built from primitives and merged into single geometries (vertex-colored).
// Units: +X is forward. Origin is on the ground at the unit's center. 1 unit = 1 tile.

const Models = (() => {
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), P = new THREE.Vector3();
  const col = (c) => new THREE.Color(c);

  // ---------------------------------------------------------------- army skins
  // A skin recolours the *neutral* parts of a model (hulls, armour, metal) and optionally its glow;
  // saturated team-colour parts are never touched, so every nation stays recognisable.
  //   tone: [hue, sat, baseLightness, lightnessScale]   pal: camo palette picked per part   glow: replaces cyan glows
  const SKINS = {
    standard: { label: 'Standard issue' },
    desert: { label: 'Desert', tone: [0.09, 0.34, 0.2, 0.72] },
    arctic: { label: 'Arctic', tone: [0.58, 0.14, 0.48, 0.52] },
    carbon: { label: 'Carbon', tone: [0.6, 0.12, 0.05, 0.34] },
    woodland: { label: 'Woodland Camo', pal: ['#4b5a2e', '#6b5b3a', '#2f3a22', '#7a7048'] },
    urban: { label: 'Urban Digital', pal: ['#5c636b', '#8a9098', '#3b4047', '#b0b5bb'] },
    tiger: { label: 'Tiger Stripe', pal: ['#d9822b', '#2a2420', '#e8a24a', '#3a2c22'] },
    neon: { label: 'Neon Runner', tone: [0.75, 0.25, 0.06, 0.3], glow: '#ff40c8' },
    hazard: { label: 'Hazard', pal: ['#e8c21a', '#1d1d1d', '#e8c21a', '#2c2c2c'], glow: '#ffe14d' },
    gold: { label: 'Gilded', tone: [0.12, 0.78, 0.24, 0.55], glow: '#ffe08a' },
    chrome: { label: 'Chrome', tone: [0.6, 0.08, 0.5, 0.5], glow: '#ffffff' },
    inferno: { label: 'Inferno', tone: [0.02, 0.45, 0.07, 0.28], glow: '#ff6224' },
  };
  let activeSkin = null;
  const HSL = {};
  function skinned(hex, idx) {
    const sk = activeSkin;
    const c = col(hex);
    c.getHSL(HSL);
    if (sk.glow && HSL.s > 0.5 && HSL.l > 0.55 && HSL.h > 0.42 && HSL.h < 0.6) return col(sk.glow); // cyan energy glows
    if (HSL.s > 0.3) return c;                                                                       // team colour, lights, accents
    if (sk.pal) {
      const h = ((idx * 2654435761) >>> 0) % sk.pal.length;
      const out = col(sk.pal[h]);
      out.offsetHSL(0, 0, (HSL.l - 0.32) * 0.35);
      return out;
    }
    const [hh, ss, l0, lk] = sk.tone;
    return c.setHSL(hh, ss, Math.min(0.95, l0 + HSL.l * lk));
  }
  // build a model (or anything made with Builder) wearing a skin
  function withSkin(id, fn) {
    const sk = id && SKINS[id] && id !== 'standard' ? SKINS[id] : null;
    const prev = activeSkin; activeSkin = sk;
    try { return fn(); } finally { activeSkin = prev; }
  }

  class Builder {
    constructor() { this.parts = []; }
    add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      E.set(rx, ry, rz); Q.setFromEuler(E); P.set(x, y, z); S.set(1, 1, 1);
      M.compose(P, Q, S);
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(M);
      this.parts.push({ g, c: activeSkin ? skinned(color, this.parts.length) : col(color) });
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
    } else if (kind === 'scout') {
      body.box(0.16, 0.025, 0.025, DARK, 0.08, 0.17, 0.06);
      body.box(0.03, 0.12, 0.03, '#9aa3ad', -0.05, 0.36, 0.03);                      // antenna
    } else if (kind === 'gunner') {
      body.box(0.3, 0.05, 0.05, DARK, 0.12, 0.17, 0.06);
      body.box(0.08, 0.08, 0.1, '#3d4650', -0.06, 0.17, 0);                          // ammo pack
      body.box(0.04, 0.05, 0.05, '#c9a227', 0.02, 0.14, 0.09);
    } else if (kind === 'sniper') {
      body.box(0.38, 0.025, 0.025, DARK, 0.16, 0.17, 0.06);
      body.box(0.08, 0.035, 0.035, '#4a5560', 0.08, 0.2, 0.06);                      // scope
      body.box(0.16, 0.05, 0.2, '#56603f', 0, 0.2, 0);                               // ghillie
    } else if (kind === 'medic') {
      body.box(0.12, 0.1, 0.14, '#f2f4f6', -0.04, 0.17, 0);
      glow.box(0.02, 0.06, 0.02, '#ff3b3b', -0.11, 0.18, 0).box(0.02, 0.02, 0.07, '#ff3b3b', -0.11, 0.18, 0);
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
      case 'engineer': case 'rifleman': case 'rocket': case 'exo': case 'scout': case 'gunner': case 'sniper': case 'medic': {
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
      case 'lighttank':
        body.box(0.5, 0.1, 0.1, DARK, 0, 0.06, 0.16).box(0.5, 0.1, 0.1, DARK, 0, 0.06, -0.16);
        body.box(0.48, 0.12, 0.28, sh(c, -0.15), 0, 0.15, 0);
        turret = new Builder(); turretY = 0.21;
        turret.box(0.2, 0.09, 0.18, c, -0.02, 0.05, 0);
        turret.cyl(0.022, 0.026, 0.32, STEEL, 0.2, 0.05, 0, 0, Math.PI / 2, 8);
        break;
      case 'transporter':
        for (const x of [0.2, 0, -0.2]) for (const z of [0.18, -0.18]) body.cyl(0.07, 0.07, 0.06, '#1c2026', x, 0.07, z, Math.PI / 2, 0, 10);
        body.box(0.66, 0.2, 0.34, sh(c, -0.2), 0, 0.2, 0);
        body.box(0.2, 0.12, 0.32, sh(c, -0.05), 0.24, 0.32, 0, 0, 0, -0.35);
        body.box(0.04, 0.08, 0.3, '#9fd6ff', 0.33, 0.27, 0);
        body.box(0.3, 0.03, 0.36, c, -0.12, 0.31, 0);
        turret = new Builder(); turretY = 0.33;
        turret.cyl(0.05, 0.06, 0.06, DARK, -0.05, 0.03, 0);
        turret.box(0.2, 0.025, 0.025, DARK, 0.06, 0.05, 0);
        break;
      case 'missiletruck':
        for (const x of [0.22, 0.02, -0.18]) for (const z of [0.16, -0.16]) body.cyl(0.07, 0.07, 0.06, '#1c2026', x, 0.07, z, Math.PI / 2, 0, 10);
        body.box(0.7, 0.1, 0.3, sh(c, -0.25), 0, 0.15, 0);
        body.box(0.18, 0.18, 0.3, c, 0.24, 0.27, 0);
        body.box(0.06, 0.08, 0.26, '#9fd6ff', 0.33, 0.29, 0);
        turret = new Builder(); turretY = 0.22;
        turret.box(0.34, 0.16, 0.26, '#4b5560', -0.12, 0.12, 0, 0, 0, 0.35);
        for (const z of [0.07, -0.07]) for (const yy of [0.15, 0.22]) turret.cyl(0.025, 0.025, 0.02, '#ff7a3d', 0.04, yy, z, 0, Math.PI / 2 - 0.35, 6);
        break;
      case 'chopper':
        body.box(0.64, 0.2, 0.24, sh(c, -0.15), 0, 0, 0);
        body.box(0.16, 0.14, 0.2, '#9fd6ff', 0.3, 0.02, 0);
        body.box(0.4, 0.05, 0.05, DARK, -0.48, 0.05, 0);
        body.box(0.05, 0.16, 0.12, c, -0.66, 0.1, 0);
        body.box(0.5, 0.03, 0.03, DARK, 0, -0.14, 0.12).box(0.5, 0.03, 0.03, DARK, 0, -0.14, -0.12);
        rotor = new Builder(); rotorY = 0.14;
        rotor.box(1.3, 0.01, 0.05, '#d8dde3', 0, 0, 0).box(0.05, 0.01, 1.3, '#d8dde3', 0, 0, 0);
        break;
      case 'builderboat':
        body.box(0.56, 0.12, 0.3, '#d9dde2', 0, 0.06, 0);
        body.box(0.16, 0.2, 0.3, sh(c, -0.1), -0.16, 0.2, 0);
        body.box(0.04, 0.4, 0.04, '#ffcc33', 0.12, 0.3, 0);
        body.box(0.3, 0.03, 0.03, '#ffcc33', 0.25, 0.48, 0);
        break;
      case 'speedboat':
        body.box(0.6, 0.1, 0.24, '#e6e9ed', 0, 0.05, 0);
        body.cone(0.12, 0.22, '#e6e9ed', 0.38, 0.05, 0, 4, 0, -Math.PI / 2);
        body.box(0.2, 0.08, 0.2, c, -0.06, 0.14, 0);
        body.box(0.06, 0.06, 0.18, '#9fd6ff', 0.06, 0.15, 0);
        turret = new Builder(); turretY = 0.18;
        turret.box(0.22, 0.025, 0.025, DARK, 0.1, 0.02, 0).cyl(0.04, 0.05, 0.05, DARK, 0, 0, 0);
        break;
      case 'barge':
        body.box(0.9, 0.14, 0.48, '#6b737c', 0, 0.07, 0);
        body.box(0.92, 0.06, 0.06, c, 0, 0.17, 0.24).box(0.92, 0.06, 0.06, c, 0, 0.17, -0.24);
        body.box(0.18, 0.22, 0.4, sh(c, -0.2), -0.36, 0.25, 0);
        body.box(0.04, 0.12, 0.46, '#3a4048', 0.45, 0.2, 0);
        break;
      case 'destroyer':
        body.box(1.1, 0.16, 0.36, '#7a838d', 0, 0.08, 0);
        body.cone(0.18, 0.34, '#7a838d', 0.72, 0.08, 0, 4, 0, -Math.PI / 2);
        body.box(0.36, 0.22, 0.26, sh(c, -0.15), -0.12, 0.27, 0);
        body.box(0.16, 0.18, 0.18, c, -0.12, 0.47, 0);
        body.cyl(0.015, 0.015, 0.4, '#bbb', -0.2, 0.6, 0, 0, 0, 5);
        body.cyl(0.06, 0.07, 0.2, '#4a5058', -0.42, 0.3, 0, 0, 0, 8);
        turret = new Builder(); turretY = 0.2;
        turret.cyl(0.11, 0.12, 0.08, c, 0.36, 0.02, 0, 0, 0, 10);
        turret.cyl(0.025, 0.03, 0.32, STEEL, 0.52, 0.05, 0.04, 0, Math.PI / 2, 8).cyl(0.025, 0.03, 0.32, STEEL, 0.52, 0.05, -0.04, 0, Math.PI / 2, 8);
        break;
      case 'submarine':
        body.add(new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.13, 0.7, 4, 10) : new THREE.CylinderGeometry(0.13, 0.13, 0.9, 10), '#3c444c', 0, 0.02, 0, 0, 0, Math.PI / 2);
        body.box(0.2, 0.18, 0.1, sh(c, -0.25), 0.05, 0.16, 0);
        body.box(0.02, 0.12, 0.02, '#9aa3ad', 0.08, 0.3, 0);
        body.box(0.08, 0.1, 0.02, sh(c, -0.25), -0.44, 0.04, 0);
        break;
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
    body.cyl(HEX.size * 0.98, HEX.size * 0.98, 0.08, '#5a5e63', 0, 0.04, 0, 0, 0, 6);
    body.cyl(HEX.size * 0.9, HEX.size * 0.9, 0.04, '#6c7076', 0, 0.09, 0, 0, 0, 6);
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
      case 'admin':
        // regional seat of government: hall with columns and a dome
        body.box(S * 0.94, 0.1, S * 0.94, '#c9d0d8', 0, 0.05, 0);
        body.box(1.5, 0.12, 1.2, '#b9c0c8', 0, 0.16, 0);
        body.box(1.3, 0.42, 0.85, '#e2e6ea', 0, 0.43, -0.08);
        body.box(1.36, 0.07, 0.91, sh(c, -0.1), 0, 0.67, -0.08);
        for (let i = 0; i < 5; i++) body.cyl(0.05, 0.055, 0.42, '#f2f4f6', -0.5 + i * 0.25, 0.43, 0.46, 0, 0, 8);
        body.box(1.36, 0.06, 0.24, '#e2e6ea', 0, 0.67, 0.46);
        body.cyl(0.36, 0.38, 0.16, '#d5dadf', 0, 0.78, -0.08, 0, 0, 16);
        body.sphere(0.34, sh(c, -0.1), 0, 0.86, -0.08, 16, true);
        body.cyl(0.015, 0.015, 0.4, '#4a4f55', 0, 1.35, -0.08, 0, 0, 6);
        body.box(0.02, 0.12, 0.2, c, 0, 1.47, 0.02);
        glow.sphere(0.04, '#ffd23d', 0, 1.56, -0.08, 8);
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
      case 'harbor':
        body.box(S * 0.94, 0.12, S * 0.94, '#6b6253', 0, 0.06, 0);
        body.box(1.1, 0.4, 0.7, '#8a929b', -0.3, 0.32, -0.4);
        body.box(1.16, 0.06, 0.76, c, -0.3, 0.55, -0.4);
        body.box(0.1, 1.1, 0.1, '#ffcc33', 0.6, 0.6, 0.5);
        body.box(0.9, 0.08, 0.08, '#ffcc33', 0.3, 1.12, 0.5);
        body.box(0.04, 0.4, 0.04, '#555', -0.1, 0.9, 0.5);
        body.box(0.3, 0.2, 0.3, '#b86b3a', 0.35, 0.22, -0.55).box(0.3, 0.2, 0.3, '#3a7ab8', 0.35, 0.22, -0.2);
        for (let i = 0; i < 5; i++) body.cyl(0.04, 0.04, 0.3, '#5a4a3a', -0.8 + i * 0.4, 0.1, 0.9, 0, 0, 6);
        break;
      case 'hospital':
        body.box(S * 0.92, 0.08, S * 0.92, '#c9d0d8', 0, 0.04, 0);
        body.box(1.4, 0.55, 1.0, '#eef1f4', 0, 0.35, -0.1);
        body.box(1.44, 0.06, 1.04, c, 0, 0.65, -0.1);
        glow.box(0.12, 0.42, 0.04, '#ff3b3b', 0, 0.4, 0.42).box(0.42, 0.12, 0.04, '#ff3b3b', 0, 0.4, 0.42);
        glow.box(0.12, 0.02, 0.42, '#ff3b3b', 0, 0.69, -0.1).box(0.42, 0.02, 0.12, '#ff3b3b', 0, 0.69, -0.1);
        body.box(0.5, 0.02, 0.5, '#444c55', 0.45, 0.67, -0.35);
        break;
      case 'farm':
        body.box(S * 0.96, 0.05, S * 0.96, '#6b4f2e', 0, 0.025, 0);
        for (let i = 0; i < 6; i++) body.box(1.7, 0.1, 0.12, i % 2 ? '#a7c94a' : '#c9b13a', 0.05, 0.08, -0.75 + i * 0.3);
        body.box(0.4, 0.4, 0.4, '#a0412e', -0.65, 0.25, 0.65);
        body.cone(0.32, 0.25, '#5a2a20', -0.65, 0.57, 0.65, 4);
        body.cyl(0.1, 0.1, 0.6, '#c9ced6', 0.7, 0.3, 0.7, 0, 0, 8);
        body.box(0.12, 0.04, 0.12, c, 0.7, 0.62, 0.7);
        break;
      case 'goldmine':
        body.box(0.92, 0.12, 0.92, '#5b4a32', 0, 0.06, 0);
        body.box(0.1, 0.65, 0.1, '#6b4a2a', -0.3, 0.38, 0).box(0.1, 0.65, 0.1, '#6b4a2a', 0.3, 0.38, 0).box(0.72, 0.1, 0.12, '#6b4a2a', 0, 0.72, 0);
        body.box(0.12, 0.08, 0.6, c, 0, 0.8, 0);
        glow.oct(0.12, '#ffd34d', -0.1, 0.18, 0.25, 1.2).oct(0.09, '#ffe680', 0.15, 0.15, 0.3, 1.1);
        body.box(0.26, 0.14, 0.18, '#3a3f46', 0.2, 0.16, -0.25);
        break;
      case 'oilrig':
        for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) body.cyl(0.05, 0.06, 0.9, '#5a636d', x, -0.25, z, 0, 0, 6);
        body.box(0.9, 0.1, 0.9, '#7a838d', 0, 0.22, 0);
        body.box(0.4, 0.3, 0.4, sh(c, -0.15), -0.15, 0.42, -0.15);
        body.cyl(0.03, 0.12, 0.9, '#c9a227', 0.2, 0.7, 0.2, 0, 0, 4);
        glow.sphere(0.06, '#ff8a3d', 0.2, 1.17, 0.2, 6);
        break;
      case 'wall': {
        const R = HEX.size * 0.99;
        body.cyl(R, R, 0.62, '#8b8f94', 0, 0.31, 0, 0, 0, 6);
        body.cyl(R * 1.01, R * 1.01, 0.08, sh(c, -0.1), 0, 0.5, 0, 0, 0, 6);
        body.cyl(R * 0.97, R, 0.06, '#a2a7ad', 0, 0.65, 0, 0, 0, 6);
        break;
      }
      case 'gate':
        // wall stubs out to the hex edges so the gate joins the walls on either side (it auto-rotates)
        body.box(0.9, 0.62, 0.66, '#8b8f94', 0, 0.31, 0.79).box(0.9, 0.62, 0.66, '#8b8f94', 0, 0.31, -0.79);
        body.box(0.92, 0.08, 0.68, sh(c, -0.1), 0, 0.5, 0.79).box(0.92, 0.08, 0.68, sh(c, -0.1), 0, 0.5, -0.79);
        body.box(0.24, 0.85, 0.24, '#8b8f94', 0, 0.42, 0.38).box(0.24, 0.85, 0.24, '#8b8f94', 0, 0.42, -0.38);
        body.box(0.3, 0.12, 1.0, sh(c, -0.1), 0, 0.85, 0);
        body.box(0.08, 0.5, 0.5, c, 0, 0.3, 0);
        glow.box(0.26, 0.06, 0.06, '#5dff8a', 0, 0.95, 0);
        break;
      case 'ramp': {
        // stairs rising toward local +z, where the wall is (the renderer turns it to face the wall)
        const n = 6, z0 = -0.9, d = (1.08 - z0) / n;
        for (let k = 0; k < n; k++) {
          const h = 0.66 * (k + 1) / n;
          body.box(0.8, h, d, '#8b8f94', 0, h / 2, z0 + d * (k + 0.5));
          body.box(0.82, 0.03, d * 0.35, '#a2a7ad', 0, h + 0.01, z0 + d * (k + 0.8));
        }
        body.box(0.06, 0.1, 2.08, c, 0.42, 0.42, 0.09, 0, -0.32, 0).box(0.06, 0.1, 2.08, c, -0.42, 0.42, 0.09, 0, -0.32, 0);
        break;
      }
      case 'cannonturret':
        body.cyl(0.42, 0.46, 0.18, '#4a5058', 0, 0.09, 0, 0, 0, 12);
        body.cyl(0.3, 0.34, 0.2, sh(c, -0.2), 0, 0.28, 0, 0, 0, 10);
        turret = new Builder(); turretY = 0.48;
        turret.box(0.38, 0.2, 0.34, c, 0, 0, 0);
        turret.cyl(0.05, 0.06, 0.5, STEEL, 0.38, 0.02, 0, 0, Math.PI / 2, 8);
        break;
      case 'samsite':
        body.cyl(0.42, 0.46, 0.14, '#4a5058', 0, 0.07, 0, 0, 0, 12);
        turret = new Builder(); turretY = 0.3;
        turret.box(0.28, 0.12, 0.28, sh(c, -0.15), 0, 0, 0);
        for (const z of [0.12, -0.12]) turret.box(0.42, 0.14, 0.12, '#d8dde3', 0.05, 0.16, z, 0, 0, 0.5);
        tglow = new Builder(); tglow.box(0.03, 0.08, 0.08, '#ff5a3d', 0.26, 0.28, 0.12).box(0.03, 0.08, 0.08, '#ff5a3d', 0.26, 0.28, -0.12);
        break;
      case 'mine':
        body.cyl(0.18, 0.2, 0.06, '#4a4f3a', 0, 0.03, 0, 0, 0, 10);
        glow.sphere(0.035, '#ff3b3b', 0, 0.08, 0, 6);
        break;
      case 'navalmine':
        body.sphere(0.17, '#3a3f46', 0, 0.05, 0, 10);
        for (const [x, y, z] of [[0.18, 0.05, 0], [-0.18, 0.05, 0], [0, 0.05, 0.18], [0, 0.05, -0.18], [0, 0.23, 0]]) body.cyl(0.02, 0.02, 0.08, '#777', x, y, z, z ? Math.PI / 2 : 0, x ? Math.PI / 2 : 0, 5);
        glow.sphere(0.03, '#ff3b3b', 0, 0.24, 0, 6);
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

  function depositModel(kind = 'xen') {
    const glow = new Builder();
    if (kind === 'gold') {
      const b = new Builder();
      b.oct(0.22, '#6b5a3a', 0, 0.05, 0, 0.6, 0.2);
      glow.oct(0.1, '#ffd34d', -0.12, 0.14, 0.05, 1.3).oct(0.12, '#ffe066', 0.1, 0.16, -0.06, 1.4).oct(0.08, '#f2b52a', 0.02, 0.1, 0.16, 1.2);
      for (const p of b.parts) glow.parts.push(p);
      return glow.build();
    }
    if (kind === 'sea') {
      // dark oil slick with a small marker buoy (rings looked like a selection circle)
      glow.cyl(0.42, 0.42, 0.012, '#15110d', 0, 0.0, 0, 0, 0, 12);
      glow.cyl(0.26, 0.26, 0.014, '#2b2016', 0.05, 0.004, -0.04, 0, 0, 10);
      glow.cyl(0.05, 0.065, 0.16, '#ff8a2a', 0, 0.08, 0, 0, 0, 8);
      glow.sphere(0.045, '#ffd070', 0, 0.18, 0, 6);
      return glow.build();
    }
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

  return { SKINS, withSkin, Builder, unitModel, cityModel, buildingModel, depositModel, treeGeometry, rockGeometry };
})();
