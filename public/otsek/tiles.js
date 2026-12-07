// Рисунки отсеков (SVG 100x100) и иконки действий
const FRAME = { green: '#4f9a5c', yellow: '#d9a62e', red: '#c4473a', blue: '#4a8fc4' };
const COLOR = { CENTER: 'blue', EXIT: 'blue', KEY: 'blue', EMPTY: 'green', VISION: 'green', TWIN: 'green', DARK: 'yellow', COLD: 'yellow', FLOOD: 'yellow', PRISON: 'yellow', ILLUSION: 'yellow', ACID: 'red', SPIKES: 'red' };

const base = (fill, stroke, inner, extra = '') => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" class="tile-svg">
  <rect x="1.5" y="1.5" width="97" height="97" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="3"/>
  <rect x="8" y="8" width="84" height="84" rx="3" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="1.5"/>
  <g fill="rgba(255,255,255,.18)"><circle cx="9" cy="9" r="1.8"/><circle cx="91" cy="9" r="1.8"/><circle cx="9" cy="91" r="1.8"/><circle cx="91" cy="91" r="1.8"/></g>
  ${inner}${extra}</svg>`;

const ICON = {
  CENTER: '<circle cx="50" cy="50" r="20" fill="none" stroke="#9fd0ff" stroke-width="4"/><circle cx="50" cy="50" r="7" fill="#9fd0ff"/><path d="M50 18v10M50 72v10M18 50h10M72 50h10" stroke="#9fd0ff" stroke-width="4" stroke-linecap="round"/>',
  EXIT: '<rect x="30" y="20" width="40" height="60" rx="3" fill="#123047" stroke="#9fd0ff" stroke-width="3"/><path d="M58 50h-4" stroke="#9fd0ff" stroke-width="4" stroke-linecap="round"/><path d="M40 40h18M52 34l6 6-6 6" stroke="#e9f4ff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  KEY: '<circle cx="38" cy="45" r="13" fill="none" stroke="#ffd56b" stroke-width="5"/><path d="M50 45h28M70 45v10M62 45v8" stroke="#ffd56b" stroke-width="5" stroke-linecap="round"/>',
  EMPTY: '<path d="M30 30h40v40H30z" fill="none" stroke="rgba(160,220,170,.35)" stroke-width="2" stroke-dasharray="4 4"/>',
  VISION: '<path d="M18 50c10-16 22-22 32-22s22 6 32 22c-10 16-22 22-32 22S28 66 18 50z" fill="none" stroke="#a6e3b1" stroke-width="4"/><circle cx="50" cy="50" r="9" fill="#a6e3b1"/>',
  TWIN: '<rect x="22" y="30" width="24" height="40" rx="3" fill="none" stroke="#a6e3b1" stroke-width="4"/><rect x="54" y="30" width="24" height="40" rx="3" fill="none" stroke="#a6e3b1" stroke-width="4"/><path d="M42 50h16" stroke="#a6e3b1" stroke-width="3" stroke-dasharray="3 3"/>',
  DARK: '<path d="M60 24a26 26 0 1 0 16 46A22 22 0 0 1 60 24z" fill="#f1d48a"/><path d="M24 76l52-52" stroke="#1b1712" stroke-width="5"/>',
  COLD: '<g stroke="#bfe6ff" stroke-width="4" stroke-linecap="round"><path d="M50 20v60M24 35l52 30M24 65l52-30"/><path d="M50 20l-6 6M50 20l6 6M50 80l-6-6M50 80l6-6"/></g>',
  FLOOD: '<g fill="none" stroke="#7cc6ff" stroke-width="4" stroke-linecap="round"><path d="M18 40c8-6 16 6 24 0s16 6 24 0 10-4 16-2"/><path d="M18 55c8-6 16 6 24 0s16 6 24 0 10-4 16-2"/><path d="M18 70c8-6 16 6 24 0s16 6 24 0 10-4 16-2"/></g>',
  PRISON: '<rect x="24" y="22" width="52" height="56" rx="3" fill="none" stroke="#f0cf74" stroke-width="4"/><g stroke="#f0cf74" stroke-width="4"><path d="M37 22v56M50 22v56M63 22v56"/></g>',
  ILLUSION: '<path d="M50 50m0-4a4 4 0 1 1-4 4 8 8 0 0 1 8-8 12 12 0 0 1 12 12 16 16 0 0 1-16 16 20 20 0 0 1-20-20 24 24 0 0 1 24-24 28 28 0 0 1 28 28" fill="none" stroke="#f0cf74" stroke-width="4" stroke-linecap="round"/>',
  ACID: '<g fill="#b6f06a" opacity=".9"><circle cx="38" cy="52" r="14"/><circle cx="56" cy="44" r="16"/><circle cx="64" cy="60" r="12"/><circle cx="46" cy="64" r="11"/></g><g fill="#2d4a10"><circle cx="44" cy="52" r="3"/><circle cx="58" cy="50" r="3"/></g><path d="M44 62q7 -5 14 0" stroke="#2d4a10" stroke-width="3" fill="none" stroke-linecap="round"/>',
  SPIKES: '<rect x="16" y="18" width="68" height="16" rx="2" fill="#e4e0d8" stroke="#5b2722" stroke-width="2"/><path d="M30 34v14M50 34v14M70 34v14" stroke="#e4e0d8" stroke-width="3" stroke-dasharray="3 3"/><path d="M14 80h72" stroke="#e4e0d8" stroke-width="5"/><path d="M42 56l8 8 8-8" stroke="#e4e0d8" stroke-width="4" fill="none" stroke-linecap="round"/>',
};
const FILL = { green: '#1d2a20', yellow: '#2b2415', red: '#2e1614', blue: '#14212d' };

export function tileSVG(t, opts = {}) {
  if (!t) {
    // закрытый отсек
    return base('#23262a', '#3a3f46', `<g fill="none" stroke="#3d434b" stroke-width="2"><path d="M8 34h84M8 66h84"/></g>
      <text x="50" y="60" text-anchor="middle" font-family="PT Sans Narrow, sans-serif" font-weight="700" font-size="30" fill="#4a5059">?</text>`);
  }
  const c = COLOR[t] || 'green';
  return base(FILL[c], FRAME[c], ICON[t] || '');
}
export const tileColor = (t) => COLOR[t];

export const ACT_ICON = {
  look: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 20c-2-1-2-4 0-6M7 14c1-3 0-6 2-8 2 1 2 4 0 6M15 22c-2-1-2-4 0-6M15 16c1-3 0-6 2-8 2 1 2 4 0 6"/></svg>',
  push: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h9M10 8l4 4-4 4"/><path d="M16 5v14M19 7v10"/></svg>',
  control: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h15l-3-3M21 15H6l3 3"/></svg>',
};
