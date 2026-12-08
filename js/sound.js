'use strict';
// Synthesized sound effects via WebAudio (no audio files needed).

const Sound = (() => {
  let ac = null, master = null, sfx = null, ui = null, noise = null;
  const last = new Map();
  const settings = { master: 0.7, sfx: 0.8, ui: 0.8, muted: false };
  let listener = { x: 0, y: 0, w: 1000, h: 800 };
  let pm = 1; // pitch multiplier for the sound being played (small random variation keeps repeats from sounding robotic)

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.connect(ac.destination);
    const comp = ac.createDynamicsCompressor(); comp.connect(master);
    sfx = ac.createGain(); sfx.connect(comp);
    ui = ac.createGain(); ui.connect(comp);
    const len = ac.sampleRate * 1.5;
    noise = ac.createBuffer(1, len, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    apply();
  }

  function apply() {
    if (!ac) return;
    master.gain.value = settings.muted ? 0 : settings.master;
    sfx.gain.value = settings.sfx;
    ui.gain.value = settings.ui;
  }

  function env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  function noiseBurst(out, t, dur, freq, type, peak, q = 1, sweepTo) {
    const src = ac.createBufferSource(); src.buffer = noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq * pm, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo * pm, t + dur);
    const g = ac.createGain(); env(g, t, 0.005, peak, dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }

  function tone(out, t, type, f0, f1, dur, peak, a = 0.005) {
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0 * pm, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1 * pm, t + dur);
    const g = ac.createGain(); env(g, t, a, peak, dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + a + dur + 0.05);
  }

  const DEFS = {
    bullet: { gap: 0.045, fn: (o, t, v) => noiseBurst(o, t, 0.06, 2400, 'bandpass', 0.25 * v, 0.8) },
    rocket: { gap: 0.08, fn: (o, t, v) => { noiseBurst(o, t, 0.35, 900, 'bandpass', 0.22 * v, 1, 300); } },
    cannon: { gap: 0.08, fn: (o, t, v) => { tone(o, t, 'sine', 140, 40, 0.28, 0.5 * v); noiseBurst(o, t, 0.2, 700, 'lowpass', 0.35 * v); } },
    shell: { gap: 0.1, fn: (o, t, v) => { tone(o, t, 'sine', 90, 30, 0.4, 0.55 * v); noiseBurst(o, t, 0.3, 500, 'lowpass', 0.3 * v); } },
    plasma: { gap: 0.06, fn: (o, t, v) => { tone(o, t, 'sawtooth', 1100, 180, 0.18, 0.12 * v); tone(o, t, 'sine', 600, 90, 0.2, 0.15 * v); } },
    sniper: { gap: 0.1, fn: (o, t, v) => { noiseBurst(o, t, 0.12, 3200, 'highpass', 0.45 * v, 0.7); tone(o, t, 'sine', 900, 200, 0.15, 0.1 * v); } },
    torpedo: { gap: 0.15, fn: (o, t, v) => { noiseBurst(o, t, 0.7, 400, 'lowpass', 0.3 * v, 1, 150); } },
    impact: { gap: 0.06, fn: (o, t, v) => noiseBurst(o, t, 0.25, 600, 'lowpass', 0.3 * v) },
    boom: { gap: 0.07, fn: (o, t, v) => { noiseBurst(o, t, 0.6, 800, 'lowpass', 0.45 * v, 1, 120); tone(o, t, 'sine', 80, 30, 0.5, 0.4 * v); } },
    bigboom: { gap: 0.1, fn: (o, t, v) => { noiseBurst(o, t, 1.1, 900, 'lowpass', 0.6 * v, 1, 80); tone(o, t, 'sine', 70, 22, 0.9, 0.6 * v); } },
    orbital: { gap: 0.5, ui: true, fn: (o, t) => { tone(o, t, 'sawtooth', 200, 1800, 2.3, 0.08, 0.3); tone(o, t, 'sine', 400, 2400, 2.3, 0.08, 0.3); } },
    orbitalBoom: { gap: 0.3, fn: (o, t, v) => { noiseBurst(o, t, 1.8, 1500, 'lowpass', 0.9 * v, 1, 60); tone(o, t, 'sine', 60, 18, 1.6, 0.9 * v); } },
    click: { gap: 0.03, ui: true, fn: (o, t) => tone(o, t, 'square', 900, 700, 0.04, 0.05) },
    select: { gap: 0.05, ui: true, fn: (o, t) => { tone(o, t, 'sine', 880, 1320, 0.06, 0.08); } },
    move: { gap: 0.05, ui: true, fn: (o, t) => { tone(o, t, 'sine', 660, 440, 0.07, 0.07); } },
    attack: { gap: 0.05, ui: true, fn: (o, t) => { tone(o, t, 'square', 330, 220, 0.08, 0.05); } },
    error: { gap: 0.15, ui: true, fn: (o, t) => { tone(o, t, 'square', 160, 120, 0.15, 0.07); } },
    build: { gap: 0.1, ui: true, fn: (o, t) => { tone(o, t, 'triangle', 440, 0, 0.08, 0.1); tone(o, t + 0.08, 'triangle', 660, 0, 0.1, 0.1); } },
    ready: { gap: 0.25, ui: true, fn: (o, t) => { tone(o, t, 'sine', 740, 0, 0.06, 0.05); tone(o, t + 0.06, 'sine', 988, 0, 0.08, 0.05); } },
    complete: { gap: 0.3, ui: true, fn: (o, t) => { [523, 659, 784].forEach((f, i) => tone(o, t + i * 0.08, 'triangle', f, 0, 0.18, 0.1)); } },
    research: { gap: 0.3, ui: true, fn: (o, t) => { [659, 880, 1175, 1568].forEach((f, i) => tone(o, t + i * 0.07, 'sine', f, 0, 0.3, 0.08)); } },
    capture: { gap: 0.3, ui: true, fn: (o, t) => { [392, 523, 659, 784].forEach((f, i) => tone(o, t + i * 0.09, 'triangle', f, 0, 0.35, 0.11)); } },
    alert: { gap: 1.2, ui: true, fn: (o, t) => { tone(o, t, 'square', 880, 0, 0.09, 0.06); tone(o, t + 0.15, 'square', 880, 0, 0.09, 0.06); } },
    war: { gap: 1.0, ui: true, fn: (o, t) => { tone(o, t, 'sawtooth', 110, 105, 0.9, 0.12, 0.05); tone(o, t, 'sawtooth', 165, 160, 0.9, 0.08, 0.05); noiseBurst(o, t, 0.6, 200, 'lowpass', 0.3); } },
    peace: { gap: 1.0, ui: true, fn: (o, t) => { [523, 659, 784, 1047].forEach((f) => tone(o, t, 'sine', f, 0, 1.0, 0.05, 0.08)); } },
    victory: { gap: 3, ui: true, fn: (o, t) => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(o, t + i * 0.16, 'triangle', f, 0, 0.5, 0.12)); } },
    // juice cues
    kill: { gap: 0.04, ui: true, fn: (o, t) => { tone(o, t, 'triangle', 1200, 1800, 0.05, 0.07); tone(o, t + 0.03, 'sine', 2400, 0, 0.08, 0.04); } },
    killBig: { gap: 0.08, ui: true, fn: (o, t) => { tone(o, t, 'square', 600, 1200, 0.07, 0.05); tone(o, t + 0.05, 'triangle', 1500, 0, 0.18, 0.08); } },
    streak: { gap: 0.4, ui: true, fn: (o, t) => { tone(o, t, 'sawtooth', 220, 440, 0.25, 0.09, 0.01); [659, 880, 1319].forEach((f, i) => tone(o, t + 0.08 + i * 0.06, 'square', f, 0, 0.14, 0.05)); noiseBurst(o, t, 0.25, 3000, 'highpass', 0.12); } },
    coin: { gap: 0.06, ui: true, fn: (o, t) => { tone(o, t, 'square', 988, 0, 0.05, 0.04); tone(o, t + 0.05, 'square', 1319, 0, 0.12, 0.04); } },
    whoosh: { gap: 0.3, ui: true, fn: (o, t) => noiseBurst(o, t, 0.35, 400, 'bandpass', 0.18, 1.5, 2500) },
    slam: { gap: 0.3, ui: true, fn: (o, t) => { tone(o, t, 'sine', 120, 40, 0.35, 0.35); noiseBurst(o, t, 0.25, 900, 'lowpass', 0.25); } },
    pop: { gap: 0.05, fn: (o, t, v) => tone(o, t, 'sine', 500, 900, 0.06, 0.06 * v) },
    defeat: { gap: 3, ui: true, fn: (o, t) => { [392, 349, 311, 262].forEach((f, i) => tone(o, t + i * 0.3, 'sawtooth', f, 0, 0.6, 0.07)); } },
  };

  // pitch: 1 = as written; omitted → a random ±6% for world sounds (UI sounds stay exact)
  function play(name, x, y, pitch) {
    if (!ac || settings.muted) return;
    const def = DEFS[name];
    if (!def) return;
    const now = ac.currentTime;
    if (now - (last.get(name) || 0) < def.gap) return;
    let vol = 1;
    if (x !== undefined && !def.ui) {
      const cx = listener.x + listener.w / 2, cy = listener.y + listener.h / 2;
      const d = Math.hypot(x - cx, y - cy), r = Math.max(listener.w, listener.h) * 0.7;
      if (d > r * 1.8) return;
      vol = d < r ? 1 : 1 - (d - r) / (r * 0.8);
      vol *= Util.clamp(1.2 - listener.w / 4000, 0.35, 1);
    }
    last.set(name, now);
    pm = pitch || (def.ui ? 1 : 0.94 + Math.random() * 0.12);
    def.fn(def.ui ? ui : sfx, now + 0.005, vol);
    pm = 1;
  }

  function setListener(x, y, w, h) { listener = { x, y, w, h }; }

  return { init, play, setListener, settings, apply };
})();
