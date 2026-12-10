// Партия «Лживых костей» через настоящий сервер: PORT=8794 node tests/kosti_flow.mjs
// Хост и 3 бота. Хост ставит минимальную ставку или «не верю». Проверка: доходит до конца, чужие кубики не видны.
const PORT = process.env.PORT || 8794, BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await (await fetch(BASE + '/api/kosti/rooms', { method: 'POST', body: JSON.stringify({ name: 'Тест', isPublic: true, maxPlayers: 6 }) })).json();
const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/kosti/rooms/${r.code}/ws`);
let g = null; const errs = [];
ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') g = m; if (m.type === 'error') errs.push(m.text); };
await new Promise((res) => (ws.onopen = res));
const send = (o) => ws.send(JSON.stringify(o));
send({ type: 'join', token: 'flow-host', name: 'Хост', key: r.invite });
await sleep(300);
send({ type: 'settings', testMode: true, botDelay: 30, timer: 30, exact: true, last: true });
for (let i = 0; i < 3; i++) send({ type: 'addBot' });
await sleep(400);
const list = await (await fetch(BASE + '/api/kosti/rooms')).json();
send({ type: 'start' });
const seen = new Set(); let leak = false, done = '', reveals = 0;
const t0 = Date.now();
while (Date.now() - t0 < 120000) {
  await sleep(60);
  if (!g) continue;
  seen.add(g.phase);
  if (g.phase === "end") break;
  if (g.phase === 'bid' && (JSON.stringify(g).includes('"dice":') || (g.myDice && g.myDice.length !== g.count[g.meId]))) leak = true;
  const key = g.phase + g.round + (g.bids?.length || 0) + g.cur;
  if (done === key) continue;
  if (g.phase === 'reveal') { done = key; reveals++; send({ type: 'next' }); }
  if (g.phase === 'bid' && g.cur === g.meId) {
    done = key;
    if (g.bid && g.bid.n >= 3) send({ type: 'doubt' });
    else send({ type: 'bid', n: (g.bid?.n || 0) + 1, f: g.bid?.f || 6 });
  }
}
const ok = !!(g?.phase === 'end' && g.result?.win && !leak && (list.rooms || list).length >= 1 && !errs.length);
console.log(JSON.stringify({ ok, phase: g?.phase, win: g?.result?.win, reveals, phases: [...seen], leak, errors: errs }));
ws.close();
process.exit(ok ? 0 : 1);
