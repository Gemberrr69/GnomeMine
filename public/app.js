import { profile, nickFor, mountName, onProfile, entered, played, friendsToggle, withFriends, authHeaders } from './shared/profile.js';
import { keepAlive, getJSON } from './shared/net.js';
import { accJoin, pAv, playerMenus, profileItemsHTML, wireProfileItems } from './shared/players.js';
import { CARDS, TOOLS, TOOL_NAME, validPlacements, parseKey, key, GOAL_POS, goalPos, portalMask as portalMaskAt, CONN_OF, openOf } from './shared/rules.js';
import { cardSVG, cardTitle } from './cards.js';
import { icon } from './icons.js';
import { sfx, soundOn, setSound, unlock } from './sound.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};
const I = (name, size = 18, opts = {}) => { try { return icon(name, size, opts) || ''; } catch { return ''; } };
const ZMIN = 0.4, ZMAX = 2.4;
const clampZ = (z) => Math.max(ZMIN, Math.min(ZMAX, z));
const WIDE = () => window.innerWidth >= 1000;
const CW = 52, CH = 78;
// режим «Глубины»: квадратные карты, поворот на 90°
const sq = (g = S.g) => (g?.settings?.mode || 'classic') === 'deep';
const modeOf = (g = S.g) => g?.settings?.mode || 'classic';
// «Глубины» во время раунда: без журнала ходов, без счётчиков карт и меток авторов
const noLog = (g = S.g) => modeOf(g) === 'deep' && g?.phase === 'playing';
const chOf = (g = S.g) => (sq(g) ? CW : CH);
const rotStep = () => (sq() ? 1 : 2);
const MODE_NAME = { classic: 'Классика', deep: 'Глубины' };
const PORTAL_COLORS = ['#9b7bff', '#3fd0c9', '#ff7ad9', '#ffd34d'];
function cardImg(t, rot = 0, seed = 1, cell = null, g = S.g) {
  return cardSVG(t, rot || 0, seed, { square: sq(g), open: cell?.open, collapsed: !!cell?.collapsed, link: cell?.linkIdx, fixed: !!cell?.fixed });
}
// пары порталов: ключ -> номер пары
function portalPairs(board) {
  const pairs = {};
  let i = 0;
  for (const [k, c] of Object.entries(board)) {
    if (!c.link || pairs[k] != null) continue;
    pairs[k] = i; if (board[c.link]) pairs[c.link] = i;
    i++;
  }
  return pairs;
}
function portalLines(board, b, cw, ch) {
  let out = '';
  const done = new Set();
  const pairs = portalPairs(board);
  for (const [k, c] of Object.entries(board)) {
    if (!c.link || !board[c.link] || done.has(c.link)) continue;
    done.add(k);
    const [x1, y1] = parseKey(k), [x2, y2] = parseKey(c.link);
    const col = PORTAL_COLORS[(pairs[k] || 0) % PORTAL_COLORS.length];
    out += `<line x1="${(x1 - b.minX + 0.5) * cw}" y1="${(y1 - b.minY + 0.5) * ch}" x2="${(x2 - b.minX + 0.5) * cw}" y2="${(y2 - b.minY + 0.5) * ch}" stroke="${col}" />`;
  }
  return out ? `<svg class="plinks" width="${(b.maxX - b.minX + 1) * cw}" height="${(b.maxY - b.minY + 1) * ch}">${out}</svg>` : '';
}

const COLORS = ['#f0a73a', '#5cb6e4', '#8fcf6a', '#ee6f5c', '#b892ec', '#e8d24f', '#4fd4b2', '#ee8cc0', '#c9b9a0', '#e3864a'];
const REACTIONS = [['sus', '🤨'], ['evil', '😈'], ['lol', '😂'], ['ok', '👍'], ['angry', '😠'], ['think', '🤔'], ['sad', '😢'], ['clap', '👏']];
const REACT = Object.fromEntries(REACTIONS);
const TOOL_ACC = { pick: 'кирку', lamp: 'фонарь', cart: 'вагонетку' };
const GOAL_NAME = { '-2': 'верхнюю', '0': 'среднюю', '2': 'нижнюю' };
const GOAL_NAME_P = { '-2': 'верхней', '0': 'средней', '2': 'нижней' };

const RULES = `
  <ol class="rules-ol">
    <li>В начале раунда каждый тайно узнаёт, кто он: <b>золотоискатель</b> или <b>вредитель</b>. Вредителей может быть несколько, и друг друга они не знают.</li>
    <li>Искатели тянут туннель от лестницы к трём закрытым картам справа. Золото только под одной.</li>
    <li>За ход можно положить туннель, сыграть действие или скинуть карту в пас.</li>
    <li>Сломали кирку, фонарь или вагонетку? Пока не починят, туннели класть нельзя.</li>
    <li>Карта сокровищ даёт тайком посмотреть одну цель. Обвал убирает кусок туннеля.</li>
    <li>Дошли до золота: делят искатели. Карты кончились: золото забирают вредители.</li>
    <li>Три раунда. У кого больше золота, тот и победил.</li>
  </ol>
  <p class="note">Карту в руке можно повернуть повторным тапом. Тап по игроку: подозревать или отправить реакцию.</p>`;
const RULES_DEEP = `
  <h3 class="rules-h">Режим «Глубины» (тестовый)</h3>
  <ul class="rules-ol">
    <li>Карты квадратные и крутятся на все 4 стороны.</li>
    <li><b>Портал</b> сам подстраивается под соседние проходы, а выход-перекрёсток появляется рядом, в 2-3 клетках. Если выходу некуда встать, портал - просто тупик.</li>
    <li><b>Осыпающийся туннель</b>: 2 хода открыт, потом на 1 ход обваливается и работает как тупик, потом снова открыт.</li>
    <li><b>Копия</b> превращается в одну из 3 последних сыгранных карт. Ход на это не тратится.</li>
    <li>Вредителю иногда достаются <b>тайные карты</b>. Их можно сыграть в любой момент, даже не в свой ход, и никто не узнает кто:
      <b>Тьма</b> (наступает в конце круга и длится 2 круга: поле видно только в свой ход, метки авторов пропадают),
      <b>Подлог</b> (карта случайного игрока тайно становится тупиком на 3 его хода),
      <b>Кража</b> (забрать одну из 3 случайных карт выбранного игрока),
      <b>Капкан</b> (на пустую клетку; кто построит вплотную - сломает вагонетку),
      <b>Ложный след</b> (следующая карта сокровищ в течение «игроки × 2 минус вредители» ходов покажет обратное),
      <b>Гниль</b> (выбранный туннель сам обвалится через 1..N ходов, N - число игроков, решаешь ты),
      <b>Ржавчина</b> (следующий ремонт в ближайшие 2 круга рассыплется впустую),
      <b>Сквозняк</b> (в конце круга случайный туннель повернётся на случайный угол),
      <b>Заминка</b> (в конце круга случайный игрок, может и ты, пропустит ход).</li>
    <li><b>Обыск</b>: посмотри руку любого игрока (тайные карты не видны). Тратит ход.</li>
    <li>Ремонт чинит только инструменты. Цели в «Глубинах» дальше - на 10-й клетке.</li>
  </ul>`;

function token() {
  let t = ls.get('gm_token');
  if (!t) { t = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now()); ls.set('gm_token', t); }
  return t;
}

const S = {
  name: nickFor('gm_name'),
  view: 'home',
  createPublic: true,
  rooms: [],
  code: null, password: '', key: '',
  ws: null, g: null, offset: 0,
  anim: { last: null, at: 0, flipped: new Set(), flipAt: 0 },
  flash: null,
  raw: null, asPid: null, asManual: false,
  sel: null, selAt: 0, rot: 0, sabOpen: false, stealShownFor: null, copyFor: null,
  zoom: 1, needFit: true,
  drawer: null, sideTab: 'log', seenChatTs: 0,
  resOpen: false, resFor: null, introFor: null,
  fatal: false, retry: 0, pingTimer: null,
  pinching: false, pendingRender: false, anchor: null,
  rp: null, lastTick: -1,
};
const now = () => Date.now() + S.offset;

