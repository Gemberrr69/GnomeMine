import { nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { accJoin, pAv, playerMenus } from '../shared/players.js';
import { RES, RES_NAME, COST, geo, DOTS } from './board.js';
import { boardSVG, resIcon, viewBox, PCOL } from './draw.js';
import { boardSVG as heroSVG } from './hero.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const token = () => { let t = ls.get('krai_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('krai_token', t); } return t; };
const zero = () => Object.fromEntries(RES.map((r) => [r, 0]));
const sum = (h) => RES.reduce((s, r) => s + (h?.[r] || 0), 0);
const DEV = { knight: ['Дружинник', 'Переставь Налётчика и забери карту. Три и больше - «Дружина».'], vp: ['Летопись', '1 победное очко. Видно только тебе до конца партии.'], road: ['Тракт', '2 дороги бесплатно.'], plenty: ['Урожай', '2 любых ресурса из банка.'], buyout: ['Скупка', 'Назови ресурс: все отдают тебе его.'] };
const KIND = { road: 'Дорога', settle: 'Поселение', city: 'Город', dev: 'Карта развития' };

const S = { name: nickFor('krai_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, seenChat: 0, drawer: null, sheet: null, mode: null, sel: null, cam: null, tr: null, dis: null };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; const close = () => (r.innerHTML = ''); r.querySelector('.ov').onclick = (e) => { if (e.target.classList.contains('ov')) close(); }; mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd col"><p style="margin:0">${text}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="pri" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }
const cost = (c) => `<span class="cost">${RES.flatMap((r) => Array(c[r] || 0).fill(resIcon(r, 18))).join('')}</span>`;

const RULES = `<ul class="rules">
  <li>Цель - первым набрать нужное число очков (7, 10 или 12). Поселение - 1 очко, город - 2, «Длинный тракт» и «Дружина» - по 2, Летопись - 1.</li>
  <li><b>Начало:</b> по кругу и обратно каждый ставит поселение и дорогу от него. За второе поселение сразу получаешь ресурсы соседних земель.</li>
  <li><b>Ход:</b> бросок двух кубиков. Каждая земля с выпавшим числом приносит ресурс: поселению 1, городу 2. Потом строй, торгуй, играй карту развития и жми «Конец хода».</li>
  <li><b>Стройка:</b> дорога - дерево и глина; поселение - дерево, глина, зерно, шерсть (на свободный угол у своей дороги, не ближе двух рёбер к другим); город - 2 зерна и 3 руды (вместо своего поселения); карта развития - зерно, шерсть, руда.</li>
  <li><b>Семь:</b> у кого больше 7 карт, сбрасывает половину. Бросивший переставляет Налётчика: земля под ним ничего не приносит, и он забирает 1 случайную карту у соседа этой земли.</li>
  <li><b>Торговля:</b> с игроками - только с тем, чей ход. С банком 4:1, в порту 3:1 или 2:1 на свой ресурс (нужна постройка у порта).</li>
  <li><b>Карты развития:</b> Дружинник (Налётчик), Летопись (очко), Тракт (2 дороги), Урожай (2 ресурса), Скупка (все отдают тебе ресурс). Купленную в этот ход играть нельзя, за ход - одну.</li>
  <li><b>«Длинный тракт»:</b> самая длинная непрерывная дорога, от 5. <b>«Дружина»:</b> больше всех сыгранных Дружинников, от 3.</li>
</ul>`;

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/krai/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  const rooms = S.rooms.rooms || S.rooms;
  el.innerHTML = rooms.length ? rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max} · <span class="code" style="letter-spacing:1px">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm pri" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
const heroMap = { size: 'classic', hexes: [['field', 6], ['grove', 3], ['pit', 8], ['meadow', 4], ['rocks', 11], ['grove', 9], ['field', 5], ['waste', null], ['meadow', 10], ['rocks', 3], ['pit', 9], ['field', 4], ['meadow', 8], ['grove', 2], ['field', 10], ['rocks', 5], ['pit', 6], ['meadow', 11], ['grove', 12]].map(([land, num]) => ({ land, num })), ports: [], robber: 7 };
const HERO = (sub) => { const vb = viewBox('classic', 0.2); return `<div class="hero"><svg viewBox="${vb.join(' ')}">${heroSVG({ map: heroMap, vert: { 10: { o: 'a', c: false }, 30: { o: 'b', c: true } }, road: { 14: 'a', 40: 'b' }, colorOf: (id) => (id === 'a' ? PCOL[0] : PCOL[1]) })}</svg><h1>Хлебный край</h1><p>${sub}</p></div>`; };
function renderHome() {
  S.view = 'home';
  $app.innerHTML = `<div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    ${HERO('Ставь поселения у полей и рощ, собирай урожай по броску кубиков, торгуйся и строй.')}
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="18" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Хлебный край ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[3, 4, 5, 6].map((n) => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="pri" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="pri" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('krai_name', S.name); };
  mountName(document.getElementById('nm'));
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Хлебный край ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value };
    try { const j = await (await fetch('/api/krai/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('krai_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await getJSON('/api/krai/rooms/' + code); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('krai_key_' + code);
  if (!S.name) return nameGate(info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('krai_in_' + code)) {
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
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('krai_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room';
  if (key) ls.set('krai_key_' + code, key);
  history.replaceState(null, '', '/krai?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/krai/rooms/${S.code}/ws`);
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
const LIVE = ['setup', 'roll', 'discard', 'robber', 'steal', 'main'];
const live = () => LIVE.includes(S.g?.phase);

document.addEventListener('change', (e) => { if (e.target.matches?.('select, input[type=checkbox], input[type=radio]')) e.target.blur(); });
function buzz() { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(60); } catch {} }
function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); try { localStorage.removeItem('krai_in_' + S.code); localStorage.removeItem('krai_key_' + S.code); } catch {} S.key = ''; return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="pri" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/krai'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type !== 'state') return;
  ls.set('krai_in_' + S.code, '1'); if (m.room?.invite) ls.set('krai_key_' + S.code, m.room.invite);
  entered('krai', S.code);
  const prev = S.g;
  if (m.phase === 'end' && prev && prev.phase !== 'end' && m.order?.includes(m.meId)) played('krai', m.result?.win === m.meId);
  S.off = m.now - Date.now();
  S.g = m;
  const stepKey = (g) => (g ? [g.phase, g.cur, g.turnNo, g.setup?.need].join('|') : '');
  const stepChanged = stepKey(prev) !== stepKey(m);
  if (stepChanged) {
    S.sel = null;
    if (!(m.phase === 'main' && prev?.phase === 'main' && m.cur === prev?.cur)) S.mode = null;
    if (m.phase !== 'discard') S.dis = null;
    if (prev?.phase !== m.phase && m.phase !== 'end' && S.sheet !== 'trade') S.sheet = null;
    if (prev && m.cur === m.meId && prev.cur !== m.meId) buzz();
    if (m.phase === 'discard' && m.discard?.[m.meId] && prev?.phase !== 'discard') buzz();
  }
  if (S.mode && m.phase === 'main' && myTurn() && !spotIds(S.mode).length) S.mode = null;
  if (m.lastSteal && m.lastSteal.ts !== S.seenSteal && prev) { S.seenSteal = m.lastSteal.ts; toast(m.lastSteal.by === m.meId ? `Ты забрал: ${RES_NAME[m.lastSteal.res].toLowerCase()}` : `${pname(m.lastSteal.by)} забрал у тебя: ${RES_NAME[m.lastSteal.res].toLowerCase()}`); }
  const ae = document.activeElement;
  if (ae && ae.id === 'ci' && isWide() && m.phase !== 'lobby' && !document.querySelector('#modal .ov')) { const v = ae.value; render(); const n = document.getElementById('ci'); if (n) { n.value = v; n.focus(); } return; }
  if (!stepChanged && ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName) && ae.closest('#app, #modal')) return softUpdate();
  if (!stepChanged && document.querySelector('#modal .ov') && m.phase !== 'lobby') return softUpdate();
  if (S.pinch) return softUpdate();
  render();
  if (m.phase === 'end' && prev && prev.phase !== 'end') setTimeout(showResult, 700);
}
function softUpdate() {
  const g = S.g;
  if (g.phase === 'lobby') { const ms = document.getElementById('msgs'); if (ms) { ms.innerHTML = chatHTML(g.chat); ms.scrollTop = ms.scrollHeight; } return; }
  const pl = document.querySelector('.players'); if (pl) pl.innerHTML = playersHTML();
  const db = document.getElementById('db'); if (db && S.drawer === 'chat') { db.innerHTML = chatHTML(g.chat); db.scrollTop = db.scrollHeight; }
  const cb = document.getElementById('chatb'); if (cb) cb.textContent = chatLabel();
}
setInterval(() => { const l = sleft(); document.querySelectorAll('.tmr').forEach((t) => { if (l != null) t.textContent = l; }); }, 500);

