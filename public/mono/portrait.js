// Портреты подозреваемых Monochrome: тушь на бумаге. Каждый персонаж описан вручную (CAST),
// здесь только библиотека частей. viewBox 0 0 100 100, голова в центре (50, 44).
import { CAST } from './cast.js';

const INK = '#121212';
const PAPER = ['#ededed', '#e3e3e3', '#d6d6d6'];
const SKIN = ['#efefef', '#d7d7d7', '#b3b3b3'];
const HAIR = { k: INK, g: '#787878', w: '#eaeaea', b: '#464646' };
const SW = 2.2; // толщина контура
const cx = 50, cy = 44;
const f1 = (n) => Math.round(n * 10) / 10;
const P = (d, fill = 'none', sw = SW, extra = '') => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
const F = (d, fill = INK) => `<path d="${d}" fill="${fill}"/>`;
const C = (x, y, r, fill = INK, sw = 0) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" fill="${fill}"${sw ? ` stroke="${INK}" stroke-width="${sw}"` : ''}/>`;
const L = (x1, y1, x2, y2, sw = 1.6, col = INK) => `<path d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}" stroke="${col}" stroke-width="${sw}" stroke-linecap="round"/>`;

// ---------- голова ----------
function facePath(w, h, jaw) {
  const t = cy - h, b = cy + h, jw = w * jaw;
  return `M${cx} ${t}C${cx + w * 0.92} ${t} ${cx + w} ${cy - h * 0.45} ${cx + w} ${cy}C${cx + w} ${cy + h * 0.5} ${cx + jw + 2} ${b} ${cx} ${b}`
    + `C${cx - jw - 2} ${b} ${cx - w} ${cy + h * 0.5} ${cx - w} ${cy}C${cx - w} ${cy - h * 0.45} ${cx - w * 0.92} ${t} ${cx} ${t}Z`;
}
// тень на правой стороне лица: полутон + штриховка, обрезано по форме головы
function hatch(id, w, h, dense) {
  const x0 = cx + w * 0.38;
  const lines = [];
  const step = dense ? 1.7 : 2.1;
  for (let x = x0 - 2; x < cx + w + 4; x += step) lines.push(`M${f1(x)} ${cy - h - 2}L${f1(x - 5)} ${cy + h + 2}`);
  return `<g clip-path="url(#sh${id})"><path d="M${f1(x0)} ${cy - h - 4}Q${f1(x0 - 4)} ${cy} ${f1(x0 - 1)} ${cy + h + 4}L${cx + w + 6} ${cy + h + 4}L${cx + w + 6} ${cy - h - 4}Z" fill="${INK}" opacity=".12"/>`
    + `<path d="${lines.join('')}" stroke="${INK}" stroke-width=".7" opacity=".45" clip-path="url(#sd${id})"/></g>`;
}

