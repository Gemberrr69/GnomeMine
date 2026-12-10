// Правила «Шкалы» без сервера: node tests/wave_game.mjs
import assert from 'node:assert/strict';
import { newGame, pick, clue, move, ready, next, timeout, pending, autoAct, removePlayer, viewFor, defaultSettings, pointsFor, rankFor, ZONES } from '../src/wave/game.js';
import { SCALES } from '../public/wave/scales.js';

let ok = 0;
const t = (name, fn) => { try { fn(); ok++; } catch (e) { console.error('FAIL', name); throw e; } };
const mk = (n, set = {}) => {
  const st = { code: 'T0001', settings: { ...defaultSettings(), ...set }, players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'И' + i })), chat: [] };
  newGame(st);
  return st;
};
const P = (st, id) => st.players.find((p) => p.id === id);
const L = (st) => P(st, st.leader);
const G = (st) => st.players.filter((p) => p.id !== st.leader && !st.out[p.id]);
const v = (st, p) => viewFor(st, p.token, new Set());
// раунд до вскрытия: ведущий берёт первую шкалу, все ставят стрелки vals[i] и жмут готово
function play(st, vals) {
  if (st.phase === 'pick') assert.equal(pick(st, L(st), { idx: st.offers[0] }), null);
  assert.equal(clue(st, L(st), { text: 'чай' }), null);
  G(st).forEach((q, i) => { assert.equal(move(st, q, { v: vals[i] ?? 50 }), null); assert.equal(ready(st, q), null); });
}

