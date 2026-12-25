// Общий профиль игрока для всех игр сайта: токен входа и кэш профиля в localStorage.
// Без входа всё как раньше: ник берётся из ключа игры (gm_name, clr_name, ...).
const TK = 'gg_token', PK = 'gg_profile';
const NAME_KEYS = ['gm_name', 'asc_name', 'clr_name', 'izd_name', 'o25_name'];
const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const token = () => ls.get(TK) || '';
export function profile() {
  if (!token()) return null;
  try { const p = JSON.parse(ls.get(PK) || 'null'); return p && p.id ? p : null; } catch { return null; }
}
function store(p) {
  ls.set(PK, JSON.stringify(p));
  for (const k of NAME_KEYS) ls.set(k, p.nick); // гостевые ключи игр тоже знают ник: после выхода он останется
  dispatchEvent(new CustomEvent('gg-profile', { detail: p }));
}
export function avatarUrl(p = profile()) { return p && p.av ? `/api/avatar/${p.id}?v=${p.av}` : null; }

// ник для игры: из профиля, если вошёл, иначе из своего ключа
export function nickFor(key) { const p = profile(); return p ? p.nick : ls.get(key) || ''; }

export async function api(path, body, method) {
  const h = { 'Content-Type': 'application/json' };
  if (token()) h.Authorization = 'Bearer ' + token();
  const r = await fetch(path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined });
  let d = null; try { d = await r.json(); } catch {}
  if (r.status === 401 && token() && !/\/(login|register|password)$/.test(path)) { forget(); }
  if (!r.ok) throw new Error(d?.error || 'Ошибка ' + r.status);
  return d;
}
export function forget() { ls.del(TK); ls.del(PK); dispatchEvent(new CustomEvent('gg-profile', { detail: null })); }
export async function signIn(kind, login, password, nick) {
  const d = await api('/api/auth/' + kind, { login, password, nick });
  ls.set(TK, d.token); store(d.profile);
  return d.profile;
}
export async function signOut() { try { await api('/api/auth/logout', {}); } catch {} forget(); }
export async function saveProfile(patch) { const p = await api('/api/me', patch); store(p); return p; }
// фон или место витрины: тело запроса - сами байты картинки; blob = null - убрать
export async function saveMedia(slot, blob) {
  const r = await fetch('/api/me/media?slot=' + slot + (blob ? '' : '&del=1'), { method: 'POST', headers: { Authorization: 'Bearer ' + token() }, body: blob || '' });
  let d = null; try { d = await r.json(); } catch {}
  if (!r.ok) throw new Error(d?.error || 'Ошибка ' + r.status);
  store(d); return d;
}
export const mediaUrl = (p, slot, v) => `/api/media/${p.id}/${slot}?v=${v}`;
export async function refresh() {
  if (!token()) return null;
  try { const p = await api('/api/me'); const old = profile(); if (!old || old.nick !== p.nick || old.av !== p.av || !!old.admin !== !!p.admin) store(p); else ls.set(PK, JSON.stringify(p)); return p; }
  catch { return profile(); }
}

export function profileHref(back = location.pathname + location.search) { return '/profile?back=' + encodeURIComponent(back); }

// плашка «ты» для главной игры: аватарка, ник, ссылка в профиль; гостю - ссылка «войти»
let styled = false;
function style() {
  if (styled) return; styled = true;
  const st = document.createElement('style');
  st.textContent = `.gg-me{display:flex;align-items:center;gap:10px;text-decoration:none;color:inherit;min-height:44px}
.gg-me .gg-av{width:40px;height:40px;border-radius:50%;flex:0 0 40px;object-fit:cover;background:#ddd;display:flex;align-items:center;justify-content:center;font-weight:700;color:#fff;font-size:20px}
.gg-me .gg-t{flex:1;min-width:0;line-height:1.2}.gg-me .gg-t b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:17px}
.gg-me .gg-t small{opacity:.65;font-size:13px}.gg-me .gg-go{opacity:.6;font-size:13px;white-space:nowrap}
.gg-login{display:block;flex:1 0 100%;margin-top:6px;font-size:13px;opacity:.75;color:inherit}`;
  document.head.appendChild(st);
}
export function avatarHTML(p = profile(), px = 40) {
  const u = avatarUrl(p);
  if (u) return `<img class="gg-av" src="${u}" alt="" style="width:${px}px;height:${px}px;flex-basis:${px}px">`;
  const n = (p?.nick || '?')[0] || '?';
  return `<span class="gg-av" style="width:${px}px;height:${px}px;flex-basis:${px}px;background:#8a7f9b">${esc(n.toUpperCase())}</span>`;
}
export function meChipHTML() {
  style();
  const p = profile(); if (!p) return '';
  return `<a class="gg-me" href="${profileHref()}">${avatarHTML(p)}<span class="gg-t"><small>Ты играешь как</small><b>${esc(p.nick)}</b></span><span class="gg-go">Профиль ›</span></a>`;
}
export function loginLinkHTML() { style(); return `<a class="gg-login" href="${profileHref()}">Войти, чтобы ник и аватарка были везде</a>`; }

