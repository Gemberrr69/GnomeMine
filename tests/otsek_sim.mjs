import { newGame, program, act, vision, viewFor } from '../src/otsek/game.js';
import { botProgram, botAct, botVision } from '../src/otsek/bot.js';
const N = +process.argv[2] || 5, G = +process.argv[3] || 200, MODE = process.argv[4] || 'suspicion';
const R = { pris: 0, guards: 0, errors: 0, rounds: 0, deaths: 0, why: {}, escapes: 0 };
for (let g = 0; g < G; g++) {
  const st = { mode: MODE, players: Array.from({ length: N }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'Б' + i, virtual: true, ctrl: 'bot' })), log: [], chat: [] };
  newGame(st);
  let guard = 0;
  while (st.phase !== 'end' && guard++ < 2000) {
    if (st.phase === 'program') { for (const p of st.players) if (p.alive && !p.prog) { const e = program(st, st.players.indexOf(p), botProgram(st, p)); if (e) { R.errors++; console.error('prog', e); } } continue; }
    if (st.phase === 'exec') {
      const i = st.players.findIndex((q) => q.id === st.step.pid), p = st.players[i];
      const m = botAct(st, p); const e = act(st, i, m, {});
      if (e) { R.errors++; if (R.errors < 5) console.error('act', st.step?.a, JSON.stringify(m), e); act(st, i, { skip: true }); }
      if (p.vision) { const v = botVision(st, p); if (v) vision(st, i, v, {}); }
    }
  }
  viewFor(st, 't0', new Set());
  R[st.result.winner]++; R.rounds += st.round; R.deaths += st.deaths; R.why[st.result.why.slice(0, 30)] = (R.why[st.result.why.slice(0, 30)] || 0) + 1;
}
console.log(JSON.stringify({ N, MODE, G, prisWin: Math.round(R.pris / G * 100) + '%', avgRounds: (R.rounds / G).toFixed(1), avgDeaths: (R.deaths / G).toFixed(2), errors: R.errors, why: R.why }));
