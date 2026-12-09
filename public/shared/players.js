// Аватарки игроков и меню игрока для всех игр сайта.
// Сервер присылает в состоянии комнаты acc = { id игрока в комнате: { id профиля, av } }; гостей там нет.
//   accJoin()                    - что положить в сообщение join (null для гостя)
//   pAv(name, acc, px, {pid})    - HTML кружка-аватарки (картинка профиля, буква или заглушка гостя);
//                                  с pid нажатие на кружок открывает меню игрока
//   playerMenus(fn)              - один раз: нажатие на элемент с data-gg-p="id" открывает меню;
//                                  fn(id, el) -> { name, acc, items: [{ label, fn, danger }] } или null
import { profile, api } from './profile.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function accJoin() { const p = profile(); return p ? { id: p.id, av: p.av || 0 } : null; }
export const accAvUrl = (acc) => (acc && acc.av ? `/api/avatar/${acc.id}?v=${acc.av}` : null);

const TONES = ['#c0623b', '#4f7d5c', '#4c6a9a', '#8a5a8f', '#a3812f', '#3f8a8a', '#9a4b5c', '#6b6f3a'];
const tone = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TONES[h % TONES.length]; };

let styled = false;
function style() {
  if (styled) return; styled = true;
  const st = document.createElement('style');
  st.textContent = `
.gg-pav{display:inline-flex;align-items:center;justify-content:center;border-radius:50%;flex:none;overflow:hidden;vertical-align:middle;
  font-weight:700;color:#fff;line-height:1;object-fit:cover;box-sizing:border-box;user-select:none}
.gg-pav.mr{margin-right:6px}.gg-pav.guest{background:#9b9b9b;color:#f3f3f3;border:2px dashed rgba(255,255,255,.55)}
[data-gg-p]{cursor:pointer}
.gg-pm-bg{position:fixed;inset:0;z-index:9998}
.gg-pm{position:fixed;z-index:9999;min-width:210px;max-width:min(300px,calc(100vw - 16px));background:var(--gg-menu-bg,#fff);color:var(--gg-menu-fg,#1f1d22);
  border:1px solid rgba(0,0,0,.16);border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.25);padding:8px;font:15px/1.3 system-ui,-apple-system,'Segoe UI',sans-serif}
.gg-pm .hd{display:flex;align-items:center;gap:10px;padding:4px 4px 8px}
.gg-pm .hd b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px}
.gg-pm .hd small{opacity:.6;font-size:12px}
.gg-pm .it{display:flex;align-items:center;width:100%;min-height:44px;padding:0 10px;border:0;border-radius:8px;background:none;color:inherit;
  font:inherit;text-align:left;text-decoration:none;cursor:pointer;box-sizing:border-box}
.gg-pm .it:hover,.gg-pm .it:focus-visible{background:rgba(127,127,127,.15);outline:none}
.gg-pm .it[disabled]{opacity:.55;cursor:default;background:none}
.gg-pm .it.danger{color:#c0392b}
.gg-pm .sep{height:1px;background:rgba(127,127,127,.25);margin:4px 2px}
.gg-pm .note{padding:6px 10px;font-size:13px;opacity:.65}
@media (max-width:560px){.gg-pm{left:8px!important;right:8px;top:auto!important;bottom:8px;max-width:none;min-width:0}}`;
  document.head.appendChild(st);
}

// кружок-аватарка: картинка профиля, буква на цвете (профиль без картинки), серая буква с пунктиром (гость)
// o.pid - нажатие открывает меню игрока, o.ring - цвет игрока ободком, o.cls - свой класс
export function pAv(name, acc, px = 28, o = {}) {
  style();
  const sz = `width:${px}px;height:${px}px;font-size:${Math.round(px * 0.48)}px${o.ring ? `;box-shadow:0 0 0 2px ${o.ring}` : ''}`;
  const at = `class="gg-pav${acc ? '' : ' guest'}${o.cls ? ' ' + o.cls : ''}"${o.pid ? ` data-gg-p="${esc(o.pid)}" role="button" tabindex="0" aria-label="${esc(name)}: меню игрока"` : ''}`;
  const u = accAvUrl(acc);
  if (u) return `<img ${at} src="${esc(u)}" alt="" loading="lazy" style="${sz}">`;
  const l = esc((String(name || '?').trim()[0] || '?').toUpperCase());
  return `<span ${at} style="${sz}${acc ? `;background:${tone(acc.id)}` : ''}"${acc ? '' : ' title="Гость"'}>${l}</span>`;
}

const REL = { none: '＋ Добавить в друзья', out: '⏳ Заявка отправлена', in: '✓ Принять в друзья', friend: '✓ В друзьях' };

