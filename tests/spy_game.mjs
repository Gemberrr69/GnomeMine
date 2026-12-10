// Правила «Шпиона» без сервера: node tests/spy_game.mjs
import assert from 'node:assert/strict';
import { newGame, ask, answer, call, vote, guess, timeout, pending, autoAct, removePlayer, viewFor, defaultSettings } from '../src/spy/game.js';
import { THEMES, wordList } from '../public/spy/words.js';

let ok = 0;
const t = (name, fn) => { try { fn(); ok++; } catch (e) { console.error('FAIL', name); throw e; } };
const mk = (n, set = {}) => {
  const st = { code: 'T0001', settings: { ...defaultSettings(), ...set }, players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'И' + i })), chat: [] };
  newGame(st);
  return st;
};
const P = (st, i) => st.players[i];
// задать шпионов и первого спрашивающего
const rig = (st, spies, asker) => {
  st.spies = spies; st.asker = asker; st.prevAsker = null;
  for (const id of spies) delete st.roles[id];
  if (st.settings.set !== 'plus') for (const p of st.players) if (!spies.includes(p.id) && !st.roles[p.id]) st.roles[p.id] = 'Роль'; // бывший шпион получает роль
};
// один вопрос-ответ голосом: a спрашивает b
const qa = (st, a, b, txt) => { assert.equal(ask(st, P(st, a), { target: 'p' + b, text: txt }), null); assert.equal(answer(st, P(st, b), { text: txt }), null); };

