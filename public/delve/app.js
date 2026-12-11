import { nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { accJoin, pAv, playerMenus } from '../shared/players.js';
import { HAZARDS, HAZ_NAME, ARTS } from './cards.js';
import { cardSVG, hazSVG, artSVG, TORCH, CHEST, COIN, STEPS_DOWN, LADDER } from './art.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const token = () => { let t = ls.get('delve_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('delve_token', t); } return t; };
const SEAT = ['#e8892b', '#6fa8dc', '#c9a227', '#7d9a52', '#c46f9d', '#5fb3a1', '#d2694f', '#9d8cd6'];

const S = { name: nickFor('delve_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, seenChat: 0, drawer: null };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; const close = () => (r.innerHTML = ''); r.querySelector('.ov').onclick = (e) => { if (e.target.classList.contains('ov')) close(); }; mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd col"><p style="margin:0">${text}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="pri" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }

const RULES = `<ul class="rules">
  <li>Отряд спускается в подземелье 5 раз. За спуск открываются карты одна за другой.</li>
  <li><b>Сокровище</b> делится поровну между теми, кто внутри. Что не делится, остаётся лежать на карте.</li>
  <li><b>Опасность</b>: первая такого вида ничего не делает. Вторая такая же - все, кто внутри, теряют добычу этого спуска, а одна карта этой опасности уходит из игры.</li>
  <li>После каждой карты все внутри тайно выбирают «Дальше» или «Назад», выбор открывается разом. Не успел выбрать - идёшь дальше.</li>
  <li>Ушедшие делят поровну монеты, лежащие на картах, и уносят всю добычу в сундук. Сундук - навсегда, его видишь только ты.</li>
  <li><b>Артефакт</b> забирает только тот, кто ушёл один. Первые три артефакта стоят по 5 монет, следующие по 10. Не забранный за спуск артефакт пропадает.</li>
  <li>После 5 спусков побеждает тот, у кого больше монет в сундуке. При равенстве - у кого больше артефактов.</li>
</ul>`;

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/delve/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  const rooms = S.rooms.rooms || S.rooms;
  el.innerHTML = rooms.length ? rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted small">${r.online} в сети, мест ${r.max}, код <span class="code">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm pri" data-c="${r.code}">Войти</button>` : '<span class="muted small">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
// заставка: ступени вниз с картами
const HERO = (sub) => `<div class="hero"><div class="stairs">${[{ k: 'gem', v: 7 }, { k: 'haz', t: 'snakes' }, { k: 'gem', v: 13 }, { k: 'art', a: 2 }, { k: 'haz', t: 'fire' }].map((c, i) => `<div class="tile ${c.k}${c.t === 'fire' ? ' last' : ''}" style="--i:${i}"><div class="face">${cardSVG(c)}</div></div>`).join('')}</div><h1>Подземелья</h1><p>${sub}</p></div>`;
function renderHome() {
  S.view = 'home';
  $app.innerHTML = `<div class="page">
    <a href="/" class="back">← все игры</a>
    ${HERO('Спускайся глубже за сокровищами или уходи с добычей, пока цел.')}
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="18" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Подземелья ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[3, 4, 5, 6, 7, 8].map((n) => `<option ${n === 8 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="pri" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" class="codein"><button class="pri" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('delve_name', S.name); };
  mountName(document.getElementById('nm'));
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Подземелья ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value };
    try { const j = await (await fetch('/api/delve/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('delve_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await getJSON('/api/delve/rooms/' + code); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('delve_key_' + code);
  if (!S.name) return nameGate(info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('delve_in_' + code)) {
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
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('delve_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room';
  if (key) ls.set('delve_key_' + code, key);
  history.replaceState(null, '', '/delve?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/delve/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => { S.retry = 0; ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, acc: accJoin() })); clearInterval(S.ping); S.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000); };
  ws.onmessage = (e) => { if (e.data === 'pong') return; onMsg(JSON.parse(e.data)); };
  ws.onclose = (e) => { if (S.ws !== ws || S.fatal || S.view !== 'room' || (e.code >= 4001 && e.code <= 4005) || e.code === 4404) return; setTimeout(() => S.view === 'room' && !S.fatal && connect(), Math.min(8000, 500 * 2 ** S.retry++)); };
}
keepAlive({ ws: () => S.ws, active: () => S.view === 'room' && !S.fatal, reconnect: connect });
const send = (o) => (S.ws?.readyState === 1 ? (S.ws.send(JSON.stringify(o)), true) : (toast('Нет соединения…', true), false));
const amHost = () => S.g && S.g.hostId === S.g.meId;
const pidx = (id) => Math.max(0, S.g?.players.findIndex((p) => p.id === id));
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name || '?';
const pcolor = (id) => SEAT[pidx(id) % SEAT.length];
const isOut = (id) => !!S.g?.out?.[id];
const chatOn = () => S.g?.settings.chat !== false;
const sleft = () => (S.g?.deadline ? Math.max(0, Math.ceil((S.g.deadline - (Date.now() + S.off)) / 1000)) : null);
const tok = (id, sz = 22, menu = true) => pAv(pname(id), S.g?.acc?.[id], sz, { pid: menu ? id : null, ring: pcolor(id) });
const LIVE = ['decide', 'show', 'dive'];
const live = () => LIVE.includes(S.g?.phase);
const amInside = () => !!S.g?.inside?.[S.g.meId];
const insiders = () => S.g.players.filter((p) => S.g.inside[p.id] && !isOut(p.id));

document.addEventListener('change', (e) => { if (e.target.matches?.('select, input[type=checkbox], input[type=radio]')) e.target.blur(); });
function buzz(ms = 60) { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); } catch {} }
function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); try { localStorage.removeItem('delve_in_' + S.code); localStorage.removeItem('delve_key_' + S.code); } catch {} S.key = ''; return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="pri" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/delve'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type !== 'state') return;
  ls.set('delve_in_' + S.code, '1'); if (m.room?.invite) ls.set('delve_key_' + S.code, m.room.invite);
  entered('delve', S.code);
  const prev = S.g;
  if (m.phase === 'end' && prev && prev.phase !== 'end' && m.players?.some((p) => p.id === m.meId)) played('delve', !!m.result?.win?.includes(m.meId));
  S.off = m.now - Date.now();
  S.g = m;
  const stepKey = (g) => (g ? [g.phase, g.dive, g.path.length].join('|') : '');
  const stepChanged = stepKey(prev) !== stepKey(m);
  S.fresh = stepChanged && prev && prev.phase !== 'lobby' ? m.phase : null; // одна анимация на шаг
  if (stepChanged) {
    if (prev?.phase !== m.phase && m.phase !== 'end') document.getElementById('modal').innerHTML = '';
    if (prev && m.phase === 'decide' && m.inside?.[m.meId]) buzz();
    if (prev && m.phase === 'dive' && m.bust) buzz(160);
  }
  const ae = document.activeElement;
  if (!stepChanged && ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName) && ae.closest('#app, #modal')) return softUpdate();
  if (!stepChanged && document.querySelector('#modal .ov') && m.phase !== 'lobby') return softUpdate();
  render();
  if (m.phase === 'end' && prev && prev.phase !== 'end') setTimeout(showResult, 700);
}
function softUpdate() {
  const g = S.g;
  if (g.phase === 'lobby') { const ms = document.getElementById('msgs'); if (ms) { ms.innerHTML = chatHTML(g.chat); ms.scrollTop = ms.scrollHeight; } return; }
  const pl = document.getElementById('party'); if (pl) pl.innerHTML = partyHTML();
  const db = document.getElementById('db'); if (db && S.drawer === 'chat') { db.innerHTML = chatHTML(g.chat); db.scrollTop = db.scrollHeight; }
  const cb = document.getElementById('chatb'); if (cb) cb.textContent = chatLabel();
  const sc = document.getElementById('sidechat'); if (sc) { sc.innerHTML = chatHTML(g.chat); sc.scrollTop = sc.scrollHeight; }
}
setInterval(() => { const l = sleft(); document.querySelectorAll('.tmr').forEach((t) => { if (l != null) t.textContent = l; }); }, 500);

// ---------- лобби ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); }
const link = () => `${location.origin}/delve?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
function chatHTML(items) { return items.map((c) => (c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>`)).join(''); }
const seg = (id, opts, cur, dis) => `<div class="seg" id="${id}">${opts.map(([v, n]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}" ${dis}>${n}</button>`).join('')}</div>`;

function renderLobby() {
  const g = S.g, host = amHost(), st = g.settings, dis = host ? '' : 'disabled', n = g.players.length;
  $app.innerHTML = `<div class="page">
    <div class="row" style="margin-bottom:10px"><button class="sm ghost" id="leave">← Выйти</button><div class="grow"></div><span class="muted">${g.room.isPublic ? 'открытая' : 'приватная'}${g.room.locked ? ', с паролем' : ''}</span></div>
    <div class="card col"><h2 style="margin:0">${esc(g.room.name)}</h2>
      <div class="row"><span class="muted">Код:</span><span class="code big">${g.room.code}</span><div class="grow"></div><button class="sm" id="cpc">Копировать</button></div>
      <div class="row"><button class="pri grow" id="share">Позвать друзей</button><button id="cpl">Ссылка</button></div></div>
    <div class="card"><h2>Отряд ${n}/${g.room.max}</h2>
      ${g.players.map((p) => `<div class="pl">${tok(p.id, 26)}<span class="dot ${p.online || p.virtual ? 'on' : ''}"></span>
        <span class="grow">${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.id === g.hostId ? ' ★' : ''}${p.virtual ? ' <span class="muted">бот</span>' : ''}</span>
        ${host && p.virtual ? `<button class="sm danger" data-rb="${p.id}">✕</button>` : host && p.id !== g.meId ? `<button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('')}
    </div>
    <div class="card col"><h2 style="margin:0">Настройки</h2>
      <div class="opt"><span>Время на решение</span>${seg('timer', [[10, '10 с'], [20, '20 с'], [30, '30 с']], st.timer, dis)}</div>
      <div class="opt"><span>Чат</span>${seg('chat', [['1', 'Включён'], ['0', 'Выключен']], st.chat === false ? '0' : '1', dis)}</div>
      ${host ? `<label class="ck"><input type="checkbox" id="tm" ${st.testMode ? 'checked' : ''}> Режим тестировщика (боты)</label>
        ${st.testMode ? '<button id="ab">+ Добавить бота</button>' : ''}
        <button class="pri" id="start" ${n < 3 ? 'disabled' : ''}>${n < 3 ? 'Нужно минимум 3' : 'Начать'}</button>` : '<div class="muted">Ждём, пока создатель начнёт игру…</div>'}
    </div>
    ${chatOn() ? `<div class="card col"><h2 style="margin:0">Чат</h2><div id="msgs" class="msgs">${chatHTML(g.chat)}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>` : ''}
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  const q = (id) => document.getElementById(id);
  q('leave').onclick = leave;
  q('cpc').onclick = () => copy(g.room.code); q('cpl').onclick = () => copy(link());
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Подземелья', text: `Заходи играть! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  if (host) {
    const set = (o) => send({ type: 'settings', ...o });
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
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/delve'); renderHome(); };
  if (S.g && live() && !isOut(S.g.meId)) ask('Выйти из идущей игры?', go); else go();
}

// ---------- игра ----------
const chatLabel = () => { const n = S.g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length; return 'Чат' + (n ? ` (${n})` : ''); };

// путь вглубь: карты ступенями вниз
function pathHTML() {
  const g = S.g, cards = g.phase === 'dive' && g.diveEnd ? g.diveEnd.path : g.path;
  const last = cards.length - 1, bust = g.phase === 'dive' && g.bust;
  return `<div class="path" id="path">${cards.map((c, i) => {
    const pair = c.k === 'haz' && cards.filter((x) => x.k === 'haz' && x.t === c.t).length > 1;
    const badge = c.k === 'gem' && c.left ? `<span class="left">${COIN}${c.left}</span>` : c.k === 'art' && c.taken ? `<span class="left took">${esc(pname(c.taken).slice(0, 7))}</span>` : '';
    const name = c.k === 'haz' ? HAZ_NAME[c.t] : c.k === 'art' ? ARTS[c.a] : '';
    return `<div class="tile ${c.k}${pair ? ' pair' : ''}${i === last ? ' last' : ''}${i === last && S.fresh && (g.phase === 'decide' || bust) ? ' new' : ''}" style="--i:${Math.min(i, 9)}"><div class="face">${cardSVG(c)}${name ? `<span class="nm">${name}</span>` : ''}</div>${badge}</div>`;
  }).join('') || '<div class="muted small" style="padding:20px">Отряд у входа.</div>'}</div>`;
}
// глубина: каждая карта - 10 метров
const depth = () => { const g = S.g, n = (g.phase === 'dive' && g.diveEnd ? g.diveEnd.path : g.path).length; return n * 10; };
// провал: большая опасность поверх пути
function bustHTML() {
  const g = S.g; if (g.phase !== 'dive' || !g.bust) return '';
  return `<div class="bustfx ${S.fresh ? 'go' : ''}"><div class="bi">${hazSVG(g.bust.t)}</div><b>${HAZ_NAME[g.bust.t]}!</b></div>`;
}
// спуски: факелы, горит пройденный и текущий
const divesHTML = () => `<span class="dvs" title="Спуск ${S.g.dive + 1} из ${S.g.dives}">${Array.from({ length: S.g.dives }, (_, i) => `<i class="${i < S.g.dive ? 'done' : i === S.g.dive ? 'cur' : ''}">${TORCH}</i>`).join('')}</span>`;
// что открыто из опасностей: видно, какой повтор опасен
function dangerHTML() {
  const g = S.g; if (g.phase === 'dive' || g.phase === 'end') return '';
  const seen = new Set(g.path.filter((c) => c.k === 'haz').map((c) => c.t));
  return `<div class="danger">${HAZARDS.map((t) => {
    const inDeck = g.deckHaz[t] || 0;
    return `<span class="hz ${seen.has(t) ? 'hot' : ''}" title="${HAZ_NAME[t]}${seen.has(t) ? ': ещё одна - провал' : ''}">${hazSVG(t)}<i>${inDeck}</i></span>`;
  }).join('')}<span class="hz deck"><b>${depth()} м</b> в колоде ${g.deckLeft}</span></div>`;
}
function partyHTML() {
  const g = S.g;
  const row = (p) => {
    const inside = g.inside[p.id], ch = g.last?.choice?.[p.id], out = isOut(p.id);
    let state = out ? '<span class="st muted">вышел из игры</span>' : inside ? '' : '<span class="st up">с добычей наверху</span>';
    if (g.phase === 'show' && ch) state = `<span class="st reveal ${ch} ${S.fresh ? 'flip' : ''}">${ch === 'go' ? '↓ дальше' : '↑ назад'}</span>`;
    else if (g.phase === 'decide' && inside) state = p.done ? '<span class="st ok">решил</span>' : '<span class="st">думает…</span>';
    const got = g.phase === 'show' && g.last?.got?.[p.id] ? ` <span class="plus">+${g.last.got[p.id]}</span>` : '';
    const lost = g.phase === 'dive' && g.bust?.lost?.[p.id] != null ? ` <span class="lost">−${g.bust.lost[p.id]}</span>` : '';
    const arts = g.arts[p.id] ? `<span class="arts">${'◆'.repeat(g.arts[p.id])}</span>` : '';
    return `<div class="pr ${inside ? 'inside' : 'up'} ${p.id === g.meId ? 'me' : ''}">${tok(p.id, 26)}<div class="grow"><div class="pn">${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${arts}${p.online || p.virtual ? '' : ' <span class="muted">офф</span>'}</div>${state}</div><div class="loot">${COIN}<b>${g.loot[p.id] ?? 0}</b>${got}${lost}</div></div>`;
  };
  // отряд внутри отдельно от лагеря; во время вскрытия порядок не меняем, чтобы было видно, кто ушёл
  const inn = g.phase === 'show' ? g.players.filter((p) => g.inside[p.id] || g.last?.choice?.[p.id]) : g.players.filter((p) => g.inside[p.id]);
  const camp = g.players.filter((p) => !inn.includes(p));
  return `${inn.length ? `<div class="grp">${TORCH}В подземелье <span>${inn.length}</span></div>${inn.map(row).join('')}` : ''}
    ${camp.length ? `<div class="grp camp">${CHEST}В лагере <span>${camp.length}</span></div>${camp.map(row).join('')}` : ''}`;
}
function bannerHTML() {
  const g = S.g, tm = g.deadline ? ` <span class="tmr">${sleft() ?? ''}</span>` : '';
  if (g.phase === 'decide') {
    if (!amInside()) return `Отряд решает${tm}`;
    return g.myChoice ? `Ты выбрал: ${g.myChoice === 'go' ? 'дальше' : 'назад'}. Ждём остальных${tm}` : `Дальше или назад?${tm}`;
  }
  if (g.phase === 'show') {
    const back = Object.values(g.last?.choice || {}).filter((c) => c === 'back').length;
    return back ? `Назад ${back === 1 ? 'уходит один' : `уходят ${back}`}${tm}` : `Все идут дальше${tm}`;
  }
  if (g.phase === 'dive') {
    const d = g.diveEnd;
    if (d?.why === 'bust') return `${HAZ_NAME[g.bust.t]}: второй раз. Кто был внутри, потерял добычу`;
    if (d?.why === 'deck') return 'Карты кончились, все выходят с добычей';
    return 'Все вышли. Спуск окончен';
  }
  if (g.phase === 'end') return 'Партия окончена';
  return '';
}
function bottomHTML() {
  const g = S.g;
  if (g.phase === 'end') return amHost() ? '<div class="btnrow"><button id="tl">В лобби</button><button class="pri" id="rs">Ещё партию</button></div>' : '<div class="note">Создатель может начать новую партию.</div>';
  if (isOut(g.meId)) return '<div class="note">Ты вышел из партии.</div>';
  if (g.phase === 'decide' && amInside()) {
    const c = g.myChoice;
    return `<div class="choice"><button class="go ${c === 'go' ? 'on' : ''}" id="go">${STEPS_DOWN}<span>Дальше<small>вглубь</small></span></button><button class="back ${c === 'back' ? 'on' : ''}" id="bk">${LADDER}<span>Назад<small>унести ${g.loot[g.meId] ?? 0}</small></span></button></div>`;
  }
  if (g.phase === 'dive') {
    const nx = g.dive + 1 < g.dives;
    return amHost() ? `<button class="pri big" id="nx">${nx ? `Спуск ${g.dive + 2}` : 'Итоги'} <span class="tmr">${sleft() ?? ''}</span></button>` : `<div class="note">${nx ? 'Следующий спуск' : 'Итоги'} через <span class="tmr">${sleft() ?? ''}</span> с</div>`;
  }
  if (!amInside() && live()) return `<div class="note">Ты в лагере. Сундук: <b>${g.myChest}</b> монет. Смотри, как идут другие.</div>`;
  return '<div class="note">Открывается следующая карта…</div>';
}
function renderGame() {
  const g = S.g;
  const scroll = document.getElementById('path')?.scrollLeft;
  const ci = document.getElementById('ci'), draft = ci?.value || '', focus = ci && document.activeElement === ci;
  const W = wide();
  $app.innerHTML = `<div class="game ${W ? 'wide' : ''}">
    <div class="top"><button class="sm ghost" id="lv">←</button><span class="t">Подземелья</span>${live() ? divesHTML() : ''}<div class="grow"></div>
      ${live() ? `<span class="chest" title="Твой сундук">${CHEST}<b>${g.myChest}</b></span>` : ''}
      ${amHost() && g.settings.testMode ? '<button class="sm" id="botb">Боты</button>' : ''}${chatOn() && !W ? `<button class="sm" id="chatb">${chatLabel()}</button>` : ''}<button class="sm" id="rulb">?</button></div>
    ${g.phase === 'end' ? `<div class="mid">${endHTML()}</div>` : `<div class="mid"><div class="shaft">${pathHTML()}${bustHTML()}</div>${dangerHTML()}<div class="banner ${g.phase === 'decide' && amInside() && !g.myChoice ? 'hot' : ''} ${g.phase === 'dive' && g.bust ? 'bad' : ''}">${bannerHTML()}</div></div><div class="party" id="party">${partyHTML()}</div>`}
    <div class="bottom">${bottomHTML()}</div>
    ${W ? sideHTML() : ''}
    ${S.drawer ? drawerHTML() : ''}
  </div>`;
  const p = document.getElementById('path');
  if (p) { if (scroll != null && !S.fresh) p.scrollLeft = scroll; else p.scrollLeft = p.scrollWidth; }
  S.fresh = null;
  bindGame();
  const ci2 = document.getElementById('ci'); if (ci2) { ci2.value = draft; if (focus) ci2.focus(); }
  const sc = document.getElementById('sidechat'); if (sc) sc.scrollTop = sc.scrollHeight;
}
// широкий экран (ПК): три колонки, справа спуски и чат всегда открыты
const WIDE = matchMedia('(min-width: 900px)');
const wide = () => WIDE.matches;
WIDE.addEventListener?.('change', () => { if (S.g && S.g.phase !== 'lobby' && S.view === 'room') { if (wide() && S.drawer === 'chat') S.drawer = null; renderGame(); } });
function sideHTML() {
  return `<div class="side"><div class="sbox"><h3>Спуски</h3><div class="sbody" id="sidehist">${histHTML()}</div></div>
    ${chatOn() ? `<div class="sbox chatbox"><h3>Чат</h3><div class="sbody" id="sidechat">${chatHTML(S.g.chat) || '<span class="muted">Пока тихо.</span>'}</div><div class="foot"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>` : ''}</div>`;
}
function endHTML() {
  const g = S.g, r = g.result; if (!r) return '';
  return `<div class="final">${g.players.slice().sort((a, b) => (r.chest[b.id] || 0) - (r.chest[a.id] || 0) || (r.arts[b.id] || 0) - (r.arts[a.id] || 0)).map((p) => `<div class="pr ${r.win.includes(p.id) ? 'win' : ''}">${tok(p.id, 26, false)}<div class="grow"><div class="pn">${esc(p.name)}${isOut(p.id) ? ' <span class="muted">вышел</span>' : ''}</div><span class="st muted">артефактов ${r.arts[p.id] || 0}</span></div><div class="loot">${CHEST}<b>${r.chest[p.id] || 0}</b></div></div>`).join('')}
    <button class="ghost" id="res">Итоги</button></div>`;
}
function bindGame() {
  const g = S.g, q = (id) => document.getElementById(id);
  q('lv').onclick = leave;
  if (wide() && S.drawer !== 'chat') bindChat();
  if (q('chatb')) q('chatb').onclick = () => { S.drawer = 'chat'; renderGame(); };
  q('rulb').onclick = () => { S.drawer = 'rules'; renderGame(); };
  if (q('botb')) q('botb').onclick = () => { S.drawer = 'bots'; renderGame(); };
  if (q('go')) q('go').onclick = () => send({ type: 'choose', go: true });
  if (q('bk')) q('bk').onclick = () => send({ type: 'choose', go: false });
  if (q('nx')) q('nx').onclick = () => send({ type: 'next' });
  if (q('res')) q('res').onclick = showResult;
  if (q('rs')) { q('rs').onclick = () => send({ type: 'restart' }); q('tl').onclick = () => send({ type: 'toLobby' }); }
  if (S.drawer) bindDrawer();
}

// ---------- боковая панель ----------
function histHTML() {
  const g = S.g;
  if (!g.history.length) return '<span class="muted">Спусков пока не было.</span>';
  return `<div class="hist">${g.history.slice().reverse().map((h) => `<div class="h"><b>Спуск ${h.dive + 1}</b>: ${h.n} карт, ${h.why === 'bust' ? `провал (${HAZ_NAME[h.bust]})` : 'все вышли'}.
    <div class="muted">${h.left.length ? h.left.map((l) => `${esc(pname(l.id))} на ${l.at}-й`).join(', ') : 'Никто не ушёл вовремя.'}</div></div>`).join('')}</div>`;
}
function drawerHTML() {
  const g = S.g, d = S.drawer;
  const tabs = [['hist', 'Спуски'], ...(chatOn() && !wide() ? [['chat', 'Чат']] : []), ['rules', 'Правила'], ...(amHost() && g.settings.testMode ? [['bots', 'Боты']] : [])];
  const body = d === 'rules' ? RULES : d === 'hist' ? histHTML() : d === 'bots' ? botsHTML() : chatHTML(g.chat) || '<span class="muted">Пусто</span>';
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
  document.querySelectorAll('[data-ctrl]').forEach((b) => (b.onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: b.dataset.ctrl })));
  document.querySelectorAll('[data-as]').forEach((b) => (b.onclick = () => { const [id, v] = b.dataset.as.split(':'); send({ type: 'as', id, act: { type: 'choose', go: v === 'go', auto: v === 'auto' } }); }));
  const db = document.getElementById('db'); if (S.drawer === 'chat') db.scrollTop = db.scrollHeight;
}
function botsHTML() {
  const g = S.g, bots = g.players.filter((p) => p.virtual), self = bots.every((p) => p.ctrl !== 'host');
  const rows = bots.map((p) => {
    const acts = !self && g.phase === 'decide' && g.inside[p.id] && !p.done ? `<button class="sm" data-as="${p.id}:go">Дальше</button><button class="sm" data-as="${p.id}:back">Назад</button><button class="sm" data-as="${p.id}:auto">Как бот</button>` : '';
    return `<div class="botrow"><div>${tok(p.id, 18, false)} <b>${esc(p.name)}</b>${g.inside[p.id] ? ' <span class="muted">внутри</span>' : ''}${p.done ? ' ✓' : ''}</div><div class="pcs">${acts}</div></div>`;
  }).join('');
  return `<div class="seg"><button data-ctrl="bot" class="${self ? 'on' : ''}">Ходят сами</button><button data-ctrl="host" class="${self ? '' : 'on'}">Хожу за них</button></div>${rows}`;
}
function showResult() {
  const g = S.g, r = g.result; if (!r) return;
  const head = r.win.length > 1 ? 'Ничья: ' + r.win.map((id) => esc(pname(id))).join(', ') : `Победил ${esc(pname(r.win[0]))}`;
  const order = g.players.slice().sort((a, b) => (r.chest[b.id] || 0) - (r.chest[a.id] || 0) || (r.arts[b.id] || 0) - (r.arts[a.id] || 0));
  const top = r.chest[r.win[0]] || 0, tie = g.players.filter((p) => (r.chest[p.id] || 0) === top).length > r.win.length;
  const body = `<table class="tbl"><tr class="th"><td></td><td class="r">артефакты</td><td class="r">монеты</td></tr>${order.map((p) => `<tr class="${r.win.includes(p.id) ? 'win' : ''}"><td>${tok(p.id, 18, false)} ${esc(p.name)}</td><td class="r">${r.arts[p.id] ? '◆'.repeat(r.arts[p.id]) : '-'}</td><td class="r">${r.chest[p.id] || 0}</td></tr>`).join('')}</table>${tie ? '<div class="muted small">Монет поровну, победил тот, у кого больше артефактов.</div>' : ''}`;
  modal(`<div class="bd col"><div class="verdict">${head}</div>${body}
    ${amHost() ? '<div class="btnrow"><button id="tl2">В лобби</button><button class="pri" id="rs2">Ещё партию</button></div>' : '<div class="muted">Создатель может начать новую партию.</div>'}
    <button class="ghost" id="cl">Закрыть</button></div>`, (rr, close) => {
    rr.querySelector('#cl').onclick = close;
    if (rr.querySelector('#rs2')) { rr.querySelector('#rs2').onclick = () => { send({ type: 'restart' }); close(); }; rr.querySelector('#tl2').onclick = () => { send({ type: 'toLobby' }); close(); }; }
  });
}

// ---------- старт ----------
const qs = new URLSearchParams(location.search);
if (qs.get('room')) joinFlow(qs.get('room').toUpperCase(), { key: qs.get('key') || '' }); else renderHome();
onProfile((p) => { if (p) S.name = p.nick; if (S.view === 'home') renderHome(); });
playerMenus((pid) => { const p = S.g?.players.find((x) => x.id === pid); return p ? { name: p.name, acc: S.g.acc?.[pid] } : null; });
