import { nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { accJoin, pAv, playerMenus } from '../shared/players.js';
import { ZONES } from './scales.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const token = () => { let t = ls.get('wave_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('wave_token', t); } return t; };
const SEAT = ['#ff5a3c', '#2f6fd6', '#e2a400', '#1f8a7a', '#9a4fd0', '#d63a86', '#5a8f1e', '#0aa3c2', '#a35a2a', '#5b5b6b'];

const S = { name: nickFor('wave_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, seenChat: 0, drawer: null, drag: false, myV: null, draft: '', sentAt: 0, sendT: null };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; const close = () => (r.innerHTML = ''); r.querySelector('.ov').onclick = (e) => { if (e.target.classList.contains('ov')) close(); }; mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd col"><p style="margin:0">${text}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="pri" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }

const RULES = `<ul class="rules">
  <li>У шкалы два края, например «холодное ... горячее». На ней спрятана точка, её видит только ведущий.</li>
  <li>Ведущий говорит вслух слово или вещь, которая, по его мнению, стоит на шкале в этом месте. Например, «чай» - ближе к горячему.</li>
  <li>Остальные ставят стрелку туда, где, по их мнению, точка. Спорить голосом можно.</li>
  <li><b>Каждый за себя:</b> у каждого своя стрелка, чужие не видны до вскрытия. Очки: в яблочко 4, рядом 3, неподалёку 2. Ведущий получает столько же, сколько лучший угадавший.</li>
  <li><b>Все вместе:</b> одна общая стрелка, двигать может любой. Ответ принят, когда все нажали «Согласен» (сдвиг стрелки снимает согласия) или кончилось время. Очки общие.</li>
  <li>Ведущий меняется по кругу. Партия кончается, когда каждый провёл столько раз, сколько выбрано в настройках.</li>
</ul>`;

// ---------- шкала (SVG) ----------
const W = 220, H = 122, CX = 110, CY = 112, R = 100;
const ang = (v) => Math.PI * (1 - v / 100);
const pos = (v, r = R) => [CX + r * Math.cos(ang(v)), CY - r * Math.sin(ang(v))];
const f1 = (n) => Math.round(n * 10) / 10;
function wedge(a, b, fill) {
  a = Math.max(0, a); b = Math.min(100, b); if (b <= a) return '';
  const [x1, y1] = pos(a), [x2, y2] = pos(b);
  return `<path d="M${CX} ${CY}L${f1(x1)} ${f1(y1)}A${R} ${R} 0 0 1 ${f1(x2)} ${f1(y2)}Z" fill="${fill}"/>`;
}
const zonesSVG = (t) => wedge(t - ZONES[2], t + ZONES[2], 'var(--z2)') + wedge(t - ZONES[1], t + ZONES[1], 'var(--z3)') + wedge(t - ZONES[0], t + ZONES[0], 'var(--z4)');
function needleSVG(v, color, id, label) {
  const [x, y] = pos(v, R - 8), [lx, ly] = pos(v, R + 2);
  return `<g ${id ? `id="${id}"` : ''}><line x1="${CX}" y1="${CY}" x2="${f1(x)}" y2="${f1(y)}" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/><circle cx="${f1(x)}" cy="${f1(y)}" r="5" fill="${color}"/>${label ? `<text x="${f1(lx)}" y="${f1(ly)}" font-size="7" font-weight="700" text-anchor="middle" fill="${color}">${esc(label)}</text>` : ''}</g>`;
}
// opts: zones (точка для зон), needles [{v,color,label}], mine (v своей/общей стрелки, можно тянуть), target (метка на вскрытии)
function dialSVG(o = {}) {
  let ticks = '';
  for (let v = 0; v <= 100; v += 5) { const [a, b] = pos(v, R), [c, d] = pos(v, v % 25 ? R - 4 : R - 8); ticks += `<line x1="${f1(a)}" y1="${f1(b)}" x2="${f1(c)}" y2="${f1(d)}" stroke="var(--ink)" stroke-width="${v % 25 ? 0.8 : 1.4}"/>`; }
  const [ax, ay] = pos(0), [bx, by] = pos(100);
  const covered = o.cover ? `<path d="M${CX} ${CY}L${ax} ${ay}A${R} ${R} 0 0 1 ${bx} ${by}Z" fill="var(--panel2)"/><text x="${CX}" y="${CY - 40}" font-size="9" text-anchor="middle" fill="var(--muted)">${esc(o.cover)}</text>` : '';
  const tg = o.target != null ? (() => { const [x, y] = pos(o.target, R + 6); return `<line x1="${CX}" y1="${CY}" x2="${f1(x)}" y2="${f1(y)}" stroke="var(--ink)" stroke-width="1" stroke-dasharray="2 2"/>`; })() : '';
  return `<svg class="dial ${o.mine != null ? 'drag' : ''}" id="dial" viewBox="0 0 ${W} ${H}">
    <path d="M${CX} ${CY}L${ax} ${ay}A${R} ${R} 0 0 1 ${bx} ${by}Z" fill="var(--panel)"/>
    ${o.zones != null ? zonesSVG(o.zones) : ''}${covered}${tg}
    <path d="M${ax} ${ay}A${R} ${R} 0 0 1 ${bx} ${by}Z" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round"/>
    ${ticks}
    ${(o.needles || []).map((n) => needleSVG(n.v, n.color, null, n.label)).join('')}
    ${o.mine != null ? needleSVG(o.mine, 'var(--acc)', 'mine') : ''}
    <circle cx="${CX}" cy="${CY}" r="7" fill="var(--ink)"/>
  </svg>`;
}
function bindDial(onMove, onEnd) {
  const svg = document.getElementById('dial'); if (!svg) return;
  const val = (e) => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
    let a = Math.atan2(CY - y, x - CX); if (a < 0) a = x < CX ? Math.PI : 0;
    return Math.max(0, Math.min(100, Math.round(1000 * (1 - a / Math.PI)) / 10));
  };
  const set = (v) => { S.myV = v; const m = document.getElementById('mine'); if (m) m.outerHTML = needleSVG(v, 'var(--acc)', 'mine'); onMove(v); };
  svg.onpointerdown = (e) => { e.preventDefault(); S.drag = true; try { svg.setPointerCapture(e.pointerId); } catch {} set(val(e)); };
  svg.onpointermove = (e) => { if (S.drag) set(val(e)); };
  const up = () => { if (!S.drag) return; S.drag = false; onEnd(S.myV); };
  svg.onpointerup = up; svg.onpointercancel = up;
}

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/wave/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  const rooms = S.rooms.rooms || S.rooms;
  el.innerHTML = rooms.length ? rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max} · <span class="code" style="letter-spacing:1px">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm pri" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
