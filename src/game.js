// Серверная логика партии. Чистые функции над объектом state.
import {
  CARDS, GOAL_POS, goalPos, TOOLS, TOOL_NAME, key, rolesFor, handSize, sabReward,
  buildDeck, buildSabDeck, shuffle, computeReach, canPlace, revealGoals,
  DIRS, DEAD_OF, CONN_OF, portalMask, parseKey, rotsFor, rotQ, cellOpen,
} from '../public/shared/rules.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const ROUNDS = 3;
export const TURN_TIMES = [0, 30, 60, 90];
export const NEXT_ROUND_DELAY = 60 * 1000; // авто-переход к следующему раунду

const TOOL_ACC = { pick: 'кирку', lamp: 'фонарь', cart: 'вагонетку' };
const GOAL_NAME = { '-2': 'верхнюю', '0': 'среднюю', '2': 'нижнюю' };

function log(st, text, extra = {}) {
  if (st.dark && !extra.sys && !extra.public) extra = { ...extra, dark: st.dark.id };
  st.log.push({ ts: Date.now(), text, round: st.round || 0, ...extra });
  if (st.log.length > 120) st.log.splice(0, st.log.length - 120);
}
// ход в историю раунда (для журнала, подсветки и повтора)
function move(st, m, played) {
  st.moveN = (st.moveN || 0) + 1;
  const rec = { n: st.moveN, ts: Date.now(), ...m };
  if (st.dark) { rec.dark = st.dark.id; if (m.pid) st.dark.snaps[m.pid] = snapshot(st.board); }
  st.history.push(rec);
  // последние 3 сыгранные обычные карты (для карты «Копия»)
  const pt = played || m.t; // карта сокровищ и обвал не пишут t в историю, но тоже копируются
  if (pt && m.a !== 'pass' && m.a !== 'drill' && CARDS[pt] && CARDS[pt].kind !== 'sab' && CARDS[pt].kind !== 'drill' && !CARDS[pt].exit) {
    st.recent = [...(st.recent || []), pt].slice(-3);
  }
  afterMove(st);
  return rec;
}

// эффекты, зависящие от числа ходов: осыпающиеся туннели, конец тьмы
function afterMove(st) {
  for (const c of Object.values(st.board)) {
    if (CARDS[c.t]?.crumble) c.collapsed = !c.fixed && ((st.moveN - (c.n || 0)) % 3) === 2;
  }

  if (st.traps?.length) st.traps = st.traps.filter((t) => st.moveN <= t.until); // ловит 5 ходов
  if (st.falseTrail && st.moveN > st.falseTrail.until) st.falseTrail = null;
  // гнилая крепь: туннель обваливается сам
  if (st.rots?.length) {
    const due = st.rots.filter((r) => st.moveN >= r.at);
    st.rots = st.rots.filter((r) => st.moveN < r.at);
    for (const r of due) {
      const k = key(r.x, r.y), c = st.board[k];
      if (!c || CARDS[c.t].kind !== 'path' || c.hidden || (r.n != null && c.n !== r.n)) continue; // карту уже обвалили и положили другую
      delete st.board[k];
      if (c.link && st.board[c.link]) delete st.board[c.link].link;
      log(st, 'Крепь сгнила - туннель обвалился сам.', { sys: true, public: true, x: r.x, y: r.y, rotfall: true });
    }
  }

}
function onCircleEnd(st) {
  st.circle = (st.circle || 0) + 1;
  if (st.dark && st.dark.untilCircle != null && st.circle >= st.dark.untilCircle) endDark(st, false);
  if (st.rust && st.circle >= st.rust.untilCircle) st.rust = null;
  // сквозняк: случайный туннель поворачивается на случайный угол (может и на 360)
  for (; st.draftPending > 0; st.draftPending--) {
    const cells = Object.entries(st.board).filter(([, c]) => !c.hidden && CARDS[c.t].kind === 'path' && !CARDS[c.t].portal && !CARDS[c.t].exit);
    if (!cells.length) break;
    const [k, c] = cells[Math.floor(Math.random() * cells.length)];
    const q = Math.floor(Math.random() * 4);
    if (c.open != null) c.open = rotQ(c.open, q); else c.rot = ((c.rot || 0) + q) % 4;
    const [x, y] = parseKey(k);
    log(st, q ? `Сквозняк! Туннель повернуло на ${q * 90}°.` : 'Сквозняк! Туннель провернуло на полный круг - ничего не изменилось.', { sys: true, public: true, x, y, draft: true });
  }
  // заминка: случайный игрок (может быть и сам вредитель) пропустит ход
  for (; st.stallPending > 0; st.stallPending--) {
    const q = st.players[Math.floor(Math.random() * st.players.length)];
    q.skip = true;
    log(st, `Заминка! ${q.name} пропустит следующий ход.`, { sys: true, public: true, stall: true });
  }
  // «Глубины»: поломка сама проходит через 3 полных круга
  if (false) { // самопочинка поломок отключена
    for (const q of st.players) for (const [tool, at] of Object.entries(q.brokenAt || {})) {
      if (!q.broken?.[tool]) { delete q.brokenAt[tool]; continue; }
      if (st.circle - at >= 5) { q.broken[tool] = false; delete q.brokenAt[tool]; log(st, `${q.name}: ${TOOL_NOM[tool]} снова в порядке (прошло 5 кругов).`, { sys: true }); }
    }
  }
  if (st.darkPending && !st.dark) {
    st.darkPending = false;
    st.darkSeq = (st.darkSeq || 0) + 1;
    st.dark = { id: st.darkSeq, untilCircle: st.circle + 2, snaps: {} };
    for (const q of st.players) st.dark.snaps[q.id] = snapshot(st.board);
    log(st, 'Круг закончился - и наступила тьма! Два круга поле видно только в свой ход, метки авторов пропали.', { sys: true, public: true });
  }
}
export const DRILL_TYPES = ['X', 'TV', 'TH', 'IV', 'IH', 'LA', 'LB', 'dX', 'dTV', 'dTH', 'dIV', 'dIH', 'dLA', 'dLB', 'dN', 'dE'];
// ржавчина: ремонт уходит впустую
function rusted(st, p, hi, card) {
  if (!st.rust) return false;
  st.rust = null;
  p.hand.splice(hi, 1);
  move(st, { pid: p.id, a: 'rusted', t: card.t });
  log(st, 'Ржавчина! Ремонт рассыпался в руках и не сработал.', { sys: true, public: true, rust: true });
  drawCard(st, p);
  advance(st);
  return true;
}
const TOOL_NOM = { pick: 'кирка', lamp: 'фонарь', cart: 'вагонетка' };
function markBroken(st, p, tool) { p.brokenAt = { ...(p.brokenAt || {}), [tool]: st.circle || 0 }; }

