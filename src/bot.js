// Бот для режима тестировщика. Видит только то, что видел бы живой игрок:
// свою руку и роль, свои подсмотренные цели, поле и ходы других (кроме ходов во тьме).
import { CARDS, DIRS, key, parseKey, openOf, validPlacements, computeReach, cellOpen, goalPos, TOOLS, CONN_OF } from '../public/shared/rules.js';

const man = (x, y, [gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y);
const DEADS = ['dX', 'dTV', 'dTH', 'dIV', 'dIH', 'dLA', 'dLB', 'dN', 'dE'];

// ---------- оценка поля ----------
// насколько близко путь от старта подошёл к цели: мин. расстояние от «открытого края» до цели
function frontier(board, targets) {
  const reach = computeReach(board);
  let best = 99;
  for (const r of reach) {
    const [x, y, b] = r.split(',').map(Number);
    const d = DIRS.find((q) => q.b === b);
    const nx = x + d.dx, ny = y + d.dy;
    const n = board[key(nx, ny)];
    if (n && !n.hidden) continue; // дальше уже карта
    for (const t of targets) best = Math.min(best, man(nx, ny, t));
  }
  return best;
}
// прогресс пути: расстояние * 100 минус число «лучших» краёв (чем меньше - тем лучше искателям)
function progress(board, targets) {
  const reach = computeReach(board);
  let best = 99, cnt = 0;
  for (const r of reach) {
    const [x, y, b] = r.split(',').map(Number);
    const d = DIRS.find((q) => q.b === b);
    const nx = x + d.dx, ny = y + d.dy;
    const n = board[key(nx, ny)];
    if (n && !n.hidden) continue;
    const dd = Math.min(...targets.map((t) => man(nx, ny, t)));
    if (dd < best) { best = dd; cnt = 1; } else if (dd === best) cnt++;
  }
  return best * 100 - Math.min(cnt, 50);
}
function withCell(board, x, y, cell) { const b = { ...board }; if (cell) b[key(x, y)] = cell; else delete b[key(x, y)]; return b; }
// сколько «открытых краёв» у пути (запас для дальнейшей стройки)
function openEdges(board) {
  let n = 0;
  for (const r of computeReach(board)) {
    const [x, y, b] = r.split(',').map(Number);
    const d = DIRS.find((q) => q.b === b);
    if (!board[key(x + d.dx, y + d.dy)]) n++;
  }
  return n;
}

// ---------- память бота: подозрения ----------
function mem(st, p) {
  st.botMem ||= {};
  let m = st.botMem[p.id];
  if (!m || m.round !== st.round || m.game !== st.gameNo) m = st.botMem[p.id] = { round: st.round, game: st.gameNo, susp: {}, seen: 0 };
  return m;
}
function learn(st, p, m, targets) {
  const add = (id, v) => { if (id && id !== p.id) m.susp[id] = (m.susp[id] || 0) + v; };
  for (const h of st.history || []) {
    if (h.n <= m.seen) continue;
    m.seen = h.n;
    if (h.dark && st.dark && h.dark === st.dark.id) continue; // ходы во тьме не видно
    if (h.pid === p.id) continue;
    // подлог со стороны не отличить: тупик есть тупик (о подлоге знает только тот, у кого подменили карту)
    if (h.a === 'dead') add(h.pid, 3);
    if (h.a === 'rock') add(h.pid, h.removed && CARDS[h.removed.t]?.conn ? 2 : -1);
    if (h.a === 'break') {
      if (h.target === p.id) add(h.pid, p.role === 'dig' ? 3 : 1);
      else if ((m.susp[h.target] || 0) >= 3) add(h.pid, -1.5);
      else add(h.pid, 1.5);
    }
    if (h.a === 'fix' && h.target !== h.pid) add(h.pid, (m.susp[h.target] || 0) >= 3 ? 1.5 : -1);
    if (h.a === 'fix' && h.target === p.id) add(h.pid, -2);
    if (h.a === 'path' && h.x != null && targets.length) {
      // туннель далеко в стороне от целей - немного подозрительно, к цели - наоборот
      const d = Math.min(...targets.map((t) => man(h.x, h.y, t)));
      if (d <= 4) add(h.pid, -0.5);
    }
  }
}
export function botLearnSearch(st, pIdx, reveal) {
  const p = st.players[pIdx];
  if (!reveal) return;
  const m = mem(st, p);
  const bad = reveal.cards.filter((t) => DEADS.includes(t) || CARDS[t]?.kind === 'break').length;
  m.susp[reveal.target] = (m.susp[reveal.target] || 0) + (bad >= 2 ? 2.5 : bad === 1 ? 0.5 : -1.5);
}

// цели, которые бот считает возможными
function beliefs(st, p) {
  const goals = goalPos(st.mode);
  const hidden = goals.filter(([x, y]) => st.board[key(x, y)]?.hidden);
  const gold = goals.find(([x, y]) => p.peeks?.[key(x, y)] === 'gold' || st.board[key(x, y)]?.t === 'GOLD' && !st.board[key(x, y)].hidden);
  if (gold) return { targets: [gold], known: true };
  const cand = hidden.filter(([x, y]) => p.peeks?.[key(x, y)] !== 'coal');
  return { targets: cand.length ? cand : hidden.length ? hidden : goals, known: cand.length === 1 };
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------- ход ----------
export function botMove(st, pIdx) {
  const p = st.players[pIdx];
  const hand = p.hand;
  if (!hand.length) return null;
  const board = st.board;
  const { targets, known } = beliefs(st, p);
  const m = mem(st, p);
  learn(st, p, m, targets);
  const blocked = TOOLS.some((t) => p.broken[t]);
  const others = st.players.filter((q) => q !== p);
  const of = (k) => hand.filter((c) => CARDS[c.t].kind === k);
  const cur = frontier(board, targets);
  const susp = (q) => m.susp[q.id] || 0;

  // копия: превратить в самую полезную из недавних
  for (const c of of('copy')) {
    const rec = st.recent || [];
    const want = p.role === 'dig'
      ? rec.find((t) => CARDS[t].kind === 'path' && CARDS[t].conn) || rec.find((t) => CARDS[t].kind === 'fix') || rec.find((t) => CARDS[t].kind === 'map')
      : rec.find((t) => DEADS.includes(t)) || rec.find((t) => CARDS[t].kind === 'break') || rec.find((t) => CARDS[t].kind === 'rock');
    if (want) return { type: 'copy', cardId: c.id, pick: want };
  }

  // починить себя
  if (blocked) for (const c of of('fix')) { const tool = CARDS[c.t].tools.find((t) => p.broken[t]); if (tool) return { type: 'play', action: 'tool', cardId: c.id, target: p.id, tool }; }

  // лучший туннель: насколько уменьшает расстояние до цели
  const bestPath = (filter, scoreFn) => {
    let best = null;
    if (blocked) return null;
    for (const c of hand) {
      const d = CARDS[c.t];
      if (d.kind !== 'path' || !filter(c.t, d)) continue;
      for (const v of validPlacements(board, c.t, st.mode)) {
        const nb = withCell(board, v.x, v.y, d.portal ? { t: c.t, rot: 0, open: 0 } : { t: c.t, rot: v.rot });
        const sc = scoreFn(nb, v, c);
        if (sc != null && (!best || sc < best.sc)) best = { sc, c, v };
      }
    }
    return best;
  };

  if (p.role === 'dig') {
    // 1) туннель, который приближает к цели
    const bp = bestPath((t, d) => d.conn && !d.portal, (nb, v) => {
      const f = frontier(nb, targets);
      return f * 10 - Math.min(openEdges(nb), 6) + Math.random() * 0.5;
    });
    if (bp && Math.floor(bp.sc / 10) < cur) return { type: 'play', action: 'path', cardId: bp.c.id, x: bp.v.x, y: bp.v.y, rot: bp.v.rot };
    // 2) убрать тупик, который мешает (обвал или бур)
    const blockers = Object.entries(board).filter(([, c]) => !c.hidden && CARDS[c.t]?.kind === 'path' && !CARDS[c.t].portal && !CARDS[c.t].exit && (DEADS.includes(c.t) || c.collapsed));
    let bestRm = null;
    for (const [k] of blockers) {
      const [x, y] = parseKey(k);
      const f = frontier(withCell(board, x, y, null), targets);
      if (f < cur && (!bestRm || f < bestRm.f)) bestRm = { x, y, f };
    }
    for (const c of of('drill')) {
      let bd = null;
      for (const [k] of blockers) {
        const [x, y] = parseKey(k);
        const f = frontier(withCell(board, x, y, { t: 'X', rot: 0 }), targets);
        if (f < cur && (!bd || f < bd.f)) bd = { x, y, f };
      }
      if (bd) return { type: 'play', action: 'drill', cardId: c.id, x: bd.x, y: bd.y, pick: 'X', rot: 0 };
    }
    for (const c of of('rock')) if (bestRm) return { type: 'play', action: 'rock', cardId: c.id, x: bestRm.x, y: bestRm.y };
    // 3) починить союзника, которому доверяю
    for (const c of of('fix')) {
      const t = others.filter((q) => susp(q) < 2 && CARDS[c.t].tools.some((tl) => q.broken[tl])).sort((a, b) => susp(a) - susp(b))[0];
      if (t) return { type: 'play', action: 'tool', cardId: c.id, target: t.id, tool: CARDS[c.t].tools.find((tl) => t.broken[tl]) };
    }
    // 4) сломать главного подозреваемого
    const top = [...others].sort((a, b) => susp(b) - susp(a))[0];
    if (top && susp(top) >= 3) for (const c of of('break')) if (!top.broken[CARDS[c.t].tools[0]]) return { type: 'play', action: 'tool', cardId: c.id, target: top.id };
    // 5) узнать, где золото
    if (!known && targets.length > 1) for (const c of of('map')) {
      const g = [...targets].filter(([x, y]) => !p.peeks?.[key(x, y)]).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))[0];
      if (g) return { type: 'play', action: 'map', cardId: c.id, x: g[0], y: g[1] };
    }
    // 6) укрепить осыпающийся туннель на пути
    if (false) for (const c of of('fix')) if (CARDS[c.t].tools.includes('cart')) {
      const cr = Object.entries(board).find(([, x]) => CARDS[x.t]?.crumble && !x.fixed);
      if (cr) { const [x, y] = parseKey(cr[0]); return { type: 'play', action: 'shore', cardId: c.id, x, y }; }
    }
    // 7) обыск сомнительного
    for (const c of of('search')) { const t = others.filter((q) => susp(q) > 0.5 && susp(q) < 3)[0] || pick(others); return { type: 'play', action: 'search', cardId: c.id, target: t.id }; }
    // 8) портал или туннель, который не хуже текущего
    if (bp && Math.floor(bp.sc / 10) <= cur) return { type: 'play', action: 'path', cardId: bp.c.id, x: bp.v.x, y: bp.v.y, rot: bp.v.rot };
    const portal = hand.find((c) => CARDS[c.t].portal);
    if (portal && !blocked) { const v = validPlacements(board, portal.t, st.mode)[0]; if (v) return { type: 'play', action: 'path', cardId: portal.id, x: v.x, y: v.y, rot: 0 }; }
    // 9) пас худшей картой
    const junk = hand.find((c) => DEADS.includes(c.t)) || hand.find((c) => CARDS[c.t].kind === 'break' && !others.some((q) => susp(q) >= 2))
      || hand.find((c) => CARDS[c.t].kind === 'map' && known) || hand.find((c) => CARDS[c.t].kind === 'rock') || hand[0];
    return { type: 'discard', cardId: junk.id };
  }

  // ---------- вредитель ----------
  const danger = cur; // насколько путь близок к (известной мне) цели
  const othersByTrust = [...others].sort((a, b) => susp(a) - susp(b)); // кто больше похож на искателя
  // тупик: выбрать место, которое сильнее всего отдаляет путь от цели
  const curP = progress(board, targets);
  const bestDead = bestPath((t, d) => !d.conn && !d.portal, (nb) => -progress(nb, targets) - Math.random() * 0.5);
  const deadHelps = bestDead && -bestDead.sc > curP + 0.6;
  if (danger <= 3) {
    // обвал карты на самом краю пути к цели
    for (const c of of('rock')) {
      let best = null;
      for (const [k, cell] of Object.entries(board)) {
        if (cell.hidden || CARDS[cell.t]?.kind !== 'path' || CARDS[cell.t].portal || CARDS[cell.t].exit || !CARDS[cell.t].conn) continue;
        const [x, y] = parseKey(k);
        const f = progress(withCell(board, x, y, null), targets);
        if (f > curP && (!best || f > best.f)) best = { x, y, f };
      }
      if (best) return { type: 'play', action: 'rock', cardId: c.id, x: best.x, y: best.y };
    }
    if (deadHelps) return { type: 'play', action: 'path', cardId: bestDead.c.id, x: bestDead.v.x, y: bestDead.v.y, rot: bestDead.v.rot };
    for (const c of of('break')) { const t = othersByTrust.find((q) => !q.broken[CARDS[c.t].tools[0]] && !TOOLS.some((tl) => q.broken[tl])) || othersByTrust.find((q) => !q.broken[CARDS[c.t].tools[0]]); if (t) return { type: 'play', action: 'tool', cardId: c.id, target: t.id }; }
    if (bestDead) return { type: 'play', action: 'path', cardId: bestDead.c.id, x: bestDead.v.x, y: bestDead.v.y, rot: bestDead.v.rot };
  }
  // далеко от цели: узнать золото, тихо вредить, иногда маскироваться
  if (!known) for (const c of of('map')) { const g = targets.find(([x, y]) => !p.peeks?.[key(x, y)]); if (g) return { type: 'play', action: 'map', cardId: c.id, x: g[0], y: g[1] }; }
  if (blocked) for (const c of of('fix')) { const tool = CARDS[c.t].tools.find((t) => p.broken[t]); if (tool) return { type: 'play', action: 'tool', cardId: c.id, target: p.id, tool }; }
  if (Math.random() < 0.55) for (const c of of('break')) {
    const t = othersByTrust.find((q) => !TOOLS.some((tl) => q.broken[tl]) && !q.broken[CARDS[c.t].tools[0]]);
    if (t) return { type: 'play', action: 'tool', cardId: c.id, target: t.id };
  }
  if (deadHelps && danger <= 6) return { type: 'play', action: 'path', cardId: bestDead.c.id, x: bestDead.v.x, y: bestDead.v.y, rot: bestDead.v.rot };
  // маскировка: туннель, который не приближает к золоту (лучше - к углю)
  const decoys = goalPos(st.mode).filter(([x, y]) => !targets.some((t) => t[0] === x && t[1] === y));
  const fake = bestPath((t, d) => d.conn && !d.portal, (nb) => {
    const f = frontier(nb, targets);
    if (f < cur) return null; // не помогать
    return decoys.length ? frontier(nb, decoys) : f;
  });
  if (fake && Math.random() < 0.7) return { type: 'play', action: 'path', cardId: fake.c.id, x: fake.v.x, y: fake.v.y, rot: fake.v.rot };
  for (const c of of('search')) return { type: 'play', action: 'search', cardId: c.id, target: pick(others).id };
  // пас: сбросить то, что полезно искателям
  const junk = hand.find((c) => CARDS[c.t].kind === 'fix') || hand.find((c) => CARDS[c.t].kind === 'path' && CARDS[c.t].conn && CARDS[c.t].open === 15) || hand.find((c) => CARDS[c.t].kind === 'path' && CARDS[c.t].conn) || hand[0];
  return { type: 'discard', cardId: junk.id };
}

