import { nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { accJoin, pAv, playerMenus } from '../shared/players.js';
import { BW, BH, SEAT, boardSVG, tokenSpots, tokenSVG } from './board.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const token = () => { let t = ls.get('asc_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('asc_token', t); } return t; };
const img = (id) => `/assoc/cards/${String(id).padStart(3, '0')}.webp`;
const PHRASES = ['Сон', 'Тишина перед бурей', 'Детство', 'Не туда', 'Кто-то смотрит', 'Дом', 'Слишком поздно', 'Тайна', 'Утро понедельника', 'Одиночество'];

const S = { name: nickFor('asc_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, seenChat: 0, drawer: null, shown: {}, puppet: null };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; const close = () => (r.innerHTML = ''); r.querySelector('.ov').onclick = (e) => { if (e.target.classList.contains('ov')) close(); }; mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd"><p>${esc(text)}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="pri" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }

const RULES = `<ul class="rules">
  <li>У каждого 6 картинок. Ведущий выбирает одну и говорит про неё фразу: слово, строчку из песни, что угодно.</li>
  <li>Остальные подкладывают по одной своей картинке, которая подходит к фразе. Карты перемешиваются и раскладываются на столе.</li>
  <li>Все, кроме ведущего, ставят фишку на карту, которую считают картой ведущего. Чужие голоса не видны до вскрытия.</li>
  <li><b>Часть угадала:</b> ведущий +3, каждый угадавший +3, хозяину подложенной карты +1 за каждый голос за неё.</li>
  <li><b>Угадали все:</b> ведущий 0, остальные по 2.</li>
  <li><b>Не угадал никто:</b> всем 0, только хозяин подложенной карты получает +1 за каждый голос за неё.</li>
  <li>Поэтому фраза не должна быть ни слишком очевидной, ни слишком туманной.</li>
  <li>Игра до 20, 30 или 40 очков, или пока не кончится колода.</li>
</ul>`;

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/assoc/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  el.innerHTML = S.rooms.length ? S.rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max} · <span class="code" style="letter-spacing:1px">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm pri" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
function renderHome() {
  S.view = 'home';
  $app.innerHTML = `<div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    <div class="hero"><span class="fan"><i style="background-image:url(/assoc/cards/100.webp)"></i><i style="background-image:url(/assoc/cards/056.webp)"></i><i style="background-image:url(/assoc/cards/022.webp)"></i></span><h1>Ассоциации</h1><p>Странные картинки и одна фраза. Угадай, чья карта.</p></div>
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="18" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Стол ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[3, 4, 5, 6, 7, 8].map((n) => `<option ${n === 8 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="pri" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="pri" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('asc_name', S.name); };
  mountName(document.getElementById('nm'));
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Стол ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value };
    try { const j = await (await fetch('/api/assoc/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('asc_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await getJSON('/api/assoc/rooms/' + code); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('asc_key_' + code);
  if (!S.name) return nameGate(info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('asc_in_' + code)) {
    return modal(`<div class="bd col"><h2>Пароль комнаты</h2><input id="pw" type="password"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="pri" id="ok">Войти</button></div></div>`, (r, close) => {
      r.querySelector('#c').onclick = () => { close(); renderHome(); };
      r.querySelector('#ok').onclick = () => { const pw = r.querySelector('#pw').value; close(); enterRoom(code, { password: pw }); };
    });
  }
  enterRoom(code, { key });
}
function nameGate(info, then) {
  $app.innerHTML = `<div class="page"><div class="hero"><span class="fan"><i style="background-image:url(/assoc/cards/100.webp)"></i><i style="background-image:url(/assoc/cards/056.webp)"></i><i style="background-image:url(/assoc/cards/022.webp)"></i></span><h1>Ассоциации</h1><p>Тебя зовут за стол «${esc(info.name)}»</p></div>
    <form class="card col" id="nf"><label class="f">Твоё имя<input id="gn" maxlength="18" autocomplete="nickname"></label><button class="pri" type="submit">Войти</button></form></div>`;
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('asc_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room'; S.shown = {};
  if (key) ls.set('asc_key_' + code, key);
  history.replaceState(null, '', '/assoc?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/assoc/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => { S.retry = 0; ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, acc: accJoin() })); clearInterval(S.ping); S.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000); };
  ws.onmessage = (e) => { if (e.data === 'pong') return; onMsg(JSON.parse(e.data)); };
  ws.onclose = (e) => { if (S.ws !== ws || S.fatal || S.view !== 'room' || (e.code >= 4001 && e.code <= 4005) || e.code === 4404) return; setTimeout(() => S.view === 'room' && !S.fatal && connect(), Math.min(8000, 500 * 2 ** S.retry++)); };
}
keepAlive({ ws: () => S.ws, active: () => S.view === 'room' && !S.fatal, reconnect: connect }); // телефон: вернулся из другого приложения - переподключаемся
const send = (o) => (S.ws?.readyState === 1 ? (S.ws.send(JSON.stringify(o)), true) : (toast('Нет соединения…', true), false));
const amHost = () => S.g && S.g.hostId === S.g.meId;
const me = () => S.g?.players.find((p) => p.id === S.g.meId);
const pidx = (id) => Math.max(0, S.g?.players.findIndex((p) => p.id === id));
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name || '?';
const pcolor = (id) => SEAT[pidx(id) % SEAT.length];
const sleft = () => (S.g?.deadline ? Math.max(0, Math.ceil((S.g.deadline - (Date.now() + S.off)) / 1000)) : null);
// аватарка игрока с его цветом ободком; menu - нажатие открывает меню игрока (профиль, в друзья)
const tok = (id, sz = 18, menu = true) => pAv(pname(id), S.g?.acc?.[id], sz, { pid: menu ? id : null, ring: pcolor(id), cls: 'tok' });

// галочка или список после выбора остаются в фокусе, и экран не перерисовывается: снимаем фокус
document.addEventListener("change", (e) => { if (e.target.matches?.("select, input[type=checkbox], input[type=radio]")) e.target.blur(); });
function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); try { localStorage.removeItem('asc_in_' + S.code); localStorage.removeItem('asc_key_' + S.code); } catch {} S.key = ''; return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="pri" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/assoc'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type !== 'state') return;
  ls.set('asc_in_' + S.code, '1'); if (m.room?.invite) ls.set('asc_key_' + S.code, m.room.invite);
  entered('assoc', S.code);
  if (m.phase === 'end' && S.g && S.g.phase !== 'end' && m.players?.some((p) => p.id === m.meId)) played('assoc', !!m.result?.winners?.includes(m.meId));
  const prev = S.g;
  S.off = m.now - Date.now();
  S.g = m;
  const turnChanged = !prev || prev.phase !== m.phase || prev.turnNo !== m.turnNo;
  if (turnChanged && m.phase !== 'end') document.getElementById('modal').innerHTML = '';
  if (prev && turnChanged && (m.teller === m.meId && m.phase === 'tell' || m.phase === 'vote' || m.phase === 'reveal')) { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(50); } catch {} }
  if (prev && prev.gameNo !== m.gameNo) S.shown = {};
  const ae = document.activeElement;
  if (!turnChanged && ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName) && ae.closest('#app, #modal')) return softUpdate();
  if (!turnChanged && document.querySelector('#modal .ov') && m.phase !== 'lobby') return softUpdate();
  render();
  if (m.phase === 'end' && prev && prev.phase !== 'end') setTimeout(showResult, 900);
}
function softUpdate() {
  const g = S.g;
  if (g.phase === 'lobby') { const ms = document.getElementById('msgs'); if (ms) { ms.innerHTML = chatHTML(g.chat); ms.scrollTop = ms.scrollHeight; } return; }
  const pl = document.querySelector('.players'); if (pl) pl.innerHTML = playersHTML();
  const b = document.getElementById('bnr'); if (b) b.innerHTML = bannerText();
  const db = document.getElementById('db'); if (db && S.drawer === 'chat') { db.innerHTML = chatHTML(g.chat); db.scrollTop = db.scrollHeight; }
  const cb = document.getElementById('chatb'); if (cb) cb.textContent = chatLabel();
}
setInterval(() => { const t = document.getElementById('tmr'); const l = sleft(); if (t && l != null) t.textContent = l; }, 500);

// ---------- лобби ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); }
const link = () => `${location.origin}/assoc?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
function chatHTML(items) { return items.map((c) => (c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>`)).join(''); }

