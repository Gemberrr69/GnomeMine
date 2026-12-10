// Партия «Подземелий» через настоящий сервер: PORT=8800 node tests/delve_flow.mjs
// Хост и 3 бота (ходят сами). Хост идёт дальше, пока добыча меньше 8, потом назад. Проходит все 5 спусков.
const PORT = process.env.PORT || 8800, BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await (await fetch(BASE + '/api/delve/rooms', { method: 'POST', body: JSON.stringify({ name: 'Тест', isPublic: true, maxPlayers: 8 }) })).json();
const ws = new WebSocket(`ws://localhost:${PORT}/api/delve/rooms/${r.code}/ws`);
let g = null; const errs = [];
ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') g = m; if (m.type === 'error') errs.push(m.text); };
await new Promise((res) => (ws.onopen = res));
const send = (o) => ws.send(JSON.stringify(o));
send({ type: 'join', token: 'flow-host', name: 'Хост', key: r.invite });
await sleep(300);
send({ type: 'settings', testMode: true, botDelay: 40, timer: 10 });
for (let i = 0; i < 3; i++) send({ type: 'addBot' });
await sleep(400);
send({ type: 'settings', timer: 15 }); // нет такого
await sleep(200);
const bad = g.settings.timer === 10;
const list = await (await fetch(BASE + '/api/delve/rooms')).json();
send({ type: 'start' });
const seen = new Set(); let leak = false, done = '', shows = 0;
const t0 = Date.now();
while (Date.now() - t0 < 150000) {
  await sleep(80);
  if (!g) continue;
  seen.add(g.phase);
  if (g.phase === 'end') break;
  const js = JSON.stringify(g);
  if (js.includes('"chest"') || js.includes('"deck"')) leak = true; // чужие сундуки и порядок колоды не видны
  if (g.phase === 'decide' && g.last) leak = true;
  const key = g.phase + g.dive + g.path.length;
  if (done === key) continue;
  if (g.phase === 'decide' && g.inside[g.meId] && !g.myChoice) { done = key; send({ type: 'choose', go: (g.loot[g.meId] || 0) < 8 }); }
  else if (g.phase === 'show') { done = key; shows++; if (!g.last?.choice) leak = true; }
  else if (g.phase === 'dive') { done = key; send({ type: 'next' }); }
}
const ok = !!(g?.phase === 'end' && !leak && bad && shows > 0 && (list.rooms || list).length >= 1 && !errs.length && g.result.win.length >= 1 && Object.keys(g.result.chest).length === 4);
console.log(JSON.stringify({ ok, phase: g?.phase, result: g?.result, shows, phases: [...seen], leak, errors: errs }));
ws.close();
process.exit(ok ? 0 : 1);
