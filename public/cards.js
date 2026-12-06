// Отрисовка карт в SVG. Все рисунки свои; эмодзи не используются.
import { CARDS, N, E, S, W, openOf } from './shared/rules.js';

let UID = 0;
// геометрия текущей карты: H=90 (обычная) или 60 (квадратная, «Глубины»)
let H = 90, CX = 30, CY = 45;
function setGeom(square) { H = square ? 60 : 90; CY = H / 2; }

// детерминированный генератор от seed
function rng(seed) {
  let a = (Math.abs(seed | 0) * 2654435761 + 1013904223) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f1 = (n) => +n.toFixed(1);

// ---------- рамка ----------
function frame(inner, { bg = '#6e4a2c', border = '#2a1a0e', edge = '#a7794a', edgeOp = .55, edgeW = .8 } = {}) {
  const id = 'gmc' + (++UID);
  return `<svg viewBox="0 0 60 ${H}" xmlns="http://www.w3.org/2000/svg" class="card-svg${H === 60 ? ' sq' : ''}">` +
    `<defs><clipPath id="${id}"><rect x="1.6" y="1.6" width="56.8" height="${H - 3.2}" rx="3.4"/></clipPath></defs>` +
    `<rect width="60" height="${H}" rx="4.6" fill="${border}"/>` +
    `<g clip-path="url(#${id})"><rect width="60" height="${H}" fill="${bg}"/>${inner}</g>` +
    `<rect x="1.6" y="1.6" width="56.8" height="${H - 3.2}" rx="3.4" fill="none" stroke="${edge}" stroke-opacity="${edgeOp}" stroke-width="${edgeW}"/>` +
    `</svg>`;
}

// ---------- порода ----------
const ROCK_TONES = [
  ['#6f4b2d', '#7b5534', '#624127', '#5e3f25'],
  ['#6a472b', '#77533a', '#5a3b22', '#82603e'],
  ['#73502f', '#684528', '#7f5b37', '#5c3d23'],
];
function rock(seed, tint = null) {
  const r = rng(seed);
  const tones = ROCK_TONES[Math.floor(r() * ROCK_TONES.length)];
  let out = `<rect width="60" height="${H}" fill="${tint || tones[0]}"/>`;
  // пласты
  let y = -4 + r() * 6;
  let i = 0;
  while (y < H + 2) {
    const h = 9 + r() * 10;
    const a = f1(y + (r() - .5) * 4), b = f1(y + (r() - .5) * 5), c = f1(y + (r() - .5) * 4);
    const col = i % 2 ? tones[1] : (r() > .5 ? tones[3] : tones[1]);
    out += `<path d="M0 ${a} Q15 ${f1(a - 3 + r() * 6)} 30 ${b} T60 ${c} V${f1(c + h)} Q45 ${f1(c + h + (r() - .5) * 5)} 30 ${f1(b + h)} T0 ${f1(a + h)}Z" fill="${col}" opacity="${f1(.45 + r() * .35)}"/>`;
    // тонкая линия границы пласта
    out += `<path d="M0 ${a} Q15 ${f1(a - 2 + r() * 4)} 30 ${b} T60 ${c}" fill="none" stroke="#3a2412" stroke-opacity=".35" stroke-width=".5"/>`;
    y += h; i++;
  }
  // камешки
  for (let k = 0; k < 14; k++) {
    const x = f1(3 + r() * 54), yy = f1(3 + r() * (H - 6)), rx = f1(.6 + r() * 1.8), ry = f1(rx * (.6 + r() * .4));
    const light = r() > .55;
    out += `<ellipse cx="${x}" cy="${yy}" rx="${rx}" ry="${ry}" fill="${light ? '#a07a52' : '#3f2816'}" opacity="${light ? .55 : .5}"/>`;
  }
  // крошечные искры минералов
  for (let k = 0; k < 3; k++) out += `<circle cx="${f1(4 + r() * 52)}" cy="${f1(4 + r() * (H - 8))}" r=".5" fill="#e8d3a8" opacity=".6"/>`;
  return out;
}

// ---------- туннели ----------
const edgeOf = () => ({ [N]: [30, 0], [S]: [30, H], [E]: [60, CY], [W]: [0, CY] });
const stubOf = () => (H === 90
  ? { [N]: [30, 23], [S]: [30, 67], [E]: [44, 45], [W]: [16, 45] }
  : { [N]: [30, 16], [S]: [30, 44], [E]: [44, 30], [W]: [16, 30] });
const DIRS4 = [N, E, S, W];

function timber(b) {
  // крепь: поперечная балка с двумя стойками у входа в туннель
  const wood = '#8a5a2e', dark = '#2e1a0a', grain = '#b07a44';
  const post = (x, y) => `<rect x="${x}" y="${y}" width="3.6" height="3.6" rx=".5" fill="#5e3b1b" stroke="${dark}" stroke-width=".6"/>`;
  if (b === N || b === S) {
    const y = b === N ? 6.4 : H - 8.9;
    return post(18.1, y - .3) + post(38.3, y - .3) +
      `<path d="M19 ${y + .4}h22l-.4 2.5H19.3z" fill="${wood}" stroke="${dark}" stroke-width=".6" stroke-linejoin="round"/>` +
      `<path d="M20.5 ${y + 1.4}h7.5M31 ${y + 1.6}h8" stroke="${grain}" stroke-width=".45"/>`;
  }
  const x = b === W ? 6.4 : 51.1;
  const o = CY - 45;
  return post(x - .3, 37.9 + o) + post(x - .3, 48.5 + o) +
    `<path d="M${x + .4} ${38.8 + o}v12.6l2.5-.3V${39.1 + o}z" fill="${wood}" stroke="${dark}" stroke-width=".6" stroke-linejoin="round"/>` +
    `<path d="M${x + 1.4} ${40.2 + o}v4.4M${x + 1.6} ${46.4 + o}v3.6" stroke="${grain}" stroke-width=".45"/>`;
}

function rubble(cx, cy, s, r) {
  // куча валунов
  let out = '';
  const stones = [[-5, 2, 5.2], [4.5, 2.5, 4.8], [-.5, -3, 5], [6, -3.5, 3.2], [-6.5, -3, 3], [0, 5.5, 3.6]];
  for (const [dx, dy, rad] of stones) {
    const pts = [];
    const n = 6;
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2 + r() * .5;
      const rr = rad * (.75 + r() * .3) * s;
      pts.push(f1(cx + dx * s + Math.cos(ang) * rr) + ',' + f1(cy + dy * s + Math.sin(ang) * rr * .85));
    }
    const shade = ['#8f8579', '#7c7268', '#a0968a', '#6e655c'][Math.floor(r() * 4)];
    out += `<polygon points="${pts.join(' ')}" fill="${shade}" stroke="#2a221c" stroke-width=".8" stroke-linejoin="round"/>`;
    out += `<path d="M${f1(cx + dx * s - rad * s * .35)} ${f1(cy + dy * s - rad * s * .3)}l${f1(rad * s * .45)} ${f1(-rad * s * .15)}" stroke="#d6cdbf" stroke-width=".7" stroke-linecap="round" opacity=".7"/>`;
  }
  return out;
}

