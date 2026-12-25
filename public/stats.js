// Страница статистики реальных матчей (только администратору, остальных отправляет в игру)
import { authHeaders } from './shared/profile.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');
const F = { mode: 'all', days: 0, test: false };

const ACT = {
  path: 'Туннели', dead: 'Тупики', break: 'Поломки', fix: 'Ремонт', map: 'Карта сокровищ', rock: 'Обвал',
  pass: 'Пас', autopass: 'Пас по таймеру', drill: 'Бур', search: 'Обыск', shore: 'Укрепление', rusted: 'Ремонт в ржавчину',
  PORTAL: 'Портал', CRUMBLE: 'Осыпающийся туннель',
};
const SAB = { dark: 'Тьма', forge: 'Подлог', steal: 'Кража', trap: 'Капкан', false: 'Ложный след', rot: 'Гниль', rust: 'Ржавчина', draft: 'Сквозняк', stall: 'Заминка' };

function filters() {
  const mk = (id, opts, key) => {
    const el = document.getElementById(id);
    el.innerHTML = opts.map(([v, t]) => `<button data-v="${v}" class="${String(F[key]) === String(v) ? 'on' : ''}">${t}</button>`).join('');
    el.querySelectorAll('button').forEach((b) => (b.onclick = () => { F[key] = key === 'test' ? b.dataset.v === 'true' : key === 'days' ? +b.dataset.v : b.dataset.v; filters(); load(); }));
  };
  mk('f-mode', [['all', 'Все режимы'], ['deep', 'Глубины'], ['classic', 'Классика']], 'mode');
  const t = document.getElementById('f-time');
  t.innerHTML = '';
  mk('f-time', [[0, 'За всё время'], [7, '7 дней'], [1, 'Сегодня']], 'days');
  t.insertAdjacentHTML('beforeend', `<button id="tst" class="${F.test ? 'on' : ''}">с тестовыми</button>`);
  document.getElementById('tst').onclick = () => { F.test = !F.test; filters(); load(); };
}

