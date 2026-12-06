// Стресс-тест серверной логики: партии ботами (оба режима, 3..10 игроков), после каждого действия - проверка инвариантов.
// Плюс сценарии на краевые случаи тайных карт и новых карт «Глубин».
// node tests/fuzz.mjs [партий на конфигурацию=20] [seed]
import { newGame, nextRound, play, autoPass, copyCard, playSab, stealPick, viewFor, removePlayer, startRound } from '../src/game.js';
import { botMove, botSab, botStealPick, botLearnSearch } from '../src/bot.js';
import { CARDS, buildDeck, buildSabDeck, handSize, goalPos, key, validPlacements, TOOLS } from '../public/shared/rules.js';

const GAMES = +process.argv[2] || 20;
const fails = [];
let checks = 0, actions = 0, rounds = 0;
const fail = (ctx, msg) => { if (fails.length < 60) fails.push(`${ctx}: ${msg}`); };
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const NUGGETS = 16 + 16 + 12;

function mkState(n, mode) {
  return { mode, testMode: true, players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, token: 't' + i, name: 'Бот' + i, virtual: true, ctrl: 'bot' })), log: [], chat: [] };
}

// учёт для инвариантов
function track(st) {
  st._t = { deckTotal: buildDeck(st.mode).length, sabTotal: st.mode === 'deep' ? buildSabDeck().length : 0, sabUsed: 0, stolen: {}, removedCards: 0, removedSab: 0, round: st.round, hs: handSize(st.players.length) };
}
function onRoundStart(st) { st._t.sabUsed = 0; st._t.stolen = {}; st._t.removedCards = 0; st._t.removedSab = 0; st._t.round = st.round; st._t.hs = handSize(st.players.length); }

function invariants(st, ctx) {
  checks++;
  const T = st._t, n = st.players.length;
  if (st.phase === 'playing') {
    if (!(st.turn >= 0 && st.turn < n)) return fail(ctx, `turn вне диапазона ${st.turn}/${n}`);
    const cur = st.players[st.turn];
    if (!cur.hand.length && !st.steal) fail(ctx, `ход у игрока без карт ${cur.id}`);
  }
  if (st.phase === 'playing' || st.phase === 'roundEnd' || st.phase === 'gameEnd') {
    // карты: колода + руки + сыгранные (каждый ход тратит ровно одну карту) + ушедшие с исключёнными
    const inHands = st.players.reduce((s, p) => s + p.hand.length, 0);
    const spent = st.history.filter((h) => h.pid).length;
    if (st.deck.length + inHands + spent + T.removedCards !== T.deckTotal) fail(ctx, `карты не сходятся: колода ${st.deck.length} + руки ${inHands} + сыграно ${spent} + ушло ${T.removedCards} != ${T.deckTotal}`);
    const ids = new Set();
    for (const p of st.players) for (const c of [...p.hand, ...(p.sab || [])]) { if (ids.has(c.id)) fail(ctx, `дубль id карты ${c.id}`); ids.add(c.id); if (!CARDS[c.t]) fail(ctx, `неизвестная карта ${c.t}`); }
    const hs = T.hs;
    for (const p of st.players) {
      const lim = hs + (T.stolen[p.id] || 0);
      if (p.hand.length > lim) fail(ctx, `у ${p.id} ${p.hand.length} карт > лимита ${lim}`);
      if ((p.sab || []).length > 2) fail(ctx, `у ${p.id} тайных карт ${p.sab.length}`);
      if ((p.sab || []).length && (p.role !== 'sab' || st.mode !== 'deep')) fail(ctx, `тайные карты у ${p.role} в ${st.mode}`);
      for (const c of p.sab || []) if (CARDS[c.t].kind !== 'sab') fail(ctx, `в тайных не тайная ${c.t}`);
      for (const c of p.hand) if (CARDS[c.t].kind === 'sab') fail(ctx, `тайная карта в обычной руке ${c.t}`);
    }
    if (st.mode === 'deep' && st.phase === 'playing') {
      const sabIn = st.players.reduce((s, p) => s + (p.sab || []).length, 0);
      if (st.sabDeck.length + sabIn + T.sabUsed + T.removedSab !== T.sabTotal) fail(ctx, `тайная колода не сходится ${st.sabDeck.length}+${sabIn}+${T.sabUsed}+${T.removedSab}`);
    }
  }
  // таймеры
  if (st.phase === 'playing') {
    const mN = st.moveN || 0;
    for (const t of st.traps || []) if (t.until - mN < 0) fail(ctx, `капкан просрочен ${t.until - mN}`);
    for (const r of st.rots || []) if (r.at - mN <= 0) fail(ctx, `гниль просрочена ${r.at - mN}`);
    if (st.dark && st.dark.untilCircle - (st.circle || 0) <= 0) fail(ctx, `тьма просрочена`);
    if (st.rust && st.rust.untilCircle - (st.circle || 0) <= 0) fail(ctx, `ржавчина просрочена`);
    if (st.falseTrail && st.falseTrail.until < mN) fail(ctx, `ложный след просрочен`);
    for (const p of st.players) for (const c of p.hand) if (c.fake && !(c.fakeLeft > 0)) fail(ctx, `подлог без срока`);
  }
  // что видит каждый
  for (const me of st.players) viewCheck(st, me, ctx);
}

