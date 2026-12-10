// «Хлебный край»: логика партии (чистые функции над state). Ошибка - строка, успех - null.
import { RES, RES_NAME, COST, PIECES, SIZES, DOTS, geo, layout } from '../../public/krai/board.js';

export const MIN_PLAYERS = 3, MAX_PLAYERS = 6;
export const SIZE_KEYS = ['classic', 'big'], TARGETS = [7, 10, 12], TIMERS = [0, 60, 90, 120];
export const DISCARD_S = 45, SETUP_S = 60;
export const DEV_NAME = { knight: 'Дружинник', vp: 'Летопись', road: 'Тракт', plenty: 'Урожай', buyout: 'Скупка' };
export const defaultSettings = () => ({ size: 'classic', target: 10, timer: 90, friendly: false, chat: true });

const now = () => Date.now();
const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const zero = () => Object.fromEntries(RES.map((r) => [r, 0]));
const sum = (h) => RES.reduce((s, r) => s + (h?.[r] || 0), 0);
const G = (st) => geo(st.settings.size);
const nm = (st, id) => st.players.find((p) => p.id === id)?.name || '?';
const resText = (h) => RES.filter((r) => h[r]).map((r) => `${RES_NAME[r].toLowerCase()} ${h[r]}`).join(', ');
const LIVE = ['setup', 'roll', 'discard', 'robber', 'steal', 'main'];
export const live = (st) => LIVE.includes(st.phase);
export const active = (st) => st.order.filter((id) => !st.out[id]);

function log(st, text) { st.log.push({ ts: now(), text }); if (st.log.length > 80) st.log.splice(0, st.log.length - 80); }
function deadline(st, secs) { st.deadline = secs ? now() + secs * 1000 : null; }
const turnS = (st) => st.settings.timer || 0;

// ---------- начало ----------
export function newGame(st) {
  const size = st.settings.size;
  st.order = shuffle(st.players.map((p) => p.id));
  st.map = layout(size);
  st.vert = {}; st.road = {};
  st.hand = Object.fromEntries(st.order.map((id) => [id, zero()]));
  st.bank = Object.fromEntries(RES.map((r) => [r, SIZES[size].bank]));
  st.deck = shuffle(Object.entries(SIZES[size].dev).flatMap(([k, n]) => Array(n).fill(k)));
  st.devs = Object.fromEntries(st.order.map((id) => [id, []]));
  st.knights = Object.fromEntries(st.order.map((id) => [id, 0]));
  st.out = {}; st.offers = []; st.offerSeq = 0; st.discard = {}; st.free = 0; st.devPlayed = false;
  st.longest = null; st.army = null; st.dice = null; st.result = null; st.log = []; st.turnNo = 0; st.turn = 0;
  st.gameNo = (st.gameNo || 0) + 1;
  st.setup = { queue: [...st.order, ...st.order.slice().reverse()], i: 0, need: 'settle', last: null };
  st.phase = 'setup'; st.cur = st.setup.queue[0];
  log(st, 'Партия началась. Каждый ставит поселение и дорогу: по кругу и обратно.');
  deadline(st, turnS(st) ? SETUP_S : 0);
}

// ---------- проверки мест ----------
const owner = (st, v) => st.vert[v]?.o || null;
export function settleFree(st, v) {
  const g = G(st); if (!g.verts[v] || owner(st, v)) return false;
  return g.verts[v].adj.every((u) => !owner(st, u));
}
const myRoadAt = (st, pid, v) => G(st).verts[v].edges.some((e) => st.road[e] === pid);
export function canSettle(st, pid, v, setup) { return settleFree(st, v) && (setup || myRoadAt(st, pid, v)); }
export function canRoad(st, pid, e, fromV) {
  const g = G(st), ed = g.edges[e]; if (!ed || st.road[e]) return false;
  if (fromV != null) return ed.a === fromV || ed.b === fromV;
  return [ed.a, ed.b].some((v) => owner(st, v) === pid || (!owner(st, v) && myRoadAt(st, pid, v)));
}
export const canCity = (st, pid, v) => st.vert[v]?.o === pid && !st.vert[v].c;
const count = (st, pid, kind) => kind === 'road' ? Object.values(st.road).filter((o) => o === pid).length
  : Object.values(st.vert).filter((x) => x.o === pid && (kind === 'city' ? x.c : !x.c)).length;
