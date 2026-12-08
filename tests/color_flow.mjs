// Партия Colorist через настоящий сервер: PORT=8792 node tests/color_flow.mjs [режим]
const PORT = process.env.PORT || 8792, BASE = `http://localhost:${PORT}`, MODE = process.argv[2] || 'classic';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await (await fetch(BASE + '/api/color/rooms', { method: 'POST', body: JSON.stringify({ name: 'Тест', isPublic: false, maxPlayers: 8 }) })).json();
const ws = new WebSocket(`ws://localhost:${PORT}/api/color/rooms/${r.code}/ws`);
let g = null, hist = null, avs = 0; const errs = [];
ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') g = m; if (m.type === 'error') errs.push(m.text); if (m.type === 'history') hist = m.history; if (m.type === 'avatar') avs++; };
await new Promise((res) => (ws.onopen = res));
const send = (o) => ws.send(JSON.stringify(o));
send({ type: 'join', token: 'flow-host', name: 'Хост', key: r.invite });
send({ type: 'avatar', av: [{ c: '#d63b3b', w: 20, p: [100, 100, 300, 300] }] });
await sleep(300);
send({ type: 'settings', testMode: true, botDelay: 60, mode: MODE, src: 'write', drawTime: 30, voteTime: 20 });
for (let i = 0; i < 4; i++) send({ type: 'addBot' });
await sleep(300);
send({ type: 'start' });
const seen = new Set();
const t0 = Date.now();
while (Date.now() - t0 < 400000) {
  await sleep(150);
  if (!g) continue;
  seen.add(g.phase);
  const me = g.players.find((p) => p.id === g.meId);
  if (g.phase === 'end') break;
  if (g.phase === 'prompt' && !g.mySub) send({ type: 'prompt', text: 'Кот спит в коробке', twin: 'Кот спит в раковине', cat: 'Животное' });
  if (g.phase === 'role' && !g.ready && me.alive) send({ type: 'ready' });
  if (g.phase === 'draw' && me.alive && !g._drew) { g._drew = 1; send({ type: 'ink', start: 0, tail: [{ c: '#d63b3b', w: 9, p: [100, 100, 300, 300, 500, 200] }], round: g.round, game: g.game }); await sleep(200); send({ type: 'settings', botDelay: 60 }); }
  if (g.phase === 'draw' && g.deadline - g.now > 3000) { /* ждём таймер */ }
  if (g.phase === 'turns' && g.turn?.drawer === g.meId && !g._st) { g._st = 1; send({ type: 'stroke', stroke: { p: [10, 10, 200, 200] } }); }
  if (g.phase === 'vote' && me.alive && g.myVote == null && !g._v) { g._v = 1; send({ type: 'pick', target: 'skip' }); await sleep(100); send({ type: 'vote', target: 'skip' }); }
  if (g.phase === 'awards' && !g._a) { g._a = 1; send({ type: 'replay', action: 'replay' }); }
  if (g.phase === 'replay' && !g._r) { g._r = 1; send({ type: 'replay', action: 'speed', value: 16 }); await sleep(300); send({ type: 'replay', action: 'skip' }); }
  if (g.phase === 'kill' && me.alive && me.role === 'imp' && !g._k) { g._k = 1; const t = g.players.find((p) => p.alive && p.role !== 'imp'); send({ type: 'kill', target: t.id }); }
  if (g.phase === 'guess' && g.guessing && !g._g) { g._g = 1; send({ type: 'guess', text: 'кот спит в коробке' }); }
}
console.log(JSON.stringify({ mode: MODE, phase: g?.phase, winner: g?.result?.winner, why: g?.result?.why, rounds: hist?.length, awards: g?.awards?.length, avatar: avs, phases: [...seen], errors: errs }));
ws.close();
process.exit(g?.phase === 'end' && hist?.length && !errs.length ? 0 : 1);