function tunnels(open, conn, seed, { hub = true } = {}) {
  const r = rng(seed * 7 + 3);
  const EDGE = edgeOf(), STUB = stubOf();
  const segs = [];
  for (const b of DIRS4) if (open & b) segs.push([b, EDGE[b], conn ? [CX, CY] : STUB[b]]);
  const lines = segs.map(([, [ex, ey], [sx, sy]]) => `<line x1="${ex}" y1="${ey}" x2="${sx}" y2="${sy}"/>`).join('');
  const showHub = conn && hub && open;
  let out = `<g stroke="#2a1809" stroke-width="21" stroke-linecap="round" opacity=".92">${lines}</g>`;
  if (showHub) out += `<circle cx="${CX}" cy="${CY}" r="10.8" fill="#2a1809" opacity=".92"/>`;
  out += `<g stroke="#4a2e16" stroke-width="18" stroke-linecap="round">${lines}</g>`;
  if (showHub) out += `<circle cx="${CX}" cy="${CY}" r="9.2" fill="#4a2e16"/>`;
  out += `<g stroke="#b88a56" stroke-width="14.5" stroke-linecap="round">${lines}</g>`;
  if (showHub) out += `<circle cx="${CX}" cy="${CY}" r="7.4" fill="#b88a56"/>`;
  out += `<g stroke="#d0a571" stroke-width="8" stroke-linecap="round" opacity=".7">${lines}</g>`;
  if (showHub) out += `<circle cx="${CX}" cy="${CY}" r="4.6" fill="#d0a571" opacity=".7"/>`;
  // неровные стены: выступы породы и галька на полу
  for (const [b, [ex, ey], [sx, sy]] of segs) {
    const vertical = ex === sx;
    for (let k = 0; k < 4; k++) {
      const t = .22 + r() * .55;
      const side = k % 2 ? 1 : -1;
      const px = ex + (sx - ex) * t + (vertical ? side * 7.2 : 0);
      const py = ey + (sy - ey) * t + (vertical ? 0 : side * 7.2);
      out += `<ellipse cx="${f1(px)}" cy="${f1(py)}" rx="${f1(vertical ? 1.6 + r() * 1.2 : 2.4 + r() * 2)}" ry="${f1(vertical ? 2.4 + r() * 2 : 1.6 + r() * 1.2)}" fill="#4a2e16"/>`;
    }
    for (let k = 0; k < 3; k++) {
      const t = .15 + r() * .7;
      const px = ex + (sx - ex) * t + (vertical ? (r() - .5) * 9 : 0);
      const py = ey + (sy - ey) * t + (vertical ? 0 : (r() - .5) * 9);
      out += `<circle cx="${f1(px)}" cy="${f1(py)}" r="${f1(.45 + r() * .6)}" fill="#6e4b2a" opacity=".8"/>`;
    }
    // колея от вагонеток
    if (conn) {
      const o = 2.2;
      out += vertical
        ? `<path d="M${ex - o} ${ey}V${sy}M${ex + o} ${ey}V${sy}" stroke="#8a6238" stroke-width=".5" stroke-dasharray="3 2" opacity=".7"/>`
        : `<path d="M${ex} ${ey - o}H${sx}M${ex} ${ey + o}H${sx}" stroke="#8a6238" stroke-width=".5" stroke-dasharray="3 2" opacity=".7"/>`;
    }
  }
  for (const [b] of segs) out += timber(b);
  return out;
}

// ---------- рисунки (локальные координаты около 0,0; размер ~40) ----------
function pickaxe(broken = false) {
  let handle;
  if (!broken) {
    handle = `<line x1="-15" y1="17" x2="9.5" y2="-9.5" stroke="#3a210d" stroke-width="6" stroke-linecap="round"/>` +
      `<line x1="-15" y1="17" x2="9.5" y2="-9.5" stroke="#a86d36" stroke-width="4" stroke-linecap="round"/>` +
      `<line x1="-14" y1="15" x2="7" y2="-7.6" stroke="#d29a5c" stroke-width="1.1" stroke-linecap="round"/>` +
      `<path d="M-11 12.8l2.4 2.2M-8.6 10.2l2.4 2.2" stroke="#5a3415" stroke-width="1"/>`;
  } else {
    handle = `<g transform="translate(-3 3) rotate(14 -8 10)"><line x1="-15" y1="17" x2="-4.5" y2="5.7" stroke="#3a210d" stroke-width="6" stroke-linecap="round"/>` +
      `<line x1="-15" y1="17" x2="-4.5" y2="5.7" stroke="#a86d36" stroke-width="4"/>` +
      `<path d="M-6.4 4.2l1.4 2.6 1-1.6 1.2 1.7" fill="none" stroke="#e8b57a" stroke-width="1"/></g>` +
      `<line x1="-1" y1="1.8" x2="9.5" y2="-9.5" stroke="#3a210d" stroke-width="6" stroke-linecap="round"/>` +
      `<line x1="-1" y1="1.8" x2="9.5" y2="-9.5" stroke="#a86d36" stroke-width="4"/>` +
      `<path d="M-2.4 .6l1.6 2.8 1-1.4 1.3 1.6" fill="none" stroke="#e8b57a" stroke-width="1"/>`;
  }
  const head = `<path d="M-1.5 -20.5Q16.5 -21 21 -1.5Q17.6 -4 13.6 -8.2Q8.8 -14 -1.5 -20.5Z" fill="#9ba3aa" stroke="#22262b" stroke-width="1.3" stroke-linejoin="round"/>` +
    `<path d="M1.5 -19Q14.8 -18.6 19.2 -4.5" fill="none" stroke="#dfe5ea" stroke-width="1.1" stroke-linecap="round" opacity=".85"/>` +
    `<rect x="6" y="-13.2" width="7" height="7" rx="1.2" transform="rotate(45 9.5 -9.7)" fill="#4a5056" stroke="#22262b" stroke-width="1"/>`;
  return handle + head;
}

function lantern(broken = false) {
  const glow = broken ? '' : `<circle cx="0" cy="-2" r="19" fill="#ffc94a" opacity=".16"/><circle cx="0" cy="-2" r="12.5" fill="#ffd56a" opacity=".22"/>`;
  const glass = broken ? '#3b3a32' : '#ffd25e';
  let out = glow +
    `<path d="M-4.2 -19.6a4.2 4.2 0 0 1 8.4 0" fill="none" stroke="#2a2d31" stroke-width="2"/>` +
    `<path d="M-9.5 -13.5h19l-2.8 -5h-13.4z" fill="#41464c" stroke="#1d2024" stroke-width="1"/>` +
    `<rect x="-9" y="-13.5" width="18" height="20" rx="2" fill="${glass}" stroke="#1d2024" stroke-width="1.2"/>`;
  if (!broken) {
    out += `<path d="M0 -10c4.4 4.4 4 9.6 0 11.4-4-1.8-4.4-7 0-11.4z" fill="#fff4c4" stroke="#f08a1c" stroke-width="1"/>` +
      `<path d="M0 -5.5c1.5 2 1.4 3.8 0 4.8-1.4-1-1.5-2.8 0-4.8z" fill="#f08a1c"/>` +
      `<path d="M-6.6 -11v14" stroke="#fffbe6" stroke-width="1.2" opacity=".7" stroke-linecap="round"/>`;
  } else {
    out += `<path d="M-1 -12.5l2.4 5.6-3.4 2 4 4.6-2 4M1.4 -7l4.4 -2.4M-2 -4.8l-5 1.2" fill="none" stroke="#e9e4cf" stroke-width=".9" stroke-linejoin="round"/>` +
      `<path d="M-1.2 -2.4c.8-.2 1.6.4 1.4 1.2" stroke="#222" stroke-width="1.2" fill="none"/>`;
  }
  out += `<path d="M-9 -3.5h18" stroke="#1d2024" stroke-width="1.6"/><path d="M-3 -13.5v20M3 -13.5v20" stroke="#1d2024" stroke-width="1.1" opacity=".55"/>` +
    `<rect x="-11" y="6.5" width="22" height="4.5" rx="1.2" fill="#41464c" stroke="#1d2024" stroke-width="1"/>` +
    `<path d="M-9.5 7.8h19" stroke="#8a929a" stroke-width=".8"/>`;
  if (broken) {
    out += `<path d="M10 14l3 .8-1.4 2.2zM-13 13.5l2.6-1.6.6 2.4z" fill="#58574c" stroke="#e9e4cf" stroke-width=".5"/>`;
    return `<g transform="rotate(-12)">${out}</g>`;
  }
  return out;
}

