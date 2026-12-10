// «Хлебный край»: рисунок поля SVG и значки ресурсов. Координаты - в единицах стороны шестиугольника.
import { geo, DOTS } from './board.js';

export const LAND_COLOR = { field: '#e8c25a', grove: '#4c8a4a', pit: '#c46a3f', meadow: '#a9cf6e', rocks: '#8d95a2', waste: '#e2d3ad' };
export const RES_COLOR = { grain: '#e8c25a', wood: '#4c8a4a', clay: '#c46a3f', wool: '#a9cf6e', ore: '#8d95a2' };
export const PCOL = ['#d6453d', '#2f6fd6', '#f08c1a', '#f7f7f2', '#2a9d5c', '#8a4fd0'];
const f = (n) => Math.round(n * 1000) / 1000;
const INK = '#26302f';

// значок ресурса в квадрате 24x24
export function resIcon(r, size = 22) {
  const c = RES_COLOR[r], s = `width="${size}" height="${size}" viewBox="0 0 24 24"`;
  const bg = `<rect x="1" y="1" width="22" height="22" rx="5" fill="${c}" stroke="${INK}" stroke-width="1.5"/>`;
  const g = {
    grain: '<path d="M12 20V7M12 9c-3-1-4-3-4-5 3 1 4 3 4 5zm0 0c3-1 4-3 4-5-3 1-4 3-4 5zm0 5c-3-1-4-3-4-5 3 1 4 3 4 5zm0 0c3-1 4-3 4-5-3 1-4 3-4 5z" fill="#fff6d8" stroke="#6b4f12" stroke-width="1.2"/>',
    wood: '<path d="M12 4l6 9h-3l4 5H5l4-5H6z" fill="#2c5a2b" stroke="#183418" stroke-width="1.2"/><rect x="11" y="18" width="2" height="3" fill="#5b3a1e"/>',
    clay: '<g fill="#e7a07a" stroke="#6e2f15" stroke-width="1.2"><rect x="4" y="6" width="7" height="5"/><rect x="13" y="6" width="7" height="5"/><rect x="8" y="13" width="8" height="5"/></g>',
    wool: '<g fill="#fff" stroke="#4d6b2a" stroke-width="1.2"><circle cx="9" cy="12" r="4"/><circle cx="15" cy="12" r="4"/><circle cx="12" cy="9" r="4"/><circle cx="12" cy="15" r="3.5"/></g>',
    ore: '<path d="M5 17l4-9 4 3 3-5 3 11z" fill="#d6dbe3" stroke="#2f3540" stroke-width="1.2"/>',
  }[r] || '';
  return `<svg ${s}>${bg}${g}</svg>`;
}
const glyph = (land, x, y) => {
  const t = `translate(${f(x)} ${f(y)}) scale(0.022)`;
  const g = {
    field: '<path d="M0 10V-8M0-5c-5-2-7-5-7-9 5 2 7 5 7 9zm0 0c5-2 7-5 7-9-5 2-7 5-7 9z" fill="none" stroke="#8a6a1c" stroke-width="2.4"/>',
    grove: '<path d="M0-12l8 12h-4l5 7h-18l5-7h-4z" fill="#2c5a2b"/>',
    pit: '<g fill="#8f4424"><rect x="-10" y="-6" width="9" height="6"/><rect x="1" y="-6" width="9" height="6"/><rect x="-5" y="2" width="10" height="6"/></g>',
    meadow: '<g fill="#fff" stroke="#55732f" stroke-width="1.6"><circle cx="-4" cy="0" r="5"/><circle cx="4" cy="0" r="5"/><circle cx="0" cy="-4" r="5"/></g>',
    rocks: '<path d="M-11 7l6-13 5 4 4-7 7 16z" fill="#5c6370"/>',
    waste: '<path d="M-10 6c4-6 8-6 10-2s6 4 10-2" fill="none" stroke="#a8946a" stroke-width="2.4"/>',
  }[land];
  return g ? `<g transform="${t}">${g}</g>` : '';
};
const house = (x, y, col, city) => city
  ? `<path transform="translate(${f(x)} ${f(y)})" d="M-.3 .2V-.12L-.12-.28.06-.12V-.05H.3V.2Z" fill="${col}" stroke="${INK}" stroke-width=".05" stroke-linejoin="round"/>`
  : `<path transform="translate(${f(x)} ${f(y)})" d="M-.17 .15V-.05L0-.2.17-.05V.15Z" fill="${col}" stroke="${INK}" stroke-width=".05" stroke-linejoin="round"/>`;
const storm = (x, y) => `<g transform="translate(${f(x)} ${f(y)})"><g fill="#3a4450" stroke="${INK}" stroke-width=".03"><circle cx="-.14" cy=".02" r=".14"/><circle cx=".12" cy=".0" r=".16"/><circle cx="0" cy="-.1" r=".16"/><rect x="-.26" y=".0" width=".5" height=".14" rx=".07"/></g><path d="M.02 .12L-.06 .3H.04L-.02 .44" fill="none" stroke="#f2c230" stroke-width=".05"/></g>`;

export function viewBox(size, m = 0.95) { const b = geo(size).box; return [b.minX - m, b.minY - m, b.maxX - b.minX + 2 * m, b.maxY - b.minY + 2 * m]; }