// заменить поле ника на главной игры плашкой профиля (если вошёл), гостю добавить ссылку «войти»
// input - поле ника, box - что спрятать вместо него (обычно label с полем)
export function mountName(input, box = input?.closest('label') || input) {
  if (!input || !box) return;
  const p = profile();
  const holder = document.createElement('div');
  holder.innerHTML = p ? meChipHTML() : loginLinkHTML();
  if (p) { box.style.display = 'none'; box.after(holder.firstElementChild); }
  else {
    // гостю ссылка под полем; если поле в строке (flex), строка переносится
    const par = box.parentElement, cs = par && getComputedStyle(par);
    if (cs && cs.display.includes('flex') && !cs.flexDirection.startsWith('column')) par.style.flexWrap = 'wrap';
    box.after(holder.firstElementChild);
  }
}

// ---------- активность для статистики профиля (только если вошёл) ----------
const pad = (n) => String(n).padStart(2, '0');
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function act(game, kind, won, mins, day = today()) {
  if (!profile()) return;
  fetch('/api/me/act', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
    body: JSON.stringify({ game, kind, won: !!won, mins, day }) }).catch(() => {});
}
// время в игре: минута считается, если вкладка видна и комната присылала состояние за последние 5 минут.
// Копим в localStorage, отправляем по 5 минут и при уходе со страницы.
const TM = { game: null, last: 0, iv: 0 };
function tmGet() { try { const t = JSON.parse(ls.get('gg_tm') || 'null'); return t && t.g && t.m > 0 ? t : null; } catch { return null; } }
function flushTime() {
  const t = tmGet(); if (!t) return;
  ls.del('gg_tm'); act(t.g, 'time', false, Math.min(30, t.m), t.d);
}
function tickTime() {
  if (!TM.game || document.hidden || Date.now() - TM.last > 5 * 60e3 || !profile()) return;
  let t = tmGet();
  if (t && (t.g !== TM.game || t.d !== today())) { flushTime(); t = null; }
  t = t || { g: TM.game, d: today(), m: 0 };
  t.m++; ls.set('gg_tm', JSON.stringify(t));
  if (t.m >= 5) flushTime();
}
function trackTime(game) {
  TM.game = game; TM.last = Date.now();
  if (TM.iv) return;
  flushTime(); // остаток с прошлого раза, если не успел уйти
  TM.iv = setInterval(tickTime, 60e3);
  addEventListener('pagehide', flushTime);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushTime(); });
}
// зашёл в комнату: считаем один раз в день на комнату
export function entered(game, code) {
  if (!profile() || !code) return;
  trackTime(game);
  const d = today(); let seen = {};
  try { seen = JSON.parse(ls.get('gg_seen') || '{}') || {}; } catch {}
  const k = game + ':' + code;
  if (seen[k] === d) return;
  for (const x of Object.keys(seen)) if (seen[x] !== d) delete seen[x];
  seen[k] = d; ls.set('gg_seen', JSON.stringify(seen));
  act(game, 'room');
}
// партия закончилась (won - победил ли)
export function played(game, won) { act(game, 'game', won); }

// при загрузке страницы игры: тихо обновить профиль с сервера; если ник поменялся - сообщить через событие
export function onProfile(fn) { addEventListener('gg-profile', (e) => fn(e.detail)); }
refresh();

// ---------- комнаты «только для друзей» ----------
// перед кнопкой «Создать» ставит галочку (только вошедшим); withFriends добавляет флаг в тело запроса
export function friendsToggle(beforeEl) {
  if (!beforeEl || document.getElementById('gg-fr')) return;
  const box = document.createElement('label');
  box.className = 'gg-fr';
  box.style.cssText = 'display:flex;align-items:center;gap:8px;margin:6px 0;cursor:pointer;font-size:15px';
  const draw = () => {
    const p = profile();
    box.innerHTML = p ? '<input type="checkbox" id="gg-fr" style="width:20px;height:20px;margin:0;flex:none"> 👥 Только для друзей <span style="opacity:.6;font-size:13px">(видна только друзьям)</span>'
      : '<span style="opacity:.6;font-size:13px">👥 Комнаты только для друзей - <a href="' + profileHref() + '" style="color:inherit">войди в профиль</a></span>';
  };
  draw(); onProfile(draw);
  beforeEl.parentNode.insertBefore(box, beforeEl);
}
export const friendsOnly = () => !!document.getElementById('gg-fr')?.checked && !!profile();
export function withFriends(body) { return friendsOnly() ? { ...body, friends: true, isPublic: false } : body; }
export function authHeaders(h = {}) { return token() ? { ...h, Authorization: 'Bearer ' + token() } : h; }
