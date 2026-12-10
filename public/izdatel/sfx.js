// Звуки «Издателя»: настоящие записи (Kenney, «Casino Audio» и «RPG Audio», CC0, см. sfx/CREDITS.txt).
// Выключатель хранится в localStorage izd_snd ('0' - без звука).
const SET = {
  dice: [['dice-throw-1', 'dice-throw-2', 'dice-throw-3'], 0.9],
  step: [['chip-lay-1', 'chip-lay-2', 'chip-lay-3'], 0.35],
  buy: [['handleCoins'], 0.8],
  pay: [['chips-handle-1', 'chips-handle-3'], 0.8],
  gain: [['handleCoins2'], 0.8],
  card: [['card-slide-1', 'card-slide-3'], 0.8],
  turn: [['dice-grab-1'], 0.8],
  jail: [['metalLatch'], 0.8],
  bid: [['chips-collide-1'], 0.6],
};
let ctx = null, master = null;
const bufs = {};
export const sfxOn = () => localStorage.getItem('izd_snd') !== '0';
export const setSfx = (on) => localStorage.setItem('izd_snd', on ? '1' : '0');

function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  // загрузить все записи один раз (~180 КБ)
  for (const [files] of Object.values(SET)) for (const f of files) {
    if (bufs[f] !== undefined) continue;
    bufs[f] = null;
    fetch(`/izdatel/sfx/${f}.ogg`).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => (bufs[f] = b)).catch(() => {});
  }
  return ctx;
}
// браузер разрешает звук только после нажатия
['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => ac(), { passive: true }));

// сыграть звук сейчас или через delay мс
export function sfx(name, delay = 0) {
  if (!sfxOn() || !SET[name]) return;
  const c = ac(); if (!c || c.state !== 'running') return;
  const [files, vol] = SET[name];
  const b = bufs[files[Math.floor(Math.random() * files.length)]]; if (!b) return;
  const s = c.createBufferSource(); s.buffer = b;
  s.playbackRate.value = 0.96 + Math.random() * 0.08; // чтобы шаги и монеты не звучали одинаково
  const g = c.createGain(); g.gain.value = vol;
  s.connect(g); g.connect(master);
  s.start(c.currentTime + Math.max(0, delay) / 1000);
}
