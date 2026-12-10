// «Издатель» через настоящий сервер: PORT=8793 node tests/izdatel_server.mjs
const PORT = process.env.PORT || 8793, BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await (await fetch(BASE + '/api/izdatel/rooms', { method: 'POST', body: JSON.stringify({ name: 'Тест', isPublic: true, maxPlayers: 6 }) })).json();
const ws = new WebSocket(`ws://localhost:${PORT}/api/izdatel/rooms/${r.code}/ws`);
let g = null, states = 0; const errs = [];
const fail = (t) => errs.push(t);
ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') { g = m; states++; } if (m.type === 'error' || m.type === 'fatal') errs.push(m.text); };
await new Promise((res) => (ws.onopen = res));
const send = (o) => ws.send(JSON.stringify(o));
send({ type: 'join', token: 'izd-host', name: 'Хост', key: r.invite });
await sleep(400);
send({ type: 'settings', testMode: true, botDelay: 40, turnTime: 60, startMoney: 15000 });
send({ type: 'addBot' }); send({ type: 'addBot' });
await sleep(400);
const list = await (await fetch(BASE + '/api/izdatel/rooms')).json();
const listed = list.some((x) => x.code === r.code && x.game === 'izdatel');
send({ type: 'start' });
let myTurns = 0, lastAct = '';
const t0 = Date.now();
while (Date.now() - t0 < 120000 && myTurns < 20) {
  await sleep(120);
  if (!g || g.phase !== 'playing') { if (g?.phase === 'end') break; continue; }
  const mi = g.players.findIndex((p) => p.id === g.meId);
  if (g.players[mi].out) break;
  const key = `${g.turn}:${g.step}:${g.log.at(-1)?.n}:${g.auction?.high}`;
  if (key === lastAct) continue;
  if (g.auction) { if (!g.auction.out.includes(g.meId) && g.auction.by !== g.meId) { lastAct = key; send({ type: 'bid', amount: 0 }); } continue; }
  if (g.debt?.pid === g.meId) { lastAct = key; send({ type: 'bankrupt' }); continue; }
  if (g.turn !== mi) continue;
  lastAct = key;
  if (g.step === 'roll') { send({ type: 'roll' }); myTurns++; } // ход закрывается сам
  else if (g.step === 'buy') send({ type: Math.random() < 0.6 ? 'buy' : 'decline' });
  else if (g.step === 'done') fail('ход не закрылся сам');
}
const ok = states > 5 && listed && (myTurns >= 20 || g?.phase === 'end' || g?.players.find((p) => p.id === g.meId)?.out) && !errs.filter((e) => !/Не хватает денег/.test(e)).length;
console.log(JSON.stringify({ states, listed, myTurns, phase: g?.phase, owned: Object.keys(g?.own || {}).length, money: g?.players.map((p) => p.money), errors: errs }));
console.log(ok ? 'всё ок' : 'ОШИБКА');
ws.close();
process.exit(ok ? 0 : 1);