// ---------- глаза, брови, нос, рот ----------
function eyes(kind, w, ey) {
  const ex = w * 0.36;
  const out = [];
  for (const s of [-1, 1]) {
    const x = cx + s * ex;
    if (kind === 'dot') out.push(C(x, ey, 1.8));
    if (kind === 'almond') out.push(P(`M${x - 3.6} ${ey}Q${x} ${ey - 3.2} ${x + 3.6} ${ey}Q${x} ${ey + 2.6} ${x - 3.6} ${ey}Z`, '#fff', 1.3), C(x + 0.4, ey, 1.4));
    if (kind === 'wide') out.push(C(x, ey, 3.4, '#fff', 1.3), C(x, ey + 0.3, 1.5));
    if (kind === 'narrow') out.push(L(x - 3.4, ey, x + 3.4, ey, 1.8));
    if (kind === 'sleepy') out.push(P(`M${x - 3.4} ${ey}Q${x} ${ey + 2.8} ${x + 3.4} ${ey}`, 'none', 1.5), L(x - 3.6, ey - 0.4, x + 3.6, ey - 0.4, 1.8));
    if (kind === 'lash') out.push(P(`M${x - 3.6} ${ey}Q${x} ${ey - 3.4} ${x + 3.6} ${ey}Q${x} ${ey + 2.4} ${x - 3.6} ${ey}Z`, '#fff', 1.3), C(x, ey, 1.4), L(x + s * 3.6, ey - 0.4, x + s * 5.2, ey - 2, 1.3));
    if (kind === 'squint') out.push(P(`M${x - 3.4} ${ey + 1}Q${x} ${ey - 2.5} ${x + 3.4} ${ey + 1}`, 'none', 1.8));
    if (kind === 'beady') out.push(C(x, ey, 1.1), P(`M${x - 3} ${ey + 2.6}Q${x} ${ey + 3.8} ${x + 3} ${ey + 2.6}`, 'none', 0.9));
  }
  return out.join('');
}
function brows(kind, w, ey) {
  const ex = w * 0.36, y = ey - 5;
  const out = [];
  for (const s of [-1, 1]) {
    const x = cx + s * ex;
    if (kind === 'flat') out.push(L(x - 4, y, x + 4, y, 1.8));
    if (kind === 'angry') out.push(L(x - s * 4.2, y - 1.8, x + s * 3.6, y + 1.4, 2.2));
    if (kind === 'sad') out.push(L(x - s * 4, y + 1.2, x + s * 3.6, y - 1.6, 1.8));
    if (kind === 'raised') out.push(P(`M${x - 4} ${y}Q${x} ${y - 3.4} ${x + 4} ${y}`, 'none', 1.6));
    if (kind === 'thick') out.push(F(`M${x - 4.8} ${y + 1}Q${x} ${y - 3.2} ${x + 4.8} ${y + 0.4}L${x + 4.6} ${y + 2}Q${x} ${y - 0.6} ${x - 4.6} ${y + 2.6}Z`));
    if (kind === 'thin') out.push(P(`M${x - 3.6} ${y + 0.6}Q${x} ${y - 1.6} ${x + 3.6} ${y + 0.4}`, 'none', 1));
    if (kind === 'quirk') out.push(s < 0 ? L(x - 4, y + 0.6, x + 4, y + 0.6, 1.8) : P(`M${x - 4} ${y}Q${x} ${y - 4.4} ${x + 4} ${y - 1}`, 'none', 1.8));
  }
  if (kind === 'uni') out.push(F(`M${cx - w * 0.36 - 5} ${y + 1.6}Q${cx} ${y - 2.6} ${cx + w * 0.36 + 5} ${y + 1.6}L${cx + w * 0.36 + 5} ${y + 3.2}Q${cx} ${y} ${cx - w * 0.36 - 5} ${y + 3.2}Z`));
  return out.join('');
}
function nose(kind, ey, h) {
  const y0 = ey + 2, y1 = cy + h * 0.32;
  if (kind === 'small') return P(`M${cx + 0.5} ${y0 + 3}L${cx + 2} ${y1}L${cx - 1} ${y1}`, 'none', 1.6);
  if (kind === 'long') return P(`M${cx} ${y0}L${cx + 3.4} ${y1 + 2}Q${cx + 1} ${y1 + 4} ${cx - 2} ${y1 + 2}`, 'none', 1.6);
  if (kind === 'hook') return P(`M${cx - 1} ${y0}Q${cx + 3} ${y0 + 3} ${cx + 4} ${y1 + 1}Q${cx + 4.4} ${y1 + 3.4} ${cx + 1.4} ${y1 + 3.2}M${cx - 2.6} ${y1 + 2}Q${cx - 1} ${y1 + 3.4} ${cx + 1.4} ${y1 + 3.2}`, 'none', 1.7);
  if (kind === 'round') return P(`M${cx - 3} ${y1 - 1}Q${cx - 4.6} ${y1 + 3} ${cx} ${y1 + 3}Q${cx + 4.6} ${y1 + 3} ${cx + 3} ${y1 - 1}`, 'none', 1.6) + C(cx - 1.6, y1 + 1.4, 0.7) + C(cx + 1.6, y1 + 1.4, 0.7);
  if (kind === 'button') return P(`M${cx - 2} ${y1}Q${cx} ${y1 + 2.4} ${cx + 2} ${y1}`, 'none', 1.5);
  if (kind === 'broad') return P(`M${cx - 1} ${y0 + 1}L${cx - 1} ${y1}M${cx - 5} ${y1 + 1}Q${cx - 4} ${y1 + 4} ${cx} ${y1 + 3}Q${cx + 4} ${y1 + 4} ${cx + 5} ${y1 + 1}`, 'none', 1.6);
  if (kind === 'pointy') return P(`M${cx} ${y0}L${cx + 5} ${y1 + 1}L${cx} ${y1 + 1.4}`, 'none', 1.6);
  if (kind === 'broken') return P(`M${cx} ${y0}L${cx + 1.6} ${y0 + 4}L${cx - 0.6} ${y0 + 7}L${cx + 3} ${y1 + 1.6}L${cx - 1.4} ${y1 + 1.6}`, 'none', 1.6);
  return '';
}
function mouth(kind, h) {
  const y = cy + h * 0.62;
  if (kind === 'flat') return L(cx - 4, y, cx + 4, y, 1.7);
  if (kind === 'smile') return P(`M${cx - 5} ${y - 1}Q${cx} ${y + 3.6} ${cx + 5} ${y - 1}`, 'none', 1.7);
  if (kind === 'grin') return P(`M${cx - 6} ${y - 1.4}Q${cx} ${y + 6} ${cx + 6} ${y - 1.4}Z`, '#fff', 1.6) + L(cx - 5, y + 0.4, cx + 5, y + 0.4, 0.8);
  if (kind === 'frown') return P(`M${cx - 4.6} ${y + 1.4}Q${cx} ${y - 2.2} ${cx + 4.6} ${y + 1.4}`, 'none', 1.7);
  if (kind === 'smirk') return P(`M${cx - 4} ${y}Q${cx + 1} ${y + 1} ${cx + 5} ${y - 2.4}`, 'none', 1.7);
  if (kind === 'open') return P(`M${cx - 3} ${y}Q${cx} ${y + 5} ${cx + 3} ${y}Q${cx} ${y - 1.4} ${cx - 3} ${y}Z`, INK, 1.4);
  if (kind === 'lips') return F(`M${cx - 5} ${y}Q${cx - 2} ${y - 2.6} ${cx} ${y - 1.2}Q${cx + 2} ${y - 2.6} ${cx + 5} ${y}Q${cx} ${y + 3.4} ${cx - 5} ${y}Z`);
  if (kind === 'pout') return F(`M${cx - 3.6} ${y}Q${cx} ${y - 2} ${cx + 3.6} ${y}Q${cx} ${y + 2.8} ${cx - 3.6} ${y}Z`);
  if (kind === 'tight') return L(cx - 3, y, cx + 3, y, 2.4) + L(cx - 3.6, y - 0.6, cx - 3, y + 0.8, 1);
  return '';
}
function facialHair(kind, w, h, col) {
  const y = cy + h * 0.5, c = col;
  const F = (d, fill) => (fill === INK ? `<path d="${d}" fill="${fill}"/>` : P(d, fill, 1.2));
  if (kind === 'pencil') return L(cx - 5, y, cx + 5, y, 1.2);
  if (kind === 'walrus') return F(`M${cx - 8} ${y + 3}Q${cx - 7} ${y - 3} ${cx} ${y - 2}Q${cx + 7} ${y - 3} ${cx + 8} ${y + 3}Q${cx} ${y + 1} ${cx - 8} ${y + 3}Z`, c);
  if (kind === 'handlebar') return F(`M${cx} ${y - 1.6}Q${cx - 6} ${y - 2.6} ${cx - 9} ${y}Q${cx - 11} ${y - 3} ${cx - 9} ${y - 4}Q${cx - 10} ${y - 1} ${cx - 8} ${y - 1.4}Q${cx - 4} ${y - 4} ${cx} ${y - 3}Q${cx + 4} ${y - 4} ${cx + 8} ${y - 1.4}Q${cx + 10} ${y - 1} ${cx + 9} ${y - 4}Q${cx + 11} ${y - 3} ${cx + 9} ${y}Q${cx + 6} ${y - 2.6} ${cx} ${y - 1.6}Z`, c);
  if (kind === 'goatee') return F(`M${cx - 4} ${cy + h * 0.78}Q${cx} ${cy + h + 7} ${cx + 4} ${cy + h * 0.78}Q${cx} ${cy + h * 0.9} ${cx - 4} ${cy + h * 0.78}Z`, c) + F(`M${cx - 5} ${y}Q${cx} ${y - 2.4} ${cx + 5} ${y}Q${cx} ${y - 0.6} ${cx - 5} ${y}Z`, c);
  if (kind === 'beard') return F(`M${cx - w + 1} ${cy + 2}Q${cx - w} ${cy + h + 9} ${cx} ${cy + h + 9}Q${cx + w} ${cy + h + 9} ${cx + w - 1} ${cy + 2}Q${cx + w * 0.6} ${cy + h * 0.9} ${cx + 5} ${y + 2}Q${cx} ${y - 2} ${cx - 5} ${y + 2}Q${cx - w * 0.6} ${cy + h * 0.9} ${cx - w + 1} ${cy + 2}Z`, c)
    + (c === INK ? P(`M${cx - 3.6} ${cy + h * 0.66}Q${cx} ${cy + h * 0.74} ${cx + 3.6} ${cy + h * 0.66}`, 'none', 1.2, `stroke="${'#fff'}"`) : '');
  if (kind === 'stubble') {
    const d = [];
    for (let i = 0; i < 46; i++) { const a = (i * 2.399) % 6.28, rr = 0.55 + ((i * 37) % 10) / 24; const x = cx + Math.cos(a) * w * 0.75 * rr; const yy = cy + h * 0.55 + Math.abs(Math.sin(a)) * h * 0.4 * rr; d.push(C(x, yy, 0.45, '#555')); }
    return d.join('');
  }
  if (kind === 'chops') return F(`M${cx - w} ${cy - 4}L${cx - w + 5} ${cy - 4}L${cx - w + 6} ${cy + h * 0.6}Q${cx - w + 2} ${cy + h * 0.5} ${cx - w} ${cy + 4}Z`, c) + F(`M${cx + w} ${cy - 4}L${cx + w - 5} ${cy - 4}L${cx + w - 6} ${cy + h * 0.6}Q${cx + w - 2} ${cy + h * 0.5} ${cx + w} ${cy + 4}Z`, c);
  return '';
}