function renderLobby() {
  const g = S.g, host = amHost(), st = g.settings, dis = host ? '' : 'disabled';
  const sel = (id, vals, cur, fmt) => `<select id="${id}" ${dis}>${vals.map((v) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${fmt(v)}</option>`).join('')}</select>`;
  $app.innerHTML = `<div class="page">
    <div class="row" style="margin-bottom:10px"><button class="sm ghost" id="leave">← Выйти</button><div class="grow"></div><span class="muted">${g.room.isPublic ? 'открытая' : 'приватная'}${g.room.locked ? ' · с паролем' : ''}</span></div>
    <div class="card col"><h2 style="margin:0">${esc(g.room.name)}</h2>
      <div class="row"><span class="muted">Код:</span><span class="code" style="font-size:24px">${g.room.code}</span><div class="grow"></div><button class="sm" id="cpc">Копировать</button></div>
      <div class="row"><button class="pri grow" id="share">Позвать друзей</button><button id="cpl">Ссылка</button></div></div>
    <div class="card"><h2>Игроки ${g.players.length}/${g.room.max}</h2>
      ${g.players.map((p) => `<div class="pl">${tok(p.id, 22)}<span class="dot ${p.online || p.virtual ? 'on' : ''}"></span>
        <span class="grow">${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.id === g.hostId ? ' ★' : ''}${p.virtual ? ' <span class="muted">бот</span>' : ''}</span>
        ${host && p.virtual ? `<button class="sm danger" data-rb="${p.id}">✕</button>` : host && p.id !== g.meId ? `<button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('')}
    </div>
    <div class="card col"><h2 style="margin:0">Правила стола</h2>
      <div class="grid2">
        <label class="f">Играем до${sel('target', [20, 30, 40], st.target, (v) => v + ' очков')}</label>
        <label class="f">Время на действие${sel('turnTime', [0, 30, 60, 90, 120], st.turnTime, (v) => (v ? v + ' с' : 'Без таймера'))}</label>
      </div>
      ${host ? `<label class="ck"><input type="checkbox" id="tm" ${st.testMode ? 'checked' : ''}> Режим тестировщика (боты)</label>
        ${st.testMode ? '<button id="ab">+ Добавить бота</button>' : ''}
        <button class="pri" id="start" ${g.players.length < 3 ? 'disabled' : ''}>${g.players.length < 3 ? 'Нужно минимум 3' : 'Начать'}</button>` : '<div class="muted">Ждём, пока создатель начнёт игру…</div>'}
    </div>
    <div class="card col"><h2 style="margin:0">Чат</h2><div id="msgs" style="max-height:200px;overflow-y:auto">${chatHTML(g.chat)}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  const q = (id) => document.getElementById(id);
  q('leave').onclick = leave;
  q('cpc').onclick = () => copy(g.room.code); q('cpl').onclick = () => copy(link());
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Ассоциации', text: `Заходи играть! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  if (host) {
    const set = (o) => send({ type: 'settings', ...o });
    q('target').onchange = (e) => set({ target: +e.target.value });
    q('turnTime').onchange = (e) => set({ turnTime: +e.target.value });
    q('tm').onchange = (e) => set({ testMode: e.target.checked });
    if (q('ab')) q('ab').onclick = () => send({ type: 'addBot' });
    q('start').onclick = () => send({ type: 'start' });
  }
  bindChat(); const ms = q('msgs'); ms.scrollTop = ms.scrollHeight;
}
function bindChat() { const ci = document.getElementById('ci'); if (!ci) return; const go = () => { const t = ci.value.trim(); if (t) { send({ type: 'chat', text: t }); ci.value = ''; } }; { const cs = document.getElementById('cs'); cs.onclick = go; cs.onpointerdown = (e) => e.preventDefault(); ci.enterKeyHint = 'send'; } ci.onkeydown = (e) => { if (e.key === 'Enter') go(); }; }
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { modal(`<div class="bd col"><input value="${esc(t)}" readonly><button class="pri" id="ok">OK</button></div>`, (r, c) => (r.querySelector('#ok').onclick = c)); } }
function leave() {
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/assoc'); renderHome(); };
  if (S.g && S.g.phase !== 'lobby' && S.g.phase !== 'end') ask('Выйти из идущей игры? Ты выбываешь из партии.', go); else go();
}