// ---------- мелочи интерфейса ----------
function toast(text, err = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (err ? ' err' : '');
  el.textContent = text;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 2700);
  setTimeout(() => el.remove(), 3100);
}
function modal(html, onMount, cls = '') {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="overlay ${cls.includes('bottom') ? 'to-bottom' : ''}"><div class="dialog paper ${cls}">${html}</div></div>`;
  const close = () => { root.innerHTML = ''; S.resOpen = false; };
  const ov = root.querySelector('.overlay');
  ov.addEventListener('click', (e) => { if (e.target === ov && !cls.includes('sticky')) close(); });
  onMount && onMount(root, close);
  return close;
}
function closeModal() { document.getElementById('modal-root').innerHTML = ''; S.resOpen = false; }
// свой диалог вместо confirm()
function ask(title, text, ok = 'Да', danger = false) {
  return new Promise((res) => {
    modal(`<h2>${title}</h2>${text ? `<p class="note center">${text}</p>` : ''}
      <div class="btn-row"><button class="btn ghost" id="an">Отмена</button><button class="btn ${danger ? 'rust' : 'lamp'}" id="ay">${ok}</button></div>`, (root, close) => {
      root.querySelector('#an').onclick = () => { close(); res(false); };
      root.querySelector('#ay').onclick = () => { close(); res(true); };
    }, 'narrow');
  });
}
// режим тестировщика: создатель может смотреть и ходить «за» виртуального игрока
const amHost = () => !!S.raw && S.raw.hostId === S.raw.meId;
const testMode = () => !!S.raw?.settings?.testMode && amHost();
function effective(m) {
  const pid = S.asPid;
  const pup = pid && m.puppets && m.puppets[pid];
  if (!pup || m.phase === 'lobby') return m;
  return {
    ...m,
    meId: pid,
    hand: pup.hand || [],
    sabHand: pup.sabHand || [],
    peeks: pup.peeks || {},
    stealOffer: pup.stealOffer || null,
    traps: pup.traps || [],
    rots: pup.rots || [],
    board: pup.board || m.board,
    players: m.players.map((p) => (p.id === pid ? { ...p, role: pup.role ?? p.role, gold: pup.gold ?? p.gold } : p)),
  };
}
// кто сейчас «я»: живой создатель или виртуальный игрок, за которого он ходит
function pickAs(m, prev) {
  if (!(m.settings?.testMode && m.hostId === m.meId && m.phase === 'playing' && m.puppets)) { S.asPid = null; S.asManual = false; return; }
  const cur = m.players.find((p) => p.id === m.turn);
  const turnChanged = !prev || prev.turn !== m.turn || prev.round !== m.round || prev.phase !== m.phase;
  if (turnChanged) {
    if (cur?.virtual && cur.ctrl === 'host') { S.asPid = cur.id; S.asManual = false; }
    else if (cur && cur.id === m.meId) { S.asPid = null; S.asManual = false; }
    else if (!S.asManual) S.asPid = null;
  }
  // ход отдан боту, пока мы смотрели за него
  if (S.asPid && !m.puppets[S.asPid]) S.asPid = null;
}
const GAME_MSG = new Set(['play', 'discard', 'copy', 'sab', 'stealPick', 'suspect']);
const isMyTurn = () => S.g && S.g.phase === 'playing' && S.g.turn === S.g.meId;
const me = () => S.g?.players.find((p) => p.id === S.g.meId);
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c; };
const colorOf = (pid, players = S.g?.players || []) => { const i = players.findIndex((p) => p.id === pid); return i < 0 ? '#999' : COLORS[i % COLORS.length]; };
const initial = (name) => (Array.from(String(name || '?').trim())[0] || '?').toUpperCase();
const pname = (pid, players = S.g?.players || []) => players.find((p) => p.id === pid)?.name || S.g?.gone?.[pid] || '?';
const short = (n) => { const w = String(n).split(/\s+/)[0]; return w.length > 10 ? w.slice(0, 9) + '…' : w; };
function nameTag(pid, players = S.g?.players || [], roles = null, you = false) {
  const p = players.find((x) => x.id === pid);
  const r = roles && roles[pid];
  return `<b class="pn" style="--pc:${colorOf(pid, players)}">${r ? `<span class="pn-role ${r}">${I(r, 12)}</span>` : ''}${esc(p ? p.name : S.g?.gone?.[pid] || '?')}${p && you && p.id === S.g?.meId ? '<span class="pn-you"> (ты)</span>' : ''}</b>`;
}

// звук хода: у части ходов нет своего звука
const MOVE_SFX = { dark: 'pass', rusted: 'rust', search: 'map', shore: 'fix', unblock: 'fix', drill: 'rock' };
const moveSfx = (a) => MOVE_SFX[a] || a;
// текст хода для журнала, ленты и повтора
function moveText(m, players, roles = null) {
  if (m.a === 'dark') return `<span class="mv-dark">Во тьме что-то произошло…</span>`;
  const A = nameTag(m.pid, players, roles);
  const B = m.target ? (m.target === m.pid ? 'себе' : nameTag(m.target, players, roles)) : '';
  let t;
  switch (m.a) {
    case 'path':
      if (m.forged) t = `${A} кладёт туннель… <span class="mv-coal">а это оказался тупик!</span>`;
      else if (CARDS[m.t]?.portal) t = m.exit ? `${A} открывает портал` : `${A} ставит портал, но выходу некуда`;
      else if (CARDS[m.t]?.crumble) t = `${A} кладёт осыпающийся туннель`;
      else t = `${A} прокладывает туннель`;
      break;
    case 'dead': t = `${A} кладёт тупик`; break;
    case 'break': t = `${A} ломает ${TOOL_ACC[m.tool]} ${m.target === m.pid ? 'сам себе' : '→ ' + B}`; break;
    case 'shore': t = `${A} укрепляет осыпающийся туннель`; break;
    case 'fix': t = m.clearDark ? `${A} зажигает фонарь и <b>разгоняет тьму</b>` : `${A} чинит ${TOOL_ACC[m.tool]} ${m.target === m.pid ? 'себе' : '→ ' + B}`; break;
    case 'map': t = `${A} смотрит ${GOAL_NAME[m.y] || ''} цель`; break;
    case 'rock': t = `${A} обваливает ${m.removed && CARDS[m.removed.t]?.conn === false ? 'тупик' : 'туннель'}${m.removed?.by ? (m.removed.by === m.pid ? ' (свой)' : ` (клал ${nameTag(m.removed.by, players, roles)})`) : ''}`; break;
    case 'pass': t = m.auto ? `${A} не успевает, пас` : `${A} пасует`; break;
    case 'search': t = `${A} обыскивает ${B}`; break;
    case 'rusted': t = `${A} чинит, но ремонт <span class="mv-coal">рассыпается ржавчиной</span>`; break;
    case 'unblock': t = `${A} расчищает тупик`; break;
    case 'drill': t = `${A} перебуривает туннель`; break;
    default: t = `${A} ходит`;
  }
  for (const r of m.revealed || []) t += r.t === 'GOLD' ? ` <span class="mv-gold">и находит ЗОЛОТО!</span>` : ` <span class="mv-coal">· на ${GOAL_NAME_P[r.y]} цели уголь</span>`;
  return t;
}

// ---------- ГЛАВНАЯ ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/rooms')).json(); } catch { S.rooms = []; }
  if (S.view === 'home') renderRoomList();
}

function renderHome() {
  S.view = 'home';
  closeReplay();
  document.body.classList.remove('in-game');
  document.title = 'Гномья шахта';
  $app.innerHTML = `
  <div class="home">
    <header class="sign plank nails">
      <a href="/" class="back-link">← все игры</a>
      <h1>Гномья шахта</h1>
      <p>Копаем к золоту. Среди нас вредитель.</p>
      ${profile()?.admin ? '<a href="/stats.html" class="stats-link">статистика</a>' : ''}
    </header>

    <section class="paper sheet">
      <label class="line-field"><span>Ник</span>
        <input id="nm" maxlength="20" placeholder="Торин" value="${esc(S.name)}" autocomplete="nickname"></label>
    </section>

    <div class="home-grid">
      <section class="paper sheet">
        <h2>Новая комната</h2>
        <label class="line-field"><span>Название</span><input id="rn" maxlength="30" placeholder="Шахта ${esc(S.name || 'гномов')}"></label>
        <div class="switch" id="vis">
          <button data-v="1" class="${S.createPublic ? 'on' : ''}">Открытая</button>
          <button data-v="0" class="${!S.createPublic ? 'on' : ''}">По коду</button>
        </div>
        <p class="note">${S.createPublic ? 'Видна всем в списке.' : 'Зайти можно только по коду или ссылке.'}</p>
        <div class="two">
          <label class="line-field"><span>Пароль</span><input id="rp" maxlength="64" placeholder="не нужен"></label>
          <label class="line-field small"><span>Мест</span><select id="rm">${[3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${n === 10 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        </div>
        <button class="btn lamp wide" id="create">Создать</button>
      </section>

      <div class="stack">
        <section class="paper sheet">
          <h2>Войти по коду</h2>
          <div class="code-row">
            <input id="jc" class="code-input" maxlength="5" placeholder="A7K2P" autocapitalize="characters" autocomplete="off" spellcheck="false">
            <button class="btn ink" id="join">Войти</button>
          </div>
        </section>
        <section class="board-list plank">
          <div class="bl-head"><h2>Комнаты</h2><button class="icon-btn" id="refresh" aria-label="Обновить">${I('rotate', 18)}</button></div>
          <div class="rooms" id="rooms"><div class="empty">Загружаю…</div></div>
        </section>
      </div>
    </div>

    <details class="paper sheet rules">
      <summary>Как играть</summary>
      ${RULES}${RULES_DEEP}
    </details>
  </div>`;
  const nm = document.getElementById('nm');
  nm.oninput = () => { S.name = nm.value.trim(); ls.set('gm_name', S.name); };
  mountName(nm);
  document.querySelectorAll('#vis button').forEach((b) => b.onclick = () => {
    S.createPublic = b.dataset.v === '1';
    document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b));
    b.closest('section').querySelector('.note').textContent = S.createPublic ? 'Видна всем в списке.' : 'Зайти можно только по коду или ссылке.';
  });
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = createRoom;
  const jc = document.getElementById('jc');
  jc.oninput = () => { jc.value = jc.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  document.getElementById('join').onclick = () => joinFlow(jc.value.trim().toUpperCase());
  jc.onkeydown = (e) => { if (e.key === 'Enter') document.getElementById('join').click(); };
  document.getElementById('refresh').onclick = loadRooms;
  renderRoomList();
  loadRooms();
  clearInterval(roomsTimer);
  roomsTimer = setInterval(() => { if (S.view === 'home') loadRooms(); }, 5000);
}

function renderRoomList() {
  const el = document.getElementById('rooms');
  if (!el) return;
  const list = S.rooms.filter((r) => (r.online ?? r.players) > 0);
  if (!list.length) { el.innerHTML = `<div class="empty">Пока пусто. Создай комнату и позови своих.</div>`; return; }
  el.innerHTML = list.map((r) => {
    const on = r.online ?? r.players;
    const full = r.players >= r.max;
    return `<div class="room-item">
      <div class="ri-main">
        <div class="ri-name">${r.locked ? `<span class="ri-lock">${I('lock', 14)}</span>` : ''}${esc(r.name)}</div>
        <div class="ri-meta"><span class="live-dot"></span>${on} ${plural(on, 'гном', 'гнома', 'гномов')} в шахте <span class="sep">/</span> мест ${r.max} <span class="sep">/</span> <span class="ri-code">${r.code}</span></div>
      </div>
      ${r.phase === 'lobby'
        ? `<button class="btn lamp sm" data-code="${r.code}" ${full ? 'disabled' : ''}>${full ? 'Мест нет' : 'Войти'}</button>`
        : `<span class="tag">играют</span>`}
    </div>`;
  }).join('');
  el.querySelectorAll('button[data-code]').forEach((b) => b.onclick = () => joinFlow(b.dataset.code));
}

async function createRoom() {
  if (!S.name) { toast('Сначала имя', true); document.getElementById('nm')?.focus(); return; }
  const body = {
    name: document.getElementById('rn').value.trim() || `Шахта ${S.name}`,
    isPublic: S.createPublic,
    password: document.getElementById('rp').value,
    maxPlayers: +document.getElementById('rm').value,
  };
  const btn = document.getElementById('create');
  btn.disabled = true;
  try {
    const r = await fetch('/api/rooms', { method: 'POST', headers: authHeaders({ 'content-type': 'application/json' }), body: JSON.stringify(withFriends(body)) });
    if (!r.ok) throw new Error(await r.text());
    const j = await r.json();
    enterRoom(j.code, { key: j.invite, password: body.password });
  } catch (e) { toast('Не вышло создать комнату', true); btn.disabled = false; }
}

async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код из 5 символов', true);
  opts.key = opts.key || ls.get('gm_key_' + code);
  let info;
  try { info = await getJSON('/api/rooms/' + code); } catch { return toast('Сервер не отвечает', true); }
  if (!info.exists) { toast('Такой комнаты нет', true); forgetRoom(code); if (S.view !== 'home') { history.replaceState(null, '', '/mine'); renderHome(); } return; }
  if (!S.name) return renderNameGate(code, opts, info);
  const known = ls.get('gm_joined_' + code) === '1';
  if (info.locked && !opts.key && !opts.password && !known) {
    return askPassword(code, (pw) => enterRoom(code, { password: pw }));
  }
  enterRoom(code, opts);
}
function forgetRoom(code) { ls.del('gm_joined_' + code); ls.del('gm_key_' + code); }

// вход по ссылке без имени: обычная страница (без модалок и position:fixed - на телефонах модалка с клавиатурой глючила)
function renderNameGate(code, opts, info) {
  S.view = 'gate';
  clearInterval(roomsTimer);
  closeModal();
  document.body.classList.remove('in-game');
  $app.innerHTML = `<div class="home gate">
    <header class="sign plank nails"><div class="sign-pick">${I('pick', 30)}</div><h1>Гномья шахта</h1></header>
    <form class="paper sheet gate-sheet" id="gform" autocomplete="off">
      <p class="gate-lead">Тебя зовут в шахту</p>
      <h2 class="gate-room">${esc(info.name || code)}</h2>
      <p class="note center">${info.players || 0} из ${info.max || 10} уже внутри${info.phase && info.phase !== 'lobby' ? ' · идёт игра' : ''}</p>
      <label class="gate-label" for="gname">Как тебя зовут?</label>
      <input class="gate-input" id="gname" name="gname" type="text" maxlength="20" placeholder="Например, Торин" enterkeyhint="go" autocapitalize="words">
      <button class="btn lamp wide big" type="submit" id="gok">Войти</button>
      <button class="btn ghost wide" type="button" id="gback">На главную</button>
    </form>
  </div>`;
  const form = document.getElementById('gform');
  const inp = document.getElementById('gname');
  form.onsubmit = (e) => {
    e.preventDefault();
    const v = inp.value.trim();
    if (!v) { toast('Напиши имя', true); return; }
    S.name = v; ls.set('gm_name', v);
    joinFlow(code, opts);
  };
  document.getElementById('gback').onclick = () => { history.replaceState(null, '', '/mine'); renderHome(); };
}
function askPassword(code, then) {
  modal(`<div class="dlg-icon">${I('lock', 30)}</div><h2>Нужен пароль</h2>
    <p class="note center">Комната <b class="ri-code">${code}</b> закрыта паролем</p>
    <label class="line-field"><span>Пароль</span><input id="mp" type="password" maxlength="64"></label>
    <div class="btn-row"><button id="mc" class="btn ghost">Назад</button><button class="btn lamp" id="mok">Войти</button></div>`, (root, close) => {
    const i = root.querySelector('#mp'); i.focus();
    const ok = () => { close(); then(i.value); };
    root.querySelector('#mok').onclick = ok; i.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
    root.querySelector('#mc').onclick = () => { close(); if (S.view !== 'home') { history.replaceState(null, '', '/mine'); renderHome(); } };
  }, 'narrow sticky');
}

// ---------- СОЕДИНЕНИЕ ----------
function enterRoom(code, { key: k = '', password = '' } = {}) {
  S.code = code; S.key = k || ls.get('gm_key_' + code) || ''; S.password = password; S.fatal = false; S.g = null;
  // состояние прошлой комнаты не должно протечь в новую
  S.raw = null; S.asPid = null; S.asManual = false; S.sel = null; S.selSab = null; S.rot = 0;
  S.resFor = null; S.introFor = null; S.stealShownFor = null; S.resOpen = false; S.needFit = true; S.retry = 0;
  if (S.key) ls.set('gm_key_' + code, S.key);
  S.view = 'room';
  clearInterval(roomsTimer);
  const u = new URL(location.href);
  u.search = '?room=' + code;
  history.replaceState(null, '', u);
  $app.innerHTML = `<div class="connecting"><div class="lamp-spin">${I('lamp', 40)}</div><p>Спускаемся в шахту <b class="ri-code">${code}</b>…</p></div>`;
  connect();
}

function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  clearInterval(S.pingTimer);
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/api/rooms/${S.code}/ws`);
  S.ws = ws;
  ws.onopen = () => {
    S.retry = 0;
    ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, acc: accJoin() }));
    clearInterval(S.pingTimer);
    S.pingTimer = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); else clearInterval(S.pingTimer); }, 20000);
  };
  ws.onmessage = (ev) => {
    if (ev.data === 'pong') return;
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    onMsg(m);
  };
  ws.onclose = (ev) => {
    if (S.ws === ws) clearInterval(S.pingTimer);
    if (S.ws !== ws || S.fatal || S.view !== 'room') return;
    if ([4001, 4002, 4003, 4004, 4005, 4404].includes(ev.code)) return; // окончательные причины, придёт fatal
    const d = Math.min(8000, 500 * 2 ** S.retry++);
    setTimeout(() => { if (S.view === 'room' && !S.fatal && S.ws === ws) connect(); }, d);
  };
}
function send(obj) {
  if (S.asPid && GAME_MSG.has(obj.type) && obj.as === undefined) obj = { ...obj, as: S.asPid };
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj)); else toast('Связь пропала, переподключаемся…', true); }

function reconnectIfNeeded() {
  if (S.view === 'room' && !S.fatal && (!S.ws || S.ws.readyState > 1)) connect();
}

keepAlive({ ws: () => S.ws, active: () => S.view === 'room' && !S.fatal, reconnect: connect }); // телефон: вернулся из другого приложения - переподключаемся

function goHome(msg) {
  if (msg) toast(msg, true);
  S.view = 'home'; S.g = null;
  clearInterval(S.pingTimer);
  try { S.ws && S.ws.close(); } catch {}
  history.replaceState(null, '', '/mine');
  closeModal();
  renderHome();
}

function renderReplaced() {
  closeReplay(); closeModal();
  document.body.classList.remove('in-game');
  $app.innerHTML = `<div class="connecting"><div class="paper sheet replaced">
    <div class="dlg-icon">${I('copy', 34)}</div>
    <h2>Игра открыта в другой вкладке</h2>
    <p class="note center">Играть можно только в одном окне. Если та вкладка уже закрыта или это другое устройство, продолжай здесь.</p>
    <button class="btn lamp wide big" id="here">Играть здесь</button>
    <button class="btn ghost wide" id="home">На главную</button>
  </div></div>`;
  document.getElementById('here').onclick = () => { S.fatal = false; S.retry = 0; $app.innerHTML = `<div class="connecting"><div class="lamp-spin">${I('lamp', 40)}</div><p>Возвращаемся…</p></div>`; connect(); };
  document.getElementById('home').onclick = () => goHome();
}

function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Пароль не подошёл', true); return askPassword(S.code, (pw) => enterRoom(S.code, { password: pw })); }
    if (m.code === 'replaced') return renderReplaced();
    if (m.code === 'gone' || m.code === 'kicked') forgetRoom(S.code);
    return goHome(m.text);
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type === 'toast') return toast(m.text);
  if (m.type === 'reveal') return showReveal(m);
  if (m.type === 'react') return showReaction(m);
  if (m.type !== 'state') return;

  ls.set('gm_joined_' + S.code, '1');
  entered('mine', S.code);
  if (m.room?.invite) ls.set('gm_key_' + S.code, m.room.invite);
  S.offset = (m.now || Date.now()) - Date.now();
  const rawPrev = S.raw;
  S.raw = m;
  const asBefore = S.asPid;
  pickAs(m, rawPrev);
  if (asBefore !== S.asPid) { S.sel = null; S.rot = 0; }
  m = effective(m);
  const prev = S.g && asBefore === S.asPid ? S.g : (S.g ? { ...S.g, turn: S.g.turn } : null);
  const sameRound = prev && prev.round === m.round && prev.gameNo === m.gameNo;
  if (sameRound) {
    const added = Object.keys(m.board).filter((k) => !prev.board[k]);
    if (added.length) { S.anim.last = added[0]; S.anim.at = Date.now(); }
    const flipped = Object.keys(m.board).filter((k) => prev.board[k]?.hidden && !m.board[k].hidden);
    if (flipped.length) { S.anim.flipped = new Set(flipped); S.anim.flipAt = Date.now(); }
    // звуки новых ходов
    const lastTs = Math.max(0, ...(prev.log || []).map((l) => l.ts || 0));
    for (const l of (m.log || []).filter((l) => (l.trap || l.rotfall || l.rust || l.draft || l.stall) && (l.ts || 0) > lastTs)) {
      toast(l.text); setTimeout(() => sfx(l.trap ? 'trap' : l.rotfall ? 'rock' : l.rust ? 'rust' : l.draft ? 'draft' : 'stall'), 80);
      if (l.x != null) S.flash = { k: key(l.x, l.y), at: Date.now() };
    }
    const newMoves = (m.history || []).slice((prev.history || []).length);
    if (m.dark && !prev.dark) setTimeout(() => sfx('dark'), 50);
    for (const mv of newMoves.slice(-2)) {
      sfx(mv.a === 'path' ? (CARDS[mv.t]?.portal ? 'portal' : 'place') : moveSfx(mv.a));
      if ((mv.revealed || []).some((r) => r.t !== 'GOLD')) setTimeout(() => sfx('coal'), 300);
    }
  } else { S.anim.last = null; S.anim.flipped = new Set(); }
  S.g = m;
  if (S.sel && !m.hand.find((c) => c.id === S.sel)) S.sel = null;
  if (S.selSab && !(m.sabHand || []).find((c) => c.id === S.selSab)) S.selSab = null;
  if (!sq(m) && S.rot % 2) S.rot = 0;

  const phaseChanged = !prev || prev.phase !== m.phase || !sameRound;
  if (phaseChanged) {
    S.needFit = true;
    if (m.phase === 'playing' || m.phase === 'lobby') { closeModal(); closeReplay(); }
    if (prev && (m.phase === 'roundEnd' || m.phase === 'gameEnd') && m.result) {
      if (m.phase === 'gameEnd' && m.players?.some((p) => p.id === m.meId)) { const best = Math.max(0, ...m.players.map((p) => p.gold || 0)); played('mine', best > 0 && m.players.find((p) => p.id === m.meId).gold === best); }
      const myRole = m.result.roles[m.meId];
      const won = myRole && ((m.result.winner === 'dig') === (myRole === 'dig'));
      if (m.result.winner === 'dig') { sfx('gold'); setTimeout(() => sfx(won ? 'win' : 'lose'), 900); }
      else setTimeout(() => sfx(won ? 'win' : 'lose'), 300);
    }
  }
  if (isMyTurn() && (!prev || prev.turn !== m.turn || !sameRound || prev.phase !== 'playing')) {
    try { navigator.vibrate && navigator.vibrate([60, 40, 60]); } catch {}
    setTimeout(() => sfx('turn'), 250);
  }
  document.title = isMyTurn() ? '● Твой ход · Гномья шахта' : 'Гномья шахта';
  if (S.pinching) { S.pendingRender = true; return; }
  renderRoom();
  // экран роли в начале раунда
  // в «Глубинах» history во время раунда пустая, поэтому показанный экран помним и после перезагрузки
  const introKey = m.gameNo + ':' + m.round;
  if (m.phase === 'playing' && S.introFor !== introKey && ls.get('gm_intro_' + S.code) !== introKey && (noLog(m) || (m.history || []).length < m.players.length)) {
    S.introFor = introKey;
    ls.set('gm_intro_' + S.code, introKey);
    showIntro();
  }
  if (S.rp && m.phase !== 'roundEnd' && m.phase !== 'gameEnd') closeReplay();
}

