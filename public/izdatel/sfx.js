// Звуки «Издателя»: шумовой синтез (стук кубиков, шаги фишки, монеты), без готовых записей.
// Выключатель хранится в localStorage izd_snd ('0' - без звука).
let ctx = null, master = null, noiseBuf = null;
export const sfxOn = () => localStorage.getItem('izd_snd') !== '0';
export const setSfx = (on) => localStorage.setItem('izd_snd', on ? '1' : '0');

function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
// браузер разрешает звук только после нажатия
['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => ac(), { passive: true }));

// короткий щелчок шума через полосовой фильтр: стук пластика, дерева, бумаги
function knock(t, freq, q, dur, vol) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.02);
}
// металлический звон монеты: несколько негармоничных обертонов с быстрым затуханием
function ring(t, base, dur, vol) {
  for (const [k, a] of [[1, 1], [2.76, 0.5], [5.4, 0.28], [8.9, 0.14]]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * k * (1 + (Math.random() - 0.5) * 0.01);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol * a, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur / k ** 0.3);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
  }
  knock(t, base * 3, 2, 0.02, vol * 0.6);
}

const SOUNDS = {
  // кубики катятся и стукаются о стол, в конце два удара
  dice(t) {
    let x = t;
    for (let i = 0; i < 9; i++) { knock(x, 1800 + Math.random() * 1600, 6, 0.035, 0.25 + Math.random() * 0.25); x += 0.04 + Math.random() * 0.07 * (1 + i / 4); }
    knock(x + 0.05, 1500, 5, 0.06, 0.55); knock(x + 0.13, 1700, 5, 0.05, 0.4);
  },
  step(t) { knock(t, 900 + Math.random() * 200, 3, 0.05, 0.22); },
  buy(t) { ring(t, 1850, 0.5, 0.16); ring(t + 0.09, 2350, 0.6, 0.14); knock(t + 0.18, 400, 1.5, 0.08, 0.25); },
  pay(t) { ring(t, 1500, 0.45, 0.13); ring(t + 0.11, 1200, 0.5, 0.11); },
  gain(t) { ring(t, 2100, 0.5, 0.12); ring(t + 0.07, 2600, 0.5, 0.1); ring(t + 0.14, 3100, 0.6, 0.09); },
  turn(t) { knock(t, 520, 4, 0.09, 0.5); knock(t + 0.16, 620, 4, 0.09, 0.45); },
  bid(t) { knock(t, 2600, 8, 0.03, 0.3); },
  card(t) { knock(t, 3500, 0.7, 0.12, 0.18); knock(t + 0.05, 2500, 0.7, 0.1, 0.12); },
  jail(t) { knock(t, 300, 2, 0.18, 0.6); knock(t + 0.12, 260, 2, 0.2, 0.5); },
};

// сыграть звук сейчас или через delay мс
export function sfx(name, delay = 0) {
  if (!sfxOn() || !SOUNDS[name]) return;
  const c = ac(); if (!c || c.state !== 'running') return;
  SOUNDS[name](c.currentTime + Math.max(0, delay) / 1000 + 0.01);
}
