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
    torus(r, t, c, x, y, z, rx = Math.PI / 2, rs = 6, ts = 20) { return this.add(new THREE.TorusGeometry(r, t, rs, ts), c, x, y, z, rx, 0, 0); }
    oct(r, c, x, y, z, sy = 1, ry = 0) {
      const g = new THREE.OctahedronGeometry(r, 0); g.scale(1, sy, 1);
      return this.add(g, c, x, y, z, 0, ry, 0);
    }
    // side outline [[x, y], ...] (x forward, y up) extruded sideways to width w: hulls, cabs, wings seen from the side
    side(pts, w, c, x = 0, y = 0, z = 0, ry = 0) {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: w, bevelEnabled: false });
      g.translate(0, 0, -w / 2);
      return this.add(g, c, x, y, z, 0, ry, 0);
    }
    // ground plan [[x, z], ...] extruded upward by h: boat hulls, decks, footprints
    plan(pts, h, c, x = 0, y = 0, z = 0, ry = 0) {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, -b))), { depth: h, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      return this.add(g, c, x, y, z, 0, ry, 0);
    }
    // tank track: a rounded band of length l, height h, width w, with road wheels on the outer face
    tread(l, h, w, x, y, z, wheels = 4) {
      const r = h / 2, s = new THREE.Shape();
      s.moveTo(-l / 2 + r, -r); s.lineTo(l / 2 - r, -r); s.absarc(l / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
      s.lineTo(-l / 2 + r, r); s.absarc(-l / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5, false);
      const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 4 });
      g.translate(0, 0, -w / 2);
      this.add(g, '#1d2126', x, y, z);
      const out = z + Math.sign(z || 1) * (w / 2 + 0.004);
      for (let i = 0; i < wheels; i++) {
        const wx = x - l / 2 + r + (l - 2 * r) * (wheels > 1 ? i / (wheels - 1) : 0.5);
        this.cyl(r * 0.72, r * 0.72, 0.012, '#4a515a', wx, y - r * 0.08, out, Math.PI / 2, 0, 8);
      }
      return this;
    }
    // wheel with tyre and hub; axle along z
    wheel(r, w, x, y, z) {
      this.cyl(r, r, w, '#1b1e23', x, y, z, Math.PI / 2, 0, 12);
      return this.cyl(r * 0.55, r * 0.55, w + 0.012, '#7d858f', x, y, z, Math.PI / 2, 0, 8);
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
  const TIRE = '#1b1e23', GUN = '#2a2f36', GLASS = '#9fd6ff', LAMP = '#fff2c2', PANTS = '#2c3137', SKIN = '#d3a47c';
  const PI = Math.PI, HP = Math.PI / 2;

  function infantry(c, kind) {
    const b = new Builder(), glow = new Builder();
    const s = kind === 'exo' ? 1.45 : 1, k = (v) => v * s;
    const cloth = sh(c, -0.32), armor = kind === 'exo' ? sh(c, -0.05) : sh(c, -0.12);
    const helmet = kind === 'engineer' ? '#ffcc33' : kind === 'medic' ? '#eef1f4' : kind === 'sniper' ? '#56603f' : sh(c, -0.18);
    // legs and boots (slightly apart), belt, torso with a team-coloured plate carrier
    for (const z of [0.032, -0.032]) {
      b.box(k(0.066), k(0.03), k(0.044), '#191c20', k(0.01), k(0.015), k(z));
      b.box(k(0.046), k(0.1), k(0.04), PANTS, 0, k(0.08), k(z));
      b.box(k(0.05), k(0.03), k(0.042), '#3a3f46', k(0.004), k(0.078), k(z));            // knee pad
    }
    b.box(k(0.07), k(0.028), k(0.108), '#3a3f46', 0, k(0.138), 0);
    b.box(k(0.074), k(0.11), k(0.112), cloth, 0, k(0.2), 0);
    b.box(k(0.03), k(0.085), k(0.1), armor, k(0.034), k(0.205), 0);
    b.box(k(0.012), k(0.03), k(0.06), '#2a2e33', k(0.05), k(0.19), 0);                   // pouches
    for (const z of [0.07, -0.07]) {
      b.box(k(0.056), k(0.03), k(0.04), armor, 0, k(0.252), k(z));                      // shoulder pad
      b.box(k(0.034), k(0.1), k(0.032), cloth, k(0.03), k(0.2), k(z), 0, 0, 0.9);        // arm reaching forward
    }
    // head, helmet and visor
    b.sphere(k(0.04), SKIN, 0, k(0.296), 0, 8);
    b.sphere(k(0.05), helmet, 0, k(0.302), 0, 10, true);
    b.cyl(k(0.056), k(0.056), k(0.01), helmet, k(0.004), k(0.302), 0, 0, 0, 10);              // brim
    b.box(k(0.016), k(0.02), k(0.066), '#141a21', k(0.038), k(0.292), 0);
    if (kind !== 'exo') b.box(k(0.045), k(0.09), k(0.085), '#464c43', k(-0.06), k(0.205), 0);  // backpack
    const rifle = (len = 0.2, x = 0.1) => {
      b.box(len, 0.026, 0.022, GUN, x, 0.18, 0.04);
      b.box(0.022, 0.04, 0.018, GUN, x - len * 0.1, 0.155, 0.04);                       // magazine
      b.box(0.05, 0.034, 0.02, '#3a3f46', x - len * 0.5, 0.176, 0.04);                   // stock
    };
    switch (kind) {
      case 'engineer':
        b.box(0.07, 0.11, 0.1, '#8a8f96', -0.07, 0.2, 0);                                // tool pack
        b.box(0.075, 0.02, 0.105, '#ffcc33', -0.07, 0.25, 0);
        b.cyl(0.004, 0.004, 0.16, '#9aa3ad', -0.09, 0.33, -0.03, 0, 0, 4);              // radio antenna
        b.box(0.15, 0.02, 0.02, '#c9ced6', 0.1, 0.17, 0.05).box(0.03, 0.04, 0.04, '#c9ced6', 0.175, 0.17, 0.05);
        glow.box(0.014, 0.014, 0.014, '#ffb347', 0.195, 0.17, 0.05);
        break;
      case 'rocket':
        rifle(0.12, 0.08);
        b.cyl(0.034, 0.034, 0.34, '#3d4650', 0.03, 0.275, 0.065, 0, HP, 8);
        b.cyl(0.04, 0.04, 0.05, sh(c, -0.2), -0.1, 0.275, 0.065, 0, HP, 8);
        b.box(0.04, 0.05, 0.02, GUN, 0.05, 0.31, 0.04);                                  // sight
        glow.cyl(0.028, 0.028, 0.012, '#ff7a3d', 0.2, 0.275, 0.065, 0, HP, 8);
        break;
      case 'scout':
        rifle(0.16, 0.09);
        b.cyl(0.004, 0.004, 0.2, '#9aa3ad', -0.07, 0.34, 0.03, 0, 0, 4);
        b.box(0.03, 0.02, 0.05, GUN, 0.05, 0.3, 0);                                      // binoculars on the helmet
        b.box(0.02, 0.1, 0.09, c, -0.035, 0.235, 0);                                     // scarf
        glow.box(0.01, 0.01, 0.01, '#ff4747', -0.07, 0.44, 0.03);
        break;
      case 'gunner':
        b.box(0.3, 0.046, 0.05, GUN, 0.12, 0.17, 0.05);
        b.cyl(0.012, 0.012, 0.14, '#4a515a', 0.3, 0.172, 0.05, 0, HP, 6);
        b.box(0.08, 0.09, 0.1, '#3d4650', -0.07, 0.19, 0);                               // ammo pack
        b.box(0.04, 0.05, 0.05, '#c9a227', 0.03, 0.14, 0.07);                             // belt box
        b.box(0.1, 0.01, 0.02, '#c9a227', -0.01, 0.2, 0.06, 0, 0, -0.6);                 // ammo belt
        break;
      case 'sniper':
        b.box(0.4, 0.024, 0.02, GUN, 0.17, 0.18, 0.04);
        b.box(0.1, 0.03, 0.03, '#4a5560', 0.1, 0.205, 0.04);
        b.cyl(0.018, 0.018, 0.012, '#9fd6ff', 0.155, 0.205, 0.04, 0, HP, 6);
        for (const z of [0.03, -0.03]) b.box(0.006, 0.05, 0.006, GUN, 0.32, 0.155, 0.04 + z * 0.3, 0, z * 6, 0);
        b.box(0.14, 0.06, 0.16, '#56603f', -0.01, 0.235, 0).box(0.06, 0.05, 0.12, '#4a5436', -0.03, 0.29, 0);   // ghillie
        break;
      case 'medic':
        b.box(0.07, 0.1, 0.12, '#eef1f4', -0.065, 0.2, 0);
        glow.box(0.01, 0.06, 0.02, '#ff3b3b', -0.1, 0.205, 0).box(0.01, 0.02, 0.06, '#ff3b3b', -0.1, 0.205, 0);
        glow.box(0.012, 0.016, 0.04, '#ff3b3b', 0.012, 0.33, 0).box(0.03, 0.016, 0.012, '#ff3b3b', 0.012, 0.33, 0);
        b.box(0.1, 0.022, 0.02, GUN, 0.08, 0.17, 0.05);
        break;
      case 'exo':
        b.box(0.11, 0.1, 0.17, sh(c, -0.05), -0.005, 0.3, 0);                            // armoured chest
        b.box(0.07, 0.12, 0.13, '#3a4048', -0.1, 0.3, 0);                                // power pack
        for (const z of [0.12, -0.12]) b.box(0.09, 0.05, 0.08, c, 0, 0.37, z);
        b.box(0.28, 0.06, 0.06, STEEL, 0.14, 0.24, 0.11);
        b.cyl(0.022, 0.022, 0.1, GUN, 0.3, 0.24, 0.11, 0, HP, 8);
        glow.box(0.02, 0.025, 0.09, GLOW, 0.06, 0.43, 0);
        glow.box(0.012, 0.05, 0.05, GLOW, -0.14, 0.3, 0);
        glow.cyl(0.018, 0.018, 0.01, GLOW, 0.355, 0.24, 0.11, 0, HP, 8);
        break;
      default:
        rifle();
    }
    return { body: b, glow, scale: 1.6 };
  }

  function unitModel(type, c) {
    let body = new Builder(), turret = null, glow = new Builder(), tglow = null, rotor = null, turretY = 0, rotorY = 0, scale = 1;
    const dk = sh(c, -0.22);
    const lamps = (x, y, z) => glow.box(0.012, 0.022, 0.03, LAMP, x, y, z).box(0.012, 0.022, 0.03, LAMP, x, y, -z);
    switch (type) {
      case 'engineer': case 'rifleman': case 'rocket': case 'exo': case 'scout': case 'gunner': case 'sniper': case 'medic': {
        const m = infantry(c, type); body = m.body; glow = m.glow; scale = m.scale;
        break;
      }
      case 'buggy': {
        for (const x of [0.15, -0.15]) for (const z of [0.16, -0.16]) body.wheel(0.075, 0.06, x, 0.075, z);
        body.side([[-0.24, 0.08], [0.19, 0.08], [0.26, 0.12], [0.22, 0.165], [-0.22, 0.165], [-0.25, 0.13]], 0.22, dk);
        body.side([[0.04, 0.165], [0.22, 0.165], [0.25, 0.13], [0.26, 0.14], [0.22, 0.19], [0.04, 0.19]], 0.2, c);   // hood
        body.box(0.04, 0.04, 0.3, '#2a2e33', 0.25, 0.09, 0);                                // bumper
        body.box(0.12, 0.05, 0.17, '#2a2e33', -0.06, 0.19, 0);                              // seats
        for (const z of [0.1, -0.1]) {                                                       // roll cage
          body.box(0.015, 0.14, 0.015, '#3a3f46', 0.04, 0.23, z).box(0.015, 0.14, 0.015, '#3a3f46', -0.15, 0.23, z);
          body.box(0.2, 0.015, 0.015, '#3a3f46', -0.055, 0.3, z);
        }
        body.box(0.03, 0.06, 0.2, GLASS, 0.06, 0.2, 0, 0, 0, -0.35);
        for (const z of [0.16, -0.16]) body.box(0.2, 0.02, 0.07, dk, 0.15, 0.15, z).box(0.2, 0.02, 0.07, dk, -0.15, 0.15, z);   // mudguards
        lamps(0.255, 0.13, 0.07);
        turret = new Builder(); turretY = 0.3;
        turret.cyl(0.045, 0.06, 0.05, '#2a2e33', -0.05, 0.02, 0);
        turret.box(0.16, 0.04, 0.035, GUN, 0.04, 0.05, 0).cyl(0.012, 0.012, 0.1, '#4a515a', 0.16, 0.05, 0, 0, HP, 6);
        turret.box(0.02, 0.06, 0.1, c, 0.0, 0.07, 0);                                      // gun shield
        break;
      }
      case 'tank': case 'artillery': {
        const art = type === 'artillery';
        for (const z of [0.19, -0.19]) {
          body.tread(0.64, 0.14, 0.11, 0, 0.08, z, 5);
          body.box(0.66, 0.018, 0.13, sh(c, -0.35), 0, 0.158, z);                            // fender
          body.box(0.12, 0.05, 0.03, '#3d4650', -0.12, 0.19, z * 0.83);                       // side bin
        }
        body.side([[-0.3, 0.1], [0.19, 0.1], [0.31, 0.16], [0.24, 0.235], [-0.27, 0.235], [-0.31, 0.2]], 0.28, sh(c, -0.18));
        body.box(0.15, 0.012, 0.2, DARK, -0.2, 0.241, 0);                                    // engine grille
        for (const z of [0.06, -0.06]) body.cyl(0.018, 0.018, 0.05, '#3a3f46', -0.31, 0.2, z, 0, HP, 6);   // exhausts
        lamps(0.29, 0.19, 0.11);
        turret = new Builder(); turretY = 0.24;
        if (art) {
          turret.side([[-0.2, 0], [0.12, 0], [0.16, 0.08], [0.1, 0.17], [-0.18, 0.17], [-0.22, 0.1]], 0.26, c, -0.04);
          turret.box(0.08, 0.11, 0.14, sh(c, -0.25), 0.13, 0.13, 0);
          turret.cyl(0.035, 0.045, 0.62, STEEL, 0.3, 0.2, 0, 0, -HP + 0.45, 10);
          turret.cyl(0.05, 0.05, 0.06, DARK, 0.56, 0.32, 0, 0, -HP + 0.45, 10);
          for (const z of [0.05, -0.05]) turret.cyl(0.014, 0.014, 0.2, '#6b737c', 0.2, 0.16, z, 0, -HP + 0.45, 6);   // recoil cylinders
          turret.box(0.06, 0.04, 0.2, '#3a3f46', -0.2, 0.19, 0);
          turret.box(0.02, 0.1, 0.02, '#888', -0.12, 0.23, 0.1);
          body.box(0.05, 0.1, 0.3, '#3a3f46', -0.36, 0.1, 0, 0, 0, 0.5);                    // recoil spade
        } else {
          turret.side([[-0.17, 0], [0.1, 0], [0.17, 0.05], [0.12, 0.11], [-0.14, 0.11], [-0.2, 0.06]], 0.26, c, -0.02);
          turret.box(0.06, 0.08, 0.12, sh(c, -0.25), 0.16, 0.055, 0);                        // mantlet
          turret.cyl(0.025, 0.03, 0.4, STEEL, 0.36, 0.06, 0, 0, HP, 10);
          turret.cyl(0.04, 0.04, 0.06, DARK, 0.55, 0.06, 0, 0, HP, 10);                      // muzzle brake
          turret.cyl(0.045, 0.05, 0.025, sh(c, -0.3), -0.05, 0.12, 0.06, 0, 0, 10);         // hatch
          turret.box(0.08, 0.035, 0.05, '#3d4650', -0.08, 0.125, -0.07);                     // periscope block
          turret.cyl(0.004, 0.004, 0.26, '#8a9098', -0.15, 0.24, -0.09, 0, 0, 4);            // antenna
          turret.box(0.08, 0.05, 0.24, '#3d4650', -0.2, 0.055, 0);                           // bustle rack
        }
        break;
      }
      case 'lighttank':
        for (const z of [0.155, -0.155]) { body.tread(0.5, 0.11, 0.09, 0, 0.065, z, 4); body.box(0.52, 0.015, 0.1, sh(c, -0.35), 0, 0.125, z); }
        body.side([[-0.24, 0.08], [0.14, 0.08], [0.26, 0.13], [0.18, 0.2], [-0.22, 0.2], [-0.25, 0.16]], 0.24, sh(c, -0.15));
        lamps(0.235, 0.15, 0.08);
        turret = new Builder(); turretY = 0.2;
        turret.side([[-0.12, 0], [0.06, 0], [0.13, 0.04], [0.08, 0.09], [-0.1, 0.09], [-0.14, 0.05]], 0.19, c);
        turret.cyl(0.02, 0.025, 0.3, STEEL, 0.25, 0.05, 0, 0, HP, 8);
        turret.cyl(0.03, 0.03, 0.04, DARK, 0.39, 0.05, 0, 0, HP, 8);
        turret.box(0.04, 0.03, 0.05, '#3d4650', -0.05, 0.1, 0.04);
        break;
      case 'transporter':
        for (const x of [0.2, 0, -0.2]) for (const z of [0.175, -0.175]) body.wheel(0.07, 0.06, x, 0.07, z);
        body.side([[-0.33, 0.09], [0.22, 0.09], [0.34, 0.17], [0.25, 0.31], [-0.31, 0.31], [-0.34, 0.27]], 0.3, dk);
        body.side([[0.235, 0.255], [0.27, 0.255], [0.31, 0.19], [0.32, 0.2], [0.28, 0.27], [0.235, 0.27]], 0.26, GLASS);
        body.box(0.42, 0.018, 0.3, c, -0.06, 0.318, 0);                                        // roof plate
        for (const z of [0.152, -0.152]) {
          for (const x of [0.08, -0.06, -0.2]) body.box(0.07, 0.025, 0.004, '#141a21', x, 0.25, z);   // vision slits
          body.box(0.56, 0.035, 0.012, c, -0.04, 0.17, z);                                    // side stripe
        }
        body.box(0.01, 0.15, 0.2, '#3a4048', -0.345, 0.19, 0);                                // rear door
        lamps(0.33, 0.16, 0.1);
        turret = new Builder(); turretY = 0.33;
        turret.cyl(0.05, 0.06, 0.05, DARK, -0.05, 0.025, 0, 0, 0, 10);
        turret.box(0.18, 0.025, 0.025, GUN, 0.06, 0.05, 0).box(0.03, 0.06, 0.08, sh(c, -0.1), -0.01, 0.06, 0);
        break;
      case 'missiletruck':
        for (const x of [0.22, 0.02, -0.18]) for (const z of [0.155, -0.155]) body.wheel(0.07, 0.06, x, 0.07, z);
        body.box(0.68, 0.05, 0.22, '#2a2e33', -0.01, 0.1, 0);                                  // frame
        body.side([[-0.36, 0.125], [0.12, 0.125], [0.12, 0.17], [-0.36, 0.17]], 0.3, dk);       // bed
        body.side([[0.14, 0.12], [0.34, 0.12], [0.36, 0.2], [0.31, 0.33], [0.14, 0.33]], 0.28, c);   // cab
        body.side([[0.29, 0.25], [0.325, 0.25], [0.345, 0.2], [0.355, 0.21], [0.32, 0.3], [0.29, 0.3]], 0.25, GLASS);
        body.box(0.04, 0.03, 0.3, '#2a2e33', 0.36, 0.11, 0);
        for (const z of [0.15, -0.15]) body.box(0.62, 0.02, 0.012, sh(c, -0.1), -0.02, 0.172, z);
        lamps(0.36, 0.16, 0.1);
        turret = new Builder(); turretY = 0.22;
        turret.box(0.08, 0.06, 0.1, '#3a3f46', -0.12, 0.02, 0);
        turret.box(0.34, 0.16, 0.26, '#4b5560', -0.12, 0.12, 0, 0, 0, 0.35);
        turret.box(0.3, 0.02, 0.27, c, -0.15, 0.2, 0, 0, 0, 0.35);
        tglow = new Builder();
        for (const z of [0.08, 0, -0.08]) for (const yy of [0.15, 0.22]) tglow.cyl(0.022, 0.022, 0.02, '#ff7a3d', 0.04, yy, z, 0, HP - 0.35, 6);
        break;
      case 'chopper':
        body.side([[-0.3, -0.06], [0.16, -0.1], [0.32, -0.06], [0.36, 0.0], [0.28, 0.08], [-0.02, 0.12], [-0.3, 0.07]], 0.22, sh(c, -0.15));
        body.side([[0.12, 0.02], [0.3, 0.02], [0.35, -0.01], [0.33, 0.04], [0.26, 0.095], [0.12, 0.1]], 0.2, GLASS);   // canopy
        body.box(0.22, 0.07, 0.14, '#3a3f46', -0.08, 0.14, 0);                                // engine housing
        body.cyl(0.03, 0.06, 0.44, sh(c, -0.15), -0.5, 0.04, 0, 0, HP, 8);                   // tail boom
        body.side([[-0.74, 0.02], [-0.66, 0.04], [-0.62, 0.18], [-0.7, 0.2]], 0.02, c);       // tail fin
        body.box(0.12, 0.012, 0.16, c, -0.64, 0.05, 0);                                       // stabiliser
        body.box(0.012, 0.12, 0.02, '#d8dde3', -0.7, 0.12, 0.03);                             // tail rotor
        for (const z of [0.12, -0.12]) {                                                       // skids
          body.box(0.5, 0.02, 0.02, DARK, 0, -0.16, z);
          body.box(0.02, 0.08, 0.02, DARK, 0.12, -0.12, z * 0.85).box(0.02, 0.08, 0.02, DARK, -0.12, -0.12, z * 0.85);
        }
        body.cyl(0.03, 0.03, 0.06, '#4a515a', 0, 0.2, 0, 0, 0, 8);
        glow.box(0.02, 0.02, 0.02, '#ff4747', -0.7, 0.2, 0).box(0.015, 0.015, 0.015, '#5dff8a', 0.0, 0.0, 0.112);
        rotor = new Builder(); rotorY = 0.24;
        rotor.box(1.3, 0.012, 0.06, '#d8dde3', 0, 0, 0).box(0.06, 0.012, 1.3, '#d8dde3', 0, 0, 0).cyl(0.04, 0.04, 0.03, '#3a3f46', 0, 0, 0, 0, 0, 8);
        break;
      case 'builderboat':
        body.plan([[-0.28, -0.15], [0.16, -0.15], [0.3, 0], [0.16, 0.15], [-0.28, 0.15]], 0.12, '#d9dde2');
        body.plan([[-0.29, -0.155], [0.165, -0.155], [0.31, 0], [0.165, 0.155], [-0.29, 0.155]], 0.03, c, 0, 0.09, 0);   // gunwale stripe
        body.box(0.16, 0.16, 0.24, sh(c, -0.1), -0.16, 0.2, 0);
        body.box(0.17, 0.04, 0.25, '#e6e9ed', -0.16, 0.3, 0);
        body.box(0.004, 0.05, 0.2, GLASS, -0.078, 0.23, 0);
        body.box(0.06, 0.03, 0.06, '#2a2e33', 0.1, 0.13, 0);
        body.box(0.035, 0.34, 0.035, '#ffcc33', 0.1, 0.3, 0);                                  // crane mast
        body.box(0.3, 0.025, 0.025, '#ffcc33', 0.22, 0.46, 0, 0, 0, -0.2);                     // boom
        body.cyl(0.003, 0.003, 0.18, '#444', 0.35, 0.34, 0, 0, 0, 4).box(0.03, 0.03, 0.03, '#2a2e33', 0.35, 0.25, 0);
        for (const x of [0.06, -0.1, -0.24]) for (const z of [0.155, -0.155]) body.cyl(0.025, 0.025, 0.02, TIRE, x, 0.08, z, HP, 0, 8);   // fenders
        glow.box(0.02, 0.02, 0.02, '#ffb347', -0.16, 0.33, 0);
        break;
      case 'speedboat':
        body.plan([[-0.3, -0.11], [0.16, -0.11], [0.4, 0], [0.16, 0.11], [-0.3, 0.11]], 0.1, '#e6e9ed');
        body.plan([[-0.31, -0.115], [0.165, -0.115], [0.41, 0], [0.165, 0.115], [-0.31, 0.115]], 0.025, c, 0, 0.065, 0);
        body.side([[-0.16, 0.1], [0.06, 0.1], [0.12, 0.13], [0.02, 0.17], [-0.16, 0.17]], 0.17, sh(c, -0.1));   // cabin
        body.side([[0.05, 0.13], [0.11, 0.13], [0.03, 0.165], [-0.0, 0.165]], 0.15, GLASS);
        body.box(0.06, 0.08, 0.08, '#2a2e33', -0.32, 0.08, 0);                                // outboard
        turret = new Builder(); turretY = 0.17;
        turret.cyl(0.035, 0.045, 0.04, DARK, 0, 0.01, 0, 0, 0, 8);
        turret.box(0.2, 0.025, 0.025, GUN, 0.1, 0.03, 0).box(0.02, 0.05, 0.07, sh(c, -0.2), 0.03, 0.04, 0);
        break;
      case 'barge':
        body.plan([[-0.45, -0.24], [0.4, -0.24], [0.46, -0.18], [0.46, 0.18], [0.4, 0.24], [-0.45, 0.24]], 0.14, '#6b737c');
        body.box(0.8, 0.02, 0.4, '#4a5058', 0.02, 0.141, 0);                                   // deck
        body.box(0.86, 0.07, 0.05, c, 0, 0.17, 0.225).box(0.86, 0.07, 0.05, c, 0, 0.17, -0.225);
        body.box(0.05, 0.14, 0.44, '#3a4048', 0.45, 0.2, 0, 0, 0, -0.35);                     // bow ramp
        body.box(0.17, 0.2, 0.4, sh(c, -0.2), -0.36, 0.24, 0);
        body.box(0.12, 0.1, 0.28, sh(c, -0.05), -0.38, 0.39, 0);
        body.box(0.004, 0.04, 0.24, GLASS, -0.318, 0.4, 0);
        body.cyl(0.006, 0.006, 0.2, '#999', -0.4, 0.52, 0, 0, 0, 4);
        glow.box(0.02, 0.02, 0.02, '#5dff8a', -0.4, 0.63, 0);
        break;
      case 'destroyer':
        body.plan([[-0.55, -0.17], [0.38, -0.17], [0.76, 0], [0.38, 0.17], [-0.55, 0.17]], 0.16, '#7a838d');
        body.plan([[-0.54, -0.15], [0.36, -0.15], [0.7, 0], [0.36, 0.15], [-0.54, 0.15]], 0.01, '#5d656e', 0, 0.16, 0);   // deck
        body.plan([[-0.56, -0.175], [0.385, -0.175], [0.77, 0], [0.385, 0.175], [-0.56, 0.175]], 0.025, '#2f343a', 0, 0.02, 0);   // waterline
        body.box(0.38, 0.14, 0.26, sh(c, -0.2), -0.12, 0.24, 0);
        body.box(0.2, 0.13, 0.22, c, -0.06, 0.37, 0);
        body.box(0.004, 0.03, 0.18, GLASS, 0.042, 0.4, 0);
        body.cyl(0.012, 0.015, 0.36, '#9aa3ad', -0.12, 0.6, 0, 0, 0, 5);                     // mast
        body.box(0.02, 0.012, 0.2, '#9aa3ad', -0.12, 0.66, 0).box(0.06, 0.04, 0.14, '#c9d1da', -0.12, 0.72, 0);
        body.cyl(0.06, 0.07, 0.18, '#4a5058', -0.38, 0.32, 0, 0, 0, 8).cyl(0.062, 0.062, 0.03, DARK, -0.38, 0.42, 0, 0, 0, 8);   // funnel
        for (const x of [0.12, 0.2]) for (const z of [0.05, -0.05]) body.box(0.06, 0.02, 0.07, '#2f343a', x, 0.17, z);   // missile cells
        body.cyl(0.05, 0.05, 0.1, '#c9d1da', -0.48, 0.21, 0.09, 0, 0, 8);                     // CIWS
        glow.box(0.02, 0.02, 0.02, '#ff4747', -0.12, 0.79, 0);
        turret = new Builder(); turretY = 0.2;
        turret.side([[0.26, 0], [0.42, 0], [0.47, 0.06], [0.42, 0.1], [0.28, 0.1]], 0.22, c);
        turret.cyl(0.025, 0.03, 0.32, STEEL, 0.6, 0.05, 0.04, 0, HP, 8).cyl(0.025, 0.03, 0.32, STEEL, 0.6, 0.05, -0.04, 0, HP, 8);
        break;
      case 'submarine':
        body.add(new THREE.CapsuleGeometry(0.13, 0.7, 4, 12), '#3c444c', 0, 0.02, 0, 0, 0, HP);
        body.side([[-0.06, 0.1], [0.16, 0.1], [0.13, 0.27], [-0.02, 0.27]], 0.09, sh(c, -0.3));   // sail
        body.box(0.08, 0.012, 0.24, sh(c, -0.3), 0.07, 0.22, 0);                               // sail planes
        body.cyl(0.006, 0.006, 0.12, '#9aa3ad', 0.03, 0.32, 0, 0, 0, 4);
        body.box(0.1, 0.012, 0.3, '#2f353c', -0.44, 0.02, 0).box(0.1, 0.24, 0.012, '#2f353c', -0.44, 0.02, 0);   // stern fins
        body.cyl(0.05, 0.03, 0.04, '#b08a4a', -0.52, 0.02, 0, 0, HP, 6);                     // screw
        body.box(0.5, 0.02, 0.27, c, 0.05, 0.03, 0);                                          // team band
        glow.box(0.015, 0.015, 0.015, '#5dff8a', 0.05, 0.28, 0);
        break;
      case 'hovertank':
        body.plan([[-0.3, -0.2], [0.16, -0.2], [0.38, 0], [0.16, 0.2], [-0.3, 0.2]], 0.1, sh(c, -0.25), 0, 0.06, 0);
        body.plan([[-0.24, -0.15], [0.12, -0.15], [0.28, 0], [0.12, 0.15], [-0.24, 0.15]], 0.04, sh(c, -0.05), 0, 0.16, 0);
        for (const z of [0.22, -0.22]) body.box(0.4, 0.07, 0.07, '#3a4048', -0.05, 0.12, z);   // side pods
        glow.plan([[-0.28, -0.18], [0.14, -0.18], [0.34, 0], [0.14, 0.18], [-0.28, 0.18]], 0.02, GLOW, 0, 0.03, 0);
        glow.box(0.02, 0.05, 0.1, GLOW, -0.31, 0.11, 0.12).box(0.02, 0.05, 0.1, GLOW, -0.31, 0.11, -0.12);
        glow.box(0.03, 0.02, 0.04, GLOW, 0.16, 0.13, 0.22).box(0.03, 0.02, 0.04, GLOW, 0.16, 0.13, -0.22);
        turret = new Builder(); turretY = 0.19;
        turret.side([[-0.14, 0], [0.08, 0], [0.13, 0.04], [0.08, 0.09], [-0.12, 0.09]], 0.22, c, -0.02);
        turret.box(0.32, 0.04, 0.04, STEEL, 0.2, 0.05, 0.07).box(0.32, 0.04, 0.04, STEEL, 0.2, 0.05, -0.07);
        tglow = new Builder(); tglow.box(0.04, 0.045, 0.045, GLOW, 0.37, 0.05, 0.07).box(0.04, 0.045, 0.045, GLOW, 0.37, 0.05, -0.07);
        tglow.box(0.06, 0.012, 0.1, GLOW, -0.02, 0.095, 0);
        break;
      case 'titan':
        for (const z of [0.22, -0.22]) {
          body.box(0.36, 0.06, 0.22, DARK, 0.06, 0.03, z);                                      // foot
          body.box(0.12, 0.3, 0.13, STEEL, 0.03, 0.2, z, 0, 0, -0.18);                          // shin
          body.cyl(0.07, 0.07, 0.16, '#4a515a', 0.0, 0.36, z, HP, 0, 10);                       // knee
          body.box(0.14, 0.24, 0.15, sh(c, -0.35), -0.03, 0.47, z, 0, 0, 0.22);                // thigh
          body.box(0.1, 0.12, 0.03, c, 0.05, 0.2, z * 1.33);                                    // shin plate
        }
        body.cyl(0.1, 0.1, 0.5, '#3a3f46', 0, 0.56, 0, HP, 0, 10);                             // hip
        body.side([[-0.26, 0.5], [0.2, 0.5], [0.28, 0.6], [0.24, 0.84], [-0.24, 0.84], [-0.29, 0.68]], 0.56, sh(c, -0.25));
        body.box(0.1, 0.18, 0.4, '#3a3f46', -0.3, 0.68, 0);                                    // reactor
        glow.box(0.02, 0.1, 0.24, GLOW, -0.355, 0.68, 0);
        turret = new Builder(); turretY = 0.84;
        turret.side([[-0.22, 0], [0.16, 0], [0.24, 0.08], [0.18, 0.24], [-0.18, 0.24], [-0.24, 0.12]], 0.44, c);
        turret.box(0.16, 0.08, 0.22, sh(c, 0.2), 0.04, 0.27, 0);
        for (const z of [0.36, -0.36]) {
          turret.box(0.26, 0.2, 0.17, STEEL, 0.05, -0.02, z);
          turret.cyl(0.05, 0.06, 0.6, STEEL, 0.4, -0.04, z, 0, HP, 10);
          turret.cyl(0.07, 0.07, 0.08, DARK, 0.3, -0.04, z, 0, HP, 10);
          turret.box(0.16, 0.12, 0.14, sh(c, -0.3), -0.04, 0.16, z * 0.9);                     // missile pod
        }
        tglow = new Builder();
        tglow.side([[0.17, 0.12], [0.215, 0.1], [0.2, 0.17], [0.17, 0.18]], 0.3, '#ff4747');
        tglow.cyl(0.04, 0.04, 0.04, GLOW, 0.71, -0.04, 0.36, 0, HP, 8).cyl(0.04, 0.04, 0.04, GLOW, 0.71, -0.04, -0.36, 0, HP, 8);
        for (const z of [0.36, -0.36]) for (const dz of [0.035, -0.035]) for (const y of [0.13, 0.19]) tglow.box(0.012, 0.03, 0.03, '#ff7a3d', 0.04, y, z * 0.9 + dz);
        scale = 1.1;
        break;
      case 'drone':
        body.plan([[-0.1, -0.06], [0.06, -0.07], [0.12, 0], [0.06, 0.07], [-0.1, 0.06]], 0.07, c, 0, -0.035, 0);
        body.box(0.5, 0.02, 0.035, DARK, 0, 0.0, 0, PI / 4).box(0.5, 0.02, 0.035, DARK, 0, 0.0, 0, -PI / 4);
        for (const [x, z] of [[0.17, 0.17], [0.17, -0.17], [-0.17, 0.17], [-0.17, -0.17]]) {
          body.torus(0.09, 0.012, '#3a3f46', x, 0.02, z, HP, 3, 12);
          body.cyl(0.02, 0.02, 0.04, '#3a3f46', x, 0.01, z, 0, 0, 6);
        }
        body.sphere(0.03, '#1b1e23', 0.08, -0.05, 0, 8);
        glow.box(0.012, 0.016, 0.016, '#ff4747', 0.11, -0.05, 0);
        rotor = new Builder(); rotorY = 0.04;
        for (const [x, z] of [[0.17, 0.17], [0.17, -0.17], [-0.17, 0.17], [-0.17, -0.17]]) rotor.box(0.16, 0.008, 0.025, '#d8dde3', x, 0, z);
        break;
      case 'gunship':
        body.side([[-0.36, -0.05], [0.2, -0.1], [0.4, -0.05], [0.46, 0.0], [0.34, 0.07], [0.0, 0.11], [-0.36, 0.07]], 0.2, sh(c, -0.15));
        body.side([[0.24, 0.0], [0.4, -0.02], [0.44, 0.0], [0.35, 0.06], [0.24, 0.07]], 0.16, GLASS);
        body.side([[0.08, 0.04], [0.22, 0.04], [0.2, 0.1], [0.08, 0.11]], 0.14, GLASS);
        body.box(0.26, 0.08, 0.16, '#3a3f46', -0.06, 0.14, 0);
        body.box(0.18, 0.025, 0.7, DARK, 0.02, -0.02, 0);                                     // stub wings
        for (const z of [0.3, -0.3]) {
          body.cyl(0.04, 0.04, 0.22, STEEL, 0.05, -0.07, z, 0, HP, 8);                         // rocket pods
          glow.cyl(0.03, 0.03, 0.01, '#ff7a3d', 0.165, -0.07, z, 0, HP, 8);
        }
        body.cyl(0.035, 0.035, 0.04, DARK, 0.36, -0.1, 0, 0, 0, 8).box(0.12, 0.02, 0.02, GUN, 0.42, -0.11, 0);   // chin gun
        body.cyl(0.03, 0.055, 0.4, sh(c, -0.15), -0.54, 0.03, 0, 0, HP, 8);
        for (const z of [0.09, -0.09]) body.side([[-0.78, 0.0], [-0.7, 0.02], [-0.68, 0.16], [-0.75, 0.17]], 0.02, c, 0, 0, z);
        body.box(0.04, 0.012, 0.2, c, -0.72, 0.03, 0);
        body.cyl(0.035, 0.035, 0.06, '#4a515a', -0.02, 0.21, 0, 0, 0, 8);
        glow.box(0.02, 0.02, 0.02, '#ff4747', -0.76, 0.17, 0.09).box(0.02, 0.02, 0.02, '#ff4747', -0.76, 0.17, -0.09);
        rotor = new Builder(); rotorY = 0.24;
        rotor.box(1.1, 0.012, 0.06, '#d8dde3', 0, 0, 0).box(0.06, 0.012, 1.1, '#d8dde3', 0, 0, 0).cyl(0.045, 0.045, 0.03, '#3a3f46', 0, 0, 0, 0, 0, 8);
        break;
    }
    if (scale === 1) scale = 1.3;
    return { body, turret, glow, tglow, rotor, turretY, rotorY, scale };
  }

  // ---------------------------------------------------------------- buildings (origin at footprint center)
  const CITY_TOWERS = [[-0.5, -0.45, 0.5, 0.42, 0.35], [0.45, -0.5, 0.55, 0.5, 0.55], [-0.5, 0.45, 0.45, 0.5, 0.45],
    [0.45, 0.42, 0.5, 0.5, 0.4], [0, 0, 0.45, 0.45, 0.8], [-0.1, 0.62, 0.32, 0.3, 0.3], [0.62, 0.05, 0.3, 0.35, 0.35]];
  const WALLS = ['#b3b8be', '#9ba1a8', '#c4c0b6', '#a7adb4'];
  const WIN = '#ffe8a8';

  // a slab of windows on all four faces of a box tower
  function windows(glow, w, d, x, z, y0, h, step = 0.13) {
    for (let k = 1; k * step < h - 0.06; k++) glow.box(w + 0.006, 0.026, d * 0.7, WIN, x, y0 + k * step, z).box(w * 0.7, 0.026, d + 0.006, WIN, x, y0 + k * step, z);
  }

  function cityModel(c, level, capital, neutral) {
    const body = new Builder(), glow = new Builder();
    const roof = neutral ? '#8d9196' : c;
    body.cyl(HEX.size * 0.98, HEX.size * 0.98, 0.08, '#55595e', 0, 0.04, 0, 0, 0, 6);
    body.cyl(HEX.size * 0.9, HEX.size * 0.9, 0.04, '#6c7076', 0, 0.09, 0, 0, 0, 6);
    // streets crossing the block
    body.box(1.9, 0.012, 0.12, '#3e4246', 0, 0.112, 0.02).box(0.12, 0.012, 1.9, '#3e4246', 0.02, 0.112, 0);
    for (let i = -3; i <= 3; i++) if (i) body.box(0.06, 0.014, 0.012, '#d9d3b8', i * 0.24, 0.114, 0.02);
    if (level >= 3) {
      const wc = sh(roof, -0.3);
      body.box(1.94, 0.18, 0.08, wc, 0, 0.12, 0.93).box(1.94, 0.18, 0.08, wc, 0, 0.12, -0.93);
      body.box(0.08, 0.18, 1.94, wc, 0.93, 0.12, 0).box(0.08, 0.18, 1.94, wc, -0.93, 0.12, 0);
      for (const [x, z] of [[0.93, 0.93], [-0.93, 0.93], [0.93, -0.93], [-0.93, -0.93]]) body.box(0.16, 0.26, 0.16, sh(wc, 0.1), x, 0.16, z);
    }
    const n = Math.min(CITY_TOWERS.length, 2 + level);
    for (let i = 0; i < n; i++) {
      const [x, z, w, d, h0] = CITY_TOWERS[i];
      const h = h0 * (0.7 + level * 0.18) + (i === 4 ? level * 0.12 : 0), y0 = 0.11, wall = WALLS[i % WALLS.length];
      body.box(w + 0.04, 0.06, d + 0.04, '#5e6369', x, y0 + 0.03, z);                       // podium
      if (h > 0.55 && i % 2 === 0) {                                                         // set-back tower
        const h1 = h * 0.62;
        body.box(w, h1, d, wall, x, y0 + h1 / 2, z);
        body.box(w * 0.68, h - h1, d * 0.68, sh(wall, 0.06), x, y0 + h1 + (h - h1) / 2, z);
        body.box(w * 0.98, 0.04, d * 0.98, sh(roof, -0.15), x, y0 + h1 + 0.01, z);
        windows(glow, w, d, x, z, y0, h1);
        windows(glow, w * 0.68, d * 0.68, x, z, y0 + h1, h - h1);
        body.box(w * 0.6, 0.04, d * 0.6, roof, x, y0 + h + 0.02, z);
      } else {
        body.box(w, h, d, wall, x, y0 + h / 2, z);
        windows(glow, w, d, x, z, y0, h);
        body.box(w * 0.92, 0.04, d * 0.92, sh(roof, i % 2 ? -0.15 : 0), x, y0 + h + 0.02, z);
        body.box(w * 0.3, 0.06, d * 0.3, '#7d838a', x - w * 0.15, y0 + h + 0.07, z + d * 0.15);   // rooftop unit
      }
      if (i === 4 && level >= 3) {                                                            // spire on the main tower
        body.cyl(0.012, 0.02, 0.3, '#8a9098', x, y0 + h + 0.18, z, 0, 0, 5);
        glow.sphere(0.022, '#ff4747', x, y0 + h + 0.34, z, 6);
      }
    }
    // a few trees in the gaps
    for (const [x, z] of [[0.18, 0.62], [-0.72, 0.05], [0.2, -0.75]]) {
      body.cyl(0.015, 0.02, 0.06, '#5a3d24', x, 0.14, z, 0, 0, 5);
      body.sphere(0.07, '#3d7536', x, 0.22, z, 7);
    }
    if (capital) {
      body.cyl(0.05, 0.07, 1.6, '#2a2f36', 0.2, 0.8, -0.2, 0, 0, 8);
      body.box(0.04, 0.22, 0.34, c, 0.2, 1.45, -0.03);
      body.box(0.042, 0.04, 0.34, sh(c, 0.3), 0.2, 1.38, -0.03);
      glow.sphere(0.07, '#ffffff', 0.2, 1.65, -0.2, 8);
    }
    return { body, glow };
  }

  function buildingModel(type, c, size) {
    const body = new Builder(), glow = new Builder();
    let turret = null, tglow = null, turretY = 0, spin = null, spinY = 0;
    const S = size;
    const pad = (col = '#4a5058', h = 0.08, k = 0.92) => body.box(S * k, h, S * k, col, 0, h / 2, 0).box(S * k + 0.02, 0.02, S * k + 0.02, sh(col, -0.25), 0, 0.01, 0);
    const lamp = (x, y, z, col = '#ffd23d') => glow.box(0.04, 0.04, 0.04, col, x, y, z);
    const vent = (x, y, z) => body.box(0.14, 0.06, 0.14, '#7d838a', x, y + 0.03, z).box(0.1, 0.012, 0.1, '#2a2e33', x, y + 0.066, z);
    const towerBase = () => {                                                                  // armoured base shared by turrets
      body.cyl(0.42, 0.47, 0.16, '#4a5058', 0, 0.08, 0, 0, 0, 8);
      body.cyl(0.46, 0.46, 0.03, '#ffcc33', 0, 0.05, 0, 0, 0, 8);
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) * PI / 4; body.box(0.05, 0.05, 0.14, '#3a3f46', Math.cos(a) * 0.36, 0.17, Math.sin(a) * 0.36, -a); }
    };
    switch (type) {
      case 'barracks':
        pad();
        // a long quonset hall with a team-coloured roof, a parade ground, sandbags and a flag
        body.add(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 12, 1, false, 0, PI), sh(c, -0.1), 0, 0.08, -0.32, 0, 0, HP);
        body.box(0.03, 0.22, 0.2, DARK, 0.76, 0.19, -0.32);
        for (let i = 0; i < 4; i++) glow.box(0.16, 0.06, 0.02, WIN, -0.5 + i * 0.33, 0.32, 0.1);
        body.box(1.5, 0.02, 0.55, '#8a929b', 0, 0.09, 0.52);
        for (let i = 0; i < 5; i++) body.box(0.14, 0.06, 0.08, '#a89a72', -0.62 + i * 0.16, 0.13, 0.82);   // sandbags
        body.cyl(0.015, 0.015, 0.9, '#cccccc', 0.7, 0.5, 0.7, 0, 0, 6);
        body.box(0.02, 0.18, 0.3, c, 0.7, 0.86, 0.85);
        for (const z of [0.4, 0.62]) body.box(0.06, 0.03, 0.03, '#d9d3b8', 0.1, 0.1, z);
        lamp(0.76, 0.36, -0.32);
        break;
      case 'admin':
        // regional seat of government: hall with columns and a dome
        body.box(S * 0.94, 0.1, S * 0.94, '#c9d0d8', 0, 0.05, 0);
        body.box(1.5, 0.12, 1.2, '#b9c0c8', 0, 0.16, 0);
        for (let i = 0; i < 4; i++) body.box(0.6 - i * 0.02, 0.03, 0.08, '#d5dadf', 0, 0.115 + i * 0.03, 0.62 - i * 0.06);   // steps
        body.box(1.3, 0.42, 0.85, '#e2e6ea', 0, 0.43, -0.08);
        body.box(1.36, 0.07, 0.91, sh(c, -0.1), 0, 0.67, -0.08);
        for (let i = 0; i < 5; i++) body.cyl(0.05, 0.055, 0.42, '#f2f4f6', -0.5 + i * 0.25, 0.43, 0.46, 0, 0, 8);
        body.box(1.36, 0.06, 0.24, '#e2e6ea', 0, 0.67, 0.46);
        body.side([[-0.68, 0], [0.68, 0], [0, 0.16]], 0.24, '#e2e6ea', 0, 0.7, 0.46);         // pediment
        for (const x of [-0.45, 0.45]) glow.box(0.12, 0.16, 0.012, WIN, x, 0.45, 0.375);
        body.cyl(0.36, 0.38, 0.16, '#d5dadf', 0, 0.78, -0.08, 0, 0, 16);
        body.sphere(0.34, sh(c, -0.1), 0, 0.86, -0.08, 16, true);
        body.cyl(0.07, 0.07, 0.1, '#d5dadf', 0, 1.24, -0.08, 0, 0, 8);
        body.cyl(0.015, 0.015, 0.4, '#4a4f55', 0, 1.42, -0.08, 0, 0, 6);
        body.box(0.02, 0.12, 0.2, c, 0, 1.54, 0.02);
        glow.sphere(0.04, '#ffd23d', 0, 1.63, -0.08, 8);
        break;
      case 'factory':
        pad('#4a4f55');
        body.box(1.6, 0.6, 1.2, '#79808a', 0, 0.38, -0.2);
        for (let i = 0; i < 3; i++) {
          body.side([[-0.26, 0], [0.26, 0], [0.26, 0.2], [0.06, 0.2]], 1.2, sh(c, -0.15), -0.53 + i * 0.53, 0.68, -0.2);  // saw-tooth roof
          glow.box(0.012, 0.12, 1.1, '#bfe6ff', -0.53 + i * 0.53 + 0.265, 0.79, -0.2);
        }
        body.box(0.8, 0.45, 0.05, '#2a2e34', 0, 0.3, 0.41);
        for (let i = 0; i < 4; i++) body.box(0.8, 0.012, 0.055, '#3a3f46', 0, 0.12 + i * 0.1, 0.415);   // roll-up door slats
        body.box(0.84, 0.05, 0.06, '#ffcc33', 0, 0.55, 0.42);
        for (let i = 0; i < 6; i++) body.box(0.06, 0.03, 0.065, i % 2 ? '#2a2e33' : '#ffcc33', -0.38 + i * 0.15, 0.04, 0.6);   // hazard stripe
        body.cyl(0.1, 0.13, 1.2, '#3a3f46', 0.65, 0.65, -0.6, 0, 0, 10);
        body.cyl(0.105, 0.105, 0.06, '#c94a3a', 0.65, 1.1, -0.6, 0, 0, 10).cyl(0.105, 0.105, 0.06, '#e6e9ed', 0.65, 1.18, -0.6, 0, 0, 10);
        body.cyl(0.04, 0.04, 0.9, '#6b737c', -0.82, 0.45, -0.3, HP, 0, 8);                     // pipe
        body.cyl(0.16, 0.16, 0.36, '#9aa3ad', -0.62, 0.22, 0.6, 0, 0, 10);                    // tank
        lamp(0.42, 0.62, 0.45); lamp(-0.42, 0.62, 0.45);
        break;
      case 'hangar':
        pad('#3e434a', 0.06, 0.94);
        body.add(new THREE.CylinderGeometry(0.75, 0.75, 1.6, 16, 1, false, 0, PI), sh(c, -0.2), 0, 0.06, -0.15, HP, 0, HP);
        for (let i = 0; i < 5; i++) body.add(new THREE.TorusGeometry(0.755, 0.014, 4, 16, PI), '#3a3f46', -0.7 + i * 0.35, 0.06, -0.15, 0, HP, HP);   // ribs
        body.box(1.2, 0.5, 0.02, '#2a2e33', 0, 0.3, 0.66).box(0.02, 0.5, 0.02, '#ffcc33', 0, 0.3, 0.67);
        body.box(1.7, 0.02, 0.5, '#25292f', 0, 0.07, 0.68);
        for (let i = 0; i < 6; i++) glow.box(0.12, 0.02, 0.04, '#ffd23d', -0.7 + i * 0.28, 0.085, 0.68);
        body.box(0.18, 0.5, 0.18, '#6b737c', 0.8, 0.31, 0.6);                                 // control tower
        body.box(0.24, 0.1, 0.24, '#3a3f46', 0.8, 0.6, 0.6);
        glow.box(0.25, 0.05, 0.25, GLASS, 0.8, 0.6, 0.6);
        glow.box(0.03, 0.03, 0.03, '#ff4747', 0.8, 0.68, 0.6);
        break;
      case 'lab':
        body.box(S * 0.9, 0.12, S * 0.9, '#c9d0d8', 0, 0.06, 0);
        for (let i = 0; i < 4; i++) body.box(0.3, 0.05, 0.3, '#e2e6ea', Math.cos(i * HP + PI / 4) * 0.72, 0.145, Math.sin(i * HP + PI / 4) * 0.72);
        body.cyl(0.7, 0.75, 0.3, sh(c, -0.15), 0, 0.27, 0, 0, 0, 16);
        body.cyl(0.72, 0.72, 0.03, '#e2e6ea', 0, 0.42, 0, 0, 0, 16);
        glow.sphere(0.55, '#7fe0ff', 0, 0.42, 0, 16, true);
        for (let i = 0; i < 4; i++) {                                                          // ring supports
          const a = i * HP;
          body.box(0.04, 0.4, 0.04, '#9aa3ad', Math.cos(a) * 0.78, 0.55, Math.sin(a) * 0.78);
        }
        body.cyl(0.012, 0.012, 0.3, '#8a9098', 0, 1.1, 0, 0, 0, 5);
        glow.sphere(0.03, '#ffffff', 0, 1.26, 0, 6);
        spin = new Builder(); spinY = 0.75;
        spin.torus(0.78, 0.03, '#7ff6ff', 0, 0, 0);
        for (let i = 0; i < 3; i++) { const a = i * PI * 2 / 3; spin.box(0.08, 0.05, 0.08, '#c9d1da', Math.cos(a) * 0.78, 0, Math.sin(a) * 0.78); }
        break;
      case 'extractor':
        body.box(0.9, 0.1, 0.9, '#41464e', 0, 0.05, 0);
        // drilling rig over the crystal: two legs, a cross beam, a drill head and tanks
        for (const x of [-0.28, 0.28]) {
          body.box(0.1, 0.72, 0.1, STEEL, x, 0.43, -0.28);
          body.box(0.02, 0.6, 0.02, '#6b737c', x, 0.4, -0.2, 0, 0.6, 0);
        }
        body.box(0.72, 0.1, 0.16, c, 0, 0.8, -0.28);
        body.box(0.12, 0.2, 0.12, '#3a3f46', 0, 0.64, -0.28);
        body.cyl(0.03, 0.03, 0.28, '#9aa3ad', 0, 0.42, -0.28, 0, 0, 6);
        body.cyl(0.1, 0.1, 0.24, '#7d858f', 0.3, 0.22, 0.28, 0, 0, 10).cyl(0.1, 0.1, 0.24, '#7d858f', 0.08, 0.22, 0.32, 0, 0, 10);
        body.cyl(0.103, 0.103, 0.04, '#c07bff', 0.3, 0.3, 0.28, 0, 0, 10).cyl(0.103, 0.103, 0.04, '#c07bff', 0.08, 0.3, 0.32, 0, 0, 10);
        body.cyl(0.02, 0.02, 0.5, '#6b737c', 0.0, 0.14, 0.1, HP, HP / 2, 6);                   // feed pipe
        glow.oct(0.18, '#c07bff', -0.15, 0.3, 0.1, 1.6);
        glow.oct(0.1, '#d9b8ff', -0.3, 0.2, 0.22, 1.4);
        lamp(0, 0.88, -0.28, '#ffb347');
        break;
      case 'depot':
        pad('#4b5047', 0.06, 0.94);
        for (const [x, z, s] of [[-0.45, -0.45, 0.55], [0.3, -0.5, 0.42], [-0.5, 0.35, 0.45], [0.35, 0.35, 0.7]]) {
          body.box(s, s * 0.8, s, '#8b7a55', x, 0.06 + s * 0.4, z);
          body.box(s + 0.02, 0.04, s + 0.02, '#4d4430', x, 0.06 + s * 0.6, z);
          body.box(0.03, s * 0.8 + 0.01, s + 0.01, '#6e5f3f', x, 0.06 + s * 0.4, z).box(s + 0.01, s * 0.8 + 0.01, 0.03, '#6e5f3f', x, 0.06 + s * 0.4, z);   // straps
        }
        body.box(0.7, 0.22, 0.26, c, 0.2, 0.17, 0.85).box(0.7, 0.012, 0.27, sh(c, -0.25), 0.2, 0.2, 0.85);   // container
        body.box(0.3, 0.1, 0.2, c, 0.35, 0.68, 0.35);
        for (let i = 0; i < 6; i++) body.box(0.02, 0.18, 0.02, '#6b737c', -0.85 + i * 0.34, 0.15, -0.88);       // fence posts
        body.box(1.7, 0.02, 0.012, '#6b737c', 0, 0.2, -0.88).box(1.7, 0.02, 0.012, '#6b737c', 0, 0.12, -0.88);
        break;
      case 'radar':
        body.box(S * 0.9, 0.1, S * 0.9, '#41464e', 0, 0.05, 0);
        // lattice mast
        for (const [x, z] of [[0.14, 0.14], [-0.14, 0.14], [0.14, -0.14], [-0.14, -0.14]]) body.box(0.04, 0.84, 0.04, sh(c, -0.25), x * 0.7, 0.5, z * 0.7, 0, z * 0.25, -x * 0.25);
        for (const y of [0.3, 0.55, 0.8]) body.box(0.3 - y * 0.15, 0.03, 0.3 - y * 0.15, '#6b737c', 0, y, 0);
        body.box(0.5, 0.3, 0.4, '#79808a', 0.5, 0.25, 0.5).box(0.52, 0.03, 0.42, c, 0.5, 0.41, 0.5);   // control hut
        glow.box(0.012, 0.08, 0.2, GLASS, 0.75, 0.28, 0.5);
        spin = new Builder(); spinY = 0.95;
        // solid dish tilted forward and up, with a feed horn on its axis
        spin.cyl(0.46, 0.1, 0.12, '#c9d1da', 0.06, 0.12, 0, 0, -(HP - 0.5), 14);
        spin.cyl(0.4, 0.4, 0.02, '#e6e9ed', 0.1, 0.15, 0, 0, -(HP - 0.5), 14);
        spin.cyl(0.015, 0.015, 0.36, '#888', 0.22, 0.2, 0, 0, -(HP - 0.5), 6);
        spin.box(0.05, 0.05, 0.05, '#4a515a', 0.37, 0.28, 0);
        spin.box(0.14, 0.14, 0.14, '#4a515a', 0, 0, 0);
        glow.sphere(0.06, '#ff4747', 0, 0.95, 0, 6);
        break;
      case 'harbor':
        body.box(S * 0.94, 0.12, S * 0.94, '#6b6253', 0, 0.06, 0);
        for (let i = 0; i < 8; i++) body.box(S * 0.94, 0.008, 0.012, '#5a5244', 0, 0.121, -0.85 + i * 0.24);   // planks
        body.box(1.1, 0.4, 0.7, '#8a929b', -0.3, 0.32, -0.4);
        body.side([[-0.58, 0], [0.58, 0], [0.58, 0.04], [0, 0.16], [-0.58, 0.04]], 0.76, c, -0.3, 0.52, -0.4);
        body.box(0.4, 0.3, 0.02, '#2a2e33', -0.3, 0.27, -0.04);
        // crane: tower, jib, counterweight and cable
        body.box(0.12, 1.1, 0.12, '#ffcc33', 0.6, 0.6, 0.5);
        for (let k = 0; k < 4; k++) body.box(0.13, 0.012, 0.13, '#c9a227', 0.6, 0.2 + k * 0.25, 0.5);
        body.box(1.0, 0.08, 0.08, '#ffcc33', 0.35, 1.14, 0.5).box(0.2, 0.12, 0.14, '#3a3f46', 0.95, 1.12, 0.5);
        body.cyl(0.004, 0.004, 0.36, '#444', -0.1, 0.94, 0.5, 0, 0, 4).box(0.06, 0.04, 0.06, '#2a2e33', -0.1, 0.74, 0.5);
        for (const [x, z, col] of [[0.35, -0.55, '#b86b3a'], [0.35, -0.2, '#3a7ab8'], [0.0, 0.2, '#4a8a4a'], [0.35, -0.38, '#c9a227']]) {
          const y = col === '#c9a227' ? 0.42 : 0.22;
          body.box(0.32, 0.2, 0.3, col, x, y, z).box(0.33, 0.012, 0.31, sh(col, -0.3), x, y + 0.1, z);
        }
        for (let i = 0; i < 5; i++) body.cyl(0.04, 0.04, 0.3, '#5a4a3a', -0.8 + i * 0.4, 0.1, 0.9, 0, 0, 6);
        for (let i = 0; i < 3; i++) body.cyl(0.035, 0.04, 0.08, '#2a2e33', -0.6 + i * 0.5, 0.16, 0.85, 0, 0, 6);   // bollards
        lamp(0.6, 1.2, 0.5, '#ff4747');
        break;
      case 'hospital':
        body.box(S * 0.92, 0.08, S * 0.92, '#c9d0d8', 0, 0.04, 0);
        body.box(1.4, 0.55, 1.0, '#eef1f4', 0, 0.35, -0.1);
        body.box(1.44, 0.06, 1.04, c, 0, 0.65, -0.1);
        body.box(0.6, 0.3, 0.5, '#e2e6ea', -0.35, 0.83, -0.25);
        for (let i = 0; i < 2; i++) glow.box(1.41, 0.05, 0.7, '#cfeaff', 0, 0.28 + i * 0.18, -0.1).box(0.9, 0.05, 1.01, '#cfeaff', 0, 0.28 + i * 0.18, -0.1);
        glow.box(0.12, 0.42, 0.04, '#ff3b3b', 0, 0.4, 0.42).box(0.42, 0.12, 0.04, '#ff3b3b', 0, 0.4, 0.42);
        body.box(0.5, 0.02, 0.5, '#444c55', 0.4, 0.69, -0.1);                                   // helipad
        glow.box(0.04, 0.02, 0.26, '#f2f4f6', 0.32, 0.705, -0.1).box(0.04, 0.02, 0.26, '#f2f4f6', 0.48, 0.705, -0.1).box(0.16, 0.02, 0.04, '#f2f4f6', 0.4, 0.705, -0.1);
        body.box(0.5, 0.04, 0.3, '#c9d0d8', 0, 0.3, 0.55).box(0.03, 0.26, 0.03, '#c9d0d8', 0.22, 0.15, 0.68).box(0.03, 0.26, 0.03, '#c9d0d8', -0.22, 0.15, 0.68);   // entrance canopy
        glow.box(0.3, 0.2, 0.01, '#cfeaff', 0, 0.18, 0.405);
        break;
      case 'farm':
        body.box(S * 0.96, 0.05, S * 0.96, '#6b4f2e', 0, 0.025, 0);
        for (let i = 0; i < 6; i++) {
          body.box(1.7, 0.08, 0.12, '#5a4128', 0.05, 0.06, -0.75 + i * 0.3);
          for (let j = 0; j < 4; j++) body.box(0.34, 0.09, 0.1, i % 2 ? '#a7c94a' : '#c9b13a', -0.6 + j * 0.4, 0.11, -0.75 + i * 0.3);
        }
        body.box(0.42, 0.34, 0.5, '#a0412e', -0.65, 0.22, 0.62);                              // barn
        body.side([[-0.25, 0], [0.25, 0], [0.18, 0.12], [0, 0.2], [-0.18, 0.12]], 0.46, '#5a2a20', -0.65, 0.39, 0.62, HP);
        body.box(0.012, 0.18, 0.2, '#e6e9ed', -0.43, 0.15, 0.62);
        body.cyl(0.11, 0.11, 0.62, '#c9ced6', 0.7, 0.33, 0.7, 0, 0, 10);
        body.sphere(0.11, '#9aa3ad', 0.7, 0.64, 0.7, 10, true);
        body.box(0.12, 0.04, 0.12, c, 0.7, 0.5, 0.7);
        for (let i = 0; i < 7; i++) body.box(0.02, 0.1, 0.02, '#8a6a42', -0.9 + i * 0.3, 0.1, 0.95);   // fence
        body.box(1.8, 0.02, 0.012, '#8a6a42', 0, 0.12, 0.95);
        break;
      case 'goldmine':
        body.box(0.92, 0.12, 0.92, '#5b4a32', 0, 0.06, 0);
        body.box(0.5, 0.04, 0.4, '#2a2219', 0, 0.12, 0.05);                                    // shaft
        for (const x of [-0.3, 0.3]) { body.box(0.08, 0.68, 0.08, '#6b4a2a', x, 0.4, 0); body.box(0.04, 0.6, 0.04, '#6b4a2a', x * 0.6, 0.36, 0.2, 0, 0.4, 0); }
        body.box(0.72, 0.08, 0.12, '#6b4a2a', 0, 0.74, 0);
        body.cyl(0.1, 0.1, 0.05, '#3a3f46', 0, 0.82, 0, HP, 0, 10);                            // winding wheel
        body.box(0.12, 0.06, 0.6, c, 0, 0.66, 0);
        body.box(0.26, 0.12, 0.16, '#3a3f46', 0.22, 0.18, -0.28).wheel(0.03, 0.02, 0.15, 0.13, -0.2).wheel(0.03, 0.02, 0.29, 0.13, -0.2);   // ore cart
        body.box(0.9, 0.012, 0.03, '#6b737c', 0, 0.125, -0.24).box(0.9, 0.012, 0.03, '#6b737c', 0, 0.125, -0.34);   // rails
        glow.oct(0.11, '#ffd34d', 0.22, 0.27, -0.28, 1.0).oct(0.12, '#ffd34d', -0.15, 0.18, 0.3, 1.2).oct(0.09, '#ffe680', 0.15, 0.15, 0.32, 1.1);
        lamp(0.3, 0.8, 0, '#ffb347');
        break;
      case 'oilrig':
        for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) body.cyl(0.05, 0.06, 0.9, '#5a636d', x, -0.25, z, 0, 0, 6);
        body.box(0.66, 0.03, 0.03, '#5a636d', 0, 0.0, 0.3).box(0.66, 0.03, 0.03, '#5a636d', 0, 0.0, -0.3);
        body.box(0.9, 0.1, 0.9, '#7a838d', 0, 0.22, 0);
        body.box(0.92, 0.03, 0.92, '#ffcc33', 0, 0.2, 0);
        body.box(0.4, 0.3, 0.4, sh(c, -0.15), -0.15, 0.42, -0.15);
        glow.box(0.41, 0.05, 0.3, WIN, -0.15, 0.47, -0.15);
        // derrick: tapered lattice tower
        for (const [x, z] of [[0.1, 0.1], [0.3, 0.1], [0.1, 0.3], [0.3, 0.3]]) body.box(0.025, 0.9, 0.025, '#c9a227', 0.2 + (x - 0.2) * 0.6, 0.72, 0.2 + (z - 0.2) * 0.6, 0, (z - 0.2) * 1.1, -(x - 0.2) * 1.1);
        for (const y of [0.45, 0.7, 0.95]) body.box(0.2 - (y - 0.45) * 0.12, 0.015, 0.2 - (y - 0.45) * 0.12, '#c9a227', 0.2, y, 0.2);
        body.cyl(0.1, 0.1, 0.16, '#9aa3ad', -0.3, 0.35, 0.3, 0, 0, 8);                       // tank
        body.box(0.025, 0.4, 0.025, '#6b737c', 0.4, 0.45, -0.35, 0, 0, 0.3);                 // flare boom
        glow.sphere(0.06, '#ff8a3d', 0.45, 1.17, 0.2, 6).sphere(0.05, '#ffb347', 0.47, 0.64, -0.35, 6);
        break;
      case 'wall': {
        const R = HEX.size * 0.99;
        body.cyl(R * 1.02, R * 1.03, 0.1, '#73777c', 0, 0.05, 0, 0, 0, 6);                    // plinth
        body.cyl(R, R, 0.54, '#8b8f94', 0, 0.36, 0, 0, 0, 6);
        for (const y of [0.24, 0.4]) body.cyl(R * 1.004, R * 1.004, 0.012, '#7d8186', 0, y, 0, 0, 0, 6);   // block courses
        body.cyl(R * 1.01, R * 1.01, 0.08, sh(c, -0.1), 0, 0.53, 0, 0, 0, 6);
        body.cyl(R * 0.97, R, 0.06, '#a2a7ad', 0, 0.63, 0, 0, 0, 6);
        body.cyl(R * 0.8, R * 0.8, 0.008, '#93989e', 0, 0.664, 0, 0, 0, 6);                  // walkway
        break;
      }
      case 'gate':
        // wall stubs out to the hex edges so the gate joins the walls on either side (it auto-rotates)
        body.box(0.9, 0.62, 0.66, '#8b8f94', 0, 0.31, 0.79).box(0.9, 0.62, 0.66, '#8b8f94', 0, 0.31, -0.79);
        body.box(0.92, 0.08, 0.68, sh(c, -0.1), 0, 0.5, 0.79).box(0.92, 0.08, 0.68, sh(c, -0.1), 0, 0.5, -0.79);
        for (const z of [0.38, -0.38]) {
          body.box(0.3, 0.9, 0.26, '#8b8f94', 0, 0.45, z);
          body.box(0.34, 0.06, 0.3, '#a2a7ad', 0, 0.92, z);
          for (const dx of [-0.11, 0.11]) body.box(0.08, 0.08, 0.3, '#a2a7ad', dx, 0.99, z);   // merlons
          body.box(0.012, 0.3, 0.14, c, 0.156, 0.6, z).box(0.012, 0.3, 0.14, c, -0.156, 0.6, z);   // banners
        }
        body.box(0.3, 0.12, 1.0, sh(c, -0.1), 0, 0.85, 0);
        for (let i = 0; i < 5; i++) body.box(0.03, 0.5, 0.025, '#4a4f55', 0, 0.33, -0.2 + i * 0.1);   // portcullis bars
        body.box(0.03, 0.025, 0.5, '#4a4f55', 0, 0.3, 0).box(0.03, 0.025, 0.5, '#4a4f55', 0, 0.48, 0);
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
        for (let k = 0; k < 3; k++) { const z = z0 + 0.3 + k * 0.6, h = 0.66 * (z - z0) / (1.08 - z0); body.box(0.04, 0.22, 0.04, '#6b737c', 0.42, h + 0.11, z).box(0.04, 0.22, 0.04, '#6b737c', -0.42, h + 0.11, z); }
        break;
      }
      case 'cannonturret':
        towerBase();
        body.cyl(0.3, 0.34, 0.2, sh(c, -0.2), 0, 0.28, 0, 0, 0, 10);
        turret = new Builder(); turretY = 0.48;
        turret.side([[-0.2, -0.1], [0.14, -0.1], [0.22, -0.02], [0.16, 0.1], [-0.18, 0.1]], 0.34, c);
        turret.box(0.08, 0.12, 0.16, sh(c, -0.25), 0.2, 0.0, 0);
        turret.cyl(0.05, 0.06, 0.5, STEEL, 0.4, 0.02, 0, 0, HP, 10);
        turret.cyl(0.07, 0.07, 0.07, DARK, 0.64, 0.02, 0, 0, HP, 10);
        turret.box(0.06, 0.04, 0.1, '#3a3f46', -0.12, 0.12, 0.06);
        break;
      case 'samsite':
        towerBase();
        turret = new Builder(); turretY = 0.3;
        turret.box(0.28, 0.12, 0.28, sh(c, -0.15), 0, 0, 0);
        turret.cyl(0.1, 0.12, 0.08, '#3a3f46', 0, -0.08, 0, 0, 0, 10);
        for (const z of [0.12, -0.12]) {
          turret.box(0.42, 0.14, 0.12, '#d8dde3', 0.05, 0.16, z, 0, 0, 0.5);
          turret.box(0.4, 0.02, 0.125, c, 0.04, 0.24, z, 0, 0, 0.5);
        }
        turret.box(0.1, 0.1, 0.02, '#4a515a', -0.12, 0.12, 0).box(0.02, 0.14, 0.18, '#c9d1da', -0.17, 0.2, 0);   // tracking radar
        tglow = new Builder(); tglow.box(0.03, 0.08, 0.08, '#ff5a3d', 0.26, 0.28, 0.12).box(0.03, 0.08, 0.08, '#ff5a3d', 0.26, 0.28, -0.12);
        break;
      case 'mine':
        body.cyl(0.18, 0.2, 0.06, '#4a4f3a', 0, 0.03, 0, 0, 0, 10);
        body.cyl(0.08, 0.1, 0.03, '#3a3f30', 0, 0.075, 0, 0, 0, 8);
        glow.sphere(0.035, '#ff3b3b', 0, 0.1, 0, 6);
        break;
      case 'navalmine':
        body.sphere(0.17, '#3a3f46', 0, 0.05, 0, 10);
        body.cyl(0.175, 0.175, 0.03, '#ffcc33', 0, 0.05, 0, 0, 0, 10);
        for (const [x, y, z] of [[0.18, 0.05, 0], [-0.18, 0.05, 0], [0, 0.05, 0.18], [0, 0.05, -0.18], [0, 0.23, 0]]) body.cyl(0.02, 0.02, 0.08, '#777', x, y, z, z ? HP : 0, x ? HP : 0, 5);
        glow.sphere(0.03, '#ff3b3b', 0, 0.24, 0, 6);
        break;
      case 'turret': case 'plasmatower': {
        const pl = type === 'plasmatower';
        towerBase();
        if (pl) {
          body.cyl(0.16, 0.3, 1.1, sh(c, -0.2), 0, 0.7, 0, 0, 0, 8);
          for (let i = 0; i < 3; i++) body.cyl(0.3 - i * 0.05, 0.3 - i * 0.05, 0.03, '#3a3f46', 0, 0.35 + i * 0.3, 0, 0, 0, 8);
          for (let i = 0; i < 4; i++) { const a = i * HP; body.box(0.04, 0.9, 0.04, '#4a515a', Math.cos(a) * 0.2, 0.65, Math.sin(a) * 0.2, 0, Math.sin(a) * -0.12, Math.cos(a) * 0.12); }
          glow.box(0.02, 0.6, 0.06, '#c9a8ff', 0.2, 0.7, 0).box(0.02, 0.6, 0.06, '#c9a8ff', -0.2, 0.7, 0);
          turret = new Builder(); turretY = 1.3;
          turret.box(0.5, 0.1, 0.1, STEEL, 0.25, 0, 0);
          turret.torus(0.2, 0.025, '#4a515a', 0, 0, 0, 0);
          tglow = new Builder(); tglow.sphere(0.17, '#c9a8ff', 0, 0, 0, 10).box(0.04, 0.06, 0.06, '#c9a8ff', 0.5, 0, 0);
        } else {
          body.cyl(0.28, 0.32, 0.25, sh(c, -0.2), 0, 0.3, 0, 0, 0, 10);
          turret = new Builder(); turretY = 0.5;
          turret.side([[-0.16, -0.09], [0.1, -0.09], [0.17, -0.02], [0.12, 0.09], [-0.14, 0.09]], 0.3, c);
          turret.box(0.36, 0.04, 0.04, DARK, 0.3, 0.02, 0.07).box(0.36, 0.04, 0.04, DARK, 0.3, 0.02, -0.07);
          turret.box(0.05, 0.06, 0.18, '#3a3f46', 0.14, 0.02, 0);
          turret.box(0.06, 0.05, 0.08, '#3a3f46', -0.08, 0.11, 0);
          tglow = new Builder(); tglow.box(0.012, 0.025, 0.06, '#ff4747', 0.15, 0.06, 0);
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
