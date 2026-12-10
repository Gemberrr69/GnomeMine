// «Лживые кости»: партии ботами. node tests/kosti_sim.mjs [игроков|0=2..6] [партий]
import { newGame, bid, call, timeout, pending, defaultSettings, active } from '../src/kosti/game.js';
import { botMove } from '../src/kosti/bot.js';
const N = +process.argv[2] || 0, G = +process.argv[3] || 200;
let err = 0, rounds = 0, calls = { doubt: 0, exact: 0 }, okCalls = 0, wins = {};
for (let g = 0; g < G; g++) {
  const n = N || 2 + (g % 5);
  const st = { code: 'S', players: [], chat: [], settings: { ...defaultSettings(), exact: g % 3 !== 0, last: g % 2 === 0 } };
  for (let i = 0; i < n; i++) st.players.push({ id: 'b' + i, token: 't' + i, name: 'B' + i, virtual: true });
  newGame(st);
  for (let step = 0; step < 5000 && st.phase !== 'end'; step++) {
    if (st.phase === 'reveal') { rounds++; timeout(st); continue; }
    const id = pending(st)[0], p = st.players.find((q) => q.id === id);
    const m = botMove(st, p);
    const e = m.type === 'bid' ? bid(st, p, m) : call(st, p, m.type);
    if (e) { err++; console.log('ошибка бота', e, m, st.bid); timeout(st); }
    if (m.type !== 'bid' && st.reveal) { calls[m.type]++; if (st.reveal.kind === 'doubt' ? !st.reveal.ok : st.reveal.ok) okCalls++; }
    const sum = Object.values(st.count).reduce((a, b) => a + b, 0);
    if (sum < 1 || Object.values(st.count).some((c) => c < 0 || c > 5)) { err++; console.log('кубики', st.count); }
  }
  if (st.phase !== 'end') { err++; console.log('не закончилась'); }
  else { wins[st.result.win] = (wins[st.result.win] || 0) + 1; if (active(st).length !== 1) { err++; console.log('победителей', active(st)); } }
}
console.log(`партий ${G}, раундов ${rounds}, ошибок ${err}, «не верю» ${calls.doubt}, «ровно» ${calls.exact}, удачных вызовов ${Math.round(100 * okCalls / Math.max(1, calls.doubt + calls.exact))}%`);
process.exit(err ? 1 : 0);