function cart(broken = false) {
  const rails = `<path d="M-22 17.5h44" stroke="#2a2d31" stroke-width="1.8"/>` +
    `<path d="M-19 17.5v3M-11 17.5v3M-3 17.5v3M5 17.5v3M13 17.5v3M21 17.5v3" stroke="#6b4320" stroke-width="2"/>`;
  const ore = `<path d="M-14 -7.5l3-5 4 2.6 3.4-4.6 4.6 3.6 4.2-2.4 4.6 4 2.6 1.8z" fill="#3a3632" stroke="#1d1a17" stroke-width=".8"/>` +
    `<path d="M-4 -11.6l2.2-1.4 1.8 1.6-1.6 1.6zM6 -10.2l1.8-.6 1 1.4-1.6.8z" fill="#f2c24a" stroke="#7a5208" stroke-width=".5"/>`;
  const body = `<path d="M-18.5 -7.5h37l-4.2 17h-28.6z" fill="#7d858c" stroke="#22262b" stroke-width="1.3" stroke-linejoin="round"/>` +
    `<path d="M-19.5 -8.5h39v3h-39z" fill="#5c636a" stroke="#22262b" stroke-width="1"/>` +
    `<path d="M-15.6 -1.5h31.2M-14 4.2h28" stroke="#4e555b" stroke-width="1"/>` +
    `<path d="M-17 -5.5l1.6 13" stroke="#c9d0d6" stroke-width=".9" opacity=".7"/>` +
    `<circle cx="-12.5" cy="-4" r=".8" fill="#2b2f33"/><circle cx="12.5" cy="-4" r=".8" fill="#2b2f33"/>`;
  const wheel = (x, y) => `<circle cx="${x}" cy="${y}" r="4.4" fill="#2b2e31" stroke="#121314" stroke-width="1"/>` +
    `<circle cx="${x}" cy="${y}" r="2.6" fill="none" stroke="#8b939a" stroke-width=".8"/><circle cx="${x}" cy="${y}" r="1" fill="#b9c0c6"/>`;
  if (!broken) return rails + ore + body + wheel(-9, 13) + wheel(9, 13);
  return rails + `<g transform="rotate(9 -9 13)">${ore}${body}${wheel(-9, 13)}</g>` +
    `<path d="M2 -6l-1.6 5 2.6 1.4-2 6" fill="none" stroke="#1a1c1e" stroke-width="1.4"/>` +
    `<g transform="rotate(30 16 15)">${wheel(17, 15.2)}</g>` +
    `<path d="M22 12.5q2 1 2.6 3" fill="none" stroke="#e9e4cf" stroke-width=".7" opacity=".7"/>`;
}

function wrench() {
  return `<path d="M-11 11 5.2 -5.2" stroke="#1d2024" stroke-width="6.2" stroke-linecap="round"/>` +
    `<path d="M-11 11 5.2 -5.2" stroke="#c6cdd3" stroke-width="4.2" stroke-linecap="round"/>` +
    `<path d="M10.8 -16.4a6.4 6.4 0 1 0 5.6 5.6l-3.6 2.2-3.6-.6-.6-3.6z" fill="#c6cdd3" stroke="#1d2024" stroke-width="1.1" stroke-linejoin="round"/>` +
    `<path d="M-9.6 8.8 3.8 -4.6" stroke="#f2f5f7" stroke-width=".9" stroke-linecap="round" opacity=".8"/>`;
}

const TOOL_DRAW = { pick: pickaxe, lamp: lantern, cart };

function crack() {
  return `<path d="M14 -20l-6 9 5 2-8 10 4 2-7 11" fill="none" stroke="#1a0503" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round" opacity=".55"/>` +
    `<path d="M14 -20l-6 9 5 2-8 10 4 2-7 11" fill="none" stroke="#ff4a35" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
}

function mapScroll() {
  return `<path d="M-17 -15q8 -3 17 0t17 0v28q-8 3-17 0t-17 0z" fill="#ead6a6" stroke="#5a4020" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="M-17 -15v28" stroke="#c2a36a" stroke-width="3.2"/><path d="M17 -15v28" stroke="#c2a36a" stroke-width="3.2"/>` +
    `<ellipse cx="-17" cy="-15" rx="2.2" ry="1.4" fill="#a8864f" stroke="#5a4020" stroke-width=".8"/><ellipse cx="-17" cy="13" rx="2.2" ry="1.4" fill="#a8864f" stroke="#5a4020" stroke-width=".8"/>` +
    `<ellipse cx="17" cy="-15" rx="2.2" ry="1.4" fill="#a8864f" stroke="#5a4020" stroke-width=".8"/><ellipse cx="17" cy="13" rx="2.2" ry="1.4" fill="#a8864f" stroke="#5a4020" stroke-width=".8"/>` +
    `<path d="M-12 -6l3 -4 3 4zM-7 -6l2.4-3 2.4 3z" fill="#8a6a3e" opacity=".75"/>` +
    `<path d="M-11 6q4 -7 9 -3t9 -6" fill="none" stroke="#7a2e14" stroke-width="1.2" stroke-dasharray="1.8 1.6" stroke-linecap="round"/>` +
    `<path d="M8 -8.5l4.4 4.4M12.4 -8.5 8 -4.1" stroke="#c0281b" stroke-width="2" stroke-linecap="round"/>` +
    `<circle cx="10" cy="7.5" r="3.4" fill="none" stroke="#5a4020" stroke-width=".7"/><path d="M10 4.4v6.2M6.9 7.5h6.2" stroke="#5a4020" stroke-width=".6"/><path d="M10 4.2l.9 3.3-.9.4-.9-.4z" fill="#c0281b"/>`;
}

function boulder(cx, cy, rad, seed, fill = '#8a8177') {
  const r = rng(seed);
  const pts = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + r() * .4;
    const rr = rad * (.78 + r() * .28);
    pts.push(f1(cx + Math.cos(a) * rr) + ',' + f1(cy + Math.sin(a) * rr * .9));
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#211c18" stroke-width="1.1" stroke-linejoin="round"/>` +
    `<path d="M${f1(cx - rad * .45)} ${f1(cy - rad * .25)}q${f1(rad * .3)} ${f1(-rad * .35)} ${f1(rad * .7)} ${f1(-rad * .3)}" fill="none" stroke="#d8d0c4" stroke-width="1" stroke-linecap="round" opacity=".65"/>` +
    `<path d="M${f1(cx + rad * .1)} ${f1(cy + rad * .1)}l${f1(rad * .35)} ${f1(rad * .3)}" stroke="#3d3530" stroke-width=".8" opacity=".7"/>`;
}

