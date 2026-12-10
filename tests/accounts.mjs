// Проверка общего профиля через настоящий сервер: PORT=8794 node tests/accounts.mjs
const BASE = `http://127.0.0.1:${process.env.PORT || 8790}`;
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
async function call(path, body, token, method) {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  const r = await fetch(BASE + path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined });
  let d = null; try { d = await r.clone().json(); } catch {}
  return { s: r.status, d, r };
}
const login = 'test' + Math.random().toString(36).slice(2, 8);
// крошечная PNG 1x1 (с запасом до 50 байт)
const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c63f8cfc0f01f0005000201a5f3b6d40000000049454e44ae426082', 'hex').toString('base64');

let r = await call('/api/auth/register', { login: 'a b', password: '1234' });
ok(r.s === 400, 'плохой логин отклонён');
r = await call('/api/auth/register', { login, password: '12' });
ok(r.s === 400, 'короткий пароль отклонён');
r = await call('/api/auth/register', { login, password: 'secret1', nick: '  Гимли <b>  ' });
ok(r.s === 200 && r.d.token && r.d.profile.nick === 'Гимли b', 'регистрация, ник почищен: ' + r.d?.profile?.nick);
const t1 = r.d.token, id = r.d.profile.id;
r = await call('/api/auth/register', { login: login.toUpperCase(), password: 'x1234' });
ok(r.s === 409, 'логин занят (без учёта регистра)');
r = await call('/api/me');
ok(r.s === 401, 'без токена 401');
r = await call('/api/me', null, t1);
ok(r.s === 200 && r.d.id === id && r.d.av === 0, 'профиль по токену');

r = await call('/api/auth/login', { login, password: 'wrong' });
ok(r.s === 401, 'неверный пароль');
r = await call('/api/auth/login', { login: login.toUpperCase(), password: 'secret1' });
ok(r.s === 200 && r.d.profile.id === id, 'вход с «другого устройства»');
const t2 = r.d.token;
ok(t1 !== t2, 'новый токен');

r = await call('/api/me', { nick: 'Торин' }, t2);
ok(r.s === 200 && r.d.nick === 'Торин', 'смена ника');
r = await call('/api/me', null, t1);
ok(r.d.nick === 'Торин', 'ник виден на первом устройстве');

r = await call('/api/me', { avatar: 'data:image/bmp;base64,AAAA' }, t1);
ok(r.s === 400, 'не та картинка отклонена');
const strokes = [{ c: '#cf5c5c', w: 20, p: [10, 10, 200, 200, 390, 10] }];
r = await call('/api/me', { avatar: png, strokes }, t1);
ok(r.s === 200 && r.d.av > 0, 'аватарка загружена');
r = await call(`/api/avatar/${id}?v=1`);
ok(r.s === 200 && r.r.headers.get('content-type') === 'image/png', 'аватарка отдаётся картинкой');
r = await call('/api/me?strokes=1', null, t2);
ok(r.d.strokes?.length === 1 && r.d.strokes[0].p.length === 6, 'штрихи рисунка сохранены');
r = await call('/api/me', { avatar: png, strokes: [{ c: 'x', w: 5, p: Array(7000).fill(1) }] }, t1);
ok(r.s === 400, 'слишком подробный рисунок отклонён');