function endDark(st, byLamp) {
  st.dark = null;
  log(st, byLamp ? 'Фонарь разогнал тьму. Снова всё видно.' : 'Тьма рассеялась.', { sys: true });
}

export function newGame(st) {
  const nug = [];
  for (let i = 0; i < 16; i++) nug.push(1);
  for (let i = 0; i < 8; i++) nug.push(2);
  for (let i = 0; i < 4; i++) nug.push(3);
  st.nuggets = shuffle(nug);
  st.round = 0;
  for (const p of st.players) { p.gold = 0; p.goldHistory = []; }
  st.turn = Math.floor(Math.random() * st.players.length);
  st.log = [];
  st.gameNo = (st.gameNo || 0) + 1;
  startRound(st);
}

export function startRound(st) {
  const n = st.players.length;
  st.round += 1;
  st.phase = 'playing';
  st.result = null;
  st.ready = [];
  st.nextRoundAt = null;
  st.suspects = {};
  st.history = [];
  st.moveN = 0;
  st.roundSab = {};
  st.roundStartedAt = Date.now();
  const r = rolesFor(n);
  const roles = shuffle([...Array(r.sab).fill('sab'), ...Array(r.dig).fill('dig')]);
  // домашнее правило: хотя бы один вредитель всегда есть (в оригинале при 3-4 игроках его может не быть)
  if (!roles.slice(0, n).includes('sab')) roles[Math.floor(Math.random() * n)] = 'sab';
  // режим тестировщика: создатель сам назначил вредителей (видит это только он)
  const forced = st.testMode ? (st.traitors || []).filter((id) => st.players.some((p) => p.id === id)) : [];
  if (forced.length) st.players.forEach((p, i) => { roles[i] = forced.includes(p.id) ? 'sab' : 'dig'; });
  const deck = shuffle(buildDeck(st.mode));
  st.sabDeck = st.mode === 'deep' ? shuffle(buildSabDeck()) : [];
  st.dark = null; st.steal = null; st.recent = []; st.traps = []; st.falseTrail = null; st.rots = []; st.rust = null; st.draftPending = 0; st.stallPending = 0;
  st.nextId = st.nextId || 1;
  const hs = handSize(n);
  st.players.forEach((p, i) => {
    p.role = roles[i];
    p.broken = { pick: false, lamp: false, cart: false };
    p.brokenAt = {};
    delete p.skip;
    p.peeks = {};
    p.sab = [];
    p.hand = [];
    for (let k = 0; k < hs; k++) p.hand.push({ id: st.nextId++, t: deck.pop() });
  });
  st.deck = deck;
  const goals = shuffle(['GOLD', 'COAL_A', 'COAL_B']);
  st.board = { [key(0, 0)]: { t: 'START', rot: 0 } };
  goalPos(st.mode).forEach(([x, y], i) => { st.board[key(x, y)] = { t: goals[i], rot: 0, hidden: true }; });
  st.circleStart = st.turn; st.circle = 0; st.darkPending = false;
  log(st, `Раунд ${st.round}. Первым ходит ${st.players[st.turn].name}.`, { sys: true });
  startTurn(st);
}

export function startTurn(st) {
  st.turnStartedAt = Date.now();
  st.turnDeadline = st.turnTime ? Date.now() + st.turnTime * 1000 : null;
}

function drawCard(st, p) {
  if (!st.deck.length) return; // колода кончилась - добора нет, тайных карт тоже
  p.hand.push({ id: st.nextId++, t: st.deck.pop() });
  // вредителю иногда достаётся особая карта (только в «Глубинах»)
  if (p.role === 'sab' && st.sabDeck?.length && p.sab.length < 2 && Math.random() < 0.35) {
    p.sab.push({ id: st.nextId++, t: st.sabDeck.pop() });
  }
}

