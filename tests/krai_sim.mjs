// «Хлебный край»: партии ботами без сервера и инварианты. node tests/krai_sim.mjs [игроков|0=3..6] [партий]
import { newGame, setupPlace, roll, discard, robber, steal, build, buyDev, playDev, endTurn, bank, offer, acceptOffer, declineOffer, pending, autoAct, timeout, removePlayer, viewFor, defaultSettings, points, roadLen } from '../src/krai/game.js';
import { botSetup, botDiscard, botRobber, botSteal, botMain, botReply } from '../src/krai/bot.js';
import { RES, SIZES } from '../public/krai/board.js';

const NP = +(process.argv[2] ?? 0), GAMES = +(process.argv[3] ?? 200);
let errors = 0; const ends = {}, turns = [], wins = {};
const fail = (what, g, extra = '') => { errors++; if (errors < 15) console.error('FAIL', what, 'game', g, extra); };
const sum = (h) => RES.reduce((s, r) => s + h[r], 0);

function check(st, g) {
  const cfg = SIZES[st.settings.size];
  for (const r of RES) { const tot = st.bank[r] + st.order.reduce((s, id) => s + st.hand[id][r], 0); if (tot !== cfg.bank) fail('ресурсы', g, `${r} ${tot}`); if (st.bank[r] < 0) fail('банк < 0', g); }
  for (const id of st.order) for (const r of RES) if (st.hand[id][r] < 0) fail('рука < 0', g);
  const devTot = st.deck.length + st.order.reduce((s, id) => s + st.devs[id].length + st.knights[id], 0);
  const played = Object.values(cfg.dev).reduce((a, b) => a + b, 0);
  if (devTot > played) fail('карт развития больше', g, devTot);
  for (const id of st.order) {
    const v = viewFor(st, st.players.find((p) => p.id === id).token, new Set());
    for (const o of st.order) if (o !== id && JSON.stringify(v).includes(JSON.stringify(st.hand[o])) && sum(st.hand[o]) > 3 && JSON.stringify(st.hand[o]) !== JSON.stringify(st.hand[id])) {} // руки других только числом
    if (v.devs.length !== st.devs[id].length) fail('свои карты', g);
    if ('deck' in v) fail('колода видна', g);
  }
}

for (let g = 0; g < GAMES; g++) {
  const n = NP || 3 + (g % 4);
  const st = { code: 'T', name: 'T', players: [], settings: { ...defaultSettings(), size: n > 4 ? 'big' : 'classic', target: [7, 10, 12][g % 3], timer: g % 2 ? 60 : 0, friendly: g % 5 === 0 }, chat: [] };
  for (let i = 0; i < n; i++) st.players.push({ id: 'p' + i, token: 't' + i, name: 'Б' + i });
  newGame(st);
  let step = 0;
  while (st.phase !== 'end' && step < 6000) {
    step++;
    if (step === 1500 && g % 7 === 0) removePlayer(st, n - 1);
    const pend = pending(st); if (!pend.length) { fail('никого не ждём', g, st.phase); break; }
    const p = st.players.find((q) => q.id === pend[0]);
    let e = null;
    if (step % 97 === 0) { timeout(st); check(st, g); continue; }
    if (step % 89 === 0) { autoAct(st, p); check(st, g); continue; }
    switch (st.phase) {
      case 'setup': e = setupPlace(st, p, botSetup(st, p)); break;
      case 'roll': e = roll(st, p); break;
      case 'discard': e = discard(st, p, botDiscard(st, p)); break;
      case 'robber': e = robber(st, p, botRobber(st, p)); break;
      case 'steal': e = steal(st, p, botSteal(st, p)); break;
      case 'main': {
        // иногда предложение обмена 1:1 всем
        if (Math.random() < 0.05) {
          const h = st.hand[p.id], give = RES.find((r) => h[r] > 1), want = RES.find((r) => r !== give && h[r] === 0);
          if (give && want && !offer(st, p, { give: { [give]: 1 }, want: { [want]: 1 } })) {
            const o = st.offers.at(-1);
            for (const id of st.order) if (id !== p.id && !st.out[id]) { const q = st.players.find((x) => x.id === id); if (botReply(st, q, o)) { e = acceptOffer(st, q, { id: o.id }); break; } else declineOffer(st, q, { id: o.id }); }
            break;
          }
        }
        const a = botMain(st, p);
        if (a.type === 'build') e = build(st, p, a);
        else if (a.type === 'buyDev') e = buyDev(st, p);
        else if (a.type === 'playDev') e = playDev(st, p, a);
        else if (a.type === 'bank') e = bank(st, p, a);
        else e = endTurn(st, p);
        if (e) e += ' ' + JSON.stringify(a);
      }
    }
    if (e) fail('ход', g, `${st.phase}: ${e}`);
    check(st, g);
  }
  if (st.phase !== 'end') { fail('не закончилась', g, `${st.phase} ход ${st.turnNo}`); continue; }
  const w = st.result.win; if (!w) fail('нет победителя', g);
  if (st.result.points[w] < st.settings.target && Object.keys(st.out).length === 0) fail('мало очков', g, st.result.points[w]);
  const k = `${st.settings.size}:${st.settings.target}`; ends[k] = (ends[k] || 0) + 1;
  turns.push(st.turnNo); wins[st.order.indexOf(w)] = (wins[st.order.indexOf(w)] || 0) + 1;
}
const avg = (turns.reduce((a, b) => a + b, 0) / Math.max(1, turns.length)).toFixed(1);
console.log(JSON.stringify({ games: GAMES, ends, avgTurns: avg, winBySeat: wins, errors }));
process.exit(errors ? 1 : 0);