// активность и статистика
const day = new Date().toISOString().slice(0, 10);
r = await call('/api/me/act', { game: 'mine', kind: 'room', day }, t1);
ok(r.s === 200, 'заход в комнату записан');
await call('/api/me/act', { game: 'mine', kind: 'game', won: true, day }, t1);
await call('/api/me/act', { game: 'color', kind: 'game', won: false, day }, t1);
r = await call('/api/me/act', { game: 'nope', kind: 'game', day }, t1);
ok(r.s === 400, 'чужая игра отклонена');
r = await call('/api/me/act', { game: 'mine', kind: 'game', day: '2001-01-01' }, t1);
ok(r.s === 400, 'старая дата отклонена');
r = await call('/api/me/stats', null, t1);
ok(r.s === 200 && r.d.total.mine.games === 1 && r.d.total.mine.wins === 1 && r.d.total.mine.rooms === 1 && r.d.total.color.games === 1 && r.d.rows.length === 2, 'статистика сходится');
// время в игре: минуты копятся по дням, больше 30 за раз не принимаются
await call('/api/me/act', { game: 'mine', kind: 'time', mins: 7, day }, t1);
await call('/api/me/act', { game: 'mine', kind: 'time', mins: 500, day }, t1);
r = await call('/api/me/act', { game: 'mine', kind: 'time', mins: 0, day }, t1);
ok(r.s === 400, 'пустое время отклонено');
r = await call('/api/me/stats', null, t1);
ok(r.d.total.mine.mins === 37 && r.d.rows.find((x) => x[1] === 'mine')[5] === 37 && r.d.total.mine.games === 1, 'время в игре по дням');
// фон и витрина: тело - байты
const pngBytes = Buffer.from(png.split(',')[1], 'base64');
const gif = Buffer.from('47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b', 'hex');
async function media(slot, body, token, del) {
  const res = await fetch(`${BASE}/api/me/media?slot=${slot}${del ? '&del=1' : ''}`, { method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {}, body: body || '' });
  let d = null; try { d = await res.json(); } catch {}
  return { s: res.status, d };
}
r = await media('bg', gif, null);
ok(r.s === 401, 'фон без входа нельзя');
r = await media('bg', gif, t1);
ok(r.s === 200 && r.d.bg > 0, 'фон-GIF загружен');
r = await media('s0', pngBytes, t1);
ok(r.s === 200 && r.d.show.length === 1, 'картинка в витрине');
r = await media('s9', pngBytes, t1);
ok(r.s === 400, 'нет такого места');
r = await media('s1', Buffer.from('hello world, not an image at all'), t1);
ok(r.s === 400, 'не картинка отклонена');
r = await call(`/api/media/${id}/bg?v=1`);
ok(r.s === 200 && r.r.headers.get('content-type') === 'image/gif', 'фон отдаётся как gif');
r = await call(`/api/user/${id}`);
ok(r.s === 200 && !r.d.profile.login && r.d.profile.bg > 0 && r.d.profile.show.length === 1 && r.d.stats.total.mine.games === 1, 'чужой профиль без логина, со статистикой');
r = await media('s0', null, t1, true);
ok(r.s === 200 && r.d.show.length === 0, 'убрано из витрины');
r = await call('/api/me', { avatar: 'data:image/gif;base64,' + Buffer.concat([gif, Buffer.alloc(40)]).toString('base64') }, t1);
ok(r.s === 200 && r.d.av >= 1, 'GIF-аватарка принята');

r = await call('/api/me/password', { old: 'nope', password: 'newpass' }, t1);
ok(r.s === 401, 'смена пароля со старым неверным');
r = await call('/api/me/password', { old: 'secret1', password: 'newpass' }, t1);
ok(r.s === 200, 'пароль сменён');
r = await call('/api/me', null, t2);
ok(r.s === 401, 'другое устройство вышло после смены пароля');
r = await call('/api/auth/login', { login, password: 'newpass' });
ok(r.s === 200, 'вход с новым паролем');

r = await call('/api/me', { avatar: null }, t1);
ok(r.s === 200 && r.d.av === 0, 'аватарка убрана');
r = await call(`/api/avatar/${id}?v=1`);
ok(r.s === 404, 'убранной аватарки нет');

r = await call('/api/auth/logout', {}, t1);
ok(r.s === 200, 'выход');
r = await call('/api/me', null, t1);
ok(r.s === 401, 'после выхода токен не работает');

// перебор паролей: после 8 неверных - пауза
for (let i = 0; i < 8; i++) await call('/api/auth/login', { login, password: 'bad' + i });
r = await call('/api/auth/login', { login, password: 'newpass' });
ok(r.s === 429, 'перебор паролей останавливается');

