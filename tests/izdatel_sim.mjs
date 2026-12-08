// node tests/izdatel_sim.mjs [игроков 0=2..6] [партий] - партии ботами с проверкой инвариантов
import { BOARD, GROUPS } from '../public/izdatel/board.js';
import * as G from '../src/izdatel/game.js';
import { botMove, botBid, botAnswer, botOffer } from '../src/izdatel/bot.js';

const N = +(process.argv[2] || 0);
const GAMES = +(process.argv[3] || 30);
const MAX_ACTS = 3000;
let fails = 0;
const fail = (m) => { if (fails++ < 15) console.log('FAIL', m); };

function check(st, where) {
  for (const p of st.players) {
    if (p.money < 0) fail(`${where}: деньги ${p.name} = ${p.money}`);
    if (p.out && G.ownedBy(st, p.id).length) fail(`${where}: у банкрота ${p.name} есть клетки`);
    if (p.unjail < 0) fail(`${where}: разбанов < 0`);
  }
  for (const [c, o] of Object.entries(st.own)) {
    if (!BOARD[c].price) fail(`${where}: владелец у клетки без цены ${c}`);
    if (!st.players.some((p) => p.id === o.by && !p.out)) fail(`${where}: клетка ${c} у выбывшего/никого`);
    if (o.lvl < 0 || o.lvl > 4) fail(`${where}: уровень ${o.lvl}`);
    if (o.lvl > 0 && o.mort) fail(`${where}: обновлённая клетка в залоге`);
  }
  for (const [g, gr] of Object.entries(GROUPS)) {
    const lv = gr.cells.map((c) => st.own[c]?.lvl || 0);
    if (Math.max(...lv) > 0) {
      if (!G.fullGroup(st, g, st.own[gr.cells[0]].by)) fail(`${where}: обновления в неполном жанре ${g}`);
      if (gr.cells.some((c) => st.own[c].mort)) fail(`${where}: обновления с залогом в ${g}`);
      if (Math.max(...lv) - Math.min(...lv) > 1) fail(`${where}: неровно в ${g}: ${lv}`);
    }
  }
  if (st.step === 'debt' && !st.debt) fail(`${where}: debt без долга`);
  if (st.debt && st.step !== 'debt' && st.phase === 'playing') fail(`${where}: долг без шага debt (${st.step})`);
  // что видят игроки
  const conn = new Set(st.players.map((p) => p.token));
  const views = st.players.map((p) => G.viewFor(st, p.token, conn));
  for (const v of views) {
    if (JSON.stringify(v.own) !== JSON.stringify(views[0].own)) fail(`${where}: разные владения в viewFor`);
    if (v.players.map((p) => p.money).join() !== views[0].players.map((p) => p.money).join()) fail(`${where}: разные деньги`);
    for (const [from, o] of Object.entries(v.offers)) if (from !== v.meId && o.to !== v.meId) fail(`${where}: чужая сделка видна ${v.meId}`);
  }
}

function send(st, i, m) {
  if (!m) return 'нет хода';
  switch (m.type) {
    case 'roll': return G.roll(st, i);
    case 'buy': return G.buy(st, i);
    case 'decline': return G.decline(st, i);
    case 'upgrade': return G.upgrade(st, i, m.cell, m.dir);
    case 'mortgage': return G.mortgage(st, i, m.cell, m.on);
    case 'payJail': return G.payJail(st, i);
    case 'useUnjail': return G.useUnjail(st, i);
    case 'endTurn': return G.endTurn(st, i);
    case 'bankrupt': return G.bankrupt(st, i);
    case 'bid': return G.bid(st, i, m.amount);
  }
  return 'непонятный ход ' + m.type;
}

let total = 0, ended = 0, trades = 0;
const wins = {};
for (let g = 0; g < GAMES; g++) {
  const n = N || 2 + (g % 5);
  const st = { players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'P' + i })), chat: [], startMoney: 1500, turnTime: 0 };
  G.newGame(st);
  check(st, `g${g} старт`);
  let acts = 0;
  while (st.phase === 'playing' && acts < MAX_ACTS) {
    acts++;
    const where = `g${g} a${acts}`;
    if (st.auction) {
      let any = false;
      for (const i of [...st.players.keys()].sort(() => Math.random() - 0.5)) {
        if (!st.auction) break;
        const m = botBid(st, i);
        if (m) { const e = send(st, i, m); if (e) fail(`${where}: ставка ${JSON.stringify(m)}: ${e}`); else any = true; }
      }
      if (st.auction && !any) G.auctionTick(st, st.auction.endsAt + 1);
    } else {
      const i = st.turn;
      const m = botMove(st, i);
      const e = send(st, i, m);
      if (e) { fail(`${where}: ${JSON.stringify(m)} шаг ${st.step}: ${e}`); G.timeout(st); }
    }
    check(st, where);
    // иногда торгуются
    if (st.phase === 'playing' && Math.random() < 0.15) {
      const i = Math.floor(Math.random() * n);
      const o = botOffer(st, i);
      if (o) {
        const e = G.propose(st, i, o);
        if (e) fail(`${where}: предложение: ${e}`);
        else {
          const to = st.players.findIndex((p) => p.id === o.to);
          const yes = botAnswer(st, to, st.offers[st.players[i].id]);
          const before = st.rev;
          const e2 = G.answer(st, to, st.players[i].id, yes);
          if (e2) fail(`${where}: ответ: ${e2}`);
          if (yes && st.rev !== before) trades++;
          check(st, where + ' сделка');
        }
      }
    }
  }
  total += acts;
  if (st.phase === 'end') { ended++; wins[st.winner] = (wins[st.winner] || 0) + 1; }
  else fail(`g${g} (${n} игроков) не закончилась за ${MAX_ACTS} действий`);
}
console.log(`партий ${GAMES}, закончились ${ended}, средняя длина ${Math.round(total / GAMES)} действий, сделок ${trades}, победы ${JSON.stringify(wins)}`);
console.log(fails ? `ОШИБОК: ${fails}` : 'всё ок');
process.exit(fails ? 1 : 0);
