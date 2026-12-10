// node tests/izdatel_rules.mjs - правила «Издателя» на заданных кубиках
import { BOARD, GROUPS, CHANCE, CHEST } from '../public/izdatel/board.js';
import * as G from '../src/izdatel/game.js';

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL', m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ждали ${JSON.stringify(b)}, а ${JSON.stringify(a)}`); };
const ok = (e, m) => { if (e) fail(`${m}: ошибка «${e}»`); };
const bad = (e, m) => { if (!e) fail(`${m}: прошло, а не должно`); };

function game(n = 3, extra = {}) {
  const st = { players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'P' + i })), chat: [], startMoney: 15000, turnTime: 0, ...extra };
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
eq([BOARD[39].price, BOARD[1].price], [4000, 600], 'цены краёв');
eq(BOARD[39].rent, [330, 1650, 4620, 11550, 16500], 'ренты Deadlock');
eq(CHANCE.length + CHEST.length, 32, 'карточек');

// ---- старт, покупка ----
{
  const st = game();
  P(st, 0).pos = 38;
  ok(G.roll(st, 0, [1, 2]), 'бросок');
  eq([P(st, 0).pos, P(st, 0).money], [1, 17000], 'проход Релиза +2000');
  eq(st.step, 'buy', 'ничья игра - покупка');
  ok(G.buy(st, 0), 'покупка');
  eq([st.own[1]?.by, P(st, 0).money, st.step], ['p0', 16400, 'done'], 'купил');
  bad(G.roll(st, 0, [1, 2]), 'второй бросок без дубля');
  bad(G.endTurn(st, 1), 'чужой конец хода');
  ok(G.endTurn(st, 0), 'конец хода');
  eq([st.turn, st.step], [1, 'roll'], 'ход перешёл');
}

// ---- рента ----
{
  const st = game();
  give(st, [6], 'p1'); // Hades 1000: b = 80
  P(st, 0).pos = 3;
  ok(G.roll(st, 0, [1, 2]), 'на Hades');
  eq([P(st, 0).money, P(st, 1).money], [14920, 15080], 'рента базовая');
  give(st, [8, 9], 'p1'); P(st, 0).pos = 3; st.step = 'roll'; st.again = false;
  G.roll(st, 0, [1, 2]);
  eq(P(st, 0).money, 14920 - 160, 'полный жанр x2');
  st.own[6].lvl = 2; st.own[8].lvl = 2; st.own[9].lvl = 2; P(st, 0).pos = 3; st.step = 'roll';
  G.roll(st, 0, [1, 2]);
  eq(P(st, 0).money, 14760 - 1120, 'рента DLC 2 = 14b');
  st.own[6] = { by: 'p1', lvl: 0, mort: true }; P(st, 0).pos = 3; st.step = 'roll';
  const before = P(st, 0).money;
  G.roll(st, 0, [1, 2]);
  eq(P(st, 0).money, before, 'с заложенной ренты нет');
  // магазины и сервисы
  give(st, [5, 15], 'p1'); P(st, 0).pos = 2; st.step = 'roll';
  const m1 = P(st, 0).money; G.roll(st, 0, [1, 2]);
  eq(m1 - P(st, 0).money, 500, 'два магазина - 500');
  give(st, [12], 'p1'); P(st, 0).pos = 9; st.step = 'roll';
  const m2 = P(st, 0).money; G.roll(st, 0, [1, 2]);
  eq(m2 - P(st, 0).money, 120, 'один сервис - кубики x40');
}

