import { nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders, avatarUrl } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { accJoin, accAvUrl, pAv, playerMenus, profileItemsHTML, wireProfileItems } from '../shared/players.js';
import { BOARD, GROUPS, STORE_RENT, LEVEL_NAME } from './board.js';
import { gameIcon } from './icons.js';
import { sfx, sfxOn, setSfx } from './sfx.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const COLORS = ['#e8c547', '#5fc4e8', '#e0795a', '#b48cff', '#7bd88f', '#ff8fc6'];
const token = () => { let t = ls.get('izd_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('izd_token', t); } return t; };
const $ = (n) => '$' + n;
const API = '/api/izdatel';

const S = { name: nickFor('izd_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, dlg: null, trade: null, showLog: false, seenChat: 0 };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3400); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; mount && mount(r); r.querySelector('.ov').onclick = (e) => { if (e.target.classList.contains('ov') && S.dlg && S.dlg.kind !== 'auction') closeDlg(); }; }
function closeModal() { document.getElementById('modal').innerHTML = ''; }
function ask(text, ok) { const prev = S.dlg; S.dlg = { kind: 'ask' }; modal(`<div class="bd"><p>${esc(text)}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="danger" id="yes">Да</button></div></div>`, (r) => { r.querySelector('#no').onclick = () => { S.dlg = prev; if (!prev) closeModal(); renderDlg(true); }; r.querySelector('#yes').onclick = () => { S.dlg = null; closeModal(); ok(); }; }); }

const RULES = `<ul class="rules">
  <li>Вы - издатели. Ходите по кругу из 40 клеток, бросая два кубика, и покупаете игры.</li>
  <li>Попал на чужую игру - платишь владельцу. Собрал весь жанр (одного цвета) - рента x2, и можно выпускать <b>DLC</b> (до трёх) и <b>Ремастер</b>: рента растёт в разы. Обновлять жанр нужно ровно.</li>
  <li>Не хочешь покупать - клетка уходит на <b>аукцион</b> между всеми, ставки от её цены.</li>
  <li><b>Магазины</b> (Steam, EGS, GOG, itch.io) - рента 250/500/1000/2000 за 1-4 у одного владельца. <b>Сервисы</b> (Discord, Twitch) - кубики x40, оба - x100.</li>
  <li><b>Сделки:</b> в свой ход нажми на игрока - «Договор»: игры, деньги (только с одной стороны) и карточки «Разбан». Одна сторона не может быть дороже другой больше чем в 2 раза.</li>
  <li>Прошёл «Релиз» - +$2000. Дубль - ходишь ещё раз, три дубля подряд - бан. Из бана: дубль, $500 или карточка «Разбан».</li>
  <li>Не хватает на оплату - продай обновления, заложи игры или сторгуйся. Не вышло - банкротство. Последний оставшийся побеждает.</li>
  <li>Заложенную игру банк забирает через 15 раундов (в быстрой и раскладе - через 7), если её не выкупить.</li>
</ul>`;
const MODES = [
  ['classic', 'Обычная', 'Классические правила.'],
  ['fast', 'Быстрая', 'С 8-го раунда третий кубик: числа, «Автобус» (сам выбираешь шаг), «Хайп» (в конце хода - на свободную игру), трипл - любая клетка. DLC в любом порядке.'],
  ['deal', 'Расклад', 'Быстрая, но все игры уже раскуплены: денег больше, поле разыграно сразу. Заложенную игру можно выставить на торги, обновления продаются за 75%.'],
  ['shuffle', 'Перестановка', 'Игры перемешаны по полю, DLC можно выпускать сразу, без полного жанра.'],
  ['retro', 'Ретро', 'Без аукционов, «Патч» и «Раздача» только дают или отбирают деньги, залог бессрочный и его нельзя отдать в сделке.'],
];
const modeName = (m) => (MODES.find((x) => x[0] === m) || MODES[0])[1];

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch(API + '/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  el.innerHTML = S.rooms.length ? S.rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max} · <span class="code" style="letter-spacing:1px">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm acc" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
function renderHome() {
  S.view = 'home'; closeModal(); S.dlg = null;
  $app.innerHTML = `<div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    <div class="hero"><h1>ИЗДА<span>ТЕЛЬ</span></h1><p>Скупай игры, собирай жанры, выпускай DLC и торгуйся с друзьями.</p></div>
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="20" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Студия ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <button class="acc" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="acc" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('izd_name', S.name); };
  mountName(document.getElementById('nm'));
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Студия ${S.name}`, isPublic: pub, password: document.getElementById('rp').value };
    try { const j = await (await fetch(API + '/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('izd_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await getJSON(API + '/rooms/' + code); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('izd_key_' + code);
  if (!S.name) return nameGate(info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('izd_in_' + code)) {
    return modal(`<div class="bd col"><h2>Пароль комнаты</h2><input id="pw" type="password"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="acc" id="ok">Войти</button></div></div>`, (r) => {
      r.querySelector('#c').onclick = () => { closeModal(); renderHome(); };
      r.querySelector('#ok').onclick = () => { const pw = r.querySelector('#pw').value; closeModal(); enterRoom(code, { password: pw }); };
    });
  }
  enterRoom(code, { key });
}
function nameGate(info, then) {
  $app.innerHTML = `<div class="page"><div class="hero"><h1>ИЗДА<span>ТЕЛЬ</span></h1><p>Тебя зовут в студию «${esc(info.name)}»</p></div>
    <form class="card col" id="nf"><label class="f">Твоё имя<input id="gn" maxlength="20" autocomplete="nickname"></label><button class="acc" type="submit">Войти</button></form></div>`;
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('izd_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room'; S.dlg = null;
  if (key) ls.set('izd_key_' + code, key);
  history.replaceState(null, '', '/izdatel?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${API}/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => { S.retry = 0; ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, av: avatarUrl(), acc: accJoin() })); clearInterval(S.ping); S.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000); };
  ws.onmessage = (e) => { if (e.data === 'pong') return; onMsg(JSON.parse(e.data)); };
  ws.onclose = (e) => { if (S.ws !== ws || S.fatal || S.view !== 'room' || (e.code >= 4001 && e.code <= 4005) || e.code === 4404) return; setTimeout(() => S.view === 'room' && !S.fatal && connect(), Math.min(8000, 500 * 2 ** S.retry++)); };
}
keepAlive({ ws: () => S.ws, active: () => S.view === 'room' && !S.fatal, reconnect: connect }); // телефон: вернулся из другого приложения - переподключаемся
const send = (o) => (S.ws?.readyState === 1 ? S.ws.send(JSON.stringify(o)) : toast('Нет соединения…', true));
const amHost = () => S.g && S.g.hostId === S.g.meId;

function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="acc" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/izdatel'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type === 'react') return;
  if (m.type === 'state') {
    ls.set('izd_in_' + S.code, '1');
    entered('izdatel', S.code);
    if (m.phase === 'end' && S.g && S.g.phase !== 'end' && m.players?.some((p) => p.id === m.meId)) played('izdatel', (m.winners || []).includes(m.meId));
    const prev = S.g;
    S.off = m.now - Date.now();
    S.g = m;
    if (prev && prev.phase !== m.phase) { S.dlg = null; S.trade = null; closeModal(); }
    if (m.phase !== 'lobby') { onMotion(prev && prev.phase !== 'lobby' ? prev : null); logSounds(prev && prev.phase !== 'lobby' ? prev : null); }
    const me = actorView();
    if (m.phase === 'playing' && me.mine && !(prev && prev.turn === m.turn && prev.step === m.step)) { try { navigator.vibrate?.(60); } catch {} }
    render();
    if (m.phase === 'end' && (!prev || prev.phase !== 'end')) { S.dlg = { kind: 'end' }; renderDlg(true); }
  }
}
const pidx = (id) => S.g.players.findIndex((p) => p.id === id);
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name || '?';
const pcolor = (id) => COLORS[Math.max(0, pidx(id)) % COLORS.length];

// тестировщик ходит за виртуального игрока с управлением «я», когда его очередь
function actorView() {
  const g = S.g;
  if (!g || g.phase !== 'playing') return { id: g?.meId, as: undefined, mine: false };
  const actor = g.debt ? g.debt.pid : g.players[g.turn]?.id;
  const a = g.players.find((p) => p.id === actor);
  if (amHost() && g.settings.testMode && a?.virtual && a.ctrl === 'host') return { id: a.id, as: a.id, mine: true };
  return { id: g.meId, as: undefined, mine: actor === g.meId };
}
const act = (o) => send({ ...o, as: actorView().as });

// ---------- комната ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); renderDlg(); }
const link = () => `${location.origin}/izdatel?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
function chatHTML(items) { return items.map((c) => (c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>`)).join(''); }

function renderLobby() {
  const g = S.g, host = amHost(), st = g.settings;
  closeModal(); S.dlg = null;
  $app.innerHTML = `<div class="page">
    <div class="row" style="margin-bottom:10px"><button class="sm ghost" id="leave">← Выйти</button><div class="grow"></div><span class="muted">${g.room.isPublic ? 'открытая' : 'приватная'}${g.room.locked ? ' · с паролем' : ''}</span></div>
    <div class="card col"><h2 style="margin:0">${esc(g.room.name)}</h2>
      <div class="row"><span class="muted">Код:</span><span class="code" style="font-size:24px">${g.room.code}</span><div class="grow"></div><button class="sm" id="cpc">Копировать</button></div>
      <div class="muted" style="font-size:12px;word-break:break-all">${esc(link())}</div>
      <div class="row"><button class="acc grow" id="share">Позвать друзей</button><button id="cpl">Ссылка</button></div></div>
    <div class="card"><h2>Издатели ${g.players.length}/${g.room.max}</h2>
      ${g.players.map((p, i) => `<div class="pl">${pAv(p.name, g.acc?.[p.id], 26, { pid: p.id, ring: COLORS[i % 6] })}<span class="dot ${p.online ? 'on' : ''}"></span>
        <span class="grow" ${host && p.virtual ? `data-rn="${p.id}" style="cursor:pointer"` : ''}>${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.id === g.hostId ? ' ★' : ''}</span>
        ${host && p.virtual ? `<button class="sm ${p.ctrl === 'bot' ? 'acc' : ''}" data-bc="${p.id}">${p.ctrl === 'bot' ? 'Бот' : 'Хожу я'}</button><button class="sm danger" data-rb="${p.id}">✕</button>` : host && p.id !== g.meId ? `<button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('')}
    </div>
    <div class="card col"><h2 style="margin:0">Настройки</h2>
      <label class="f">Режим<div class="seg modes" id="md">${MODES.map(([k, n]) => `<button data-v="${k}" class="${st.mode === k ? 'on' : ''}" ${host ? '' : 'disabled'}>${n}</button>`).join('')}</div><span class="muted" style="font-size:13px">${MODES.find((x) => x[0] === st.mode)?.[2] || ''}</span></label>
      <label class="row" style="font-size:14px"><input type="checkbox" id="tms" style="width:auto" ${st.teams ? 'checked' : ''} ${host ? '' : 'disabled'}> Команды 2x2 (ровно 4 игрока)</label>${st.teams ? '<span class="muted" style="font-size:13px">Команды по местам: 1 и 3 против 2 и 4. Напарнику ренту не платят.</span>' : ''}
      <label class="f">Стартовые деньги<div class="seg" id="sm">${[10000, 15000, 20000].map((v) => `<button data-v="${v}" class="${st.startMoney === v ? 'on' : ''}" ${host ? '' : 'disabled'}>${$(v)}</button>`).join('')}</div></label>
      <label class="f">Время на ход<div class="seg" id="tt">${[0, 60, 90, 120].map((v) => `<button data-v="${v}" class="${st.turnTime === v ? 'on' : ''}" ${host ? '' : 'disabled'}>${v ? v + ' с' : 'без'}</button>`).join('')}</div></label>
      ${host ? `<label class="row" style="font-size:14px"><input type="checkbox" id="tm" style="width:auto" ${st.testMode ? 'checked' : ''}> Режим тестировщика (боты)</label>
        ${st.testMode ? `<div class="row"><button class="grow" id="ab">+ Добавить бота</button><button id="allb">Все - боты</button><button id="allh">Все - я</button></div>` : ''}
        <button class="acc" id="start" ${g.players.length < 2 ? 'disabled' : ''}>${g.players.length < 2 ? 'Нужно минимум 2' : 'Начать'}</button>` : '<div class="muted">Ждём, пока создатель начнёт игру…</div>'}
    </div>
    <div class="card col"><h2 style="margin:0">Чат</h2><div id="msgs" style="max-height:200px;overflow-y:auto">${chatHTML(g.chat)}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  const q = (id) => document.getElementById(id);
  q('leave').onclick = leave;
  q('cpc').onclick = () => copy(g.room.code); q('cpl').onclick = () => copy(link());
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Издатель', text: `Заходи играть! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  document.querySelectorAll('[data-bc]').forEach((b) => (b.onclick = () => { const p = g.players.find((x) => x.id === b.dataset.bc); send({ type: 'botCtrl', id: p.id, ctrl: p.ctrl === 'bot' ? 'host' : 'bot' }); }));
  document.querySelectorAll('[data-rn]').forEach((b) => (b.onclick = () => modal(`<div class="bd col"><h2>Имя</h2><input id="bn" maxlength="20" value="${esc(pname(b.dataset.rn))}"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="acc" id="ok">OK</button></div></div>`, (r) => { r.querySelector('#c').onclick = closeModal; r.querySelector('#ok').onclick = () => { send({ type: 'botName', id: b.dataset.rn, name: r.querySelector('#bn').value }); closeModal(); }; })));
  if (host) {
    document.querySelectorAll('#sm button').forEach((b) => (b.onclick = () => send({ type: 'settings', startMoney: +b.dataset.v })));
    document.querySelectorAll('#tt button').forEach((b) => (b.onclick = () => send({ type: 'settings', turnTime: +b.dataset.v })));
    document.querySelectorAll('#md button').forEach((b) => (b.onclick = () => send({ type: 'settings', mode: b.dataset.v })));
    q('tms').onchange = (e) => send({ type: 'settings', teams: e.target.checked });
    q('tm').onchange = (e) => send({ type: 'settings', testMode: e.target.checked });
    if (q('ab')) { q('ab').onclick = () => send({ type: 'addBot' }); q('allb').onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: 'bot' }); q('allh').onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: 'host' }); }
    q('start').onclick = () => send({ type: 'start' });
  }
  bindChat(); const ms = q('msgs'); ms.scrollTop = ms.scrollHeight;
}
function bindChat() { const ci = document.getElementById('ci'); if (!ci) return; const go = () => { const t = ci.value.trim(); if (t) { send({ type: 'chat', text: t }); ci.value = ''; } }; { const cs = document.getElementById('cs'); cs.onclick = go; cs.onpointerdown = (e) => e.preventDefault(); ci.enterKeyHint = 'send'; } ci.onkeydown = (e) => { if (e.key === 'Enter') go(); }; }
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { modal(`<div class="bd col"><input value="${esc(t)}" readonly><button class="acc" id="ok">OK</button></div>`, (r) => (r.querySelector('#ok').onclick = closeModal)); } }
function leave() {
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/izdatel'); renderHome(); };
  const me = S.g?.players.find((p) => p.id === S.g.meId);
  if (S.g && S.g.phase === 'playing' && me && !me.out) ask('Выйти из партии? Ты выбываешь, твои игры уходят в банк.', go); else go();
}

// ---------- поле ----------
// место клетки на сетке 13x13: «Релиз» в левом верхнем углу, дальше по часовой стрелке.
// крайние полосы сетки (1 и 13) - ярлыки с ценой снаружи поля
function place(i) {
  if (i <= 10) return { c: i + 2, r: 2, side: 'up', tc: i + 2, tr: 1 };
  if (i < 20) return { c: 12, r: i - 8, side: 'rgt', tc: 13, tr: i - 8 };
  if (i <= 30) return { c: 32 - i, r: 12, side: 'bot', tc: 32 - i, tr: 13 };
  return { c: 2, r: 42 - i, side: 'lft', tc: 1, tr: 42 - i };
}
const TRACK = [0.34, 1.35, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.35, 0.34];
const TSUM = TRACK.reduce((a, b) => a + b, 0);
const mid = (k) => { let s = 0; for (let j = 0; j < k - 1; j++) s += TRACK[j]; return ((s + TRACK[k - 1] / 2) / TSUM) * 100; };
const LOCK = '<svg viewBox="0 0 16 16" class="lk"><rect x="3" y="7" width="10" height="8" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
// текущая рента на ярлыке клетки (или цена, если ничья)
const L = (pos) => (S.g.layout ? S.g.layout[pos] : pos); // какая игра стоит на месте pos («Перестановка»)
const mortLeft = (o) => (S.g.mortLimit ? Math.max(0, S.g.mortLimit - (S.g.round - (o.mortAt || S.g.round))) : 0);
function tagText(i) {
  const g = S.g, c = BOARD[i], o = g.own[i];
  if (!o) return $(c.price);
  if (o.mort) return LOCK;
  if (c.kind === 'game') return $(o.lvl ? c.rent[o.lvl] : GROUPS[c.group].cells.every((x) => g.own[x]?.by === o.by) ? c.rent[0] * 2 : c.rent[0]);
  if (c.kind === 'store') return $(STORE_RENT[ownedOf(o.by).filter((x) => BOARD[x].kind === 'store').length]);
  return [12, 28].every((x) => g.own[x]?.by === o.by) ? 'x100' : 'x40';
}
// места, куда сейчас можно встать (трипл - любое, автобус - варианты шага)
function pickSpots() {
  const g = S.g, av = actorView();
  if (!av.mine || g.step !== 'pick' || !g.pick) return null;
  const me = g.players.find((p) => p.id === av.id);
  if (g.pick.kind === 'card') return Object.fromEntries(g.pick.opts.map((c) => [c, c])); // «Патч»: три клетки
  return g.pick.kind === 'any' ? null : Object.fromEntries(g.pick.opts.map((n) => [(me.pos + n) % 40, n]));
}
function cellHTML(pos) {
  const g = S.g, i = L(pos), cell = BOARD[i], p = place(pos), o = g.own[i];
  const corner = pos % 10 === 0;
  const av = actorView(), pickAny = av.mine && g.step === 'pick' && g.pick?.kind === 'any', bus = pickSpots();
  const tagCol = cell.group ? GROUPS[cell.group].color : '#59606e';
  const tag = cell.price ? `<div class="tag ${p.side}" data-cell="${i}" data-pos="${pos}" style="grid-column:${p.tc};grid-row:${p.tr};--g:${o?.mort ? '#59606e' : tagCol}"><span>${tagText(i)}</span></div>` : '';
  const hi = (g.players[g.turn]?.pos === pos && g.phase === 'playing' ? ' hi' : '') + (pickAny || bus?.[pos] != null ? ' can' : '');
  const lv = o?.lvl ? `<span class="lv">${o.lvl === 4 ? '<b>★</b>' : '★'.repeat(o.lvl)}</span>` : '';
  return `<div class="cell ${p.side}${corner ? ' corner' : ''}${o ? ' owned' : ''}${o?.mort ? ' mort' : ''}${hi}" data-cell="${i}" data-pos="${pos}" style="grid-column:${p.c};grid-row:${p.r};${o ? `--o:${pcolor(o.by)}` : ''}">${gameIcon(i)}${lv}${o?.mort && g.mortLimit ? `<span class="mb">${LOCK}${mortLeft(o)}</span>` : ''}</div>${tag}`;
}

// фишки: стоят там, где их показывает S.shown, и шагают по клеткам к настоящей позиции
const TOFF = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.7], [0, 1.7]];
function tokenSpots() {
  const g = S.g, at = {}, out = {};
  g.players.forEach((p) => { if (!p.out) (at[S.shown[p.id] ?? p.pos] ||= []).push(p.id); });
  for (const [cell, ids] of Object.entries(at)) {
    const pl = place(+cell);
    const x = mid(pl.c), y = mid(pl.r);
    ids.forEach((id, k) => { const d = ids.length > 1 ? TOFF[k % 6] : [0, 0]; out[id] = [x + d[0] * 2, y + d[1] * 2]; });
  }
  return out;
}
function tokensHTML() {
  const g = S.g, sp = tokenSpots(), cur = g.players[g.turn]?.id;
  return g.players.filter((p) => sp[p.id]).map((p) => `<i class="tk${p.id === cur && g.phase === 'playing' ? ' cur' : ''}" data-tok="${p.id}" style="left:${sp[p.id][0]}%;top:${sp[p.id][1]}%;--c:${pcolor(p.id)}">${avatar(p)}</i>`).join('');
}
function placeTokens() {
  const sp = tokenSpots();
  document.querySelectorAll('[data-tok]').forEach((el) => { const s = sp[el.dataset.tok]; if (s) { el.style.left = s[0] + '%'; el.style.top = s[1] + '%'; } });
}
const STEP_MS = 280, THROW_MS = 1100; // шаг фишки медленнее, чтобы было видно путь
const CARD_PAUSE = 900; // постоять на карточке, прежде чем идти дальше
const goal = (p) => (S.way?.[p.id] != null ? S.way[p.id] : p.pos);
const stepMs = (n) => (n > 12 ? 130 : STEP_MS); // длинный путь - быстрее
// сколько ещё идти фишкам (мс), чтобы окна и звуки ждали конца хода
function travelMs() {
  let ms = 0;
  for (const p of S.g.players) {
    const cur = S.shown[p.id]; if (cur == null || p.out) continue;
    const w = S.way?.[p.id];
    const leg = (a, b) => { const f = (b - a + 40) % 40, back = (a - b + 40) % 40; return back > 0 && back <= 3 ? back * STEP_MS : f > 0 && f <= 30 ? f * stepMs(f) : 0; };
    ms = Math.max(ms, w != null ? leg(cur, w) + CARD_PAUSE + leg(w, p.pos) : leg(cur, p.pos));
  }
  return ms;
}
function stepTick() {
  clearTimeout(S.stepT);
  let moving = false, pause = false, ms = STEP_MS;
  for (const p of S.g.players) {
    const cur = S.shown[p.id];
    if (cur == null || p.out) continue;
    const to = goal(p);
    if (cur === to) { if (S.way?.[p.id] != null) { delete S.way[p.id]; if (to !== p.pos) { pause = true; moving = true; } } continue; }
    const fwd = (to - cur + 40) % 40, back = (cur - to + 40) % 40;
    if (back <= 3) S.shown[p.id] = (cur + 39) % 40; // «Откатили патч» - назад
    else if (fwd > 30 || (p.jail && to === p.pos && S.way?.[p.id] == null && to === 10)) S.shown[p.id] = to; // бан и прочее - сразу
    else { S.shown[p.id] = (cur + 1) % 40; ms = Math.min(ms, stepMs(fwd)); }
    moving = true;
  }
  if (!moving) return;
  placeTokens();
  if (pause) { S.stepT = setTimeout(stepTick, CARD_PAUSE); return; }
  sfx('step'); S.stepT = setTimeout(stepTick, ms);
}
// новое состояние: запустить кубики, если в журнале новый бросок, и шаги фишек
// звуки по новым записям журнала: покупка, оплата, доход, карточки, бан, ставки (после того как дойдёт фишка)
function logSounds(prev) {
  const g = S.g, seen = (S.seen ||= new Set()), fresh = [];
  for (const l of g.log) { const k = l.ts + '|' + l.text; if (!seen.has(k)) { seen.add(k); if (prev) fresh.push(l); } }
  if (seen.size > 400) S.seen = new Set([...seen].slice(-200));
  const delay = Math.max(0, (S.busyUntil || 0) - Date.now());
  const kinds = new Set();
  for (const l of fresh) {
    const t = l.text;
    if (l.dice) continue;
    if (l.card) kinds.add('card');
    if (/ покупает | уходит .+ за \$| обновляет /.test(t)) kinds.add('buy');
    else if (/ платит |, -\$|: -\d/.test(t)) kinds.add('pay');
    else if (/«Релиз»: \+|: \+\d|закладывает/.test(t)) kinds.add('gain');
    if (/получает бан/.test(t)) kinds.add('jail');
    if (/ ставит \$/.test(t)) kinds.add('bid');
  }
  let k = 0; for (const n of kinds) sfx(n, (n === 'bid' ? 0 : delay) + 140 * k++);
}
function onMotion(prev) {
  const g = S.g;
  if (!prev) { S.shown = {}; g.players.forEach((p) => (S.shown[p.id] = p.pos)); }
  g.players.forEach((p) => { if (S.shown[p.id] == null) S.shown[p.id] = p.pos; });
  const ld = [...g.log].reverse().find((l) => l.dice);
  let wait = 0;
  if (!prev) { S.diceTs = ld ? ld.ts : 0; S.fxq = []; S.busyUntil = 0; } // вход в комнату: старый бросок не показывать
  if (ld && ld.ts !== S.diceTs) {
    // новый бросок ждёт, пока докатится прошлый и дойдёт фишка, а не перебивает его
    if (prev) { const t = Math.max(Date.now(), S.busyUntil || 0); (S.fxq ||= []).push({ t, v: ld.dice, rz: [0, 0, 0].map(() => Math.random() * 30 - 15) }); sfx('dice', t - Date.now() + 250); }
    S.diceTs = ld.ts;
  }
  const last = S.fxq?.[S.fxq.length - 1];
  if (last) wait = Math.max(0, last.t + THROW_MS - Date.now());
  // новая карточка: фишка сначала дойдёт до её клетки
  if (!prev) S.cardN = Math.max(0, ...g.log.map((l) => l.n || 0));
  for (const l of g.log) if (l.card && l.at != null && l.pid && (l.n || 0) > (S.cardN || 0)) { (S.way ||= {})[l.pid] = l.at; S.cardN = l.n; }
  S.busyUntil = Math.max(S.busyUntil || 0, Date.now() + wait + travelMs());
  clearTimeout(S.stepT); S.stepT = setTimeout(stepTick, wait);
}

