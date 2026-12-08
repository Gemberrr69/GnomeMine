// Логика «Ассоциаций»: node tests/assoc_game.mjs
import assert from 'node:assert/strict';
import { newGame, tell, submit, vote, next, timeout, removePlayer, autoAct, pending, scoreTurn, viewFor, defaultSettings, HAND } from '../src/assoc/game.js';

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; } };

const mk = (n, deck = 120) => {
  const st = { code: 'TEST1', settings: defaultSettings(), players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'И' + i })), chat: [] };
  newGame(st, deck);
  return st;
};
const P = (st, id) => st.players.find((p) => p.id === id);
const others = (st) => st.players.filter((p) => p.id !== st.teller);
// все карты партии ровно по одному разу
function cardsOk(st, N) {
  const all = [...st.deck, ...st.discard, ...st.players.flatMap((p) => p.hand), ...Object.values(st.subs || {}), ...(st.table || []).map((c) => c.cardId)];
  assert.equal(all.length, N, `карт ${all.length} из ${N}`);
  assert.equal(new Set(all).size, N, 'дубли карт');
}
const playTell = (st) => { const t = P(st, st.teller); assert.equal(tell(st, t, { cardId: t.hand[0], phrase: 'сон' }), null); };
const playSubmit = (st) => { for (const p of others(st)) assert.equal(submit(st, p, { cardId: p.hand[0] }), null); };
const slotOf = (st, id) => st.table.findIndex((c) => c.owner === id);

// ---- очки ----
const T = [{ cardId: 1, owner: 'p0' }, { cardId: 2, owner: 'p1' }, { cardId: 3, owner: 'p2' }, { cardId: 4, owner: 'p3' }]; // слоты 0..3
test('очки: часть угадала', () => assert.deepEqual(scoreTurn(T, 'p0', { p1: 0, p2: 0, p3: 1 }), { p0: 3, p1: 4, p2: 3, p3: 0 }));
test('очки: угадали все', () => assert.deepEqual(scoreTurn(T, 'p0', { p1: 0, p2: 0, p3: 0 }), { p0: 0, p1: 2, p2: 2, p3: 2 }));
test('очки: никто не угадал (правило автора)', () => assert.deepEqual(scoreTurn(T, 'p0', { p1: 2, p2: 1, p3: 1 }), { p0: 0, p1: 2, p2: 1, p3: 0 }));
test('очки: никто не голосовал', () => assert.deepEqual(scoreTurn(T, 'p0', {}), { p0: 0, p1: 0, p2: 0, p3: 0 }));
test('очки: «все» среди проголосовавших', () => assert.deepEqual(scoreTurn(T, 'p0', { p1: 0, p2: 0 }), { p0: 0, p1: 2, p2: 2, p3: 0 }));

