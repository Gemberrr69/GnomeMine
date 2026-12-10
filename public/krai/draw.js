// «Хлебный край»: рисунок поля SVG и значки ресурсов. Координаты - в единицах стороны шестиугольника.
// Остров - плато с обрывом к морю, у каждой земли свой рельеф (поля бороздами, лес деревьями, горы со снегом),
// свет сверху слева: светлые грани сверху, тёмные снизу. Без свечений и градиентов - только плоские тона.
import { geo, DOTS } from './board.js';

export const LAND_COLOR = { field: '#d9b343', grove: '#3f7a3c', pit: '#c2673a', meadow: '#93bf5e', rocks: '#8a8f98', waste: '#dcc690' };
export const RES_COLOR = { grain: '#e2bd4c', wood: '#3f7a3c', clay: '#c2673a', wool: '#9fca68', ore: '#8a8f98' };
export const PCOL = ['#d6453d', '#2f6fd6', '#f08c1a', '#f2efe6', '#2a9d5c', '#8a4fd0'];
const f = (n) => Math.round(n * 1000) / 1000;
const INK = '#26302f';
const S3 = Math.sqrt(3);

// темнее/светлее цвет: k < 0 темнее, k > 0 светлее
export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
  const m = c.map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k));
  return '#' + m.map((v) => v.toString(16).padStart(2, '0')).join('');
}
const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
// углы шестиугольника (острый верх): 0 - верх, по часовой
const corner = (x, y, k, r = 1) => { const a = (-90 + 60 * k) * Math.PI / 180; return [x + r * Math.cos(a), y + r * Math.sin(a)]; };
const poly = (x, y, r = 1, dy = 0) => [0, 1, 2, 3, 4, 5].map((k) => corner(x, y + dy, k, r).map(f).join(',')).join(' ');

// значок ресурса в квадрате 24x24
export function resIcon(r, size = 22) {
  const c = RES_COLOR[r], s = `width="${size}" height="${size}" viewBox="0 0 24 24"`;
  const bg = `<rect x="1" y="2" width="22" height="21" rx="5" fill="${shade(c, -0.35)}"/><rect x="1" y="1" width="22" height="20" rx="5" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`;
  const g = {
    grain: '<path d="M12 18V6M12 8c-3-1-4-3-4-5 3 1 4 3 4 5zm0 0c3-1 4-3 4-5-3 1-4 3-4 5zm0 5c-3-1-4-3-4-5 3 1 4 3 4 5zm0 0c3-1 4-3 4-5-3 1-4 3-4 5z" fill="#fff3c4" stroke="#6b4f12" stroke-width="1.1"/>',
    wood: '<path d="M12 3l6 8h-3l4 5H5l4-5H6z" fill="#2c5a2b" stroke="#183418" stroke-width="1.1"/><path d="M12 3l-6 8h3l-4 5h7z" fill="#4d8a45"/><rect x="11" y="16" width="2" height="3" fill="#5b3a1e"/>',
    clay: '<g stroke="#5e2710" stroke-width="1.1"><rect x="4" y="5" width="7" height="5" fill="#e59a72"/><rect x="13" y="5" width="7" height="5" fill="#d98458"/><rect x="8" y="12" width="8" height="5" fill="#e59a72"/></g>',
    wool: '<g stroke="#4d6b2a" stroke-width="1.1"><circle cx="9" cy="11" r="4" fill="#fff"/><circle cx="15" cy="11" r="4" fill="#f1efe6"/><circle cx="12" cy="8" r="4" fill="#fff"/><circle cx="12" cy="14" r="3.5" fill="#f1efe6"/></g>',
    ore: '<path d="M4 17l5-10 4 4 3-6 4 12z" fill="#7d8592" stroke="#2f3540" stroke-width="1.1"/><path d="M9 7l-5 10h5zM16 5l-3 6 3 6z" fill="#c9ced6"/>',
  }[r] || '';
  return `<svg ${s}>${bg}${g}</svg>`;
}

