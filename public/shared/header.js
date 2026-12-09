// Общая шапка сайта: логотип Ginger, разделы, кнопка профиля справа.
import { profile, avatarUrl, onProfile, profileHref } from './profile.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS = `
.gg-top { position: sticky; top: 0; z-index: 50; background: rgba(23,21,19,.92); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border-bottom: 1px solid #2c2925; }
.gg-top .in { max-width: 1120px; margin: 0 auto; padding: 8px 16px; display: flex; align-items: center; gap: 18px; min-height: 60px; }
.gg-logo { display: flex; align-items: center; gap: 10px; text-decoration: none; color: #ece6da; flex: none; }
.gg-logo img { width: 40px; height: 40px; display: block; }
.gg-logo b { font: 700 26px/1 'PT Sans Narrow', sans-serif; color: #f09a55; letter-spacing: .3px; }
.gg-logo small { display: block; font: 12px/1 'PT Sans', sans-serif; color: #8d867b; margin-top: 2px; }
.gg-nav { display: flex; gap: 4px; flex: 1; }
.gg-nav a { color: #c9c1b4; text-decoration: none; padding: 8px 12px; border-radius: 6px; font-size: 15px; white-space: nowrap; position: relative; }
.gg-nav a:hover { background: #24211e; color: #ece6da; }
.gg-nav a.on { color: #f09a55; }
.gg-nav a i { font-style: normal; background: #d9546b; color: #fff; font-size: 11px; border-radius: 9px; padding: 0 5px; margin-left: 4px; }
.gg-me { display: flex; align-items: center; gap: 8px; text-decoration: none; color: #ece6da; flex: none; max-width: 200px; }
.gg-me img, .gg-me .l { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; background: #8a7f9b; display: flex; align-items: center; justify-content: center; font-weight: 700; flex: none; }
.gg-me span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gg-me.guest { border: 1px solid #f09a55; color: #f09a55; border-radius: 20px; padding: 8px 16px; }
@media (max-width: 640px) {
  .gg-top .in { gap: 8px; padding: 6px 12px; min-height: 54px; }
  .gg-logo small, .gg-me span { display: none; }
  .gg-logo b { font-size: 22px; }
  .gg-logo img { width: 34px; height: 34px; }
  .gg-nav a { padding: 8px 9px; }
  .gg-me img, .gg-me .l { width: 36px; height: 36px; }
  .gg-me.guest span { display: inline; }
  .gg-me.guest { padding: 7px 12px; }
}`;
const NAV = [['/', 'Игры'], ['/friends', 'Друзья']];
export function mountHeader() {
  if (document.querySelector('.gg-top')) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const h = document.createElement('header'); h.className = 'gg-top';
  document.body.prepend(h);
  const here = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') || '/';
  const draw = () => {
    const p = profile();
    const me = p ? `<a class="gg-me" href="/profile" title="Профиль">${avatarUrl(p) ? `<img src="${avatarUrl(p)}" alt="">` : `<span class="l">${esc((p.nick[0] || '?').toUpperCase())}</span>`}<span>${esc(p.nick)}</span></a>`
      : `<a class="gg-me guest" href="${profileHref('/')}"><span>Войти</span></a>`;
    const nav = NAV.map(([u, t]) => `<a href="${u}" class="${here === u ? 'on' : ''}">${t}${u === '/friends' && h.dataset.req > 0 ? `<i>${h.dataset.req}</i>` : ''}</a>`).join('');
    h.innerHTML = `<div class="in"><a class="gg-logo" href="/"><img src="/logo.svg" alt=""><div><b>Ginger</b><small>игры с друзьями</small></div></a><nav class="gg-nav">${nav}</nav>${me}</div>`;
  };
  draw(); onProfile(draw);
  // сколько заявок в друзья ждут ответа - кружок у «Друзья» (кладёт страница, когда загрузит друзей)
  addEventListener('gg-friends', (e) => { h.dataset.req = e.detail?.incoming?.length || 0; draw(); });
}