// ---------- волосы: сзади (до головы) и спереди (после) ----------
function hairBack(kind, w, h, col) {
  const t = cy - h;
  if (kind === 'bob') return P(`M${cx - w - 4} ${cy + h * 0.45}L${cx - w - 4} ${cy - 4}Q${cx - w - 4} ${t - 5} ${cx} ${t - 5}Q${cx + w + 4} ${t - 5} ${cx + w + 4} ${cy - 4}L${cx + w + 4} ${cy + h * 0.45}Z`, col, 1.6);
  if (kind === 'long') return P(`M${cx - w - 5} 84Q${cx - w - 8} ${cy} ${cx - w - 4} ${cy - 8}Q${cx - w} ${t - 6} ${cx} ${t - 6}Q${cx + w} ${t - 6} ${cx + w + 4} ${cy - 8}Q${cx + w + 8} ${cy} ${cx + w + 5} 84Z`, col, 1.6);
  if (kind === 'afro') return C(cx, t + h * 0.45, w + 11, col, 1.6);
  if (kind === 'ponytail') return P(`M${cx + w - 2} ${cy - 6}Q${cx + w + 12} ${cy - 2} ${cx + w + 6} ${cy + 22}Q${cx + w + 2} ${cy + 8} ${cx + w - 4} ${cy}Z`, col, 1.6);
  if (kind === 'braids') return [-1, 1].map((s) => [0, 1, 2, 3, 4].map((i) => `<ellipse cx="${cx + s * (w + 2)}" cy="${cy + 4 + i * 6}" rx="3.4" ry="3.6" fill="${col}" stroke="${INK}" stroke-width="1.2"/>`).join('')).join('');
  return '';
}
function hairFront(kind, w, h, col) {
  const t = cy - h, hl = t + h * 0.38;
  const cap = (low = hl, dip = 0) => `M${cx - w - 1} ${cy - h * 0.18}C${cx - w - 2} ${t - 6} ${cx + w + 2} ${t - 6} ${cx + w + 1} ${cy - h * 0.18}C${cx + w - 3} ${low - 4} ${cx + 6} ${low + dip} ${cx} ${low}C${cx - 6} ${low - dip} ${cx - w + 3} ${low - 4} ${cx - w - 1} ${cy - h * 0.18}Z`;
  const shine = col === INK ? `<path d="M${cx - w * 0.5} ${t + 1}Q${cx} ${t - 2.4} ${cx + w * 0.45} ${t + 1.4}" stroke="#fff" stroke-width="1.1" fill="none" opacity=".8"/>` : '';
  switch (kind) {
    case 'slick': return P(cap(hl - 2), col, 1.6) + shine;
    case 'part': return P(cap(hl, 4), col, 1.6) + L(cx - w * 0.35, t - 2, cx - w * 0.2, hl - 2, 1.2, col === INK ? '#fff' : INK) + shine;
    case 'bob': return P(`M${cx - w - 2} ${cy - 2}Q${cx - w - 2} ${t - 5} ${cx} ${t - 5}Q${cx + w + 2} ${t - 5} ${cx + w + 2} ${cy - 2}L${cx + w - 2} ${cy - 2}L${cx + w - 3} ${hl + 1}L${cx - w + 3} ${hl + 1}L${cx - w + 2} ${cy - 2}Z`, col, 1.6);
    case 'long': return P(cap(hl + 2, -6), col, 1.6) + shine;
    case 'curly': return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = Math.PI * (1.05 + i * 0.13); return C(cx + Math.cos(a) * (w + 1), cy - h * 0.2 + Math.sin(a) * (h * 0.95), 5.2, col, 1.3); }).join('');
    case 'afro': return '';
    case 'bun': return C(cx, t - 6, 6.5, col, 1.6) + P(cap(hl - 1), col, 1.6) + shine;
    case 'ponytail': return P(cap(hl - 1, 3), col, 1.6) + shine;
    case 'fringe': return P(`M${cx - w - 1} ${cy + 2}Q${cx - w - 3} ${cy - 10} ${cx - w + 4} ${cy - 13}L${cx - w + 5} ${cy - 4}Z`, col, 1.3) + P(`M${cx + w + 1} ${cy + 2}Q${cx + w + 3} ${cy - 10} ${cx + w - 4} ${cy - 13}L${cx + w - 5} ${cy - 4}Z`, col, 1.3);
    case 'spiky': return P(`M${cx - w - 1} ${cy - h * 0.2}L${cx - w + 1} ${t - 2}L${cx - w * 0.6} ${t + 2}L${cx - w * 0.4} ${t - 7}L${cx - 2} ${t + 1}L${cx + 2} ${t - 8}L${cx + w * 0.4} ${t + 1}L${cx + w * 0.7} ${t - 6}L${cx + w * 0.8} ${t + 3}L${cx + w + 2} ${t - 1}L${cx + w + 1} ${cy - h * 0.2}Q${cx} ${hl - 4} ${cx - w - 1} ${cy - h * 0.2}Z`, col, 1.5);
    case 'wavy': return P(cap(hl + 1, 6), col, 1.6) + [0, 1, 2].map((i) => `<path d="M${cx - w * 0.8} ${t + 2 + i * 3.6}q3 -2.4 6 0t6 0t6 0t6 0" stroke="#fff" stroke-width="1" fill="none" opacity=".75"/>`).join('');
    case 'braids': return P(cap(hl, 0), col, 1.6) + L(cx, t - 3, cx, hl, 1.1, col === INK ? '#fff' : INK);
    case 'crew': return P(cap(hl - 3), '#595959', 1.2);
    case 'swoop': return P(`M${cx - w - 1} ${cy - h * 0.15}C${cx - w - 3} ${t - 8} ${cx + w + 6} ${t - 9} ${cx + w + 1} ${cy - h * 0.2}C${cx + w - 2} ${t + 2} ${cx} ${t + 1} ${cx - w * 0.3} ${hl + 3}C${cx - w * 0.6} ${hl} ${cx - w + 2} ${hl - 2} ${cx - w - 1} ${cy - h * 0.15}Z`, col, 1.6) + shine;
    case 'messy': return P(`M${cx - w - 2} ${cy - 2}L${cx - w - 4} ${t + 2}L${cx - w + 2} ${t - 2}L${cx - 4} ${t - 7}L${cx + 2} ${t - 3}L${cx + w - 2} ${t - 6}L${cx + w + 4} ${t + 3}L${cx + w + 2} ${cy - 2}L${cx + w - 2} ${hl - 2}L${cx + 3} ${hl + 2}L${cx - 2} ${hl - 3}L${cx - w + 2} ${hl + 1}Z`, col, 1.5);
    default: return '';
  }
}