// кубики: 3D, бросок продолжается и после перерисовки (отрицательная задержка анимации)
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const FACE = [[1, ''], [6, 'rotateY(180deg)'], [3, 'rotateY(90deg)'], [4, 'rotateY(-90deg)'], [5, 'rotateX(90deg)'], [2, 'rotateX(-90deg)']];
const TO_FRONT = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 2: [90, 0] };
const BUS = '<svg viewBox="0 0 24 24" class="sym"><rect x="3" y="4" width="18" height="13" rx="3" fill="currentColor"/><rect x="5.5" y="6.5" width="5.5" height="4.5" rx="1" fill="#f4f2ec"/><rect x="13" y="6.5" width="5.5" height="4.5" rx="1" fill="#f4f2ec"/><circle cx="7.5" cy="18.5" r="2" fill="currentColor"/><circle cx="16.5" cy="18.5" r="2" fill="currentColor"/></svg>';
const HYPE = '<svg viewBox="0 0 24 24" class="sym"><path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor"/></svg>';
// грани быстрого кубика по местам 1..6: 1, 2, 3, автобус, автобус, хайп
const SPEED_SLOT = { 1: 1, 2: 2, 3: 3, bus: 4, m1: 6 };
const faceHTML = (n, tr, speed) => `<div class="fc${speed ? ' sp' : ''}" style="transform:${tr} translateZ(calc(var(--s) / 2))">${speed && n > 3 ? (n === 6 ? HYPE : BUS) : Array.from({ length: 9 }, (_, k) => `<i class="${PIPS[n].includes(k) ? 'on' : ''}"></i>`).join('')}</div>`;
// виден последний начавшийся бросок
function diceFX() {
  const now = Date.now();
  S.fxq = (S.fxq || []).filter((x) => now - x.t <= 2600);
  const d = S.fxq.filter((x) => x.t <= now).pop(); if (!d) return '';
  const el = now - d.t;
  return `<div class="dfx" style="--d:-${el}ms">${d.v.map((v, k) => { const f = k === 2 ? SPEED_SLOT[v] : v; return `<div class="cube${k === 2 ? ' speed' : ''}" style="--rx:${TO_FRONT[f][0]}deg;--ry:${TO_FRONT[f][1]}deg;--rz:${(d.rz[k] || 0).toFixed(1)}deg;--fx:${[-30, 30, 0][k]}cqw">${FACE.map(([n, tr]) => faceHTML(n, tr, k === 2)).join('')}</div>`; }).join('')}</div>`;
}