// ---------- лобби ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); }
const link = () => `${location.origin}/krai?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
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
      <div class="opt"><span>Поле</span>${seg('size', [['classic', 'Обычное (3-4)'], ['big', 'Большое (5-6)']], n > 4 ? 'big' : st.size, n > 4 ? 'disabled' : dis)}
        ${n > 4 ? '<div class="hint">Для 5-6 игроков только большое поле.</div>' : ''}</div>
      <div class="opt"><span>Очков до победы</span>${seg('target', [[7, '7 - быстро'], [10, '10'], [12, '12']], st.target, dis)}</div>
      <div class="opt"><span>Время на ход</span>${seg('timer', [[0, 'Без'], [60, '60 с'], [90, '90 с'], [120, '120 с']], st.timer, dis)}</div>
      <div class="opt"><span>Чат</span>${seg('chat', [['1', 'Включён'], ['0', 'Выключен']], st.chat === false ? '0' : '1', dis)}</div>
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
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Хлебный край', text: `Заходи играть! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  if (host) {
    const set = (o) => send({ type: 'settings', ...o });
    q('size').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ size: b.dataset.v })));
    q('target').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ target: +b.dataset.v })));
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
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/krai'); renderHome(); };
  if (S.g && live() && inGame() && !isOut(S.g.meId)) ask('Выйти из идущей игры?', go); else go();
}