export const left = (st, pid, kind) => PIECES[kind] - count(st, pid, kind);
// все доступные места (для подсветки на клиенте и для ботов)
export function spots(st, pid, kind) {
  const g = G(st);
  if (kind === 'settle') return g.verts.map((v, i) => i).filter((v) => canSettle(st, pid, v, st.phase === 'setup'));
  if (kind === 'city') return g.verts.map((v, i) => i).filter((v) => canCity(st, pid, v));
  if (kind === 'road') return g.edges.map((e, i) => i).filter((e) => canRoad(st, pid, e, st.phase === 'setup' ? st.setup.last : null));
  return [];
}
const has = (h, c) => RES.every((r) => (h[r] || 0) >= (c[r] || 0));
function pay(st, pid, c) { for (const r of RES) if (c[r]) { st.hand[pid][r] -= c[r]; st.bank[r] += c[r]; } }

// ---------- очки ----------
export function points(st, pid, all) {
  let n = 0;
  for (const x of Object.values(st.vert)) if (x.o === pid) n += x.c ? 2 : 1;
  if (st.longest?.pid === pid) n += 2;
  if (st.army?.pid === pid) n += 2;
  if (all) n += st.devs[pid].filter((d) => d.k === 'vp').length;
  return n;
}
function checkWin(st, pid) {
  if (pid !== st.cur || !['roll', 'main', 'robber', 'steal'].includes(st.phase)) return false;
  if (points(st, pid, true) < st.settings.target) return false;
  finish(st, pid); return true;
}
function finish(st, win) {
  const pts = Object.fromEntries(st.order.map((id) => [id, points(st, id, true)]));
  if (!win) win = active(st).sort((a, b) => pts[b] - pts[a])[0] || null;
  st.result = { win, points: pts };
  log(st, win ? `${nm(st, win)} набирает ${pts[win]} очков и побеждает!` : 'Партия окончена.');
  st.phase = 'end'; st.deadline = null; st.offers = [];
}

// ---------- длинный тракт и дружина ----------
export function roadLen(st, pid) {
  const g = G(st), mine = Object.keys(st.road).filter((e) => st.road[e] === pid).map(Number);
  let best = 0;
  const blocked = (v) => owner(st, v) && owner(st, v) !== pid;
  const dfs = (v, used, len) => {
    best = Math.max(best, len);
    if (len && blocked(v)) return;
    for (const e of g.verts[v].edges) {
      if (st.road[e] !== pid || used.has(e)) continue;
      used.add(e); const ed = g.edges[e]; dfs(ed.a === v ? ed.b : ed.a, used, len + 1); used.delete(e);
    }
  };
  for (const e of mine) { const ed = g.edges[e]; dfs(ed.a, new Set(), 0); dfs(ed.b, new Set(), 0); }
  return best;
}
function updateLongest(st) {
  const lens = Object.fromEntries(active(st).map((id) => [id, roadLen(st, id)]));
  const max = Math.max(0, ...Object.values(lens)), cur = st.longest?.pid || null;
  let next = null;
  if (cur && lens[cur] === max && max >= 5) next = cur;
  else if (max >= 5) { const top = Object.keys(lens).filter((id) => lens[id] === max); if (top.length === 1) next = top[0]; }
  if (next !== cur) { st.longest = next ? { pid: next, len: max } : null; if (next) log(st, `«Длинный тракт» у ${nm(st, next)} (${max}).`); else log(st, '«Длинный тракт» больше ни у кого.'); }
  else if (next) st.longest.len = max;
}
function updateArmy(st, pid) {
  const n = st.knights[pid], cur = st.army;
  if (n >= 3 && (!cur || (cur.pid !== pid && n > cur.n))) { st.army = { pid, n }; log(st, `«Дружина» у ${nm(st, pid)} (${n}).`); }
  else if (cur?.pid === pid) cur.n = n;
}

