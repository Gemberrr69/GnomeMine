import { profile, nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { accJoin, pAv, playerMenus } from '../shared/players.js';
import { THEMES, THEME_ORDER } from './words.js';
import { skinsFor, webglOk, SKIN_NAME } from './table3d.js';
import { SKINS, MODELS } from './skins.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const token = () => { let t = ls.get('spy_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('spy_token', t); } return t; };
const EXTRA_MIN = 7;
const SEAT = ['#d9a441', '#4fae73', '#5b8fd6', '#c8463b', '#a46ad0', '#3fb0b0', '#d0743a', '#8aa04a', '#c95b8c', '#7c8aa0'];

const S = { name: nickFor('spy_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, seenChat: 0, drawer: null, open: false, draft: '', pickT: null };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; const close = () => (r.innerHTML = ''); r.querySelector('.ov').onclick = (e) => { if (e.target.classList.contains('ov')) close(); }; mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd col"><p style="margin:0">${text}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="pri" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }

const RULES = `<ul class="rules">
  <li>Всем раздаётся одно загаданное слово, кроме шпиона. Шпион видит только список всех возможных слов.</li>
  <li>По очереди задаёте друг другу вопросы. Кто ответил, спрашивает следующим. Нельзя сразу спросить того, кто спросил тебя.</li>
  <li>Спрашивай так, чтобы свои поняли, что ты в теме, а шпион не догадался, о чём речь.</li>
  <li>Когда каждый спросил по разу, круг закончен: можно начать голосование. Если за него больше половины, голосуете за любого или пропускаете.</li>
  <li>Игрок выбывает, только если за него больше половины голосов. Выгнали шпиона - у него последняя попытка: выбрать слово из списка (40 с). Угадал - шпион победил, нет - мирные. Выгнали мирного - смотря по настройке: шпион победил или мирный выбывает.</li>
  <li>Шпион в любой момент может назвать слово из списка. Угадал - победил, ошибся - проиграл.</li>
  <li><b>Классика:</b> загадано место, у каждого мирного там своя роль. <b>Классика+:</b> слова из выбранных тем, без ролей.</li>
  <li><b>Extra</b> (от 7 игроков): два шпиона, которые не знают друг друга, и личные пометки на игроках.</li>
</ul>`;

// ---------- главная ----------
let roomsTimer = null, D3DRAW = null;
onProfile(() => { if (S.view === 'home') D3DRAW?.(); });
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/spy/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  const rooms = S.rooms.rooms || S.rooms;
  el.innerHTML = rooms.length ? rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max} · <span class="code" style="letter-spacing:1px">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm pri" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
const HERO = (sub) => `<div class="hero"><span class="stamp">Секретно</span><h1>Шпион</h1><p>${sub}</p></div>`;
function renderHome() {
  S.view = 'home';
  $app.innerHTML = `<div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    ${HERO('Все знают слово, кроме одного. Найди его по ответам.')}
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="18" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Дело ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${n === 10 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="pri" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="pri" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('spy_name', S.name); };
  mountName(document.getElementById('nm'));
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  // 3D-стол: только у администратора, остальные про него не знают (сервер тоже проверяет)
  const d3box = document.createElement('div'); document.getElementById('create').before(d3box);
  const drawD3 = () => { const had = document.getElementById('d3'), on = had?.checked; d3box.innerHTML = profile()?.admin ? `<label class="ck"><input type="checkbox" id="d3" ${on ? 'checked' : ''}> 3D-стол (комнаты нет в списке, зови по ссылке)</label>` : ''; };
  drawD3(); D3DRAW = drawD3;
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Дело ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value, ...(document.getElementById('d3')?.checked ? { d3: true, isPublic: false } : {}) };
    try { const j = await (await fetch('/api/spy/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('spy_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await getJSON('/api/spy/rooms/' + code); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('spy_key_' + code);
  if (!S.name) return nameGate(info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('spy_in_' + code)) {
    return modal(`<div class="bd col"><h2>Пароль комнаты</h2><input id="pw" type="password"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="pri" id="ok">Войти</button></div></div>`, (r, close) => {
      r.querySelector('#c').onclick = () => { close(); renderHome(); };
      r.querySelector('#ok').onclick = () => { const pw = r.querySelector('#pw').value; close(); enterRoom(code, { password: pw }); };
    });
  }
  enterRoom(code, { key });
}
function nameGate(info, then) {
  $app.innerHTML = `<div class="page">${HERO(`Тебя зовут в дело «${esc(info.name)}»`)}
    <form class="card col" id="nf"><label class="f">Твоё имя<input id="gn" maxlength="18" autocomplete="nickname"></label><button class="pri" type="submit">Войти</button></form></div>`;
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('spy_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room';
  if (key) ls.set('spy_key_' + code, key);
  history.replaceState(null, '', '/spy?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/spy/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => { S.retry = 0; ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, acc: accJoin() })); clearInterval(S.ping); S.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000); };
  ws.onmessage = (e) => { if (e.data === 'pong') return; onMsg(JSON.parse(e.data)); };
  ws.onclose = (e) => { if (S.ws !== ws || S.fatal || S.view !== 'room' || (e.code >= 4001 && e.code <= 4005) || e.code === 4404) return; setTimeout(() => S.view === 'room' && !S.fatal && connect(), Math.min(8000, 500 * 2 ** S.retry++)); };
}
keepAlive({ ws: () => S.ws, active: () => S.view === 'room' && !S.fatal, reconnect: connect });
const send = (o) => (S.ws?.readyState === 1 ? (S.ws.send(JSON.stringify(o)), true) : (toast('Нет соединения…', true), false));
const amHost = () => S.g && S.g.hostId === S.g.meId;
const me = () => S.g?.players.find((p) => p.id === S.g.meId);
const pidx = (id) => Math.max(0, S.g?.players.findIndex((p) => p.id === id));
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name || '?';
const pcolor = (id) => SEAT[pidx(id) % SEAT.length];
const isOut = (id) => !!S.g?.out?.[id];
const iAmOut = () => isOut(S.g?.meId);
const chatOn = () => S.g?.settings.chat !== false;
const sleft = () => (S.g?.deadline ? Math.max(0, Math.ceil((S.g.deadline - (Date.now() + S.off)) / 1000)) : null);
const tok = (id, sz = 20, menu = true) => pAv(pname(id), S.g?.acc?.[id], sz, { pid: menu ? id : null, ring: pcolor(id) });
const LIVE = ['ask', 'answer', 'call', 'vote', 'last'];
const live = () => LIVE.includes(S.g?.phase);

document.addEventListener('change', (e) => { if (e.target.matches?.('select, input[type=checkbox], input[type=radio]')) e.target.blur(); });
function buzz() { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(60); } catch {} }
function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); try { localStorage.removeItem('spy_in_' + S.code); localStorage.removeItem('spy_key_' + S.code); } catch {} S.key = ''; return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="pri" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/spy'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type === 'look') { T3?.look(m.id, m.y, m.p); return; }
  if (m.type !== 'state') return;
  ls.set('spy_in_' + S.code, '1'); if (m.room?.invite) ls.set('spy_key_' + S.code, m.room.invite);
  entered('spy', S.code);
  const prev = S.g;
  if (m.phase === 'end' && prev && prev.phase !== 'end' && m.players?.some((p) => p.id === m.meId)) played('spy', m.result?.win === (m.spies?.includes(m.meId) ? 'spies' : 'civ'));
  S.off = m.now - Date.now();
  S.g = m;
  if (!prev || prev.gameNo !== m.gameNo) { S.open = false; S.draft = ''; S.pickT = null; }
  const stepKey = (g) => g ? [g.phase, g.circle, g.asked, g.asker, g.target].join('|') : '';
  const stepChanged = stepKey(prev) !== stepKey(m);
  if (stepChanged) { S.pickT = null; if (prev?.phase !== m.phase && m.phase !== 'end') document.getElementById('modal').innerHTML = ''; }
  if (stepChanged && m.phase === 'last' && m.lastSpy === m.meId) S.drawer = null; // список слов внизу, панель мешает
  if (prev && stepChanged && ((m.phase === 'ask' && m.asker === m.meId) || (m.phase === 'answer' && m.target === m.meId) || (m.phase !== prev.phase && (m.phase === 'call' || m.phase === 'vote')) || (m.phase === 'last' && m.lastSpy === m.meId))) buzz();
  const ae = document.activeElement;
  if (!stepChanged && ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName) && ae.closest('#app, #modal')) return softUpdate();
  if (!stepChanged && document.querySelector('#modal .ov') && m.phase !== 'lobby') return softUpdate();
  render();
  if (m.phase === 'end' && prev && prev.phase !== 'end') setTimeout(showResult, 700);
}
function softUpdate() {
  const g = S.g;
  if (g.phase === 'lobby') { const ms = document.getElementById('msgs'); if (ms) { ms.innerHTML = chatHTML(g.chat); ms.scrollTop = ms.scrollHeight; } return; }
  const pl = document.querySelector('.players'); if (pl) { pl.innerHTML = playersHTML(); bindPlayers(); }
  const db = document.getElementById('db'); if (db && S.drawer === 'chat') { db.innerHTML = chatHTML(g.chat); db.scrollTop = db.scrollHeight; }
  const cb = document.getElementById('chatb'); if (cb) cb.textContent = chatLabel();
  const pm = document.getElementById('pmsgs'); if (pm) { pm.innerHTML = chatHTML(g.chat) || '<span class="muted">Пусто</span>'; pm.scrollTop = pm.scrollHeight; S.seenChat = Date.now() + S.off; }
  const wt = document.getElementById('wait'); if (wt) wt.textContent = waitText();
}
setInterval(() => { const l = sleft(); document.querySelectorAll('.tmr').forEach((t) => { if (l != null) t.textContent = l; }); }, 500);

// ---------- лобби ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); }
const link = () => `${location.origin}/spy?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
function chatHTML(items) { return items.map((c) => (c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>`)).join(''); }
const seg = (id, opts, cur, dis) => `<div class="seg" id="${id}">${opts.map(([v, n]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}" ${dis}>${n}</button>`).join('')}</div>`;

// выбор скина для 3D-стола (у всех разные; не выбрал - достанется свободный при старте)
let THUMBS = null, thumbsBusy = false;
function skinsCardHTML() {
  const g = S.g, mine = g.players.find((p) => p.id === g.meId)?.skin;
  const owner = Object.fromEntries(g.players.filter((p) => p.skin).map((p) => [p.skin, p]));
  return `<div class="card col"><div class="row"><h2 class="grow" style="margin:0">Твой скин</h2><span class="muted">${mine ? esc(SKIN_NAME[mine]) : 'не выбран'}</span></div>
    <div class="skins">${SKINS.map(([k, nm]) => { const o = owner[k], busy = o && o.id !== g.meId && !o.virtual;
      return `<button class="sk ${k === mine ? 'on' : ''}" data-skin="${k}" ${busy ? 'disabled' : ''} title="${esc(nm)}">${MODELS[k] ? `<img src="/spy/models/thumbs/${k}.webp" alt="" loading="lazy">` : THUMBS ? `<img src="${THUMBS[k]}" alt="">` : ''}<span>${esc(nm)}</span>${o && o.id !== g.meId ? `<i>${esc(o.name)}</i>` : ''}</button>`; }).join('')}</div>
    <div class="muted" style="font-size:13px">За столом ты смотришь глазами своего скина. Не выбрал - дадим свободный.</div>
    <details class="credits"><summary>Авторы моделей</summary><div id="credits" class="muted">Загрузка…</div></details></div>`;
}
let CREDITS = null;
function bindSkins() {
  const det = document.querySelector('.credits');
  if (det) det.ontoggle = async () => {
    if (!det.open) return;
    try { CREDITS = CREDITS || await (await fetch('/spy/models/credits.json')).json(); } catch { return; }
    const box = document.getElementById('credits'); if (!box) return;
    box.innerHTML = CREDITS.map((c) => `<div>${esc(c.name)}: <a href="${esc(c.source)}" target="_blank" rel="noopener">«${esc(c.title)}»</a>, автор <a href="${esc(c.authorUrl)}" target="_blank" rel="noopener">${esc(c.author)}</a>, <a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener">${esc(c.license)}</a>${c.modified ? ', изменена (упрощена, убрано окружение)' : ''}.</div>`).join('') + '<div>Модели со Sketchfab, сайт бесплатный, без рекламы и оплаты. Остальные скины нарисованы для сайта.</div>';
  };
  document.querySelectorAll('[data-skin]').forEach((b) => (b.onclick = () => send({ type: 'skin', skin: b.dataset.skin })));
  if (!THUMBS && !thumbsBusy && webglOk() && SKINS.some(([k]) => !MODELS[k])) {
    thumbsBusy = true;
    import('./table3d.js').then((m) => m.thumbs()).then((t) => { THUMBS = t; const c = document.querySelector('.skins'); if (c && S.g?.phase === 'lobby') { c.closest('.card').outerHTML = skinsCardHTML(); bindSkins(); } }).catch(() => {});
  }
}
function renderLobby() { renderLobby0(); const pc = [...document.querySelectorAll('.page .card')].find((c) => c.querySelector('.pl')); if (pc && S.g.room.d3) { pc.insertAdjacentHTML('afterend', skinsCardHTML()); bindSkins(); } }
function renderLobby0() {
  const g = S.g, host = amHost(), st = g.settings, dis = host ? '' : 'disabled', n = g.players.length;
  $app.innerHTML = `<div class="page">
    <div class="row" style="margin-bottom:10px"><button class="sm ghost" id="leave">← Выйти</button><div class="grow"></div><span class="muted">${g.room.isPublic ? 'открытая' : 'приватная'}${g.room.locked ? ' · с паролем' : ''}</span></div>
    <div class="card col"><h2 style="margin:0">${esc(g.room.name)}</h2>
      <div class="row"><span class="muted">Код:</span><span class="code" style="font-size:24px">${g.room.code}</span><div class="grow"></div><button class="sm" id="cpc">Копировать</button></div>
      <div class="row"><button class="pri grow" id="share">Позвать друзей</button><button id="cpl">Ссылка</button></div></div>
    <div class="card"><h2>Игроки ${n}/${g.room.max}</h2>
      ${g.players.map((p) => `<div class="pl">${tok(p.id, 24)}<span class="dot ${p.online || p.virtual ? 'on' : ''}"></span>
        <span class="grow">${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.id === g.hostId ? ' ★' : ''}${p.virtual ? ' <span class="muted">бот</span>' : ''}${p.skin ? ` <span class="muted">· ${esc(SKIN_NAME[p.skin] || '')}</span>` : ''}</span>
        ${host && p.virtual ? `<button class="sm danger" data-rb="${p.id}">✕</button>` : host && p.id !== g.meId ? `<button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('')}
    </div>
    <div class="card col"><h2 style="margin:0">Правила стола</h2>
      <div class="opt"><span>Что загадываем</span>${seg('set', [['classic', 'Классика'], ['plus', 'Классика+']], st.set, dis)}
        <div class="hint">${st.set === 'plus' ? 'Слова из выбранных тем, без ролей.' : 'Только места, у каждого мирного своя роль.'}</div></div>
      ${st.set === 'plus' ? `<div class="opt"><span>Темы</span><div class="themes">${THEME_ORDER.map((k) => `<button data-th="${k}" class="${st.themes.includes(k) ? 'on' : ''}" ${dis}>${THEMES[k].name}</button>`).join('')}</div></div>` : ''}
      <div class="opt"><span>Вопросы</span>${seg('ask', [['voice', 'Голосом'], ['text', 'Текстом']], st.ask, dis)}
        <div class="hint">${st.ask === 'text' ? 'Вопросы и ответы пишутся в игре и остаются в ленте.' : 'Говорите вслух, сайт показывает, кто кого спрашивает.'}</div></div>
      <div class="opt"><span>Чат</span>${seg('chat', [['1', 'Включён'], ['0', 'Выключен']], st.chat === false ? '0' : '1', dis)}</div>
      <div class="opt"><span>Если выгнали мирного</span>${seg('wrong', [['spy', 'Шпион победил'], ['out', 'Мирный выбывает']], st.wrong, dis)}</div>
      <label class="ck"><input type="checkbox" id="extra" ${st.extra ? 'checked' : ''} ${dis}> Extra: 2 шпиона и пометки на игроках</label>
      ${st.extra && n < EXTRA_MIN ? `<div class="hint">Extra включится от ${EXTRA_MIN} игроков, сейчас ${n}: будет 1 шпион.</div>` : ''}
      ${host ? `<label class="ck"><input type="checkbox" id="tm" ${st.testMode ? 'checked' : ''}> Режим тестировщика (боты)</label>
        ${st.testMode ? '<button id="ab">+ Добавить бота</button>' : ''}
        <button class="pri" id="start" ${n < 3 ? 'disabled' : ''}>${n < 3 ? 'Нужно минимум 3' : 'Начать'}</button>` : '<div class="muted">Ждём, пока создатель начнёт игру…</div>'}
    </div>
    ${chatOn() ? `<div class="card col"><h2 style="margin:0">Чат</h2><div id="msgs" style="max-height:200px;overflow-y:auto">${chatHTML(g.chat)}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>` : ''}
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  const q = (id) => document.getElementById(id);
  q('leave').onclick = leave;
  q('cpc').onclick = () => copy(g.room.code); q('cpl').onclick = () => copy(link());
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Шпион', text: `Заходи играть! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  if (host) {
    const set = (o) => send({ type: 'settings', ...o });
    q('set').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ set: b.dataset.v })));
    q('ask').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ ask: b.dataset.v })));
    q('chat').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ chat: b.dataset.v === '1' })));
    q('wrong').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ wrong: b.dataset.v })));
    document.querySelectorAll('[data-th]').forEach((b) => (b.onclick = () => { const k = b.dataset.th, cur = st.themes; set({ themes: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] }); }));
    q('extra').onchange = (e) => set({ extra: e.target.checked });
    q('tm').onchange = (e) => set({ testMode: e.target.checked });
    if (q('ab')) q('ab').onclick = () => send({ type: 'addBot' });
    q('start').onclick = () => send({ type: 'start' });
  }
  bindChat(); const ms = q('msgs'); if (ms) ms.scrollTop = ms.scrollHeight;
}
function bindChat() { const ci = document.getElementById('ci'); if (!ci) return; const go = () => { const t = ci.value.trim(); if (t) { send({ type: 'chat', text: t }); ci.value = ''; } }; const cs = document.getElementById('cs'); cs.onclick = go; cs.onpointerdown = (e) => e.preventDefault(); ci.enterKeyHint = 'send'; ci.onkeydown = (e) => { if (e.key === 'Enter') go(); }; }
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { modal(`<div class="bd col"><input value="${esc(t)}" readonly><button class="pri" id="ok">OK</button></div>`, (r, c) => (r.querySelector('#ok').onclick = c)); } }
function leave() {
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/spy'); renderHome(); };
  if (S.g && live() && !iAmOut()) ask('Выйти из идущей игры? Ты выбываешь.', go); else go();
}

