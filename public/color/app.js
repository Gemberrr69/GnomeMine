import { PACK_ORDER, PACK_NAMES, CATEGORIES } from './prompts.js';
import { play, getVolume, setVolume } from './sfx.js';
import { profile as gProfile, nickFor, mountName, onProfile, avatarUrl, api as gApi, saveProfile, entered, played, friendsToggle, withFriends, authHeaders } from '../shared/profile.js';
import { keepAlive, getJSON } from '../shared/net.js';
import { typingNow } from '../shared/typing.js';
import { accJoin, accAvUrl, playerMenus } from '../shared/players.js';
import { buildStory, locate, roundStart, replayPos, startingSpeed, SPEEDS, DRAW_SPEED, PROMPT_HOLD, FINAL_HOLD } from './story.js';

const W = 1000, H = 680, AV = 400;
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const token = () => { let t = ls.get('clr_token'); if (!t) { t = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now(); ls.set('clr_token', t); } return t; };
const SEAT = ['#2d2638', '#d63b3b', '#2563c9', '#1f9c5b', '#e8741e', '#8b42d6', '#e03c92', '#128c8c', '#8a5528', '#c99a08', '#5b8c18', '#2b3c8f'];
// палитра и доп. цвета как в оригинале
const PALETTE = ['#3d3547', '#9a6b4f', '#a28bc6', '#d7869f', '#cf5c5c', '#e49a65', '#d9a93a', '#6f9b89', '#6896b4', '#8e8c96'];
const EXTRA = ['#18151c', '#b8b5c2', '#ffffff', '#f5d7bf', '#7cc6e8', '#8fd4a4', '#e03e45', '#ec7c30', '#f3d24b', '#4aa959', '#2e75c9', '#d4509b', '#8f242c', '#6b4128', '#2c633b', '#247c80', '#24417a', '#653b8c'];
const SIZES = [4, 9, 18], AV_SIZES = [10, 20, 34], ERASE_K = 3, AV_POINTS = 3000, AV_STROKES = 200;
const MODE_NAME = { classic: 'Классика', canvas: 'Общий холст', twins: 'Близнецы', infect: 'Заражение' };
const MODE_TEXT = {
  classic: 'Все рисуют загадку, самозванцы её не знают. Днём голосуем, ночью самозванцы выбивают художника. От 3 игроков.',
  canvas: 'Один рисунок на всех: по одной линии по очереди. Самозванец один. 3 раунда, ночей нет. Пойманный самозванец может угадать загадку и победить.',
  twins: 'Самозванец не знает, что он самозванец: ему досталась похожая загадка. Найдите рисунок, который чуть не про то. 3 раунда, ночей нет.',
  infect: 'Ночью нулевой пациент заражает художника, и тот переходит на его сторону. Художники побеждают, если выгонят нулевого пациента. От 4 игроков.',
};
const MODE_RULES = {
  classic: ['У всех одна загадка, у самозванцев её нет: только подсказка, если она включена.', 'Пока идёт таймер, каждый рисует на своём листе. Чужие рисунки не видны.', 'Потом все смотрят рисунки и голосуют. Выбор засчитается, когда выйдет время, «Голосовать» отдаёт голос сразу.', 'Ночью самозванцы выбивают одного художника.', 'Художники побеждают, когда выгонят всех самозванцев. Самозванцы, когда их станет столько же, сколько художников.'],
  canvas: ['Рисунок один на всех. Каждый по очереди проводит одну линию, на ход 8 секунд.', 'Самозванец один и загадку не знает. Пустой холст он никогда не начинает.', 'После кругов голосуем, кто самозванец. Пойманный самозванец может угадать загадку и всё равно победить.', 'Ночей нет. Самозванец побеждает, если продержится 3 раунда.'],
  twins: ['Одному игроку досталась похожая, но другая загадка. Он сам об этом не знает.', 'Все рисуют свою загадку. Найдите рисунок, который чуть не про то.', 'Пойманный близнец может угадать, чем его загадка отличалась, и победить.', 'Ночей нет. Близнец побеждает, если продержится 3 раунда.'],
  infect: ['Есть нулевой пациент: он не знает загадку и рисует наугад.', 'Ночью он заражает одного художника. Заражённый теряет загадку и играет за нулевого пациента.', 'Художники побеждают, если выгонят нулевого пациента. Заражённые побеждают, когда их станет больше.', 'От 4 игроков.'],
};
const RULES = `<ul class="rules">
  <li>Каждый раунд у всех одна загадка, например «Кот спит в коробке». Все рисуют её, пока идёт таймер.</li>
  <li><b>Самозванцы</b> загадку не знают. Видят только подсказку (буквы или категорию) и подстраиваются. Их задача: нарисовать похоже и не выдать себя.</li>
  <li>Потом все смотрят рисунки и голосуют, кого выгнать. Ночью самозванцы выбивают одного художника.</li>
  <li><b>Художники</b> побеждают, когда выгонят всех самозванцев. <b>Самозванцы</b>, когда их станет столько же, сколько художников.</li>
  <li>Выбывшие смотрят все рисунки и тайно отмечают, кого подозревают.</li>
  <li>В конце: награды, повтор всей партии и альбом на этом устройстве.</li>
</ul>`;

const S = { name: nickFor('clr_name'), view: 'home', code: null, key: '', password: '', ws: null, g: null, retry: 0, fatal: false, off: 0, seenChat: 0, drawer: null,
  color: PALETTE[0], size: 1, tool: 'pen', mine: { key: '', strokes: [] }, stash: null, pen: null, live: null, voteSel: null, killSel: null,
  promptDraft: { text: '', twin: '', cat: '' }, deferred: false, hidePrompt: false, avs: {}, hist: null, avSent: false, lastNotice: '', streamer: ls.get('clr_streamer') === '1', xtra: false };

function toast(text, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = text; document.getElementById('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }
function modal(html, mount, cls = '') { const r = document.getElementById('modal'); r.innerHTML = `<div class="ov"><div class="dlg ${cls}">${html}</div></div>`; const close = () => (r.innerHTML = ''); mount && mount(r, close); return close; }
function ask(text, ok) { modal(`<div class="bd"><p>${esc(text)}</p><div class="btnrow"><button class="ghost" id="no">Отмена</button><button class="pri" id="yes">Да</button></div></div>`, (r, c) => { r.querySelector('#no').onclick = c; r.querySelector('#yes').onclick = () => { c(); ok(); }; }); }
const title = () => [...'Colorist'].map((ch, i) => `<span style="color:${['#d63b3b', '#e8741e', '#d9a93a', '#1f9c5b', '#128c8c', '#2563c9', '#8b42d6', '#e03c92'][i]}">${ch}</span>`).join('');
const codeTxt = (c) => (S.streamer ? '•••••' : c);
const buzz = (ms) => { if (ls.get('clr_vib') !== '0') try { navigator.vibrate?.(ms); } catch {} };

// ---------- личные настройки ----------
function openSettings() {
  modal(`<div class="bd col"><h2>Настройки</h2>
    <label class="f">Звуки<input type="range" id="sv" min="0" max="1" step="0.05" value="${getVolume()}"></label>
    <label class="ck"><input type="checkbox" id="vb" ${ls.get('clr_vib') !== '0' ? 'checked' : ''}> Вибрация при смене этапа</label>
    <label class="ck"><input type="checkbox" id="st" ${S.streamer ? 'checked' : ''}> Режим стримера: прятать коды комнат</label>
    <button class="pri" id="ok">Готово</button></div>`, (r, c) => {
    r.querySelector('#sv').oninput = (e) => setVolume(+e.target.value);
    r.querySelector('#sv').onchange = () => play('pop');
    r.querySelector('#vb').onchange = (e) => ls.set('clr_vib', e.target.checked ? '1' : '0');
    r.querySelector('#st').onchange = (e) => { S.streamer = e.target.checked; ls.set('clr_streamer', S.streamer ? '1' : '0'); };
    r.querySelector('#ok').onclick = () => { c(); if (S.view === 'home') renderHome(); else if (S.g) { lastRender = ''; render(); } };
  });
}


// ---------- холст: штрихи, ластик, заливка ----------
function strokeOn(ctx, s) {
  const p = s.p; if (!p || p.length < 2) return;
  const c = s.e ? '#ffffff' : s.c;
  ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = s.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (p.length === 2) { ctx.beginPath(); ctx.arc(p[0], p[1], s.w / 2, 0, 7); ctx.fill(); return; }
  ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.stroke();
}
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function floodFill(ctx, x0, y0, hex, w = W, h = H) {
  x0 = Math.max(0, Math.min(w - 1, x0 | 0)); y0 = Math.max(0, Math.min(h - 1, y0 | 0));
  const img = ctx.getImageData(0, 0, w, h), d = img.data, [r, g, b] = hexRgb(hex);
  const i0 = (y0 * w + x0) * 4, tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2];
  if (Math.abs(tr - r) + Math.abs(tg - g) + Math.abs(tb - b) < 6) return;
  const near = (i, tol) => Math.abs(d[i] - tr) <= tol && Math.abs(d[i + 1] - tg) <= tol && Math.abs(d[i + 2] - tb) <= tol;
  const done = new Uint8Array(w * h), stack = [x0, y0];
  while (stack.length) {
    const y = stack.pop(); let x = stack.pop();
    while (x > 0 && !done[y * w + x - 1] && near((y * w + x - 1) * 4, 60)) x--;
    let up = false, dn = false;
    for (; x < w; x++) {
      const k = y * w + x; if (done[k] || !near(k * 4, 60)) break;
      done[k] = 1;
      if (y > 0) { const u = k - w; if (!done[u] && near(u * 4, 60)) { if (!up) { stack.push(x, y - 1); up = true; } } else up = false; }
      if (y < h - 1) { const v = k + w; if (!done[v] && near(v * 4, 60)) { if (!dn) { stack.push(x, y + 1); dn = true; } } else dn = false; }
    }
  }
  // кромка: сглаженные пиксели вокруг заливки тоже красим, чтобы не было ореола
  const edge = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x; if (done[k]) continue;
    if ((x > 0 && done[k - 1] === 1) || (x < w - 1 && done[k + 1] === 1) || (y > 0 && done[k - w] === 1) || (y < h - 1 && done[k + w] === 1)) if (near(k * 4, 150)) edge.push(k);
  }
  for (const k of edge) done[k] = 2;
  for (let k = 0; k < done.length; k++) if (done[k]) { const i = k * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
  ctx.putImageData(img, 0, 0);
}
function paintAll(ctx, strokes, w = W, h = H) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  for (const s of strokes || []) (s.k === 'f' ? floodFill(ctx, s.x, s.y, s.c, w, h) : strokeOn(ctx, s));
}
const work = document.createElement('canvas'); work.width = W; work.height = H;
const wctx = work.getContext('2d', { willReadFrequently: true });
function renderInto(cv, strokes) {
  if (!cv) return;
  if (cv.width === W && cv.height === H) return paintAll(cv.getContext('2d', { willReadFrequently: true }), strokes);
  paintAll(wctx, strokes);
  cv.getContext('2d').drawImage(work, 0, 0, cv.width, cv.height);
}
function pngOf(strokes, name) {
  paintAll(wctx, strokes);
  work.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `colorist-${(name || 'рисунок').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40)}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
}
function inspect(strokes, caption, pid = null) {
  S.zoomId = pid;
  modal(`<div class="bd col"><div class="row"><b class="grow">${esc(caption || '')}</b><button class="sm ghost" id="x">✕</button></div><div class="paper"><canvas width="${W}" height="${H}" id="big"></canvas></div><button id="sv">Сохранить картинку</button></div>`, (r, c) => {
    renderInto(r.querySelector('#big'), strokes);
    const close = () => { S.zoomId = null; c(); };
    r.querySelector('#x').onclick = close; r.querySelector('.ov').onclick = (e) => { if (e.target.classList.contains('ov')) close(); };
    r.querySelector('#sv').onclick = () => pngOf(pid && S.g?.drawings?.[pid] || strokes, caption);
  }, 'wide');
}

// перо: точки в координатах листа (размер холста = размер листа)
function bindPen(cv, { style, done, fill, live, w = W, h = H }) {
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * w), Math.round((e.clientY - r.top) / r.height * h)]; };
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  cv.oncontextmenu = (e) => e.preventDefault();
  cv.onpointerdown = (e) => {
    e.preventDefault();
    const st = style(e.button === 2);
    if (st.fill) { const [x, y] = pos(e); fill && fill(x, y); return; }
    cv.setPointerCapture(e.pointerId);
    S.pen = { c: st.c, w: st.w, p: pos(e), ...(st.e ? { e: 1 } : {}), cv };
    strokeOn(ctx, S.pen);
  };
  cv.onpointermove = (e) => {
    if (!S.pen || S.pen.cv !== cv) return;
    const [x, y] = pos(e), p = S.pen.p;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 3) return;
    p.push(Math.max(0, Math.min(w, x)), Math.max(0, Math.min(h, y)));
    strokeOn(ctx, { ...S.pen, p: p.slice(-4) });
    live && live(p);
    if (p.length >= 1190) { const d = finishPen(); S.pen = { ...d, p: p.slice(-2), cv }; done(d, true); }
  };
  const up = () => { if (!S.pen || S.pen.cv !== cv) return; done(finishPen()); if (S.deferred) { S.deferred = false; render(); } };
  cv.onpointerup = up; cv.onpointercancel = up;
}
function finishPen() { const p = S.pen; S.pen = null; if (!p) return null; const { cv, ...s } = p; return s; }

// ---------- аватарки ----------
function avURL(av) {
  if (typeof av === 'string') return av; // аватарка из общего профиля: /api/avatar/ID?v=N
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(48, 48, 48, 0, 7); x.clip(); x.fillStyle = '#fff'; x.fillRect(0, 0, 96, 96);
  x.scale(96 / AV, 96 / AV); for (const s of av) strokeOn(x, s);
  return c.toDataURL();
}
function setAv(id, av) { if (!av || !av.length) delete S.avs[id]; else S.avs[id] = { av, url: avURL(av) }; }
const pcolor = (id) => SEAT[Math.max(0, S.g?.players.findIndex((p) => p.id === id)) % SEAT.length];
function avHTML(id, px = 22, name) {
  const a = S.avs[id];
  if (a) return `<img class="av" data-gg-p="${esc(id)}" src="${a.url}" style="width:${px}px;height:${px}px" alt="">`;
  const pu = accAvUrl(S.g?.acc?.[id]); // своего рисунка нет - аватарка общего профиля
  if (pu) return `<img class="av" data-gg-p="${esc(id)}" src="${pu}" style="width:${px}px;height:${px}px" alt="">`;
  const n = name ?? (S.g?.players.find((p) => p.id === id)?.name || '?');
  return `<span class="tok" data-gg-p="${esc(id)}" style="background:${pcolor(id)};width:${px}px;height:${px}px;font-size:${Math.round(px * 0.55)}px">${esc(n[0] || '?')}</span>`;
}
function myAvatar() { try { const a = JSON.parse(ls.get('clr_avatar', 'null')); return Array.isArray(a) ? a : null; } catch { return null; } }
// что отправлять в комнату: вошёл в профиль - ссылка на аватарку профиля, гость - свои штрихи
function myAv() { return gProfile() ? avatarUrl() : myAvatar(); }
// вошёл в профиль: рисунок хранится в профиле (штрихи + картинка 256x256), в комнату уходит ссылка
async function saveProfileAv(strokes) {
  try {
    if (!strokes || !strokes.length) await saveProfile({ avatar: null });
    else {
      const big = document.createElement('canvas'); big.width = big.height = AV; paintAll(big.getContext('2d'), strokes, AV, AV);
      const out = document.createElement('canvas'); out.width = out.height = 256; out.getContext('2d').drawImage(big, 0, 0, 256, 256);
      let url = out.toDataURL('image/webp', 0.86); if (!url.startsWith('data:image/webp')) url = out.toDataURL('image/jpeg', 0.86);
      await saveProfile({ avatar: url, strokes });
    }
    if (S.view === 'room') send({ type: 'avatar', av: avatarUrl() }); else renderHome();
  } catch (e) { toast(e.message, true); }
}
async function avatarEditor() {
  let start = myAvatar() || [];
  if (gProfile()) { try { start = (await gApi('/api/me?strokes=1')).strokes || []; } catch { start = []; } }
  let strokes = start.slice(), color = PALETTE[0], size = 1, eraser = false;
  const pts = () => strokes.reduce((a, s) => a + s.p.length / 2, 0);
  modal(`<div class="bd col"><h2>Твоя аватарка</h2>
    <div class="avpad"><canvas id="avc" width="${AV}" height="${AV}"></canvas></div>
    <div class="swatches" id="avsw"></div>
    <div class="sizes" id="avsz"></div>
    <div class="muted" style="font-size:12px;text-align:center" id="avn"></div>
    <div class="btnrow"><button class="ghost" id="avx">Отмена</button><button id="avdel">Убрать</button><button class="pri" id="avok">Сохранить</button></div></div>`, (r, close) => {
    const cv = r.querySelector('#avc');
    const repaint = () => { paintAll(cv.getContext('2d'), strokes, AV, AV); r.querySelector('#avn').textContent = `Точек: ${pts()}/${AV_POINTS}`; };
    const tools = () => {
      r.querySelector('#avsw').innerHTML = [...PALETTE, ...EXTRA].map((c) => `<button class="sw sm2 ${!eraser && color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('');
      r.querySelector('#avsz').innerHTML = AV_SIZES.map((w, i) => `<button class="${size === i ? 'on' : ''}" data-s="${i}"><span class="d" style="width:${6 + i * 6}px;height:${6 + i * 6}px"></span></button>`).join('') +
        `<button class="${eraser ? 'on' : ''}" id="ave">Ластик</button><button id="avu">↶</button><button id="avcl">Очистить</button>`;
      r.querySelectorAll('#avsw [data-c]').forEach((b) => (b.onclick = () => { color = b.dataset.c; eraser = false; tools(); }));
      r.querySelectorAll('#avsz [data-s]').forEach((b) => (b.onclick = () => { size = +b.dataset.s; tools(); }));
      r.querySelector('#ave').onclick = () => { eraser = !eraser; tools(); };
      r.querySelector('#avu').onclick = () => { strokes.pop(); repaint(); };
      r.querySelector('#avcl').onclick = () => { strokes = []; repaint(); };
    };
    tools(); repaint();
    bindPen(cv, { w: AV, h: AV, style: (rb) => ({ c: color, w: AV_SIZES[size] * (eraser || rb ? 1.6 : 1), e: eraser || rb }),
      done: (s) => { if (strokes.length >= AV_STROKES || pts() + s.p.length / 2 > AV_POINTS) { toast('Слишком подробно', true); return repaint(); } strokes.push(s); repaint(); } });
    r.querySelector('#avx').onclick = close;
    r.querySelector('#avdel').onclick = () => { if (gProfile()) { close(); return saveProfileAv(null); } ls.set('clr_avatar', 'null'); close(); if (S.view === 'room') send({ type: 'avatar', av: null }); else renderHome(); };
    r.querySelector('#avok').onclick = () => {
      if (gProfile()) { close(); return saveProfileAv(strokes); }
      ls.set('clr_avatar', JSON.stringify(strokes)); close();
      if (S.view === 'room') send({ type: 'avatar', av: strokes.length ? strokes : null }); else renderHome();
    };
  });
}