// ---------- игра ----------
const chatLabel = () => { const n = S.g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length; return 'Чат' + (n ? ` (${n})` : ''); };
const isTeller = () => S.g.teller === S.g.meId;
function bannerText() {
  const g = S.g, l = sleft(), t = l != null ? ` · <span id="tmr">${l}</span> с` : '';
  const tn = esc(pname(g.teller));
  if (g.phase === 'tell') return (isTeller() ? 'Ты ведущий: выбери карту и придумай фразу' : `${tn} загадывает…`) + t;
  if (g.phase === 'submit') return (isTeller() ? 'Остальные подбирают карты' : g.mine != null ? 'Карта подложена, ждём остальных' : 'Подложи карту под фразу') + t;
  if (g.phase === 'vote') return (isTeller() ? 'Игроки ищут твою карту' : g.votes[g.meId] != null ? 'Голос принят, можно поменять' : 'Найди карту ведущего') + t;
  if (g.phase === 'reveal') return 'Вскрываемся' + t;
  if (g.phase === 'end') return 'Игра окончена';
  return '';
}
function playersHTML() {
  const g = S.g;
  return g.players.map((p) => `<div class="pchip ${p.id === g.teller ? 'cur' : ''}">${tok(p.id, 16)}${esc(p.name)} <b>${p.score}</b>${p.id === g.teller && g.phase !== 'end' ? ' <span class="badge">ведёт</span>' : p.done ? ' <span class="ok">✓</span>' : ''}${p.online || p.virtual ? '' : ' <span class="muted">офф</span>'}${amHost() && !p.online && !p.virtual && p.id !== g.meId && g.phase !== 'end' ? ` <button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('');
}
function phraseHTML() {
  const g = S.g, ph = g.phase === 'reveal' || g.phase === 'end' ? g.last?.phrase : g.phrase;
  return ph ? `<div class="phrase"><span class="muted">${esc(pname(g.phase === 'reveal' || g.phase === 'end' ? g.last?.teller : g.teller))}:</span> «${esc(ph)}»</div>` : '';
}

// карты на столе: сетка с разбросом (без наложения), стабильная в пределах хода
function rnd(seed) { let x = seed | 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; }; }
function scatter(n, seed, W, H, maxW = 0.42) {
  const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 ? 3 : n <= 8 ? (W > H ? 4 : 3) : 3, rows = Math.ceil(n / cols);
  const cw = W / cols, ch = H / rows, w = Math.min(cw * 0.84, (ch * 0.84) / 1.5, W * maxW), h = w * 1.5, r = rnd(seed * 7919 + n);
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols), off = (cols - inRow) * cw / 2;
    const jx = (cw - w) * (r() - 0.5) * 0.8, jy = (ch - h) * (r() - 0.5) * 0.8;
    return { x: off + (i % cols) * cw + (cw - w) / 2 + jx, y: row * ch + (ch - h) / 2 + jy, w, h, rot: (r() - 0.5) * 12 };
  });
}
function tableCards() {
  const g = S.g;
  if (g.phase === 'vote') return g.table.map((c, slot) => ({ slot, cardId: c.cardId }));
  if ((g.phase === 'reveal' || g.phase === 'end') && g.last) return g.last.table.map((c, slot) => ({ slot, cardId: c.cardId, owner: c.owner }));
  if (g.phase === 'submit') return g.players.filter((p) => p.done).map((p, slot) => ({ slot, back: true }));
  return [];
}
function cardHTML(c) {
  const g = S.g;
  if (c.back) return `<div class="tc back" data-slot="${c.slot}"></div>`;
  const rev = c.owner != null, last = g.last;
  const mineCard = g.phase === 'vote' && c.cardId === g.mine;
  const voters = rev ? Object.entries(last.votes).filter(([, s]) => s === c.slot).map(([id]) => id) : g.phase === 'vote' && g.votes[g.meId] === c.slot ? [g.meId] : [];
  const tellerCard = rev && c.owner === last.teller;
  return `<div class="tc ${tellerCard ? 'teller' : ''} ${mineCard ? 'mine' : ''}" data-slot="${c.slot}" data-card="${c.cardId}">
    <img src="${img(c.cardId)}" alt="" draggable="false">
    ${mineCard ? '<span class="lab">твоя</span>' : ''}
    ${rev ? `<span class="own" style="background:${pcolor(c.owner)}">${tellerCard ? '★ ' : ''}${esc(pname(c.owner))}</span>` : ''}
    ${voters.length ? `<span class="votes">${voters.map((id) => tok(id, 22, false)).join('')}</span>` : ''}</div>`;
}
function bottomHTML() {
  const g = S.g, ph = g.phase;
  const hand = (act) => `<div class="hand">${g.hand.map((id) => `<button class="hc" data-h="${id}" data-act="${act}"><img src="${img(id)}" alt="" draggable="false"></button>`).join('')}</div>`;
  if (ph === 'tell') return hand(isTeller() ? 'tell' : 'look');
  if (ph === 'submit') return hand(!isTeller() && g.mine == null ? 'submit' : 'look');
  if (ph === 'vote') return isTeller() ? '<div class="note">Ты ведущий: смотри, кто найдёт твою карту.</div>' : `<div class="note">Нажми на карту, чтобы рассмотреть и проголосовать.${g.votes[g.meId] != null ? ' Твоя фишка уже на столе.' : ''}</div>`;
  if (ph === 'reveal') {
    const L = g.last, gains = Object.entries(L.gains).filter(([id]) => S.g.players.some((p) => p.id === id)).sort((a, b) => b[1] - a[1]);
    const nexted = me()?.done;
    return `<div class="gains">${gains.map(([id, v]) => `<span class="gn">${tok(id, 16)}${esc(pname(id))} <b>+${v}</b></span>`).join('')}</div>
      <div class="note">${outcomeText(L)}</div>
      <button class="pri" id="next" style="width:100%" ${nexted ? 'disabled' : ''}>${nexted ? 'Ждём остальных…' : 'Дальше'}</button>`;
  }
  if (ph === 'end') return `<button class="pri" id="res" style="width:100%">Итоги</button>`;
  return '';
}
function outcomeText(L) {
  const voters = Object.keys(L.votes), tSlot = L.table.findIndex((c) => c.owner === L.teller);
  const right = voters.filter((v) => L.votes[v] === tSlot).length;
  if (!voters.length) return 'Никто не голосовал.';
  if (right === voters.length) return 'Угадали все: ведущему 0, остальным по 2.';
  if (!right) return 'Никто не угадал: очки только за голоса за подложенные карты.';
  return `Угадали ${right} из ${voters.length}: ведущему и угадавшим по 3, плюс очки за чужие голоса.`;
}

