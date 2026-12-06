// Общие правила игры: используются и сервером, и браузером.
export const N = 1, E = 2, S = 4, W = 8;
export const DIRS = [
  { b: N, dx: 0, dy: -1, o: S },
  { b: E, dx: 1, dy: 0, o: W },
  { b: S, dx: 0, dy: 1, o: N },
  { b: W, dx: -1, dy: 0, o: E },
];

// kind: path | start | goal | break | fix | map | rock
export const CARDS = {
  // туннели (сквозные)
  X:   { kind: 'path', open: N | E | S | W, conn: true, count: 5, deep: 0 },
  TV:  { kind: 'path', open: N | S | E, conn: true, count: 5, deep: 0 },
  TH:  { kind: 'path', open: E | W | S, conn: true, count: 5, deep: 1 },
  IV:  { kind: 'path', open: N | S, conn: true, count: 4, deep: 1 },
  IH:  { kind: 'path', open: E | W, conn: true, count: 3, deep: 2 },
  LA:  { kind: 'path', open: S | E, conn: true, count: 4, deep: 1 },
  LB:  { kind: 'path', open: S | W, conn: true, count: 5, deep: 1 },
  // тупики
  dX:  { kind: 'path', open: N | E | S | W, conn: false, count: 1 },
  dTV: { kind: 'path', open: N | S | E, conn: false, count: 1 },
  dTH: { kind: 'path', open: E | W | S, conn: false, count: 1 },
  dIV: { kind: 'path', open: N | S, conn: false, count: 1 },
  dIH: { kind: 'path', open: E | W, conn: false, count: 1 },
  dLA: { kind: 'path', open: S | E, conn: false, count: 1 },
  dLB: { kind: 'path', open: S | W, conn: false, count: 1 },
  dN:  { kind: 'path', open: N, conn: false, count: 1 },
  dE:  { kind: 'path', open: E, conn: false, count: 1 },
  // особые
  START:  { kind: 'start', open: N | E | S | W, conn: true, count: 0 },
  GOLD:   { kind: 'goal', open: N | E | S | W, conn: true, count: 0 },
  COAL_A: { kind: 'goal', open: S | E, conn: true, count: 0 },
  COAL_B: { kind: 'goal', open: S | W, conn: true, count: 0 },
  // действия
  B_PICK: { kind: 'break', tools: ['pick'], count: 3 },
  B_LAMP: { kind: 'break', tools: ['lamp'], count: 3 },
  B_CART: { kind: 'break', tools: ['cart'], count: 3 },
  F_PICK: { kind: 'fix', tools: ['pick'], count: 2, deep: 0 },
  F_LAMP: { kind: 'fix', tools: ['lamp'], count: 2, deep: 0 },
  F_CART: { kind: 'fix', tools: ['cart'], count: 2, deep: 0 },
  F_PL:   { kind: 'fix', tools: ['pick', 'lamp'], count: 1 },
  F_PC:   { kind: 'fix', tools: ['pick', 'cart'], count: 1 },
  F_LC:   { kind: 'fix', tools: ['lamp', 'cart'], count: 1 },
  MAP:    { kind: 'map', count: 6, deep: 0 },
  ROCK:   { kind: 'rock', count: 3, deep: 1 },
  // ---- режим «Глубины» ----
  PORTAL:   { kind: 'path', open: N | E | S | W, conn: false, portal: true, count: 0, deep: 1 }, // вход портала: форма под соседей
  PORTAL_X: { kind: 'path', open: N | E | S | W, conn: true, exit: true, count: 0 },          // выход портала (появляется сам)
  CRUMBLE:  { kind: 'path', open: N | S, conn: true, crumble: true, count: 0, deep: 1 },        // осыпающийся туннель
  COPY:     { kind: 'copy', count: 0, deep: 1 },
  SEARCH:   { kind: 'search', count: 0, deep: 1 },  // обыск: посмотреть руку игрока (без тайных карт)
  DRILL:    { kind: 'drill', count: 0, deep: 0 },   // бур: превратить карту на поле в любую другую, соседи подстраиваются                                                // копия одной из 3 последних карт
  // карты только для вредителей (отдельная колода, играются в любой момент, анонимно)
  S_DARK:  { kind: 'sab', eff: 'dark', sab: 2 },
  S_FORGE: { kind: 'sab', eff: 'forge', sab: 2 },
  S_STEAL: { kind: 'sab', eff: 'steal', sab: 2 },
  S_TRAP:  { kind: 'sab', eff: 'trap', sab: 2 },
  S_FALSE: { kind: 'sab', eff: 'false', sab: 2 },  // ложный след: следующая карта сокровищ покажет обратное (5 ходов)
  S_ROT:   { kind: 'sab', eff: 'rot', sab: 2 },    // гнилая крепь: выбранный туннель обвалится через 1-3 хода
  S_RUST:  { kind: 'sab', eff: 'rust', sab: 1 },   // ржавчина: следующий ремонт не сработает (до конца круга)
  S_DRAFT: { kind: 'sab', eff: 'draft', sab: 1 },  // сквозняк: в конце круга случайный туннель повернётся
  S_STALL: { kind: 'sab', eff: 'stall', sab: 1 },  // заминка: в конце круга случайный игрок пропустит ход  // капкан: на пустую клетку, вокруг (2 клетки) пусто; кто построит рядом - ломает вагонетку
};
export const MODES = { classic: 'Классика', deep: 'Глубины' };
export const CONN_OF = { dX: 'X', dTV: 'TV', dTH: 'TH', dIV: 'IV', dIH: 'IH', dLA: 'LA', dLB: 'LB' };
export const DEAD_OF = { X: 'dX', TV: 'dTV', TH: 'dTH', IV: 'dIV', IH: 'dIH', LA: 'dLA', LB: 'dLB', CRUMBLE: 'dIV' };