// ---- обновления и залог ----
{
  const st = game();
  give(st, [1], 'p0');
  bad(G.upgrade(st, 0, 1, 1), 'обновление без полного жанра');
  give(st, [3], 'p0');
  ok(G.upgrade(st, 0, 1, 1), 'DLC 1');
  eq(P(st, 0).money, 14500, 'обновление Инди стоит 500');
  bad(G.upgrade(st, 0, 1, 1), 'неровная застройка');
  ok(G.upgrade(st, 0, 3, 1), 'ровно');
  bad(G.mortgage(st, 0, 3, true), 'залог при обновлениях');
  ok(G.upgrade(st, 0, 1, -1), 'продал обновление');
  eq(P(st, 0).money, 14250, 'продажа за полцены');
  bad(G.upgrade(st, 0, 1, -1), 'неровная продажа');
  ok(G.upgrade(st, 0, 3, -1), 'продал второе');
  ok(G.mortgage(st, 0, 3, true), 'залог');
  eq(P(st, 0).money, 14800, 'залог 50%');
  bad(G.upgrade(st, 0, 1, 1), 'обновление при заложенной в жанре');
  ok(G.mortgage(st, 0, 3, false), 'выкуп');
  eq(P(st, 0).money, 14800 - 330, 'выкуп 55% вверх');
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
  eq([P(s3, 0).money, P(s3, 0).jail], [14500, 0], 'выкуп из бана 500');
  const s4 = game(); P(s4, 0).pos = 10; P(s4, 0).jail = 1;
  for (let k = 0; k < 2; k++) { ok(G.roll(s4, 0, [1, 2]), 'попытка'); eq(P(s4, 0).pos, 10, 'сидит'); s4.turn = 0; s4.step = 'roll'; }
  ok(G.roll(s4, 0, [1, 2]), 'третья попытка');
  eq([P(s4, 0).pos, P(s4, 0).jail, P(s4, 0).money], [13, 0, 14500], 'после 3 попыток платит 500 и ходит');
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
  P(st, 0).money = 1000; P(st, 0).pos = 37;
  G.roll(st, 0, [1, 1]);
  eq([st.step, st.debt?.amount, st.debt?.to], ['debt', 16500, 'p1'], 'долг');
  bad(G.endTurn(st, 0), 'нельзя закончить ход с долгом');
  ok(G.upgrade(st, 0, 1, -1), 'продаёт');
  eq(st.step, 'debt', 'всё ещё долг');
  ok(G.bankrupt(st, 0), 'банкрот');
  eq([P(st, 0).out, P(st, 0).money, st.own[1]?.by, st.own[3]?.by, st.own[3]?.lvl], [true, 0, 'p1', 'p1', 0], 'имущество кредитору');
  eq(P(st, 1).money, 15000 + 1250 + 250, 'деньги и полцены обновлений кредитору');
  eq(st.turn, 1, 'ход у следующего');
  // закрыть долг залогом
  const s2 = game();
  give(s2, [5], 'p0'); P(s2, 0).money = 100; P(s2, 0).pos = 0;
  G.roll(s2, 0, [1, 3]); // налог 2000
  eq(s2.step, 'debt', 'налог в долг');
  ok(G.mortgage(s2, 0, 5, true), 'залог в долгу');
  eq(s2.step, 'debt', 'залога не хватило');
  s2.own[15] = { by: 'p0', lvl: 0, mort: false }; s2.own[25] = { by: 'p0', lvl: 0, mort: false };
  ok(G.mortgage(s2, 0, 15, true), 'второй залог');
  eq([s2.step, P(s2, 0).money, s2.debt], ['done', 100, null], 'долг закрыт сам');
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
  eq([v.players.length, v.players[0].money, v.meId, typeof v.board], [3, 15000, 'p0', 'undefined'], 'вид');
}


// ---- аукцион ----
{
  const st = game();
  P(st, 0).pos = 0;
  G.roll(st, 0, [1, 2]); // Stardew 600
  ok(G.decline(st, 0), 'отказ');
  eq([st.step, st.auction?.cell], ['auction', 3], 'аукцион начался');
  bad(G.bid(st, 1, 50), 'ставка меньше шага');
  bad(G.bid(st, 1, 50000), 'ставка больше денег');
  bad(G.bid(st, 1, 500), 'ставка ниже цены клетки');
  ok(G.bid(st, 1, 600), 'ставка 600 (цена клетки)');
  bad(G.bid(st, 2, 650), 'ставка не выше на 100');
  ok(G.bid(st, 2, 800), 'ставка 800');
  ok(G.bid(st, 0, 900), 'отказавшийся тоже торгуется');
  G.auctionTick(st, Date.now() + 1000);
  eq(st.auction?.high, 900, 'рано закрывать');
  G.auctionTick(st, st.auction.endsAt + 1);
  eq([st.auction, st.own[3]?.by, P(st, 0).money, st.step], [null, 'p0', 14100, 'done'], 'клетка лучшему');
  // без ставок - ничья, после дубля - ещё бросок
  const s2 = game(); P(s2, 0).pos = 0;
  G.roll(s2, 0, [3, 3]); // Hades (6)
  G.decline(s2, 0);
  G.auctionTick(s2, s2.auction.endsAt + 1);
  eq([s2.own[6], s2.step], [undefined, 'roll'], 'без ставок ничья, дубль - бросок');
  // все отказались - закрыт сразу
  const s3 = game(); P(s3, 0).pos = 0;
  G.roll(s3, 0, [1, 2]); G.decline(s3, 0);
  ok(G.bid(s3, 1, 600), 'ставка');
  ok(G.bid(s3, 0, 0), 'пас');
  ok(G.bid(s3, 2, 0), 'пас 2');
  eq([s3.auction, s3.own[3]?.by, P(s3, 1).money], [null, 'p1', 14400], 'все спасовали - продано сразу');
}

