// Партии «Шпиона» ботами без сервера: node tests/spy_sim.mjs [игроков|0=3..10] [партий]
import { newGame, ask, answer, call, vote, guess, timeout, pending, autoAct, removePlayer, viewFor, defaultSettings, alive } from '../src/spy/game.js';
import { botAsk, botAnswer, botCall, botVote, botGuess, botLast } from '../src/spy/bot.js';
import { THEME_ORDER } from '../public/spy/words.js';

const N = +(process.argv[2] ?? 0), G = +process.argv[3] || 300;
let errors = 0, steps = 0; const ends = {};
const fail = (w, e) => { errors++; if (errors < 10) console.error(w, e); };

function check(st, g) {
  if (!st.spies.every((id) => st.players.some((p) => p.id === id))) fail('шпионы', g);
  if (st.phase === 'ask' && st.out[st.asker]) fail('спрашивает выбывший', g);
  if (st.phase === 'answer' && (st.out[st.target] || st.out[st.asker])) fail('отвечает выбывший', g);
  if (st.phase !== 'end' && alive(st).length < 2) fail('мало живых', g);
  for (const p of st.players) {
    const v = viewFor(st, p.token, new Set());
    const spy = st.spies.includes(p.id);
    if (st.phase !== 'end') {
      if (v.spies) fail('утечка', 'шпионы видны');
      if (spy && v.word) fail('утечка', 'шпион видит слово');
      if (!spy && v.word !== st.word) fail('мирный без слова', g);
      if (v.spy !== spy) fail('утечка', 'роль');
      if (st.phase === 'vote' && v.myVote !== st.votes[p.id]) fail('свой голос', g);
      if (JSON.stringify(v).includes('"votes"') && st.phase === 'vote' && Object.keys(st.votes).length && !v.lastVote) fail('утечка', 'голоса');
    }
  }
}

for (let g = 0; g < G; g++) {
  const n = N || 3 + (g % 8);
  const settings = { ...defaultSettings(), set: g % 2 ? 'plus' : 'classic', themes: THEME_ORDER.filter((_, i) => (g >> i) & 1 || i === g % 8), ask: g % 3 ? 'voice' : 'text', wrong: g % 4 < 2 ? 'spy' : 'out', extra: g % 5 > 1, chat: g % 2 === 0 };
  const st = { code: 'SIM01', settings, players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'Б' + i, virtual: true })), chat: [] };
  newGame(st);
  const leaveAt = g % 7 === 3 ? 3 + (g % 11) : -1;
  let guard = 0, step = 0;
  while (st.phase !== 'end' && guard++ < 3000) {
    step++; steps++;
    if (step === leaveAt) { const i = g % st.players.length; removePlayer(st, i); check(st, g); continue; }
    // шпион может угадать в любой момент
    for (const p of alive(st)) { const gs = botGuess(st, p); if (gs && ['ask', 'answer', 'call'].includes(st.phase)) { const e = guess(st, p, gs); if (e) fail('guess', e); break; } }
    if (st.phase === 'end') break;
    const pend = pending(st);
    if (!pend.length) { fail('никого не ждём', st.phase); break; }
    const p = st.players.find((q) => q.id === pend[0]);
    let e = null;
    if (step % 17 === 0) { if (st.phase === 'call' || st.phase === 'vote') timeout(st); else autoAct(st, p); }
    else if (st.phase === 'ask') e = ask(st, p, botAsk(st, p));
    else if (st.phase === 'answer') e = answer(st, p, botAnswer(st, p));
    else if (st.phase === 'call') e = call(st, p, botCall(st, p));
    else if (st.phase === 'vote') e = vote(st, p, botVote(st, p));
    else if (st.phase === 'last') e = guess(st, p, botLast(st));
    if (e) fail('ход', `${st.phase}: ${e}`);
    check(st, g);
  }
  if (st.phase !== 'end') fail('не закончилась', g);
  const k = st.result?.win + ':' + st.result?.why; ends[k] = (ends[k] || 0) + 1;
}
console.log(JSON.stringify({ games: G, avgSteps: (steps / G).toFixed(1), ends, errors }));
process.exit(errors ? 1 : 0);
