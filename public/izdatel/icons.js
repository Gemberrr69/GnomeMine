// Свои простые значки клеток «Издателя» (SVG 100x100). Мотивы игр, а не их логотипы.
import { BOARD, GROUPS } from './board.js';

const W = '#f4f1ea', D = '#1b1d22';
const svg = (body, bg) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${bg ? `<rect width="100" height="100" rx="14" fill="${bg}"/>` : ''}${body}</svg>`;
const eye = (x, y, r = 5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${D}"/>`;

// рисунок по номеру клетки; c - цвет жанра
const ART = {
  // Инди
  1: (c) => `<circle cx="50" cy="52" r="30" fill="${W}"/>${eye(39, 48)}${eye(61, 48)}<path d="M37 56 q-4 14 0 18 q4-4 0-18z M63 56 q-4 14 0 18 q4-4 0-18z" fill="#6fb6e8"/><path d="M42 68 q8 -6 16 0" stroke="${D}" stroke-width="3" fill="none"/>`,
  3: (c) => `<path d="M50 84 q-14 -18 -6 -42 q6 -10 12 0 q8 24 -6 42z" fill="#f0e2b0"/><path d="M50 38 q-14 -20 -20 -14 q6 14 20 14z M50 38 q14 -22 22 -14 q-8 14 -22 14z M50 38 v-16" fill="#5fae4e" stroke="#5fae4e" stroke-width="3"/>`,
  // Рогалики
  6: (c) => `<path d="M50 14 q22 26 14 46 q-4 10 -14 12 q-10 -2 -14 -12 q-8 -20 14 -46z" fill="#e8563a"/><path d="M50 36 q10 14 6 24 q-6 6 -12 0 q-4 -10 6 -24z" fill="#ffc861"/><rect x="34" y="74" width="32" height="10" rx="3" fill="${W}"/>`,
  8: (c) => `<path d="M38 86 V44 l12 -26 l12 26 V86z" fill="${W}"/><rect x="45" y="52" width="10" height="14" rx="5" fill="${D}"/><path d="M26 86 h48" stroke="${W}" stroke-width="5"/><path d="M74 30 l-14 14" stroke="#e8c547" stroke-width="5" stroke-linecap="round"/>`,
  9: (c) => `<path d="M30 76 L70 28" stroke="${W}" stroke-width="7" stroke-linecap="round"/><path d="M62 30 h12 v12" stroke="${W}" stroke-width="5" fill="none"/><circle cx="34" cy="38" r="12" fill="#5fd0a0"/><path d="M34 26 q6 -10 2 -16" stroke="#5fd0a0" stroke-width="4" fill="none"/><rect x="28" y="70" width="14" height="10" rx="2" fill="#e0795a"/>`,
  // Уютные
  11: (c) => `<path d="M18 74 q0 -42 32 -42 q32 0 32 42z" fill="#ff8fc6"/><circle cx="40" cy="56" r="6" fill="${D}"/><circle cx="60" cy="56" r="6" fill="${D}"/><circle cx="42" cy="54" r="2" fill="${W}"/><circle cx="62" cy="54" r="2" fill="${W}"/><path d="M42 66 q8 6 16 0" stroke="${D}" stroke-width="3" fill="none"/>`,
  13: (c) => `<rect x="22" y="62" width="56" height="20" fill="#8a5a3a"/><rect x="22" y="56" width="56" height="8" fill="#5fae4e"/><path d="M30 26 q20 -10 40 0" stroke="#bfc6cf" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M50 22 L50 58" stroke="#b07a4a" stroke-width="6"/>`,
  14: (c) => `<ellipse cx="50" cy="58" rx="24" ry="22" fill="${W}"/><ellipse cx="50" cy="62" rx="13" ry="14" fill="#2a2228"/>${eye(44, 58, 3)}${eye(56, 58, 3)}<path d="M28 46 q-10 -2 -10 8 q8 2 12 -2z M72 46 q10 -2 10 8 q-8 2 -12 -2z" fill="${W}"/><path d="M36 30 l6 8 l8 -12 l8 12 l6 -8 v10 h-28z" fill="#e0405a"/>`,
  // Хорроры
  16: (c) => `<path d="M26 84 V44 q0 -26 24 -26 q24 0 24 26 V84 l-8 -8 l-8 8 l-8 -8 l-8 8 l-8 -8z" fill="${W}"/>${eye(40, 46, 6)}${eye(60, 46, 6)}<ellipse cx="50" cy="62" rx="5" ry="7" fill="${D}"/>`,
  18: (c) => `<path d="M22 60 q0 -38 28 -38 q28 0 28 38 v14 h-56z" fill="#e3a23a"/><path d="M30 52 q20 -14 40 0 v14 h-40z" fill="#2a3440"/><path d="M36 58 q8 -6 14 -4" stroke="#7fd0ff" stroke-width="3" fill="none"/><rect x="22" y="74" width="56" height="8" fill="#9a6a24"/>`,
  19: (c) => `<path d="M50 16 V40" stroke="#c9c5bc" stroke-width="6"/><path d="M50 40 q-22 4 -18 26 q4 18 22 14 q12 -4 10 -16" stroke="#c9c5bc" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M64 64 l8 -10 l2 14z" fill="#c9c5bc"/><path d="M20 84 q30 -12 60 0" stroke="#a8322a" stroke-width="5" fill="none"/>`,
  // Выживание
  21: (c) => `<path d="M22 78 l14 -26 l18 -6 l20 10 l6 22z" fill="#8f8a80"/><path d="M58 22 l-14 34" stroke="#8a5a3a" stroke-width="7" stroke-linecap="round"/><path d="M54 18 q16 -2 18 12 l-14 4z" fill="#c4632e"/>`,
  23: (c) => `<path d="M16 62 h68 q-6 20 -34 20 q-28 0 -34 -20z" fill="#9a6a3a"/><path d="M50 18 V62" stroke="#6a4a2a" stroke-width="5"/><path d="M50 22 q22 12 0 34z" fill="${W}"/><path d="M16 62 q-4 -12 6 -14" stroke="#9a6a3a" stroke-width="5" fill="none"/>`,
  24: (c) => `<path d="M28 80 l44 -10 M28 70 l44 10" stroke="#7a5030" stroke-width="7" stroke-linecap="round"/><path d="M50 70 q-18 -12 -6 -34 q2 12 8 10 q-4 -16 8 -26 q2 18 10 24 q6 16 -20 26z" fill="#ff8a3a"/><path d="M50 68 q-8 -6 -2 -16 q4 8 8 6 q4 6 -6 10z" fill="#ffd36a"/>`,
  // Соулсы
  26: (c) => `<path d="M50 86 V48" stroke="#d9b03a" stroke-width="6"/><path d="M50 50 q-24 -4 -26 -24 M50 50 q24 -4 26 -24 M50 40 q-10 -8 -10 -22 M50 40 q10 -8 10 -22" stroke="#e8c547" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M30 86 q20 -8 40 0" stroke="#d9b03a" stroke-width="4" fill="none"/>`,
  27: (c) => `<path d="M50 14 L50 66" stroke="#c9c5bc" stroke-width="6"/><path d="M42 26 h16" stroke="#c9c5bc" stroke-width="5"/><path d="M50 84 q-20 -6 -14 -22 q4 6 8 4 q-4 -12 6 -20 q2 12 10 16 q6 12 -10 22z" fill="#ff8a3a"/><path d="M26 86 h48" stroke="#6a6a6a" stroke-width="6" stroke-linecap="round"/>`,
  29: (c) => `<path d="M24 80 L76 24" stroke="#d8dde4" stroke-width="6" stroke-linecap="round"/><path d="M24 80 L36 68" stroke="#2a2a2a" stroke-width="9" stroke-linecap="round"/><rect x="33" y="62" width="12" height="4" transform="rotate(-48 39 64)" fill="#c44"/><circle cx="70" cy="70" r="10" fill="none" stroke="#c44" stroke-width="4"/>`,
  // Шутеры
  31: (c) => `<path d="M22 44 q28 -32 56 0z" fill="#e0795a"/><path d="M22 44 L46 72 M78 44 L54 72 M50 44 V72" stroke="${W}" stroke-width="2.5"/><rect x="42" y="70" width="16" height="14" rx="3" fill="${W}"/>`,
  32: (c) => `<circle cx="42" cy="54" r="24" fill="#3a3a3a" stroke="#bfc6cf" stroke-width="5"/><path d="M62 40 L84 18" stroke="#7a5030" stroke-width="8" stroke-linecap="round"/><circle cx="36" cy="48" r="6" fill="#5a5a5a"/>`,
  // Valve
  36: (c) => `<circle cx="50" cy="50" r="26" fill="none" stroke="${W}" stroke-width="5"/><path d="M50 14 V34 M50 66 V86 M14 50 H34 M66 50 H86" stroke="${W}" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="50" r="4" fill="#e0405a"/>`,
  38: (c) => `<path d="M50 14 L72 46 L50 86 L28 46z" fill="#c9302c"/><path d="M50 14 L60 46 L50 86 L40 46z" fill="#ff6a5a"/><path d="M28 46 H72" stroke="#7a1a18" stroke-width="2"/>`,
  39: (c) => `<rect x="26" y="44" width="48" height="40" rx="6" fill="#c9a24a"/><path d="M34 44 V32 q0 -16 16 -16 q16 0 16 16 V44" stroke="${W}" stroke-width="7" fill="none"/><circle cx="50" cy="60" r="6" fill="${D}"/><path d="M47 62 h6 l2 12 h-10z" fill="${D}"/>`,
  // магазины
  5: () => `<path d="M18 74 h44 v-26 h-44z" fill="#5a6a80"/><rect x="62" y="56" width="20" height="18" fill="#5a6a80"/><circle cx="30" cy="80" r="7" fill="${D}"/><circle cx="52" cy="80" r="7" fill="${D}"/><circle cx="74" cy="80" r="7" fill="${D}"/><rect x="24" y="30" width="8" height="18" fill="#5a6a80"/><circle cx="30" cy="22" r="7" fill="${W}"/><circle cx="42" cy="14" r="5" fill="${W}"/>`,
  15: () => `<rect x="20" y="44" width="60" height="38" rx="4" fill="#9a6a3a"/><path d="M20 44 q0 -22 30 -22 q30 0 30 22z" fill="#b07a4a"/><rect x="44" y="40" width="12" height="16" rx="2" fill="#e8c547"/><path d="M20 58 h60" stroke="#6a4a2a" stroke-width="3"/>`,
  25: () => `<rect x="20" y="18" width="60" height="64" rx="4" fill="#4a3a6a"/><rect x="32" y="18" width="36" height="22" fill="#c9c5bc"/><rect x="56" y="22" width="8" height="14" fill="#4a3a6a"/><rect x="28" y="52" width="44" height="26" rx="2" fill="${W}"/>`,
  35: () => `<rect x="16" y="38" width="68" height="34" rx="16" fill="#e0405a"/><circle cx="34" cy="55" r="6" fill="${W}"/><path d="M60 55 h14 M67 48 v14" stroke="${W}" stroke-width="5"/><path d="M42 30 l8 -8 l8 8" stroke="#e0405a" stroke-width="5" fill="none"/>`,
  // сервисы
  12: () => `<path d="M16 30 q0 -10 10 -10 h36 q10 0 10 10 v20 q0 10 -10 10 h-24 l-12 10 v-10 q-10 0 -10 -10z" fill="#7a86e8"/><path d="M84 46 v18 q0 8 -8 8 v8 l-10 -8 h-16 q-6 0 -8 -6" fill="#a0a8f0"/><circle cx="32" cy="40" r="4" fill="${W}"/><circle cx="44" cy="40" r="4" fill="${W}"/><circle cx="56" cy="40" r="4" fill="${W}"/>`,
  28: () => `<rect x="16" y="22" width="68" height="46" rx="6" fill="#9a6ae0"/><path d="M44 34 L60 45 L44 56z" fill="${W}"/><path d="M38 68 l-8 12 M62 68 l8 12" stroke="#9a6ae0" stroke-width="5"/><circle cx="76" cy="30" r="4" fill="#ff5a5a"/>`,
};

