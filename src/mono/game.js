// Monochrome, режим «Двойные агенты»: каждый сам за себя.
// Чистые функции над state (st). Поле - прямоугольник grid[r][c] = { id, dead }.
import { SUSPECTS } from '../../public/mono/suspects.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const TURN_TIMES = [0, 30, 60, 90];
export const KILLS_OPTIONS = [2, 3, 4, 5];
export const ASK_MODES = ['near', 'any']; // near - допрос только соседей своей личности

export const sizeFor = (n) => (n <= 4 ? 5 : n <= 7 ? 6 : 7);

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function findPos(grid, id) {
  for (let r = 0; r < grid.length; r++) for (let c = 0; c < grid[r].length; c++) if (grid[r][c].id === id) return [r, c];
  return null;
}
// живые соседи (8 направлений) и сама клетка
export function around(grid, id) {
  const p = findPos(grid, id);
  if (!p) return [];
  const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const row = grid[p[0] + dr];
    const cell = row && row[p[1] + dc];
    if (cell) out.push(cell);
  }
  return out;
}
export const isNear = (grid, a, b) => around(grid, a).some((c) => c.id === b);
const alive = (grid, id) => grid.some((row) => row.some((c) => c.id === id && !c.dead));

// ---- статистика партии: счётчики по игрокам и по карточкам, в конце уходит в st.statsQueue ----
function gsP(st, p) {
  if (!st.gs) return { };
  return (st.gs.players[p.id] ||= { name: p.name, ipk: p.ipk || null, tk: p.tk || null, virtual: !!p.virtual, asks: 0, shifts: 0, hits: 0, misses: 0, deaths: 0, passes: 0 });
}
function gsC(st, id) {
  if (!st.gs || id == null) return {};
  return (st.gs.cards[id] ||= { asked: 0, hit: 0, miss: 0, ident: 0 });
}
function gsTurn(st, p, key) { if (!st.gs) return; st.gs.turns++; const x = gsP(st, p); x[key] = (x[key] || 0) + 1; }
function gsFinish(st, why) {
  const g = st.gs;
  if (!g) return;
  st.gs = null;
  const kills = Object.fromEntries(st.players.map((p) => [p.id, p.kills || 0]));
  const players = Object.entries(g.players).map(([id, x]) => ({ ...x, id, kills: kills[id] ?? x.hits, win: id === st.winner, left: !(id in kills) }));
  (st.statsQueue ||= []).push({
    kind: 'mono', ts: Date.now(), startedAt: g.ts, durationMs: Date.now() - g.ts, turns: g.turns,
    n: players.length, why, killsToWin: st.killsToWin, askMode: st.askMode, skin: st.skin || 'ink', test: !!st.testMode || players.some((p) => p.virtual),
    players, cards: g.cards,
  });
}

function log(st, e) {
  st.log.push({ n: st.log.length + 1, ts: Date.now(), ...e });
  if (st.log.length > 300) st.log.splice(0, st.log.length - 300);
}

export function newGame(st) {
  const n = st.players.length;
  const N = sizeFor(n);
  const ids = shuffle(SUSPECTS.map((_, i) => i)).slice(0, N * N);
  st.grid = Array.from({ length: N }, (_, r) => ids.slice(r * N, r * N + N).map((id) => ({ id, dead: false })));
  st.deck = shuffle(ids.slice());
  st.killsToWin = KILLS_OPTIONS.includes(st.killsToWin) ? st.killsToWin : 3;
  st.askMode = ASK_MODES.includes(st.askMode) ? st.askMode : 'near';
  st.log = [];
  st.lastShift = null;
  st.winner = null;
  for (const p of st.players) { p.kills = 0; p.identity = null; }
  for (const p of st.players) p.identity = drawIdentity(st);
  st.gs = { ts: Date.now(), turns: 0, cards: {}, players: {} };
  for (const p of st.players) { gsP(st, p); gsC(st, p.identity).ident++; }
  st.phase = 'playing';
  st.turn = Math.floor(Math.random() * n);
  log(st, { type: 'start' });
  startTurn(st);
}

// новая тайная личность: из колоды улик, только живые и ничьи; если колода пуста - любой живой ничей
function drawIdentity(st) {
  const taken = new Set(st.players.map((p) => p.identity).filter((x) => x != null));
  while (st.deck.length) {
    const id = st.deck.pop();
    if (!taken.has(id) && alive(st.grid, id)) return id;
  }
  const free = st.grid.flat().filter((c) => !c.dead && !taken.has(c.id));
  return free.length ? free[Math.floor(Math.random() * free.length)].id : null;
}

export function startTurn(st) {
  st.turnStartedAt = Date.now();
  st.turnDeadline = st.turnTime ? Date.now() + st.turnTime * 1000 : null;
}
function advance(st) {
  if (st.phase !== 'playing') return;
  st.turn = (st.turn + 1) % st.players.length;
  startTurn(st);
}

function finish(st, winnerId, why) {
  st.phase = 'end';
  st.winner = winnerId;
  st.turnDeadline = null;
  gsFinish(st, why);
  log(st, { type: 'end', winner: winnerId, why });
}