// ---------- тайные карты вредителя (бот играет в начале своего хода) ----------
export function botSab(st, pIdx) {
  const p = st.players[pIdx];
  const out = [];
  if (p.role !== 'sab' || !p.sab?.length) return out;
  const { targets } = beliefs(st, p);
  const cur = frontier(st.board, targets);
  const m = mem(st, p);
  const others = st.players.filter((q) => q !== p);
  const trust = [...others].sort((a, b) => (m.susp[a.id] || 0) - (m.susp[b.id] || 0));
  for (const c of p.sab) {
    const eff = CARDS[c.t].eff;
    if (eff === 'dark' && cur <= 5 && !st.dark && !st.darkPending) out.push({ type: 'sab', cardId: c.id });
    else if (eff === 'forge' || eff === 'draft' || eff === 'stall') out.push({ type: 'sab', cardId: c.id });
    else if (eff === 'false' && !st.falseTrail) out.push({ type: 'sab', cardId: c.id });
    else if (eff === 'rust' && others.some((q) => TOOLS.some((t) => q.broken[t])) && !st.rust) out.push({ type: 'sab', cardId: c.id });
    else if (eff === 'steal' && st.deck.length) { const t = st.mode === 'deep' ? trust[0] : trust.find((q) => q.hand.length); /* в «Глубинах» чужие карты не видны */ if (t) out.push({ type: 'sab', cardId: c.id, target: t.id }); }
    else if (eff === 'rot' && cur <= 6) {
      let best = null;
      for (const [k, cell] of Object.entries(st.board)) {
        if (cell.hidden || CARDS[cell.t]?.kind !== 'path' || CARDS[cell.t].portal || CARDS[cell.t].exit) continue;
        const [x, y] = parseKey(k);
        const f = frontier(withCell(st.board, x, y, null), targets);
        if (f > cur && (!best || f > best.f)) best = { x, y, f };
      }
      if (best) out.push({ type: 'sab', cardId: c.id, x: best.x, y: best.y, delay: 1 });
    } else if (eff === 'trap') {
      // пустая клетка (вокруг пусто) на пути к цели, в 2 клетках от края туннеля
      let best = null;
      const reach = computeReach(st.board);
      const edges = [];
      for (const r of reach) { const [x, y, b] = r.split(',').map(Number); const d = DIRS.find((q) => q.b === b); if (!st.board[key(x + d.dx, y + d.dy)]) edges.push([x + d.dx, y + d.dy]); }
      for (const [ex, ey] of edges) for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
        const x = ex + dx, y = ey + dy;
        let clear = true;
        for (let a = -1; a <= 1 && clear; a++) for (let b = -1; b <= 1; b++) if (st.board[key(x + a, y + b)]) { clear = false; break; }
        if (!clear) continue;
        const g = Math.min(...targets.map((t) => man(x, y, t)));
        if (g < man(ex, ey, targets[0]) && (!best || g < best.g)) best = { x, y, g };
      }
      if (best) out.push({ type: 'sab', cardId: c.id, x: best.x, y: best.y });
    }
  }
  return out;
}

export function botStealPick(st, pIdx) {
  const s = st.steal;
  const t = st.players.find((q) => q.id === s.target);
  const p = st.players[pIdx];
  const opts = (t?.hand || []).filter((c) => s.options.includes(c.id));
  const want = p.role === 'sab'
    ? opts.find((c) => CARDS[c.t].kind === 'fix') || opts.find((c) => CARDS[c.t].kind === 'path' && CARDS[c.t].conn) || opts[0]
    : opts.find((c) => CARDS[c.t].kind === 'path' && CARDS[c.t].conn) || opts[0];
  return { type: 'stealPick', cardId: want?.id };
}
