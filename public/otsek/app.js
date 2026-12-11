import { nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { keepTyping } from '../shared/typing.js';
import { accJoin, pAv, playerMenus } from '../shared/players.js';
import { SIZE, C, ACTIONS, ACT_NAME, DIRS, DIR_NAME, TILES } from './defs.js';
import { tileSVG, ACT_ICON } from './tiles.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: (k) => { try { localStorage.removeItem(k); } catch {} } };
const COLORS = ['#e8c547', '#4fb3a6', '#e0795a', '#8fb8ff', '#c99bff', '#9ddb6a', '#ff9fc8', '#f5f5f5'];
const token = () => { let t = ls.get('o25_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('o25_token', t); } return t; };

const S = { name: nickFor('o25_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, sel: [], drawer: null, asPid: null, pushT: null, visionMode: false, retry: 0, fatal: false, off: 0, seenChat: 0 };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3400); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; const close = () => (r.innerHTML = ''); mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd"><p>${esc(text)}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="hz" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }

const RULES = `<ul class="rules">
  <li>Вы - узники в комплексе 5×5 отсеков. Все начинают в центре, остальные отсеки закрыты.</li>
  <li><b>Цель узников:</b> найти шлюз (он на краю), зайти в него всем живым и сдвинуть его за край комплекса.</li>
  <li>Каждый раунд все тайно выбирают <b>2 разных действия</b>, потом по очереди выполняют сначала первые, затем вторые. Направление выбираешь, когда приходит твоя очередь - а поле к тому времени может измениться.</li>
  <li><b>Подглядеть</b> - тайно посмотреть соседний отсек. <b>Шаг</b> - перейти в соседний (закрытый откроется и сработает). <b>Толкнуть</b> - вытолкнуть игрока из своего отсека в соседний. <b>Сдвиг</b> - сдвинуть свой ряд или столбец на клетку (центральные ряд и столбец не двигаются).</li>
  <li><b>Предатели:</b> среди узников есть тайные охранники (1 или 2). Они побеждают, если время выйдет или погибнет слишком много узников (1 при 4-5 игроках, 2 при 6-8). Врать в чате можно!</li>
  <li><b>Кооператив:</b> все за одно. Сначала найдите пульт - без него шлюз заперт. Раундов меньше.</li>
</ul>`;
const legend = () => `<div class="legend">${Object.entries(TILES).filter(([k]) => k !== 'CENTER').map(([k, d]) => `<div>${tileSVG(k)}</div><div><b>${d.name}</b>. ${esc(d.text)}</div>`).join('')}</div>`;

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/otsek/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  el.innerHTML = S.rooms.length ? S.rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max} · <span class="code" style="letter-spacing:1px">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm hz" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
function renderHome() {
  S.view = 'home';
  $app.innerHTML = `<div class="hazard"></div><div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    <div class="hero"><h1>ШЛ<span>ЮЗ</span></h1><p>Выберитесь из комплекса. Кто-то из своих - охранник.</p></div>
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="20" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Комплекс ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[2, 3, 4, 5, 6, 7, 8].map((n) => `<option ${n === 8 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="hz" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="hz" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}<h3 style="margin:12px 0 8px">Отсеки</h3>${legend()}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('o25_name', S.name); };
  mountName(document.getElementById('nm'));
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Комплекс ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value };
    try { const j = await (await fetch('/api/otsek/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('o25_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await getJSON('/api/otsek/rooms/' + code); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('o25_key_' + code);
  if (!S.name) return nameGate(code, info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('o25_in_' + code)) {
    return modal(`<div class="bd col"><h2>Пароль комнаты</h2><input id="pw" type="password"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="hz" id="ok">Войти</button></div></div>`, (r, close) => {
      r.querySelector('#c').onclick = () => { close(); renderHome(); };
      r.querySelector('#ok').onclick = () => { const pw = r.querySelector('#pw').value; close(); enterRoom(code, { password: pw }); };
    });
  }
  enterRoom(code, { key });
}
function nameGate(code, info, then) {
  $app.innerHTML = `<div class="hazard"></div><div class="page"><div class="hero"><h1>ШЛ<span>ЮЗ</span></h1><p>Тебя зовут в комплекс «${esc(info.name)}»</p></div>
    <form class="card col" id="nf"><label class="f">Твоё имя<input id="gn" maxlength="20" autocomplete="nickname"></label><button class="hz" type="submit">Войти</button></form></div>`;
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('o25_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room';
  if (key) ls.set('o25_key_' + code, key);
  history.replaceState(null, '', '/otsek?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/otsek/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => { S.retry = 0; ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, acc: accJoin() })); clearInterval(S.ping); S.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000); };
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
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="hz" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/otsek'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type === 'private') return toast((m.as && S.g ? `[${pname(m.as)}] ` : '') + m.text);
  if (m.type === 'react') return;
  if (m.type === 'state') {
    ls.set('o25_in_' + S.code, '1');
    entered('otsek', S.code);
    if (m.phase === 'end' && S.g && S.g.phase !== 'end' && m.result?.roles?.[m.meId]) { const r = m.result, role = r.roles[m.meId]; played('otsek', r.winner === 'pris' ? role === 'pris' : role === 'guard'); }
    const prev = S.g;
    S.off = m.now - Date.now();
    S.g = m;
    if (prev && (prev.phase !== m.phase || prev.round !== m.round)) { S.sel = []; S.pushT = null; S.visionMode = false; if (m.phase === 'program') S.asPid = null; if (m.phase !== 'end') document.getElementById('modal').innerHTML = ''; }
    if (prev?.step && m.step && (prev.step.pid !== m.step.pid || prev.step.slot !== m.step.slot)) { S.pushT = null; }
    autoPuppet(prev);
    const mine = isMyStep();
    if (mine && !(prev && prev.step && prev.step.pid === m.step.pid && prev.step.slot === m.step.slot)) { try { navigator.vibrate?.(100); } catch {} }
    keepTyping(render);
    if (m.phase === 'end' && (!prev || prev.phase !== 'end')) showResult();
  }
}
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name || '?';
const pcolor = (id) => COLORS[Math.max(0, S.g?.players.findIndex((p) => p.id === id)) % COLORS.length];

// режим тестировщика: за кого сейчас действует создатель
function autoPuppet(prev) {
  const g = S.g;
  if (!g.puppets || !amHost()) { S.asPid = null; return; }
  if (g.phase === 'exec' && g.step) {
    const p = g.players.find((q) => q.id === g.step.pid);
    if (p?.virtual && p.ctrl === 'host') S.asPid = p.id;
    else if (p?.id === g.meId) S.asPid = null;
  }
  if (g.phase === 'program') {
    const meP = g.players.find((q) => q.id === g.meId);
    if (S.asPid && g.players.find((q) => q.id === S.asPid)?.ready) S.asPid = null;
    if (!S.asPid && meP?.ready) { const nx = g.players.find((q) => q.virtual && q.ctrl === 'host' && q.alive && !q.ready); if (nx) S.asPid = nx.id; }
  }
}
// «глазами» кого смотрим
function V() {
  const g = S.g;
  if (S.asPid && g.puppets?.[S.asPid]) { const pp = g.puppets[S.asPid]; return { id: S.asPid, me: pp.me, grid: pp.grid, role: pp.role, as: S.asPid }; }
  return { id: g.meId, me: g.me, grid: g.grid, role: g.players.find((p) => p.id === g.meId)?.role, as: undefined };
}
function isMyStep() { const g = S.g; if (!g || g.phase !== 'exec' || !g.step) return false; const v = V(); return g.step.pid === v.id; }
const sendAs = (o) => send({ ...o, as: V().as });

// ---------- комната ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); }
const link = () => `${location.origin}/otsek?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
function chatHTML(items) { return items.map((c) => (c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>`)).join(''); }

function renderLobby() {
  const g = S.g, host = amHost(), st = g.settings;
  const min = st.testMode ? 1 : st.mode === 'coop' ? 2 : 4;
  $app.innerHTML = `<div class="hazard"></div><div class="page">
    <div class="row" style="margin-bottom:10px"><button class="sm ghost" id="leave">← Выйти</button><div class="grow"></div><span class="muted">${g.room.isPublic ? 'открытая' : 'приватная'}${g.room.locked ? ' · с паролем' : ''}</span></div>
    <div class="card col"><h2 style="margin:0">${esc(g.room.name)}</h2>
      <div class="row"><span class="muted">Код:</span><span class="code" style="font-size:24px">${g.room.code}</span><div class="grow"></div><button class="sm" id="cpc">Копировать</button></div>
      <div class="muted" style="font-size:12px;word-break:break-all">${esc(link())}</div>
      <div class="row"><button class="hz grow" id="share">Позвать друзей</button><button id="cpl">Ссылка</button></div></div>
    <div class="card"><h2>Узники ${g.players.length}/${g.room.max}</h2>
      ${g.players.map((p, i) => `<div class="pl">${pAv(p.name, g.acc?.[p.id], 26, { pid: p.id, ring: COLORS[i % 8] })}<span class="dot ${p.online ? 'on' : ''}"></span>
        <span class="grow" ${host && p.virtual ? `data-rn="${p.id}" style="cursor:pointer"` : ''}>${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.id === g.hostId ? ' ★' : ''}</span>
        ${host && st.testMode && st.mode !== 'coop' ? `<button class="sm ${g.traitors?.includes(p.id) ? 'danger' : 'ghost'}" data-tr="${p.id}" title="Сделать охранником">${g.traitors?.includes(p.id) ? 'Охранник' : 'Узник?'}</button>` : ''}
        ${host && p.virtual ? `<button class="sm ${p.ctrl === 'bot' ? 'hz' : ''}" data-bc="${p.id}">${p.ctrl === 'bot' ? 'Бот' : 'Хожу я'}</button><button class="sm danger" data-rb="${p.id}">✕</button>` : host && p.id !== g.meId ? `<button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('')}
    </div>
    <div class="card col"><h2 style="margin:0">Режим</h2>
      <div class="seg" id="mode"><button data-m="suspicion" class="${st.mode === 'suspicion' ? 'on' : ''}" ${host ? '' : 'disabled'}>Предатели</button><button data-m="coop" class="${st.mode === 'coop' ? 'on' : ''}" ${host ? '' : 'disabled'}>Кооператив</button></div>
      <div class="muted" style="font-size:13px">${st.mode === 'coop' ? 'Все за одно. Найдите пульт, потом шлюз. 8 раундов. От 2 игроков.' : 'Среди узников есть тайные охранники. 10 раундов. От 4 игроков.'}</div>
      ${host ? `<div class="row"><label class="f grow">Время на действие<select id="at">${[0, 30, 45, 60, 90].map((v) => `<option value="${v}" ${st.actTime === v ? 'selected' : ''}>${v ? v + ' с' : 'без'}</option>`).join('')}</select></label>
        <label class="f grow">На планирование<select id="pt">${[0, 30, 60, 90, 120].map((v) => `<option value="${v}" ${st.progTime === v ? 'selected' : ''}>${v ? v + ' с' : 'без'}</option>`).join('')}</select></label></div>
        <label class="row" style="font-size:14px"><input type="checkbox" id="tm" style="width:auto" ${st.testMode ? 'checked' : ''}> Режим тестировщика (боты)</label>
        ${st.testMode && st.mode !== 'coop' ? '<div class="muted" style="font-size:13px">Нажми «Узник?» у игрока, чтобы сделать его охранником. Видишь это только ты. Никого не отметил - роли случайные.</div>' : ''}
        ${st.testMode ? `<div class="row"><button class="grow" id="ab">+ Добавить бота</button><button id="allb">Все - боты</button><button id="allh">Все - я</button></div>` : ''}` : ''}
      ${host ? `<button class="hz" id="start" ${g.players.length < min ? 'disabled' : ''}>${g.players.length < min ? `Нужно минимум ${min}` : 'Начать'}</button>` : '<div class="muted">Ждём, пока создатель начнёт игру…</div>'}
    </div>
    <div class="card col"><h2 style="margin:0">Чат</h2><div id="msgs" style="max-height:200px;overflow-y:auto">${chatHTML(g.chat)}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}<h3 style="margin:12px 0 8px">Отсеки</h3>${legend()}</details></div>
  </div>`;
  const q = (id) => document.getElementById(id);
  q('leave').onclick = leave;
  q('cpc').onclick = () => copy(g.room.code); q('cpl').onclick = () => copy(link());
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Шлюз', text: `Заходи в комплекс! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  document.querySelectorAll('[data-tr]').forEach((b) => (b.onclick = () => send({ type: 'setTraitor', id: b.dataset.tr, on: !g.traitors?.includes(b.dataset.tr) })));
  document.querySelectorAll('[data-bc]').forEach((b) => (b.onclick = () => { const p = g.players.find((x) => x.id === b.dataset.bc); send({ type: 'botCtrl', id: p.id, ctrl: p.ctrl === 'bot' ? 'host' : 'bot' }); }));
  document.querySelectorAll('[data-rn]').forEach((b) => (b.onclick = () => modal(`<div class="bd col"><h2>Имя</h2><input id="bn" maxlength="20" value="${esc(pname(b.dataset.rn))}"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="hz" id="ok">OK</button></div></div>`, (r, close) => { r.querySelector('#c').onclick = close; r.querySelector('#ok').onclick = () => { send({ type: 'botName', id: b.dataset.rn, name: r.querySelector('#bn').value }); close(); }; })));
  if (host) {
    document.querySelectorAll('#mode button').forEach((b) => (b.onclick = () => send({ type: 'settings', mode: b.dataset.m })));
    q('at').onchange = (e) => send({ type: 'settings', actTime: +e.target.value });
    q('pt').onchange = (e) => send({ type: 'settings', progTime: +e.target.value });
    q('tm').onchange = (e) => send({ type: 'settings', testMode: e.target.checked });
    if (q('ab')) { q('ab').onclick = () => send({ type: 'addBot' }); q('allb').onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: 'bot' }); q('allh').onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: 'host' }); }
    q('start').onclick = () => send({ type: 'start' });
  }
  bindChat(); const ms = q('msgs'); ms.scrollTop = ms.scrollHeight;
}
function bindChat() { const ci = document.getElementById('ci'); if (!ci) return; const go = () => { const t = ci.value.trim(); if (t) { send({ type: 'chat', text: t }); ci.value = ''; } }; { const cs = document.getElementById('cs'); cs.onclick = go; cs.onpointerdown = (e) => e.preventDefault(); ci.enterKeyHint = 'send'; } ci.onkeydown = (e) => { if (e.key === 'Enter') go(); }; }
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { modal(`<div class="bd col"><input value="${esc(t)}" readonly><button class="hz" id="ok">OK</button></div>`, (r, c) => (r.querySelector('#ok').onclick = c)); } }
function leave() {
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/otsek'); renderHome(); };
  if (S.g && S.g.phase !== 'lobby' && S.g.phase !== 'end') ask('Выйти из идущей игры? Вернуться можно по ссылке.', go); else go();
}

