// «Лживые кости»: бот ставит по вероятности. Видит только свои кубики и число чужих.
import { validBid, minN, totalDice, wild } from './game.js';

function binom(n, k, p) { let c = 1; for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1); return c * p ** k * (1 - p) ** (n - k); }
const atLeast = (n, k, p) => { if (k <= 0) return 1; let s = 0; for (let i = k; i <= n; i++) s += binom(n, i, p); return s; };
// вероятность, что на столе минимум n кубиков f (exact - ровно n)
export function chance(st, mine, b, exact) {
  const w = wild(st, b.f), have = mine.filter((d) => d === b.f || (w && d === 1)).length;
  const unk = totalDice(st) - mine.length, p = w ? 1 / 3 : 1 / 6, k = b.n - have;
  if (exact) return k < 0 || k > unk ? 0 : binom(unk, k, p);
  return atLeast(unk, k, p);
}
export function botMove(st, p) {
  const mine = st.dice[p.id] || [], prev = st.bid;
  if (prev) {
    if (st.settings.exact && prev.by !== p.id && chance(st, mine, prev, true) > 0.42) return { type: 'exact' };
    if (chance(st, mine, prev) < 0.4) return { type: 'doubt' };
  }
  const cands = [];
  for (let f = 1; f <= 6; f++) {
    const n0 = minN(st, prev, f); if (n0 == null) continue;
    for (const n of [n0, n0 + 1]) if (validBid(st, prev, { n, f })) cands.push({ n, f, c: chance(st, mine, { n, f }) + Math.random() * 0.08 - (f === 1 ? 0.05 : 0) });
  }
  if (!prev) {
    // первая ставка: не слишком смело
    const ok = cands.filter((x) => x.c > 0.6).sort((a, b) => b.n - a.n || b.c - a.c);
    const b = ok[0] || cands.sort((a, b) => b.c - a.c)[0];
    return { type: 'bid', n: b.n, f: b.f };
  }
  cands.sort((a, b) => b.c - a.c);
  const best = cands[0];
  if (!best || (best.c < 0.45 && chance(st, mine, prev) < 0.6)) return { type: 'doubt' };
  return { type: 'bid', n: best.n, f: best.f };
}
