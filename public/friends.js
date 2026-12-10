import { profile, api, profileHref } from './shared/profile.js';
import { mountHeader } from './shared/header.js';
mountHeader();
const $ = (id) => document.getElementById(id);
const app = $('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GAME = { mine: 'Гномья шахта', mono: 'Monochrome', otsek: 'Шлюз', color: 'Colorist', izdatel: 'Издатель', assoc: 'Ассоциации', spy: 'Шпион', wave: 'Шкала', krai: 'Хлебный край', kosti: 'Лживые кости' };
const av = (p) => p.av ? `<img class="av" src="/api/avatar/${p.id || p.uid}?v=${p.av}" alt="">` : `<span class="av">${esc((p.nick[0] || '?').toUpperCase())}</span>`;
const who = (p, sub = '') => `<a class="who" href="/profile?u=${p.id}">${av(p)}<span style="min-width:0"><b>${esc(p.nick)}</b>${sub ? `<small>${sub}</small>` : ''}</span></a>`;
let D = null, found = null, q = '';

function render() {
  if (!profile()) {
    app.innerHTML = `<h1>Друзья</h1><div class="card">Чтобы добавлять друзей и делать комнаты только для них, нужен профиль.<br><br><a class="btn" href="${profileHref('/friends')}">Войти или зарегистрироваться</a></div>`;
    return;
  }
  if (!D) { app.innerHTML = '<h1>Друзья</h1><div class="card muted">Загружаю…</div>'; return; }
  const me = profile().id, rooms = D.rooms.filter((r) => r.uid !== me), mine = D.rooms.filter((r) => r.uid === me);
  app.innerHTML = `<h1>Друзья</h1><div class="cols"><div>
    ${D.incoming.length ? `<div class="card"><h2>Заявки в друзья <span class="tag">${D.incoming.length}</span></h2><div class="list">${D.incoming.map((p) => `<div class="it">${who(p)}<button class="pri" data-add="${p.id}">Принять</button><button data-rm="${p.id}" aria-label="Отклонить">✕</button></div>`).join('')}</div></div>` : ''}
    <div class="card"><h2>Друзья играют</h2>${rooms.length ? `<div class="list">${rooms.map((r) => `<div class="it">${who({ id: r.uid, nick: r.nick, av: r.av }, `${esc(GAME[r.game])} · ${esc(r.name || 'комната')} · ${r.online}/${r.max}`)}${r.phase === 'lobby' ? `<a class="btn" href="/${r.game}?room=${r.code}&key=${encodeURIComponent(r.invite)}">Войти</a>` : '<span class="muted">идёт игра</span>'}</div>`).join('')}</div>`
      : '<p class="muted" style="margin:0">Сейчас никто из друзей не держит комнату. Комнату «только для друзей» можно создать в любой игре: галочка «👥 Только для друзей» перед кнопкой «Создать».</p>'}
      ${mine.length ? `<p class="muted" style="margin:10px 0 0">Твои комнаты для друзей: ${mine.map((r) => `<a style="color:#e2b25e" href="/${r.game}?room=${r.code}&key=${encodeURIComponent(r.invite)}">${esc(GAME[r.game])} ${r.code}</a>`).join(', ')}</p>` : ''}</div>
    <div class="card"><h2>Мои друзья <span class="muted">${D.friends.length}</span></h2>${D.friends.length ? `<div class="list">${D.friends.map((p) => `<div class="it">${who(p)}<button class="danger" data-rm="${p.id}" data-ask="Убрать ${esc(p.nick)} из друзей?">Убрать</button></div>`).join('')}</div>` : '<p class="muted" style="margin:0">Пока никого. Найди по нику справа или отправь другу ссылку на свой профиль.</p>'}</div>
  </div><div>
    <div class="card"><h2>Найти игрока</h2><form id="sf" style="display:flex;gap:8px"><input id="q" placeholder="Ник или логин" maxlength="18" value="${esc(q)}" autocomplete="off"><button class="pri">Найти</button></form>
      <div class="list" style="margin-top:8px">${found == null ? '' : found.length ? found.map((p) => `<div class="it">${who(p)}${act(p)}</div>`).join('') : '<p class="muted">Никого не нашёл.</p>'}</div></div>
    ${D.outgoing.length ? `<div class="card"><h2>Жду ответа</h2><div class="list">${D.outgoing.map((p) => `<div class="it">${who(p)}<button data-rm="${p.id}" data-ask="Отменить заявку?">Отменить</button></div>`).join('')}</div></div>` : ''}
    <div class="card"><button style="width:100%" id="share">🔗 Ссылка на мой профиль</button><p class="muted" style="margin:8px 0 0">Друг откроет её и нажмёт «Добавить в друзья».</p></div>
  </div></div>`;
  $('sf').onsubmit = async (e) => { e.preventDefault(); q = $('q').value.trim(); if (!q) return; try { found = await api('/api/me/find?q=' + encodeURIComponent(q)); } catch { found = []; } render(); $('q').focus(); };
  app.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => change(b.dataset.add, 'add')));
  app.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { if (b.dataset.ask && !confirm(b.dataset.ask)) return; change(b.dataset.rm, 'remove'); }));
  $('share').onclick = async () => {
    const link = location.origin + '/profile?u=' + profile().id;
    try { if (navigator.share) await navigator.share({ title: 'Мой профиль', url: link }); else { await navigator.clipboard.writeText(link); $('share').textContent = '✓ Скопировано'; } }
    catch { try { await navigator.clipboard.writeText(link); $('share').textContent = '✓ Скопировано'; } catch { prompt('Ссылка', link); } }
  };
}
function act(p) {
  return { none: `<button class="pri" data-add="${p.id}">＋ Добавить</button>`, out: `<button data-rm="${p.id}" data-ask="Отменить заявку?">Заявка отправлена</button>`, in: `<button class="pri" data-add="${p.id}">Принять</button>`, friend: '<span class="muted">в друзьях</span>' }[p.rel] || '';
}
async function change(id, op) {
  try {
    const r = await api('/api/me/friends', { id, op });
    if (found) found = found.map((p) => (p.id === id ? { ...p, rel: r.rel } : p));
    await load();
  } catch (e) { alert(e.message); }
}
async function load() {
  if (!profile()) return render();
  try { D = await api('/api/me/friends'); dispatchEvent(new CustomEvent('gg-friends', { detail: D })); } catch { D = D || { friends: [], incoming: [], outgoing: [], rooms: [] }; }
  render();
}
load(); setInterval(() => !document.hidden && document.activeElement?.id !== 'q' && load(), 30000);