function rockfall() {
  return `<path d="M-20 -24h40" stroke="#2a2420" stroke-width="3"/>` +
    `<path d="M-14 -24l2 4 3-3 2 5 4-4 3 3 4-5 3 4" fill="none" stroke="#2a2420" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="M-12 -15v-5M-3.5 -7v-6M9 -11v-6" stroke="#d5ccbf" stroke-width="1" stroke-linecap="round" opacity=".55" stroke-dasharray="1.6 1.4"/>` +
    boulder(-11, -10, 4.2, 11, '#9a9085') + boulder(9, -4, 5.2, 12, '#8a8177') + boulder(-3, 2, 3.4, 13, '#a69c90') +
    `<ellipse cx="-12" cy="17" rx="9" ry="3.6" fill="#cfc4b4" opacity=".35"/><ellipse cx="11" cy="17.5" rx="10" ry="3.8" fill="#cfc4b4" opacity=".35"/>` +
    boulder(-8, 14, 5.6, 14, '#7c7369') + boulder(6, 15, 6.4, 15, '#8f867b') + boulder(-1, 9, 4.4, 16, '#a1978b') + boulder(15, 11, 3.2, 17, '#6f675e') +
    `<circle cx="-17" cy="10" r="2.6" fill="#d8cebf" opacity=".3"/><circle cx="18" cy="4" r="2.2" fill="#d8cebf" opacity=".3"/><circle cx="-15" cy="4" r="1.6" fill="#d8cebf" opacity=".3"/>`;
}

function goldPile() {
  const nug = (pts, hi) => `<polygon points="${pts}" fill="#f0b630" stroke="#7a4e06" stroke-width="1" stroke-linejoin="round"/><path d="${hi}" fill="none" stroke="#fff1a8" stroke-width="1.1" stroke-linecap="round"/>`;
  const spark = (x, y, s) => `<path d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z" fill="#fff6c8"/>`;
  return `<circle cx="0" cy="0" r="20" fill="#ffd34d" opacity=".16"/><circle cx="0" cy="0" r="13" fill="#ffd34d" opacity=".26"/>` +
    `<path d="M-14 -9l7 5 4 -3 5 6 6 -2 6 5M-12 10l6 -3 4 4 6 -2" fill="none" stroke="#e4a82a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>` +
    nug('-11,3 -7,-4 -1,-3 1,4 -5,8', 'M-8.6 -1.6l2.6-1.4') +
    nug('-1,-1 4,-8 10,-6 11,1 5,4', 'M3.6 -5.6l3.2-.6') +
    nug('-3,6 2,2 8,4 7,10 0,11', 'M1.4 4.4l2.8 0') +
    spark(-9, -9, 2.6) + spark(12, -10, 2) + spark(10, 9, 1.8);
}

function coalPile() {
  const lump = (pts, hi) => `<polygon points="${pts}" fill="#26282c" stroke="#08090a" stroke-width="1" stroke-linejoin="round"/><path d="${hi}" fill="none" stroke="#7d8896" stroke-width=".9" stroke-linecap="round"/>`;
  return `<ellipse cx="0" cy="8" rx="15" ry="4" fill="#1a120b" opacity=".45"/>` +
    lump('-12,6 -9,-2 -3,-3 -1,5 -6,9', 'M-8.6 -.6l3.8-.8') +
    lump('-2,2 2,-7 9,-6 11,2 5,6', 'M3 -5.8l4.4.2') +
    lump('-5,7 0,3 6,5 5,10 -2,11', 'M0.6 4.4l3 .6') +
    lump('8,4 12,0 15,5 12,9', 'M11.6 1.4l1.8 1.6');
}

function crossedPicks() {
  return `<g transform="scale(.62)">${pickaxe()}</g><g transform="scale(-.62 .62)">${pickaxe()}</g>`;
}

// ---------- подписи ----------
function banner(text, { fill = '#000', fg = '#f6ead2', stroke = '#000' } = {}) {
  const y = H - 19;
  return `<rect x="5" y="${y}" width="50" height="${H === 60 ? 11 : 13}" rx="2.2" fill="${fill}" fill-opacity=".4" stroke="${stroke}" stroke-opacity=".5" stroke-width=".7"/>` +
    `<text x="30" y="${H === 60 ? y + 8.3 : y + 9.8}" font-size="${H === 60 ? 7.6 : 8.2}" font-weight="800" font-family="'Trebuchet MS','Segoe UI',system-ui,sans-serif" letter-spacing=".3" fill="${fg}" text-anchor="middle"${text.length > 8 ? ' textLength="46" lengthAdjust="spacingAndGlyphs"' : ''}>${text}</text>`;
}

function actionBg(base, dark, light, seed) {
  const r = rng(seed);
  let out = `<rect width="60" height="${H}" fill="${base}"/>`;
  out += `<circle cx="30" cy="${H * .4}" r="${H === 60 ? 24 : 30}" fill="${light}" opacity=".35"/>`;
  for (let k = 0; k < 9; k++) out += `<path d="M${f1(-10 + k * 9)} 0l${f1((30 + r() * 4) * H / 90)} ${H}" stroke="${dark}" stroke-width="2.2" opacity=".18"/>`;
  out += `<rect x="4" y="4" width="52" height="${H - 8}" rx="2.6" fill="none" stroke="${light}" stroke-opacity=".35" stroke-width=".7"/>`;
  return out;
}

