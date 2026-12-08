// Партия «Ассоциаций» через настоящий сервер: PORT=8793 node tests/assoc_flow.mjs
const PORT = process.env.PORT || 8793, BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await (await fetch(BASE + '/api/assoc/rooms', { method: 'POST', body: JSON.stringify({ name: 'Тест', isPublic: true, maxPlayers: 8 }) })).json();
const ws = new WebSocket(`ws://localhost:${PORT}/api/assoc/rooms/${r.code}/ws`);
let g = null; const errs = [];
ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') g = m; if (m.type === 'error') errs.push(m.text); };
await new Promise((res) => (ws.onopen = res));
const send = (o) => ws.send(JSON.stringify(o));
send({ type: 'join', token: 'flow-host', name: 'Хост', key: r.invite });
await sleep(300);
send({ type: 'settings', testMode: true, botDelay: 60, target: 20 });
for (let i = 0; i < 3; i++) send({ type: 'addBot' });
await sleep(400);
const list = await (await fetch(BASE + '/api/assoc/rooms')).json();
send({ type: 'start' });
const seen = new Set(); let leak = false;
const t0 = Date.now(); let done = '';
while (Date.now() - t0 < 120000) {
  await sleep(120);
  if (!g) continue;
  seen.add(g.phase);
  if (g.phase === 'end') break;
  if (g.phase === 'vote' && (g.table.some((c) => c.owner) || Object.keys(g.votes).some((id) => id !== g.meId))) leak = true;
  const key = g.phase + g.turnNo;
  if (done === key) continue;
  if (g.phase === 'tell' && g.teller === g.meId) { done = key; send({ type: 'tell', cardId: g.hand[0], phrase: 'Тишина' }); }
  if (g.phase === 'submit' && g.teller !== g.meId && g.mine == null) { done = key; send({ type: 'submit', cardId: g.hand[0] }); }
  if (g.phase === 'vote' && g.teller !== g.meId && !g.votes[g.meId]) { done = key; const i = g.table.findIndex((c) => c.cardId !== g.mine); send({ type: 'vote', slot: i }); }
  if (g.phase === 'reveal') { done = key; send({ type: 'next' }); }
}
const ok = g?.phase === 'end' && !leak && !errs.length && Array.isArray(list.rooms || list);
console.log(JSON.stringify({ ok, phase: g?.phase, why: g?.result?.why, turns: g?.turnNo, phases: [...seen], leak, lobby: (list.rooms || list).length, errors: errs }));
ws.close();
process.exit(ok ? 0 : 1);