// ---------- КОМНАТА ----------
function renderRoom() {
  if (!S.g) return;
  // сохранить набираемое сообщение при перерисовке
  // (и имя виртуального игрока в лобби)
  const keeps = ['ci', 'bn'].map((id) => { const el = document.getElementById(id); return el ? { id, v: el.value, f: document.activeElement === el, s: el.selectionStart } : null; }).filter(Boolean);
  if (S.g.phase === 'lobby') renderLobby();
  else { renderGame(); if (S.resOpen) showResult(true); }
  for (const keep of keeps) {
    const el = document.getElementById(keep.id);
    if (el) { el.value = keep.v; if (keep.f) { el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch {} } }
  }
}

function inviteLink() {
  const g = S.g;
  return `${location.origin}/mine?room=${g.room.code}${g.room.invite ? '&key=' + g.room.invite : ''}`;
}

function chatHTML(items) {
  if (!items.length) return `<div class="empty">Пока тихо.</div>`;
  return items.map((c) => c.sys ? `<div class="msg sys">${esc(c.text)}</div>`
    : `<div class="msg">${c.pid ? `<b class="pn" style="--pc:${colorOf(c.pid)}">${esc(c.from)}</b>` : `<b>${esc(c.from)}</b>`} ${esc(c.text)}</div>`).join('');
}
function unreadCount() {
  const g = S.g;
  return g.chat.filter((c) => !c.sys && c.pid !== g.meId && c.ts > S.seenChatTs).length;
}
function markChatSeen() { const g = S.g; if (g?.chat.length) S.seenChatTs = Math.max(S.seenChatTs, ...g.chat.map((c) => c.ts)); }

function renderLobby() {
  document.body.classList.remove('in-game');
  const g = S.g;
  const host = amHost();
  const n = g.players.length;
  const tt = g.settings?.turnTime ?? 60;
  markChatSeen();
  $app.innerHTML = `
  <div class="lobby">
    <div class="lobby-top">
      <button class="btn ghost-dark sm" id="leave">${I('back', 16)} Выйти</button>
      <span class="tag">${g.room.isPublic ? I('globe', 14) + ' открытая' : I('lock', 14) + ' приватная'}${g.room.locked ? ', с паролем' : ''}</span>
      <button class="icon-btn" id="help" aria-label="Правила">${I('help', 20)}</button>
    </div>
    <header class="sign plank nails small-sign"><h1>${esc(g.room.name)}</h1></header>

    <section class="paper sheet">
      <div class="code-plate"><span>Код</span><b>${g.room.code}</b><button class="icon-btn ink" id="cpcode" aria-label="Скопировать код">${I('copy', 18)}</button></div>
      <p class="note">По ссылке друзья зайдут сразу, без пароля:</p>
      <div class="invite">${esc(inviteLink())}</div>
      <div class="share-row">
        <button class="btn lamp" id="share">${I('share', 18)} Позвать друзей</button>
        <button class="btn ghost copy-only" id="cplink" aria-label="Скопировать ссылку" title="Скопировать ссылку">${I('copy', 20)}</button>
      </div>
    </section>

    <section class="paper sheet">
      <h2>В шахте ${n} из ${g.room.max}</h2>
      <ul class="crew">${g.players.map((p) => `
        <li><span class="dot ${p.online ? 'on' : ''}"></span>
          ${pAv(p.name, g.acc?.[p.id], 28, { pid: p.id, ring: colorOf(p.id) })}
          ${p.virtual && host ? `<button class="crew-name linkish-dark" data-ren="${p.id}" title="Переименовать">${esc(p.name)}</button>` : `<span class="crew-name">${esc(p.name)}</span>`}
          ${p.virtual ? `<span class="vbadge ${p.ctrl}">${p.ctrl === 'bot' ? 'бот' : 'хожу я'}</span>` : ''}
          ${p.id === g.hostId ? `<span class="crown" title="создатель">${I('crown', 16)}</span>` : ''}
          ${p.id === g.meId ? '<span class="you">это ты</span>' : ''}
          ${host && g.settings?.testMode ? `<button class="kick trait ${g.traitors?.includes(p.id) ? 'on' : ''}" data-trait="${p.id}" title="Сделать вредителем">${g.traitors?.includes(p.id) ? 'вредитель' : 'искатель?'}</button>` : ''}
          ${host && p.virtual ? `<button class="kick ctrl" data-ctrl="${p.id}" data-v="${p.ctrl === 'bot' ? 'host' : 'bot'}">${p.ctrl === 'bot' ? 'хожу я' : 'бот'}</button><button class="kick" data-rmbot="${p.id}">убрать</button>`
            : host && p.id !== g.meId ? `<button class="kick" data-kick="${p.id}">выгнать</button>` : ''}
        </li>`).join('')}</ul>
      <div class="timer-set mode-set">
        <span>${I('deck', 18)} Режим</span>
        ${host
          ? `<div class="switch small-switch" id="md">${['classic', 'deep'].map((v) => `<button data-v="${v}" class="${modeOf(g) === v ? 'on' : ''}">${MODE_NAME[v]}</button>`).join('')}</div>`
          : `<b>${MODE_NAME[modeOf(g)]}</b>`}
      </div>
      <p class="note mode-note">${sq(g) ? 'Квадратные карты на 4 стороны, порталы, осыпающиеся туннели, копии и тайные карты вредителя. Режим тестовый.' : 'Как в настольной игре: прямоугольные карты, поворот только на 180°.'}
        ${sq(g) ? '<button class="linkish" id="whatnew">что нового?</button>' : ''}</p>
      <div class="timer-set">
        <span>${I('timer', 18)} Время на ход</span>
        ${host
          ? `<div class="switch small-switch" id="tt">${[[0, 'без'], [30, '30 с'], [60, '60 с'], [90, '90 с']].map(([v, l]) => `<button data-v="${v}" class="${tt === v ? 'on' : ''}">${l}</button>`).join('')}</div>`
          : `<b>${tt ? tt + ' с' : 'без ограничения'}</b>`}
      </div>
      ${host ? `<div class="test-set">
        <label class="tgl"><input type="checkbox" id="tm" ${g.settings?.testMode ? 'checked' : ''}><span>Режим тестировщика</span></label>
        ${g.settings?.testMode ? `<p class="note">Добавь виртуальных игроков: за них можно ходить самому или отдать боту.</p>
          <p class="note">Нажми «искатель?» у игрока, чтобы сделать его вредителем. Видишь это только ты. Никого не отметил - роли случайные.</p>
          <div class="test-add"><input id="bn" maxlength="20" placeholder="Гном${g.players.filter((p) => p.virtual).length + 1}"><button class="btn ink sm" id="addb" ${n >= g.room.max ? 'disabled' : ''}>+ Добавить игрока</button></div>
          ${g.players.some((p) => p.virtual) ? `<div class="btn-row"><button class="btn ghost sm" id="allbot">Все - боты</button><button class="btn ghost sm" id="allme">Все - я</button></div>` : ''}` : ''}
      </div>` : g.settings?.testMode ? '<p class="note center">Включён режим тестировщика.</p>' : ''}
      ${host
        ? `<button class="btn lamp wide big" id="start" ${n < 3 ? 'disabled' : ''}>${n < 3 ? `Ждём ещё ${3 - n} ${plural(3 - n, 'игрока', 'игроков', 'игроков')}` : 'Начать игру'}</button>`
        : `<p class="note center">Игру начнёт создатель комнаты.</p>`}
    </section>

    ${Object.keys(g.stats || {}).length ? `<section class="paper sheet">${statsHTML(g.stats)}</section>` : ''}

    <section class="paper sheet chat">
      <h2>Чат</h2>
      <div class="msgs" id="msgs">${chatHTML(g.chat)}</div>
      <div class="chat-input"><input id="ci" maxlength="200" placeholder="Написать…"><button class="btn ink sm" id="cs" aria-label="Отправить">${I('chat', 18)}</button></div>
    </section>
  </div>`;
  const msgs = document.getElementById('msgs'); msgs.scrollTop = msgs.scrollHeight;
  document.getElementById('leave').onclick = leaveRoom;
  document.getElementById('help').onclick = showHelp;
  document.getElementById('cpcode').onclick = () => copy(g.room.code);
  document.getElementById('cplink').onclick = () => copy(inviteLink());
  document.getElementById('share').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'Гномья шахта', text: `Залетай в шахту, код ${g.room.code}`, url: inviteLink() }); } catch {} }
    else copy(inviteLink());
  };
  document.querySelectorAll('[data-kick]').forEach((b) => b.onclick = async () => {
    const p = g.players.find((x) => x.id === b.dataset.kick);
    if (await ask(`Выгнать ${esc(p?.name || 'игрока')}?`, 'Вернуться в эту комнату он уже не сможет.', 'Выгнать', true)) send({ type: 'kick', id: b.dataset.kick });
  });
  document.querySelectorAll('#tt button').forEach((b) => b.onclick = () => send({ type: 'settings', turnTime: +b.dataset.v }));
  document.querySelectorAll('#md button').forEach((b) => b.onclick = () => send({ type: 'settings', mode: b.dataset.v }));
  const wn = document.getElementById('whatnew'); if (wn) wn.onclick = showDeepInfo;
  const tm = document.getElementById('tm'); if (tm) tm.onchange = () => send({ type: 'settings', testMode: tm.checked });
  const addb = document.getElementById('addb');
  if (addb) {
    const bn = document.getElementById('bn');
    const add = () => { send({ type: 'addBot', name: bn.value.trim() || undefined }); bn.value = ''; };
    addb.onclick = add; bn.onkeydown = (e) => { if (e.key === 'Enter') add(); };
  }
  const ab = document.getElementById('allbot'); if (ab) ab.onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: 'bot' });
  const am = document.getElementById('allme'); if (am) am.onclick = () => send({ type: 'botCtrl', id: 'all', ctrl: 'host' });
  document.querySelectorAll('[data-ctrl]').forEach((b) => b.onclick = () => send({ type: 'botCtrl', id: b.dataset.ctrl, ctrl: b.dataset.v }));
  document.querySelectorAll('[data-rmbot]').forEach((b) => b.onclick = () => send({ type: 'removeBot', id: b.dataset.rmbot }));
  document.querySelectorAll('[data-trait]').forEach((b) => b.onclick = () => send({ type: 'setTraitor', id: b.dataset.trait, on: !g.traitors?.includes(b.dataset.trait) }));
  document.querySelectorAll('[data-ren]').forEach((b) => b.onclick = () => renameBot(b.dataset.ren));
  const st = document.getElementById('start'); if (st) st.onclick = () => send({ type: 'start' });
  bindChatInput();
}

function statsHTML(stats) {
  const rows = Object.entries(stats).sort((a, b) => b[1].wins - a[1].wins || b[1].gold - a[1].gold);
  return `<h3 class="st-h">Счёт компании</h3>
    <table class="stats"><tr><th></th><th>Игр</th><th>Побед</th><th>Золото</th></tr>
    ${rows.map(([n, s]) => `<tr><td>${esc(n)}</td><td>${s.games}</td><td><b>${s.wins}</b></td><td>${s.gold}</td></tr>`).join('')}</table>`;
}

function bindChatInput() {
  const ci = document.getElementById('ci');
  if (!ci) return;
  const go = () => { const t = ci.value.trim(); if (!t) return; send({ type: 'chat', text: t }); ci.value = ''; };
  { const cs = document.getElementById('cs'); cs.onclick = go; cs.onpointerdown = (e) => e.preventDefault(); ci.enterKeyHint = 'send'; }
  ci.onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Скопировано'); }
  catch {
    modal(`<h2>Скопируй</h2><input class="copy-field" id="cf" readonly value="${esc(text)}"><button class="btn lamp wide" id="ok">Готово</button>`, (root, close) => {
      const f = root.querySelector('#cf'); f.focus(); f.select();
      root.querySelector('#ok').onclick = close;
    }, 'narrow');
  }
}

async function leaveRoom() {
  if (S.g && S.g.phase !== 'lobby' && !(await ask('Выйти из игры?', 'Вернуться можно по той же ссылке, пока идёт партия.', 'Выйти', true))) return;
  send({ type: 'leave' });
  S.fatal = true;
  ls.del('gm_joined_' + S.code);
  goHome();
}

function renameBot(id) {
  const p = S.raw?.players.find((x) => x.id === id);
  modal(`<h2>Имя игрока</h2>
    <label class="line-field"><span>Новое имя</span><input id="rn2" maxlength="20" value="${esc(p?.name || '')}"></label>
    <div class="btn-row"><button class="btn ghost" id="an">Отмена</button><button class="btn lamp" id="ay">Сохранить</button></div>`, (root, close) => {
    const i = root.querySelector('#rn2');
    const ok = () => { const v = i.value.trim(); if (v) send({ type: 'botName', id, name: v }); close(); };
    root.querySelector('#ay').onclick = ok; root.querySelector('#an').onclick = close;
    i.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  }, 'narrow');
}
function showDeepInfo() {
  const demo = ['PORTAL', 'CRUMBLE', 'COPY', 'SEARCH', 'S_DARK', 'S_FORGE', 'S_STEAL', 'S_TRAP', 'S_FALSE', 'S_ROT', 'S_RUST', 'S_DRAFT', 'S_STALL'];
  const sqG = { settings: { mode: 'deep' } };
  modal(`<h2>Что нового в Глубинах</h2>
    <div class="deep-cards">${demo.map((t) => `<div class="dc"><div class="dc-img">${cardImg(t, 0, 3, null, sqG)}</div><span>${esc(cardTitle(t) || t)}</span></div>`).join('')}</div>
    ${RULES_DEEP}
    <button class="btn lamp wide" id="ok">Понятно</button>`, (root, close) => { root.querySelector('#ok').onclick = close; }, 'rules-dlg');
}
function showHelp() {
  modal(`<h2>Как играть</h2>${RULES}${RULES_DEEP}<button class="btn lamp wide" id="ok">Понятно</button>`, (root, close) => { root.querySelector('#ok').onclick = close; }, 'rules-dlg');
}

