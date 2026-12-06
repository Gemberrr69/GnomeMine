// node tests/mono_sim.mjs [игроков] [партий] - партии Monochrome ботами с проверкой инвариантов
import { newGame, act, viewFor, around, sizeFor, removePlayer } from '../src/mono/game.js';
import { botMove } from '../src/mono/bot.js';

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
console.log(`партий ${stats.games}, в среднем ходов ${(stats.turns / stats.games).toFixed(1)}, концовки ${JSON.stringify(stats.why)}`);
console.log(fails ? `ОШИБОК: ${fails}` : 'всё ок');
process.exit(fails ? 1 : 0);
