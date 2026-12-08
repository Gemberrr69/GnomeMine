// Боты Colorist (режим тестировщика и симуляции): рисуют каракули, голосуют наугад, но не за напарников.
import { PACKS } from '../../public/color/prompts.js';
import { W, H, drawer } from './game.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const COLORS = ['#2d2638', '#d63b3b', '#2563c9', '#1f9c5b', '#e8741e', '#8b42d6'];

export function scribble(n = 1) {
  const out = [];
  for (let k = 0; k < n; k++) {
    let x = rnd(150, W - 150), y = rnd(120, H - 120), a = rnd(0, 6.28);
    const p = [];
    const len = 8 + Math.floor(Math.random() * 30);
    for (let i = 0; i < len; i++) {
      a += rnd(-0.6, 0.6);
      x = Math.max(10, Math.min(W - 10, x + Math.cos(a) * 18));
      y = Math.max(10, Math.min(H - 10, y + Math.sin(a) * 18));
      p.push(Math.round(x), Math.round(y));
    }
    out.push({ c: pick(COLORS), w: pick([6, 9, 14]), p });
  }
  return out;
}
export const botPrompt = (st) => { const e = pick(PACKS[st.settings.pack] || PACKS.everyday); return { text: e[0], twin: e[1], cat: e[2] }; };
export function botVote(st, p) {
  const others = st.players.filter((q) => q.alive !== false && !q.left && q.id !== p.id && !(p.role === 'imp' && q.role === 'imp' && st.settings.mode !== 'twins'));
  if (!others.length || Math.random() < 0.15) return 'skip';
  return pick(others).id;
}
export function botKill(st) {
  const crew = st.players.filter((q) => q.alive !== false && !q.left && q.role !== 'imp');
  return crew.length ? pick(crew).id : null;
}
export const botGuess = (st) => (Math.random() < 0.3 ? (st.prompts[st.round]?.text || '') : pick(PACKS.everyday)[0]);
export const botTurn = (st, p) => drawer(st) === p.id;
// выбывший бот иногда отмечает подозреваемого
export function botSuspect(st, p) {
  const alive = st.players.filter((q) => q.alive !== false && !q.left);
  return alive.length && Math.random() < 0.7 ? pick(alive).id : null;
}
