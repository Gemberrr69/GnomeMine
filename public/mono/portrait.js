// Чёрно-белые портреты подозреваемых: силуэт по плечи, собранный из частей по номеру.
const cache = new Map();

function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

// viewBox 0 0 60 60, светлый фон, тёмная фигура
export function portrait(id) {
  if (cache.has(id)) return cache.get(id);
  const r = rng(id + 7);
  const skin = pick(r, ['#d9d6cf', '#c4c0b8', '#aeaaa2']);
  const ink = '#141414';
  const bg = pick(r, ['#efede8', '#e2dfd8', '#f5f4f0']);
  const headW = 11 + r() * 3, headH = 13 + r() * 3;
  const cx = 30, cy = 27;
  const parts = [];
  parts.push(`<rect width="60" height="60" fill="${bg}"/>`);
  // плечи и одежда
  const coat = pick(r, ['coat', 'suit', 'sweater', 'dress']);
  parts.push(`<path d="M6 60 C8 46 18 42 30 42 C42 42 52 46 54 60 Z" fill="${coat === 'sweater' ? '#6b6b6b' : ink}"/>`);
  if (coat === 'suit' || coat === 'coat') parts.push(`<path d="M30 43 L25 60 L35 60 Z" fill="#f2f2f2"/><path d="M30 45 L28.5 55 L30 58 L31.5 55 Z" fill="${pick(r, ['#141414', '#7a7a7a'])}"/>`);
  if (coat === 'coat') parts.push(`<path d="M18 44 L24 52 L22 60 M42 44 L36 52 L38 60" stroke="#444" stroke-width="1.2" fill="none"/>`);
  if (coat === 'dress') parts.push(`<path d="M22 43 Q30 50 38 43" stroke="#f2f2f2" stroke-width="1.4" fill="none"/>`);
  // шея и голова
  parts.push(`<rect x="26.5" y="35" width="7" height="8" fill="${skin}"/>`);
  parts.push(`<ellipse cx="${cx}" cy="${cy}" rx="${headW / 2 + 2}" ry="${headH / 2 + 2}" fill="${skin}"/>`);
  // волосы
  const hair = pick(r, ['short', 'side', 'long', 'bun', 'bald', 'curly']);
  const top = cy - headH / 2 - 2, hw = headW / 2 + 2.5;
  if (hair === 'short') parts.push(`<path d="M${cx - hw} ${cy - 1} Q${cx - hw} ${top - 2} ${cx} ${top - 2} Q${cx + hw} ${top - 2} ${cx + hw} ${cy - 1} L${cx + hw - 2} ${cy - 5} Q${cx} ${top + 3} ${cx - hw + 2} ${cy - 5} Z" fill="${ink}"/>`);
  if (hair === 'side') parts.push(`<path d="M${cx - hw} ${cy} Q${cx - hw - 1} ${top - 3} ${cx + 2} ${top - 2} Q${cx + hw + 1} ${top} ${cx + hw} ${cy - 2} L${cx - 3} ${top + 4} L${cx - hw + 1} ${cy - 3} Z" fill="${ink}"/>`);
  if (hair === 'long') parts.push(`<path d="M${cx - hw - 1} ${cy + 12} Q${cx - hw - 3} ${top - 3} ${cx} ${top - 3} Q${cx + hw + 3} ${top - 3} ${cx + hw + 1} ${cy + 12} L${cx + hw - 2} ${cy + 12} L${cx + hw - 1} ${cy - 4} Q${cx} ${top + 4} ${cx - hw + 1} ${cy - 4} L${cx - hw + 2} ${cy + 12} Z" fill="${ink}"/>`);
  if (hair === 'bun') parts.push(`<circle cx="${cx}" cy="${top - 3}" r="4" fill="${ink}"/><path d="M${cx - hw} ${cy - 2} Q${cx} ${top - 4} ${cx + hw} ${cy - 2} Q${cx} ${top + 3} ${cx - hw} ${cy - 2} Z" fill="${ink}"/>`);
  if (hair === 'curly') for (let i = 0; i < 7; i++) parts.push(`<circle cx="${cx - hw + 1 + i * (2 * hw - 2) / 6}" cy="${top + (i % 2 ? 0 : 1.5)}" r="3.2" fill="${ink}"/>`);
  // шляпа
  const hat = r() < 0.4 ? pick(r, ['fedora', 'cap', 'beret', 'bowler']) : null;
  if (hat === 'fedora') parts.push(`<path d="M${cx - 15} ${top + 3} Q${cx} ${top} ${cx + 15} ${top + 3} L${cx + 15} ${top + 5} Q${cx} ${top + 2} ${cx - 15} ${top + 5} Z" fill="${ink}"/><path d="M${cx - 9} ${top + 3} L${cx - 8} ${top - 7} Q${cx} ${top - 4} ${cx + 8} ${top - 7} L${cx + 9} ${top + 3} Z" fill="${ink}"/><rect x="${cx - 9}" y="${top}" width="18" height="2" fill="#777"/>`);
  if (hat === 'cap') parts.push(`<path d="M${cx - hw} ${top + 4} Q${cx} ${top - 8} ${cx + hw} ${top + 4} Z" fill="${ink}"/><path d="M${cx + 2} ${top + 4} L${cx + hw + 7} ${top + 5} L${cx + 2} ${top + 6} Z" fill="${ink}"/>`);
  if (hat === 'beret') parts.push(`<ellipse cx="${cx - 2}" cy="${top + 1}" rx="${hw + 2}" ry="4.5" fill="${ink}"/>`);
  if (hat === 'bowler') parts.push(`<ellipse cx="${cx}" cy="${top + 3}" rx="${hw + 4}" ry="1.8" fill="${ink}"/><path d="M${cx - hw + 1} ${top + 3} Q${cx - hw} ${top - 8} ${cx} ${top - 8} Q${cx + hw} ${top - 8} ${cx + hw - 1} ${top + 3} Z" fill="${ink}"/>`);
  // лицо
  const ey = cy + 0.5 + r() * 1.5, ex = 3.4 + r() * 1;
  const glasses = r() < 0.3;
  if (glasses) parts.push(`<g stroke="${ink}" stroke-width="1" fill="none"><circle cx="${cx - ex}" cy="${ey}" r="2.6"/><circle cx="${cx + ex}" cy="${ey}" r="2.6"/><path d="M${cx - ex + 2.6} ${ey} L${cx + ex - 2.6} ${ey}"/></g>`);
  parts.push(`<circle cx="${cx - ex}" cy="${ey}" r="1" fill="${ink}"/><circle cx="${cx + ex}" cy="${ey}" r="1" fill="${ink}"/>`);
  if (r() < 0.5) parts.push(`<path d="M${cx - ex - 2} ${ey - 3} L${cx - ex + 2} ${ey - 3.5} M${cx + ex - 2} ${ey - 3.5} L${cx + ex + 2} ${ey - 3}" stroke="${ink}" stroke-width="1.1"/>`);
  const facial = r();
  if (facial < 0.18) parts.push(`<path d="M${cx - 4} ${cy + 6} Q${cx} ${cy + 4} ${cx + 4} ${cy + 6} Q${cx} ${cy + 5.5} ${cx - 4} ${cy + 6} Z" fill="${ink}" stroke="${ink}" stroke-width="1.2"/>`);
  else if (facial < 0.3) parts.push(`<path d="M${cx - 6} ${cy + 4} Q${cx} ${cy + 15} ${cx + 6} ${cy + 4} Q${cx} ${cy + 9} ${cx - 6} ${cy + 4} Z" fill="${ink}"/>`);
  else parts.push(`<path d="M${cx - 2.5} ${cy + 7} Q${cx} ${cy + 7 + (r() * 2 - 0.8)} ${cx + 2.5} ${cy + 7}" stroke="${ink}" stroke-width="1" fill="none"/>`);
  if (r() < 0.12) parts.push(`<path d="M${cx + 5} ${cy + 7} L${cx + 13} ${cy + 8}" stroke="#fafafa" stroke-width="1.6"/><circle cx="${cx + 13.5}" cy="${cy + 8}" r="0.9" fill="#888"/>`); // сигарета
  const svg = parts.join('');
  cache.set(id, svg);
  return svg;
}

export function portraitSvg(id, cls = '') {
  return `<svg class="pt ${cls}" viewBox="0 0 60 60" aria-hidden="true">${portrait(id)}</svg>`;
}
