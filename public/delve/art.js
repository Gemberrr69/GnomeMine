// «Подземелья»: рисунки карт (плоский SVG, без градиентов).
const C = { stone: '#4d5660', dark: '#2a3036', sand: '#e9dfc9', gold: '#f2c14e', goldD: '#b8862a', red: '#b8432f', amber: '#e8892b', moss: '#7d9a52' };

const coins = (n) => {
  // горка монет: чем больше, тем выше
  const k = Math.min(6, 1 + Math.floor(n / 3)); let s = '';
  for (let i = 0; i < k; i++) { const x = 32 + ((i % 3) - 1) * 9, y = 52 - Math.floor(i / 3) * 6 - (i % 2) * 2; s += `<ellipse cx="${x}" cy="${y}" rx="8" ry="3.2" fill="${C.goldD}"/><ellipse cx="${x}" cy="${y - 2}" rx="8" ry="3.2" fill="${C.gold}"/>`; }
  return s;
};
const HAZ = {
  spikes: `<path d="M10 58l7-20 7 20 7-26 7 26 7-20 7 20z" fill="${C.sand}"/><rect x="8" y="58" width="48" height="4" fill="${C.dark}"/>`,
  rocks: `<path d="M14 58l4-12 9-4 6 5-2 11z" fill="${C.sand}"/><path d="M31 58l3-15 10-6 8 8 1 13z" fill="#c9bea6"/><path d="M24 30l5-6 6 2-1 6-7 1z" fill="${C.sand}"/><path d="M40 24l4-3 4 3-2 4z" fill="#c9bea6"/>`,
  snakes: `<path d="M14 54c0-8 16-6 16-14s-14-6-14-14 12-8 18-6" fill="none" stroke="${C.moss}" stroke-width="6" stroke-linecap="round"/><circle cx="35" cy="20" r="4.5" fill="${C.moss}"/><path d="M39 20l6-1-6 3" fill="${C.red}"/><path d="M36 54c0-6 12-5 12-11" fill="none" stroke="${C.moss}" stroke-width="5" stroke-linecap="round"/>`,
  ghost: `<path d="M18 58V34c0-10 7-16 14-16s14 6 14 16v24l-5-4-4 4-5-4-5 4-4-4z" fill="${C.sand}"/><circle cx="27" cy="35" r="2.6" fill="${C.dark}"/><circle cx="37" cy="35" r="2.6" fill="${C.dark}"/><ellipse cx="32" cy="44" rx="3" ry="4" fill="${C.dark}"/>`,
  fire: `<path d="M32 16c4 9 14 14 14 27 0 9-6 16-14 16s-14-7-14-16c0-7 4-11 7-14 0 6 3 8 5 8-2-7 0-15 2-21z" fill="${C.amber}"/><path d="M32 36c3 5 7 7 7 13 0 4-3 7-7 7s-7-3-7-7c0-4 4-7 7-13z" fill="${C.gold}"/>`,
};
const ART = [
  // кубок, маска, корона, идол, амулет
  `<path d="M20 20h24c0 14-5 20-12 20s-12-6-12-20z" fill="${C.gold}"/><rect x="29" y="40" width="6" height="10" fill="${C.goldD}"/><rect x="22" y="50" width="20" height="5" fill="${C.gold}"/>`,
  `<path d="M16 22c10-6 22-6 32 0 0 18-6 32-16 32S16 40 16 22z" fill="${C.sand}"/><path d="M22 32l8 2-1 4-7-2zM42 32l-8 2 1 4 7-2z" fill="${C.dark}"/><path d="M27 46h10l-5 3z" fill="${C.red}"/>`,
  `<path d="M14 48l-2-24 11 10 9-14 9 14 11-10-2 24z" fill="${C.gold}"/><rect x="14" y="48" width="36" height="6" fill="${C.goldD}"/><circle cx="32" cy="40" r="3.5" fill="${C.red}"/>`,
  `<rect x="24" y="14" width="16" height="16" rx="3" fill="${C.moss}"/><rect x="21" y="30" width="22" height="20" rx="2" fill="${C.moss}"/><rect x="18" y="50" width="28" height="5" fill="${C.goldD}"/><rect x="27" y="19" width="3" height="4" fill="${C.dark}"/><rect x="34" y="19" width="3" height="4" fill="${C.dark}"/>`,
  `<path d="M24 14q8 10 16 0" fill="none" stroke="${C.goldD}" stroke-width="2.5"/><circle cx="32" cy="38" r="15" fill="${C.gold}"/><circle cx="32" cy="38" r="8" fill="${C.red}"/><circle cx="32" cy="38" r="3" fill="${C.gold}"/>`,
];

// карта на пути: c - {k, v, left, t, a, taken}
export function cardSVG(c) {
  let body = '', label = '';
  if (c.k === 'gem') { body = coins(c.v); label = `<text x="32" y="28" font-size="25" font-weight="700" font-family="Podkova, Georgia, serif" text-anchor="middle" fill="${C.gold}">${c.v}</text>`; }
  else if (c.k === 'haz') body = HAZ[c.t] || '';
  else if (c.k === 'art') body = ART[c.a] || '';
  return `<svg viewBox="0 0 64 70" aria-hidden="true">${body}${label}</svg>`;
}
export const hazSVG = (t) => `<svg viewBox="8 12 48 50" aria-hidden="true">${HAZ[t] || ''}</svg>`;
export const artSVG = (a) => `<svg viewBox="10 10 44 48" aria-hidden="true">${ART[a] || ''}</svg>`;
// значки: факел (внутри), сундук (вышел)
export const TORCH = `<svg viewBox="0 0 16 20" aria-hidden="true"><rect x="6.5" y="9" width="3" height="10" fill="#8a6a45"/><path d="M8 1c2 3 4 4 4 7a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 2 2 2-1-2 0-4 0-5z" fill="${C.amber}"/></svg>`;
export const CHEST = `<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M2 7a8 5 0 0 1 16 0z" fill="#8a6a45"/><rect x="2" y="7" width="16" height="8" fill="#a67c4e"/><rect x="2" y="7" width="16" height="2" fill="#6b4f32"/><rect x="9" y="8" width="2" height="4" fill="${C.gold}"/></svg>`;
// кнопки: ступени вниз (дальше), лестница наверх (назад)
export const STEPS_DOWN = `<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M2 6h7v6h6v6h6v6h5v3H2z" fill="currentColor" opacity=".35"/><path d="M14 2v11m-4-4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const LADDER = `<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M8 27V3m12 24V3M8 8h12M8 14h12M8 20h12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
export const COIN = `<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.5" fill="${C.goldD}"/><circle cx="6" cy="5.4" r="4.6" fill="${C.gold}"/></svg>`;
