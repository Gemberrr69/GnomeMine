// «Шлюз» - логика партии (чистые функции над state)
import { SIZE, C, ACTIONS, ACT_NAME, DIRS, DIR_NAME, TILES, DEADLY } from '../../public/otsek/defs.js';
export { SIZE, C, ACTIONS, ACT_NAME, DIRS, DIR_NAME, TILES, DEADLY };

export function rolesFor(n, mode) {
  if (mode === 'coop') return { pris: n, guard: 0, extra: 0 };
  // карт ролей на одну больше, чем игроков: охранников может быть меньше максимума или не быть вовсе
  if (n <= 5) return { pris: n, guard: 1 };
  if (n === 6) return { pris: 5, guard: 2 };
  return { pris: n - 1, guard: 2 };
}
export const deathLimit = (n, mode) => (mode === 'coop' ? (n <= 3 ? 1 : 2) : n <= 5 ? 1 : 2);
export const roundsFor = (mode) => (mode === 'coop' ? 8 : 10);

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rid = () => Math.random().toString(36).slice(2, 9);

function log(st, text, extra = {}) {
  st.log.push({ ts: Date.now(), text, id: (st.logSeq = (st.logSeq || 0) + 1), ...extra });
  if (st.log.length > 150) st.log.splice(0, st.log.length - 150);
}

// ---------- поле ----------
export function tileAt(st, x, y) { return st.grid[y]?.[x] ? st.tiles[st.grid[y][x]] : null; }
export function posOf(st, tileId) {
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (st.grid[y][x] === tileId) return { x, y };
  return null;
}
export const ppos = (st, p) => posOf(st, p.tile);

export function newGame(st) {
  const n = st.players.length;
  const mode = st.mode || 'suspicion';
  const r = rolesFor(n, mode);
  const deck = shuffle([...Array(r.pris).fill('pris'), ...Array(r.guard).fill('guard')]);
  if (mode !== 'coop') deck.push('pris'), shuffle(deck); // одна лишняя карта - охранника может и не быть
  st.players.forEach((p, i) => {
    p.role = mode === 'coop' ? 'pris' : deck[i];
    p.alive = true; p.prog = null; p.peeks = {}; p.jailed = false; p.spikesAt = null; p.vision = false; p.diedAt = null;
  });
  // режим тестировщика: создатель сам назначил охранников (видит это только он)
  const forced = st.testMode && mode !== 'coop' ? (st.traitors || []).filter((id) => st.players.some((p) => p.id === id)) : [];
  if (forced.length) for (const p of st.players) p.role = forced.includes(p.id) ? 'guard' : 'pris';
  // хотя бы один охранник всегда есть (просьба автора)
  if (mode !== 'coop' && !st.players.some((p) => p.role === 'guard')) st.players[Math.floor(Math.random() * n)].role = 'guard';
  // отсеки: центр, выход на внешнем кольце, остальное вперемешку
  st.tiles = {};
  const ids = [];
  const mk = (t) => { const id = rid(); st.tiles[id] = { id, t, open: false }; return id; };
  const center = mk('CENTER'); st.tiles[center].open = true;
  const exit = mk('EXIT');
  const rest = [];
  for (const [t, d] of Object.entries(TILES)) for (let i = 0; i < (d.count || 0) - (mode === 'coop' && t === 'EMPTY' ? 1 : 0); i++) rest.push(mk(t));
  if (mode === 'coop') rest.push(mk('KEY')); // в кооперативе выход открывается ключевым отсеком
  st.keyOn = mode !== 'coop';
  shuffle(rest);
  const outer = [], inner = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (x === C && y === C) continue;
    (x === 0 || y === 0 || x === SIZE - 1 || y === SIZE - 1 ? outer : inner).push([x, y]);
  }
  st.grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  st.grid[C][C] = center;
  const [ex, ey] = outer.splice(Math.floor(Math.random() * outer.length), 1)[0];
  st.grid[ey][ex] = exit;
  for (const [x, y] of [...outer, ...inner]) st.grid[y][x] = rest.pop();
  for (const p of st.players) p.tile = center;
  st.round = 0; st.deaths = 0; st.log = []; st.result = null;
  st.first = Math.floor(Math.random() * n);
  st.gameNo = (st.gameNo || 0) + 1;
  log(st, `Партия началась. ${mode === 'coop' ? 'Кооператив: все - узники.' : 'Среди узников есть охранники.'}`, { sys: true });
  startRound(st);
}

function alivePlayers(st) { return st.players.filter((p) => p.alive); }

export function maxActions(st, p) {
  const t = st.tiles[p.tile];
  return t && t.t === 'COLD' && t.open ? 1 : 2;
}

