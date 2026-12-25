// Monochrome: клиент. Главная -> лобби -> партия. Сервер: /api/mono/...
import { profile, nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive } from '../shared/net.js';
import { keepTyping, typingNow } from '../shared/typing.js';
import { accJoin, pAv, playerMenus } from '../shared/players.js';
import { face, cardName, SKINS } from './skins.js';

const ls = {
  get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $app = document.getElementById('app');
const q = (s) => document.querySelector(s);
function token() {
  let t = ls.get('gm_token');
  if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('gm_token', t); }
  return t;
}
function toast(text, err = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (err ? ' err' : '');
  el.textContent = text;
  const box = q('#toasts');
  while (box.children.length >= 3) box.firstChild.remove();
  box.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2600);
}

const S = { name: nickFor('gm_name'), view: 'home', pub: true, g: null, ws: null, code: null, key: '', password: '', retry: 0, pend: null, fatal: false, seenLog: 0, endShown: false };
const sname = (id) => cardName(S.g?.skin, id);
const portraitSvg = (id, cls, crop) => face(S.g?.skin, id, cls, crop);
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name ?? 'кто-то';
const me = () => S.g?.players.find((p) => p.id === S.g.meId);
const amHost = () => S.g && S.g.hostId === S.g.meId;

const RULES = `<ol>
  <li>На поле подозреваемые. Каждый игрок тайно «носит» одного из них, это его личность. Кто чья, никто не знает.</li>
  <li>За ход одно действие: <b>сдвинуть</b> ряд или колонку на клетку (стрелки по краям), <b>допросить</b> любого живого или <b>убить</b> соседа своей личности (включая диагональ).</li>
  <li>Допрос: каждый, чья личность стоит на этой клетке или рядом с ней, отвечает «да». Ответы видят все, соврать нельзя. Ты тоже отвечаешь. Допрашивать можно только соседей своей личности, если в настройках комнаты не выбран допрос любого.</li>
  <li>Убил чужую личность: тебе очко, всем видно, кого задел, а он тайно получает новую личность. Напал на постороннего: он не умирает, очков нет, ход потрачен. Зато все узнают, что это не игрок.</li>
  <li>Трупы остаются на поле, их тоже можно двигать. Сразу отменить чужой сдвиг нельзя.</li>
  <li>Кто первым наберёт нужное число убийств (обычно 3), тот победил.</li>
</ol>`;