// окно действия в центре поля (как «Ваш ход!» / «Покупаем?»)
function promptHTML() {
  const g = S.g, av = actorView();
  const cur = g.players[g.turn];
  const meP = g.players.find((p) => p.id === av.id);
  let t = '', sub = '', acts = '';
  if (g.phase === 'end') { t = g.winners?.length ? `Победа: ${g.winners.map((id) => esc(pname(id))).join(' и ')}!` : 'Партия окончена'; acts = `<button class="acc" data-a="endDlg">Итоги</button>`; }
  else if (g.debt) {
    const d = g.debt;
    if (!av.mine) return `<div class="pill">${esc(pname(d.pid))} ищет деньги: долг ${$(d.amount)}</div>`;
    t = `Долг ${$(d.amount)}`; sub = `Нужно заплатить${d.to ? ' игроку ' + esc(pname(d.to)) : ' банку'}. Продай обновления, заложи игры или сторгуйся.`;
    acts = `<button class="acc" data-a="props">Продать / заложить</button><button class="danger" data-a="bankrupt">Сдаться</button>`;
  } else if (g.auction) return '';
  else if (av.mine) {
    const who = av.as ? esc(pname(av.id)) + ': ' : '';
    if (g.step === 'roll') {
      t = `${who}${g.again ? 'Дубль! Ещё бросок' : 'Твой ход!'}`;
      if (meP.jail) { sub = 'Ты в бане. Брось на дубль, заплати $500 или используй «Разбан».'; acts = `<button class="acc" data-a="payJail" ${meP.money < 500 ? 'disabled' : ''}>Заплатить $500</button>${meP.unjail ? '<button data-a="useUnjail">Разбан</button>' : ''}<button data-a="roll">Бросить на дубль</button>`; }
      else acts = `<button class="acc" data-a="roll">Бросить кубики</button>`;
    } else if (g.step === 'buy') {
      const c = BOARD[L(meP.pos)];
      t = `${who}Покупаем?`; sub = `${esc(c.name)}. Если откажешься, игра уйдёт на аукцион.`;
      acts = `<button class="acc" data-a="buy" ${meP.money < c.price ? 'disabled' : ''}>Купить за ${$(c.price)}</button><button data-a="decline">На аукцион</button>`;
    } else if (g.step === 'pick' && g.pick) {
      if (g.pick.kind === 'any') { t = `${who}Трипл!`; sub = 'Нажми на любую клетку поля - туда и пойдёшь. Не выберешь - на «Релиз».'; }
      else if (g.pick.kind === 'card') { t = `${who}Куда идти?`; sub = 'Выбери одну из трёх клеток, они подсвечены на поле. Фишка пойдёт туда пешком.'; acts = g.pick.opts.map((c, k) => `<button class="${k === 0 ? 'acc' : ''}" data-pk="${c}" data-n="${c}">${esc(BOARD[L(c)].name)}</button>`).join(''); }
      else { t = `${who}Автобус`; sub = 'На сколько клеток идти? Варианты подсвечены на поле.'; acts = g.pick.opts.map((n) => `<button class="${n === Math.max(...g.pick.opts) ? 'acc' : ''}" data-pk="${(meP.pos + n) % 40}" data-n="${n}">На ${n}</button>`).join(''); }
    } else if (g.step === 'done') { t = `${who}Ход сделан`; }
  } else return `<div class="pill" style="--c:${pcolor(cur?.id)}">Ходит ${esc(cur?.name || '')}</div>`;
  if (!t) return '';
  // окно появляется один раз (после кубиков и шагов фишки); перерисовка поля не запускает появление заново
  const key = [g.phase, g.turn, g.step, !!g.debt, t].join('|');
  if (!S.pk || S.pk.key !== key) { S.pk = { key, at: Math.max(Date.now(), S.busyUntil || 0) }; if (g.step === 'roll' && av.mine && !g.debt && g.phase === 'playing') sfx('turn', S.pk.at - Date.now()); }
  const delay = S.pk.at - Date.now();
  return `<div class="prompt" style="animation-delay:${delay}ms"><h3>${t}</h3>${sub ? `<p>${sub}</p>` : ''}<div class="acts">${acts}</div></div>`;
}