const HERO = (sub) => `<div class="hero">${dialSVG({ zones: 68, needles: [{ v: 61, color: 'var(--acc)' }] })}<h1>Шкала</h1><p>${sub}</p></div>`;
function renderHome() {
  S.view = 'home';
  $app.innerHTML = `<div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    ${HERO('Ведущий знает, где точка на шкале, и даёт подсказку. Угадай место.')}
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="18" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Шкала ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${n === 10 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="pri" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="pri" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('wave_name', S.name); };
  mountName(document.getElementById('nm'));
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Шкала ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value };
    try { const j = await (await fetch('/api/wave/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('wave_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await getJSON('/api/wave/rooms/' + code); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('wave_key_' + code);
  if (!S.name) return nameGate(info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('wave_in_' + code)) {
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
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('wave_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room';
  if (key) ls.set('wave_key_' + code, key);
  history.replaceState(null, '', '/wave?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/wave/rooms/${S.code}/ws`);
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
const coop = () => S.g?.settings.mode === 'coop';
const amLeader = () => S.g?.leader === S.g?.meId;
const sleft = () => (S.g?.deadline ? Math.max(0, Math.ceil((S.g.deadline - (Date.now() + S.off)) / 1000)) : null);
const tok = (id, sz = 20, menu = true) => pAv(pname(id), S.g?.acc?.[id], sz, { pid: menu ? id : null, ring: pcolor(id) });
const LIVE = ['pick', 'clue', 'guess', 'reveal'];
const live = () => LIVE.includes(S.g?.phase);
const guessers = () => S.g.players.filter((p) => p.id !== S.g.leader && !isOut(p.id));

