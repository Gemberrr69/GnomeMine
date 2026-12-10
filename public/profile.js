import { mountHeader } from './shared/header.js';
import { profile, signIn, signOut, saveProfile, saveMedia, mediaUrl, api, avatarUrl, onProfile } from './shared/profile.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const backParam = new URLSearchParams(location.search).get('back') || '';
const back = /^\/(?!\/)[^\s]*$/.test(backParam) ? backParam : '/';
const GAMES = { '/mine': 'в шахту', '/mono': 'в Monochrome', '/otsek': 'в Шлюз', '/color': 'в Colorist', '/izdatel': 'в Издателя', '/assoc': 'в Ассоциации', '/spy': 'в Шпиона', '/wave': 'в Шкалу', '/krai': 'в Хлебный край', '/kosti': 'в Лживые кости' };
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
  const top = back !== '/' ? `<div class="top"><a href="${esc(back)}">‹ ${esc(backName)}</a></div>` : '';
  if (viewId && (!me || me.id !== viewId)) {
    if (!other) { app.innerHTML = top + '<div class="card muted">Загружаю…</div>'; loadOther(); return; }
    if (other.error) { setBg(null); app.innerHTML = top + `<div class="card">${esc(other.error)}</div>`; return; }
    stats = other.stats; setBg(other.profile);
    app.innerHTML = top + meHTML(other.profile, false);
    bindOther();
    return;
  }
  setBg(me);
  app.innerHTML = top + (me ? meHTML(me, true) : guestHTML());
  me ? bindMe() : bindGuest();
  if (setOpen) fillSet();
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
const GAME_INFO = { mine: ['Гномья шахта', '#e2b25e'], mono: ['Monochrome', '#d9d6cf'], otsek: ['Шлюз', '#4aa3df'], color: ['Colorist', '#d4509b'], izdatel: ['Издатель', '#7bd88f'], assoc: ['Ассоциации', '#a28bc6'], spy: ['Шпион', '#c8463b'], wave: ['Шкала', '#f0b429'], krai: ['Хлебный край', '#c9a227'], kosti: ['Лживые кости', '#b8322a'] };
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_G = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
const pad2 = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const hueOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
let stats = null, pickedDay = null, setOpen = false, myFriends = null;

