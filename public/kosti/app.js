import { nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { accJoin, pAv, playerMenus } from '../shared/players.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const token = () => { let t = ls.get('kosti_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('kosti_token', t); } return t; };
const S = { name: nickFor('kosti_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, seenChat: 0, drawer: null, bn: 1, bf: 2, cup: false };
const PCOL = ['#e0574a', '#4f8fe0', '#e8a33a', '#5fb87a', '#b07ad8', '#e07bb0'];

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; const close = () => (r.innerHTML = ''); r.querySelector('.ov').onclick = (e) => { if (e.target.classList.contains('ov')) close(); }; mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd col"><p style="margin:0">${text}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="pri" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }

const RULES = `<ul class="rules">
  <li>У каждого 5 кубиков под стаканом. Свои видишь, чужие нет. <b>Единица - джокер</b>: считается за любое число.</li>
  <li><b>Ставка</b> - «на столе минимум N кубиков с числом X» (считая все кубики всех игроков). Ходят по кругу.</li>
  <li>На свой ход: <b>повысить</b> (больше штук при любом числе или столько же штук с большим числом) или сказать <b>«Не верю!»</b>.</li>
  <li><b>На единицы</b> можно уйти, разделив количество пополам (вверх): после «6 троек» - «3 единицы». Обратно с единиц - минимум вдвое больше плюс один: после «3 единиц» - «7 пятёрок».</li>
  <li><b>«Не верю!»</b>: все открывают кубики. Ставка не сбылась - кубик теряет тот, кто её сделал. Сбылась - теряет сказавший «Не верю!». Проигравший начинает следующий раунд.</li>
  <li><b>«Ровно!»</b> (если включено): угадал точно - получаешь кубик обратно (не больше 5), нет - теряешь кубик.</li>
  <li><b>«Последний кубик»</b> (если включено): когда у игрока впервые остаётся 1 кубик, следующий раунд особый: единицы не джокеры, а число в ставке менять нельзя, только количество.</li>
  <li>Без кубиков - выбыл. Последний с кубиками победил.</li>
</ul>`;

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/kosti/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  const rooms = S.rooms.rooms || S.rooms;
  el.innerHTML = rooms.length ? rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max} · <span class="code" style="letter-spacing:1px">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm pri" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
const pip = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[26, 26], [50, 50], [74, 74]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]], 6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]] };
// кубик SVG; cls: hit (подсвечен), dim, joker, hid (рубашка)
function die(v, sz = 40, cls = '') {
  if (cls.includes('hid')) return `<svg class="die hid" width="${sz}" height="${sz}" viewBox="0 0 100 100"><rect x="4" y="4" width="92" height="92" rx="20"/><path d="M34 38q0-12 16-12t16 12q0 9-12 13v8M50 72v2" fill="none"/></svg>`;
  return `<svg class="die ${cls}" width="${sz}" height="${sz}" viewBox="0 0 100 100"><rect x="4" y="4" width="92" height="92" rx="20"/>${(pip[v] || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${v === 1 ? 14 : 9.5}"/>`).join('')}</svg>`;
}
const HERO = (sub) => `<div class="hero"><div class="herodice">${die(5, 64)}${die(1, 64, 'joker')}${die(3, 64)}</div><h1>Лживые кости</h1><p>${sub}</p></div>`;
function renderHome() {
  S.view = 'home';
  $app.innerHTML = `<div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    ${HERO('Кубики под стаканом. Ставь вслепую, блефуй и лови соседа на «Не верю!».')}
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="18" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Кости ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[2, 3, 4, 5, 6].map((n) => `<option ${n === 6 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="pri" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="pri" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('kosti_name', S.name); };
  mountName(document.getElementById('nm'));
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Кости ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value };
    try { const j = await (await fetch('/api/kosti/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('kosti_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await getJSON('/api/kosti/rooms/' + code); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('kosti_key_' + code);
  if (!S.name) return nameGate(info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('kosti_in_' + code)) {
    return modal(`<div class="bd col"><h2>Пароль комнаты</h2><input id="pw" type="password"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="pri" id="ok">Войти</button></div></div>`, (r, close) => {
      r.querySelector('#c').onclick = () => { close(); renderHome(); };
      r.querySelector('#ok').onclick = () => { const pw = r.querySelector('#pw').value; close(); enterRoom(code, { password: pw }); };
    });
  }
  enterRoom(code, { key });
}
function nameGate(info, then) {
  $app.innerHTML = `<div class="page">${HERO(`Тебя зовут в комнату «${esc(info.name)}»`)}
    <form class="card col" id="nf"><label class="f">Твоё имя<input id="gn" maxlength="18" autocomplete="nickname"></label><button class="pri" type="submit">Войти</button></form></div>`;
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('kosti_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room';
  if (key) ls.set('kosti_key_' + code, key);
  history.replaceState(null, '', '/kosti?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/kosti/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => { S.retry = 0; ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, acc: accJoin() })); clearInterval(S.ping); S.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000); };
  ws.onmessage = (e) => { if (e.data === 'pong') return; onMsg(JSON.parse(e.data)); };
  ws.onclose = (e) => { if (S.ws !== ws || S.fatal || S.view !== 'room' || (e.code >= 4001 && e.code <= 4005) || e.code === 4404) return; setTimeout(() => S.view === 'room' && !S.fatal && connect(), Math.min(8000, 500 * 2 ** S.retry++)); };
}
keepAlive({ ws: () => S.ws, active: () => S.view === 'room' && !S.fatal, reconnect: connect });
const send = (o) => (S.ws?.readyState === 1 ? (S.ws.send(JSON.stringify(o)), true) : (toast('Нет соединения…', true), false));
const amHost = () => S.g && S.g.hostId === S.g.meId;
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name || '?';
const pcolor = (id) => { const i = S.g?.order ? S.g.order.indexOf(id) : S.g?.players.findIndex((p) => p.id === id); return PCOL[Math.max(0, i) % PCOL.length]; };
const isOut = (id) => !!S.g?.out?.[id];
const chatOn = () => S.g?.settings.chat !== false;
const myTurn = () => S.g?.cur === S.g?.meId;
const inGame = () => !!S.g?.order?.includes(S.g.meId);
const sleft = () => (S.g?.deadline ? Math.max(0, Math.ceil((S.g.deadline - (Date.now() + S.off)) / 1000)) : null);
const tok = (id, sz = 20, menu = true) => pAv(pname(id), S.g?.acc?.[id], sz, { pid: menu ? id : null, ring: pcolor(id) });
const live = () => S.g?.phase === 'bid' || S.g?.phase === 'reveal';

document.addEventListener('change', (e) => { if (e.target.matches?.('select, input[type=checkbox], input[type=radio]')) e.target.blur(); });
function buzz() { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(60); } catch {} }
function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); try { localStorage.removeItem('kosti_in_' + S.code); localStorage.removeItem('kosti_key_' + S.code); } catch {} S.key = ''; return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="pri" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/kosti'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type !== 'state') return;
  ls.set('kosti_in_' + S.code, '1'); if (m.room?.invite) ls.set('kosti_key_' + S.code, m.room.invite);
  entered('kosti', S.code);
  const prev = S.g;
  if (m.phase === 'end' && prev && prev.phase !== 'end' && m.order?.includes(m.meId)) played('kosti', m.result?.win === m.meId);
  S.off = m.now - Date.now();
  S.g = m;
  const stepKey = (g) => (g ? [g.phase, g.cur, g.round, g.bids?.length].join('|') : '');
  const stepChanged = stepKey(prev) !== stepKey(m);
  if (stepChanged) {
    if (m.phase === 'bid' && m.cur === m.meId) { initBid(); if (prev?.cur !== m.meId) buzz(); }
    if (m.phase === 'bid' && prev?.round !== m.round) S.cup = false;
  }
  const ae = document.activeElement;
  if (ae && ae.id === 'ci' && isWide() && m.phase !== 'lobby' && !document.querySelector('#modal .ov')) { const v = ae.value; render(); const n = document.getElementById('ci'); if (n) { n.value = v; n.focus(); } return; }
  if (!stepChanged && ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName) && ae.closest('#app, #modal')) return softUpdate();
  if (!stepChanged && document.querySelector('#modal .ov') && m.phase !== 'lobby') return softUpdate();
  render();
  if (m.phase === 'end' && prev && prev.phase !== 'end') setTimeout(showResult, 700);
}
function softUpdate() {
  const g = S.g;
  if (g.phase === 'lobby') { const ms = document.getElementById('msgs'); if (ms) { ms.innerHTML = chatHTML(g.chat); ms.scrollTop = ms.scrollHeight; } return; }
  const pl = document.getElementById('seats'); if (pl) pl.innerHTML = seatsHTML();
  const db = document.getElementById('db'); if (db && S.drawer === 'chat') { db.innerHTML = chatHTML(g.chat); db.scrollTop = db.scrollHeight; }
  const cb = document.getElementById('chatb'); if (cb) cb.textContent = chatLabel();
}
setInterval(() => { const l = sleft(); document.querySelectorAll('.tmr').forEach((t) => { if (l != null) t.textContent = l; }); }, 500);

// ---------- лобби ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); }
const link = () => `${location.origin}/kosti?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
function chatHTML(items) { return items.map((c) => (c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>`)).join(''); }
const seg = (id, opts, cur, dis) => `<div class="seg" id="${id}">${opts.map(([v, n]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}" ${dis}>${n}</button>`).join('')}</div>`;

function renderLobby() {
  const g = S.g, host = amHost(), st = g.settings, dis = host ? '' : 'disabled', n = g.players.length;
  $app.innerHTML = `<div class="page">
    <div class="row" style="margin-bottom:10px"><button class="sm ghost" id="leave">← Выйти</button><div class="grow"></div><span class="muted">${g.room.isPublic ? 'открытая' : 'приватная'}${g.room.locked ? ' · с паролем' : ''}</span></div>
    <div class="card col"><h2 style="margin:0">${esc(g.room.name)}</h2>
      <div class="row"><span class="muted">Код:</span><span class="code" style="font-size:24px">${g.room.code}</span><div class="grow"></div><button class="sm" id="cpc">Копировать</button></div>
      <div class="row"><button class="pri grow" id="share">Позвать друзей</button><button id="cpl">Ссылка</button></div></div>
    <div class="card"><h2>Игроки ${n}/${g.room.max}</h2>
      ${g.players.map((p) => `<div class="pl">${tok(p.id, 24)}<span class="dot ${p.online || p.virtual ? 'on' : ''}"></span>
        <span class="grow">${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.id === g.hostId ? ' ★' : ''}${p.virtual ? ' <span class="muted">бот</span>' : ''}</span>
        ${host && p.virtual ? `<button class="sm danger" data-rb="${p.id}">✕</button>` : host && p.id !== g.meId ? `<button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('')}
    </div>
    <div class="card col"><h2 style="margin:0">Настройки</h2>
      <div class="opt"><span>Время на ход</span>${seg('timer', [[0, 'Без'], [30, '30 с'], [60, '60 с']], st.timer, dis)}</div>
      <div class="opt"><span>«Ровно!»</span>${seg('exact', [['1', 'Включено'], ['0', 'Выключено']], st.exact ? '1' : '0', dis)}<div class="hint">Угадал точно - кубик обратно, нет - теряешь кубик.</div></div>
      <div class="opt"><span>«Последний кубик»</span>${seg('last', [['1', 'Включено'], ['0', 'Выключено']], st.last ? '1' : '0', dis)}<div class="hint">У кого впервые остался 1 кубик - особый раунд: единицы не джокеры, число не меняется.</div></div>
      <div class="opt"><span>Чат</span>${seg('chat', [['1', 'Включён'], ['0', 'Выключен']], st.chat === false ? '0' : '1', dis)}</div>
      ${host ? `<label class="ck"><input type="checkbox" id="tm" ${st.testMode ? 'checked' : ''}> Режим тестировщика (боты)</label>
        ${st.testMode ? '<button id="ab">+ Добавить бота</button>' : ''}
        <button class="pri" id="start" ${n < 2 ? 'disabled' : ''}>${n < 2 ? 'Нужно минимум 2' : 'Начать'}</button>` : '<div class="muted">Ждём, пока создатель начнёт игру…</div>'}
    </div>
    ${chatOn() ? `<div class="card col"><h2 style="margin:0">Чат</h2><div id="msgs" style="max-height:200px;overflow-y:auto">${chatHTML(g.chat)}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>` : ''}
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  const q = (id) => document.getElementById(id);
  q('leave').onclick = leave;
  q('cpc').onclick = () => copy(g.room.code); q('cpl').onclick = () => copy(link());
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Лживые кости', text: `Заходи играть! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  if (host) {
    const set = (o) => send({ type: 'settings', ...o });
    q('exact').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ exact: b.dataset.v === '1' })));
    q('last').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ last: b.dataset.v === '1' })));
    q('timer').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ timer: +b.dataset.v })));
    q('chat').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ chat: b.dataset.v === '1' })));
    q('tm').onchange = (e) => set({ testMode: e.target.checked });
    if (q('ab')) q('ab').onclick = () => send({ type: 'addBot' });
    q('start').onclick = () => send({ type: 'start' });
  }
  bindChat(); const ms = q('msgs'); if (ms) ms.scrollTop = ms.scrollHeight;
}
function bindChat() { const ci = document.getElementById('ci'); if (!ci) return; const go = () => { const t = ci.value.trim(); if (t) { send({ type: 'chat', text: t }); ci.value = ''; } }; const cs = document.getElementById('cs'); cs.onclick = go; cs.onpointerdown = (e) => e.preventDefault(); ci.enterKeyHint = 'send'; ci.onkeydown = (e) => { if (e.key === 'Enter') go(); }; }
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { modal(`<div class="bd col"><input value="${esc(t)}" readonly><button class="pri" id="ok">OK</button></div>`, (r, c) => (r.querySelector('#ok').onclick = c)); } }
function leave() {
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/kosti'); renderHome(); };
  if (S.g && live() && inGame() && !isOut(S.g.meId)) ask('Выйти из идущей игры?', go); else go();
}