function showIntro() {
  const m = me();
  if (!m?.role) return;
  const el = document.createElement('div');
  el.className = 'intro ' + m.role;
  el.innerHTML = `<div class="intro-card">
    <div class="intro-kicker">Раунд ${S.g.round} из ${S.g.rounds}</div>
    <div class="intro-icon">${I(m.role, 64)}</div>
    <h2>${m.role === 'dig' ? 'Ты искатель' : 'Ты вредитель'}</h2>
    <p>${m.role === 'dig' ? 'Строй туннель к золоту. Следи, кто ставит тупики.' : 'Мешай так, чтобы не спалиться. Других вредителей ты не знаешь.'}</p>
    <small>тапни, чтобы начать</small></div>`;
  document.body.appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.onclick = kill;
  setTimeout(kill, 3200);
}

// ---------- ИГРА ----------
function selectedCard() { return S.g?.hand.find((c) => c.id === S.sel) || null; }

function computeTargets() {
  const g = S.g, c = selectedCard();
  const t = { cells: {}, players: new Set(), cardCells: new Set(), kind: null, act: {} };
  if (!c || !isMyTurn()) return t;
  const d = CARDS[c.t];
  t.kind = d.kind;
  const m = me();
  if (d.kind === 'path') {
    if (TOOLS.some((x) => m.broken[x])) return t;
    for (const v of validPlacements(g.board, c.t, modeOf(g))) (t.cells[key(v.x, v.y)] ||= new Set()).add(v.rot);
  } else if (d.kind === 'break') {
    for (const p of g.players) if (!p.broken[d.tools[0]]) t.players.add(p.id);
  } else if (d.kind === 'fix') {
    for (const p of g.players) if (d.tools.some((x) => p.broken[x])) t.players.add(p.id);
    // ремонт вагонетки укрепляет осыпающийся туннель
    if (false && d.tools.includes('cart')) for (const [k, cell] of Object.entries(g.board)) if (CARDS[cell.t]?.crumble && !cell.fixed) { t.cardCells.add(k); t.act[k] = 'shore'; t.shore = true; }
    // ремонт кирки расчищает тупики на поле («Глубины»)
    // расчистка тупиков отключена
    if (false)     if (d.tools.includes('pick') && modeOf(g) === 'deep') for (const [k, cell] of Object.entries(g.board)) if (!cell.hidden && CONN_OF[cell.t]) { t.cardCells.add(k); t.act[k] = 'unblock'; t.unblock = true; }
  } else if (d.kind === 'search') {
    for (const p of g.players) if (p.id !== g.meId) t.players.add(p.id);
  } else if (d.kind === 'drill') {
    for (const [k, cell] of Object.entries(g.board)) if (!cell.hidden && CARDS[cell.t]?.kind === 'path' && !CARDS[cell.t].portal && !CARDS[cell.t].exit) { t.cardCells.add(k); t.act[k] = 'drill'; }
  } else if (d.kind === 'map') {
    for (const [x, y] of goalPos(g.settings?.mode)) if (g.board[key(x, y)]?.hidden) t.cardCells.add(key(x, y));
  } else if (d.kind === 'rock') {
    for (const [k, cell] of Object.entries(g.board)) if (CARDS[cell.t]?.kind === 'path' && !CARDS[cell.t].portal && !CARDS[cell.t].exit) t.cardCells.add(k);
  }
  return t;
}

function hintText(T, blocked) {
  const g = S.g, sel = selectedCard();
  if (g.phase !== 'playing') return 'Раунд закончен';
  if (selSab()?.t === 'S_ROT') return 'Гниль: тапни туннель, который обвалится';
  if (selSab()?.t === 'S_TRAP') return Object.keys(T.trap || {}).length ? 'Капкан: тапни пустую клетку (вокруг, включая диагонали, должно быть пусто)' : 'Капкан сейчас поставить некуда';
  if (!sel) {
    if (!isMyTurn()) return 'Пока можно присмотреться к картам';
    return blocked ? 'Инструмент сломан, туннели пока нельзя. Сыграй действие или пас.' : 'Выбери карту из руки';
  }
  const d = CARDS[sel.t];
  if (!isMyTurn()) return cardTitle(sel.t);
  if (d.kind === 'path') {
    if (blocked) return 'Со сломанным инструментом не построить';
    return Object.keys(T.cells).length ? 'Тапни подсвеченное место на поле' : 'Положить некуда. Можно скинуть в пас.';
  }
  if (false) return 'Тапни любого игрока: фонарь разгонит тьму';
  if (d.kind === 'break') return T.players.size ? `Тапни игрока сверху, чтобы сломать ему ${TOOL_ACC[d.tools[0]]}` : 'Сломать некому';
  if (d.kind === 'search') return 'Тапни игрока сверху, чтобы обыскать его руку';
  if (d.kind === 'drill') return 'Тапни карту туннеля на поле, которую перебурить';
  if (d.kind === 'fix' && T.unblock && !T.shore) return T.players.size ? 'Тапни игрока, чтобы починить, или тупик на поле, чтобы расчистить' : 'Тапни тупик на поле, чтобы расчистить его';
  if (d.kind === 'fix' && T.shore) return T.players.size ? 'Тапни игрока, чтобы починить, или осыпающийся туннель, чтобы укрепить' : 'Тапни осыпающийся туннель, чтобы укрепить его навсегда';
  if (d.kind === 'fix') return T.players.size ? `Тапни игрока, которому чинишь ${d.tools.map((x) => TOOL_ACC[x]).join(' или ')}` : 'Чинить пока нечего';
  if (d.kind === 'copy') return (g.recent || []).length ? 'Выбери, какую карту скопировать' : 'Копировать пока нечего';
  if (d.kind === 'map') return 'Тапни закрытую цель, чтобы тайком посмотреть';
  if (d.kind === 'rock') return 'Тапни кусок туннеля, который обрушить';
  return cardTitle(sel.t);
}

function timerBar(pid) {
  const g = S.g;
  if (g.phase !== 'playing' || g.turn !== pid || !g.turnDeadline) return '';
  return `<i class="tbar"><i data-deadline="${g.turnDeadline}" data-total="${(g.settings?.turnTime || 60) * 1000}"></i></i>`;
}

function playerChip(p, g, T) {
  const known = [];
  if (p.role && p.id !== g.meId) known.push(`<span class="pc-role ${p.role}">${I(p.role, 13)}</span>`);
  if (p.gold != null && p.id !== g.meId) known.push(`<span class="pc-gold">${I('gold', 13)}${p.gold}</span>`);
  const sus = Object.entries(g.suspects || {}).filter(([, to]) => to === p.id).map(([from]) => from);
  const mySus = g.suspects?.[g.meId] === p.id;
  return `<div class="pchip ${p.id === g.turn ? 'turn' : ''} ${p.id === g.meId ? 'me' : ''} ${T.players.has(p.id) ? 'target' : ''} ${p.online ? '' : 'off'} ${mySus ? 'my-sus' : ''}" data-pid="${p.id}" style="--pc:${colorOf(p.id)}">
    <div class="pc-top"><span class="dot ${p.online ? 'on' : ''}"></span>${pAv(p.name, g.acc?.[p.id], 18)}<span class="pc-name">${esc(p.id === g.meId ? 'Ты' : p.name)}</span>${p.virtual ? `<i class="vdot ${p.ctrl}" title="${p.ctrl === 'bot' ? 'ходит бот' : 'ходит создатель'}"></i>` : ''}${p.id === g.hostId ? `<span class="crown">${I('crown', 13)}</span>` : ''}</div>
    <div class="pc-bot">${p.cards != null && (p.id === g.meId || !noLog(g)) ? `<span class="pc-cards">${I('deck', 13)}${p.cards}</span>` : ''}${known.join('')}
      <span class="pc-tools">${TOOLS.map((x) => p.broken[x] ? `<span class="broken" title="сломан(а) ${TOOL_NAME[x]}${p.brokenLeft?.[x] ? `, пройдёт через ${p.brokenLeft[x]} кр.` : ''}">${I(x, 16, { broken: true })}${p.brokenLeft?.[x] ? `<sub class="bl">${p.brokenLeft[x]}</sub>` : ''}</span>` : '').join('')}</span></div>
    ${sus.length ? `<div class="pc-sus" title="подозревают">${I('suspect', 12)}${sus.map((f) => `<span style="--pc:${colorOf(f)}">${esc(initial(pname(f)))}</span>`).join('')}</div>` : ''}
    ${timerBar(p.id)}
  </div>`;
}

// поле: общая отрисовка для игры и повтора
function boardBounds(board, extraKeys = []) {
  let minX = -1, maxX = 9, minY = -3, maxY = 3;
  const keys = Object.keys(board).concat(extraKeys);
  for (const k of keys) {
    const [x, y] = parseKey(k);
    minX = Math.min(minX, x - 1); maxX = Math.max(maxX, x + 1); minY = Math.min(minY, y - 1); maxY = Math.max(maxY, y + 1);
  }
  return { minX, maxX, minY, maxY };
}
function cellHTML(k, c, b, cw, ch, { cls = '', players, peek = '', label = '', g = S.g, pairs = null } = {}) {
  const [x, y] = parseKey(k);
  const by = c.by && CARDS[c.t]?.kind === 'path' ? `<span class="by" style="--pc:${colorOf(c.by, players)}">${esc(initial(pname(c.by, players)))}</span>` : '';
  const pk = pairs && pairs[k] != null ? `<span class="plink-badge" style="--lc:${PORTAL_COLORS[pairs[k] % PORTAL_COLORS.length]}">${pairs[k] + 1}</span>` : '';
  const extra = [c.collapsed ? 'collapsed' : '', CARDS[c.t]?.crumble ? 'crumble' : '', c.fixed ? 'fixed' : '', c.link ? 'portal' : ''].join(' ');
  return `<div class="cell ${cls} ${extra}" data-k="${k}" style="left:${(x - b.minX) * cw}px;top:${(y - b.minY) * ch}px">${cardImg(c.hidden ? 'GOAL' : c.t, c.rot, x * 7 + y * 13, pairs && pairs[k] != null ? { ...c, linkIdx: pairs[k] % 3 } : c, g)}${by}${pk}${peek}${label}</div>`;
}