// кнопки «Профиль» и «В друзья» - для своего меню игры (например, плашка игрока в шахте или меню в Издателе):
// profileItemsHTML(acc, cls) - HTML кнопок (пусто для гостя), wireProfileItems(root, acc) - оживить после вставки
export function profileItemsHTML(acc, cls = 'it') {
  if (!acc) return '';
  const me = profile();
  let h = `<a class="${cls}" role="menuitem" data-gg-prof href="/profile?u=${esc(acc.id)}" target="_blank" rel="noopener">👤 Профиль</a>`;
  if (me && me.id === acc.id) return h;
  h += me ? `<button class="${cls}" role="menuitem" data-gg-rel disabled>…</button>`
    : `<a class="${cls}" role="menuitem" href="/profile?back=${encodeURIComponent(location.pathname + location.search)}" target="_blank" rel="noopener">Войди, чтобы добавить в друзья</a>`;
  return h;
}
export function wireProfileItems(root, acc) {
  const rb = root?.querySelector('[data-gg-rel]');
  if (!rb || !acc) return;
  let rel = null;
  const show = () => { rb.textContent = REL[rel] || '…'; rb.disabled = !(rel === 'none' || rel === 'in'); };
  api('/api/user/' + acc.id + '?mini=1').then((d) => { rel = d.rel; show(); }).catch(() => { rb.textContent = 'Профиль недоступен'; });
  rb.onclick = async () => {
    rb.disabled = true;
    try { rel = (await api('/api/me/friends', { id: acc.id, op: 'add' })).rel; } catch (e) { rb.textContent = e.message; return; }
    show();
  };
}

let open = null;
export function closePlayerMenu() { if (!open) return; open.bg.remove(); open.m.remove(); removeEventListener('keydown', open.key); open = null; }

export function openPlayerMenu(anchor, { name, acc, items = [] }) {
  style(); closePlayerMenu();
  const me = profile(), self = acc && me && acc.id === me.id;
  const bg = document.createElement('div'); bg.className = 'gg-pm-bg';
  const m = document.createElement('div'); m.className = 'gg-pm'; m.setAttribute('role', 'menu');
  const sub = self ? 'Это ты' : acc ? 'Профиль на сайте' : 'Гость, без профиля';
  let h = `<div class="hd">${pAv(name, acc, 44)}<div style="min-width:0"><b>${esc(name)}</b><small>${sub}</small></div></div>`;
  h += profileItemsHTML(acc);
  if (items.length) h += (acc ? '<div class="sep"></div>' : '') + items.map((x, i) => `<button class="it${x.danger ? ' danger' : ''}" role="menuitem" data-i="${i}">${esc(x.label)}</button>`).join('');
  if (!acc && !items.length) h += `<div class="note">У гостя нет профиля</div>`;
  m.innerHTML = h;
  document.body.append(bg, m);
  // рядом с игроком; на телефоне - снизу экрана (CSS)
  const r = anchor?.getBoundingClientRect?.();
  if (r) {
    const mw = m.offsetWidth, mh = m.offsetHeight;
    const x = Math.min(Math.max(8, r.left), innerWidth - mw - 8);
    let y = r.bottom + 6;
    if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 6);
    m.style.left = x + 'px'; m.style.top = y + 'px';
  }
  const key = (e) => { if (e.key === 'Escape') closePlayerMenu(); };
  open = { bg, m, key };
  addEventListener('keydown', key);
  bg.onclick = closePlayerMenu;
  m.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { closePlayerMenu(); items[+b.dataset.i].fn?.(); }));
  m.querySelectorAll('a.it').forEach((x) => x.addEventListener('click', () => setTimeout(closePlayerMenu, 0)));
  wireProfileItems(m, acc);
  (m.querySelector('.it:not([disabled])') || m).focus?.();
}

let resolver = null;
function tryOpen(e) {
  const el = e.target.closest?.('[data-gg-p]');
  if (!el || !resolver || e.target.closest('.gg-pm')) return;
  // свои кнопки внутри строки игрока (выгнать, бот, ...) работают как раньше
  const ctl = e.target.closest('button,a,input,select,textarea,label');
  if (ctl && ctl !== el && el.contains(ctl)) return;
  if (el.parentElement?.closest('button,a,label')) return; // аватарка внутри кнопки игры (голос, выбор) - нажатие для игры
  const info = resolver(el.dataset.ggP, el);
  if (!info) return; // игра сама обработает нажатие (например, выбор цели)
  e.preventDefault(); e.stopPropagation();
  openPlayerMenu(el, info);
}
export function playerMenus(fn) {
  style();
  if (!resolver) {
    document.addEventListener('click', tryOpen, true);
    document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-gg-p]')) tryOpen(e); }, true);
  }
  resolver = fn;
}