// ---------- ставки (те же правила, что на сервере) ----------
const FACE = ['', 'единиц', 'двоек', 'троек', 'четвёрок', 'пятёрок', 'шестёрок'];
const FACE1 = ['', 'единица', 'двойка', 'тройка', 'четвёрка', 'пятёрка', 'шестёрка'];
const FACE2 = ['', 'единицы', 'двойки', 'тройки', 'четвёрки', 'пятёрки', 'шестёрки'];
const bidWord = (n, f) => (n % 10 === 1 && n % 100 !== 11 ? FACE1[f] : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? FACE2[f] : FACE[f]);
const bidText = (b) => `${b.n} ${bidWord(b.n, b.f)}`;
function validBid(prev, n, f) {
  const g = S.g; if (n < 1 || f < 1 || f > 6 || n > g.total) return false;
  if (!prev) return true;
  if (g.pal) return f === prev.f && n > prev.n;
  if (prev.f !== 1 && f !== 1) return n > prev.n || (n === prev.n && f > prev.f);
  if (prev.f !== 1 && f === 1) return n >= Math.ceil(prev.n / 2);
  if (prev.f === 1 && f === 1) return n > prev.n;
  return n >= 2 * prev.n + 1;
}
const minN = (f) => { for (let n = 1; n <= S.g.total; n++) if (validBid(S.g.bid, n, f)) return n; return null; };
function initBid() {
  const g = S.g, mine = g.myDice || [];
  let f = g.bid ? g.bid.f : [2, 3, 4, 5, 6].sort((a, b) => mine.filter((d) => d === b).length - mine.filter((d) => d === a).length)[0];
  if (minN(f) == null) f = [2, 3, 4, 5, 6, 1].find((x) => minN(x) != null) || f;
  S.bf = f; S.bn = minN(f) || 1;
}
const isWide = () => matchMedia('(min-width: 900px)').matches;
let wasWide = null;
addEventListener('resize', () => { const w = isWide(); if (wasWide !== null && w !== wasWide && S.g && S.g.phase !== 'lobby') render(); wasWide = w; });