// ---------- новые рисунки («Глубины») ----------
function portalRing(seed, hue = 0) {
  // магическое кольцо: тёмная воронка, светящиеся витки
  const c1 = ['#9b6bff', '#3fd0c8', '#ff7ad1'][hue % 3], c2 = ['#e3d2ff', '#c9fffa', '#ffd6f0'][hue % 3];
  const r = rng(seed);
  let sw = '';
  for (let k = 0; k < 3; k++) {
    const a = r() * 6.28, rr = 4 + k * 2.6;
    sw += `<path d="M${f1(Math.cos(a) * rr)} ${f1(Math.sin(a) * rr)}A${rr} ${rr} 0 0 1 ${f1(Math.cos(a + 2.4) * rr)} ${f1(Math.sin(a + 2.4) * rr)}" fill="none" stroke="${c2}" stroke-width=".9" stroke-linecap="round" opacity="${.5 + k * .15}"/>`;
  }
  return `<circle r="15" fill="${c1}" opacity=".16"/><circle r="11.5" fill="${c1}" opacity=".22"/>` +
    `<circle r="10" fill="#120a24" stroke="${c1}" stroke-width="2.2"/>` +
    `<circle r="10" fill="none" stroke="${c2}" stroke-width=".7" stroke-dasharray="2 3" opacity=".9"/>` +
    `<circle r="6.4" fill="${c1}" opacity=".35"/><circle r="3" fill="${c2}" opacity=".8"/>` + sw +
    `<path d="M-13 -8l1.4 1.4M12 -10l1 1.6M-11 11l1.6-.4M13 9l-1-1.4" stroke="${c2}" stroke-width="1" stroke-linecap="round"/>`;
}
function crumbleMarks(seed) {
  // трещины в своде и сыплющиеся камешки вокруг центра
  const r = rng(seed);
  let out = `<path d="M${CX - 9} ${CY - 8}l4 3-2 3 5 2-1 4 4 2M${CX + 8} ${CY - 9}l-3 4 3 2-4 4 2 3" fill="none" stroke="#2a1809" stroke-width="1.3" stroke-linejoin="round"/>`;
  for (let k = 0; k < 5; k++) {
    const x = f1(CX - 8 + r() * 16), y = f1(CY - 10 + r() * 20);
    out += `<circle cx="${x}" cy="${y}" r="${f1(.7 + r() * .9)}" fill="#8f8579" stroke="#2a221c" stroke-width=".4"/>`;
  }
  out += `<path d="M${CX - 3} ${CY - 13}v3M${CX + 3} ${CY - 12}v2.4" stroke="#d6cdbf" stroke-width=".7" stroke-dasharray="1 1" opacity=".7"/>`;
  return out;
}
function copyArt() {
  const card = (x, y, rot, fill) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-9" y="-13" width="18" height="26" rx="2" fill="${fill}" stroke="#2a1d0c" stroke-width="1.1"/>` +
    `<path d="M0 -13v26M-9 0h18" stroke="#d0a571" stroke-width="4" opacity=".85"/><rect x="-9" y="-13" width="18" height="26" rx="2" fill="none" stroke="#f3e2b8" stroke-width=".5" opacity=".6"/></g>`;
  return card(-6, 2, -10, '#7a5432') + card(6, -2, 8, '#8c6038') +
    `<path d="M-14 -16q14 -10 26 0" fill="none" stroke="#fff1c2" stroke-width="1.6" stroke-linecap="round"/><path d="M12 -16l-.6-3.6M12 -16l-3.4 1.2" stroke="#fff1c2" stroke-width="1.6" stroke-linecap="round"/>` +
    `<path d="M14 15q-14 10 -26 0" fill="none" stroke="#fff1c2" stroke-width="1.6" stroke-linecap="round"/><path d="M-12 15l.6 3.6M-12 15l3.4-1.2" stroke="#fff1c2" stroke-width="1.6" stroke-linecap="round"/>`;
}
function darkArt() {
  let stars = '';
  for (const [x, y, s] of [[-14, -14, 1], [12, -16, .8], [16, 4, .7], [-16, 6, .6]]) stars += `<circle cx="${x}" cy="${y}" r="${s}" fill="#d9c9ff" opacity=".8"/>`;
  return `<circle r="19" fill="#05030a" opacity=".55"/>` + stars +
    `<path d="M2 -15a13 13 0 1 0 10 21a10 10 0 1 1 -10 -21z" fill="#cdbfff" stroke="#2a1a4a" stroke-width="1"/>` +
    `<g transform="translate(-6 6) scale(.42)" opacity=".75">${lantern(true)}</g>`;
}
function forgeArt() {
  // карта-подмена: половина туннеля, половина завала, сверху маска
  return `<g transform="rotate(-8)"><rect x="-11" y="-16" width="22" height="32" rx="2.4" fill="#6e4a2c" stroke="#1a0e24" stroke-width="1.2"/>` +
    `<path d="M0 -16v13" stroke="#d0a571" stroke-width="6"/><path d="M0 3v13" stroke="#d0a571" stroke-width="6" opacity=".3"/>` +
    `<g transform="translate(0 0) scale(.55)">${rubble(0, 0, 1, rng(77))}</g></g>` +
    `<g transform="translate(0 -1)"><path d="M-14 -3q14 -9 28 0q-2 9 -14 9q-12 0 -14 -9z" fill="#e8ddf7" stroke="#2a1a4a" stroke-width="1.1"/>` +
    `<ellipse cx="-6" cy="-.5" rx="3" ry="1.8" fill="#1a0e24"/><ellipse cx="6" cy="-.5" rx="3" ry="1.8" fill="#1a0e24"/>` +
    `<path d="M-14 -3l-3 -2M14 -3l3 -2" stroke="#2a1a4a" stroke-width="1"/></g>`;
}
function stealArt() {
  // мешок с золотом и тянущаяся рука-тень
  return `<path d="M-4 -10q-3 -4 0 -6q4 -1 8 0q3 2 0 6z" fill="#9c7444" stroke="#2a1608" stroke-width="1"/>` +
    `<path d="M-4 -10q-14 6 -12 18q2 9 16 9q14 0 16 -9q2 -12 -12 -18z" fill="#b98b54" stroke="#2a1608" stroke-width="1.2"/>` +
    `<path d="M-5 -10.5q5 1.6 10 0" stroke="#5a3415" stroke-width="1.6" fill="none"/>` +
    `<circle cx="0" cy="5" r="5" fill="#f0b630" stroke="#7a4e06" stroke-width="1"/><path d="M-1.6 3.4l3.2 3.2" stroke="#fff1a8" stroke-width=".9"/>` +
    `<path d="M22 -14q-8 0 -12 6l-2 4q-1 2 1 2.4l2 -.6 -1 3q0 2 2 1.6l2 -2 0 2.4q.6 1.6 2.2.6l1.4 -2.6 1 1q1.6 .4 1.8 -1.2l1.6 -7q1 -6 0 -8z" fill="#1a0e24" stroke="#b07ad6" stroke-width=".9" opacity=".92"/>`;
}

function trapArt() {
  // стальной капкан с зубьями, раскрытый
  let teeth = '';
  for (let i = -3; i <= 3; i++) teeth += `<path d="M${i * 4.4 - 2} -3l2.2 -5 2.2 5z" fill="#d9dde2" stroke="#3a3f45" stroke-width=".5"/><path d="M${i * 4.4 - 2} 7l2.2 5 2.2 -5z" fill="#d9dde2" stroke="#3a3f45" stroke-width=".5"/>`;
  return `<ellipse cx="0" cy="2" rx="19" ry="11" fill="#0b0612" opacity=".55"/>` +
    `<path d="M-17 -3q17 -9 34 0" stroke="#8a929b" stroke-width="2.6" fill="none" stroke-linecap="round"/>` +
    `<path d="M-17 7q17 9 34 0" stroke="#8a929b" stroke-width="2.6" fill="none" stroke-linecap="round"/>` + teeth +
    `<rect x="-4" y="-0.6" width="8" height="4.2" rx="1" fill="#b07a3a" stroke="#3a2008" stroke-width=".7"/>` +
    `<path d="M-17 2h-6M17 2h6" stroke="#6b737b" stroke-width="2" stroke-linecap="round"/>` +
    `<path d="M23 2q4 0 4 4t-4 5" stroke="#6b737b" stroke-width="1.3" fill="none"/>` +
    `<circle cx="-23" cy="2" r="2" fill="none" stroke="#6b737b" stroke-width="1.2"/>`;
}
// крепь укреплённого туннеля: брёвна поперёк и стойки
function beams(open, k) {
  let g = '';
  const v = !!(open & 1) || !!(open & 4);
  if (v) g += `<path d="M21 ${CY - 13 * k}h18M21 ${CY + 13 * k}h18" stroke="#7a4a1f" stroke-width="3.2" stroke-linecap="round"/><path d="M21 ${CY - 13 * k}h18M21 ${CY + 13 * k}h18" stroke="#c48b4f" stroke-width="1" stroke-linecap="round" opacity=".8"/>`;
  else g += `<path d="M${30 - 13} ${CY - 9}v18M${30 + 13} ${CY - 9}v18" stroke="#7a4a1f" stroke-width="3.2" stroke-linecap="round"/><path d="M${30 - 13} ${CY - 9}v18M${30 + 13} ${CY - 9}v18" stroke="#c48b4f" stroke-width="1" stroke-linecap="round" opacity=".8"/>`;
  return g + `<circle cx="30" cy="${CY}" r="2.2" fill="#e9bb52" stroke="#5d3b1b" stroke-width=".8"/>`;
}

