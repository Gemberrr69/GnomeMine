// Поле со счётом: змейка клеток 0..target в координатах 400x700 и фишки игроков.
export const BW = 400, BH = 700;
export const SEAT = ['#d63b3b', '#2563c9', '#1f9c5b', '#e8741e', '#8b42d6', '#e03c92', '#128c8c', '#8a5528'];

const cols = (target) => (target <= 20 ? 5 : 6);

// центр клетки i (0..target): ряды снизу вверх, змейкой
export function trackPos(i, target) {
  const c = cols(target), rows = Math.ceil((target + 1) / c);
  const r = Math.floor(i / c), k = i % c, col = r % 2 ? c - 1 - k : k;
  const x = 46 + col * ((BW - 92) / (c - 1));
  const y = BH - 60 - r * ((BH - 120) / Math.max(1, rows - 1));
  return [Math.round(x), Math.round(y)];
}

// неподвижная часть поля (дорожка, клетки, номера)
export function boardSVG(target) {
  const pts = Array.from({ length: target + 1 }, (_, i) => trackPos(i, target));
  const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
  const hills = `<path d="M0 520 Q80 470 170 505 T400 480 V700 H0Z" fill="#e7dfcd"/><path d="M0 610 Q120 560 240 600 T400 590 V700 H0Z" fill="#ddd3bd"/>
    <circle cx="330" cy="90" r="38" fill="#efe6cf"/><path d="M0 250 Q100 210 200 240 T400 220" stroke="#e3dac6" stroke-width="2" fill="none"/>`;
  const cells = pts.map(([x, y], i) => {
    const big = i % 5 === 0;
    return `<circle cx="${x}" cy="${y}" r="${big ? 21 : 17}" fill="${i === target ? '#2a2530' : big ? '#fffdf8' : '#f7f3ea'}" stroke="#2a2530" stroke-width="${big ? 2 : 1.2}"/>
      <text x="${x}" y="${y + 5}" text-anchor="middle" font-family="PT Sans Narrow, sans-serif" font-weight="700" font-size="${big ? 16 : 13}" fill="${i === target ? '#fff' : '#2a2530'}">${i}</text>`;
  }).join('');
  return `<rect width="${BW}" height="${BH}" fill="#f3efe6"/>${hills}
    <path d="${path}" fill="none" stroke="#c9bfa9" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${path}" fill="none" stroke="#fffdf8" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round"/>${cells}`;
}

// фишки: несколько на одной клетке раздвигаются по кругу
export function tokenSpots(players, target, scoreOf) {
  const at = {};
  return players.map((p, idx) => {
    const s = Math.min(target, Math.max(0, scoreOf(p)));
    const n = (at[s] = (at[s] || 0) + 1) - 1;
    const same = players.filter((q) => Math.min(target, scoreOf(q)) === s).length;
    const [x, y] = trackPos(s, target);
    const a = (n / Math.max(1, same)) * Math.PI * 2 - Math.PI / 2, d = same > 1 ? 13 : 0;
    return { id: p.id, idx, x: Math.round(x + Math.cos(a) * d), y: Math.round(y + Math.sin(a) * d - 4) };
  });
}

export function tokenSVG(p, idx, x, y) {
  return `<g class="ptok" data-tok="${p.id}" style="transform:translate(${x}px,${y}px)">
    <ellipse cx="0" cy="13" rx="11" ry="4" fill="rgba(0,0,0,.18)"/>
    <path d="M-9 12 Q-9 -2 0 -16 Q9 -2 9 12Z" fill="${SEAT[idx % SEAT.length]}" stroke="#fff" stroke-width="2"/>
    <circle cx="0" cy="-12" r="6" fill="${SEAT[idx % SEAT.length]}" stroke="#fff" stroke-width="2"/></g>`;
}
