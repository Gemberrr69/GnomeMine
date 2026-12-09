import { profile, signIn, signOut, saveProfile, saveMedia, mediaUrl, api, avatarUrl, onProfile } from './shared/profile.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const backParam = new URLSearchParams(location.search).get('back') || '';
const back = /^\/(?!\/)[^\s]*$/.test(backParam) ? backParam : '/';
const GAMES = { '/mine': 'в шахту', '/mono': 'в Monochrome', '/otsek': 'в Шлюз', '/color': 'в Colorist', '/izdatel': 'в Издателя', '/assoc': 'в Ассоциации' };
const backName = back === '/' ? 'К играм' : 'Назад ' + (GAMES[back.split('?')[0]] || '');

// рисованная аватарка в формате Colorist: штрихи {c, w, p:[x,y,...], e?} на листе 400x400
const AV = 400, AV_SIZES = [10, 20, 34], AV_POINTS = 3000, AV_STROKES = 200, OUT = 256;
const PALETTE = ['#3d3547', '#9a6b4f', '#a28bc6', '#d7869f', '#cf5c5c', '#e49a65', '#d9a93a', '#6f9b89', '#6896b4', '#8e8c96'];
const EXTRA = ['#18151c', '#b8b5c2', '#ffffff', '#f5d7bf', '#7cc6e8', '#8fd4a4', '#e03e45', '#ec7c30', '#f3d24b', '#4aa959', '#2e75c9', '#d4509b', '#8f242c', '#6b4128', '#2c633b', '#247c80', '#24417a', '#653b8c'];

