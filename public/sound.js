// Звуки игры. Если в /sfx/ лежит запись (имя.ogg), играет она; иначе - шумовой синтез
// без мелодий: стук дерева, камень, металл, монеты.
let ctx = null;
let master = null;
let enabled = (() => { try { return localStorage.getItem('gm_sound') !== '0'; } catch { return true; } })();
const buffers = {};   // name -> AudioBuffer | null (нет файла)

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
      master.gain.value = 0.6;
      master.connect(ctx.destination);
      loadSamples();
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {}
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));

// ---------- записи ----------
const NAMES = ['turn', 'place', 'dead', 'break', 'fix', 'rock', 'map', 'coal', 'gold', 'win', 'lose', 'react', 'tick', 'pass', 'dark', 'portal', 'trap', 'steal', 'rust', 'draft', 'stall', 'copy'];
// /sfx/list.json - список имён, для которых есть файлы, например ["place", "gold"]
function loadSamples() {
  fetch('/sfx/list.json').then((r) => (r.ok ? r.json() : [])).then((list) => {
    for (const n of list) {
      if (!NAMES.includes(n)) continue;
      fetch(`/sfx/${n}.ogg`).then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => ab && ctx.decodeAudioData(ab))
        .then((b) => { if (b) buffers[n] = b; })
        .catch(() => {});
    }
  }).catch(() => {});
}
function playBuffer(b) {
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = 0.94 + Math.random() * 0.12; // каждый раз чуть иначе
  src.connect(master);
  src.start();
}

// ---------- синтез ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const now = () => ctx.currentTime;

// шумовой удар через резонансный фильтр: стук, шорох, обвал
function hit({ t = 0, d = 0.08, v = 0.4, f = 1000, q = 4, type = 'bandpass', f2 = null }) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * d));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const fl = ctx.createBiquadFilter();
  fl.type = type; fl.Q.value = q;
  const s = now() + t;
  fl.frequency.setValueAtTime(f, s);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, s + d);
  const g = ctx.createGain();
  g.gain.value = v;
  src.connect(fl).connect(g).connect(master);
  src.start(s);
}

// негармоничные обертоны: металл, монета, камень
function ring({ t = 0, fs = [1000], d = 0.3, v = 0.12 }) {
  const s = now() + t;
  fs.forEach((f, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f * rnd(0.985, 1.015);
    const dd = d / (1 + i * 0.6);
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(v / (1 + i * 0.5), s + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, s + dd);
    o.connect(g).connect(master);
    o.start(s); o.stop(s + dd + 0.02);
  });
}

// глухой низкий удар
function thump({ t = 0, f = 110, d = 0.12, v = 0.35 }) {
  const s = now() + t;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(f, s);
  o.frequency.exponentialRampToValueAtTime(f * 0.5, s + d);
  g.gain.setValueAtTime(v, s);
  g.gain.exponentialRampToValueAtTime(0.0001, s + d);
  o.connect(g).connect(master);
  o.start(s); o.stop(s + d + 0.02);
}

const knock = (t = 0, f = 700) => { hit({ t, d: 0.05, v: 0.5, f, q: 6 }); thump({ t, f: f / 5, d: 0.06, v: 0.2 }); };
const coin = (t = 0) => { const b = rnd(2400, 3100); ring({ t, fs: [b, b * 1.47, b * 2.09, b * 2.76], d: rnd(0.25, 0.45), v: 0.07 }); hit({ t, d: 0.015, v: 0.25, f: 6000, q: 1, type: 'highpass' }); };
const pebble = (t = 0) => hit({ t, d: rnd(0.02, 0.05), v: rnd(0.15, 0.35), f: rnd(1500, 3500), q: 3 });
const clank = (t = 0) => { const b = rnd(480, 560); ring({ t, fs: [b, b * 2.63, b * 4.1, b * 5.9], d: 0.35, v: 0.1 }); hit({ t, d: 0.03, v: 0.4, f: 3000, q: 1, type: 'highpass' }); };
const rumble = (t = 0, d = 0.8, v = 0.6) => hit({ t, d, v, f: 500, f2: 60, q: 0.7, type: 'lowpass' });
const swish = (t = 0, d = 0.18, v = 0.18, up = false) => hit({ t, d, v, f: up ? 600 : 3500, f2: up ? 3500 : 600, q: 1.2 });

const SFX = {
  turn() { knock(0, 650); knock(0.13, 650); },                      // стук по столу: твой ход
  place() { hit({ d: 0.04, v: 0.55, f: 1300, q: 2 }); thump({ f: 140, d: 0.08, v: 0.3 }); }, // карта шлёпнулась
  dead() { thump({ f: 90, d: 0.15, v: 0.4 }); pebble(0.03); pebble(0.09); },
  break() { clank(); pebble(0.05); },                                // сломали инструмент
  fix() { ring({ fs: [1900, 4100], d: 0.12, v: 0.07 }); ring({ t: 0.14, fs: [1900, 4100], d: 0.16, v: 0.07 }); },
  rock() { rumble(0, 0.9, 0.7); for (let i = 0; i < 7; i++) pebble(rnd(0.05, 0.7)); },
  map() { for (let i = 0; i < 4; i++) hit({ t: i * 0.05 + rnd(0, 0.02), d: 0.05, v: 0.12, f: rnd(3000, 6000), q: 0.8, type: 'highpass' }); },
  coal() { for (let i = 0; i < 3; i++) hit({ t: i * 0.07, d: 0.04, v: 0.3, f: rnd(700, 1100), q: 5 }); },
  gold() { for (let i = 0; i < 5; i++) coin(rnd(0, 0.35)); },
  win() { for (let i = 0; i < 12; i++) coin(rnd(0, 0.9)); thump({ f: 120, d: 0.2, v: 0.3 }); },
  lose() { rumble(0, 0.6, 0.5); thump({ t: 0.05, f: 70, d: 0.3, v: 0.4 }); },
  react() { hit({ d: 0.02, v: 0.25, f: 2500, q: 3 }); },
  tick() { hit({ d: 0.012, v: 0.2, f: 4000, q: 2 }); },
  pass() { swish(); },
  dark() { hit({ d: 1.4, v: 0.25, f: 300, f2: 120, q: 2 }); },     // гул, гаснет свет
  portal() { swish(0, 0.35, 0.2, true); swish(0.3, 0.35, 0.15); },
  trap() { hit({ d: 0.02, v: 0.6, f: 2500, q: 1, type: 'highpass' }); clank(0.02); },
  steal() { swish(0, 0.12, 0.15); coin(0.12); },
  rust() { for (let i = 0; i < 9; i++) hit({ t: i * 0.035, d: 0.03, v: 0.18, f: rnd(350, 500), q: 12 }); }, // скрип
  draft() { hit({ d: 1.1, v: 0.18, f: 400, f2: 1400, q: 1.5 }); },  // сквозняк
  stall() { knock(0, 380); knock(0.18, 330); },
  copy() { hit({ d: 0.03, v: 0.3, f: 2200, q: 2 }); hit({ t: 0.08, d: 0.03, v: 0.3, f: 2200, q: 2 }); },
};

export function sfx(name) {
  if (!enabled) return;
  unlock();
  if (!ctx || ctx.state !== 'running') return;
  try {
    if (buffers[name]) playBuffer(buffers[name]);
    else if (SFX[name]) SFX[name]();
  } catch {}
}