async function load() {
  const out = document.getElementById('out');
  let d;
  try {
    const r = await fetch(`/api/stats?mode=${F.mode}&days=${F.days}&test=${F.test ? 1 : 0}`, { headers: authHeaders() });
    if (r.status === 403) return location.replace('/mine');
    d = await r.json();
    document.querySelector('.st-wrap').hidden = false;
  }
  catch { document.querySelector('.st-wrap').hidden = false; out.innerHTML = '<div class="st-sheet">Не удалось загрузить статистику</div>'; return; }
  if (!d.rounds) { out.innerHTML = '<div class="st-sheet">Пока нет сыгранных раундов. Статистика начнёт собираться с первой же партии.</div>'; return; }

  const byN = Object.entries(d.byPlayers).sort((a, b) => a[0] - b[0]).map(([n, b]) => `
    <tr><td>${n} игрока</td><td>${b.rounds}</td><td>${pct(b.dig, b.rounds)}<span class="bar dig" style="width:${Math.round((b.dig / b.rounds) * 60)}px"></span></td>
    <td>${pct(b.sab, b.rounds)}<span class="bar sab" style="width:${Math.round((b.sab / b.rounds) * 60)}px"></span></td><td>${(b.turns / b.rounds).toFixed(0)}</td></tr>`).join('');

  const players = d.players.map((p) => `
    <tr><td><b>${esc(p.name)}</b></td><td>${p.games}</td><td>${p.gameWins} <span class="muted2">(${pct(p.gameWins, p.games)})</span></td>
    <td>${p.rounds}</td><td>${p.digRounds ? `${p.digWins}/${p.digRounds} <span class="muted2">${pct(p.digWins, p.digRounds)}</span>` : '-'}</td>
    <td>${p.sabRounds ? `${p.sabWins}/${p.sabRounds} <span class="muted2">${pct(p.sabWins, p.sabRounds)}</span>` : '-'}</td>
    <td>${p.gold}</td><td>${p.found}</td></tr>`).join('');

  const actRows = Object.keys(ACT).filter((k) => d.cards.dig[k] || d.cards.sab[k]).map((k) => `
    <tr><td>${ACT[k]}</td><td>${d.cards.dig[k] || 0}</td><td>${d.cards.sab[k] || 0}</td></tr>`).join('');
  const sabRows = Object.entries(d.sabCards).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${SAB[k] || k}</td><td>${v}</td></tr>`).join('');

  const favs = d.players.filter((p) => Object.keys(p.sab).length || Object.keys(p.acts).length).map((p) => {
    const top = Object.entries(p.acts).filter(([k]) => !['pass', 'autopass'].includes(k)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${ACT[k] || k} ${v}`).join(', ');
    const sab = Object.entries(p.sab).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${SAB[k] || k} ${v}`).join(', ');
    return `<tr><td><b>${esc(p.name)}</b></td><td style="text-align:left;white-space:normal">${top || '-'}</td><td style="text-align:left;white-space:normal">${sab || '-'}</td><td>${p.acts.pass || 0}</td></tr>`;
  }).join('');

  const games = d.recentGames.map((g) => `
    <tr><td>${new Date(g.ts).toLocaleString('ru', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
    <td>${g.mode === 'deep' ? 'Глубины' : 'Классика'}</td>
    <td style="text-align:left;white-space:normal">${g.players.sort((a, b) => b.gold - a.gold).map((p) => `<span class="${p.win ? 'win' : ''}">${esc(p.name)} ${p.gold}</span>`).join(', ')}</td></tr>`).join('');

  const gy = d.goldY || {};
  out.innerHTML = `
  <div class="st-sheet"><h2>Итого</h2><div class="st-kpis">
    <div class="st-kpi"><b>${d.games}</b><span>партий доиграно</span></div>
    <div class="st-kpi"><b>${d.rounds}</b><span>раундов</span></div>
    <div class="st-kpi"><b>${pct(d.digWins, d.rounds)}</b><span>раундов выиграли искатели</span></div>
    <div class="st-kpi"><b>${pct(d.sabWins, d.rounds)}</b><span>раундов выиграли вредители</span></div>
    <div class="st-kpi"><b>${d.avgTurns}</b><span>ходов в раунде</span></div>
    <div class="st-kpi"><b>${d.avgMinutes}</b><span>минут на раунд</span></div>
  </div>
  <div class="muted2" style="margin-top:8px">Где лежало золото: сверху ${gy['-2'] || 0}, в центре ${gy['0'] || 0}, снизу ${gy['2'] || 0}</div></div>

  <div class="st-sheet"><h2>По числу игроков</h2><table class="st"><tr><th>Состав</th><th>Раундов</th><th>Искатели</th><th>Вредители</th><th>Ходов</th></tr>${byN}</table></div>

  <div class="st-sheet"><h2>Игроки</h2><table class="st"><tr><th>Ник</th><th>Партий</th><th>Побед</th><th>Раундов</th><th>Искателем</th><th>Вредителем</th><th>Золото</th><th>Нашёл золото</th></tr>${players}</table>
  <div class="muted2" style="margin-top:6px">«Искателем 5/8» - выиграл 5 раундов из 8, сыгранных за искателя.</div></div>

  <div class="st-sheet"><h2>Любимые карты</h2><table class="st"><tr><th>Ник</th><th style="text-align:left">Чаще всего играет</th><th style="text-align:left">Тайные карты</th><th>Пасов</th></tr>${favs}</table></div>

  <div class="st-sheet"><h2>Что разыгрывают</h2><table class="st"><tr><th>Действие</th><th>Искатели</th><th>Вредители</th></tr>${actRows}</table></div>
  ${sabRows ? `<div class="st-sheet"><h2>Тайные карты вредителей</h2><table class="st"><tr><th>Карта</th><th>Сыграно</th></tr>${sabRows}</table></div>` : ''}
  <div class="st-sheet"><h2>Последние партии</h2><table class="st"><tr><th>Когда</th><th>Режим</th><th style="text-align:left">Игроки и золото</th></tr>${games || '<tr><td colspan="3">Ещё ни одной доигранной партии</td></tr>'}</table></div>`;
}

filters();
load();