// журнал и чат вперемешку, имена цветом игроков
function feedHTML() {
  const g = S.g;
  const names = g.players.map((p) => p.name).filter(Boolean).sort((a, b) => b.length - a.length);
  const re = names.length ? new RegExp(names.map((n) => esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g') : null;
  const color = (html) => (re ? html.replace(re, (m) => `<b style="color:${pcolor(g.players.find((p) => esc(p.name) === m)?.id)}">${m}</b>`) : html);
  const items = [...g.log.slice(-40).map((l) => ({ ts: l.ts, h: `<div>${color(esc(l.text))}</div>` })), ...g.chat.filter((c) => !c.sys).map((c) => ({ ts: c.ts, h: `<div class="msg"><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>` }))];
  return items.sort((a, b) => a.ts - b.ts).slice(-50).map((x) => x.h).join('');
}

function centerHTML() {
  return `<div class="center"><div class="feed" id="feed">${feedHTML()}</div>
    <div class="chatin"><input id="ci" maxlength="200" placeholder="Сообщение всем" autocomplete="off"><button id="cs">➤</button></div>
    ${promptHTML()}${diceFX()}</div>`;
}

function timerText() {
  const g = S.g;
  if (!g || g.phase !== 'playing' || !g.turnDeadline || g.auction) return '';
  const s = Math.max(0, Math.ceil((g.turnDeadline - (Date.now() + S.off)) / 1000));
  return `<span class="timer ${s <= 10 ? 'low' : ''}">${s}</span>`;
}

function avatar(p) {
  const u = p.av || accAvUrl(S.g?.acc?.[p.id]); // старый клиент мог не прислать av - берём из профиля
  return u ? `<img src="${esc(u)}" alt="">` : `<span>${esc((p.name[0] || '?').toUpperCase())}</span>`;
}
function playersHTML() {
  const g = S.g;
  return g.players.map((p, i) => {
    const cur = i === g.turn && g.phase === 'playing';
    const notes = [p.jail ? 'в бане' : '', p.unjail ? 'разбан x' + p.unjail : '', p.online || p.virtual ? '' : 'не в сети', p.out ? 'банкрот' : ''].filter(Boolean).join(' · ');
    const inc = g.offers[p.id] && (g.offers[p.id].to === g.meId || isPuppet(g.offers[p.id].to));
    return `<div class="pc${cur ? ' cur' : ''}${p.out ? ' out' : ''}${S.pmenu === p.id ? ' open' : ''}" data-p="${p.id}" style="--c:${COLORS[i % 6]}">
      <div class="av">${avatar(p)}</div>${inc ? '<span class="ofb" title="Предлагает сделку">сделка</span>' : g.offers[g.meId]?.to === p.id ? '<span class="ofb out">⏳</span>' : ''}${cur ? `<span class="tbad" id="timer">${timerText()}</span>` : ''}
      <div class="tx">${g.settings.teams ? `<div class="team">команда ${(i % 2) + 1}</div>` : ''}<div class="nm">${p.id === g.hostId ? '★ ' : ''}${esc(p.name)}${p.id === g.meId ? ' (ты)' : ''}</div><div class="mn">${$(p.money)}</div>${notes ? `<div class="nt">${notes}</div>` : ''}</div></div>`;
  }).join('');
}

function renderGame() {
  const g = S.g;
  const scroll = window.scrollY;
  // поле ввода чата живёт в центре поля: не терять набранное при перерисовке
  const ci0 = document.getElementById('ci');
  const keep = ci0 ? { v: ci0.value, f: document.activeElement === ci0, s: ci0.selectionStart } : null;
  $app.innerHTML = `<div class="gwrap">
    <div class="top"><button class="sm ghost" id="leave">←</button><span class="t grow">${esc(g.room.name)}</span><span class="muted" style="font-size:13px;white-space:nowrap">${modeName(g.settings.mode)}${g.settings.teams ? ' 2x2' : ''} · раунд ${g.round}${g.speedFrom && g.round <= g.speedFrom ? ` (кубик с ${g.speedFrom + 1})` : ''}</span><span class="code" style="font-size:13px">${g.room.code}</span><button class="sm ghost" id="snd" title="Звук">${sfxOn() ? '🔊' : '🔇'}</button></div>
    <div class="gmain">
      <div class="pls">${playersHTML()}</div>
      <div class="board">${BOARD.map((c) => cellHTML(c.i)).join('')}${centerHTML()}<div class="tks">${tokensHTML()}</div></div>
    </div>
  </div>`;
  window.scrollTo(0, scroll);
  document.getElementById('leave').onclick = leave;
  document.getElementById('snd').onclick = (e) => { setSfx(!sfxOn()); e.currentTarget.textContent = sfxOn() ? '🔊' : '🔇'; sfx('step'); };
  document.querySelectorAll('[data-cell]').forEach((el) => (el.onclick = () => {
    const bus = pickSpots();
    if (actorView().mine && g.step === 'pick' && g.pick?.kind === 'any') return act({ type: 'pick', cell: +el.dataset.pos });
    if (bus && bus[+el.dataset.pos] != null) return act({ type: 'pick', cell: bus[+el.dataset.pos] });
    S.dlg = { kind: 'cell', cell: +el.dataset.cell }; renderDlg(true);
  }));
  document.querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => act({ type: 'pick', cell: +b.dataset.n })));
  document.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'props') { S.dlg = { kind: 'props' }; return renderDlg(true); }
    if (a === 'endDlg') { S.dlg = { kind: 'end' }; return renderDlg(true); }
    if (a === 'bankrupt') return ask('Сдаться? Всё имущество уйдёт кредитору, ты выбываешь.', () => act({ type: 'bankrupt' }));
    act({ type: a });
  }));
  document.querySelectorAll('[data-p]').forEach((el) => (el.onclick = (e) => { e.stopPropagation(); openPMenu(el, el.dataset.p); }));
  bindChat();
  const ci = document.getElementById('ci');
  if (keep) { ci.value = keep.v; if (keep.f) { ci.focus({ preventScroll: true }); try { ci.setSelectionRange(keep.s, keep.s); } catch {} } }
  const feed = document.getElementById('feed'); feed.scrollTop = feed.scrollHeight;
  // перерисовать, когда начнётся следующий бросок из очереди или закончится текущий
  clearTimeout(S.fxT);
  const now = Date.now(), at = (S.fxq || []).flatMap((x) => [x.t, x.t + 2650]).filter((x) => x > now);
  if (at.length) S.fxT = setTimeout(() => { if (S.view === 'room' && S.g?.phase !== 'lobby') renderGame(); }, Math.max(30, Math.min(...at) - now));
}
// меню игрока по нажатию на карточку: сделка с ним, ответ на его сделку, «Сдаться» для себя; ниже «Профиль» и «В друзья»
function closePMenu() { document.querySelector('.pmenu')?.remove(); document.removeEventListener('click', closePMenu); if (S.pmenu) { S.pmenu = null; document.querySelectorAll('.pc.open').forEach((x) => x.classList.remove('open')); } }
function openPMenu(el, pid) {
  const g = S.g, was = S.pmenu === pid;
  closePMenu();
  if (was) return;
  const me = g.players.find((p) => p.id === g.meId), p = g.players.find((x) => x.id === pid), acc = g.acc?.[pid];
  if (!me || !p) return;
  const items = [];
  // как на monopoly-one: «Договор» только в свой ход (или когда ищешь деньги на долг), профиль всегда
  const myTurn = g.phase === 'playing' && (g.debt ? g.debt.pid === g.meId : g.players[g.turn]?.id === g.meId);
  if (g.phase !== 'playing') {}
  else if (pid === g.meId) { if (!me.out) items.push(['danger', 'Сдаться', () => ask('Сдаться? Всё имущество уйдёт кредитору, ты выбываешь.', () => act({ type: 'bankrupt' }))]); }
  else if (!me.out && !p.out) {
    const inc = g.offers[pid];
    if (inc && (inc.to === g.meId || isPuppet(inc.to))) items.push(['acc', 'Ответить на сделку', () => { delete (S.dismissed || {})[pid + inc.at]; renderDlg(true); }]);
    if (g.offers[g.meId]?.to === pid) items.push(['', 'Отменить моё предложение', () => send({ type: 'cancelOffer' })]);
    else if (myTurn) items.push(['', 'Договор', () => openTrade(pid)]);
  }
  const r = el.getBoundingClientRect(), m = document.createElement('div');
  m.className = 'pmenu';
  m.style.left = Math.max(4, Math.min(r.left, innerWidth - Math.max(r.width, 170) - 4)) + 'px';
  m.style.top = r.bottom + 4 + 'px';
  m.style.width = Math.max(r.width, 170) + 'px';
  items.forEach(([cls, text, fn]) => { const b = document.createElement('button'); b.className = cls; b.textContent = text; b.onclick = (e) => { e.stopPropagation(); closePMenu(); fn(); }; m.append(b); });
  m.insertAdjacentHTML(pid === g.meId ? 'afterbegin' : 'beforeend', acc ? profileItemsHTML(acc, '') : '<button disabled>Гость, профиля нет</button>');
  m.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setTimeout(closePMenu, 0)));
  m.addEventListener('click', (e) => { if (e.target.closest('[data-gg-rel]')) e.stopPropagation(); });
  wireProfileItems(m, acc);
  document.body.append(m);
  S.pmenu = pid; el.classList.add('open');
  setTimeout(() => document.addEventListener('click', closePMenu), 0);
}
const isPuppet = (id) => amHost() && S.g.settings.testMode && S.g.players.find((p) => p.id === id && p.virtual && p.ctrl === 'host');
const ownedOf = (pid) => Object.keys(S.g.own).map(Number).filter((c) => S.g.own[c].by === pid);