function renderGame() {
  const g = S.g;
  $app.innerHTML = `<div class="game">
    <div class="top"><button class="sm ghost" id="lv">←</button><span class="t">Ассоциации</span><span class="badge">колода ${g.deck}</span><div class="grow"></div>
      ${amHost() && g.settings.testMode ? '<button class="sm" id="botb">Боты</button>' : ''}<button class="sm" id="chatb">${chatLabel()}</button><button class="sm" id="rulb">?</button></div>
    <div class="players">${playersHTML()}</div>
    <div class="banner ${(g.phase === 'tell' && isTeller()) ? 'mine' : ''}" id="bnr">${bannerText()}</div>
    ${phraseHTML()}
    <div class="field" id="field">
      <svg class="board" viewBox="0 0 ${BW} ${BH}" preserveAspectRatio="xMidYMid meet">${boardSVG(g.settings.target)}<g id="toks"></g></svg>
      <div class="layer" id="layer">${tableCards().map(cardHTML).join('')}</div>
    </div>
    <div class="bottom">${bottomHTML()}</div>
    ${S.drawer ? drawerHTML() : ''}
  </div>`;
  layoutTable(); drawTokens(); bindGame();
}
function layoutTable() {
  const f = document.getElementById('field'), L = document.getElementById('layer'); if (!f || !L) return;
  const cards = [...L.children]; if (!cards.length) return;
  const r = f.getBoundingClientRect(), pad = 10;
  const pos = scatter(cards.length, S.g.turnNo + S.g.gameNo * 1000, r.width - pad * 2, r.height - pad * 2, S.g.phase === 'submit' ? 0.22 : 0.42);
  cards.forEach((el, i) => { const p = pos[i]; Object.assign(el.style, { left: pad + p.x + 'px', top: pad + p.y + 'px', width: p.w + 'px', height: p.h + 'px', transform: `rotate(${p.rot.toFixed(1)}deg)` }); });
}
// фишки идут по дорожке от прошлого показанного счёта к текущему
function drawTokens() {
  const g = S.g, el = document.getElementById('toks'); if (!el) return;
  const target = g.settings.target;
  const from = tokenSpots(g.players, target, (p) => S.shown[p.id] ?? p.score);
  el.innerHTML = from.map((s) => tokenSVG(g.players[s.idx], s.idx, s.x, s.y)).join('');
  const to = tokenSpots(g.players, target, (p) => p.score);
  const moved = to.some((s, i) => s.x !== from[i].x || s.y !== from[i].y);
  for (const p of g.players) S.shown[p.id] = p.score;
  if (!moved) return;
  requestAnimationFrame(() => requestAnimationFrame(() => to.forEach((s) => { const t = el.querySelector(`[data-tok="${s.id}"]`); if (t) t.style.transform = `translate(${s.x}px,${s.y}px)`; })));
}
window.addEventListener('resize', () => S.view === 'room' && S.g && S.g.phase !== 'lobby' && layoutTable());