// ---------- игра ----------
function myPos() { const v = V(); const p = S.g.players.find((q) => q.id === v.id); return p && p.x != null ? { x: p.x, y: p.y } : null; }

function targets() {
  const g = S.g, v = V(), T = { cells: new Map(), toks: new Set(), arrows: [], vision: false };
  if (S.visionMode && v.me?.vision) { T.vision = true; v.grid.forEach((row, y) => row.forEach((c, x) => { if (!c.open) T.cells.set(`${x},${y}`, { vision: true }); })); return T; }
  if (!isMyStep()) return T;
  const a = g.step.a, pos = myPos(); if (!pos) return T;
  const here = v.grid[pos.y][pos.x];
  const nbr = () => Object.entries(DIRS).forEach(([d, [dx, dy]]) => { const x = pos.x + dx, y = pos.y + dy; if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) T.cells.set(`${x},${y}`, { dir: d }); });
  if (a === 'look' && here.t !== 'DARK') nbr();
  if (a === 'move') nbr();
  if (a === 'push' && here.t !== 'CENTER') {
    if (!S.pushT) g.players.forEach((p) => { if (p.id !== v.id && p.alive && p.x === pos.x && p.y === pos.y) T.toks.add(p.id); });
    else nbr();
  }
  if (a === 'control') {
    if (pos.y !== C) T.arrows.push({ axis: 'row', line: pos.y });
    if (pos.x !== C) T.arrows.push({ axis: 'col', line: pos.x });
  }
  return T;
}