// ---------- окна ----------
function closeDlg() { S.dlg = null; S.trade = null; closeModal(); }
// приоритет: аукцион > входящая сделка > то, что открыл игрок
function renderDlg(force) {
  const g = S.g; if (!g || S.view !== 'room') return;
  if (g.phase === 'playing' && g.auction) { S.dlgOpen = 'auction'; return auctionDlg(); }
  if (S.dlgOpen === 'auction') { S.dlgOpen = null; if (!S.dlg) closeModal(); }
  const inc = g.phase === 'playing' && Object.entries(g.offers).find(([from, o]) => (o.to === g.meId || isPuppet(o.to)) && !(S.dismissed || {})[from + o.at]);
  if (inc && (!S.dlg || S.dlg.kind !== 'trade')) { S.dlgOpen = 'incoming'; return incomingDlg(inc[0], inc[1]); }
  if (S.dlgOpen === 'incoming' && !inc) { S.dlgOpen = null; if (!S.dlg) closeModal(); }
  if (!S.dlg) return;
  if (S.dlg.kind === 'trade' && !force && S.dlgOpen === 'trade') return; // не сбивать ввод
  if (S.dlg.kind === 'ask' && !force) return;
  S.dlgOpen = S.dlg.kind;
  ({ cell: cellDlg, props: propsDlg, offers: offersDlg, trade: tradeDlg, end: endDlg }[S.dlg.kind] || (() => {}))();
}