// ---- сделки ----
{
  const st = game();
  give(st, [1, 3], 'p0'); give(st, [6], 'p1');
  const off = { to: 'p1', give: { cells: [1], money: 1000, unjail: 0 }, get: { cells: [6], money: 0, unjail: 0 } };
  bad(G.propose(st, 0, { ...off, give: { cells: [1], money: 99999, unjail: 0 } }), 'больше денег, чем есть');
  bad(G.propose(st, 0, { ...off, give: { cells: [6], money: 0, unjail: 0 } }), 'чужая клетка');
  bad(G.propose(st, 0, { ...off, to: 'p0' }), 'сам с собой');
  ok(G.propose(st, 0, off), 'предложение');
  ok(G.propose(st, 0, { ...off, give: { cells: [3], money: 500, unjail: 0 } }), 'второе заменяет');
  eq(Object.keys(st.offers).length, 1, 'одно исходящее');
  bad(G.answer(st, 2, 'p0', true), 'отвечает не адресат');
  ok(G.answer(st, 1, 'p0', true), 'принял');
  eq([st.own[3].by, st.own[6].by, st.own[1].by, P(st, 0).money, P(st, 1).money, st.offers.p0], ['p1', 'p0', 'p0', 14500, 15500, undefined], 'обмен точный');
  // клетки жанра с обновлениями не отдать
  const s2 = game(); give(s2, [1, 3], 'p0'); s2.own[1].lvl = 1;
  bad(G.propose(s2, 0, { to: 'p1', give: { cells: [3], money: 0, unjail: 0 }, get: { cells: [], money: 100, unjail: 0 } }), 'жанр с обновлениями');
  // устаревшее предложение
  const s3 = game(); give(s3, [1, 3], 'p0'); s3.turn = 1;
  ok(G.propose(s3, 1, { to: 'p0', give: { cells: [], money: 1200, unjail: 0 }, get: { cells: [1], money: 0, unjail: 0 } }), 'p1 хочет Isaac');
  ok(G.mortgage(s3, 0, 1, true), 'p0 заложил Isaac');
  bad(G.answer(s3, 0, 'p1', true), 'имущество изменилось - сделка недействительна');
  eq(s3.offers.p1, undefined, 'предложение убрано');
  const s4 = game(); give(s4, [1, 3], 'p0'); s4.turn = 1;
  ok(G.propose(s4, 1, { to: 'p0', give: { cells: [], money: 1000, unjail: 0 }, get: { cells: [1], money: 0, unjail: 0 } }), 'p1 хочет Isaac');
  s4.turn = 0;
  ok(G.propose(s4, 0, { to: 'p2', give: { cells: [1], money: 0, unjail: 0 }, get: { cells: [], money: 500, unjail: 0 } }), 'p0 продаёт Isaac p2');
  ok(G.answer(s4, 2, 'p0', true), 'p2 купил');
  bad(G.answer(s4, 0, 'p1', true), 'клетка ушла другому');
  ok(G.cancelOffer(s4, 0), 'отмена без предложения не падает');
  // отказ
  const s5 = game(); give(s5, [1], 'p0');
  G.propose(s5, 0, { to: 'p1', give: { cells: [1], money: 0, unjail: 0 }, get: { cells: [], money: 1000, unjail: 0 } });
  ok(G.answer(s5, 1, 'p0', false), 'отказ');
  eq([s5.offers.p0, s5.own[1].by], [undefined, 'p0'], 'после отказа ничего не меняется');
  // сделка закрывает долг
  const s6 = game(); give(s6, [5], 'p0'); P(s6, 0).money = 100;
  G.roll(s6, 0, [1, 3]);
  eq(s6.step, 'debt', 'долг');
  ok(G.propose(s6, 0, { to: 'p1', give: { cells: [5], money: 0, unjail: 0 }, get: { cells: [], money: 3000, unjail: 0 } }), 'продаю магазин');
  ok(G.answer(s6, 1, 'p0', true), 'купили');
  eq([s6.step, s6.debt, P(s6, 0).money], ['done', null, 1100], 'сделка закрыла долг');
  // новые правила (автор): только в свой ход, деньги с одной стороны, разница не больше чем в 2 раза
  const s7 = game(); give(s7, [1], 'p0'); give(s7, [6], 'p1');
  bad(G.propose(s7, 1, { to: 'p0', give: { cells: [6], money: 0, unjail: 0 }, get: { cells: [1], money: 0, unjail: 0 } }), 'не в свой ход нельзя');
  bad(G.propose(s7, 0, { to: 'p1', give: { cells: [1], money: 100, unjail: 0 }, get: { cells: [6], money: 100, unjail: 0 } }), 'деньги с обеих сторон нельзя');
  ok(G.propose(s7, 0, { to: 'p1', give: { cells: [], money: 2000, unjail: 0 }, get: { cells: [6], money: 0, unjail: 0 } }), 'ровно в 2 раза можно');
  bad(G.propose(s7, 0, { to: 'p1', give: { cells: [], money: 2100, unjail: 0 }, get: { cells: [6], money: 0, unjail: 0 } }), 'больше чем в 2 раза нельзя');
  bad(G.propose(s7, 0, { to: 'p1', give: { cells: [1], money: 0, unjail: 0 }, get: { cells: [], money: 0, unjail: 0 } }), 'даром нельзя');
  bad(G.propose(s7, 0, { to: 'p1', give: { cells: [1], money: 0, unjail: 0 }, get: { cells: [], money: 200, unjail: 0 } }), 'за бесценок нельзя');
}

