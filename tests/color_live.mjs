// Чужие рисунки во время рисования: видны сразу (сообщение ink), с «подсмотром» - только подсматривающему. PORT=8792 node tests/color_live.mjs
const PORT = process.env.PORT || 8792, BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = []; const ok = (c, t) => { if (!c) fail.push(t); };
async function client(r, tok) {
  const ws = new WebSocket(`ws://localhost:${PORT}/api/color/rooms/${r.code}/ws`), c = { ws, g: null, ink: [] };
  ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') c.g = m; if (m.type === 'ink') c.ink.push(m); };
  await new Promise((res) => (ws.onopen = res));
  c.send = (o) => ws.send(JSON.stringify(o));
  c.send({ type: 'join', token: tok, name: tok, key: r.invite });
  await sleep(250); return c;
}
async function toDraw(peekRule) {
  const r = await (await fetch(BASE + '/api/color/rooms', { method: 'POST', body: JSON.stringify({ name: 'Живые', isPublic: false, maxPlayers: 6 }) })).json();
  const cs = []; for (const t of ['la', 'lb', 'lc']) cs.push(await client(r, t + peekRule + Date.now()));
  cs[0].send({ type: 'settings', src: 'write', peek: peekRule, drawTime: 60 }); await sleep(200);
  cs[0].send({ type: 'start' }); await sleep(400);
  for (const c of cs) c.send({ type: 'prompt', text: 'Кот спит в коробке', twin: 'Кот спит в раковине', cat: 'Животное' });
  await sleep(500); for (const c of cs) c.send({ type: 'ready' });
  for (let i = 0; i < 40 && cs[0].g.phase !== 'draw'; i++) await sleep(250);
  return cs;
}
const tail = [{ c: '#d63b3b', w: 9, p: [100, 100, 300, 300, 500, 200] }];
let [a, b, c] = await toDraw(false);
ok(a.g.phase === 'draw', 'не дошли до рисования');
a.send({ type: 'ink', start: 0, tail, round: a.g.round, game: a.g.game }); await sleep(300);
ok(b.ink.length === 1 && b.ink[0].id === a.g.meId && b.ink[0].tail.length === 1, 'рисунок не пришёл другому сразу');
ok(!a.ink.length, 'рисунок вернулся автору');
[a, b, c] = await toDraw(true);
a.send({ type: 'ink', start: 0, tail, round: a.g.round, game: a.g.game }); await sleep(300);
ok(!b.ink.length, 'с подсмотром рисунок виден без подсмотра');
ok(Object.keys(b.g.drawings).length === 1, 'с подсмотром чужие рисунки в состоянии');
b.send({ type: 'peek' }); await sleep(300);
ok((b.g.drawings[a.g.meId] || []).length === 1, 'подсмотр не показал рисунок');
a.send({ type: 'ink', start: 1, tail, round: a.g.round, game: a.g.game }); await sleep(300);
ok(b.ink.length === 1 && !c.ink.length, 'во время подсмотра рисунок не пришёл или пришёл не тому');
console.log(fail.length ? 'ОШИБКИ: ' + fail.join('; ') : 'живые рисунки: ошибок нет');
process.exit(fail.length ? 1 : 0);