function rentRows(i) {
  const g = S.g, c = BOARD[i], o = g.own[i];
  if (c.kind === 'game') {
    const full = o && GROUPS[c.group].cells.every((x) => g.own[x]?.by === o.by);
    const lv = o?.lvl || 0;
    const rows = [['Рента', c.rent[0], lv === 0 && !full], ['Весь жанр', c.rent[0] * 2, lv === 0 && full], ...[1, 2, 3, 4].map((k) => [LEVEL_NAME[k], c.rent[k], lv === k])];
    return rows.map(([n, v, on]) => `<tr class="${on && o ? 'on' : ''}"><td>${n}</td><td>${$(v)}</td></tr>`).join('') + `<tr><td class="muted">Обновление</td><td class="muted">${$(c.up)}</td></tr>`;
  }
  if (c.kind === 'store') return [1, 2, 3, 4].map((n) => `<tr><td>Магазинов у владельца: ${n}</td><td>${$(STORE_RENT[n])}</td></tr>`).join('');
  if (c.kind === 'service') return `<tr><td>Один сервис</td><td>кубики x40</td></tr><tr><td>Оба сервиса</td><td>кубики x100</td></tr>`;
  return '';
}
const CELL_TEXT = { start: 'Проходишь - получаешь $2000.', chest: 'Тяни карточку «Раздача».', chance: 'Тяни карточку «Патч».', jail: 'Здесь сидят в бане. Если просто попал - ты в гостях.', free: 'Отдых, ничего не происходит.', gotojail: 'Отправляйся в бан.' };