// ---------- игра: что подсвечивать на поле ----------
function spotIds(kind) { return S.g?.spots?.[kind] || []; }
function highlight() {
  const g = S.g;
  if (!myTurn()) return null;
  if (g.phase === 'setup') { const k = g.setup.need; return { kind: k, ids: spotIds(k) }; }
  if (g.phase === 'robber') return { kind: 'hex', ids: g.robberSpots || [] };
  if (g.phase === 'main' && S.mode) return { kind: S.mode, ids: spotIds(S.mode) };
  return null;
}
const chatLabel = () => { const n = S.g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length; return 'Чат' + (n ? ` (${n})` : ''); };
const ptsOf = (id) => (id === S.g.meId && S.g.myPoints != null && S.g.phase !== 'end' ? S.g.myPoints : S.g.points[id]);
const pmeta = (id) => { const p = S.g.players.find((x) => x.id === id) || { name: '?' }; return { p, on: p.online || p.virtual }; };
function playersHTML() {
  const g = S.g;
  return g.order.map((id) => {
    const { p, on } = pmeta(id);
    const bon = [g.longest?.pid === id ? 'Тракт' : '', g.army?.pid === id ? 'Дружина' : ''].filter(Boolean).join(' · ');
    return `<div class="pchip ${id === g.cur && live() ? 'cur' : ''} ${isOut(id) ? 'out' : ''}" style="--pc:${pcolor(id)}">
      ${tok(id, 30)}<div class="pc-t"><span class="n">${esc(p.name)}${id === g.meId ? ' (ты)' : ''}${on ? '' : ' · офф'}</span>
      <span class="st"><b class="vp">${ptsOf(id)}</b><span>дор. ${g.roads[id]}</span>${g.knights[id] ? `<span>др. ${g.knights[id]}</span>` : ''}${bon ? `<span class="bon">${bon}</span>` : ''}</span></div>
    </div>`;
  }).join('');
}
function playersPanelHTML() {
  const g = S.g;
  const rows = g.order.map((id) => {
    const { p, on } = pmeta(id), cur = id === g.cur && live();
    const badges = [g.longest?.pid === id ? `<span class="badge">Длинный тракт +2</span>` : '', g.army?.pid === id ? `<span class="badge">Дружина +2</span>` : ''].join('');
    return `<div class="pcard ${cur ? 'cur' : ''} ${isOut(id) ? 'out' : ''}" style="--pc:${pcolor(id)}">
      <div class="pcard-h">${tok(id, 40)}<div class="grow"><div class="n">${esc(p.name)}${id === g.meId ? ' <span class="muted">(ты)</span>' : ''}</div>
        <div class="sub">${cur ? `ходит${g.deadline ? ` · <span class="tmr">${sleft() ?? ''}</span> с` : ''}` : on ? 'в игре' : 'не в сети'}${isOut(id) ? ' · вышел' : ''}</div></div>
        <div class="vpbox"><b>${ptsOf(id)}</b><span>из ${g.settings.target}</span></div></div>
      <div class="pstats"><span title="Самая длинная дорога"><i class="ic road"></i>${g.roads[id]}</span><span title="Сыграно Дружинников"><i class="ic knight"></i>${g.knights[id] || 0}</span><span title="Карт развития на руках"><i class="ic dev"></i>${g.devCounts[id]}</span></div>
      ${badges ? `<div class="badges">${badges}</div>` : ''}
    </div>`;
  }).join('');
  const bank = `<div class="panel"><div class="ph">Банк</div><div class="bankrow">${RES.map((r) => `<span title="${RES_NAME[r]}">${resIcon(r, 20)}${g.bank[r]}</span>`).join('')}</div><div class="hint">Карт развития в колоде: ${g.deckLeft}</div></div>`;
  return `<div class="panel"><div class="ph">Игроки · до ${g.settings.target} очков</div>${rows}</div>${bank}`;
}
const die = (n) => { const P = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[25, 25], [50, 50], [75, 75]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]], 6: [[28, 22], [72, 22], [28, 50], [72, 50], [28, 78], [72, 78]] }[n] || []; return `<span class="die">${P.map(([x, y]) => `<i style="left:${x}%;top:${y}%"></i>`).join('')}</span>`; };
function bannerHTML() {
  const g = S.g, c = esc(pname(g.cur)), tm = g.deadline ? ` · <span class="tmr">${sleft() ?? ''}</span> с` : '';
  const dice = g.dice ? `<span class="dice">${die(g.dice[0])}${die(g.dice[1])}</span>` : '';
  if (g.phase === 'setup') return myTurn() ? [(g.setup.need === 'settle' ? `Поставь ${g.setup.second ? 'второе' : 'первое'} поселение` : 'Поставь дорогу от него') + tm, true] : [`${c} ${g.setup.need === 'settle' ? 'ставит поселение' : 'ставит дорогу'}` + tm, false];
  if (g.phase === 'roll') return myTurn() ? ['Твой ход: брось кубики' + tm, true] : [`Ход ${c}` + tm, false];
  if (g.phase === 'discard') { const need = g.discard?.[g.meId]; return need ? [`${dice} Семь! Сбрось ${need} карт`, true] : [`${dice} Семь! Ждём сброса: ${Object.keys(g.discard).map(pname).map(esc).join(', ')}`, false]; }
  if (g.phase === 'robber') return myTurn() ? [`${dice} Нажми на землю, куда поставишь Налётчика`, true] : [`${dice} ${c} ставит Налётчика`, false];
  if (g.phase === 'steal') return myTurn() ? ['У кого забрать карту?', true] : [`${c} выбирает, у кого забрать карту`, false];
  if (g.phase === 'main') {
    if (myTurn() && g.free) return [`Тракт: поставь ещё ${g.free} ${g.free === 1 ? 'дорогу' : 'дороги'} бесплатно`, true];
    if (myTurn() && S.mode) return [`${KIND[S.mode]}: нажми на подсвеченное место`, true];
    return [`${dice} ${myTurn() ? 'Твой ход' : `Ход ${c}`}${tm}`, false];
  }
  if (g.phase === 'end') return ['Партия окончена', false];
  return ['', false];
}
function handHTML(big) {
  const h = S.g.hand; if (!h) return '';
  return `<div class="hand ${big ? 'big' : ''}">${RES.map((r) => `<div class="rc ${h[r] ? '' : 'zero'}" title="${RES_NAME[r]}">${resIcon(r, big ? 30 : 22)}<b>${h[r]}</b>${big ? `<span>${RES_NAME[r]}</span>` : ''}</div>`).join('')}</div>`;
}
function buildListHTML() {
  const g = S.g, pc = g.pieces, mine = myTurn() && g.phase === 'main';
  const items = [['road', pc.road], ['settle', pc.settle], ['city', pc.city]].map(([kind, n]) => {
    const ok = mine && can(COST[kind]) && n > 0 && spotIds(kind).length;
    return `<button class="bitem" data-bk="${kind}" ${ok ? '' : 'disabled'}><span class="nm">${KIND[kind]}</span>${cost(COST[kind])}<span class="muted" style="font-size:12px">ещё ${n}</span></button>`;
  }).join('');
  return `<div class="blist">${items}<button class="bitem" id="buy" ${mine && can(COST.dev) && g.deckLeft ? '' : 'disabled'}><span class="nm">Карта развития</span>${cost(COST.dev)}<span class="muted" style="font-size:12px">колода ${g.deckLeft}</span></button></div>`;
}
const can = (c) => S.g.hand && RES.every((r) => S.g.hand[r] >= (c[r] || 0));
function offersHTML() {
  const g = S.g; if (g.phase !== 'main' || !g.offers.length) return '';
  const me = g.meId, txt = (h) => RES.filter((r) => h[r]).map((r) => `${h[r]}${resIcon(r, 16)}`).join(' ');
  const rows = g.offers.map((o) => {
    const mine = o.from === me, forMe = !mine && (o.to ? o.to === me : o.from === g.cur && inGame() && !isOut(me));
    if (!mine && !forMe && !(myTurn() && o.to === me)) { if (o.to && o.to !== me && o.from !== me) return ''; }
    const who = mine ? `Ты${o.to ? ` → ${esc(pname(o.to))}` : ' → всем'}` : `${esc(pname(o.from))}${o.to ? (o.to === me ? ' → тебе' : ` → ${esc(pname(o.to))}`) : ' → всем'}`;
    const no = o.no.length ? ` <span class="muted">(нет: ${o.no.map(pname).map(esc).join(', ')})</span>` : '';
    const btn = mine ? `<button class="sm ghost" data-od="${o.id}">Отозвать</button>`
      : forMe && !o.no.includes(me) ? `<button class="sm pri" data-oa="${o.id}" ${can(o.want) ? '' : 'disabled'}>Беру</button><button class="sm ghost" data-od="${o.id}">Нет</button>` : '';
    return `<div class="offer ${forMe ? 'forme' : ''}"><span class="txt">${who}: даёт ${txt(o.give)}, хочет ${txt(o.want)}${no}</span>${btn}</div>`;
  }).join('');
  return rows ? `<div class="offers">${rows}</div>` : '';
}
function bottomHTML() {
  const g = S.g, me = g.meId, wide = isWide();
  if (g.phase === 'end') return `${wide ? '' : handHTML()}<button class="pri big" id="res">Итоги</button>`;
  if (!inGame() || isOut(me)) return '<div class="note">Ты смотришь партию.</div>';
  const hand = wide ? '' : handHTML();
  if (g.phase === 'setup') {
    if (!myTurn()) return `${hand}<div class="note">Ждём ${esc(pname(g.cur))}.</div>`;
    return `${hand}${S.sel != null ? `<div class="btnrow"><button class="ghost" id="cx">Отмена</button><button class="pri big" id="ok">Поставить</button></div>` : `<div class="note">${g.setup.need === 'settle' ? 'Нажми на свободный угол у земель.' : 'Нажми на ребро рядом с новым поселением.'}</div>`}`;
  }
  if (g.phase === 'discard') {
    const need = g.discard?.[me];
    return need ? `${hand}<button class="gold big" id="disb">Сбросить ${need}</button>` : `${hand}<div class="note">Ждём, пока сбросят карты.</div>`;
  }
  if (g.phase === 'robber') return myTurn() ? `${hand}${S.sel != null ? `<button class="pri big" id="ok">Поставить Налётчика сюда</button>` : '<div class="note">Подсвечены земли, куда можно.</div>'}` : `${hand}<div class="note">Ждём ${esc(pname(g.cur))}.</div>`;
  if (g.phase === 'steal') return myTurn() ? `${hand}<div class="pick">${g.victims.map((id) => `<button data-st="${id}">${tok(id, 20, false)} ${esc(pname(id))}</button>`).join('')}</div>` : `${hand}<div class="note">Ждём ${esc(pname(g.cur))}.</div>`;
  if (g.phase === 'roll') {
    if (!myTurn()) return `${hand}<div class="note">Ждём бросок ${esc(pname(g.cur))}.</div>`;
    const kn = !g.devPlayed && g.devs.some((d) => d.k === 'knight' && !d.fresh);
    return `${hand}<div class="acts">${kn ? '<button id="kn">Дружинник</button>' : ''}<button class="pri big" id="roll" style="flex:2">Бросить кубики</button></div>`;
  }
  if (g.phase === 'main') {
    if (myTurn() && (S.mode || g.free)) {
      return `${hand}<div class="btnrow">${g.free ? '' : '<button class="ghost" id="cx">Отмена</button>'}<button class="pri big" id="ok" ${S.sel == null ? 'disabled' : ''}>Поставить</button></div>${g.free ? '<button class="sm ghost" id="skipfree">Больше дорог не надо</button>' : ''}`;
    }
    if (myTurn()) return `${hand}<div class="acts">${wide ? '' : '<button id="bld">Строить</button>'}<button id="trd">Торговать</button><button id="dev">Развитие${g.devs.length ? ` (${g.devs.length})` : ''}</button><button class="pri" id="end">Конец хода</button></div>`;
    return `${hand}<div class="acts"><button id="trd">Предложить обмен ${esc(pname(g.cur))}</button><button id="dev">Развитие${g.devs.length ? ` (${g.devs.length})` : ''}</button></div>`;
  }
  return hand;
}