// ---------- публичное API ----------
// t - тип карты; rot - четверти оборота (0..3); opts: { square, open, collapsed, link, fixed }

// ---- новые карты v3.3 ----
function falseArt() {
  // следы ведут в одну сторону, табличка-стрелка показывает в другую
  let prints = '';
  for (const [x, y, r] of [[-14, 10, -20], [-8, 4, -10], [-2, 9, -20], [4, 2, -10]]) prints += `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="2.2" ry="3.4" fill="#c9b08a" opacity=".85"/><circle cx="0" cy="-4.6" r="1.1" fill="#c9b08a" opacity=".85"/></g>`;
  return `<ellipse cx="0" cy="8" rx="20" ry="7" fill="#0b0612" opacity=".45"/>` + prints +
    `<path d="M10 14v-26" stroke="#6b4423" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M-2 -14h14l5 4-5 4h-14z" fill="#a8743f" stroke="#2a1505" stroke-width=".9"/>` +
    `<path d="M15 -10h-12m4 -2.6-4 2.6 4 2.6" stroke="#2a1505" stroke-width="1.2" fill="none" stroke-linecap="round"/>` +
    `<text x="-12" y="-6" font-size="10" font-weight="800" fill="#f0e0ff" font-family="Georgia,serif">?</text>`;
}
function rotArt() {
  // гнилая балка крепи: трещины, плесень, труха
  return `<ellipse cx="0" cy="3" rx="19" ry="12" fill="#0b0612" opacity=".45"/>` +
    `<g transform="rotate(-18)"><rect x="-17" y="-4.5" width="34" height="9" rx="2" fill="#7a5530" stroke="#2a1505" stroke-width="1"/>` +
    `<path d="M-14 -2h10M-2 1h12M-10 3h6" stroke="#4a3018" stroke-width=".8"/>` +
    `<path d="M2 -4.5l-2 4 3 1-2 4" stroke="#1a0c04" stroke-width="1.3" fill="none"/></g>` +
    `<circle cx="-8" cy="1" r="2.4" fill="#6f8a3a" opacity=".85"/><circle cx="-4" cy="-1" r="1.5" fill="#8aa84a" opacity=".8"/><circle cx="9" cy="-6" r="2" fill="#6f8a3a" opacity=".8"/>` +
    `<circle cx="-2" cy="12" r="1" fill="#a07a50"/><circle cx="3" cy="15" r=".8" fill="#a07a50"/><circle cx="6" cy="11" r="1.1" fill="#a07a50"/>`;
}
function rustArt() {
  // гаечный ключ в рыжей ржавчине и с трещиной
  return `<circle r="18" fill="#0b0612" opacity=".45"/>` +
    `<g transform="rotate(-40) scale(1.25)">${wrench()}</g>` +
    `<circle cx="-5" cy="4" r="3" fill="#b5541c" opacity=".85"/><circle cx="4" cy="-3" r="2.3" fill="#c8662a" opacity=".85"/><circle cx="9" cy="-9" r="1.8" fill="#9c4416" opacity=".9"/><circle cx="-10" cy="9" r="1.6" fill="#c8662a" opacity=".8"/>` +
    `<path d="M-2 -6l3 4-3 3 3 4" stroke="#1a0c04" stroke-width="1.2" fill="none"/>`;
}
function draftArt() {
  // вихрь ветра и стрелка поворота
  return `<circle r="18" fill="#0b0612" opacity=".4"/>` +
    `<path d="M-16 -6q10 -6 20 0t14 -2" stroke="#d8e6f2" stroke-width="2" fill="none" stroke-linecap="round" opacity=".9"/>` +
    `<path d="M-17 2q12 -5 22 0t12 0" stroke="#b9cde0" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/>` +
    `<path d="M-14 9q9 -4 18 0" stroke="#9fb7cc" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".7"/>` +
    `<path d="M6 12a9 9 0 1 0 -9 -9" stroke="#f0e0ff" stroke-width="1.8" fill="none" stroke-linecap="round"/>` +
    `<path d="M-6 -6l3 3.2 3.4 -3.4" stroke="#f0e0ff" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function stallArt() {
  // песочные часы
  return `<circle r="18" fill="#0b0612" opacity=".45"/>` +
    `<rect x="-11" y="-17" width="22" height="3.2" rx="1" fill="#a8743f" stroke="#2a1505" stroke-width=".8"/>` +
    `<rect x="-11" y="13.8" width="22" height="3.2" rx="1" fill="#a8743f" stroke="#2a1505" stroke-width=".8"/>` +
    `<path d="M-8 -14q0 9 7 14q-7 5 -7 14h16q0 -9 -7 -14q7 -5 7 -14z" fill="#cfe3f0" fill-opacity=".25" stroke="#d8e6f2" stroke-width="1.2"/>` +
    `<path d="M-5 -10q5 4 10 0q-2 5 -5 8q-3 -3 -5 -8z" fill="#e0b860"/>` +
    `<path d="M0 0v6" stroke="#e0b860" stroke-width="1"/><path d="M-6 12q6 -6 12 0z" fill="#e0b860"/>`;
}
function searchArt() {
  // лупа над веером карт
  return `<g transform="rotate(-14)"><rect x="-15" y="-12" width="13" height="19" rx="1.6" fill="#6a4a2c" stroke="#1a0e05" stroke-width=".9"/></g>` +
    `<rect x="-7" y="-14" width="13" height="19" rx="1.6" fill="#7a5532" stroke="#1a0e05" stroke-width=".9"/>` +
    `<g transform="rotate(14)"><rect x="1" y="-14" width="13" height="19" rx="1.6" fill="#8a6038" stroke="#1a0e05" stroke-width=".9"/></g>` +
    `<circle cx="4" cy="2" r="9" fill="#bfe6ff" fill-opacity=".28" stroke="#d9c38a" stroke-width="2.4"/>` +
    `<path d="M10.5 8.5l8 8" stroke="#5a3a1a" stroke-width="3.6" stroke-linecap="round"/>` +
    `<path d="M0 -2a5 5 0 0 1 5 -4" stroke="#fff" stroke-width="1.1" fill="none" opacity=".7"/>`;
}
function drillArt() {
  // бур: рукоять и спиральное сверло, крошка породы
  let spiral = '';
  for (let i = 0; i < 5; i++) spiral += `<path d="M${-4 + i * 0.3} ${-2 + i * 4.2}l8 -2.4" stroke="#3a3f45" stroke-width="1.2"/>`;
  return `<ellipse cx="0" cy="17" rx="14" ry="3" fill="#0b0612" opacity=".4"/>` +
    `<rect x="-12" y="-19" width="24" height="5" rx="2" fill="#8a5a2c" stroke="#2a1505" stroke-width=".9"/>` +
    `<rect x="-2.2" y="-14.5" width="4.4" height="6" fill="#6b737b" stroke="#2a2f35" stroke-width=".7"/>` +
    `<path d="M-4.5 -8.5h9l-1 18-3.5 7-3.5 -7z" fill="#c4ccd4" stroke="#2a2f35" stroke-width=".9"/>` + spiral +
    `<circle cx="-9" cy="15" r="1.6" fill="#8a8076"/><circle cx="9" cy="14" r="1.3" fill="#8a8076"/><circle cx="-5" cy="18" r="1" fill="#a39a90"/><circle cx="6" cy="18" r="1.1" fill="#a39a90"/>`;
}

export function cardSVG(t, rot = 0, seed = 1, opts = {}) {
  setGeom(!!opts.square);
  const sq = H === 60;
  const at = (inner, k = 1, dy = 0) => `<g transform="translate(30 ${sq ? 25 + dy * .66 : 37 + dy}) scale(${sq ? k * .7 : k})">${inner}</g>`;
  if (t === 'GOAL') {
    let lattice = '';
    for (let k = -90; k < 90; k += 7) lattice += `<path d="M${k} 0l90 90M${k + 90} 0l-90 90" stroke="#2f4555" stroke-width=".9"/>`;
    return frame(lattice +
      `<rect x="4.5" y="4.5" width="51" height="${H - 9}" rx="2.4" fill="none" stroke="#c99a3a" stroke-width="1"/>` +
      `<rect x="6.6" y="6.6" width="46.8" height="${H - 13.2}" rx="1.6" fill="none" stroke="#c99a3a" stroke-opacity=".45" stroke-width=".6"/>` +
      (sq ? '' : `<path d="M30 9l3 3-3 3-3-3zM30 75l3 3-3 3-3-3z" fill="#c99a3a"/>`) +
      `<circle cx="30" cy="${CY}" r="${sq ? 12 : 14}" fill="#16222b" stroke="#c99a3a" stroke-width="1.4"/>` +
      `<circle cx="30" cy="${CY}" r="${sq ? 9.6 : 11.2}" fill="none" stroke="#c99a3a" stroke-opacity=".5" stroke-width=".6"/>` +
      `<text x="30" y="${CY + (sq ? 6 : 7)}" font-size="${sq ? 17 : 20}" font-family="Georgia,'Times New Roman',serif" font-weight="700" fill="#e9bb52" text-anchor="middle">?</text>`,
    { bg: '#1e2c36', border: '#0c1318', edge: '#c99a3a' });
  }
  if (t === 'BACK') {
    let pat = '';
    for (let k = -90; k < 90; k += 8) pat += `<path d="M${k} 0l90 90M${k + 90} 0l-90 90" stroke="#4a311b" stroke-width="1.1"/>`;
    return frame(pat +
      `<rect x="4.5" y="4.5" width="51" height="${H - 9}" rx="2.4" fill="none" stroke="#c99a3a" stroke-width="1"/>` +
      `<circle cx="30" cy="${CY}" r="${sq ? 14 : 16}" fill="#2a1a0c" stroke="#c99a3a" stroke-width="1.3"/>` +
      `<g transform="translate(30 ${CY + 1}) scale(${sq ? .85 : 1})">${crossedPicks()}</g>`,
    { bg: '#3b2615', border: '#150c05', edge: '#c99a3a' });
  }
  const d = CARDS[t];
  if (!d) return frame('');
  const k = sq ? .82 : 1; // масштаб центральных рисунков на квадратной карте
  if (d.kind === 'path' || d.kind === 'start' || d.kind === 'goal') {
    const open = opts.open != null ? opts.open : openOf(t, rot);
    const conn = d.portal ? false : (opts.collapsed ? false : d.conn);
    let inner = rock(seed + t.length * 31);
    if (d.portal) {
      // вход портала: туннели до кольца в центре
      inner += tunnels(open, true, seed + t.length, { hub: false });
      inner += `<g transform="translate(30 ${CY}) scale(${k * 1.2})">${portalRing(seed, opts.link | 0)}</g>`;
      return frame(inner, { border: '#1a0e2a', edge: '#b48cff', edgeOp: .9, edgeW: 1.2 });
    }
    inner += tunnels(open, conn, seed + t.length);
    if (d.exit) {
      inner += `<g transform="translate(30 ${CY}) scale(${k * 1.05})">${portalRing(seed, opts.link | 0)}</g>`;
      return frame(inner, { border: '#1a0e2a', edge: '#b48cff', edgeOp: .9, edgeW: 1.2 });
    }
    if (d.crumble) {
      if (opts.fixed) {
        inner += beams(open, k);
        return frame(inner, { border: '#2a1a0e', edge: '#e9bb52', edgeOp: 1, edgeW: 1.2 });
      }
      if (opts.collapsed) inner += `<circle cx="30" cy="${CY}" r="11" fill="#3b2614" opacity=".85"/>` + rubble(30, CY, .9 * k, rng(seed * 13 + 9));
      else inner += crumbleMarks(seed + 5);
      return frame(inner, { border: '#2a1a0e', edge: opts.collapsed ? '#c25a3a' : '#d8a25a', edgeOp: .9, edgeW: 1 });
    }
    if (!conn) inner += `<circle cx="30" cy="${CY}" r="${11 * k}" fill="#3b2614" opacity=".85"/>` + rubble(30, CY, .95 * k, rng(seed * 13 + 5));
    if (d.kind === 'start') {
      inner += `<g transform="translate(30 ${CY}) scale(${k}) translate(-30 -45)">` +
        `<rect x="21" y="34" width="18" height="22" rx="2" fill="#1a1008" stroke="#5d3b1b" stroke-width="1.4"/>` +
        `<circle cx="30" cy="45" r="16" fill="#ffd56a" opacity=".1"/>` +
        `<path d="M25.5 33v24M34.5 33v24" stroke="#c48b4f" stroke-width="2" stroke-linecap="round"/>` +
        `<path d="M25.5 37.5h9M25.5 42h9M25.5 46.5h9M25.5 51h9" stroke="#e0a865" stroke-width="1.6"/>` +
        `<path d="M25.5 33v24" stroke="#3a210d" stroke-width=".6" opacity=".6"/></g>`;
      return frame(inner, { border: '#2a1a0e', edge: '#e9bb52', edgeOp: 1, edgeW: 1.4 });
    }
    if (t === 'GOLD') {
      inner += `<g transform="translate(30 ${CY}) scale(${k})">${goldPile()}</g>`;
      return frame(inner, { border: '#3a2608', edge: '#ffd34d', edgeOp: 1, edgeW: 1.6 });
    }
    if (t === 'COAL_A' || t === 'COAL_B') {
      inner += `<g transform="translate(30 ${CY}) scale(${k})">${coalPile()}</g>`;
      return frame(inner, { border: '#101012', edge: '#7d8896', edgeOp: 1, edgeW: 1.2 });
    }
    return frame(inner);
  }
  if (d.kind === 'break') {
    const tool = d.tools[0];
    return frame(actionBg('#6a1d18', '#2e0705', '#b4483a', seed + 3) +
      at(TOOL_DRAW[tool](true), 1.05) + at(crack()) +
      banner('ПОЛОМКА', { fg: '#ffe1da' }), { border: '#250705', edge: '#e0705f' });
  }
  if (d.kind === 'fix') {
    let art;
    if (d.tools.length === 1) {
      art = sq
        ? `<g transform="translate(27 24) scale(.7)">${TOOL_DRAW[d.tools[0]](false)}</g><g transform="translate(42 33) scale(.46)">${wrench()}</g>`
        : `<g transform="translate(26 35) scale(.98)">${TOOL_DRAW[d.tools[0]](false)}</g><g transform="translate(40 55) scale(.62)">${wrench()}</g>`;
    } else {
      art = sq
        ? `<g transform="translate(18 17) scale(.44)">${TOOL_DRAW[d.tools[0]](false)}</g>` +
          `<path d="M50 8 10 42" stroke="#d6f5dd" stroke-width="1" stroke-dasharray="2 2" opacity=".55"/>` +
          `<g transform="translate(42 30) scale(.44)">${TOOL_DRAW[d.tools[1]](false)}</g>`
        : `<g transform="translate(19 23) scale(.6)">${TOOL_DRAW[d.tools[0]](false)}</g>` +
          `<path d="M50 14 10 64" stroke="#d6f5dd" stroke-width="1" stroke-dasharray="2 2" opacity=".55"/>` +
          `<g transform="translate(41 52) scale(.6)">${TOOL_DRAW[d.tools[1]](false)}</g>` +
          `<g transform="translate(14 59) scale(.42)">${wrench()}</g>`;
    }
    return frame(actionBg('#1d5230', '#06210f', '#4aa36a', seed + 5) + art +
      banner('РЕМОНТ', { fg: '#e2ffe8' }), { border: '#061a0c', edge: '#7fd69a' });
  }
  if (d.kind === 'map') {
    return frame(actionBg('#244760', '#0a1a26', '#5c8fb3', seed + 7) +
      at(mapScroll(), 1.05, 1) + banner('КАРТА', { fg: '#e4f2ff' }), { border: '#08131c', edge: '#8cc0e6' });
  }
  if (d.kind === 'rock') {
    return frame(actionBg('#4b453f', '#1a1714', '#8a8076', seed + 9) +
      at(rockfall(), 1, 3) + banner('ОБВАЛ', { fg: '#f1ece4' }), { border: '#141210', edge: '#b9afa2' });
  }
  if (d.kind === 'copy') {
    return frame(actionBg('#7a5a1c', '#2e1f05', '#d9ae4e', seed + 11) +
      at(copyArt(), 1.05) + banner('КОПИЯ', { fg: '#fff3d2' }), { border: '#2a1b05', edge: '#f1c86a' });
  }
  if (d.kind === 'search') {
    return frame(actionBg('#3d4a52', '#11181d', '#7d95a3', seed + 15) +
      at(searchArt(), 1.05) + banner('ОБЫСК', { fg: '#eaf4fa' }), { border: '#0c1216', edge: '#a9c3d2' });
  }
  if (d.kind === 'drill') {
    return frame(actionBg('#5a3a22', '#1e1108', '#b0763e', seed + 17) +
      at(drillArt(), 1.05) + banner('БУР', { fg: '#ffeedd' }), { border: '#1a0e05', edge: '#e0a060' });
  }
  if (d.kind === 'sab') {
    const ARTS = { dark: darkArt, forge: forgeArt, trap: trapArt, steal: stealArt, false: falseArt, rot: rotArt, rust: rustArt, draft: draftArt, stall: stallArt };
    const LABELS = { dark: 'ТЬМА', forge: 'ПОДЛОГ', trap: 'КАПКАН', steal: 'КРАЖА', false: 'ЛОЖНЫЙ СЛЕД', rot: 'ГНИЛЬ', rust: 'РЖАВЧИНА', draft: 'СКВОЗНЯК', stall: 'ЗАМИНКА' };
    const art = (ARTS[d.eff] || stealArt)();
    const label = LABELS[d.eff] || 'ТАЙНА';
    return frame(actionBg('#2c1240', '#0d0418', '#7a3fb0', seed + 13) +
      `<path d="M4 4l5 0-5 5zM56 4l-5 0 5 5zM4 ${H - 4}l5 0-5 -5zM56 ${H - 4}l-5 0 5 -5z" fill="#b07ad6" opacity=".8"/>` +
      at(art, 1.05) + banner(label, { fg: '#f0e0ff', fill: '#12051f' }),
    { border: '#12051f', edge: '#c08ae6', edgeOp: .95, edgeW: 1.3 });
  }
  return frame('');
}

export function cardTitle(t) {
  const d = CARDS[t];
  if (!d) return '';
  if (d.portal) return 'Портал - форма сама подстроится под соседей, выход появится в 2-3 клетках';
  if (d.exit) return 'Выход портала';
  if (d.crumble) return 'Осыпающийся туннель - 2 хода открыт, 1 ход засыпан';
  if (d.kind === 'path') return d.conn ? 'Туннель' : 'Тупик';
  if (d.kind === 'break') return 'Поломка - положи на игрока';
  if (d.kind === 'fix') return 'Ремонт - выбери игрока со сломанным инструментом';
  if (d.kind === 'map') return 'Карта - выбери закрытую цель, чтобы подсмотреть';
  if (d.kind === 'rock') return 'Обвал - выбери карту туннеля на поле';
  if (d.kind === 'copy') return 'Копия - стань одной из 3 последних сыгранных карт';
  if (d.eff === 'dark') return 'Тьма - в конце круга на 2 круга поле видно только в свой ход';
  if (d.eff === 'forge') return 'Подлог - чья-то карта тайно станет тупиком';
  if (d.eff === 'trap') return 'Капкан - поставь на пустую клетку, вокруг которой 2 клетки пусто. Кто построит рядом - сломает вагонетку';
  if (d.eff === 'steal') return 'Кража - выбери игрока и забери одну из его карт';
  if (d.eff === 'false') return 'Ложный след - следующая карта сокровищ (в течение 5 ходов) покажет обратное';
  if (d.eff === 'rot') return 'Гниль - выбранный туннель сам обвалится через 1-3 хода';
  if (d.eff === 'rust') return 'Ржавчина - следующий ремонт в ближайшие 2 круга не сработает';
  if (d.eff === 'draft') return 'Сквозняк - в конце круга случайный туннель повернётся';
  if (d.eff === 'stall') return 'Заминка - в конце круга случайный игрок (может, и ты) пропустит ход';
  if (d.kind === 'search') return 'Обыск - посмотри руку игрока (без тайных карт)';
  if (d.kind === 'drill') return 'Бур - преврати карту на поле в любую другую, соседи подстроятся';
  return '';
}
