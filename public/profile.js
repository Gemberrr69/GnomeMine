import { profile, signIn, signOut, saveProfile, api, avatarUrl, onProfile } from './shared/profile.js';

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

function render() {
  const p = profile();
  app.innerHTML = `<div class="top"><h1>Профиль</h1><a href="${esc(back)}">${esc(backName)} ›</a></div>` + (p ? meHTML(p) : guestHTML());
  p ? bindMe() : bindGuest();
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
function meHTML(p) {
  const u = avatarUrl(p);
  return `<div class="card">
      <div class="me">${u ? `<img class="bigav" src="${u}" alt="">` : `<span class="bigav">${esc((p.nick[0] || '?').toUpperCase())}</span>`}
        <div class="grow"><div style="font-size:22px;font-weight:700;word-break:break-word">${esc(p.nick)}</div><div class="muted">логин: ${esc(p.login)}</div></div></div>
      <div class="avbtns"><button id="up">📷 Загрузить</button><button id="dr">✏️ Нарисовать</button>
        ${!p.av && clrStrokes() ? '<button id="fromclr">Взять из Colorist</button>' : ''}${p.av ? '<button id="rm" class="danger">Убрать</button>' : ''}</div>
      <input type="file" id="file" accept="image/*" hidden>
      <div class="ok" id="avok"></div></div>
    <div class="card"><h2>Ник в играх</h2>
      <form id="nf" class="row"><input id="nk" class="grow" maxlength="18" value="${esc(p.nick)}" style="margin:0;flex:1 1 160px"><button class="pri" type="submit">Сохранить</button></form>
      <div class="ok" id="nok"></div></div>
    <div class="card"><details><summary>Сменить пароль</summary>
      <form id="pf" style="margin-top:8px"><input type="text" name="username" autocomplete="username" value="${esc(p.login)}" hidden>
        ${pwField('Старый пароль', 'po', 'current-password')}
        ${pwField('Новый пароль', 'pn', 'new-password')}
        ${pwField('Повтори новый', 'pn2', 'new-password')}
        <div class="err" id="per"></div><button type="submit" class="wide">Сменить</button></form></details></div>
    <button class="wide" id="out">Выйти</button>
    <p class="muted">После выхода игры запомнят последний ник, можно играть гостем.</p>`;
}
function bindMe() {
  const msg = (id, t, bad) => { const el = $(id); el.textContent = t; el.style.color = bad ? '#e07b6b' : ''; };
  $('nf').onsubmit = async (e) => {
    e.preventDefault(); const nick = $('nk').value.trim(); if (!nick) return msg('nok', 'Ник не может быть пустым', true);
    try { await saveProfile({ nick }); render(); msg('nok', 'Сохранено'); } catch (err) { msg('nok', err.message, true); }
  };
  $('up').onclick = () => $('file').click();
  $('file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) cropper(f); };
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
  $('out').onclick = async () => { await signOut(); mode = 'login'; render(); };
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