// ---------- поле: камера, нажатия, щипок ----------
const ZMIN = 0.75, ZMAX = 4;
function camBox() {
  const vb = viewBox(S.g.map.size);
  const c = S.cam || (S.cam = { cx: vb[0] + vb[2] / 2, cy: vb[1] + vb[3] / 2, z: 1 });
  c.z = Math.max(ZMIN, Math.min(ZMAX, c.z));
  c.cx = Math.max(vb[0], Math.min(vb[0] + vb[2], c.cx)); c.cy = Math.max(vb[1], Math.min(vb[1] + vb[3], c.cy));
  const w = vb[2] / c.z, h = vb[3] / c.z;
  return [c.cx - w / 2, c.cy - h / 2, w, h];
}
// масштаб вокруг точки p (в координатах поля): она остаётся под пальцем/курсором
function zoomAt(k, p) { const c = S.cam, nz = Math.max(ZMIN, Math.min(ZMAX, c.z * k)), q = c.z / nz; if (p) { c.cx = p.x - (p.x - c.cx) * q; c.cy = p.y - (p.y - c.cy) * q; } c.z = nz; }
function boardHTML() {
  const g = S.g, hi = highlight();
  return `<svg id="bsvg" viewBox="${camBox().join(' ')}" preserveAspectRatio="xMidYMid meet">${boardSVG({ map: g.map, vert: g.vert, road: g.road, colorOf: pcolor, hi, sel: S.sel })}</svg>
    <div class="zoom"><button id="zin" title="Приблизить">+</button><button id="zout" title="Отдалить">−</button><button id="zfit" title="Всё поле">⤢</button></div>`;
}
function redrawBoard() { const w = document.getElementById('bw'); if (w) { w.innerHTML = boardHTML(); bindBoard(); } }
function toSvg(svg, x, y) { const pt = svg.createSVGPoint(); pt.x = x; pt.y = y; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
function tapAt(svg, cx, cy) {
  const hi = highlight(); if (!hi || !hi.ids.length) return;
  const p = toSvg(svg, cx, cy), gm = geo(S.g.map.size);
  let best = null, bd = Infinity;
  for (const id of hi.ids) {
    const o = hi.kind === 'hex' ? gm.hexes[id] : hi.kind === 'road' ? gm.edges[id] : gm.verts[id];
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    if (d < bd) { bd = d; best = id; }
  }
  const lim = hi.kind === 'hex' ? 0.95 : hi.kind === 'road' ? 0.45 : 0.55;
  if (bd > lim) return;
  S.sel = best; render();
}
function bindBoard() {
  const svg = document.getElementById('bsvg'), wrap = document.getElementById('bw'); if (!svg) return;
  const apply = () => svg.setAttribute('viewBox', camBox().join(' '));
  document.getElementById('zin').onclick = () => { camBox(); zoomAt(1.4); apply(); };
  document.getElementById('zout').onclick = () => { camBox(); zoomAt(1 / 1.4); apply(); };
  document.getElementById('zfit').onclick = () => { S.cam = null; apply(); };
  wrap.onwheel = (e) => { e.preventDefault(); camBox(); zoomAt(Math.exp(-e.deltaY * 0.0015), toSvg(svg, e.clientX, e.clientY)); apply(); };
  const pts = new Map(); let start = null, moved = false, lastTap = 0;
  const scale = () => { const r = svg.getBoundingClientRect(), b = camBox(); return Math.max(b[2] / r.width, b[3] / r.height); };
  wrap.onpointerdown = (e) => {
    if (e.target.closest('.zoom')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { wrap.setPointerCapture(e.pointerId); } catch {}
    if (pts.size === 1) { camBox(); start = { x: e.clientX, y: e.clientY, cx: S.cam.cx, cy: S.cam.cy, k: scale() }; moved = false; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; S.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; moved = true; }
    wrap.classList.add('grab');
  };
  wrap.onpointermove = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (S.pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = scale(); S.cam.cx -= (m.x - S.pinch.m.x) * k; S.cam.cy -= (m.y - S.pinch.m.y) * k;
      zoomAt(d / S.pinch.d, toSvg(svg, m.x, m.y)); S.pinch = { d, m }; apply();
      return;
    }
    if (!start || pts.size !== 1) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 8) moved = true;
    if (moved) { S.cam.cx = start.cx - dx * start.k; S.cam.cy = start.cy - dy * start.k; apply(); }
  };
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (!pts.size) wrap.classList.remove('grab');
    if (S.pinch) { if (pts.size < 2) { S.pinch = null; start = null; if (!pts.size) render(); } return; }
    if (!pts.size && !moved && start) {
      const now = Date.now();
      if (now - lastTap < 300 && !highlight()) { camBox(); zoomAt(S.cam.z > 1.6 ? 1 / S.cam.z : 2, toSvg(svg, e.clientX, e.clientY)); apply(); lastTap = 0; return; }
      lastTap = now; tapAt(svg, e.clientX, e.clientY);
    }
    start = null;
  };
  wrap.onpointerup = up; wrap.onpointercancel = up;
}