function bindGame() {
  const g = S.g, q = (id) => document.getElementById(id);
  q('lv').onclick = leave;
  q('chatb').onclick = () => { S.drawer = 'chat'; renderGame(); };
  q('rulb').onclick = () => { S.drawer = 'rules'; renderGame(); };
  if (q('botb')) q('botb').onclick = () => { S.drawer = 'bots'; renderGame(); };
  document.querySelectorAll('.players [data-k]').forEach((b) => (b.onclick = () => ask(`Исключить ${pname(b.dataset.k)}? Он не в сети.`, () => send({ type: 'kick', id: b.dataset.k }))));
  document.querySelectorAll('.hc').forEach((b) => (b.onclick = () => cardModal(+b.dataset.h, b.dataset.act)));
  document.querySelectorAll('.tc[data-card]').forEach((c) => (c.onclick = () => cardModal(+c.dataset.card, g.phase === 'vote' && !isTeller() ? 'vote' : 'look', +c.dataset.slot)));
  if (q('next')) q('next').onclick = () => send({ type: 'next' });
  if (q('res')) q('res').onclick = showResult;
  if (S.drawer) bindDrawer();
}

// увеличенная карта с действием
function cardModal(cardId, act, slot) {
  const g = S.g;
  const own = act === 'vote' && cardId === g.mine;
  const btn = act === 'tell' ? `<input id="phr" maxlength="80" placeholder="Фраза к карте" autocomplete="off"><div class="sugg">${PHRASES.slice(0, 4).map((p) => `<button class="sm ghost" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div><button class="pri" id="act">Загадать</button>`
    : act === 'submit' ? '<button class="pri" id="act">Подложить эту</button>'
    : act === 'vote' ? (own ? '<div class="muted" style="text-align:center">Это твоя карта, за неё голосовать нельзя</div>' : `<button class="pri" id="act">${g.votes[g.meId] === slot ? 'Твой голос здесь' : 'Голосую сюда'}</button>`)
    : '';
  modal(`<div class="bd col bigcard"><img src="${img(cardId)}" alt="">${g.phrase && act !== 'tell' ? `<div class="phrase" style="border:0;padding:0">«${esc(g.phrase)}»</div>` : ''}${btn}<button class="ghost" id="cl">Закрыть</button></div>`, (r, close) => {
    r.querySelector('#cl').onclick = close;
    r.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { r.querySelector('#phr').value = b.dataset.p; }));
    const a = r.querySelector('#act'); if (!a) return;
    a.onclick = () => {
      if (act === 'tell') { const t = r.querySelector('#phr').value.trim(); if (!t) return toast('Напиши фразу', true); send({ type: 'tell', cardId, phrase: t }); }
      else if (act === 'submit') send({ type: 'submit', cardId });
      else if (act === 'vote') send({ type: 'vote', slot });
      close();
    };
  });
}

// ---------- боковая панель ----------
let credits = null;
function drawerHTML() {
  const g = S.g, d = S.drawer;
  const tabs = [['chat', 'Чат'], ['rules', 'Правила'], ['art', 'Картинки'], ...(amHost() && g.settings.testMode ? [['bots', 'Боты']] : [])];
  const body = d === 'rules' ? RULES + `<p class="muted">Играем до ${g.settings.target} очков.</p>`
    : d === 'art' ? (credits ? credits.map((c) => `<div class="cr"><img src="/assoc/${c.file}" alt=""><div><b>${esc(c.title)}</b><div class="muted">${esc(c.author)} · ${esc(c.license)}</div><a href="${esc(c.source)}" target="_blank" rel="noopener">источник</a></div></div>`).join('') : 'Загрузка…')
    : d === 'bots' ? botsHTML()
    : chatHTML(g.chat) || '<span class="muted">Пусто</span>';
  return `<div class="drawer" id="dr"><div class="in"><div class="tabs">${tabs.map(([k, n]) => `<button class="sm ${d === k ? 'on' : ''}" data-t="${k}">${n}</button>`).join('')}<div class="grow"></div><button class="sm" id="dc">✕</button></div>
    <div class="body" id="db">${body}</div>
    ${d === 'chat' ? '<div class="foot"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div>' : ''}</div></div>`;
}
function bindDrawer() {
  if (S.drawer === 'chat') S.seenChat = Date.now() + S.off;
  if (S.drawer === 'art' && !credits) fetch('/assoc/cards.json').then((r) => r.json()).then((j) => { credits = j; if (S.drawer === 'art') renderGame(); }).catch(() => {});
  bindChat();
  document.querySelectorAll('[data-t]').forEach((x) => (x.onclick = () => { S.drawer = x.dataset.t; renderGame(); }));
  document.getElementById('dc').onclick = () => { S.drawer = null; renderGame(); };
  document.getElementById('dr').onclick = (e) => { if (e.target.id === 'dr') { S.drawer = null; renderGame(); } };
  document.querySelectorAll('[data-ctrl]').forEach((b) => (b.onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: b.dataset.ctrl })));
  document.querySelectorAll('[data-as]').forEach((b) => (b.onclick = () => {
    const [id, kind, v] = b.dataset.as.split(':');
    const act = kind === 'vote' ? { type: 'vote', slot: +v } : kind === 'tell' ? { type: 'tell', cardId: +v, phrase: PHRASES[Math.floor(Math.random() * PHRASES.length)] } : { type: 'submit', cardId: +v };
    send({ type: 'as', id, act });
  }));
  const db = document.getElementById('db'); if (S.drawer === 'chat') db.scrollTop = db.scrollHeight;
}
// тестировщик: боты ходят сами или создатель за них
function botsHTML() {
  const g = S.g, bots = g.players.filter((p) => p.virtual), self = bots.every((p) => p.ctrl !== 'host');
  const rows = bots.map((p) => {
    const pp = g.puppets?.[p.id] || { hand: [] };
    let acts = '';
    if (!self && g.phase === 'tell' && g.teller === p.id) acts = pp.hand.map((c) => `<button class="pc" data-as="${p.id}:tell:${c}"><img src="${img(c)}" alt=""></button>`).join('');
    else if (!self && g.phase === 'submit' && g.teller !== p.id && pp.mine == null) acts = pp.hand.map((c) => `<button class="pc" data-as="${p.id}:submit:${c}"><img src="${img(c)}" alt=""></button>`).join('');
    else if (!self && g.phase === 'vote' && g.teller !== p.id && !p.done) acts = g.table.map((c, i) => c.cardId === pp.mine ? '' : `<button class="sm" data-as="${p.id}:vote:${i}">${i + 1}</button>`).join('');
    return `<div class="botrow"><div>${tok(p.id, 18)} <b>${esc(p.name)}</b>${p.done ? ' ✓' : ''}${pp.mine != null ? ' · подложил' : ''}</div><div class="pcs">${acts}</div></div>`;
  }).join('');
  return `<div class="seg"><button data-ctrl="bot" class="${self ? 'on' : ''}">Ходят сами</button><button data-ctrl="host" class="${self ? '' : 'on'}">Хожу за них</button></div>
    ${self ? '' : '<div class="muted" style="font-size:13px">Ведущий-бот загадывает случайную фразу. В голосовании номер = карта по порядку на столе.</div>'}${rows}`;
}

function showResult() {
  const g = S.g; if (!g.result) return;
  const why = { target: `Кто-то дошёл до ${g.settings.target}.`, deck: 'Колода кончилась.', players: 'Осталось меньше 3 игроков.' }[g.result.why] || '';
  const rows = [...g.players].sort((a, b) => b.score - a.score);
  modal(`<div class="bd col"><h2>${g.result.winners.length > 1 ? 'Ничья' : 'Победа'}: ${g.result.winners.map((id) => esc(pname(id))).join(', ')}</h2><div class="muted">${why}</div>
    <table class="tbl">${rows.map((p) => `<tr><td>${tok(p.id, 18)} ${esc(p.name)}</td><td style="text-align:right"><b>${p.score}</b></td></tr>`).join('')}</table>
    ${amHost() ? '<div class="btnrow"><button id="tl">В лобби</button><button class="pri" id="rs">Ещё партию</button></div>' : '<div class="muted">Создатель может начать новую партию.</div>'}
    <button class="ghost" id="cl">Закрыть</button></div>`, (r, close) => {
    r.querySelector('#cl').onclick = close;
    if (r.querySelector('#rs')) { r.querySelector('#rs').onclick = () => { send({ type: 'restart' }); close(); }; r.querySelector('#tl').onclick = () => { send({ type: 'toLobby' }); close(); }; }
  });
}

// ---------- старт ----------
const qs = new URLSearchParams(location.search);
if (qs.get('room')) joinFlow(qs.get('room').toUpperCase(), { key: qs.get('key') || '' }); else renderHome();

// общий профиль: ник поменяли (здесь или на другом устройстве) - обновить главную
onProfile((p) => { if (p) S.name = p.nick; if (S.view === 'home') renderHome(); });

// аватарка игрока открывает меню: профиль, в друзья
playerMenus((pid) => { const p = S.g?.players.find((x) => x.id === pid); return p ? { name: p.name, acc: S.g.acc?.[pid] } : null; });