// ---- ход ----
test('новая игра: руки по 6, ведущий, фаза tell', () => {
  const st = mk(4);
  assert.equal(st.phase, 'tell');
  for (const p of st.players) { assert.equal(p.hand.length, HAND); assert.equal(p.score, 0); }
  assert.ok(st.players.some((p) => p.id === st.teller));
  cardsOk(st, 120);
});
test('фраза: пустая и длинная - отказ, не ведущий - отказ', () => {
  const st = mk(3); const t = P(st, st.teller);
  assert.equal(typeof tell(st, t, { cardId: t.hand[0], phrase: '  ' }), 'string');
  assert.equal(typeof tell(st, t, { cardId: t.hand[0], phrase: 'я'.repeat(81) }), 'string');
  assert.equal(typeof tell(st, others(st)[0], { cardId: others(st)[0].hand[0], phrase: 'x' }), 'string');
  assert.equal(typeof tell(st, t, { cardId: 9999, phrase: 'x' }), 'string');
});
test('полный ход: submit -> vote -> reveal -> next -> tell, руки снова по 6', () => {
  const st = mk(4); const t0 = st.teller;
  playTell(st); assert.equal(st.phase, 'submit'); cardsOk(st, 120);
  const o = others(st);
  assert.equal(typeof submit(st, o[0], { cardId: o[0].hand[0] }), 'object');
  assert.equal(typeof submit(st, o[0], { cardId: o[0].hand[0] }), 'string', 'второй раз нельзя');
  submit(st, o[1], { cardId: o[1].hand[0] }); submit(st, o[2], { cardId: o[2].hand[0] });
  assert.equal(st.phase, 'vote'); assert.equal(st.table.length, 4); cardsOk(st, 120);
  for (const p of o) assert.equal(vote(st, p, { slot: slotOf(st, t0) }), null);
  assert.equal(st.phase, 'reveal');
  assert.deepEqual(st.last.gains[t0], 0); // угадали все
  for (const p of st.players) next(st, p);
  assert.equal(st.phase, 'tell'); assert.notEqual(st.teller, t0);
  for (const p of st.players) assert.equal(p.hand.length, HAND);
  assert.equal(P(st, o[0].id).score, 2);
  cardsOk(st, 120);
});
test('голос: за свою - отказ, вне стола - отказ, повтор заменяет', () => {
  const st = mk(4); playTell(st); playSubmit(st);
  const [a, b] = others(st);
  assert.equal(typeof vote(st, a, { slot: slotOf(st, a.id) }), 'string');
  assert.equal(typeof vote(st, a, { slot: 99 }), 'string');
  assert.equal(typeof vote(st, P(st, st.teller), { slot: 0 }), 'string', 'ведущий не голосует');
  const s1 = slotOf(st, b.id), s2 = slotOf(st, st.teller);
  vote(st, a, { slot: s1 }); vote(st, a, { slot: s2 });
  assert.equal(st.votes[a.id], s2);
});
test('таймер: ведущий молчит - ход переходит без очков', () => {
  const st = mk(3); const t0 = st.teller; timeout(st);
  assert.equal(st.phase, 'tell'); assert.notEqual(st.teller, t0);
  assert.ok(st.players.every((p) => p.score === 0)); cardsOk(st, 120);
});
test('таймер: не подложил - кладётся карта из руки; не голосовал - голоса нет', () => {
  const st = mk(4); playTell(st); timeout(st);
  assert.equal(st.phase, 'vote'); assert.equal(st.table.length, 4); cardsOk(st, 120);
  timeout(st); assert.equal(st.phase, 'reveal');
  assert.ok(Object.values(st.last.gains).every((g) => g === 0));
  timeout(st); assert.equal(st.phase, 'tell'); cardsOk(st, 120);
});

// ---- игрок не в сети ----
test('autoAct: офлайн-ведущий пропускается, офлайн-игрок подкладывает и воздерживается', () => {
  const st = mk(4); const t0 = st.teller;
  assert.deepEqual(pending(st), [t0]);
  autoAct(st, P(st, t0)); assert.notEqual(st.teller, t0); assert.equal(st.phase, 'tell');
  playTell(st); const [a, b, c] = others(st);
  submit(st, a, { cardId: a.hand[0] }); submit(st, b, { cardId: b.hand[0] });
  assert.deepEqual(pending(st), [c.id]);
  autoAct(st, c); assert.equal(st.phase, 'vote'); cardsOk(st, 120);
  vote(st, a, { slot: slotOf(st, st.teller) }); vote(st, b, { slot: slotOf(st, st.teller) });
  autoAct(st, c); assert.equal(st.phase, 'reveal');
  assert.equal(st.last.votes[c.id], undefined);
  assert.equal(st.last.gains[a.id], 2, 'c воздержался: a и b - это все проголосовавшие');
});