// ---------- шляпы ----------
function hat(kind, w, h) {
  const t = cy - h, y = t + h * 0.3;
  const band = (x1, x2, yy, hgt = 3) => `<rect x="${f1(x1)}" y="${f1(yy)}" width="${f1(x2 - x1)}" height="${hgt}" fill="#fff" stroke="${INK}" stroke-width="1.2"/>`;
  switch (kind) {
    case 'fedora': return P(`M${cx - w * 0.85} ${y}L${cx - w * 0.75} ${y - 14}Q${cx - 4} ${y - 19} ${cx} ${y - 14}Q${cx + 4} ${y - 19} ${cx + w * 0.75} ${y - 14}L${cx + w * 0.85} ${y}Z`, INK) + band(cx - w * 0.82, cx + w * 0.82, y - 4.5, 3.4)
      + P(`M${cx - w - 12} ${y + 2}Q${cx} ${y - 5} ${cx + w + 12} ${y + 2}Q${cx} ${y + 2} ${cx - w - 12} ${y + 2}Z`, INK, 1.6) + `<path d="M${cx - w - 2} ${y + 1}L${cx + w + 2} ${y + 1}L${cx + w} ${y + 8}L${cx - w} ${y + 8}Z" fill="${INK}" opacity=".35"/>`;
    case 'flatcap': return P(`M${cx - w - 2} ${y + 3}Q${cx - w} ${t - 7} ${cx + 2} ${t - 6}Q${cx + w + 6} ${t - 4} ${cx + w + 10} ${y + 1}L${cx + w + 2} ${y + 4}Z`, '#595959', 1.8) + L(cx - w * 0.3, t - 5, cx + w * 0.6, y + 2, 1) + L(cx - w + 1, y + 2, cx + w + 2, y + 3.6, 1.4);
    case 'bowler': return P(`M${cx - w + 1} ${y}Q${cx - w} ${t - 12} ${cx} ${t - 12}Q${cx + w} ${t - 12} ${cx + w - 1} ${y}Z`, INK) + band(cx - w + 1.4, cx + w - 1.4, y - 4, 2.6) + P(`M${cx - w - 5} ${y + 1}Q${cx} ${y - 3} ${cx + w + 5} ${y + 1}Q${cx} ${y + 2.5} ${cx - w - 5} ${y + 1}Z`, INK, 1.4);
    case 'beret': return `<ellipse cx="${cx - 4}" cy="${t + 1}" rx="${w + 7}" ry="7" fill="${INK}" transform="rotate(-8 ${cx} ${t})"/>` + C(cx - 2, t - 6.4, 1.6);
    case 'tophat': return P(`M${cx - w * 0.75} ${y}L${cx - w * 0.7} ${y - 24}L${cx + w * 0.7} ${y - 24}L${cx + w * 0.75} ${y}Z`, INK) + band(cx - w * 0.74, cx + w * 0.74, y - 6, 3.2) + P(`M${cx - w - 6} ${y + 1}Q${cx} ${y - 3} ${cx + w + 6} ${y + 1}Q${cx} ${y + 2.6} ${cx - w - 6} ${y + 1}Z`, INK, 1.4);
    case 'police': return P(`M${cx - w - 1} ${y + 2}L${cx - w - 4} ${y - 9}Q${cx} ${y - 16} ${cx + w + 4} ${y - 9}L${cx + w + 1} ${y + 2}Z`, '#373737', 1.8) + band(cx - w - 1, cx + w + 1, y - 1, 3) + P(`M${cx - w} ${y + 2}Q${cx} ${y + 9} ${cx + w} ${y + 2}Z`, INK, 1.4) + P(`M${cx} ${y - 11}l3 3 -3 3 -3 -3z`, '#fff', 1);
    case 'sailor': return P(`M${cx - w - 2} ${y + 1}Q${cx - w - 3} ${y - 12} ${cx} ${y - 12}Q${cx + w + 3} ${y - 12} ${cx + w + 2} ${y + 1}Z`, '#fff', 1.8) + `<rect x="${cx - w - 2}" y="${y - 3}" width="${2 * w + 4}" height="4" fill="${INK}"/>` + L(cx + w, y, cx + w + 4, y + 9, 1.6);
    case 'chef': return P(`M${cx - w + 1} ${y + 1}L${cx - w + 1} ${y - 8}Q${cx - w - 6} ${y - 20} ${cx - 6} ${y - 22}Q${cx} ${y - 30} ${cx + 7} ${y - 22}Q${cx + w + 7} ${y - 20} ${cx + w - 1} ${y - 8}L${cx + w - 1} ${y + 1}Z`, '#fff', 1.8) + L(cx - w + 1, y - 8, cx + w - 1, y - 8, 1.2) + L(cx - 4, y - 8, cx - 5, y - 17, 0.9) + L(cx + 4, y - 8, cx + 5, y - 17, 0.9);
    case 'cowboy': return P(`M${cx - w * 0.8} ${y}L${cx - w * 0.7} ${y - 13}Q${cx - 5} ${y - 16} ${cx} ${y - 11}Q${cx + 5} ${y - 16} ${cx + w * 0.7} ${y - 13}L${cx + w * 0.8} ${y}Z`, '#595959', 1.8) + P(`M${cx - w - 13} ${y - 6}Q${cx - w - 8} ${y + 4} ${cx} ${y + 3}Q${cx + w + 8} ${y + 4} ${cx + w + 13} ${y - 6}Q${cx + w + 4} ${y} ${cx} ${y - 1}Q${cx - w - 4} ${y} ${cx - w - 13} ${y - 6}Z`, '#595959', 1.8) + L(cx - w * 0.78, y - 3, cx + w * 0.78, y - 3, 2);
    case 'lady': return `<ellipse cx="${cx + 3}" cy="${y + 1}" rx="${w + 17}" ry="4.5" fill="${INK}" transform="rotate(-6 ${cx} ${y})"/>` + P(`M${cx - w * 0.6} ${y}Q${cx - w * 0.5} ${y - 11} ${cx + 3} ${y - 11}Q${cx + w * 0.7} ${y - 11} ${cx + w * 0.7} ${y - 1}Z`, INK) + C(cx + w * 0.6, y - 4, 4, '#fff', 1.3) + C(cx + w * 0.6, y - 4, 1.4);
    case 'scarf': return P(`M${cx - w - 3} ${cy + 6}Q${cx - w - 5} ${t - 7} ${cx} ${t - 7}Q${cx + w + 5} ${t - 7} ${cx + w + 3} ${cy + 6}Q${cx + w - 1} ${cy - 4} ${cx + w - 2} ${t + h * 0.4}Q${cx} ${t + 4} ${cx - w + 2} ${t + h * 0.4}Q${cx - w + 1} ${cy - 4} ${cx - w - 3} ${cy + 6}Z`, '#787878', 1.8) + [0, 1, 2, 3].map((i) => C(cx - w * 0.6 + i * w * 0.4, t + 1, 1.3, '#fff')).join('');
    case 'beanie': return P(`M${cx - w - 1} ${y + 2}Q${cx - w - 2} ${t - 9} ${cx} ${t - 9}Q${cx + w + 2} ${t - 9} ${cx + w + 1} ${y + 2}Z`, '#595959', 1.8) + P(`M${cx - w - 2} ${y + 3}L${cx + w + 2} ${y + 3}L${cx + w + 2} ${y - 4}L${cx - w - 2} ${y - 4}Z`, '#595959', 1.6) + [0, 1, 2, 3, 4, 5, 6].map((i) => L(cx - w + i * w / 3, y - 3, cx - w + i * w / 3, y + 2, 0.8)).join('');
    case 'cloche': return P(`M${cx - w - 4} ${t + h * 0.55}Q${cx - w - 4} ${t - 8} ${cx} ${t - 8}Q${cx + w + 4} ${t - 8} ${cx + w + 4} ${t + h * 0.55}Q${cx} ${t + h * 0.4} ${cx - w - 4} ${t + h * 0.55}Z`, INK) + `<path d="M${cx - w - 3} ${t + h * 0.3}Q${cx} ${t + h * 0.12} ${cx + w + 3} ${t + h * 0.3}" stroke="#fff" stroke-width="2" fill="none"/>`;
    case 'aviator': return P(`M${cx - w - 2} ${cy + 4}Q${cx - w - 3} ${t - 6} ${cx} ${t - 6}Q${cx + w + 3} ${t - 6} ${cx + w + 2} ${cy + 4}L${cx + w - 1} ${cy + 4}Q${cx + w - 2} ${t + 6} ${cx} ${t + 6}Q${cx - w + 2} ${t + 6} ${cx - w + 1} ${cy + 4}Z`, '#595959', 1.8)
      + C(cx - 7, t + 2, 5, '#fff', 1.8) + C(cx + 7, t + 2, 5, '#fff', 1.8) + C(cx - 7, t + 2, 2.4, '#b8b8b8') + C(cx + 7, t + 2, 2.4, '#b8b8b8') + L(cx - 2, t + 2, cx + 2, t + 2, 1.8);
    case 'veil': return hat('lady', w, h) + `<path d="M${cx - w - 6} ${y + 2}L${cx + w + 8} ${y}L${cx + w + 2} ${cy + 2}L${cx - w} ${cy + 2}Z" fill="url(#net)" stroke="${INK}" stroke-width=".6"/>`;
    case 'helmet': return P(`M${cx - w - 3} ${y + 4}Q${cx - w - 3} ${t - 10} ${cx} ${t - 10}Q${cx + w + 3} ${t - 10} ${cx + w + 3} ${y + 4}Z`, '#787878', 1.8) + P(`M${cx - w - 6} ${y + 4}L${cx + w + 6} ${y + 4}`, 'none', 2.4) + L(cx, t - 10, cx, y + 3, 1);
    default: return '';
  }
}