// ---------- альбом (на этом устройстве, 40 последних партий) ----------
const BOOK_MAX = 40;
function idb() {
  return new Promise((ok, no) => { const r = indexedDB.open('colorist', 1); r.onupgradeneeded = () => r.result.createObjectStore('book', { keyPath: 'key' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
async function bookAll() { try { const db = await idb(); return await new Promise((ok) => { const q = db.transaction('book').objectStore('book').getAll(); q.onsuccess = () => ok(q.result.sort((a, b) => b.at - a.at)); q.onerror = () => ok([]); }); } catch { return []; } }
async function bookPut(e) {
  try {
    const db = await idb(), all = await bookAll();
    const tx = db.transaction('book', 'readwrite'), os = tx.objectStore('book');
    os.put(e);
    for (const old of all.filter((x) => x.key !== e.key).slice(BOOK_MAX - 1)) os.delete(old.key);
  } catch {}
}
async function bookDel(key) { try { const db = await idb(); db.transaction('book', 'readwrite').objectStore('book').delete(key); } catch {} }
function saveToBook() {
  const g = S.g, h = S.hist;
  if (!g || !g.result || !h || h.game !== g.game || !h.history.length) return;
  const key = `${g.room.code}-${g.game}-${h.history.length}-${g.meId}`;
  if (S.bookKey === key) return; S.bookKey = key;
  bookPut({ key, at: Date.now(), room: g.room.name, mode: g.settings.mode, me: g.meId, result: g.result, awards: g.awards || [], authors: g.authors || [],
    players: g.players.map((p) => ({ id: p.id, name: p.name, role: g.result.roles[p.id] })), avs: Object.fromEntries(Object.entries(S.avs).map(([id, a]) => [id, a.av])), history: h.history });
}

// ---------- главная ----------
let roomsTimer = null;
async function loadRooms() {
  try { S.rooms = await (await fetch('/api/color/rooms')).json(); } catch { S.rooms = []; }
  const el = document.getElementById('rooms'); if (!el) return;
  el.innerHTML = S.rooms.length ? S.rooms.map((r) => `<div class="ritem"><div class="grow"><b>${r.locked ? '🔒 ' : ''}${esc(r.name)}</b><div class="muted" style="font-size:12px">${r.online} в сети · мест ${r.max}${S.streamer ? '' : ` · <span class="code" style="letter-spacing:1px">${r.code}</span>`}</div></div>${r.phase === 'lobby' ? `<button class="sm pri" data-c="${r.code}">Войти</button>` : '<span class="muted" style="font-size:12px">идёт игра</span>'}</div>`).join('') : '<div class="muted">Открытых комнат нет. Создай свою.</div>';
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => joinFlow(b.dataset.c)));
}
function renderHome() {
  S.view = 'home'; stopReplay();
  const av = myAv();
  $app.innerHTML = `<div class="stripe"></div><div class="page">
    <a href="/" class="muted" style="text-decoration:none;font-size:14px">← все игры</a>
    <div class="hero"><h1>${title()}</h1><p>Все рисуют одну загадку. Кто-то её не знает.</p></div>
    <div class="card row"><button class="avbtn" id="ava" title="Нарисовать аватарку">${av && av.length ? `<img class="av" src="${avURL(av)}" style="width:54px;height:54px">` : '<span class="avempty">+</span>'}</button>
      <label class="f grow">Твоё имя<input id="nm" maxlength="18" value="${esc(S.name)}" placeholder="Имя"></label></div>
    <div class="card col"><h2>Новая комната</h2>
      <label class="f">Название<input id="rn" maxlength="30" placeholder="Мастерская ${esc(S.name || '')}"></label>
      <div class="seg" id="vis"><button data-v="1" class="on">Открытая</button><button data-v="0">Приватная</button></div>
      <label class="f">Пароль (не обязательно)<input id="rp" maxlength="64"></label>
      <label class="f">Мест<select id="rm">${[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `<option ${n === 12 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="pri" id="create">Создать</button></div>
    <div class="card"><h2>Войти по коду</h2><div class="row"><input id="jc" maxlength="5" placeholder="КОД" style="text-transform:uppercase;letter-spacing:3px"><button class="pri" id="join">Войти</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Открытые комнаты</h2><button class="sm" id="rf">↻</button></div><div id="rooms" class="muted">Загрузка…</div></div>
    <div class="card row"><div class="grow"><h2 style="margin:0">Альбом</h2><div class="muted" style="font-size:13px">Сыгранные партии с рисунками и повтором. Хранятся на этом устройстве.</div></div><button id="book">Открыть</button></div>
    <div class="card row"><div class="grow muted" style="font-size:13px">Звук, вибрация, режим стримера</div><button id="cfg">⚙ Настройки</button></div>
    <div class="card"><details><summary>Как играть</summary>${RULES}</details></div>
  </div>`;
  let pub = true;
  document.getElementById('nm').oninput = (e) => { S.name = e.target.value.trim(); ls.set('clr_name', S.name); };
  document.getElementById('ava').onclick = avatarEditor;
  mountName(document.getElementById('nm')); if (gProfile()) document.getElementById('ava').style.display = 'none';
  document.getElementById('book').onclick = renderBook;
  document.getElementById('cfg').onclick = openSettings;
  document.querySelectorAll('#vis button').forEach((b) => (b.onclick = () => { pub = b.dataset.v === '1'; document.querySelectorAll('#vis button').forEach((x) => x.classList.toggle('on', x === b)); }));
  friendsToggle(document.getElementById('create'));
  document.getElementById('create').onclick = async () => {
    if (!S.name) return toast('Сначала введи имя', true);
    const body = { name: document.getElementById('rn').value.trim() || `Мастерская ${S.name}`, isPublic: pub, password: document.getElementById('rp').value, maxPlayers: +document.getElementById('rm').value };
    try { const j = await (await fetch('/api/color/rooms', { method: 'POST', headers: authHeaders(), body: JSON.stringify(withFriends(body)) })).json(); ls.set('clr_key_' + j.code, j.invite); enterRoom(j.code, { key: j.invite }); } catch { toast('Не удалось создать', true); }
  };
  document.getElementById('join').onclick = () => joinFlow(document.getElementById('jc').value.trim().toUpperCase());
  document.getElementById('rf').onclick = loadRooms;
  loadRooms(); clearInterval(roomsTimer); roomsTimer = setInterval(() => S.view === 'home' && loadRooms(), 5000);
}
async function renderBook() {
  S.view = 'book'; stopReplay();
  $app.innerHTML = `<div class="stripe"></div><div class="page"><button class="sm ghost" id="bk">← Назад</button><div class="hero"><h1>Альбом</h1><p>Последние ${BOOK_MAX} партий на этом устройстве</p></div><div id="bl" class="muted">Загрузка…</div></div>`;
  document.getElementById('bk').onclick = renderHome;
  const all = await bookAll(), el = document.getElementById('bl'); if (!el) return;
  if (!all.length) { el.innerHTML = '<div class="card">Пока пусто. Сыграй партию до конца, и она появится здесь.</div>'; return; }
  el.innerHTML = all.map((e, i) => `<div class="card row"><canvas class="bthumb" width="150" height="102" data-i="${i}"></canvas><div class="grow"><b>${esc(e.room)}</b><div class="muted" style="font-size:12px">${new Date(e.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })} · ${MODE_NAME[e.mode] || ''} · раундов ${e.history.length}</div><div style="font-size:13px">${e.result.winner === 'crew' ? 'Художники победили' : 'Самозванцы победили'}</div></div>
    <div class="col" style="gap:4px"><button class="sm pri" data-o="${i}">Смотреть</button><button class="sm ghost" data-d="${i}">Удалить</button></div></div>`).join('');
  el.querySelectorAll('canvas[data-i]').forEach((cv) => { const e = all[+cv.dataset.i], h = e.history[e.history.length - 1]; const id = e.me in (h.drawings || {}) ? e.me : Object.keys(h.drawings || {})[0]; renderInto(cv, h.mode === 'canvas' ? Object.values(h.drawings).flat() : h.drawings[id] || []); });
  el.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => openLocal(all[+b.dataset.o])));
  el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => ask('Удалить партию из альбома?', async () => { await bookDel(all[+b.dataset.d].key); renderBook(); })));
}
async function joinFlow(code, opts = {}) {
  if (!/^[A-Z0-9]{5}$/.test(code || '')) return toast('Код: 5 символов', true);
  let info; try { info = await getJSON('/api/color/rooms/' + code); } catch { return toast('Нет связи', true); }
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
  S.code = code; S.key = key; S.password = password; S.fatal = false; S.g = null; S.view = 'room'; S.hist = null; S.avs = {};
  S.mine = { key: '', strokes: [] }; S.stash = null; S.pen = null; // свой рисунок из прошлой комнаты (там тоже «партия 1, раунд 1») не тащим
  if (key) ls.set('clr_key_' + code, key);
  history.replaceState(null, '', '/color?room=' + code);
  $app.innerHTML = `<div class="page"><div class="card">Подключение к <span class="code">${codeTxt(code)}</span>…</div></div>`;
  connect();
}
function connect() {
  if (S.ws) { try { S.ws.onclose = null; S.ws.close(); } catch {} }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/color/rooms/${S.code}/ws`);
  S.ws = ws; S.avSent = false;
  ws.onopen = () => { S.retry = 0; ws.send(JSON.stringify({ type: 'join', token: token(), name: S.name, password: S.password, key: S.key, acc: accJoin() })); clearInterval(S.ping); S.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000); if (S.unsent) flushInk(); };
  ws.onmessage = (e) => { if (e.data === 'pong') return; onMsg(JSON.parse(e.data)); };
  ws.onclose = (e) => { if (S.ws !== ws || S.fatal || S.view !== 'room' || (e.code >= 4001 && e.code <= 4005) || e.code === 4404) return; setTimeout(() => S.view === 'room' && !S.fatal && connect(), Math.min(8000, 500 * 2 ** S.retry++)); };
}
keepAlive({ ws: () => S.ws, active: () => S.view === 'room' && !S.fatal, reconnect: connect }); // телефон: вернулся из другого приложения - переподключаемся
const send = (o) => (S.ws?.readyState === 1 ? (S.ws.send(JSON.stringify(o)), true) : (toast('Нет соединения…', true), false));
const amHost = () => S.g && S.g.hostId === S.g.meId;
const me = () => S.g?.players.find((p) => p.id === S.g.meId);
const pname = (id) => S.g?.players.find((p) => p.id === id)?.name || '?';
const sleft = () => (S.g?.deadline ? Math.max(0, Math.ceil((S.g.deadline - (Date.now() + S.off)) / 1000)) : null);
const ending = (ph) => ['celebrate', 'awards', 'replay', 'end'].includes(ph);
const spect = () => { const m = me(); return !!m && !m.alive && S.g.phase !== 'lobby' && !ending(S.g.phase); };

// галочка или список после выбора остаются в фокусе, и экран не перерисовывается: снимаем фокус
document.addEventListener("change", (e) => { if (e.target.matches?.("select, input[type=checkbox], input[type=radio]")) e.target.blur(); });
function onMsg(m) {
  if (m.type === 'fatal') {
    S.fatal = true;
    if (m.code === 'password') { toast('Неверный пароль', true); return joinFlow(S.code); }
    if (m.code === 'replaced') { $app.innerHTML = `<div class="page"><div class="card col"><h2>Игра открыта в другой вкладке</h2><button class="pri" id="here">Играть здесь</button></div></div>`; document.getElementById('here').onclick = () => { S.fatal = false; connect(); }; return; }
    toast(m.text, true); history.replaceState(null, '', '/color'); return renderHome();
  }
  if (m.type === 'error') return toast(m.text, true);
  if (m.type === 'avatars') { S.avs = {}; for (const [id, av] of Object.entries(m.map || {})) setAv(id, av); if (S.g && !S.pen) render(); return; }
  if (m.type === 'avatar') { setAv(m.id, m.av); if (S.g && !S.pen) render(); return; }
  if (m.type === 'history') { S.hist = { game: m.game, history: m.history || [] }; saveToBook(); if (S.g && ending(S.g.phase) && !S.pen) render(); return; }
  if (m.type === 'live') {
    S.live = m; const cv = document.getElementById('shared');
    if (cv && !S.pen) { renderInto(cv, S.g.shared || []); strokeOn(cv.getContext('2d'), { c: S.g.inks?.[m.by] || '#2d2638', w: 9, p: m.p }); }
    return;
  }
  if (m.type === 'ink') {
    const g = S.g; if (!g || m.round !== g.round || !g.drawings) return;
    const d = (g.drawings[m.id] ||= []); d.length = Math.min(d.length, m.start); d.push(...(m.tail || []));
    if (!hidingOthers()) document.querySelectorAll(`canvas[data-pid="${m.id}"]`).forEach((cv) => renderInto(cv, d));
    if (S.zoomId === m.id) { const cv = document.getElementById('big'); if (cv) renderInto(cv, d); }
    return;
  }
  if (m.type !== 'state') return;
  ls.set('clr_in_' + S.code, '1');
  entered('color', S.code);
  if (m.phase === 'celebrate' && S.g && S.g.phase !== 'celebrate' && m.result?.roles?.[m.meId]) played('color', (m.result.roles[m.meId] === 'imp') === (m.result.winner === 'imp'));
  const prev = S.g;
  S.off = m.now - Date.now();
  S.g = m;
  if (!S.avSent && m.meId) { S.avSent = true; const a = myAv(); if (a && a.length && (gProfile() || !S.avs[m.meId])) send({ type: 'avatar', av: a }); }
  const key = `${m.game}:${m.round}`;
  if ((m.phase === 'draw' || (m.phase === 'intro' && m.next === 'draw')) && S.mine.key !== key) { S.mine = { key, strokes: (m.drawings?.[m.meId] || []).slice() }; S.stash = null; }
  // время рисования вышло посреди линии: досылаем её
  if (prev?.phase === 'draw' && m.phase !== 'draw' && S.pen) { const s = finishPen(); if (s && s.p) { S.mine.strokes.push(s); pushInk(S.mine.strokes.length - 1, [s]); } }
  if (!prev || prev.phase !== m.phase || prev.round !== m.round) { S.voteSel = null; S.killSel = null; S.live = null; S.xtra = false; if (!ending(m.phase)) document.getElementById('modal').innerHTML = ''; }
  if (m.phase === 'prompt' && prev?.phase !== 'prompt') S.promptDraft = { text: '', twin: '', cat: '' };
  if (ending(m.phase) && (!S.hist || S.hist.game !== m.game)) send({ type: 'history' });
  if (m.phase === 'lobby' && prev && prev.phase !== 'lobby') S.hist = null;
  if (ending(m.phase)) saveToBook();
  if (m.notice && m.notice !== S.lastNotice) { S.lastNotice = m.notice; if (m.phase !== 'lobby') toast(m.notice); }
  if (!m.notice) S.lastNotice = '';
  if (prev && prev.phase !== m.phase && ['role', 'draw', 'turns', 'vote', 'kill', 'guess'].includes(m.phase)) buzz(60);
  if (prev) phaseSounds(prev, m);
  if (S.pen) { S.deferred = true; return; } // не ломаем линию посреди рисования
  const ae = document.activeElement;
  if (prev && prev.phase === m.phase && prev.round === m.round && ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName) && ae.closest('#app')) return softUpdate();
  render();
}

