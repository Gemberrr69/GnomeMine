// «Издатель» - логика партии (чистые функции над state, как в других играх сайта).
// Каждая функция действия возвращает текст ошибки или null.
import { BOARD, GROUPS, CHANCE, CHEST, JAIL, STORE_RENT } from '../../public/izdatel/board.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const TURN_TIMES = [0, 60, 90, 120];
export const START_MONEY = [1000, 1500, 2000];
export const JAIL_FINE = 50;
export const PASS_START = 200;
export const AUCTION_STEP = 10;
export const AUCTION_MS = 15000;

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const CARD = Object.fromEntries([...CHANCE, ...CHEST].map((c) => [c.id, c]));

export function log(st, text, extra = {}) {
  st.log.push({ n: (st.logN = (st.logN || 0) + 1), ts: Date.now(), text, ...extra });
  if (st.log.length > 200) st.log.splice(0, st.log.length - 200);
}
const byId = (st, id) => st.players.find((p) => p.id === id);
const alive = (st) => st.players.filter((p) => !p.out);
export const ownedBy = (st, pid) => Object.keys(st.own).map(Number).filter((c) => st.own[c].by === pid);
export const fullGroup = (st, g, pid) => GROUPS[g].cells.every((c) => st.own[c]?.by === pid);
const groupLvls = (st, g) => GROUPS[g].cells.map((c) => st.own[c]?.lvl || 0);
export const mortValue = (c) => Math.floor(BOARD[c].price / 2);
export const unmortCost = (c) => Math.ceil(BOARD[c].price * 0.55);

export function newGame(st) {
  st.startMoney = START_MONEY.includes(st.startMoney) ? st.startMoney : 1500;
  for (const p of st.players) Object.assign(p, { money: st.startMoney, pos: 0, jail: 0, unjail: 0, out: false });
  st.own = {};
  st.offers = {};
  st.auction = null;
  st.debt = null;
  st.log = [];
  st.winner = null;
  st.chance = shuffle(CHANCE.map((c) => c.id));
  st.chest = shuffle(CHEST.map((c) => c.id));
  st.phase = 'playing';
  st.turn = Math.floor(Math.random() * st.players.length);
  st.rev = (st.rev || 0) + 1; // меняется при каждом изменении имущества (для сделок)
  log(st, 'Партия началась. Каждому по $' + st.startMoney + '.', { sys: true });
  startTurn(st);
}

export function startTurn(st) {
  st.step = 'roll';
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
    if (!st.players[j].out) { st.turn = j; break; }
  }
  startTurn(st);
}

// после покупки/аукциона/оплаты: ещё бросок за дубль или можно заканчивать ход
function settle(st) {
  if (st.phase !== 'playing') return;
  if (st.auction || st.debt || st.step === 'buy') return;
  const p = st.players[st.turn];
  st.step = st.again && !p.out && !p.jail ? 'roll' : 'done';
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
    return (n >= 2 ? 10 : 4) * (diceSum || 7);
  }
  return 0;
}