// ---------- пометки (Extra): видны только себе ----------
const MARKS = ['', 'sus', 'ok'], MARK_TXT = { '': '·', sus: '?', ok: '✓' };
const marksKey = () => `spy_marks_${S.code}_${S.g?.gameNo}`;
const marks = () => { try { return JSON.parse(ls.get(marksKey(), '{}')); } catch { return {}; } };
function cycleMark(id) { const m = marks(); m[id] = MARKS[(MARKS.indexOf(m[id] || '') + 1) % MARKS.length]; ls.set(marksKey(), JSON.stringify(m)); }
const extraOn = () => S.g?.nSpies === 2;

// ---------- игра ----------
const chatLabel = () => { const n = S.g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length; return 'Чат' + (n ? ` (${n})` : ''); };
function playersHTML() {
  const g = S.g, mk = extraOn() && g.phase !== 'end' ? marks() : null;
  return g.players.map((p) => {
    const cls = [isOut(p.id) ? 'out' : '', live() && p.id === g.asker ? 'cur' : '', g.phase === 'answer' && p.id === g.target ? 'tgt' : ''].join(' ');
    const m = mk && p.id !== g.meId && !isOut(p.id) ? `<button class="mk ${mk[p.id] || ''}" data-mk="${p.id}" title="Пометка (видна только тебе)">${MARK_TXT[mk[p.id] || '']}</button>` : '';
    return `<div class="pchip ${cls}">${tok(p.id, 20)}${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.done ? ' <span class="ok">✓</span>' : ''}${p.online || p.virtual ? '' : ' <span class="muted">офф</span>'}${m}${amHost() && !p.online && !p.virtual && p.id !== g.meId && live() && !isOut(p.id) ? ` <button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`;
  }).join('');
}
function bindPlayers() {
  document.querySelectorAll('[data-mk]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); cycleMark(b.dataset.mk); const pl = document.querySelector('.players'); pl.innerHTML = playersHTML(); bindPlayers(); }));
  document.querySelectorAll('.players [data-k]').forEach((b) => (b.onclick = () => ask(`Исключить ${esc(pname(b.dataset.k))}? Он не в сети.`, () => send({ type: 'kick', id: b.dataset.k }))));
}
function bannerHTML() {
  const g = S.g, a = esc(pname(g.asker)), t = esc(pname(g.target)), tm = g.deadline ? ` · <span class="tmr">${sleft() ?? ''}</span> с` : '';
  if (g.phase === 'ask') return g.asker === g.meId ? ['Твой ход: кого спросишь?', true] : [`${a} выбирает, кого спросить`, false];
  if (g.phase === 'answer') return g.target === g.meId ? [`${a} спрашивает тебя`, true] : g.asker === g.meId ? [`Ты спрашиваешь: ${t}`, false] : [`${a} спрашивает: ${t}`, false];
  if (g.phase === 'call') return [`Круг ${g.circle} закончен. Голосуем?` + tm, g.myCall === undefined && !iAmOut()];
  if (g.phase === 'vote') return ['Голосование: кто шпион?' + tm, g.myVote === undefined && !iAmOut()];
  if (g.phase === 'last') return g.lastSpy === g.meId ? ['Тебя вычислили! Угадай слово' + tm, true] : [`${esc(pname(g.lastSpy))} - шпион. Последняя попытка угадать слово` + tm, false];
  if (g.phase === 'end') return ['Дело закрыто', false];
  return ['', false];
}
function secretHTML() {
  const g = S.g;
  if (g.phase === 'end') return '';
  if (!S.open) return `<div class="secret closed" id="sec">Нажми, чтобы посмотреть свою карточку</div>`;
  if (g.spy) return `<div class="secret spy" id="sec"><div class="lb">Твоя карточка</div><div class="w">Ты шпион</div><div class="r">${g.nSpies === 2 ? 'Шпионов двое, но вы не знаете друг друга. ' : ''}Слова не знаешь. Слушай и угадай: «Слова» вверху.</div><span class="tap">скрыть</span></div>`;
  return `<div class="secret" id="sec"><div class="lb">${g.settings.set === 'plus' ? 'Загадано' : 'Место'}</div><div class="w">${esc(g.word)}</div>${g.role ? `<div class="r">Ты: <b>${esc(g.role)}</b></div>` : ''}<span class="tap">скрыть</span></div>`;
}
function feedHTML() {
  const g = S.g, text = g.settings.ask === 'text';
  let out = '', cir = 0;
  const lv = g.lastVote;
  for (const x of g.qa) {
    if (x.circle !== cir) { if (cir && lv && lv.circle === cir) out += voteResHTML(lv); cir = x.circle; out += `<div class="cir">Круг ${cir}</div>`; }
    const who = `${tok(x.from, 16, false)} ${esc(pname(x.from))} → ${tok(x.to, 16, false)} ${esc(pname(x.to))}`;
    out += text || x.q ? `<div class="qa"><div class="who">${who}</div>${x.q ? `<div class="q">${esc(x.q)}</div>` : ''}${x.a ? `<div>${esc(x.a)}</div>` : ''}</div>` : `<div class="qa voice">${who}</div>`;
  }
  if (lv && lv.circle === cir && cir) out += voteResHTML(lv);
  if (g.phase === 'answer' && g.q) out += `<div class="qa"><div class="who">${tok(g.asker, 16, false)} ${esc(pname(g.asker))} → ${tok(g.target, 16, false)} ${esc(pname(g.target))}</div><div class="q">${esc(g.q)}</div><div class="muted">ждём ответ…</div></div>`;
  return out ? `<div class="feed" id="feed">${out}</div>` : '<div class="muted" style="text-align:center">Вопросов пока не было.</div>';
}
function voteResHTML(v) {
  const cnt = {}; let skip = 0;
  for (const t of Object.values(v.votes)) if (t) cnt[t] = (cnt[t] || 0) + 1; else skip++;
  const list = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([id, c]) => `${esc(pname(id))} ${c}`).join(', ');
  const head = v.out ? `Выгнали ${esc(pname(v.out))}: ${v.spy ? 'это был шпион!' : 'мирный.'}` : 'Никого не выгнали.';
  return `<div class="vres ${v.out && !v.spy ? 'bad' : ''}"><b>${head}</b><div class="muted">Голоса: ${list || 'нет'}${skip ? `, пропустили ${skip}` : ''}</div></div>`;
}
function waitText() { const g = S.g, al = g.players.filter((p) => !isOut(p.id)); return `Выбрали ${al.filter((p) => p.done).length} из ${al.length}`; }
function bottomHTML() {
  const g = S.g, text = g.settings.ask === 'text', mine = g.meId;
  if (g.phase === 'end') return `<button class="pri big" id="res">Итоги</button>`;
  if (g.phase === 'last') {
    if (g.lastSpy !== mine) return `<div class="note">Угадает слово - шпион победил. Ошибётся - ${g.nSpies > 1 ? 'игра идёт дальше' : 'победа мирных'}.</div>`;
    return `<div class="note">Угадал - победа. Не успел или ошибся - ${g.nSpies > 1 ? 'игра идёт дальше без тебя' : 'победа мирных'}.</div><div class="words last">${g.list.map((w) => `<button data-g="${esc(w)}">${esc(w)}</button>`).join('')}</div>`;
  }
  if (iAmOut()) return `<div class="note">Ты выбыл${g.out[mine] === 'guess' ? ' (не угадал слово)' : ''}. Смотри, чем кончится.</div>`;
  if (g.phase === 'ask' && g.asker === mine) {
    const ts = g.players.filter((p) => p.id !== mine && !isOut(p.id));
    const alt = ts.filter((p) => p.id !== g.prevAsker), allowed = alt.length ? alt : ts;
    return `${text ? `<input id="qin" maxlength="160" placeholder="Твой вопрос" value="${esc(S.draft)}" autocomplete="off">` : ''}
      <div class="pick">${allowed.map((p) => `<button data-t="${p.id}" class="${S.pickT === p.id ? 'on' : ''}">${tok(p.id, 22, false)}${esc(p.name)}</button>`).join('')}</div>
      ${g.prevAsker && alt.length ? `<div class="note">${esc(pname(g.prevAsker))} только что спрашивал тебя, его сейчас нельзя.</div>` : ''}
      ${text ? `<button class="pri" id="qgo" ${S.pickT ? '' : 'disabled'}>Спросить${S.pickT ? ' ' + esc(pname(S.pickT)) : ''}</button>` : '<div class="note">Нажми на игрока и задай вопрос вслух.</div>'}`;
  }
  if (g.phase === 'answer' && g.target === mine) {
    return text ? `<div class="row"><input id="ain" maxlength="160" placeholder="Твой ответ" value="${esc(S.draft)}" autocomplete="off"><button class="pri" id="ago">➤</button></div>`
      : `<button class="pri big" id="ago">Ответил</button>`;
  }
  if (g.phase === 'call') {
    if (g.myCall !== undefined) return `<div class="note">${g.myCall ? 'Ты за голосование.' : 'Ты за то, чтобы играть дальше.'} <span id="wait">${waitText()}</span></div>`;
    return `<div class="btnrow"><button class="ghost big" data-call="0">Играем дальше</button><button class="pri big" data-call="1">Начать голосование</button></div><div class="note">Голосование будет, если «за» больше половины.</div>`;
  }
  if (g.phase === 'vote') {
    const ts = g.players.filter((p) => p.id !== mine && !isOut(p.id));
    if (g.myVote !== undefined) return `<div class="note">Голос принят${g.myVote ? `: ${esc(pname(g.myVote))}` : ': пропуск'}. <span id="wait">${waitText()}</span></div>`;
    return `<div class="pick">${ts.map((p) => `<button data-v="${p.id}">${tok(p.id, 22, false)}${esc(p.name)}</button>`).join('')}<button data-v="" class="ghost">Пропустить</button></div><div class="note">Выгонят, только если за игрока больше половины.</div>`;
  }
  if (g.phase === 'ask') return `<div class="note">Ждём, пока ${esc(pname(g.asker))} выберет, кого спросить.</div>`;
  if (g.phase === 'answer') return `<div class="note">${text ? 'Ждём ответ.' : 'Слушаем ответ.'}</div>`;
  return '';
}
// ПК (от 900px): игроки слева, по центру ход партии, справа список слов (всегда открыт) и чат
const isWide = () => matchMedia('(min-width: 900px)').matches;
let wasWide = null;
addEventListener('resize', () => { const w = isWide(); if (wasWide !== null && w !== wasWide && S.g && S.g.phase !== 'lobby') renderGame(); wasWide = w; });
function wordsPanelHTML() {
  const g = S.g; if (!g.list) return '';
  const guess = g.spy && ['ask', 'answer', 'call'].includes(g.phase) && !iAmOut();
  return `<div class="panel wordsp"><div class="ph">${guess ? 'Угадать слово' : 'Слова'} <span class="muted">· ${g.list.length}</span></div>${wordsHTML()}</div>`;
}
// 3D-стол: включён по умолчанию, если есть WebGL; «2D» - лёгкий режим для слабых телефонов
const want3d = () => !!S.g?.room.d3 && ls.get('spy_3d', '1') === '1' && webglOk();
let T3 = null, T3busy = false;
function t3sync() {
  const g = S.g, host = document.getElementById('t3'); if (!host || !want3d()) return;
  if (!T3) {
    if (T3busy) return; T3busy = true;
    import('./table3d.js').then((m) => m.create()).then((t) => { T3 = t; T3busy = false; t3sync(); })
      .catch(() => { T3busy = false; ls.set('spy_3d', '0'); toast('3D не запустился, включён простой вид', true); renderGame(); });
    return;
  }
  if (T3.canvas.parentElement !== host) host.prepend(T3.canvas);
  const key = g.gameNo + '|' + g.players.map((p) => p.id + p.name + p.skin).join(',') + '|' + g.meId;
  if (T3.key !== key) { T3.key = key; T3.build(g.players.map((p) => ({ id: p.id, name: p.name, color: pcolor(p.id), skin: p.skin, virtual: !!p.virtual })), skinsFor(g.players.map((p) => p.id), S.code + ':' + g.gameNo), g.meId); }
  T3.state({ asker: live() ? g.asker : null, target: g.phase === 'answer' ? g.target : null, out: g.out });
  T3.onTap = t3tap;
  T3.onLook = (y, p) => { if (S.ws?.readyState === 1) S.ws.send(JSON.stringify({ type: 'look', y, p })); };
  const turn = g.phase === 'answer' && g.target === g.meId ? g.asker : g.phase === 'last' ? g.lastSpy : null;
  const tk = [g.phase, g.circle, g.asker, g.target].join('|');
  if (turn && T3.turned !== tk) { T3.turned = tk; T3.turnTo(turn); }
}
function t3tap(id) {
  const g = S.g; if (isOut(id) || iAmOut()) return;
  if (g.phase === 'ask' && g.asker === g.meId) {
    const b = document.querySelector(`.bottom [data-t="${id}"]`); if (b) b.click(); else toast('Его сейчас нельзя', true);
  } else if (g.phase === 'vote' && g.myVote === undefined) {
    const b = document.querySelector(`.bottom [data-v="${id}"]`); if (b) b.click();
  }
}
const q3 = (id) => document.getElementById(id);
function t3HTML() {
  const g = S.g, sk = g.players.find((p) => p.id === g.meId)?.skin || skinsFor(g.players.map((p) => p.id), S.code + ':' + g.gameNo)[g.meId];
  const hint = g.phase === 'ask' && g.asker === g.meId ? 'нажми на игрока, чтобы спросить' : g.phase === 'vote' && g.myVote === undefined && !iAmOut() ? 'нажми на игрока, чтобы голосовать' : 'тяни, чтобы оглядеться';
  return `<div class="t3" id="t3"><div class="t3i">Ты: ${SKIN_NAME[sk] || ''} · ${hint}</div></div>`;
}
function renderGame() {
  const g = S.g, [bn, hot] = bannerHTML(), wide = isWide(), d3 = want3d(); wasWide = wide;
  const fs = document.getElementById('main'), keep = fs ? fs.scrollHeight - fs.scrollTop - fs.clientHeight < 40 : true;
  const spyBtn = g.spy && live() && !iAmOut();
  const top = `<div class="top"><button class="sm ghost" id="lv">←</button><span class="t">Шпион</span>${live() ? `<span class="badge">круг ${g.circle}</span>` : ''}<div class="grow"></div>
      ${g.room.d3 && webglOk() ? `<button class="sm" id="v3b" title="3D-стол или простой вид">${d3 ? '2D' : '3D'}</button>` : ''}${amHost() && g.settings.testMode ? '<button class="sm" id="botb">Боты</button>' : ''}${wide ? '' : `<button class="sm ${spyBtn ? 'pri' : ''}" id="wordsb">${spyBtn ? 'Угадать' : 'Слова'}</button>${chatOn() ? `<button class="sm" id="chatb">${chatLabel()}</button>` : ''}`}<button class="sm" id="rulb">${wide ? 'Правила' : '?'}</button></div>`;
  const center = `<div class="banner ${hot ? 'mine' : ''}">${bn}</div>${d3 && g.phase !== 'end' ? t3HTML() : ''}
    <div class="main" id="main">${secretHTML()}${feedHTML()}</div>
    <div class="bottom">${bottomHTML()}</div>`;
  $app.innerHTML = wide
    ? `<div class="game wide">${top}<div class="gbody">
      <aside class="side left"><div class="panel"><div class="ph">Игроки <span class="muted">· ${g.players.filter((p) => !isOut(p.id)).length} в игре</span></div><div class="players">${playersHTML()}</div></div></aside>
      <section class="center">${center}</section>
      <aside class="side right">${wordsPanelHTML()}
        ${chatOn() ? `<div class="panel chatp"><div class="ph">Чат</div><div class="msgs" id="pmsgs">${chatHTML(g.chat) || '<span class="muted">Пусто</span>'}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>` : ''}</aside>
      </div>${S.drawer ? drawerHTML() : ''}</div>`
    : `<div class="game ${d3 ? 'd3' : ''}">${top}<div class="players">${playersHTML()}</div>${center}${S.drawer ? drawerHTML() : ''}</div>`;
  const m = document.getElementById('main'); if (keep) m.scrollTop = m.scrollHeight;
  bindGame();
  if (d3) t3sync();
  if (q3('v3b')) q3('v3b').onclick = () => { ls.set('spy_3d', d3 ? '0' : '1'); renderGame(); };
  if (wide) {
    if (!S.drawer) bindChat();
    const pm = document.getElementById('pmsgs'); if (pm) { pm.scrollTop = pm.scrollHeight; S.seenChat = Date.now() + S.off; }
    document.querySelectorAll('.side [data-g]').forEach((b) => (b.onclick = () => ask(`Это <b>«${esc(b.dataset.g)}»</b>? Если ошибёшься, выбываешь.`, () => send({ type: 'guess', word: b.dataset.g }))));
  }
}
function bindGame() {
  const g = S.g, q = (id) => document.getElementById(id);
  q('lv').onclick = leave;
  if (q('chatb')) q('chatb').onclick = () => { S.drawer = 'chat'; renderGame(); };
  q('rulb').onclick = () => { S.drawer = 'rules'; renderGame(); };
  if (q('wordsb')) q('wordsb').onclick = () => { S.drawer = 'words'; renderGame(); };
  if (q('botb')) q('botb').onclick = () => { S.drawer = 'bots'; renderGame(); };
  if (q('sec')) q('sec').onclick = () => { S.open = !S.open; renderGame(); };
  bindPlayers();
  const qin = q('qin'), ain = q('ain');
  if (qin) qin.oninput = () => (S.draft = qin.value);
  if (ain) { ain.oninput = () => (S.draft = ain.value); ain.onkeydown = (e) => { if (e.key === 'Enter') q('ago').click(); }; }
  document.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => {
    if (g.settings.ask === 'text') { S.pickT = b.dataset.t; renderGame(); const i = q('qin'); if (i && !i.value) i.focus(); }
    else send({ type: 'ask', target: b.dataset.t });
  }));
  if (q('qgo')) q('qgo').onclick = () => { const t = q('qin').value.trim(); if (!t) return toast('Напиши вопрос', true); if (send({ type: 'ask', target: S.pickT, text: t })) S.draft = ''; };
  if (q('ago')) q('ago').onclick = () => { const t = ain ? ain.value.trim() : ''; if (ain && !t) return toast('Напиши ответ', true); if (send({ type: 'answer', text: t })) S.draft = ''; };
  document.querySelectorAll('[data-call]').forEach((b) => (b.onclick = () => send({ type: 'call', go: b.dataset.call === '1' })));
  document.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { const id = b.dataset.v; if (id) ask(`Голосуешь против <b>${esc(pname(id))}</b>?`, () => send({ type: 'vote', target: id })); else send({ type: 'vote', target: null }); }));
  if (q('res')) q('res').onclick = showResult;
  document.querySelectorAll('.bottom [data-g]').forEach((b) => (b.onclick = () => ask(`Это <b>«${esc(b.dataset.g)}»</b>?`, () => send({ type: 'guess', word: b.dataset.g }))));
  if (S.drawer) bindDrawer();
}

// ---------- боковая панель ----------
function wordsHTML() {
  const g = S.g, canGuess = g.spy && ['ask', 'answer', 'call'].includes(g.phase) && !iAmOut();
  if (!g.list) return '';
  if (canGuess) return `<div class="muted">Нажми слово, если уверен. Угадал - победа, ошибся - выбываешь.</div><div class="words">${g.list.map((w) => `<button data-g="${esc(w)}">${esc(w)}</button>`).join('')}</div>`;
  return `<div class="muted">${g.spy ? 'Список слов, из которых загадано.' : 'Из этих слов выбирает шпион.'}</div><div class="words">${g.list.map((w) => `<div class="w ${!g.spy && w === g.word ? 'hit' : ''}">${esc(w)}</div>`).join('')}</div>`;
}
function drawerHTML() {
  const g = S.g, d = S.drawer;
  const tabs = [['words', 'Слова'], ...(chatOn() ? [['chat', 'Чат']] : []), ['rules', 'Правила'], ...(amHost() && g.settings.testMode ? [['bots', 'Боты']] : [])];
  const body = d === 'rules' ? RULES : d === 'words' ? wordsHTML() : d === 'bots' ? botsHTML() : chatHTML(g.chat) || '<span class="muted">Пусто</span>';
  return `<div class="drawer" id="dr"><div class="in"><div class="tabs">${tabs.map(([k, n]) => `<button class="sm ${d === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}<div class="grow"></div><button class="sm" id="dc">✕</button></div>
    <div class="body" id="db">${body}</div>
    ${d === 'chat' ? '<div class="foot"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div>' : ''}</div></div>`;
}
function bindDrawer() {
  if (S.drawer === 'chat') S.seenChat = Date.now() + S.off;
  bindChat();
  document.querySelectorAll('[data-tab]').forEach((x) => (x.onclick = () => { S.drawer = x.dataset.tab; renderGame(); }));
  document.getElementById('dc').onclick = () => { S.drawer = null; renderGame(); };
  document.getElementById('dr').onclick = (e) => { if (e.target.id === 'dr') { S.drawer = null; renderGame(); } };
  document.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => ask(`Это <b>«${esc(b.dataset.g)}»</b>? Если ошибёшься, выбываешь.`, () => { send({ type: 'guess', word: b.dataset.g }); S.drawer = null; })));
  document.querySelectorAll('[data-ctrl]').forEach((b) => (b.onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: b.dataset.ctrl })));
  document.querySelectorAll('[data-as]').forEach((b) => (b.onclick = () => {
    const [id, kind, v] = b.dataset.as.split(':');
    const act = kind === 'ask' ? { type: 'ask', target: v, text: 'Вопрос от бота' } : kind === 'answer' ? { type: 'answer', text: 'Ответ бота' } : kind === 'call' ? { type: 'call', go: v === '1' } : kind === 'last' ? { type: 'guess', word: v === 'ok' ? S.g.word : S.g.list.find((w) => w !== S.g.word) } : { type: 'vote', target: v || null };
    send({ type: 'as', id, act });
  }));
  const db = document.getElementById('db'); if (S.drawer === 'chat') db.scrollTop = db.scrollHeight;
}
// тестировщик: боты ходят сами или создатель за них
function botsHTML() {
  const g = S.g, bots = g.players.filter((p) => p.virtual), self = bots.every((p) => p.ctrl !== 'host');
  const al = g.players.filter((p) => !isOut(p.id));
  const rows = bots.map((p) => {
    const pp = g.puppets?.[p.id] || {};
    let acts = '';
    if (!self && (!isOut(p.id) || g.lastSpy === p.id)) {
      if (g.phase === 'ask' && g.asker === p.id) acts = al.filter((x) => x.id !== p.id && x.id !== g.prevAsker).map((x) => `<button class="sm" data-as="${p.id}:ask:${x.id}">${esc(x.name)}</button>`).join('');
      else if (g.phase === 'answer' && g.target === p.id) acts = `<button class="sm" data-as="${p.id}:answer:">Ответить</button>`;
      else if (g.phase === 'call' && !p.done) acts = `<button class="sm" data-as="${p.id}:call:1">Голосовать</button><button class="sm" data-as="${p.id}:call:0">Дальше</button>`;
      else if (g.phase === 'last' && g.lastSpy === p.id && g.word) acts = `<button class="sm" data-as="${p.id}:last:ok">Угадал</button><button class="sm" data-as="${p.id}:last:no">Ошибся</button>`;
      else if (g.phase === 'vote' && !p.done) acts = al.filter((x) => x.id !== p.id).map((x) => `<button class="sm" data-as="${p.id}:vote:${x.id}">${esc(x.name)}</button>`).join('') + `<button class="sm" data-as="${p.id}:vote:">Пропуск</button>`;
    }
    return `<div class="botrow"><div>${tok(p.id, 18, false)} <b>${esc(p.name)}</b>${pp.spy ? ' <span style="color:var(--red)">шпион</span>' : pp.role ? ` <span class="muted">${esc(pp.role)}</span>` : ''}${isOut(p.id) ? ' · выбыл' : p.done ? ' ✓' : ''}</div><div class="pcs">${acts}</div></div>`;
  }).join('');
  return `<div class="seg"><button data-ctrl="bot" class="${self ? 'on' : ''}">Ходят сами</button><button data-ctrl="host" class="${self ? '' : 'on'}">Хожу за них</button></div>${rows}`;
}

