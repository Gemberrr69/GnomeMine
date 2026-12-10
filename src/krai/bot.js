// Бот «Хлебного края» (тестировщик и симуляция). Один шаг за раз: botStep возвращает действие или null.
import { RES, COST, DOTS, geo } from '../../public/krai/board.js';
import { spots, cornerScore, settleFree, robberSpots, victims, points, rate, left, active } from './game.js';

const sum = (h) => RES.reduce((s, r) => s + (h?.[r] || 0), 0);
const has = (h, c) => RES.every((r) => (h[r] || 0) >= (c[r] || 0));
const best = (arr, f) => arr.reduce((b, x) => (b == null || f(x) > f(b) ? x : b), null);

// дорога: к лучшему свободному углу рядом
function roadScore(st, e) {
  const g = geo(st.settings.size), ed = g.edges[e];
  let s = 0;
  for (const v of [ed.a, ed.b]) {
    if (settleFree(st, v)) s = Math.max(s, cornerScore(st, v) * 2);
    for (const u of g.verts[v].adj) if (settleFree(st, u)) s = Math.max(s, cornerScore(st, u));
  }
  return s + Math.random();
}
export function botSetup(st, p) {
  if (st.setup.need === 'settle') return { v: best(spots(st, p.id, 'settle'), (v) => cornerScore(st, v) + Math.random() * 0.5) };
  return { e: best(spots(st, p.id, 'road'), (e) => roadScore(st, e)) };
}
export function botDiscard(st, p) {
  const h = { ...st.hand[p.id] }, out = Object.fromEntries(RES.map((r) => [r, 0]));
  for (let k = 0; k < st.discard[p.id]; k++) { const r = best(RES, (x) => h[x]); h[r]--; out[r]++; }
  return { res: out };
}
export function botRobber(st, p) {
  const g = geo(st.settings.size), lead = active(st).filter((id) => id !== p.id).sort((a, b) => points(st, b) - points(st, a))[0];
  return { hex: best(robberSpots(st, p.id), (h) => {
    let s = 0;
    for (const v of g.hexes[h].corners) { const b = st.vert[v]; if (!b) continue; if (b.o === p.id) s -= 10; else s += (b.o === lead ? 3 : 1) * (b.c ? 2 : 1); }
    return s * (DOTS[st.map.hexes[h].num] || 0.5) + Math.random();
  }) };
}
export const botSteal = (st, p) => ({ target: best(victims(st, p.id), (id) => sum(st.hand[id]) + Math.random()) });

// цель на ход: город > поселение > дорога > карта
function goal(st, p) {
  if (left(st, p.id, 'city') > 0 && spots(st, p.id, 'city').length) return 'city';
  if (left(st, p.id, 'settle') > 0 && spots(st, p.id, 'settle').length) return 'settle';
  if (left(st, p.id, 'road') > 0 && spots(st, p.id, 'road').length && Object.values(st.road).filter((o) => o === p.id).length < 12) return 'road';
  return 'dev';
}
export function botMain(st, p) {
  const h = st.hand[p.id], mem = (p.bot ||= {});
  if (mem.turn !== st.turnNo) { mem.turn = st.turnNo; mem.trades = 0; }
  if (st.free > 0) { const sp = spots(st, p.id, 'road'); if (sp.length) return { type: 'build', kind: 'road', at: best(sp, (e) => roadScore(st, e)) }; }
  const dev = playable(st, p);
  if (dev) return dev;
  for (const kind of ['city', 'settle']) {
    if (has(h, COST[kind]) && left(st, p.id, kind) > 0) {
      const sp = spots(st, p.id, kind);
      if (sp.length) return { type: 'build', kind, at: best(sp, (v) => cornerScore(st, v) + Math.random()) };
    }
  }
  const gl = goal(st, p);
  if (gl === 'road' && has(h, COST.road)) return { type: 'build', kind: 'road', at: best(spots(st, p.id, 'road'), (e) => roadScore(st, e)) };
  if ((gl === 'dev' || sum(h) > 7) && has(h, COST.dev) && st.deckLeft !== 0 && st.deck?.length) return { type: 'buyDev' };
  // обмен в банке под цель
  if (mem.trades < 3) {
    const need = COST[gl], miss = RES.find((r) => (h[r] || 0) < (need[r] || 0) && st.bank[r] > 0);
    if (miss) {
      const give = best(RES.filter((r) => r !== miss && h[r] - (need[r] || 0) >= rate(st, p.id, r)), (r) => h[r] - (need[r] || 0));
      if (give) { mem.trades++; return { type: 'bank', give, want: miss }; }
    }
  }
  return { type: 'end' };
}
function playable(st, p) {
  if (st.devPlayed) return null;
  const ok = (k) => st.devs[p.id].some((d) => d.k === k && d.t !== st.turnNo);
  const g = geo(st.settings.size);
  const hurt = g.hexes[st.map.robber].corners.some((v) => st.vert[v]?.o === p.id);
  if (ok('knight') && (hurt || st.knights[p.id] >= 2 || Math.random() < 0.3)) return { type: 'playDev', k: 'knight' };
  if (ok('road') && left(st, p.id, 'road') >= 2 && spots(st, p.id, 'road').length) return { type: 'playDev', k: 'road' };
  if (ok('plenty')) { const pool = RES.filter((r) => st.bank[r] > 1); if (pool.length) return { type: 'playDev', k: 'plenty', a: pool.includes('ore') ? 'ore' : pool[0], b: pool.includes('grain') ? 'grain' : pool[0] }; }
  if (ok('buyout')) return { type: 'playDev', k: 'buyout', res: best(RES, (r) => active(st).reduce((s, id) => s + (id === p.id ? 0 : st.hand[id][r]), 0)) };
  return null;
}
// ответ на чужое предложение: берёт, если получает не меньше, чем отдаёт
export function botReply(st, p, o) {
  if (!has(st.hand[p.id], o.want)) return false;
  return sum(o.give) >= sum(o.want);
}
