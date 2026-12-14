// Tiny procedural sound effects with WebAudio (no sample files)
export function createAudio() {
  let ctx = null, master = null, noiseBuf = null, muted = false;
  const last = {};
  const LIMIT = { beam: 0.05, torp: 0.08, hit: 0.06, boom: 0.08, bigboom: 0.3, jump: 0.2, ion: 0.3, shield: 0.3, barrage: 0.3, mend: 0.3, ui: 0.03, alert: 1, built: 0.4, deny: 0.3 };
  function init() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.5;
      const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
  }
  function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  function osc(type, f0, f1, dur, vol, t) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env(g, t, 0.005, vol, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, f0, f1, t, q = 0.7) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain(); env(g, t, 0.01, vol, dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  function play(kind, vol = 1) {
    if (!ctx || muted || vol <= 0.02) return;
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime;
    if (t - (last[kind] || 0) < (LIMIT[kind] || 0.05)) return;
    last[kind] = t;
    const v = vol;
    switch (kind) {
      case 'beam': osc('sawtooth', 1400 + Math.random() * 400, 260, 0.12, 0.05 * v, t); break;
      case 'torp': osc('square', 220, 70, 0.25, 0.05 * v, t); noise(0.2, 0.05 * v, 3000, 300, t); break;
      case 'hit': noise(0.12, 0.08 * v, 4000, 600, t); break;
      case 'boom': noise(0.9, 0.35 * v, 1800, 60, t); osc('sine', 120, 30, 0.6, 0.25 * v, t); break;
      case 'bigboom': noise(2.2, 0.55 * v, 1400, 40, t); osc('sine', 80, 20, 1.6, 0.4 * v, t); break;
      case 'jump': osc('sine', 200, 1800, 0.25, 0.12 * v, t); osc('triangle', 1800, 300, 0.3, 0.06 * v, t + 0.2); break;
      case 'ion': osc('sawtooth', 90, 900, 0.4, 0.08 * v, t); noise(0.5, 0.12 * v, 6000, 200, t, 4); break;
      case 'shield': osc('sine', 500, 1500, 0.4, 0.1 * v, t); osc('sine', 750, 2250, 0.4, 0.05 * v, t); break;
      case 'barrage': for (let i = 0; i < 6; i++) osc('square', 300, 80, 0.15, 0.04 * v, t + i * 0.08); break;
      case 'mend': [523, 659, 784, 1047].forEach((f, i) => osc('sine', f, f * 1.01, 0.7, 0.05 * v, t + i * 0.06)); break;
      case 'ui': osc('triangle', 900, 1200, 0.05, 0.05, t); break;
      case 'deny': osc('square', 180, 140, 0.18, 0.06, t); break;
      case 'built': osc('sine', 660, 660, 0.18, 0.08, t); osc('sine', 990, 990, 0.3, 0.07, t + 0.12); break;
      case 'alert': osc('square', 520, 520, 0.15, 0.06, t); osc('square', 390, 390, 0.2, 0.06, t + 0.18); break;
    }
  }
  return { init, play, toggle() { muted = !muted; return muted; }, get muted() { return muted; } };
}