// друзья и комнаты только для друзей
async function reg(nick) {
  const res = await call('/api/auth/register', { login: 'f' + Math.random().toString(36).slice(2, 9), password: 'pass1234', nick });
  return { t: res.d.token, id: res.d.profile.id };
}
const sfx = String(Date.now() % 1000);
const A = await reg('Альфа' + sfx), B = await reg('Бета' + sfx), C = await reg('Гамма' + sfx);
r = await call('/api/me/find?q=' + encodeURIComponent('Бета' + sfx), null, A.t);
ok(r.s === 200 && r.d.some((x) => x.id === B.id && x.rel === 'none'), 'поиск по нику');
r = await call('/api/me/friends', { id: B.id }, A.t);
ok(r.d.rel === 'out', 'заявка отправлена');
r = await call('/api/me/friends', null, B.t);
ok(r.d.incoming.some((x) => x.id === A.id), 'заявка видна другу');
r = await call(`/api/user/${A.id}`, null, B.t);
ok(r.d.rel === 'in', 'в чужом профиле видно встречную заявку');
r = await call('/api/me/friends', { id: A.id }, B.t);
ok(r.d.rel === 'friend', 'заявка принята');
r = await call('/api/me/friends', null, A.t);
ok(r.d.friends.some((x) => x.id === B.id) && !r.d.outgoing.length, 'дружат');
r = await call(`/api/user/${A.id}`);
ok(r.d.friends.length === 1 && r.d.rel === null, 'друзья видны в профиле');
// комната для друзей: приватная, друг видит её с ключом, чужой нет
const cr = await fetch(`${BASE}/api/assoc/rooms`, { method: 'POST', headers: { Authorization: 'Bearer ' + A.t }, body: JSON.stringify({ name: 'Для своих', isPublic: true, friends: true, maxPlayers: 6 }) });
const room = await cr.json();
ok(cr.status === 200 && room.code && room.invite, 'комната для друзей создана');
r = await call('/api/assoc/rooms/' + room.code);
ok(r.d.exists && r.d.isPublic === false, 'она приватная');
// список показывает только комнаты с живыми людьми: зайдём по WebSocket
const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/assoc/rooms/${room.code}/ws`);
await new Promise((res) => { ws.onopen = () => { ws.send(JSON.stringify({ type: 'join', name: 'Альфа', key: room.invite, token: 'tok' + Date.now() })); setTimeout(res, 700); }; ws.onerror = res; });
r = await call('/api/me/friends', null, B.t);
const fr = r.d.rooms.find((x) => x.code === room.code);
ok(fr && fr.invite === room.invite && fr.game === 'assoc', 'друг видит комнату с ключом');
r = await call('/api/me/friends', null, C.t);
ok(!r.d.rooms.some((x) => x.code === room.code), 'чужой не видит');
ws.close();
r = await call('/api/me/friends', { id: A.id, op: 'remove' }, B.t);
ok(r.d.rel === 'none', 'убрал из друзей');
r = await fetch(`${BASE}/api/me/media?slot=banner`, { method: 'POST', headers: { Authorization: 'Bearer ' + A.t }, body: gif });
ok(r.status === 200 && (await r.json()).banner > 0, 'баннер загружен');
// убрать и загрузить заново: версия должна смениться, иначе браузер покажет старую картинку из кэша
{
  const H = { Authorization: 'Bearer ' + A.t };
  const v1 = (await (await fetch(`${BASE}/api/me/media?slot=s0`, { method: 'POST', headers: H, body: gif })).json()).show[0][1];
  await fetch(`${BASE}/api/me/media?slot=s0&del=1`, { method: 'POST', headers: H, body: '' });
  const v2 = (await (await fetch(`${BASE}/api/me/media?slot=s0`, { method: 'POST', headers: H, body: pngBytes })).json()).show[0][1];
  ok(v2 !== v1, 'после «убрать» новая картинка с новой версией');
  const a1 = (await call('/api/me', { avatar: png }, A.t)).d.av;
  await call('/api/me', { avatar: null }, A.t);
  const a2 = (await call('/api/me', { avatar: png }, A.t)).d.av;
  ok(a2 !== a1 && a2 > 0, 'аватарка после «убрать» с новой версией');
}

// меню игрока в играх: короткий профиль с отношением
r = await call(`/api/user/${A.id}?mini=1`, null, B.t);
ok(r.s === 200 && r.d.profile.id === A.id && r.d.profile.nick && r.d.rel === 'none' && !r.d.stats, 'короткий профиль для меню игрока');
r = await call(`/api/user/${A.id}?mini=1`);
ok(r.s === 200 && r.d.rel === null, 'короткий профиль без входа');
// во всех играх комната рассылает профиль игрока (acc), гостю - нет
for (const g of ['', 'mono', 'otsek', 'color', 'izdatel', 'assoc']) {
  const base = g ? `/api/${g}/rooms` : '/api/rooms';
  const c = await (await fetch(BASE + base, { method: 'POST', body: JSON.stringify({ name: 'Аватарки', isPublic: false, maxPlayers: 6 }) })).json();
  const views = async (acc, name) => {
    const w = new WebSocket(`${BASE.replace('http', 'ws')}${base}/${c.code}/ws`);
    const st = await new Promise((res) => {
      const t = setTimeout(() => res(null), 3000);
      w.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.acc && m.meId) { clearTimeout(t); res(m); } };
      w.onopen = () => w.send(JSON.stringify({ type: 'join', name, key: c.invite, password: c.password, token: 'tk' + name + Date.now(), acc }));
    });
    w.close(); return st;
  };
  const a = await views({ id: A.id, av: 3 }, 'Профиль');
  ok(a && a.acc[a.meId]?.id === A.id && a.acc[a.meId].av === 3, `${g || 'mine'}: профиль игрока в комнате`);
  const b = await views(null, 'Гость');
  ok(b && !b.acc[b.meId] && Object.values(b.acc).some((x) => x.id === A.id), `${g || 'mine'}: у гостя профиля нет, чужой виден`);
}

console.log(fails ? `\n${fails} FAIL` : '\nвсё ок');
process.exit(fails ? 1 : 0);