// ---------- старт змейкой ----------
export function setupPlace(st, p, { v, e } = {}) {
  if (st.phase !== 'setup') return 'Сейчас не расстановка';
  if (!p || p.id !== st.cur) return 'Сейчас ставит другой игрок';
  const s = st.setup;
  if (s.need === 'settle') {
    if (!canSettle(st, p.id, v | 0, true)) return 'Сюда нельзя: рядом другое поселение';
    v |= 0; st.vert[v] = { o: p.id, c: false }; s.last = v; s.need = 'road';
    if (s.i >= st.order.length) { // второе поселение: сразу ресурсы с соседних земель
      const got = zero();
      for (const h of G(st).verts[v].hexes) { const r = landRes(st, h); if (r && st.bank[r] > 0) { st.bank[r]--; st.hand[p.id][r]++; got[r]++; } }
      if (sum(got)) log(st, `${nm(st, p.id)} получает: ${resText(got)}.`);
    }
    return null;
  }
  if (!canRoad(st, p.id, e | 0, s.last)) return 'Дорога должна идти от нового поселения';
  st.road[e | 0] = p.id; s.need = 'settle'; s.last = null; s.i++;
  nextSetup(st);
  return null;
}
function nextSetup(st) {
  const s = st.setup;
  while (s.i < s.queue.length && st.out[s.queue[s.i]]) s.i++;
  if (s.i >= s.queue.length) {
    st.setup = null; st.turn = 0; while (st.out[st.order[st.turn]]) st.turn++;
    log(st, 'Расстановка окончена.'); startTurn(st); return;
  }
  st.cur = s.queue[s.i]; deadline(st, turnS(st) ? SETUP_S : 0);
}
const landRes = (st, h) => ({ field: 'grain', grove: 'wood', pit: 'clay', meadow: 'wool', rocks: 'ore' })[st.map.hexes[h].land] || null;

// ---------- ход ----------
function startTurn(st) {
  st.cur = st.order[st.turn]; st.turnNo++; st.phase = 'roll'; st.dice = null; st.devPlayed = false; st.free = 0; st.offers = [];
  deadline(st, turnS(st));
  checkWin(st, st.cur);
}
export function roll(st, p, forced) {
  if (st.phase !== 'roll') return 'Сейчас не бросок';
  if (!p || p.id !== st.cur) return 'Сейчас ход другого игрока';
  const d = forced || [1 + rnd(6), 1 + rnd(6)], n = d[0] + d[1];
  st.dice = d;
  log(st, `${nm(st, p.id)} бросает ${d[0]}+${d[1]} = ${n}.`);
  if (n === 7) return void seven(st), null;
  produce(st, n); st.phase = 'main';
  return null;
}
function produce(st, n) {
  const g = G(st), want = {}; // res -> {pid: k}
  g.hexes.forEach((h, i) => {
    if (st.map.hexes[i].num !== n || i === st.map.robber) return;
    const r = landRes(st, i); if (!r) return;
    for (const v of h.corners) { const b = st.vert[v]; if (!b) continue; (want[r] ||= {})[b.o] = (want[r]?.[b.o] || 0) + (b.c ? 2 : 1); }
  });
  const got = {};
  for (const [r, by] of Object.entries(want)) {
    const total = Object.values(by).reduce((a, b) => a + b, 0), ids = Object.keys(by);
    if (total > st.bank[r] && ids.length > 1) { log(st, `${RES_NAME[r]} в банке кончилось: никто не получает.`); continue; }
    for (const id of ids) { const k = Math.min(by[id], st.bank[r]); st.bank[r] -= k; st.hand[id][r] += k; ((got[id] ||= zero())[r] += k); }
  }
  const parts = Object.entries(got).map(([id, h]) => `${nm(st, id)}: ${resText(h)}`);
  log(st, parts.length ? `Урожай. ${parts.join('; ')}.` : 'Никто ничего не получил.');
}
function seven(st) {
  st.discard = {};
  for (const id of active(st)) { const n = sum(st.hand[id]); if (n > 7) st.discard[id] = Math.floor(n / 2); }
  st.robberBack = 'main';
  if (Object.keys(st.discard).length) { st.phase = 'discard'; st.turnDeadline = st.deadline; deadline(st, turnS(st) ? DISCARD_S : 0); log(st, 'Семь! У кого больше 7 карт, сбрасывает половину.'); }
  else { st.phase = 'robber'; log(st, 'Семь! Буря двигается.'); }
}
export function discard(st, p, { res } = {}) {
  if (st.phase !== 'discard') return 'Сейчас не сброс';
  const need = st.discard[p?.id]; if (!need) return 'Тебе сбрасывать не нужно';
  const h = Object.fromEntries(RES.map((r) => [r, Math.max(0, (res?.[r] | 0))]));
  if (sum(h) !== need) return `Нужно сбросить ровно ${need}`;
  if (!has(st.hand[p.id], h)) return 'Столько карт нет';
  pay(st, p.id, h); delete st.discard[p.id];
  log(st, `${nm(st, p.id)} сбрасывает ${need}.`);
  afterDiscard(st);
  return null;
}
function afterDiscard(st) {
  if (Object.keys(st.discard).length) return;
  st.phase = 'robber'; st.deadline = st.turnDeadline ?? st.deadline; st.turnDeadline = null;
}
// куда можно поставить Бурю
export function robberSpots(st, pid) {
  const g = G(st), all = g.hexes.map((h, i) => i).filter((i) => i !== st.map.robber);
  if (!st.settings.friendly) return all;
  const weak = (id) => id !== pid && points(st, id) <= 2;
  const ok = all.filter((i) => !g.hexes[i].corners.some((v) => st.vert[v] && weak(st.vert[v].o)));
  return ok.length ? ok : all;
}
export function victims(st, pid, hex = st.map.robber) {
  const ids = new Set();
  for (const v of G(st).hexes[hex].corners) { const b = st.vert[v]; if (b && b.o !== pid && !st.out[b.o] && sum(st.hand[b.o]) > 0) ids.add(b.o); }
  return [...ids];
}
export function robber(st, p, { hex } = {}) {
  if (st.phase !== 'robber') return 'Сейчас не Буря';
  if (!p || p.id !== st.cur) return 'Бурю двигает другой игрок';
  hex |= 0; if (!robberSpots(st, p.id).includes(hex)) return 'Сюда Бурю нельзя';
  st.map.robber = hex;
  const vs = victims(st, p.id, hex);
  log(st, `${nm(st, p.id)} насылает Бурю.`);
  if (vs.length > 1) { st.phase = 'steal'; return null; }
  if (vs.length === 1) stealFrom(st, p.id, vs[0]);
  st.phase = st.robberBack; checkWin(st, p.id);
  return null;
}
export function steal(st, p, { target } = {}) {
  if (st.phase !== 'steal') return 'Сейчас некого обирать';
  if (!p || p.id !== st.cur) return 'Сейчас ход другого игрока';
  if (!victims(st, p.id).includes(target)) return 'У этого игрока брать нельзя';
  stealFrom(st, p.id, target); st.phase = st.robberBack; checkWin(st, p.id);
  return null;
}
function stealFrom(st, pid, from) {
  const cards = RES.flatMap((r) => Array(st.hand[from][r]).fill(r)); if (!cards.length) return;
  const r = cards[rnd(cards.length)]; st.hand[from][r]--; st.hand[pid][r]++;
  st.lastSteal = { by: pid, from, res: r, ts: now() };
  log(st, `${nm(st, pid)} забирает карту у ${nm(st, from)}.`);
}