// ---------- экран партии ----------
const isWide = () => matchMedia('(min-width: 900px)').matches;
let wasWide = null;
addEventListener('resize', () => { const w = isWide(); if (wasWide !== null && w !== wasWide && S.g && S.g.phase !== 'lobby') render(); wasWide = w; });
function sidePanelHTML() {
  const g = S.g, me = g.meId, playing = inGame() && !isOut(me);
  const myMain = playing && myTurn() && g.phase === 'main' && !S.mode && !g.free;
  return `${playing ? `<div class="panel"><div class="ph">Твои карты</div>${handHTML(true)}</div>` : ''}
    <div class="panel act">${bottomHTML()}</div>
    ${offersHTML()}
    ${playing && g.phase === 'main' ? `<div class="panel"><div class="ph">Стройка${myMain ? '' : ' <span class="muted">· в свой ход</span>'}</div>${buildListHTML()}</div>` : ''}
    ${chatOn() ? `<div class="panel chatp"><div class="ph">Чат</div><div class="msgs" id="pmsgs">${chatHTML(g.chat) || '<span class="muted">Пусто</span>'}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>` : ''}`;
}
function renderGame() {
  const g = S.g, [bn, hot] = bannerHTML(), wide = isWide(); wasWide = wide;
  $app.innerHTML = `<div class="game ${wide ? 'wide' : ''}">
    <div class="top"><button class="sm ghost" id="lv">←</button><span class="t">Хлебный край</span><span class="muted" style="font-size:12px">до ${g.settings.target} · <span class="code" style="letter-spacing:1px">${g.room.code}</span></span><div class="grow"></div>
      ${chatOn() && !wide ? `<button class="sm" id="chatb">${chatLabel()}</button>` : ''}<button class="sm" id="rulb">${wide ? 'Правила' : '?'}</button></div>
    ${wide ? `<div class="gbody"><aside class="side left">${playersPanelHTML()}</aside><main class="center">
      <div class="banner ${hot ? 'mine' : ''}">${bn}</div><div class="boardwrap" id="bw">${boardHTML()}</div></main>
      <aside class="side right">${sidePanelHTML()}</aside></div>`
    : `<div class="players">${playersHTML()}</div>
    <div class="banner ${hot ? 'mine' : ''}">${bn}</div>
    <div class="boardwrap" id="bw">${boardHTML()}</div>
    ${offersHTML()}
    <div class="bottom">${bottomHTML()}</div>`}
    ${S.drawer ? drawerHTML() : ''}
    ${S.sheet ? sheetHTML() : ''}
  </div>`;
  bindGame();
  if (wide) { bindChat(); const m = document.getElementById('pmsgs'); if (m) { m.scrollTop = m.scrollHeight; S.seenChat = Date.now() + S.off; } }
}
function bindGame() {
  const g = S.g, q = (id) => document.getElementById(id);
  q('lv').onclick = leave;
  if (q('chatb')) q('chatb').onclick = () => { S.drawer = 'chat'; render(); };
  q('rulb').onclick = () => { S.drawer = 'rules'; render(); };
  bindBoard();
  if (q('roll')) q('roll').onclick = () => send({ type: 'roll' });
  if (q('kn')) q('kn').onclick = () => send({ type: 'playDev', k: 'knight' });
  if (q('ok')) q('ok').onclick = () => {
    if (S.sel == null) return;
    if (g.phase === 'setup') send(g.setup.need === 'settle' ? { type: 'place', v: S.sel } : { type: 'place', e: S.sel });
    else if (g.phase === 'robber') send({ type: 'robber', hex: S.sel });
    else if (g.phase === 'main') send({ type: 'build', kind: g.free ? 'road' : S.mode, at: S.sel });
    S.sel = null;
  };
  if (q('cx')) q('cx').onclick = () => { S.sel = null; if (g.phase === 'main') S.mode = null; render(); };
  if (q('skipfree')) q('skipfree').onclick = () => { S.mode = null; send({ type: 'end' }); };
  if (g.phase === 'main' && myTurn() && g.free && S.mode !== 'road') { S.mode = 'road'; redrawBoard(); }
  document.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => send({ type: 'steal', target: b.dataset.st })));
  if (q('disb')) q('disb').onclick = () => { S.sheet = 'discard'; S.dis = zero(); render(); };
  if (q('bld')) q('bld').onclick = () => { S.sheet = 'build'; render(); };
  document.querySelectorAll('[data-bk]').forEach((b) => (b.onclick = () => { S.mode = b.dataset.bk; S.sel = null; S.sheet = null; render(); }));
  if (q('buy')) q('buy').onclick = () => send({ type: 'buyDev' });
  if (q('trd')) q('trd').onclick = () => { S.sheet = 'trade'; S.tr = { give: zero(), want: zero(), to: '', bg: null, bw: null }; render(); };
  if (q('dev')) q('dev').onclick = () => { S.sheet = 'dev'; render(); };
  if (q('end')) q('end').onclick = () => send({ type: 'end' });
  if (q('res')) q('res').onclick = showResult;
  document.querySelectorAll('[data-oa]').forEach((b) => (b.onclick = () => send({ type: 'accept', id: +b.dataset.oa })));
  document.querySelectorAll('[data-od]').forEach((b) => (b.onclick = () => send({ type: 'decline', id: +b.dataset.od })));
  if (S.drawer) bindDrawer();
  if (S.sheet) bindSheet();
}

