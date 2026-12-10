// «Издатель» - логика партии (чистые функции над state, как в других играх сайта).
// Каждая функция действия возвращает текст ошибки или null.
import { BOARD, GROUPS, CHANCE, CHEST, JAIL, STORE_RENT } from '../../public/izdatel/board.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const TURN_TIMES = [0, 60, 90, 120];
export const START_MONEY = [10000, 15000, 20000] // все деньги x10 (просьба автора);
export const JAIL_FINE = 500;
export const PASS_START = 2000;
export const AUCTION_STEP = 100;
export const AUCTION_MS = 15000;
// режимы (по мотивам вариантов онлайн-монополии): обычная, быстрая (третий кубик), расклад (всё уже роздано),
// перестановка (игры перемешаны, обновлять можно без жанра), ретро (без аукционов и сюжетных карточек)
export const MODES = ['classic', 'fast', 'deal', 'shuffle', 'retro'];
export const SPEED_FROM = 7; // быстрый кубик - после 7-го раунда
const MORT_LIMIT = { classic: 15, fast: 7, deal: 7, shuffle: 15, retro: 0 }; // через сколько раундов банк забирает залог
export const mortLimit = (st) => MORT_LIMIT[st.mode] ?? 15;
const fastRules = (st) => st.mode === 'fast' || st.mode === 'deal';
const freeBuild = (st) => st.mode === 'shuffle'; // обновлять можно без полного жанра
const unevenBuild = (st) => fastRules(st) || st.mode === 'shuffle'; // DLC в любом порядке, ремастер - когда у всех DLC 3
export const cellAt = (st, pos) => (st.layout ? st.layout[pos] : pos); // какая игра стоит на месте pos
export const posOf = (st, c) => (st.layout ? st.layout.indexOf(c) : c);
// команды 2x2: места 0 и 2 против 1 и 3
export const teamOf = (st, id) => { if (!st.teams) return null; const i = st.players.findIndex((p) => p.id === id); return i < 0 ? null : i % 2; };
const mates = (st, a, b) => st.teams && a !== b && teamOf(st, a) === teamOf(st, b);

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const CARD = Object.fromEntries([...CHANCE, ...CHEST].map((c) => [c.id, c]));
const SPEED = [1, 2, 3, 'bus', 'bus', 'm1']; // грани быстрого кубика
const SPEED_NAME = { bus: 'Автобус', m1: 'Хайп' };

export function log(st, text, extra = {}) {
  st.log.push({ n: (st.logN = (st.logN || 0) + 1), ts: Date.now(), text, ...extra });
  if (st.log.length > 200) st.log.splice(0, st.log.length - 200);
}
const byId = (st, id) => st.players.find((p) => p.id === id);
const alive = (st) => st.players.filter((p) => !p.out);
export const ownedBy = (st, pid) => Object.keys(st.own).map(Number).filter((c) => st.own[c].by === pid);
export const fullGroup = (st, g, pid) => GROUPS[g].cells.every((c) => st.own[c]?.by === pid);
const groupLvls = (st, g) => GROUPS[g].cells.map((c) => st.own[c]?.lvl || 0);
// клетки, которые мешают закладывать/отдавать c: в обычных режимах весь жанр, в перестановке только сама клетка
const lockCells = (st, c) => (BOARD[c].group && !freeBuild(st) ? GROUPS[BOARD[c].group].cells : [c]);
export const mortValue = (c) => Math.floor(BOARD[c].price / 2);
export const unmortCost = (c) => Math.ceil(BOARD[c].price * 0.55);

export function newGame(st) {
  st.startMoney = START_MONEY.includes(st.startMoney) ? st.startMoney : 15000;
  if (!MODES.includes(st.mode)) st.mode = 'classic';
  st.teams = !!st.teams && st.players.length === 4;
  // в «Раскладе» денег хватает на свою долю поля, и на руках остаётся ~60% обычного старта
  const cash = st.mode === 'deal' ? Math.round((BOARD.reduce((a, c) => a + (c.price || 0), 0) / st.players.length + st.startMoney * 0.6) / 100) * 100 : st.startMoney;
  for (const p of st.players) Object.assign(p, { money: cash, pos: 0, jail: 0, unjail: 0, out: false, unjailFrom: [] });
  st.own = {};
  st.round = 1;
  st.pick = null; st.m1 = false; st.winners = null;
  st.layout = null;
  if (st.mode === 'shuffle') { // игры, магазины и сервисы меняются местами, углы и карточки на месте
    const spots = BOARD.filter((c) => c.price).map((c) => c.i);
    const perm = shuffle(spots.slice());
    st.layout = BOARD.map((c) => c.i);
    spots.forEach((pos, k) => (st.layout[pos] = perm[k]));
  }
  st.offers = {};
  st.auction = null;
  st.debt = null;
  st.log = [];
  st.winner = null;
  st.chance = shuffle(CHANCE.map((c) => c.id));
  st.chest = shuffle(CHEST.map((c) => c.id));
  st.phase = 'playing';
  st.turn = Math.floor(Math.random() * st.players.length);
  st.firstSeat = st.turn;
  st.rev = (st.rev || 0) + 1; // меняется при каждом изменении имущества (для сделок)
  log(st, 'Партия началась. Каждому по $' + cash + '.', { sys: true });
  if (st.mode === 'deal') dealCells(st);
  if (st.teams) log(st, `Команды: ${st.players[0].name} и ${st.players[2].name} против ${st.players[1].name} и ${st.players[3].name}.`, { sys: true });
  startTurn(st);
}