// ---------- стройка ----------
export function build(st, p, { kind, at } = {}) {
  if (st.phase !== 'main') return 'Строить можно после броска';
  if (!p || p.id !== st.cur) return 'Сейчас ход другого игрока';
  at |= 0;
  const freeRoad = kind === 'road' && st.free > 0;
  if (!COST[kind] || kind === 'dev') return 'Что строим?';
  if (!freeRoad && !has(st.hand[p.id], COST[kind])) return 'Не хватает ресурсов';
  if (left(st, p.id, kind) <= 0) return 'Фишки этого вида кончились';
  if (kind === 'road') { if (!canRoad(st, p.id, at)) return 'Дорога должна примыкать к твоей дороге или постройке'; st.road[at] = p.id; }
  else if (kind === 'settle') { if (!canSettle(st, p.id, at)) return 'Сюда нельзя: нужно у своей дороги и не рядом с поселением'; st.vert[at] = { o: p.id, c: false }; }
  else { if (!canCity(st, p.id, at)) return 'Город ставится на своё поселение'; st.vert[at].c = true; }
  if (freeRoad) st.free--; else pay(st, p.id, COST[kind]);
  log(st, `${nm(st, p.id)} строит ${{ road: 'дорогу', settle: 'поселение', city: 'город' }[kind]}${freeRoad ? ' (Тракт)' : ''}.`);
  if (kind !== 'city') updateLongest(st);
  checkWin(st, p.id);
  return null;
}
export function buyDev(st, p) {
  if (st.phase !== 'main') return 'Покупать можно после броска';
  if (!p || p.id !== st.cur) return 'Сейчас ход другого игрока';
  if (!st.deck.length) return 'Карты развития кончились';
  if (!has(st.hand[p.id], COST.dev)) return 'Не хватает ресурсов';
  pay(st, p.id, COST.dev);
  st.devs[p.id].push({ k: st.deck.pop(), t: st.turnNo });
  log(st, `${nm(st, p.id)} покупает карту развития.`);
  checkWin(st, p.id);
  return null;
}
export function playDev(st, p, { k, a, b, res } = {}) {
  if (!p || p.id !== st.cur) return 'Сейчас ход другого игрока';
  if (!['roll', 'main'].includes(st.phase)) return 'Сейчас нельзя';
  if (st.phase === 'roll' && k !== 'knight') return 'До броска можно сыграть только Дружинника';
  if (k === 'vp') return 'Летопись считается сама';
  if (st.devPlayed) return 'За ход - одна карта развития';
  const i = st.devs[p.id].findIndex((d) => d.k === k && d.t !== st.turnNo);
  if (i < 0) return st.devs[p.id].some((d) => d.k === k) ? 'Купленную в этот ход играть нельзя' : 'Такой карты нет';
  if (k === 'plenty' && (!RES.includes(a) || !RES.includes(b) || st.bank[a] < 1 + (a === b) || st.bank[b] < 1)) return 'Выбери два ресурса, которые есть в банке';
  if (k === 'buyout' && !RES.includes(res)) return 'Выбери ресурс';
  st.devs[p.id].splice(i, 1); st.devPlayed = true;
  if (k === 'knight') { st.knights[p.id]++; log(st, `${nm(st, p.id)} играет Дружинника.`); updateArmy(st, p.id); st.robberBack = st.phase; st.phase = 'robber'; }
  else if (k === 'road') { st.free = Math.min(2, left(st, p.id, 'road')); log(st, `${nm(st, p.id)} играет Тракт: 2 дороги бесплатно.`); }
  else if (k === 'plenty') { for (const r of [a, b]) { st.bank[r]--; st.hand[p.id][r]++; } log(st, `${nm(st, p.id)} играет Урожай: ${RES_NAME[a].toLowerCase()} и ${RES_NAME[b].toLowerCase()}.`); }
  else if (k === 'buyout') {
    let n = 0; for (const id of active(st)) if (id !== p.id) { n += st.hand[id][res]; st.hand[p.id][res] += st.hand[id][res]; st.hand[id][res] = 0; }
    log(st, `${nm(st, p.id)} играет Скупку: ${RES_NAME[res].toLowerCase()} у всех, ${n} шт.`);
  }
  checkWin(st, p.id);
  return null;
}
export function endTurn(st, p) {
  if (st.phase !== 'main') return st.phase === 'roll' ? 'Сначала брось кубики' : 'Сейчас нельзя';
  if (!p || p.id !== st.cur) return 'Сейчас ход другого игрока';
  nextTurn(st); return null;
}
function nextTurn(st) {
  if (active(st).length < 2) return finish(st);
  do st.turn = (st.turn + 1) % st.order.length; while (st.out[st.order[st.turn]]);
  startTurn(st);
}