// ---- движение ----
function moveTo(st, p, to, passStart = true) {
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
  const cell = BOARD[p.pos];
  const sum = st.dice ? st.dice[0] + st.dice[1] : 7;
  if (cell.price) {
    const o = st.own[p.pos];
    if (!o) { st.step = 'buy'; return; }
    if (o.by === p.id) return;
    const r = rentFor(st, p.pos, sum);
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
  const id = deck.shift();
  const card = CARD[id];
  if (card.do.type !== 'unjail') deck.push(id); // «Разбан» возвращается в колоду, когда его используют
  log(st, `${p.name}, ${kind === 'chance' ? 'Патч' : 'Раздача'}: ${card.text}`, { card: id });
  const d = card.do;
  if (d.type === 'money') { if (d.amount > 0) p.money += d.amount; else charge(st, p, -d.amount); }
  else if (d.type === 'move') moveTo(st, p, d.to);
  else if (d.type === 'moveBy') moveTo(st, p, (p.pos + d.n + 40) % 40, false);
  else if (d.type === 'jail') toJail(st, p);
  else if (d.type === 'unjail') { p.unjail++; (p.unjailFrom ||= []).push(id); }
  else if (d.type === 'repair') {
    let sum = 0;
    for (const c of ownedBy(st, p.id)) { const l = st.own[c].lvl || 0; sum += l === 4 ? d.max : l * d.per; }
    charge(st, p, sum);
  } else if (d.type === 'each') {
    for (const q of alive(st)) if (q !== p) { const x = Math.min(q.money, d.amount); q.money -= x; p.money += x; }
  }
}

// ---- действия ----
const mine = (st, pIdx) => st.phase === 'playing' && pIdx === st.turn && !st.players[pIdx].out;

export function roll(st, pIdx, dice) {
  if (!mine(st, pIdx)) return 'Сейчас не твой ход';
  if (st.step !== 'roll') return 'Сейчас нельзя бросать';
  const p = st.players[pIdx];
  const d = dice || [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
  st.dice = d;
  const dbl = d[0] === d[1];
  const sum = d[0] + d[1];
  log(st, `${p.name} бросает ${d[0]} и ${d[1]}.`, { dice: d });
  if (p.jail) {
    if (dbl) { p.jail = 0; st.again = false; log(st, `${p.name} выходит из бана дублем.`); }
    else if (p.jail >= 3) {
      p.jail = 0; st.again = false;
      log(st, `${p.name} отсидел три хода и платит $${JAIL_FINE}.`);
      charge(st, p, JAIL_FINE);
      if (st.debt) { st.pendingMove = sum; return null; } // сначала долг, потом ход
    } else { p.jail++; st.step = 'done'; return null; }
    moveTo(st, p, (p.pos + sum) % 40);
    settle(st);
    return null;
  }
  if (dbl) {
    st.doubles++;
    if (st.doubles >= 3) { toJail(st, p); nextTurn(st); return null; }
  }
  st.again = dbl;
  moveTo(st, p, (p.pos + sum) % 40);
  if (p.jail) { st.step = 'done'; return null; }
  settle(st);
  return null;
}

export function buy(st, pIdx) {
  if (!mine(st, pIdx) || st.step !== 'buy') return 'Сейчас нечего покупать';
  const p = st.players[pIdx];
  const cell = BOARD[p.pos];
  if (p.money < cell.price) return 'Не хватает денег';
  p.money -= cell.price;
  st.own[p.pos] = { by: p.id, lvl: 0, mort: false };
  st.rev++;
  log(st, `${p.name} покупает ${cell.name} за $${cell.price}.`, { cell: p.pos });
  st.step = null;
  settle(st);
  return null;
}

// отказ от покупки - аукцион между всеми
export function decline(st, pIdx) {
  if (!mine(st, pIdx) || st.step !== 'buy') return 'Сейчас нечего покупать';
  const p = st.players[pIdx];
  st.auction = { cell: p.pos, high: 0, by: null, endsAt: Date.now() + AUCTION_MS, out: [] };
  st.step = 'auction';
  log(st, `${BOARD[p.pos].name} уходит с молотка.`, { sys: true, cell: p.pos });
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
  if (dir === 1) {
    if (!fullGroup(st, g, p.id)) return 'Сначала собери весь жанр';
    if (GROUPS[g].cells.some((x) => st.own[x].mort)) return 'В жанре есть заложенная игра';
    if (o.lvl >= 4) return 'Уже ремастер';
    if (o.lvl > Math.min(...lv)) return 'Обновляй жанр ровно: сначала остальные игры';
    if (p.money < cell.up) return 'Не хватает денег';
    p.money -= cell.up; o.lvl++;
    log(st, `${p.name} обновляет ${cell.name}.`, { cell: c });
  } else if (dir === -1) {
    if (o.lvl <= 0) return 'Нечего продавать';
    if (o.lvl < Math.max(...lv)) return 'Продавай ровно: сначала с остальных игр';
    o.lvl--; p.money += Math.floor(cell.up / 2);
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
    if (cell.kind === 'game' && groupLvls(st, cell.group).some((l) => l > 0)) return 'Сначала продай обновления в жанре';
    o.mort = true; p.money += mortValue(c);
    log(st, `${p.name} закладывает ${cell.name}: +$${mortValue(c)}.`, { cell: c });
  } else {
    if (!o.mort) return 'Не в залоге';
    if (p.money < unmortCost(c)) return 'Не хватает денег';
    o.mort = false; p.money -= unmortCost(c);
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
  if (left.length <= 1) { finish(st, left[0]?.id || null); return null; }
  if (wasTurn && !st.auction) nextTurn(st);
  return null;
}

function finish(st, winnerId) {
  st.phase = 'end';
  st.winner = winnerId;
  st.step = null; st.auction = null; st.debt = null; st.turnDeadline = null;
  log(st, winnerId ? `Победа: ${byId(st, winnerId).name}!` : 'Партия окончена.', { sys: true });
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
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, invite: me ? st.inviteKey : null, max: st.maxPlayers },
    settings: { turnTime: st.turnTime || 0, startMoney: st.startMoney || 1500, testMode: !!st.testMode },
    phase: st.phase, hostId: st.hostId, meId: me?.id || null,
    players: st.players.map((p) => ({
      id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.ctrl || null,
      av: p.av || null, money: p.money ?? 0, pos: p.pos ?? 0, jail: p.jail || 0, unjail: p.unjail || 0, out: !!p.out,
    })),
    own: st.own || {}, turn: st.turn ?? 0, step: st.step || null, dice: st.dice || null, again: !!st.again,
    debt: st.debt || null, auction: st.auction || null, offers, rev: st.rev || 0,
    turnDeadline: st.phase === 'playing' ? st.turnDeadline || null : null,
    winner: st.winner || null, log: (st.log || []).slice(-60), chat: (st.chat || []).slice(-40),
  };
}

// ---- аукцион ----
// ставка: amount >= high + 10 (первая от 10) и не больше своих денег; 0 - пас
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
  if (w && !w.out && w.money >= a.high) {
    w.money -= a.high;
    st.own[a.cell] = { by: w.id, lvl: 0, mort: false };
    st.rev++;
    log(st, `${BOARD[a.cell].name} уходит ${w.name} за $${a.high}.`, { cell: a.cell });
  } else log(st, `${BOARD[a.cell].name} никто не купил.`);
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
    if (g && groupLvls(st, g).some((l) => l > 0)) return `Сначала продай обновления в жанре ${GROUPS[g].name}`;
  }
  if (side.money > p.money) return `У ${p.name} нет $${side.money}`;
  if (side.unjail > p.unjail) return `У ${p.name} нет карточки «Разбан»`;
  return null;
}
export function propose(st, pIdx, offer) {
  if (st.phase !== 'playing') return 'Игра не идёт';
  const p = st.players[pIdx];
  if (!p || p.out) return 'Ты не в игре';
  const to = byId(st, offer?.to);
  if (!to || to.out || to === p) return 'Не с кем меняться';
  const give = cleanSide(offer.give), get = cleanSide(offer.get);
  if (!give.cells.length && !get.cells.length && !give.unjail && !get.unjail) return 'В сделке нет ни одной игры';
  const e = sideError(st, p, give) || sideError(st, to, get);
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
  if (a && a.by === p.id) { a.by = null; a.high = 0; a.endsAt = Date.now() + AUCTION_MS; } // его ставка снята
  st.debt = { pid: p.id, to: null, amount: 0 }; // банкротство перед банком
  bankrupt(st, idx);
  if (st.phase !== 'playing') return;
  st.debt = other;
  if (st.auction && !alive(st).some((q) => !st.auction.out.includes(q.id) && q.id !== st.auction.by)) closeAuction(st);
}