// ---------- листы: стройка, торговля, развитие, сброс ----------
const stepper = (key, h, opts = {}) => `<div class="steps">${RES.map((r) => `<div class="step ${opts.sel === r ? 'sel' : ''}" ${opts.pick ? `data-pk="${key}:${r}"` : ''}>${resIcon(r, 24)}${opts.pick ? `<span class="hv">${opts.label(r)}</span>` : `<span class="v">${h[r] || ''}</span><span class="bt"><button data-m="${key}:${r}">−</button><button data-p="${key}:${r}">+</button></span>${opts.have ? `<span class="hv">есть ${opts.have[r]}</span>` : ''}`}</div>`).join('')}</div>`;
function sheetHTML() {
  const g = S.g, k = S.sheet, close = '<button class="sm ghost" id="shx">✕</button>';
  if (k === 'build') {
    return `<div class="sheet" id="sh"><div class="in"><div class="head"><h3 class="grow">Строить</h3>${close}</div>${buildListHTML()}
      <div class="hint">После выбора нажми на подсвеченное место на поле.</div></div></div>`;
  }
  if (k === 'dev') {
    const cnt = {}; for (const d of g.devs) { cnt[d.k] ||= { n: 0, fresh: 0 }; cnt[d.k].n++; if (d.fresh) cnt[d.k].fresh++; }
    const ready = (kk) => myTurn() && !g.devPlayed && cnt[kk] && cnt[kk].n > cnt[kk].fresh && (g.phase === 'main' || (g.phase === 'roll' && kk === 'knight'));
    const rows = Object.keys(DEV).filter((kk) => cnt[kk]).map((kk) => `<div class="devc"><div class="d"><b>${DEV[kk][0]}${cnt[kk].n > 1 ? ` ×${cnt[kk].n}` : ''}</b><span>${DEV[kk][1]}${cnt[kk].fresh ? ' Новая: играть со следующего хода.' : ''}</span></div>${kk !== 'vp' ? `<button class="sm pri" data-dv="${kk}" ${ready(kk) ? '' : 'disabled'}>Сыграть</button>` : ''}</div>`).join('');
    const sub = S.devPick ? `<div class="col"><b>${S.devPick === 'plenty' ? 'Урожай: выбери 2 ресурса' : 'Скупка: какой ресурс забрать у всех?'}</b>
      ${stepper('dp', {}, { pick: true, sel: null, label: (r) => (S.devSel || []).filter((x) => x === r).length ? '✓'.repeat((S.devSel || []).filter((x) => x === r).length) : RES_NAME[r] })}
      <button class="pri" id="dpgo" ${(S.devSel || []).length === (S.devPick === 'plenty' ? 2 : 1) ? '' : 'disabled'}>Сыграть</button></div>` : '';
    return `<div class="sheet" id="sh"><div class="in"><div class="head"><h3 class="grow">Карты развития</h3>${close}</div>
      ${rows || '<div class="muted">Карт нет. Купить: зерно, шерсть, руда.</div>'}${sub}
      ${myTurn() && g.phase === 'main' ? `<button id="buy2" ${can(COST.dev) && g.deckLeft ? '' : 'disabled'}>Купить карту ${cost(COST.dev)}</button>` : ''}
      ${g.devPlayed ? '<div class="hint">В этот ход карта уже сыграна.</div>' : ''}</div></div>`;
  }
  if (k === 'discard') {
    const need = g.discard?.[g.meId] || 0, n = sum(S.dis);
    return `<div class="sheet" id="sh"><div class="in"><div class="head"><h3 class="grow">Сбросить ${need}</h3>${close}</div>
      ${stepper('ds', S.dis, { have: g.hand })}<button class="pri big" id="dsgo" ${n === need ? '' : 'disabled'}>Сбросить (${n} из ${need})</button></div></div>`;
  }
  if (k === 'trade') {
    const t = S.tr, cur = myTurn();
    const others = g.order.filter((id) => id !== g.meId && !isOut(id));
    const toSel = cur ? `<div class="seg" id="tto"><button data-v="" class="${t.to ? '' : 'on'}">Всем</button>${others.map((id) => `<button data-v="${id}" class="${t.to === id ? 'on' : ''}">${esc(pname(id))}</button>`).join('')}</div>` : `<div class="hint">Предложение уйдёт ${esc(pname(g.cur))}: торговать можно только с тем, чей ход.</div>`;
    const bankPart = cur ? `<h3>Банк и порты</h3><div class="hint">Отдаёшь (курс):</div>
      ${stepper('bg', {}, { pick: true, sel: t.bg, label: (r) => `${g.rates[r]}:1 · ${g.hand[r]}` })}
      <div class="hint">Берёшь:</div>${stepper('bw', {}, { pick: true, sel: t.bw, label: (r) => `в банке ${g.bank[r]}` })}
      <button id="bgo" ${t.bg && t.bw && t.bg !== t.bw && g.hand[t.bg] >= g.rates[t.bg] && g.bank[t.bw] ? '' : 'disabled'}>Поменять ${t.bg ? g.rates[t.bg] : ''} на 1</button>` : '';
    return `<div class="sheet" id="sh"><div class="in"><div class="head"><h3 class="grow">Обмен с игроками</h3>${close}</div>
      <div class="hint">Даю:</div>${stepper('tg', t.give, { have: g.hand })}
      <div class="hint">Хочу:</div>${stepper('tw', t.want)}
      ${toSel}<button class="pri" id="tgo" ${sum(t.give) && sum(t.want) ? '' : 'disabled'}>Предложить</button>${bankPart}</div></div>`;
  }
  return '';
}
function bindSheet() {
  const g = S.g, q = (id) => document.getElementById(id);
  q('shx').onclick = () => { S.sheet = null; S.devPick = null; render(); };
  q('sh').onclick = (e) => { if (e.target.id === 'sh') { S.sheet = null; S.devPick = null; render(); } };
  document.querySelectorAll('[data-bk]').forEach((b) => (b.onclick = () => { S.mode = b.dataset.bk; S.sel = null; S.sheet = null; render(); }));
  for (const id of ['buy', 'buy2']) if (q(id)) q(id).onclick = () => send({ type: 'buyDev' });
  const bag = { ds: S.dis, tg: S.tr?.give, tw: S.tr?.want };
  document.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { const [k, r] = b.dataset.p.split(':'); const h = bag[k]; if (k !== 'tw' && h[r] >= g.hand[r]) return; h[r]++; if (k === 'tg') S.tr.want[r] = 0; if (k === 'tw') S.tr.give[r] = 0; render(); }));
  document.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { const [k, r] = b.dataset.m.split(':'); const h = bag[k]; if (h[r] > 0) h[r]--; render(); }));
  document.querySelectorAll('[data-pk]').forEach((b) => (b.onclick = () => {
    const [k, r] = b.dataset.pk.split(':');
    if (k === 'bg') S.tr.bg = r; else if (k === 'bw') S.tr.bw = r;
    else if (k === 'dp') { const s = S.devSel || []; const max = S.devPick === 'plenty' ? 2 : 1; if (s.length >= max) s.length = 0; s.push(r); S.devSel = s; }
    render();
  }));
  document.querySelectorAll('#tto button').forEach((b) => (b.onclick = () => { S.tr.to = b.dataset.v; render(); }));
  if (q('tgo')) q('tgo').onclick = () => { if (send({ type: 'offer', to: S.tr.to || null, give: S.tr.give, want: S.tr.want })) { S.sheet = null; render(); } };
  if (q('bgo')) q('bgo').onclick = () => { send({ type: 'bank', give: S.tr.bg, want: S.tr.bw }); };
  if (q('dsgo')) q('dsgo').onclick = () => { send({ type: 'discard', res: S.dis }); S.sheet = null; };
  document.querySelectorAll('[data-dv]').forEach((b) => (b.onclick = () => {
    const kk = b.dataset.dv;
    if (kk === 'plenty' || kk === 'buyout') { S.devPick = kk; S.devSel = []; render(); return; }
    send({ type: 'playDev', k: kk }); S.sheet = null;
  }));
  if (q('dpgo')) q('dpgo').onclick = () => {
    const s = S.devSel || [];
    send(S.devPick === 'plenty' ? { type: 'playDev', k: 'plenty', a: s[0], b: s[1] } : { type: 'playDev', k: 'buyout', res: s[0] });
    S.devPick = null; S.sheet = null;
  };
}