function lastMove(g) { if (noLog(g)) return null; return (g.history || [])[g.history.length - 1] || null; }
// выбранная тайная карта (капкан ставится на поле)
function selSab() { return S.selSab ? (S.g?.sabHand || []).find((c) => c.id === S.selSab) || null : null; }
// где можно поставить капкан: пустая клетка, в квадрате 3x3 вокруг нет карт; область - поле ±4
function trapCells(g) {
  const res = {};
  const ks = Object.keys(g.board);
  let x0 = 0, x1 = 8, y0 = -2, y1 = 2;
  for (const k of ks) { const [x, y] = parseKey(k); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const mine = new Set((g.traps || []).map((t) => key(t.x, t.y)));
  for (let x = x0 - 4; x <= x1 + 4; x++) for (let y = y0 - 4; y <= y1 + 4; y++) {
    if (g.board[key(x, y)] || mine.has(key(x, y))) continue;
    let ok = true;
    for (let dx = -1; dx <= 1 && ok; dx++) for (let dy = -1; dy <= 1; dy++) if (g.board[key(x + dx, y + dy)]) { ok = false; break; }
    if (ok) res[key(x, y)] = true;
  }
  return res;
}

function renderGame() {
  document.body.classList.add('in-game');
  const g = S.g;
  const m = me();
  const wide = WIDE();
  const wrapPrev = document.getElementById('bw');
  const scroll = wrapPrev ? [wrapPrev.scrollLeft, wrapPrev.scrollTop] : null;
  const T = computeTargets();
  if (selSab()?.t === 'S_TRAP' && g.phase === 'playing') T.trap = trapCells(g); else if (S.selSab && !selSab()) S.selSab = null;
  if (selSab()?.t === 'S_ROT' && g.phase === 'playing') {
    T.rotc = new Set(Object.entries(g.board).filter(([, c]) => !c.hidden && CARDS[c.t]?.kind === 'path' && !CARDS[c.t].portal && !CARDS[c.t].exit).map(([k]) => k));
    for (const k of T.rotc) T.cardCells.add(k);
  }
  S.T = T;
  const blocked = !!(m && TOOLS.some((x) => m.broken[x]));
  const cur = g.players.find((p) => p.id === g.turn);
  const t0 = Date.now();
  const lm = lastMove(g);
  if (wide && tabOf(S.sideTab, g) === 'chat') markChatSeen();
  if (!wide && S.drawer && tabOf(S.drawer, g) === 'chat') markChatSeen();
  const unread = unreadCount();

  const cw = Math.round(CW * S.zoom), ch = Math.round(chOf(g) * S.zoom);
  const b = boardBounds(g.board, Object.keys(T.cells).concat((g.traps || []).map((t) => key(t.x, t.y))));
  if (T.trap) { // клетки капкана не должны раздувать поле: только внутри bbox ±1 рамки
    for (const k of Object.keys(T.trap)) { const [x, y] = parseKey(k); if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) delete T.trap[k]; }
  }
  const sel = selectedCard();
  const pairs = portalPairs(g.board);

  let cells = '';
  for (const [k, c] of Object.entries(g.board)) {
    const peek = c.hidden && g.peeks[k] ? `<span class="peek ${g.peeks[k]}">${I('eye', 12)}${I(g.peeks[k] === 'gold' ? 'gold' : 'coal', 14)}</span>` : '';
    const isLast = lm && (lm.a === 'path' || lm.a === 'dead') && key(lm.x, lm.y) === k && g.phase === 'playing';
    const cls = [
      T.cardCells.has(k) ? 'tgt-card' : '',
      isLast ? 'last' : '',
      S.anim.last === k && t0 - S.anim.at < 700 ? 'drop' : '',
      S.anim.flipped.has(k) && t0 - S.anim.flipAt < 1100 ? 'flip' : '',
      S.flash && S.flash.k === k && t0 - S.flash.at < 2500 ? 'flash' : '',
      lm && lm.a === 'map' && key(lm.x, lm.y) === k && g.phase === 'playing' ? 'peeked' : '',
    ].join(' ');
    const label = isLast ? `<span class="last-lbl" style="--pc:${colorOf(lm.pid)}">${esc(short(pname(lm.pid)))}</span>`
      : (lm && lm.a === 'map' && key(lm.x, lm.y) === k && g.phase === 'playing' ? `<span class="last-lbl" style="--pc:${colorOf(lm.pid)}">${I('eye', 11)} ${esc(short(pname(lm.pid)))}</span>` : '');
    cells += cellHTML(k, c, b, cw, ch, { cls, peek, label, pairs });
  }
  cells += portalLines(g.board, b, cw, ch);
  // след обвала
  if (lm && lm.a === 'rock' && g.phase === 'playing' && !g.board[key(lm.x, lm.y)]) {
    const k = key(lm.x, lm.y);
    cells += `<div class="cell rubble ${S.flash?.k === k && t0 - S.flash.at < 2500 ? 'flash' : ''}" data-k="${k}" style="left:${(lm.x - b.minX) * cw}px;top:${(lm.y - b.minY) * ch}px">${I('rock', Math.round(cw * 0.5))}<span class="last-lbl" style="--pc:${colorOf(lm.pid)}">${esc(short(pname(lm.pid)))}</span></div>`;
  }
  // свои капканы (видны только поставившему)
  if (g.phase === 'playing') for (const tp of g.traps || []) {
    cells += `<div class="cell trapmark" data-trapk="${key(tp.x, tp.y)}" style="left:${(tp.x - b.minX) * cw}px;top:${(tp.y - b.minY) * ch}px">${I('trap', Math.round(cw * 0.55))}<span class="trap-left">${tp.left}</span></div>`;
  }
  if (g.phase === 'playing') for (const r of g.rots || []) {
    cells += `<div class="cell rotmark" style="left:${(r.x - b.minX) * cw}px;top:${(r.y - b.minY) * ch}px">${I('rot', Math.round(cw * 0.42))}<span class="trap-left">${r.left}</span></div>`;
  }
  for (const k of Object.keys(T.trap || {})) {
    const [x, y] = parseKey(k);
    cells += `<div class="cell target trapt" data-trap="${k}" style="left:${(x - b.minX) * cw}px;top:${(y - b.minY) * ch}px"></div>`;
  }
  for (const [k, rots] of Object.entries(T.cells)) {
    const [x, y] = parseKey(k);
    const fits = rots.has(S.rot);
    const rot = fits ? S.rot : [...rots][0];
    const ghostCell = CARDS[sel.t].portal ? { open: portalMaskAt(g.board, x, y) } : null;
    cells += `<div class="cell target ${fits ? '' : 'alt'}" data-place="${k}" data-rot="${rot}" style="left:${(x - b.minX) * cw}px;top:${(y - b.minY) * ch}px"><div class="ghost">${cardImg(sel.t, rot, 1, ghostCell)}</div></div>`;
  }

  // слоты 7-8: тайные карты вредителя («Глубины»)
  const sabSlots = g.phase === 'playing' && modeOf(g) === 'deep' && m?.role === 'sab';
  // тайные карты вредителя - 7-я и 8-я карты в руке, после разделителя
  const sabCards = sabSlots ? (g.sabHand || []).slice(0, 2) : [];
  const n = g.hand.length + sabCards.length, mid = (n - 1) / 2;
  const fan = (i) => { const off = i - mid; return `--r:${(off * 1.6).toFixed(1)}deg;--y:${(off * off * 1.2).toFixed(1)}px`; };
  const hand = g.hand.map((c, i) => {
    const isSel = c.id === S.sel;
    const cls = ['hcard', isSel ? 'sel' : '', isSel && t0 - S.selAt < 400 ? 'pop' : '', CARDS[c.t].kind === 'path' && blocked ? 'blocked' : ''].join(' ');
    return `<button class="${cls}" data-cid="${c.id}" style="${fan(i)}" aria-label="${esc(cardTitle(c.t))}">${cardImg(c.t, isSel ? S.rot : 0)}</button>`;
  }).join('') + (sabCards.length ? `<span class="sab-sep" aria-hidden="true"></span>` : '') + sabCards.map((c, j) => {
    const isSel = S.selSab === c.id;
    return `<button class="hcard sabcard ${isSel ? 'sel' : ''}" data-sabid="${c.id}" style="${fan(g.hand.length + j)}" title="Тайная карта: видишь только ты" aria-label="Тайная карта: ${esc(cardTitle(c.t))}">${cardImg(c.t, 0, 2)}<span class="sab-tag">${I('sab', 11)}</span></button>`;
  }).join('');

  const mine = isMyTurn();
  const host = amHost();
  let turnbar;
  if (g.phase !== 'playing') turnbar = `<div class="turnbar done">${g.phase === 'gameEnd' ? 'Игра окончена' : `Раунд ${g.round} окончен`}</div>`;
  else if (mine) turnbar = `<div class="turnbar mine">${I('lamp', 18)}<b>Твой ход</b>${g.turnDeadline ? `<span class="tcount" data-deadline="${g.turnDeadline}"></span>` : ''}</div>`;
  else turnbar = `<div class="turnbar">Ходит ${cur ? nameTag(cur.id) : ''}${cur && !cur.online ? ' <span class="off-note">(не в сети, пропустим сами)</span>' : ''}
    ${g.turnDeadline ? `<span class="tsmall" data-deadline="${g.turnDeadline}"></span>` : ''}
    ${cur && !cur.online && host ? `<button class="btn ghost-dark xs" id="skip">Пропустить</button>` : ''}</div>`;

  const side = wide ? `<aside class="side plank">${sideHTML(S.sideTab)}</aside>` : '';
  $app.innerHTML = `
  <div class="game ${mine ? 'my-turn' : ''} ${wide ? 'wide' : ''} ${g.dark && g.phase === 'playing' ? 'is-dark' : ''} ${sq(g) ? 'square' : ''}">
    <div class="topbar plank">
      <button class="icon-btn" id="leave" aria-label="Выйти">${I('back', 20)}</button>
      <div class="tb-round"><b>Раунд ${g.round}</b><span>из ${g.rounds}</span></div>
      <div class="tb-deck" title="Карт в колоде">${I('deck', 16)}${g.deck}</div>
      <div class="tb-fill"></div>
      ${m?.role ? `<span class="role ${m.role}">${I(m.role, 16)}<span class="role-t">${m.role === 'dig' ? 'Искатель' : 'Вредитель'}</span></span>` : ''}
      <span class="tb-gold" title="Твоё золото">${I('gold', 16)}${m?.gold ?? 0}</span>
      <button class="icon-btn" id="help" aria-label="Правила">${I('help', 20)}</button>
      <button class="icon-btn" id="menu" aria-label="Меню">${I('menu', 20)}</button>
      ${wide ? '' : `<button class="icon-btn" id="openlog" aria-label="Чат и ходы">${I('chat', 20)}${unread ? `<span class="unread">${unread}</span>` : ''}</button>`}
    </div>
    ${asBarHTML()}
    ${turnbar}
    ${g.dark && g.phase === 'playing' ? `<div class="darkbar">${I('lamp', 16, { broken: true })} <b>Тьма:</b> ещё ${g.dark.left} ${plural(g.dark.left, 'круг', 'круга', 'кругов')}. Поле обновится в твой ход. </div>` : ''}
    <div class="game-body">
      <div class="game-main">
        <div class="prow"><div class="players">${g.players.map((p) => playerChip(p, g, T)).join('')}</div></div>
        <div class="boardbox">
          <div class="boardwrap" id="bw">
            <div class="board" id="brd" style="width:${(b.maxX - b.minX + 1) * cw}px;height:${(b.maxY - b.minY + 1) * ch}px;--cw:${cw}px;--ch:${ch}px">${cells}</div>
          </div>
          <div class="zoom">
            <button class="icon-btn" id="zin" aria-label="Крупнее">${I('zoomIn', 18)}</button>
            <button class="icon-btn" id="zout" aria-label="Мельче">${I('zoomOut', 18)}</button>
            <button class="icon-btn" id="zc" aria-label="Всё поле">${I('center', 18)}</button>
          </div>
          ${g.phase !== 'playing' ? `<div class="end-btns"><button class="btn ghost-dark sm" id="rpbtn">${I('replay', 16)} Повтор</button><button class="btn lamp sm" id="resbtn">${I('trophy', 16)} ${g.phase === 'gameEnd' ? 'Итоги игры' : 'Итоги раунда'}</button></div>` : ''}
        </div>
        <div class="tray plank ${g.phase === 'playing' ? '' : 'hidden'}">
          ${noLog(g) ? '' : `<div class="lastmove">${lm ? moveText(lm, g.players) : 'Раунд начался'}</div>`}
          <div class="hint">${esc(hintText(T, blocked))}</div>${puppetSwitch()}
          ${copyPanel(sel, mine)}
          <div class="hand ${n > 5 ? 'many' : ''}">${hand || `<div class="empty light">Карт больше нет</div>`}</div>
          <div class="actions">
            <button class="btn ghost-dark react-btn" id="reactb" aria-label="Реакция">${I('smile', 20)}</button>
            ${mine ? `<button class="btn ghost-dark" id="rot" ${!sel || CARDS[sel.t].kind !== 'path' || CARDS[sel.t].portal ? 'disabled' : ''}>${I('rotate', 18)} Повернуть</button>
            <button class="btn ghost-dark pass" id="disc" ${!sel ? 'disabled' : ''}>${I('discard', 18)} Пас</button>` : `<div class="wait-note">Ждём ход ${cur ? esc(cur.name) : ''}</div>`}
          </div>
        </div>
      </div>
      ${side}
    </div>
    ${!wide && S.drawer ? drawerHTML() : ''}
  </div>`;

  // масштаб/прокрутка
  const bw = document.getElementById('bw');
  const brd = document.getElementById('brd');
  if (S.needFit) {
    S.needFit = false;
    const fz = fitZoom(bw, g.board);
    if (Math.abs(fz - S.zoom) > 0.01) { S.zoom = fz; S.needCenter = true; return renderGame(); }
    S.needCenter = true;
  }
  if (S.anchor && S.layout?.cw) {
    const k = cw / S.anchor.cw;
    bw.scrollLeft = brd.offsetLeft + S.anchor.cx * k - S.anchor.mx;
    bw.scrollTop = brd.offsetTop + S.anchor.cy * k - S.anchor.my;
    S.anchor = null;
  } else if (S.needCenter || !scroll) {
    S.needCenter = false;
    const cb = contentBox(g.board);
    const midX = ((cb.x0 + cb.x1) / 2 - b.minX + 0.5) * cw + brd.offsetLeft, midY = ((cb.y0 + cb.y1) / 2 - b.minY + 0.5) * ch + brd.offsetTop;
    bw.scrollLeft = midX - bw.clientWidth / 2;
    bw.scrollTop = midY - bw.clientHeight / 2;
  } else {
    const L = S.layout, same = L && L.cw === cw;
    bw.scrollLeft = scroll[0] + (same ? (L.minX - b.minX) * cw : 0);
    bw.scrollTop = scroll[1] + (same ? (L.minY - b.minY) * ch : 0);
  }
  S.layout = { minX: b.minX, minY: b.minY, cw, ch };

  document.getElementById('leave').onclick = leaveRoom;
  document.getElementById('help').onclick = showHelp;
  document.getElementById('menu').onclick = showMenu;
  const ol = document.getElementById('openlog'); if (ol) ol.onclick = () => { S.drawer = S.drawer ? null : 'log'; renderGame(); };
  document.getElementById('zin').onclick = () => zoomAt(S.zoom * 1.2);
  document.getElementById('zout').onclick = () => zoomAt(S.zoom / 1.2);
  document.getElementById('zc').onclick = () => { S.needFit = true; renderGame(); };
  const skip = document.getElementById('skip'); if (skip) skip.onclick = () => send({ type: 'skip' });
  const rb = document.getElementById('resbtn'); if (rb) rb.onclick = () => showResult();
  const rpb = document.getElementById('rpbtn'); if (rpb) rpb.onclick = openReplay;
  document.getElementById('reactb').onclick = () => reactSheet(null);

  document.querySelectorAll('.hcard[data-sabid]').forEach((el) => el.onclick = () => {
    const c = (g.sabHand || []).find((x) => x.id === +el.dataset.sabid); if (!c) return;
    S.sel = null;
    if (c.t === 'S_TRAP' || c.t === 'S_ROT') { S.selSab = S.selSab === c.id ? null : c.id; return renderGame(); }
    S.selSab = null;
    playSabCard(c);
  });
  document.querySelectorAll('[data-trap]').forEach((el) => el.onclick = () => {
    const [x, y] = parseKey(el.dataset.trap);
    const c = selSab(); if (!c) return;
    send({ type: 'sab', cardId: c.id, x, y }); sfx('trap'); S.selSab = null;
  });
  document.querySelectorAll('.cell.trapmark').forEach((el) => el.onclick = () => toast('Твой капкан. Кто построит вплотную - сломает вагонетку.'));
  document.querySelectorAll('.hcard[data-cid]').forEach((el) => el.onclick = () => {
    S.selSab = null;
    const id = +el.dataset.cid;
    if (S.sel === id && CARDS[selectedCard().t].kind === 'path' && !CARDS[selectedCard().t].portal) { S.rot = (S.rot + rotStep()) % 4; S.selAt = 0; }
    else { S.sel = id; S.rot = 0; S.selAt = Date.now(); }
    renderGame();
  });
  const rotb = document.getElementById('rot'); if (rotb) rotb.onclick = () => { S.rot = (S.rot + rotStep()) % 4; renderGame(); };
  document.querySelectorAll('[data-as]').forEach((el) => el.onclick = () => switchAs(el.dataset.as || null));
  document.querySelectorAll('[data-copy]').forEach((el) => el.onclick = () => {
    const c = selectedCard(); if (!c) return;
    send({ type: 'copy', cardId: c.id, pick: el.dataset.copy }); sfx('copy');
  });
  document.querySelectorAll('.cell.portal').forEach((el) => el.addEventListener('click', () => {
    if (el.classList.contains('tgt-card')) return;
    const c = g.board[el.dataset.k]; if (!c?.link) return;
    document.querySelectorAll(`.cell[data-k="${el.dataset.k}"], .cell[data-k="${c.link}"]`).forEach((x) => { x.classList.remove('pflash'); void x.offsetWidth; x.classList.add('pflash'); });
    toast(CARDS[c.t].exit ? 'Выход портала. Вход отмечен тем же номером.' : 'Портал. Путь продолжается из выхода с тем же номером.');
  }));
  document.querySelectorAll('.cell.crumble').forEach((el) => el.addEventListener('click', () => {
    if (el.classList.contains('tgt-card')) return;
    toast(el.classList.contains('fixed') ? 'Укреплённый туннель: больше не осыпается.' : el.classList.contains('collapsed') ? 'Туннель осыпался. Через ход снова откроется. ' : 'Осыпающийся туннель: 2 хода открыт, потом 1 ход завален. ');
  }));
  maybeSteal();
  const disc = document.getElementById('disc'); if (disc) disc.onclick = () => {
    const c = selectedCard(); if (!c) return;
    send({ type: 'discard', cardId: c.id }); S.sel = null;
  };
  document.querySelectorAll('[data-place]').forEach((el) => el.onclick = () => {
    const [x, y] = parseKey(el.dataset.place);
    send({ type: 'play', action: 'path', cardId: S.sel, x, y, rot: +el.dataset.rot });
    S.sel = null; S.rot = 0;
  });
  document.querySelectorAll('.cell.tgt-card').forEach((el) => el.onclick = async () => {
    const [x, y] = parseKey(el.dataset.k);
    if (selSab()?.t === 'S_ROT') return rotDelay(selSab(), x, y);
    const c = selectedCard();
    if (!c) return;
    const kind = CARDS[c.t].kind;
    const act = S.T?.act?.[el.dataset.k];
    if (kind === 'drill') return drillPanel(c, x, y);
    if (act === 'unblock') { send({ type: 'play', action: 'unblock', cardId: c.id, x, y }); sfx('fix'); S.sel = null; return; }
    if (kind === 'rock') {
      const cell = g.board[el.dataset.k];
      const who = cell?.by ? pname(cell.by) : null;
      if (!(await ask('Обрушить этот кусок?', who ? `Его клал ${esc(who)}.` : '', 'Обрушить', true))) return;
    }
    send({ type: 'play', action: kind === 'fix' ? (act || 'shore') : kind, cardId: c.id, x, y });
    S.sel = null;
  });
  document.querySelectorAll('.pchip').forEach((el) => el.onclick = () => {
    if (el.classList.contains('target')) return playTool(el.dataset.pid);
    playerSheet(el.dataset.pid);
  });
  document.querySelectorAll('[data-mv]').forEach((el) => el.onclick = () => flashMove(+el.dataset.mv));
  bindBoardGestures(bw, brd);
  if (!wide && S.drawer) bindDrawer();
  if (wide) bindSide();
  tick(true);

  if ((g.phase === 'roundEnd' || g.phase === 'gameEnd') && S.resFor !== g.gameNo + ':' + g.round + g.phase) {
    const k0 = g.gameNo + ':' + g.round + g.phase;
    S.resFor = k0;
    setTimeout(() => { if (S.g && S.g.gameNo + ':' + S.g.round + S.g.phase === k0 && !S.rp) showResult(); }, S.anim.flipped.size ? 1300 : 300);
  }
}