export const TOOLS = ['pick', 'lamp', 'cart'];
export const TOOL_ICON = { pick: '⛏️', lamp: '🔦', cart: '🛒' };
export const TOOL_NAME = { pick: 'кирка', lamp: 'фонарь', cart: 'вагонетка' };

export const GOAL_POS = [[8, -2], [8, 0], [8, 2]];
// в «Глубинах» цели дальше: на 10-й клетке
export const goalPos = (mode) => (mode === 'deep' ? [[10, -2], [10, 0], [10, 2]] : GOAL_POS);

export function rolesFor(n) {
  const t = { 3: [1, 3], 4: [1, 4], 5: [2, 4], 6: [2, 5], 7: [3, 5], 8: [3, 6], 9: [3, 7], 10: [4, 7] }[Math.min(10, Math.max(3, n))]; // после исключений игроков может остаться меньше 3
  return { sab: t[0], dig: t[1] };
}
export function handSize(n) { return n <= 5 ? 6 : n <= 7 ? 5 : 4; }
export function sabReward(count) { return count === 1 ? 4 : count <= 3 ? 3 : 2; }

export const key = (x, y) => x + ',' + y;
export const parseKey = (k) => k.split(',').map(Number);

// rot - четверти оборота по часовой (0..3). В классике только 0 и 2.
export function rotQ(m, q) {
  q = ((q % 4) + 4) % 4;
  for (let i = 0; i < q; i++) m = ((m << 1) & 15) | (m & W ? N : 0);
  return m;
}
export function rot180(m) { return rotQ(m, 2); }
export function openOf(t, rot) { return rotQ(CARDS[t].open, rot | 0); }
export const rotsFor = (mode) => (mode === 'deep' ? [0, 1, 2, 3] : [0, 2]);

// маска портала: открыт туда, где сосед смотрит на него проходом
export function portalMask(board, x, y) {
  let m = 0;
  for (const d of DIRS) {
    const n = board[key(x + d.dx, y + d.dy)];
    if (n && !n.hidden && (cellOpen(n) & d.o)) m |= d.b;
  }
  return m;
}
export function cellOpen(c) {
  if (c.hidden) return 0;
  if (c.open != null) return c.open;
  return openOf(c.t, c.rot);
}
export function cellConn(c) {
  const d = CARDS[c.t];
  if (c.collapsed) return false;
  return !!d.conn;
}