function advance(st) {
  const n = st.players.length;
  // подложенный тупик: у ходившего тикает срок, через 3 его хода карта снова нормальная
  const mover = st.players[st.turn];
  for (const c of mover?.hand || []) if (c.fake && --c.fakeLeft <= 0) { delete c.fake; delete c.fakeLeft; }
  // осыпающийся туннель мог снова открыть дорогу к цели
  const rv = revealGoals(st.board, st.mode);
  for (const g of rv) {
    if (g.t === 'GOLD') { endRound(st, 'dig', st.turn); return; }
    log(st, `Открыта ${GOAL_NAME[g.y]} цель - там уголь.`, { sys: true, x: g.x, y: g.y });
  }
  for (let i = 1; i <= 2 * n; i++) { // второй проход: карты остались только у того, кто пропускал ход
    const j = (st.turn + i) % n;
    if (st.players[j].skip && st.players[j].hand.length) {
      delete st.players[j].skip;
      log(st, `${st.players[j].name} пропускает ход (заминка).`, { sys: true, public: true });
      continue;
    }
    if (st.players[j].hand.length) {
      // круг закончился, если прошли мимо (или пришли к) того, кто начинал раунд
      let wrapped = false;
      for (let k = 1; k <= Math.min(i, n); k++) if ((st.turn + k) % n === (st.circleStart || 0) % n) wrapped = true;
      st.turn = j;
      if (wrapped) onCircleEnd(st);
      startTurn(st);
      return;
    }
  }
  endRound(st, 'sab'); // ни у кого нет карт
}

function endRound(st, winner, finderIdx = null) {
  st.phase = 'roundEnd';
  st.turnDeadline = null;
  st.dark = null; st.steal = null;
  const n = st.players.length;
  const gains = {};
  st.players.forEach((p) => { gains[p.id] = 0; });
  for (const [x, y] of goalPos(st.mode)) { const g = st.board[key(x, y)]; if (g) g.hidden = false; }
  if (winner === 'dig') {
    // искатели тянут столько карт золота, сколько игроков; при 3-4 игроках +1 карта (домашнее правило баланса)
    const draw = Math.min(n + (n <= 4 ? 1 : 0), 9);
    const cards = [];
    for (let i = 0; i < draw && st.nuggets.length; i++) cards.push(st.nuggets.pop());
    cards.sort((a, b) => b - a);
    const order = [];
    let start = finderIdx;
    if (st.players[start].role !== 'dig') {
      for (let i = 1; i <= n; i++) { const j = (finderIdx - i + n) % n; if (st.players[j].role === 'dig') { start = j; break; } }
    }
    for (let i = 0; i < n; i++) { const j = (start - i + n) % n; if (st.players[j].role === 'dig') order.push(j); }
    let k = 0;
    while (cards.length && order.length) { gains[st.players[order[k % order.length]].id] += cards.shift(); k++; }
    log(st, `Золото найдено! Победили золотоискатели.`, { sys: true });
  } else {
    const sabs = st.players.filter((p) => p.role === 'sab');
    // при 3 игроках единственный вредитель получает 3, а не 4 (домашнее правило баланса)
    const amount = n === 3 ? 3 : sabReward(sabs.length);
    for (const p of sabs) gains[p.id] = amount;
    log(st, `Золото не нашли. Победили вредители.`, { sys: true });
  }
  for (const p of st.players) { p.gold += gains[p.id]; p.goldHistory.push(gains[p.id]); }
  const guesses = {};
  for (const [from, to] of Object.entries(st.suspects || {})) {
    const t = st.players.find((p) => p.id === to);
    if (t) guesses[from] = { target: to, right: t.role === 'sab' };
  }
  st.result = {
    winner, gains, guesses,
    roles: Object.fromEntries(st.players.map((p) => [p.id, p.role])),
    finder: finderIdx != null ? st.players[finderIdx].id : null,
  };
  st.lastMover = st.turn;
  st.ready = [];
  // запись для статистики реальных матчей
  const acts = {};
  for (const m of st.history || []) {
    if (!m.pid) continue;
    const a = acts[m.pid] ||= {};
    const k = m.a === 'pass' && m.auto ? 'autopass' : m.a;
    a[k] = (a[k] || 0) + 1;
    if (m.t && CARDS[m.t] && ['path', 'dead'].includes(m.a) && (CARDS[m.t].portal || CARDS[m.t].crumble)) a[m.t] = (a[m.t] || 0) + 1;
  }
  const goldAt = goalPos(st.mode).find(([x, y]) => st.board[key(x, y)]?.t === 'GOLD');
  (st.statsQueue ||= []).push({
    kind: 'round', ts: Date.now(), room: st.code, game: st.gameNo || 0, round: st.round, mode: st.mode || 'classic',
    n, test: !!st.testMode, winner, turns: st.moveN || 0, durationMs: Date.now() - (st.roundStartedAt || Date.now()),
    finder: finderIdx != null ? st.players[finderIdx].name : null, goldY: goldAt ? goldAt[1] : null,
    players: st.players.map((p) => ({ name: p.name, role: p.role, gain: gains[p.id], virtual: !!p.virtual, acts: acts[p.id] || {}, sab: st.roundSab?.[p.id] || {} })),
  });
  if (st.round >= ROUNDS) {
    st.phase = 'gameEnd';
    st.nextRoundAt = null;
    const best = Math.max(...st.players.map((p) => p.gold));
    const winners = st.players.filter((p) => p.gold === best).map((p) => p.name);
    log(st, `Игра окончена! Победа: ${winners.join(', ')} (${best} золота).`, { sys: true });
    // статистика компании за всё время комнаты
    (st.statsQueue ||= []).push({
      kind: 'game', ts: Date.now(), room: st.code, game: st.gameNo || 0, mode: st.mode || 'classic', n, test: !!st.testMode,
      players: st.players.map((p) => ({ name: p.name, gold: p.gold, virtual: !!p.virtual, win: p.gold === best })),
    });
    st.stats ||= {};
    for (const p of st.players) {
      const s = (st.stats[p.name] ||= { games: 0, wins: 0, gold: 0 });
      s.games++; s.gold += p.gold; if (p.gold === best) s.wins++;
    }
  } else {
    st.nextRoundAt = Date.now() + NEXT_ROUND_DELAY;
  }
}