// «Расклад»: все клетки сразу раскуплены. Клетки по цене делятся на ярусы, в ярусе каждому по одной случайной,
// остаток - самым богатым. Платят по цене клетки.
function dealCells(st) {
  const n = st.players.length;
  const cells = BOARD.filter((c) => c.price).sort((a, b) => a.price - b.price).map((c) => c.i);
  for (let k = 0; k < cells.length; k += n) {
    const tier = shuffle(cells.slice(k, k + n));
    const order = tier.length === n ? shuffle(st.players.slice()) : st.players.slice().sort((a, b) => b.money - a.money);
    tier.forEach((c, j) => { const p = order[j]; st.own[c] = { by: p.id, lvl: 0, mort: false }; p.money -= BOARD[c].price; });
  }
  log(st, 'Расклад: все игры уже у издателей, деньги за них списаны.', { sys: true });
}

export function startTurn(st) {
  st.step = 'roll';
  st.pick = null; st.m1 = false;
  st.doubles = 0;
  st.again = false;
  st.dice = null;
  st.turnStartedAt = Date.now();
  st.turnDeadline = st.turnTime ? Date.now() + st.turnTime * 1000 : null;
}

function nextTurn(st) {
  if (st.phase !== 'playing') return;
  const n = st.players.length;
  for (let k = 1; k <= n; k++) {
    const j = (st.turn + k) % n;
    if (j === (st.firstSeat ?? 0)) newRound(st);
    if (!st.players[j].out) { st.turn = j; break; }
  }
  startTurn(st);
}
// новый раунд: банк забирает игры, которые слишком долго в залоге
function newRound(st) {
  st.round = (st.round || 1) + 1;
  const lim = mortLimit(st);
  if (lim) for (const [c, o] of Object.entries(st.own)) {
    if (o.mort && st.round - (o.mortAt || st.round) >= lim) { delete st.own[c]; st.rev++; log(st, `${BOARD[c].name} слишком долго в залоге - банк забирает игру.`, { sys: true, cell: +c }); }
  }
  if (fastRules(st) && st.round === SPEED_FROM + 1) log(st, 'В игру вступает быстрый кубик.', { sys: true });
}

// после покупки/аукциона/оплаты: ещё бросок за дубль или можно заканчивать ход
function settle(st) {
  if (st.phase !== 'playing') return;
  if (st.auction || st.debt || st.step === 'buy' || st.step === 'pick') return;
  const p = st.players[st.turn];
  if (st.m1 && !p.out && !p.jail) { // «Хайп»: в конце хода - на ближайшую свободную игру
    st.m1 = false;
    const to = m1Target(st, p);
    if (to != null) {
      log(st, `${p.name}: хайп переносит на ${BOARD[cellAt(st, to)].name}.`);
      st.step = null; moveTo(st, p, to);
      if (st.step === 'buy' || st.step === 'pick' || st.debt || st.auction || st.phase !== 'playing') return;
    }
  }
  st.step = st.again && !p.out && !p.jail ? 'roll' : 'done';
}
function m1Target(st, p) {
  for (const want of ['free', 'rival']) for (let k = 1; k < 40; k++) {
    const pos = (p.pos + k) % 40, c = cellAt(st, pos), o = st.own[c];
    if (!BOARD[c].price) continue;
    if (want === 'free' ? !o : o && !o.mort && o.by !== p.id && !mates(st, o.by, p.id)) return pos;
  }
  return null;
}

