import { PACK_ORDER, PACK_NAMES, CATEGORIES } from './prompts.js';

const W = 1000, H = 680;
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const token = () => { let t = ls.get('clr_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('clr_token', t); } return t; };
const SEAT = ['#2d2638', '#d63b3b', '#2563c9', '#1f9c5b', '#e8741e', '#8b42d6', '#e03c92', '#128c8c', '#8a5528', '#c99a08', '#5b8c18', '#2b3c8f'];
const PALETTE = ['#2d2638', '#9aa0a6', '#d63b3b', '#e8741e', '#f2c230', '#1f9c5b', '#128c8c', '#2563c9', '#8b42d6', '#e03c92', '#8a5528', '#f3c9a8'];
const SIZES = [5, 10, 22, 44];
const MODE_NAME = { classic: 'Классика', canvas: 'Общий холст', twins: 'Близнецы', infect: 'Заражение' };
const MODE_TEXT = {
  classic: 'Все рисуют загадку, самозванцы её не знают. Днём голосуем, ночью самозванцы выбивают художника. От 3 игроков.',
  canvas: 'Один рисунок на всех: по одному штриху по очереди. Самозванец один. 3 раунда, ночей нет. Пойманный самозванец может угадать загадку и победить.',
  twins: 'Самозванец не знает, что он самозванец: ему досталась похожая загадка. Найдите рисунок, который чуть не про то. 3 раунда, ночей нет.',
  infect: 'Ночью нулевой пациент заражает художника, и тот переходит на его сторону. Художники побеждают, если выгонят нулевого пациента. От 4 игроков.',
};

const S = { name: ls.get('clr_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, seenChat: 0, drawer: null,
  color: PALETTE[0], size: 1, eraser: false, mine: { key: '', strokes: [] }, pen: null, live: null, voteSel: null, promptDraft: { text: '', twin: '', cat: '' }, deferred: false };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }
function modal(html, mount) { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg">${html}</div></div>`; const close = () => (r.innerHTML = ''); mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd"><p>${esc(text)}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="pri" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }
const title = () => [...'Colorist'].map((ch, i) => `<span style="color:${PALETTE[[2, 3, 4, 5, 6, 7, 8, 9][i]]}">${ch}</span>`).join('');

const RULES = `<ul class="rules">
  <li>Каждый раунд у всех одна загадка, например «Кот спит в коробке». Все рисуют её, пока идёт таймер.</li>
  <li><b>Самозванцы</b> загадку не знают. Видят только подсказку (буквы или категорию) и подглядывают, что получается у других. Их задача - нарисовать похоже и не выдать себя.</li>
  <li>Потом все смотрят рисунки и голосуют, кого выгнать. Ночью самозванцы выбивают одного художника.</li>
  <li><b>Художники</b> побеждают, когда выгонят всех самозванцев. <b>Самозванцы</b> - когда их станет столько же, сколько художников (или если угадают загадку после разоблачения, если это включено).</li>
  <li>Загадки можно придумать самим (каждый пишет свою) или взять из набора.</li>
</ul>`;

// ---------- рисование на холсте ----------
function paint(cv, strokes, opts = {}) {
  if (!cv) return;
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const ctx = cv.getContext('2d');
  if (!opts.keep) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
  ctx.setTransform(w / W, 0, 0, h / H, 0, 0);
  for (const s of strokes || []) strokeOn(ctx, s);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
function strokeOn(ctx, s) {
  const p = s.p; if (!p || p.length < 2) return;
  ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (p.length === 2) { ctx.beginPath(); ctx.arc(p[0], p[1], s.w / 2, 0, 7); ctx.fill(); return; }
  ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.stroke();
}
// перо: точки в координатах листа 1000x680
function bindPen(cv, onDone, style) {
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]; };
  cv.onpointerdown = (e) => {
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    const st = style();
    S.pen = { c: st.c, w: st.w, p: pos(e) };
    paintPen(cv);
  };
  cv.onpointermove = (e) => {
    if (!S.pen) return;
    const [x, y] = pos(e), p = S.pen.p;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 3) return;
    p.push(Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y)));
    paintPen(cv);
    if (p.length >= 1190) { const done = S.pen; S.pen = { c: done.c, w: done.w, p: p.slice(-2) }; onDone(done, true); }
  };
  const up = () => { if (!S.pen) return; const done = S.pen; S.pen = null; onDone(done); if (S.deferred) { S.deferred = false; render(); } };
  cv.onpointerup = up; cv.onpointercancel = up;
}
function paintPen(cv) {
  if (!S.pen) return;
  const ctx = cv.getContext('2d');
  ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  const p = S.pen.p, n = p.length;
  const seg = { c: S.pen.c, w: S.pen.w, p: n >= 4 ? p.slice(n - 4) : p };
  strokeOn(ctx, seg);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/color/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  el.innerHTML = S.rooms.length ? S.rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max} · <span class="code" style="letter-spacing:1px">${r.code}</span></div></div>${r.phase === 'lobby' ? `<button class="sm pri" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
function renderHome() {
  S.view = 'home';
  $app.innerHTML = `<div class="stripe"></div><div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    <div class="hero"><h1>${title()}</h1><p>Все рисуют одну загадку. Кто-то её не знает.</p></div>
    <div class="card"><label class="f">Твоё имя<input id="nm" maxlength="18" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Мастерская ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `<option ${n === 12 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="pri" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="pri" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('clr_name', S.name); };
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Мастерская ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value };
    try { const j = await (await fetch('/api/color/rooms', { method: 'POST', body: JSON.stringify(body) })).json(); ls.set('clr_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код - 5 символов', true);
  let info; try { info = await (await fetch('/api/color/rooms/' + code)).json(); } catch { return toast('Нет связи', true); }
  if (!info.exists) { toast('Комната не найдена', true); return renderHome(); }
  const key = opts.key || ls.get('clr_key_' + code);
  if (!S.name) return nameGate(info, () => joinFlow(code, opts));
  if (info.locked && !key && !ls.get('clr_in_' + code)) {
    return modal(`<div class="bd col"><h2>Пароль комнаты</h2><input id="pw" type="password"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="pri" id="ok">Войти</button></div></div>`, (r, close) => {
      r.querySelector('#c').onclick = () => { close(); renderHome(); };
      r.querySelector('#ok').onclick = () => { const pw = r.querySelector('#pw').value; close(); enterRoom(code, { password: pw }); };
    });
  }
  enterRoom(code, { key });
}
function nameGate(info, then) {
  $app.innerHTML = `<div class="stripe"></div><div class="page"><div class="hero"><h1>${title()}</h1><p>Тебя зовут в мастерскую «${esc(info.name)}»</p></div>
    <form class="card col" id="nf"><label class="f">Твоё имя<input id="gn" maxlength="18" autocomplete="nickname"></label><button class="pri" type="submit">Войти</button></form></div>`;
  document.getElementById('nf').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('gn').value.trim(); if (!v) return; S.name = v; ls.set('clr_name', v); then(); };
}

// ---------- соединение ----------
function enterRoom(code, { key = '', password = '' } = {}) {
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room';
  if (key) ls.set('clr_key_' + code, key);
  history.replaceState(null, '', '/color?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${code}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/color/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => { S.retry = 0; ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key })); clearInterval(S.ping); S.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000); if (S.unsent) flushInk(); };
  ws.onmessage = (e) => { if (e.data === 'pong') return; onMsg(JSON.parse(e.data)); };
  ws.onclose = (e) => { if (S.ws !== ws || S.fatal || S.view !== 'room' || (e.code >= 4001 && e.code <= 4005) || e.code === 4404) return; setTimeout(() => S.view === 'room' && !S.fatal && connect(), Math.min(8000, 500 * 2 ** S.retry++)); };
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.view === 'room' && !S.fatal && (!S.ws || S.ws.readyState > 1)) connect(); });
const send = (o) => (S.ws?.readyState === 1 ? (S.ws.send(JSON.stringify(o)), true) : (toast('Нет соединения…', true), false));
const amHost = () => S.g && S.g.hostId === S.g.meId;
const me = () => S.g?.players.find((p) => p.id === S.g.meId);
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name || '?';
const pcolor = (id) => SEAT[Math.max(0, S.g?.players.findIndex((p) => p.id === id)) % SEAT.length];
const sleft = () => (S.g?.deadline ? Math.max(0, Math.ceil((S.g.deadline - (Date.now() + S.off)) / 1000)) : null);

function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="pri" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/color'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type === 'live') { S.live = m; const cv = document.getElementById('shared'); if (cv) { paint(cv, sharedStrokes()); paint(cv, [{ c: S.g.inks?.[m.by] || '#2d2638', w: 9, p: m.p }], { keep: true }); } return; }
  if (m.type === 'state') {
    ls.set('clr_in_' + S.code, '1');
    const prev = S.g;
    S.off = m.now - Date.now();
    S.g = m;
    const key = `${m.game}:${m.round}`;
    if (m.phase === 'draw' && S.mine.key !== key) S.mine = { key, strokes: (m.drawings?.[m.meId] || []).slice() };
    if (!prev || prev.phase !== m.phase || prev.round !== m.round) { S.voteSel = null; S.live = null; if (m.phase !== 'end') document.getElementById('modal').innerHTML = ''; }
    if (m.phase === 'prompt' && prev?.phase !== 'prompt') S.promptDraft = { text: '', twin: '', cat: '' };
    if (prev && prev.phase !== m.phase && ['role', 'draw', 'turns', 'vote', 'kill', 'guess'].includes(m.phase)) { try { navigator.vibrate?.(60); } catch {} }
    if (S.pen) { S.deferred = true; return; } // не ломаем штрих посреди рисования
    // пока печатаешь, не перерисовываем экран целиком (иначе слетит фокус)
    const ae = document.activeElement;
    if (prev && prev.phase === m.phase && prev.round === m.round && ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName) && ae.closest('#app')) return softUpdate();
    render();
    if (m.phase === 'end' && prev && prev.phase !== 'end') showResult();
  }
}

function softUpdate() {
  const g = S.g;
  if (g.phase === 'lobby') { const ms = document.getElementById('msgs'); if (ms) { ms.innerHTML = chatHTML(g.chat); ms.scrollTop = ms.scrollHeight; } return; }
  const pl = document.querySelector('.players'); if (pl) pl.innerHTML = playersHTML();
  const b = document.getElementById('bnr'); if (b) b.innerHTML = bannerText();
  const db = document.getElementById('db'); if (db && S.drawer === 'chat') { db.innerHTML = chatHTML(g.chat); db.scrollTop = db.scrollHeight; }
}

// ---------- комната ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') return renderLobby(); renderGame(); }
const link = () => `${location.origin}/color?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
function chatHTML(items) { return items.map((c) => (c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>`)).join(''); }
const minFor = (st) => Math.max(st.mode === 'infect' ? 4 : 3, (['canvas', 'twins', 'infect'].includes(st.mode) ? 1 : st.imp || 1) * 2 + 1);

function renderLobby() {
  const g = S.g, host = amHost(), st = g.settings, dis = host ? '' : 'disabled';
  const min = minFor(st);
  const sel = (id, vals, cur, fmt) => `<select id="${id}" ${dis}>${vals.map((v) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${fmt(v)}</option>`).join('')}</select>`;
  const ck = (id, on, text) => `<label class="ck"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis}> ${text}</label>`;
  $app.innerHTML = `<div class="stripe"></div><div class="page">
    <div class="row" style="margin-bottom:10px"><button class="sm ghost" id="leave">← Выйти</button><div class="grow"></div><span class="muted">${g.room.isPublic ? 'открытая' : 'приватная'}${g.room.locked ? ' · с паролем' : ''}</span></div>
    <div class="card col"><h2 style="margin:0">${esc(g.room.name)}</h2>
      <div class="row"><span class="muted">Код:</span><span class="code" style="font-size:24px">${g.room.code}</span><div class="grow"></div><button class="sm" id="cpc">Копировать</button></div>
      <div class="row"><button class="pri grow" id="share">Позвать друзей</button><button id="cpl">Ссылка</button></div></div>
    <div class="card"><h2>Художники ${g.players.length}/${g.room.max}</h2>
      ${g.players.map((p) => `<div class="pl"><span class="tok" style="background:${pcolor(p.id)}">${esc(p.name[0] || '?')}</span><span class="dot ${p.online ? 'on' : ''}"></span>
        <span class="grow">${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.id === g.hostId ? ' ★' : ''}${p.virtual ? ' <span class="muted">бот</span>' : ''}</span>
        ${host && st.testMode ? `<button class="sm ${g.traitors?.includes(p.id) ? 'danger' : 'ghost'}" data-tr="${p.id}">${g.traitors?.includes(p.id) ? 'Самозванец' : 'Художник?'}</button>` : ''}
        ${host && p.virtual ? `<button class="sm danger" data-rb="${p.id}">✕</button>` : host && p.id !== g.meId ? `<button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('')}
    </div>
    <div class="card col"><h2 style="margin:0">Режим</h2>
      <div class="seg" id="mode">${Object.entries(MODE_NAME).map(([k, n]) => `<button data-m="${k}" class="${st.mode === k ? 'on' : ''}" ${dis}>${n}</button>`).join('')}</div>
      <div class="modedesc">${MODE_TEXT[st.mode]}</div>
      <h3>Загадки</h3>
      <div class="seg" id="src"><button data-s="write" class="${st.src === 'write' ? 'on' : ''}" ${dis}>Пишем сами</button><button data-s="pack" class="${st.src === 'pack' ? 'on' : ''}" ${dis}>Из набора</button></div>
      <label class="f">${st.src === 'pack' ? 'Набор' : 'Набор (если своих загадок не хватит)'}${sel('pack', PACK_ORDER, st.pack, (k) => PACK_NAMES[k])}</label>
      <div class="grid2">
        ${st.mode === 'twins' ? '' : `<label class="f">Подсказка самозванцу${sel('hint', ['letters', 'category', 'none'], st.hint, (v) => ({ letters: 'Буквы', category: 'Категория', none: 'Нет' })[v])}</label>`}
        ${['classic'].includes(st.mode) ? `<label class="f">Самозванцев${sel('imp', [0, 1, 2, 3], st.imp, (v) => (v ? String(v) : 'Авто'))}</label>` : ''}
        ${st.mode === 'canvas' ? `<label class="f">Кругов штрихов${sel('laps', [1, 2, 3], st.laps, String)}</label>` : `<label class="f">Время на рисунок${sel('drawTime', [30, 45, 60, 75, 90, 120, 180], st.drawTime, (v) => v + ' с')}</label>`}
        <label class="f">Время на голосование${sel('voteTime', [20, 30, 45, 60, 90], st.voteTime, (v) => v + ' с')}</label>
        <label class="f">Выгоняем${sel('vote', ['most', 'majority'], st.vote, (v) => (v === 'most' ? 'Больше голосов' : 'Большинством'))}</label>
        ${['classic', 'infect'].includes(st.mode) ? `<label class="f">Время ночью${sel('killTime', [10, 15, 20, 30], st.killTime, (v) => v + ' с')}</label>` : ''}
      </div>
      <details id="more" ${S.moreOpen ? 'open' : ''}><summary style="font-size:16px">Ещё правила</summary><div class="col" style="margin-top:8px">
        ${st.mode === 'canvas' ? '' : ck('lastGuess', st.lastGuess, 'Пойманный самозванец может угадать загадку')}
        ${ck('reveal', st.reveal, 'Показывать роль выгнанного')}
        ${st.mode === 'canvas' ? '' : ck('peek', st.peek, 'Подсмотр: 3 раза по 3 секунды смотреть чужие рисунки')}
        ${st.mode === 'canvas' ? '' : ck('shrink', st.shrink, 'Каждый раунд на рисунок на 5 секунд меньше')}
      </div></details>
      ${host ? `${ck('tm', st.testMode, 'Режим тестировщика (боты)')}
        ${st.testMode ? `<div class="muted" style="font-size:13px">Нажми «Художник?» у игрока, чтобы сделать его самозванцем. Видишь это только ты.</div><button id="ab">+ Добавить бота</button>` : ''}
        <button class="pri" id="start" ${g.players.length < min ? 'disabled' : ''}>${g.players.length < min ? `Нужно минимум ${min}` : 'Начать'}</button>` : '<div class="muted">Ждём, пока создатель начнёт игру…</div>'}
    </div>
    <div class="card col"><h2 style="margin:0">Чат</h2><div id="msgs" style="max-height:200px;overflow-y:auto">${chatHTML(g.chat)}</div><div class="row"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  const q = (id) => document.getElementById(id);
  q('leave').onclick = leave;
  q('cpc').onclick = () => copy(g.room.code); q('cpl').onclick = () => copy(link());
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Colorist', text: `Заходи рисовать! Код ${g.room.code}`, url: link() }); } catch {} } else copy(link()); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => send({ type: 'kick', id: b.dataset.k })));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  document.querySelectorAll('[data-tr]').forEach((b) => (b.onclick = () => send({ type: 'setTraitor', id: b.dataset.tr, on: !g.traitors?.includes(b.dataset.tr) })));
  if (host) {
    const set = (o) => send({ type: 'settings', ...o });
    document.querySelectorAll('#mode button').forEach((b) => (b.onclick = () => set({ mode: b.dataset.m })));
    document.querySelectorAll('#src button').forEach((b) => (b.onclick = () => set({ src: b.dataset.s })));
    for (const id of ['pack', 'hint', 'vote']) if (q(id)) q(id).onchange = (e) => set({ [id]: e.target.value });
    for (const id of ['imp', 'laps', 'drawTime', 'voteTime', 'killTime']) if (q(id)) q(id).onchange = (e) => set({ [id]: +e.target.value });
    for (const id of ['lastGuess', 'reveal', 'peek', 'shrink']) if (q(id)) q(id).onchange = (e) => set({ [id]: e.target.checked });
    q('tm').onchange = (e) => set({ testMode: e.target.checked });
    if (q('ab')) q('ab').onclick = () => send({ type: 'addBot' });
    q('start').onclick = () => send({ type: 'start' });
  }
  q('more').ontoggle = (e) => { S.moreOpen = e.target.open; };
  bindChat(); const ms = q('msgs'); ms.scrollTop = ms.scrollHeight;
}
function bindChat() { const ci = document.getElementById('ci'); if (!ci) return; const go = () => { const t = ci.value.trim(); if (t) { send({ type: 'chat', text: t }); ci.value = ''; } }; document.getElementById('cs').onclick = go; ci.onkeydown = (e) => e.key === 'Enter' && go(); }
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { modal(`<div class="bd col"><input value="${esc(t)}" readonly><button class="pri" id="ok">OK</button></div>`, (r, c) => (r.querySelector('#ok').onclick = c)); } }
function leave() {
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/color'); renderHome(); };
  if (S.g && S.g.phase !== 'lobby' && S.g.phase !== 'end') ask('Выйти из идущей игры? Ты выбываешь из партии.', go); else go();
}

// ---------- игра ----------
const PHASE = { prompt: 'Загадки', role: 'Роли', draw: 'Рисуем', turns: 'Общий холст', vote: 'Голосование', reveal: 'Итог голосования', guess: 'Последний шанс', guessed: 'Догадка', kill: 'Ночь', end: 'Игра окончена' };
function bannerText() {
  const g = S.g, l = sleft(), t = l != null ? ` · <span id="tmr">${l}</span> с` : '';
  if (g.phase === 'turns') return g.turn?.drawer === g.meId ? `Твой штрих!${t}` : `Рисует ${esc(pname(g.turn?.drawer))} (${Math.min(g.turn.i + 1, g.turn.order.length)}/${g.turn.order.length})${t}`;
  if (g.phase === 'kill') return (me()?.role === 'imp' && me()?.alive ? 'Ночь: выбери, кого выбить' : 'Ночь. Самозванцы выбирают…') + t;
  return `${PHASE[g.phase] || ''}${t}`;
}
function sharedStrokes() { return S.g.shared || []; }
function promptBar() {
  const g = S.g;
  if (g.blend) {
    const hint = g.letters ? `<div class="letters">${esc(g.letters)}</div>` : g.category ? `<div class="txt">Категория: ${esc(g.category)}</div>` : '<div class="txt">Подсказки нет</div>';
    return `<div class="promptbar"><div class="lbl">Ты самозванец: загадки нет, подстраивайся</div>${hint}</div>`;
  }
  if (g.prompt) return `<div class="promptbar"><div class="lbl">${me()?.alive ? 'Рисуем' : 'Загадка'}</div><div class="txt">${esc(g.prompt)}${g.twin ? ` <span class="muted">· близнец: ${esc(g.twin)}</span>` : ''}</div></div>`;
  return '';
}
function tileHTML(id, opts = {}) {
  const p = S.g.players.find((x) => x.id === id);
  return `<div class="tile ${opts.sel ? 'sel' : ''} ${p && !p.alive && !opts.any ? 'dead' : ''}" data-v="${id}">${opts.cnt ? `<span class="cnt">${opts.cnt}</span>` : ''}<div class="paper"><canvas data-pid="${id}"></canvas></div><div class="nm"><span class="tok" style="background:${pcolor(id)};width:16px;height:16px;font-size:10px">${esc((p?.name || '?')[0])}</span>${esc(p?.name || '?')}${opts.note || ''}</div></div>`;
}
function paintTiles(drawings, root = document) { root.querySelectorAll('canvas[data-pid]').forEach((cv) => paint(cv, drawings?.[cv.dataset.pid] || [])); }

function mainHTML() {
  const g = S.g, m = me(), ph = g.phase, imp = m?.role === 'imp';
  if (ph === 'prompt') {
    if (g.mySub) return `<div class="bigmsg"><h2>Загадка отправлена</h2><div class="muted">«${esc(g.mySub.text)}»${g.mySub.twin ? ` и «${esc(g.mySub.twin)}»` : ''}</div><div style="margin-top:10px">Ждём остальных: ${g.players.filter((p) => p.sent).length}/${g.players.length}</div><button class="sm" id="unseal" style="margin-top:10px">Изменить</button></div>`;
    const d = S.promptDraft, twins = g.settings.mode === 'twins';
    return `<div class="card col"><h2>Придумай, что рисовать</h2><div class="muted" style="font-size:13px">Сцена из пары слов, например «Пингвин катается на коньках». Кто чью загадку написал, не видно.</div>
      <input id="pt" maxlength="80" placeholder="Загадка" value="${esc(d.text)}">
      ${twins ? `<input id="ptw" maxlength="80" placeholder="Похожая загадка для близнеца" value="${esc(d.twin)}"><div class="muted" style="font-size:13px">Близнецу достанется вторая. Сделай её похожей, но другой: «...на коньках» и «...на лыжах».</div>` : ''}
      ${g.settings.hint === 'category' && !twins ? `<select id="pc"><option value="">Категория</option>${CATEGORIES.map((c) => `<option ${d.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select>` : ''}
      <button class="pri" id="psend">Готово</button></div>`;
  }
  if (ph === 'role') {
    const twins = g.settings.mode === 'twins';
    const card = !m?.alive ? '<div class="rolecard"><h2>Ты наблюдаешь</h2></div>'
      : imp && !twins ? `<div class="rolecard imp"><h2>Ты самозванец</h2><p>Загадку ты не знаешь. Смотри подсказку, рисуй что-то похожее и не выдай себя.${g.settings.mode === 'infect' ? ' Ты нулевой пациент: ночью заражаешь художника.' : ''}</p>${g.players.filter((p) => p.role === 'imp' && p.id !== g.meId).length ? `<p>Напарники: ${g.players.filter((p) => p.role === 'imp' && p.id !== g.meId).map((p) => esc(p.name)).join(', ')}</p>` : ''}</div>`
      : `<div class="rolecard"><h2>Ты художник</h2><p>${twins ? 'Кто-то из вас рисует похожую, но другую загадку, и сам об этом не знает. Может, это ты.' : 'Рисуй загадку так, чтобы свои поняли, а самозванец не догадался.'}</p><div class="promptbar" style="margin-top:10px"><div class="txt">${esc(g.prompt || '')}</div></div></div>`;
    return `${card}<div class="bigmsg" style="padding:12px">Готовы: ${g.players.filter((p) => p.ready).length}/${g.players.filter((p) => p.alive).length}</div>`;
  }
  if (ph === 'draw') {
    return `${g.infectedNow ? '<div class="bigmsg" style="padding:10px;border-color:var(--red)"><b>Тебя заразили!</b> Теперь ты на стороне самозванцев и загадку не видишь.</div>' : ''}${promptBar()}
      ${m?.alive ? `<div class="paper mine" id="padwrap"><canvas id="pad"></canvas></div>` : `<div class="gallery">${g.players.filter((p) => p.alive).map((p) => tileHTML(p.id)).join('')}</div>`}`;
  }
  if (ph === 'turns') return `${promptBar()}<div class="paper ${g.turn?.drawer === g.meId ? 'mine' : ''}"><canvas id="shared"></canvas></div>`;
  if (ph === 'vote') {
    const canVote = m?.alive;
    const mine = g.myVote;
    const sel = S.voteSel ?? mine;
    const living = g.players.filter((p) => p.alive);
    if (g.settings.mode === 'canvas') return `${promptBar()}<div class="paper"><canvas id="shared"></canvas></div><div class="col">${living.map((p) => `<button class="${sel === p.id ? 'on' : ''}" data-v="${p.id}" ${!canVote || p.id === g.meId ? 'disabled' : ''}><span class="tok" style="background:${g.inks?.[p.id] || pcolor(p.id)};width:16px;height:16px"></span> ${esc(p.name)}${p.voted ? ' ✓' : ''}</button>`).join('')}</div>`;
    return `${promptBar()}<div class="muted" style="text-align:center;font-size:13px">${canVote ? 'Нажми на рисунок, чтобы проголосовать против автора.' : 'Ты выбыл и наблюдаешь.'} Проголосовали: ${living.filter((p) => p.voted).length}/${living.length}</div>
      <div class="gallery">${living.map((p) => tileHTML(p.id, { sel: sel === p.id, note: p.voted ? ' <span class="muted">✓</span>' : '' })).join('')}</div>`;
  }
  if (['reveal', 'guess', 'guessed', 'kill'].includes(ph)) {
    let msg = '';
    const ev = g.event, r = g.report;
    if (ph === 'guessed') { const gr = g.guessResult; msg = `<h2>${gr.correct ? 'Угадал!' : 'Не угадал'}</h2><div>${esc(pname(gr.id))}: «${esc(gr.guess || '...')}»</div><div class="muted">Загадка: ${esc(gr.prompt)}</div>`; }
    else if (ev?.cause === 'kill') msg = `<h2>Ночью выбывает ${esc(pname(ev.victim))}</h2>`;
    else if (ev?.victim) msg = `<h2>Выгнали ${esc(pname(ev.victim))}</h2>${r?.role ? `<div>${r.role === 'imp' ? 'Это был самозванец!' : r.role === 'zero' ? 'Это был нулевой пациент!' : r.role === 'infected' ? 'Это был заражённый.' : 'Это был художник.'}</div>` : ''}`;
    else msg = `<h2>Никого не выгнали</h2><div class="muted">${r?.rule === 'majority' ? 'Нет большинства.' : 'Ничья, мало голосов или больше «пропустить».'}</div>`;
    const votes = r && ph !== 'guessed' && ev?.cause !== 'kill' ? `<div class="card"><h3 style="margin-bottom:6px">Голоса</h3>${r.ballots.map(([a, t]) => `<div>${esc(pname(a))} → ${t === 'skip' ? 'пропустить' : t ? esc(pname(t)) : '<span class="muted">не успел</span>'}</div>`).join('')}</div>` : '';
    let extra = '';
    if (ph === 'guess') extra = g.guessing ? `<div class="card col"><h2>Угадай загадку</h2><div class="muted" style="font-size:13px">Угадаешь - самозванцы побеждают.</div><input id="gs" maxlength="80" placeholder="Что все рисовали?"><button class="pri" id="gsend">Ответить</button></div>` : `<div class="bigmsg" style="padding:12px">${esc(pname(g.guesser))} пытается угадать загадку…</div>`;
    if (ph === 'kill' && m?.role === 'imp' && m.alive) extra = `<div class="card col"><h2>Кого выбить?</h2>${g.players.filter((p) => p.alive && p.role !== 'imp').map((p) => `<button data-kill="${p.id}">${esc(p.name)}${Object.entries(g.picks || {}).filter(([, t]) => t === p.id).map(([a]) => ` <span class="muted">(${esc(pname(a))})</span>`).join('')}</button>`).join('')}</div>`;
    else if (ph === 'kill') extra = `<div class="bigmsg" style="padding:12px">Ночь. Самозванцы выбирают…</div>`;
    return `<div class="bigmsg">${msg}</div>${extra}${votes}`;
  }
  if (ph === 'end') return `<div class="bigmsg"><h2>${g.result.winner === 'crew' ? 'Художники победили' : 'Самозванцы победили'}</h2><button class="pri" id="res">Итоги и рисунки</button></div>`;
  return '';
}
function bottomHTML() {
  const g = S.g, m = me(), ph = g.phase;
  if (ph === 'role' && m?.alive && !g.ready) return `<div class="btnrow"><button class="pri" id="rdy">Готов рисовать</button></div>`;
  if (ph === 'draw' && m?.alive) return `<div class="tools"><div class="swatches">${PALETTE.map((c) => `<button class="sw ${!S.eraser && S.color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div>
    <div class="sizes">${SIZES.map((w, i) => `<button class="${S.size === i ? 'on' : ''}" data-s="${i}"><span class="d" style="width:${Math.max(4, w / 2.2)}px;height:${Math.max(4, w / 2.2)}px"></span></button>`).join('')}
      <button class="${S.eraser ? 'on' : ''}" id="er">Ластик</button><button id="undo">↶</button><button id="clear">Очистить</button>${g.peek ? `<button id="pk" ${g.peek.left ? '' : 'disabled'}>Подсмотреть ${g.peek.left}</button>` : ''}</div></div>`;
  if (ph === 'vote' && m?.alive) return `<div class="btnrow"><button class="${(S.voteSel ?? g.myVote) === 'skip' ? 'on' : ''}" id="skip">Пропустить</button>${g.myVote && g.myVote !== 'skip' ? `<button class="ghost" disabled>Голос: ${esc(pname(g.myVote))}</button>` : ''}</div>`;
  return '';
}

function renderGame() {
  const g = S.g, m = me();
  const unread = g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length;
  const role = g.phase === 'end' ? null : m?.role;
  const mineBanner = (g.phase === 'turns' && g.turn?.drawer === g.meId) || (g.phase === 'guess' && g.guessing) || (g.phase === 'kill' && m?.role === 'imp' && m.alive);
  $app.innerHTML = `<div class="game">
    <div class="top"><button class="sm ghost" id="back">←</button><span class="t">Раунд ${g.round + 1}${g.rounds ? '/' + g.rounds : ''}</span>
      ${g.infected ? `<span class="badge">заражённых: ${g.infected}</span>` : ''}
      <div class="grow"></div>${role ? `<span class="badge ${role}">${role === 'imp' ? 'Самозванец' : 'Художник'}</span>` : ''}${m && !m.alive && g.phase !== 'end' ? '<span class="badge">выбыл</span>' : ''}
      <button class="sm" id="chatb">Чат${unread ? ` (${unread})` : ''}</button></div>
    <div class="banner ${mineBanner ? 'mine' : ''}" id="bnr">${bannerText()}</div>
    <div class="players">${playersHTML()}</div>
    <div class="main">${mainHTML()}</div>
    ${bottomHTML() ? `<div class="bottom">${bottomHTML()}</div>` : ''}</div>
    ${S.drawer ? drawerHTML() : ''}`;
  bindGame();
}

function playersHTML() {
  const g = S.g;
  return g.players.map((p) => `<div class="pchip ${p.alive ? '' : 'dead'} ${g.turn?.drawer === p.id && g.phase === 'turns' ? 'cur' : ''}"><span class="tok" style="background:${pcolor(p.id)};width:16px;height:16px;font-size:10px">${esc(p.name[0] || '?')}</span>${esc(p.name)}${p.role === 'imp' && p.id !== g.meId ? ' <span class="badge imp">сам.</span>' : ''}${p.sent || p.ready || p.voted ? ' <span class="ok">✓</span>' : ''}${p.online || p.virtual ? '' : ' <span class="muted">офф</span>'}${amHost() && !p.online && !p.virtual && p.id !== g.meId && p.alive && g.phase !== 'end' ? ` <button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('');
}

function bindGame() {
  const g = S.g, q = (id) => document.getElementById(id);
  q('back').onclick = leave;
  q('chatb').onclick = () => { S.drawer = 'chat'; renderGame(); };
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => ask(`Исключить ${pname(b.dataset.k)}?`, () => send({ type: 'kick', id: b.dataset.k }))));
  if (q('psend')) {
    const sync = () => { S.promptDraft = { text: q('pt').value, twin: q('ptw')?.value || '', cat: q('pc')?.value || '' }; };
    ['pt', 'ptw', 'pc'].forEach((id) => q(id) && (q(id).oninput = sync));
    q('psend').onclick = () => { sync(); const d = S.promptDraft; if (!d.text.trim()) return toast('Напиши загадку', true); send({ type: 'prompt', ...d }); };
  }
  if (q('unseal')) q('unseal').onclick = () => { S.promptDraft = { ...g.mySub }; send({ type: 'unseal' }); };
  if (q('rdy')) q('rdy').onclick = () => send({ type: 'ready' });
  // свой рисунок
  const pad = q('pad');
  if (pad) {
    paint(pad, S.mine.strokes);
    bindPen(pad, (s, cont) => { S.mine.strokes.push(s); pushInk(S.mine.strokes.length - 1, [s]); if (cont) paint(pad, S.mine.strokes); }, () => ({ c: S.eraser ? '#ffffff' : S.color, w: SIZES[S.size] * (S.eraser ? 1.6 : 1) }));
  }
  document.querySelectorAll('.sw').forEach((b) => (b.onclick = () => { S.color = b.dataset.c; S.eraser = false; renderTools(); }));
  document.querySelectorAll('.sizes [data-s]').forEach((b) => (b.onclick = () => { S.size = +b.dataset.s; renderTools(); }));
  if (q('er')) q('er').onclick = () => { S.eraser = !S.eraser; renderTools(); };
  if (q('undo')) q('undo').onclick = () => { if (!S.mine.strokes.length) return; S.mine.strokes.pop(); paint(pad, S.mine.strokes); pushInk(S.mine.strokes.length, []); };
  if (q('clear')) q('clear').onclick = () => { if (!S.mine.strokes.length) return; ask('Стереть весь рисунок?', () => { S.mine.strokes = []; paint(q('pad'), []); pushInk(0, []); }); };
  if (q('pk')) q('pk').onclick = () => send({ type: 'peek' });
  // подсмотр: чужие рисунки на 3 секунды
  if (g.phase === 'draw' && g.peek && g.peek.until > Date.now() + S.off && me()?.alive) showPeek();
  // общий холст
  const sh = q('shared');
  if (sh) {
    paint(sh, sharedStrokes());
    if (S.live && g.phase === 'turns' && S.live.by === g.turn?.drawer) paint(sh, [{ c: g.inks?.[S.live.by], w: 9, p: S.live.p }], { keep: true });
    if (g.phase === 'turns' && g.turn?.drawer === g.meId) {
      let lastSent = 0;
      bindPen(sh, (s) => { send({ type: 'stroke', stroke: s }); }, () => ({ c: g.inks?.[g.meId] || '#2d2638', w: 9 }));
      const mv = sh.onpointermove;
      sh.onpointermove = (e) => { mv(e); if (S.pen && Date.now() - lastSent > 120) { lastSent = Date.now(); send({ type: 'live', p: S.pen.p }); } };
    }
  }
  paintTiles(g.drawings);
  // голосование
  if (g.phase === 'vote' && me()?.alive) {
    document.querySelectorAll('[data-v]').forEach((el) => {
      const id = el.dataset.v; if (id === g.meId || el.classList.contains('dead')) return;
      el.onclick = () => { S.voteSel = id; send({ type: 'vote', target: id }); renderGame(); };
    });
    if (q('skip')) q('skip').onclick = () => { S.voteSel = 'skip'; send({ type: 'vote', target: 'skip' }); renderGame(); };
  }
  document.querySelectorAll('[data-kill]').forEach((b) => (b.onclick = () => ask(`Выбить ${pname(b.dataset.kill)}?`, () => send({ type: 'kill', target: b.dataset.kill }))));
  if (q('gsend')) { const go = () => send({ type: 'guess', text: q('gs').value }); q('gsend').onclick = go; q('gs').onkeydown = (e) => e.key === 'Enter' && go(); }
  if (q('res')) q('res').onclick = showResult;
  if (S.drawer) bindDrawer();
}
function renderTools() { const b = document.querySelector('.bottom'); if (b) { b.innerHTML = bottomHTML(); bindGame(); } }

// отправка своего рисунка: start - с какого штриха заменить
function pushInk(start, tail) {
  const g = S.g;
  const msg = { type: 'ink', start, tail, round: g.round, game: g.game };
  if (S.ws?.readyState === 1) S.ws.send(JSON.stringify(msg)); else S.unsent = true;
}
function flushInk() { S.unsent = false; if (S.g?.phase === 'draw') pushInk(0, S.mine.strokes); }

let peekTimer = null;
function showPeek() {
  const g = S.g, ov = document.createElement('div');
  ov.className = 'peekov';
  ov.innerHTML = `<div style="color:#fff;text-align:center;margin-bottom:8px">Подсмотр</div><div class="gallery">${g.players.filter((p) => p.alive && p.id !== g.meId).map((p) => tileHTML(p.id)).join('')}</div>`;
  document.body.appendChild(ov);
  paintTiles(g.drawings, ov);
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => ov.remove(), Math.max(300, g.peek.until - (Date.now() + S.off)));
  ov.onclick = () => ov.remove();
}

function drawerHTML() {
  const g = S.g;
  return `<div class="drawer" id="dr"><div class="in"><div class="tabs"><button class="sm ${S.drawer === 'chat' ? 'on' : ''}" data-t="chat">Чат</button><button class="sm ${S.drawer === 'log' ? 'on' : ''}" data-t="log">Журнал</button><button class="sm ${S.drawer === 'rules' ? 'on' : ''}" data-t="rules">Правила</button><div class="grow"></div><button class="sm" id="dc">✕</button></div>
    <div class="body" id="db">${S.drawer === 'rules' ? RULES + `<p><b>${MODE_NAME[g.settings.mode]}.</b> ${MODE_TEXT[g.settings.mode]}</p>` : S.drawer === 'log' ? g.log.map((l) => `<div>${esc(l.text)}</div>`).join('') || '<span class="muted">Пусто</span>' : chatHTML(g.chat) || '<span class="muted">Пусто</span>'}</div>
    ${S.drawer === 'chat' ? '<div class="foot"><input id="ci" maxlength="200" placeholder="Сообщение"><button id="cs">➤</button></div>' : ''}</div></div>`;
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
  const roleName = (id) => (r.roles[id] === 'imp' ? (g.settings.mode === 'infect' ? (id === r.zero ? 'нулевой пациент' : 'заражён') : g.settings.mode === 'twins' ? 'близнец' : 'самозванец') : 'художник');
  const WHY = { vote: 'решило голосование', kill: 'решила ночь', guess: 'самозванец угадал загадку', survived: 'самозванец продержался 3 раунда', infected: 'заразили почти всех', left: 'кто-то вышел' };
  const rounds = (g.history || []).map((h, i) => {
    const ids = Object.keys(h.drawings || {}).filter((id) => (h.drawings[id] || []).length || h.alive?.[id]);
    return `<div class="round"><h3>Раунд ${i + 1}: ${esc(h.prompt)}${h.twin && h.twin !== h.prompt ? ` <span class="muted">/ близнец: ${esc(h.twin)}</span>` : ''}</h3>
      <div class="gallery">${h.mode === 'canvas' ? `<div class="tile" style="grid-column:1/-1"><div class="paper"><canvas data-h="${i}" data-all="1"></canvas></div></div>` : ids.map((id) => `<div class="tile"><div class="paper"><canvas data-h="${i}" data-hp="${id}"></canvas></div><div class="nm">${esc(pname(id))}${r.roles[id] === 'imp' ? ' <span class="badge imp">сам.</span>' : ''}</div></div>`).join('')}</div></div>`;
  }).join('');
  modal(`<div class="bd col"><h2>${r.winner === 'crew' ? 'Художники победили' : 'Самозванцы победили'}</h2><div class="muted">${WHY[r.why] || ''}</div>
    <table class="tbl">${g.players.map((p) => `<tr><td><span class="tok" style="background:${pcolor(p.id)}">${esc(p.name[0] || '?')}</span> ${esc(p.name)}${p.id === g.meId ? ' (ты)' : ''}</td><td><span class="badge ${r.roles[p.id] === 'imp' ? 'imp' : 'crew'}">${roleName(p.id)}</span></td><td>${p.alive ? '' : '✕'}</td></tr>`).join('')}</table>
    <div class="btnrow">${amHost() ? '<button class="pri" id="again">Ещё партию</button><button id="lob">В лобби</button>' : ''}<button class="ghost" id="cl">Закрыть</button></div>
    ${rounds}</div>`, (root, close) => {
    root.querySelector('#cl').onclick = close;
    if (root.querySelector('#again')) { root.querySelector('#again').onclick = () => { close(); send({ type: 'restart' }); }; root.querySelector('#lob').onclick = () => { close(); send({ type: 'toLobby' }); }; }
    root.querySelectorAll('canvas[data-h]').forEach((cv) => {
      const h = g.history[+cv.dataset.h];
      paint(cv, cv.dataset.all ? Object.values(h.drawings).flat() : h.drawings[cv.dataset.hp]);
    });
  });
}

// таймер: обновляем только цифры, чтобы не мешать рисовать
setInterval(() => {
  if (S.view !== 'room' || !S.g || S.g.phase === 'lobby') return;
  const el = document.getElementById('tmr'); const l = sleft();
  if (el && l != null) el.textContent = l;
  if (S.g.phase === 'draw' && S.g.letters) { /* буквы открываются с сервера при следующем обновлении */ }
}, 500);
window.addEventListener('resize', () => { if (S.view === 'room' && S.g && S.g.phase !== 'lobby' && !S.pen) render(); });

const params = new URLSearchParams(location.search);
const startCode = (params.get('room') || '').toUpperCase();
if (startCode) { if (params.get('key')) ls.set('clr_key_' + startCode, params.get('key')); joinFlow(startCode, { key: params.get('key') || '' }); } else renderHome();