// ---------- одежда ----------
function body(kind, broad) {
  const s = broad ? 4 : 0;
  const sh = `M${6 - s} 101C${8 - s} 84 ${26 - s} 77 50 77C${74 + s} 77 ${92 + s} 84 ${94 + s} 101Z`;
  const neckV = (fill) => P('M42 77L50 92L58 77', fill, 1.6);
  switch (kind) {
    case 'suit': return P(sh, '#2d2d2d') + F('M42 77L50 101L58 77Z', '#fff') + F('M48.6 82L51.4 82L53 97L50 101L47 97Z', INK) + P('M40 78L47 92L44 101M60 78L53 92L56 101', 'none', 1.2, 'stroke="#858585"');
    case 'trench': return P(sh, '#b8b8b8') + P('M34 79L42 70L47 84L50 101M66 79L58 70L53 84L50 101', '#b8b8b8', 1.8) + F('M46 80L50 88L54 80Z', '#fff') + [0, 1].map((i) => C(40 - i * 2, 90 + i * 6, 1.3)).join('') + L(22, 96, 34, 92, 1);
    case 'turtle': return P(sh, INK) + P('M41 71L41 81Q50 84 59 81L59 71Q50 73 41 71Z', '#2d2d2d', 1.4, 'stroke="#525252"');
    case 'stripes': return `<clipPath id="bd"><path d="${sh}"/></clipPath>` + P(sh, '#fff') + `<g clip-path="url(#bd)">${[0, 1, 2, 3].map((i) => `<rect x="0" y="${82 + i * 5}" width="100" height="2.4" fill="${INK}"/>`).join('')}</g>` + P(sh, 'none') + P('M40 78L50 88L60 78', '#fff', 1.6);
    case 'apron': return P(sh, '#e3e3e3') + P('M36 80L40 101M64 80L60 101', 'none', 2.4) + P('M38 90L62 90L60 101L40 101Z', '#fff', 1.6) + neckV('none');
    case 'uniform': return P(sh, '#373737') + P('M41 76L41 82L59 82L59 76', '#373737', 1.6) + [0, 1, 2].map((i) => C(45, 87 + i * 5, 1.2, '#fff') + C(55, 87 + i * 5, 1.2, '#fff')).join('') + P('M16 85L30 79', 'none', 3, 'stroke="#fff"');
    case 'dress': return P(sh, INK) + P('M37 78Q50 94 63 78', SKIN[0], 1.6) + [0, 1, 2, 3, 4, 5, 6].map((i) => C(40 + i * 3.3, 81 + Math.sin(i / 6 * Math.PI) * 6, 1.4, '#fff', 0.8)).join('');
    case 'fur': return P(sh, '#373737') + P('M26 84Q24 76 32 76Q34 70 41 73Q46 68 50 72Q54 68 59 73Q66 70 68 76Q76 76 74 84Q66 80 62 84Q56 80 50 84Q44 80 38 84Q34 80 26 84Z', '#eaeaea', 1.6);
    case 'vest': return P(sh, '#fff') + P('M36 79L42 77L50 101L44 101L34 86ZM64 79L58 77L50 101L56 101L66 86Z', '#373737', 1.6) + F('M44 78L50 80L56 78L56 82L50 80L44 82Z') + C(47, 93, 0.9) + C(48.5, 97, 0.9);
    case 'cardigan': return P(sh, '#989898') + P('M44 77L50 101L56 77', '#fff', 1.4) + [0, 1, 2].map((i) => C(53.5, 84 + i * 5, 1.1)).join('') + L(20, 97, 26, 88, 0.9) + L(80, 97, 74, 88, 0.9);
    case 'labcoat': return P(sh, '#fff') + P('M38 78L45 90L42 101M62 78L55 90L58 101', 'none', 1.4) + F('M45 78L50 86L55 78Z', '#373737') + P('M40 82Q36 92 44 94Q50 95 48 88', 'none', 1.4) + C(48, 88, 1.8, '#b8b8b8', 1);
    case 'overalls': return P(sh, '#989898') + P('M38 80L41 101M62 80L59 101', 'none', 2.6) + P('M40 88L60 88L60 101L40 101Z', '#595959', 1.6) + C(41, 88, 1.2, '#fff') + C(59, 88, 1.2, '#fff');
    case 'priest': return P(sh, INK) + P('M42 74L58 74L58 80L42 80Z', INK, 1.4) + `<rect x="47.5" y="75" width="5" height="4" fill="#fff"/>`;
    case 'scarfcoat': return P(sh, '#595959') + P('M38 74Q50 82 62 74L64 80Q50 88 36 80Z', '#eaeaea', 1.6) + P('M56 80L60 98L54 99L52 82', '#eaeaea', 1.4) + [0, 1, 2].map((i) => L(55 + i * 1.6, 84, 56 + i * 1.6, 96, 0.7)).join('');
    case 'bowtie': return P(sh, '#2d2d2d') + F('M43 77L50 92L57 77Z', '#fff') + F('M44 78L50 81L56 78L56 84L50 81L44 84Z') + P('M40 78L47 92M60 78L53 92', 'none', 1.2, 'stroke="#858585"');
    case 'hoodie': return P(sh, '#787878') + P('M32 80Q34 70 50 72Q66 70 68 80Q60 76 50 78Q40 76 32 80Z', '#595959', 1.6) + L(46, 80, 45, 92, 1) + L(54, 80, 55, 92, 1);
    default: return P(sh, '#595959');
  }
}