// ---------- главная ----------
async function renderHome() {
  S.view = 'home';
  document.body.classList.remove('in-game');
  document.title = 'Monochrome';
  $app.innerHTML = `<div class="wrap">
    <a class="back" href="/">← все игры</a>
    <div><h1 class="title">Monochrome</h1><p class="lead">Вычисли, кто есть кто, и убери их первым.</p></div>
    <div class="box light">
      <label class="f">Ник<input class="in" id="nm" maxlength="20" value="${esc(S.name)}" placeholder="Как тебя звать"></label>
    </div>
    <div class="box light">
      <h2>Новая комната</h2>
      <label class="f">Название<input class="in" id="rn" maxlength="30" placeholder="Дело ${esc(S.name || 'без названия')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="${S.pub ? 'on' : ''}">Открытая</button><button data-v="0" class="${S.pub ? '' : 'on'}">По коду</button></div>
      <div class="row">
        <label class="f">Пароль<input class="in" id="rp" maxlength="64" placeholder="не нужен"></label>
        <label class="f" style="flex:0 0 90px">Мест<select class="in" id="rm">${[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${n === 10 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      </div>
      <button class="btn solid" id="create">Создать</button>
    </div>
    <div class="box light">
      <h2>Войти по коду</h2>
      <div class="row"><input class="in" id="jc" maxlength="5" placeholder="A7K2P" autocapitalize="characters" autocomplete="off" style="letter-spacing:.2em"><button class="btn solid" id="join" style="flex:0 0 90px">Войти</button></div>
    </div>
    <div class="box"><h2>Комнаты</h2><div class="rooms" id="rooms"><p class="note">Загружаю…</p></div></div>
    <details class="box rules"><summary>Правила</summary>${RULES}</details>
    ${profile()?.admin ? '<a class="btn" href="/mono/stats" style="text-align:center;text-decoration:none">Статистика</a>' : ''}
  </div>`;
  const nm = q('#nm');
  nm.oninput = () => { S.name = nm.value.trim(); ls.set('gm_name', S.name); };
  mountName(nm);
  document.querySelectorAll('#vis button').forEach((b) => b.onclick = () => { S.pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); });
  friendsToggle(document.getElementById('create'));
  q('#create').onclick = createRoom;
  const jc = q('#jc');
  jc.oninput = () => { jc.value = jc.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  q('#join').onclick = () => { if (needName()) return; if (jc.value.length === 5) enterRoom(jc.value); };
  loadRooms();
}
function needName() {
  if (S.name) return false;
  toast('Сначала напиши ник', true); q('#nm')?.focus(); return true;
}
async function loadRooms() {
  let list = [];
  try { list = await (await fetch('/api/mono/rooms')).json(); } catch {}
  const el = q('#rooms');
  if (!el) return;
  if (!list.length) { el.innerHTML = '<p class="note">Пока пусто. Создай комнату и позови своих.</p>'; return; }
  el.innerHTML = list.map((r) => `<button class="room" data-c="${r.code}"><span>${esc(r.name)}${r.locked ? ' (пароль)' : ''}</span><small>${r.players}/${r.max}${r.phase !== 'lobby' ? ', идёт' : ''}</small></button>`).join('');
  el.querySelectorAll('.room').forEach((b) => b.onclick = () => { if (!needName()) enterRoom(b.dataset.c); });
}
async function createRoom() {
  if (needName()) return;
  const body = { name: q('#rn').value || `Дело ${S.name}`, isPublic: S.pub, password: q('#rp').value, maxPlayers: +q('#rm').value };
  try {
    const r = await (await fetch('/api/mono/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json();
    enterRoom(r.code, { key: r.invite });
  } catch { toast('Не получилось создать комнату', true); }
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key || ls.get('mono_key_' + code) || ''; S.password = password; S.fatal = false; S.g = null; S.pend = null; S.endShown = false; S.seenLog = 0;
  if (S.key) ls.set('mono_key_' + code, S.key);
  S.view = 'room';
  history.replaceState(null, '', `/mono?room=${code}`);
  $app.innerHTML = `<div class="wrap"><p class="note">Подключаюсь к ${code}…</p></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  clearInterval(S.ping);
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/mono/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => {
    S.retry = 0;
    ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, acc: accJoin() }));
    S.ping = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, 20000);
  };
  ws.onmessage = (ev) => { if (ev.data === 'pong') return; let m; try { m = JSON.parse(ev.data); } catch { return; } onMsg(m); };
  ws.onclose = (ev) => {
    if (S.ws !== ws || S.fatal || S.view !== 'room') return;
    if ([4001, 4002, 4003, 4004, 4005, 4404].includes(ev.code)) return;
    setTimeout(() => { if (S.view === 'room' && S.ws === ws) connect(); }, Math.min(8000, 500 * 2 ** S.retry++));
  };
}
const send = (o) => { if (S.ws?.readyState === 1) S.ws.send(JSON.stringify(o)); else toast('Нет связи, переподключаюсь…', true); };
keepAlive({ ws: () => S.ws, active: () => S.view === 'room' && !S.fatal, reconnect: connect }); // телефон: вернулся из другого приложения - переподключаемся

function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { const pw = prompt('Пароль комнаты'); if (pw) { S.fatal = false; S.password = pw; connect(); return; } }
    toast(m.text, true); goHome(); return;
  }
  if (m.type === 'error') { toast(m.text, true); return; }
  if (m.type === 'newIdentity') { toast(`Тебя убили. Теперь ты ${sname(m.identity)}.`); return; }
  if (m.type !== 'state') return;
  const prev = S.g;
  S.g = m;
  entered('mono', S.code);
  if (m.phase === 'end' && prev && prev.phase !== 'end' && m.players?.some((p) => p.id === m.meId)) played('mono', m.winner === m.meId);
  if (m.phase === 'lobby') { S.endShown = false; q('#chatdlg')?.closest('.ov')?.remove(); keepTyping(renderLobby); return; }
  if (!prev || prev.phase === 'lobby') S.seenChat = lastChatTs();
  if (prev?.phase !== m.phase) { S.pend = null; S.seenLog = 0; }
  announce(prev);
  keepTyping(renderGame);
  updChat();
  if (m.phase === 'end' && !S.endShown) { S.endShown = true; setTimeout(showEnd, 900); }
}
function goHome() {
  S.view = 'home'; S.g = null; clearInterval(S.ping);
  try { S.ws?.close(); } catch {}
  history.replaceState(null, '', '/mono');
  q('.ov')?.remove();
  renderHome();
}

// ---------- лобби ----------
function renderLobby() {
  const g = S.g;
  document.body.classList.remove('in-game');
  document.title = `${g.room.name} · Monochrome`;
  const link = `${location.origin}/mono?room=${g.room.code}${g.room.invite ? '&key=' + g.room.invite : ''}`;
  const host = amHost();
  $app.innerHTML = `<div class="wrap">
    <div class="row" style="align-items:center"><button class="btn" id="leave" style="flex:0 0 auto">← Выйти</button><span class="note" style="text-align:right">${g.room.isPublic ? 'открытая' : 'по коду'}</span></div>
    <div class="box light">
      <h2>${esc(g.room.name)}</h2>
      <div class="row" style="align-items:center"><span class="code">${g.room.code}</span><button class="btn" id="copy" style="flex:0 0 auto">Скопировать ссылку</button></div>
      <div class="link">${esc(link)}</div>
    </div>
    <div class="box light">
      <h2>Игроки ${g.players.length} из ${g.room.max}</h2>
      <ul class="crew">${g.players.map((p) => `<li><span class="dot ${p.online ? 'on' : ''}"></span>${pAv(p.name, g.acc?.[p.id], 26, { pid: p.id, cls: 'mr' })}${esc(p.name)}${p.id === g.hostId ? ' (главный)' : ''}${p.virtual ? ' (бот)' : ''}
        ${p.id === g.meId ? '<span class="me">это ты</span>' : host ? `<button class="x" data-k="${p.id}">${p.virtual ? 'убрать' : 'выгнать'}</button>` : ''}</li>`).join('')}</ul>
      <label class="f">Ход<div class="seg" id="tt">${[0, 30, 60, 90].map((t) => `<button data-t="${t}" class="${g.turnTime === t ? 'on' : ''}" ${host ? '' : 'disabled'}>${t ? t + ' с' : 'без'}</button>`).join('')}</div></label>
      <label class="f">Допрос<div class="seg" id="am">${[['near', 'только соседей'], ['any', 'любого']].map(([v, t]) => `<button data-a="${v}" class="${g.askMode === v ? 'on' : ''}" ${host ? '' : 'disabled'}>${t}</button>`).join('')}</div></label>
      <label class="f">Набор карточек<div class="seg" id="sk">${SKINS.map(([v, t]) => `<button data-s="${v}" class="${(g.skin || 'ink') === v ? 'on' : ''}" ${host ? '' : 'disabled'}>${t}</button>`).join('')}</div></label>
      ${g.skin === 'bugs' ? '<a class="note" href="/mono/bugs.html" target="_blank">Откуда жуки (авторы фото)</a>' : ''}
      <label class="f">Убийств для победы<div class="seg" id="kw">${[2, 3, 4, 5].map((k) => `<button data-k="${k}" class="${g.killsToWin === k ? 'on' : ''}" ${host ? '' : 'disabled'}>${k}</button>`).join('')}</div></label>
      ${host ? `<label class="note" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="tm" ${g.testMode ? 'checked' : ''}> Режим тестировщика (боты)</label>
        ${g.testMode ? '<button class="btn" id="bot">+ бот</button>' : ''}
        <button class="btn solid" id="start" ${g.players.length < 2 ? 'disabled' : ''}>${g.players.length < 2 ? 'Нужно хотя бы 2 игрока' : 'Начать'}</button>`
      : '<p class="note">Ждём, пока главный начнёт.</p>'}
    </div>
    <div class="box light"><h2>Чат</h2><div class="chat" id="chat">${chatHtml()}</div>
      <div class="row"><input class="in" id="ci" maxlength="200" placeholder="Сообщение"><button class="btn solid" id="cs" style="flex:0 0 auto">→</button></div></div>
    <details class="box rules"><summary>Правила</summary>${RULES}</details>
  </div>`;
  q('#leave').onclick = () => { send({ type: 'leave' }); goHome(); };
  q('#copy').onclick = () => { navigator.clipboard?.writeText(link).then(() => toast('Ссылка скопирована')); };
  document.querySelectorAll('.crew .x').forEach((b) => b.onclick = () => {
    const p = g.players.find((x) => x.id === b.dataset.k);
    send(p?.virtual ? { type: 'removeBot', id: p.id } : { type: 'kick', id: b.dataset.k });
  });
  document.querySelectorAll('#tt button').forEach((b) => b.onclick = () => send({ type: 'settings', turnTime: +b.dataset.t }));
  document.querySelectorAll('#am button').forEach((b) => b.onclick = () => send({ type: 'settings', askMode: b.dataset.a }));
  document.querySelectorAll('#sk button').forEach((b) => b.onclick = () => send({ type: 'settings', skin: b.dataset.s }));
  document.querySelectorAll('#kw button').forEach((b) => b.onclick = () => send({ type: 'settings', killsToWin: +b.dataset.k }));
  if (q('#tm')) q('#tm').onchange = (e) => send({ type: 'settings', testMode: e.target.checked });
  if (q('#bot')) q('#bot').onclick = () => send({ type: 'addBot' });
  if (q('#start')) q('#start').onclick = () => send({ type: 'start' });
  bindChat();
}
function chatHtml() {
  return (S.g.chat || []).map((c) => c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div><b>${esc(c.from)}:</b> ${esc(c.text)}</div>`).join('') || '<div class="sys">Тут пока тихо.</div>';
}
function bindChat() {
  const ci = q('#ci');
  const go = () => { if (ci.value.trim()) { send({ type: 'chat', text: ci.value }); ci.value = ''; } };
  q('#cs').onclick = go; q('#cs').onpointerdown = (e) => e.preventDefault(); ci.enterKeyHint = 'send';
  ci.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  const ch = q('#chat'); ch.scrollTop = ch.scrollHeight;
}

// ---------- партия ----------
function lastEvent() {
  const log = S.g.log || [];
  for (let i = log.length - 1; i >= 0; i--) if (['shift', 'ask', 'kill', 'pass'].includes(log[i].type)) return log[i];
  return null;
}
function eventText(e) {
  if (!e) return 'Партия началась.';
  const by = `<b>${esc(pname(e.by))}</b>`;
  if (e.type === 'pass') return `${by} пропускает ход`;
  if (e.type === 'shift') return `${by} сдвигает ${e.axis === 'row' ? `ряд ${e.index + 1} ${e.dir > 0 ? 'вправо' : 'влево'}` : `колонку ${e.index + 1} ${e.dir > 0 ? 'вниз' : 'вверх'}`}`;
  if (e.type === 'ask') return `${by} допрашивает ${esc(sname(e.target))}: ${e.yes.length ? 'рядом ' + e.yes.map((id) => `<b>${esc(pname(id))}</b>`).join(', ') : 'рядом никого'}`;
  if (e.type === 'kill') return e.victim ? `${by} убивает ${esc(sname(e.target))}. Это был <b>${esc(pname(e.victim))}</b>!` : `${by} нападает на ${esc(sname(e.target))}. Мимо, это не игрок.`;
  return '';
}
// всплывашки о новых событиях
function announce(prev) {
  const log = S.g.log || [];
  const last = log.at(-1)?.n || 0;
  if (!prev || prev.phase !== 'playing') { S.seenLog = last; return; }
  for (const e of log) {
    if (e.n <= S.seenLog) continue;
    if (e.type === 'kill' && e.victim && e.by !== S.g.meId && e.victim !== S.g.meId) toast(`${pname(e.by)} убил ${pname(e.victim)}`);
    if (e.type === 'kill' && e.victim && e.by === S.g.meId) toast(`Попал! Это был ${pname(e.victim)}`);
  }
  S.seenLog = last;
}

function renderGame() {
  const g = S.g;
  document.body.classList.add('in-game');
  const my = me();
  const myTurn = g.phase === 'playing' && g.players[g.turn]?.id === g.meId;
  document.title = (myTurn ? '● Твой ход · ' : '') + 'Monochrome';
  const rows = g.grid.length, cols = g.grid[0].length;
  const e = lastEvent();
  const askCells = new Set(e?.type === 'ask' ? e.cells : []);
  const nearMe = new Set();
  if (my?.identity != null) {
    const pos = findPos(g.grid, my.identity);
    if (pos) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const c = g.grid[pos[0] + dr]?.[pos[1] + dc]; if (c) nearMe.add(c.id); }
  }
  const pend = S.pend;
  const cur = g.players[g.turn];
  const left = g.turnDeadline ? Math.max(0, Math.round((g.turnDeadline - Date.now()) / 1000)) : null;
  const status = g.phase === 'end' ? `Победил ${esc(pname(g.winner))}` : myTurn ? `Твой ход${left != null ? ` · ${left} с` : ''}` : `Ходит ${esc(cur?.name)}${left != null ? ` · ${left} с` : ''}`;

  // поле с стрелками
  const arrow = (axis, index, dir, label) => {
    const ls_ = g.lastShift;
    const blocked = ls_ && ls_.axis === axis && ls_.index === index && ls_.dir === -dir;
    const on = pend?.kind === 'shift' && pend.axis === axis && pend.index === index && pend.dir === dir;
    return `<button class="arr ${on ? 'pend' : ''}" data-ax="${axis}" data-i="${index}" data-d="${dir}" ${!myTurn || blocked ? 'disabled' : ''}>${label}</button>`;
  };
  const cells = [];
  cells.push('<span></span>');
  for (let c = 0; c < cols; c++) cells.push(arrow('col', c, -1, '▲'));
  cells.push('<span></span>');
  for (let r = 0; r < rows; r++) {
    cells.push(arrow('row', r, -1, '◀'));
    for (let c = 0; c < cols; c++) {
      const cell = g.grid[r][c];
      const cls = ['cell'];
      if (cell.dead) cls.push('dead');
      if (cell.id === my?.identity) cls.push('mine');
      else if (nearMe.has(cell.id) && myTurn) cls.push('near');
      if (askCells.has(cell.id)) cls.push('ask');
      if (e?.type === 'ask' && e.target === cell.id) cls.push('ask-t');
      if (pend?.kind === 'cell' && pend.id === cell.id) cls.push('sel');
      if (pend?.kind === 'shift' && ((pend.axis === 'row' && pend.index === r) || (pend.axis === 'col' && pend.index === c))) cls.push('shiftrow');
      cells.push(`<button class="${cls.join(' ')}" data-id="${cell.id}">${portraitSvg(cell.id, '', true)}<span class="nm">${esc(sname(cell.id))}</span></button>`);
    }
    cells.push(arrow('row', r, 1, '▶'));
  }
  cells.push('<span></span>');
  for (let c = 0; c < cols; c++) cells.push(arrow('col', c, 1, '▼'));
  cells.push('<span></span>');

  // нижняя панель
  let acts;
  if (g.phase === 'end') acts = `<button class="btn solid" id="res">Итоги</button>`;
  else if (!myTurn) acts = `<div class="me-card">${my?.identity != null ? portraitSvg(my.identity) : ''}<div>Ты: <b>${esc(sname(my?.identity))}</b><small>Тапни подозреваемого или стрелку, когда будет твой ход</small></div></div>`;
  else if (pend?.kind === 'shift') acts = `<div class="acts"><button class="btn solid" id="ok">Сдвинуть ${pend.axis === 'row' ? 'ряд' : 'колонку'} ${pend.axis === 'row' ? (pend.dir > 0 ? '▶' : '◀') : (pend.dir > 0 ? '▼' : '▲')}</button><button class="btn" id="no">Отмена</button></div>`;
  else if (pend?.kind === 'cell') {
    const cell = g.grid.flat().find((x) => x.id === pend.id);
    const canKill = cell && !cell.dead && cell.id !== my.identity && nearMe.has(cell.id);
    acts = `<div class="last">${esc(sname(pend.id))}</div><div class="acts"><button class="btn" id="ask" ${cell?.dead || (g.askMode !== 'any' && !canKill) ? 'disabled' : ''}>Допросить</button><button class="btn solid" id="kill" ${canKill ? '' : 'disabled'}>Убить</button><button class="btn" id="no" style="flex:0 0 70px">✕</button></div>`;
  } else acts = `<div class="me-card">${portraitSvg(my.identity)}<div>Ты: <b>${esc(sname(my.identity))}</b><small>Выбери подозреваемого или стрелку сдвига</small></div></div>`;

  $app.innerHTML = `<div class="game">
    <div class="top"><button class="ib" id="exit" aria-label="Выйти">←</button><span class="nm">${esc(g.room.name)}</span><button class="ib wide" id="chatb" aria-label="Чат">${chatLabel()}</button><button class="ib" id="log" aria-label="Журнал">≡</button><button class="ib" id="help" aria-label="Правила">?</button></div>
    <div class="ppl">${g.players.map((p, i) => `<div class="pc ${i === g.turn && g.phase === 'playing' ? 'turn' : ''} ${p.online ? '' : 'off'}">${pAv(p.name, g.acc?.[p.id], 20, { pid: p.id, cls: 'mr' })}${esc(p.name)}${p.id === g.meId ? ' (ты)' : ''}<div class="k">${'●'.repeat(p.kills)}${'○'.repeat(Math.max(0, g.killsToWin - p.kills))}</div></div>`).join('')}</div>
    <div class="status ${myTurn ? 'mine' : ''}">${status}</div>
    <div class="field" id="field"><div class="board" id="board">${cells.join('')}</div></div>
    <div class="tray"><div class="last">${eventText(e)}</div>${acts}</div>
  </div>`;
  fitBoard(rows, cols);

  q('#exit').onclick = () => { if (g.phase !== 'playing' || confirm('Выйти из партии? Вернуться можно по той же ссылке.')) { send({ type: 'leave' }); goHome(); } };
  q('#help').onclick = () => dialog(`<h2>Правила</h2>${RULES}<button class="btn solid" data-close>Понятно</button>`);
  q('#log').onclick = showLog;
  q('#chatb').onclick = showChat;
  if (q('#res')) q('#res').onclick = showEnd;
  if (myTurn) {
    document.querySelectorAll('.arr').forEach((b) => b.onclick = () => {
      if (b.disabled) return;
      S.pend = { kind: 'shift', axis: b.dataset.ax, index: +b.dataset.i, dir: +b.dataset.d };
      renderGame();
    });
    document.querySelectorAll('.cell').forEach((b) => b.onclick = () => { S.pend = { kind: 'cell', id: +b.dataset.id }; renderGame(); });
    if (q('#no')) q('#no').onclick = () => { S.pend = null; renderGame(); };
    if (q('#ok')) q('#ok').onclick = () => { const p = S.pend; S.pend = null; send({ type: 'shift', axis: p.axis, index: p.index, dir: p.dir }); };
    if (q('#ask')) q('#ask').onclick = () => { const id = S.pend.id; S.pend = null; send({ type: 'ask', target: id }); };
    if (q('#kill')) q('#kill').onclick = () => { const id = S.pend.id; S.pend = null; send({ type: 'kill', target: id }); };
  }
}
function findPos(grid, id) {
  for (let r = 0; r < grid.length; r++) for (let c = 0; c < grid[r].length; c++) if (grid[r][c].id === id) return [r, c];
  return null;
}
function fitBoard(rows, cols) {
  const f = q('#field'), b = q('#board');
  if (!f || !b) return;
  const A = 20, gap = 2;
  const w = f.clientWidth - 8, h = f.clientHeight - 8;
  const size = Math.max(28, Math.min(84, Math.floor(Math.min((w - 2 * A - (cols + 1) * gap) / cols, (h - 2 * A - (rows + 1) * gap) / rows))));
  b.style.gridTemplateColumns = `${A}px repeat(${cols}, ${size}px) ${A}px`;
  b.style.gridTemplateRows = `${A}px repeat(${rows}, ${size}px) ${A}px`;
  b.querySelectorAll('.nm').forEach((n) => { n.style.display = size < 40 ? 'none' : ''; });
}
window.addEventListener('resize', () => { if (S.view === 'room' && S.g && S.g.phase !== 'lobby' && !typingNow()) renderGame(); }); // клавиатура телефона - тоже resize
setInterval(() => { if (S.view === 'room' && S.g?.phase === 'playing' && S.g.turnDeadline && !q('.ov')) { const st = q('.status'); if (st) { const my = S.g.players[S.g.turn]?.id === S.g.meId; const left = Math.max(0, Math.round((S.g.turnDeadline - Date.now()) / 1000)); st.textContent = my ? `Твой ход · ${left} с` : `Ходит ${S.g.players[S.g.turn]?.name} · ${left} с`; } } }, 1000);