// ---- деньги и долг ----
// заплатить: если не хватает - долг (ход ждёт, пока игрок продаст/заложит/сторгуется или сдастся)
function charge(st, p, amount, toId = null) {
  if (amount <= 0) return;
  if (p.money >= amount) {
    p.money -= amount;
    const to = toId && byId(st, toId);
    if (to) to.money += amount;
    return;
  }
  st.debt = { pid: p.id, to: toId, amount };
  st.step = 'debt';
  if (st.turnTime) st.turnDeadline = Math.max(st.turnDeadline || 0, Date.now() + 60000); // минута на продажу и сделки
  log(st, `${p.name} должен $${amount}, а денег $${p.money}. Нужно продать, заложить или сторговаться.`, { sys: true });
}
// закрыть долг сам, как только денег хватает
export function tryDebt(st) {
  const d = st.debt;
  if (!d) return;
  const p = byId(st, d.pid);
  if (!p || p.money < d.amount) return;
  st.debt = null;
  charge(st, p, d.amount, d.to);
  log(st, `${p.name} закрывает долг.`, { sys: true });
  if (st.pendingMove) { const n = st.pendingMove; st.pendingMove = 0; st.step = null; moveTo(st, p, (p.pos + n) % 40); }
  settle(st);
}

// ---- рента ----
export function rentFor(st, c, diceSum) {
  const o = st.own[c];
  if (!o || o.mort) return 0;
  const cell = BOARD[c];
  if (cell.kind === 'game') {
    if (o.lvl > 0) return cell.rent[o.lvl];
    return fullGroup(st, cell.group, o.by) ? cell.rent[0] * 2 : cell.rent[0];
  }
  if (cell.kind === 'store') return STORE_RENT[ownedBy(st, o.by).filter((x) => BOARD[x].kind === 'store').length];
  if (cell.kind === 'service') {
    const n = ownedBy(st, o.by).filter((x) => BOARD[x].kind === 'service').length;
    return (n >= 2 ? 100 : 40) * (diceSum || 7);
  }
  return 0;
}

// ---- движение ----
export function moveTo(st, p, to, passStart = true) {
  if (passStart && to < p.pos) { p.money += PASS_START; log(st, `${p.name} проходит «Релиз»: +$${PASS_START}.`); }
  p.pos = to;
  land(st, p);
}
function toJail(st, p) {
  p.pos = JAIL; p.jail = 1;
  st.again = false;
  log(st, `${p.name} получает бан.`, { sys: true });
}

function land(st, p) {
  const ci = cellAt(st, p.pos), cell = BOARD[ci];
  const sum = st.dice ? st.dice[0] + st.dice[1] : 7;
  if (cell.price) {
    const o = st.own[ci];
    if (!o) { st.step = 'buy'; return; }
    if (o.by === p.id) return;
    if (mates(st, o.by, p.id)) { log(st, `${cell.name} у напарника - бесплатно.`); return; }
    const r = rentFor(st, ci, sum);
    if (r > 0) { log(st, `${p.name} платит ${byId(st, o.by).name} $${r} за ${cell.name}.`); charge(st, p, r, o.by); }
    else if (o.mort) log(st, `${cell.name} в залоге - бесплатно.`);
    return;
  }
  if (cell.kind === 'tax') { log(st, `${p.name}: ${cell.name}, -$${cell.tax}.`); charge(st, p, cell.tax); return; }
  if (cell.kind === 'gotojail') { toJail(st, p); return; }
  if (cell.kind === 'chance' || cell.kind === 'chest') drawCard(st, p, cell.kind);
}

function drawCard(st, p, kind) {
  const deck = kind === 'chance' ? st.chance : st.chest;
  let id = deck.shift();
  if (st.mode === 'retro') { let k = 0; while (CARD[id].do.type !== 'money' && k++ < 40) { deck.push(id); id = deck.shift(); } } // в ретро только деньги
  const card = CARD[id];
  if (st.mode === 'retro' && card.do.type !== 'money') { deck.push(id); return; }
  if (card.do.type !== 'unjail') deck.push(id); // «Разбан» возвращается в колоду, когда его используют
  log(st, `${p.name}, ${kind === 'chance' ? 'Патч' : 'Раздача'}: ${card.text}`, { card: id, at: p.pos, pid: p.id }); // at: клиент сначала доводит фишку до карточки
  const d = card.do;
  if (d.type === 'money') { if (d.amount > 0) p.money += d.amount; else charge(st, p, -d.amount); }
  else if (d.type === 'move') moveTo(st, p, d.to ? posOf(st, d.to) : 0);
  else if (d.type === 'pick3') { // три случайные клетки поля на выбор, туда фишка идёт пешком
    const opts = [];
    while (opts.length < 3) { const c = Math.floor(Math.random() * 40); if (c !== p.pos && !opts.includes(c)) opts.push(c); }
    st.step = 'pick'; st.pick = { kind: 'card', opts };
  }
  else if (d.type === 'moveBy') moveTo(st, p, (p.pos + d.n + 40) % 40, false);
  else if (d.type === 'jail') toJail(st, p);
  else if (d.type === 'unjail') { p.unjail++; (p.unjailFrom ||= []).push(id); }
  else if (d.type === 'repair') {
    let sum = 0;
    for (const c of ownedBy(st, p.id)) { const l = st.own[c].lvl || 0; sum += l === 4 ? d.max : l * d.per; }
    charge(st, p, sum);
  } else if (d.type === 'each') {
    for (const q of alive(st)) if (q !== p) { const x = Math.min(q.money, d.amount); q.money -= x; p.money += x; }
  } else if (d.type === 'payEach') { // платишь каждому, не хватает - долг на всю сумму
    const others = alive(st).filter((q) => q !== p);
    const sum = d.amount * others.length;
    if (p.money >= sum) for (const q of others) { p.money -= d.amount; q.money += d.amount; }
    else charge(st, p, sum);
  }
}