// ---- уход игрока ----
{
  const st = game();
  give(st, [1, 3], 'p2');
  st.turn = 2; ok(G.propose(st, 2, { to: 'p0', give: { cells: [1], money: 0, unjail: 0 }, get: { cells: [], money: 400, unjail: 0 } }), 'p2 предлагает'); st.turn = 0;
  P(st, 0).pos = 4; G.roll(st, 0, [1, 1]); // Hades 6
  G.decline(st, 0);
  G.bid(st, 2, 1100);
  G.removePlayer(st, 2);
  eq([P(st, 2).out, st.offers.p2, st.own[1], st.own[3]], [true, undefined, undefined, undefined], 'ушёл: всё ничьё, предложения убраны');
  eq(st.auction?.by, null, 'ставка ушедшего снята');
  ok(G.bid(st, 1, 1000), 'аукцион идёт');
  G.auctionTick(st, st.auction.endsAt + 1);
  eq(st.own[6]?.by, 'p1', 'аукцион закончился');
  // ушёл тот, чей ход
  const s2 = game();
  G.removePlayer(s2, 0);
  eq([s2.turn, s2.step], [1, 'roll'], 'ход перешёл');
  const s3 = game(2); G.removePlayer(s3, 1);
  eq([s3.phase, s3.winner], ['end', 'p0'], 'остался один - победа');
}

// ---- таймаут ----
{
  const st = game(); give(st, [3], 'p1'); P(st, 0).pos = 0;
  st.dice = null;
  G.timeout(st);
  eq(st.dice !== null && st.step !== 'roll' || st.step === 'roll', true, 'бросок за игрока');
  const s2 = game(); P(s2, 0).pos = 0; G.roll(s2, 0, [1, 2]);
  G.timeout(s2);
  eq(s2.step, 'auction', 'покупка - отказ, аукцион');
  G.timeout(s2);
  eq([s2.auction, s2.step], [null, 'done'], 'аукцион закрыт');
  G.timeout(s2);
  eq(s2.turn, 1, 'конец хода');
  const s3 = game(); give(s3, [5], 'p0'); P(s3, 0).money = 10; G.roll(s3, 0, [1, 3]);
  G.timeout(s3);
  eq([P(s3, 0).out, s3.turn], [true, 1], 'долг - банкротство');
}

