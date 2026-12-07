// Боты для режима тестировщика «Шлюза». Знают только то, что знал бы игрок:
// открытые отсеки, свои подсмотренные и свою роль.
import { SIZE, C, DIRS, posOf, tileAt, maxActions, TILES, DEADLY } from './game.js';

const known = (st, p, t) => (t.open ? t.t : p.peeks?.[t.id] || null);
const man = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
function exitPos(st, p) {
  // в кооперативе сначала нужен ключевой отсек
  const want = st.keyOn ? 'EXIT' : 'KEY';
  for (const t of Object.values(st.tiles)) if (t.t === want && (t.open || p.peeks?.[t.id])) return posOf(st, t.id);
  return null;
}
function neighbors(pos) {
  const out = [];
  for (const [d, [dx, dy]] of Object.entries(DIRS)) { const x = pos.x + dx, y = pos.y + dy; if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) out.push({ d, x, y }); }
  return out;
}
function scoreCell(st, p, c, exit) {
  const t = tileAt(st, c.x, c.y);
  const k = known(st, p, t);
  if (k && DEADLY.includes(k)) return -100;
  if (k === 'FLOOD') return -50;
  if (k === 'EXIT') return st.keyOn ? 100 : 5;
  if (k === 'KEY' && !st.keyOn) return 100;
  let s = k ? 6 : 1; // известный безопасный лучше неизвестного
  if (k === 'PRISON' || k === 'COLD') s -= 3;
  if (!k && !t.open) s += 1; // разведка
  if (exit) s -= man(c, exit) * 2;
  else s += man(c, { x: C, y: C }) * 0.7; // от центра к краям - выход на внешнем кольце
  return s + Math.random() * 0.5;
}

export function botProgram(st, p) {
  const max = maxActions(st, p);
  const t = st.tiles[p.tile];
  if (max === 1) return ['move'];
  if (t.t === 'EXIT' && p.role === 'pris' && st.keyOn) return ['control', 'look'];
  if (p.role === 'guard') {
    const victim = st.players.find((q) => q !== p && q.alive && q.tile === p.tile && t.t !== 'CENTER');
    if (victim) return ['look', 'push'];
  }
  if (t.t === 'PRISON' || t.t === 'SPIKES') return ['move', 'look'];
  return Math.random() < 0.7 ? ['look', 'move'] : ['move', 'look'];
}

export function botAct(st, p) {
  const a = st.step.a;
  const pos = posOf(st, p.tile);
  const exit = exitPos(st, p);
  const ns = neighbors(pos);
  if (a === 'look') {
    if (st.tiles[p.tile].t === 'DARK') return { skip: true };
    const cand = ns.filter((c) => { const t = tileAt(st, c.x, c.y); return !t.open && !p.peeks?.[t.id]; });
    if (!cand.length) return { skip: true };
    cand.sort((a, b) => (exit ? man(a, exit) - man(b, exit) : man(b, { x: C, y: C }) - man(a, { x: C, y: C })) + (Math.random() - 0.5));
    return { dir: cand[0].d };
  }
  if (a === 'move') {
    if (p.jailed) return { dir: ns[0].d };
    let best = null;
    for (const c of ns) { const s = scoreCell(st, p, c, exit); if (!best || s > best.s) best = { s, c }; }
    const here = st.tiles[p.tile];
    if (!best || (best.s < 0 && here.t !== 'SPIKES')) return { skip: true };
    if (here.t === 'EXIT' && p.role === 'pris') return { skip: true }; // ждём остальных в выходе
    return { dir: best.c.d };
  }
  if (a === 'push') {
    const vs = st.players.filter((q) => q !== p && q.alive && q.tile === p.tile);
    if (!vs.length || st.tiles[p.tile].t === 'CENTER') return { skip: true };
    const v = vs[0];
    // охранник толкает в известную ловушку, иначе в неизвестность
    let best = null;
    for (const c of ns) {
      const t = tileAt(st, c.x, c.y); const k = known(st, p, t);
      const s = p.role === 'guard' ? (k && DEADLY.includes(k) ? 10 : !k ? 3 : k === 'FLOOD' ? -5 : 0) : (k && !DEADLY.includes(k) && k !== 'FLOOD' ? 2 : -10);
      if (!best || s > best.s) best = { s, c };
    }
    if (!best || best.s <= 0) return { skip: true };
    return { target: v.id, dir: best.c.d };
  }
  if (a === 'control') {
    // вытолкнуть выход, если стою в нём на краю
    if (st.tiles[p.tile].t === 'EXIT' && p.role === 'pris' && st.keyOn) {
      if (pos.x === 0 && pos.y !== C) return { axis: 'row', dir: -1 };
      if (pos.x === SIZE - 1 && pos.y !== C) return { axis: 'row', dir: 1 };
      if (pos.y === 0 && pos.x !== C) return { axis: 'col', dir: -1 };
      if (pos.y === SIZE - 1 && pos.x !== C) return { axis: 'col', dir: 1 };
      // выход на краю центрального ряда/столбца - сначала сдвинуть его вдоль края
      if (pos.x === 0 || pos.x === SIZE - 1) return { axis: 'col', dir: -1 };
      if (pos.y === 0 || pos.y === SIZE - 1) return { axis: 'row', dir: -1 };
    }
    return { skip: true };
  }
  return { skip: true };
}

export function botVision(st, p) {
  const hidden = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const t = tileAt(st, x, y); if (!t.open && !p.peeks?.[t.id]) hidden.push({ x, y }); }
  if (!hidden.length) return null;
  const pos = posOf(st, p.tile);
  hidden.sort((a, b) => man(a, pos) - man(b, pos));
  return hidden[0];
}
