// Партия «Шкалы» через настоящий сервер: PORT=8794 node tests/wave_flow.mjs [solo|coop]
// Хост и 3 бота (ходят сами), каждый ведёт 1 раз. Хост сам ведёт, ставит стрелку и жмёт готово.
const PORT = process.env.PORT || 8794, BASE = `http://localhost:${PORT}`, MODE = process.argv[2] || 'solo';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await (await fetch(BASE + '/api/wave/rooms', { method: 'POST', body: JSON.stringify({ name: 'Тест', isPublic: true, maxPlayers: 10 }) })).json();
const ws = new WebSocket(`ws://localhost:${PORT}/api/wave/rooms/${r.code}/ws`);
let g = null; const errs = [];
ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') g = m; if (m.type === 'error') errs.push(m.text); };
await new Promise((res) => (ws.onopen = res));
const send = (o) => ws.send(JSON.stringify(o));
send({ type: 'join', token: 'flow-host', name: 'Хост', key: r.invite });
await sleep(300);
send({ type: 'settings', testMode: true, botDelay: 40, mode: MODE, pick: 'custom', turns: 1, timer: 30 });
for (let i = 0; i < 3; i++) send({ type: 'addBot' });
await sleep(400);
send({ type: 'settings', turns: 7 }); // нет такого
await sleep(200);
const bad = g.settings.turns === 1;
const list = await (await fetch(BASE + '/api/wave/rooms')).json();
send({ type: 'start' });
const seen = new Set(); let leak = false, done = '', rounds = 0;
const t0 = Date.now();
while (Date.now() - t0 < 60000) {
  await sleep(80);
  if (!g) continue;
  seen.add(g.phase);
  if (g.phase === 'end') break;
  const lead = g.leader === g.meId;
  if (!lead && g.target != null) leak = true;
  if (g.phase === 'guess' && JSON.stringify({ ...g, history: null }).includes('"guesses"')) leak = true;
  const key = g.phase + g.round + g.myReady;
  if (done === key) continue;
  if (g.phase === 'pick' && lead) { done = key; send({ type: 'pick', left: 'Тихое', right: 'Громкое' }); }
  else if (g.phase === 'clue' && lead) { done = key; if (g.target == null) leak = true; send({ type: 'clue', text: 'Будильник' }); }
  else if (g.phase === 'guess' && !lead && !g.myReady) { done = key; send({ type: 'move', v: 33.3 }); send({ type: 'ready' }); }
  else if (g.phase === 'reveal') { done = key; rounds++; if (!g.last || g.last.target == null) leak = true; send({ type: 'next' }); }
}
const custom = g?.history?.some((h) => h.scale[0] === 'Тихое' && h.clue === 'Будильник');
const ok = !!(g?.phase === 'end' && !leak && bad && custom && g.history.length === 4 && (list.rooms || list).length >= 1 && !errs.length && (MODE === 'coop' ? g.result.coop && g.result.rank : g.result.win.length >= 1));
console.log(JSON.stringify({ ok, phase: g?.phase, result: g?.result, rounds: g?.history?.length, phases: [...seen], leak, custom, errors: errs }));
ws.close();
process.exit(ok ? 0 : 1);
