// node tests/izdatel_rules.mjs - правила «Издателя» на заданных кубиках
import { BOARD, GROUPS, CHANCE, CHEST } from '../public/izdatel/board.js';
import * as G from '../src/izdatel/game.js';

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL', m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ждали ${JSON.stringify(b)}, а ${JSON.stringify(a)}`); };
const ok = (e, m) => { if (e) fail(`${m}: ошибка «${e}»`); };
const bad = (e, m) => { if (!e) fail(`${m}: прошло, а не должно`); };

function game(n = 3) {
  const st = { players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'P' + i })), chat: [], startMoney: 1500, turnTime: 0 };
  G.newGame(st);
  st.turn = 0; st.step = 'roll'; st.doubles = 0;
  st.chance = CHANCE.map((c) => c.id); st.chest = CHEST.map((c) => c.id); // предсказуемые колоды
  return st;
}
const P = (st, i) => st.players[i];
const give = (st, cells, pid, extra = {}) => { for (const c of cells) st.own[c] = { by: pid, lvl: 0, mort: false, ...extra }; };

// ---- поле ----
eq(BOARD.length, 40, 'клеток');
eq(BOARD.filter((c) => c.kind === 'game').length, 22, 'игр');
eq(GROUPS.valve.cells, [36, 38, 39], 'Valve');
eq(Object.values(GROUPS).map((g) => g.cells.length), [2, 3, 3, 3, 3, 3, 2, 3], 'размеры жанров');
eq(BOARD.filter((c) => c.kind === 'store').map((c) => c.i), [5, 15, 25, 35], 'магазины');
eq(BOARD.filter((c) => c.kind === 'service').map((c) => c.i), [12, 28], 'сервисы');
eq([BOARD[39].price, BOARD[1].price], [400, 60], 'цены краёв');
eq(BOARD[39].rent, [33, 165, 462, 1155, 1650], 'ренты Deadlock');
eq(CHANCE.length + CHEST.length, 32, 'карточек');

// ---- старт, покупка ----
{
  const st = game();
  P(st, 0).pos = 38;
  ok(G.roll(st, 0, [1, 2]), 'бросок');
  eq([P(st, 0).pos, P(st, 0).money], [1, 1700], 'проход Релиза +200');
  eq(st.step, 'buy', 'ничья игра - покупка');
  ok(G.buy(st, 0), 'покупка');
  eq([st.own[1]?.by, P(st, 0).money, st.step], ['p0', 1640, 'done'], 'купил');
  bad(G.roll(st, 0, [1, 2]), 'второй бросок без дубля');
  bad(G.endTurn(st, 1), 'чужой конец хода');
  ok(G.endTurn(st, 0), 'конец хода');
  eq([st.turn, st.step], [1, 'roll'], 'ход перешёл');
}

// ---- рента ----
{
  const st = game();
  give(st, [6], 'p1'); // Hades 100: b = 8
  P(st, 0).pos = 3;
  ok(G.roll(st, 0, [1, 2]), 'на Hades');
  eq([P(st, 0).money, P(st, 1).money], [1492, 1508], 'рента базовая');
  give(st, [8, 9], 'p1'); P(st, 0).pos = 3; st.step = 'roll'; st.again = false;
  G.roll(st, 0, [1, 2]);
  eq(P(st, 0).money, 1492 - 16, 'полный жанр x2');
  st.own[6].lvl = 2; st.own[8].lvl = 2; st.own[9].lvl = 2; P(st, 0).pos = 3; st.step = 'roll';
  G.roll(st, 0, [1, 2]);
  eq(P(st, 0).money, 1476 - 112, 'рента DLC 2 = 14b');
  st.own[6] = { by: 'p1', lvl: 0, mort: true }; P(st, 0).pos = 3; st.step = 'roll';
  const before = P(st, 0).money;
  G.roll(st, 0, [1, 2]);
  eq(P(st, 0).money, before, 'с заложенной ренты нет');
  // магазины и сервисы
  give(st, [5, 15], 'p1'); P(st, 0).pos = 2; st.step = 'roll';
  const m1 = P(st, 0).money; G.roll(st, 0, [1, 2]);
  eq(m1 - P(st, 0).money, 50, 'два магазина - 50');
  give(st, [12], 'p1'); P(st, 0).pos = 9; st.step = 'roll';
  const m2 = P(st, 0).money; G.roll(st, 0, [1, 2]);
  eq(m2 - P(st, 0).money, 12, 'один сервис - кубики x4');
}

// ---- обновления и залог ----
{
  const st = game();
  give(st, [1], 'p0');
  bad(G.upgrade(st, 0, 1, 1), 'обновление без полного жанра');
  give(st, [3], 'p0');
  ok(G.upgrade(st, 0, 1, 1), 'DLC 1');
  eq(P(st, 0).money, 1450, 'обновление Инди стоит 50');
  bad(G.upgrade(st, 0, 1, 1), 'неровная застройка');
  ok(G.upgrade(st, 0, 3, 1), 'ровно');
  bad(G.mortgage(st, 0, 3, true), 'залог при обновлениях');
  ok(G.upgrade(st, 0, 1, -1), 'продал обновление');
  eq(P(st, 0).money, 1425, 'продажа за полцены');
  bad(G.upgrade(st, 0, 1, -1), 'неровная продажа');
  ok(G.upgrade(st, 0, 3, -1), 'продал второе');
  ok(G.mortgage(st, 0, 3, true), 'залог');
  eq(P(st, 0).money, 1480, 'залог 50%');
  bad(G.upgrade(st, 0, 1, 1), 'обновление при заложенной в жанре');
  ok(G.mortgage(st, 0, 3, false), 'выкуп');
  eq(P(st, 0).money, 1480 - 33, 'выкуп 55% вверх');
  bad(G.upgrade(st, 1, 1, 1), 'чужое обновление');
}