// ---- действия ----
const mine = (st, pIdx) => st.phase === 'playing' && pIdx === st.turn && !st.players[pIdx].out;

export function roll(st, pIdx, dice) {
  if (!mine(st, pIdx)) return 'Сейчас не твой ход';
  if (st.step !== 'roll') return 'Сейчас нельзя бросать';
  const p = st.players[pIdx];
  const d = dice || [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
  if (!dice && fastRules(st) && st.round > SPEED_FROM && !p.jail) d.push(SPEED[Math.floor(Math.random() * 6)]);
  st.dice = d;
  const dbl = d[0] === d[1];
  const sp = d[2];
  const sum = d[0] + d[1] + (typeof sp === 'number' ? sp : 0);
  log(st, `${p.name} бросает ${d[0]} и ${d[1]}${sp ? ' и ' + (SPEED_NAME[sp] || sp) : ''}.`, { dice: d });
  if (p.jail) {
    if (dbl) { p.jail = 0; st.again = false; log(st, `${p.name} выходит из бана дублем.`); }
    else if (p.jail >= 3) {
      p.jail = 0; st.again = false;
      log(st, `${p.name} отсидел три хода и платит $${JAIL_FINE}.`);
      charge(st, p, JAIL_FINE);
      if (st.mode === 'retro') { if (!st.debt) st.step = 'done'; return null; } // в ретро после оплаты ещё ход на месте
      if (st.debt) { st.pendingMove = sum; return null; } // сначала долг, потом ход
    } else { p.jail++; st.step = 'done'; return null; }
    moveTo(st, p, (p.pos + sum) % 40);
    settle(st);
    return null;
  }
  if (dbl && sp === d[0]) { // трипл: сам выбираешь любую клетку, это не дубль
    st.again = false;
    st.step = 'pick'; st.pick = { kind: 'any' };
    log(st, `Трипл! ${p.name} выбирает любую клетку.`);
    return null;
  }
  if (dbl) {
    st.doubles++;
    if (st.doubles >= 3) { toJail(st, p); nextTurn(st); return null; }
  }
  st.again = dbl;
  if (sp === 'bus') {
    st.step = 'pick'; st.pick = { kind: 'bus', opts: [...new Set([d[0], d[1], d[0] + d[1]])].sort((a, b) => a - b) };
    log(st, `Автобус: ${p.name} выбирает, на сколько клеток идти.`);
    return null;
  }
  if (sp === 'm1') st.m1 = true;
  moveTo(st, p, (p.pos + sum) % 40);
  if (p.jail) { st.step = 'done'; return null; }
  settle(st);
  return null;
}

// выбор после трипла (любая клетка, cell - место на поле) или автобуса (cell - на сколько клеток идти)
export function pick(st, pIdx, v) {
  if (!mine(st, pIdx) || st.step !== 'pick' || !st.pick) return 'Сейчас нечего выбирать';
  const p = st.players[pIdx];
  v = Math.floor(Number(v));
  let to;
  if (st.pick.kind === 'any') { if (!(v >= 0 && v < 40)) return 'Такой клетки нет'; to = v; }
  else if (st.pick.kind === 'card') { if (!st.pick.opts.includes(v)) return 'Туда идти нельзя'; to = v; }
  else { if (!st.pick.opts.includes(v)) return 'Так идти нельзя'; to = (p.pos + v) % 40; }
  st.pick = null; st.step = null;
  moveTo(st, p, to);
  if (p.jail) { st.step = 'done'; return null; }
  settle(st);
  return null;
}

export function buy(st, pIdx) {
  if (!mine(st, pIdx) || st.step !== 'buy') return 'Сейчас нечего покупать';
  const p = st.players[pIdx];
  const ci = cellAt(st, p.pos), cell = BOARD[ci];
  if (p.money < cell.price) return 'Не хватает денег';
  p.money -= cell.price;
  st.own[ci] = { by: p.id, lvl: 0, mort: false };
  st.rev++;
  log(st, `${p.name} покупает ${cell.name} за $${cell.price}.`, { cell: ci });
  st.step = null;
  settle(st);
  return null;
}

// отказ от покупки - аукцион между всеми
export function decline(st, pIdx) {
  if (!mine(st, pIdx) || st.step !== 'buy') return 'Сейчас нечего покупать';
  const p = st.players[pIdx];
  const ci = cellAt(st, p.pos);
  if (st.mode === 'retro') { log(st, `${p.name} не покупает ${BOARD[ci].name}.`); st.step = null; settle(st); return null; } // в ретро без аукционов
  const base = BOARD[ci].price - AUCTION_STEP; // первая ставка - от цены клетки
  st.auction = { cell: ci, high: base, start: base, by: null, endsAt: Date.now() + AUCTION_MS, out: [] };
  st.step = 'auction';
  log(st, `${BOARD[ci].name} уходит с молотка.`, { sys: true, cell: ci });
  return null;
}

// «Расклад»: свою заложенную игру можно выставить на торги. Старт - цена минус залог, деньги получает владелец,
// не купили - игра уходит банку (становится ничьей)
export function sellMort(st, pIdx, c) {
  if (st.phase !== 'playing' || st.mode !== 'deal') return 'Только в «Раскладе»';
  if (st.auction) return 'Уже идёт аукцион';
  const p = st.players[pIdx], o = st.own[c];
  if (!o || o.by !== p.id || p.out) return 'Это не твоё';
  if (!o.mort) return 'Выставлять можно только заложенную игру';
  const start = BOARD[c].price - mortValue(c);
  st.auction = { cell: c, high: start - AUCTION_STEP, start: start - AUCTION_STEP, by: null, endsAt: Date.now() + AUCTION_MS, out: [p.id], seller: p.id, prevStep: st.step };
  st.step = 'auction';
  log(st, `${p.name} выставляет заложенную ${BOARD[c].name} на торги от $${start}.`, { sys: true, cell: c });
  return null;
}

export function upgrade(st, pIdx, c, dir) {
  if (st.phase !== 'playing') return 'Игра не идёт';
  const p = st.players[pIdx];
  const o = st.own[c];
  const cell = BOARD[c];
  if (!o || o.by !== p.id || p.out) return 'Это не твоя игра';
  if (cell.kind !== 'game') return 'Обновлять можно только игры';
  const g = cell.group;
  const lv = groupLvls(st, g);
  const mineLv = GROUPS[g].cells.filter((x) => st.own[x]?.by === p.id).map((x) => st.own[x].lvl || 0);
  if (dir === 1) {
    if (!freeBuild(st) && !fullGroup(st, g, p.id)) return 'Сначала собери весь жанр';
    if (o.mort || (!freeBuild(st) && GROUPS[g].cells.some((x) => st.own[x].mort))) return 'В жанре есть заложенная игра';
    if (o.lvl >= 4) return 'Уже ремастер';
    if (unevenBuild(st)) { if (o.lvl === 3 && Math.min(...mineLv) < 3) return 'Ремастер - когда на всех играх жанра по 3 DLC'; }
    else if (o.lvl > Math.min(...lv)) return 'Обновляй жанр ровно: сначала остальные игры';
    if (p.money < cell.up) return 'Не хватает денег';
    p.money -= cell.up; o.lvl++;
    log(st, `${p.name} обновляет ${cell.name}.`, { cell: c });
  } else if (dir === -1) {
    if (o.lvl <= 0) return 'Нечего продавать';
    if (!unevenBuild(st) && o.lvl < Math.max(...lv)) return 'Продавай ровно: сначала с остальных игр';
    if (unevenBuild(st) && o.lvl < 4 && mineLv.includes(4)) return 'Сначала продай ремастер';
    o.lvl--; p.money += Math.floor(cell.up * (st.mode === 'deal' ? 0.75 : 0.5));
    log(st, `${p.name} продаёт обновление ${cell.name}.`, { cell: c });
  } else return 'Непонятно';
  st.rev++;
  tryDebt(st);
  return null;
}

export function mortgage(st, pIdx, c, on) {
  if (st.phase !== 'playing') return 'Игра не идёт';
  const p = st.players[pIdx];
  const o = st.own[c];
  const cell = BOARD[c];
  if (!o || o.by !== p.id || p.out) return 'Это не твоё';
  if (on) {
    if (o.mort) return 'Уже в залоге';
    if (lockCells(st, c).some((x) => (st.own[x]?.lvl || 0) > 0)) return 'Сначала продай обновления в жанре';
    o.mort = true; o.mortAt = st.round || 1; p.money += mortValue(c);
    log(st, `${p.name} закладывает ${cell.name}: +$${mortValue(c)}.`, { cell: c });
  } else {
    if (!o.mort) return 'Не в залоге';
    if (p.money < unmortCost(c)) return 'Не хватает денег';
    o.mort = false; delete o.mortAt; p.money -= unmortCost(c);
    log(st, `${p.name} выкупает ${cell.name}.`, { cell: c });
  }
  st.rev++;
  tryDebt(st);
  return null;
}

export function payJail(st, pIdx) {
  if (!mine(st, pIdx) || st.step !== 'roll') return 'Сейчас нельзя';
  const p = st.players[pIdx];
  if (!p.jail) return 'Ты не в бане';
  if (p.money < JAIL_FINE) return 'Не хватает денег';
  p.money -= JAIL_FINE; p.jail = 0;
  log(st, `${p.name} платит $${JAIL_FINE} и выходит из бана.`);
  return null;
}
export function useUnjail(st, pIdx) {
  if (!mine(st, pIdx) || st.step !== 'roll') return 'Сейчас нельзя';
  const p = st.players[pIdx];
  if (!p.jail) return 'Ты не в бане';
  if (!p.unjail) return 'Нет карточки «Разбан»';
  p.unjail--; p.jail = 0;
  const id = (p.unjailFrom || []).pop();
  if (id) (id[0] === 'c' ? st.chance : st.chest).push(id);
  log(st, `${p.name} использует «Разбан».`);
  return null;
}

// ход закрывается сам, как только делать больше нечего (кнопки «Закончить ход» нет)
export function autoEnd(st) {
  if (st.phase === 'playing' && st.step === 'done' && !st.auction && !st.debt) endTurn(st, st.turn);
}

export function endTurn(st, pIdx) {
  if (!mine(st, pIdx)) return 'Сейчас не твой ход';
  if (st.step !== 'done') return st.step === 'debt' ? 'Сначала закрой долг' : 'Ход ещё не закончен';
  nextTurn(st);
  return null;
}

// сдаться (банкротство): всё имущество кредитору или банку
export function bankrupt(st, pIdx) {
  if (st.phase !== 'playing') return 'Игра не идёт';
  const p = st.players[pIdx];
  if (p.out) return 'Уже выбыл';
  const to = st.debt && st.debt.pid === p.id && st.debt.to ? byId(st, st.debt.to) : null;
  const wasTurn = st.players[st.turn] === p;
  if (st.debt && st.debt.pid === p.id) st.debt = null;
  for (const c of ownedBy(st, p.id)) {
    const o = st.own[c];
    const cash = (o.lvl || 0) * Math.floor((BOARD[c].up || 0) / 2);
    if (to) { if (cash) to.money += cash; st.own[c] = { by: to.id, lvl: 0, mort: o.mort }; }
    else delete st.own[c];
  }
  if (to) { to.money += p.money; to.unjail += p.unjail; (to.unjailFrom ||= []).push(...(p.unjailFrom || [])); }
  else for (const id of p.unjailFrom || []) (id[0] === 'c' ? st.chance : st.chest).push(id);
  p.money = 0; p.unjail = 0; p.unjailFrom = []; p.out = true; p.jail = 0;
  st.rev++;
  dropOffers(st, p.id);
  if (st.auction) st.auction.out.push(p.id);
  log(st, `${p.name} банкрот${to ? `, всё уходит ${to.name}` : ''}.`, { sys: true });
  const left = alive(st);
  if (left.length <= 1 || (st.teams && new Set(left.map((q) => teamOf(st, q.id))).size === 1)) { finish(st, left.map((q) => q.id)); return null; }
  if (wasTurn && !st.auction) nextTurn(st);
  return null;
}

function finish(st, ids) {
  ids = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  st.phase = 'end';
  st.winner = ids[0] || null; st.winners = ids;
  st.step = null; st.auction = null; st.debt = null; st.turnDeadline = null; st.pick = null;
  log(st, ids.length ? `Победа: ${ids.map((id) => byId(st, id).name).join(' и ')}!` : 'Партия окончена.', { sys: true });
}

export function dropOffers(st, pid) {
  for (const [from, o] of Object.entries(st.offers || {})) if (from === pid || o.to === pid) delete st.offers[from];
}

// ---- что видит игрок: всё открыто, кроме чужих сделок ----
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const offers = {};
  for (const [from, o] of Object.entries(st.offers || {})) if (me && (from === me.id || o.to === me.id)) offers[from] = o;
  return {
    type: 'state', game: 'izdatel', now: Date.now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, invite: me ? st.inviteKey : null, max: MAX_PLAYERS },
    settings: { turnTime: st.turnTime || 0, startMoney: st.startMoney || 15000, testMode: !!st.testMode, mode: st.mode || 'classic', teams: !!st.teams },
    phase: st.phase, hostId: st.hostId, meId: me?.id || null,
    players: st.players.map((p) => ({
      id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.ctrl || null,
      av: p.av || null, money: p.money ?? 0, pos: p.pos ?? 0, jail: p.jail || 0, unjail: p.unjail || 0, out: !!p.out,
    })),
    own: st.own || {}, turn: st.turn ?? 0, step: st.step || null, dice: st.dice || null, again: !!st.again,
    debt: st.debt || null, auction: st.auction || null, offers, rev: st.rev || 0,
    turnDeadline: st.phase === 'playing' ? st.turnDeadline || null : null,
    round: st.round || 1, layout: st.layout || null, pick: st.pick || null, mortLimit: mortLimit(st), speedFrom: fastRules(st) ? SPEED_FROM : 0,
    winners: st.winners || (st.winner ? [st.winner] : []), log: (st.log || []).slice(-60), chat: (st.chat || []).slice(-40),
  };
}

