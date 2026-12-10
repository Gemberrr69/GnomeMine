// «Лживые кости»: логика партии (чистые функции над state). Ошибка - строка, успех - null.
export const MIN_PLAYERS = 2, MAX_PLAYERS = 6, DICE = 5;
export const TIMERS = [0, 30, 60], REVEAL_S = 8;
export const defaultSettings = () => ({ timer: 30, exact: true, last: true, chat: true });

const now = () => Date.now();
const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const nm = (st, id) => st.players.find((p) => p.id === id)?.name || '?';
export const live = (st) => st.phase === 'bid' || st.phase === 'reveal';
export const active = (st) => st.order.filter((id) => !st.out[id]);
export const totalDice = (st) => active(st).reduce((s, id) => s + st.count[id], 0);
export const FACE = ['', 'единиц', 'двоек', 'троек', 'четвёрок', 'пятёрок', 'шестёрок'];
export const FACE1 = ['', 'единица', 'двойка', 'тройка', 'четвёрка', 'пятёрка', 'шестёрка'];
export const bidText = (b) => `${b.n} ${b.n % 10 === 1 && b.n % 100 !== 11 ? FACE1[b.f] : FACE[b.f]}`;
function deadline(st, secs) { st.deadline = secs ? now() + secs * 1000 : null; }
const turnS = (st) => st.settings.timer || 0;
function next(st, id) { const o = st.order; let i = o.indexOf(id); for (let k = 0; k < o.length; k++) { i = (i + 1) % o.length; if (!st.out[o[i]]) return o[i]; } return null; }

export function newGame(st) {
  st.order = shuffle(st.players.map((p) => p.id));
  st.count = Object.fromEntries(st.order.map((id) => [id, DICE]));
  st.out = {}; st.palUsed = {}; st.result = null; st.reveal = null; st.round = 0;
  st.gameNo = (st.gameNo || 0) + 1;
  startRound(st, st.order[0], false);
}
function startRound(st, starter, pal) {
  st.round++;
  st.dice = Object.fromEntries(active(st).map((id) => [id, Array.from({ length: st.count[id] }, () => 1 + rnd(6)).sort()]));
  st.bid = null; st.bids = []; st.pal = !!pal; st.reveal = null; st.ready = [];
  st.cur = st.out[starter] ? next(st, starter) : starter;
  st.phase = 'bid'; deadline(st, turnS(st));
}

// можно ли поставить b после ставки prev
export function validBid(st, prev, b) {
  const n = b?.n | 0, f = b?.f | 0;
  if (n < 1 || f < 1 || f > 6 || n > totalDice(st)) return false;
  if (!prev) return true;
  if (st.pal) return f === prev.f && n > prev.n;
  if (prev.f !== 1 && f !== 1) return n > prev.n || (n === prev.n && f > prev.f);
  if (prev.f !== 1 && f === 1) return n >= Math.ceil(prev.n / 2);
  if (prev.f === 1 && f === 1) return n > prev.n;
  return n >= 2 * prev.n + 1;
}
// наименьшее допустимое количество для числа f
export function minN(st, prev, f) {
  for (let n = 1; n <= totalDice(st); n++) if (validBid(st, prev, { n, f })) return n;
  return null;
}
export const wild = (st, f) => !st.pal && f !== 1;
export function countFace(st, f) { let c = 0; for (const id of active(st)) for (const d of st.dice[id] || []) if (d === f || (d === 1 && wild(st, f))) c++; return c; }