// ---------- рельеф земель (координаты внутри шестиугольника с центром 0,0) ----------
const tree = (x, y, s, dark, light) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><ellipse cx=".03" cy=".5" rx=".32" ry=".09" fill="rgba(0,0,0,.22)"/><rect x="-.05" y=".28" width=".1" height=".22" fill="#5b3a1e"/><path d="M0-.55L.34 .02H.18L.4 .34H-.4L-.18 .02H-.34Z" fill="${dark}"/><path d="M0-.55L-.34 .02H-.18L-.4 .34H0Z" fill="${light}"/></g>`;
const mount = (x, y, s, snow) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><ellipse cx=".05" cy=".02" rx=".55" ry=".1" fill="rgba(0,0,0,.2)"/><path d="M-.5 0L-.05-.62L.5 0Z" fill="#5f6570"/><path d="M-.5 0L-.05-.62L.02 0Z" fill="#b3b8c0"/>${snow ? '<path d="M-.05-.62L-.2-.41L-.1-.44L-.03-.36L.05-.45L.12-.43Z" fill="#fbfbf6"/>' : ''}</g>`;
const sheep = (x, y, s, flip) => `<g transform="translate(${f(x)} ${f(y)}) scale(${flip ? -s : s} ${s})"><ellipse cx="0" cy=".2" rx=".26" ry=".06" fill="rgba(0,0,0,.18)"/><rect x="-.14" y=".04" width=".04" height=".14" fill="#2d2a33"/><rect x=".08" y=".04" width=".04" height=".14" fill="#2d2a33"/><ellipse cx="0" cy="0" rx=".2" ry=".13" fill="#f6f3ea" stroke="#5b6b3a" stroke-width=".025"/><ellipse cx=".2" cy="-.05" rx=".07" ry=".06" fill="#2d2a33"/></g>`;
const sheaf = (x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><ellipse cx=".03" cy=".2" rx=".2" ry=".05" fill="rgba(0,0,0,.2)"/><path d="M-.14 .18L-.05-.2L.05-.2L.14 .18Z" fill="#f0d27a" stroke="#8a6a1c" stroke-width=".03"/><path d="M-.12-.04H.12" stroke="#8a6a1c" stroke-width=".04"/></g>`;
const bricks = (x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})" stroke="#5e2710" stroke-width=".025"><ellipse cx=".02" cy=".15" rx=".24" ry=".05" fill="rgba(0,0,0,.2)"/><rect x="-.2" y="0" width=".19" height=".12" fill="#e59a72"/><rect x=".01" y="0" width=".19" height=".12" fill="#d07a4e"/><rect x="-.1" y="-.12" width=".19" height=".12" fill="#e59a72"/></g>`;

function relief(land, i, r) {
  const out = [], spots = [[-0.45, -0.42], [0.42, -0.45], [-0.62, 0.05], [0.6, 0.02], [-0.38, 0.5], [0.4, 0.5], [0, -0.62], [0.05, 0.66]];
  const pick = (n) => { const s = spots.slice(); for (let k = s.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [s[k], s[j]] = [s[j], s[k]]; } return s.slice(0, n); };
  if (land === 'field') {
    for (let k = -4; k <= 4; k++) out.push(`<path d="M${f(-1 + k * 0.24)} 1L${f(0.6 + k * 0.24)} -1" stroke="${k % 2 ? '#c49b31' : '#ecd078'}" stroke-width=".1"/>`);
    for (const [x, y] of pick(3)) out.push(sheaf(x, y, 0.9));
  } else if (land === 'grove') {
    for (let k = 0; k < 10; k++) { const a = r() * 6.28, d = 0.5 + r() * 0.25; out.push(`<circle cx="${f(Math.cos(a) * d)}" cy="${f(Math.sin(a) * d)}" r=".05" fill="#336a31"/>`); }
    const ts = spots.slice().sort((a, b) => a[1] - b[1]);
    for (const [x, y] of ts) if (r() < 0.85) out.push(tree(x + (r() - 0.5) * 0.08, y - 0.08, 0.36 + r() * 0.08, '#24502a', '#4f9447'));
  } else if (land === 'pit') {
    for (const [ry, c] of [[0.75, '#a9552e'], [0.55, '#d27b4c'], [0.35, '#a9552e']]) out.push(`<path d="M${f(-ry)} ${f(-0.15 + ry * 0.3)}Q0 ${f(-0.15 - ry * 0.55)} ${f(ry)} ${f(-0.15 + ry * 0.3)}" fill="none" stroke="${c}" stroke-width=".07"/>`);
    for (const [x, y] of pick(2)) out.push(bricks(x, y, 1));
  } else if (land === 'meadow') {
    for (let k = 0; k < 14; k++) { const x = (r() - 0.5) * 1.4, y = (r() - 0.5) * 1.3; if (Math.hypot(x, y) < 0.42) continue; out.push(`<path d="M${f(x - 0.04)} ${f(y)}L${f(x)} ${f(y - 0.07)}L${f(x + 0.04)} ${f(y)}" fill="none" stroke="#6d9a3d" stroke-width=".025"/>`); }
    out.push('<path d="M-.72 .38L-.3 .62" stroke="#8a6a3a" stroke-width=".03"/><path d="M-.66 .36v.1M-.52 .44v.1M-.38 .52v.1" stroke="#8a6a3a" stroke-width=".03"/>');
    pick(3).forEach(([x, y], k) => out.push(sheep(x, y, 0.75, k % 2)));
  } else if (land === 'rocks') {
    out.push(mount(-0.38, -0.2, 0.75, true), mount(0.4, -0.28, 0.62, true), mount(0.02, 0.72, 0.5, false), mount(-0.58, 0.58, 0.38, false));
  } else if (land === 'waste') {
    for (const [y, w] of [[-0.45, 0.6], [0.45, 0.7], [0.62, 0.4]]) out.push(`<path d="M${f(-w)} ${f(y)}q${f(w / 2)} -.16 ${f(w)} 0t${f(w)} 0" fill="none" stroke="#b89b5c" stroke-width=".05"/>`);
    out.push('<path d="M.5 -.15v-.25M.5 -.3l.1-.08M.5 -.24l-.08-.06" stroke="#7a6a3a" stroke-width=".04" fill="none"/><circle cx="-.55" cy=".1" r=".06" fill="#a89268"/><circle cx="-.46" cy=".14" r=".04" fill="#a89268"/>');
  }
  return out.join('');
}

// фигурки
const house = (x, y, col, city) => {
  const d = shade(col, -0.3), dd = shade(col, -0.5);
  if (!city) return `<g transform="translate(${f(x)} ${f(y - 0.02)})" stroke="${INK}" stroke-width=".035" stroke-linejoin="round"><ellipse cx=".04" cy=".17" rx=".26" ry=".07" fill="rgba(0,0,0,.3)" stroke="none"/><path d="M.12-.03L.22-.1V.08L.12 .15Z" fill="${d}"/><path d="M-.02-.18L.08-.25L.22-.1L.12-.03Z" fill="${dd}"/><path d="M-.16 .15V-.03L-.02-.18L.12-.03V.15Z" fill="${col}"/></g>`;
  return `<g transform="translate(${f(x)} ${f(y - 0.03)})" stroke="${INK}" stroke-width=".035" stroke-linejoin="round"><ellipse cx=".05" cy=".2" rx=".36" ry=".08" fill="rgba(0,0,0,.3)" stroke="none"/><path d="M.26 .02L.34-.04V.12L.26 .18Z" fill="${d}"/><path d="M-.3 .18V.02H.26V.18Z" fill="${col}"/><path d="M-.3 .02L-.22-.04H.34L.26 .02Z" fill="${dd}"/><path d="M-.06-.12L.02-.18V.02H-.06Z" fill="${d}"/><path d="M-.24 .02V-.12L-.15-.28L-.06-.12V.02Z" fill="${col}"/><path d="M-.15-.28L-.07-.34L.02-.18L-.06-.12Z" fill="${dd}"/></g>`;
};
const raider = (x, y) => `<g transform="translate(${f(x)} ${f(y)}) scale(1.35)" stroke="${INK}" stroke-width=".035" stroke-linejoin="round"><ellipse cx=".02" cy=".25" rx=".24" ry=".06" fill="rgba(0,0,0,.35)" stroke="none"/><line x1=".13" y1="-.02" x2=".27" y2="-.26" stroke-width=".07" stroke-linecap="round"/><path d="M-.19 .24C-.19 .02-.13-.1 0-.1S.19 .02 .19 .24Z" fill="#2d2a33"/><path d="M0-.1C.13-.1.19 .02.19 .24H0Z" fill="#1c1a21" stroke="none"/><path d="M-.11-.13C-.11-.3.11-.3.11-.13C.11-.03-.11-.03-.11-.13Z" fill="#2d2a33"/><circle cx="-.035" cy="-.15" r=".018" fill="#f2c230" stroke="none"/><circle cx=".035" cy="-.15" r=".018" fill="#f2c230" stroke="none"/></g>`;

export function viewBox(size, m = 0.95) { const b = geo(size).box; return [b.minX - m, b.minY - m, b.maxX - b.minX + 2 * m, b.maxY - b.minY + 2 * m]; }

// o: { map, vert, road, colorOf(pid), hi: {kind:'settle'|'city'|'road'|'hex', ids:[]}, sel }
export function boardSVG(o) {
  const g = geo(o.map.size), out = [], b = g.box;
  // море с волнами
  out.push(`<defs><pattern id="kw" width="1.6" height="1" patternUnits="userSpaceOnUse"><path d="M.1 .35q.2-.14 .4 0M.9 .85q.2-.14 .4 0" fill="none" stroke="rgba(255,255,255,.13)" stroke-width=".04"/></pattern></defs>`);
  out.push(`<rect x="${b.minX - 30}" y="${b.minY - 30}" width="${b.maxX - b.minX + 60}" height="${b.maxY - b.minY + 60}" fill="#2f6684"/><rect x="${b.minX - 30}" y="${b.minY - 30}" width="${b.maxX - b.minX + 60}" height="${b.maxY - b.minY + 60}" fill="url(#kw)"/>`);
  // мелководье и пляж вокруг острова
  for (const h of g.hexes) out.push(`<polygon points="${poly(h.x, h.y + 0.12, 1.42)}" fill="#3f86a3"/>`);
  for (const h of g.hexes) out.push(`<polygon points="${poly(h.x, h.y + 0.1, 1.17)}" fill="#e6d3a0"/>`);
  // обрыв (видно только у берега)
  for (const h of g.hexes) out.push(`<polygon points="${poly(h.x, h.y + 0.13, 1.02)}" fill="#7a6141"/>`);
  // порты: деревянные причалы под землёй
  for (const pt of o.map.ports) {
    const e = g.edges[pt.edge], h = g.hexes[e.hexes[0]];
    let dx = e.x - h.x, dy = e.y - h.y; const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    for (const v of [g.verts[e.a], g.verts[e.b]]) {
      const mx = v.x + (e.x - v.x) * 0.3, my = v.y + (e.y - v.y) * 0.3;
      out.push(`<line x1="${f(mx)}" y1="${f(my)}" x2="${f(mx + dx * 0.62)}" y2="${f(my + dy * 0.62)}" stroke="#5b3a1e" stroke-width=".13" stroke-linecap="round"/><line x1="${f(mx)}" y1="${f(my)}" x2="${f(mx + dx * 0.62)}" y2="${f(my + dy * 0.62)}" stroke="#a07648" stroke-width=".07" stroke-linecap="round"/>`);
    }
  }
  // земли
  g.hexes.forEach((h, i) => {
    const t = o.map.hexes[i], base = LAND_COLOR[t.land];
    const top = [0, 1, 2, 3, 4, 5].map((k) => corner(h.x, h.y, k, 0.97));
    const pts = top.map((p) => p.map(f).join(',')).join(' ');
    out.push(`<clipPath id="kc${i}"><polygon points="${pts}"/></clipPath>`);
    out.push(`<polygon points="${pts}" fill="${base}"/>`);
    out.push(`<g clip-path="url(#kc${i})"><g transform="translate(${f(h.x)} ${f(h.y)})">${relief(t.land, i, rng(i * 7919 + t.land.length * 31 + (t.num || 0)))}</g></g>`);
    const line = (ks) => ks.map((k) => top[k].map(f).join(',')).join(' ');
    out.push(`<polyline points="${line([4, 5, 0, 1])}" fill="none" stroke="${shade(base, 0.35)}" stroke-width=".05" stroke-linejoin="round"/>`);
    out.push(`<polyline points="${line([1, 2, 3, 4])}" fill="none" stroke="${shade(base, -0.35)}" stroke-width=".05" stroke-linejoin="round"/>`);
    if (t.num) {
      const red = t.num === 6 || t.num === 8, d = DOTS[t.num];
      out.push(`<circle cx="${f(h.x + 0.03)}" cy="${f(h.y + 0.13)}" r=".33" fill="rgba(0,0,0,.3)"/><circle cx="${f(h.x)}" cy="${f(h.y + 0.08)}" r=".33" fill="#f6ecd2" stroke="#7a5a2a" stroke-width=".035"/><circle cx="${f(h.x)}" cy="${f(h.y + 0.08)}" r=".27" fill="none" stroke="#e2d2a8" stroke-width=".02"/>`);
      out.push(`<text x="${f(h.x)}" y="${f(h.y + 0.16)}" font-size="${red ? 0.31 : 0.27}" font-weight="800" text-anchor="middle" fill="${red ? '#c0392b' : INK}" font-family="Rubik, sans-serif">${t.num}</text>`);
      for (let k = 0; k < d; k++) out.push(`<circle cx="${f(h.x + (k - (d - 1) / 2) * 0.072)}" cy="${f(h.y + 0.28)}" r=".024" fill="${red ? '#c0392b' : INK}"/>`);
    }
  });
  // знаки портов
  for (const pt of o.map.ports) {
    const e = g.edges[pt.edge], h = g.hexes[e.hexes[0]];
    let dx = e.x - h.x, dy = e.y - h.y; const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    const px = e.x + dx * 0.78, py = e.y + dy * 0.78, any = pt.kind === 'any';
    out.push(`<g transform="translate(${f(px)} ${f(py)})"><circle cx=".03" cy=".05" r=".28" fill="rgba(0,0,0,.3)"/><circle r=".28" fill="${any ? '#f6ecd2' : RES_COLOR[pt.kind]}" stroke="${INK}" stroke-width=".035"/><text y=".075" font-size=".2" font-weight="800" text-anchor="middle" fill="${any ? INK : '#fff'}" stroke="${any ? 'none' : INK}" stroke-width=".02" paint-order="stroke" font-family="Rubik, sans-serif">${any ? '3:1' : '2:1'}</text></g>`);
  }
  // подсветка земель для Налётчика
  if (o.hi?.kind === 'hex') for (const i of o.hi.ids) {
    const h = g.hexes[i], sel = o.sel === i;
    out.push(`<polygon points="${poly(h.x, h.y, 0.9)}" fill="${sel ? 'rgba(20,30,25,.35)' : 'rgba(255,255,255,.12)'}" stroke="${sel ? '#fff' : '#fbf4e2'}" stroke-width="${sel ? 0.1 : 0.05}" stroke-dasharray="${sel ? '' : '.15 .1'}"/>`);
  }
  // дороги
  for (const [e, pid] of Object.entries(o.road || {})) {
    const ed = g.edges[e], a = g.verts[ed.a], bb = g.verts[ed.b], k = 0.17, col = o.colorOf(pid);
    const x1 = a.x + (bb.x - a.x) * k, y1 = a.y + (bb.y - a.y) * k, x2 = bb.x - (bb.x - a.x) * k, y2 = bb.y - (bb.y - a.y) * k;
    const L = (dx, dy, c, w) => `<line x1="${f(x1 + dx)}" y1="${f(y1 + dy)}" x2="${f(x2 + dx)}" y2="${f(y2 + dy)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
    out.push(L(0.02, 0.06, 'rgba(0,0,0,.3)', 0.2) + L(0, 0.03, shade(col, -0.45), 0.19) + L(0, 0, INK, 0.19) + L(0, 0, col, 0.12) + L(-0.01, -0.025, shade(col, 0.35), 0.035));
  }
  // постройки сверху вниз, чтобы ближние перекрывали дальние
  for (const [v, bd] of Object.entries(o.vert || {}).sort((a, c) => g.verts[a[0]].y - g.verts[c[0]].y)) { const p = g.verts[v]; out.push(house(p.x, p.y, o.colorOf(bd.o), bd.c)); }
  // Налётчик
  const rh = g.hexes[o.map.robber]; out.push(raider(rh.x + 0.42, rh.y - 0.28));
  // доступные места
  if (o.hi && o.hi.kind !== 'hex') {
    for (const id of o.hi.ids) {
      const p = o.hi.kind === 'road' ? g.edges[id] : g.verts[id], sel = o.sel === id;
      const r = o.hi.kind === 'road' ? 0.12 : 0.16;
      out.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(sel ? r + 0.08 : r)}" fill="${sel ? '#2f5d3a' : '#fffdf6'}" stroke="${sel ? '#fff' : INK}" stroke-width=".045"/>`);
      if (!sel) out.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(r * 0.4)}" fill="#2f5d3a"/>`);
    }
  }
  return out.join('');
}