function phaseSounds(prev, m) {
  const ph = m.phase, changed = prev.phase !== ph || prev.round !== m.round;
  if (changed) {
    if (ph === 'draw' || (ph === 'turns' && prev.phase === 'intro')) play('draw');
    else if (ph === 'vote') play('vote');
    else if (ph === 'kill' || (ph === 'intro' && m.next === 'kill' && !m.recount)) play('night');
    else if (ph === 'reveal' && m.event?.victim) play('out');
    else if (ph === 'guessed') play(m.guessResult?.correct ? 'win' : 'lose');
    else if (ph === 'celebrate') { const side = m.result?.roles?.[m.meId]; play(side && (side === 'imp') === (m.result.winner === 'imp') ? 'win' : 'lose'); }
    else if (ph === 'awards') play('award');
  }
  if (ph === 'turns' && m.turn?.drawer === m.meId && (changed || prev.turn?.i !== m.turn.i)) { play('turn'); buzz(40); }
  const last = (prev.chat || []).at(-1)?.ts || 0, fresh = (m.chat || []).filter((c) => c.ts > last && !c.sys && c.pid !== m.meId);
  if (fresh.length && !changed) play('chat');
}
let lastTick = null;

function softUpdate() {
  const g = S.g;
  if (g.phase === 'lobby') { const ms = document.getElementById('msgs'); if (ms) { ms.innerHTML = chatHTML(g.chat); ms.scrollTop = ms.scrollHeight; } return; }
  const pl = document.querySelector('.players'); if (pl) pl.innerHTML = playersHTML();
  const b = document.getElementById('bnr'); if (b) b.innerHTML = bannerText();
  const db = document.getElementById('db'); if (db && S.drawer === 'chat') { db.innerHTML = chatHTML(g.chat) || '<span class="muted">Пусто</span>'; db.scrollTop = db.scrollHeight; }
}

// ---------- комната ----------
function render() { const g = S.g; if (!g) return; if (g.phase === 'lobby') { stopReplay(); return renderLobby(); } renderGame(); }
const link = () => `${location.origin}/color?room=${S.g.room.code}${S.g.room.invite ? '&key=' + S.g.room.invite : ''}`;
function chatHTML(items) { return items.map((c) => (c.sys ? `<div class="sys">${esc(c.text)}</div>` : `<div class="${c.spect ? 'ghostmsg' : ''}"><b style="color:${pcolor(c.pid)}">${esc(c.from)}:</b> ${esc(c.text)}</div>`)).join(''); }
const minFor = (st) => Math.max(st.mode === 'infect' ? 4 : 3, (['canvas', 'twins', 'infect'].includes(st.mode) ? 1 : st.imp || 1) * 2 + 1);
const DEF = { vote: 'most', reveal: false, lastGuess: false, hint: 'letters', ghost: false, shrink: false, peek: false, talk: false };
const moreOn = (st) => Object.entries(DEF).filter(([k, v]) => st[k] !== v).length;

function renderLobby() {
  const g = S.g, host = amHost(), st = g.settings, dis = host ? '' : 'disabled';
  const min = minFor(st), n = g.players.length;
  const sel = (id, vals, cur, fmt) => `<select id="${id}" ${dis}>${vals.map((v) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${fmt(v)}</option>`).join('')}</select>`;
  const ck = (id, on, text, sub) => `<label class="ck"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis}><span>${text}${sub ? `<br><span class="muted" style="font-size:12px">${sub}</span>` : ''}</span></label>`;
  const stp = (id, v, auto, unit = 'с') => `<div class="stp" data-tk="${id}"><button ${dis} data-d="-1">−</button><span>${auto ? `Авто · ${v} ${unit}` : `${v} ${unit}`}</span><button ${dis} data-d="1">+</button></div>`;
  $app.innerHTML = `<div class="stripe"></div><div class="page">
    <div class="row" style="margin-bottom:10px"><button class="sm ghost" id="leave">← Выйти</button><div class="grow"></div><span class="muted">${g.room.isPublic ? 'открытая' : 'приватная'}${g.room.locked ? ' · с паролем' : ''}</span><button class="sm ghost" id="cfg">⚙</button></div>
    ${g.notice ? `<div class="card notice">${esc(g.notice)}</div>` : ''}
    <div class="card col"><h2 style="margin:0">${esc(g.room.name)}</h2>
      <div class="row"><span class="muted">Код:</span><span class="code" style="font-size:24px">${codeTxt(g.room.code)}</span><div class="grow"></div><button class="sm" id="cpc">Копировать</button></div>
      <div class="row"><button class="pri grow" id="share">Позвать друзей</button><button id="cpl">Ссылка</button></div></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Художники ${n}/${g.room.max}</h2><button class="sm" id="myav">Аватарка</button></div>
      ${g.players.map((p) => `<div class="pl">${avHTML(p.id, 30)}<span class="dot ${p.online || p.virtual ? 'on' : ''}"></span>
        <span class="grow">${esc(p.name)}${p.id === g.meId ? ' <span class="muted">(ты)</span>' : ''}${p.id === g.hostId ? ' ★' : ''}${p.virtual ? ' <span class="muted">бот</span>' : ''}</span>
        ${p.id === g.meId ? '<button class="sm ghost" id="ren" title="Сменить имя">✎</button>' : ''}
        ${host && st.testMode ? `<button class="sm ${g.traitors?.includes(p.id) ? 'danger' : 'ghost'}" data-tr="${p.id}">${g.traitors?.includes(p.id) ? 'Самозванец' : 'Художник?'}</button>` : ''}
        ${host && p.virtual ? `<button class="sm danger" data-rb="${p.id}">✕</button>` : host && p.id !== g.meId ? `<button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('')}
    </div>
    <div class="card col"><div class="row"><h2 style="margin:0" class="grow">Режим</h2><button class="sm ghost" id="howto">Как играть</button></div>
      <div class="seg" id="mode">${Object.entries(MODE_NAME).map(([k, nm]) => `<button data-m="${k}" class="${st.mode === k ? 'on' : ''}" ${dis}>${nm}</button>`).join('')}</div>
      <div class="modedesc">${MODE_TEXT[st.mode]}</div>
      <h3>Загадки</h3>
      <div class="seg" id="src"><button data-s="write" class="${st.src === 'write' ? 'on' : ''}" ${dis}>Пишем сами</button><button data-s="pack" class="${st.src === 'pack' ? 'on' : ''}" ${dis}>Из набора</button></div>
      <label class="f">${st.src === 'pack' ? 'Набор' : 'Набор (если своих загадок не хватит)'}${sel('pack', PACK_ORDER, st.pack, (k) => PACK_NAMES[k])}</label>
      <h3>Группа</h3>
      <div class="grid2">
        <label class="f">Игроков максимум${sel('cap', [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((v) => v >= n), st.cap, String)}</label>
        ${st.mode === 'classic' ? `<label class="f">Самозванцев<select id="imp" ${dis}><option value="0" ${st.impAuto ? 'selected' : ''}>Авто · ${st.imp}</option>${[1, 2, 3].map((v) => `<option value="${v}" ${!st.impAuto && st.imp === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : '<div></div>'}
      </div>
      <h3>Таймеры</h3>
      <div class="col" style="gap:6px">
        ${st.mode === 'canvas' ? `<div class="trow"><span>Кругов линий</span><select id="laps" ${dis}><option value="0" ${st.lapsAuto ? 'selected' : ''}>Авто · ${st.laps}</option>${[1, 2, 3].map((v) => `<option value="${v}" ${!st.lapsAuto && st.laps === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`
          : `<div class="trow"><span>Рисование</span>${stp('drawTime', st.drawTime, st.drawAuto)}</div>`}
        <div class="trow"><span>Голосование</span>${stp('voteTime', st.voteTime)}</div>
        ${['classic', 'infect'].includes(st.mode) ? `<div class="trow"><span>Ночь</span>${stp('killTime', st.killTime)}</div>` : ''}
        ${host && st.mode !== 'canvas' && !st.drawAuto ? '<button class="sm ghost" id="drawAuto">Время рисования: авто</button>' : ''}
      </div>
      <details id="more" ${S.moreOpen ? 'open' : ''}><summary style="font-size:16px">Ещё правила${moreOn(st) ? ` · ${moreOn(st)} вкл.` : ''}</summary><div class="col" style="margin-top:8px">
        <label class="f">Кого выгоняем${sel('vote', ['most', 'majority'], st.vote, (v) => (v === 'most' ? 'Больше всех голосов (минимум 2)' : 'Строгое большинство живых'))}</label>
        ${st.mode === 'twins' ? '' : `<label class="f">Подсказка самозванцу${sel('hint', ['letters', 'category', 'none'], st.hint, (v) => ({ letters: 'Буквы (открываются по ходу)', category: 'Категория', none: 'Без подсказки' })[v])}</label>`}
        ${ck('reveal', st.reveal, 'Показывать роль выгнанного')}
        ${st.mode === 'canvas' ? '' : ck('lastGuess', st.lastGuess, st.mode === 'twins' ? 'Пойманный близнец может угадать отличие' : 'Пойманный самозванец может угадать загадку')}
        ${ck('ghost', st.ghost, 'Подсказки призраков', 'В голосовании видно, сколько выбывших подозревают игрока')}
        ${st.mode === 'canvas' ? '' : ck('shrink', st.shrink, 'Каждый раунд на рисунок на 5 секунд меньше')}
        ${st.mode === 'canvas' ? '' : ck('peek', st.peek, 'Подсмотр', '3 раза по 3 секунды смотреть чужие рисунки. Все видят, кто сколько подсматривал')}
        ${ck('talk', st.talk, 'Болтать во время рисования', 'Иначе чат молчит, пока рисуют')}
      </div></details>
      ${host ? `<div class="row"><label class="ck grow"><input type="checkbox" id="open" ${g.room.isPublic ? 'checked' : ''}> Комната в общем списке</label><button class="sm ghost" id="reset">Сбросить правила</button></div>
        ${ck('tm', st.testMode, 'Режим тестировщика (боты)')}
        ${st.testMode ? `<div class="muted" style="font-size:13px">Нажми «Художник?» у игрока, чтобы сделать его самозванцем. Видишь это только ты.</div><button id="ab">+ Добавить бота</button>` : ''}
        <button class="pri" id="start" ${n < min || n > st.cap ? 'disabled' : ''}>${n < min ? `Нужно минимум ${min}` : 'Начать'}</button>` : '<div class="muted">Ждём, пока создатель начнёт игру…</div>'}
    </div>
    <div class="card col"><h2 style="margin:0">Чат</h2><div id="msgs" style="max-height:200px;overflow-y:auto">${chatHTML(g.chat)}</div><div class="row"><input id="ci" maxlength="240" placeholder="Сообщение"><button id="cs">➤</button></div></div>
  </div>`;
  const q = (id) => document.getElementById(id);
  q('leave').onclick = leave;
  q('cpc').onclick = () => copy(g.room.code); q('cpl').onclick = () => copy(link());
  q('share').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Colorist', text: 'Заходи рисовать!', url: link() }); } catch {} } else copy(link()); };
  q('myav').onclick = avatarEditor;
  q('howto').onclick = () => modal(`<div class="bd col"><h2>${MODE_NAME[st.mode]}</h2><ul class="rules">${MODE_RULES[st.mode].map((t) => `<li>${esc(t)}</li>`).join('')}</ul><button class="pri" id="ok">Понятно</button></div>`, (r, c) => (r.querySelector('#ok').onclick = c));
  q('cfg').onclick = openSettings;
  if (q('ren')) q('ren').onclick = () => modal(`<div class="bd col"><h2>Имя</h2><input id="nn" maxlength="18" value="${esc(me()?.name || '')}"><div class="btnrow"><button class="ghost" id="c">Отмена</button><button class="pri" id="ok">Сохранить</button></div></div>`, (r, c) => {
    r.querySelector('#c').onclick = c;
    r.querySelector('#ok').onclick = () => { const v = r.querySelector('#nn').value.trim(); if (!v) return; S.name = v; ls.set('clr_name', v); send({ type: 'rename', name: v }); c(); };
  });
  document.querySelectorAll("button[data-k]").forEach((b) => (b.onclick = () => kickDialog(b.dataset.k)));
  document.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rb })));
  document.querySelectorAll('[data-tr]').forEach((b) => (b.onclick = () => send({ type: 'setTraitor', id: b.dataset.tr, on: !g.traitors?.includes(b.dataset.tr) })));
  if (host) {
    const set = (o) => send({ type: 'settings', ...o });
    document.querySelectorAll('#mode button').forEach((b) => (b.onclick = () => set({ mode: b.dataset.m })));
    document.querySelectorAll('#src button').forEach((b) => (b.onclick = () => set({ src: b.dataset.s })));
    for (const id of ['pack', 'hint', 'vote']) if (q(id)) q(id).onchange = (e) => set({ [id]: e.target.value });
    q('cap').onchange = (e) => set({ cap: +e.target.value });
    if (q('imp')) q('imp').onchange = (e) => set(+e.target.value ? { imp: +e.target.value } : { impAuto: true });
    if (q('laps')) q('laps').onchange = (e) => set(+e.target.value ? { laps: +e.target.value } : { lapsAuto: true });
    if (q('drawAuto')) q('drawAuto').onclick = () => set({ drawAuto: true });
    const LIM = { drawTime: [15, 180], voteTime: [15, 180], killTime: [5, 30] };
    document.querySelectorAll('.stp').forEach((el) => el.querySelectorAll('button').forEach((b) => (b.onclick = () => {
      const k = el.dataset.tk, v = Math.max(LIM[k][0], Math.min(LIM[k][1], st[k] + 5 * +b.dataset.d));
      if (v !== st[k] || (k === 'drawTime' && st.drawAuto)) set({ [k]: v });
    })));
    for (const id of ['lastGuess', 'reveal', 'peek', 'shrink', 'ghost', 'talk']) if (q(id)) q(id).onchange = (e) => set({ [id]: e.target.checked });
    q('open').onchange = (e) => set({ open: e.target.checked });
    q('reset').onclick = () => ask('Вернуть правила по умолчанию? Режим и загадки останутся.', () => set({ reset: true }));
    q('tm').onchange = (e) => set({ testMode: e.target.checked });
    if (q('ab')) q('ab').onclick = () => send({ type: 'addBot' });
    q('start').onclick = () => send({ type: 'start' });
  }
  q('more').ontoggle = (e) => { S.moreOpen = e.target.open; };
  bindChat(); const ms = q('msgs'); ms.scrollTop = ms.scrollHeight;
}
function kickDialog(id) {
  const inGame = S.g.phase !== 'lobby' && S.g.phase !== 'end';
  modal(`<div class="bd col"><h2>${esc(pname(id))}</h2>
    <button id="k1">Убрать из группы</button><div class="muted" style="font-size:12px;margin-top:-6px">Сможет вернуться по коду${inGame ? ', выбывает из партии' : ''}.</div>
    <button class="danger" id="k2">Исключить насовсем</button><div class="muted" style="font-size:12px;margin-top:-6px">В эту комнату больше не войдёт.</div>
    <button class="ghost" id="kc">Отмена</button></div>`, (r, c) => {
    r.querySelector('#k1').onclick = () => { c(); send({ type: 'kick', id }); };
    r.querySelector('#k2').onclick = () => { c(); send({ type: 'kick', id, ban: true }); };
    r.querySelector('#kc').onclick = c;
  });
}
function bindChat() {
  const ci = document.getElementById('ci'); if (!ci) return;
  const go = () => { const t = ci.value.trim(); if (t) { send({ type: 'chat', text: t }); ci.value = ''; } };
  { const cs = document.getElementById('cs'); cs.onclick = go; cs.onpointerdown = (e) => e.preventDefault(); ci.enterKeyHint = 'send'; } ci.onkeydown = (e) => { if (e.key === 'Enter') go(); };
}
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { modal(`<div class="bd col"><input value="${esc(t)}" readonly><button class="pri" id="ok">OK</button></div>`, (r, c) => (r.querySelector('#ok').onclick = c)); } }
function leave() {
  const go = () => { send({ type: 'leave' }); S.fatal = true; S.view = 'home'; try { S.ws.close(); } catch {} history.replaceState(null, '', '/color'); renderHome(); };
  if (S.g && S.g.phase !== 'lobby' && !ending(S.g.phase)) ask('Выйти из идущей игры? Ты выбываешь из партии.', go); else go();
}

