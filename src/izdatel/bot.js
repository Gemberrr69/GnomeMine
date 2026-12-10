// Бот «Издателя»: простые правила, видит то же, что игрок (всё поле открыто).
import { BOARD, GROUPS } from '../../public/izdatel/board.js';
import { ownedBy, fullGroup, unmortCost, rentFor, cellAt, JAIL_FINE } from './game.js';

const RESERVE = 1500; // сколько бот старается держать на руках

// сколько клеток жанра у игрока
const groupCount = (st, g, pid) => GROUPS[g].cells.filter((c) => st.own[c]?.by === pid).length;
// клетка замкнёт жанр у pid (остальные уже его)
const completes = (st, c, pid) => {
  const g = BOARD[c].group;
  return !!g && GROUPS[g].cells.every((x) => x === c || st.own[x]?.by === pid);
};

export function botMove(st, i) {
  const p = st.players[i];
  if (!p || p.out || st.phase !== 'playing') return null;
  if (st.debt && st.debt.pid === p.id) return raise(st, p) || { type: 'bankrupt' };
  if (st.turn !== i) return null;
  if (st.step === 'roll') {
    if (p.jail && p.unjail) return { type: 'useUnjail' };
    if (p.jail && p.money > 6000 && p.jail < 3) return { type: 'payJail' };
    return { type: 'roll' };
  }
  if (st.step === 'pick') return { type: 'pick', cell: choosePick(st, p) };
  if (st.step === 'buy') {
    const c = cellAt(st, p.pos), cell = BOARD[c];
    if (p.money >= cell.price && (p.money - cell.price >= RESERVE || completes(st, c, p.id))) return { type: 'buy' };
    return { type: 'decline' };
  }
  if (st.step === 'done') return develop(st, p) || { type: 'endTurn' };
  return null;
}

// оценка клетки, куда можно встать: своя/ничья - хорошо (ничья лучше, если хватает денег), чужая - минус рента
function spotScore(st, p, pos) {
  const c = cellAt(st, pos), cell = BOARD[c], o = st.own[c];
  if (cell.kind === 'gotojail') return -300;
  if (cell.kind === 'tax') return -cell.tax;
  if (!cell.price) return 0;
  if (!o) return p.money >= cell.price ? 100 + (completes(st, c, p.id) ? 200 : 0) : 10;
  if (o.by === p.id) return 20;
  return -rentFor(st, c, 7);
}
// трипл - лучшая клетка поля (или «Релиз»), автобус - лучший из вариантов шага
function choosePick(st, p) {
  if (st.pick.kind === 'card') return st.pick.opts.reduce((b, c) => (spotScore(st, p, c) > spotScore(st, p, b) ? c : b), st.pick.opts[0]);
  if (st.pick.kind === 'bus') return st.pick.opts.reduce((b, n) => (spotScore(st, p, (p.pos + n) % 40) > spotScore(st, p, (p.pos + b) % 40) ? n : b), st.pick.opts[st.pick.opts.length - 1]);
  let best = 0, score = 50; // «Релиз» - +200
  for (let pos = 1; pos < 40; pos++) { const sc = spotScore(st, p, pos); if (sc > score) { score = sc; best = pos; } }
  return best;
}

// найти деньги на долг: сначала продать обновления, потом заложить (неполные жанры первыми)
function raise(st, p) {
  const mine = ownedBy(st, p.id);
  let best = null;
  for (const c of mine) { const l = st.own[c].lvl || 0; if (l > 0 && (!best || l > st.own[best].lvl)) best = c; }
  if (best != null) return { type: 'upgrade', cell: best, dir: -1 }; // с самой обновлённой клетки (ремастер первым)
  const free = mine.filter((c) => !st.own[c].mort).sort((a, b) => {
    const fa = BOARD[a].group && fullGroup(st, BOARD[a].group, p.id) ? 1 : 0;
    const fb = BOARD[b].group && fullGroup(st, BOARD[b].group, p.id) ? 1 : 0;
    return fa - fb || BOARD[a].price - BOARD[b].price;
  }).filter((c) => { const g = BOARD[c].group; return !g || st.mode === 'shuffle' || GROUPS[g].cells.every((x) => !(st.own[x]?.lvl > 0)); });
  return free.length ? { type: 'mortgage', cell: free[0], on: true } : null;
}

// в конце хода: выкупить залог, потом обновлять полные жанры ровно
function develop(st, p) {
  const mine = ownedBy(st, p.id);
  for (const c of mine) if (st.own[c].mort && p.money - unmortCost(c) > 5000) return { type: 'mortgage', cell: c, on: false };
  for (const [g, gr] of Object.entries(GROUPS)) {
    if (!fullGroup(st, g, p.id) || gr.cells.some((c) => st.own[c].mort)) continue;
    const min = Math.min(...gr.cells.map((c) => st.own[c].lvl));
    if (min >= 4 || p.money - gr.up < RESERVE + 1000) continue;
    const c = gr.cells.find((x) => st.own[x].lvl === min);
    return { type: 'upgrade', cell: c, dir: 1 };
  }
  return null;
}

// аукцион (ставки от цены клетки): платит до цены (x1.5, если жанр замкнётся), держит запас
export function botBid(st, i) {
  const a = st.auction, p = st.players[i];
  if (!a || !p || p.out || a.out.includes(p.id) || a.by === p.id) return null;
  const cell = BOARD[a.cell];
  const worth = Math.floor(cell.price * (completes(st, a.cell, p.id) ? 1.5 : cell.group && groupCount(st, cell.group, p.id) ? 1.1 : 1));
  const next = a.high + 100;
  if (next <= Math.min(worth, p.money - RESERVE / 2)) return { type: 'bid', amount: next };
  return { type: 'bid', amount: 0 };
}

// цена клеток для того, кто их получит (замыкающая жанр - x2)
function worth(st, cells, pid) {
  return cells.reduce((s, c) => s + BOARD[c].price * (completes(st, c, pid) ? 2 : 1), 0);
}
export function botAnswer(st, i, offer) {
  const me = st.players[i];
  if (!me || !offer) return false;
  const get = worth(st, offer.give.cells, me.id) + offer.give.money + offer.give.unjail * JAIL_FINE;
  const lose = worth(st, offer.get.cells, offer.to === me.id ? findFrom(st, offer) : me.id) + offer.get.money + offer.get.unjail * JAIL_FINE;
  if (offer.get.money > me.money - 500) return false;
  return get >= lose; // больше чем в 2 раза за клетку дать нельзя - соглашается на максимум
}
const findFrom = (st, offer) => Object.keys(st.offers).find((k) => st.offers[k] === offer) || '';

// иногда просит недостающую клетку жанра за деньги
export function botOffer(st, i) {
  const p = st.players[i];
  if (!p || p.out || st.phase !== 'playing') return null;
  for (const [g, gr] of Object.entries(GROUPS)) {
    const missing = gr.cells.filter((c) => st.own[c]?.by !== p.id);
    if (missing.length !== 1) continue;
    const c = missing[0], o = st.own[c];
    if (!o || o.by === p.id || (o.mort && st.mode === 'retro')) continue;
    if (gr.cells.some((x) => (st.own[x]?.lvl || 0) > 0)) continue;
    const owner = st.players.find((q) => q.id === o.by);
    if (!owner || owner.out) continue;
    const money = Math.min(Math.floor(BOARD[c].price * 2), p.money - RESERVE);
    if (money < BOARD[c].price) continue;
    return { to: owner.id, give: { cells: [], money, unjail: 0 }, get: { cells: [c], money: 0, unjail: 0 } };
  }
  return null;
}