function viewCheck(st, me, ctx) {
  const v = viewFor(st, me.token, new Set(st.players.map((p) => p.token)));
  const live = st.phase === 'playing';
  const deep = st.mode === 'deep';
  const js = JSON.stringify(v);
  if (js.includes('"fake"') || js.includes('fakeLeft')) fail(ctx, 'в view утёк подлог');
  if (js.includes('"token"')) fail(ctx, 'в view утёк token');
  if (v.meId !== me.id) fail(ctx, 'meId');
  if (JSON.stringify(v.hand.map((c) => c.id)) !== JSON.stringify(me.hand.map((c) => c.id))) fail(ctx, 'рука не своя');
  for (const q of v.players) {
    if (live && q.id !== me.id && q.role != null) fail(ctx, `${me.id} видит роль ${q.id}`);
    if (live && deep && q.id !== me.id && q.cards != null) fail(ctx, `${me.id} видит число карт ${q.id} в Глубинах`);
    if (st.phase !== 'gameEnd' && q.id !== me.id && q.gold != null) fail(ctx, `${me.id} видит золото ${q.id}`);
  }
  if (me.role !== 'sab' && v.sabHand.length) fail(ctx, 'sabHand у не вредителя');
  if (me.role === 'sab' && JSON.stringify(v.sabHand.map((c) => c.id)) !== JSON.stringify((me.sab || []).map((c) => c.id))) fail(ctx, 'sabHand не свой');
  // чужие карты (кроме предложения кражи для вора)
  const offer = new Set((v.stealOffer?.cards || []).map((c) => c.id));
  if (v.stealOffer && !(st.steal && st.steal.thief === me.id)) fail(ctx, 'stealOffer не вору');
  const vis = new Set();
  const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if ('id' in o && typeof o.id === 'number') vis.add(o.id); Object.values(o).forEach(walk); } };
  walk({ hand: v.hand, sabHand: v.sabHand, stealOffer: v.stealOffer });
  for (const q of st.players) if (q !== me) for (const c of [...q.hand, ...(q.sab || [])]) if (vis.has(c.id) && !offer.has(c.id)) fail(ctx, `${me.id} видит карту ${c.id} игрока ${q.id}`);
  // скрытые цели
  for (const [x, y] of goalPos(st.mode)) {
    const real = st.board[key(x, y)], seen = v.board[key(x, y)];
    if (real?.hidden && seen && seen.t !== 'GOAL') fail(ctx, `закрытая цель видна как ${seen.t}`);
  }
  for (const [k, w] of Object.entries(v.peeks || {})) if (me.peeks[k] !== w) fail(ctx, 'чужие peeks');
  if (live) {
    for (const t of v.traps) if (!(st.traps || []).some((q) => q.owner === me.id && q.x === t.x && q.y === t.y)) fail(ctx, 'чужой капкан виден');
    for (const r of v.rots) if (!(st.rots || []).some((q) => q.owner === me.id && q.x === r.x && q.y === r.y)) fail(ctx, 'чужая гниль видна');
    for (const t of [...v.traps, ...v.rots]) if (!(t.left >= 1)) fail(ctx, `таймер left=${t.left}`);
    if (deep) {
      if (v.history.length) fail(ctx, 'история в Глубинах во время раунда');
      if (v.log.some((l) => !l.sys)) fail(ctx, 'не системный лог в Глубинах');
      if (Object.values(v.board).some((c) => c.by)) fail(ctx, 'метки авторов в Глубинах');
    }
    if (v.dark && !(v.dark.left >= 1)) fail(ctx, 'dark.left');
  }
  if (v.turn != null && !st.players.some((q) => q.id === v.turn)) fail(ctx, 'turn на несуществующего');
}