export function startRound(st) {
  st.round += 1;
  st.phase = 'program';
  st.step = null;
  for (const p of st.players) { p.prog = null; p.vision = false; }
  st.phaseStartedAt = Date.now();
  st.deadline = st.progTime ? Date.now() + st.progTime * 1000 : null;
  log(st, `Раунд ${st.round} из ${roundsFor(st.mode)}. Выберите по 2 действия.`, { sys: true });
}

// игрок выбирает действия на раунд
export function program(st, pIdx, acts) {
  if (st.phase !== 'program') return 'Сейчас не время планировать';
  const p = st.players[pIdx];
  if (!p.alive) return 'Ты выбыл';
  const max = maxActions(st, p);
  if (!Array.isArray(acts) || acts.length !== max) return max === 1 ? 'В холодном отсеке - только 1 действие' : 'Выбери 2 действия';
  if (acts.some((a) => !ACTIONS.includes(a))) return 'Неизвестное действие';
  if (acts.length === 2 && acts[0] === acts[1]) return 'Действия должны быть разными';
  p.prog = acts.map((a) => ({ a, done: false, shown: false }));
  if (alivePlayers(st).every((q) => q.prog)) startExec(st);
  return null;
}
export function autoProgram(st) {
  for (const p of alivePlayers(st)) if (!p.prog) p.prog = (maxActions(st, p) === 1 ? ['move'] : ['look', 'move']).map((a) => ({ a, done: false, shown: false, auto: true }));
  startExec(st);
}

function startExec(st) {
  st.phase = 'exec';
  const n = st.players.length;
  const order = [];
  for (let i = 0; i < n; i++) order.push((st.first + i) % n);
  st.queue = [];
  for (const slot of [0, 1]) for (const i of order) { const p = st.players[i]; if (p.alive && p.prog?.[slot]) st.queue.push({ pid: p.id, slot }); }
  log(st, 'Все выбрали действия. Выполняем по очереди.', { sys: true });
  nextStep(st);
}

function nextStep(st) {
  while (st.queue.length) {
    const s = st.queue.shift();
    const p = st.players.find((q) => q.id === s.pid);
    if (!p || !p.alive) continue;
    p.prog[s.slot].shown = true;
    st.step = { pid: p.id, slot: s.slot, a: p.prog[s.slot].a, startedAt: Date.now() };
    st.deadline = st.actTime ? Date.now() + st.actTime * 1000 : null;
    return;
  }
  endRound(st);
}

function endRound(st) {
  st.step = null;
  // шипы
  for (const p of alivePlayers(st)) {
    if (p.spikesAt != null && st.round >= p.spikesAt) {
      const t = st.tiles[p.tile];
      if (t.t === 'SPIKES') kill(st, p, 'пресс');
      p.spikesAt = null;
    }
  }
  if (st.phase === 'end') return;
  if (st.round >= roundsFor(st.mode)) return finish(st, 'guards', 'Время вышло - комплекс не выпустил узников.');
  const n = st.players.length;
  for (let i = 1; i <= n; i++) { const j = (st.first + i) % n; if (st.players[j].alive) { st.first = j; break; } }
  startRound(st);
}

function kill(st, p, why) {
  if (!p.alive) return;
  p.alive = false; p.diedAt = st.round;
  log(st, `${p.name} погибает (${why}).`, { sys: true, death: p.id });
  if (p.role === 'pris') st.deaths = (st.deaths || 0) + 1;
  const lim = deathLimit(st.players.length, st.mode);
  if (st.deaths >= lim) finish(st, 'guards', st.mode === 'coop' ? 'Погибло слишком много узников.' : `Погибло узников: ${st.deaths}. Охрана победила.`);
}

function finish(st, winner, why) {
  if (st.phase === 'end') return;
  st.phase = 'end'; st.step = null; st.queue = []; st.deadline = null;
  st.result = { winner, why, roles: Object.fromEntries(st.players.map((p) => [p.id, p.role])) };
  for (const t of Object.values(st.tiles)) t.open = true;
  log(st, why, { sys: true });
}

