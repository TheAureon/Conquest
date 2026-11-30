'use strict';
// Procedural vector sprites for units, buildings and cities. Shared by the renderer and UI icons.

const Sprites = (() => {
  const dark = (c) => Color.shade(c, -0.45);
  const mid = (c) => Color.shade(c, -0.2);
  const light = (c) => Color.shade(c, 0.35);
  const OUT = 'rgba(10,14,20,0.85)';

  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

  function infantry(ctx, color, r, gunLen, gunW, extra) {
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; circ(ctx, 1.5, 2, r); ctx.fill();
    ctx.fillStyle = mid(color); circ(ctx, 0, 0, r); ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.fillStyle = color; circ(ctx, -0.5, -0.5, r * 0.62); ctx.fill();
    ctx.fillStyle = '#20262e'; ctx.fillRect(r * 0.2, -gunW / 2 + 2, gunLen, gunW);
    if (extra) extra();
  }

  function unit(ctx, type, color, angle, tAngle, t, u) {
    ctx.save();
    ctx.rotate(angle);
    switch (type) {
      case 'engineer':
        infantry(ctx, color, 6, 5, 2, () => {
          ctx.fillStyle = '#ffcc33'; circ(ctx, -0.5, -0.5, 3); ctx.fill();
          ctx.strokeStyle = '#c9ced6'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(2, -4); ctx.lineTo(7, -6); ctx.stroke();
        });
        break;
      case 'rifleman':
        infantry(ctx, color, 6, 8, 2);
        break;
      case 'rocket':
        infantry(ctx, color, 6, 9, 3.4, () => {
          ctx.fillStyle = '#3d4650'; ctx.fillRect(-3, -6.5, 11, 3.2);
          ctx.fillStyle = '#ff7a3d'; ctx.fillRect(7, -6.2, 1.6, 2.6);
        });
        break;
      case 'exo': {
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; rrect(ctx, -6, -6, 14, 14, 4); ctx.fill();
        ctx.fillStyle = dark(color); rrect(ctx, -7.5, -7.5, 14, 15, 4); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = color; rrect(ctx, -5, -5, 9, 10, 3); ctx.fill();
        ctx.fillStyle = '#7ff6ff'; ctx.fillRect(1.5, -3, 2.2, 6);
        ctx.fillStyle = '#2a3038'; ctx.fillRect(3, 2.5, 9, 3);
        ctx.fillStyle = '#7ff6ff'; ctx.fillRect(11, 3, 2, 2);
        break;
      }
      case 'buggy': {
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; rrect(ctx, -8, -5, 18, 12, 3); ctx.fill();
        ctx.fillStyle = '#1c2026';
        for (const [x, y] of [[-6, -7], [3, -7], [-6, 4], [3, 4]]) ctx.fillRect(x, y, 5, 3);
        ctx.fillStyle = mid(color); rrect(ctx, -9, -5.5, 18, 11, 3); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = color; rrect(ctx, -6, -4, 9, 8, 2); ctx.fill();
        ctx.fillStyle = '#9fd6ff'; ctx.fillRect(3, -3.5, 3, 7);
        ctx.rotate(tAngle - angle);
        ctx.fillStyle = '#2a2f36'; ctx.fillRect(-2, -1.2, 10, 2.4);
        ctx.fillStyle = dark(color); circ(ctx, -2, 0, 2.6); ctx.fill();
        break;
      }
      case 'tank':
      case 'artillery': {
        const art = type === 'artillery';
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; rrect(ctx, -10, -8, 23, 18, 3); ctx.fill();
        ctx.fillStyle = '#1e2329'; rrect(ctx, -12, -10, 23, 5, 2); ctx.fill(); rrect(ctx, -12, 5, 23, 5, 2); ctx.fill();
        ctx.strokeStyle = '#3a414a'; ctx.lineWidth = 1;
        const off = ((u && u.moving ? t * 20 : 0) % 4);
        for (let x = -11 + off; x < 10; x += 4) { ctx.beginPath(); ctx.moveTo(x, -10); ctx.lineTo(x, -5); ctx.moveTo(x, 5); ctx.lineTo(x, 10); ctx.stroke(); }
        ctx.fillStyle = mid(color); rrect(ctx, -11, -6.5, 21, 13, 2.5); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
        if (art) { ctx.fillStyle = dark(color); ctx.fillRect(-14, -3, 4, 6); }
        ctx.rotate(tAngle - angle);
        if (art) {
          ctx.fillStyle = '#2b3138'; ctx.fillRect(0, -2, 19, 4);
          ctx.fillStyle = '#14181d'; ctx.fillRect(17, -2.5, 3, 5);
          ctx.fillStyle = color; rrect(ctx, -6, -5, 10, 10, 2); ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
        } else {
          ctx.fillStyle = '#2b3138'; ctx.fillRect(2, -1.6, 15, 3.2);
          ctx.fillStyle = '#14181d'; ctx.fillRect(15, -2.2, 3, 4.4);
          ctx.fillStyle = color; circ(ctx, -1, 0, 6); ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
          ctx.fillStyle = light(color); circ(ctx, -2.5, -1.5, 2.2); ctx.fill();
        }
        break;
      }
      case 'hovertank': {
        const bob = Math.sin(t * 4 + (u ? u.bob : 0)) * 0.8;
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(2, 4, 13, 9, 0, 0, Math.PI * 2); ctx.fill();
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 15);
        glow.addColorStop(0, 'rgba(120,240,255,0.55)'); glow.addColorStop(1, 'rgba(120,240,255,0)');
        ctx.fillStyle = glow; circ(ctx, 0, 0, 15); ctx.fill();
        ctx.translate(0, bob);
        ctx.fillStyle = mid(color);
        ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(5, -9); ctx.lineTo(-11, -8); ctx.lineTo(-13, 0); ctx.lineTo(-11, 8); ctx.lineTo(5, 9); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#7ff6ff'; ctx.fillRect(-12, -5, 2, 3); ctx.fillRect(-12, 2, 2, 3);
        ctx.rotate(tAngle - angle);
        ctx.fillStyle = '#2b3138'; ctx.fillRect(2, -4, 13, 2.4); ctx.fillRect(2, 1.6, 13, 2.4);
        ctx.fillStyle = '#9ff8ff'; ctx.fillRect(14, -4, 2, 2.4); ctx.fillRect(14, 1.6, 2, 2.4);
        ctx.fillStyle = color; rrect(ctx, -6, -5, 11, 10, 4); ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
        break;
      }
      case 'titan': {
        const walk = u && u.moving ? Math.sin(t * 5) : 0;
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; circ(ctx, 3, 4, 17); ctx.fill();
        // legs
        ctx.fillStyle = '#2a3038';
        rrect(ctx, -6 + walk * 6, -17, 12, 7, 2); ctx.fill();
        rrect(ctx, -6 - walk * 6, 10, 12, 7, 2); ctx.fill();
        ctx.fillStyle = dark(color);
        rrect(ctx, -12, -13, 24, 26, 5); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.rotate(tAngle - angle);
        ctx.fillStyle = '#2b3138'; ctx.fillRect(4, -13, 20, 5); ctx.fillRect(4, 8, 20, 5);
        ctx.fillStyle = '#9ff8ff'; ctx.fillRect(22, -12, 3, 3); ctx.fillRect(22, 9, 3, 3);
        ctx.fillStyle = color; rrect(ctx, -9, -10, 17, 20, 4); ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
        ctx.fillStyle = light(color); rrect(ctx, -6, -7, 8, 6, 2); ctx.fill();
        ctx.fillStyle = '#ff4747'; ctx.fillRect(4, -2, 3, 4);
        break;
      }
      case 'drone': {
        ctx.fillStyle = color;
        ctx.strokeStyle = OUT; ctx.lineWidth = 1;
        ctx.save(); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = dark(color); ctx.fillRect(-9, -1.5, 18, 3); ctx.fillRect(-1.5, -9, 3, 18);
        ctx.restore();
        for (const [x, y] of [[6, 6], [6, -6], [-6, 6], [-6, -6]]) {
          ctx.fillStyle = 'rgba(220,230,240,0.35)'; circ(ctx, x, y, 4.2); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); const a = t * 40; ctx.moveTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4); ctx.lineTo(x - Math.cos(a) * 4, y - Math.sin(a) * 4); ctx.stroke();
        }
        ctx.fillStyle = color; rrect(ctx, -4.5, -3.5, 9, 7, 2.5); ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
        ctx.fillStyle = '#ff4747'; ctx.fillRect(3, -1, 2, 2);
        break;
      }
      case 'gunship': {
        ctx.fillStyle = mid(color);
        ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(8, -5); ctx.lineTo(-14, -3); ctx.lineTo(-16, 0); ctx.lineTo(-14, 3); ctx.lineTo(8, 5); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = dark(color); ctx.fillRect(-3, -13, 6, 26);
        ctx.fillStyle = '#2b3138'; ctx.fillRect(0, -12, 7, 3); ctx.fillRect(0, 9, 7, 3);
        ctx.fillStyle = color; rrect(ctx, -6, -4, 14, 8, 3); ctx.fill();
        ctx.fillStyle = '#9fd6ff'; ctx.fillRect(8, -2.5, 4, 5);
        ctx.fillStyle = dark(color); ctx.fillRect(-18, -5, 4, 10);
        ctx.strokeStyle = 'rgba(230,235,245,0.55)'; ctx.lineWidth = 2;
        const a = t * 30;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 17, Math.sin(a) * 17); ctx.lineTo(-Math.cos(a) * 17, -Math.sin(a) * 17);
        ctx.moveTo(Math.cos(a + 1.57) * 17, Math.sin(a + 1.57) * 17); ctx.lineTo(-Math.cos(a + 1.57) * 17, -Math.sin(a + 1.57) * 17); ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- buildings (top-left origin)
  function building(ctx, b, color, t) {
    const S = b.size * TILE;
    const type = b.type;
    if (type === 'city') return city(ctx, b, color, t);
    ctx.save();
    if (!b.built) {
      ctx.fillStyle = 'rgba(30,34,40,0.75)'; ctx.fillRect(2, 2, S - 4, S - 4);
      ctx.strokeStyle = Color.rgba(color, 0.9); ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5; ctx.strokeRect(2.5, 2.5, S - 5, S - 5); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,210,80,0.5)'; ctx.lineWidth = 1;
      for (let k = -S; k < S; k += 7) { ctx.beginPath(); ctx.moveTo(Math.max(3, k + 3), Math.max(3, -k + 3)); ctx.lineTo(Math.min(S - 3, k + S - 3), Math.min(S - 3, S - k - 3)); ctx.stroke(); }
      ctx.globalAlpha = Util.clamp(b.progress, 0.15, 1);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(4, 5, S - 4, S - 4);
    const base = (inset, r) => { rrect(ctx, inset, inset, S - inset * 2, S - inset * 2, r); };
    switch (type) {
      case 'barracks': {
        ctx.fillStyle = '#4a5058'; base(2, 4); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = mid(color); ctx.fillRect(6, 6, S - 12, 20);
        ctx.fillStyle = color; ctx.fillRect(6, 6, S - 12, 5);
        ctx.fillStyle = '#2b3038'; for (let i = 0; i < 4; i++) ctx.fillRect(10 + i * 12, 34, 8, 20);
        ctx.fillStyle = light(color); ctx.fillRect(S / 2 - 6, 14, 12, 6);
        break;
      }
      case 'factory': {
        ctx.fillStyle = '#4a4f55'; base(2, 3); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = mid(color);
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(6 + i * 18, 26); ctx.lineTo(6 + i * 18, 10); ctx.lineTo(22 + i * 18, 18); ctx.lineTo(22 + i * 18, 26); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#2a2e34'; ctx.fillRect(14, 34, 36, 24);
        ctx.strokeStyle = '#ffcc33'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.strokeRect(14, 34, 36, 24); ctx.setLineDash([]);
        ctx.fillStyle = '#3a3f46'; ctx.fillRect(48, 4, 8, 14);
        if (b.queue && b.queue.length) { ctx.fillStyle = 'rgba(200,200,210,0.35)'; circ(ctx, 52 + Math.sin(t * 2) * 2, 2 - ((t * 10) % 8), 4 + ((t * 10) % 8) / 2); ctx.fill(); }
        break;
      }
      case 'hangar': {
        ctx.fillStyle = '#3e434a'; base(2, 4); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#25292f'; ctx.fillRect(6, 40, S - 12, 18);
        ctx.fillStyle = '#ffd23d'; for (let x = 10; x < S - 10; x += 10) ctx.fillRect(x, 48, 5, 2);
        ctx.fillStyle = mid(color); ctx.beginPath(); ctx.arc(S / 2, 36, 24, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = OUT; ctx.stroke();
        ctx.fillStyle = color; ctx.beginPath(); ctx.arc(S / 2, 36, 14, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7ff6ff'; ctx.fillRect(S / 2 - 1, 14, 2, 22);
        break;
      }
      case 'lab': {
        ctx.fillStyle = '#d7dde4'; base(3, 10); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = mid(color); circ(ctx, S / 2, S / 2, 20); ctx.fill();
        const g = ctx.createRadialGradient(S / 2 - 5, S / 2 - 5, 2, S / 2, S / 2, 16);
        g.addColorStop(0, '#e9fbff'); g.addColorStop(1, '#5cc8e6');
        ctx.fillStyle = g; circ(ctx, S / 2, S / 2, 14); ctx.fill();
        ctx.strokeStyle = Color.rgba('#7ff6ff', 0.6 + 0.4 * Math.sin(t * 3)); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(S / 2, S / 2, 24, 8, t * (b.research ? 1.5 : 0.3), 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case 'extractor': {
        ctx.fillStyle = '#41464e'; base(2, 3); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = mid(color); ctx.fillRect(5, 5, S - 10, 6);
        const pulse = 0.6 + 0.4 * Math.sin(t * 4 + b.tx);
        ctx.fillStyle = Color.rgba('#c07bff', pulse); circ(ctx, S / 2, S / 2 + 3, 7); ctx.fill();
        ctx.fillStyle = '#efd9ff'; circ(ctx, S / 2, S / 2 + 3, 3); ctx.fill();
        ctx.strokeStyle = '#2a2e34'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(S / 2, 10); ctx.lineTo(S / 2, 14 + Math.sin(t * 6) * 2); ctx.stroke();
        break;
      }
      case 'depot': {
        ctx.fillStyle = '#4b5047'; base(2, 3); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
        const crate = (x, y, w, h) => { ctx.fillStyle = '#8b7a55'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#4d4430'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.stroke(); };
        crate(8, 8, 18, 18); crate(30, 10, 14, 14); crate(10, 32, 14, 14); crate(28, 30, 26, 22);
        ctx.fillStyle = color; ctx.fillRect(46, 8, 10, 6);
        break;
      }
      case 'radar': {
        ctx.fillStyle = '#41464e'; base(3, 6); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = mid(color); circ(ctx, S / 2, S / 2, 10); ctx.fill();
        ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(t * 1.2);
        ctx.fillStyle = '#c9d1da'; ctx.beginPath(); ctx.ellipse(0, -8, 18, 7, 0, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = OUT; ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#ff4747'; circ(ctx, S / 2, S / 2, 2.5); ctx.fill();
        break;
      }
      case 'turret':
      case 'plasmatower': {
        const pl = type === 'plasmatower';
        ctx.fillStyle = '#4a5058'; circ(ctx, S / 2, S / 2, S / 2 - 2); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = mid(color); circ(ctx, S / 2, S / 2, S / 2 - 6); ctx.fill();
        ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(b.turretAngle || 0);
        if (pl) {
          ctx.fillStyle = '#2b3138'; ctx.fillRect(0, -3, 16, 6);
          ctx.fillStyle = '#b48cff'; ctx.fillRect(14, -3, 3, 6);
          const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 8); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#a070ff');
          ctx.fillStyle = g; circ(ctx, 0, 0, 7); ctx.fill();
        } else {
          ctx.fillStyle = '#2b3138'; ctx.fillRect(0, -3.5, 14, 2.5); ctx.fillRect(0, 1, 14, 2.5);
          ctx.fillStyle = color; circ(ctx, 0, 0, 6); ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
        }
        ctx.restore();
        break;
      }
    }
    ctx.restore();
  }

  const CITY_BLOCKS = [[8, 8, 18, 15], [36, 6, 20, 19], [6, 36, 17, 20], [38, 38, 18, 18], [24, 22, 16, 22], [20, 46, 14, 12], [44, 24, 14, 12]];
  function city(ctx, c, color, t) {
    const S = 64;
    const lvl = c.level || 1;
    // plaza
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; rrect(ctx, 3, 4, S - 4, S - 4, 8); ctx.fill();
    ctx.fillStyle = '#5a5e63'; rrect(ctx, 1, 1, S - 2, S - 2, 8); ctx.fill();
    ctx.fillStyle = '#6c7076'; rrect(ctx, 4, 4, S - 8, S - 8, 6); ctx.fill();
    if (lvl >= 3) { ctx.strokeStyle = Color.shade(color, -0.3); ctx.lineWidth = 3; rrect(ctx, 2.5, 2.5, S - 5, S - 5, 8); ctx.stroke(); }
    const n = Math.min(CITY_BLOCKS.length, 2 + lvl);
    for (let i = 0; i < n; i++) {
      const [x, y, w, h] = CITY_BLOCKS[i];
      const tall = 2 + ((i * 7 + lvl) % 4) + (i === 4 ? lvl : 0);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x + tall, y + tall, w, h);
      ctx.fillStyle = Color.shade(color, -0.35 - (i % 2) * 0.1); ctx.fillRect(x, y, w, h);
      ctx.fillStyle = Color.shade(color, -0.05 + (i % 3) * 0.08); ctx.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
      ctx.fillStyle = 'rgba(255,240,180,0.55)';
      for (let wy = y + 4; wy < y + h - 3; wy += 5) for (let wx = x + 4; wx < x + w - 3; wx += 5) if (Util.hash2(wx, wy, i) > 0.45) ctx.fillRect(wx, wy, 2, 2);
    }
    if (c.capital) {
      ctx.fillStyle = '#2a2f36'; ctx.fillRect(S / 2 - 3, S / 2 - 18, 6, 22);
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(S / 2 + 3, S / 2 - 18); ctx.lineTo(S / 2 + 16, S / 2 - 13); ctx.lineTo(S / 2 + 3, S / 2 - 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = Color.rgba('#ffffff', 0.5 + 0.5 * Math.sin(t * 3)); circ(ctx, S / 2, S / 2 - 19, 2.5); ctx.fill();
    }
    if (c.owner < 0 && !c.isGhost) {
      ctx.fillStyle = 'rgba(30,30,30,0.25)'; rrect(ctx, 1, 1, S - 2, S - 2, 8); ctx.fill();
    }
  }

  function deposit(ctx, x, y, t, seed) {
    const crystals = [[-6, 2, 5, 13], [2, -3, 6, 16], [7, 4, 4, 10], [-1, 6, 4, 9]];
    const pulse = 0.5 + 0.5 * Math.sin(t * 2 + seed);
    const g = ctx.createRadialGradient(x, y, 2, x, y, 18);
    g.addColorStop(0, `rgba(190,120,255,${0.35 + 0.2 * pulse})`); g.addColorStop(1, 'rgba(190,120,255,0)');
    ctx.fillStyle = g; circ(ctx, x, y, 18); ctx.fill();
    for (const [dx, dy, w, h] of crystals) {
      ctx.fillStyle = '#7b3fd1';
      ctx.beginPath(); ctx.moveTo(x + dx, y + dy - h / 2); ctx.lineTo(x + dx + w / 2, y + dy); ctx.lineTo(x + dx, y + dy + h / 3); ctx.lineTo(x + dx - w / 2, y + dy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d9b8ff';
      ctx.beginPath(); ctx.moveTo(x + dx, y + dy - h / 2); ctx.lineTo(x + dx + w / 2, y + dy); ctx.lineTo(x + dx, y + dy); ctx.closePath(); ctx.fill();
    }
  }

  // ---------------------------------------------------------------- icons (data URLs, cached)
  const iconCache = new Map();
  const api = { iconProvider: null };
  function icon(type, color, size = 44) {
    if (api.iconProvider) { try { const u = api.iconProvider(type, color, size); if (u) return u; } catch (e) { /* fall back to 2D */ } }
    const key = type + color + size;
    if (iconCache.has(key)) return iconCache.get(key);
    let url = '';
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = c.height = size * 2;
      const ctx = c.getContext('2d');
      ctx.scale(2, 2);
      if (UNITS[type]) {
        const r = UNITS[type].radius;
        const sc = Math.min(2.2, (size * 0.42) / (r + 5));
        ctx.translate(size / 2, size / 2); ctx.scale(sc, sc);
        unit(ctx, type, color, -Math.PI / 4, -Math.PI / 4, 0.3, null);
      } else if (BUILDINGS[type]) {
        const s = BUILDINGS[type].size * TILE;
        const sc = (size * 0.85) / s;
        ctx.translate(size * 0.075, size * 0.075); ctx.scale(sc, sc);
        building(ctx, { type, size: BUILDINGS[type].size, built: true, progress: 1, level: 3, capital: false, owner: 0, turretAngle: -0.6, tx: 0 }, color, 0.5);
      }
      url = c.toDataURL();
    }
    iconCache.set(key, url);
    return url;
  }

  return Object.assign(api, { unit, building, deposit, icon, rrect, circ });
})();