// ---- аукцион ----
// ставка: amount >= high + AUCTION_STEP (первая от шага) и не больше своих денег; 0 - пас
export function bid(st, pIdx, amount) {
  const a = st.auction;
  if (!a) return 'Аукциона нет';
  const p = st.players[pIdx];
  if (!p || p.out) return 'Ты не в игре';
  if (a.out.includes(p.id)) return 'Ты уже спасовал';
  amount = Math.floor(Number(amount) || 0);
  if (amount <= 0) {
    if (a.by === p.id) return 'Твоя ставка лучшая';
    a.out.push(p.id);
    log(st, `${p.name} пасует.`);
  } else {
    if (amount < a.high + AUCTION_STEP) return `Ставка от $${a.high + AUCTION_STEP}`;
    if (amount > p.money) return 'Не хватает денег';
    a.high = amount; a.by = p.id; a.endsAt = Date.now() + AUCTION_MS;
    log(st, `${p.name} ставит $${amount}.`);
  }
  const left = alive(st).filter((q) => !a.out.includes(q.id) && q.id !== a.by);
  if (!left.length) closeAuction(st);
  return null;
}
export function auctionTick(st, now = Date.now()) {
  if (st.auction && now >= st.auction.endsAt) closeAuction(st);
}
function closeAuction(st) {
  const a = st.auction;
  st.auction = null;
  const w = a.by && byId(st, a.by);
  const seller = a.seller && byId(st, a.seller);
  if (w && !w.out && w.money >= a.high) {
    w.money -= a.high;
    if (seller) seller.money += a.high;
    st.own[a.cell] = { by: w.id, lvl: 0, mort: false };
    st.rev++;
    log(st, `${BOARD[a.cell].name} уходит ${w.name} за $${a.high}.`, { cell: a.cell });
  } else if (seller) { delete st.own[a.cell]; st.rev++; log(st, `${BOARD[a.cell].name} никто не купил - игра уходит банку.`, { cell: a.cell }); }
  else log(st, `${BOARD[a.cell].name} никто не купил.`);
  if (seller) { st.step = a.prevStep; tryDebt(st); return; } // торги заложенной игры не трогают ход
  st.step = null;
  const cur = st.players[st.turn];
  if (cur.out) nextTurn(st); else settle(st);
}