// вход игрока в отсек (с открытием и эффектом)
function enter(st, p, tileId, depth = 0) {
  const t = st.tiles[tileId];
  const was = t.open;
  t.open = true;
  p.tile = tileId; p.jailed = false; p.spikesAt = null;
  if (!was) log(st, `Открыт отсек: ${TILES[t.t].name}.`, { sys: true, tile: tileId });
  switch (t.t) {
    case 'ACID': kill(st, p, 'газ'); break;
    case 'SPIKES': p.spikesAt = st.round + 1; log(st, `${p.name} под прессом - нужно выйти до конца следующего раунда.`, { sys: true }); break;
    case 'PRISON': p.jailed = true; break;
    case 'KEY': if (!st.keyOn) { st.keyOn = true; log(st, `${p.name} включает пульт - шлюз открыт!`, { sys: true }); } break;
    case 'VISION': p.vision = true; break;
    case 'TWIN': {
      const other = Object.values(st.tiles).find((q) => q.t === 'TWIN' && q.id !== t.id);
      if (other && other.open && depth < 2) { p.tile = other.id; log(st, `${p.name} уезжает на втором лифте.`, { sys: true }); }
      break;
    }
    case 'ILLUSION': {
      const hidden = Object.values(st.tiles).filter((q) => !q.open);
      if (hidden.length && depth < 2) {
        const h = hidden[Math.floor(Math.random() * hidden.length)];
        const a = posOf(st, t.id), b = posOf(st, h.id);
        st.grid[a.y][a.x] = h.id; st.grid[b.y][b.x] = t.id;
        log(st, `Мираж! Отсек поменялся местами с закрытым.`, { sys: true });
        enter(st, p, h.id, depth + 1);
      }
      break;
    }
  }
}

function inGrid(x, y) { return x >= 0 && y >= 0 && x < SIZE && y < SIZE; }

// выполнить текущее действие
export function act(st, pIdx, msg, extra = {}) {
  if (st.phase !== 'exec' || !st.step) return 'Сейчас нельзя';
  const p = st.players[pIdx];
  if (st.step.pid !== p.id) return 'Сейчас не твоё действие';
  const a = st.step.a;
  const pos = ppos(st, p);
  const slot = st.step.slot;
  const done = (text) => {
    p.prog[slot].done = true;
    if (text) log(st, text, { pid: p.id, a });
    if (st.phase === 'exec') nextStep(st);
    return null;
  };
  if (msg.skip) return done(`${p.name}: ${ACT_NAME[a]} - пропускает.`);
  const d = DIRS[msg.dir];

  if (a === 'look') {
    if (!d) return 'Выбери направление';
    if (st.tiles[p.tile].t === 'DARK') return 'Из тёмного отсека подглядывать нельзя';
    const x = pos.x + d[0], y = pos.y + d[1];
    if (!inGrid(x, y)) return 'Там стена';
    const t = tileAt(st, x, y);
    p.peeks[t.id] = t.t;
    extra.private = { peek: { x, y, t: t.t }, text: `Ты подглядел: ${TILES[t.t].name}. ${TILES[t.t].text}` };
    return done(`${p.name} подглядывает ${DIR_NAME[msg.dir]}.`);
  }
  if (a === 'move') {
    if (p.jailed) { p.jailed = false; return done(`${p.name} выбирается из камеры.`); }
    if (!d) return 'Выбери направление';
    const x = pos.x + d[0], y = pos.y + d[1];
    if (!inGrid(x, y)) return 'Там стена';
    const t = tileAt(st, x, y);
    if (t.t === 'FLOOD') {
      const was = t.open; t.open = true;
      return done(`${p.name} пытается пройти ${DIR_NAME[msg.dir]}, но отсек затоплен${was ? '' : ' (открыт)'}.`);
    }
    log(st, `${p.name} идёт ${DIR_NAME[msg.dir]}.`, { pid: p.id, a });
    enter(st, p, t.id);
    return done(null);
  }
  if (a === 'push') {
    if (st.tiles[p.tile].t === 'CENTER') return 'В центральном отсеке толкаться нельзя';
    const v = st.players.find((q) => q.id === msg.target);
    if (!v || v === p || !v.alive || v.tile !== p.tile) return 'Толкнуть можно только того, кто в твоём отсеке';
    if (!d) return 'Выбери направление';
    const x = pos.x + d[0], y = pos.y + d[1];
    if (!inGrid(x, y)) return 'Там стена';
    const t = tileAt(st, x, y);
    if (t.t === 'FLOOD') { t.open = true; return done(`${p.name} толкает ${v.name} ${DIR_NAME[msg.dir]}, но там затоплено.`); }
    log(st, `${p.name} толкает ${v.name} ${DIR_NAME[msg.dir]}!`, { pid: p.id, a, target: v.id });
    enter(st, v, t.id);
    return done(null);
  }
  if (a === 'control') {
    const axis = msg.axis, dir = msg.dir === 1 ? 1 : msg.dir === -1 ? -1 : 0;
    if (!dir || (axis !== 'row' && axis !== 'col')) return 'Выбери ряд и направление';
    const line = axis === 'row' ? pos.y : pos.x;
    if (line === C) return 'Центральный ряд и столбец не двигаются';
    const cells = [];
    for (let i = 0; i < SIZE; i++) cells.push(axis === 'row' ? [i, line] : [line, i]);
    const ids = cells.map(([x, y]) => st.grid[y][x]);
    // побег: выход уезжает за край, а все живые узники внутри
    const exitId = Object.values(st.tiles).find((t) => t.t === 'EXIT').id;
    const ei = ids.indexOf(exitId);
    if (ei >= 0 && ((dir === 1 && ei === SIZE - 1) || (dir === -1 && ei === 0))) {
      const need = st.players.filter((q) => q.alive && q.role === 'pris');
      if (need.length && need.every((q) => q.tile === exitId) && !st.keyOn) return 'Шлюз заперт: сначала найдите пульт';
      if (need.length && need.every((q) => q.tile === exitId)) {
        log(st, `${p.name} сдвигает шлюз за край комплекса!`, { pid: p.id, a });
        p.prog[slot].done = true;
        finish(st, 'pris', 'Побег! Узники вырвались из комплекса.');
        return null;
      }
    }
    const moved = dir === 1 ? [ids[SIZE - 1], ...ids.slice(0, SIZE - 1)] : [...ids.slice(1), ids[0]];
    cells.forEach(([x, y], i) => { st.grid[y][x] = moved[i]; });
    const nm = axis === 'row' ? `ряд ${line + 1}` : `столбец ${line + 1}`;
    return done(`${p.name} сдвигает ${nm} ${axis === 'row' ? (dir === 1 ? 'вправо' : 'влево') : (dir === 1 ? 'вниз' : 'вверх')}.`);
  }
  return 'Неизвестное действие';
}

