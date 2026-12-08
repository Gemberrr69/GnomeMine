// Прогон Colorist ботами без сервера: node tests/color_sim.mjs [игроков] [партий] [режим|all]
import { newGame, submitPrompt, markReady, ink, stroke, vote, kill, guess, timeout, viewFor, removePlayer, defaultSettings, drawer, MODES } from '../src/color/game.js';
import { scribble, botPrompt, botVote, botKill, botGuess } from '../src/color/bot.js';

const N = +process.argv[2] || 6, G = +process.argv[3] || 200, M = process.argv[4] || 'all';
const modes = M === 'all' ? MODES : [M];
let errors = 0;
const fail = (where, e) => { errors++; if (errors < 10) console.error(where, e); };
for (const mode of modes) {
  const R = { crew: 0, imp: 0, why: {}, rounds: 0, guesses: 0 };
  for (let g = 0; g < G; g++) {
    const n = M === 'all' ? 3 + (g % 10) : N;
    const st = { code: 'TEST1', settings: { ...defaultSettings(), mode, src: g % 2 ? 'pack' : 'write', lastGuess: g % 3 === 0, reveal: g % 2 === 0, peek: g % 4 === 0, shrink: g % 5 === 0, hint: ['none', 'letters', 'category'][g % 3], vote: g % 2 ? 'most' : 'majority' },
      players: Array.from({ length: Math.max(n, mode === 'infect' ? 4 : 3) }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'Б' + i, virtual: true, ctrl: 'bot' })), chat: [], log: [] };
    newGame(st);
    let guard = 0;
    if (g % 17 === 5) { removePlayer(st, 1); }
    while (st.phase !== 'end' && guard++ < 3000) {
      const live = st.players.filter((p) => p.alive !== false && !p.left);
      let e = null;
      switch (st.phase) {
        case 'prompt': for (const p of st.players) if (!st.subs[p.id] && st.phase === 'prompt') { e = submitPrompt(st, p, botPrompt(st)); if (e) fail('prompt', e); } break;
        case 'role': for (const p of live) if (st.phase === 'role') markReady(st, p); break;
        case 'draw': for (const p of live) { e = ink(st, p, { start: 0, tail: scribble(3), round: st.round, game: st.gameNo }); if (e) fail('ink', e); } timeout(st); break;
        case 'turns': { const d = st.players.find((p) => p.id === drawer(st)); if (!d) { timeout(st); break; } e = stroke(st, d, { stroke: scribble(1)[0] }); if (e) fail('stroke', e); break; }
        case 'vote': for (const p of live) if (st.phase === 'vote') { e = vote(st, p, botVote(st, p)); if (e) fail('vote', e); } break;
        case 'kill': { const imp = live.find((p) => p.role === 'imp'); const t = botKill(st); if (imp && t && g % 2) { e = kill(st, imp, t); if (e) fail('kill', e); } else timeout(st); break; }
        case 'guess': { R.guesses++; const p = st.players.find((q) => q.id === st.guesser); e = guess(st, p, botGuess(st)); if (e) fail('guess', e); break; }
        default: timeout(st);
      }
      for (const p of st.players) viewFor(st, p.token, new Set());
    }
    if (st.phase !== 'end') { fail('stuck', st.phase); continue; }
    // самозванец не видит загадку; близнец видит другую
    R[st.result.winner]++; R.why[st.result.why] = (R.why[st.result.why] || 0) + 1; R.rounds += st.history.length;
  }
  console.log(JSON.stringify({ mode, games: G, crewWin: Math.round(R.crew / G * 100) + '%', avgRounds: (R.rounds / G).toFixed(1), guesses: R.guesses, why: R.why }));
}

// проверка скрытой информации
{
  const st = { code: 'T', settings: { ...defaultSettings(), src: 'pack' }, players: Array.from({ length: 5 }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'Б' + i })), chat: [] };
  newGame(st);
  const imp = st.players.find((p) => p.role === 'imp'), crew = st.players.find((p) => p.role === 'crew');
  const vi = viewFor(st, imp.token, new Set()), vc = viewFor(st, crew.token, new Set());
  if (vi.prompt) fail('leak', 'самозванец видит загадку');
  if (!vc.prompt) fail('leak', 'художник не видит загадку');
  if (vc.players.find((p) => p.id === imp.id).role) fail('leak', 'художник видит роль самозванца');
  st.settings.mode = 'twins'; newGame(st);
  const ti = st.players.find((p) => p.role === 'imp');
  const tv = viewFor(st, ti.token, new Set());
  if (tv.prompt !== st.prompts[0].twin || tv.players.find((p) => p.id === ti.id).role) fail('leak', 'близнец');
  for (const p of st.players) markReady(st, p);
  ink(st, st.players[0], { start: 0, tail: scribble(2), round: 0, game: st.gameNo });
  if (Object.keys(viewFor(st, st.players[1].token, new Set()).drawings).length !== 1) fail('leak', 'чужие рисунки во время рисования');
}
console.log(errors ? `ОШИБОК: ${errors}` : 'ошибок нет');
process.exit(errors ? 1 : 0);
