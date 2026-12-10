// «Хлебный край»: правила без сервера. node tests/krai_rules.mjs
import { newGame, setupPlace, roll, discard, build, bank, endTurn, spots, roadLen, rate, points, defaultSettings, viewFor } from '../src/krai/game.js';
import { geo, RES, SIZES, DOTS } from '../public/krai/board.js';
let fails = 0; const t = (name, ok) => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) fails++; };
const mk = (n = 3, size = 'classic') => { const st = { code: 'T', name: 'T', players: [], settings: { ...defaultSettings(), size }, chat: [] }; for (let i = 0; i < n; i++) st.players.push({ id: 'p' + i, token: 't' + i, name: 'И' + i }); newGame(st); return st; };
const P = (st, id) => st.players.find((p) => p.id === id);
const setupAll = (st) => { while (st.phase === 'setup') { const p = P(st, st.cur), k = st.setup.need, s = spots(st, p.id, k); setupPlace(st, p, k === 'settle' ? { v: s[0] } : { e: s[0] }); } };

// поле
for (const size of ['classic', 'big']) {
  const st = mk(size === 'big' ? 5 : 3, size), g = geo(size);
  const bad = st.map.hexes.some((h, i) => (h.num === 6 || h.num === 8) && g.hexes[i].adj.some((j) => [6, 8].includes(st.map.hexes[j].num)));
  t(`${size}: 6 и 8 не рядом`, !bad);
  t(`${size}: пустошь без числа и с Налётчиком`, st.map.hexes[st.map.robber].land === 'waste' && !st.map.hexes[st.map.robber].num);
}
// расстановка: правило расстояния и ресурсы за второе поселение
{
  const st = mk(), g = geo('classic');
  const first = P(st, st.cur), s = spots(st, first.id, 'settle');
  setupPlace(st, first, { v: s[0] });
  const near = g.verts[s[0]].adj;
  t('сосед поселения не предлагается', !near.some((v) => spots(st, 'x', 'settle').includes(v)));
  t('дорога только от нового поселения', spots(st, first.id, 'road').every((e) => [g.edges[e].a, g.edges[e].b].includes(s[0])));
  t('чужой ход нельзя', !!setupPlace(st, P(st, st.order[1]), { e: spots(st, first.id, 'road')[0] }));
  setupPlace(st, first, { e: spots(st, first.id, 'road')[0] });
  while (st.setup.i < st.order.length) { const p = P(st, st.cur), k = st.setup.need, sp = spots(st, p.id, k); setupPlace(st, p, k === 'settle' ? { v: sp[0] } : { e: sp[0] }); }
  t('змейка: последний ставит второй раз сразу', st.cur === st.order.at(-1));
  const p = P(st, st.cur), v = spots(st, p.id, 'settle')[0];
  const want = {}; for (const h of g.verts[v].hexes) { const land = st.map.hexes[h].land; const r = { field: 'grain', grove: 'wood', pit: 'clay', meadow: 'wool', rocks: 'ore' }[land]; if (r) want[r] = (want[r] || 0) + 1; }
  const before = { ...st.hand[p.id] }; setupPlace(st, p, { v });
  t('за второе поселение - ресурсы соседних земель', RES.every((r) => st.hand[p.id][r] - before[r] === (want[r] || 0)));
  setupAll(st);
  t('после расстановки - бросок первого', st.phase === 'roll' && st.cur === st.order[0]);
  t('по 2 очка', st.order.every((id) => points(st, id, true) === 2));
}
// семь и сброс
{
  const st = mk(); setupAll(st);
  const a = st.order[0], b = st.order[1];
  for (const r of RES) { st.bank[r] += st.hand[b][r]; st.hand[b][r] = 0; }
  st.hand[b].wood = 5; st.hand[b].ore = 4; st.bank.wood -= 5; st.bank.ore -= 4;
  roll(st, P(st, a), [3, 4]);
  t('9 карт на семи: сбросить 4', st.phase === 'discard' && st.discard[b] === 4);
  t('сбросить не столько нельзя', !!discard(st, P(st, b), { res: { wood: 3 } }));
  t('сброс 4', !discard(st, P(st, b), { res: { wood: 4 } }) && st.hand[b].wood === 1);
}
// банк 4:1 и стройка без ресурсов
{
  const st = mk(); setupAll(st);
  const a = P(st, st.order[0]); roll(st, a, [1, 1]);
  if (st.phase !== 'main') roll(st, a, [1, 1]);
  for (const r of RES) { st.bank[r] += st.hand[a.id][r]; st.hand[a.id][r] = 0; }
  t('дорога без ресурсов нельзя', !!build(st, a, { kind: 'road', at: spots(st, a.id, 'road')[0] }));
  st.hand[a.id].grain = 4; st.bank.grain -= 4;
  const r = rate(st, a.id, 'grain');
  t('курс банка 4:1 или порт', r === 4 || r === 3 || r === 2);
  t('обмен с банком', !bank(st, a, { give: 'grain', want: 'ore' }) && st.hand[a.id].ore === 1);
  const sumAll = (x) => st.bank[x] + st.order.reduce((s, id) => s + st.hand[id][x], 0);
  t('ресурсы не теряются', RES.every((x) => sumAll(x) === SIZES.classic.bank));
  t('конец хода', !endTurn(st, a) && st.cur === st.order[1]);
}
// длинный тракт и что видят другие
{
  const st = mk(); setupAll(st);
  const a = st.order[0], g = geo('classic');
  // цепочка из 5 рёбер от своего поселения по свободным углам
  const start = Number(Object.keys(st.vert).find((v) => st.vert[v].o === a));
  let v = start, used = new Set(Object.keys(st.road).map(Number)), n = 0;
  for (const e of Object.keys(st.road)) if (st.road[e] === a) n++;
  for (let k = 0; k < 8 && roadLen(st, a) < 5; k++) {
    const e = g.verts[v].edges.find((x) => !st.road[x] && !used.has(x)); if (e == null) break;
    st.road[e] = a; used.add(e); const ed = g.edges[e]; v = ed.a === v ? ed.b : ed.a;
  }
  const p = P(st, a); roll(st, p, [1, 1]); if (st.phase !== 'main') roll(st, p, [1, 1]);
  for (const r of RES) { st.bank[r] += st.hand[a][r]; st.hand[a][r] = 0; }
  st.hand[a].wood = 1; st.hand[a].clay = 1; st.bank.wood--; st.bank.clay--;
  const before = points(st, a, true);
  build(st, p, { kind: 'road', at: spots(st, a, 'road')[0] });
  t('Длинный тракт от 5 дорог: +2', roadLen(st, a) >= 5 && st.longest?.pid === a && points(st, a, true) === before + 2);
  const vb = viewFor(st, 't1', new Set());
  t('чужая рука скрыта', vb.hand && JSON.stringify(vb.hand) === JSON.stringify(st.hand.p1) && !('deck' in vb) && !('counts' in vb));
}
console.log(fails ? `FAIL ${fails}` : 'все ok'); process.exit(fails ? 1 : 0);