function hintText(T) {
  const g = S.g, v = V();
  if (g.phase === 'program') {
    const me = g.players.find((p) => p.id === v.id);
    if (!me?.alive) return 'Ты выбыл. Наблюдай.';
    if (me.ready) return 'Готово. Ждём остальных…';
    return v.me?.maxActions === 1 ? 'Холодный отсек: выбери 1 действие.' : 'Выбери 2 разных действия по порядку.';
  }
  if (g.phase === 'exec' && g.step) {
    if (!isMyStep()) return `${pname(g.step.pid)}: ${ACT_NAME[g.step.a]}`;
    const a = g.step.a;
    if (a === 'look') return T.cells.size ? 'Нажми на соседний отсек, чтобы подглядеть.' : 'Из тёмного отсека не видно - пропусти.';
    if (a === 'move') return 'Нажми на соседний отсек, куда шагнуть.';
    if (a === 'push') return S.pushT ? `Куда толкнуть ${pname(S.pushT)}?` : T.toks.size ? 'Нажми на фишку игрока в своём отсеке.' : 'Толкать некого - пропусти.';
    if (a === 'control') return T.arrows.length ? 'Нажми стрелку - сдвинуть свой ряд или столбец.' : 'Ты в центральном ряду и столбце - двигать нечего.';
  }
  if (S.visionMode) return 'Обзор: нажми на любой закрытый отсек.';
  return '';
}