// обзорный отсек: посмотреть любой закрытый отсек (один раз, до конца раунда)
export function vision(st, pIdx, msg, extra = {}) {
  const p = st.players[pIdx];
  if (!p.vision || !p.alive) return 'Нечего смотреть';
  const t = tileAt(st, msg.x | 0, msg.y | 0);
  if (!t || t.open) return 'Выбери закрытый отсек';
  p.vision = false;
  p.peeks[t.id] = t.t;
  extra.private = { peek: { x: msg.x | 0, y: msg.y | 0, t: t.t }, text: `Обзор: там ${TILES[t.t].name}. ${TILES[t.t].text}` };
  return null;
}

// таймер: пропустить зависшее действие
export function timeout(st) {
  if (st.phase === 'program') return autoProgram(st);
  if (st.phase === 'exec' && st.step) {
    const i = st.players.findIndex((q) => q.id === st.step.pid);
    act(st, i, { skip: true });
  }
}

export function removePlayer(st, idx) {
  const p = st.players[idx];
  if (st.phase === 'program' || st.phase === 'exec') {
    if (p.alive) { p.alive = false; log(st, `${p.name} выбывает из игры.`, { sys: true }); }
    if (st.step?.pid === p.id) nextStep(st);
    if (st.phase === 'program' && alivePlayers(st).every((q) => q.prog)) startExec(st);
  }
}

export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const end = st.phase === 'end';
  const grid = st.grid ? st.grid.map((row, y) => row.map((id, x) => {
    const t = st.tiles[id];
    return { id, open: t.open, t: t.open ? t.t : null, peek: !t.open && me?.peeks?.[id] ? me.peeks[id] : null };
  })) : null;
  return {
    type: 'state', now: Date.now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { mode: st.mode || 'suspicion', actTime: st.actTime || 0, progTime: st.progTime || 0, testMode: !!st.testMode },
    traitors: st.testMode && me && me.id === st.hostId ? st.traitors || [] : undefined, // только создателю
    phase: st.phase, round: st.round || 0, rounds: roundsFor(st.mode), hostId: st.hostId, meId: me ? me.id : null,
    deadline: st.deadline || null, keyOn: !!st.keyOn, deaths: st.deaths || 0, deathLimit: deathLimit(st.players.length, st.mode),
    step: st.step ? { pid: st.step.pid, slot: st.step.slot, a: st.step.a } : null,
    first: st.players[st.first]?.id || null,
    grid,
    players: st.players.map((p) => {
      const pos = st.grid && p.tile ? posOf(st, p.tile) : null;
      return {
        id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.virtual ? p.ctrl || 'host' : undefined,
        alive: p.alive !== false, x: pos?.x, y: pos?.y,
        role: end || p === me ? p.role || null : null,
        ready: !!p.prog, // выбрал ли действия
        prog: p.prog ? p.prog.map((s) => (s.shown || p === me || end ? { a: s.a, done: s.done } : { a: null, done: s.done })) : null,
        jailed: !!p.jailed, spikes: p.spikesAt != null,
      };
    }),
    me: me ? { maxActions: st.grid ? maxActions(st, me) : 2, vision: !!me.vision, peeks: me.peeks || {} } : null,
    result: st.result || null,
    log: (st.log || []).slice(-60),
    chat: (st.chat || []).slice(-40),
  };
}