// Действие игрока. Возвращает текст ошибки или null.
export function act(st, pIdx, msg, extra = {}) {
  if (st.phase !== 'playing') return 'Игра не идёт';
  if (pIdx !== st.turn) return 'Сейчас не твой ход';
  const p = st.players[pIdx];
  const g = st.grid;

  if (msg.type === 'shift') {
    const axis = msg.axis === 'col' ? 'col' : msg.axis === 'row' ? 'row' : null;
    const dir = msg.dir === 1 ? 1 : msg.dir === -1 ? -1 : 0;
    const i = msg.index | 0;
    if (!axis || !dir) return 'Непонятный сдвиг';
    const len = axis === 'row' ? g.length : g[0].length;
    if (i < 0 || i >= len) return 'Нет такого ряда';
    const ls = st.lastShift;
    if (ls && ls.axis === axis && ls.index === i && ls.dir === -dir) return 'Нельзя сразу отменить прошлый сдвиг';
    if (axis === 'row') {
      const row = g[i];
      if (dir === 1) row.unshift(row.pop()); else row.push(row.shift());
    } else {
      const col = g.map((row) => row[i]);
      if (dir === 1) col.unshift(col.pop()); else col.push(col.shift());
      g.forEach((row, r) => { row[i] = col[r]; });
    }
    st.lastShift = { axis, index: i, dir };
    gsTurn(st, p, 'shifts');
    log(st, { type: 'shift', by: p.id, axis, index: i, dir });
    advance(st);
    return null;
  }

  if (msg.type === 'ask') {
    const t = msg.target;
    if (!Number.isInteger(t) || !alive(g, t)) return 'Допросить можно только живого';
    if (st.askMode !== 'any' && (t === p.identity || !isNear(g, p.identity, t))) return 'Допросить можно только соседа своей личности';
    const yes = st.players.filter((q) => q.identity != null && isNear(g, t, q.identity)).map((q) => q.id);
    st.lastShift = null;
    gsTurn(st, p, 'asks'); gsC(st, t).asked++;
    log(st, { type: 'ask', by: p.id, target: t, yes, cells: around(g, t).map((c) => c.id) });
    extra.ask = { target: t, yes };
    advance(st);
    return null;
  }

  if (msg.type === 'kill') {
    const t = msg.target;
    if (!Number.isInteger(t) || !alive(g, t)) return 'Этот уже мёртв';
    if (t === p.identity) return 'Себя нельзя';
    if (!isNear(g, p.identity, t)) return 'Убить можно только соседа своей личности';
    // посторонний (ничья личность) не умирает: ход потрачен, но все узнают, что это не игрок
    const victim = st.players.find((q) => q.identity === t);
    st.lastShift = null;
    if (victim) {
      g.flat().find((c) => c.id === t).dead = true;
      p.kills++;
      victim.identity = drawIdentity(st);
      gsTurn(st, p, 'hits'); gsC(st, t).hit++; gsP(st, victim).deaths++; gsC(st, victim.identity).ident++;
      log(st, { type: 'kill', by: p.id, target: t, victim: victim.id });
      extra.victim = victim.id;
    } else { gsTurn(st, p, 'misses'); gsC(st, t).miss++; log(st, { type: 'kill', by: p.id, target: t, victim: null }); }
    if (p.kills >= st.killsToWin) { finish(st, p.id, 'kills'); return null; }
    if (st.players.some((q) => q.identity == null)) {
      const best = [...st.players].sort((a, b) => b.kills - a.kills)[0];
      finish(st, best.id, 'empty');
      return null;
    }
    advance(st);
    return null;
  }
  return 'Непонятное действие';
}

export function autoPass(st) {
  if (st.phase !== 'playing') return;
  gsTurn(st, st.players[st.turn], 'passes');
  log(st, { type: 'pass', by: st.players[st.turn].id });
  advance(st);
}

export function removePlayer(st, idx) {
  const p = st.players[idx];
  const wasTurn = st.phase === 'playing' && st.turn === idx;
  st.players.splice(idx, 1);
  if (!st.players.length || st.phase !== 'playing') return;
  log(st, { type: 'left', name: p.name });
  if (idx < st.turn) st.turn--;
  if (st.turn >= st.players.length) st.turn = 0;
  if (st.players.length < MIN_PLAYERS) { finish(st, st.players[0].id, 'left'); return; }
  if (wasTurn) startTurn(st);
}

export function resetToLobby(st) {
  st.gs = null;
  st.phase = 'lobby'; st.grid = null; st.deck = []; st.log = []; st.winner = null; st.lastShift = null; st.turnDeadline = null;
  for (const p of st.players) { p.kills = 0; p.identity = null; }
}

// Что видит игрок: чужие личности скрыты до конца партии
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const end = st.phase === 'end';
  return {
    type: 'state', game: 'mono',
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, invite: st.inviteKey, max: st.maxPlayers },
    phase: st.phase, hostId: st.hostId, meId: me?.id || null,
    turnTime: st.turnTime, killsToWin: st.killsToWin || 3, askMode: st.askMode || 'near', skin: st.skin || 'ink', testMode: !!st.testMode,
    players: st.players.map((p) => ({
      id: p.id, name: p.name, kills: p.kills || 0, online: connected.has(p.token),
      virtual: !!p.virtual, ctrl: p.ctrl || null,
      identity: end || p === me ? p.identity : undefined,
    })),
    grid: st.grid || null, turn: st.turn, turnDeadline: st.phase === 'playing' ? st.turnDeadline || null : null,
    lastShift: st.lastShift || null, log: (st.log || []).slice(-80), winner: st.winner || null,
    chat: (st.chat || []).slice(-40),
  };
}