// ---------- игра ----------
const PHASE = { prompt: 'Загадки', role: 'Роли', draw: 'Рисуем', turns: 'Общий холст', vote: 'Голосование', reveal: 'Итог', guess: 'Последний шанс', guessed: 'Догадка', kill: 'Ночь', celebrate: 'Конец партии', awards: 'Награды', replay: 'Повтор', end: 'Итоги' };
function bannerText() {
  const g = S.g, l = sleft(), t = l != null && g.phase !== 'replay' ? ` · <span id="tmr">${l}</span> с` : '';
  if (g.phase === 'intro') {
    const nx = { draw: 'Приготовься рисовать', turns: 'Скоро общий холст', vote: 'Время голосовать', kill: g.recount ? 'Пересчёт голосов' : 'Наступает ночь' }[g.next] || '';
    return nx + t;
  }
  if (g.phase === 'turns') return g.turn?.drawer === g.meId ? `Твоя линия!${t}` : `Рисует ${esc(pname(g.turn?.drawer))} (${Math.min(g.turn.i + 1, g.turn.order.length)}/${g.turn.order.length})${t}`;
  if (g.phase === 'kill') return (me()?.role === 'imp' && me()?.alive ? 'Ночь: выбери, кого выбить' : 'Ночь. Самозванцы выбирают…') + t;
  if (spect() && ['draw', 'vote'].includes(g.phase)) return `${PHASE[g.phase]} · ты выбыл, отметь подозрение${t}`;
  return `${PHASE[g.phase] || ''}${t}`;
}
function promptBar() {
  const g = S.g;
  if (S.hidePrompt && ['draw', 'turns', 'vote'].includes(g.phase)) return `<div class="promptbar hid" id="pbar"><div class="lbl">Загадка спрятана. Нажми, чтобы показать</div></div>`;
  const hint = g.letters ? `<div class="letters">${esc(g.letters)}</div>` : g.category ? `<div class="txt">Категория: ${esc(g.category)}</div>` : '';
  if (g.blend) return `<div class="promptbar" id="pbar"><div class="lbl">Ты самозванец: загадки нет, подстраивайся</div>${hint || '<div class="txt">Подсказки нет</div>'}</div>`;
  if (g.prompt) return `<div class="promptbar" id="pbar"><div class="lbl">${me()?.alive ? 'Рисуем' : 'Загадка'} · нажми, чтобы спрятать</div><div class="txt">${esc(g.prompt)}${g.twin ? ` <span class="muted">· близнец: ${esc(g.twin)}</span>` : ''}</div></div>`;
  return hint ? `<div class="promptbar" id="pbar">${hint}</div>` : '';
}
function tileHTML(id, opts = {}) {
  const p = S.g.players.find((x) => x.id === id), g = S.g;
  const hun = g.hunch?.[id], sus = g.suspect === id;
  return `<div class="tile ${opts.sel ? 'sel' : ''} ${p && !p.alive && !opts.any ? 'dead' : ''}" data-v="${id}">${opts.cnt ? `<span class="cnt">${opts.cnt}</span>` : ''}${hun ? `<span class="hunch" title="Подозревают выбывшие">👻 ${hun}</span>` : ''}${sus ? '<span class="susp">🕵 подозреваю</span>' : ''}
    <button class="zoom" data-z="${id}" title="Рассмотреть">⤢</button>
    <div class="paper"><canvas data-pid="${id}" width="500" height="340"></canvas></div><div class="nm">${avHTML(id, 18)}${esc(p?.name || '?')}${opts.note || ''}</div></div>`;
}
// во время рисования: чужие рисунки вживую под своим холстом (с «подсмотром» - скрыты, пока не подсматриваешь)
const hidingOthers = () => { const g = S.g; return !!g.peek && g.phase === 'draw' && !!me()?.alive && !(g.peek.until > Date.now() + S.off); };
function othersHTML() {
  const g = S.g, hide = hidingOthers(), cnt = g.peek?.counts || {};
  const others = g.players.filter((p) => p.alive && p.id !== g.meId);
  if (!others.length) return '';
  return `<div class="gallery others ${hide ? 'hidden' : ''}">${others.map((p) => {
    const n = cnt[p.id] || 0, stamp = [hide ? 'скрыто' : '', g.peek && n ? `подсмотрел ${n}×` : ''].filter(Boolean).join(' · ');
    return tileHTML(p.id, { note: stamp ? ` <span class="muted">${stamp}</span>` : '' });
  }).join('')}</div>`;
}
function paintTiles(drawings, root = document) { root.querySelectorAll('canvas[data-pid]').forEach((cv) => renderInto(cv, drawings?.[cv.dataset.pid] || [])); }
function ballotsHTML(r) {
  if (!r) return '';
  const tot = Object.entries(r.totals || {}).sort((a, b) => b[1] - a[1]);
  return `<div class="card"><h3 style="margin-bottom:6px">Голоса</h3>${r.ballots.map(([a, t]) => `<div>${avHTML(a, 16)} ${esc(pname(a))} → ${t === 'skip' ? 'пропустить' : esc(pname(t))}</div>`).join('')}
    ${r.missing ? `<div class="muted">Не проголосовали: ${r.missing}</div>` : ''}<div class="muted" style="margin-top:4px">${tot.map(([id, c]) => `${esc(pname(id))}: ${c}`).join(' · ')}${r.skips ? ` · пропустить: ${r.skips}` : ''}</div></div>`;
}