// ---------- режим тестировщика в игре ----------
function asBarHTML() {
  if (!S.asPid || !S.raw) return '';
  const p = S.raw.players.find((x) => x.id === S.asPid);
  const role = S.raw.puppets?.[S.asPid]?.role;
  const turn = S.raw.turn === S.asPid;
  return `<div class="asbar">${I(role === 'sab' ? 'sab' : 'dig', 16)} ${turn ? 'Ты ходишь за' : 'Смотришь глазами'} <b>${esc(p?.name || '?')}</b> (${role === 'sab' ? 'вредитель' : 'искатель'})
    ${S.asManual || !turn ? '<button class="btn ghost-dark xs" data-as="">вернуться к себе</button>' : ''}</div>`;
}
function puppetSwitch() {
  if (!testMode() || S.raw.phase !== 'playing') return '';
  const virt = S.raw.players.filter((p) => p.virtual);
  if (!virt.length) return '';
  const opts = [[null, 'Я'], ...virt.map((p) => [p.id, p.name])];
  return `<div class="as-switch"><span>Глазами:</span>${opts.map(([id, n]) => {
    const p = id && S.raw.players.find((x) => x.id === id);
    return `<button class="${(S.asPid || null) === id ? 'on' : ''}" data-as="${id || ''}" style="--pc:${colorOf(id || S.raw.meId, S.raw.players)}">${esc(short(n))}${p ? `<i class="vdot ${p.ctrl}" title="${p.ctrl === 'bot' ? 'бот' : 'ходишь ты'}"></i>` : ''}</button>`;
  }).join('')}</div>`;
}
function switchAs(pid) {
  S.selSab = null;
  S.asPid = pid || null;
  S.asManual = !!pid;
  S.sel = null; S.rot = 0;
  S.g = effective(S.raw);
  renderGame();
}

// «Копия»: выбор одной из последних сыгранных карт
function copyPanel(sel, mine) {
  if (!sel || !mine || CARDS[sel.t].kind !== 'copy') return '';
  const rec = S.g.recent || [];
  if (!rec.length) return `<div class="copy-panel empty-c">Копировать пока нечего: ещё никто не сыграл карту.</div>`;
  return `<div class="copy-panel"><span class="cp-l">Скопировать:</span>${[...new Set(rec)].map((t) => `<button class="cp-card" data-copy="${t}" aria-label="${esc(cardTitle(t))}">${cardImg(t, 0, 5)}</button>`).join('')}</div>`;
}

// тайные карты вредителя: в любой момент раунда
const SAB_INFO = {
  S_DARK: ['Тьма', 'Наступает в конце круга (так не поймут, кто её наслал). На 2 круга у всех поле замирает (видно только в свой ход), метки авторов пропадают.'],
  S_FORGE: ['Подлог', 'Случайная туннельная карта случайного игрока тайно станет тупиком на 3 его хода.'],
  S_STEAL: ['Кража', 'Выбери игрока и забери одну из 3 его случайных карт. Не работает, если колода пуста.'],
  S_FALSE: ['Ложный след', 'Следующий, кто посмотрит цель картой сокровищ (в течение «игроки × 2 минус вредители» ходов), увидит обратное: золото вместо угля и наоборот.'],
  S_ROT: ['Гниль', 'Выбери туннель на поле - через 1-N ходов (N - число игроков, решаешь ты) он сам обвалится. Никто не узнает, кто это сделал.'],
  S_RUST: ['Ржавчина', 'Следующий ремонт в ближайшие 2 круга рассыплется в руках и не сработает.'],
  S_DRAFT: ['Сквозняк', 'В конце круга случайный туннель на поле повернётся на случайный угол (бывает и на все 360°).'],
  S_STALL: ['Заминка', 'В конце круга случайный игрок пропустит свой следующий ход. Это можешь оказаться и ты.'],
  S_TRAP: ['Капкан', 'Ставится на пустую клетку, вокруг которой (и по диагонали) нет карт. Живёт 5 ходов (любых игроков), видишь его только ты. Кто построит вплотную - сломает вагонетку.'],
};
// одна тайная карта: подтверждение и розыгрыш
async function playSabCard(c) {
  const g = S.g;
  if (g.phase !== 'playing') return;
  if (c.t === 'S_STEAL') { if (!g.deck) return toast('Колода пуста - кража не сработает', true); return stealTarget(c); }
  if (!(await ask(`Сыграть «${SAB_INFO[c.t][0]}»?`, SAB_INFO[c.t][1] + '<br><span class="note">Тайные карты играются в любой момент и хода не тратят. Никто не узнает, что это ты.</span>', 'Сыграть', true))) return;
  send({ type: 'sab', cardId: c.id });
  sfx({ S_DARK: 'dark', S_RUST: 'rust', S_DRAFT: 'draft', S_STALL: 'stall' }[c.t] || 'steal');
}
// гниль: выбрать, через сколько ходов туннель обвалится
function rotDelay(card, x, y) {
  modal(`<h2>Когда обвалится?</h2>
    <p class="note center">Туннель сгниёт и рухнет сам. Видишь отсчёт только ты.</p>
    <div class="choice">${Array.from({ length: S.g.players.length }, (_, i) => i + 1).map((n) => `<button class="btn ghost" data-d="${n}">Через ${n} ${plural(n, 'ход', 'хода', 'ходов')}</button>`).join('')}</div>
    <button class="btn ghost-dark wide" id="mc">Отмена</button>`, (root, close) => {
    root.querySelector('#mc').onclick = close;
    root.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => {
      close();
      send({ type: 'sab', cardId: card.id, x, y, delay: +b.dataset.d });
      sfx('dead'); S.selSab = null; renderGame();
    });
  }, 'narrow');
}
// обыск: что в руке у игрока
function showReveal(m) {
  sfx('map');
  modal(`<h2>Рука: ${esc(m.name)}</h2>
    ${m.cards.length ? `<div class="reveal-cards">${m.cards.map((t, i) => `<div class="rv-card" title="${esc(cardTitle(t))}">${cardImg(t, 0, i + 3)}</div>`).join('')}</div>` : '<p class="note center">Пусто - ни одной карты.</p>'}
    <p class="note center">Тайные карты вредителя обыск не показывает.</p>
    <button class="btn lamp wide" id="ok">Понятно</button>`, (root, close) => { root.querySelector('#ok').onclick = close; }, 'narrow');
}
// бур: выбрать новую карту и поворот
const DRILL_TYPES = ['X', 'TV', 'TH', 'IV', 'IH', 'LA', 'LB', 'dX', 'dTV', 'dTH', 'dIV', 'dIH', 'dLA', 'dLB', 'dN', 'dE'];
function drillPanel(card, x, y) {
  let pick = S.g.board[key(x, y)]?.t;
  if (!DRILL_TYPES.includes(pick)) pick = 'X';
  let rot = 0;
  modal(`<h2>Во что перебурить?</h2>
    <div class="drill-wrap"><div class="drill-prev" id="dp"></div>
      <div class="drill-side"><button class="btn ghost" id="drot">${I('rotate', 18)} Повернуть</button>
      <p class="note">Соседние туннели подстроятся под новую карту. Старт и цели не меняются.</p></div></div>
    <div class="drill-grid">${DRILL_TYPES.map((t) => `<button class="dg-card" data-t="${t}" title="${esc(cardTitle(t))}">${cardImg(t, 0, 4)}</button>`).join('')}</div>
    <div class="btn-row"><button class="btn ghost" id="dc">Отмена</button><button class="btn lamp" id="dok">Бурить</button></div>`, (root, close) => {
    const upd = () => {
      root.querySelector('#dp').innerHTML = cardImg(pick, rot, 4);
      root.querySelectorAll('.dg-card').forEach((b) => b.classList.toggle('on', b.dataset.t === pick));
    };
    upd();
    root.querySelectorAll('.dg-card').forEach((b) => b.onclick = () => { pick = b.dataset.t; upd(); });
    root.querySelector('#drot').onclick = () => { rot = (rot + rotStep()) % 4; upd(); };
    root.querySelector('#dc').onclick = close;
    root.querySelector('#dok').onclick = () => {
      close();
      send({ type: 'play', action: 'drill', cardId: card.id, x, y, pick, rot });
      sfx('rock'); S.sel = null;
    };
  }, 'narrow');
}
function stealTarget(card) {
  const g = S.g;
  const others = g.players.filter((p) => p.id !== g.meId && (p.cards == null || p.cards > 0));
  modal(`<h2>У кого украсть?</h2>
    <div class="choice">${others.map((p) => `<button class="btn ghost" data-t="${p.id}">${pAv(p.name, S.g?.acc?.[p.id], 24, { ring: colorOf(p.id) })} ${esc(p.name)}${p.cards != null ? ` · ${p.cards} ${plural(p.cards, 'карта', 'карты', 'карт')}` : ''}</button>`).join('')}</div>
    <button class="btn ghost-dark wide" id="mc">Отмена</button>`, (root, close) => {
    root.querySelector('#mc').onclick = close;
    root.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { close(); send({ type: 'sab', cardId: card.id, target: b.dataset.t }); });
  }, 'narrow bottom');
}
// вору пришёл выбор из 3 карт
function maybeSteal() {
  const g = S.g, off = g?.stealOffer;
  if (!off || !off.cards?.length) return;
  const sig = off.target + ':' + off.cards.map((c) => c.id).join(',');
  if (S.stealShownFor === sig) return;
  S.stealShownFor = sig;
  const until = Date.now() + 30000;
  modal(`<h2>Что украдём?</h2>
    <p class="note center">У игрока ${nameTag(off.target)}. Осталось <b id="stc">30</b> с, потом карта выберется сама.</p>
    <div class="steal-cards">${off.cards.map((c) => `<button class="st-card" data-st="${c.id}" aria-label="${esc(cardTitle(c.t))}">${cardImg(c.t, 0, 4)}</button>`).join('')}</div>`, (root, close) => {
    const tmr = setInterval(() => {
      const el = root.querySelector('#stc');
      if (!el || !document.body.contains(el)) return clearInterval(tmr);
      el.textContent = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (Date.now() > until) { clearInterval(tmr); close(); }
    }, 500);
    root.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => { clearInterval(tmr); close(); send({ type: 'stealPick', cardId: +b.dataset.st }); sfx('steal'); });
  }, 'narrow sticky');
}

// область, которую стоит показать целиком: старт, цели и уже лежащие карты
function contentBox(board) {
  let x0 = 0, x1 = 8, y0 = -2, y1 = 2;
  for (const k of Object.keys(board)) { const [x, y] = parseKey(k); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, x1, y0, y1 };
}
function fitZoom(bw, board) {
  const c = contentBox(board);
  const cols = c.x1 - c.x0 + 1.4, rows = c.y1 - c.y0 + 1.4;
  const zw = (bw.clientWidth - (bw.clientWidth < 700 ? 60 : 24)) / (cols * CW), zh = (bw.clientHeight - 24) / (rows * chOf());
  // на узком экране главное - ширина (по вертикали можно прокрутить)
  const z = bw.clientWidth < 700 ? Math.min(zw, Math.max(zh, zw * 0.85)) : Math.min(zw, zh);
  return clampZ(Math.min(z, 1.6));
}

function flashMove(n) {
  const mv = S.g.history.find((x) => x.n === n);
  if (!mv) return;
  if (mv.x != null) {
    S.flash = { k: key(mv.x, mv.y), at: Date.now() };
    if (!WIDE()) S.drawer = null;
    renderGame();
    const el = document.querySelector(`.cell[data-k="${S.flash.k}"]`);
    if (el) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  } else if (mv.target) {
    if (!WIDE()) { S.drawer = null; renderGame(); }
    const chip = document.querySelector(`.pchip[data-pid="${mv.target}"]`);
    if (chip) { chip.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); chip.classList.add('flash'); setTimeout(() => chip.classList.remove('flash'), 2200); }
  }
}

// ---------- таймеры ----------
function tick(force = false) {
  const t = now();
  document.querySelectorAll('[data-deadline]').forEach((el) => {
    const left = Math.max(0, +el.dataset.deadline - t);
    if (el.dataset.total) el.style.width = `${Math.min(100, (left / +el.dataset.total) * 100)}%`;
    else {
      const s = Math.ceil(left / 1000);
      el.textContent = el.classList.contains('tcount') ? (s <= 10 ? `${s}` : `${s} с`) : `${s} с`;
      el.classList.toggle('hurry', s <= 10);
    }
  });
  document.querySelectorAll('[data-countdown]').forEach((el) => {
    const s = Math.max(0, Math.ceil((+el.dataset.countdown - t) / 1000));
    el.textContent = `${s} с`;
  });
  if (!force && isMyTurn() && S.g.turnDeadline) {
    const s = Math.ceil((S.g.turnDeadline - t) / 1000);
    if (s <= 10 && s > 0 && s !== S.lastTick) { S.lastTick = s; sfx('tick'); }
  }
}
setInterval(() => tick(), 250);

// ---------- масштаб: кнопки, двойной тап, два пальца ----------
function zoomAt(z, mx, my) {
  const bw = document.getElementById('bw'), brd = document.getElementById('brd');
  z = clampZ(z);
  if (!bw || Math.abs(z - S.zoom) < 0.001) return;
  if (mx == null) { mx = bw.clientWidth / 2; my = bw.clientHeight / 2; }
  S.anchor = { cx: bw.scrollLeft + mx - brd.offsetLeft, cy: bw.scrollTop + my - brd.offsetTop, mx, my, cw: S.layout.cw };
  S.zoom = z;
  renderGame();
}