function roundEndCheck(st, ctx, goldBefore, nugBefore) {
  const r = st.result;
  if (!r) return fail(ctx, 'нет result');
  rounds++;
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const n = st.players.length;
  for (const p of st.players) {
    const g = r.gains[p.id];
    if (!(g >= 0)) fail(ctx, `gain ${p.id}=${g}`);
    if (p.gold !== (goldBefore[p.id] || 0) + g) fail(ctx, `gold не сложился у ${p.id}`);
    if (r.roles[p.id] !== p.role) fail(ctx, 'roles в result');
  }
  if (r.winner === 'dig') {
    const drawn = nugBefore - st.nuggets.length;
    if (sum(r.gains) !== st._nugDrawnValue) fail(ctx, `сумма золота ${sum(r.gains)} != вытянутому ${st._nugDrawnValue}`);
    if (drawn !== Math.min(n + (n <= 4 ? 1 : 0), 9, nugBefore)) fail(ctx, `вытянуто карт золота ${drawn}`);
    for (const p of st.players) if (p.role === 'sab' && r.gains[p.id]) fail(ctx, 'вредитель получил золото при победе искателей');
  } else {
    const sabs = st.players.filter((p) => p.role === 'sab');
    for (const p of st.players) if (p.role === 'dig' && r.gains[p.id]) fail(ctx, 'искатель получил золото при победе вредителей');
    if (sabs.length && sabs.some((p) => !r.gains[p.id])) fail(ctx, 'вредитель без награды');
  }
  // после раунда никакие эффекты не висят
  if (st.dark || st.steal) fail(ctx, 'тьма/кража после раунда');
  if (st.phase === 'roundEnd' && st.nextRoundAt == null) fail(ctx, 'нет nextRoundAt');
}

function wrapNuggets(st) {
  // запомнить сумму вытянутых карт золота
  const orig = st.nuggets;
  const before = [...orig];
  return () => { const drawn = before.slice(orig.length); st._nugDrawnValue = drawn.reduce((a, b) => a + b, 0); };
}