// стрелку шлём не чаще раза в 120 мс, последнее значение - обязательно
function sendMove(v, final) {
  clearTimeout(S.sendT);
  const go = () => { S.sentAt = Date.now(); send({ type: 'move', v }); };
  if (final || Date.now() - S.sentAt > 120) go(); else S.sendT = setTimeout(go, 120);
}

document.addEventListener('change', (e) => { if (e.target.matches?.('select, input[type=checkbox], input[type=radio]')) e.target.blur(); });
function buzz() { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(60); } catch {} }
function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); try { localStorage.removeItem('wave_in_' + S.code); localStorage.removeItem('wave_key_' + S.code); } catch {} S.key = ''; return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="pri" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/wave'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type !== 'state') return;
  ls.set('wave_in_' + S.code, '1'); if (m.room?.invite) ls.set('wave_key_' + S.code, m.room.invite);
  entered('wave', S.code);
  const prev = S.g;
  if (m.phase === 'end' && prev && prev.phase !== 'end' && m.players?.some((p) => p.id === m.meId)) played('wave', m.result?.coop ? m.result.team * 2 >= m.result.max : !!m.result?.win?.includes(m.meId));
  S.off = m.now - Date.now();
  S.g = m;
  const stepKey = (g) => (g ? [g.phase, g.round].join('|') : '');
  const stepChanged = stepKey(prev) !== stepKey(m);
  if (stepChanged) {
    S.myV = null; S.draft = ''; S.drag = false;
    if (prev?.phase !== m.phase && m.phase !== 'end') document.getElementById('modal').innerHTML = '';
    if (prev && ((m.phase === 'pick' || m.phase === 'clue') && m.leader === m.meId || m.phase === 'guess' || m.phase === 'reveal')) buzz();
  }
  if (!stepChanged && S.drag) return softUpdate();
  const ae = document.activeElement;
  if (!stepChanged && ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName) && ae.closest('#app, #modal')) return softUpdate();
  if (!stepChanged && document.querySelector('#modal .ov') && m.phase !== 'lobby') return softUpdate();
  render();
  if (m.phase === 'end' && prev && prev.phase !== 'end') setTimeout(showResult, 700);
}
function softUpdate() {
  const g = S.g;
  if (g.phase === 'lobby') { const ms = document.getElementById('msgs'); if (ms) { ms.innerHTML = chatHTML(g.chat); ms.scrollTop = ms.scrollHeight; } return; }
  const pl = document.querySelector('.players'); if (pl) pl.innerHTML = playersHTML();
  const db = document.getElementById('db'); if (db && S.drawer === 'chat') { db.innerHTML = chatHTML(g.chat); db.scrollTop = db.scrollHeight; }
  const cb = document.getElementById('chatb'); if (cb) cb.textContent = chatLabel();
  const wt = document.getElementById('wait'); if (wt) wt.textContent = waitText();
}
setInterval(() => { const l = sleft(); document.querySelectorAll('.tmr').forEach((t) => { if (l != null) t.textContent = l; }); }, 500);

