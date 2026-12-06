// Звуки игры: синтез через WebAudio, без файлов.
let ctx = null;
let master = null;
let enabled = (() => { try { return localStorage.getItem('gm_sound') !== '0'; } catch { return true; } })();

export function soundOn() { return enabled; }
export function setSound(v) {
  enabled = !!v;
  try { localStorage.setItem('gm_sound', enabled ? '1' : '0'); } catch {}
  if (enabled) unlock();
}

export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {}
}
// аудио можно запустить только после касания
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));

function tone({ f = 440, f2 = null, t = 0, d = 0.15, type = 'sine', v = 0.3, a = 0.005 }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const s = ctx.currentTime + t;
  o.type = type;
  o.frequency.setValueAtTime(f, s);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, s + d);
  g.gain.setValueAtTime(0.0001, s);
  g.gain.exponentialRampToValueAtTime(v, s + a);
  g.gain.exponentialRampToValueAtTime(0.0001, s + d);
  o.connect(g).connect(master);
  o.start(s);
  o.stop(s + d + 0.05);
}

function noise({ t = 0, d = 0.3, v = 0.3, f = 800, q = 0.8, type = 'lowpass', f2 = null }) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * d));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const fl = ctx.createBiquadFilter();
  fl.type = type; fl.Q.value = q;
  const s = ctx.currentTime + t;
  fl.frequency.setValueAtTime(f, s);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, s + d);
  const g = ctx.createGain();
  g.gain.setValueAtTime(v, s);
  g.gain.exponentialRampToValueAtTime(0.0001, s + d);
  src.connect(fl).connect(g).connect(master);
  src.start(s);
}

const SFX = {
  turn() { tone({ f: 660, d: 0.16, type: 'triangle', v: 0.25 }); tone({ f: 880, t: 0.12, d: 0.22, type: 'triangle', v: 0.25 }); tone({ f: 1320, t: 0.12, d: 0.3, v: 0.08 }); },
  place() { noise({ d: 0.09, v: 0.35, f: 1800, type: 'bandpass', q: 1.2 }); tone({ f: 180, f2: 90, d: 0.12, type: 'sine', v: 0.25 }); },
  dead() { noise({ d: 0.12, v: 0.35, f: 900, type: 'bandpass' }); tone({ f: 140, f2: 70, d: 0.2, type: 'square', v: 0.08 }); },
  break() { noise({ d: 0.18, v: 0.4, f: 3000, type: 'highpass', q: 0.5 }); tone({ f: 420, f2: 120, d: 0.22, type: 'sawtooth', v: 0.12 }); },
  fix() { tone({ f: 1200, d: 0.05, type: 'square', v: 0.07 }); tone({ f: 1500, t: 0.09, d: 0.05, type: 'square', v: 0.07 }); tone({ f: 990, t: 0.18, d: 0.25, type: 'triangle', v: 0.2 }); },
  rock() { noise({ d: 0.7, v: 0.6, f: 600, f2: 80, type: 'lowpass' }); tone({ f: 90, f2: 40, d: 0.6, type: 'sine', v: 0.35 }); },
  map() { noise({ d: 0.25, v: 0.15, f: 2500, f2: 5000, type: 'bandpass', q: 2 }); },
  coal() { tone({ f: 220, f2: 180, d: 0.3, type: 'triangle', v: 0.2 }); tone({ f: 165, t: 0.18, d: 0.4, type: 'triangle', v: 0.18 }); },
  gold() { [784, 988, 1175, 1568].forEach((f, i) => tone({ f, t: i * 0.08, d: 0.5, type: 'triangle', v: 0.18 })); tone({ f: 2093, t: 0.35, d: 0.6, v: 0.06 }); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone({ f, t: i * 0.12, d: 0.35, type: 'triangle', v: 0.22 })); tone({ f: 1047, t: 0.5, d: 0.8, type: 'triangle', v: 0.2 }); },
  lose() { [392, 349, 311, 262].forEach((f, i) => tone({ f, t: i * 0.16, d: 0.35, type: 'triangle', v: 0.2 })); },
  react() { tone({ f: 900, f2: 1400, d: 0.1, type: 'sine', v: 0.15 }); },
  tick() { tone({ f: 1500, d: 0.03, type: 'square', v: 0.05 }); },
  pass() { noise({ d: 0.15, v: 0.12, f: 1500, f2: 400, type: 'bandpass' }); },
  dark() { tone({ f: 220, f2: 70, d: 0.9, type: 'sawtooth', v: 0.1 }); setTimeout(() => tone({ f: 150, f2: 60, d: 0.7, type: 'sine', v: 0.12 }), 180); },
  portal() { tone({ f: 300, f2: 1200, d: 0.35, type: 'sine', v: 0.14 }); setTimeout(() => tone({ f: 1200, f2: 400, d: 0.3, type: 'triangle', v: 0.1 }), 200); },
  trap() { noise({ d: 0.08, v: 0.25, f: 1800, f2: 400, type: 'bandpass' }); tone({ f: 220, f2: 90, d: 0.25, type: 'square', v: 0.12 }); setTimeout(() => tone({ f: 900, f2: 1400, d: 0.06, type: 'triangle', v: 0.08 }), 40); },
  steal() { noise({ d: 0.12, v: 0.12, f: 3000, f2: 800, type: 'bandpass' }); setTimeout(() => tone({ f: 600, f2: 300, d: 0.15, type: 'square', v: 0.06 }), 120); },
  rust() { noise({ d: 0.35, v: 0.18, f: 700, f2: 200, type: 'bandpass', q: 3 }); tone({ f: 180, f2: 120, d: 0.3, type: 'sawtooth', v: 0.07 }); },
  draft() { noise({ d: 0.9, v: 0.16, f: 400, f2: 1600, type: 'bandpass', q: 0.8 }); },
  stall() { tone({ f: 440, d: 0.12, type: 'triangle', v: 0.14 }); setTimeout(() => tone({ f: 330, d: 0.25, type: 'triangle', v: 0.14 }), 150); },
  copy() { tone({ f: 700, d: 0.06, type: 'triangle', v: 0.12 }); setTimeout(() => tone({ f: 700, d: 0.06, type: 'triangle', v: 0.12 }), 90); },
};

export function sfx(name) {
  if (!enabled) return;
  unlock();
  if (!ctx || ctx.state !== 'running' || !SFX[name]) return;
  try { SFX[name](); } catch {}
}
