// «Лживые кости»: правила. node tests/kosti_rules.mjs
import { newGame, bid, call, validBid, countFace, timeout, viewFor, removePlayer, defaultSettings } from '../src/kosti/game.js';
let bad = 0; const ok = (c, t) => { if (!c) { bad++; console.log('FAIL', t); } };
const mk = (n = 3, set = {}) => { const st = { code: 'T', players: [], settings: { ...defaultSettings(), ...set }, chat: [] }; for (let i = 0; i < n; i++) st.players.push({ id: 'p' + i, token: 't' + i, name: 'P' + i }); newGame(st); st.order = st.players.map((p) => p.id); st.cur = 'p0'; return st; };
const P = (st, i) => st.players[i];
const setDice = (st, d) => { st.dice = d; };

// повышение ставок
let st = mk();
ok(validBid(st, { n: 3, f: 4 }, { n: 3, f: 5 }), 'тот же N, больше X');
ok(validBid(st, { n: 3, f: 4 }, { n: 4, f: 2 }), 'больше N, любой X');
ok(!validBid(st, { n: 3, f: 4 }, { n: 3, f: 3 }), 'тот же N, меньше X нельзя');
ok(validBid(st, { n: 5, f: 4 }, { n: 3, f: 1 }), 'на единицы: половина вверх');
ok(!validBid(st, { n: 5, f: 4 }, { n: 2, f: 1 }), 'на единицы меньше половины нельзя');
ok(validBid(st, { n: 3, f: 1 }, { n: 7, f: 4 }), 'с единиц: 2N+1');
ok(!validBid(st, { n: 3, f: 1 }, { n: 6, f: 4 }), 'с единиц: 2N мало');
ok(!validBid(st, null, { n: 16, f: 3 }), 'больше кубиков на столе нельзя');
ok(bid(st, P(st, 1), { n: 2, f: 3 }) === 'Сейчас не твой ход', 'не в свой ход');
ok(bid(st, P(st, 0), { n: 2, f: 3 }) === null && st.cur === 'p1', 'ставка и ход дальше');
ok(bid(st, P(st, 1), { n: 2, f: 2 }) !== null, 'ставка ниже отклонена');

// подсчёт с джокерами и «не верю»
st = mk(); setDice(st, { p0: [1, 1, 3, 4, 6], p1: [4, 4, 2, 2, 5], p2: [6, 6, 6, 3, 3] });
ok(countFace(st, 4) === 5, 'четвёрки с единицами = 5');
ok(countFace(st, 1) === 2, 'единицы без джокеров');
bid(st, P(st, 0), { n: 6, f: 4 }); call(st, P(st, 1), 'doubt');
ok(st.reveal.total === 5 && st.reveal.loser === 'p0' && st.count.p0 === 4, 'не верю: ставка не выполнилась, теряет ставивший');
timeout(st); ok(st.phase === 'bid' && st.cur === 'p0' && st.dice.p0.length === 4, 'проигравший начинает новый раунд');
setDice(st, { p0: [1, 1, 3, 4], p1: [4, 4, 2, 2, 5], p2: [6, 6, 6, 3, 3] });
bid(st, P(st, 0), { n: 4, f: 4 }); call(st, P(st, 1), 'doubt');
ok(st.reveal.loser === 'p1' && st.count.p1 === 4, 'не верю: выполнилась, теряет сказавший');

// ровно
st = mk(); setDice(st, { p0: [1, 2, 3, 4, 6], p1: [4, 4, 2, 2, 5], p2: [6, 6, 6, 3, 3] }); st.count.p1 = 4; st.dice.p1 = [4, 4, 2, 2];
bid(st, P(st, 0), { n: 4, f: 4 }); call(st, P(st, 1), 'exact');
ok(st.reveal.gainer === 'p1' && st.count.p1 === 5, 'ровно угадал: кубик обратно');
timeout(st); ok(st.cur === 'p1', 'угадавший начинает');
st = mk(); setDice(st, { p0: [1, 2, 3, 4, 6], p1: [4, 4, 2, 2, 5], p2: [6, 6, 6, 3, 3] });
bid(st, P(st, 0), { n: 5, f: 4 }); call(st, P(st, 1), 'exact');
ok(st.reveal.loser === 'p1' && st.count.p1 === 4, 'ровно мимо: теряет кубик');
st = mk(2, { exact: false }); bid(st, P(st, 0), { n: 1, f: 4 }); ok(call(st, P(st, 1), 'exact') !== null, 'ровно выключено');

// последний кубик
st = mk(); st.count.p0 = 2; setDice(st, { p0: [2, 3], p1: [4, 4, 2, 2, 5], p2: [6, 6, 6, 3, 3] });
bid(st, P(st, 0), { n: 9, f: 6 }); call(st, P(st, 1), 'doubt');
ok(st.count.p0 === 1 && st.nextPal, 'остался один - следующий раунд особый');
timeout(st); ok(st.pal, 'особый раунд');
setDice(st, { p0: [1], p1: [4, 4, 2, 2, 5], p2: [6, 6, 6, 1, 3] });
ok(countFace(st, 6) === 3, 'в особом раунде единицы не джокеры');
bid(st, P(st, 0), { n: 2, f: 6 });
ok(bid(st, P(st, 1), { n: 3, f: 5 }) !== null, 'число менять нельзя');
ok(bid(st, P(st, 1), { n: 3, f: 6 }) === null, 'только количество');
st.count.p0 = 2; st.out = {}; // второй раз не срабатывает
st.phase = 'bid'; st.pal = false; st.cur = 'p0'; st.bid = null; setDice(st, { p0: [2, 3], p1: [4, 4, 2, 2, 5], p2: [6, 6, 6, 3, 3] });
bid(st, P(st, 0), { n: 9, f: 6 }); call(st, P(st, 1), 'doubt'); ok(!st.nextPal, 'особый раунд только впервые');
st = mk(3, { last: false }); st.count.p0 = 2; setDice(st, { p0: [2, 3], p1: [4, 4, 2, 2, 5], p2: [6, 6, 6, 3, 3] });
bid(st, P(st, 0), { n: 9, f: 6 }); call(st, P(st, 1), 'doubt'); ok(!st.nextPal, 'правило выключено');

// выбывание и победа
st = mk(2); st.count.p0 = 1; setDice(st, { p0: [2], p1: [4, 4, 2, 2, 5] });
bid(st, P(st, 0), { n: 5, f: 6 }); call(st, P(st, 1), 'doubt');
ok(st.phase === 'end' && st.result.win === 'p1' && st.out.p0, 'последний с кубиками победил');

// видимость
st = mk(); const v = viewFor(st, 't1', new Set());
ok(v.myDice && v.myDice.length === 5 && !v.dice && !JSON.stringify(v).includes('"dice"'), 'чужие кубики скрыты');
bid(st, P(st, 0), { n: 1, f: 2 }); call(st, P(st, 1), 'doubt');
ok(viewFor(st, 't2', new Set()).reveal.dice.p0, 'на вскрытии все видны');

// уход игрока
st = mk(); bid(st, P(st, 0), { n: 2, f: 3 }); removePlayer(st, 1);
ok(st.out.p1 && st.phase === 'bid' && !st.dice.p1 && st.cur !== 'p1', 'ушёл - раунд заново без него');

console.log(bad ? `ошибок: ${bad}` : 'все ok');
process.exit(bad ? 1 : 0);