// Какие выходы на поле достижимы от стартовой карты. Ключи "x,y,бит".
export function computeReach(board) {
  const reach = new Set();
  const visited = new Set();
  const seenDead = new Set();
  const q = [[0, 0, 0]];
  while (q.length) {
    const [x, y, entry] = q.shift();
    const k = key(x, y);
    const c = board[k];
    if (!c || c.hidden) continue;
    const open = cellOpen(c);
    const conn = cellConn(c);
    let outs;
    if (conn || entry === -1) { // -1: вход через портал - выход портала открыт целиком
      if (visited.has(k)) continue;
      visited.add(k);
      outs = DIRS.filter((d) => open & d.b);
    } else {
      if (seenDead.has(k + ':' + entry)) continue;
      seenDead.add(k + ':' + entry);
      outs = DIRS.filter((d) => d.b === entry && (open & d.b));
      // портал: вошёл - переносит к выходу
      if (CARDS[c.t].portal && c.link && outs.length) {
        reach.add(`${x},${y},${entry}`);
        const [lx, ly] = parseKey(c.link);
        if (board[c.link]) q.push([lx, ly, -1]);
        continue;
      }
    }
    for (const d of outs) {
      reach.add(`${x},${y},${d.b}`);
      if (!conn && entry !== -1) continue;
      const nx = x + d.dx, ny = y + d.dy;
      const n = board[key(nx, ny)];
      if (n && !n.hidden && (cellOpen(n) & d.o)) q.push([nx, ny, d.o]);
    }
  }
  return reach;
}

export function canPlace(board, t, x, y, rot, reach) {
  if (board[key(x, y)]) return false;
  const open = CARDS[t].portal ? portalMask(board, x, y) : openOf(t, rot);
  if (!open) return false;
  let connects = false;
  for (const d of DIRS) {
    const nx = x + d.dx, ny = y + d.dy;
    const n = board[key(nx, ny)];
    if (!n || n.hidden) continue; // закрытые цели не ограничивают
    const mine = !!(open & d.b), theirs = !!(cellOpen(n) & d.o);
    if (mine !== theirs) return false;
    if (mine && reach.has(`${nx},${ny},${d.o}`)) connects = true;
  }
  return connects;
}

export function validPlacements(board, t, mode = 'classic') {
  const reach = computeReach(board);
  const cand = new Set();
  for (const k of Object.keys(board)) {
    const [x, y] = parseKey(k);
    for (const d of DIRS) {
      const kk = key(x + d.dx, y + d.dy);
      if (!board[kk]) cand.add(kk);
    }
  }
  const rots = CARDS[t].portal ? [0] : rotsFor(mode);
  const res = [];
  const seen = new Set();
  for (const k of cand) {
    const [x, y] = parseKey(k);
    for (const rot of rots) {
      if (!canPlace(board, t, x, y, rot, reach)) continue;
      // одинаковые по форме повороты не дублировать
      const sig = k + ':' + (CARDS[t].portal ? 'p' : openOf(t, rot));
      if (seen.has(sig)) continue;
      seen.add(sig);
      res.push({ x, y, rot });
    }
  }
  return res;
}

// Открывает цели, к которым дошёл путь от старта. Меняет board. Возвращает [{x,y,t}].
export function revealGoals(board, mode = 'classic') {
  const out = [];
  let changed = true;
  while (changed) {
    changed = false;
    const reach = computeReach(board);
    for (const [gx, gy] of goalPos(mode)) {
      const g = board[key(gx, gy)];
      if (!g || !g.hidden) continue;
      for (const d of DIRS) {
        const nx = gx + d.dx, ny = gy + d.dy;
        const n = board[key(nx, ny)];
        if (!n || n.hidden) continue;
        if ((cellOpen(n) & d.o) && reach.has(`${nx},${ny},${d.o}`)) {
          g.hidden = false;
          g.rot = rotsFor(mode).find((r) => openOf(g.t, r) & d.b) ?? 0; // повернуть уголь, чтобы стыковался
          out.push({ x: gx, y: gy, t: g.t });
          changed = true;
          break;
        }
      }
    }
  }
  return out;
}

export function buildDeck(mode = 'classic') {
  const deck = [];
  for (const [t, def] of Object.entries(CARDS)) {
    const n = (def.count || 0) + (mode === 'deep' ? def.deep || 0 : 0);
    for (let i = 0; i < n; i++) deck.push(t);
  }
  return deck;
}
export function buildSabDeck() {
  const deck = [];
  for (const [t, def] of Object.entries(CARDS)) for (let i = 0; i < (def.sab || 0); i++) deck.push(t);
  return deck;
}

export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