function bindBoardGestures(bw, brd) {
  let pin = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  bw.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    const r = bw.getBoundingClientRect();
    const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
    const my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
    pin = { d: dist(e.touches), mx, my, cx: bw.scrollLeft + mx - brd.offsetLeft, cy: bw.scrollTop + my - brd.offsetTop, s: 1 };
    brd.style.transformOrigin = `${pin.cx}px ${pin.cy}px`;
    brd.classList.add('pinching');
    S.pinching = true;
  }, { passive: true });
  bw.addEventListener('touchmove', (e) => {
    if (!pin || e.touches.length !== 2) return;
    e.preventDefault();
    const z = clampZ(S.zoom * dist(e.touches) / pin.d);
    pin.s = z / S.zoom;
    brd.style.transform = `scale(${pin.s})`;
  }, { passive: false });
  const end = (e) => {
    if (!pin || e.touches.length >= 2) return;
    const p = pin; pin = null; S.pinching = false;
    if (Math.abs(p.s - 1) < 0.03) {
      brd.style.transform = ''; brd.classList.remove('pinching');
      if (S.pendingRender) { S.pendingRender = false; renderRoom(); }
      return;
    }
    S.pendingRender = false;
    S.anchor = { cx: p.cx, cy: p.cy, mx: p.mx, my: p.my, cw: S.layout.cw };
    S.zoom = clampZ(S.zoom * p.s);
    renderRoom();
  };
  bw.addEventListener('touchend', end);
  bw.addEventListener('touchcancel', end);
  bw.addEventListener('dblclick', (e) => {
    if (e.target.closest('.target, .tgt-card')) return;
    const r = bw.getBoundingClientRect();
    zoomAt(S.zoom < 1.2 ? S.zoom * 1.6 : S.zoom / 1.6, e.clientX - r.left, e.clientY - r.top);
  });
}

async function playTool(pid) {
  const c = selectedCard(); if (!c) return;
  const d = CARDS[c.t];
  const target = S.g.players.find((p) => p.id === pid);
  if (d.kind === 'search') {
    send({ type: 'play', action: 'search', cardId: c.id, target: pid }); sfx('map');
    S.sel = null;
    return;
  }
  if (false) {
    send({ type: 'play', action: 'tool', cardId: c.id, target: pid, tool: 'lamp' });
    S.sel = null;
    return;
  }
  if (d.kind === 'fix') {
    const opts = d.tools.filter((x) => target.broken[x]);
    if (opts.length > 1) {
      return modal(`<h2>Что чиним?</h2><div class="choice">${opts.map((x) => `<button class="btn ghost" data-t="${x}">${I(x, 22)} ${TOOL_NAME[x]}</button>`).join('')}</div><button class="btn ghost-dark wide" id="mc">Отмена</button>`, (root, close) => {
        root.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { close(); send({ type: 'play', action: 'tool', cardId: c.id, target: pid, tool: b.dataset.t }); S.sel = null; });
        root.querySelector('#mc').onclick = close;
      }, 'narrow');
    }
    send({ type: 'play', action: 'tool', cardId: c.id, target: pid, tool: opts[0] });
  } else {
    if (pid === S.g.meId && !(await ask('Сломать самому себе?', `Пока не починят ${TOOL_ACC[d.tools[0]]}, ты не сможешь класть туннели.`, 'Сломать', true))) return;
    send({ type: 'play', action: 'tool', cardId: c.id, target: pid });
  }
  S.sel = null;
}

// ---------- игроки: подозрение и реакции ----------
// меню игрока в лобби (в партии - плашка игрока playerSheet)
playerMenus((pid) => { const p = S.g?.players.find((x) => x.id === pid); return p ? { name: p.name, acc: S.g.acc?.[pid] } : null; });

function playerSheet(pid) {
  const g = S.g;
  const p = g.players.find((x) => x.id === pid);
  if (!p) return;
  const isMe = pid === g.meId;
  const mySus = g.suspects?.[g.meId] === pid;
  const susBy = Object.entries(g.suspects || {}).filter(([, to]) => to === pid).map(([f]) => pname(f));
  modal(`
    <div class="ps-head" style="--pc:${colorOf(pid)}">${pAv(p.name, g.acc?.[pid], 44, { ring: colorOf(pid) })}
      <div><h2>${esc(p.name)}${isMe ? ' (ты)' : ''}</h2>
      <p class="note">${p.online ? 'в сети' : 'не в сети'}${p.cards != null ? ` · карт в руке: ${p.cards}` : ''}${TOOLS.some((x) => p.broken[x]) ? ' · сломано: ' + TOOLS.filter((x) => p.broken[x]).map((x) => TOOL_NAME[x]).join(', ') : ''}</p></div></div>
    ${g.acc?.[pid] ? `<div class="btn-row">${profileItemsHTML(g.acc[pid], 'btn ghost sm')}</div>` : ''}
    ${susBy.length ? `<p class="note">Подозревают: ${susBy.map(esc).join(', ')}</p>` : ''}
    ${p.virtual && amHost() ? `<div class="btn-row"><button class="btn ${p.ctrl === 'host' ? 'lamp' : 'ghost'} sm" data-pc="host">Хожу я</button><button class="btn ${p.ctrl === 'bot' ? 'lamp' : 'ghost'} sm" data-pc="bot">Бот</button><button class="btn ghost sm" data-eyes="${p.id}">Глазами</button></div>` : ''}
    ${!isMe && !p.online && amHost() && g.phase !== 'lobby' ? `<button class="btn ghost wide" id="kickp">${I('close', 18)} Исключить из игры</button>` : ''}
    ${!isMe && g.phase === 'playing' ? `<button class="btn ${mySus ? 'ghost' : 'rust'} wide" id="sus">${I('suspect', 18)} ${mySus ? 'Снять подозрение' : 'Подозреваю его'}</button>` : ''}
    <div class="react-grid">${REACTIONS.map(([k, e]) => `<button class="rx" data-r="${k}" aria-label="${k}">${e}</button>`).join('')}</div>
    <p class="note center">${isMe ? 'Реакция всем' : `Реакция для ${esc(p.name)}`}</p>`, (root, close) => {
    wireProfileItems(root, g.acc?.[pid]);
    const s = root.querySelector('#sus');
    if (s) s.onclick = () => { send({ type: 'suspect', target: mySus ? null : pid }); close(); };
    root.querySelectorAll('[data-pc]').forEach((b) => b.onclick = () => { send({ type: 'botCtrl', id: pid, ctrl: b.dataset.pc }); close(); });
    const ey = root.querySelector('[data-eyes]'); if (ey) ey.onclick = () => { close(); switchAs(pid); };
    const kp = root.querySelector('#kickp');
    if (kp) kp.onclick = async () => { close(); if (await ask(`Исключить ${esc(p.name)}?`, 'Он не в сети. Его карты уйдут из игры, а вернуться в эту партию он не сможет.', 'Исключить', true)) send({ type: 'kick', id: pid }); };
    root.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { send({ type: 'react', r: b.dataset.r, to: isMe ? null : pid }); close(); });
  }, 'narrow bottom');
}
function reactSheet() {
  modal(`<h2>Реакция всем</h2>
    <div class="react-grid">${REACTIONS.map(([k, e]) => `<button class="rx" data-r="${k}">${e}</button>`).join('')}</div>
    <p class="note center">Чтобы адресовать кому-то, тапни его плашку сверху.</p>`, (root, close) => {
    root.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { send({ type: 'react', r: b.dataset.r }); close(); });
  }, 'narrow bottom');
}
function showReaction(m) {
  sfx('react');
  const chip = document.querySelector(`.pchip[data-pid="${m.from}"]`) || document.querySelector(`.crew`);
  const r = chip ? chip.getBoundingClientRect() : { left: window.innerWidth / 2, top: 80, width: 0, height: 0 };
  const el = document.createElement('div');
  el.className = 'bubble';
  const from = pname(m.from);
  el.innerHTML = `<span class="bx">${REACT[m.r] || '❔'}</span><span class="bt" style="--pc:${colorOf(m.from)}">${esc(from)}${m.to ? ` → ${esc(m.to === S.g?.meId ? 'тебе' : pname(m.to))}` : ''}</span>`;
  el.style.left = `${Math.max(40, Math.min(window.innerWidth - 40, r.left + r.width / 2))}px`;
  el.style.top = `${Math.max(50, r.top + r.height + 4)}px`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2300);
  setTimeout(() => el.remove(), 2700);
}

function showMenu() {
  const g = S.g;
  const host = amHost();
  modal(`<h2>Меню</h2>
    <div class="choice">
      <button class="btn ghost" id="snd">${I(soundOn() ? 'sound' : 'mute', 20)} Звук: ${soundOn() ? 'включён' : 'выключен'}</button>
      <button class="btn ghost" id="rules">${I('help', 20)} Правила</button>
      ${host ? `<button class="btn ghost" id="rs">${I('restart', 20)} Новая игра (с 1 раунда)</button>
      <button class="btn ghost" id="lb">${I('players', 20)} Вернуться в лобби</button>` : ''}
      <button class="btn ghost" id="lv">${I('back', 20)} Выйти из комнаты</button>
    </div>
    <button class="btn ghost-dark wide" id="mc">Закрыть</button>`, (root, close) => {
    root.querySelector('#snd').onclick = () => { setSound(!soundOn()); if (soundOn()) sfx('fix'); close(); showMenu(); };
    root.querySelector('#rules').onclick = () => { close(); showHelp(); };
    const rs = root.querySelector('#rs'); if (rs) rs.onclick = async () => { close(); if (await ask('Начать новую игру?', 'Золото обнулится, все начнут с первого раунда.', 'Начать')) send({ type: 'restart' }); };
    const lb = root.querySelector('#lb'); if (lb) lb.onclick = async () => { close(); if (await ask('Вернуться в лобби?', 'Текущая игра закончится.', 'В лобби')) send({ type: 'toLobby' }); };
    root.querySelector('#lv').onclick = () => { close(); leaveRoom(); };
    root.querySelector('#mc').onclick = close;
  }, 'narrow bottom');
}

// ---------- журнал и чат ----------
function movesHTML() {
  const g = S.g;
  const h = g.history || [];
  const roles = g.phase !== 'playing' ? g.result?.roles : null;
  if (!h.length) return `<div class="empty">В этом раунде ещё никто не ходил.</div>`;
  return `<div class="msg sys">Раунд ${g.round}</div>` + h.map((mv) => {
    const click = mv.x != null || (mv.target && mv.target !== mv.pid);
    return `<div class="mv ${click ? 'click' : ''} ${mv.a}" ${click ? `data-mv="${mv.n}"` : ''}><span class="mv-n">${mv.n}</span><span>${moveText(mv, g.players, roles)}</span>${mv.x != null ? `<span class="mv-loc">${I('eye', 12)}</span>` : ''}</div>`;
  }).join('');
}
// «Глубины» во время раунда: журнала нет совсем, только чат (важные события приходят всплывашками)
function tabOf(tab, g = S.g) { return noLog(g) ? 'chat' : tab; }
function sideHTML(tab) {
  const g = S.g;
  tab = tabOf(tab, g);
  return `<div class="tabs">
      ${noLog(g) ? `<div class="tab-title">${I('chat', 16)} Чат</div>` : `<button class="${tab === 'log' ? 'on' : ''}" data-tab="log">${I('log', 16)} Ходы</button>
      <button class="${tab === 'chat' ? 'on' : ''}" data-tab="chat">${I('chat', 16)} Чат${tab !== 'chat' && unreadCount() ? `<span class="unread inline">${unreadCount()}</span>` : ''}</button>`}
    </div>
    <div class="dbody paper" id="dbody">${tab === 'chat' ? chatHTML(g.chat) : movesHTML()}</div>
    ${tab === 'chat' ? `<div class="chat-input"><input id="ci" maxlength="200" placeholder="Написать…"><button class="btn lamp sm" id="cs" aria-label="Отправить">${I('chat', 18)}</button></div>` : ''}`;
}
function drawerHTML() {
  return `<div class="drawer-shade" id="dshade"></div><aside class="drawer plank">${sideHTML(S.drawer)}
    <button class="icon-btn dclose" id="dclose" aria-label="Закрыть">${I('close', 18)}</button></aside>`;
}
function bindDrawer() {
  const b = document.getElementById('dbody'); b.scrollTop = b.scrollHeight;
  document.querySelectorAll('.drawer [data-tab]').forEach((x) => x.onclick = () => { S.drawer = x.dataset.tab; renderGame(); });
  const close = () => { S.drawer = null; renderGame(); };
  document.getElementById('dclose').onclick = close;
  document.getElementById('dshade').onclick = close;
  bindChatInput();
}
function bindSide() {
  const b = document.getElementById('dbody'); if (b) b.scrollTop = b.scrollHeight;
  document.querySelectorAll('.side [data-tab]').forEach((x) => x.onclick = () => { S.sideTab = x.dataset.tab; renderGame(); });
  bindChatInput();
}

