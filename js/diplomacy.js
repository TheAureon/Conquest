'use strict';
// Diplomacy: relations (war / neutral / peace / alliance), AI opinions, proposals, tribute.
// Inspired by Polytopia: treaties give trade income, breaking them makes the world distrust you.

const REL_LABEL = { war: 'War', neutral: 'Neutral', peace: 'Peace', alliance: 'Alliance', self: 'You' };

class Diplomacy {
  constructor(game) {
    this.g = game;
    const n = game.players.length;
    this.n = n;
    const start = game.cfg.dipStart === 'war' ? 'war' : 'neutral';
    this.rel = new Array(n * n).fill(start);
    this.since = new Float32Array(n * n);
    this.opinion = new Float32Array(n * n);
    this.lastProp = new Float32Array(n * n).fill(-999);
    this.lastCombat = new Float32Array(n * n).fill(-999);
    this.proposals = [];
    this.nextProp = 1;
    this.timer = 5;
    const r = Util.rng(game.seed + 777);
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) this.opinion[a * n + b] = a === b ? 100 : r.range(-12, 12);
  }

  get(a, b) { return a === b ? 'self' : this.rel[a * this.n + b]; }
  hostile(a, b) { return a !== b && a >= 0 && b >= 0 && this.rel[a * this.n + b] === 'war'; }
  allied(a, b) { return a === b || (a >= 0 && b >= 0 && this.rel[a * this.n + b] === 'alliance'); }
  op(a, b) { return this.opinion[a * this.n + b]; }
  addOp(a, b, v) {
    if (a < 0 || b < 0 || a === b) return;
    const i = a * this.n + b;
    this.opinion[i] = Util.clamp(this.opinion[i] + v, -100, 100);
  }
  duration(a, b) { return this.g.time - this.since[a * this.n + b]; }

  set(a, b, s) {
    const n = this.n;
    this.rel[a * n + b] = this.rel[b * n + a] = s;
    this.since[a * n + b] = this.since[b * n + a] = this.g.time;
    this.g.emit({ t: 'diplo', a, b, s });
    this.g.terrDirty = true; // allied vision / colors may change
  }

  name(p) { return this.g.players[p].name; }

  treatyCount(p) {
    let c = 0;
    for (let o = 0; o < this.n; o++) {
      if (o === p || !this.g.players[o].alive) continue;
      const r = this.rel[p * this.n + o];
      if (r === 'peace' || r === 'alliance') c++;
    }
    return c;
  }

  atWarCount(p) {
    let c = 0;
    for (let o = 0; o < this.n; o++) if (o !== p && this.g.players[o].alive && this.rel[p * this.n + o] === 'war') c++;
    return c;
  }

  peaceLocked() { return this.g.time < (this.g.cfg.peaceTime || 0); }

  canDeclareWar(a, b) {
    if (a === b || this.get(a, b) === 'war') return false;
    if (this.peaceLocked()) return false;
    return this.g.players[a].alive && this.g.players[b].alive;
  }

  declareWar(a, b, depth = 0) {
    if (!this.canDeclareWar(a, b)) return false;
    const prev = this.get(a, b);
    this.set(a, b, 'war');
    const g = this.g;
    if (prev === 'peace' || prev === 'alliance') {
      for (let o = 0; o < this.n; o++) if (o !== a) this.addOp(o, a, -15);
      this.addOp(b, a, -50);
      g.note(-1, `${this.name(a)} broke their ${prev === 'alliance' ? 'alliance' : 'peace treaty'} with ${this.name(b)}!`, 'bad', null, true);
    } else {
      this.addOp(b, a, -30);
      g.note(-1, `${this.name(a)} declared war on ${this.name(b)}!`, 'bad', null, true);
    }
    g.emit({ t: 'sound', s: 'war' });
    // Allies of the victim come to their aid.
    if (depth < 1) {
      for (let c = 0; c < this.n; c++) {
        if (c === a || c === b || !g.players[c].alive) continue;
        if (!this.allied(c, b) || this.allied(c, a)) continue;
        this.addOp(c, a, -25);
        if (!g.players[c].isHuman && this.op(c, a) < 40) this.declareWar(c, a, depth + 1);
        else if (g.players[c].isHuman) g.note(c, `Your ally ${this.name(b)} was attacked by ${this.name(a)}.`, 'warn');
      }
    }
    return true;
  }

  makePeace(a, b) {
    const prev = this.get(a, b);
    this.set(a, b, 'peace');
    this.g.players[a].stats.peaces++; this.g.players[b].stats.peaces++;
    this.addOp(a, b, 10); this.addOp(b, a, 10);
    this.g.note(-1, `${this.name(a)} and ${this.name(b)} signed a peace treaty.`, 'good', null, true);
    this.g.emit({ t: 'sound', s: 'peace' });
    void prev;
  }

  makeAlliance(a, b) {
    this.set(a, b, 'alliance');
    this.g.players[a].stats.alliances++; this.g.players[b].stats.alliances++;
    this.addOp(a, b, 15); this.addOp(b, a, 15);
    this.g.note(-1, `${this.name(a)} and ${this.name(b)} formed an alliance!`, 'good', null, true);
    this.g.emit({ t: 'sound', s: 'peace' });
  }

  breakAlliance(a, b) {
    if (this.get(a, b) !== 'alliance') return false;
    this.set(a, b, 'peace');
    this.addOp(b, a, -15);
    this.g.note(-1, `${this.name(a)} ended their alliance with ${this.name(b)}.`, 'warn', null, true);
    return true;
  }

  canPropose(from, to, kind) {
    const r = this.get(from, to);
    if (from === to || !this.g.players[to].alive || !this.g.players[from].alive) return false;
    if (kind === 'peace') return r === 'war' || r === 'neutral';
    if (kind === 'alliance') return this.g.cfg.alliances !== false && (r === 'neutral' || r === 'peace');
    return false;
  }

  proposalCooldown(from, to) {
    return Math.max(0, 30 - (this.g.time - this.lastProp[from * this.n + to]));
  }

  // Returns 'accepted' | 'declined' | 'pending' | 'invalid' | 'cooldown'
  propose(from, to, kind) {
    if (!this.canPropose(from, to, kind)) return 'invalid';
    if (this.proposalCooldown(from, to) > 0) return 'cooldown';
    this.lastProp[from * this.n + to] = this.g.time;
    const g = this.g;
    const target = g.players[to];
    if (target.isHuman) {
      if (this.proposals.some((p) => p.from === from && p.to === to)) return 'pending';
      const p = { id: this.nextProp++, from, to, kind, expires: g.time + 30 };
      this.proposals.push(p);
      g.emit({ t: 'proposal', p });
      g.emit({ t: 'sound', s: 'alert' });
      return 'pending';
    }
    const ai = g.ais[to];
    const ok = ai ? ai.evaluateProposal(from, kind) : false;
    if (ok) {
      if (kind === 'peace') this.makePeace(from, to); else this.makeAlliance(from, to);
      return 'accepted';
    }
    this.addOp(to, from, -2);
    if (g.players[from].isHuman) g.note(from, `${this.name(to)} declined your ${kind === 'peace' ? 'peace treaty' : 'alliance'}.`, 'warn');
    return 'declined';
  }

  respond(id, accept) {
    const idx = this.proposals.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const p = this.proposals[idx];
    this.proposals.splice(idx, 1);
    if (!this.canPropose(p.from, p.to, p.kind)) return;
    if (accept) {
      if (p.kind === 'peace') this.makePeace(p.from, p.to); else this.makeAlliance(p.from, p.to);
    } else {
      this.addOp(p.from, p.to, -8);
    }
  }

  tribute(from, to, c, x) {
    const pf = this.g.players[from];
    c = Math.min(c, Math.floor(pf.credits)); x = Math.min(x, Math.floor(pf.xenite));
    if (c <= 0 && x <= 0) return false;
    pf.credits -= c; pf.xenite -= x;
    const pt = this.g.players[to];
    pt.credits += c; pt.xenite += x;
    this.addOp(to, from, Math.min(40, c / 8 + x / 4));
    this.g.note(to, `${pf.name} sent you a tribute of ${c} credits${x ? ` and ${x} xenite` : ''}.`, 'good');
    this.g.note(from, `Tribute sent to ${pt.name}.`, 'info');
    return true;
  }

  onDamage(att, vic, dmg) {
    if (att === vic || att < 0 || vic < 0) return;
    this.addOp(vic, att, -dmg / 150);
    this.lastCombat[att * this.n + vic] = this.lastCombat[vic * this.n + att] = this.g.time;
  }

  onCityCaptured(newOwner, old) {
    this.addOp(old, newOwner, -30);
    for (let o = 0; o < this.n; o++) if (o !== old && this.allied(o, old)) this.addOp(o, newOwner, -10);
  }

  sharedEnemy(a, b) {
    for (let c = 0; c < this.n; c++) {
      if (c === a || c === b || !this.g.players[c].alive) continue;
      if (this.hostile(a, c) && this.hostile(b, c)) return true;
    }
    return false;
  }

  update(dt) {
    const g = this.g;
    // expire proposals
    for (let i = this.proposals.length - 1; i >= 0; i--) {
      if (g.time > this.proposals[i].expires) {
        const p = this.proposals[i];
        this.proposals.splice(i, 1);
        g.emit({ t: 'proposalExpired', p });
        this.addOp(p.from, p.to, -5);
      }
    }
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 5;
    const n = this.n;
    for (let a = 0; a < n; a++) {
      if (!g.players[a].alive) continue;
      for (let b = 0; b < n; b++) {
        if (a === b || !g.players[b].alive) continue;
        const r = this.rel[a * n + b];
        let d = 0;
        if (r === 'peace') d += 0.6;
        else if (r === 'alliance') d += 1.2;
        else if (r === 'war') d -= 0.4;
        if (r !== 'war' && this.sharedEnemy(a, b)) d += 1.0;
        if (r === 'neutral' && g.borders && g.borders[a * n + b]) d -= 0.4;
        // opinions slowly regress toward zero
        const o = this.opinion[a * n + b];
        d -= o * 0.004;
        this.addOp(a, b, d);
      }
    }
  }
}