// ---- сделки ----
const cellKey = (st, c) => { const o = st.own[c]; return o ? `${o.by}:${o.lvl}:${o.mort ? 1 : 0}` : '-'; };
function cleanSide(x) {
  x = x || {};
  return {
    cells: [...new Set((Array.isArray(x.cells) ? x.cells : []).map(Number).filter((c) => Number.isInteger(c) && c >= 0 && c < 40))],
    money: Math.max(0, Math.floor(Number(x.money) || 0)),
    unjail: Math.max(0, Math.floor(Number(x.unjail) || 0)),
  };
}
// проверить сторону сделки: клетки свои, без обновлений в жанре, денег и карточек хватает
function sideError(st, p, side) {
  for (const c of side.cells) {
    if (st.own[c]?.by !== p.id) return `${BOARD[c].name} не у ${p.name}`;
    const g = BOARD[c].group;
    if (lockCells(st, c).some((x) => (st.own[x]?.lvl || 0) > 0)) return `Сначала продай обновления в жанре ${GROUPS[g].name}`;
    if (st.mode === 'retro' && st.own[c].mort) return `${BOARD[c].name} в залоге: в ретро её нельзя отдать`;
  }
  if (side.money > p.money) return `У ${p.name} нет $${side.money}`;
  if (side.unjail > p.unjail) return `У ${p.name} нет карточки «Разбан»`;
  return null;
}
// цена стороны сделки: игры по цене, деньги, «Разбан» как штраф за баню
export const sideValue = (x) => x.cells.reduce((a, c) => a + BOARD[c].price, 0) + x.money + x.unjail * JAIL_FINE;
export const DEAL_RATIO = 2;
// деньги только с одной стороны, одна сторона дороже другой не больше чем в 2 раза
export function dealError(give, get) {
  if (give.money > 0 && get.money > 0) return 'Деньги можно добавить только с одной стороны';
  const a = sideValue(give), b = sideValue(get);
  if (Math.max(a, b) > DEAL_RATIO * Math.min(a, b)) return 'Сделка неравная: одна сторона дороже другой больше чем в 2 раза';
  return null;
}
export function propose(st, pIdx, offer) {
  if (st.phase !== 'playing') return 'Игра не идёт';
  const p = st.players[pIdx];
  if (!p || p.out) return 'Ты не в игре';
  const to = byId(st, offer?.to);
  if (!to || to.out || to === p) return 'Не с кем меняться';
  // предлагать можно только в свой ход (или когда ищешь деньги на долг)
  if (!(st.players[st.turn] === p || st.debt?.pid === p.id)) return 'Сделку можно предложить только в свой ход';
  const give = cleanSide(offer.give), get = cleanSide(offer.get);
  if (!give.cells.length && !get.cells.length && !give.unjail && !get.unjail) return 'В сделке нет ни одной игры';
  const e = sideError(st, p, give) || sideError(st, to, get) || dealError(give, get);
  if (e) return e;
  const cells = [...give.cells, ...get.cells];
  st.offers[p.id] = { to: to.id, give, get, keys: cells.map((c) => cellKey(st, c)), at: Date.now() };
  log(st, `${p.name} предлагает сделку ${to.name}.`);
  return null;
}
export function cancelOffer(st, pIdx) {
  const p = st.players[pIdx];
  if (p && st.offers[p.id]) delete st.offers[p.id];
  return null;
}
export function answer(st, pIdx, fromId, accept) {
  const me = st.players[pIdx];
  const o = st.offers?.[fromId];
  if (!me || !o || o.to !== me.id) return 'Предложения нет';
  delete st.offers[fromId];
  const from = byId(st, fromId);
  if (!accept) { log(st, `${me.name} отказывается от сделки с ${from.name}.`); return null; }
  if (st.phase !== 'playing' || from.out || me.out) return 'Игра не идёт';
  const cells = [...o.give.cells, ...o.get.cells];
  if (cells.some((c, k) => cellKey(st, c) !== o.keys[k])) return 'Имущество изменилось, сделка устарела';
  const e = sideError(st, from, o.give) || sideError(st, me, o.get);
  if (e) return e;
  for (const c of o.give.cells) st.own[c].by = me.id;
  for (const c of o.get.cells) st.own[c].by = from.id;
  from.money += o.get.money - o.give.money;
  me.money += o.give.money - o.get.money;
  moveUnjail(from, me, o.give.unjail);
  moveUnjail(me, from, o.get.unjail);
  st.rev++;
  log(st, `Сделка: ${from.name} и ${me.name}.`, { sys: true });
  tryDebt(st);
  return null;
}
function moveUnjail(a, b, n) {
  for (let k = 0; k < n; k++) { a.unjail--; b.unjail++; const id = (a.unjailFrom || []).pop(); if (id) (b.unjailFrom ||= []).push(id); }
}