t('старт: 1 шпион, слово и роли', () => {
  const st = mk(5);
  assert.equal(st.phase, 'ask'); assert.equal(st.spies.length, 1); assert.equal(st.circle, 1);
  assert.ok(THEMES.places.words.includes(st.word));
  for (const p of st.players) if (!st.spies.includes(p.id)) assert.ok(st.roles[p.id]);
  assert.equal(st.roles[st.spies[0]], undefined);
});
t('extra: 7+ - два шпиона, 6 - один', () => {
  assert.equal(mk(7, { extra: true }).spies.length, 2);
  assert.equal(mk(6, { extra: true }).spies.length, 1);
  assert.equal(mk(8).spies.length, 1);
});
t('на партию 40 слов из набора', () => {
  const st = mk(4, { set: 'plus', themes: ['dotaHeroes', 'dotaItems'] });
  assert.equal(st.list.length, 40); assert.equal(new Set(st.list).size, 40); assert.ok(st.list.includes(st.word));
  assert.ok(st.list.every((w) => THEMES.dotaHeroes.words.includes(w) || THEMES.dotaItems.words.includes(w)));
  assert.ok(THEMES.dotaHeroes.words.length >= 100 && THEMES.places.words.length >= 100);
  const a = mk(3).list.join(), b = mk(3).list.join(); assert.notEqual(a, b);
});
t('классика+: слово из отмеченных тем, без ролей', () => {
  const st = mk(4, { set: 'plus', themes: ['food'] });
  assert.ok(THEMES.food.words.includes(st.word));
  assert.deepEqual(st.roles, {});
  const u = wordList({ set: 'plus', themes: ['food', 'animals'] }); assert.equal(u.length, new Set([...THEMES.food.words, ...THEMES.animals.words]).size);
});
t('кого можно спросить', () => {
  const st = mk(4); rig(st, ['p3'], 'p0');
  assert.ok(ask(st, P(st, 0), { target: 'p0' }));
  assert.ok(ask(st, P(st, 1), { target: 'p2' }), 'спрашивает не его очередь');
  qa(st, 0, 1);
  assert.equal(st.asker, 'p1');
  assert.ok(ask(st, P(st, 1), { target: 'p0' }), 'нельзя сразу спросить того, кто спросил тебя');
  assert.equal(ask(st, P(st, 1), { target: 'p2' }), null);
});
t('в игре на троих спросить в ответ можно, если больше некого', () => {
  const st = mk(3); rig(st, ['p2'], 'p0');
  st.out = { p2: 'voted' }; st.spies = ['p2']; // искусственно: живы p0, p1
  qa(st, 0, 1);
  assert.equal(ask(st, P(st, 1), { target: 'p0' }), null);
});
t('круг и окно голосования', () => {
  const st = mk(3); rig(st, ['p2'], 'p0');
  qa(st, 0, 1); qa(st, 1, 2);
  assert.equal(st.phase, 'ask');
  qa(st, 2, 0);
  assert.equal(st.phase, 'call'); assert.ok(st.deadline);
  call(st, P(st, 0), { go: true }); call(st, P(st, 1), { go: false });
  assert.equal(st.phase, 'call');
  call(st, P(st, 2), { go: false });
  assert.equal(st.phase, 'ask'); assert.equal(st.circle, 2); assert.equal(st.asked, 0);
});
t('больше половины - голосование, таймаут окна = «дальше»', () => {
  const st = mk(4); rig(st, ['p3'], 'p0');
  qa(st, 0, 1); qa(st, 1, 2); qa(st, 2, 3); qa(st, 3, 0);
  call(st, P(st, 0), { go: true }); call(st, P(st, 1), { go: true });
  timeout(st); // 2 из 4 - не больше половины
  assert.equal(st.phase, 'ask');
  qa(st, 0, 1); qa(st, 1, 2); qa(st, 2, 3); qa(st, 3, 0);
  for (const i of [0, 1, 2]) call(st, P(st, i), { go: true });
  timeout(st);
  assert.equal(st.phase, 'vote');
});
const toVote = (st) => { st.phase = 'vote'; st.votes = {}; st.deadline = Date.now() + 60000; };
const voteOut = (st, spy) => { for (const p of st.players) if (!st.out[p.id]) vote(st, p, { target: p.id === spy ? st.players.find((q) => q.id !== spy && !st.out[q.id]).id : spy }); };
t('выгнали шпиона - последняя догадка, ошибся - мирные победили', () => {
  const st = mk(4); rig(st, ['p3'], 'p0'); toVote(st); voteOut(st, 'p3');
  assert.equal(st.phase, 'last'); assert.deepEqual(pending(st), ['p3']); assert.ok(st.deadline);
  assert.equal(viewFor(st, 't0', new Set()).lastSpy, 'p3');
  assert.ok(guess(st, P(st, 0), { word: st.word })); // угадывает только выгнанный
  const miss = st.list.find((w) => w !== st.word);
  assert.equal(guess(st, P(st, 3), { word: miss }), null);
  assert.equal(st.phase, 'end'); assert.equal(st.result.win, 'civ'); assert.equal(st.result.why, 'caught'); assert.equal(st.result.guessWord, miss);
});
t('выгнали шпиона - угадал слово - шпион победил', () => {
  const st = mk(4); rig(st, ['p3'], 'p0'); toVote(st); voteOut(st, 'p3');
  assert.equal(guess(st, P(st, 3), { word: st.word }), null);
  assert.equal(st.result.win, 'spies'); assert.equal(st.result.why, 'lastGuess');
});
t('последняя догадка: таймаут, уход, офлайн - промах', () => {
  for (const how of ['timeout', 'leave', 'afk']) {
    const st = mk(4); rig(st, ['p3'], 'p0'); toVote(st); voteOut(st, 'p3');
    if (how === 'timeout') timeout(st); else if (how === 'leave') removePlayer(st, 3); else autoAct(st, P(st, 3));
    assert.equal(st.phase, 'end', how); assert.equal(st.result.win, 'civ', how);
  }
});
t('выгнали мирного: «шпион победил»', () => {
  const st = mk(4); rig(st, ['p3'], 'p0'); toVote(st);
  for (const i of [1, 2, 3]) vote(st, P(st, i), { target: 'p0' });
  vote(st, P(st, 0), { target: null });
  assert.equal(st.result.win, 'spies'); assert.equal(st.result.why, 'wrongVote');
});
t('выгнали мирного: «мирный выбывает»', () => {
  const st = mk(5, { wrong: 'out' }); rig(st, ['p4'], 'p0'); toVote(st);
  for (const i of [1, 2, 3]) vote(st, P(st, i), { target: 'p0' });
  vote(st, P(st, 4), { target: 'p0' }); vote(st, P(st, 0), { target: null });
  assert.equal(st.phase, 'ask'); assert.equal(st.out.p0, 'voted');
  assert.notEqual(st.asker, 'p0');
  assert.equal(st.lastVote.out, 'p0');
});
t('разброс голосов и пропуск - игра идёт', () => {
  const st = mk(4); rig(st, ['p3'], 'p0'); toVote(st);
  vote(st, P(st, 0), { target: 'p3' }); vote(st, P(st, 1), { target: 'p3' }); vote(st, P(st, 2), { target: null });
  timeout(st);
  assert.equal(st.phase, 'ask'); assert.equal(st.lastVote.out, null); assert.equal(st.circle, 2);
});
t('нельзя голосовать за себя', () => {
  const st = mk(4); rig(st, ['p3'], 'p0'); toVote(st);
  assert.ok(vote(st, P(st, 1), { target: 'p1' }));
});
t('паритет: шпионов не меньше мирных', () => {
  const st = mk(3, { wrong: 'out' }); rig(st, ['p2'], 'p0'); toVote(st);
  vote(st, P(st, 1), { target: 'p0' }); vote(st, P(st, 2), { target: 'p0' }); vote(st, P(st, 0), { target: 'p2' });
  assert.equal(st.result.win, 'spies'); assert.equal(st.result.why, 'parity');
});
t('догадка шпиона', () => {
  const st = mk(4); rig(st, ['p3'], 'p0');
  assert.ok(guess(st, P(st, 0), { word: st.word }), 'мирный не угадывает');
  assert.equal(guess(st, P(st, 3), { word: st.word }), null);
  assert.equal(st.result.win, 'spies'); assert.equal(st.result.why, 'guess'); assert.equal(st.result.by, 'p3');
  const s2 = mk(4); rig(s2, ['p3'], 'p0');
  const wrong = s2.list.find((w) => w !== s2.word);
  guess(s2, P(s2, 3), { word: wrong });
  assert.equal(s2.result.win, 'civ'); assert.equal(s2.result.why, 'wrongGuess');
});
t('два шпиона: ошибся один - игра идёт', () => {
  const st = mk(8, { extra: true }); rig(st, ['p6', 'p7'], 'p0');
  guess(st, P(st, 7), { word: st.list.find((w) => w !== st.word) });
  assert.equal(st.phase, 'ask'); assert.equal(st.out.p7, 'guess');
  toVote(st);
  voteOut(st, 'p6'); assert.equal(st.phase, 'last');
  guess(st, P(st, 6), { word: st.list.find((w) => w !== st.word) });
  assert.equal(st.result.win, 'civ');
});
t('текстом: вопрос и ответ обязательны, лента', () => {
  const st = mk(4, { ask: 'text' }); rig(st, ['p3'], 'p0');
  assert.ok(ask(st, P(st, 0), { target: 'p1', text: '' }));
  assert.equal(ask(st, P(st, 0), { target: 'p1', text: 'Тут холодно?' }), null);
  assert.ok(answer(st, P(st, 1), { text: ' ' }));
  assert.equal(answer(st, P(st, 1), { text: 'Бывает' }), null);
  assert.deepEqual(st.qa[0], { from: 'p0', to: 'p1', q: 'Тут холодно?', a: 'Бывает', circle: 1 });
});
t('уход спрашивающего и отвечающего', () => {
  const st = mk(5); rig(st, ['p4'], 'p0');
  removePlayer(st, 0);
  assert.equal(st.phase, 'ask'); assert.notEqual(st.asker, 'p0'); assert.equal(st.out.p0, 'left');
  const a = st.asker, b = st.players.find((p) => !st.out[p.id] && p.id !== a).id;
  ask(st, st.players.find((p) => p.id === a), { target: b });
  removePlayer(st, st.players.findIndex((p) => p.id === b));
  assert.equal(st.phase, 'ask'); assert.equal(st.asker, a);
  assert.deepEqual(pending(st), [a]);
});
t('ушёл шпион - мирные победили', () => {
  const st = mk(4); rig(st, ['p3'], 'p0');
  removePlayer(st, 3);
  assert.equal(st.result.win, 'civ');
});
t('два шпиона: первого выгнали и он ошибся - игра идёт', () => {
  const st = mk(8, { extra: true }); rig(st, ['p6', 'p7'], 'p0'); toVote(st); voteOut(st, 'p6');
  guess(st, P(st, 6), { word: st.list.find((w) => w !== st.word) });
  assert.equal(st.phase, 'ask'); assert.equal(st.out.p6, 'voted'); assert.equal(st.lastSpy, null);
});
t('выбывший ничего не может', () => {
  const st = mk(5, { wrong: 'out' }); rig(st, ['p4'], 'p0');
  st.out.p1 = 'voted';
  assert.ok(ask(st, P(st, 0), { target: 'p1' }));
  st.phase = 'call'; st.calls = {};
  assert.ok(call(st, P(st, 1), { go: true }));
  toVote(st);
  assert.ok(vote(st, P(st, 1), { target: 'p4' }));
  assert.ok(vote(st, P(st, 0), { target: 'p1' }));
  assert.ok(!pending(st).includes('p1'));
});
t('за офлайн-игрока ход автоматически', () => {
  const st = mk(4, { ask: 'text' }); rig(st, ['p3'], 'p0');
  autoAct(st, P(st, 0)); assert.equal(st.phase, 'answer');
  autoAct(st, st.players.find((p) => p.id === st.target)); assert.equal(st.phase, 'ask'); assert.equal(st.qa.length, 1);
});
t('что видит игрок', () => {
  const st = mk(4); rig(st, ['p3'], 'p0');
  const civ = viewFor(st, 't0', new Set()), spy = viewFor(st, 't3', new Set());
  assert.equal(civ.word, st.word); assert.ok(civ.role); assert.equal(civ.spy, false); assert.equal(civ.spies, null);
  assert.equal(spy.word, null); assert.equal(spy.role, null); assert.equal(spy.spy, true); assert.ok(spy.list.includes(st.word));
  toVote(st); vote(st, P(st, 0), { target: 'p3' });
  const v1 = viewFor(st, 't1', new Set());
  assert.deepEqual(v1.myVote, undefined); assert.ok(v1.players.find((p) => p.id === 'p0').done);
  assert.equal(v1.spies, null); assert.ok(v1.players.every((p) => !('spy' in p))); assert.equal(v1.lastVote, null);
  removePlayer(st, 3);
  assert.equal(st.phase, 'end');
  const end = viewFor(st, 't1', new Set());
  assert.deepEqual(end.spies, ['p3']); assert.equal(end.word, st.word);
});
t('чат выключен - пустой', () => {
  const st = mk(3, { chat: false }); st.chat = [{ ts: 1, text: 'x' }];
  assert.deepEqual(viewFor(st, 't0', new Set()).chat, []);
});
console.log(ok + ' ok');