// ---------- мелочи ----------
function extra(kind, w, h, ey) {
  const ex = w * 0.36, my = cy + h * 0.62;
  switch (kind) {
    case 'roundglasses': return `<g fill="none" stroke="${INK}" stroke-width="1.5">${C(cx - ex, ey, 5, 'none', 1.5)}${C(cx + ex, ey, 5, 'none', 1.5)}</g>` + L(cx - ex + 5, ey, cx + ex - 5, ey, 1.4) + L(cx - ex - 5, ey - 1, cx - w, ey - 2, 1.2) + L(cx + ex + 5, ey - 1, cx + w, ey - 2, 1.2);
    case 'squareglasses': return `<rect x="${f1(cx - ex - 5)}" y="${f1(ey - 3.6)}" width="10" height="7" fill="none" stroke="${INK}" stroke-width="1.8"/><rect x="${f1(cx + ex - 5)}" y="${f1(ey - 3.6)}" width="10" height="7" fill="none" stroke="${INK}" stroke-width="1.8"/>` + L(cx - ex + 5, ey - 1, cx + ex - 5, ey - 1, 1.6);
    case 'shades': return `<rect x="${f1(cx - ex - 5.4)}" y="${f1(ey - 3.4)}" width="10.8" height="6.4" rx="2.4" fill="${INK}"/><rect x="${f1(cx + ex - 5.4)}" y="${f1(ey - 3.4)}" width="10.8" height="6.4" rx="2.4" fill="${INK}"/>` + L(cx - ex + 5, ey - 1.4, cx + ex - 5, ey - 1.4, 1.6) + L(cx - ex - 2.6, ey - 1.4, cx - ex - 0.6, ey - 2.6, 0.9, '#fff');
    case 'monocle': return C(cx + ex, ey, 5, 'none', 1.6) + `<path d="M${f1(cx + ex + 3)} ${f1(ey + 4)}Q${cx + w + 2} ${cy + 14} ${cx + w - 2} 80" stroke="${INK}" stroke-width=".8" fill="none"/>`;
    case 'patch': return F(`M${cx - ex - 5} ${ey - 4}L${cx - ex + 5} ${ey - 4}Q${cx - ex + 5} ${ey + 5} ${cx - ex} ${ey + 5}Q${cx - ex - 5} ${ey + 5} ${cx - ex - 5} ${ey - 4}Z`) + L(cx - w - 1, ey - 7, cx + w + 1, ey - 11, 1.2);
    case 'cig': return L(cx + 3, my + 0.6, cx + 13, my + 2.4, 2.4) + L(cx + 3.4, my + 0.6, cx + 12.4, my + 2.2, 1.4, '#fff') + `<path d="M${cx + 14} ${my}q-2 -4 1 -7t0 -7" stroke="${INK}" stroke-width=".7" fill="none" opacity=".6"/>`;
    case 'pipe': return P(`M${cx + 2} ${my + 1}L${cx + 10} ${my + 4}`, 'none', 2) + P(`M${cx + 9} ${my + 1}L${cx + 9} ${my + 8}Q${cx + 13} ${my + 10} ${cx + 15} ${my + 7}L${cx + 15} ${my + 1}Z`, INK, 1.2);
    case 'earrings': return C(cx - w + 0.5, cy + 6, 1.8, '#fff', 1) + C(cx + w - 0.5, cy + 6, 1.8, '#fff', 1);
    case 'hoops': return C(cx - w - 0.5, cy + 7, 3, 'none', 1.2) + C(cx + w + 0.5, cy + 7, 3, 'none', 1.2);
    case 'scar': return L(cx - ex - 4, ey + 5, cx - ex + 1, cy + h * 0.5, 1.3) + [0, 1, 2].map((i) => L(cx - ex - 5 + i * 1.8, ey + 7 + i * 3, cx - ex - 1.6 + i * 1.8, ey + 6 + i * 3, 0.9)).join('');
    case 'mole': return C(cx - ex + 1, cy + h * 0.45, 1.1);
    case 'freckles': return [[-1, 0], [-1.6, 1.4], [-0.6, 1.6], [1, 0], [1.6, 1.4], [0.6, 1.6]].map(([a, b]) => C(cx + a * w * 0.38, ey + 5 + b * 1.8, 0.6, '#555')).join('');
    case 'bandage': return `<g transform="rotate(-20 ${cx - ex} ${cy + 5})"><rect x="${f1(cx - ex - 5)}" y="${f1(cy + 3)}" width="10" height="4" fill="#fff" stroke="${INK}" stroke-width="1"/></g>`;
    case 'flower': return [0, 1, 2, 3, 4].map((i) => { const a = i * 1.256; return C(cx - w + 1 + Math.cos(a) * 2.6, cy - h * 0.55 + Math.sin(a) * 2.6, 2, '#fff', 1); }).join('') + C(cx - w + 1, cy - h * 0.55, 1.2);
    case 'toothpick': return L(cx - 3, my + 0.6, cx - 11, my - 1.6, 1.2);
    case 'wrinkles': return L(cx - ex - 6, ey + 1, cx - ex - 8, ey + 3, 0.8) + L(cx + ex + 6, ey + 1, cx + ex + 8, ey + 3, 0.8) + `<path d="M${cx - 5} ${ey - 10}h10M${cx - 4} ${ey - 12.4}h8" stroke="${INK}" stroke-width=".7"/>` + `<path d="M${cx - 7} ${cy + h * 0.38}q-2 4 0 7M${cx + 7} ${cy + h * 0.38}q2 4 0 7" stroke="${INK}" stroke-width=".8" fill="none"/>`;
    case 'goldtooth': return `<rect x="${cx + 1}" y="${my - 0.6}" width="2.6" height="2.6" fill="#b8b8b8" stroke="${INK}" stroke-width=".6"/>`;
    case 'collarup': return P(`M${cx - 16} 80L${cx - 13} 64L${cx - 6} 76Z`, '#b8b8b8', 1.6) + P(`M${cx + 16} 80L${cx + 13} 64L${cx + 6} 76Z`, '#b8b8b8', 1.6);
    case 'pearls': return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => C(38 + i * 3.4, 79 + Math.sin(i / 7 * Math.PI) * 5, 1.5, '#fff', 0.8)).join('');
    case 'medal': return L(57, 80, 59, 88, 2, '#787878') + C(59, 90, 2.6, '#fff', 1.2);
    case 'feather': return `<path d="M${cx + w * 0.6} ${cy - h * 0.6}Q${cx + w + 10} ${cy - h - 16} ${cx + w + 2} ${cy - h - 22}Q${cx + w + 2} ${cy - h - 8} ${cx + w * 0.4} ${cy - h * 0.62}Z" fill="#fff" stroke="${INK}" stroke-width="1.2"/>`;
    default: return '';
  }
}