function renderGame() {
  const g = S.g, v = V(), T = targets();
  const me = g.players.find((p) => p.id === v.id);
  const left = g.deadline ? Math.max(0, Math.ceil((g.deadline - (Date.now() + S.off)) / 1000)) : null;
  const banner = g.phase === 'program' ? `Раунд ${g.round}: планирование${left != null ? ` · ${left} с` : ''}` : g.phase === 'exec' && g.step ? (isMyStep() ? `Твой ход: ${ACT_NAME[g.step.a]}` : `Ходит ${pname(g.step.pid)} · ${ACT_NAME[g.step.a]}`) + (left != null ? ` · ${left} с` : '') : g.phase === 'end' ? 'Игра окончена' : '';
  const pos = myPos();
  // клетки
  let cells = '';
  v.grid.forEach((row, y) => row.forEach((c, x) => {
    const k = `${x},${y}`, tg = T.cells.get(k);
    const toks = g.players.filter((p) => p.x === x && p.y === y).map((p) => `<span class="tok ${p.alive ? '' : 'dead'} ${T.toks.has(p.id) ? 'tgtp' : ''}" data-tok="${p.id}" style="background:${pcolor(p.id)}" title="${esc(p.name)}">${esc(p.name[0] || '?')}</span>`).join('');
    const myline = pos && g.phase === 'exec' && isMyStep() && g.step.a === 'control' && ((pos.y === y && y !== C) || (pos.x === x && x !== C));
    cells += `<div class="cell ${tg ? 'tgt' : ''} ${myline ? 'myline' : ''}" data-x="${x}" data-y="${y}">${tileSVG(c.open ? c.t : null)}${c.peek ? `<div class="peek">${esc(TILES[c.peek]?.name || '')}</div>` : ''}<div class="toks">${toks}</div></div>`;
  }));
  // стрелки сдвига
  let arrows = '';
  for (const ar of T.arrows) {
    const pct = (i) => `calc(${(i + 0.5) * 20}% - 13px)`;
    if (ar.axis === 'row') arrows += `<button class="arrow" data-ax="row" data-d="-1" style="left:-30px;top:${pct(ar.line)}">◀</button><button class="arrow" data-ax="row" data-d="1" style="right:-30px;top:${pct(ar.line)}">▶</button>`;
    else arrows += `<button class="arrow" data-ax="col" data-d="-1" style="top:-30px;left:${pct(ar.line)}">▲</button><button class="arrow" data-ax="col" data-d="1" style="bottom:-30px;left:${pct(ar.line)}">▼</button>`;
  }
  const slot = (p, i) => { const s = p.prog?.[i]; if (!s) return `<span class="slot"></span>`; return `<span class="slot ready ${s.a ? 'shown' : ''} ${s.done ? 'done' : ''}">${s.a ? ACT_ICON[s.a] : ''}</span>`; };
  const progPanel = () => {
    const max = v.me?.maxActions || 2;
    return `<div class="acts">${ACTIONS.map((a) => { const i = S.sel.indexOf(a); return `<button class="act ${i >= 0 ? 'sel' : ''}" data-a="${a}">${ACT_ICON[a]}${ACT_NAME[a]}<span class="n">${i >= 0 ? i + 1 : ''}</span></button>`; }).join('')}</div>
      <div class="btnrow"><button class="ghost" id="clr">Сбросить</button><button class="hz" id="rdy" ${S.sel.length !== max ? 'disabled' : ''}>Готово</button></div>`;
  };
  const showProg = g.phase === 'program' && me?.alive && !me.ready;
  const puppetSw = g.puppets && amHost() && g.phase !== 'end' ? `<div class="as-sw"><span class="muted">За кого:</span><button class="${!S.asPid ? 'on' : ''}" data-as="">Я</button>${g.players.filter((p) => p.virtual).map((p) => `<button class="${S.asPid === p.id ? 'on' : ''}" data-as="${p.id}">${esc(p.name)}${p.ctrl === 'bot' ? ' (бот)' : g.phase === 'program' && !p.ready && p.alive ? ' •' : ''}</button>`).join('')}</div>` : '';
  const unread = g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length;
  $app.innerHTML = `<div class="game">
    <div class="top"><button class="sm ghost" id="back">←</button><span class="t">Раунд ${g.round}/${g.rounds}</span>
      <span class="badge" title="Погибших узников / предел">☠ ${g.deaths}/${g.deathLimit}</span>${g.settings.mode === 'coop' ? `<span class="badge">${g.keyOn ? 'выход открыт' : 'нужен ключ'}</span>` : ''}
      <div class="grow"></div>${v.role ? `<span class="badge ${v.role}">${S.asPid ? esc(pname(S.asPid)) + ': ' : ''}${v.role === 'guard' ? 'Охранник' : 'Узник'}</span>` : ''}
      <button class="sm" id="logb">Журнал${unread ? ` (${unread})` : ''}</button></div>
    <div class="banner ${isMyStep() || showProg ? 'mine' : ''}">${banner}</div>
    <div class="players">${g.players.map((p) => `<div class="pchip ${g.step?.pid === p.id ? 'cur' : ''} ${p.alive ? '' : 'dead'}"><div class="nm">${pAv(p.name, g.acc?.[p.id], 18, { pid: p.id, ring: pcolor(p.id), cls: 'mr' })}${esc(p.name)}${p.id === g.hostId ? ' ★' : ''}${p.virtual ? (p.ctrl === 'bot' ? ' ⚙' : ' ✋') : ''}${p.online || p.virtual ? '' : ' <span class="muted">офф</span>'}</div>
      <div class="slots">${slot(p, 0)}${slot(p, 1)}${p.jailed ? '<span class="muted">в клетке</span>' : ''}${p.spikes ? '<span style="color:#ff9f8f">пресс!</span>' : ''}${p.role && p.id !== g.meId ? `<span class="badge ${p.role}">${p.role === 'guard' ? 'охр' : 'узн'}</span>` : ''}</div>
      ${amHost() && !p.online && !p.virtual && p.id !== g.meId && g.phase !== 'end' ? `<button class="sm danger" data-k="${p.id}">Исключить</button>` : ''}</div>`).join('')}</div>
    <div class="boardwrap"><div class="board" id="bd">${cells}${arrows}</div></div>
    <div class="bottom">${puppetSw}<div class="hint">${esc(hintText(T))}</div>
      ${showProg ? progPanel() : ''}
      ${isMyStep() ? `<div class="btnrow">${S.pushT ? '<button class="ghost" id="pcancel">Другой игрок</button>' : ''}<button class="ghost" id="skip">Пропустить действие</button></div>` : ''}
      ${v.me?.vision && g.phase !== 'end' ? `<div class="btnrow"><button class="hz" id="vis">${S.visionMode ? 'Отмена обзора' : 'Обзор: посмотреть закрытый отсек'}</button></div>` : ''}
      ${g.phase === 'end' ? `<div class="btnrow"><button class="hz" id="res">Итоги</button></div>` : ''}
    </div></div>
    ${S.drawer ? drawerHTML() : ''}`;

  const q = (id) => document.getElementById(id);
  q('back').onclick = leave;
  q('logb').onclick = () => { S.drawer = 'log'; renderGame(); };
  document.querySelectorAll('[data-as]').forEach((b) => (b.onclick = () => { S.asPid = b.dataset.as || null; S.sel = []; renderGame(); }));
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => ask(`Исключить ${pname(b.dataset.k)} из игры?`, () => send({ type: 'kick', id: b.dataset.k }))));
  document.querySelectorAll('.act').forEach((b) => (b.onclick = () => {
    const a = b.dataset.a, max = v.me?.maxActions || 2, i = S.sel.indexOf(a);
    if (i >= 0) S.sel.splice(i, 1); else if (S.sel.length < max) S.sel.push(a); else { S.sel.shift(); S.sel.push(a); }
    renderGame();
  }));
  if (q('clr')) q('clr').onclick = () => { S.sel = []; renderGame(); };
  if (q('rdy')) q('rdy').onclick = () => { sendAs({ type: 'program', acts: S.sel }); S.sel = []; };
  if (q('skip')) q('skip').onclick = () => { sendAs({ type: 'act', skip: true }); S.pushT = null; };
  if (q('pcancel')) q('pcancel').onclick = () => { S.pushT = null; renderGame(); };
  if (q('vis')) q('vis').onclick = () => { S.visionMode = !S.visionMode; renderGame(); };
  if (q('res')) q('res').onclick = showResult;
  document.querySelectorAll('.cell.tgt').forEach((el) => (el.onclick = () => {
    const tg = T.cells.get(`${el.dataset.x},${el.dataset.y}`);
    if (tg.vision) { sendAs({ type: 'vision', x: +el.dataset.x, y: +el.dataset.y }); S.visionMode = false; return; }
    if (g.step.a === 'push') { sendAs({ type: 'act', target: S.pushT, dir: tg.dir }); S.pushT = null; return; }
    sendAs({ type: 'act', dir: tg.dir });
  }));
  document.querySelectorAll('.tok.tgtp').forEach((el) => (el.onclick = (e) => { e.stopPropagation(); S.pushT = el.dataset.tok; renderGame(); }));
  document.querySelectorAll('.arrow').forEach((b) => (b.onclick = () => sendAs({ type: 'act', axis: b.dataset.ax, dir: +b.dataset.d })));
  if (S.drawer) bindDrawer();
}