t('старт: очередь ведущих по кругу, каждый N раз', () => {
  const st = mk(4);
  assert.equal(st.queue.length, 8); assert.equal(st.phase, 'pick');
  for (const p of st.players) assert.equal(st.queue.filter((x) => x === p.id).length, 2);
  assert.deepEqual(st.queue.slice(0, 4), st.queue.slice(4));
  assert.equal(mk(3, { turns: 3 }).queue.length, 9);
});
t('выбор: 2 на выбор, случайная сразу к подсказке', () => {
  const st = mk(3);
  assert.equal(st.offers.length, 2);
  assert.ok(pick(st, G(st)[0], { idx: st.offers[0] }));
  assert.ok(pick(st, L(st), { idx: 9999 }));
  assert.ok(pick(st, L(st), { left: 'а', right: 'б' }), 'свои выключены');
  const r = mk(3, { pick: 'random' });
  assert.equal(r.phase, 'clue'); assert.ok(r.scale); assert.ok(r.target >= 2 && r.target <= 98);
});
t('свои шкалы', () => {
  const st = mk(3, { pick: 'custom' });
  assert.ok(pick(st, L(st), { left: 'Кот', right: '' }));
  assert.ok(pick(st, L(st), { left: 'Кот', right: 'кот' }));
  assert.equal(pick(st, L(st), { left: 'Кот', right: 'Пёс' }), null);
  assert.deepEqual(st.scale, ['Кот', 'Пёс']);
});
t('точку видит только ведущий, чужие стрелки скрыты', () => {
  const st = mk(4);
  pick(st, L(st), { idx: st.offers[0] });
  assert.equal(v(st, L(st)).target, st.target);
  for (const q of G(st)) assert.equal(v(st, q).target, null);
  assert.equal(v(st, G(st)[0]).offers, null);
  clue(st, L(st), { text: 'чай' });
  const [a, b] = G(st);
  move(st, a, { v: 10 }); move(st, b, { v: 90 });
  const va = v(st, a), s = JSON.stringify(va);
  assert.equal(va.myGuess, 10); assert.equal(va.target, null); assert.ok(!s.includes('"guesses"') || va.last === null);
  assert.equal(va.last, null); assert.equal(va.clue, 'чай');
  assert.equal(v(st, b).myGuess, 90);
});
t('зоны очков', () => {
  assert.equal(pointsFor(0), 4); assert.equal(pointsFor(ZONES[0]), 4); assert.equal(pointsFor(ZONES[0] + 0.1), 3);
  assert.equal(pointsFor(ZONES[1]), 3); assert.equal(pointsFor(ZONES[2]), 2); assert.equal(pointsFor(ZONES[2] + 1), 0);
});
t('solo: очки, ведущий как лучший, вскрытие', () => {
  const st = mk(4); pick(st, L(st), { idx: st.offers[0] });
  const T = st.target, lead = st.leader;
  clue(st, L(st), {});
  const [a, b, c] = G(st);
  move(st, a, { v: T }); move(st, b, { v: T > 50 ? T - 6 : T + 6 }); move(st, c, { v: T > 50 ? 0 : 100 });
  ready(st, a); ready(st, b);
  assert.equal(st.phase, 'guess'); assert.deepEqual(pending(st), [c.id]);
  ready(st, c);
  assert.equal(st.phase, 'reveal');
  assert.equal(st.scores[a.id], 4); assert.equal(st.scores[b.id], 3); assert.equal(st.scores[c.id], 0); assert.equal(st.scores[lead], 4);
  const vv = v(st, a); assert.equal(vv.last.target, T); assert.equal(vv.last.guesses[c.id], T > 50 ? 0 : 100);
});
t('сдвиг снимает готово', () => {
  const st = mk(3); play(st, []);
  // play дошёл до вскрытия; новый раунд
  next(st, L(st), false); pick(st, L(st), { idx: st.offers[0] }); clue(st, L(st), {});
  const [a] = G(st); ready(st, a); assert.ok(st.ready[a.id]); move(st, a, { v: 3 }); assert.ok(!st.ready[a.id]);
});
t('ведущий не угадывает, вне фазы нельзя', () => {
  const st = mk(3); pick(st, L(st), { idx: st.offers[0] });
  assert.ok(move(st, G(st)[0], { v: 5 }));
  clue(st, L(st), {});
  assert.ok(move(st, L(st), { v: 5 })); assert.ok(ready(st, L(st)));
  assert.ok(move(st, G(st)[0], { v: 'x' }));
});
t('таймер: вскрытие с текущими стрелками, потом следующий раунд', () => {
  const st = mk(3); pick(st, L(st), { idx: st.offers[0] }); clue(st, L(st), {});
  assert.ok(st.deadline);
  timeout(st); assert.equal(st.phase, 'reveal'); assert.equal(st.history.length, 1);
  const r = st.round; timeout(st); assert.equal(st.round, r + 1); assert.equal(st.phase, 'pick');
  assert.equal(mk(3, { timer: 0, pick: 'random' }).phase, 'clue');
});
t('дальше жмёт ведущий или создатель', () => {
  const st = mk(3); play(st, []);
  assert.ok(next(st, G(st)[0], false)); assert.equal(next(st, G(st)[0], true), null);
});
t('конец партии: все провели по 2 раза, победитель по очкам', () => {
  const st = mk(3, { pick: 'random' });
  let guard = 0;
  while (st.phase !== 'end' && guard++ < 50) { play(st, [st.target, 0]); if (st.phase === 'reveal') next(st, L(st), true); }
  assert.equal(st.phase, 'end'); assert.equal(st.history.length, 6);
  const best = Math.max(...Object.values(st.scores));
  assert.deepEqual(st.result.win, Object.keys(st.scores).filter((k) => st.scores[k] === best));
  assert.equal(v(st, st.players[0]).result.coop, false);
});
t('coop: общая стрелка видна всем, согласие, общий счёт и оценка', () => {
  const st = mk(4, { mode: 'coop' }); pick(st, L(st), { idx: st.offers[0] }); clue(st, L(st), {});
  const [a, b, c] = G(st);
  move(st, a, { v: st.target });
  assert.equal(v(st, b).shared.v, st.target); assert.equal(v(st, b).shared.by, a.id);
  ready(st, a); ready(st, b); move(st, c, { v: st.target }); assert.ok(!st.ready[a.id], 'сдвиг снимает согласия');
  ready(st, a); ready(st, b); ready(st, c);
  assert.equal(st.phase, 'reveal'); assert.equal(st.team, 4); assert.equal(st.last.teamPts, 4); assert.deepEqual(st.scores, Object.fromEntries(st.players.map((p) => [p.id, 0])));
  assert.equal(rankFor(32, 32), 'Телепаты'); assert.equal(rankFor(0, 32), 'Чужие люди'); assert.equal(rankFor(10, 32), 'Знакомые');
});
t('ушёл ведущий: раунд пропускается; ушёл угадывающий: не ждём', () => {
  const st = mk(4); pick(st, L(st), { idx: st.offers[0] });
  const r = st.round, lead = st.leader;
  removePlayer(st, st.players.findIndex((p) => p.id === lead));
  assert.equal(st.round, r + 1); assert.notEqual(st.leader, lead); assert.equal(st.history.length, 0);
  pick(st, L(st), { idx: st.offers[0] }); clue(st, L(st), {});
  const [a, b] = G(st); ready(st, a);
  removePlayer(st, st.players.findIndex((p) => p.id === b.id));
  assert.equal(st.phase, 'reveal');
  // в очереди ушедший пропускается
  let guard = 0; while (st.phase !== 'end' && guard++ < 50) { if (st.phase === 'reveal') next(st, L(st), true); else play(st, []); assert.notEqual(st.leader, lead); }
});
t('осталось меньше двух - конец', () => {
  const st = mk(3); removePlayer(st, 0); assert.notEqual(st.phase, 'end'); removePlayer(st, 1); assert.equal(st.phase, 'end');
});
t('не в сети: ход за ведущего и угадывающего', () => {
  const st = mk(3);
  autoAct(st, L(st)); assert.equal(st.phase, 'clue'); autoAct(st, L(st)); assert.equal(st.phase, 'guess');
  for (const q of G(st)) autoAct(st, q);
  assert.equal(st.phase, 'reveal');
});
t('шкалы: 150+ пар, без пустых и повторов', () => {
  assert.ok(SCALES.length >= 150);
  assert.ok(SCALES.every((s) => s.length === 2 && s[0] && s[1] && s[0] !== s[1]));
  assert.equal(new Set(SCALES.map((s) => s.join('|'))).size, SCALES.length);
});
t('шкалы в партии не повторяются', () => {
  const st = mk(10, { turns: 3 }); const seen = new Set();
  let guard = 0;
  while (st.phase !== 'end' && guard++ < 100) {
    if (st.phase === 'pick') { for (const i of st.offers) { assert.ok(!seen.has(i)); seen.add(i); } }
    if (st.phase === 'reveal') next(st, L(st), true); else play(st, []);
  }
  assert.equal(st.history.length, 30);
});

console.log(ok, 'ok');
