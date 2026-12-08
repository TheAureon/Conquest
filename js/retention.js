'use strict';
// Reasons to come back: daily & weekly contracts, a daily play streak, the first win of the day bonus,
// and personal records. Lives in the career profile (Progress) and only ever adds XP and crates.

const Retention = (() => {
  // ------------------------------------------------------------------ calendar
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function weekKey(d = new Date()) { // Monday-based week, keyed by the date of its Monday
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    return dayKey(m);
  }
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };
  function untilMidnight() { const n = new Date(), m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1); return m - n; }
  function untilMonday() { const n = new Date(), m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 7 - ((n.getDay() + 6) % 7)); return m - n; }
  function fmtLeft(ms) { const h = Math.floor(ms / 3.6e6); return h >= 24 ? Math.floor(h / 24) + 'd ' + (h % 24) + 'h' : h >= 1 ? h + 'h ' + Math.floor(ms / 6e4) % 60 + 'm' : Math.max(1, Math.floor(ms / 6e4)) + 'm'; }
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ------------------------------------------------------------------ contracts
  // sum: progress adds up over matches.  best: one match has to reach it.
  const sumTrained = (m) => Object.values(m.s.trained || {}).reduce((a, b) => a + b, 0);
  const DAILY = [
    { id: 'kills40', text: 'Destroy 40 enemy units', kind: 'sum', n: 40, xp: 200, stat: (m) => m.s.kills },
    { id: 'kills75', text: 'Destroy 75 enemy units', kind: 'sum', n: 75, xp: 300, stat: (m) => m.s.kills },
    { id: 'cap6', text: 'Capture 6 cities or villages', kind: 'sum', n: 6, xp: 200, stat: (m) => m.s.captured },
    { id: 'cap12', text: 'Capture 12 cities or villages', kind: 'sum', n: 12, xp: 300, stat: (m) => m.s.captured },
    { id: 'train25', text: 'Train 25 units', kind: 'sum', n: 25, xp: 150, stat: sumTrained },
    { id: 'build12', text: 'Construct 12 buildings', kind: 'sum', n: 12, xp: 150, stat: (m) => m.s.built },
    { id: 'tech6', text: 'Research 6 technologies', kind: 'sum', n: 6, xp: 200, stat: (m) => m.s.researched },
    { id: 'credits10k', text: 'Earn 10,000 credits', kind: 'sum', n: 10000, xp: 200, stat: (m) => Math.floor(m.s.earnedC) },
    { id: 'lvl4', text: 'Grow a city to level 4', kind: 'best', n: 4, xp: 200, stat: (m) => m.s.maxLevel },
    { id: 'streak5', text: 'Reach a 5-kill streak', kind: 'best', n: 5, xp: 250, stat: (m) => m.bestStreak || 0 },
    { id: 'streak8', text: 'Reach a RAMPAGE (8-kill streak)', kind: 'best', n: 8, xp: 350, stat: (m) => m.bestStreak || 0 },
    { id: 'elite', text: 'Promote a unit to Elite', kind: 'best', n: 2, xp: 250, stat: (m) => m.maxVet || 0 },
    { id: 'win1', text: 'Win a match', kind: 'sum', n: 1, xp: 250, stat: (m) => (m.won ? 1 : 0) },
    { id: 'winhard', text: 'Win against a Hard or Brutal AI', kind: 'sum', n: 1, xp: 400, stat: (m) => (m.won && m.maxDiff >= 2 ? 1 : 0) },
    { id: 'orbital2', text: 'Call 2 Orbital Strikes', kind: 'sum', n: 2, xp: 250, stat: (m) => m.s.orbitals },
  ];
  const WEEKLY = [
    { id: 'w_wins5', text: 'Win 5 matches', kind: 'sum', n: 5, xp: 1200, stat: (m) => (m.won ? 1 : 0) },
    { id: 'w_kills400', text: 'Destroy 400 enemy units', kind: 'sum', n: 400, xp: 1200, stat: (m) => m.s.kills },
    { id: 'w_cap40', text: 'Capture 40 cities or villages', kind: 'sum', n: 40, xp: 1200, stat: (m) => m.s.captured },
    { id: 'w_hero', text: 'Promote a unit to Hero', kind: 'best', n: 3, xp: 1000, stat: (m) => m.maxVet || 0 },
  ];
  const DEF = new Map([...DAILY, ...WEEKLY].map((c) => [c.id, c]));

  const RECORDS = [
    { id: 'bestStreak', label: 'Best kill streak', stat: (m) => m.bestStreak || 0 },
    { id: 'mostKills', label: 'Most kills in a match', stat: (m) => m.s.kills },
    { id: 'mostCaptured', label: 'Most captures in a match', stat: (m) => m.s.captured },
    { id: 'biggestEmpire', label: 'Biggest empire', stat: (m) => m.s.peakCities },
    { id: 'fastestWin', label: 'Fastest real win', low: true, fmt: (v) => Util.fmtTime(v), stat: (m) => (m.won && m.real ? Math.round(m.time) : 0) },
  ];

  const FIRST_WIN_XP = 250;
  const RECORD_XP = 75;

  // ------------------------------------------------------------------ state (inside the career profile)
  function st() {
    const P = Progress.profile;
    if (!P.ret) P.ret = { day: '', daily: [], week: '', weekly: null, lastDay: '', dayStreak: 0, bestDayStreak: 0, winDay: '', records: {} };
    const R = P.ret, today = dayKey(), wk = weekKey();
    if (R.day !== today) {
      // three different contracts a day, the same for everyone on that date
      let h = hashStr('gscd' + today);
      const pool = DAILY.slice(), picks = [];
      while (picks.length < 3) { const i = h % pool.length; picks.push(pool.splice(i, 1)[0]); h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0; }
      R.day = today; R.daily = picks.map((c) => ({ id: c.id, p: 0, done: false }));
    }
    if (R.week !== wk) { R.week = wk; R.weekly = { id: WEEKLY[hashStr('w' + wk) % WEEKLY.length].id, p: 0, done: false }; }
    return R;
  }
  const contracts = () => { const R = st(); return R.daily.concat(R.weekly ? [R.weekly] : []); };
  // the streak shown right now: still alive if you played today or yesterday
  function dayStreak() { const R = st(); return R.lastDay === dayKey() || R.lastDay === yesterday() ? R.dayStreak : 0; }
  const firstWinAvailable = () => st().winDay !== dayKey();
  const streakBonus = (n) => Math.min(0.5, 0.1 * Math.max(0, n - 1));

  function progressWith(c, m) {
    const d = DEF.get(c.id), v = d.stat(m) || 0;
    return d.kind === 'sum' ? c.p + v : Math.max(c.p, v);
  }

  // ------------------------------------------------------------------ during a match
  let liveDone = new Set(), liveRec = new Set();
  function onMatchStart() { liveDone = new Set(); liveRec = new Set(); st(); }

  function liveContext(g) {
    const m = Progress.matchContext(g, false);
    m.bestStreak = typeof Juice !== 'undefined' ? Juice.best : 0;
    m.maxVet = typeof Juice !== 'undefined' ? Juice.maxVet : 0;
    return m;
  }

  // called about once a second: celebrate contracts and records the moment they are reached
  function tick(g) {
    if (!g || g.humanId < 0 || g.over || g.humanDefeated) return;
    const m = liveContext(g);
    for (const c of contracts()) {
      if (c.done || liveDone.has(c.id)) continue;
      const d = DEF.get(c.id);
      if (progressWith(c, m) >= d.n) {
        liveDone.add(c.id);
        Juice.callout('CONTRACT COMPLETE', d.text + ' · +' + d.xp + ' XP', '#5dff8a');
        Sound.play('research');
      }
    }
    const R = st();
    for (const r of RECORDS) {
      if (r.low || liveRec.has(r.id)) continue;
      const prev = R.records[r.id] || 0, v = r.stat(m);
      if (prev >= (r.id === 'bestStreak' ? 3 : 5) && v > prev) {
        liveRec.add(r.id);
        Juice.callout('NEW RECORD', r.label + ': ' + v, '#ff9df5');
        Sound.play('victory');
      }
    }
  }

  // ------------------------------------------------------------------ end of match
  // Returns the bonus XP lines and crates; the caller adds them to the profile.
  function onMatchEnd(m, baseXp) {
    const R = st(), today = dayKey();
    if (typeof Juice !== 'undefined') { m.bestStreak = Juice.best; m.maxVet = Juice.maxVet; }
    const lines = [], crates = { supply: 0, elite: 0 }, done = [], records = [];
    // daily play streak
    if (R.lastDay !== today) { R.dayStreak = R.lastDay === yesterday() ? R.dayStreak + 1 : 1; R.lastDay = today; }
    R.bestDayStreak = Math.max(R.bestDayStreak || 0, R.dayStreak);
    const sb = streakBonus(R.dayStreak);
    if (sb > 0) lines.push([`Daily streak · day ${R.dayStreak} (+${Math.round(sb * 100)}%)`, Math.round(baseXp * sb)]);
    // first win of the day
    if (m.won && R.winDay !== today) { R.winDay = today; lines.push(['First win of the day', FIRST_WIN_XP]); crates.supply++; }
    // contracts
    for (const c of contracts()) {
      if (c.done) continue;
      const d = DEF.get(c.id);
      c.p = Math.min(d.n, progressWith(c, m));
      if (c.p >= d.n) {
        c.done = true; done.push(d);
        lines.push([`Contract: ${d.text}`, d.xp]);
        if (d.id.startsWith('w_')) crates.elite++;
      }
    }
    // personal records
    for (const r of RECORDS) {
      const v = r.stat(m), prev = R.records[r.id] || 0;
      if (!v) continue;
      const better = r.low ? !prev || v < prev : v > prev;
      if (!better) continue;
      R.records[r.id] = v;
      if (prev) { records.push({ label: r.label, v: r.fmt ? r.fmt(v) : v, prev: r.fmt ? r.fmt(prev) : prev }); lines.push([`New record: ${r.label}`, RECORD_XP]); }
    }
    const total = lines.reduce((a, l) => a + l[1], 0);
    return { lines, total, crates, done, records, dayStreak: R.dayStreak };
  }

  // ------------------------------------------------------------------ views
  function nextUnlock() {
    const lv = Progress.level();
    const u = Progress.UNLOCKS.filter(([l]) => l > lv).sort((a, b) => a[0] - b[0])[0];
    if (!u) return null;
    return { lv: u[0], label: Progress.unlockLabel(u[1], u[2]), xpTo: Progress.xpForLevel(u[0]) - Progress.profile.xp };
  }

  function rows(list) {
    return list.map((c) => {
      const d = DEF.get(c.id), p = Math.min(d.n, c.p), k = p / d.n;
      return `<div class="ct-row ${c.done ? 'done' : ''}"><div class="ct-top"><span>${c.done ? '✓ ' : ''}${d.text}</span><b>+${d.xp} XP${d.id.startsWith('w_') ? ' + Elite Crate' : ''}</b></div>
        <div class="ct-bar"><i style="width:${(k * 100).toFixed(1)}%"></i></div><small>${d.n > 1 ? `${Util.fmt(p)} / ${Util.fmt(d.n)}` : c.done ? 'Done' : 'Not yet'}</small></div>`;
    }).join('');
  }

  function menuHtml() {
    const R = st(), ds = dayStreak(), fw = firstWinAvailable(), nu = nextUnlock();
    let h = `<div class="ct-head"><b>Daily contracts</b><small>new in ${fmtLeft(untilMidnight())}</small></div>${rows(R.daily)}`;
    if (R.weekly) h += `<div class="ct-head"><b>Weekly contract</b><small>new in ${fmtLeft(untilMonday())}</small></div>${rows([R.weekly])}`;
    h += '<div class="ct-perks">';
    h += `<span class="ct-chip ${ds >= 2 ? 'hot' : ''}" data-tip="Play a match every day: +10% XP per day in a row, up to +50%">🔥 ${ds ? ds + '-day streak' : 'Start a streak today'}${ds >= 2 ? ` · +${Math.round(streakBonus(ds) * 100)}% XP` : ''}</span>`;
    h += `<span class="ct-chip ${fw ? 'ready' : ''}" data-tip="Your first win each day gives +${FIRST_WIN_XP} XP and a Supply Crate">${fw ? `★ First win today: +${FIRST_WIN_XP} XP + crate` : '✓ First win claimed today'}</span>`;
    if (nu) h += `<span class="ct-chip" data-tip="Your next level reward">🔒 ${esc(nu.label)} in ${Util.fmt(Math.max(0, nu.xpTo))} XP</span>`;
    return h + '</div>';
  }

  function reportHtml(extra) {
    if (!extra) return '';
    let h = '';
    if (extra.done.length) h += `<div class="xpl-chips">${extra.done.map((d) => `<span class="unl-chip">✓ Contract: ${esc(d.text)}</span>`).join('')}</div>`;
    if (extra.records.length) h += `<div class="xpl-chips">${extra.records.map((r) => `<span class="rec-chip">★ New record · ${esc(r.label)}: ${r.v} (was ${r.prev})</span>`).join('')}</div>`;
    const nu = nextUnlock();
    if (nu) h += `<div class="next-unlock">Next reward at level ${nu.lv}: <b>${esc(nu.label)}</b> · ${Util.fmt(Math.max(0, nu.xpTo))} XP to go</div>`;
    const open = contracts().filter((c) => !c.done);
    if (open.length) h += `<div class="next-unlock">${open.length} contract${open.length > 1 ? 's' : ''} still open: ${open.map((c) => esc(DEF.get(c.id).text)).join(' · ')}</div>`;
    return h;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  return { onMatchStart, tick, onMatchEnd, menuHtml, reportHtml, nextUnlock, dayStreak, contracts, DAILY, WEEKLY, RECORDS, dayKey, weekKey };
})();