function runGame(n, mode, opts = {}) {
  const st = mkState(n, mode);
  st._n0 = n;
  newGame(st);
  track(st);
  const ctxBase = `${mode}/${n}`;
  let guard = 0, roundMoves = 0;
  let stealDelay = 0;
  let goldBefore = Object.fromEntries(st.players.map((p) => [p.id, p.gold]));
  let nugBefore = st.nuggets.length, nugSnap = [...st.nuggets];
  invariants(st, ctxBase + ' start');
  while (st.phase !== 'gameEnd' && guard++ < 50000) {
    const ctx = `${ctxBase} r${st.round} m${st.moveN}`;
    if (st.phase === 'roundEnd') {
      nextRound(st); onRoundStart(st); roundMoves = 0;
      goldBefore = Object.fromEntries(st.players.map((p) => [p.id, p.gold])); nugBefore = st.nuggets.length; nugSnap = [...st.nuggets];
      for (const p of st.players) if (p.skip) fail(ctx, 'skip перешёл в новый раунд');
      invariants(st, ctx + ' newRound');
      continue;
    }
    if (++roundMoves > 600) { fail(ctx, 'раунд не заканчивается'); break; }
    // мусорные сообщения не должны ронять логику
    if (Math.random() < 0.05) {
      try {
        const pi = Math.floor(Math.random() * st.players.length);
        play(st, pi, { type: rnd(['play', 'discard']), action: rnd(['path', 'tool', 'map', 'rock', 'search', 'drill', 'shore', 'unblock', 'zzz']), cardId: rnd([...st.players[pi].hand.map((c) => c.id), -1, 'x']), x: rnd([0, 99, -3, 'a']), y: rnd([0, 1, null]), target: rnd([...st.players.map((q) => q.id), 'nobody']) }, {});
        copyCard(st, pi, { cardId: rnd(st.players[pi].hand.map((c) => c.id)), pick: rnd(['DRILL', 'X', 'PORTAL_X', 'GOLD']) });
        playSab(st, pi, { cardId: 12345 }, {});
      } catch (e) { fail(ctx, 'исключение на мусоре: ' + e.stack.split('\n').slice(0, 2).join(' ')); }
      invariants(st, ctx + ' garbage');
      if (st.phase !== 'playing') { if (st.phase !== 'lobby') { wrapCheck(); } continue; }
    }
    // тайные карты: любой вредитель в любой момент (не только в свой ход)
    if (mode === 'deep') for (let i = 0; i < st.players.length; i++) {
      const q = st.players[i];
      if (q.role !== 'sab' || !q.sab.length || Math.random() > (i === st.turn ? 0.9 : 0.25)) continue;
      let ms = botSab(st, i);
      if (!ms.length || Math.random() < 0.3) ms = [randomSab(st, q)];
      for (const sm of ms) {
        const lenB = q.sab.length;
        let e;
        try { e = playSab(st, i, sm, {}); } catch (ex) { fail(ctx, 'исключение playSab: ' + ex.stack.split('\n').slice(0, 2).join(' ')); continue; }
        if (!e && q.sab.length < lenB) st._t.sabUsed += lenB - q.sab.length;
        if (!e && q.sab.length >= lenB) fail(ctx, `тайная карта сыграна, но не ушла: ${JSON.stringify(sm)}`);
        if (e && q.sab.length !== lenB) fail(ctx, `ошибка "${e}", но карта ушла`);
        if (!e && CARDS[q.sab?.[0]?.t]?.eff === 'steal') {}
        invariants(st, ctx + ' sab ' + (sm.cardId && JSON.stringify(sm)));
      }
      if (st.steal && !stealDelay) stealDelay = 1 + Math.floor(Math.random() * 4);
    }
    // кражу выбирают не сразу (до нескольких ходов спустя)
    if (st.steal && --stealDelay <= 0) {
      const thief = st.players.findIndex((q) => q.id === st.steal.thief);
      const victim = st.players.find((q) => q.id === st.steal.target);
      const vb = victim.hand.length;
      try { stealPick(st, thief, Math.random() < 0.5 ? botStealPick(st, thief) : {}, {}); } catch (ex) { fail(ctx, 'исключение stealPick: ' + ex.stack.split('\n')[1]); }
      if (vb) st._t.stolen[st.players[thief].id] = (st._t.stolen[st.players[thief].id] || 0) + 1;
      invariants(st, ctx + ' stealPick');
      if (st.phase !== 'playing') { wrapCheck(); continue; }
    }
    // иногда исключаем игрока (создатель выгоняет того, кто не в сети)
    if (opts.remove && Math.random() < 0.004 && st.players.length > 3) {
      const idx = Math.floor(Math.random() * st.players.length);
      const q = st.players[idx];
      st._t.removedCards += q.hand.length; st._t.removedSab += (q.sab || []).length;
      // сыгранные им ходы остаются в history, учтены в spent
      try { removePlayer(st, idx); } catch (ex) { fail(ctx, 'исключение removePlayer: ' + ex.stack.split('\n').slice(0, 2).join(' ')); }
      invariants(st, ctx + ' remove');
      if (st.phase !== 'playing') { wrapCheck(); continue; }
    }
    const ti = st.turn, cur = st.players[ti];
    const turnBefore = st.turn, movesBefore = st.history.length;
    let m, e = null;
    try {
      m = botMove(st, ti);
      if (m && m.type === 'copy') {
        e = copyCard(st, ti, m);
        if (!e && !cur.hand.some((c) => c.t === m.pick)) fail(ctx, 'копия не превратилась');
        if (!e) m = botMove(st, ti);
      }
      if (m && m.type !== 'copy') { const ex = {}; e = play(st, ti, m, ex); if (!e && ex.reveal) botLearnSearch(st, ti, ex.reveal); }
      else if (!m) e = 'none';
      if (e && st.phase === 'playing' && st.players[st.turn] === cur) autoPass(st);
    } catch (ex) { fail(ctx, 'исключение хода: ' + ex.stack.split('\n').slice(0, 3).join(' ')); break; }
    actions++;
    if (st.phase === 'playing' && st.history.length === movesBefore && !st.steal) fail(ctx, `ход не сделан (${e})`);
    invariants(st, ctx + ' move ' + (m && (m.action || m.type)));
    if (st.phase !== 'playing') wrapCheck();
  }
  if (st.phase !== 'gameEnd') fail(ctxBase, `партия не закончилась (phase ${st.phase})`);
  if (st.round !== 3) fail(ctxBase, `раундов ${st.round}`);
  const totalGold = st.players.reduce((s, p) => s + p.gold, 0);
  if (totalGold < 0) fail(ctxBase, 'золото < 0');
  function wrapCheck() {
    if (st.result && !st.result._chk) {
      st.result._chk = 1;
      const drawn = nugSnap.slice(st.nuggets.length);
      st._nugDrawnValue = drawn.reduce((a, b) => a + b, 0);
      roundEndCheck(st, `${ctxBase} r${st.round} end`, goldBefore, nugBefore);
    }
  }
}