export function nextRound(st) {
  if (st.phase !== 'roundEnd') return 'Раунд ещё не закончен';
  st.turn = (st.lastMover + 1) % st.players.length;
  startRound(st);
  return null;
}

// Ход игрока. Возвращает строку с ошибкой или null. extra.private - приватное сообщение.
export function play(st, pIdx, msg, extra = {}, auto = false) {
  if (st.phase !== 'playing') return 'Сейчас нельзя ходить';
  if (st.turn !== pIdx) return 'Сейчас не ваш ход';
  const p = st.players[pIdx];
  const hi = p.hand.findIndex((c) => c.id === msg.cardId);
  if (hi < 0) return 'Нет такой карты';
  const card = p.hand[hi];
  const def = CARDS[card.t];

  if (msg.type === 'discard') {
    p.hand.splice(hi, 1);
    move(st, { pid: p.id, a: 'pass', auto });
    log(st, auto ? `${p.name} не успевает - пас.` : `${p.name} пасует.`, { pid: p.id });
    drawCard(st, p);
    advance(st);
    return null;
  }

  const act = msg.action;
  if (act === 'path') {
    if (def.kind !== 'path') return 'Это не карта туннеля';
    if (TOOLS.some((t) => p.broken[t])) return 'У вас сломан инструмент - строить нельзя';
    const x = msg.x | 0, y = msg.y | 0;
    let rot = (msg.rot | 0) & 3;
    if (st.mode !== 'deep') rot = rot === 1 || rot === 3 ? 2 : rot; // классика: 0 или 180° (старые клиенты шлют 1)
    if (!rotsFor(st.mode).includes(rot)) rot = 0;
    const realT = card.fake || card.t; // подложенный тупик выглядит как обычная карта
    const reach = computeReach(st.board);
    if (!canPlace(st.board, realT, x, y, rot, reach)) return 'Сюда эту карту положить нельзя';
    p.hand.splice(hi, 1);
    const n = (st.moveN || 0) + 1;
    const cell = { t: realT, rot, by: p.id, n };
    let exitAt = null;
    if (CARDS[realT].portal) {
      cell.open = portalMask(st.board, x, y);
      cell.rot = 0;
      exitAt = spawnPortalExit(st, x, y);
      if (exitAt) { cell.link = key(exitAt[0], exitAt[1]); }
    }
    st.board[key(x, y)] = cell;
    if (exitAt) st.board[key(exitAt[0], exitAt[1])] = { t: 'PORTAL_X', rot: 0, by: p.id, n, link: key(x, y) };
    const revealed = revealGoals(st.board, st.mode);
    const dead = !CARDS[realT].conn && !CARDS[realT].portal;
    move(st, { pid: p.id, a: dead ? 'dead' : 'path', t: realT, x, y, rot, revealed, open: cell.open, exit: exitAt ? { x: exitAt[0], y: exitAt[1] } : undefined, forged: card.fake ? true : undefined });
    if (card.fake) log(st, `${p.name} кладёт туннель... а это оказался тупик! Кто-то подменил карту.`, { pid: p.id, x, y, n });
    else if (CARDS[realT].portal) log(st, exitAt ? `${p.name} открывает портал - выход появился рядом.` : `${p.name} ставит портал, но выходу некуда появиться.`, { pid: p.id, x, y, n });
    else log(st, dead ? `${p.name} кладёт тупик.` : `${p.name} прокладывает туннель.`, { pid: p.id, x, y, n });
    // капкан: построил вплотную (или на него) - ломается вагонетка
    const trap = (st.traps || []).find((t) => Math.abs(t.x - x) + Math.abs(t.y - y) <= 1);
    if (trap) {
      st.traps = st.traps.filter((t) => t !== trap);
      p.broken.cart = true; markBroken(st, p, 'cart');
      log(st, `Капкан! ${p.name} ломает вагонетку.`, { sys: true, public: true, x: trap.x, y: trap.y, trap: true });
    }
    let gold = false;
    for (const g of revealed) {
      if (g.t === 'GOLD') gold = true;
      else log(st, `Открыта ${GOAL_NAME[g.y]} цель - там уголь.`, { sys: true, x: g.x, y: g.y });
    }
    if (gold) { endRound(st, 'dig', pIdx); return null; }
    drawCard(st, p);
    advance(st);
    return null;
  }

  if (act === 'tool') {
    const ti = st.players.findIndex((q) => q.id === msg.target);
    if (ti < 0) return 'Нет такого игрока';
    const tp = st.players[ti];
    if (def.kind === 'break') {
      const tool = def.tools[0];
      if (tp.broken[tool]) return `У игрока уже сломан(а) ${TOOL_NAME[tool]}`;
      tp.broken[tool] = true; markBroken(st, tp, tool);
      move(st, { pid: p.id, a: 'break', t: card.t, target: tp.id, tool });
      log(st, tp === p ? `${p.name} ломает ${TOOL_ACC[tool]} сам себе.` : `${p.name} ломает ${TOOL_ACC[tool]} игроку ${tp.name}.`, { pid: p.id, target: tp.id });
    } else if (def.kind === 'fix') {
      const tool = msg.tool && def.tools.includes(msg.tool) ? msg.tool : def.tools.find((t) => tp.broken[t]);
      const darkFix = false && st.dark && def.tools.includes('lamp') && (!tool || !tp.broken[tool] || msg.tool === 'lamp' || msg.clearDark);
      if (darkFix) {
        p.hand.splice(hi, 1);
        if (tool && tp.broken[tool] && tool === 'lamp') tp.broken.lamp = false;
        move(st, { pid: p.id, a: 'fix', t: card.t, target: tp.id, tool: 'lamp', clearDark: true });
        endDark(st, true);
        drawCard(st, p);
        advance(st);
        return null;
      }
      if (!tool || !tp.broken[tool]) return 'Этой картой нечего чинить у этого игрока';
      if (rusted(st, p, hi, card)) return null;
      tp.broken[tool] = false;
      move(st, { pid: p.id, a: 'fix', t: card.t, target: tp.id, tool });
      log(st, tp === p ? `${p.name} чинит себе ${TOOL_ACC[tool]}.` : `${p.name} чинит ${TOOL_ACC[tool]} игроку ${tp.name}.`, { pid: p.id, target: tp.id });
    } else return 'Эта карта не для игроков';
    p.hand.splice(hi, 1);
    drawCard(st, p);
    advance(st);
    return null;
  }

  if (act === 'shore') { // отключено: ремонт чинит только инструменты
    return 'Ремонт чинит только инструменты';
    if (def.kind !== 'fix' || !def.tools.includes('cart')) return 'Укрепить можно только ремонтом вагонетки';
    const k = key(msg.x | 0, msg.y | 0);
    const c = st.board[k];
    if (!c || !CARDS[c.t].crumble) return 'Укреплять можно только осыпающийся туннель';
    if (c.fixed) return 'Этот туннель уже укреплён';
    if (rusted(st, p, hi, card)) return null;
    c.fixed = true; c.collapsed = false;
    p.hand.splice(hi, 1);
    move(st, { pid: p.id, a: 'shore', t: card.t, x: msg.x | 0, y: msg.y | 0 });
    log(st, `${p.name} укрепляет осыпающийся туннель.`, { pid: p.id, x: msg.x | 0, y: msg.y | 0 });
    drawCard(st, p);
    advance(st);
    return null;
  }

  if (act === 'unblock') { // отключено: тупики снова нельзя расчистить
    return 'Тупик расчистить нельзя';
    if (def.kind !== 'fix' || !def.tools.includes('pick')) return 'Тупик чинится ремонтом кирки';
    const x = msg.x | 0, y = msg.y | 0, c = st.board[key(x, y)];
    if (!c || !CONN_OF[c.t]) return 'Это не тупик';
    if (rusted(st, p, hi, card)) return null;
    c.t = CONN_OF[c.t];
    p.hand.splice(hi, 1);
    const revealed = revealGoals(st.board, st.mode);
    move(st, { pid: p.id, a: 'unblock', t: card.t, x, y, revealed });
    log(st, `${p.name} расчищает тупик.`, { pid: p.id, x, y });
    if (revealed.some((g) => g.t === 'GOLD')) { endRound(st, 'dig', pIdx); return null; }
    drawCard(st, p);
    advance(st);
    return null;
  }

  if (act === 'search') { // обыск: посмотреть руку игрока
    if (def.kind !== 'search') return 'Это не обыск';
    const t = st.players.find((q) => q.id === msg.target);
    if (!t || t === p) return 'Выбери, кого обыскать';
    p.hand.splice(hi, 1);
    extra.reveal = { target: t.id, name: t.name, cards: t.hand.map((c) => c.t) };
    move(st, { pid: p.id, a: 'search', t: card.t, target: t.id });
    log(st, `${p.name} обыскивает игрока ${t.name}.`, { pid: p.id, target: t.id });
    drawCard(st, p);
    advance(st);
    return null;
  }

  if (act === 'drill') { // бур сейчас выключен (нет в колоде) // бур: превратить карту на поле в любую другую, соседи подстраиваются
    if (def.kind !== 'drill') return 'Это не бур';
    const x = msg.x | 0, y = msg.y | 0, k = key(x, y), c = st.board[k];
    if (!c || CARDS[c.t].kind !== 'path' || CARDS[c.t].portal || CARDS[c.t].exit) return 'Бурить можно обычную карту туннеля на поле';
    const pick = msg.pick;
    if (!DRILL_TYPES.includes(pick)) return 'Выбери, во что превратить';
    const rot = (msg.rot | 0) & 3;
    p.hand.splice(hi, 1);
    st.board[k] = { t: pick, rot, by: p.id, n: (st.moveN || 0) + 1 };
    const mine = cellOpen(st.board[k]);
    for (const d of DIRS) {
      const nk = key(x + d.dx, y + d.dy), nb = st.board[nk];
      if (!nb || nb.hidden || CARDS[nb.t].kind !== 'path' || CARDS[nb.t].portal || CARDS[nb.t].exit) continue;
      const want = !!(mine & d.b), have = !!(cellOpen(nb) & d.o);
      if (want === have) continue;
      const m = cellOpen(nb) ^ d.o;
      if (!m) { delete st.board[nk]; continue; }
      nb.open = m;
    }
    const revealed = revealGoals(st.board, st.mode);
    move(st, { pid: p.id, a: 'drill', t: pick, x, y, rot, revealed });
    log(st, `${p.name} бурит и перестраивает туннель.`, { pid: p.id, x, y });
    if (revealed.some((g) => g.t === 'GOLD')) { endRound(st, 'dig', pIdx); return null; }
    for (const g of revealed) log(st, `Открыта ${GOAL_NAME[g.y]} цель - там уголь.`, { sys: true, x: g.x, y: g.y });
    drawCard(st, p);
    advance(st);
    return null;
  }

  if (act === 'map') {
    if (def.kind !== 'map') return 'Это не карта';
    const x = msg.x | 0, y = msg.y | 0, k = key(x, y);
    const g = st.board[k];
    if (!g || CARDS[g.t].kind !== 'goal' || !g.hidden) return 'Посмотреть можно только закрытую цель';
    p.peeks[k] = g.t === 'GOLD' ? 'gold' : 'coal';
    if (st.falseTrail) { p.peeks[k] = p.peeks[k] === 'gold' ? 'coal' : 'gold'; st.falseTrail = null; } // ложный след
    extra.private = `Ты посмотрел ${GOAL_NAME[y]} цель: ${p.peeks[k] === 'gold' ? 'там ЗОЛОТО!' : 'там уголь.'}`;
    extra.peek = { x, y, what: p.peeks[k] };
    p.hand.splice(hi, 1);
    move(st, { pid: p.id, a: 'map', x, y }, card.t);
    log(st, `${p.name} смотрит ${GOAL_NAME[y]} цель.`, { pid: p.id, x, y });
    drawCard(st, p);
    advance(st);
    return null;
  }

  if (act === 'rock') {
    if (def.kind !== 'rock') return 'Это не обвал';
    const x = msg.x | 0, y = msg.y | 0, k = key(x, y);
    const c = st.board[k];
    if (!c || CARDS[c.t].kind !== 'path') return 'Обвалом можно убрать только карту туннеля';
    if (CARDS[c.t].portal || CARDS[c.t].exit) return 'Портал обвалить нельзя';
    delete st.board[k];
    if (c.link && st.board[c.link]) delete st.board[c.link].link; // портал без пары
    p.hand.splice(hi, 1);
    move(st, { pid: p.id, a: 'rock', x, y, removed: { t: c.t, rot: c.rot, by: c.by } }, card.t);
    const owner = st.players.find((q) => q.id === c.by);
    log(st, `${p.name} обваливает ${CARDS[c.t].conn ? 'туннель' : 'тупик'}${owner ? ` игрока ${owner === p ? 'себя' : owner.name}` : ''}.`, { pid: p.id, x, y });
    drawCard(st, p);
    advance(st);
    return null;
  }
  return 'Неизвестное действие';
}