let mode = 'login', busy = false;
// поле пароля с кнопкой «показать»
const pwField = (label, id, ac, extra = '') => `<label>${label}<span class="pw"><input id="${id}" type="password" autocomplete="${ac}" maxlength="100" ${extra}><button type="button" class="eye" data-eye="${id}" aria-label="Показать пароль">👁</button></span></label>`;
function bindEyes(root = document) {
  root.querySelectorAll('[data-eye]').forEach((b) => (b.onclick = () => {
    const show = document.getElementById(b.dataset.eye).type === 'password';
    // в форме все поля пароля открываются вместе, чтобы сверить повтор
    b.closest('form').querySelectorAll('.pw input').forEach((i) => (i.type = show ? 'text' : 'password'));
    b.closest('form').querySelectorAll('[data-eye]').forEach((x) => { x.classList.toggle('on', show); x.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль'); });
  }));
}

const viewId = (new URLSearchParams(location.search).get('u') || '').toLowerCase();
let other = null; // чужой профиль: { profile, stats } или { error }
function setBg(p) {
  // фон профиля на всю страницу (gif тоже), поверх затемнение, чтобы читался текст
  let el = document.getElementById('bgimg');
  if (!p || !p.bg) { if (el) el.remove(); document.body.classList.remove('withbg'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'bgimg'; document.body.prepend(el); }
  const u = mediaUrl(p, 'bg', p.bg);
  if (el.dataset.u !== u) { el.dataset.u = u; el.style.backgroundImage = `url("${u}")`; }
  document.body.classList.add('withbg');
}
function render() {
  const me = profile();
  const top = `<div class="top"><h1>Профиль</h1><a href="${esc(back)}">${esc(backName)} ›</a></div>`;
  if (viewId && (!me || me.id !== viewId)) {
    if (!other) { app.innerHTML = top + '<div class="card muted">Загружаю…</div>'; loadOther(); return; }
    if (other.error) { setBg(null); app.innerHTML = top + `<div class="card">${esc(other.error)}</div>`; return; }
    stats = other.stats; setBg(other.profile);
    app.innerHTML = top + meHTML(other.profile, false);
    bindStats(); bindShow(other.profile, false);
    return;
  }
  setBg(me);
  app.innerHTML = top + (me ? meHTML(me, true) : guestHTML());
  me ? bindMe() : bindGuest();
}
async function loadOther() {
  try { other = await api('/api/user/' + encodeURIComponent(viewId)); } catch (e) { other = { error: e.message }; }
  render();
}

// ---------- вход и регистрация ----------
function guestHTML() {
  const reg = mode === 'reg';
  return `<div class="card">
    <div class="tabs"><button id="tl" class="${reg ? '' : 'on'}">Вход</button><button id="tr" class="${reg ? 'on' : ''}">Регистрация</button></div>
    <form id="f" autocomplete="on">
      <label>Логин<input id="lg" name="username" autocomplete="username" maxlength="20" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
      ${pwField('Пароль', 'pw', reg ? 'new-password' : 'current-password', 'name="password" required')}
      ${reg ? pwField('Повтори пароль', 'pw2', 'new-password', 'required') : ''}
      ${reg ? '<label>Ник в играх<input id="nk" maxlength="18" placeholder="Можно потом поменять"></label>' : ''}
      <div class="err" id="er"></div>
      <button class="pri wide" type="submit">${reg ? 'Зарегистрироваться' : 'Войти'}</button>
    </form></div>
    <p class="muted">${reg ? 'Логин нужен только для входа, его никто не видит. Пароль от 4 символов, восстановить его нельзя: запиши.' : 'Войди, и все игры сами подставят твой ник и аватарку на любом устройстве. Без входа можно играть гостем, как раньше.'}</p>`;
}
function bindGuest() {
  $('tl').onclick = () => { mode = 'login'; render(); };
  $('tr').onclick = () => { mode = 'reg'; render(); };
  bindEyes();
  $('f').onsubmit = async (e) => {
    e.preventDefault(); if (busy) return;
    const login = $('lg').value.trim(), pass = $('pw').value;
    if (mode === 'reg' && pass.length < 4) { $('er').textContent = 'Пароль: от 4 символов'; return; }
    if (mode === 'reg' && pass !== $('pw2').value) { $('er').textContent = 'Пароли не совпадают'; return; }
    busy = true; $('er').textContent = '';
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      // ник из гостевого ключа, если не ввёл
      const guest = (() => { try { return localStorage.getItem('gm_name') || localStorage.getItem('clr_name') || localStorage.getItem('asc_name') || ''; } catch { return ''; } })();
      await signIn(mode === 'reg' ? 'register' : 'login', login, pass, mode === 'reg' ? ($('nk').value.trim() || guest || login) : undefined);
      busy = false; render();
    } catch (err) { busy = false; btn.disabled = false; $('er').textContent = err.message; }
  };
}

// ---------- свой профиль ----------
function clrStrokes() { try { const a = JSON.parse(localStorage.getItem('clr_avatar') || 'null'); return Array.isArray(a) && a.length ? a : null; } catch { return null; } }
const GAME_INFO = { mine: ['Гномья шахта', '#e2b25e'], mono: ['Monochrome', '#d9d6cf'], otsek: ['Шлюз', '#4aa3df'], color: ['Colorist', '#d4509b'], izdatel: ['Издатель', '#7bd88f'], assoc: ['Ассоциации', '#a28bc6'] };
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_G = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
const pad2 = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const hueOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
let stats = null, showSet = false, pickedDay = null;

function meHTML(p, own) {
  const u = avatarUrl(p), h = hueOf(p.id || p.nick);
  const since = p.since ? new Date(p.since) : null;
  return `<div class="hero">
      <div class="banner" style="background:linear-gradient(120deg,hsl(${h} 45% 30%),hsl(${(h + 50) % 360} 55% 22%) 60%,hsl(${(h + 110) % 360} 40% 16%))">
        ${own ? `<button class="gear ${showSet ? 'on' : ''}" id="gear" aria-label="Настройки профиля">⚙</button>` : ''}</div>
      <div class="hrow">${u ? `<img class="bigav" src="${u}" alt="">` : `<span class="bigav">${esc((p.nick[0] || '?').toUpperCase())}</span>`}
        <div class="hname"><div class="nick">${esc(p.nick)}</div>${since ? `<div class="muted">На сайте с ${since.getDate()} ${MONTHS_G[since.getMonth()]} ${since.getFullYear()}</div>` : ''}</div></div>
    </div>
    ${own ? `<div id="set" ${showSet ? '' : 'hidden'}>${settingsHTML(p)}</div>` : ''}
    ${p.show?.length ? showHTML(p, own) : ''}
    <div id="stats">${stats ? statsHTML() : '<div class="card muted">Загружаю статистику…</div>'}</div>
    ${p.show?.length ? '' : showHTML(p, own)}
    ${own ? `<div class="row" style="gap:8px">${showSet ? '' : '<button class="grow" id="openset">⚙ Настройки</button>'}<button class="grow" id="share">🔗 Ссылка на профиль</button></div>` : ''}`;
}
// ---------- витрина: до 6 картинок или GIF ----------
const SLOTS = ['s0', 's1', 's2', 's3', 's4', 's5'];
function showHTML(p, own) {
  const items = p.show || [];
  if (!items.length && !own) return '';
  const add = own && items.length < SLOTS.length ? `<button class="sadd" id="sadd"><span>＋</span>Добавить GIF или картинку</button>` : '';
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">Витрина</h2>${own ? `<span class="muted">${items.length}/${SLOTS.length}</span>` : ''}</div>
    <div class="show">${items.map(([slot, v]) => `<div class="si"><img src="${mediaUrl(p, slot, v)}" alt="" loading="lazy" data-full="${mediaUrl(p, slot, v)}">${own ? `<button class="sdel" data-del="${slot}" aria-label="Убрать">✕</button>` : ''}</div>`).join('')}</div>
    ${add}${own ? '<input type="file" id="sfile" accept="image/gif,image/*" hidden><div class="ok" id="sok"></div>' : ''}</div>`;
}
function bindShow(p, own) {
  document.querySelectorAll('.show img').forEach((im) => (im.onclick = () => overlay(`<img class="full" src="${im.dataset.full}" alt=""><button class="wide" id="fx" style="margin-top:8px">Закрыть</button>`, (ov, close) => { ov.querySelector('#fx').onclick = close; ov.onclick = (e) => e.target === ov && close(); })));
  if (!own) return;
  if ($('sadd')) { $('sadd').onclick = () => $('sfile').click(); }
  if ($('sfile')) $('sfile').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const used = new Set((p.show || []).map((x) => x[0])), slot = SLOTS.find((x) => !used.has(x));
    if (!slot) return;
    $('sok').textContent = 'Загружаю…'; $('sok').style.color = '';
    try { await saveMedia(slot, await prepMedia(f, 900)); render(); }
    catch (err) { $('sok').textContent = err.message; $('sok').style.color = '#e07b6b'; }
  };
  document.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!confirm('Убрать из витрины?')) return;
    try { await saveMedia(b.dataset.del, null); render(); } catch (err) { alert(err.message); }
  }));
}
// картинку уменьшаем на клиенте (webp, иначе jpeg), GIF идёт как есть, чтобы не пропала анимация
const MEDIA_MAX = 1900000;
async function prepMedia(file, side) {
  if (file.type === 'image/gif') { if (file.size > MEDIA_MAX) throw new Error('GIF больше 1,9 МБ, возьми поменьше'); return file; }
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }).catch(() => null); }
  if (!img) throw new Error('Не получилось открыть картинку');
  const k = Math.min(1, side / Math.max(img.width, img.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, cv.width, cv.height);
  let b = await new Promise((ok) => cv.toBlob(ok, 'image/webp', 0.85));
  if (!b || b.type !== 'image/webp') b = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
  if (b.size > MEDIA_MAX) throw new Error('Картинка слишком большая');
  return b;
}
function settingsHTML(p) {
  return `<div class="card"><h2>Аватарка</h2>
      <div class="avbtns"><button id="up">📷 Загрузить</button><button id="dr">✏️ Нарисовать</button>
        ${!p.av && clrStrokes() ? '<button id="fromclr">Взять из Colorist</button>' : ''}${p.av ? '<button id="rm" class="danger">Убрать</button>' : ''}</div>
      <input type="file" id="file" accept="image/*" hidden>
      <div class="muted" style="margin-top:8px">GIF ставится как есть (до 1 МБ), обрезается по центру.</div>
      <div class="ok" id="avok"></div></div>
    <div class="card"><h2>Фон профиля</h2>
      <div class="avbtns"><button id="bgup">🖼 ${p.bg ? 'Сменить' : 'Загрузить'}</button>${p.bg ? '<button id="bgrm" class="danger">Убрать</button>' : ''}</div>
      <input type="file" id="bgfile" accept="image/gif,image/*" hidden>
      <div class="muted" style="margin-top:8px">Картинка или GIF до 1,9 МБ, видно всем, кто откроет твой профиль.</div>
      <div class="ok" id="bgok"></div></div>
    <div class="card"><h2>Ник в играх</h2>
      <form id="nf" class="row"><input id="nk" class="grow" maxlength="18" value="${esc(p.nick)}" style="margin:0;flex:1 1 160px"><button class="pri" type="submit">Сохранить</button></form>
      <div class="ok" id="nok"></div><div class="muted" style="margin-top:6px">Логин для входа: ${esc(p.login)}</div></div>
    <div class="card"><details><summary>Сменить пароль</summary>
      <form id="pf" style="margin-top:8px"><input type="text" name="username" autocomplete="username" value="${esc(p.login)}" hidden>
        ${pwField('Старый пароль', 'po', 'current-password')}
        ${pwField('Новый пароль', 'pn', 'new-password')}
        ${pwField('Повтори новый', 'pn2', 'new-password')}
        <div class="err" id="per"></div><button type="submit" class="wide">Сменить</button></form></details></div>
    <button class="wide" id="out">Выйти</button>
    <p class="muted">После выхода игры запомнят последний ник, можно играть гостем.</p>`;
}

// ---------- статистика ----------
function perDay() {
  const m = new Map();
  for (const [d, , rooms, games] of stats.rows) m.set(d, (m.get(d) || 0) + rooms + games);
  return m;
}
function streaks(days) {
  // текущий: подряд до сегодня (если сегодня ещё не играл - до вчера), лучший: самая длинная серия
  const d = new Date(); let cur = 0;
  if (!days.get(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.get(dayKey(d))) { cur++; d.setDate(d.getDate() - 1); }
  let best = 0, run = 0, prev = null;
  for (const k of [...days.keys()].sort()) {
    const t = Date.parse(k + 'T12:00:00Z');
    run = prev != null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = t;
  }
  return [cur, Math.max(best, cur)];
}
const level = (n) => (n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4);
function heatHTML(days) {
  const W = Math.max(14, Math.min(40, Math.floor((Math.min(app.clientWidth, 720) - 40) / 17) + 1));
  const end = new Date(); end.setHours(12, 0, 0, 0);
  const start = new Date(end); start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - (W - 1) * 7); // понедельник W недель назад
  let cols = '', months = '', lastM = -1;
  for (let w = 0; w < W; w++) {
    let cells = '';
    for (let r = 0; r < 7; r++) {
      const d = new Date(start); d.setDate(start.getDate() + w * 7 + r);
      if (r === 0 && d.getMonth() !== lastM) { lastM = d.getMonth(); months += `<span style="grid-column:${w + 1}">${MONTHS[lastM]}</span>`; }
      if (d > end) { cells += '<i class="fut"></i>'; continue; }
      const k = dayKey(d), n = days.get(k) || 0;
      cells += `<i class="l${level(n)} ${k === pickedDay ? 'pick' : ''}" data-d="${k}"></i>`;
    }
    cols += `<div class="wk">${cells}</div>`;
  }
  return `<div class="heat"><div class="dn"><span></span><span>пн</span><span></span><span>ср</span><span></span><span>пт</span><span></span></div>
    <div class="hw"><div class="mo" style="grid-template-columns:repeat(${W},14px)">${months}</div><div class="grid">${cols}</div></div></div>`;
}
function dayText(k) {
  const rows = stats.rows.filter((r) => r[0] === k);
  const d = new Date(k + 'T12:00:00');
  const head = `${d.getDate()} ${MONTHS_G[d.getMonth()]}`;
  if (!rows.length) return `${head}: не играл`;
  const games = rows.reduce((a, r) => a + r[3], 0), rooms = rows.reduce((a, r) => a + r[2], 0);
  return `${head}: ${games ? `${games} ${plural(games, 'партия', 'партии', 'партий')}` : `${rooms} ${plural(rooms, 'комната', 'комнаты', 'комнат')}`} · ${rows.map((r) => GAME_INFO[r[1]]?.[0] || r[1]).join(', ')}`;
}
function donutHTML(parts, total, label) {
  const R = 52, C = 2 * Math.PI * R; let off = 0;
  const segs = parts.map(([g, n]) => { const len = (n / total) * C; const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${GAME_INFO[g][1]}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; return s; }).join('');
  return `<svg class="donut" viewBox="0 0 140 140" width="140" height="140"><circle r="${R}" cx="70" cy="70" fill="none" stroke="#2c2925" stroke-width="22"/>${segs}
    <text x="70" y="68" text-anchor="middle" class="dn1">${total}</text><text x="70" y="86" text-anchor="middle" class="dn2">${label}</text></svg>`;
}
function statsHTML() {
  const days = perDay(), [cur, best] = streaks(days);
  const tot = stats.total || {}, list = Object.keys(GAME_INFO).map((g) => [g, tot[g] || { rooms: 0, games: 0, wins: 0, days: 0 }]);
  const G = list.reduce((a, [, t]) => a + t.games, 0), Wn = list.reduce((a, [, t]) => a + t.wins, 0), Rm = list.reduce((a, [, t]) => a + t.rooms, 0);
  const active = new Set(stats.rows.map((r) => r[0])).size;
  const byGames = G > 0;
  const parts = list.map(([g, t]) => [g, byGames ? t.games : t.rooms]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const year = [...days.entries()].filter(([k]) => Date.parse(k) > Date.now() - 365 * 864e5).reduce((a, [, n]) => a + n, 0);
  return `<div class="tiles">
      <div class="tile"><b class="fire">🔥 ${cur}</b><span>${plural(cur, 'день', 'дня', 'дней')} подряд</span></div>
      <div class="tile"><b>🏆 ${best}</b><span>лучшая серия</span></div>
      <div class="tile"><b>📅 ${active}</b><span>${plural(active, 'день', 'дня', 'дней')} с игрой</span></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Активность</h2><span class="muted">${year} за год</span></div>
      ${heatHTML(days)}
      <div class="row hfoot"><span class="muted grow" id="dtxt">${pickedDay ? esc(dayText(pickedDay)) : 'Нажми на квадратик, чтобы увидеть день'}</span>
        <span class="legend">меньше <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> больше</span></div></div>
    <div class="card"><h2>Во что играешь</h2>
      ${parts.length ? `<div class="games">${donutHTML(parts, byGames ? G : Rm, byGames ? plural(G, 'партия', 'партии', 'партий') : plural(Rm, 'комната', 'комнаты', 'комнат'))}
        <div class="glist">${list.filter(([, t]) => t.rooms || t.games).sort((a, b) => b[1].games - a[1].games || b[1].rooms - a[1].rooms).map(([g, t]) => `<div class="gi"><i style="background:${GAME_INFO[g][1]}"></i><b>${GAME_INFO[g][0]}</b>
          <span>${t.games} ${plural(t.games, 'партия', 'партии', 'партий')}${t.games ? ` · ${Math.round((t.wins / t.games) * 100)}% побед` : ''}</span></div>`).join('')}</div></div>
        <div class="sums"><div><b>${G}</b><span>партий</span></div><div><b>${Wn}</b><span>побед${G ? ` (${Math.round((Wn / G) * 100)}%)` : ''}</span></div><div><b>${Rm}</b><span>комнат</span></div></div>`
      : '<p class="muted" style="margin:0">Пока пусто. Зайди в любую игру, и здесь появится статистика.</p>'}</div>`;
}
async function loadStats() {
  try { stats = await api('/api/me/stats'); } catch { stats = { rows: [], total: {}, since: 0 }; }
  const el = $('stats'); if (el) { el.innerHTML = statsHTML(); bindStats(); }
}
function bindStats() {
  document.querySelectorAll('.heat [data-d]').forEach((c) => (c.onclick = () => {
    pickedDay = c.dataset.d;
    document.querySelectorAll('.heat .pick').forEach((x) => x.classList.remove('pick')); c.classList.add('pick');
    $('dtxt').textContent = dayText(pickedDay);
  }));
}
function bindMe() {
  const toggle = () => { showSet = !showSet; render(); if (showSet) $('set').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  $('gear').onclick = toggle; if ($('openset')) $('openset').onclick = toggle;
  if (stats) bindStats(); else loadStats();
  const me = profile();
  bindShow(me, true);
  $('share').onclick = async () => {
    const link = location.origin + '/profile?u=' + me.id;
    try { if (navigator.share) await navigator.share({ title: 'Профиль ' + me.nick, url: link }); else { await navigator.clipboard.writeText(link); $('share').textContent = '✓ Ссылка скопирована'; } }
    catch { try { await navigator.clipboard.writeText(link); $('share').textContent = '✓ Ссылка скопирована'; } catch { prompt('Ссылка на профиль', link); } }
  };
  if (!showSet) return;
  $('bgup').onclick = () => $('bgfile').click();
  $('bgfile').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    $('bgok').textContent = 'Загружаю…'; $('bgok').style.color = '';
    try { await saveMedia('bg', await prepMedia(f, 1920)); render(); } catch (err) { $('bgok').textContent = err.message; $('bgok').style.color = '#e07b6b'; }
  };
  if ($('bgrm')) $('bgrm').onclick = async () => { try { await saveMedia('bg', null); render(); } catch (err) { $('bgok').textContent = err.message; } };
  const msg = (id, t, bad) => { const el = $(id); el.textContent = t; el.style.color = bad ? '#e07b6b' : ''; };
  $('nf').onsubmit = async (e) => {
    e.preventDefault(); const nick = $('nk').value.trim(); if (!nick) return msg('nok', 'Ник не может быть пустым', true);
    try { await saveProfile({ nick }); render(); msg('nok', 'Сохранено'); } catch (err) { msg('nok', err.message, true); }
  };
  $('up').onclick = () => $('file').click();
  $('file').onchange = (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.type !== 'image/gif') return cropper(f);
    // GIF: без обрезки на холсте (иначе пропадёт анимация), в кружке обрежется по центру
    if (f.size > 1000000) { msg('avok', 'GIF больше 1 МБ, возьми поменьше', true); return; }
    const rd = new FileReader();
    rd.onload = async () => { try { await saveProfile({ avatar: rd.result }); render(); msg('avok', 'Аватарка сохранена'); } catch (err) { msg('avok', err.message, true); } };
    rd.readAsDataURL(f);
  };
  $('dr').onclick = async () => {
    let strokes = [];
    try { strokes = (await api('/api/me?strokes=1')).strokes || []; } catch {}
    drawEditor(strokes);
  };
  if ($('fromclr')) $('fromclr').onclick = () => saveDrawn(clrStrokes());
  if ($('rm')) $('rm').onclick = async () => { if (!confirm('Убрать аватарку?')) return; try { await saveProfile({ avatar: null }); render(); } catch (err) { msg('avok', err.message, true); } };
  $('pf').onsubmit = async (e) => {
    e.preventDefault();
    if ($('pn').value !== $('pn2').value) { $('per').style.color = ''; $('per').textContent = 'Пароли не совпадают'; return; }
    try { await api('/api/me/password', { old: $('po').value, password: $('pn').value }); $('per').style.color = '#7bd88f'; $('per').textContent = 'Пароль сменён, на других устройствах нужно войти заново'; $('po').value = $('pn').value = $('pn2').value = ''; }
    catch (err) { $('per').style.color = ''; $('per').textContent = err.message; }
  };
  bindEyes();
  $('out').onclick = async () => { await signOut(); mode = 'login'; stats = null; showSet = false; render(); };
}

// ---------- картинка: квадрат 256x256, webp (или jpeg, если браузер не умеет webp) ----------
function exportCanvas(cv) {
  let url = cv.toDataURL('image/webp', 0.86);
  if (!url.startsWith('data:image/webp')) url = cv.toDataURL('image/jpeg', 0.86);
  return url;
}
async function upload(cv, strokes) {
  const ok = $('avok');
  try { await saveProfile({ avatar: exportCanvas(cv), strokes: strokes || null }); render(); $('avok').textContent = 'Аватарка сохранена'; }
  catch (err) { if (ok) { ok.textContent = err.message; ok.style.color = '#e07b6b'; } }
}
function overlay(html, bind) {
  const ov = document.createElement('div'); ov.className = 'ov'; ov.innerHTML = `<div class="dlg">${html}</div>`;
  document.body.appendChild(ov); document.body.style.overflow = 'hidden';
  const close = () => { ov.remove(); document.body.style.overflow = ''; };
  bind(ov, close);
}

// обрезка загруженной картинки: тянуть пальцем, приближать ползунком
async function cropper(file) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }).catch(() => null); }
  if (!img) { $('avok').textContent = 'Не получилось открыть картинку'; return; }
  const iw = img.width, ih = img.height, S = 512;
  let zoom = 1, cx = iw / 2, cy = ih / 2; // центр кадра в координатах картинки
  overlay(`<h2>Аватарка</h2><div class="crop"><canvas id="cc" width="${S}" height="${S}"></canvas></div>
    <label>Приблизить<input type="range" id="zm" min="1" max="4" step="0.01" value="1"></label>
    <p class="muted" style="margin:0 0 10px">Двигай картинку пальцем.</p>
    <div class="row"><button class="grow" id="cx">Отмена</button><button class="pri grow" id="cok">Сохранить</button></div>`, (ov, close) => {
    const cv = ov.querySelector('#cc'), ctx = cv.getContext('2d');
    const side = () => Math.min(iw, ih) / zoom; // сторона кадра в пикселях картинки
    const clamp = () => { const h = side() / 2; cx = Math.max(h, Math.min(iw - h, cx)); cy = Math.max(h, Math.min(ih - h, cy)); };
    const draw = (c = ctx, n = S) => { clamp(); const sd = side(); c.fillStyle = '#fff'; c.fillRect(0, 0, n, n); c.imageSmoothingQuality = 'high'; c.drawImage(img, cx - sd / 2, cy - sd / 2, sd, sd, 0, 0, n, n); };
    draw();
    ov.querySelector('#zm').oninput = (e) => { zoom = +e.target.value; draw(); };
    let drag = null;
    cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY]; };
    cv.onpointermove = (e) => {
      if (!drag) return;
      const k = side() / cv.getBoundingClientRect().width;
      cx -= (e.clientX - drag[0]) * k; cy -= (e.clientY - drag[1]) * k; drag = [e.clientX, e.clientY]; draw();
    };
    cv.onpointerup = cv.onpointercancel = () => { drag = null; };
    ov.querySelector('#cx').onclick = close;
    ov.querySelector('#cok').onclick = () => {
      const out = document.createElement('canvas'); out.width = out.height = OUT;
      draw(out.getContext('2d'), OUT); close(); upload(out, null);
    };
  });
}

// ---------- рисовалка ----------
function strokeOn(ctx, s) {
  const p = s.p; if (!p || p.length < 2) return;
  const c = s.e ? '#ffffff' : s.c;
  ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = s.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (p.length === 2) { ctx.beginPath(); ctx.arc(p[0], p[1], s.w / 2, 0, 7); ctx.fill(); return; }
  ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.stroke();
}
function paintAll(ctx, strokes) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, AV, AV); for (const s of strokes || []) strokeOn(ctx, s); }
function saveDrawn(strokes) {
  const big = document.createElement('canvas'); big.width = big.height = AV; paintAll(big.getContext('2d'), strokes);
  const out = document.createElement('canvas'); out.width = out.height = OUT;
  const x = out.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(big, 0, 0, OUT, OUT);
  upload(out, strokes);
}
function drawEditor(start) {
  let strokes = (start || []).slice(), color = PALETTE[0], size = 1, eraser = false, pen = null;
  const pts = () => strokes.reduce((a, s) => a + s.p.length / 2, 0);
  overlay(`<h2>Нарисуй аватарку</h2><div class="pad"><canvas id="pc" width="${AV}" height="${AV}"></canvas></div>
    <div class="sws" id="sw"></div><div class="tools" id="tl"></div>
    <div class="muted" id="pn" style="text-align:center;margin-bottom:8px"></div>
    <div class="row"><button class="grow" id="px">Отмена</button><button class="pri grow" id="pok">Сохранить</button></div>`, (ov, close) => {
    const cv = ov.querySelector('#pc'), ctx = cv.getContext('2d');
    const repaint = () => { paintAll(ctx, strokes); ov.querySelector('#pn').textContent = `Точек: ${pts()}/${AV_POINTS}`; };
    const tools = () => {
      ov.querySelector('#sw').innerHTML = [...PALETTE, ...EXTRA].map((c) => `<button class="sw ${!eraser && color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('');
      ov.querySelector('#tl').innerHTML = AV_SIZES.map((w, i) => `<button class="${size === i ? 'on' : ''}" data-s="${i}"><span class="d" style="width:${6 + i * 6}px;height:${6 + i * 6}px"></span></button>`).join('') +
        `<button class="${eraser ? 'on' : ''}" id="pe">Ластик</button><button id="pu">↶</button><button id="pcl">Очистить</button>`;
      ov.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { color = b.dataset.c; eraser = false; tools(); }));
      ov.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { size = +b.dataset.s; tools(); }));
      ov.querySelector('#pe').onclick = () => { eraser = !eraser; tools(); };
      ov.querySelector('#pu').onclick = () => { strokes.pop(); repaint(); };
      ov.querySelector('#pcl').onclick = () => { strokes = []; repaint(); };
    };
    tools(); repaint();
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * AV), Math.round((e.clientY - r.top) / r.height * AV)]; };
    cv.onpointerdown = (e) => {
      e.preventDefault(); cv.setPointerCapture(e.pointerId);
      pen = { c: color, w: AV_SIZES[size] * (eraser ? 1.6 : 1), p: pos(e), ...(eraser ? { e: 1 } : {}) };
      strokeOn(ctx, pen);
    };
    cv.onpointermove = (e) => {
      if (!pen) return;
      const [x, y] = pos(e), p = pen.p;
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 3) return;
      p.push(Math.max(0, Math.min(AV, x)), Math.max(0, Math.min(AV, y)));
      strokeOn(ctx, { ...pen, p: p.slice(-4) });
    };
    cv.onpointerup = cv.onpointercancel = () => {
      if (!pen) return; const s = pen; pen = null;
      if (strokes.length >= AV_STROKES || pts() + s.p.length / 2 > AV_POINTS) { ov.querySelector('#pn').textContent = 'Слишком подробно'; return repaint(); }
      strokes.push(s); repaint();
    };
    ov.querySelector('#px').onclick = close;
    ov.querySelector('#pok').onclick = () => { close(); if (strokes.length) saveDrawn(strokes); };
  });
}

onProfile(() => { if (!document.querySelector('.ov')) render(); });
render();