// ---------- торговля ----------
export function rate(st, pid, r) {
  const g = G(st); let best = 4;
  for (const pt of st.map.ports) {
    const e = g.edges[pt.edge];
    if (owner(st, e.a) !== pid && owner(st, e.b) !== pid) continue;
    if (pt.kind === r) best = Math.min(best, 2); else if (pt.kind === 'any') best = Math.min(best, 3);
  }
  return best;
}
export function bank(st, p, { give, want } = {}) {
  if (st.phase !== 'main') return 'Меняться можно после броска';
  if (!p || p.id !== st.cur) return 'Сейчас ход другого игрока';
  if (!RES.includes(give) || !RES.includes(want) || give === want) return 'Выбери, что отдаёшь и что берёшь';
  const n = rate(st, p.id, give);
  if (st.hand[p.id][give] < n) return `Нужно ${n} шт.`;
  if (st.bank[want] < 1) return 'В банке этого нет';
  st.hand[p.id][give] -= n; st.bank[give] += n; st.hand[p.id][want]++; st.bank[want]--;
  log(st, `${nm(st, p.id)} меняет в банке ${n} ${RES_NAME[give].toLowerCase()} на ${RES_NAME[want].toLowerCase()}.`);
  return null;
}
const cleanSet = (h) => Object.fromEntries(RES.map((r) => [r, Math.max(0, Math.min(19, h?.[r] | 0))]));
export function offer(st, p, { to, give, want } = {}) {
  if (st.phase !== 'main') return 'Торговать можно после броска';
  if (!p || st.out[p.id] || !st.order.includes(p.id)) return 'Ты не в игре';
  const g = cleanSet(give), w = cleanSet(want);
  if (!sum(g) || !sum(w)) return 'Укажи, что даёшь и что хочешь';
  if (RES.some((r) => g[r] && w[r])) return 'Один ресурс сразу и даёшь, и хочешь';
  if (!has(st.hand[p.id], g)) return 'Столько карт нет';
  let tgt = to || null;
  if (p.id !== st.cur) tgt = st.cur; // остальные торгуют только с тем, чей ход
  if (tgt && (tgt === p.id || st.out[tgt] || !st.order.includes(tgt))) return 'С этим игроком торговать нельзя';
  if (st.offers.filter((o) => o.from === p.id).length >= 4) return 'Слишком много предложений';
  st.offers.push({ id: ++st.offerSeq, from: p.id, to: tgt, give: g, want: w, no: [] });
  return null;
}
export function acceptOffer(st, p, { id } = {}) {
  if (st.phase !== 'main') return 'Сейчас не торгуют';
  const o = st.offers.find((x) => x.id === id); if (!o) return 'Предложение уже неактуально';
  if (!p || p.id === o.from || st.out[p.id] || !st.order.includes(p.id)) return 'Это не тебе';
  if (o.to ? o.to !== p.id : o.from !== st.cur) return 'Это не тебе';
  if (o.from !== st.cur && p.id !== st.cur) return 'Это не тебе';
  if (!has(st.hand[o.from], o.give)) { st.offers = st.offers.filter((x) => x !== o); return 'У предложившего уже нет этих карт'; }
  if (!has(st.hand[p.id], o.want)) return 'У тебя нет того, что просят';
  for (const r of RES) { st.hand[o.from][r] += o.want[r] - o.give[r]; st.hand[p.id][r] += o.give[r] - o.want[r]; }
  st.offers = st.offers.filter((x) => x !== o);
  log(st, `${nm(st, o.from)} и ${nm(st, p.id)} меняются: ${resText(o.give)} на ${resText(o.want)}.`);
  return null;
}
export function declineOffer(st, p, { id } = {}) {
  const o = st.offers.find((x) => x.id === id); if (!o || !p) return null;
  if (o.from === p.id) st.offers = st.offers.filter((x) => x !== o); // своё - отозвать
  else if (!o.no.includes(p.id)) o.no.push(p.id);
  return null;
}