// портал: выход-перекрёсток в случайной свободной клетке в радиусе 3, где он стыкуется с соседями
function spawnPortalExit(st, x, y) {
  // выход появляется в случайной свободной клетке в 2-4 шагах, даже если рядом пусто или стенка
  const goals = new Set(goalPos(st.mode).map(([gx, gy]) => key(gx, gy)));
  const opts = [];
  for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) {
    const d = Math.abs(dx) + Math.abs(dy);
    if (d < 2 || d > 4) continue;
    const k = key(x + dx, y + dy);
    if (st.board[k] || goals.has(k)) continue;
    opts.push([x + dx, y + dy]);
  }
  return opts.length ? opts[Math.floor(Math.random() * opts.length)] : null;
}
function cellOpenSrv(c) { return c.open != null ? c.open : rotOpen(c); }
function rotOpen(c) { return CARDS[c.t] ? (computeOpen(c.t, c.rot)) : 0; }
import { openOf as computeOpen } from '../public/shared/rules.js';

// «Копия»: превращается в одну из 3 последних сыгранных карт (ход не тратит)
export function copyCard(st, pIdx, msg) {
  if (st.phase !== 'playing') return 'Сейчас нельзя';
  if (st.turn !== pIdx) return 'Копировать можно в свой ход';
  const p = st.players[pIdx];
  const c = p.hand.find((x) => x.id === msg.cardId);
  if (!c || CARDS[c.t].kind !== 'copy') return 'Это не карта копии';
  if (!(st.recent || []).includes(msg.pick)) return 'Можно скопировать только одну из 3 последних карт';
  c.t = msg.pick;
  log(st, `${p.name} копирует карту.`, { pid: p.id });
  return null;
}