function mainHTML() {
  const g = S.g, m = me(), ph = g.phase, imp = m?.role === 'imp', sp = spect();
  if (ph === 'prompt') {
    if (!m?.alive) return '<div class="bigmsg"><h2>Игроки пишут загадки</h2></div>';
    if (g.mySub) return `<div class="bigmsg"><h2>Загадка отправлена</h2><div class="muted">«${esc(g.mySub.text)}»${g.mySub.twin ? ` и «${esc(g.mySub.twin)}»` : ''}</div><div style="margin-top:10px">Готово: ${g.subCount ?? g.players.filter((p) => p.sent).length}/${g.players.filter((p) => p.alive).length}</div><button class="sm" id="unseal" style="margin-top:10px">Изменить</button></div>`;
    const d = S.promptDraft, twins = g.settings.mode === 'twins';
    return `<div class="card col"><h2>Придумай, что рисовать</h2><div class="muted" style="font-size:13px">Сцена из пары слов, например «Пингвин катается на коньках». Кто чью загадку написал, увидите только в конце.</div>
      <input id="pt" maxlength="80" placeholder="Загадка" value="${esc(d.text)}">
      ${twins ? `<input id="ptw" maxlength="80" placeholder="Похожая загадка для близнеца" value="${esc(d.twin)}"><div class="muted" style="font-size:13px">Близнецу достанется вторая. Сделай её похожей, но другой: «...на коньках» и «...на лыжах».</div>` : ''}
      ${g.settings.hint === 'category' && !twins ? `<select id="pc"><option value="">Категория</option>${CATEGORIES.map((c) => `<option ${d.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select>` : ''}
      <button class="pri" id="psend">Готово</button></div>`;
  }
  if (ph === 'role') {
    const twins = g.settings.mode === 'twins';
    const mates = g.players.filter((p) => p.role === 'imp' && p.id !== g.meId);
    const card = !m?.alive ? '<div class="rolecard"><h2>Ты наблюдаешь</h2></div>'
      : imp && !twins ? `<div class="rolecard imp"><h2>Ты самозванец</h2><p>Загадку ты не знаешь. Смотри подсказку, рисуй что-то похожее и не выдай себя.${g.settings.mode === 'infect' ? ' Ты нулевой пациент: ночью заражаешь художника.' : ''}</p>${mates.length ? `<p>Напарники: ${mates.map((p) => `${avHTML(p.id, 18)} ${esc(p.name)}`).join(', ')}</p>` : ''}</div>`
      : `<div class="rolecard"><h2>Ты художник</h2><p>${twins ? 'Кто-то из вас рисует похожую, но другую загадку, и сам об этом не знает. Может, это ты.' : 'Рисуй загадку так, чтобы свои поняли, а самозванец не догадался.'}</p><div class="promptbar" style="margin-top:10px"><div class="txt">${esc(g.prompt || '')}</div></div></div>`;
    return `${card}<div class="bigmsg" style="padding:12px">Готовы: ${g.players.filter((p) => p.ready).length}/${g.players.filter((p) => p.alive).length}</div>`;
  }
  if (ph === 'intro') {
    if (g.recount) return `<div class="bigmsg"><h2>Никого не выгнали</h2><div class="muted">${g.report?.rule === 'majority' ? 'Нет строгого большинства.' : 'Ничья, меньше двух голосов или больше «пропустить».'}</div></div>${ballotsHTML(g.report)}`;
    if (g.next === 'draw' || g.next === 'turns') {
      if (sp || !m?.alive) return `<div class="bigmsg"><h2>Раунд ${g.round + 1}</h2><div class="muted">Ты наблюдаешь: увидишь все рисунки и загадку.</div></div>`;
      return `${g.infectedNow ? '<div class="bigmsg" style="padding:10px;border-color:var(--red)"><b>Тебя заразили!</b> Теперь ты на стороне нулевого пациента и загадку не видишь.</div>' : ''}<div class="bigmsg"><h2>Раунд ${g.round + 1}</h2></div>${promptBar()}`;
    }
    if (g.next === 'vote') return `<div class="bigmsg"><h2>Голосование</h2><div class="muted">Смотрим рисунки. Кто не знал загадку?</div></div>`;
    if (g.next === 'kill') return `<div class="bigmsg"><h2>Ночь</h2></div>`;
  }
  if (ph === 'draw') {
    if (sp) return `${promptBar()}<div class="muted" style="text-align:center;font-size:13px">Нажми на рисунок, чтобы тайно отметить подозрение.</div><div class="gallery">${g.players.filter((p) => p.alive).map((p) => tileHTML(p.id)).join('')}</div>`;
    return `${g.infectedNow ? '<div class="bigmsg" style="padding:10px;border-color:var(--red)"><b>Тебя заразили!</b> Теперь ты на стороне нулевого пациента и загадку не видишь.</div>' : ''}${promptBar()}
      ${m?.alive ? `<div class="drawsplit"><div class="paper mine" id="padwrap"><canvas id="pad" width="${W}" height="${H}"></canvas></div>${othersHTML()}</div>` : ''}`;
  }
  if (ph === 'turns') {
    return `${promptBar()}<div class="paper ${g.turn?.drawer === g.meId ? 'mine' : ''}"><canvas id="shared" width="${W}" height="${H}"></canvas></div>
      ${sp ? `<div class="col">${g.players.filter((p) => p.alive).map((p) => `<button class="${g.suspect === p.id ? 'on' : ''}" data-sus="${p.id}">${avHTML(p.id, 18)} ${esc(p.name)}${g.suspect === p.id ? ' · подозреваю' : ''}</button>`).join('')}</div>` : ''}`;
  }
  if (ph === 'vote') {
    const living = g.players.filter((p) => p.alive);
    const sel = sp ? g.suspect : S.voteSel ?? g.myVote ?? g.myPick;
    const info = sp ? 'Ты выбыл: нажми на рисунок, чтобы отметить подозрение.' : m?.alive ? (g.myVote ? 'Голос отдан. Можно передумать до конца таймера.' : 'Выбери рисунок. Выбор засчитается по таймеру, «Голосовать» отдаёт голос сразу.') : '';
    const head = `${promptBar()}<div class="muted" style="text-align:center;font-size:13px">${info} Голосов: ${g.standing ?? living.filter((p) => p.voted).length}/${living.length}</div>`;
    if (g.settings.mode === 'canvas') return `${head}<div class="paper"><canvas id="shared" width="${W}" height="${H}"></canvas></div><div class="col">${living.map((p) => `<button class="${sel === p.id ? 'on' : ''}" data-v="${p.id}" ${p.id === g.meId ? 'disabled' : ''}><span class="tok" style="background:${g.inks?.[p.id] || pcolor(p.id)};width:16px;height:16px"></span> ${esc(p.name)}${p.voted ? ' ✓' : ''}${g.hunch?.[p.id] ? ` 👻${g.hunch[p.id]}` : ''}</button>`).join('')}</div>`;
    return `${head}<div class="gallery">${living.map((p) => tileHTML(p.id, { sel: sel === p.id, note: (p.voted ? ' <span class="ok">✓</span>' : '') + (p.id === g.meId ? ' <span class="muted">(ты)</span>' : '') })).join('')}</div>`;
  }
  if (['reveal', 'guess', 'guessed', 'kill'].includes(ph)) {
    let msg = '';
    const ev = g.event, r = g.report;
    if (ph === 'guessed') { const gr = g.guessResult; msg = `<h2>${gr.correct ? 'Угадал!' : 'Не угадал'}</h2><div>${esc(pname(gr.id))}: «${esc(gr.guess || '...')}»</div><div class="muted">Загадка: ${esc(gr.prompt)}</div>`; }
    else if (ph === 'kill') msg = '<h2>Ночь</h2>';
    else if (ev?.cause === 'kill') msg = `${avHTML(ev.victim, 64)}<h2>Ночью выбывает ${esc(pname(ev.victim))}</h2>${ev.me === 'victim' ? '<div>Это ты. Теперь можно смотреть все рисунки и отмечать подозрения.</div>' : ''}`;
    else if (ev?.victim) msg = `${avHTML(ev.victim, 64)}<h2>Выгнали ${esc(pname(ev.victim))}</h2>${r?.role ? `<div>${r.role === 'imp' ? (g.settings.mode === 'twins' ? 'Это был близнец!' : 'Это был самозванец!') : r.role === 'zero' ? 'Это был нулевой пациент!' : r.role === 'infected' ? 'Это был заражённый.' : 'Это был художник.'}</div>` : ''}`;
    else msg = `<h2>Никого не выгнали</h2>`;
    const votes = r && ph === 'reveal' && ev?.cause !== 'kill' ? ballotsHTML(r) : '';
    let extra = '';
    if (ph === 'guess') extra = g.guessing ? `<div class="card col"><h2>${g.settings.mode === 'twins' ? 'Чем отличалась загадка?' : 'Угадай загадку'}</h2><div class="muted" style="font-size:13px">${g.settings.mode === 'twins' ? 'Твоя загадка была похожей, но другой. Назови, какая была у всех.' : 'Угадаешь, и самозванцы побеждают.'}</div><input id="gs" maxlength="80" placeholder="Что все рисовали?"><button class="pri" id="gsend">Ответить</button></div>` : `<div class="bigmsg" style="padding:12px">${esc(pname(g.guesser))} пытается угадать загадку…</div>`;
    if (ph === 'kill' && m?.role === 'imp' && m.alive) {
      const mine = S.killSel ?? g.picks?.[g.meId];
      extra = `<div class="card col"><h2>Кого выбить?</h2><div class="muted" style="font-size:13px">Напарники видят твой выбор. Если не решишь, по таймеру засчитается выбранный.</div>${g.players.filter((p) => p.alive && p.role !== 'imp').map((p) => `<button class="${mine === p.id ? 'on' : ''}" data-kp="${p.id}">${avHTML(p.id, 18)} ${esc(p.name)}${Object.entries(g.picks || {}).filter(([a, t]) => t === p.id && a !== g.meId).map(([a]) => ` <span class="muted">(${esc(pname(a))})</span>`).join('')}</button>`).join('')}
        <button class="pri" id="killgo" ${mine ? '' : 'disabled'}>${g.settings.mode === 'infect' ? 'Заразить' : 'Выбить'}</button></div>`;
    } else if (ph === 'kill') extra = `<div class="bigmsg" style="padding:12px">Самозванцы выбирают…</div>${sp ? `<div class="col">${g.players.filter((p) => p.alive).map((p) => `<button class="${g.suspect === p.id ? 'on' : ''}" data-sus="${p.id}">${avHTML(p.id, 18)} ${esc(p.name)}${g.suspect === p.id ? ' · подозреваю' : ''}</button>`).join('')}</div>` : ''}`;
    return `<div class="bigmsg">${msg}</div>${extra}${votes}`;
  }
  if (ending(ph)) return endingHTML();
  return '';
}
function bottomHTML() {
  const g = S.g, m = me(), ph = g.phase;
  if (ph === 'role' && m?.alive && !g.ready) return `<div class="btnrow"><button class="pri" id="rdy">Готов рисовать</button></div>`;
  if (ph === 'draw' && m?.alive) {
    const tool = (id, label) => `<button class="${S.tool === id ? 'on' : ''}" data-tool="${id}">${label}</button>`;
    return `<div class="tools"><div class="swatches">${PALETTE.map((c) => `<button class="sw ${S.tool !== 'eraser' && S.color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}<button class="sw more ${EXTRA.includes(S.color) && S.tool !== 'eraser' ? 'on' : ''}" id="xtra" style="${EXTRA.includes(S.color) ? `background:${S.color}` : ''}">+</button></div>
      ${S.xtra ? `<div class="swatches xtra">${EXTRA.map((c) => `<button class="sw ${S.color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div>` : ''}
      <div class="sizes">${SIZES.map((w, i) => `<button class="${S.size === i ? 'on' : ''}" data-s="${i}"><span class="d" style="width:${4 + i * 5}px;height:${4 + i * 5}px"></span></button>`).join('')}
        ${tool('pen', 'Кисть')}${tool('eraser', 'Ластик')}${tool('fill', 'Заливка')}</div>
      <div class="sizes"><button id="undo">↶ Отменить</button>${S.stash ? '<button id="unclear">Вернуть</button>' : '<button id="clear">Очистить</button>'}${g.peek ? `<button id="pk" ${g.peek.left ? '' : 'disabled'}>👁 Подсмотреть ${g.peek.left}</button>` : ''}</div></div>`;
  }
  if (ph === 'vote' && m?.alive) {
    const sel = S.voteSel ?? g.myVote ?? g.myPick;
    const voted = g.myVote != null && g.myVote === sel;
    return `<div class="btnrow"><button class="${sel === 'skip' ? 'on' : ''}" id="skip">Пропустить</button><button class="pri" id="castv" ${!sel || voted ? 'disabled' : ''}>${voted ? (sel === 'skip' ? 'Голос: пропустить' : `Голос: ${esc(pname(sel))}`) : 'Голосовать'}</button></div>`;
  }
  return '';
}

// ---------- стол партии: раскладка как в оригинале ----------
// сверху полоса (загадка, этап, таймер, раунд, кнопки), слева свой холст с инструментами, справа карточки всех игроков, снизу строка действия
const TABLE_PH = ['intro', 'draw', 'turns', 'vote', 'kill'];
const useTable = (g) => TABLE_PH.includes(g.phase) && !(g.phase === 'intro' && (g.recount || !['draw', 'turns', 'vote', 'kill'].includes(g.next)));
const mmss = (l) => `${Math.floor(l / 60)}:${String(l % 60).padStart(2, '0')}`;
function tPhase() {
  const g = S.g, ph = g.phase === 'intro' ? g.next : g.phase, inf = g.settings.mode === 'infect';
  return { draw: ['✏️', 'Рисуем'], turns: ['✏️', 'Общий холст'], vote: ['🗳', 'Голосование'], kill: ['🌙', inf ? 'Ход заражения' : 'Ход самозванца'] }[ph] || ['', ''];
}
function tPromptHTML() {
  const g = S.g, m = me(), sp = spect();
  let cap = 'Твоя загадка', val = esc(g.prompt || ''), hint = 'Понятно своим, но не слишком очевидно.';
  if (g.blend) { cap = 'Загадки нет. Подстраивайся'; val = g.letters ? esc(g.letters) : g.category ? `Категория: ${esc(g.category)}` : 'Смотри на чужие рисунки'; hint = 'Рисуй похоже на остальных и не выдай себя.'; }
  else if (sp || !m?.alive) { cap = 'Загадка'; hint = 'Ты выбыл: смотри и отмечай, кого подозреваешь.'; }
  if (g.twin) val += ` <span class="muted">· близнец: ${esc(g.twin)}</span>`;
  if (g.infectedNow) hint = '<b style="color:var(--red)">Тебя заразили! Теперь ты на стороне нулевого пациента.</b>';
  if (S.hidePrompt && ['draw', 'turns', 'vote'].includes(g.phase)) { val = '••••••'; hint = 'Загадка спрятана. Нажми, чтобы показать.'; }
  return `<div class="tprompt" id="pbar" title="Нажми, чтобы спрятать или показать"><div class="cap">${cap}</div><div class="val">${val || '…'}</div><div class="hint">${hint}</div></div>`;
}
// за кем следит выбывший (слева большой холст)
function watchedId() {
  const g = S.g, live = g.players.filter((p) => p.alive);
  if (!live.some((p) => p.id === S.watch)) S.watch = live[0]?.id;
  return S.watch;
}
function tLeftHTML() {
  const g = S.g, m = me(), sp = spect(), ph = g.phase, canvasMode = g.settings.mode === 'canvas' && g.shared;
  let title = 'Ты', note = '', board = '', below = '';
  if (ph === 'turns' || (canvasMode && ph !== 'draw')) {
    title = 'Общий холст';
    if (ph === 'turns') note = g.turn?.drawer === g.meId ? '<b>Твоя линия!</b>' : `Рисует ${esc(pname(g.turn?.drawer))} · ${Math.min(g.turn.i + 1, g.turn.order.length)}/${g.turn.order.length}`;
    board = `<div class="paper ${g.turn?.drawer === g.meId && ph === 'turns' ? 'mine' : ''}"><canvas id="shared" width="${W}" height="${H}"></canvas></div>`;
  } else if (sp) {
    const w = watchedId();
    title = `${avHTML(w, 22)} ${esc(pname(w))}`;
    board = `<div class="paper"><canvas data-pid="${w}" width="${W}" height="${H}"></canvas></div>`;
    below = `<div class="tspec"><button class="sm" id="wprev">←</button><button class="sm" id="wnext">→</button><button class="sm" id="wzoom">⤢ Рассмотреть</button>${ph === 'draw' || ph === 'vote' || ph === 'turns' || ph === 'kill' ? `<button class="sm ${g.suspect === w ? 'on' : ''}" id="wsus">🕵 ${g.suspect === w ? 'Подозреваю' : 'Подозревать'}</button>` : ''}</div>`;
  } else if (ph === 'draw' && m?.alive) {
    board = `<div class="paper mine" id="padwrap"><canvas id="pad" width="${W}" height="${H}"></canvas></div>`;
    below = `<div class="ttools">${toolsHTML()}</div>`;
  } else {
    board = `<div class="paper"><canvas data-pid="${g.meId}" width="${W}" height="${H}"></canvas></div>`;
  }
  return `<div class="tleft ${S.overview ? 'off' : ''}"><div class="thead"><h2>${title}</h2><span class="tnote">${note}</span></div><div class="tboard">${board}</div>${below}</div>`;
}
function toolsHTML() {
  const g = S.g;
  const tool = (id, ic, label) => `<button class="${S.tool === id ? 'on' : ''}" data-tool="${id}" title="${label}">${ic}<span class="lb"> ${label}</span></button>`;
  return `<div class="trow1"><div class="pill">${tool('pen', '✏️', 'Кисть')}${tool('eraser', '🧽', 'Ластик')}${tool('fill', '🪣', 'Заливка')}</div>
    <div class="pill">${SIZES.map((w, i) => `<button class="${S.size === i ? 'on' : ''}" data-s="${i}" title="Размер кисти"><span class="d" style="width:${4 + i * 5}px;height:${4 + i * 5}px"></span></button>`).join('')}</div>
    <div class="grow"></div>${g.peek ? `<button id="pk" ${g.peek.left && !(g.peek.until > Date.now() + S.off) ? '' : 'disabled'}>👁 ${g.peek.until > Date.now() + S.off ? 'Смотрю…' : `Подсмотреть (${g.peek.left})`}</button>` : ''}
    <button id="undo" title="Отменить (Ctrl+Z)">↶</button>${S.stash ? '<button id="unclear" class="warm">Вернуть</button>' : '<button id="clear" class="danger" title="Очистить">🗑</button>'}</div>
    <div class="swatches">${PALETTE.map((c) => `<button class="sw ${S.tool !== 'eraser' && S.color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}<button class="sw more ${EXTRA.includes(S.color) && S.tool !== 'eraser' ? 'on' : ''}" id="xtra" style="${EXTRA.includes(S.color) ? `background:${S.color}` : ''}">+</button></div>
    ${S.xtra ? `<div class="swatches xtra">${EXTRA.map((c) => `<button class="sw ${S.color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div>` : ''}`;
}
function tSel() { const g = S.g; return g.phase === 'vote' ? S.voteSel ?? g.myPick ?? g.myVote : g.phase === 'kill' ? S.killSel ?? g.picks?.[g.meId] : null; }
function tHint() {
  const g = S.g, m = me(), sp = spect(), sel = tSel();
  if (sp) return ['Нажми на рисунок, чтобы следить за игроком.', ''];
  if (g.phase === 'vote' && m?.alive) {
    if (['canvas', 'twins'].includes(g.settings.mode) && g.rounds && g.round + 1 >= g.rounds && !g.myVote && (!sel || sel === 'skip')) return [g.settings.mode === 'twins' ? 'Последний раунд: пропуск отдаёт победу близнецу!' : 'Последний раунд: пропуск отдаёт победу самозванцу!', 'red'];
    return sel && sel !== 'skip' ? ['Выбор засчитается по таймеру. «Голосовать» отдаёт голос сразу.', 'ink'] : ['Нажми на рисунок, чтобы проголосовать, или пропусти.', ''];
  }
  if (g.phase === 'kill' && m?.role === 'imp' && m.alive) return [sel ? 'Цель засчитается по таймеру. Напарники видят твой выбор.' : 'Нажми на рисунок, чтобы выбрать цель.', sel ? 'ink' : ''];
  if (hidingOthers()) return ['Чужие рисунки скрыты. Подсмотри: все увидят, сколько раз ты смотрел.', ''];
  return ['Нажми на рисунок, чтобы рассмотреть.', ''];
}
function cardHTML(p) {
  const g = S.g, ph = g.phase, mine = p.id === g.meId, sel = tSel(), hide = hidingOthers() && !mine;
  const marks = [];
  if (ph === 'vote' && p.voted) marks.push('<span class="ok" title="Проголосовал">✓</span>');
  if (sel === p.id) marks.push('<span title="Твой выбор">🎯</span>');
  if (ph === 'kill' && g.picks) for (const [a, t] of Object.entries(g.picks)) if (t === p.id && a !== g.meId) marks.push(`<span class="muted" title="Выбор напарника">${esc(pname(a))}</span>`);
  if (g.hunch?.[p.id]) marks.push(`<span title="Подозревают выбывшие">👻${g.hunch[p.id]}</span>`);
  if (g.suspect === p.id) marks.push('<span title="Ты подозреваешь">🕵</span>');
  if (p.role === 'imp' && !mine) marks.push('<span class="badge imp">сам.</span>');
  const stamp = [];
  if (mine) stamp.push(ph === 'draw' && p.alive ? 'твой холст' : 'ты');
  if (!p.alive) stamp.push('выбыл');
  if (hide) stamp.push('скрыто');
  const pk = g.peek?.counts?.[p.id]; if (g.peek && pk) stamp.push(`подсмотрел ${pk}×`);
  if (!p.online && !p.virtual) stamp.push('офф');
  const kick = amHost() && !p.online && !p.virtual && !mine && p.alive ? `<button class="sm danger" data-k="${p.id}">✕</button>` : '';
  const pick = (ph === 'vote' && me()?.alive && !mine && p.alive) || (ph === 'kill' && me()?.role === 'imp' && me()?.alive && p.alive && p.role !== 'imp');
  return `<div class="pcard ${sel === p.id ? 'sel' : ''} ${p.alive ? '' : 'dead'} ${pick ? 'pickable' : ''} ${S.watch === p.id && spect() ? 'watch' : ''}" data-card="${p.id}">
    <div class="ph">${avHTML(p.id, 24)}<b class="nm">${esc(p.name)}</b>${marks.join(' ')}${kick}<button class="zoom" data-z="${p.id}" title="Рассмотреть" ${hide ? 'disabled' : ''}>⤢</button></div>
    <div class="mini ${hide ? 'hid' : ''}"><canvas data-pid="${p.id}" width="500" height="340"></canvas></div>
    ${stamp.length ? `<div class="stamp">${stamp.join(' · ')}</div>` : ''}</div>`;
}
function tFootHTML() {
  const g = S.g, m = me(), sp = spect(), ph = g.phase, sel = tSel();
  let note = '', btns = '';
  if (ph === 'intro') note = { draw: `Раунд ${g.round + 1}. Приготовься рисовать.`, turns: `Раунд ${g.round + 1}. Скоро общий холст.`, vote: 'Время голосовать: кто не знал загадку?', kill: 'Наступает ночь.' }[g.next] || '';
  else if (ph === 'vote' && m?.alive) {
    const voted = g.myVote != null && g.myVote === (sel || 'skip');
    note = `Голосов: ${g.standing ?? g.players.filter((p) => p.alive && p.voted).length}/${g.players.filter((p) => p.alive).length}`;
    btns = `${sel && sel !== 'skip' && !voted ? '<button id="tskip">Пропустить</button>' : ''}<button class="pri" id="tact" ${voted ? 'disabled' : ''}>${voted ? '✓ Голос отдан' : sel && sel !== 'skip' ? `🗳 Голосовать: ${esc(pname(sel))}` : '🗳 Пропустить голос'}</button>`;
  } else if (ph === 'kill' && m?.role === 'imp' && m.alive) {
    btns = `<button class="pri night" id="tact" ${sel ? '' : 'disabled'}>${sel ? `${g.settings.mode === 'infect' ? 'Заразить' : 'Выбить'} ${esc(pname(sel))}` : 'Выбери цель'}</button>`;
  } else if (ph === 'kill') note = g.settings.mode === 'infect' ? 'Нулевой пациент выбирает…' : 'Самозванцы выбирают…';
  else if (ph === 'vote' && sp) note = 'Живые голосуют.';
  if (!note && !btns) return '';
  return `<div class="tfoot"><div class="grow muted">${note}</div>${btns}</div>`;
}
function tableHTML() {
  const g = S.g, m = me(), l = sleft(), [ic, nm] = tPhase();
  const unread = g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length;
  const role = m?.role, roleName = g.settings.mode === 'infect' ? (role === 'imp' ? 'Заражённый' : 'Художник') : role === 'imp' ? 'Самозванец' : 'Художник';
  const total = g.deadline && g.phaseAt ? g.deadline - g.phaseAt : 0;
  const cards = [m, ...g.players.filter((p) => p.id !== g.meId && !p.left)].filter(Boolean);
  const [hint, hc] = tHint();
  return `<div class="game table">
    <div class="tbanner">${tPromptHTML()}
      <div class="tph"><span class="ic">${ic}</span><b>${nm}</b></div>
      <div class="ttimer"><b id="tmr" data-fmt="mm">${l != null ? mmss(l) : '–'}</b><div class="bar"><i id="tbar" data-total="${total}" style="width:${total && l != null ? Math.min(100, (l * 1000 / total) * 100) : 0}%"></i></div></div>
      <div class="tside"><span class="troom">Раунд ${g.round + 1}${g.rounds ? '/' + g.rounds : ''}</span>${role ? `<span class="badge ${role}">${roleName}</span>` : ''}${g.infected ? `<span class="badge">заражённых: ${g.infected}</span>` : ''}${m && !m.alive ? '<span class="badge">выбыл</span>' : ''}
        <button class="sm" id="chatb">Чат${unread ? ` (${unread})` : ''}</button><button class="sm ghost" id="cfg" title="Настройки">⚙</button><button class="sm ghost" id="back" title="Выйти">✕</button></div></div>
    <div class="tbody ph-${g.phase}">${tLeftHTML()}
      <div class="tright"><div class="thead"><h2>Все</h2><div class="grow"></div><button class="sm" id="tover">${S.overview ? '◧ Вместе' : '▦ Все рисунки'}</button></div>
        <div class="thint ${hc}">${hint}</div>
        <div class="tgrid">${cards.map(cardHTML).join('')}</div></div></div>
    ${tFootHTML()}</div>${S.drawer ? drawerHTML() : ''}`;
}
// раскладка по размеру экрана: холст слева вписываем в место, карточки - в сетку без прокрутки (как FittedCanvasGrid)
function fitTable() {
  const root = document.querySelector('.game.table'); if (!root) return;
  const wide = innerWidth >= 900;
  const box = root.querySelector('.tboard'), paper = box?.querySelector('.paper');
  if (paper) {
    if (wide) {
      const left = box.parentElement, rest = [...left.children].filter((x) => x !== box).reduce((a, x) => a + x.offsetHeight + 8, 0);
      const w = left.clientWidth, h = left.clientHeight - rest, k = 1000 / 680, pw = Math.max(200, Math.min(w, h * k));
      paper.style.width = pw + 'px'; paper.style.height = pw / k + 'px';
    }
    else { paper.style.width = ''; paper.style.height = ''; }
  }
  const grid = root.querySelector('.tgrid'); if (!grid) return;
  const n = grid.children.length; if (!n) return;
  if (!wide) { grid.style.gridTemplateColumns = ''; grid.style.gridAutoRows = ''; return; }
  const W0 = grid.clientWidth, H0 = grid.clientHeight, GAP = 8, CH = [20, 64];
  let best = 1, score = -1;
  for (let c = 1; c <= Math.min(6, n); c++) {
    const rows = Math.ceil(n / c), cw = (W0 - GAP * (c - 1)) / c, chh = (H0 - GAP * (rows - 1)) / rows;
    const dh = Math.max(0, Math.min(chh - CH[1], (cw - CH[0]) / (1000 / 680)));
    let s = dh * dh; if (cw < 135) s *= 0.35;
    if (s > score) { score = s; best = c; }
  }
  const rows = Math.ceil(n / best);
  grid.style.gridTemplateColumns = `repeat(${best}, 1fr)`;
  grid.style.gridAutoRows = `${Math.max(90, (H0 - GAP * (rows - 1)) / rows)}px`;
}
function bindTable() {
  const g = S.g, q = (id) => document.getElementById(id), sp = spect(), m = me();
  if (q('tover')) q('tover').onclick = () => { S.overview = !S.overview; renderGame(); };
  if (sp) {
    const live = g.players.filter((p) => p.alive), i = live.findIndex((p) => p.id === watchedId());
    const go = (d) => { S.watch = live[(i + d + live.length) % live.length]?.id; renderGame(); };
    if (q('wprev')) q('wprev').onclick = () => go(-1);
    if (q('wnext')) q('wnext').onclick = () => go(1);
    if (q('wzoom')) q('wzoom').onclick = () => inspect(g.drawings?.[S.watch] || [], pname(S.watch), S.watch);
    if (q('wsus')) q('wsus').onclick = () => send({ type: 'suspect', target: g.suspect === S.watch ? null : S.watch });
  }
  document.querySelectorAll('.pcard[data-card]').forEach((el) => (el.onclick = () => {
    const id = el.dataset.card, p = g.players.find((x) => x.id === id);
    if (sp) { if (p?.alive) { S.watch = id; renderGame(); } return; }
    if (g.phase === 'vote' && m?.alive && id !== g.meId && p?.alive) { const t = tSel() === id ? 'skip' : id; S.voteSel = t; play('pick'); send({ type: 'pick', target: t }); renderGame(); return; }
    if (g.phase === 'kill' && m?.role === 'imp' && m.alive && p?.alive && p.role !== 'imp') { S.killSel = id; play('pick'); send({ type: 'killPick', target: id }); renderGame(); return; }
    if (hidingOthers() && id !== g.meId) return;
    inspect(id === g.meId && g.phase === 'draw' ? S.mine.strokes : g.drawings?.[id] || [], pname(id), id === g.meId ? null : id);
  }));
  if (q('tskip')) q('tskip').onclick = () => { S.voteSel = 'skip'; send({ type: 'pick', target: 'skip' }); renderGame(); };
  if (q('tact')) q('tact').onclick = () => {
    if (g.phase === 'vote') { const t = tSel() || 'skip'; send({ type: 'vote', target: t }); return; }
    if (g.phase === 'kill') { const t = tSel(); if (t) ask(`${g.settings.mode === 'infect' ? 'Заразить' : 'Выбить'} ${pname(t)}?`, () => send({ type: 'kill', target: t })); }
  };
  // свой холст в карточке во время рисования рисуем из локальных штрихов
  const own = document.querySelector(`.tgrid canvas[data-pid="${g.meId}"]`);
  if (own && g.phase === 'draw' && m?.alive) renderInto(own, S.mine.strokes);
  fitTable();
}

let lastRender = '';
function renderGame() {
  const g = S.g, m = me();
  const unread = g.chat.filter((c) => !c.sys && c.ts > S.seenChat).length;
  const role = ending(g.phase) ? null : m?.role;
  const mineBanner = (g.phase === 'turns' && g.turn?.drawer === g.meId) || (g.phase === 'guess' && g.guessing) || (g.phase === 'kill' && m?.role === 'imp' && m.alive);
  const roleName = g.settings.mode === 'infect' ? (role === 'imp' ? 'Заражённый' : 'Художник') : role === 'imp' ? 'Самозванец' : 'Художник';
  // повтор не перерисовываем, если ничего важного не поменялось
  const rkey = g.phase === 'replay' ? JSON.stringify([g.replay, g.hostId, S.hist?.game, S.drawer]) : '';
  if (rkey && rkey === lastRender && document.getElementById('rp')) { softUpdate(); return; }
  lastRender = rkey;
  stopReplay();
  if (useTable(g)) { $app.innerHTML = tableHTML(); bindGame(); bindTable(); return; }
  $app.innerHTML = `<div class="game">
    <div class="top"><button class="sm ghost" id="back">←</button><span class="t">${ending(g.phase) ? 'Итоги' : `Раунд ${g.round + 1}${g.rounds ? '/' + g.rounds : ''}`}</span>
      ${g.infected ? `<span class="badge">заражённых: ${g.infected}</span>` : ''}
      <div class="grow"></div>${role ? `<span class="badge ${role}">${roleName}</span>` : ''}${m && !m.alive && !ending(g.phase) ? '<span class="badge">выбыл</span>' : ''}
      <button class="sm" id="chatb">Чат${unread ? ` (${unread})` : ''}</button><button class="sm ghost" id="cfg">⚙</button></div>
    <div class="banner ${mineBanner ? 'mine' : ''}" id="bnr">${bannerText()}</div>
    <div class="players">${playersHTML()}</div>
    <div class="main">${mainHTML()}</div>
    ${bottomHTML() ? `<div class="bottom">${bottomHTML()}</div>` : ''}</div>
    ${S.drawer ? drawerHTML() : ''}`;
  bindGame();
}

function playersHTML() {
  const g = S.g, pk = g.peek?.counts || {};
  return g.players.filter((p) => !p.left || ending(g.phase)).map((p) => `<div class="pchip ${p.alive ? '' : 'dead'} ${g.turn?.drawer === p.id && g.phase === 'turns' ? 'cur' : ''}">${avHTML(p.id, 18)}${esc(p.name)}${p.role === 'imp' && p.id !== g.meId && !ending(g.phase) ? ' <span class="badge imp">сам.</span>' : ''}${p.sent || p.ready || p.voted ? ' <span class="ok">✓</span>' : ''}${pk[p.id] ? ` <span title="Подсматривал">👁${pk[p.id]}</span>` : ''}${p.online || p.virtual ? '' : ' <span class="muted">офф</span>'}${amHost() && !p.online && !p.virtual && p.id !== g.meId && p.alive && !ending(g.phase) ? ` <button class="sm danger" data-k="${p.id}">✕</button>` : ''}</div>`).join('');
}

function bindGame() {
  const g = S.g, q = (id) => document.getElementById(id), sp = spect();
  q('back').onclick = leave;
  q('chatb').onclick = () => { S.drawer = 'chat'; renderGame(); };
  q('cfg').onclick = openSettings;
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => ask(`Исключить ${pname(b.dataset.k)}?`, () => send({ type: 'kick', id: b.dataset.k }))));
  if (q('pbar') && ['draw', 'turns', 'vote'].includes(g.phase)) q('pbar').onclick = () => { S.hidePrompt = !S.hidePrompt; renderGame(); };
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
    renderInto(pad, S.mine.strokes);
    bindPen(pad, {
      style: (rb) => (S.tool === 'fill' && !rb ? { fill: true } : { c: S.color, w: SIZES[S.size] * (S.tool === 'eraser' || rb ? ERASE_K : 1), e: S.tool === 'eraser' || rb }),
      done: (s, cont) => { S.stash = null; S.mine.strokes.push(s); pushInk(S.mine.strokes.length - 1, [s]); if (cont) renderInto(pad, S.mine.strokes); else if (q('unclear')) renderTools(); },
      // как в оригинале: незаконченная линия уходит остальным каждые 0,1 с, а не только когда отпускаешь кисть
      live: (p) => {
        const now = Date.now(); if (now - (S.liveAt || 0) < 100 || !S.pen) return; S.liveAt = now;
        const { cv, ...cur } = S.pen;
        pushInk(S.mine.strokes.length, [{ ...cur, p: p.slice() }], true);
      },
      fill: (x, y) => { const s = { k: 'f', x, y, c: S.color }; S.stash = null; S.mine.strokes.push(s); floodFill(pad.getContext('2d', { willReadFrequently: true }), x, y, S.color); pushInk(S.mine.strokes.length - 1, [s]); },
    });
  }
  document.querySelectorAll('.sw[data-c]').forEach((b) => (b.onclick = () => { S.color = b.dataset.c; if (S.tool === 'eraser') S.tool = 'pen'; renderTools(); }));
  if (q('xtra')) q('xtra').onclick = () => { S.xtra = !S.xtra; renderTools(); };
  document.querySelectorAll('.sizes [data-s]').forEach((b) => (b.onclick = () => { S.size = +b.dataset.s; if (S.tool === 'fill') S.tool = 'pen'; renderTools(); }));
  document.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => { S.tool = b.dataset.tool; renderTools(); }));
  if (q('undo')) q('undo').onclick = undo;
  if (q('clear')) q('clear').onclick = () => { if (!S.mine.strokes.length) return; S.stash = S.mine.strokes; S.mine.strokes = []; renderInto(q('pad'), []); pushInk(0, []); renderTools(); };
  if (q('unclear')) q('unclear').onclick = () => { if (!S.stash) return; S.mine.strokes = S.stash; S.stash = null; renderInto(q('pad'), S.mine.strokes); pushInk(0, S.mine.strokes); renderTools(); };
  if (q('pk')) q('pk').onclick = () => send({ type: 'peek' });
  if (g.phase === 'draw' && g.peek && g.peek.until > Date.now() + S.off && me()?.alive) { clearTimeout(peekTimer); peekTimer = setTimeout(() => { if (S.g?.phase === 'draw' && !S.pen) renderGame(); }, g.peek.until - (Date.now() + S.off) + 50); }
  // общий холст
  const sh = q('shared');
  if (sh) {
    renderInto(sh, g.shared || []);
    if (S.live && g.phase === 'turns' && S.live.by === g.turn?.drawer) strokeOn(sh.getContext('2d'), { c: g.inks?.[S.live.by], w: 9, p: S.live.p });
    if (g.phase === 'turns' && g.turn?.drawer === g.meId) {
      let lastSent = 0;
      bindPen(sh, { style: () => ({ c: g.inks?.[g.meId] || '#2d2638', w: 9 }), done: (s) => send({ type: 'stroke', stroke: { p: s.p } }),
        live: (p) => { if (Date.now() - lastSent > 120) { lastSent = Date.now(); send({ type: 'live', p }); } } });
    }
  }
  if (!hidingOthers()) paintTiles(g.drawings);
  document.querySelectorAll('[data-z]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); if (hidingOthers() && b.dataset.z !== g.meId) return; inspect(g.drawings?.[b.dataset.z] || [], pname(b.dataset.z), b.dataset.z); }));
  if (g.phase === 'draw' && !spect()) document.querySelectorAll('.others .tile[data-v]').forEach((el) => (el.onclick = () => { if (!hidingOthers()) inspect(g.drawings?.[el.dataset.v] || [], pname(el.dataset.v), el.dataset.v); }));
  // голосование и подозрения
  if (g.phase === 'vote' && me()?.alive) {
    document.querySelectorAll('[data-v]').forEach((el) => {
      const id = el.dataset.v; if (id === g.meId || el.classList.contains('dead')) return;
      el.onclick = () => { S.voteSel = id; play('pick'); send({ type: 'pick', target: id }); renderGame(); };
    });
    if (q('skip')) q('skip').onclick = () => { S.voteSel = 'skip'; send({ type: 'pick', target: 'skip' }); renderGame(); };
    if (q('castv')) q('castv').onclick = () => { const t = S.voteSel ?? g.myPick; if (t) send({ type: 'vote', target: t }); };
  }
  if (sp && ['draw', 'vote'].includes(g.phase)) document.querySelectorAll('.tile[data-v]').forEach((el) => (el.onclick = () => send({ type: 'suspect', target: g.suspect === el.dataset.v ? null : el.dataset.v })));
  document.querySelectorAll('[data-sus]').forEach((b) => (b.onclick = () => send({ type: 'suspect', target: g.suspect === b.dataset.sus ? null : b.dataset.sus })));
  document.querySelectorAll('[data-kp]').forEach((b) => (b.onclick = () => { S.killSel = b.dataset.kp; send({ type: 'killPick', target: b.dataset.kp }); renderGame(); }));
  if (q('killgo')) q('killgo').onclick = () => { const t = S.killSel ?? g.picks?.[g.meId]; if (t) ask(`${g.settings.mode === 'infect' ? 'Заразить' : 'Выбить'} ${pname(t)}?`, () => send({ type: 'kill', target: t })); };
  if (q('gsend')) { const go = () => send({ type: 'guess', text: q('gs').value }); q('gsend').onclick = go; q('gs').onkeydown = (e) => { if (e.key === 'Enter') go(); }; }
  if (ending(g.phase)) bindEnding();
  if (S.drawer) bindDrawer();
}
function renderTools() { const t = document.querySelector('.ttools'); if (t) { t.innerHTML = toolsHTML(); bindGame(); bindTable(); return; } const b = document.querySelector('.bottom'); if (b) { b.innerHTML = bottomHTML(); bindGame(); } }
function undo() {
  const pad = document.getElementById('pad'); if (!pad) return;
  if (!S.mine.strokes.length) return;
  S.mine.strokes.pop(); renderInto(pad, S.mine.strokes); pushInk(S.mine.strokes.length, []);
}
document.addEventListener('keydown', (e) => {
  if (S.view !== 'room' || S.g?.phase !== 'draw' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'я')) { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = { p: 'pen', b: 'pen', з: 'pen', и: 'pen', e: 'eraser', у: 'eraser', f: 'fill', а: 'fill' }[k];
  if (t) { S.tool = t; renderTools(); }
});

// отправка своего рисунка: start - с какого штриха заменить
function pushInk(start, tail, partial = false) {
  const g = S.g;
  const msg = { type: 'ink', start, tail, round: g.round, game: g.game, ...(partial ? { partial: 1 } : {}) };
  const shown = partial ? S.mine.strokes.concat(tail) : S.mine.strokes;
  document.querySelectorAll(`.tgrid canvas[data-pid="${g.meId}"]`).forEach((cv) => renderInto(cv, shown));
  if (S.ws?.readyState === 1) S.ws.send(JSON.stringify(msg)); else S.unsent = true;
}
function flushInk() { S.unsent = false; if (S.g?.phase === 'draw') pushInk(0, S.mine.strokes); }

let peekTimer = null;
function showPeek() {
  const g = S.g; document.querySelector('.peekov')?.remove();
  const ov = document.createElement('div');
  ov.className = 'peekov';
  ov.innerHTML = `<div style="color:#fff;text-align:center;margin-bottom:8px">Подсмотр</div><div class="gallery">${g.players.filter((p) => p.alive && p.id !== g.meId).map((p) => tileHTML(p.id)).join('')}</div>`;
  document.body.appendChild(ov);
  paintTiles(g.drawings, ov);
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => ov.remove(), Math.max(300, g.peek.until - (Date.now() + S.off)));
  ov.onclick = () => ov.remove();
}

function drawerHTML() {
  const g = S.g, sp = spect();
  const foot = S.drawer !== 'chat' ? '' : g.quiet ? '<div class="foot"><input disabled placeholder="Пока рисуют, все молчат"></div>' : `<div class="foot"><input id="ci" maxlength="240" placeholder="${sp ? 'Пишут только выбывшие' : 'Сообщение'}"><button id="cs">➤</button></div>`;
  return `<div class="drawer" id="dr"><div class="in"><div class="tabs"><button class="sm ${S.drawer === 'chat' ? 'on' : ''}" data-t="chat">${sp ? 'Чат выбывших' : 'Чат'}</button><button class="sm ${S.drawer === 'log' ? 'on' : ''}" data-t="log">Журнал</button><button class="sm ${S.drawer === 'rules' ? 'on' : ''}" data-t="rules">Правила</button><div class="grow"></div><button class="sm" id="dc">✕</button></div>
    <div class="body" id="db">${S.drawer === 'rules' ? `<p><b>${MODE_NAME[g.settings.mode]}.</b></p><ul class="rules">${MODE_RULES[g.settings.mode].map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : S.drawer === 'log' ? g.log.map((l) => `<div>${esc(l.text)}</div>`).join('') || '<span class="muted">Пусто</span>' : chatHTML(g.chat) || '<span class="muted">Пусто</span>'}</div>
    ${foot}</div></div>`;
}
function bindDrawer() {
  if (S.drawer === 'chat') S.seenChat = Date.now() + S.off;
  const b = document.getElementById('db'); b.scrollTop = b.scrollHeight;
  document.querySelectorAll('[data-t]').forEach((x) => (x.onclick = () => { S.drawer = x.dataset.t; lastRender = ''; renderGame(); }));
  document.getElementById('dc').onclick = () => { S.drawer = null; lastRender = ''; renderGame(); };
  document.getElementById('dr').onclick = (e) => { if (e.target.id === 'dr') { S.drawer = null; lastRender = ''; renderGame(); } };
  bindChat();
}

// ---------- конец партии: празднование, награды, повтор, итоги ----------
const WHY = { vote: 'решило голосование', kill: 'решила ночь', guess: 'самозванец угадал загадку', survived: 'самозванец продержался 3 раунда', infected: 'заразили почти всех', left: 'кто-то вышел' };
function roleWord(mode, role, id, zero) { return role === 'imp' ? (mode === 'infect' ? (id === zero ? 'нулевой пациент' : 'заражённый') : mode === 'twins' ? 'близнец' : 'самозванец') : 'художник'; }
function rolesHTML(g) {
  const r = g.result;
  return `<table class="tbl">${g.players.map((p) => `<tr><td>${avHTML(p.id, 22)} ${esc(p.name)}${p.id === g.meId ? ' (ты)' : ''}</td><td><span class="badge ${r.roles[p.id] === 'imp' ? 'imp' : 'crew'}">${roleWord(g.settings.mode, r.roles[p.id], p.id, r.zero)}</span></td><td>${p.alive ? '' : '✕'}</td></tr>`).join('')}</table>`;
}
function endingHTML() {
  const g = S.g, r = g.result, host = amHost(), ph = g.phase;
  const head = `<div class="bigmsg win ${r.winner}"><h2>${r.winner === 'crew' ? 'Художники победили' : g.settings.mode === 'twins' ? 'Близнец победил' : g.settings.mode === 'infect' ? 'Заражённые победили' : 'Самозванцы победили'}</h2><div class="muted">${WHY[r.why] || ''}</div></div>`;
  if (ph === 'celebrate') return `${head}<div class="card">${rolesHTML(g)}</div>${host ? `<div class="btnrow"><button class="pri" id="rpgo">${g.awards?.length ? 'Награды' : 'Повтор'}</button><button id="rpskip">Пропустить повтор</button></div>` : ''}`;
  if (ph === 'awards') return `<div class="bigmsg"><h2>Награды</h2></div>${(g.awards || []).map((a) => `<div class="award">${a.ids.map((id) => avHTML(id, 54)).join('')}<div><div class="atitle">${esc(a.title)}</div><b>${a.ids.map((id) => esc(pname(id))).join(', ')}</b><div class="muted" style="font-size:13px">${esc(a.detail)}</div></div></div>`).join('')}
    ${host ? `<div class="btnrow"><button class="pri" id="rpgo">Смотреть повтор</button><button id="rpskip">Пропустить</button></div>` : ''}`;
  if (ph === 'replay') {
    if (!S.hist || S.hist.game !== g.game) return '<div class="bigmsg">Загрузка повтора…</div>';
    const rp = g.replay, rounds = S.hist.history.length;
    return `<div id="rp" class="rp"></div>
      ${host ? `<div class="card col rpc"><div class="row"><button class="sm" id="rpp">${rp.paused ? '▶ Дальше' : '❚❚ Пауза'}</button><div class="seg grow">${SPEEDS.map((v) => `<button data-sp="${v}" class="${rp.speed === v ? 'on' : ''}">${v}×</button>`).join('')}</div></div>
        <div class="row" style="flex-wrap:wrap">${Array.from({ length: rounds }, (_, i) => `<button class="sm" data-rr="${i}">Раунд ${i + 1}</button>`).join('')}<div class="grow"></div><button class="sm" id="rpskip">Пропустить</button></div></div>`
        : `<div class="muted" style="text-align:center;font-size:13px">Скорость ${rp.speed}×${rp.paused ? ' · пауза' : ''}. Повтором управляет создатель комнаты.</div>`}`;
  }
  // итоги
  const hist = S.hist && S.hist.game === g.game ? S.hist.history : null;
  const rounds = hist ? hist.map((h, i) => {
    const ids = Object.keys(h.drawings || {}).filter((id) => (h.drawings[id] || []).length || h.alive?.[id]);
    return `<div class="round"><div class="row"><h3 class="grow">Раунд ${i + 1}: ${esc(h.prompt)}${h.twin && h.twin !== h.prompt ? ` <span class="muted">/ близнец: ${esc(h.twin)}</span>` : ''}</h3>${host ? `<button class="sm ghost" data-rr="${i}">▶ Повтор</button>` : ''}</div>${g.authors?.[i] ? `<div class="muted" style="font-size:12px;margin:-4px 0 4px">Загадку придумал(а): ${esc(g.authors[i])}</div>` : ''}
      <div class="gallery">${h.mode === 'canvas' ? `<div class="tile" style="grid-column:1/-1" data-hz="${i}"><div class="paper"><canvas data-h="${i}" data-all="1" width="500" height="340"></canvas></div></div>` : ids.map((id) => `<div class="tile" data-hz="${i}:${id}"><div class="paper"><canvas data-h="${i}" data-hp="${id}" width="500" height="340"></canvas></div><div class="nm">${avHTML(id, 18)}${esc(pname(id))}${r.roles[id] === 'imp' ? ' <span class="badge imp">сам.</span>' : ''}</div></div>`).join('')}</div></div>`;
  }).join('') : '<div class="muted">Загрузка рисунков…</div>';
  return `${head}<div class="card">${rolesHTML(g)}</div>
    <div class="btnrow">${host ? '<button class="pri" id="again">Ещё партию</button><button id="lob">В лобби</button>' : '<div class="muted" style="align-self:center">Ждём создателя комнаты…</div>'}</div>
    <div class="btnrow"><button class="ghost" id="mine">Повтор у себя</button><button class="ghost" id="tobook">Альбом</button></div>
    <div class="muted" style="font-size:12px;text-align:center">Нажми на рисунок, чтобы рассмотреть и сохранить картинку.</div>${rounds}`;
}
const histStrokes = (h, id) => (id ? h.drawings[id] || [] : Object.values(h.drawings || {}).flat());
function bindEnding() {
  const g = S.g, q = (id) => document.getElementById(id);
  const rc = (action, value) => send({ type: 'replay', action, value });
  if (q('rpgo')) q('rpgo').onclick = () => rc('replay');
  if (q('rpskip')) q('rpskip').onclick = () => rc('skip');
  if (q('rpp')) q('rpp').onclick = () => rc('pause');
  document.querySelectorAll('[data-sp]').forEach((b) => (b.onclick = () => rc('speed', +b.dataset.sp)));
  document.querySelectorAll('[data-rr]').forEach((b) => (b.onclick = () => rc('round', +b.dataset.rr)));
  if (q('again')) q('again').onclick = () => send({ type: 'restart' });
  if (q('lob')) q('lob').onclick = () => send({ type: 'toLobby' });
  if (q('tobook')) q('tobook').onclick = () => ask('Выйти из комнаты и открыть альбом?', () => { send({ type: 'leave' }); S.fatal = true; try { S.ws.close(); } catch {} history.replaceState(null, '', '/color'); renderBook(); });
  const hist = S.hist && S.hist.game === g.game ? S.hist.history : null;
  if (q('mine') && hist) q('mine').onclick = () => openLocal({ history: hist, players: g.players.map((p) => ({ id: p.id, name: p.name, role: g.result.roles[p.id] })), result: g.result, authors: g.authors, mode: g.settings.mode, room: g.room.name }, true);
  if (hist) {
    document.querySelectorAll('canvas[data-h]').forEach((cv) => { const h = hist[+cv.dataset.h]; renderInto(cv, histStrokes(h, cv.dataset.all ? null : cv.dataset.hp)); });
    document.querySelectorAll('[data-hz]').forEach((el) => (el.onclick = () => { const [i, id] = el.dataset.hz.split(':'); const h = hist[+i]; inspect(histStrokes(h, id), id ? `${pname(id)}: ${h.prompt}` : h.prompt); }));
  }
  const rp = q('rp');
  if (rp && hist) {
    const data = { history: hist, name: pname, roles: g.result.roles, authors: g.authors || [], mode: g.settings.mode, zero: g.result.zero };
    mountReplay(rp, data, (story) => replayPos(story, g.replay, Date.now() + S.off));
  }
}

// проигрыватель повтора: показывает шаг истории по позиции (секунды повтора)
let replayRaf = null;
function stopReplay() { if (replayRaf) cancelAnimationFrame(replayRaf); replayRaf = null; }
function eventHTML(data, h, e) {
  const nm = (id) => esc(data.name(id));
  const av = (id) => (data.avs ? (data.avs[id] ? `<img class="av" src="${data.avs[id]}" style="width:64px;height:64px">` : '') : avHTML(id, 64, data.name(id)));
  if (e.kind === 'vote') {
    const rows = (e.ballots || []).map(([a, t]) => `<div>${nm(a)} → ${t === 'skip' ? 'пропустить' : nm(t)}</div>`).join('');
    const ghosts = Object.entries(h.suspects || {}).map(([s, t]) => `${nm(s)} → ${nm(t)}`).join(', ');
    return `<div class="bigmsg">${e.victim ? av(e.victim) : ''}<h2>${e.victim ? `Выгнали ${nm(e.victim)}` : 'Никого не выгнали'}</h2>${e.victim ? `<div>${roleWord(data.mode, data.roles[e.victim], e.victim, data.zero)}</div>` : ''}</div>${rows ? `<div class="card">${rows}</div>` : ''}${ghosts ? `<div class="muted" style="text-align:center;font-size:13px">Выбывшие подозревали: ${ghosts}</div>` : ''}`;
  }
  if (e.kind === 'kill') return `<div class="bigmsg">${av(e.victim)}<h2>Ночью выбывает ${nm(e.victim)}</h2>${e.actor ? `<div class="muted">Выбрал(а): ${nm(e.actor)}</div>` : ''}</div>`;
  if (e.kind === 'infect') return `<div class="bigmsg">${av(e.victim)}<h2>Ночью заражают ${nm(e.victim)}</h2></div>`;
  if (e.kind === 'guess') return `<div class="bigmsg">${av(e.victim)}<h2>${nm(e.victim)} угадывает</h2><div>«${esc(e.guess || '...')}»</div><div><b>${e.correct ? 'Верно!' : 'Мимо'}</b></div></div>`;
  if (e.kind === 'left') return `<div class="bigmsg"><h2>${nm(e.victim)} уходит из игры</h2></div>`;
  return '';
}
function mountReplay(root, data, clock) {
  stopReplay();
  const story = buildStory(data.history);
  if (!story.steps.length) { root.innerHTML = '<div class="muted">Повтор пуст</div>'; return; }
  let idx = -1, keys = {};
  const byId = data.history.map((h) => { const m = {}; for (const e of h.ink || []) (m[e[1]] ||= []).push(e); return m; });
  const loop = () => {
    if (!root.isConnected) { replayRaf = null; return; }
    const pos = clock(story), i = locate(story, pos), st = story.steps[i], h = data.history[st.round];
    if (i !== idx) {
      idx = i; keys = {};
      const top = `<div class="rphead"><b>Раунд ${st.round + 1}</b> · «${esc(h.prompt)}»${h.twin && h.twin !== h.prompt ? ` <span class="muted">/ близнец: «${esc(h.twin)}»</span>` : ''}</div><div class="rpbar"><i></i></div>`;
      if (st.kind === 'draw') {
        const ids = Object.keys(h.alive || {}).filter((id) => h.alive[id]);
        const list = ids.length ? ids : Object.keys(h.drawings || {});
        root.innerHTML = `${top}<div class="rpprompt"><div class="lbl">Раунд ${st.round + 1}</div><div class="txt">${esc(h.prompt)}</div>${data.authors?.[st.round] ? `<div class="muted" style="font-size:13px">загадка от ${esc(data.authors[st.round])}</div>` : ''}</div>
          ${h.mode === 'canvas' ? `<div class="paper"><canvas data-rk="shared" width="${W}" height="${H}"></canvas></div>` : `<div class="gallery">${list.map((id) => `<div class="tile"><div class="paper"><canvas data-rk="${id}" width="500" height="340"></canvas></div><div class="nm">${data.avs ? '' : avHTML(id, 18, data.name(id))}${esc(data.name(id))}${data.roles[id] === 'imp' ? ' <span class="badge imp">сам.</span>' : ''}</div></div>`).join('')}</div>`}`;
      } else root.innerHTML = top + eventHTML(data, h, st.event);
    }
    const bar = root.querySelector('.rpbar i'); if (bar) bar.style.width = `${(pos / story.duration) * 100}%`;
    if (st.kind === 'draw') {
      const rel = pos - st.start, final = rel >= st.dur - FINAL_HOLD - 1e-6 || h.finalOnly || !(h.ink || []).length;
      const tDraw = Math.max(0, Math.min(h.drawSeconds, (rel - PROMPT_HOLD) * DRAW_SPEED));
      root.querySelector('.rpprompt')?.classList.toggle('on', rel < PROMPT_HOLD);
      root.querySelectorAll('canvas[data-rk]').forEach((cv) => {
        const id = cv.dataset.rk;
        if (id === 'shared') {
          const n = final ? -1 : (h.ink || []).filter((e) => e[0] <= tDraw).length;
          if (keys[id] === n) return; keys[id] = n;
          renderInto(cv, n < 0 ? ((h.ink || []).length ? h.ink.flatMap((e) => e[3]) : histStrokes(h)) : h.ink.slice(0, n).flatMap((e) => e[3]));
          return;
        }
        const ents = byId[st.round][id] || [];
        const n = final ? -1 : ents.filter((e) => e[0] <= tDraw).length;
        if (keys[id] === n) return; keys[id] = n;
        if (n < 0) return renderInto(cv, h.drawings[id] || []);
        const d = []; for (const e of ents.slice(0, n)) { d.length = e[2]; d.push(...e[3]); }
        renderInto(cv, d);
      });
    }
    replayRaf = requestAnimationFrame(loop);
  };
  loop();
}
// повтор на своём устройстве (из альбома или после партии)
function openLocal(e, overlay) {
  stopReplay();
  const names = Object.fromEntries(e.players.map((p) => [p.id, p.name]));
  const avs = e.avs ? Object.fromEntries(Object.entries(e.avs).filter(([, a]) => a && a.length).map(([id, a]) => [id, avURL(a)])) : null;
  const data = { history: e.history, name: (id) => names[id] || '?', roles: e.result.roles, authors: e.authors || [], mode: e.mode, zero: e.result.zero, avs };
  const story = buildStory(e.history);
  const L = { pos: 0, at: Date.now(), speed: startingSpeed(story), paused: false };
  const now = () => replayPos(story, L, Date.now());
  const host = document.createElement('div'); host.className = 'localrp';
  host.innerHTML = `<div class="page"><div class="row" style="margin-bottom:8px"><button class="sm ghost" id="lx">✕ Закрыть</button><b class="grow" style="text-align:center">${esc(e.room || '')}</b></div>
    <div id="lrp" class="rp"></div>
    <div class="card col rpc"><div class="row"><button class="sm" id="lp">❚❚ Пауза</button><div class="seg grow">${SPEEDS.map((v) => `<button data-ls="${v}">${v}×</button>`).join('')}</div></div>
    <div class="row" style="flex-wrap:wrap">${e.history.map((_, i) => `<button class="sm" data-lr="${i}">Раунд ${i + 1}</button>`).join('')}</div>
    ${e.awards?.length ? `<details><summary>Награды</summary>${e.awards.map((a) => `<div class="award"><div><div class="atitle">${esc(a.title)}</div><b>${a.ids.map((id) => esc(names[id] || '?')).join(', ')}</b><div class="muted" style="font-size:13px">${esc(a.detail)}</div></div></div>`).join('')}</details>` : ''}
    <details><summary>Все рисунки</summary><div id="lall"></div></details></div></div>`;
  document.body.appendChild(host);
  const sync = () => { host.querySelector('#lp').textContent = L.paused ? '▶ Дальше' : '❚❚ Пауза'; host.querySelectorAll('[data-ls]').forEach((b) => b.classList.toggle('on', +b.dataset.ls === L.speed)); };
  const close = () => { stopReplay(); host.remove(); if (!overlay && S.view !== 'room') renderBook(); else if (S.g) { lastRender = ''; render(); } };
  host.querySelector('#lx').onclick = close;
  host.querySelector('#lp').onclick = () => { L.pos = now(); L.at = Date.now(); if (L.pos >= story.duration - 0.01) { L.pos = 0; L.paused = false; } else L.paused = !L.paused; sync(); };
  host.querySelectorAll('[data-ls]').forEach((b) => (b.onclick = () => { L.pos = now(); L.at = Date.now(); L.speed = +b.dataset.ls; sync(); }));
  host.querySelectorAll('[data-lr]').forEach((b) => (b.onclick = () => { L.pos = roundStart(story, +b.dataset.lr); L.at = Date.now(); L.paused = false; sync(); }));
  const all = host.querySelector('#lall');
  all.innerHTML = e.history.map((h, i) => `<div class="round"><h3>Раунд ${i + 1}: ${esc(h.prompt)}</h3><div class="gallery">${h.mode === 'canvas' ? `<div class="tile" style="grid-column:1/-1" data-lz="${i}"><div class="paper"><canvas data-lh="${i}" width="500" height="340"></canvas></div></div>` : Object.keys(h.drawings || {}).filter((id) => (h.drawings[id] || []).length).map((id) => `<div class="tile" data-lz="${i}:${id}"><div class="paper"><canvas data-lh="${i}" data-lp="${id}" width="500" height="340"></canvas></div><div class="nm">${esc(names[id] || '?')}</div></div>`).join('')}</div></div>`).join('');
  all.parentElement.ontoggle = () => { if (!all.parentElement.open) return; all.querySelectorAll('canvas[data-lh]').forEach((cv) => renderInto(cv, histStrokes(e.history[+cv.dataset.lh], cv.dataset.lp))); };
  all.querySelectorAll('[data-lz]').forEach((el) => (el.onclick = () => { const [i, id] = el.dataset.lz.split(':'); const h = e.history[+i]; inspect(histStrokes(h, id), id ? `${names[id] || '?'}: ${h.prompt}` : h.prompt); }));
  sync();
  mountReplay(host.querySelector('#lrp'), data, () => { const p = now(); if (p >= story.duration && !L.paused) { L.pos = story.duration; L.at = Date.now(); L.paused = true; sync(); } return Math.min(p, story.duration - 1e-3); });
}

// таймер: обновляем только цифры, чтобы не мешать рисовать
setInterval(() => {
  if (S.view !== 'room' || !S.g || S.g.phase === 'lobby') return;
  const el = document.getElementById('tmr'); const l = sleft();
  if (el && l != null) el.textContent = el.dataset.fmt === 'mm' ? mmss(l) : l;
  const bar = document.getElementById('tbar');
  if (bar && +bar.dataset.total && S.g.deadline) bar.style.width = Math.max(0, Math.min(100, (S.g.deadline - (Date.now() + S.off)) / +bar.dataset.total * 100)) + '%';
  if (l != null && l <= 5 && l > 0 && ['draw', 'vote', 'turns', 'kill', 'guess'].includes(S.g.phase) && lastTick !== `${S.g.phase}:${S.g.deadline}:${l}`) { lastTick = `${S.g.phase}:${S.g.deadline}:${l}`; play('tick'); }
}, 250);
window.addEventListener('resize', () => { if (document.querySelector('.game.table')) return fitTable(); if (S.view === 'room' && S.g && S.g.phase !== 'lobby' && S.g.phase !== 'replay' && !S.pen && !typingNow()) render(); }); // клавиатура телефона - тоже resize

const params = new URLSearchParams(location.search);
const startCode = (params.get('room') || '').toUpperCase();
if (startCode) { if (params.get('key')) ls.set('clr_key_' + startCode, params.get('key')); joinFlow(startCode, { key: params.get('key') || '' }); } else renderHome();

// общий профиль: ник поменяли (здесь или на другом устройстве) - обновить главную
onProfile((p) => { if (p) S.name = p.nick; if (S.view === 'home') renderHome(); });

// аватарка игрока открывает меню: профиль, в друзья (у гостя - только его рисунок)
playerMenus((pid) => { const p = S.g?.players.find((x) => x.id === pid); return p ? { name: p.name, acc: S.g.acc?.[pid] } : null; });