// ---------- сборка ----------
const cache = new Map();
export function portrait(id) {
  if (cache.has(id)) return cache.get(id);
  const c = CAST[id];
  if (!c) return '';
  const [w, h, jaw] = c.face;
  const skin = SKIN[c.skin || 0];
  const hc = HAIR[c.hc || 'k'];
  const fhc = HAIR[c.fhc || c.hc || 'k'];
  const ey = cy - 1 + (c.eyeY || 0);
  const out = [];
  out.push(`<defs><clipPath id="sh${id}"><path d="${facePath(w, h, jaw)}"/></clipPath><clipPath id="sd${id}"><path d="M${f1(cx + w * 0.38)} 0L100 0L100 100L${f1(cx + w * 0.34)} 100Z"/></clipPath><pattern id="net" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0L3 3M3 0L0 3" stroke="${INK}" stroke-width=".4"/></pattern></defs>`);
  out.push(`<rect width="100" height="100" fill="${PAPER[c.bg || 0]}"/>`);
  if (c.bg === 2) out.push(`<path d="M0 100L0 60Q50 30 100 60L100 100Z" fill="#c9c9c9"/>`);
  out.push(hairBack(c.hair, w, h, hc));
  out.push(body(c.clothes, c.broad));
  out.push(P(`M${cx - 6} ${cy + h - 6}L${cx - 6} 79Q${cx} 82 ${cx + 6} 79L${cx + 6} ${cy + h - 6}`, skin, 1.8));
  out.push(`<ellipse cx="${cx - w}" cy="${cy + 2}" rx="3" ry="4.6" fill="${skin}" stroke="${INK}" stroke-width="1.6"/><ellipse cx="${cx + w}" cy="${cy + 2}" rx="3" ry="4.6" fill="${skin}" stroke="${INK}" stroke-width="1.6"/>`);
  out.push(P(facePath(w, h, jaw), skin, SW));
  out.push(hatch(id, w, h, c.skin === 2));
  if (c.extra?.includes('wrinkles')) out.push(extra('wrinkles', w, h, ey));
  out.push(eyes(c.eyes, w, ey));
  out.push(brows(c.brows, w, ey));
  out.push(nose(c.nose, ey, h));
  out.push(mouth(c.mouth, h));
  if (c.fh) out.push(facialHair(c.fh, w, h, fhc));
  out.push(hairFront(c.hair, w, h, hc));
  for (const e of c.extra || []) if (e !== 'wrinkles' && e !== 'feather') out.push(extra(e, w, h, ey));
  if (c.hat) out.push(hat(c.hat, w, h));
  if (c.extra?.includes('feather')) out.push(extra('feather', w, h, ey));
  const svg = out.join('');
  cache.set(id, svg);
  return svg;
}
export const roleOf = (id) => CAST[id]?.role || '';
// crop - крупный план лица для маленьких клеток поля
export function portraitSvg(id, cls = '', crop = false) {
  return `<svg class="pt ${cls}" viewBox="${crop ? '13 5 74 74' : '0 0 100 100'}" aria-hidden="true">${portrait(id)}</svg>`;
}