// Карты вредителя: в любой момент раунда, без траты хода, анонимно
export function playSab(st, pIdx, msg, extra) {
  if (st.phase !== 'playing') return 'Сейчас нельзя';
  const p = st.players[pIdx];
  const i = (p.sab || []).findIndex((c) => c.id === msg.cardId);
  if (i < 0) return 'Нет такой карты';
  const c = p.sab[i];
  const eff = CARDS[c.t].eff;
  const before = p.sab.length;
  const res = playSabInner(st, p, i, c, eff, msg, extra);
  if (!res && p.sab.length < before) { st.roundSab ||= {}; const u = (st.roundSab[p.id] ||= {}); u[eff] = (u[eff] || 0) + 1; }
  return res;
}
function playSabInner(st, p, i, c, eff, msg, extra) {
  if (eff === 'dark') {
    if (st.dark) return 'Тьма уже наступила';
    if (st.darkPending) return 'Тьма уже надвигается';
    p.sab.splice(i, 1);
    st.darkSeq = (st.darkSeq || 0) + 1;
    if (st.darkPending) return 'Тьма уже надвигается';
    // тьма наступает в конце круга, чтобы было непонятно, кто её наслал
    st.darkPending = true;
    extra.private = 'Тьма наступит в конце круга.';
    return null;
  }
  if (eff === 'forge') {
    p.sab.splice(i, 1);
    const others = st.players.filter((q) => q !== p);
    const t = others[Math.floor(Math.random() * others.length)];
    const cand = t.hand.filter((x) => DEAD_OF[x.t] && !x.fake);
    let fail = !st.deck.length || t.hand.length <= 1 || !cand.length || (t.hand.length === 2 && Math.random() < 0.5);
    if (!fail) {
      const card = cand[Math.floor(Math.random() * cand.length)];
      card.fake = DEAD_OF[card.t];
      card.fakeLeft = 3;
    }
    extra.private = fail ? 'Подлог не сработал.' : `Подлог сработал: у игрока ${t.name} одна карта стала тупиком.`;
    log(st, 'Кто-то колдует над чужими картами...', { sys: true, public: true });
    return null;
  }
  if (eff === 'false') {
    if (st.falseTrail) return 'Ложный след уже оставлен';
    p.sab.splice(i, 1);
    const dur = 2 * st.players.length - st.players.filter((q) => q.role === 'sab').length;
    st.falseTrail = { until: (st.moveN || 0) + dur };
    extra.private = `Ложный след оставлен: следующая карта сокровищ в течение ${dur} ходов покажет обратное.`;
    return null;
  }
  if (eff === 'rot') {
    const x = msg.x | 0, y = msg.y | 0, c = st.board[key(x, y)];
    if (!c || c.hidden || CARDS[c.t].kind !== 'path') return 'Выбери туннель на поле';
    if (CARDS[c.t].portal || CARDS[c.t].exit) return 'Портал не сгниёт';
    const delay = Math.min(st.players.length, Math.max(1, msg.delay | 0 || 2));
    p.sab.splice(i, 1);
    st.rots = [...(st.rots || []), { x, y, n: c.n, owner: p.id, at: (st.moveN || 0) + delay }];
    extra.private = `Крепь подгнила: туннель обвалится через ${delay} ${delay === 1 ? 'ход' : delay < 5 ? 'хода' : 'ходов'}.`;
    return null;
  }
  if (eff === 'rust') {
    if (st.rust) return 'Ржавчина уже есть';
    p.sab.splice(i, 1);
    st.rust = { untilCircle: (st.circle || 0) + 2 };
    extra.private = 'Ржавчина: следующий ремонт в ближайшие 2 круга не сработает.';
    return null;
  }
  if (eff === 'draft') {
    p.sab.splice(i, 1);
    st.draftPending = (st.draftPending || 0) + 1;
    extra.private = 'Сквозняк поднимется в конце круга и повернёт случайный туннель.';
    return null;
  }
  if (eff === 'stall') {
    p.sab.splice(i, 1);
    st.stallPending = (st.stallPending || 0) + 1;
    extra.private = 'В конце круга случайный игрок (может, и ты) пропустит ход.';
    return null;
  }
  if (eff === 'trap') {
    const x = msg.x | 0, y = msg.y | 0;
    if (st.board[key(x, y)]) return 'Капкан ставится на пустую клетку';
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (st.board[key(x + dx, y + dy)]) return 'Вплотную к капкану (и по диагонали) не должно быть карт';
    }
    if ((st.traps || []).some((t) => t.x === x && t.y === y)) return 'Тут уже капкан';
    p.sab.splice(i, 1);
    st.traps = [...(st.traps || []), { x, y, owner: p.id, until: (st.moveN || 0) + 5 }];
    extra.private = 'Капкан поставлен. Продержится 5 ходов.';
    return null;
  }
  if (eff === 'steal') {
    if (!st.deck.length) return 'Колода пуста - кража не сработает';
    if (st.steal) return 'Кто-то уже ворует, подожди';
    const t = st.players.find((q) => q.id === msg.target);
    if (!t || t === p) return 'Выбери, у кого украсть';
    if (!t.hand.length) return 'У игрока нет карт';
    p.sab.splice(i, 1);
    const opts = shuffle([...t.hand]).slice(0, 3).map((x) => x.id);
    st.steal = { thief: p.id, target: t.id, options: opts, at: Date.now() };
    return null;
  }
  return 'Неизвестная карта';
}
export function stealPick(st, pIdx, msg, extra) {
  const p = st.players[pIdx];
  const s = st.steal;
  if (!s || s.thief !== p.id) return 'Нечего выбирать';
  const t = st.players.find((q) => q.id === s.target);
  st.steal = null;
  if (!t) return null;
  let idx = t.hand.findIndex((x) => x.id === msg.cardId && s.options.includes(x.id));
  if (idx < 0) idx = t.hand.findIndex((x) => s.options.includes(x.id));
  if (idx < 0 && t.hand.length) idx = Math.floor(Math.random() * t.hand.length);
  if (idx < 0) return null;
  const [card] = t.hand.splice(idx, 1);
  p.hand.push(card);
  drawCard(st, t);
  // колода опустела, пока вор выбирал: у жертвы, чей сейчас ход, может не остаться карт
  if (st.phase === 'playing' && st.players[st.turn] === t && !t.hand.length) advance(st);
  extra.private = 'Карта украдена.';
  extra.victim = { pid: t.id, text: 'У тебя украли карту! Взамен ты взял новую из колоды.' };
  log(st, `Кто-то украл карту у игрока ${t.name}.`, { sys: true, public: true });
  return null;
}
function snapshot(board) {
  const b = {};
  for (const [k, c] of Object.entries(board)) b[k] = { ...c };
  return b;
}

