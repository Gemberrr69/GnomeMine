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

// неподвижная часть поля: ночное небо, дорожка из кружков, финиш - луна
export function boardSVG(target) {
  const pts = Array.from({ length: target + 1 }, (_, i) => trackPos(i, target));
  const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stars = Array.from({ length: 70 }, () => `<circle cx="${(r() * BW).toFixed(1)}" cy="${(r() * BH * 0.9).toFixed(1)}" r="${(0.6 + r() * 1.3).toFixed(1)}" fill="${r() < 0.25 ? '#f4d9a8' : '#cfc6ff'}" opacity="${(0.35 + r() * 0.5).toFixed(2)}"/>`).join('');
  const sky = `<rect width="${BW}" height="${BH}" fill="#1a1633"/>${stars}
    <path d="M0 600 Q90 555 190 585 T400 565 V700 H0Z" fill="#16122c"/><path d="M0 655 Q130 615 250 645 T400 640 V700 H0Z" fill="#120f25"/>`;
  const cells = pts.map(([x, y], i) => {
    if (i === target) return `<circle cx="${x}" cy="${y}" r="25" fill="#f6efdf"/><circle cx="${x + 11}" cy="${y - 8}" r="20" fill="#1a1633"/>
      <text x="${x - 9}" y="${y + 7}" text-anchor="middle" font-family="PT Sans Narrow, sans-serif" font-weight="700" font-size="15" fill="#1a1633">${i}</text>`;
    const big = i % 5 === 0;
    return `<circle cx="${x}" cy="${y}" r="${big ? 20 : 16}" fill="${big ? '#f4b860' : '#2b2552'}" stroke="${big ? '#f4b860' : '#5d548f'}" stroke-width="1.5"/>
      <text x="${x}" y="${y + 5}" text-anchor="middle" font-family="PT Sans Narrow, sans-serif" font-weight="700" font-size="${big ? 16 : 13}" fill="${big ? '#1a1633' : '#cfc6ff'}">${i}</text>`;
  }).join('');
  return `${sky}<path d="${path}" fill="none" stroke="#2f2958" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${path}" fill="none" stroke="#f4b860" stroke-opacity=".55" stroke-width="2" stroke-dasharray="1 9" stroke-linecap="round"/>${cells}`;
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
    <ellipse cx="0" cy="13" rx="11" ry="4" fill="rgba(0,0,0,.45)"/>
    <path d="M-9 12 Q-9 -2 0 -16 Q9 -2 9 12Z" fill="${SEAT[idx % SEAT.length]}" stroke="#f6efdf" stroke-width="2"/>
    <circle cx="0" cy="-12" r="6" fill="${SEAT[idx % SEAT.length]}" stroke="#f6efdf" stroke-width="2"/></g>`;
}