function randomSab(st, q) {
  const c = rnd(q.sab);
  const keys = Object.keys(st.board);
  const [x, y] = rnd([...keys.map((k) => k.split(',').map(Number)), [Math.floor(Math.random() * 14) - 2, Math.floor(Math.random() * 10) - 5]]);
  return { type: 'sab', cardId: c.id, x, y, delay: Math.floor(Math.random() * 12) - 1, target: rnd(st.players).id };
}

// ---------- прогон ----------
const t0 = Date.now();
for (const mode of ['classic', 'deep']) for (let n = 3; n <= 10; n++) for (let g = 0; g < GAMES; g++) {
  try { runGame(n, mode, { remove: g % 3 === 2 }); } catch (e) { fail(`${mode}/${n}`, 'исключение: ' + e.stack.split('\n').slice(0, 3).join(' ')); }
}
console.log(`партии: ${2 * 8 * GAMES}, раунды: ${rounds}, ходов: ${actions}, проверок: ${checks}, ${((Date.now() - t0) / 1000).toFixed(1)} c`);

// ---------- сценарии краевых случаев ----------
const sc = [];
const ok = (cond, label) => { sc.push((cond ? 'ok   ' : 'FAIL ') + label); if (!cond) fails.push('сценарий: ' + label); };
function fresh(n = 4, mode = 'deep') { const st = mkState(n, mode); newGame(st); return st; }
const give = (st, p, t) => { const c = { id: st.nextId++, t }; p.hand.push(c); return c; };
const giveSab = (st, p, t) => { const c = { id: st.nextId++, t }; p.sab.push(c); return c; };
const sabOf = (st) => st.players.find((q) => q.role === 'sab');
const idx = (st, p) => st.players.indexOf(p);
const safe = (f) => { try { return f(); } catch (e) { return 'EXC ' + e.message; } };