// исключить игрока из идущей партии (создатель, если игрок не в сети)
export function removePlayer(st, idx) {
  const p = st.players[idx];
  st.gone = { ...(st.gone || {}), [p.id]: p.name };
  const wasTurn = st.phase === 'playing' && st.turn === idx;
  st.players.splice(idx, 1);
  if (st.suspects) { delete st.suspects[p.id]; for (const [f, t] of Object.entries(st.suspects)) if (t === p.id) delete st.suspects[f]; }
  if (st.steal && (st.steal.thief === p.id || st.steal.target === p.id)) st.steal = null;
  if (!st.players.length) return;
  if (idx < st.turn) st.turn--;
  if (st.circleStart != null) { if (idx < st.circleStart) st.circleStart--; if (st.circleStart >= st.players.length) st.circleStart = 0; }
  if (st.turn >= st.players.length) st.turn = 0;
  if (st.lastMover != null) { if (idx < st.lastMover) st.lastMover--; if (st.lastMover >= st.players.length) st.lastMover = 0; }
  log(st, `${p.name} исключён из игры.`, { sys: true });
  if (wasTurn) {
    if (st.players[st.turn].hand.length) startTurn(st);
    else { st.turn = (st.turn - 1 + st.players.length) % st.players.length; advance(st); }
  }
}