// ---------- лобби ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); }
const link = () => `${location.origin}/wave?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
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
      <div class="opt"><span>Режим</span>${seg('mode', [['solo', 'Каждый за себя'], ['coop', 'Все вместе']], st.mode, dis)}
        <div class="hint">${st.mode === 'coop' ? 'Одна общая стрелка, общий счёт.' : 'У каждого своя стрелка, чужие не видны до вскрытия.'}</div></div>
      <div class="opt"><span>Шкала для ведущего</span>${seg('pick', [['random', 'Случайная'], ['pick2', '2 на выбор'], ['custom', 'Можно свою']], st.pick, dis)}
        ${st.pick === 'custom' ? '<div class="hint">Ведущий берёт одну из двух или вписывает свои края.</div>' : ''}</div>
      <div class="opt"><span>Сколько раз каждый ведёт</span>${seg('turns', [[1, '1'], [2, '2'], [3, '3']], st.turns, dis)}
        <div class="hint">Раундов: ${n * st.turns}.</div></div>
      <div class="opt"><span>Время на угадывание</span>${seg('timer', [[30, '30 с'], [60, '60 с'], [90, '90 с'], [0, 'Без']], st.timer, dis)}</div>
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
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Шкала', text: `Заходи играть! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  if (host) {
    const set = (o) => send({ type: 'settings', ...o });
    q('mode').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ mode: b.dataset.v })));
    q('pick').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ pick: b.dataset.v })));
    q('turns').querySelectorAll('button').forEach((b) => (b.onclick = () => set({ turns: +b.dataset.v })));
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
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/wave'); renderHome(); };
  if (S.g && live() && !isOut(S.g.meId)) ask('Выйти из идущей игры?', go); else go();
}