// особые клетки
const SPECIAL = {
  start: () => `<path d="M50 12 q16 14 16 40 v18 h-32 v-18 q0 -26 16 -40z" fill="${W}"/><circle cx="50" cy="42" r="7" fill="#4a8fc4"/><path d="M34 60 l-10 14 h10z M66 60 l10 14 h-10z" fill="#e0795a"/><path d="M42 72 q8 18 16 0z" fill="#ffc861"/>`,
  chest: () => `<rect x="20" y="42" width="60" height="40" rx="4" fill="#5aa96b"/><rect x="16" y="32" width="68" height="14" rx="3" fill="#7bc88a"/><path d="M50 32 v50" stroke="#e8c547" stroke-width="7"/><path d="M50 32 q-18 -20 -20 -6 q2 8 20 6z M50 32 q18 -20 20 -6 q-2 8 -20 6z" fill="#e8c547"/>`,
  chance: () => `<rect x="18" y="38" width="64" height="24" rx="12" transform="rotate(-35 50 50)" fill="#e8c9a0"/><rect x="38" y="40" width="24" height="20" transform="rotate(-35 50 50)" fill="#d9b080"/><circle cx="46" cy="48" r="2" fill="#a07a50"/><circle cx="54" cy="52" r="2" fill="#a07a50"/><circle cx="50" cy="44" r="2" fill="#a07a50"/><circle cx="50" cy="56" r="2" fill="#a07a50"/>`,
  tax4: () => `<rect x="20" y="24" width="60" height="56" rx="6" fill="${W}"/><rect x="20" y="24" width="60" height="14" rx="6" fill="#d0503d"/><text x="50" y="70" font-size="30" font-weight="700" text-anchor="middle" fill="${D}" font-family="PT Sans, sans-serif">$</text>`,
  tax37: () => `<rect x="20" y="40" width="60" height="42" rx="3" fill="#8a5a3a"/><rect x="16" y="30" width="68" height="14" rx="3" fill="#a87048"/><text x="50" y="74" font-size="28" font-weight="700" text-anchor="middle" fill="#ffd36a" font-family="PT Sans, sans-serif">?</text>`,
  jail: () => `<rect x="18" y="20" width="64" height="62" rx="4" fill="#2a2e36"/><path d="M32 20 V82 M50 20 V82 M68 20 V82" stroke="#bfc6cf" stroke-width="6"/><circle cx="74" cy="28" r="14" fill="#d0503d"/><path d="M66 28 h16" stroke="${W}" stroke-width="5"/>`,
  free: () => `<path d="M22 22 h30 l28 28 l-30 30 l-28 -28z" fill="#e8c547"/><circle cx="36" cy="36" r="6" fill="${D}"/><text x="56" y="66" font-size="24" font-weight="700" text-anchor="middle" fill="${D}" font-family="PT Sans, sans-serif" transform="rotate(45 56 58)">%</text>`,
  gotojail: () => `<rect x="20" y="22" width="42" height="26" rx="4" fill="#bfc6cf" transform="rotate(-30 41 35)"/><path d="M50 44 L74 84" stroke="#8a5a3a" stroke-width="8" stroke-linecap="round"/><path d="M18 82 h36" stroke="#d0503d" stroke-width="5" stroke-linecap="round"/>`,
};

export function gameIcon(i, withBg = false) {
  const cell = BOARD[i];
  const c = cell.group ? GROUPS[cell.group].color : '#3a3f48';
  if (ART[i]) return svg(ART[i](c), withBg ? c : '');
  const k = cell.kind === 'tax' ? 'tax' + i : cell.kind;
  return svg((SPECIAL[k] || SPECIAL.free)(), withBg ? '#3a3f48' : '');
}