// Автоход за игрока: пас случайной картой
export function autoPass(st) {
  if (st.phase !== 'playing') return;
  const cur = st.players[st.turn];
  if (!cur.hand.length) { advance(st); return; } // нечем пасовать - ход дальше
  const c = cur.hand[Math.floor(Math.random() * cur.hand.length)];
  play(st, st.turn, { type: 'discard', cardId: c.id }, {}, true);
}

// Что видит конкретный игрок
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const reveal = st.phase === 'roundEnd' || st.phase === 'gameEnd';
  const dark = st.phase === 'playing' && st.dark;
  const myTurn = me && st.phase === 'playing' && st.players[st.turn] === me;
  // во тьме поле у каждого заморожено, пока не наступит его ход
  const src = dark && me && !myTurn && dark.snaps[me.id] ? dark.snaps[me.id] : st.board || {};
  const deep = st.mode === 'deep';
  const live = st.phase === 'playing';
  const hideMarks = dark || (deep && live); // в «Глубинах» нет меток авторов
  const board = {};
  for (const [k, c] of Object.entries(src)) {
    board[k] = c.hidden ? { t: 'GOAL', rot: 0, hidden: true }
      : { t: c.t, rot: c.rot, by: hideMarks ? null : c.by || null, n: hideMarks ? 0 : c.n || 0, open: c.open, link: c.link, collapsed: c.collapsed || undefined, fixed: c.fixed || undefined };
  }
  // ходы во тьме скрыты, пока тьма не рассеется
  // в «Глубинах» журнала ходов нет: история приходит только на итогах (для повтора)
  const history = deep && live ? [] : (st.history || []).map((m) => (dark && m.dark === dark.id ? { n: m.n, ts: m.ts, a: 'dark' } : { ...m }));
  return {
    type: 'state',
    now: Date.now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { turnTime: st.turnTime || 0, mode: st.mode || 'classic', testMode: !!st.testMode },
    traitors: st.testMode && me && me.id === st.hostId ? st.traitors || [] : undefined, // только создателю
    dark: dark ? { left: Math.max(1, (dark.untilCircle || 0) - (st.circle || 0)) } : null,
    recent: st.phase === 'playing' ? st.recent || [] : [],
    sabHand: me && me.role === 'sab' ? me.sab || [] : [],
    stealOffer: me && st.steal && st.steal.thief === me.id
      ? { target: st.steal.target, cards: (st.players.find((q) => q.id === st.steal.target)?.hand || []).filter((x) => st.steal.options.includes(x.id)).map((x) => ({ id: x.id, t: x.t })) }
      : null,
    phase: st.phase,
    round: st.round || 0,
    rounds: ROUNDS,
    gameNo: st.gameNo || 0,
    hostId: st.hostId,
    meId: me ? me.id : null,
    turn: st.phase === 'playing' ? st.players[st.turn]?.id : null,
    turnDeadline: st.phase === 'playing' ? st.turnDeadline || null : null,
    nextRoundAt: st.phase === 'roundEnd' ? st.nextRoundAt || null : null,
    ready: st.ready || [],
    deck: st.deck ? st.deck.length : 0,
    board,
    history,
    suspects: st.suspects || {},
    gone: st.gone || {},
    players: st.players.map((p) => ({
      id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.virtual ? p.ctrl || 'host' : undefined,
      cards: deep && live && p !== me ? null : p.hand ? p.hand.length : 0, // в «Глубинах» чужие карты не считаются
      broken: p.broken || { pick: false, lamp: false, cart: false },
      brokenLeft: false ? Object.fromEntries(Object.entries(p.brokenAt || {}).filter(([t]) => p.broken?.[t]).map(([t, at]) => [t, Math.max(1, 5 - ((st.circle || 0) - at))])) : undefined,
      gold: st.phase === 'gameEnd' || p === me ? p.gold || 0 : null,
      goldHistory: st.phase === 'gameEnd' ? p.goldHistory || [] : null,
      role: reveal || p === me ? p.role || null : null,
    })),
    hand: me ? (me.hand || []).map((c) => ({ id: c.id, t: c.t })) : [],
    peeks: me ? me.peeks || {} : {},
    result: st.result || null,
    stats: st.stats || {},
    rots: me && live ? (st.rots || []).filter((r) => r.owner === me.id).map((r) => ({ x: r.x, y: r.y, left: Math.max(1, r.at - (st.moveN || 0)) })) : [],
    traps: me && live ? (st.traps || []).filter((t) => t.owner === me.id && t.until - (st.moveN || 0) >= 0).map((t) => ({ x: t.x, y: t.y, left: Math.max(1, t.until - (st.moveN || 0)) })) : [],
    log: (st.log || []).slice(-60).filter((l) => !(deep && live) || l.sys).map((l) => (dark && l.dark === dark.id ? { ts: l.ts, round: l.round, text: 'Во тьме кто-то сделал ход.', dark: true } : l)),
    chat: (st.chat || []).slice(-40),
  };
}