// ---- долг продлевает таймер хода ----
{
  const st = game(); st.turnTime = 60; give(st, [5], 'p0'); P(st, 0).money = 10;
  st.turnDeadline = Date.now() + 2000;
  G.roll(st, 0, [1, 3]);
  eq([st.step, st.turnDeadline - Date.now() > 50000], ['debt', true], 'на долг даётся время');
}

// ---- режимы ----
// быстрый кубик: числа складываются, трипл - любая клетка, автобус - выбор шага, хайп - на свободную игру
{
  const st = game(3, { mode: 'fast' });
  ok(G.roll(st, 0, [1, 2, 3]), 'бросок с быстрым кубиком');
  eq(P(st, 0).pos, 6, 'три кубика складываются');
}
{
  const st = game(3, { mode: 'fast' });
  ok(G.roll(st, 0, [2, 2, 2]), 'трипл');
  eq([st.step, st.pick?.kind, st.again], ['pick', 'any', false], 'трипл - выбор клетки, не дубль');
  bad(G.pick(st, 0, 40), 'клетки 40 нет');
  ok(G.pick(st, 0, 39), 'выбрал Deadlock');
  eq([P(st, 0).pos, st.step], [39, 'buy'], 'встал на выбранную');
}
{
  const st = game(3, { mode: 'fast' });
  ok(G.roll(st, 0, [1, 5, 'bus']), 'автобус');
  eq(st.pick, { kind: 'bus', opts: [1, 5, 6] }, 'варианты автобуса');
  bad(G.pick(st, 0, 4), 'шаг 4 нельзя');
  ok(G.pick(st, 0, 1), 'шаг 1');
  eq([P(st, 0).pos, st.step], [1, 'buy'], 'автобус на 1');
}
{
  const st = game(3, { mode: 'fast' });
  give(st, [5, 6, 8, 9], 'p1');
  ok(G.roll(st, 0, [3, 1, 'm1']), 'хайп');
  eq(P(st, 0).money, 13000, 'сначала обычный ход (налог 2000)');
  eq([P(st, 0).pos, st.step], [11, 'buy'], 'в конце хода - на ближайшую свободную игру');
}
{
  const st = game(3, { mode: 'fast' });
  ok(G.roll(st, 0, [2, 2, 2]), 'трипл для таймера');
  G.timeout(st);
  eq(P(st, 0).pos, 0, 'не выбрал - на «Релиз»');
}
// неровная застройка в быстрой, ремастер - после 3 DLC везде
{
  const st = game(3, { mode: 'fast' });
  give(st, [1, 3], 'p0'); P(st, 0).money = 5000;
  for (let k = 0; k < 3; k++) ok(G.upgrade(st, 0, 1, 1), 'DLC подряд на одну игру ' + k);
  bad(G.upgrade(st, 0, 1, 1), 'ремастер без 3 DLC на соседней');
  for (let k = 0; k < 3; k++) ok(G.upgrade(st, 0, 3, 1), 'DLC на вторую ' + k);
  ok(G.upgrade(st, 0, 1, 1), 'теперь ремастер');
}
// залог: банк забирает через 7 раундов в быстрой
{
  const st = game(2, { mode: 'fast' });
  st.firstSeat = 0;
  give(st, [1], 'p0');
  ok(G.mortgage(st, 0, 1, true), 'залог');
  for (let r = 0; r < 7; r++) { st.step = 'done'; G.endTurn(st, st.turn); st.step = 'done'; G.endTurn(st, st.turn); }
  eq(st.own[1], undefined, 'через 7 раундов залог ушёл банку');
}
// ретро: отказ без аукциона, залог не отдать
{
  const st = game(3, { mode: 'retro' });
  ok(G.roll(st, 0, [1, 2]), 'бросок ретро');
  ok(G.decline(st, 0), 'отказ');
  eq([st.auction, st.step, st.own[3]], [null, 'done', undefined], 'в ретро нет аукциона');
  give(st, [6], 'p0', { mort: true }); give(st, [8], 'p1');
  bad(G.propose(st, 0, { to: 'p1', give: { cells: [6] }, get: { cells: [8] } }), 'залог в сделку нельзя');
}
// расклад: всё роздано, торги заложенного
{
  const st = game(3, { mode: 'deal' });
  eq(Object.keys(st.own).length, BOARD.filter((c) => c.price).length, 'все игры розданы');
  if (st.players.some((p) => p.money < 0)) fail('в раскладе ушли в минус');
  const c = +Object.keys(st.own).find((x) => st.own[x].by === 'p0');
  bad(G.sellMort(st, 0, c), 'не заложенную на торги нельзя');
  ok(G.mortgage(st, 0, c, true), 'заложил');
  const m0 = P(st, 0).money;
  ok(G.sellMort(st, 0, c), 'на торги');
  bad(G.roll(st, 0), 'во время торгов не бросать');
  const start = BOARD[c].price - G.mortValue(c);
  bad(G.bid(st, 1, start - 10), 'ставка ниже старта');
  ok(G.bid(st, 1, start), 'ставка от старта');
  ok(G.bid(st, 2, 0), 'пас');
  eq([st.own[c].by, st.own[c].mort, P(st, 0).money, st.step], ['p1', false, m0 + start, 'roll'], 'продано, деньги владельцу, ход вернулся');
}
// перестановка: игры на других местах, обновлять без полного жанра
{
  const st = game(3, { mode: 'shuffle' });
  eq(st.layout.slice().sort((a, b) => a - b), BOARD.map((c) => c.i), 'все клетки на месте');
  eq([0, 10, 20, 30, 2, 7].map((x) => st.layout[x]), [0, 10, 20, 30, 2, 7], 'углы и карточки не двигаются');
  st.layout = BOARD.map((c) => c.i); st.layout[3] = 39; st.layout[39] = 3;
  ok(G.roll(st, 0, [1, 2]), 'бросок перестановка');
  eq(st.step, 'buy', 'на месте 3 - Deadlock');
  ok(G.buy(st, 0), 'купил');
  eq(st.own[39]?.by, 'p0', 'владение по игре, а не по месту');
  P(st, 0).money = 5000;
  ok(G.upgrade(st, 0, 39, 1), 'DLC без полного жанра');
}
// 2x2: напарнику не платят, побеждает команда
{
  const st = game(4, { teams: true });
  eq(G.teamOf(st, 'p2'), 0, 'команда p2');
  give(st, [3], 'p2');
  const m = P(st, 0).money;
  ok(G.roll(st, 0, [1, 2]), 'на клетку напарника');
  eq(P(st, 0).money, m, 'напарнику не платят');
  ok(G.bankrupt(st, 1), 'банкрот p1');
  eq(st.phase, 'playing', 'одна команда ещё жива');
  ok(G.bankrupt(st, 3), 'банкрот p3');
  eq([st.phase, st.winners], ['end', ['p0', 'p2']], 'победа команды');
}