const WHY = {
  guess: (r) => `${esc(pname(r.by))} угадал слово.`, wrongGuess: (r) => `${esc(pname(r.by))} назвал «${esc(r.guessWord)}» и ошибся.`,
  caught: (r) => 'Шпиона вычислили голосованием' + (r.guessWord ? `, он назвал «${esc(r.guessWord)}» и ошибся.` : ' и он не угадал слово.'),
  lastGuess: (r) => `${esc(pname(r.by))} вычислили, но он угадал слово.`, wrongVote: (r) => `Выгнали мирного: ${esc(pname(r.by))}.`,
  parity: () => 'Шпионов осталось не меньше, чем мирных.', left: (r) => `${esc(pname(r.by))} ушёл из игры.`,
};
function showResult() {
  const g = S.g, r = g.result; if (!r) return;
  const sp = r.spies.map((id) => esc(pname(id))).join(' и ');
  const rows = g.players.map((p) => `<tr class="${r.spies.includes(p.id) ? 'spyrow' : ''}"><td>${tok(p.id, 18, false)} ${esc(p.name)}</td><td style="text-align:right">${r.spies.includes(p.id) ? 'шпион' : esc(g.roles?.[p.id] || 'мирный')}${g.out[p.id] ? ' <span class="muted">· выбыл</span>' : ''}</td></tr>`).join('');
  modal(`<div class="bd col"><div class="verdict ${r.win}">${r.win === 'spies' ? (r.spies.length > 1 ? 'Шпионы победили' : 'Шпион победил') : 'Мирные победили'}</div>
    <div>${(WHY[r.why] || (() => ''))(r)}</div>
    <div>Загадано: <b>${esc(r.word)}</b>. ${r.spies.length > 1 ? 'Шпионы' : 'Шпион'}: <b style="color:var(--red)">${sp}</b>.</div>
    <table class="tbl">${rows}</table>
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