function cellDlg() {
  const g = S.g, i = S.dlg.cell, c = BOARD[i], o = g.own[i];
  const av = actorView();
  const meId = av.as || g.meId, me = g.players.find((p) => p.id === meId);
  const mine = o && o.by === meId && g.phase === 'playing' && !me.out;
  const col = c.group ? GROUPS[c.group].color : '#3a3f48';
  let btns = '';
  if (mine) {
    if (c.kind === 'game') btns += `<button class="acc" data-u="1" ${o.lvl >= 4 ? 'disabled' : ''}>${o.lvl >= 3 ? 'Ремастер' : 'Выпустить DLC'} (${$(c.up)})</button><button data-u="-1" ${o.lvl ? '' : 'disabled'}>Продать обновление (+${$(Math.floor(c.up / 2))})</button>`;
    const upg = c.group && GROUPS[c.group].cells.some((x) => g.own[x]?.lvl > 0);
    if (o.mort && g.settings.mode === 'deal') btns += `<button data-sm="1" ${g.auction ? 'disabled' : ''}>На торги от ${$(c.price - Math.floor(c.price / 2))}</button>`;
    btns += o.mort ? `<button data-m="0" ${me.money < Math.ceil(c.price * 0.55) ? 'disabled' : ''}>Выкупить (${$(Math.ceil(c.price * 0.55))})</button>` : `<button data-m="1" ${upg ? 'disabled title="Сначала продай обновления в жанре"' : ''}>Заложить (+${$(Math.floor(c.price / 2))})</button>`;
  } else if (o && o.by !== g.meId && g.phase === 'playing') btns += `<button class="acc" data-t="${o.by}">Предложить сделку</button>`;
  modal(`<div class="ccard"><div class="head" style="--g:${col}">${gameIcon(i, true)}<div class="grow"><h2>${esc(c.name)}</h2><div class="muted">${c.group ? GROUPS[c.group].name : c.kind === 'store' ? 'Магазин' : c.kind === 'service' ? 'Сервис' : ''}${c.price ? ' · ' + $(c.price) : c.tax ? ' · налог ' + $(c.tax) : ''}</div></div></div>
    <div class="bd">${c.price ? `<table class="rent">${rentRows(i)}</table>
      <p>${o ? `Владелец: <b style="color:${pcolor(o.by)}">${esc(pname(o.by))}</b>${o.lvl ? ' · ' + LEVEL_NAME[o.lvl] : ''}${o.mort ? ` · <b>в залоге</b>${g.mortLimit ? `, банк заберёт через ${mortLeft(o)} р.` : ''}` : ''}` : 'Ничья'} <span class="muted">· залог ${$(Math.floor(c.price / 2))}</span></p>` : `<p>${esc(CELL_TEXT[c.kind] || (c.tax ? `Заплати ${$(c.tax)}.` : ''))}</p>`}
      <div class="btnrow">${btns}<button class="ghost" id="cl">Закрыть</button></div></div></div>`, (r) => {
    r.querySelector('#cl').onclick = closeDlg;
    r.querySelectorAll('[data-u]').forEach((b) => (b.onclick = () => send({ type: 'upgrade', cell: i, dir: +b.dataset.u, as: av.as })));
    r.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => send({ type: 'mortgage', cell: i, on: b.dataset.m === '1', as: av.as })));
    r.querySelectorAll('[data-sm]').forEach((b) => (b.onclick = () => { closeDlg(); send({ type: 'sellMort', cell: i, as: av.as }); }));
    r.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => openTrade(b.dataset.t, [], [i])));
  });
}

function propsDlg() {
  const g = S.g, av = actorView(), meId = av.as || g.meId;
  const mine = ownedOf(meId).sort((a, b) => a - b);
  const me = g.players.find((p) => p.id === meId);
  modal(`<div class="hd"><h2>Имущество${av.as ? ' ' + esc(pname(meId)) : ''}</h2><div class="muted">Деньги: <span class="money">${$(me.money)}</span>${g.debt?.pid === meId ? ` · долг <b style="color:var(--red)">${$(g.debt.amount)}</b>` : ''}</div></div>
    <div class="bd">${mine.length ? mine.map((c) => { const o = g.own[c]; const col = BOARD[c].group ? GROUPS[BOARD[c].group].color : '#3a3f48'; return `<div class="tcell" data-c="${c}" style="--g:${col}"><span class="sw"></span>${gameIcon(c)}<span class="grow">${esc(BOARD[c].name)}</span><span class="muted">${o.mort ? 'залог' : o.lvl ? LEVEL_NAME[o.lvl] : ''}</span></div>`; }).join('') : '<div class="muted">Пока ничего нет.</div>'}
    <div class="btnrow"><button class="ghost" id="cl">Закрыть</button></div></div>`, (r) => {
    r.querySelector('#cl').onclick = closeDlg;
    r.querySelectorAll('[data-c]').forEach((el) => (el.onclick = () => { S.dlg = { kind: 'cell', cell: +el.dataset.c }; renderDlg(true); }));
  });
}

const sideText = (s) => [...s.cells.map((c) => esc(BOARD[c].name)), s.money ? $(s.money) : '', s.unjail ? `«Разбан» x${s.unjail}` : ''].filter(Boolean).map((x) => `<li>${x}</li>`).join('') || '<li class="muted">ничего</li>';
function offersDlg() {
  const g = S.g;
  const mine = g.offers[g.meId];
  const others = g.players.filter((p) => p.id !== g.meId && !p.out);
  modal(`<div class="hd"><h2>Сделки</h2></div><div class="bd">
    ${mine ? `<div class="offer"><b>Твоё предложение ${esc(pname(mine.to))}</b><div class="row" style="align-items:flex-start"><div class="grow">Отдаёшь:<ul>${sideText(mine.give)}</ul></div><div class="grow">Получаешь:<ul>${sideText(mine.get)}</ul></div></div><button class="sm danger" id="co">Отменить</button></div>` : ''}
    <div class="muted" style="margin-bottom:6px">Предложить сделку:</div>
    ${others.map((p) => `<div class="pl" data-to="${p.id}" style="cursor:pointer"><span class="tok" style="background:${pcolor(p.id)}"></span><span class="grow">${esc(p.name)}</span><span class="money">${$(p.money)}</span></div>`).join('') || '<div class="muted">Не с кем.</div>'}
    <div class="btnrow"><button class="ghost" id="cl">Закрыть</button></div></div>`, (r) => {
    r.querySelector('#cl').onclick = closeDlg;
    r.querySelector('#co') && (r.querySelector('#co').onclick = () => { send({ type: 'cancelOffer' }); closeDlg(); });
    r.querySelectorAll('[data-to]').forEach((el) => (el.onclick = () => openTrade(el.dataset.to)));
  });
}