// ---------- кого ждём, автоходы ----------
export function pending(st) {
  switch (st.phase) {
    case 'setup': case 'roll': case 'robber': case 'steal': case 'main': return st.cur && !st.out[st.cur] ? [st.cur] : [];
    case 'discard': return Object.keys(st.discard);
  }
  return [];
}
function autoDiscard(st, id) {
  const need = st.discard[id], h = zero(), cards = shuffle(RES.flatMap((r) => Array(st.hand[id][r]).fill(r)));
  for (const r of cards.slice(0, need)) h[r]++;
  discard(st, { id }, { res: h });
}
// лучший свободный угол (сумма точек вероятности, разные ресурсы)
export function cornerScore(st, v) {
  const g = G(st), seen = new Set(); let s = 0;
  for (const h of g.verts[v].hexes) { const x = st.map.hexes[h]; if (x.num && h !== st.map.robber) s += DOTS[x.num]; const r = landRes(st, h); if (r && !seen.has(r)) { seen.add(r); s += 1; } }
  return s;
}
export function autoAct(st, p) {
  if (!p || !pending(st).includes(p.id)) return;
  const ph = st.phase;
  if (ph === 'setup') {
    const kind = st.setup.need === 'settle' ? 'settle' : 'road', sp = spots(st, p.id, kind);
    if (kind === 'settle') return void setupPlace(st, p, { v: sp.sort((a, b) => cornerScore(st, b) - cornerScore(st, a))[0] });
    return void setupPlace(st, p, { e: sp[rnd(sp.length)] });
  }
  if (ph === 'roll') return void roll(st, p);
  if (ph === 'discard') return void autoDiscard(st, p.id);
  if (ph === 'robber') { const sp = robberSpots(st, p.id); return void robber(st, p, { hex: sp[rnd(sp.length)] }); }
  if (ph === 'steal') { const vs = victims(st, p.id); return void steal(st, p, { target: vs[rnd(vs.length)] }); }
  if (ph === 'main') { st.free = 0; nextTurn(st); }
}
export function timeout(st) {
  if (st.phase === 'discard') { for (const id of Object.keys(st.discard)) autoDiscard(st, id); return; }
  const p = st.players.find((q) => q.id === st.cur);
  if (st.phase === 'main') return void autoAct(st, p);
  // таймер хода: доделать за игрока и передать ход
  for (let k = 0; k < 6 && live(st) && st.phase !== 'main' && st.cur === p?.id; k++) autoAct(st, p);
  if (st.phase === 'main' && st.cur === p?.id) autoAct(st, p);
}

