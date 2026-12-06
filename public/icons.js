// Набор иконок интерфейса. Все рисунки свои, 24x24, основной цвет - currentColor.
const SW = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

const P = {
  pick: `<path d="M4 20.5 13.6 10.4" ${SW} stroke-width="2.4"/>` +
    `<path d="M5.2 4.6Q15.6 4.2 20 14.2Q16.2 8.6 5.2 4.6Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  lamp: `<path d="M9.5 5.5a2.5 2.5 0 0 1 5 0" ${SW} stroke-width="1.7"/>` +
    `<path d="M7.5 8h9l-1-2.5h-7z" fill="currentColor"/>` +
    `<rect x="7.5" y="8" width="9" height="10" rx="1.5" ${SW} stroke-width="1.8"/>` +
    `<path d="M12 10.2c1.8 2 1.6 4.4 0 5.4-1.6-1-1.8-3.4 0-5.4z" fill="#f5b83a"/>` +
    `<path d="M6.5 20h11" ${SW}/>`,
  cart: `<path d="M3 7.5h18l-2.2 8H5.2z" ${SW} stroke-width="1.9"/>` +
    `<path d="M7 7.5l1.5-2.5 2 1.4 2-2.2 2.3 1.6 2.4-1.2 .8 2.9" fill="currentColor" opacity=".55"/>` +
    `<circle cx="8.2" cy="18.6" r="2" fill="currentColor"/><circle cx="15.8" cy="18.6" r="2" fill="currentColor"/>` +
    `<path d="M2 21.6h20" ${SW} stroke-width="1.4"/>`,
  map: `<path d="M3 6.2 9 4l6 2.2 6-2.2v13.6L15 20l-6-2.2-6 2.2z" ${SW} stroke-width="1.8"/>` +
    `<path d="M9 4v13.8M15 6.2V20" ${SW} stroke-width="1.2" opacity=".6"/>` +
    `<path d="M5.5 15.5c2-3 4.5-1 6-4" ${SW} stroke-width="1.3" stroke-dasharray="1.6 1.8"/>` +
    `<path d="m16.4 9.4 2.4 2.4m0-2.4-2.4 2.4" stroke="#e0473a" stroke-width="2" stroke-linecap="round"/>`,
  rock: `<path d="M3 20.5 5.5 13l5-2.5 3.5 2 4.5-1.2 2.5 4.2.5 5z" fill="currentColor" opacity=".9"/>` +
    `<path d="M8.5 4.5l3-1 2.5 2-1 3-3.3.6-1.7-2.3z" fill="currentColor" opacity=".75"/>` +
    `<path d="M16.5 5.2l1.5 1.4M15 8.6l2 .3M6 8.8 4.7 10" ${SW} stroke-width="1.3" opacity=".7"/>`,
  gold: `<path d="M3.5 17.5 6 10.5l5-2.8 5.5 1.5 3.5 5-1.6 4.8-7.4 1.2z" fill="#f2b636" stroke="#8a5a0c" stroke-width="1.3" stroke-linejoin="round"/>` +
    `<path d="M7.6 11.2 10.8 9.4l2.6.8" fill="none" stroke="#fff0a6" stroke-width="1.5" stroke-linecap="round"/>` +
    `<path d="M19 2.5v4M17 4.5h4" stroke="#ffd866" stroke-width="1.4" stroke-linecap="round"/>`,
  coal: `<path d="M3 18.5 5 12.2l4.6-2 3.6 2.4-.6 6.4L7.4 20.4z" fill="#2b2d31" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="M12.4 13.6 14.8 8l4.8-.6 1.9 5.2-2.3 5.6-5.2-.4z" fill="#3a3d43" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="m15.8 9.6 2.4-.2M6.4 13.4l2.2-1" stroke="#8b95a3" stroke-width="1.1" stroke-linecap="round"/>`,
  dig: `<path d="M4.5 12.5a7.5 7.5 0 0 1 15 0" fill="currentColor"/>` +
    `<path d="M2.8 12.6h18.4" ${SW} stroke-width="2"/>` +
    `<circle cx="12" cy="7.6" r="2" fill="#f5b83a"/>` +
    `<path d="M7.6 15c.4 4.4 2.4 6.4 4.4 6.4s4-2 4.4-6.4" ${SW} stroke-width="1.8"/>` +
    `<path d="M10 16.4h.01M14 16.4h.01" ${SW} stroke-width="2.4"/>`,
  sab: `<rect x="4" y="11" width="13" height="6.4" rx="1.4" transform="rotate(-24 10.5 14.2)" fill="currentColor"/>` +
    `<path d="M6.2 13.6l1.1 2.6M9.6 12.2l1.1 2.6M13 10.7l1.1 2.6" stroke="#000" stroke-opacity=".35" stroke-width="1"/>` +
    `<path d="M16.3 8.6c1.3-1.8 2.4-2.2 3.4-3.2" ${SW} stroke-width="1.5"/>` +
    `<path d="M20.6 2.4v2.2M22 5h-2M19.4 3.6l.8.8" stroke="#ff7a2e" stroke-width="1.5" stroke-linecap="round"/>`,
  deck: `<rect x="7" y="3.5" width="11" height="15" rx="1.8" ${SW} stroke-width="1.6" opacity=".55"/>` +
    `<rect x="4.5" y="6" width="11" height="15" rx="1.8" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.8"/>`,
  crown: `<path d="M3.5 17.5 2.5 7.5l5.2 4.4L12 5l4.3 6.9 5.2-4.4-1 10z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="M4 20.5h16" ${SW} stroke-width="1.8"/>`,
  chat: `<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H4A1.5 1.5 0 0 1 2.5 15.5V7A1.5 1.5 0 0 1 4 5.5z" ${SW} stroke-width="1.8"/>` +
    `<path d="M7 10h10M7 13h6" ${SW} stroke-width="1.6"/>`,
  log: `<path d="M6 3.5h10.5l2.5 2.5v14.5H6z" ${SW} stroke-width="1.8"/>` +
    `<path d="M9 9h7M9 12.5h7M9 16h4.5" ${SW} stroke-width="1.6"/>`,
  trap: `<path d="M3 13.5q9 -6 18 0" ${SW} stroke-width="1.9"/><path d="M3 15.5q9 6 18 0" ${SW} stroke-width="1.9"/>` +
    `<path d="M6 12.4l1 -2.6 1 2M10 11.2l1 -2.8 1 2.6M14 11.4l1 -2.6 1 2.3M17.5 12.6l.8 -2.2.8 1.8" ${SW} stroke-width="1.2"/>` +
    `<rect x="10" y="13" width="4" height="2.4" rx=".6" fill="currentColor"/><path d="M3 14.5H1M21 14.5h2" ${SW} stroke-width="1.6"/>`,
  rot: `<path d="M3 17.5l18 -6" ${SW} stroke-width="3.2"/><path d="M6 14l2 3M12 12l1.5 3.4" ${SW} stroke-width="1.1"/>` +
    `<circle cx="9" cy="9" r="2" fill="currentColor" opacity=".8"/><circle cx="14.5" cy="7" r="1.4" fill="currentColor" opacity=".7"/><circle cx="17" cy="20" r="1" fill="currentColor"/><circle cx="12" cy="21" r=".8" fill="currentColor"/>`,
  lock: `<rect x="4.5" y="10.5" width="15" height="10.5" rx="2" fill="currentColor"/>` +
    `<path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" ${SW} stroke-width="2.2"/>` +
    `<circle cx="12" cy="15.6" r="1.6" fill="#000" fill-opacity=".45"/>`,
  globe: `<circle cx="12" cy="12" r="9" ${SW} stroke-width="1.8"/>` +
    `<path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" ${SW} stroke-width="1.4"/>`,
  players: `<circle cx="9" cy="8" r="3.4" fill="currentColor"/><path d="M2.5 20c.6-4.2 3.2-6.4 6.5-6.4s5.9 2.2 6.5 6.4z" fill="currentColor"/>` +
    `<circle cx="16.5" cy="7.5" r="2.8" fill="currentColor" opacity=".55"/><path d="M15.5 12.6c3.4-.4 5.6 1.8 6 5.6h-4.2" fill="currentColor" opacity=".55"/>`,
  rotate: `<path d="M19.5 12a7.5 7.5 0 1 1-2.6-5.7" ${SW} stroke-width="2"/>` +
    `<path d="M19.6 3.6v4.6H15" ${SW} stroke-width="2"/>`,
  discard: `<path d="M4 6.5h16M9.5 6.5V4h5v2.5" ${SW} stroke-width="1.8"/>` +
    `<path d="M6 6.5l1 14h10l1-14" ${SW} stroke-width="1.8"/>` +
    `<path d="M10 10.5v6.5M14 10.5v6.5" ${SW} stroke-width="1.5"/>`,
  zoomIn: `<circle cx="10.5" cy="10.5" r="6.5" ${SW} stroke-width="2"/><path d="m15.4 15.4 5.1 5.1M7.6 10.5h5.8M10.5 7.6v5.8" ${SW} stroke-width="2"/>`,
  zoomOut: `<circle cx="10.5" cy="10.5" r="6.5" ${SW} stroke-width="2"/><path d="m15.4 15.4 5.1 5.1M7.6 10.5h5.8" ${SW} stroke-width="2"/>`,
  center: `<circle cx="12" cy="12" r="6.5" ${SW} stroke-width="1.8"/><circle cx="12" cy="12" r="2" fill="currentColor"/>` +
    `<path d="M12 1.8v3.6M12 18.6v3.6M1.8 12h3.6M18.6 12h3.6" ${SW} stroke-width="1.8"/>`,
  share: `<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" ${SW} stroke-width="2"/>` +
    `<path d="M5 12v7.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V12" ${SW} stroke-width="1.8"/>`,
  copy: `<rect x="8.5" y="8.5" width="12" height="12" rx="2" ${SW} stroke-width="1.8"/>` +
    `<path d="M15.5 8.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5" ${SW} stroke-width="1.8"/>`,
  back: `<path d="M20 12H4.5M10.5 5.5 4 12l6.5 6.5" ${SW} stroke-width="2.2"/>`,
  eye: `<path d="M1.8 12C4.2 7.2 7.8 5 12 5s7.8 2.2 10.2 7c-2.4 4.8-6 7-10.2 7S4.2 16.8 1.8 12z" ${SW} stroke-width="1.8"/>` +
    `<circle cx="12" cy="12" r="3.2" fill="currentColor"/>`,
  trophy: `<path d="M7 3.5h10v5.5a5 5 0 0 1-10 0z" fill="currentColor"/>` +
    `<path d="M7 5.5H3.8c0 3.4 1.4 5 3.6 5.4M17 5.5h3.2c0 3.4-1.4 5-3.6 5.4" ${SW} stroke-width="1.7"/>` +
    `<path d="M12 14v3.5M8 21h8l-1-3.5H9z" ${SW} stroke-width="1.8"/>`,
  sound: `<path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4z" fill="currentColor"/>` +
    `<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" ${SW} stroke-width="1.9"/>`,
  mute: `<path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4z" fill="currentColor"/>` +
    `<path d="m16 9.5 5 5M21 9.5l-5 5" ${SW} stroke-width="2"/>`,
  help: `<circle cx="12" cy="12" r="9" ${SW} stroke-width="1.9"/>` +
    `<path d="M9.4 9.4a2.7 2.7 0 1 1 3.8 2.5c-.8.4-1.2.9-1.2 1.8v.6" ${SW} stroke-width="2"/><circle cx="12" cy="17.2" r="1.2" fill="currentColor"/>`,
  smile: `<circle cx="12" cy="12" r="9" ${SW} stroke-width="1.9"/>` +
    `<circle cx="9" cy="10" r="1.3" fill="currentColor"/><circle cx="15" cy="10" r="1.3" fill="currentColor"/>` +
    `<path d="M8 14.2a4.6 4.6 0 0 0 8 0" ${SW} stroke-width="1.9"/>`,
  suspect: `<circle cx="10.5" cy="10.5" r="5.5" ${SW} stroke-width="2"/><path d="m14.6 14.6 5.6 5.6" ${SW} stroke-width="2.6"/>` +
    `<path d="M9.2 8.6a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.8.5-.8 1.1" ${SW} stroke-width="1.5"/><circle cx="10.8" cy="13.2" r=".9" fill="currentColor"/>`,
  play: `<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>`,
  pause: `<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>`,
  fast: `<path d="M3 5.5v13l8.5-6.5zM12 5.5v13l8.5-6.5z" fill="currentColor"/>`,
  replay: `<path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4" ${SW} stroke-width="2"/><path d="M4 3.8v4.6h4.6" ${SW} stroke-width="2"/>` +
    `<path d="M10.2 9v6l4.8-3z" fill="currentColor"/>`,
  timer: `<circle cx="12" cy="13.5" r="7.5" ${SW} stroke-width="1.9"/><path d="M12 9.5v4.2l2.6 1.6M9.5 2.8h5M12 2.8v3" ${SW} stroke-width="1.9"/>`,
  close: `<path d="M6 6l12 12M18 6 6 18" ${SW} stroke-width="2.4"/>`,
  restart: `<path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4" ${SW} stroke-width="2"/><path d="M4 3.8v4.6h4.6" ${SW} stroke-width="2"/>`,
  menu: `<path d="M4 6.5h16M4 12h16M4 17.5h16" ${SW} stroke-width="2.2"/>`,
};

const CRACK = `<path d="M5.5 3.5 10 9.6l-3 2.2 5.6 4.4-2.2 1.6 4.2 3.2" fill="none" stroke="#1a0503" stroke-opacity=".55" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="M5.5 3.5 10 9.6l-3 2.2 5.6 4.4-2.2 1.6 4.2 3.2" fill="none" stroke="#ff4636" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;

export const ICON_NAMES = Object.keys(P);

export function icon(name, size = 18, opts = {}) {
  const body = P[name];
  if (!body) return '';
  const cls = `ic ic-${name}${opts.broken ? ' ic-broken' : ''}${opts.cls ? ' ' + opts.cls : ''}`;
  const title = opts.title ? `<title>${opts.title}</title>` : '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" class="${cls}" aria-hidden="${opts.title ? 'false' : 'true'}" focusable="false">${title}${body}${opts.broken ? CRACK : ''}</svg>`;
}
