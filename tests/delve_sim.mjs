// Партии «Подземелий» ботами на логике без сервера: node tests/delve_sim.mjs [игроков|0=3..8] [партий]
import { newGame, choose, timeout, pending, viewFor, insiders } from '../src/delve/game.js';
import { botChoice } from '../src/delve/bot.js';
import { GEMS } from '../public/delve/cards.js';

const N = +process.argv[2] || 0, G = +process.argv[3] || 200;
const fail = (m) => { console.error('FAIL', m); process.exit(1); };
const wins = {}, coins = [], busts = { n: 0, dives: 0 }, arts = [];
for (let g = 0; g < G; g++) {
  const n = N || 3 + (g % 6);
  const st = { code: 'T', players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'P' + i })), settings: { timer: 20, chat: true }, chat: [] };
  newGame(st);
  let steps = 0;
  while (st.phase !== 'end') {
    if (++steps > 5000) fail('зациклилось');
    if (st.phase === 'decide') {
      // инвариант: монеты не берутся из воздуха
      const onCards = st.path.reduce((s, c) => s + (c.k === 'gem' ? c.left : 0), 0);
      const loot = insiders(st).reduce((a, p) => a + st.loot[p.id], 0);
      const opened = st.path.reduce((s, c) => s + (c.k === 'gem' ? c.v : 0), 0);
      const takenBefore = st.diveLog.left.reduce((s, l) => s + l.coins, 0) - st.path.filter((c) => c.k === 'art' && c.taken).reduce((s, c) => s + c.worth, 0);
      if (onCards + loot + takenBefore !== opened) fail(`монеты: ${onCards}+${loot}+${takenBefore} != ${opened}`);
      for (const p of st.players) { const v = viewFor(st, p.token, new Set()); if (v.myChest !== st.chest[p.id]) fail('свой сундук'); if (JSON.stringify(v).includes('"chest"')) fail('чужой сундук виден'); }
      for (const id of pending(st)) choose(st, st.players.find((p) => p.id === id), botChoice(st, st.players.find((p) => p.id === id)));
    } else {
      if (st.phase === 'dive') { busts.dives++; if (st.bust) busts.n++; }
      timeout(st);
    }
  }
  const r = st.result;
  if (st.history.length !== 5) fail('спусков ' + st.history.length);
  if (st.artsClaimed > 5) fail('артефактов');
  for (const id of r.win) wins[id] = (wins[id] || 0) + 1;
  coins.push(...Object.values(r.chest)); arts.push(st.artsClaimed);
}
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
console.log(`ok: ${G} партий, сундук в среднем ${avg(coins)}, провалов ${(100 * busts.n / busts.dives).toFixed(0)}% спусков, артефактов унесено ${avg(arts)}`);