for (const t of ['S_DARK', 'S_FORGE', 'S_STEAL', 'S_TRAP', 'S_FALSE', 'S_ROT', 'S_RUST', 'S_DRAFT', 'S_STALL']) {
  // не в свой ход
  let st = fresh(); let s = sabOf(st);
  if (st.turn === idx(st, s)) autoPass(st);
  let c = giveSab(st, s, t);
  const args = t === 'S_TRAP' ? { x: 4, y: 6 } : t === 'S_ROT' ? { x: 0, y: 0 } : t === 'S_STEAL' ? { target: st.players.find((q) => q !== s).id } : {};
  if (t === 'S_ROT') { const p = st.players[st.turn]; p.broken = { pick: false, lamp: false, cart: false }; const cc = give(st, p, 'IH'); play(st, st.turn, { type: 'play', action: 'path', cardId: cc.id, x: 1, y: 0, rot: 0 }); args.x = 1; }
  let e = safe(() => playSab(st, idx(st, s), { cardId: c.id, ...args }, {}));
  ok(!e, `${t}: не в свой ход (${e || 'сыграна'})`);
  // в конце колоды
  st = fresh(); s = sabOf(st); st.deck.length = 0;
  c = giveSab(st, s, t);
  e = safe(() => playSab(st, idx(st, s), { cardId: c.id, x: 4, y: 6, target: st.players.find((q) => q !== s).id }, {}));
  ok(typeof e !== 'string' || !e.startsWith('EXC'), `${t}: пустая колода без исключения (${e || 'сыграна'})`);
  // все игроки без карт кроме одного, конец раунда
  st = fresh(); s = sabOf(st); st.deck.length = 0;
  for (const q of st.players) q.hand = [];
  const last = st.players[st.turn]; give(st, last, 'B_PICK');
  c = giveSab(st, s, t);
  e = safe(() => playSab(st, idx(st, s), { cardId: c.id, x: 4, y: 6, target: st.players.find((q) => q !== s && q.hand.length)?.id }, {}));
  if (st.steal) safe(() => stealPick(st, idx(st, s), {}, {}));
  if (st.phase === 'playing') { const cur = st.players[st.turn]; if (cur.hand.length) safe(() => autoPass(st)); }
  ok(st.phase === 'roundEnd' || st.phase === 'playing' && st.players[st.turn].hand.length, `${t}: последний ход раунда -> ${st.phase}`);
  // после конца раунда сыграть нельзя
  if (st.phase !== 'playing') { const c2 = giveSab(st, s, t); ok(!!playSab(st, idx(st, s), { cardId: c2.id }, {}), `${t}: после конца раунда отказ`); }
}