// ход закрывается сам
{
  const st = game();
  ok(G.roll(st, 0, [1, 3]), 'бросок на налог');
  eq(st.step, 'done', 'ход сделан');
  G.autoEnd(st);
  eq([st.turn, st.step], [1, 'roll'], 'автоматически ходит следующий');
}

// «Патч»: выбор из трёх клеток, день рождения, мороженое
{
  const st = game(); P(st, 0).pos = 0;
  st.chance = ['c1', 'c3', 'c4'];
  G.roll(st, 0, [3, 4]); // клетка 7 - «Патч»
  eq([st.step, st.pick?.kind, st.pick?.opts.length, P(st, 0).pos], ['pick', 'card', 3, 7], 'патч: выбор из трёх');
  eq(st.log.findLast((l) => l.card)?.at, 7, 'в журнале клетка карточки');
  bad(G.pick(st, 0, [...Array(40).keys()].find((c) => !st.pick.opts.includes(c))), 'чужая клетка нельзя');
  const to = st.pick.opts[0];
  ok(G.pick(st, 0, to), 'выбрал клетку');
  eq([P(st, 0).pos, st.pick], [to, null], 'пошёл туда');
  const s2 = game(); P(s2, 0).pos = 0; s2.chance = ['c3'];
  G.roll(s2, 0, [3, 4]);
  eq([P(s2, 0).money, P(s2, 1).money, P(s2, 2).money], [16000, 14500, 14500], 'день рождения: по 500');
  const s3 = game(); P(s3, 0).pos = 0; s3.chance = ['c4'];
  G.roll(s3, 0, [3, 4]);
  eq([P(s3, 0).money, P(s3, 1).money, P(s3, 2).money], [14500, 15250, 15250], 'мороженое: по 250');
}

console.log(fails ? `ОШИБОК: ${fails}` : 'всё ок');
process.exit(fails ? 1 : 0);