const avHTML = (p, cls) => p.av ? `<img class="${cls}" src="/api/avatar/${p.id}?v=${p.av}" alt="">` : `<span class="${cls}">${esc((p.nick[0] || '?').toUpperCase())}</span>`;
function relHTML(rel) {
  if (rel == null) return `<a class="relb" href="/profile?back=${encodeURIComponent(location.pathname + location.search)}">Войди, чтобы добавить в друзья</a>`;
  const t = { none: '＋ Добавить в друзья', out: '⏳ Заявка отправлена', in: '✓ Принять в друзья', friend: '✓ В друзьях' }[rel];
  return t ? `<button class="relb ${rel}" id="rel">${t}</button>` : '';
}
function meHTML(p, own) {
  const h = hueOf(p.id || p.nick), since = p.since ? new Date(p.since) : null;
  const bst = p.banner ? `background-image:url('${mediaUrl(p, 'banner', p.banner)}')` : `background:linear-gradient(120deg,hsl(${h} 45% 30%),hsl(${(h + 50) % 360} 55% 22%) 60%,hsl(${(h + 110) % 360} 40% 16%))`;
  const friends = own ? myFriends?.friends : other?.friends;
  return `<div class="hero">
      <div class="banner" style="${bst}">${own ? '<button class="gear" id="gear" aria-label="Настройки профиля" title="Настройки профиля">⚙</button>' : ''}</div>
      <div class="hbody">
        <div class="hleft">
          <div class="hrow">${avHTML(p, 'bigav')}
            <div class="hname"><div class="nick">${esc(p.nick)}</div>${since ? `<div class="muted">На сайте с ${since.getDate()} ${MONTHS_G[since.getMonth()]} ${since.getFullYear()}</div>` : ''}
              ${own ? '' : relHTML(other.rel)}</div></div>
          ${stats ? activityHTML() : '<div class="muted">Загружаю статистику…</div>'}
        </div>
        <div class="hright">${stats ? gamesHTML() : ''}</div>
      </div>
    </div>
    <div class="cols">
      <div class="colm">${showHTML(p, own)}</div>
      <div class="cols2">${friendsHTML(friends, own)}
        ${own ? '<button class="wide" id="share">🔗 Ссылка на профиль</button>' : ''}</div>
    </div>`;
}
function friendsHTML(list, own) {
  if (!list) return own ? '<div class="card muted">Загружаю друзей…</div>' : '';
  const inc = own ? myFriends.incoming.length : 0;
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">Друзья <span class="muted">${list.length}</span></h2>${own ? `<a class="lnk" href="/friends">${inc ? `Заявки: ${inc} · ` : ''}Найти</a>` : ''}</div>
    ${list.length ? `<div class="fgrid">${list.slice(0, 12).map((f) => `<a href="/profile?u=${f.id}" title="${esc(f.nick)}">${avHTML(f, 'fav')}<span>${esc(f.nick)}</span></a>`).join('')}</div>`
      : `<p class="muted" style="margin:8px 0 0">${own ? 'Пока никого. Найди друзей по нику или кинь им ссылку на профиль.' : 'Пока никого.'}</p>`}
    ${list.length > 12 ? `<a class="lnk" href="/friends">Все ${list.length}</a>` : ''}</div>`;
}
// ---------- витрина: до 6 картинок или GIF ----------
const SLOTS = ['s0', 's1', 's2', 's3', 's4', 's5'];
function showHTML(p, own) {
  const items = p.show || [];
  if (!items.length && !own) return '';
  const add = own && items.length < SLOTS.length ? `<label class="sadd btn" for="sfile"><span>＋</span>Добавить GIF или картинку</label>` : '';
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">Витрина</h2>${own ? `<span class="muted">${items.length}/${SLOTS.length}</span>` : ''}</div>
    <div class="show">${items.map(([slot, v]) => `<div class="si"><img src="${mediaUrl(p, slot, v)}" alt="" loading="lazy" data-full="${mediaUrl(p, slot, v)}">${own ? `<button class="sdel" data-del="${slot}" aria-label="Убрать">✕</button>` : ''}</div>`).join('')}</div>
    ${add}${own ? '<input type="file" id="sfile" accept="image/gif,image/*" hidden><div class="ok" id="sok"></div>' : ''}</div>`;
}
function bindShow(p, own) {
  document.querySelectorAll('.show img').forEach((im) => (im.onclick = () => overlay(`<img class="full" src="${im.dataset.full}" alt=""><button class="wide" id="fx" style="margin-top:8px">Закрыть</button>`, (ov, close) => { ov.querySelector('#fx').onclick = close; ov.onclick = (e) => { if (e.target === ov) close(); }; })));
  if (!own) return;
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
const mediaCard = (p, slot, title, hint) => `<div class="card"><h2>${title}</h2>
      ${p[slot] ? `<div class="prev ${slot}" style="background-image:url('${mediaUrl(p, slot, p[slot])}')"></div>` : ''}
      <div class="avbtns"><label class="btn" for="${slot}file">🖼 ${p[slot] ? 'Сменить' : 'Загрузить'}</label>${p[slot] ? `<button id="${slot}rm" class="danger">Убрать</button>` : ''}</div>
      <input type="file" id="${slot}file" accept="image/gif,image/*" hidden>
      <div class="muted" style="margin-top:8px">${hint}</div><div class="ok" id="${slot}ok"></div></div>`;
function settingsHTML(p) {
  return `<div class="card"><h2>Аватарка</h2>
      ${avatarUrl(p) ? `<img class="prev av" src="${avatarUrl(p)}" alt="">` : ''}
      <div class="avbtns"><label class="btn" for="file">📷 ${p.av ? 'Сменить' : 'Загрузить'}</label><button id="dr">✏️ Нарисовать</button>
        ${!p.av && clrStrokes() ? '<button id="fromclr">Взять из Colorist</button>' : ''}${p.av ? '<button id="rm" class="danger">Убрать</button>' : ''}</div>
      <input type="file" id="file" accept="image/*" hidden>
      <div class="muted" style="margin-top:8px">GIF ставится как есть (до 1 МБ), обрезается по центру.</div>
      <div class="ok" id="avok"></div></div>
    ${mediaCard(p, 'banner', 'Баннер', 'Полоса сверху профиля. Картинку можно обрезать рамкой, GIF ставится как есть (до 1,9 МБ).')}
    ${mediaCard(p, 'bg', 'Фон профиля', 'На всю страницу за карточками. Картинка или GIF до 1,9 МБ.')}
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
// цвет дня по времени в играх: каждые 15 минут краснее, от часа - самый красный.
// Дни до учёта времени (минут нет, но играл) - самый бледный.
function minsPerDay() {
  const m = new Map();
  for (const r of stats.rows) m.set(r[0], (m.get(r[0]) || 0) + (r[5] || 0));
  return m;
}
const level = (mins, any) => (mins >= 60 ? 5 : mins >= 45 ? 4 : mins >= 30 ? 3 : mins >= 15 ? 2 : mins > 0 || any ? 1 : 0);
// квадратики активности: C столбцов по 5 дней сверху вниз, слева самый старый день, справа внизу сегодня
const HEAT_ROWS = 5;
function heatHTML(days, C) {
  const end = new Date(); end.setHours(12, 0, 0, 0);
  let cells = '';
  const mins = minsPerDay();
  for (let i = C * HEAT_ROWS - 1; i >= 0; i--) {
    const d = new Date(end); d.setDate(end.getDate() - i);
    const k = dayKey(d);
    cells += `<i class="l${level(mins.get(k) || 0, days.get(k) > 0)}" data-d="${k}"></i>`;
  }
  return `<div class="heat"><div class="grid" style="grid-template-columns:repeat(${C},minmax(0,1fr));grid-template-rows:repeat(${HEAT_ROWS},auto);grid-auto-flow:column">${cells}</div><div class="htip" id="htip" hidden></div></div>`;
}
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} ч${m % 60 ? ` ${m % 60} мин` : ''}` : `${m} мин`);
// подсказка к дню: «3 партии | 1 ч 12 мин | 9 дек»
function dayTip(k) {
  const rows = stats.rows.filter((r) => r[0] === k), d = new Date(k + 'T12:00:00');
  const ago = Math.round((new Date().setHours(12, 0, 0, 0) - d.getTime()) / 864e5);
  const date = ago === 0 ? 'сегодня' : ago === 1 ? 'вчера' : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const games = rows.reduce((a, r) => a + r[3], 0), mins = rows.reduce((a, r) => a + (r[5] || 0), 0);
  return `${games} ${plural(games, 'партия', 'партии', 'партий')} | ${fmtMin(mins)} | ${date}`;
}
function donutHTML(parts, total, label) {
  const R = 52, C = 2 * Math.PI * R; let off = 0;
  const segs = parts.map(([g, n]) => { const len = (n / total) * C; const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${GAME_INFO[g][1]}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; return s; }).join('');
  return `<svg class="donut" viewBox="0 0 140 140" width="140" height="140"><circle r="${R}" cx="70" cy="70" fill="none" stroke="#2c2925" stroke-width="22"/>${segs}
    <text x="70" y="68" text-anchor="middle" class="dn1">${total}</text><text x="70" y="86" text-anchor="middle" class="dn2">${label}</text></svg>`;
}
// активность в шапке: квадратики последних дней и серия дней
function activityHTML() {
  pickedDay = null; // после перерисовки подсказка закрыта
  const days = perDay(), [cur, best] = streaks(days);
  const wide = innerWidth >= 900, phone = innerWidth <= 600;
  // на ПК справа «Во что играет» (460) и серия дней (~100)
  const room = wide ? Math.min(440, app.clientWidth - 460 - 24 - 40 - 110) : app.clientWidth - (phone ? 48 : 140);
  const C = Math.max(10, Math.min(20, Math.floor((room + 4) / (phone ? 22 : 24))));
  return `<div class="mini">${heatHTML(days, C)}
      <div class="streak" title="Лучшая серия: ${best}"><b>🔥 ${cur}</b><span>${plural(cur, 'день', 'дня', 'дней')} подряд</span></div></div>
    <div class="muted dtxt">Лучшая серия: ${best} ${plural(best, 'день', 'дня', 'дней')}</div>`;
}
// «Во что играет»: по 6 игр на странице (2 столбца x 3 строки), стрелки листают, справа кольцо
const G_PER = 6;
let gPage = 0;
function gamesHTML() {
  const tot = stats.total || {}, list = Object.keys(GAME_INFO).map((g) => [g, tot[g] || { rooms: 0, games: 0, wins: 0, mins: 0, days: 0 }]);
  const G = list.reduce((a, [, t]) => a + t.games, 0), Wn = list.reduce((a, [, t]) => a + t.wins, 0), Rm = list.reduce((a, [, t]) => a + t.rooms, 0), M = list.reduce((a, [, t]) => a + (t.mins || 0), 0);
  const byGames = G > 0;
  const parts = list.map(([g, t]) => [g, byGames ? t.games : t.rooms]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!parts.length) return '<div class="gempty muted">Во что играешь - появится после первой игры.</div>';
  const shown = list.filter(([, t]) => t.rooms || t.games).sort((a, b) => b[1].games - a[1].games || b[1].rooms - a[1].rooms);
  const pages = Math.ceil(shown.length / G_PER);
  gPage = Math.min(Math.max(0, gPage), pages - 1);
  const items = shown.slice(gPage * G_PER, (gPage + 1) * G_PER).map(([g, t]) => {
    const tip = `${t.games} ${plural(t.games, 'партия', 'партии', 'партий')}${t.games ? `, ${Math.round((t.wins / t.games) * 100)}% побед` : ''}${t.mins ? `, ${fmtMin(t.mins)}` : ''}`;
    return `<div class="gi" title="${esc(tip)}"><i style="background:${GAME_INFO[g][1]}"></i><b>${GAME_INFO[g][0]}</b><span>${byGames ? t.games : t.rooms}</span></div>`;
  }).join('');
  const nav = (d, ch) => (pages > 1 ? `<button class="gnav" data-gp="${d}" aria-label="${d < 0 ? 'Назад' : 'Дальше'}" ${(d < 0 ? gPage === 0 : gPage === pages - 1) ? 'disabled' : ''}>${ch}</button>` : '');
  return `<div class="games"><div class="gwrap"><div class="gh">Во что играет</div>
      <div class="gpage">${nav(-1, '‹')}<div class="glist">${items}</div>${nav(1, '›')}</div>
      <div class="muted gsum">${G} ${plural(G, 'партия', 'партии', 'партий')} · ${Wn} ${plural(Wn, 'победа', 'победы', 'побед')}${M ? ` · ${fmtMin(M)} в играх` : ''}</div></div>
    ${donutHTML(parts, byGames ? G : Rm, byGames ? plural(G, 'партия', 'партии', 'партий') : plural(Rm, 'комната', 'комнаты', 'комнат'))}</div>`;
}
const loading = {};
async function loadStats() {
  if (loading.s) return; loading.s = 1;
  try { stats = await api('/api/me/stats'); } catch { stats = { rows: [], total: {}, since: 0 }; }
  loading.s = 0; render();
}
async function loadFriends() {
  if (loading.f) return; loading.f = 1;
  try { myFriends = await api('/api/me/friends'); dispatchEvent(new CustomEvent('gg-friends', { detail: myFriends })); } catch { myFriends = { friends: [], incoming: [], outgoing: [], rooms: [] }; }
  loading.f = 0; render();
}
function hideTip() {
  pickedDay = null;
  document.querySelectorAll('.heat .pick').forEach((x) => x.classList.remove('pick'));
  const t = $('htip'); if (t) t.hidden = true;
}
let tipOff = false;
function bindStats() {
  document.querySelectorAll('.heat [data-d]').forEach((c) => (c.onclick = (e) => {
    e.stopPropagation();
    if (pickedDay === c.dataset.d) return hideTip();
    hideTip(); pickedDay = c.dataset.d; c.classList.add('pick');
    const t = $('htip'), box = c.closest('.heat');
    t.textContent = dayTip(pickedDay); t.hidden = false;
    // над квадратиком, но не за краями блока
    const x = c.offsetLeft + c.offsetWidth / 2 - t.offsetWidth / 2;
    t.style.left = Math.max(0, Math.min(box.clientWidth - t.offsetWidth, x)) + 'px';
    t.style.top = c.offsetTop - t.offsetHeight - 6 + 'px';
  }));
  // нажатие мимо квадратиков снимает выделение
  if (!tipOff) { tipOff = true; document.addEventListener('click', (e) => { if (pickedDay && !e.target.closest('.htip')) hideTip(); }); }
  document.querySelectorAll('[data-gp]').forEach((b) => (b.onclick = () => {
    gPage += +b.dataset.gp;
    const box = b.closest('.hright'); if (!box) return;
    box.innerHTML = gamesHTML(); bindStats();
  }));
}
function bindOther() {
  bindStats(); bindShow(other.profile, false);
  if ($('rel')) $('rel').onclick = async () => {
    const rel = other.rel;
    if ((rel === 'friend' || rel === 'out') && !confirm(rel === 'friend' ? 'Убрать из друзей?' : 'Отменить заявку?')) return;
    try { other.rel = (await api('/api/me/friends', { id: other.profile.id, op: rel === 'friend' || rel === 'out' ? 'remove' : 'add' })).rel; render(); }
    catch (err) { alert(err.message); }
  };
}
function bindMe() {
  $('gear').onclick = openSettings;
  if (stats) bindStats(); else loadStats();
  if (!myFriends) loadFriends();
  const me = profile();
  bindShow(me, true);
  $('share').onclick = async () => {
    const link = location.origin + '/profile?u=' + me.id;
    try { if (navigator.share) await navigator.share({ title: 'Профиль ' + me.nick, url: link }); else { await navigator.clipboard.writeText(link); $('share').textContent = '✓ Ссылка скопирована'; } }
    catch { try { await navigator.clipboard.writeText(link); $('share').textContent = '✓ Ссылка скопирована'; } catch { prompt('Ссылка на профиль', link); } }
  };
}
// ---------- окно настроек (⚙) ----------
function openSettings() {
  setOpen = true;
  overlay(`<div class="row" style="margin-bottom:12px"><h2 class="grow" style="margin:0;font-size:22px">Настройки профиля</h2><button id="setx" aria-label="Закрыть" style="width:44px;padding:0">✕</button></div><div id="set"></div>`, (ov, close) => {
    ov.classList.add('setov');
    const c = () => { setOpen = false; close(); };
    ov.querySelector('#setx').onclick = c; ov.onclick = (e) => { if (e.target === ov) c(); };
    fillSet();
  });
}
function closeSettings() { setOpen = false; document.querySelectorAll('.ov').forEach((x) => x.remove()); document.body.style.overflow = ''; }
function fillSet() {
  const el = $('set'), p = profile();
  if (!el || !p) return;
  el.innerHTML = settingsHTML(p); bindSet();
}
function bindSet() {
  const msg = (id, t, bad) => { const el = $(id); if (el) { el.textContent = t; el.style.color = bad ? '#e07b6b' : ''; } };
  for (const [slot, side] of [['banner', 1600], ['bg', 1920]]) {
    $(slot + 'file').onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try {
        // баннер (не GIF) сначала обрезаем рамкой; GIF идёт как есть, чтобы не пропала анимация
        let blob;
        if (slot === 'banner' && f.type !== 'image/gif') { blob = await bannerCropper(f); if (!blob) return; }
        else blob = await prepMedia(f, side);
        msg(slot + 'ok', 'Загружаю…');
        await saveMedia(slot, blob); render(); msg(slot + 'ok', 'Сохранено');
      } catch (err) { msg(slot + 'ok', err.message, true); }
    };
    if ($(slot + 'rm')) $(slot + 'rm').onclick = async () => { try { await saveMedia(slot, null); render(); } catch (err) { msg(slot + 'ok', err.message, true); } };
  }
  $('nf').onsubmit = async (e) => {
    e.preventDefault(); const nick = $('nk').value.trim(); if (!nick) return msg('nok', 'Ник не может быть пустым', true);
    try { await saveProfile({ nick }); render(); msg('nok', 'Сохранено'); } catch (err) { msg('nok', err.message, true); }
  };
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
  bindEyes($('set'));
  $('out').onclick = async () => { closeSettings(); await signOut(); mode = 'login'; stats = null; myFriends = null; render(); };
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

// обрезка баннера: картинка целиком, сверху рамка с пропорцией баннера (5:1); рамку двигают и тянут за углы
const BANNER_W = 1600, BANNER_H = 320, BANNER_K = BANNER_W / BANNER_H;
async function bannerCropper(file) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }).catch(() => null); }
  if (!img) throw new Error('Не получилось открыть картинку');
  const iw = img.width, ih = img.height;
  // показываем картинку уменьшенной копией на холсте
  const VW = Math.min(720, innerWidth - 44), k = Math.min(VW / iw, (innerHeight * 0.6) / ih, 1.5), dw = Math.round(iw * k), dh = Math.round(ih * k);
  return new Promise((done) => overlay(`<h2>Баннер</h2><p class="muted" style="margin:0 0 10px">Двигай рамку и тяни за углы, чтобы выбрать часть картинки.</p>
    <div class="bcrop" style="width:${dw}px;height:${dh}px"><canvas id="bcv" width="${dw}" height="${dh}"></canvas>
      <div class="bfr" id="bfr"><i data-c="nw"></i><i data-c="ne"></i><i data-c="sw"></i><i data-c="se"></i></div></div>
    <div class="row" style="margin-top:12px"><button class="grow" id="bcx">Отмена</button><button class="pri grow" id="bok">Сохранить</button></div>`, (ov, close) => {
    ov.classList.add('bcov');
    ov.querySelector('#bcv').getContext('2d').drawImage(img, 0, 0, dw, dh);
    const fr = ov.querySelector('#bfr');
    // рамка в пикселях показа: по умолчанию во всю ширину (или высоту) по центру
    let w = Math.min(dw, dh * BANNER_K), h = w / BANNER_K, x = (dw - w) / 2, y = (dh - h) / 2;
    const place = () => { fr.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; };
    place();
    let drag = null;
    fr.onpointerdown = (e) => {
      e.preventDefault(); fr.setPointerCapture(e.pointerId);
      drag = { c: e.target.dataset.c || null, sx: e.clientX, sy: e.clientY, x, y, w, h };
    };
    fr.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.c) { x = Math.max(0, Math.min(dw - w, drag.x + dx)); y = Math.max(0, Math.min(dh - h, drag.y + dy)); }
      else {
        // угол тянем, противоположный стоит на месте; пропорция сохраняется
        const right = drag.c.includes('e'), bottom = drag.c.includes('s');
        const ax = right ? drag.x : drag.x + drag.w, ay = bottom ? drag.y : drag.y + drag.h;
        let nw = Math.max(Math.abs((right ? drag.w + dx : drag.w - dx)), Math.abs((bottom ? drag.h + dy : drag.h - dy)) * BANNER_K, 60);
        const maxW = Math.min(right ? dw - ax : ax, (bottom ? dh - ay : ay) * BANNER_K);
        nw = Math.min(nw, maxW);
        w = nw; h = nw / BANNER_K; x = right ? ax : ax - w; y = bottom ? ay : ay - h;
      }
      place();
    };
    fr.onpointerup = fr.onpointercancel = () => { drag = null; };
    ov.querySelector('#bcx').onclick = () => { close(); done(null); };
    ov.querySelector('#bok').onclick = async () => {
      const sx = x / k, sy = y / k, sw = w / k, sh = h / k;
      const ow = Math.min(BANNER_W, Math.round(sw)), oh = Math.round(ow / BANNER_K);
      const cv = document.createElement('canvas'); cv.width = ow; cv.height = oh;
      const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(img, sx, sy, sw, sh, 0, 0, ow, oh);
      let b = await new Promise((ok) => cv.toBlob(ok, 'image/webp', 0.86));
      if (!b || b.type !== 'image/webp') b = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.86));
      close(); done(b);
    };
  }));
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
mountHeader();
render();