// ---------- игра ----------
const chatLabel = () => { const n = S.g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length; return 'Чат' + (n ? ` (${n})` : ''); };
function playersHTML() {
  const g = S.g;
  return g.players.map((p) => {
    const cls = [isOut(p.id) ? 'out' : '', live() && p.id === g.leader ? 'lead' : ''].join(' ');
    const sc = !coop() && g.scores ? ` <span class="sc">${g.scores[p.id] || 0}</span>` : '';
    return `<div class="pchip ${cls}">${tok(p.id, 20)}${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${live() && p.id === g.leader ? ' <span class="muted">ведёт</span>' : ''}${sc}${p.done ? ' <span class="ok">✓</span>' : ''}${p.online || p.virtual ? '' : ' <span class="muted">офф</span>'}</div>`;
  }).join('');
}
const ends = (sc) => (sc ? `<div class="ends"><span>← ${esc(sc[0])}</span><span>${esc(sc[1])} →</span></div>` : '');
function bannerHTML() {
  const g = S.g, L = esc(pname(g.leader)), tm = g.deadline ? ` · <span class="tmr">${sleft() ?? ''}</span> с` : '';
  if (g.phase === 'pick') return amLeader() ? ['Ты ведёшь: выбери шкалу', true] : [`${L} выбирает шкалу`, false];
  if (g.phase === 'clue') return amLeader() ? ['Придумай подсказку и скажи вслух', true] : [`${L} придумывает подсказку`, false];
  if (g.phase === 'guess') return amLeader() ? ['Ждём ответы' + tm, false] : [(coop() ? 'Двигайте общую стрелку' : 'Поставь стрелку') + tm, !g.myReady];
  if (g.phase === 'reveal') return ['Вскрытие' + tm, false];
  if (g.phase === 'end') return ['Партия окончена', false];
  return ['', false];
}
function waitText() { const gs = guessers(); return `${coop() ? 'Согласны' : 'Готовы'} ${gs.filter((p) => p.done).length} из ${gs.length}`; }
function mainHTML() {
  const g = S.g;
  if (g.phase === 'pick') {
    if (!amLeader()) return `${dialSVG({ cover: 'шкалу выбирает ведущий' })}`;
    return `<div class="offers">${g.offers.map((o) => `<button class="offer" data-pick="${o.idx}"><span>← ${esc(o.scale[0])}</span><span>${esc(o.scale[1])} →</span></button>`).join('')}</div>
      ${g.settings.pick === 'custom' ? `<div class="card col" style="margin:0"><b>Или своя шкала</b><div class="row"><input id="cl" maxlength="30" placeholder="Левый край"><input id="cr" maxlength="30" placeholder="Правый край"></div><button id="cgo">Взять свою</button></div>` : ''}`;
  }
  if (g.phase === 'clue') {
    return `${ends(g.scale)}${amLeader() ? dialSVG({ zones: g.target }) : dialSVG({ cover: 'точку видит только ведущий' })}
      ${amLeader() ? '<div class="hint" style="text-align:center">Бирюза - зоны очков: 4, 3, 2. Подскажи слово, которое стоит на шкале здесь.</div>' : ''}`;
  }
  if (g.phase === 'guess') {
    const clue = g.clue ? `<div class="cluebox"><div class="lb">Подсказка</div><div class="c">${esc(g.clue)}</div></div>` : '';
    if (amLeader()) {
      const nd = coop() && g.shared ? [{ v: g.shared.v, color: 'var(--acc)' }] : [];
      return `${ends(g.scale)}${dialSVG({ zones: g.target, needles: nd })}${clue}<div class="note muted" style="text-align:center">${coop() ? 'Ты видишь общую стрелку, молчи о точке.' : 'Чужие стрелки увидишь на вскрытии.'}</div>`;
    }
    const v = S.myV ?? (coop() ? g.shared?.v : g.myGuess) ?? 50;
    const by = coop() && g.shared?.by ? `<div class="hint" style="text-align:center">Последним двигал: <b style="color:${pcolor(g.shared.by)}">${esc(pname(g.shared.by))}</b></div>` : '';
    return `${ends(g.scale)}${dialSVG({ mine: v })}${by}${clue}<div class="hint" style="text-align:center">Тяни стрелку пальцем.</div>`;
  }
  if (g.phase === 'reveal' && g.last) return revealHTML(g.last);
  if (g.phase === 'end') return `${scoresHTML()}<button class="dark" id="res">Итоги</button>`;
  return '';
}
function revealHTML(h) {
  const nd = h.guesses ? Object.entries(h.guesses).map(([id, v]) => ({ v, color: pcolor(id), label: pname(id).slice(0, 8) })) : [{ v: h.shared, color: 'var(--acc)', label: 'все' }];
  const rows = h.pts
    ? Object.entries(h.pts).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<div class="r">${tok(id, 20, false)}<span class="grow">${esc(pname(id))}${id === h.leader ? ' <span class="muted">ведущий</span>' : ''}</span><span class="n">+${n}</span></div>`).join('')
    : `<div class="r"><span class="grow">Команда</span><span class="n">+${h.teamPts}</span></div>`;
  return `${ends(h.scale)}${dialSVG({ zones: h.target, needles: nd, target: h.target })}
    ${h.clue ? `<div class="cluebox"><div class="lb">Подсказка ${esc(pname(h.leader))}</div><div class="c">${esc(h.clue)}</div></div>` : ''}
    <div class="pts">${rows}</div>`;
}
function scoresHTML() {
  const g = S.g;
  if (coop()) return `<div class="cluebox"><div class="lb">Общий счёт</div><div class="c">${g.team}</div></div>`;
  return `<div class="pts">${g.players.slice().sort((a, b) => (g.scores[b.id] || 0) - (g.scores[a.id] || 0)).map((p) => `<div class="r">${tok(p.id, 20, false)}<span class="grow">${esc(p.name)}</span><span class="n">${g.scores[p.id] || 0}</span></div>`).join('')}</div>`;
}
function bottomHTML() {
  const g = S.g;
  if (g.phase === 'end') return amHost() ? '<div class="btnrow"><button id="tl">В лобби</button><button class="pri" id="rs">Ещё партию</button></div>' : '<div class="note">Создатель может начать новую партию.</div>';
  if (isOut(g.meId)) return '<div class="note">Ты вышел из партии.</div>';
  if (g.phase === 'pick') return `<div class="note">${amLeader() ? 'Нажми на шкалу.' : 'Скоро будет шкала.'}</div>`;
  if (g.phase === 'clue') {
    if (!amLeader()) return '<div class="note">Слушай подсказку ведущего.</div>';
    return `<input id="clin" maxlength="80" placeholder="Подсказка текстом (не обязательно)" value="${esc(S.draft)}" autocomplete="off"><button class="pri big" id="clgo">Сказал подсказку</button>`;
  }
  if (g.phase === 'guess') {
    if (amLeader()) return `<div class="note" id="wait">${waitText()}</div>`;
    if (g.myReady) return `<div class="note">${coop() ? 'Ты согласен. Сдвинешь стрелку - согласия снимутся у всех.' : 'Готово. Можно передумать: сдвинь стрелку.'} <span id="wait">${waitText()}</span></div>`;
    return `<button class="pri big" id="rdy">${coop() ? 'Согласен' : 'Готово'}</button><div class="note" id="wait">${waitText()}</div>`;
  }
  if (g.phase === 'reveal') return amLeader() || amHost() ? `<button class="pri big" id="nx">Дальше</button>` : '<div class="note">Дальше через несколько секунд.</div>';
  return '';
}
function renderGame() {
  const g = S.g, [bn, hot] = bannerHTML();
  $app.innerHTML = `<div class="game">
    <div class="top"><button class="sm ghost" id="lv">←</button><span class="t">Шкала</span>${live() ? `<span class="badge">${g.round + 1}/${g.rounds}</span>` : ''}${coop() && live() ? `<span class="badge">счёт ${g.team}</span>` : ''}<div class="grow"></div>
      ${amHost() && g.settings.testMode ? '<button class="sm" id="botb">Боты</button>' : ''}<button class="sm" id="histb">Раунды</button>${chatOn() ? `<button class="sm" id="chatb">${chatLabel()}</button>` : ''}<button class="sm" id="rulb">?</button></div>
    <div class="players">${playersHTML()}</div>
    <div class="banner ${hot ? 'mine' : ''}">${bn}</div>
    <div class="main" id="main">${mainHTML()}</div>
    <div class="bottom">${bottomHTML()}</div>
    ${S.drawer ? drawerHTML() : ''}
  </div>`;
  bindGame();
}
function bindGame() {
  const g = S.g, q = (id) => document.getElementById(id);
  q('lv').onclick = leave;
  if (q('chatb')) q('chatb').onclick = () => { S.drawer = 'chat'; renderGame(); };
  q('rulb').onclick = () => { S.drawer = 'rules'; renderGame(); };
  q('histb').onclick = () => { S.drawer = 'hist'; renderGame(); };
  if (q('botb')) q('botb').onclick = () => { S.drawer = 'bots'; renderGame(); };
  document.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => send({ type: 'pick', idx: +b.dataset.pick })));
  if (q('cgo')) q('cgo').onclick = () => { const l = q('cl').value.trim(), r = q('cr').value.trim(); if (!l || !r) return toast('Впиши оба края', true); send({ type: 'pick', left: l, right: r }); };
  if (q('clin')) { q('clin').oninput = () => (S.draft = q('clin').value); q('clin').onkeydown = (e) => { if (e.key === 'Enter') q('clgo').click(); }; }
  if (q('clgo')) q('clgo').onclick = () => send({ type: 'clue', text: q('clin').value.trim() });
  if (g.phase === 'guess' && !amLeader() && !isOut(g.meId)) bindDial((v) => sendMove(v, false), (v) => { sendMove(v, true); render(); });
  if (q('rdy')) q('rdy').onclick = () => send({ type: 'ready' });
  if (q('nx')) q('nx').onclick = () => send({ type: 'next' });
  if (q('res')) q('res').onclick = showResult;
  if (q('rs')) { q('rs').onclick = () => send({ type: 'restart' }); q('tl').onclick = () => send({ type: 'toLobby' }); }
  if (S.drawer) bindDrawer();
}

// ---------- боковая панель ----------
function histHTML() {
  const g = S.g;
  if (!g.history.length) return '<span class="muted">Раундов пока не было.</span>';
  return `<div class="hist">${g.history.slice().reverse().map((h) => `<div class="h"><div class="s">${esc(h.scale[0])} ... ${esc(h.scale[1])}</div>
    <div class="muted">Ведёт ${esc(pname(h.leader))}${h.clue ? `: «${esc(h.clue)}»` : ''}. Точка ${Math.round(h.target)}.</div>
    <div>${h.pts ? Object.entries(h.pts).filter(([id]) => id !== h.leader).map(([id, n]) => `${esc(pname(id))} ${Math.round(h.guesses[id])} (+${n})`).join(', ') : `Общая стрелка ${Math.round(h.shared)} (+${h.teamPts})`}</div></div>`).join('')}</div>`;
}
function drawerHTML() {
  const g = S.g, d = S.drawer;
  const tabs = [['hist', 'Раунды'], ...(chatOn() ? [['chat', 'Чат']] : []), ['rules', 'Правила'], ...(amHost() && g.settings.testMode ? [['bots', 'Боты']] : [])];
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
  document.querySelectorAll('[data-as]').forEach((b) => (b.onclick = () => {
    const [id, kind] = b.dataset.as.split(':');
    if (kind === 'pick') send({ type: 'as', id, act: { type: 'pick', idx: +b.dataset.idx } });
    else if (kind === 'clue') send({ type: 'as', id, act: { type: 'clue', text: '' } });
    else if (kind === 'ready') { if (b.dataset.v) send({ type: 'as', id, act: { type: 'move', v: +b.dataset.v } }); send({ type: 'as', id, act: { type: 'ready' } }); }
  }));
  const db = document.getElementById('db'); if (S.drawer === 'chat') db.scrollTop = db.scrollHeight;
}
// тестировщик: боты ходят сами или создатель за них; точку ведущего-бота видно создателю
function botsHTML() {
  const g = S.g, bots = g.players.filter((p) => p.virtual), self = bots.every((p) => p.ctrl !== 'host');
  const rows = bots.map((p) => {
    let acts = '';
    if (!self && !isOut(p.id)) {
      if (g.phase === 'pick' && g.leader === p.id) acts = `<button class="sm" data-as="${p.id}:pick" data-idx="-1">Взять шкалу</button>`;
      else if (g.phase === 'clue' && g.leader === p.id) acts = `<button class="sm" data-as="${p.id}:clue">Подсказка дана</button>`;
      else if (g.phase === 'guess' && g.leader !== p.id && !p.done) acts = [10, 30, 50, 70, 90].map((v) => `<button class="sm" data-as="${p.id}:ready" data-v="${v}">${v}</button>`).join('') + (coop() ? `<button class="sm" data-as="${p.id}:ready">Согласен</button>` : '');
    }
    return `<div class="botrow"><div>${tok(p.id, 18, false)} <b>${esc(p.name)}</b>${g.leader === p.id ? ' <span class="muted">ведёт</span>' : ''}${p.done ? ' ✓' : ''}</div><div class="pcs">${acts}</div></div>`;
  }).join('');
  const pt = g.puppetTarget != null ? `<div class="hint">Точка ведущего-бота: ${Math.round(g.puppetTarget)}</div>` : '';
  return `<div class="seg"><button data-ctrl="bot" class="${self ? 'on' : ''}">Ходят сами</button><button data-ctrl="host" class="${self ? '' : 'on'}">Хожу за них</button></div>${pt}${rows}`;
}

function showResult() {
  const g = S.g, r = g.result; if (!r) return;
  let head, body;
  if (r.coop) { head = r.rank; body = `<div>Общий счёт: <b>${r.team}</b> из ${r.max}.</div>`; }
  else {
    head = r.win.length > 1 ? 'Ничья: ' + r.win.map((id) => esc(pname(id))).join(', ') : `Победил ${esc(pname(r.win[0]))}`;
    body = `<table class="tbl">${g.players.slice().sort((a, b) => (r.scores[b.id] || 0) - (r.scores[a.id] || 0)).map((p) => `<tr class="${r.win.includes(p.id) ? 'win' : ''}"><td>${tok(p.id, 18, false)} ${esc(p.name)}${isOut(p.id) ? ' <span class="muted">· вышел</span>' : ''}</td><td style="text-align:right">${r.scores[p.id] || 0}</td></tr>`).join('')}</table>`;
  }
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