// ---- таймер хода: одно действие за игрока ----
export function timeout(st) {
  if (st.phase !== 'playing') return;
  if (st.auction) { closeAuction(st); return; }
  const i = st.turn;
  const p = st.players[i];
  if (st.debt) { bankrupt(st, st.players.findIndex((q) => q.id === st.debt.pid)); return; }
  if (st.step === 'roll') roll(st, i);
  else if (st.step === 'pick') pick(st, i, st.pick.kind === 'any' ? 0 : Math.max(...st.pick.opts));
  else if (st.step === 'buy') decline(st, i);
  else if (st.step === 'done') endTurn(st, i);
  else if (p.out) nextTurn(st);
}

// ---- игрок ушёл: всё его имущество в банк ----
export function removePlayer(st, idx) {
  const p = st.players[idx];
  if (!p || p.out || st.phase !== 'playing') return;
  const other = st.debt && st.debt.pid !== p.id ? st.debt : null; // чужой долг остаётся
  if (other && other.to === p.id) other.to = null; // кредитор ушёл - платить банку
  const a = st.auction;
  if (a && a.by === p.id) { a.by = null; a.high = a.start ?? 0; a.endsAt = Date.now() + AUCTION_MS; } // его ставка снята
  st.debt = { pid: p.id, to: null, amount: 0 }; // банкротство перед банком
  bankrupt(st, idx);
  if (st.phase !== 'playing') return;
  st.debt = other;
  if (st.auction && !alive(st).some((q) => !st.auction.out.includes(q.id) && q.id !== st.auction.by)) closeAuction(st);
}
