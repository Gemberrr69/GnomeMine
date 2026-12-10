// «Хлебный край»: геометрия поля (общая для сервера и клиента).
// Шестиугольники «остриём вверх» рядами, углы и рёбра находятся по совпадению координат.

export const RES = ['grain', 'wood', 'clay', 'wool', 'ore'];
export const RES_NAME = { grain: 'Зерно', wood: 'Дерево', clay: 'Глина', wool: 'Шерсть', ore: 'Руда' };
export const LANDS = { field: 'grain', grove: 'wood', pit: 'clay', meadow: 'wool', rocks: 'ore', waste: null };
export const LAND_NAME = { field: 'Поле', grove: 'Роща', pit: 'Карьер', meadow: 'Луг', rocks: 'Скалы', waste: 'Пустошь' };
export const COST = {
  road: { wood: 1, clay: 1 },
  settle: { wood: 1, clay: 1, grain: 1, wool: 1 },
  city: { grain: 2, ore: 3 },
  dev: { grain: 1, wool: 1, ore: 1 },
};
export const PIECES = { road: 15, settle: 5, city: 4 };
// точки вероятности: сколько из 36 бросков даёт число
export const DOTS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

export const SIZES = {
  classic: {
    rows: [3, 4, 5, 4, 3],
    lands: { field: 4, grove: 4, meadow: 4, pit: 3, rocks: 3, waste: 1 },
    nums: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    ports: ['any', 'grain', 'any', 'wood', 'any', 'clay', 'wool', 'any', 'ore'],
    bank: 19,
    dev: { knight: 14, vp: 5, road: 2, plenty: 2, buyout: 2 },
  },
  big: {
    rows: [3, 4, 5, 6, 5, 4, 3],
    lands: { field: 6, grove: 6, meadow: 6, pit: 5, rocks: 5, waste: 2 },
    nums: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
    ports: ['any', 'grain', 'any', 'wood', 'wool', 'any', 'clay', 'any', 'wool', 'ore', 'any'],
    bank: 24,
    dev: { knight: 20, vp: 5, road: 3, plenty: 3, buyout: 3 },
  },
};

const S3 = Math.sqrt(3);
const key = (x, y) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
const cache = {};

// geo(size): hexes [{x,y,corners:[v],edges:[e],adj:[h]}], verts [{x,y,hexes,adj,edges}], edges [{a,b,hexes,x,y}], coast [e по кругу]
export function geo(size = 'classic') {
  if (cache[size]) return cache[size];
  const rows = SIZES[size].rows, hexes = [], verts = [], edges = [], vk = new Map(), ek = new Map();
  rows.forEach((n, j) => {
    for (let i = 0; i < n; i++) hexes.push({ x: S3 * (i - (n - 1) / 2), y: 1.5 * (j - (rows.length - 1) / 2), corners: [], edges: [], adj: [] });
  });
  hexes.forEach((h, hi) => {
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 180 * (60 * k - 90), x = h.x + Math.cos(a), y = h.y + Math.sin(a), kk = key(x, y);
      let v = vk.get(kk);
      if (v == null) { v = verts.length; vk.set(kk, v); verts.push({ x, y, hexes: [], adj: [], edges: [] }); }
      verts[v].hexes.push(hi); h.corners.push(v);
    }
    for (let k = 0; k < 6; k++) {
      const a = h.corners[k], b = h.corners[(k + 1) % 6], kk = a < b ? `${a}-${b}` : `${b}-${a}`;
      let e = ek.get(kk);
      if (e == null) {
        e = edges.length; ek.set(kk, e);
        edges.push({ a: Math.min(a, b), b: Math.max(a, b), hexes: [], x: (verts[a].x + verts[b].x) / 2, y: (verts[a].y + verts[b].y) / 2 });
        verts[a].adj.push(b); verts[b].adj.push(a); verts[a].edges.push(e); verts[b].edges.push(e);
      }
      edges[e].hexes.push(hi); h.edges.push(e);
    }
  });
  for (const e of edges) if (e.hexes.length === 2) { const [p, q] = e.hexes; hexes[p].adj.push(q); hexes[q].adj.push(p); }
  const coast = edges.map((e, i) => i).filter((i) => edges[i].hexes.length === 1)
    .sort((p, q) => Math.atan2(edges[p].y, edges[p].x) - Math.atan2(edges[q].y, edges[q].x));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const v of verts) { minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
  return (cache[size] = { hexes, verts, edges, coast, box: { minX, maxX, minY, maxY } });
}

const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// случайная раскладка: земли, числа (6 и 8 не рядом), порты по берегу
export function layout(size = 'classic', rnd = Math.random) {
  const cfg = SIZES[size], g = geo(size);
  const lands = shuffle(Object.entries(cfg.lands).flatMap(([l, n]) => Array(n).fill(l)), rnd);
  let nums;
  for (let tries = 0; tries < 500; tries++) {
    const pool = shuffle(cfg.nums.slice(), rnd); nums = []; let k = 0;
    for (const l of lands) nums.push(l === 'waste' ? null : pool[k++]);
    const red = (h) => nums[h] === 6 || nums[h] === 8;
    if (!g.hexes.some((h, i) => red(i) && h.adj.some(red))) break;
  }
  // порты: равномерно по берегу, рёбра не соседние
  const step = g.coast.length / cfg.ports.length, off = Math.floor(rnd() * step);
  const kinds = shuffle(cfg.ports.slice(), rnd);
  const ports = kinds.map((kind, i) => ({ edge: g.coast[Math.floor(off + i * step) % g.coast.length], kind }));
  const robber = lands.indexOf('waste');
  return { size, hexes: lands.map((land, i) => ({ land, num: nums[i] })), ports, robber };
}