export function bid(st, p, b) {
  if (st.phase !== 'bid' || st.cur !== p.id) return 'Сейчас не твой ход';
  const nb = { n: b?.n | 0, f: b?.f | 0 };
  if (!validBid(st, st.bid, nb)) return st.pal && st.bid ? 'В этом раунде число не меняется, только больше штук' : 'Ставка должна быть выше';
  st.bid = { ...nb, by: p.id }; st.bids.push(st.bid);
  st.cur = next(st, p.id); deadline(st, turnS(st));
  return null;
}
function lose(st, id) {
  st.count[id]--;
  if (st.count[id] <= 0) { st.count[id] = 0; st.out[id] = 'dice'; }
}
export function call(st, p, kind) {
  if (st.phase !== 'bid' || st.cur !== p.id) return 'Сейчас не твой ход';
  if (!st.bid) return 'Ставок ещё нет';
  if (kind === 'exact' && !st.settings.exact) return '«Ровно» выключено';
  if (kind === 'exact' && st.bid.by === p.id) return 'Нельзя';
  const total = countFace(st, st.bid.f), b = st.bid;
  let loser = null, gainer = null;
  if (kind === 'exact') { if (total === b.n) { gainer = p.id; if (st.count[p.id] < DICE) st.count[p.id]++; } else loser = p.id; }
  else loser = total < b.n ? b.by : p.id;
  const before = loser ? st.count[loser] : null;
  if (loser) lose(st, loser);
  st.reveal = { kind, by: p.id, bid: b, total, loser, gainer, pal: st.pal, dice: st.dice, ok: kind === 'exact' ? total === b.n : total >= b.n };
  // «Последний кубик»: у проигравшего впервые остался один
  st.nextPal = !!(st.settings.last && loser && before === 2 && st.count[loser] === 1 && !st.palUsed[loser] && active(st).length > 2);
  if (st.nextPal) st.palUsed[loser] = true;
  st.nextStarter = gainer || loser;
  if (active(st).length < 2) return finish(st);
  st.phase = 'reveal'; st.cur = null; deadline(st, REVEAL_S);
  return null;
}
function finish(st) {
  st.result = { win: active(st)[0] || null };
  st.phase = 'end'; st.deadline = null; st.cur = null;
}

export function pending(st) { return st.phase === 'bid' && st.cur && !st.out[st.cur] ? [st.cur] : []; }
// ход за ушедшего или по таймеру: чуть выше ставки, если возможно, иначе «не верю»
export function autoAct(st, p) {
  if (!p || !pending(st).includes(p.id)) return;
  const mine = st.dice[p.id] || [];
  if (!st.bid) { const f = [2, 3, 4, 5, 6].sort((a, c) => mine.filter((d) => d === c || d === 1).length - mine.filter((d) => d === a || d === 1).length)[0]; return void bid(st, p, { n: 1, f }); }
  const n = st.bid.n + 1;
  if (n <= Math.ceil(totalDice(st) / 3) + 1 && validBid(st, st.bid, { n, f: st.bid.f })) return void bid(st, p, { n, f: st.bid.f });
  call(st, p, 'doubt');
}
export function timeout(st) {
  if (st.phase === 'reveal') return void startRound(st, st.nextStarter, st.nextPal);
  if (st.phase === 'bid') autoAct(st, st.players.find((q) => q.id === st.cur));
}

export function removePlayer(st, idx) {
  const p = st.players[idx]; if (!p) return;
  if (!live(st)) { st.players.splice(idx, 1); return; }
  if (st.out[p.id]) return;
  st.out[p.id] = 'left';
  if (active(st).length < 2) return finish(st);
  if (st.phase === 'bid') {
    // раунд переигрывается без него
    startRound(st, st.cur === p.id || st.bid?.by === p.id ? next(st, p.id) : st.bids[0]?.by || st.cur, st.pal);
  } else if (st.nextStarter === p.id) st.nextStarter = next(st, p.id);
}

export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token), id = me?.id;
  const ph = st.phase || 'lobby', inGame = live(st) || ph === 'end';
  const base = {
    type: 'state', now: now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { ...st.settings }, phase: ph, hostId: st.hostId, meId: id || null, deadline: st.deadline || null, gameNo: st.gameNo || 0,
    players: st.players.map((p) => ({ id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual })),
    chat: st.settings.chat === false ? [] : (st.chat || []).slice(-40),
  };
  if (!inGame) return base;
  const mine = id && st.order.includes(id) && !st.out[id];
  return {
    ...base, order: st.order, cur: st.cur, round: st.round, count: st.count, out: st.out, pal: st.pal,
    bid: st.bid, bids: st.bids, total: totalDice(st),
    myDice: mine && ph === 'bid' ? st.dice[id] : null,
    reveal: ph === 'reveal' || ph === 'end' ? st.reveal : null,
    nextPal: ph === 'reveal' ? st.nextPal : false, ready: ph === 'reveal' ? st.ready || [] : [],
    result: st.result || null,
  };
}
