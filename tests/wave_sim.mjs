// Партии «Шкалы» ботами без сервера: node tests/wave_sim.mjs [игроков|0=3..10] [партий]
import { newGame, pick, clue, move, ready, next, timeout, pending, autoAct, removePlayer, viewFor, defaultSettings, guessers, active } from '../src/wave/game.js';
import { botPick, botClue, botGuessMoves } from '../src/wave/bot.js';

const N = +(process.argv[2] ?? 0), GAMES = +process.argv[3] || 300;
let errors = 0, rounds = 0; const ends = { solo: 0, coop: 0 }, ranks = {};
const fail = (w, e) => { errors++; if (errors < 10) console.error(w, e); };

function check(st, g) {
  if (['pick', 'clue', 'guess'].includes(st.phase) && st.out[st.leader]) fail('ведёт ушедший', g);
  if (st.phase !== 'end' && active(st).length < 2) fail('мало игроков', g);
  for (const p of st.players) {
    const v = viewFor(st, p.token, new Set()), lead = p.id === st.leader;
    if (st.phase === 'clue' || st.phase === 'guess') {
      if (!lead && v.target !== null) fail('утечка', 'точка');
      if (lead && v.target !== st.target) fail('ведущий без точки', g);
    }
    if (st.phase === 'guess' && st.settings.mode === 'solo') {
      const s = JSON.stringify({ ...v, history: null, scores: null, players: null });
      for (const q of st.players) if (q.id !== p.id && st.guesses[q.id] != null && s.includes(`"${q.id}":${st.guesses[q.id]}`)) fail('утечка', 'чужая стрелка');
    }
    if (st.phase === 'pick' && !lead && v.offers) fail('утечка', 'шкалы ведущего');
  }
}

for (let g = 0; g < GAMES; g++) {
  const n = N || 3 + (g % 8);
  const settings = { ...defaultSettings(), mode: g % 2 ? 'coop' : 'solo', pick: ['random', 'pick2', 'custom'][g % 3], turns: 1 + (g % 3), timer: [30, 60, 90, 0][g % 4] };
  const st = { code: 'S' + g, settings, players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'Б' + i })), chat: [] };
  newGame(st);
  let guard = 0;
  while (st.phase !== 'end' && guard++ < 2000) {
    check(st, g);
    const r = Math.random();
    if (r < 0.004 && st.players.length) { removePlayer(st, Math.floor(Math.random() * st.players.length)); continue; }
    if (r < 0.03 && st.deadline) { timeout(st); continue; }
    const pend = pending(st);
    if (st.phase === 'pick') { const L = st.players.find((p) => p.id === st.leader); const e = settings.pick === 'custom' && r < 0.3 ? pick(st, L, { left: 'Лево', right: 'Право' }) : pick(st, L, botPick(st)); if (e) fail('pick', e); }
    else if (st.phase === 'clue') { const e = clue(st, st.players.find((p) => p.id === st.leader), botClue()); if (e) fail('clue', e); }
    else if (st.phase === 'guess') {
      const q = st.players.find((p) => p.id === pend[0]);
      if (r < 0.2) autoAct(st, q);
      else { let e = null; for (const m of botGuessMoves(st)) e = e || move(st, q, m); e = e || ready(st, q); if (e) fail('guess', e); }
    } else if (st.phase === 'reveal') { rounds++; const e = next(st, null, true); if (e) fail('next', e); }
  }
  if (st.phase !== 'end') fail('не закончилась', g);
  else { ends[settings.mode]++; if (st.result.coop) ranks[st.result.rank] = (ranks[st.result.rank] || 0) + 1; else if (!st.result.win.length) fail('нет победителя', g); }
  if (st.history.some((h) => h.target < 2 || h.target > 98)) fail('точка вне шкалы', g);
}
console.log(JSON.stringify({ games: GAMES, rounds, ends, ranks, errors }));
if (errors) process.exit(1);
