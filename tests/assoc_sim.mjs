// Партии «Ассоциаций» ботами без сервера: node tests/assoc_sim.mjs [игроков|0=3..8] [партий]
import { newGame, tell, submit, vote, next, timeout, removePlayer, autoAct, pending, viewFor, defaultSettings } from '../src/assoc/game.js';
import { botTell, botSubmit, botVote } from '../src/assoc/bot.js';

const N = +(process.argv[2] ?? 0), G = +process.argv[3] || 200, DECK = 150;
let errors = 0, turns = 0, ends = {};
const fail = (w, e) => { errors++; if (errors < 10) console.error(w, e); };

function check(st, g) {
  const all = [...st.deck, ...st.discard, ...st.players.flatMap((p) => p.hand), ...Object.values(st.subs || {}), ...(st.table || []).map((c) => c.cardId)];
  // карты ушедших игроков уходят в сброс, так что всего всегда DECK
  if (all.length !== DECK || new Set(all).size !== DECK) fail('карты', `партия ${g}: ${all.length} / ${new Set(all).size}`);
  for (const p of st.players) {
    const v = viewFor(st, p.token, new Set());
    if (v.table && v.table.some((c) => c.owner)) fail('утечка', 'хозяин карты виден в vote');
    if (Object.keys(v.votes).some((id) => id !== p.id)) fail('утечка', 'чужой голос виден');
    if (v.players.some((q) => q.hand)) fail('утечка', 'чужая рука');
  }
}

for (let g = 0; g < G; g++) {
  const n = N || 3 + (g % 6);
  const st = { code: 'SIM01', settings: { ...defaultSettings(), target: [20, 30, 40][g % 3], turnTime: 30 },
    players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'Б' + i, virtual: g % 2 === 0 })), chat: [] };
  newGame(st, DECK);
  const leaveAt = g % 7 === 3 ? 5 + (g % 13) : -1; // уход игрока в случайной фазе
  let guard = 0, step = 0;
  while (st.phase !== 'end' && guard++ < 5000) {
    step++;
    if (step === leaveAt) { removePlayer(st, g % st.players.length); check(st, g); continue; }
    let e = null;
    const ps = [...st.players];
    if (step % 11 === 0) { const id = pending(st)[0]; const p = st.players.find((q) => q.id === id); if (p) autoAct(st, p); }
    else switch (st.phase) {
      case 'tell': { const t = st.players.find((p) => p.id === st.teller); e = tell(st, t, botTell(st, t)); break; }
      case 'submit': for (const p of ps) if (st.phase === 'submit' && p.id !== st.teller && st.subs[p.id] == null) { e = submit(st, p, botSubmit(st, p)) || e; } break;
      case 'vote': for (const p of ps) if (st.phase === 'vote' && p.id !== st.teller && st.votes[p.id] == null) { e = vote(st, p, botVote(st, p)) || e; } break;
      case 'reveal': turns++; if (g % 3) timeout(st); else for (const p of ps) next(st, p); break;
      default: timeout(st);
    }
    if (e) fail(st.phase, e);
    check(st, g);
  }
  if (st.phase !== 'end') fail('застряла', `партия ${g} в ${st.phase}`);
  else ends[st.result.why] = (ends[st.result.why] || 0) + 1;
}
console.log(JSON.stringify({ games: G, avgTurns: (turns / G).toFixed(1), ends, errors }));
if (errors) process.exitCode = 1;
