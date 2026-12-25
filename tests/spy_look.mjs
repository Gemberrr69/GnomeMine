// Взгляд за 3D-столом через сервер: PORT=8794 node tests/spy_look.mjs
// В лобби не рассылается, в игре доходит до других (не до себя), не чаще ~150 мс, мусор отбрасывается, fillSkins хватает на 10.
const PORT = process.env.PORT || 8794, BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 3D-комнату создаёт только администратор: сервер запускать с --var ADMIN_KEY:test
const J = async (path, body, h = {}) => { const x = await fetch(BASE + path, { method: 'POST', headers: h, body: JSON.stringify(body) }); return [x.status, await x.json()]; };
const login = 'adm' + Date.now().toString(36), [, reg] = await J('/api/auth/register', { login, password: 'test1234' }), H = { Authorization: 'Bearer ' + reg.token };
const must = (c, t) => { if (!c) { console.error('ОШИБКА: ' + t); process.exit(1); } };
must((await J('/api/spy/rooms', { name: 'x', d3: true }))[0] === 403, 'гость создал 3D');
must((await J('/api/spy/rooms', { name: 'x', d3: true }, H))[0] === 403, 'обычный игрок создал 3D');
must((await fetch(BASE + '/api/admin/sql?obj=acc&op=admin&login=' + login, { method: 'POST' })).status === 404, 'права без ключа');
await J('/api/me', { admin: 1, nick: 'Хитрый' }, H); must((await J('/api/spy/rooms', { name: 'x', d3: true }, H))[0] === 403, 'права через профиль');
must((await J('/api/admin/sql?obj=acc&op=admin&login=' + login, {}, { 'X-Admin-Key': process.env.ADMIN_KEY || 'test' }))[0] === 200, 'права не выдались');
must(!('admin' in (await (await fetch(BASE + '/api/user/' + reg.profile.id)).json()).profile), 'права видны в чужом профиле');
const r = await (await fetch(BASE + '/api/spy/rooms', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Взгляд', isPublic: true, d3: true, maxPlayers: 10 }) })).json();
const conn = async (token, name) => {
  const ws = new WebSocket(`ws://localhost:${PORT}/api/spy/rooms/${r.code}/ws`), c = { ws, g: null, looks: [] };
  ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.type === 'state') c.g = m; if (m.type === 'look') c.looks.push(m); };
  await new Promise((res) => (ws.onopen = res));
  c.send = (o) => ws.send(JSON.stringify(o)); c.send({ type: 'join', token, name, key: r.invite }); return c;
};
const a = await conn('look-a', 'Аня'); await sleep(300);
const b = await conn('look-b', 'Боря'); await sleep(300);
a.send({ type: 'settings', testMode: true, botDelay: 100000 });
await sleep(200);
for (let i = 0; i < 8; i++) a.send({ type: 'addBot' });
await sleep(500);
const res = {};
must(a.g.room.d3 && !a.g.room.isPublic, '3D-комната открытая'); must(!JSON.stringify(await (await fetch(BASE + '/api/spy/rooms')).json()).includes(r.code), '3D-комната в списке');
a.send({ type: 'look', y: 0.5, p: -0.2 }); await sleep(300);
res.lobbyQuiet = b.looks.length === 0;
a.send({ type: 'start' }); await sleep(600);
const skins = a.g.players.map((p) => p.skin);
res.players = skins.length; res.skinsUnique = new Set(skins).size === skins.length && skins.every(Boolean);
a.send({ type: 'look', y: 0.5, p: -0.2 }); await sleep(300);
const got = b.looks.at(-1);
res.delivered = !!got && got.id === a.g.meId && got.y === 0.5 && got.p === -0.2;
res.notSelf = a.looks.length === 0;
const n0 = b.looks.length; for (let i = 0; i < 10; i++) a.send({ type: 'look', y: i / 10, p: 0 }); await sleep(300);
res.throttled = b.looks.length - n0 <= 2;
await sleep(200); const n1 = b.looks.length;
a.send({ type: 'look', y: 'x', p: 0 }); a.send({ type: 'look', y: 99, p: -99 }); await sleep(300);
const last = b.looks.at(-1);
res.junk = b.looks.length - n1 === 1 && last.y === 3.2 && last.p === -1.2;
const ok = Object.entries(res).every(([k, v]) => k === 'players' || v === true) && res.players === 10;
console.log(JSON.stringify({ ok, ...res }));
a.ws.close(); b.ws.close();
process.exit(ok ? 0 : 1);