// ---- дубли и бан ----
{
  const st = game();
  give(st, [6], 'p0'); // свои клетки - ни покупки, ни ренты
  ok(G.roll(st, 0, [1, 1]), 'дубль 1'); // Раздача: первая карточка - деньги
  eq(st.step, 'roll', 'после дубля ещё бросок');
  ok(G.roll(st, 0, [2, 2]), 'дубль 2');
  eq(st.step, 'roll', 'после второго дубля ещё бросок');
  ok(G.roll(st, 0, [3, 3]), 'дубль 3');
  eq([P(st, 0).pos, P(st, 0).jail, st.turn], [10, 1, 1], 'третий дубль - бан, ход перешёл');
  const s2 = game(); P(s2, 0).pos = 27;
  G.roll(s2, 0, [1, 2]);
  eq([P(s2, 0).pos, P(s2, 0).jail], [10, 1], 'Получи бан');
  // выход из бана
  const s3 = game(); P(s3, 0).pos = 10; P(s3, 0).jail = 1;
  ok(G.payJail(s3, 0), 'заплатил');
  eq([P(s3, 0).money, P(s3, 0).jail], [1450, 0], 'выкуп из бана 50');
  const s4 = game(); P(s4, 0).pos = 10; P(s4, 0).jail = 1;
  for (let k = 0; k < 2; k++) { ok(G.roll(s4, 0, [1, 2]), 'попытка'); eq(P(s4, 0).pos, 10, 'сидит'); s4.turn = 0; s4.step = 'roll'; }
  ok(G.roll(s4, 0, [1, 2]), 'третья попытка');
  eq([P(s4, 0).pos, P(s4, 0).jail, P(s4, 0).money], [13, 0, 1450], 'после 3 попыток платит 50 и ходит');
  const s5 = game(); P(s5, 0).pos = 10; P(s5, 0).jail = 1; give(s5, [16], 'p0');
  G.roll(s5, 0, [3, 3]);
  eq([P(s5, 0).pos, P(s5, 0).jail], [16, 0], 'дубль выпускает');
  eq(s5.step, 'done', 'после выхода дублем без лишнего броска');
}

// ---- долг и банкротство ----
{
  const st = game();
  give(st, [39], 'p1', { lvl: 0 }); give(st, [36, 38], 'p1'); st.own[39].lvl = 4; st.own[36].lvl = 4; st.own[38].lvl = 4;
  give(st, [1, 3], 'p0'); st.own[1].lvl = 1; st.own[3].lvl = 1;
  P(st, 0).money = 100; P(st, 0).pos = 37;
  G.roll(st, 0, [1, 1]);
  eq([st.step, st.debt?.amount, st.debt?.to], ['debt', 1650, 'p1'], 'долг');
  bad(G.endTurn(st, 0), 'нельзя закончить ход с долгом');
  ok(G.upgrade(st, 0, 1, -1), 'продаёт');
  eq(st.step, 'debt', 'всё ещё долг');
  ok(G.bankrupt(st, 0), 'банкрот');
  eq([P(st, 0).out, P(st, 0).money, st.own[1]?.by, st.own[3]?.by, st.own[3]?.lvl], [true, 0, 'p1', 'p1', 0], 'имущество кредитору');
  eq(P(st, 1).money, 1500 + 125 + 25, 'деньги и полцены обновлений кредитору');
  eq(st.turn, 1, 'ход у следующего');
  // закрыть долг залогом
  const s2 = game();
  give(s2, [5], 'p0'); P(s2, 0).money = 10; P(s2, 0).pos = 0;
  G.roll(s2, 0, [1, 3]); // налог 200
  eq(s2.step, 'debt', 'налог в долг');
  ok(G.mortgage(s2, 0, 5, true), 'залог в долгу');
  eq(s2.step, 'debt', 'залога не хватило');
  s2.own[15] = { by: 'p0', lvl: 0, mort: false }; s2.own[25] = { by: 'p0', lvl: 0, mort: false };
  ok(G.mortgage(s2, 0, 15, true), 'второй залог');
  eq([s2.step, P(s2, 0).money, s2.debt], ['done', 10, null], 'долг закрыт сам');
  // перед банком - клетки ничьи, последний - победитель
  const s3 = game(2);
  give(s3, [6], 'p0', { mort: true }); P(s3, 0).money = 0; P(s3, 0).pos = 0;
  G.roll(s3, 0, [1, 3]);
  ok(G.bankrupt(s3, 0), 'банкрот перед банком');
  eq([s3.own[6], s3.phase, s3.winner], [undefined, 'end', 'p1'], 'клетки ничьи, победа последнего');
}

// ---- viewFor ----
{
  const st = game();
  const v = G.viewFor(st, 't0', new Set(['t0']));
  eq([v.players.length, v.players[0].money, v.meId, typeof v.board], [3, 1500, 'p0', 'undefined'], 'вид');
}

console.log(fails ? `ОШИБОК: ${fails}` : 'всё ок');
process.exit(fails ? 1 : 0);
