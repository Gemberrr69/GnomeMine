// node tests/traitors.mjs - тестировщик назначает предателей (шахта и Шлюз), видит назначение только создатель
import * as mine from '../src/game.js';
import * as ots from '../src/otsek/game.js';
let fails = 0;
const fail = (m) => { fails++; console.log('FAIL', m); };
const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'P' + i, gold: 0, virtual: i > 0, ctrl: 'bot' }));
for (let k = 0; k < 30; k++) {
  // шахта: назначено двое из 5
  const st = { players: mk(5), hostId: 'p0', testMode: true, traitors: ['p1', 'p3'], chat: [], log: [], mode: k % 2 ? 'deep' : 'classic', turnTime: 0 };
  mine.newGame(st);
  const sab = st.players.filter((p) => p.role === 'sab').map((p) => p.id).sort().join();
  if (sab !== 'p1,p3') fail('шахта: вредители ' + sab);
  if (JSON.stringify(mine.viewFor(st, 't0', new Set()).traitors) !== '["p1","p3"]') fail('шахта: создатель не видит назначение');
  if (mine.viewFor(st, 't1', new Set()).traitors !== undefined) fail('шахта: назначение видно не создателю');
  // без теста назначение не действует
  const st2 = { ...st, players: mk(5), testMode: false };
  mine.newGame(st2);
  if (mine.viewFor(st2, 't0', new Set()).traitors !== undefined) fail('шахта: видно без теста');
  // Шлюз: назначен один охранник из 5
  const o = { players: mk(5), hostId: 'p0', testMode: true, traitors: ['p2'], chat: [], log: [], mode: 'suspicion' };
  ots.newGame(o);
  const g = o.players.filter((p) => p.role === 'guard').map((p) => p.id).join();
  if (g !== 'p2') fail('Шлюз: охранники ' + g);
  if (JSON.stringify(ots.viewFor(o, 't0', new Set()).traitors) !== '["p2"]') fail('Шлюз: создатель не видит');
  if (ots.viewFor(o, 't3', new Set()).traitors !== undefined) fail('Шлюз: видно не создателю');
  const c = { players: mk(3), hostId: 'p0', testMode: true, traitors: ['p2'], chat: [], log: [], mode: 'coop' };
  ots.newGame(c);
  if (c.players.some((p) => p.role !== 'pris')) fail('Шлюз: в кооперативе появился охранник');
}
console.log(fails ? `ОШИБОК: ${fails}` : 'всё ок');
process.exit(fails ? 1 : 0);