function drawerHTML() {
  const g = S.g, tab = S.drawer;
  const body = tab === 'chat' ? chatHTML(g.chat) : g.log.map((l) => `<div class="${l.sys ? 'sys' : ''}">${esc(l.text)}</div>`).join('');
  return `<div class="drawer" id="dr"><div class="in"><div class="tabs"><button class="sm ${tab === 'log' ? 'on' : ''}" data-t="log">Журнал</button><button class="sm ${tab === 'chat' ? 'on' : ''}" data-t="chat">Чат</button><button class="sm" data-t="rules">Правила</button><div class="grow"></div><button class="sm" id="dc">✕</button></div>
    <div class="body" id="db">${tab === 'rules' ? RULES + legend() : body || '<span class="muted">Пусто</span>'}</div>
    ${tab === 'chat' ? '<div class="foot"><input id="ci" maxlength="200" placeholder="Сообщение (можно и соврать)"><button id="cs">➤</button></div>' : ''}</div></div>`;
}
function bindDrawer() {
  if (S.drawer === 'chat') S.seenChat = Date.now() + S.off;
  const b = document.getElementById('db'); b.scrollTop = b.scrollHeight;
  document.querySelectorAll('[data-t]').forEach((x) => (x.onclick = () => { S.drawer = x.dataset.t; renderGame(); }));
  document.getElementById('dc').onclick = () => { S.drawer = null; renderGame(); };
  document.getElementById('dr').onclick = (e) => { if (e.target.id === 'dr') { S.drawer = null; renderGame(); } };
  bindChat();
}

