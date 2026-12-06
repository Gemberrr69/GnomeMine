// Бот Monochrome: видит только то, что видит игрок (журнал допросов и убийств).
import { around, isNear, findPos } from './game.js';

// возможные личности каждого соперника по журналу
export function candidates(st, me) {
  const all = st.grid.flat().filter((c) => !c.dead).map((c) => c.id);
  const res = {};
  for (const q of st.players) {
    if (q === me) continue;
    let set = new Set(all.filter((id) => id !== me.identity));
    for (const e of st.log) {
      if (e.type === 'kill' && e.victim === q.id) set = new Set(all.filter((id) => id !== me.identity)); // новая личность
      if (e.type === 'kill' && !e.victim) set.delete(e.target); // промах: это точно не игрок
      if (e.type === 'ask' && e.cells) {
        const near = new Set(e.cells);
        const yes = e.yes.includes(q.id);
        set = new Set([...set].filter((id) => near.has(id) === yes));
      }
    }
    for (const id of [...set]) if (!all.includes(id)) set.delete(id);
    res[q.id] = set;
  }
  return res;
}

export function botMove(st, pIdx) {
  const me = st.players[pIdx];
  const g = st.grid;
  const cand = candidates(st, me);
  const near = around(g, me.identity).filter((c) => !c.dead && c.id !== me.identity).map((c) => c.id);
  // 1) рядом точно соперник - убить
  for (const set of Object.values(cand)) {
    if (set.size === 1) { const [id] = set; if (near.includes(id)) return { type: 'kill', target: id }; }
  }
  // 2) рядом вероятный соперник - убить с шансом
  let best = null, bestP = 0;
  for (const id of near) {
    let pr = 0;
    for (const set of Object.values(cand)) if (set.has(id)) pr = Math.max(pr, 1 / set.size);
    if (pr > bestP) { bestP = pr; best = id; }
  }
  if (best != null && bestP >= 0.34 && Math.random() < 0.8) return { type: 'kill', target: best };
  // 3) сузить круг: допросить центр самого маленького множества
  const r = Math.random();
  if (r < 0.55) {
    if (st.askMode === 'any') {
      const sets = Object.values(cand).filter((s) => s.size > 1).sort((a, b) => a.size - b.size);
      if (sets.length) {
        const arr = [...sets[0]];
        return { type: 'ask', target: arr[Math.floor(Math.random() * arr.length)] };
      }
    } else if (near.length) {
      // допрос только соседей: выбрать того, чья округа задевает больше всего возможных личностей
      let bestAsk = near[0], score = -1;
      for (const id of near) {
        const cells = new Set(around(g, id).map((c) => c.id));
        let sc = 0;
        for (const set of Object.values(cand)) if (set.size > 1) { const k = [...set].filter((x) => cells.has(x)).length; sc += Math.min(k, set.size - k); }
        if (sc > score) { score = sc; bestAsk = id; }
      }
      if (score > 0) return { type: 'ask', target: bestAsk };
    }
  }
  // 5) сдвиг (подвинуть известного соперника к себе было бы умнее; пока случайно)
  const axis = Math.random() < 0.5 ? 'row' : 'col';
  const len = axis === 'row' ? g.length : g[0].length;
  const [mr, mc] = findPos(g, me.identity);
  let index = Math.random() < 0.5 ? (axis === 'row' ? mr : mc) : Math.floor(Math.random() * len);
  let dir = Math.random() < 0.5 ? 1 : -1;
  const ls = st.lastShift;
  if (ls && ls.axis === axis && ls.index === index && ls.dir === -dir) dir = -dir;
  return { type: 'shift', axis, index, dir };
}
export { isNear };