// ---- уходы ----
test('ведущий ушёл в submit - карты вернулись, новый ведущий', () => {
  const st = mk(4); const t0 = st.teller; playTell(st);
  const a = others(st)[0]; submit(st, a, { cardId: a.hand[0] });
  removePlayer(st, st.players.findIndex((p) => p.id === t0));
  assert.equal(st.phase, 'tell'); assert.equal(st.players.length, 3);
  assert.equal(P(st, a.id).hand.length, HAND);
  assert.ok(st.players.some((p) => p.id === st.teller));
  cardsOk(st, 120);
});
test('игрок ушёл в vote - карта на столе, голос снят, игра идёт', () => {
  const st = mk(4); playTell(st); playSubmit(st);
  const [a, b, c] = others(st);
  vote(st, a, { slot: slotOf(st, b.id) });
  removePlayer(st, st.players.findIndex((p) => p.id === a.id));
  assert.equal(st.table.length, 4); assert.equal(st.votes[a.id], undefined);
  vote(st, b, { slot: slotOf(st, st.teller) }); vote(st, c, { slot: slotOf(st, st.teller) });
  assert.equal(st.phase, 'reveal'); cardsOk(st, 120);
});
test('игрок ушёл в submit - его карта ушла со стола, остальные дождались', () => {
  const st = mk(4); playTell(st); const [a, b, c] = others(st);
  submit(st, a, { cardId: a.hand[0] }); submit(st, b, { cardId: b.hand[0] });
  removePlayer(st, st.players.findIndex((p) => p.id === c.id));
  removePlayer(st, st.players.findIndex((p) => p.id === a.id)); // теперь 2 игрока - конец
  assert.equal(st.phase, 'end'); cardsOk(st, 120);
});
test('меньше 3 игроков - конец', () => { const st = mk(3); removePlayer(st, 0); assert.equal(st.phase, 'end'); });

// ---- конец ----
test('маленькая колода - игра доходит до конца', () => {
  const st = mk(3, 24); let g = 0;
  while (st.phase !== 'end' && g++ < 200) { if (st.phase === 'tell') playTell(st); else if (st.phase === 'submit') playSubmit(st); else timeout(st); cardsOk(st, 24); }
  assert.equal(st.phase, 'end'); assert.ok(st.result);
});
test('порог очков - конец', () => {
  const st = mk(3); st.settings.target = 20; st.players[1].score = 19; st.players[2].score = 19;
  playTell(st); playSubmit(st);
  for (const p of others(st)) vote(st, p, { slot: slotOf(st, st.teller) }); // все угадали: +2
  timeout(st); assert.equal(st.phase, 'end');
});

// ---- что видно ----
test('viewFor в vote: только свой голос, без хозяев карт', () => {
  const st = mk(4); playTell(st); playSubmit(st);
  const [a, b] = others(st);
  vote(st, a, { slot: slotOf(st, b.id) }); vote(st, b, { slot: slotOf(st, a.id) });
  const v = viewFor(st, a.token, new Set());
  assert.deepEqual(Object.keys(v.votes), [a.id]);
  assert.ok(v.table.every((c) => c.owner === undefined));
  assert.equal(v.mine, st.table.find((c) => c.owner === a.id).cardId);
  assert.equal(v.players.find((p) => p.id === b.id).hand, undefined);
  assert.equal(v.hand.length, HAND - 1);
  const vb = viewFor(st, b.token, new Set());
  assert.ok(vb.players.find((p) => p.id === a.id).done, 'видно, что a проголосовал');
});
test('viewFor в submit: стол не виден', () => {
  const st = mk(4); playTell(st); const a = others(st)[0]; submit(st, a, { cardId: a.hand[0] });
  const v = viewFor(st, others(st)[1].token, new Set());
  assert.equal(v.table, null); assert.equal(v.phrase, 'сон');
});
test('viewFor в reveal: всё видно', () => {
  const st = mk(4); playTell(st); playSubmit(st); for (const p of others(st)) vote(st, p, { slot: slotOf(st, st.teller) });
  const v = viewFor(st, st.players[0].token, new Set());
  assert.ok(v.last.table.every((c) => c.owner)); assert.equal(Object.keys(v.last.votes).length, 3);
});

test('viewFor: создатель в режиме тестировщика видит руки виртуальных, остальные нет', () => {
  const st = mk(3); st.settings.testMode = true; st.hostId = 'p0'; st.players[1].virtual = true;
  assert.deepEqual(viewFor(st, 't0', new Set()).puppets.p1.hand, st.players[1].hand);
  assert.equal(viewFor(st, 't2', new Set()).puppets, undefined);
  st.settings.testMode = false; assert.equal(viewFor(st, 't0', new Set()).puppets, undefined);
});

console.log(`${passed} ok`);
