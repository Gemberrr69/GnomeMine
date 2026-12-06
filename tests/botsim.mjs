// партии целиком на серверной логике, все игроки - боты (как в режиме тестировщика)
import { newGame, nextRound, play, autoPass, copyCard, playSab, stealPick } from '../src/game.js';
import { botMove, botSab, botStealPick, botLearnSearch } from '../src/bot.js';
const N = +process.argv[2] || 3, GAMES = +process.argv[3] || 50, MODE = process.argv[4] || 'deep';
const S = { rounds: 0, win: { dig: 0, sab: 0 }, gold: { dig: 0, sab: 0 }, sabRounds: 0, digRounds: 0, turns: 0, acts: { dig: {}, sab: {} }, breakT: {}, sabUsed: {}, errors: 0, blocked: { dig: 0, sab: 0 }, tturns: { dig: 0, sab: 0 }, finder: { dig: 0, sab: 0 } };
const bump = (o, k, v = 1) => (o[k] = (o[k] || 0) + v);
for (let g = 0; g < GAMES; g++) {
  const st = { mode: MODE, testMode: true, players: Array.from({ length: N }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'Бот' + i, virtual: true, ctrl: 'bot' })), log: [], chat: [] };
  newGame(st);
  let guard = 0;
  while (st.phase !== 'gameEnd' && guard++ < 20000) {
    if (st.phase === 'roundEnd') { nextRound(st); continue; }
    const ti = st.turn, cur = st.players[ti];
    S.tturns[cur.role]++; if (Object.values(cur.broken).some(Boolean)) S.blocked[cur.role]++;
    for (const sm of botSab(st, ti)) { if (!playSab(st, ti, sm, {})) { const eff = sm.cardId; } }
    if (st.steal) { const thief = st.players.findIndex((q) => q.id === st.steal.thief); stealPick(st, thief, botStealPick(st, thief), {}); }
    let m = botMove(st, ti), e = null;
    if (m && m.type === 'copy') { e = copyCard(st, ti, m); if (!e) m = botMove(st, ti); }
    if (m && m.type !== 'copy') {
      const before = st.history.length; const ex = {};
      e = play(st, ti, m, ex);
      if (!e && ex.reveal) botLearnSearch(st, ti, ex.reveal);
      if (!e) { const h = st.history[before]; if (h) { bump(S.acts[cur.role], h.a); if (h.a === 'break') bump(S.breakT, cur.role + '->' + st.players.find((q) => q.id === h.target).role); } }
    } else if (!m) e = 'none';
    if (e && st.phase === 'playing' && st.players[st.turn] === cur) { S.errors++; autoPass(st); bump(S.acts[cur.role], 'pass'); }
    if (st.phase !== 'playing' && st.result && !st.result._c) {
      st.result._c = 1; S.rounds++; S.win[st.result.winner]++; S.turns += st.moveN;
      if (st.result.finder) S.finder[st.result.roles[st.result.finder]]++;
      for (const p of st.players) { S.gold[p.role] += st.result.gains[p.id]; p.role === 'sab' ? S.sabRounds++ : S.digRounds++; }
      for (const [pid, u] of Object.entries(st.roundSab || {})) for (const [k, v] of Object.entries(u)) bump(S.sabUsed, k, v);
    }
  }
}
const r = (a, b) => (b ? (a / b).toFixed(2) : '-');
console.log(JSON.stringify({ players: N, mode: MODE, games: GAMES, rounds: S.rounds, digWin: Math.round(S.win.dig / S.rounds * 100) + '%', sabWin: Math.round(S.win.sab / S.rounds * 100) + '%',
  goldPerRound: { dig: r(S.gold.dig, S.digRounds), sab: r(S.gold.sab, S.sabRounds) }, turnsPerRound: r(S.turns, S.rounds), finder: S.finder,
  blockedShare: { dig: Math.round(S.blocked.dig / S.tturns.dig * 100) + '%', sab: Math.round(S.blocked.sab / S.tturns.sab * 100) + '%' },
  acts: S.acts, breakTargets: S.breakT, sabUsed: S.sabUsed, errors: S.errors }));
