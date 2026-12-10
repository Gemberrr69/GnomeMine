// node tests/izdatel_sim.mjs [игроков 0=2..6] [партий] [режим|all] - партии ботами с проверкой инвариантов (4 игрока - иногда 2x2)
import { BOARD, GROUPS } from '../public/izdatel/board.js';
import * as G from '../src/izdatel/game.js';
import { botMove, botBid, botAnswer, botOffer } from '../src/izdatel/bot.js';

const N = +(process.argv[2] || 0);
const GAMES = +(process.argv[3] || 30);
const MODE = process.argv[4] || 'all';
const MAX_ACTS = 4000;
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
    if (st.mode === 'shuffle') { for (const c of gr.cells) if (st.own[c]?.lvl && st.own[c].mort) fail(`${where}: обновлённая в залоге`); continue; }
    if (Math.max(...lv) > 0) {
      if (!G.fullGroup(st, g, st.own[gr.cells[0]].by)) fail(`${where}: обновления в неполном жанре ${g}`);
      if (gr.cells.some((c) => st.own[c].mort)) fail(`${where}: обновления с залогом в ${g}`);
      if (['classic', 'retro'].includes(st.mode) && Math.max(...lv) - Math.min(...lv) > 1) fail(`${where}: неровно в ${g}: ${lv}`);
      if (lv.includes(4) && Math.min(...lv) < 3) fail(`${where}: ремастер раньше 3 DLC в ${g}: ${lv}`);
    }
  }
  if (st.step === 'debt' && !st.debt) fail(`${where}: debt без долга`);
  if (st.step === 'pick' && !st.pick) fail(`${where}: pick без выбора`);
  if (st.layout && [...st.layout].sort((a, b) => a - b).join() !== BOARD.map((c) => c.i).join()) fail(`${where}: перестановка потеряла клетки`);
  if (st.debt && st.step !== 'debt' && st.step !== 'auction' && st.phase === 'playing') fail(`${where}: долг без шага debt (${st.step})`);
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
    case 'pick': return G.pick(st, i, m.cell);
  }
  return 'непонятный ход ' + m.type;
}

let total = 0, ended = 0, trades = 0, picks = 0, sells = 0;
const MODES = MODE === 'all' ? G.MODES : [MODE];
const wins = {};
for (let g = 0; g < GAMES; g++) {
  const n = N || 2 + (g % 5);
  const mode = MODES[g % MODES.length];
  const st = { players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'P' + i })), chat: [], startMoney: 15000, turnTime: 0, mode, teams: n === 4 && g % 2 === 1 };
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
      if (m?.type === 'pick') picks++;
      const e = send(st, i, m);
      if (e) { fail(`${where}: ${JSON.stringify(m)} шаг ${st.step}: ${e}`); G.timeout(st); }
    }
    check(st, where);
    // «Расклад»: иногда выставляют заложенное на торги
    if (st.mode === 'deal' && st.phase === 'playing' && !st.auction && Math.random() < 0.1) {
      const i = Math.floor(Math.random() * n), pid = st.players[i].id;
      const c = Object.keys(st.own).map(Number).find((x) => st.own[x].by === pid && st.own[x].mort);
      if (c != null && !st.players[i].out) { const e = G.sellMort(st, i, c); if (e) fail(`${where}: торги залога: ${e}`); else sells++; }
    }
    // иногда торгуются
    if (st.phase === 'playing' && Math.random() < 0.15) {
      const i = st.debt ? st.players.findIndex((p) => p.id === st.debt.pid) : st.turn; // предлагать можно только в свой ход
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
  if (st.phase === 'end') { ended++; wins[st.winner] = (wins[st.winner] || 0) + 1; if (st.teams && st.winners.length && new Set(st.winners.map((id) => G.teamOf(st, id))).size !== 1) fail(`g${g}: победители из разных команд`); }
  else fail(`g${g} (${n} игроков) не закончилась за ${MAX_ACTS} действий`);
}
console.log(`партий ${GAMES}, закончились ${ended}, средняя длина ${Math.round(total / GAMES)} действий, сделок ${trades}, выборов ${picks}, торгов залога ${sells}, победы ${JSON.stringify(wins)}`);
console.log(fails ? `ОШИБОК: ${fails}` : 'всё ок');
process.exit(fails ? 1 : 0);