// ---------- боковая панель ----------
function drawerHTML() {
  const g = S.g, d = S.drawer;
  const tabs = [...(chatOn() ? [['chat', 'Чат']] : []), ['rules', 'Правила']];
  const body = d === 'rules' ? RULES + `<div class="hint" style="margin-top:8px">Банк: ${RES.map((r) => `${RES_NAME[r].toLowerCase()} ${g.bank[r]}`).join(', ')}. Карт развития в колоде: ${g.deckLeft}.</div>`
    : chatHTML(g.chat) || '<span class="muted">Пусто</span>';
  return `<div class="drawer" id="dr"><div class="in"><div class="tabs">${tabs.map(([k, n]) => `<button class="sm ${d === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}<div class="grow"></div><button class="sm" id="dc">✕</button></div>
    <div class="body" id="db">${body}</div>
    ${d === 'chat' ? '<div class="foot"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div>' : ''}</div></div>`;
}
function bindDrawer() {
  if (S.drawer === 'chat') S.seenChat = Date.now() + S.off;
  bindChat();
  document.querySelectorAll('[data-tab]').forEach((x) => (x.onclick = () => { S.drawer = x.dataset.tab; render(); }));
  document.getElementById('dc').onclick = () => { S.drawer = null; render(); };
  document.getElementById('dr').onclick = (e) => { if (e.target.id === 'dr') { S.drawer = null; render(); } };
  const db = document.getElementById('db'); if (S.drawer === 'chat') db.scrollTop = db.scrollHeight;
}

function showResult() {
  const g = S.g, r = g.result; if (!r) return;
  const rows = g.order.slice().sort((a, b) => r.points[b] - r.points[a]).map((id) => `<tr class="${id === r.win ? 'win' : ''}"><td>${tok(id, 18, false)} ${esc(pname(id))}${isOut(id) ? ' <span class="muted">· вышел</span>' : ''}</td><td style="text-align:right">${r.points[id]}</td></tr>`).join('');
  modal(`<div class="bd col"><div class="verdict">${r.win ? `Победил ${esc(pname(r.win))}` : 'Партия окончена'}</div>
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
