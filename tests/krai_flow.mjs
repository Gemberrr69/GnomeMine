// «Хлебный край» через настоящий сервер: PORT=8794 node tests/krai_flow.mjs
// Хост и 2 бота до 7 очков. Хост ставит первое доступное, бросает, строит что может, сбрасывает, ставит Налётчика.
const PORT = process.env.PORT || 8794, BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RES = ['grain', 'wood', 'clay', 'wool', 'ore'];
const r = await (await fetch(BASE + '/api/krai/rooms', { method: 'POST', body: JSON.stringify({ name: 'Тест', isPublic: true, maxPlayers: 4 }) })).json();
const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/krai/rooms/${r.code}/ws`);
let g = null; const errs = [];
ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') g = m; if (m.type === 'error') errs.push(m.text); };
await new Promise((res) => (ws.onopen = res));
const send = (o) => ws.send(JSON.stringify(o));
send({ type: 'join', token: 'flow-host', name: 'Хост', key: r.invite });
await sleep(300);
send({ type: 'settings', testMode: true, botDelay: 20, target: 7, timer: 0, size: 'classic' });
for (let i = 0; i < 2; i++) send({ type: 'addBot' });
await sleep(400);
send({ type: 'settings', target: 9 }); // нет такого
await sleep(200);
const bad = g.settings.target === 7;
send({ type: 'start' });
const seen = new Set(); let leak = false, done = '', built = 0;
const t0 = Date.now();
while (Date.now() - t0 < 180000) {
  await sleep(60);
  if (!g) continue;
  seen.add(g.phase);
  if (g.phase === 'end') break;
  for (const id of g.order || []) if (id !== g.meId && JSON.stringify(g).includes('"hand":{') && g.hand === undefined) leak = true;
  if ('deck' in g) leak = true;
  const me = g.cur === g.meId;
  const key = [g.phase, g.turnNo, g.cur, g.setup?.need, JSON.stringify(g.hand), Object.keys(g.vert || {}).length, Object.keys(g.road || {}).length].join('|');
  if (done === key) continue;
  if (g.phase === 'discard' && g.discard?.[g.meId]) {
    done = key; let n = g.discard[g.meId]; const res = {};
    for (const x of RES) { const k = Math.min(n, g.hand[x]); if (k) res[x] = k; n -= k; }
    send({ type: 'discard', res }); continue;
  }
  if (!me) continue;
  done = key;
  if (g.phase === 'setup') { const ids = g.spots[g.setup.need]; send(g.setup.need === 'settle' ? { type: 'place', v: ids[0] } : { type: 'place', e: ids[0] }); }
  else if (g.phase === 'roll') send({ type: 'roll' });
  else if (g.phase === 'robber') send({ type: 'robber', hex: g.robberSpots[0] });
  else if (g.phase === 'steal') send({ type: 'steal', target: g.victims[0] });
  else if (g.phase === 'main') {
    const h = g.hand, can = (c) => Object.entries(c).every(([k, v]) => h[k] >= v);
    if (g.free && g.spots.road.length) { send({ type: 'build', kind: 'road', at: g.spots.road[0] }); continue; }
    if (can({ grain: 2, ore: 3 }) && g.spots.city.length) { built++; send({ type: 'build', kind: 'city', at: g.spots.city[0] }); continue; }
    if (can({ wood: 1, clay: 1, grain: 1, wool: 1 }) && g.spots.settle.length) { built++; send({ type: 'build', kind: 'settle', at: g.spots.settle[0] }); continue; }
    if (can({ wood: 1, clay: 1 }) && g.spots.road.length && g.pieces.road > 0) { built++; send({ type: 'build', kind: 'road', at: g.spots.road[0] }); continue; }
    const give = RES.find((x) => h[x] >= g.rates[x]), want = RES.find((x) => !h[x] && g.bank[x]);
    if (give && want && give !== want) { send({ type: 'bank', give, want }); continue; }
    send({ type: 'end' });
  }
}
const ok = !!(g?.phase === 'end' && !leak && bad && g.result?.win && g.result.points[g.result.win] >= 7 && ['setup', 'roll', 'main'].every((p) => seen.has(p)));
console.log(JSON.stringify({ ok, phase: g?.phase, result: g?.result, turns: g?.turnNo, built, phases: [...seen], leak, errors: [...new Set(errs)] }));
ws.close(); process.exit(ok ? 0 : 1);
