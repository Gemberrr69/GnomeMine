// Правила «Подземелий»: node tests/delve_rules.mjs
import { newGame, choose, timeout, viewFor, removePlayer } from '../src/delve/game.js';

let n = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, '\n  got', JSON.stringify(a), '\n  want', JSON.stringify(b)); process.exit(1); } n++; };
const gem = (v) => ({ k: 'gem', v }), haz = (t) => ({ k: 'haz', t }), art = (a) => ({ k: 'art', a });
// колода тянется с конца: передаём в порядке открытия
function game(k, cards) {
  const st = { code: 'T', players: Array.from({ length: k }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'P' + i })), settings: { timer: 20, chat: true }, chat: [] };
  newGame(st);
  // переиграть первый спуск с нужной колодой
  st.path = []; st.deck = [...cards].reverse(); st.dive = 0; st.artDeck = [];
  for (const p of st.players) { st.inside[p.id] = true; st.loot[p.id] = 0; }
  st.phase = 'show'; st.last = null; timeout(st); // откроет первую карту
  return st;
}
const P = (st, i) => st.players[i];
const all = (st, gos) => gos.forEach((g, i) => g != null && choose(st, P(st, i), { go: g }));

// 1. деление сокровища и остаток на карте
{
  const st = game(3, [gem(11), gem(7), gem(5)]);
  eq(st.path[0].left, 2, 'остаток 11/3');
  eq([st.loot.p0, st.loot.p1, st.loot.p2], [3, 3, 3], 'доля 11/3');
  // p0 уходит один: забирает остаток 2
  all(st, [false, true, true]);
  eq(st.chest.p0, 5, 'ушёл: 3 + остаток 2');
  eq(st.path[0].left, 0, 'остаток забран');
  timeout(st); // следующая карта 7 на двоих
  eq(st.path[1].left, 1, 'остаток 7/2');
  eq(st.loot.p1, 6, 'доля p1');
  // уходят двое: остаток 1 на двоих не делится
  all(st, [null, false, false]);
  eq([st.chest.p1, st.chest.p2], [6, 6], 'двое ушли');
  eq(st.path[1].left, 1, 'остаток 1 остался');
  timeout(st); eq(st.phase, 'dive', 'все вышли - спуск кончился');
}
// 2. вторая одинаковая опасность: внутри теряют добычу, карта уходит насовсем
{
  const st = game(3, [gem(9), haz('fire'), haz('snakes'), gem(4), haz('fire')]);
  all(st, [false, true, true]); timeout(st); // p0 уходит с 3
  eq(st.phase, 'decide', 'первый огонь - ничего');
  all(st, [null, true, true]); timeout(st); // змеи
  all(st, [null, true, true]); timeout(st); // 4 на двоих
  eq(st.loot.p1, 3 + 2, 'p1 добыча');
  all(st, [null, true, true]); timeout(st); // второй огонь
  eq(st.phase, 'dive', 'провал');
  eq(st.bust.t, 'fire', 'вид провала');
  eq([st.chest.p0, st.chest.p1, st.chest.p2], [3, 0, 0], 'добыча потеряна');
  eq(st.removed.fire, 1, 'огонь убран');
}
// 3. артефакт только тому, кто ушёл один; первые 3 по 5, дальше 10
{
  const st = game(3, [art(0), gem(1), art(1), gem(2)]);
  all(st, [false, false, true]); timeout(st); // двое ушли - артефакт лежит
  eq(st.path[0].taken, null, 'двоим артефакт не достаётся');
  all(st, [null, null, true]); timeout(st); // 1 монета одному
  all(st, [null, null, true]); timeout(st); // второй артефакт
  st.artsClaimed = 3; // уже унесли три - следующие по 10
  all(st, [null, null, false]);
  eq(st.arts.p2, [0, 1], 'забрал оба артефакта');
  eq(st.chest.p2, 1 + 2 + 10 + 10, 'артефакты по 10');
}
// 4. не успел - идёт дальше; viewFor не выдаёт чужой выбор и сундук
{
  const st = game(3, [gem(3), gem(3)]);
  choose(st, P(st, 0), { go: false });
  const v1 = viewFor(st, 't1', new Set());
  eq(v1.myChoice, null, 'свой выбор пуст'); eq(v1.last, null, 'выборы скрыты');
  eq(v1.players[0].done, true, 'видно, что p0 решил');
  timeout(st); // время вышло
  eq(st.last.choice, { p0: 'back', p1: 'go', p2: 'go' }, 'не успевшие идут дальше');
  const v2 = viewFor(st, 't1', new Set());
  eq(v2.myChest, 0, 'свой сундук'); eq('chest' in v2, false, 'чужих сундуков нет');
}
// 5. ушёл игрок: остальные доигрывают; 5 спусков и итог
{
  const st = game(3, [gem(5), gem(5), gem(5)]);
  removePlayer(st, 2);
  all(st, [false, false]); timeout(st); eq(st.phase, 'dive', 'все вышли');
  for (let d = 0; d < 6 && st.phase !== 'end'; d++) { timeout(st); while (st.phase === 'decide' || st.phase === 'show') { if (st.phase === 'decide') all(st, [false, false]); timeout(st); } }
  eq(st.phase, 'end', 'конец партии');
  eq(st.result.win.includes('p2'), false, 'ушедший не побеждает');
}
console.log(`ok: ${n} проверок`);
