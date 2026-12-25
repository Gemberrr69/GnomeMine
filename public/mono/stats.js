// Страница статистики Monochrome: /mono/stats.html (?test=1 - вместе с тестовыми партиями, ?days=N)
import { face } from './skins.js';
import { authHeaders } from '../shared/profile.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => (v == null ? '-' : v + '%');
const params = new URLSearchParams(location.search);
const WHY = { kills: 'набрал убийства', empty: 'кончились личности', left: 'все ушли' };

let days = +params.get('days') || 0;
const test = params.get('test') === '1';

async function load() {
  const q = new URLSearchParams();
  if (days) q.set('days', days);
  if (test) q.set('test', '1');
  try {
    const r = await fetch('/api/mono/stats?' + q, { headers: authHeaders() });
    if (r.status === 403) return location.replace('/mono'); // только администратору
    render(await r.json());
  } catch {
    $app.innerHTML = '<a class="back" href="/mono">← к игре</a><p class="note">Не получилось загрузить статистику.</p>';
  }
}

function cardList(arr, val, sub) {
  if (!arr.length) return '<p class="note">Пока пусто</p>';
  return `<div class="cardlist">${arr.map((c) => `<div class="ci">${face(c.skin, c.id, '', true)}<span>${esc(c.name)}<br><small>${sub(c)}</small></span><b>${val(c)}</b></div>`).join('')}</div>`;
}

function render(d) {
  const periods = [[0, 'всё время'], [30, '30 дней'], [7, 'неделя']];
  $app.innerHTML = `
    <a class="back" href="/mono">← к игре</a>
    <div><h1 class="title">Статистика</h1><p class="lead">Партии Monochrome${test ? ', вместе с тестовыми' : ''}.</p></div>
    <div class="seg" id="per">${periods.map(([v, t]) => `<button data-d="${v}" class="${v === days ? 'on' : ''}">${t}</button>`).join('')}</div>
    ${d.games ? body(d) : '<p class="note">Ещё не сыграно ни одной партии.</p>'}`;
  document.querySelectorAll('#per button').forEach((b) => b.onclick = () => {
    days = +b.dataset.d;
    const u = new URL(location.href);
    if (days) u.searchParams.set('days', days); else u.searchParams.delete('days');
    history.replaceState(null, '', u);
    load();
  });
}

function body(d) {
  const t = d.totals;
  const C = d.cards;
  return `
    <div class="stat-nums">
      <div><b>${d.games}</b><span>партий</span></div>
      <div><b>${d.avgTurns}</b><span>ходов за партию</span></div>
      <div><b>${d.avgMinutes}</b><span>минут за партию</span></div>
      <div><b>${t.hits}</b><span>убийств</span></div>
      <div><b>${t.misses}</b><span>мимо</span></div>
      <div><b>${pct(t.accuracy)}</b><span>попаданий</span></div>
      <div><b>${t.asks}</b><span>допросов</span></div>
      <div><b>${t.shifts}</b><span>сдвигов</span></div>
      <div><b>${t.passes}</b><span>пропусков</span></div>
    </div>

    <div class="box"><h2>По числу игроков</h2>
      <p class="note">Средние за одну партию.</p>
      <div class="tbl-wrap"><table class="st">
        <tr><th>Игроков</th><th>Партий</th><th>Ходов</th><th>Минут</th><th>Допросов</th><th>Сдвигов</th><th>Убийств</th><th>Мимо</th><th>Попадания</th></tr>
        ${d.byPlayers.map((b) => `<tr><td>${b.n}</td><td>${b.games}</td><td>${b.avgTurns}</td><td>${b.avgMinutes}</td><td>${b.asks}</td><td>${b.shifts}</td><td>${b.hits}</td><td>${b.misses}</td><td>${pct(b.accuracy)}</td></tr>`).join('')}
      </table></div>
    </div>

    <div class="box"><h2>Игроки</h2>
      <p class="note">Игрок узнаётся по IP: если сменил ник, здесь стоит последний, а старые видны мелко.</p>
      <div class="tbl-wrap"><table class="st">
        <tr><th>Ник</th><th>Партий</th><th>Побед</th><th>Винрейт</th><th>Убийств</th><th>Мимо</th><th>Точность</th><th>Смертей</th><th>Допросов</th><th>Сдвигов</th></tr>
        ${d.players.map((p) => `<tr><td>${esc(p.name)}${p.otherNames.length ? `<br><small>был: ${esc(p.otherNames.join(', '))}</small>` : ''}</td><td>${p.games}</td><td>${p.wins}</td><td>${pct(p.winrate)}</td><td>${p.kills}</td><td>${p.misses}</td><td>${pct(p.accuracy)}</td><td>${p.deaths}</td><td>${p.asks}</td><td>${p.shifts}</td></tr>`).join('')}
      </table></div>
    </div>

    <div class="two">
      <div class="box"><h2>Чаще всего мимо</h2>${cardList(C.mostMissed, (c) => c.miss, (c) => `напали ${c.attacks}, мимо ${pct(c.missRate)}`)}</div>
      <div class="box"><h2>Реже всего мимо</h2><p class="note">Карточки, по которым били хотя бы 3 раза.</p>${cardList(C.leastMissRate, (c) => pct(c.missRate), (c) => `напали ${c.attacks}, убили ${c.hit}`)}</div>
      <div class="box"><h2>Чаще допрашивают</h2>${cardList(C.mostAsked, (c) => c.asked, (c) => `напали ${c.attacks}`)}</div>
      <div class="box"><h2>Чаще убивают</h2>${cardList(C.mostKilled, (c) => c.hit, (c) => `была личностью ${c.ident} раз`)}</div>
      <div class="box"><h2>Чаще всего личность</h2>${cardList(C.mostIdentity, (c) => c.ident, (c) => `убили ${c.hit} раз`)}</div>
      <div class="box"><h2>Чаще всего мимо, %</h2><p class="note">Хотя бы 3 нападения.</p>${cardList(C.mostMissRate, (c) => pct(c.missRate), (c) => `напали ${c.attacks}, мимо ${c.miss}`)}</div>
    </div>

    <details class="box"><summary style="font:700 22px var(--f-t);cursor:pointer">Все карточки</summary>
      <div class="tbl-wrap"><table class="st">
        <tr><th>Карточка</th><th>Допрос</th><th>Нападений</th><th>Убили</th><th>Мимо</th><th>% мимо</th><th>Личность</th></tr>
        ${C.all.map((c) => `<tr><td>${esc(c.name)}</td><td>${c.asked}</td><td>${c.attacks}</td><td>${c.hit}</td><td>${c.miss}</td><td>${pct(c.missRate)}</td><td>${c.ident}</td></tr>`).join('')}
      </table></div>
    </details>

    <div class="box"><h2>Последние партии</h2>
      ${d.recent.map((g) => `<div class="room" style="flex-direction:column;align-items:flex-start;gap:2px">
        <small>${new Date(g.ts).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${g.n} игроков · ${g.turns} ходов · ${g.minutes} мин · ${WHY[g.why] || g.why}${g.test ? ' · тест' : ''}</small>
        <span>${g.players.map((p) => `${p.win ? '<b>' : ''}${esc(p.name)} ${p.kills}${p.win ? '</b>' : ''}`).join(', ')}</span>
      </div>`).join('')}
    </div>`;
}

load();
