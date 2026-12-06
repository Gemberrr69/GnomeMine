// node tests/mono_sim.mjs [игроков] [партий] - партии Monochrome ботами с проверкой инвариантов
import { newGame, act, viewFor, around, sizeFor, removePlayer } from '../src/mono/game.js';
import { botMove } from '../src/mono/bot.js';
import { summarizeMono } from '../src/mono/stats.js';
const records = [];

const N = +process.argv[2] || 0;
const GAMES = +process.argv[3] || 40;
let fails = 0;
const fail = (m) => { fails++; if (fails < 10) console.log('FAIL', m); };

function check(st) {
  const g = st.grid;
  const w = g[0].length;
  if (!g.every((r) => r.length === w)) fail('поле не прямоугольное');
  const ids = g.flat().map((c) => c.id);
  if (new Set(ids).size !== ids.length) fail('повтор подозреваемого');
  if (st.phase === 'playing') {
    const idn = st.players.map((p) => p.identity);
    if (new Set(idn).size !== idn.length) fail('две одинаковые личности');
    for (const id of idn) { const c = g.flat().find((x) => x.id === id); if (!c || c.dead) fail('личность мертва или вне поля'); }
  }
  if (g.length !== sizeFor(st.players.length) || w !== g.length) fail('поле изменило размер');
  for (const p of st.players) {
    const v = viewFor(st, p.token, new Set());
    for (const q of v.players) if (q.id !== p.id && st.phase === 'playing' && q.identity !== undefined) fail('видна чужая личность');
  }
}

const stats = { games: 0, turns: 0, wins: {}, why: {} };
for (let n = N || 2; n <= (N || 10); n++) {
  for (let gi = 0; gi < GAMES; gi++) {
    const st = { players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'P' + i })), turnTime: 0, chat: [], askMode: gi % 2 ? 'any' : 'near' };
    newGame(st);
    if (st.grid.length !== sizeFor(n)) fail('размер поля');
    let t = 0;
    while (st.phase === 'playing' && t < 2000) {
      const m = botMove(st, st.turn);
      const e = act(st, st.turn, m);
      if (e) fail(`бот: ${e} ${JSON.stringify(m)}`);
      check(st);
      // убийство соседа: проверка правила
      t++;
    }
    if (st.phase !== 'end') fail(`партия не закончилась за ${t} ходов (${n} игроков)`);
    // запись статистики: ходы и сумма действий сходятся, убийства = очки
    const rec = st.statsQueue?.[0];
    if (!rec || st.statsQueue.length !== 1) fail('нет записи статистики');
    else {
      if (rec.turns !== t) fail(`ходов в статистике ${rec.turns}, а было ${t}`);
      const sum = rec.players.reduce((a, p) => a + p.asks + p.shifts + p.hits + p.misses + p.passes, 0);
      if (sum !== t) fail('сумма действий не равна ходам');
      for (const p of rec.players) if (p.hits !== p.kills) fail('попадания не равны очкам');
      if (rec.players.filter((p) => p.win).length !== 1) fail('победитель не один');
      const deaths = rec.players.reduce((a, p) => a + p.deaths, 0), hits = rec.players.reduce((a, p) => a + p.hits, 0);
      if (deaths !== hits) fail('смертей не столько же, сколько убийств');
      // как будто разные люди с разных IP; у двоих один IP (одна сеть)
      rec.players.forEach((p, i) => { p.virtual = false; p.ipk = 'ip' + (i === 1 ? 0 : i); p.tk = 'tk' + i; if (gi % 3 === 0 && i === 0) p.name = 'Новый ник'; });
      records.push(rec);
    }
    // ошибки на чужом ходу и неправильные цели
    stats.games++; stats.turns += t;
    stats.why[st.log.at(-1)?.why] = (stats.why[st.log.at(-1)?.why] || 0) + 1;
  }
}
// краевые случаи
{
  const st = { players: [{ id: 'a', token: 'a', name: 'A' }, { id: 'b', token: 'b', name: 'B' }], turnTime: 0 };
  newGame(st);
  const other = st.turn === 0 ? 1 : 0;
  if (!act(st, other, { type: 'shift', axis: 'row', index: 0, dir: 1 })) fail('ход не в свою очередь прошёл');
  const me = st.players[st.turn];
  const far = st.grid.flat().find((c) => !around(st.grid, me.identity).some((x) => x.id === c.id));
  if (far && !act(st, st.turn, { type: 'kill', target: far.id })) fail('убил не соседа');
  if (!act(st, st.turn, { type: 'kill', target: me.identity })) fail('убил себя');
  act(st, st.turn, { type: 'shift', axis: 'col', index: 1, dir: 1 });
  if (!act(st, st.turn, { type: 'shift', axis: 'col', index: 1, dir: -1 })) fail('отмена сдвига прошла');
  removePlayer(st, 0);
  if (st.phase !== 'end') fail('один игрок остался, а игра идёт');
}
{
  const sum = summarizeMono(records);
  if (sum.games !== records.length) fail('сводка: число партий');
  const p0 = sum.players.find((p) => p.name === 'P0' || p.name === 'Новый ник');
  if (!p0 || !p0.otherNames.length) fail('сводка: смена ника не склеилась');
  if (sum.players.filter((p) => p.name === 'P1').length !== 1) fail('сводка: двое с одного IP слиплись или потерялись');
  if (sum.byPlayers.length !== (N ? 1 : 9)) fail('сводка: разбивка по числу игроков');
  if (!sum.cards.mostAsked.length || !sum.cards.mostMissed.length) fail('сводка: карточки');
  console.log('сводка:', JSON.stringify({ g: sum.games, turns: sum.avgTurns, acc: sum.totals.accuracy, top: sum.players.slice(0, 2).map((p) => [p.name, p.otherNames, p.games, p.winrate]), miss: sum.cards.mostMissed[0]?.name }));
}
console.log(`партий ${stats.games}, в среднем ходов ${(stats.turns / stats.games).toFixed(1)}, концовки ${JSON.stringify(stats.why)}`);
console.log(fails ? `ОШИБОК: ${fails}` : 'всё ок');
process.exit(fails ? 1 : 0);