// можно ли отдать клетку (в жанре нет обновлений)
const tradable = (c) => { const gr = BOARD[c].group; return !gr || GROUPS[gr].cells.every((x) => !(S.g.own[x]?.lvl > 0)); };
function openTrade(to, give = [], get = []) {
  S.trade = { to, give: { cells: give, money: 0, unjail: 0 }, get: { cells: get, money: 0, unjail: 0 } };
  S.dlg = { kind: 'trade' }; renderDlg(true);
}
function tradeDlg() {
  const g = S.g, t = S.trade, me = g.players.find((p) => p.id === g.meId), them = g.players.find((p) => p.id === t.to);
  if (!them) return closeDlg();
  const list = (pid, side) => ownedOf(pid).sort((a, b) => a - b).map((c) => { const ok = tradable(c), on = t[side].cells.includes(c); const col = BOARD[c].group ? GROUPS[BOARD[c].group].color : '#3a3f48'; return `<div class="tcell ${on ? 'on' : ''} ${ok ? '' : 'no'}" data-s="${side}" data-c="${c}" style="--g:${col}"><span class="sw"></span>${gameIcon(c)}<span class="grow">${esc(BOARD[c].name)}${g.own[c].mort ? ' <span class="muted">(залог)</span>' : ''}</span></div>`; }).join('') || '<div class="muted">нет игр</div>';
  modal(`<div class="hd"><h2>Сделка с ${esc(them.name)}</h2><div class="muted">Отметь, что отдаёшь и что хочешь получить.</div></div><div class="bd">
    <div class="trade"><div><h3>Ты отдаёшь</h3>${list(me.id, 'give')}<label class="f">Деньги (есть ${$(me.money)})<input type="number" min="0" max="${me.money}" step="100" id="gm" value="${t.give.money || ''}" placeholder="0"></label>${me.unjail ? `<label class="row" style="font-size:13px"><input type="checkbox" id="gu" style="width:auto" ${t.give.unjail ? 'checked' : ''}> «Разбан»</label>` : ''}</div>
    <div><h3>${esc(them.name)} отдаёт</h3>${list(them.id, 'get')}<label class="f">Деньги (есть ${$(them.money)})<input type="number" min="0" max="${them.money}" step="100" id="tm2" value="${t.get.money || ''}" placeholder="0"></label>${them.unjail ? `<label class="row" style="font-size:13px"><input type="checkbox" id="tu" style="width:auto" ${t.get.unjail ? 'checked' : ''}> «Разбан»</label>` : ''}</div></div>
    <div class="tval" id="tv"></div>
    <div class="btnrow"><button class="ghost" id="cl">Отмена</button><button class="acc" id="go">Предложить</button></div></div>`, (r) => {
    r.querySelector('#cl').onclick = closeDlg;
    const gm = r.querySelector('#gm'), tm = r.querySelector('#tm2');
    // правила сделки (как на сервере): деньги с одной стороны, разница не больше чем в 2 раза
    const read = () => { t.give.money = Math.max(0, +gm.value | 0); t.get.money = Math.max(0, +tm.value | 0); t.give.unjail = r.querySelector('#gu')?.checked ? 1 : 0; t.get.unjail = r.querySelector('#tu')?.checked ? 1 : 0; };
    const val = (x) => x.cells.reduce((a, c) => a + BOARD[c].price, 0) + x.money + x.unjail * 500;
    const upd = () => {
      read();
      tm.disabled = t.give.money > 0; gm.disabled = t.get.money > 0;
      const a = val(t.give), b = val(t.get);
      const empty = !t.give.cells.length && !t.get.cells.length && !t.give.unjail && !t.get.unjail;
      const bad = empty ? 'Добавь в сделку хотя бы одну игру' : Math.max(a, b) > 2 * Math.min(a, b) ? 'Разница больше чем в 2 раза' : '';
      r.querySelector('#tv').innerHTML = `Отдаёшь ${$(a)} · получаешь ${$(b)}${bad ? ` <b>${bad}</b>` : ''}`;
      r.querySelector('#go').disabled = !!bad;
    };
    r.querySelectorAll('input').forEach((el) => (el.oninput = upd));
    r.querySelectorAll('.tcell:not(.no)').forEach((el) => (el.onclick = () => { const s = t[el.dataset.s], c = +el.dataset.c; s.cells = s.cells.includes(c) ? s.cells.filter((x) => x !== c) : [...s.cells, c]; el.classList.toggle('on'); upd(); }));
    upd();
    r.querySelector('#go').onclick = () => {
      read();
      send({ type: 'propose', offer: { to: t.to, give: t.give, get: t.get } });
      toast('Предложение отправлено'); closeDlg();
    };
  });
}

function incomingDlg(from, o) {
  const g = S.g, as = o.to !== g.meId ? o.to : undefined;
  modal(`<div class="hd"><h2>${esc(pname(from))} предлагает сделку${as ? ' (' + esc(pname(as)) + ')' : ''}</h2></div><div class="bd">
    <div class="row" style="align-items:flex-start"><div class="grow"><b>Ты получаешь</b><ul>${sideText(o.give)}</ul></div><div class="grow"><b>Ты отдаёшь</b><ul>${sideText(o.get)}</ul></div></div>
    <div class="btnrow"><button class="ghost" id="later">Позже</button><button class="danger" id="no">Отклонить</button><button class="acc" id="yes">Принять</button></div></div>`, (r) => {
    r.querySelector('#yes').onclick = () => { send({ type: 'answer', from, accept: true, as }); closeModal(); S.dlgOpen = null; };
    r.querySelector('#no').onclick = () => { send({ type: 'answer', from, accept: false, as }); closeModal(); S.dlgOpen = null; };
    r.querySelector('#later').onclick = () => { (S.dismissed ||= {})[from + o.at] = 1; closeModal(); S.dlgOpen = null; toast('Чтобы ответить, нажми на игрока'); };
  });
}

function auctionDlg() {
  const g = S.g, a = g.auction, c = BOARD[a.cell], me = g.players.find((p) => p.id === g.meId);
  const can = me && !me.out && !a.out.includes(me.id);
  const lead = a.by === g.meId;
  const step = (n) => a.high + n;
  const col = c.group ? GROUPS[c.group].color : '#3a3f48';
  modal(`<div class="ccard auc"><div class="head" style="--g:${col}">${gameIcon(a.cell, true)}<div class="grow"><h2>Аукцион</h2><div>${esc(c.name)} · цена ${$(c.price)}</div></div><div class="timer" id="auct"></div></div>
    <div class="bd"><div class="big money">${a.by ? $(a.high) : 'нет ставок'}</div><div class="who">${a.seller ? `продаёт ${esc(pname(a.seller))} · ` : ''}${a.by ? 'лидер: ' + esc(pname(a.by)) : 'ставка от ' + $(a.high + 100)}${a.out.length ? ' · пас: ' + a.out.map(pname).map(esc).join(', ') : ''}</div>
    ${can ? `<div class="btnrow" style="justify-content:center">${[100, 500, 1000].map((n) => `<button class="acc" data-b="${step(n)}" ${step(n) > me.money || lead ? 'disabled' : ''}>+${n}</button>`).join('')}<button class="ghost" data-b="0" ${lead ? 'disabled' : ''}>Пас</button></div>` : `<p class="muted" style="text-align:center">${me?.out ? 'Ты выбыл' : 'Ты спасовал'}</p>`}
    </div></div>`, (r) => {
    r.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => send({ type: 'bid', amount: +b.dataset.b })));
  });
  tickAuction();
}
function tickAuction() { const el = document.getElementById('auct'); if (el && S.g?.auction) { const s = Math.max(0, Math.ceil((S.g.auction.endsAt - (Date.now() + S.off)) / 1000)); el.textContent = s + ' с'; el.classList.toggle('low', s <= 5); } }

function endDlg() {
  const g = S.g;
  const won = (id) => (g.winners || []).includes(id);
  const rows = g.players.slice().sort((a, b) => won(b.id) - won(a.id) || b.money - a.money);
  modal(`<div class="hd"><h2>${g.winners?.length ? `Победа: ${g.winners.map((id) => esc(pname(id))).join(' и ')}!` : 'Партия окончена'}</h2></div>
    <div class="bd"><table class="tbl">${rows.map((p) => `<tr><td><span class="tok" style="background:${pcolor(p.id)}"></span> ${esc(p.name)}${p.id === g.meId ? ' (ты)' : ''}</td><td class="money">${$(p.money)}</td><td>${won(p.id) ? '★' : p.out ? 'банкрот' : ''}</td></tr>`).join('')}</table>
    <div class="btnrow">${amHost() ? '<button class="acc" id="again">Ещё партию</button><button id="lob">В лобби</button>' : ''}<button class="ghost" id="cl">Посмотреть поле</button></div></div>`, (r) => {
    r.querySelector('#cl').onclick = closeDlg;
    if (r.querySelector('#again')) { r.querySelector('#again').onclick = () => { closeDlg(); send({ type: 'restart' }); }; r.querySelector('#lob').onclick = () => { closeDlg(); send({ type: 'toLobby' }); }; }
  });
}

setInterval(() => {
  if (S.view !== 'room' || !S.g || S.g.phase !== 'playing') return;
  const t = document.getElementById('timer'); if (t) t.innerHTML = timerText();
  tickAuction();
}, 500);

const params = new URLSearchParams(location.search);
const startCode = (params.get('room') || '').toUpperCase();
if (startCode) { if (params.get('key')) ls.set('izd_key_' + startCode, params.get('key')); joinFlow(startCode, { key: params.get('key') || '' }); } else renderHome();

// общий профиль: ник поменяли (здесь или на другом устройстве) - обновить главную
onProfile((p) => { if (p) S.name = p.nick; if (S.view === 'home') renderHome(); });

// аватарка в лобби открывает меню: профиль, в друзья (в партии - своё меню игрока openPMenu)
playerMenus((pid) => { const p = S.g?.players.find((x) => x.id === pid); return p ? { name: p.name, acc: S.g.acc?.[pid] } : null; });