// ---------- экран партии ----------
const lastBidOf = (id) => { const b = S.g.bids || []; for (let i = b.length - 1; i >= 0; i--) if (b[i].by === id) return b[i]; return null; };
function seatDice(id) {
  const g = S.g, r = g.reveal, n = g.count[id];
  if (r && r.dice[id]) {
    const f = r.bid.f, w = !r.pal && f !== 1;
    return r.dice[id].map((d) => die(d, 22, d === f ? 'hit' : d === 1 && w ? 'hit joker' : 'dim')).join('');
  }
  if (id === g.meId && g.myDice) return g.myDice.map((d) => die(d, 22, d === 1 && !g.pal ? 'joker' : '')).join('');
  return Array.from({ length: n }, () => die(0, 22, 'hid')).join('');
}
function seatsHTML() {
  const g = S.g;
  return g.order.map((id) => {
    const p = g.players.find((x) => x.id === id) || { name: '?' }, out = g.out[id], cur = g.cur === id, lb = lastBidOf(id);
    const tag = out === 'left' ? 'вышел' : out ? 'выбыл' : cur ? (id === g.meId ? 'твой ход' : `думает${g.deadline ? ` · <span class="tmr">${sleft() ?? ''}</span>` : ''}`) : lb ? `ставил ${bidText(lb)}` : '';
    const r = g.reveal, mark = r && g.phase === 'reveal' ? (r.loser === id ? '<span class="mk lose">−1</span>' : r.gainer === id ? '<span class="mk gain">+1</span>' : '') : '';
    return `<div class="seat ${cur ? 'cur' : ''} ${out ? 'out' : ''} ${g.bid?.by === id && g.phase === 'bid' ? 'bidder' : ''}" style="--pc:${pcolor(id)}">
      <div class="sh">${tok(id, 30)}<div class="grow sn"><b>${esc(p.name)}${id === g.meId ? ' <span class="muted">(ты)</span>' : ''}</b><span class="tag">${tag}</span></div><span class="cnt">${g.count[id]}</span>${mark}</div>
      ${out ? '' : `<div class="sd">${seatDice(id)}</div>`}
    </div>`;
  }).join('');
}
function centerHTML() {
  const g = S.g, r = g.reveal;
  if (g.phase === 'reveal' || (g.phase === 'end' && r)) {
    const who = r.kind === 'exact' ? `${esc(pname(r.by))}: «Ровно!»` : `${esc(pname(r.by))}: «Не верю!»`;
    const res = r.loser ? `${esc(pname(r.loser))} теряет кубик` : `${esc(pname(r.gainer))} получает кубик`;
    return `<div class="center rev"><div class="who">${who}</div>
      <div class="bigbid">${die(r.bid.f, 54)}<span>×${r.bid.n}</span></div>
      <div class="fact">На столе <b>${r.total}</b> ${bidWord(r.total, r.bid.f)}${r.pal || r.bid.f === 1 ? '' : ' с единицами'}</div>
      <div class="verdict2 ${r.loser === g.meId ? 'bad' : r.gainer === g.meId ? 'good' : ''}">${res}</div>
      ${g.phase === 'reveal' ? `<div class="muted small">${g.nextPal ? 'Следующий раунд особый: «Последний кубик». ' : ''}Новый раунд через <span class="tmr">${sleft() ?? ''}</span> с</div>
        ${g.order.includes(g.meId) ? `<button class="sm" id="nx" ${g.ready.includes(g.meId) ? 'disabled' : ''}>${g.ready.includes(g.meId) ? 'Ждём остальных' : 'Дальше'}</button>` : ''}` : ''}</div>`;
  }
  if (!g.bid) return `<div class="center"><div class="who">${g.pal ? '<span class="pal">Последний кубик</span>' : `Раунд ${g.round}`}</div><div class="nobid">Ставок пока нет</div>
    <div class="muted small">На столе ${g.total} кубиков. Первым ставит ${g.cur === g.meId ? 'ты' : esc(pname(g.cur))}.</div></div>`;
  return `<div class="center"><div class="who">${g.pal ? '<span class="pal">Последний кубик</span> · ' : ''}Ставка ${esc(pname(g.bid.by))}</div>
    <div class="bigbid">${die(g.bid.f, 54, g.bid.f === 1 && !g.pal ? 'joker' : '')}<span>×${g.bid.n}</span></div>
    <div class="fact">минимум ${bidText(g.bid)} на столе из ${g.total}</div>
    <div class="muted small">${g.pal ? 'Единицы не джокеры, число не меняется' : g.bid.f === 1 ? 'Единицы считаются только сами' : 'Единицы считаются как ' + FACE2[g.bid.f]}</div></div>`;
}
function controlsHTML() {
  const g = S.g, me = g.meId;
  if (g.phase === 'end') return `<button class="pri big" id="res">Итоги</button>`;
  if (!g.order.includes(me)) return '<div class="note">Ты смотришь партию.</div>';
  if (g.out[me]) return '<div class="note">Ты выбыл. Смотри, кто победит.</div>';
  const mine = g.myDice || [];
  const cup = `<div class="cup ${S.cup ? 'closed' : ''}" id="cup" title="Прикрыть или показать">${S.cup ? `<div class="lid">Твои кубики · ${mine.length} <span>нажми, чтобы показать</span></div>` : mine.map((d) => die(d, 52, d === 1 && !g.pal ? 'joker' : '')).join('')}</div>`;
  if (g.phase !== 'bid') return '';
  if (g.cur !== me) return `${cup}<div class="note">Ходит ${esc(pname(g.cur))}${g.deadline ? ` · <span class="tmr">${sleft() ?? ''}</span> с` : ''}</div>`;
  const ok = validBid(g.bid, S.bn, S.bf);
  const faces = [1, 2, 3, 4, 5, 6].map((f) => `<button class="face ${S.bf === f ? 'on' : ''}" data-f="${f}" ${minN(f) == null ? 'disabled' : ''}>${die(f, 34, f === 1 && !g.pal ? 'joker' : '')}</button>`).join('');
  return `${cup}<div class="bidbox">
      <div class="stepper"><button id="nm" ${S.bn <= 1 ? 'disabled' : ''}>−</button><div class="nv"><b>${S.bn}</b><span>${bidWord(S.bn, S.bf)}</span></div><button id="np" ${S.bn >= g.total ? 'disabled' : ''}>+</button></div>
      <div class="faces">${faces}</div>
      <div class="acts"><button class="pri" id="put" ${ok ? '' : 'disabled'}>Ставлю ${S.bn} × ${die(S.bf, 18)}</button>
        ${g.bid ? `<button class="red" id="doubt">Не верю!</button>${g.settings.exact && g.bid.by !== me ? '<button class="gold" id="exact">Ровно!</button>' : ''}` : ''}</div>
      ${ok ? '' : `<div class="hint">${g.pal && g.bid ? 'В этом раунде только больше штук того же числа' : 'Нужно выше прошлой ставки'}</div>`}
    </div>`;
}
const chatLabel = () => { const n = (S.g.chat || []).filter((c) => !c.sys && c.ts > S.seenChat && c.pid !== S.g.meId).length; return n ? `Чат · ${n}` : 'Чат'; };
function drawerHTML() {
  const tabs = [chatOn() ? ['chat', 'Чат'] : null, ['rules', 'Правила']].filter(Boolean);
  return `<div class="sheet" id="dr"><div class="in"><div class="head">${tabs.map(([k, n]) => `<button class="sm ${S.drawer === k ? 'on' : ''}" data-d="${k}">${n}</button>`).join('')}<div class="grow"></div><button class="sm ghost" id="dc">✕</button></div>
    ${S.drawer === 'chat' ? `<div class="msgs" id="db">${chatHTML(S.g.chat) || '<span class="muted">Пусто</span>'}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div>` : RULES}</div></div>`;
}
function renderGame() {
  const g = S.g, wide = isWide(); wasWide = wide;
  const top = `<div class="top"><button class="sm ghost" id="lv">←</button><span class="t">Лживые кости</span><span class="muted small">раунд ${g.round || 1} · <span class="code" style="letter-spacing:1px">${g.room.code}</span></span><div class="grow"></div>
    ${chatOn() && !wide ? `<button class="sm" id="chatb">${chatLabel()}</button>` : ''}<button class="sm" id="rulb">${wide ? 'Правила' : '?'}</button></div>`;
  $app.innerHTML = wide
    ? `<div class="game wide">${top}<div class="gbody"><aside class="side"><div class="ph">Игроки · ${g.order.filter((id) => !g.out[id]).length} в игре</div><div id="seats" class="seats">${seatsHTML()}</div></aside>
      <main class="table">${centerHTML()}<div class="mine">${controlsHTML()}</div></main>
      <aside class="side right">${chatOn() ? `<div class="panel chatp"><div class="ph">Чат</div><div class="msgs" id="pmsgs">${chatHTML(g.chat) || '<span class="muted">Пусто</span>'}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>` : ''}
        <div class="panel"><div class="ph">Ставки раунда</div>${histHTML()}</div></aside></div>${S.drawer ? drawerHTML() : ''}</div>`
    : `<div class="game">${top}<div id="seats" class="seats">${seatsHTML()}</div><main class="table">${centerHTML()}</main><div class="mine">${controlsHTML()}</div>${S.drawer ? drawerHTML() : ''}</div>`;
  bindGame();
  if (wide) { bindChat(); const m = document.getElementById('pmsgs'); if (m) { m.scrollTop = m.scrollHeight; S.seenChat = Date.now() + S.off; } }
}
function histHTML() {
  const b = S.g.bids || [];
  return b.length ? `<div class="hist">${b.map((x) => `<div>${tok(x.by, 18, false)} <span class="grow">${esc(pname(x.by))}</span> <b>${x.n} ×</b> ${die(x.f, 18)}</div>`).join('')}</div>` : '<div class="muted small">Ставок ещё нет</div>';
}
function bindGame() {
  const q = (id) => document.getElementById(id), g = S.g;
  q('lv').onclick = leave;
  q('rulb').onclick = () => { S.drawer = 'rules'; render(); };
  if (q('chatb')) q('chatb').onclick = () => { S.drawer = 'chat'; render(); };
  if (S.drawer) {
    q('dc').onclick = () => { S.drawer = null; render(); };
    document.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { S.drawer = b.dataset.d; render(); }));
    q('dr').onclick = (e) => { if (e.target.id === 'dr') { S.drawer = null; render(); } };
    if (S.drawer === 'chat') { bindChat(); const db = q('db'); db.scrollTop = db.scrollHeight; S.seenChat = Date.now() + S.off; }
  }
  if (q('cup')) q('cup').onclick = () => { S.cup = !S.cup; render(); };
  if (q('res')) q('res').onclick = showResult;
  const fix = () => { if (S.bn < 1) S.bn = 1; if (S.bn > g.total) S.bn = g.total; };
  if (q('nm')) q('nm').onclick = () => { S.bn--; fix(); render(); };
  if (q('np')) q('np').onclick = () => { S.bn++; fix(); render(); };
  document.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { S.bf = +b.dataset.f; if (!validBid(g.bid, S.bn, S.bf)) { const m = minN(S.bf); if (m != null && m > S.bn) S.bn = m; } render(); }));
  if (q('put')) q('put').onclick = () => send({ type: 'bid', n: S.bn, f: S.bf });
  if (q('nx')) q('nx').onclick = () => send({ type: 'next' });
  if (q('doubt')) q('doubt').onclick = () => send({ type: 'doubt' });
  if (q('exact')) q('exact').onclick = () => send({ type: 'exact' });
}
function showResult() {
  const g = S.g, r = g.result; if (!r) return;
  modal(`<div class="bd col"><div class="verdict">${r.win ? `${r.win === g.meId ? 'Ты победил!' : `Победил ${esc(pname(r.win))}`}` : 'Партия окончена'}</div>
    ${r.win ? `<div class="row" style="justify-content:center">${tok(r.win, 64, false)}</div>` : ''}
    ${amHost() ? '<div class="btnrow"><button id="tl">В лобби</button><button class="pri" id="rs">Ещё партию</button></div>' : '<div class="muted">Создатель может начать новую партию.</div>'}
    <button class="ghost" id="cl">Закрыть</button></div>`, (rr, close) => {
    rr.querySelector('#cl').onclick = close;
    if (rr.querySelector('#rs')) { rr.querySelector('#rs').onclick = () => { send({ type: 'restart' }); close(); }; rr.querySelector('#tl').onclick = () => { send({ type: 'toLobby' }); close(); }; }
  });
}

// ---------- старт ----------
const qs = new URLSearchParams(location.search);
if (qs.get('room')) joinFlow(qs.get('room').toUpperCase(), { key: qs.get('key') || '' }); else renderHome();
onProfile((p) => { if (p) S.name = p.nick; if (S.view === 'home') renderHome(); });
playerMenus((pid) => { const p = S.g?.players.find((x) => x.id === pid); return p ? { name: p.name, acc: S.g.acc?.[pid] } : null; });