function dialog(html) {
  q('.ov')?.remove();
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.innerHTML = `<div class="dlg">${html}</div>`;
  ov.onclick = (e) => { if (e.target === ov || e.target.hasAttribute('data-close')) ov.remove(); };
  document.body.appendChild(ov);
  return ov;
}
// чат во время партии: окно поверх поля, непрочитанные на кнопке
const lastChatTs = () => Math.max(0, ...(S.g?.chat || []).map((c) => c.ts || 0));
function chatLabel() { const n = (S.g?.chat || []).filter((c) => !c.sys && c.ts > (S.seenChat || 0) && c.pid !== S.g.meId).length; return n > 0 && !q('#chatdlg') ? `Чат ${n}` : 'Чат'; }
function showChat() {
  dialog(`<h2>Чат</h2><div class="chat big" id="chat">${chatHtml()}</div>
    <div class="row" id="chatdlg"><input class="in" id="ci" maxlength="200" placeholder="Сообщение"><button class="btn solid" id="cs" style="flex:0 0 auto">→</button></div>
    <button class="btn solid" data-close>Закрыть</button>`);
  S.seenChat = lastChatTs();
  const b = q('#chatb'); if (b) b.textContent = 'Чат';
  bindChat();
}
function updChat() {
  const ch = q('#chatdlg') && q('#chat');
  if (ch) { const end = ch.scrollTop + ch.clientHeight >= ch.scrollHeight - 30; ch.innerHTML = chatHtml(); if (end) ch.scrollTop = ch.scrollHeight; S.seenChat = lastChatTs(); }
  const b = q('#chatb'); if (b) b.textContent = chatLabel();
}
function showLog() {
  const items = (S.g.log || []).filter((e) => ['shift', 'ask', 'kill', 'pass'].includes(e.type)).slice(-40).reverse();
  dialog(`<h2>Журнал</h2><div class="logl">${items.map((e) => `<div>${eventText(e)}</div>`).join('') || 'Пока ничего.'}</div><button class="btn solid" data-close>Закрыть</button>`);
}
function showEnd() {
  const g = S.g;
  if (g.phase !== 'end') return;
  const won = g.winner === g.meId;
  const ov = dialog(`<h2>${won ? 'Ты победил' : `Победил ${esc(pname(g.winner))}`}</h2>
    <p class="note">Кто кем был в конце:</p>
    <div class="reveal">${g.players.map((p) => `<div>${p.identity != null ? portraitSvg(p.identity) : ''}<span>${pAv(p.name, g.acc?.[p.id], 20, { pid: p.id, cls: 'mr' })}<b>${esc(p.name)}</b><br>${esc(sname(p.identity))}, убийств ${p.kills}</span></div>`).join('')}</div>
    ${amHost() ? '<button class="btn solid" id="again">Ещё раз</button><button class="btn" id="lobby">В лобби</button>' : '<p class="note">Новую партию запускает главный.</p>'}
    <button class="btn" data-close>Посмотреть поле</button>`);
  if (ov.querySelector('#again')) ov.querySelector('#again').onclick = () => { ov.remove(); send({ type: 'restart' }); };
  if (ov.querySelector('#lobby')) ov.querySelector('#lobby').onclick = () => { ov.remove(); send({ type: 'toLobby' }); };
}

// ---------- старт ----------
const params = new URLSearchParams(location.search);
const startCode = (params.get('room') || '').toUpperCase();
if (startCode && S.name) enterRoom(startCode, { key: params.get('key') || '' });
else { renderHome(); if (startCode) { const jc = q('#jc'); jc.value = startCode; if (params.get('key')) ls.set('mono_key_' + startCode, params.get('key')); toast('Напиши ник и нажми «Войти»'); } }

// общий профиль: ник поменяли (здесь или на другом устройстве) - обновить главную
onProfile((p) => { if (p) S.name = p.nick; if (S.view === 'home') renderHome(); });

// аватарка игрока открывает меню: профиль, в друзья
playerMenus((pid) => { const p = S.g?.players.find((x) => x.id === pid); return p ? { name: p.name, acc: S.g.acc?.[pid] } : null; });
