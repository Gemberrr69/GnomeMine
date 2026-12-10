// Партия «Шпиона» через настоящий сервер: PORT=8794 node tests/spy_flow.mjs [voice|text]
const PORT = process.env.PORT || 8794, BASE = `http://localhost:${PORT}`, MODE = process.argv[2] || 'text';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await (await fetch(BASE + '/api/spy/rooms', { method: 'POST', body: JSON.stringify({ name: 'Тест', isPublic: true, maxPlayers: 10 }) })).json();
const ws = new WebSocket(`ws://localhost:${PORT}/api/spy/rooms/${r.code}/ws`);
let g = null; const errs = [];
ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') g = m; if (m.type === 'error') errs.push(m.text); };
await new Promise((res) => (ws.onopen = res));
const send = (o) => ws.send(JSON.stringify(o));
send({ type: 'join', token: 'flow-host', name: 'Хост', key: r.invite });
await sleep(300);
send({ type: 'settings', testMode: true, botDelay: 40, ask: MODE, set: 'plus', themes: ['food', 'animals'] });
for (let i = 0; i < 4; i++) send({ type: 'addBot' });
await sleep(400);
send({ type: 'settings', themes: [] }); // нельзя снять все темы
await sleep(200);
const themeErr = errs.splice(0).some((e) => e.includes('тема'));
send({ type: 'settings', chat: false });
await sleep(200);
send({ type: 'chat', text: 'привет' });
await sleep(200);
const chatErr = errs.splice(0).some((e) => e.includes('Чат'));
const list = await (await fetch(BASE + '/api/spy/rooms')).json();
send({ type: 'start' });
await sleep(300);
send({ type: 'botCtrl', id: 'all', ctrl: 'host' }); // хост водит ботов: все голосуют за шпиона
const seen = new Set(); let leak = false, done = '';
const t0 = Date.now();
while (Date.now() - t0 < 90000) {
  await sleep(100);
  if (!g) continue;
  seen.add(g.phase);
  if (g.phase === 'end') break;
  if (g.spies || (g.spy && g.word)) leak = true;
  const key = g.phase + g.circle + g.asked + g.asker + g.target + g.lastSpy;
  if (done === key) continue;
  const spyId = g.puppets && (Object.keys(g.puppets).find((id) => g.puppets[id].spy) || g.meId);
  const as = (id, act) => (id === g.meId ? send(act) : send({ type: 'as', id, act }));
  const alive = g.players.filter((p) => !g.out[p.id]);
  if (g.phase === 'ask' && g.asker !== g.meId) { done = key; const t = alive.find((p) => p.id !== g.asker && p.id !== g.prevAsker); as(g.asker, { type: 'ask', target: t.id, text: 'Вопрос?' }); continue; }
  if (g.phase === 'answer' && g.target !== g.meId) { done = key; as(g.target, { type: 'answer', text: 'Ответ' }); continue; }
  if (g.phase === 'call') { done = key; for (const p of alive) if (!p.done) as(p.id, { type: 'call', go: true }); continue; }
  if (g.phase === 'vote') { done = key; for (const p of alive) if (!p.done) as(p.id, { type: 'vote', target: p.id === spyId ? alive.find((q) => q.id !== spyId).id : spyId }); continue; }
  if (g.phase === 'last') { done = key; const w = g.list.find((x) => x !== g.word) || g.list[0]; if (g.lastSpy === g.meId) send({ type: 'guess', word: w }); else as(g.lastSpy, { type: 'guess', word: w }); continue; }
  if (g.phase === 'ask' && g.asker === g.meId) { done = key; const t = g.players.find((p) => p.id !== g.meId && !g.out[p.id] && p.id !== g.prevAsker); send({ type: 'ask', target: t.id, text: 'Это едят?' }); }
  if (g.phase === 'answer' && g.target === g.meId) { done = key; send({ type: 'answer', text: 'Иногда' }); }
  if (g.phase === 'call' && g.myCall === undefined && !g.out[g.meId]) { done = key; send({ type: 'call', go: g.circle >= 2 }); }
  if (g.phase === 'vote' && g.myVote === undefined && !g.out[g.meId]) { done = key; send({ type: 'vote', target: null }); }
}
const ok = g?.phase === 'end' && g.result.why === 'caught' && !leak && !errs.length && themeErr && chatErr && (list.rooms || list).length >= 1 && g.chat.length === 0;
console.log(JSON.stringify({ ok, phase: g?.phase, result: g?.result, circles: g?.circle, qa: g?.qa?.length, phases: [...seen], leak, themeErr, chatErr, errors: errs }));
ws.close();
process.exit(ok ? 0 : 1);