// o: { map, vert, road, colorOf(pid), hi: {kind:'settle'|'city'|'road'|'hex', ids:[]}, sel, hint:boolean }
export function boardSVG(o) {
  const g = geo(o.map.size), out = [];
  // земли
  g.hexes.forEach((h, i) => {
    const t = o.map.hexes[i], pts = h.corners.map((v) => `${f(g.verts[v].x)},${f(g.verts[v].y)}`).join(' ');
    out.push(`<polygon points="${pts}" fill="${LAND_COLOR[t.land]}" stroke="#f3ead4" stroke-width=".06"/>`);
    out.push(glyph(t.land, h.x, t.num ? h.y - 0.55 : h.y));
    if (t.num) {
      const red = t.num === 6 || t.num === 8, d = DOTS[t.num];
      out.push(`<circle cx="${f(h.x)}" cy="${f(h.y + 0.08)}" r=".34" fill="#fbf4e2" stroke="${INK}" stroke-width=".03"/>`);
      out.push(`<text x="${f(h.x)}" y="${f(h.y + 0.15)}" font-size="${red ? 0.32 : 0.28}" font-weight="700" text-anchor="middle" fill="${red ? '#c8432f' : INK}" font-family="Rubik, sans-serif">${t.num}</text>`);
      for (let k = 0; k < d; k++) out.push(`<circle cx="${f(h.x + (k - (d - 1) / 2) * 0.075)}" cy="${f(h.y + 0.29)}" r=".025" fill="${red ? '#c8432f' : INK}"/>`);
    }
  });
  // порты
  for (const pt of o.map.ports) {
    const e = g.edges[pt.edge], h = g.hexes[e.hexes[0]];
    let dx = e.x - h.x, dy = e.y - h.y; const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    const px = e.x + dx * 0.55, py = e.y + dy * 0.55, a = g.verts[e.a], b = g.verts[e.b];
    out.push(`<path d="M${f(a.x)} ${f(a.y)}L${f(px)} ${f(py)}L${f(b.x)} ${f(b.y)}" fill="none" stroke="#e9dcb8" stroke-width=".07" stroke-dasharray=".1 .06"/>`);
    out.push(`<circle cx="${f(px)}" cy="${f(py)}" r=".27" fill="${pt.kind === 'any' ? '#fbf4e2' : RES_COLOR[pt.kind]}" stroke="${INK}" stroke-width=".03"/>`);
    out.push(`<text x="${f(px)}" y="${f(py + 0.08)}" font-size=".21" font-weight="700" text-anchor="middle" fill="${INK}" font-family="Rubik, sans-serif">${pt.kind === 'any' ? '3:1' : '2:1'}</text>`);
  }
  // Буря
  const rh = g.hexes[o.map.robber]; out.push(storm(rh.x + 0.38, rh.y - 0.32));
  // подсветка земель для Бури
  if (o.hi?.kind === 'hex') for (const i of o.hi.ids) {
    const h = g.hexes[i], pts = h.corners.map((v) => `${f(g.verts[v].x)},${f(g.verts[v].y)}`).join(' ');
    out.push(`<polygon points="${pts}" fill="${o.sel === i ? 'rgba(47,93,58,.45)' : 'rgba(255,255,255,.18)'}" stroke="${o.sel === i ? '#fff' : '#fbf4e2'}" stroke-width="${o.sel === i ? 0.09 : 0.05}" data-h="${i}"/>`);
  }
  // дороги
  for (const [e, pid] of Object.entries(o.road || {})) {
    const ed = g.edges[e], a = g.verts[ed.a], b = g.verts[ed.b], k = 0.16;
    const x1 = a.x + (b.x - a.x) * k, y1 = a.y + (b.y - a.y) * k, x2 = b.x - (b.x - a.x) * k, y2 = b.y - (b.y - a.y) * k;
    out.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${INK}" stroke-width=".2" stroke-linecap="round"/><line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${o.colorOf(pid)}" stroke-width=".12" stroke-linecap="round"/>`);
  }
  // постройки
  for (const [v, b] of Object.entries(o.vert || {})) { const p = g.verts[v]; out.push(house(p.x, p.y, o.colorOf(b.o), b.c)); }
  // доступные места
  if (o.hi && o.hi.kind !== 'hex') {
    for (const id of o.hi.ids) {
      const p = o.hi.kind === 'road' ? g.edges[id] : g.verts[id], sel = o.sel === id;
      const r = o.hi.kind === 'road' ? 0.11 : 0.15;
      out.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${sel ? r + 0.07 : r}" fill="${sel ? '#2f5d3a' : '#fff'}" stroke="${sel ? '#fff' : INK}" stroke-width=".04" opacity="${sel ? 1 : 0.92}"/>`);
      if (o.hint && o.hi.kind === 'settle') {
        const s = g.verts[id].hexes.reduce((a, h) => a + (DOTS[o.map.hexes[h].num] || 0), 0);
        out.push(`<text x="${f(p.x)}" y="${f(p.y + 0.055)}" font-size=".15" font-weight="700" text-anchor="middle" fill="${sel ? '#fff' : INK}" font-family="Rubik, sans-serif" pointer-events="none">${s}</text>`);
      }
    }
    // зоны нажатия с запасом (поверх всего, прозрачные)
    for (const id of o.hi.ids) {
      const p = o.hi.kind === 'road' ? g.edges[id] : g.verts[id];
      out.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${o.hi.kind === 'road' ? 0.36 : 0.44}" fill="transparent" data-${o.hi.kind === 'road' ? 'e' : 'v'}="${id}"/>`);
    }
  }
  return out.join('');
}
