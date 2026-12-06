// Проверка комнаты через настоящий сервер: вход, пароль, реконнект, кик, корона, боты, автопропуск.
// PORT=8791 node tests/server_flow.mjs
import WebSocket from 'ws';
const PORT = process.env.PORT || 8790;
const B = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const res = [];
const ok = (c, l) => { res.push((c ? 'ok   ' : 'FAIL ') + l); console.log((c ? 'ok   ' : 'FAIL ') + l); };

function client(code, token, name, extra = {}) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/rooms/${code}/ws`);
    const c = { ws, st: null, errs: [], fatal: null, toasts: [], closed: null, send: (o) => ws.readyState === 1 && ws.send(JSON.stringify(o)) };
    ws.on('message', (d) => { const s = String(d); if (s === 'pong') return; const m = JSON.parse(s); if (m.type === 'state') c.st = m; if (m.type === 'error') c.errs.push(m.text); if (m.type === 'fatal') c.fatal = m; if (m.type === 'toast') c.toasts.push(m.text); });
    ws.on('close', (code) => { c.closed = code; });
    ws.on('open', () => { c.send({ type: 'join', token, name, ...extra }); setTimeout(() => resolve(c), 300); });
  });
}
const mk = async (body) => (await fetch(B + '/api/rooms', { method: 'POST', body: JSON.stringify(body) })).json();

// 1) пароль, вход, реконнект, кик
{
  const r = await mk({ name: 'Flow', isPublic: false, password: 'qq' });
  const bad = await client(r.code, 'u-bad', 'Плохой', { password: 'no' });
  ok(bad.fatal?.code === 'password', 'неверный пароль -> fatal password');
  const host = await client(r.code, 'u-host', 'Хозяин', { password: 'qq' });
  ok(host.st?.meId && host.st.hostId === host.st.meId, 'первый вошедший - создатель');
  const b = await client(r.code, 'u-b', 'Бэ', { key: r.invite });
  ok(b.st?.players.length === 2, 'вход по ссылке-ключу без пароля');
  const b2 = await client(r.code, 'u-b', 'Бэ');
  await sleep(200);
  ok(b.fatal?.code === 'replaced' && b2.st?.meId === b.st.meId, 'повторный вход тем же токеном: старая вкладка replaced, игрок тот же');
  const c = await client(r.code, 'u-c', 'Цэ', { password: 'qq' });
  host.send({ type: 'kick', id: c.st.meId }); await sleep(300);
  ok(c.fatal?.code === 'kicked', 'кик в лобби');
  const c2 = await client(r.code, 'u-c', 'Цэ', { password: 'qq' });
  ok(c2.fatal?.code === 'kicked', 'исключённый не может вернуться');
  // реконнект в лобби в пределах GRACE: игрок остаётся
  b2.ws.close(); await sleep(1500);
  const b3 = await client(r.code, 'u-b', 'Бэ');
  ok(b3.st?.players.some((p) => p.id === b.st.meId), 'реконнект в лобби: игрок на месте');
  for (const x of [host, b3, bad, b, b2, c, c2]) try { x.ws.close(); } catch {}
}

// 2) тестировщик: корона не уходит виртуальному игроку
{
  const r = await mk({ name: 'Crown', isPublic: false });
  const host = await client(r.code, 'h-1', 'Хозяин');
  host.send({ type: 'settings', testMode: true, mode: 'deep', turnTime: 0 });
  host.send({ type: 'addBot' }); host.send({ type: 'addBot' }); await sleep(300);
  const h2 = await client(r.code, 'h-2', 'Второй');
  host.send({ type: 'leave' }); await sleep(800);
  const hid = h2.st?.hostId;
  const hp = h2.st?.players.find((p) => p.id === hid);
  ok(hp && !hp.virtual && hid === h2.st.meId, `корона после ухода создателя у живого (${hp?.name})`);
  for (const x of [host, h2]) try { x.ws.close(); } catch {}
}

// 3) режим тестировщика с ботами + автопропуск игрока не в сети (25 с)
{
  const r = await mk({ name: 'Auto', isPublic: false });
  const host = await client(r.code, 'a-1', 'Хозяин');
  const p2 = await client(r.code, 'a-2', 'Уходящий');
  host.send({ type: 'settings', testMode: true, mode: 'deep', turnTime: 0 });
  host.send({ type: 'addBot' }); await sleep(300);
  host.send({ type: 'start' }); await sleep(500);
  ok(host.st?.phase === 'playing', 'старт с ботом');
  const p2id = p2.st.meId;
  p2.ws.close();
  // создатель пасует в свой ход, бот ходит сам (ctrl host -> ставим bot)
  host.send({ type: 'botCtrl', id: 'all', ctrl: 'bot' });
  let autoSeen = false, t0 = Date.now();
  while (Date.now() - t0 < 70000 && host.st.phase === 'playing') {
    if (host.st.turn === host.st.meId) host.send({ type: 'discard', cardId: host.st.hand[0].id });
    if (host.st.turn === p2id) { const w = Date.now(); while (host.st.turn === p2id && Date.now() - w < 40000) await sleep(300); autoSeen = host.st.turn !== p2id; ok(autoSeen, `ход игрока не в сети пропущен автоматически за ${((Date.now() - w) / 1000).toFixed(0)} с`); break; }
    await sleep(300);
  }
  if (!autoSeen && host.st.phase === 'playing') ok(false, 'автопропуск не проверен');
  // кик игрока не в сети во время игры
  host.send({ type: 'kick', id: p2id }); await sleep(500);
  ok(!host.st.players.some((p) => p.id === p2id) && host.st.players.some((p) => p.id === host.st.turn), 'кик игрока не в сети во время игры, ход у существующего');
  // доиграть раунд
  t0 = Date.now();
  while (Date.now() - t0 < 120000 && host.st.phase === 'playing') { if (host.st.turn === host.st.meId && host.st.hand[0]) host.send({ type: 'discard', cardId: host.st.hand[0].id }); await sleep(300); }
  console.log("   deck", host.st.deck, "turn me?", host.st.turn === host.st.meId, "hand", host.st.hand.length, "players", host.st.players.map((p) => p.name + ":" + (p.ctrl || "-") + ":" + p.online).join(" "), "closed", host.closed);
  ok(host.st.phase === 'roundEnd', 'раунд с ботами закончился: ' + host.st.phase + ' ' + (host.st.result?.winner || ''));
  host.send({ type: 'toLobby' }); await sleep(300);
  ok(host.st.phase === 'lobby' && !host.st.stealOffer, 'в лобби');
  ok(host.errs.filter((e) => !/не ваш ход|Нет такой карты/.test(e)).length === 0, 'ошибки: ' + JSON.stringify(host.errs.slice(0, 5)));
  try { host.ws.close(); } catch {}
}
const f = res.filter((x) => x.startsWith('FAIL')).length;
console.log(f ? `\nПРОВАЛОВ: ${f}` : '\nВсё чисто.');
process.exit(f ? 1 : 0);
