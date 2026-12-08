// Голосовой чат Colorist: флаг voice и пересылка сигналов rtc. PORT=8792 node tests/color_voice.mjs
const PORT = process.env.PORT || 8792, BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = []; const ok = (c, t) => { if (!c) fail.push(t); };
async function room(isPublic) { return (await fetch(BASE + '/api/color/rooms', { method: 'POST', body: JSON.stringify({ name: 'Голос', isPublic, maxPlayers: 6 }) })).json(); }
async function client(r, tok) {
  const ws = new WebSocket(`ws://localhost:${PORT}/api/color/rooms/${r.code}/ws`), c = { ws, g: null, rtc: [], err: [] };
  ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') c.g = m; if (m.type === 'rtc') c.rtc.push(m); if (m.type === 'error') c.err.push(m.text); };
  await new Promise((res) => (ws.onopen = res));
  c.send = (o) => ws.send(JSON.stringify(o));
  c.send({ type: 'join', token: tok, name: tok, key: r.invite });
  await sleep(250); return c;
}
const priv = await room(false);
const a = await client(priv, 'va'), b = await client(priv, 'vb');
a.send({ type: 'voice', on: true }); await sleep(200);
const bId = b.g.meId, aId = a.g.meId;
a.send({ type: 'rtc', to: bId, data: { sdp: { type: 'offer', sdp: 'x' } } }); await sleep(200);
ok(!b.rtc.length, 'сигнал дошёл до игрока без голоса');
b.send({ type: 'voice', on: true }); await sleep(200);
ok(a.g.players.every((p) => p.voice), 'флаг voice виден всем');
a.send({ type: 'rtc', to: bId, data: { sdp: { type: 'offer', sdp: 'x' } } }); await sleep(200);
ok(b.rtc.length === 1 && b.rtc[0].from === aId, 'сигнал не переслан');
b.ws.close(); await sleep(400);
ok(!a.g.players.find((p) => p.id === bId)?.voice, 'после отключения флаг не сброшен');
a.send({ type: 'settings', voice: false }); await sleep(200);
ok(!a.g.players.some((p) => p.voice), 'выключение настройки не сбросило голос');
const pub = await room(true); const c = await client(pub, 'vc');
c.send({ type: 'voice', on: true }); await sleep(200);
ok(c.err.length && !c.g.players[0].voice, 'в открытой комнате голос включился');
console.log(fail.length ? 'ОШИБКИ: ' + fail.join('; ') : 'голос: ошибок нет');
process.exit(fail.length ? 1 : 0);