function showResult() {
  const g = S.g, r = g.result; if (!r) return;
  const won = (role) => (r.winner === 'pris' ? role === 'pris' : role === 'guard');
  modal(`<div class="hd"><h2>${r.winner === 'pris' ? 'Побег удался!' : g.settings.mode === 'coop' ? 'Комплекс победил' : 'Охрана победила'}</h2><div class="muted">${esc(r.why)}</div></div>
    <div class="bd"><table class="tbl">${g.players.map((p) => `<tr><td>${pAv(p.name, g.acc?.[p.id], 22, { pid: p.id, ring: pcolor(p.id), cls: 'mr' })}${esc(p.name)}${p.id === g.meId ? ' (ты)' : ''}</td><td>${r.roles[p.id] === 'guard' ? '<span class="badge guard">охранник</span>' : '<span class="badge pris">узник</span>'}</td><td>${p.alive ? '' : '☠'}</td><td>${won(r.roles[p.id]) ? '★' : ''}</td></tr>`).join('')}</table>
    <div class="btnrow">${amHost() ? '<button class="hz" id="again">Ещё партию</button><button id="lob">В лобби</button>' : ''}<button class="ghost" id="cl">Посмотреть поле</button></div></div>`, (root, close) => {
    root.querySelector('#cl').onclick = close;
    if (root.querySelector('#again')) { root.querySelector('#again').onclick = () => { close(); send({ type: 'restart' }); }; root.querySelector('#lob').onclick = () => { close(); send({ type: 'toLobby' }); }; }
  });
}

setInterval(() => { if (S.view === 'room' && S.g && S.g.deadline && S.g.phase !== 'lobby' && !document.querySelector('.ov') && !S.drawer && !document.activeElement?.matches?.('input')) renderGame(); }, 1000);

const params = new URLSearchParams(location.search);
const startCode = (params.get('room') || '').toUpperCase();
if (startCode) { if (params.get('key')) ls.set('o25_key_' + startCode, params.get('key')); joinFlow(startCode, { key: params.get('key') || '' }); } else renderHome();

// общий профиль: ник поменяли (здесь или на другом устройстве) - обновить главную
onProfile((p) => { if (p) S.name = p.nick; if (S.view === 'home') renderHome(); });

// аватарка игрока открывает меню: профиль, в друзья
playerMenus((pid) => { const p = S.g?.players.find((x) => x.id === pid); return p ? { name: p.name, acc: S.g.acc?.[pid] } : null; });