// игрок ушёл или исключён
export function removePlayer(st, idx) {
  const p = st.players[idx]; if (!p) return;
  if (!live(st)) { st.players.splice(idx, 1); return; }
  if (st.out[p.id]) return;
  st.out[p.id] = 'left'; log(st, `${p.name} выходит из игры.`);
  st.offers = st.offers.filter((o) => o.from !== p.id && o.to !== p.id);
  if (st.longest?.pid === p.id) { st.longest = null; updateLongest(st); }
  if (st.army?.pid === p.id) st.army = null;
  if (active(st).length < 2) return finish(st);
  if (st.phase === 'setup') { if (st.cur === p.id) { if (st.setup.need === 'road') { st.setup.need = 'settle'; st.setup.last = null; st.setup.i++; } nextSetup(st); } return; }
  if (st.phase === 'discard') { delete st.discard[p.id]; if (st.cur === p.id) { st.discard = {}; nextTurn(st); } else afterDiscard(st); return; }
  if (st.cur === p.id) nextTurn(st);
}

// ---------- что видит игрок ----------
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token), id = me?.id;
  const ph = st.phase || 'lobby', inGame = live(st) || ph === 'end', ended = ph === 'end';
  const mine = inGame && id && st.order.includes(id);
  const base = {
    type: 'state', now: now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { ...st.settings }, phase: ph, hostId: st.hostId, meId: id || null, deadline: st.deadline || null, gameNo: st.gameNo || 0,
    players: st.players.map((p) => ({ id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual })),
    chat: st.settings.chat === false ? [] : (st.chat || []).slice(-40),
  };
  if (!inGame) return base;
  return {
    ...base,
    order: st.order, cur: st.cur, turnNo: st.turnNo, map: st.map, vert: st.vert, road: st.road, dice: st.dice,
    setup: st.setup ? { need: st.setup.need, last: st.setup.last, second: st.setup.i >= st.order.length } : null,
    hand: mine ? st.hand[id] : null,
    counts: Object.fromEntries(st.order.map((x) => [x, sum(st.hand[x])])),
    devs: mine ? st.devs[id].map((d) => ({ k: d.k, fresh: d.t === st.turnNo })) : [],
    devCounts: Object.fromEntries(st.order.map((x) => [x, st.devs[x].length])),
    knights: st.knights, longest: st.longest, army: st.army,
    roads: Object.fromEntries(st.order.map((x) => [x, roadLen(st, x)])),
    points: Object.fromEntries(st.order.map((x) => [x, points(st, x, ended)])),
    myPoints: mine ? points(st, id, true) : null,
    pieces: mine ? { road: left(st, id, 'road'), settle: left(st, id, 'settle'), city: left(st, id, 'city') } : null,
    spots: mine && id === st.cur && ph === 'setup' ? { [st.setup.need]: spots(st, id, st.setup.need) }
      : mine && id === st.cur && ph === 'main' ? { road: spots(st, id, 'road'), settle: spots(st, id, 'settle'), city: spots(st, id, 'city') } : null,
    rates: mine ? Object.fromEntries(RES.map((r) => [r, rate(st, id, r)])) : null,
    bank: st.bank, deckLeft: st.deck.length,
    discard: ph === 'discard' ? st.discard : null,
    victims: ph === 'steal' && id === st.cur ? victims(st, id) : null,
    robberSpots: ph === 'robber' && id === st.cur ? robberSpots(st, id) : null,
    offers: st.offers, free: st.free, devPlayed: st.devPlayed,
    lastSteal: st.lastSteal && (st.lastSteal.by === id || st.lastSteal.from === id) ? st.lastSteal : null,
    log: st.log.slice(-60), out: st.out, result: st.result || null,
  };
}