{ // кража: жертва - текущий игрок, у неё 1 карта, колода опустела до выбора
  const st = fresh(); const s = sabOf(st);
  if (st.turn === idx(st, s)) autoPass(st);
  const v = st.players[st.turn]; v.hand = v.hand.slice(0, 1);
  const c = giveSab(st, s, 'S_STEAL');
  ok(!playSab(st, idx(st, s), { cardId: c.id, target: v.id }, {}), 'кража: заявка');
  st.deck.length = 0;
  safe(() => stealPick(st, idx(st, s), {}, {}));
  ok(st.phase !== 'playing' || st.players[st.turn].hand.length > 0, `кража: ход не завис у игрока без карт (turn ${st.players[st.turn]?.id}, карт ${st.players[st.turn]?.hand.length})`);
  const e = safe(() => autoPass(st));
  ok(!(typeof e === 'string' && e.startsWith('EXC')), 'кража: autoPass без исключения ' + (e || ''));
}
{ // кража: вор исключён до выбора
  const st = fresh(5); const s = sabOf(st); const c = giveSab(st, s, 'S_STEAL');
  playSab(st, idx(st, s), { cardId: c.id, target: st.players.find((q) => q !== s).id }, {});
  removePlayer(st, idx(st, s));
  ok(!st.steal, 'кража: вор вышел - кража снята');
}
{ // заминка: единственный игрок с картами пропускает ход - раунд не должен кончиться
  const st = fresh(4); st.deck.length = 0;
  const a = st.players[st.turn], b = st.players[(st.turn + 1) % 4];
  for (const q of st.players) q.hand = [];
  give(st, a, 'B_PICK'); give(st, b, 'B_LAMP'); give(st, b, 'B_CART');
  b.skip = true;
  autoPass(st);
  ok(st.phase === 'playing' && st.players[st.turn] === b, `заминка: последний игрок с картами всё равно ходит (phase ${st.phase})`);
}
{ // заминка не переходит в следующий раунд
  const st = fresh(4); st.players[0].skip = true; st.players[0].hand = [];
  st.deck.length = 0; for (const q of st.players) q.hand = []; give(st, st.players[st.turn], 'B_PICK');
  autoPass(st);
  if (st.phase === 'roundEnd') nextRound(st);
  ok(!st.players.some((q) => q.skip), 'заминка: флаг снят в новом раунде');
}
{ // гниль: туннель обвалили и положили новый - новый не должен сгнить
  const st = fresh(4); const s = sabOf(st);
  const P = () => { const p = st.players[st.turn]; p.broken = { pick: false, lamp: false, cart: false }; return p; };
  let p = P(); let c = give(st, p, 'IH'); play(st, st.turn, { type: 'play', action: 'path', cardId: c.id, x: 1, y: 0, rot: 0 });
  const r = giveSab(st, s, 'S_ROT'); playSab(st, idx(st, s), { cardId: r.id, x: 1, y: 0, delay: 3 }, {});
  p = P(); c = give(st, p, 'ROCK'); play(st, st.turn, { type: 'play', action: 'rock', cardId: c.id, x: 1, y: 0 });
  p = P(); c = give(st, p, 'X'); play(st, st.turn, { type: 'play', action: 'path', cardId: c.id, x: 1, y: 0, rot: 0 });
  autoPass(st); autoPass(st);
  ok(!!st.board['1,0'] && st.board['1,0'].t === 'X', 'гниль: новая карта на месте сгнившей не обваливается');
}
{ // копия: можно скопировать карту сокровищ и обвал
  const st = fresh(4);
  const P = () => { const p = st.players[st.turn]; p.broken = { pick: false, lamp: false, cart: false }; return p; };
  let p = P(); let c = give(st, p, 'MAP'); play(st, st.turn, { type: 'play', action: 'map', cardId: c.id, x: 10, y: 0 });
  ok((st.recent || []).includes('MAP'), 'копия: карта сокровищ попадает в последние');
  p = P(); c = give(st, p, 'IH'); play(st, st.turn, { type: 'play', action: 'path', cardId: c.id, x: 1, y: 0, rot: 0 });
  p = P(); c = give(st, p, 'ROCK'); play(st, st.turn, { type: 'play', action: 'rock', cardId: c.id, x: 1, y: 0 });
  ok((st.recent || []).includes('ROCK'), 'копия: обвал попадает в последние');
  p = P(); c = give(st, p, 'COPY');
  ok(!copyCard(st, st.turn, { cardId: c.id, pick: 'ROCK' }) && c.t === 'ROCK', 'копия: превратилась в обвал');
  const other = st.players.findIndex((q, i) => i !== st.turn);
  const c2 = give(st, st.players[other], 'COPY');
  ok(!!copyCard(st, other, { cardId: c2.id, pick: 'ROCK' }), 'копия: не в свой ход - отказ');
  ok(!!copyCard(st, st.turn, { cardId: c2.id, pick: 'ROCK' }), 'копия: чужая карта - отказ');
}
{ // портал/осыпь/обыск: базовые и краевые
  const st = fresh(4);
  const P = () => { const p = st.players[st.turn]; p.broken = { pick: false, lamp: false, cart: false }; return p; };
  let p = P(); let c = give(st, p, 'PORTAL'); const v = validPlacements(st.board, 'PORTAL', 'deep')[0];
  ok(!play(st, st.turn, { type: 'play', action: 'path', cardId: c.id, ...v }), 'портал кладётся');
  p = P(); c = give(st, p, 'ROCK');
  ok(!!play(st, st.turn, { type: 'play', action: 'rock', cardId: c.id, x: v.x, y: v.y }), 'портал не обваливается');
  // обыск игрока без карт
  p = P(); c = give(st, p, 'SEARCH'); const tq = st.players.find((q) => q !== p); tq.hand = [];
  const ex = {}; ok(!play(st, st.turn, { type: 'play', action: 'search', cardId: c.id, target: tq.id }, ex) && Array.isArray(ex.reveal.cards) && !ex.reveal.cards.length, 'обыск игрока без карт');
  p = P(); c = give(st, p, 'SEARCH');
  ok(!!play(st, st.turn, { type: 'play', action: 'search', cardId: c.id, target: p.id }, {}), 'обыск себя - отказ');
  // обыск не показывает тайные карты
  const s = sabOf(st); giveSab(st, s, 'S_DARK');
  p = P(); if (p === s) autoPass(st); p = P(); c = give(st, p, 'SEARCH'); const ex2 = {};
  play(st, st.turn, { type: 'play', action: 'search', cardId: c.id, target: s.id }, ex2);
  ok(ex2.reveal && !ex2.reveal.cards.some((t) => CARDS[t].kind === 'sab'), 'обыск: тайные карты не видны');
  // осыпающийся туннель: цикл 2 открыт / 1 обвален
  const st2 = fresh(4);
  const P2 = () => { const q = st2.players[st2.turn]; q.broken = { pick: false, lamp: false, cart: false }; return q; };
  p = P2(); c = give(st2, p, 'CRUMBLE'); const cv = validPlacements(st2.board, 'CRUMBLE', 'deep').find((q) => q.x === 1 && q.y === 0) || validPlacements(st2.board, 'CRUMBLE', 'deep')[0];
  play(st2, st2.turn, { type: 'play', action: 'path', cardId: c.id, ...cv });
  const seq = [];
  for (let i = 0; i < 6; i++) { seq.push(st2.board[key(cv.x, cv.y)].collapsed ? 1 : 0); autoPass(st2); }
  ok(seq.join('') === '001001', 'осыпь: цикл ' + seq.join(''));
}
{ // исключение игрока во время его хода при пустой колоде
  const st = fresh(5); st.deck.length = 0;
  const cur = st.turn;
  for (const q of st.players) q.hand = [];
  give(st, st.players[cur], 'B_PICK'); give(st, st.players[(cur + 2) % 5], 'B_LAMP');
  const e = safe(() => removePlayer(st, cur));
  ok(!(typeof e === 'string') && st.phase === 'playing' && st.players[st.turn].hand.length > 0, `исключение текущего: ход перешёл к игроку с картами (${st.phase})`);
}
{ // тайная карта у того, кто стал искателем в новом раунде, исчезает
  const st = fresh(4); const s = sabOf(st); giveSab(st, s, 'S_DARK');
  st.deck.length = 0; for (const q of st.players) q.hand = []; give(st, st.players[st.turn], 'B_PICK'); autoPass(st);
  nextRound(st);
  ok(st.players.every((q) => !q.sab.length), 'новый раунд: тайные карты сброшены');
}
{ // тайные карты: добор только при доборе обычной карты
  const st = fresh(4); const s = sabOf(st); st.deck.length = 0; s.sab = [];
  for (let i = 0; i < 40 && st.phase === 'playing'; i++) { if (!s.hand.length) give(st, s, 'B_PICK'); while (st.phase === 'playing' && st.players[st.turn] !== s) autoPass(st); autoPass(st); }
  ok(!s.sab.length, `пустая колода: тайные карты не приходят (${s.sab.length})`);
}
{ // после исключения осталось 2 игрока - следующий раунд всё равно начинается
  const st = fresh(3, 'deep');
  const off = st.players.findIndex((q, i) => i !== st.turn);
  removePlayer(st, off);
  st.deck.length = 0; for (const q of st.players) q.hand = []; give(st, st.players[st.turn], 'B_PICK');
  autoPass(st);
  const e = safe(() => nextRound(st));
  ok(!e && st.phase === 'playing' && st.players.some((q) => q.role === 'sab') && st.players.some((q) => q.role === 'dig'), `2 игрока после исключения: новый раунд (${e || st.phase})`);
}
console.log(sc.join('\n'));
if (fails.length) { console.log('\nПРОБЛЕМЫ (' + fails.length + '):\n' + [...new Set(fails)].join('\n')); process.exit(1); }
console.log('\nВсё чисто.');
