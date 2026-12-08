// Звуки Colorist: короткий синтез без файлов. Громкость 0..1 хранится в localStorage.
let ctx = null, master = null;
let vol = (() => { const v = parseFloat(localStorage.getItem('clr_vol') ?? '0.6'); return Number.isFinite(v) ? v : 0.6; })();
export const getVolume = () => vol;
export function setVolume(v) { vol = Math.max(0, Math.min(1, v)); try { localStorage.setItem('clr_vol', String(vol)); } catch {} if (master) master.gain.value = vol * 0.5; }
function unlock() {
  try {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC(); master = ctx.createGain(); master.gain.value = vol * 0.5; master.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {}
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));

function tone(f, t = 0, d = 0.18, v = 0.3, type = 'sine', f2 = null) {
  const s = ctx.currentTime + t, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, s); if (f2) o.frequency.exponentialRampToValueAtTime(f2, s + d);
  g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(v, s + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, s + d);
  o.connect(g).connect(master); o.start(s); o.stop(s + d + 0.02);
}
function noise(t = 0, d = 0.08, v = 0.25, f = 2000) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * d)), b = ctx.createBuffer(1, len, ctx.sampleRate), x = b.getChannelData(0);
  for (let i = 0; i < len; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = b; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = 1.5; g.gain.value = v;
  src.connect(fl).connect(g).connect(master); src.start(ctx.currentTime + t);
}
const SOUNDS = {
  pop: () => tone(660, 0, 0.08, 0.2, 'triangle', 880),
  tick: () => noise(0, 0.03, 0.3, 3500),
  draw: () => { tone(523, 0, 0.16); tone(659, 0.09, 0.16); tone(784, 0.18, 0.3); },
  turn: () => { tone(880, 0, 0.12, 0.3, 'triangle'); tone(1175, 0.1, 0.22, 0.3, 'triangle'); },
  vote: () => { tone(392, 0, 0.35, 0.25, 'triangle'); tone(392 * 1.5, 0.02, 0.35, 0.12, 'sine'); },
  pick: () => noise(0, 0.05, 0.25, 1200),
  out: () => { tone(330, 0, 0.3, 0.3, 'sawtooth', 220); noise(0.02, 0.2, 0.15, 400); },
  night: () => { tone(196, 0, 0.6, 0.25, 'sine', 147); tone(233, 0.05, 0.6, 0.12); },
  guess: () => { tone(740, 0, 0.1); tone(587, 0.1, 0.1); tone(740, 0.2, 0.18); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, 0.25, 'triangle')),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone(f, i * 0.14, 0.32, 0.22, 'triangle')),
  award: () => { tone(988, 0, 0.12, 0.2, 'triangle'); tone(1319, 0.08, 0.3, 0.2, 'triangle'); },
  chat: () => tone(1046, 0, 0.06, 0.12, 'sine'),
};
export function play(name) { if (!vol) return; unlock(); if (!ctx || ctx.state !== 'running') return; try { SOUNDS[name]?.(); } catch {} }