// ---------- итоги ----------
function showResult(refresh = false) {
  const g = S.g, r = g.result;
  if (!r) return;
  if (refresh && !document.querySelector('.dialog.result')) { S.resOpen = false; return; }
  const host = amHost();
  const end = g.phase === 'gameEnd';
  const dig = r.winner === 'dig';
  const myRole = r.roles[g.meId];
  const iWon = myRole && ((dig && myRole === 'dig') || (!dig && myRole === 'sab'));
  const finder = g.players.find((p) => p.id === r.finder);
  const anySab = Object.values(r.roles).includes('sab');
  const sub = dig
    ? (finder ? `Туннель довёл ${esc(finder.id === g.meId ? 'ты' : finder.name)}.` : 'Искатели делят самородки.')
    : (anySab ? 'До золота так и не докопались.' : 'До золота не дошли.');
  const gold = goalPos(g.settings?.mode).find(([x, y]) => g.board[key(x, y)]?.t === 'GOLD');
  const goldWhere = gold ? `Золото было под ${GOAL_NAME_P[gold[1]]} целью.` : '';
  // «Дальше» ждёт только живых игроков в сети (виртуальные не нажимают)
  const online = g.players.filter((p) => p.online && !p.virtual);
  const readyN = (g.ready || []).filter((id) => online.some((p) => p.id === id)).length;
  const iReady = (g.ready || []).includes(g.meId);
  const guesses = Object.entries(r.guesses || {});

  let body;
  if (!end) {
    const players = [...g.players].sort((a, b) => (r.gains[b.id] || 0) - (r.gains[a.id] || 0));
    body = `<ul class="res-list">${players.map((p) => `
      <li class="${p.id === g.meId ? 'me' : ''}">
        <span class="rr-role ${r.roles[p.id]}">${I(r.roles[p.id] || 'dig', 18)}</span>
        <span class="rr-name"><span style="color:${colorOf(p.id)}" class="rr-dot">●</span><span>${esc(p.name)}${p.id === g.meId ? ' <i>(ты)</i>' : ''}</span><small>${r.roles[p.id] === 'sab' ? 'вредитель' : 'искатель'}${r.finder === p.id ? ', нашёл золото' : ''}</small></span>
        <span class="rr-gain ${r.gains[p.id] ? '' : 'zero'}">${r.gains[p.id] ? '+' + r.gains[p.id] : '0'}</span>
      </li>`).join('')}</ul>`;
  } else {
    const players = [...g.players].sort((a, b) => (b.gold ?? 0) - (a.gold ?? 0));
    const best = players[0]?.gold ?? 0;
    body = `<table class="gold-table"><tr><th></th>${Array.from({ length: g.rounds }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>Всего</th></tr>
      ${players.map((p) => `<tr class="${p.gold === best ? 'winner' : ''} ${p.id === g.meId ? 'me' : ''}"><td><span class="rr-dot" style="color:${colorOf(p.id)}">●</span> ${esc(p.name)}${p.gold === best ? ` ${I('trophy', 14)}` : ''}</td>
        ${Array.from({ length: g.rounds }, (_, i) => `<td>${(p.goldHistory || [])[i] ?? '-'}</td>`).join('')}<td><b>${p.gold ?? 0}</b></td></tr>`).join('')}
      </table>
      <p class="note center">Последний раунд: ${dig ? 'золото нашли' : 'победили вредители'}. ${(() => { const sabs = g.players.filter((p) => r.roles[p.id] === 'sab').map((p) => esc(p.name)); return sabs.length ? (sabs.length > 1 ? 'Вредителями были: ' : 'Вредителем был ') + sabs.join(', ') + '.' : ''; })()}</p>
      ${Object.keys(g.stats || {}).length ? `<div class="res-stats">${statsHTML(g.stats)}</div>` : ''}`;
  }
  const guessHTML = guesses.length ? `<div class="guesses"><h3>Подозрения</h3>${guesses.map(([from, x]) => `<div class="gs ${x.right ? 'right' : 'wrong'}">${nameTag(from)} подозревал(а) ${nameTag(x.target)} <b>${x.right ? 'и угадал' : 'зря'}</b></div>`).join('')}</div>` : '';

  const best = end ? Math.max(...g.players.map((p) => p.gold ?? 0)) : 0;
  const winners = end ? g.players.filter((p) => p.gold === best) : [];
  const html = `
    <div class="res-head ${end ? 'end' : dig ? 'dig' : 'sab'}">
      ${end ? '<div class="confetti"></div>' : ''}
      <div class="res-icon">${I(end ? 'trophy' : (dig ? 'gold' : 'sab'), end ? 56 : 44)}</div>
      <div class="res-kicker">${end ? 'Конец игры' : `Раунд ${g.round} из ${g.rounds}`}</div>
      <h2>${end ? (winners.length > 1 ? 'Ничья наверху' : `${winners[0]?.id === g.meId ? 'Ты победил!' : `Победил ${esc(winners[0]?.name || '')}`}`) : (dig ? 'Золото нашли!' : (anySab ? 'Вредители победили' : 'Золото не нашли'))}</h2>
      <p>${end ? `${best} ${plural(best, 'самородок', 'самородка', 'самородков')} у ${winners.map((p) => esc(p.name)).join(', ')}` : `${sub} ${goldWhere}`}</p>
      ${!end && myRole ? `<div class="res-you ${iWon ? 'won' : 'lost'}">${iWon ? 'Твоя сторона победила' : 'В этот раз не повезло'}</div>` : ''}
    </div>
    ${body}
    ${guessHTML}
    <div class="res-actions">
      ${end
        ? (host ? `<button class="btn lamp wide big" id="again">${I('restart', 18)} Реванш</button><button class="btn ghost wide" id="lobby">${I('players', 18)} В лобби</button>`
            : `<p class="note center">Реванш запускает создатель комнаты.</p>`)
        : `<button class="btn lamp wide big" id="ready" ${iReady ? 'disabled' : ''}>${iReady ? `Ждём остальных ${readyN} из ${online.length}` : `Дальше <span class="muted-s">(${readyN} из ${online.length} готовы)</span>`}</button>
           ${g.nextRoundAt ? `<p class="note center">Следующий раунд сам начнётся через <b data-countdown="${g.nextRoundAt}"></b></p>` : ''}
           ${host ? `<div class="btn-row"><button class="btn ghost" id="skipr">${I('fast', 16)} Пропустить</button><button class="btn ghost" id="newg">${I('restart', 16)} Новая игра</button></div>` : ''}`}
      <div class="btn-row"><button class="btn ghost" id="rpopen">${I('replay', 18)} Повтор</button><button class="btn ghost" id="look">${I('eye', 18)} Поле</button></div>
    </div>`;
  const bind = (root, close) => {
    const q = (s) => root.querySelector(s);
    if (q('#ready')) q('#ready').onclick = () => send({ type: 'ready' });
    if (q('#skipr')) q('#skipr').onclick = () => send({ type: 'nextRound' });
    if (q('#newg')) q('#newg').onclick = async () => { if (await ask('Начать новую игру?', 'Золото обнулится, все начнут с первого раунда.', 'Начать')) send({ type: 'restart' }); else showResult(); };
    if (q('#again')) q('#again').onclick = () => send({ type: 'restart' });
    if (q('#lobby')) q('#lobby').onclick = () => send({ type: 'toLobby' });
    q("#rpopen").onclick = () => { close(); openReplay(); };
    q('#look').onclick = close;
  };
  if (refresh) {
    const dlg = document.querySelector('.dialog.result');
    const st = dlg.scrollTop;
    dlg.innerHTML = html;
    dlg.scrollTop = st;
    bind(document.getElementById('modal-root'), closeModal);
  } else {
    modal(html, bind, 'result');
  }
  S.resOpen = true;
  tick(true);
}

// ---------- ПОВТОР РАУНДА ----------
function buildFrames(g) {
  const roles = g.result?.roles || {};
  const board = { [key(0, 0)]: { t: 'START', rot: 0 } };
  for (const [x, y] of goalPos(g.settings?.mode)) board[key(x, y)] = { t: 'GOAL', rot: 0, hidden: true };
  const broken = Object.fromEntries(g.players.map((p) => [p.id, { pick: false, lamp: false, cart: false }]));
  const frames = [{ board: { ...board }, broken: JSON.parse(JSON.stringify(broken)), caption: 'Начало раунда', mv: null }];
  for (const mv of g.history || []) {
    if (mv.a === 'path' || mv.a === 'dead') {
      const k = key(mv.x, mv.y);
      board[k] = { t: mv.t, rot: mv.rot, by: mv.pid, n: mv.n, open: mv.open };
      if (mv.exit) { const ek = key(mv.exit.x, mv.exit.y); board[k].link = ek; board[ek] = { t: 'PORTAL_X', rot: 0, by: mv.pid, n: mv.n, link: k }; }
      for (const r of mv.revealed || []) board[key(r.x, r.y)] = { t: r.t, rot: g.board[key(r.x, r.y)]?.rot || 0 };
    } else if (mv.a === 'rock') {
      const k = key(mv.x, mv.y);
      const lk = board[k]?.link;
      delete board[k];
      if (lk && board[lk]) board[lk] = { ...board[lk], link: undefined };
    }
    else if (mv.a === 'drill') {
      const k = key(mv.x, mv.y);
      if (board[k]) board[k] = { ...board[k], t: mv.t, rot: mv.rot, open: undefined };
      for (const r of mv.revealed || []) board[key(r.x, r.y)] = { t: r.t, rot: g.board[key(r.x, r.y)]?.rot || 0 };
    }
    else if (mv.a === 'shore') { const k = key(mv.x, mv.y); if (board[k]) board[k] = { ...board[k], fixed: true }; }
    // игрок мог выйти/быть исключён посреди раунда - его нет в g.players
    else if (mv.a === 'break' && mv.target && mv.tool) (broken[mv.target] ||= {})[mv.tool] = true;
    else if (mv.a === 'fix' && mv.target && mv.tool) (broken[mv.target] ||= {})[mv.tool] = false;
    // осыпающиеся туннели: 2 хода открыт, 1 завален
    const fb = {};
    for (const [k, c] of Object.entries(board)) fb[k] = CARDS[c.t]?.crumble ? { ...c, collapsed: !c.fixed && ((mv.n - (c.n || 0)) % 3) === 2 } : c;
    frames.push({ board: fb, broken: JSON.parse(JSON.stringify(broken)), caption: moveText(mv, g.players, roles), mv });
  }
  const fin = { ...board };
  for (const [x, y] of goalPos(g.settings?.mode)) fin[key(x, y)] = { t: g.board[key(x, y)]?.t || 'GOAL', rot: g.board[key(x, y)]?.rot || 0 };
  const gold = goalPos(g.settings?.mode).find(([x, y]) => g.board[key(x, y)]?.t === 'GOLD');
  frames.push({ board: fin, broken: JSON.parse(JSON.stringify(broken)), caption: `${g.result?.winner === 'dig' ? 'Золото нашли!' : 'Победили вредители.'} ${gold ? `Золото было под ${GOAL_NAME_P[gold[1]]} целью.` : ''}`, mv: null, final: true });
  return { frames, roles };
}

function openReplay() {
  const g = S.g;
  if (!g || !g.history) return;
  closeModal();
  closeReplay();
  const { frames, roles } = buildFrames(g);
  let allKeys = [];
  for (const f of frames) allKeys = allKeys.concat(Object.keys(f.board));
  S.rp = { frames, roles, i: 0, playing: true, speed: 1, timer: null, bounds: boardBounds({}, [...new Set(allKeys)]), players: g.players.map((p) => ({ ...p })), round: g.round };
  const root = document.createElement('div');
  root.id = 'replay';
  document.body.appendChild(root);
  renderReplay();
  schedReplay();
}
function closeReplay() {
  if (!S.rp) return;
  clearTimeout(S.rp.timer);
  S.rp = null;
  document.getElementById('replay')?.remove();
}
function schedReplay() {
  const rp = S.rp; if (!rp) return;
  clearTimeout(rp.timer);
  if (!rp.playing) return;
  if (rp.i >= rp.frames.length - 1) { rp.playing = false; renderReplay(); return; }
  rp.timer = setTimeout(() => {
    if (!S.rp) return;
    rp.i++;
    const mv = rp.frames[rp.i].mv;
    if (mv) sfx(mv.a === 'path' ? 'place' : moveSfx(mv.a));
    else if (rp.frames[rp.i].final) sfx(S.g?.result?.winner === 'dig' ? 'gold' : 'lose');
    renderReplay();
    schedReplay();
  }, (rp.frames[rp.i + 1]?.mv?.a === 'pass' ? 260 : 850) / rp.speed);
}
function renderReplay() {
  const rp = S.rp, root = document.getElementById('replay');
  if (!rp || !root) return;
  const g = S.g;
  const f = rp.frames[rp.i];
  const host = amHost();
  const b = rp.bounds;
  const areaW = Math.min(window.innerWidth, 1400) - 24, areaH = window.innerHeight - (window.innerWidth < 700 ? 290 : 250);
  const z = clampZ(Math.min(areaW / ((b.maxX - b.minX + 1) * CW), areaH / ((b.maxY - b.minY + 1) * chOf(g)), 1.5));
  const cw = Math.round(CW * z), ch = Math.round(chOf(g) * z);
  const pairs = portalPairs(f.board);
  let cells = '';
  const mv = f.mv;
  const hot = mv && mv.x != null ? key(mv.x, mv.y) : null;
  for (const [k, c] of Object.entries(f.board)) {
    cells += cellHTML(k, c, b, cw, ch, { pairs, cls: k === hot ? 'last drop' : '', players: rp.players, label: k === hot ? `<span class="last-lbl" style="--pc:${colorOf(mv.pid, rp.players)}">${esc(short(pname(mv.pid, rp.players)))}</span>` : '' });
  }
  cells += portalLines(f.board, b, cw, ch);
  if (mv && mv.a === 'rock') {
    cells += `<div class="cell rubble flash" style="left:${(mv.x - b.minX) * cw}px;top:${(mv.y - b.minY) * ch}px">${I('rock', Math.round(cw * 0.5))}</div>`;
  }
  const chips = rp.players.map((p) => {
    const r = rp.roles[p.id];
    const active = mv && (mv.pid === p.id || mv.target === p.id);
    return `<div class="rp-chip ${active ? 'on' : ''}" style="--pc:${colorOf(p.id, rp.players)}"><span class="pn-role ${r}">${I(r || 'dig', 13)}</span>${esc(p.name)}
      <span class="pc-tools">${TOOLS.map((x) => f.broken[p.id]?.[x] ? I(x, 14, { broken: true }) : '').join('')}</span></div>`;
  }).join('');
  root.innerHTML = `
    <div class="rp-top plank">
      <b class="rp-title">Повтор раунда ${rp.round}</b>
      <span class="rp-step">${rp.i} / ${rp.frames.length - 1}</span>
      <div class="tb-fill"></div>
      ${host ? `<button class="btn ghost-dark xs" id="rpskip">${I('fast', 14)} Пропустить</button><button class="btn ghost-dark xs" id="rpnew">${I('restart', 14)} Новая игра</button>` : ''}
      <button class="icon-btn" id="rpclose" aria-label="Закрыть">${I('close', 18)}</button>
    </div>
    <div class="rp-players">${chips}</div>
    <div class="rp-board ${sq(g) ? 'square' : ''}"><div class="board" style="width:${(b.maxX - b.minX + 1) * cw}px;height:${(b.maxY - b.minY + 1) * ch}px;--cw:${cw}px;--ch:${ch}px">${cells}</div></div>
    <div class="rp-caption paper">${f.caption}</div>
    <div class="rp-ctrl plank">
      <button class="icon-btn" id="rprew" aria-label="С начала">${I('restart', 18)}</button>
      <button class="icon-btn big" id="rpplay" aria-label="Пауза">${I(rp.playing ? 'pause' : 'play', 22)}</button>
      <input type="range" id="rpseek" min="0" max="${rp.frames.length - 1}" value="${rp.i}">
      <button class="btn ghost-dark xs" id="rpspeed">${rp.speed}x</button>
    </div>`;
  root.querySelector('#rpclose').onclick = () => { closeReplay(); if (S.g && S.g.phase !== 'playing') showResult(); };
  root.querySelector('#rpplay').onclick = () => { if (rp.i >= rp.frames.length - 1) rp.i = 0; rp.playing = !rp.playing; renderReplay(); schedReplay(); };
  root.querySelector('#rprew').onclick = () => { rp.i = 0; rp.playing = true; renderReplay(); schedReplay(); };
  root.querySelector('#rpspeed').onclick = () => { rp.speed = rp.speed === 1 ? 2 : rp.speed === 2 ? 4 : 1; renderReplay(); schedReplay(); };
  root.querySelector('#rpseek').oninput = (e) => { rp.i = +e.target.value; rp.playing = false; clearTimeout(rp.timer); renderReplay(); };
  const sk = root.querySelector('#rpskip'); if (sk) sk.onclick = () => send({ type: 'nextRound' });
  const nw = root.querySelector('#rpnew'); if (nw) nw.onclick = async () => { if (await ask('Начать новую игру?', 'Золото обнулится, все начнут с первого раунда.', 'Начать')) send({ type: 'restart' }); };
}
let rsT = null, lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(rsT);
  rsT = setTimeout(() => {
    if (S.rp) return renderReplay();
    // экранная клавиатура меняет только высоту - не перерисовывать, пока печатаем
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    const wChanged = Math.abs(window.innerWidth - lastW) > 40; lastW = window.innerWidth;
    if (S.view === 'room' && S.g && S.g.phase !== 'lobby') { if (wChanged) S.needFit = true; renderGame(); }
  }, 200);
});

// ---------- старт ----------
const params = new URLSearchParams(location.search);
const startCode = (params.get('room') || '').toUpperCase();
renderHome();
if (startCode) joinFlow(startCode, { key: params.get('key') || '' });

// общий профиль: ник поменяли (здесь или на другом устройстве) - обновить главную
onProfile((p) => { if (p) S.name = p.nick; if (S.view === 'home') renderHome(); });
