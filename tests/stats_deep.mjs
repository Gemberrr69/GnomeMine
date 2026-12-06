// 50 игр через настоящий сервер: боты со стратегиями по роли, сбор статистики
import WebSocket from 'ws';
import { CARDS, validPlacements, goalPos, key, openOf, DIRS, computeReach } from '../public/shared/rules.js';
const GOAL_POS = goalPos('deep');

const PORT = process.env.PORT || 8790;
const BASE = `http://127.0.0.1:${PORT}`;
const N = +process.argv[2] || 3;
const GAMES = +process.argv[3] || 50;
const NAMES = ['Торин', 'Балин', 'Двалин', 'Гимли', 'Оин', 'Глоин', 'Нори', 'Бифур', 'Бофур', 'Бомбур'];
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

const S = {
  games: 0, rounds: 0, winsRound: { dig: 0, sab: 0 }, noGoldNoSab: 0,
  roundTurns: [], deckOut: 0, goldPos: { '-2': 0, '0': 0, '2': 0 }, coalReveals: 0, finderRole: { dig: 0, sab: 0 },
  sabCount: {}, act: {}, // act[role][action]
  breakTarget: { 'dig->dig': 0, 'dig->sab': 0, 'sab->dig': 0, 'sab->sab': 0, self: 0 },
  fixTarget: { self: 0, 'dig->dig': 0, 'dig->sab': 0, 'sab->dig': 0, 'sab->sab': 0 },
  gameWinner: { byRoleCount: {}, players: {} }, gold: { dig: 0, sab: 0 },
  blockedTurns: { dig: 0, sab: 0 }, turnsByRole: { dig: 0, sab: 0 },
};
const bump = (o, k, v = 1) => { o[k] = (o[k] || 0) + v; };
S.deep = { copy: 0, shore: 0, portal: 0, portalNoExit: 0, crumble: 0, sab: {}, sabDrawn: 0, trapHits: 0, forgeOk: 0, forgeFail: 0, forgedPlaced: 0, steals: 0, darkCleared: 0 };

const r = await (await fetch(BASE + '/api/rooms', { method: 'POST', body: JSON.stringify({ name: `Стат ${N}`, isPublic: false, maxPlayers: N }) })).json();

// ---------- стратегия ----------
function goalTarget(st, mem) {
  const hidden = GOAL_POS.filter(([x, y]) => st.board[key(x, y)]?.hidden);
  const peekGold = Object.entries(st.peeks).find(([, v]) => v === 'gold');
  if (peekGold) return { gold: peekGold[0].split(',').map(Number), known: true };
  const notCoal = hidden.filter(([x, y]) => st.peeks[key(x, y)] !== 'coal');
  if (!notCoal.length) return { gold: GOAL_POS[1], known: false };
  // гном предпочитает центр, если не знает
  const mid = notCoal.find(([, y]) => y === 0);
  return { gold: mid || notCoal[0], known: false, cand: notCoal };
}
const dist = (x, y, [gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y);

function frontScore(st, t, v, target) {
  // насколько ход продвигает туннель к цели: ближайший открытый выход карты
  const open = openOf(t, v.rot);
  let best = 99;
  for (const d of DIRS) if (open & d.b) best = Math.min(best, dist(v.x + d.dx, v.y + d.dy, target));
  return best;
}

function decide(st, bot) {
  const me = st.players.find((p) => p.id === st.meId);
  const role = me.role;
  const blocked = Object.values(me.broken).some(Boolean);
  const hand = st.hand;
  const others = st.players.filter((p) => p.id !== st.meId);
  const tgt = goalTarget(st, bot);
  const susp = bot.susp; // id -> очки подозрения
  const byKind = (k) => hand.filter((c) => CARDS[c.t].kind === k);
  const sorted = (arr, f) => [...arr].sort((a, b) => f(a) - f(b));

  if (role === 'dig') {
    // 1) починить себя
    if (blocked) for (const c of byKind('fix')) { const tool = CARDS[c.t].tools.find((t) => me.broken[t]); if (tool) return { a: 'fix', msg: { type: 'play', action: 'tool', cardId: c.id, target: me.id, tool }, target: me.id }; }
    // 2) туннель к цели
    if (!blocked) {
      let best = null;
      for (const c of hand) {
        const d = CARDS[c.t]; if (d.kind !== 'path' || (!d.conn && !d.portal)) continue;
        for (const v of validPlacements(st.board, c.t)) {
          const sc = frontScore(st, c.t, v, tgt.gold) - (v.x >= 1 ? 0.2 * v.x : 0) + Math.random() * 0.3;
          if (!best || sc < best.sc) best = { sc, c, v };
        }
      }
      const curFront = Math.min(...Object.keys(st.board).filter((k) => !st.board[k].hidden && st.board[k].t !== 'START').map((k) => { const [x, y] = k.split(',').map(Number); return dist(x, y, tgt.gold); }), dist(0, 0, tgt.gold));
      if (best && best.sc <= curFront + 0.5) return { a: 'path', msg: { type: 'play', action: 'path', cardId: best.c.id, ...best.v } };
    }
    // 3) карта, если золото неизвестно
    if (!tgt.known) for (const c of byKind('map')) { const g = GOAL_POS.find(([x, y]) => st.board[key(x, y)]?.hidden && !st.peeks[key(x, y)]); if (g) return { a: 'map', msg: { type: 'play', action: 'map', cardId: c.id, x: g[0], y: g[1] } }; }
    // 4) починить другу (не подозрительному)
    for (const c of byKind('fix')) for (const p of sorted(others, (p) => susp[p.id] || 0)) {
      if ((susp[p.id] || 0) >= 2) continue;
      const tool = CARDS[c.t].tools.find((t) => p.broken[t]); if (tool) return { a: 'fix', msg: { type: 'play', action: 'tool', cardId: c.id, target: p.id, tool }, target: p.id };
    }
    // 5) сломать подозреваемому
    for (const c of byKind('break')) { const p = sorted(others, (p) => -(susp[p.id] || 0))[0]; if (p && (susp[p.id] || 0) >= 2 && !p.broken[CARDS[c.t].tools[0]]) return { a: 'break', msg: { type: 'play', action: 'tool', cardId: c.id, target: p.id }, target: p.id }; }
    // 6) обвал по тупику рядом с путём
    for (const c of byKind('rock')) { const k = Object.keys(st.board).find((k) => CARDS[st.board[k].t]?.kind === 'path' && !CARDS[st.board[k].t].conn && true); if (k) { const [x, y] = k.split(',').map(Number); return { a: 'rock', msg: { type: 'play', action: 'rock', cardId: c.id, x, y } }; } }
    // 7) пас худшей картой (тупик/обвал/поломка)
    const junk = hand.find((c) => CARDS[c.t].kind === 'path' && !CARDS[c.t].conn) || hand.find((c) => CARDS[c.t].kind === 'break') || hand.find((c) => CARDS[c.t].kind === 'rock') || hand[0];
    return { a: 'pass', msg: { type: 'discard', cardId: junk.id } };
  }

  // ---- вредитель ----
  const hideChance = 0.25;
  const frontDist = (() => { let m = 99; for (const k of Object.keys(st.board)) { const c = st.board[k]; if (c.hidden || CARDS[c.t].kind !== 'path') continue; const [x, y] = k.split(',').map(Number); m = Math.min(m, Math.min(...GOAL_POS.map((g) => dist(x, y, g)))); } return m; })();
  const danger = frontDist <= 3;
  // карта - узнать золото
  if (!tgt.known && !danger) for (const c of byKind('map')) { const g = GOAL_POS.find(([x, y]) => st.board[key(x, y)]?.hidden && !st.peeks[key(x, y)]); if (g && Math.random() < 0.6) return { a: 'map', msg: { type: 'play', action: 'map', cardId: c.id, x: g[0], y: g[1] } }; }
  // обвал у самого близкого к золоту края, если опасно
  if (danger) for (const c of byKind('rock')) {
    let best = null;
    for (const k of Object.keys(st.board)) { const cell = st.board[k]; if (cell.hidden || CARDS[cell.t].kind !== 'path') continue; const [x, y] = k.split(',').map(Number); const d = dist(x, y, tgt.gold); if (!best || d < best.d) best = { d, x, y }; }
    if (best) return { a: 'rock', msg: { type: 'play', action: 'rock', cardId: c.id, x: best.x, y: best.y } };
  }
  // тупик на фронт
  if (!blocked && (danger || Math.random() > hideChance)) {
    let best = null;
    for (const c of hand) {
      const d = CARDS[c.t]; if (d.kind !== 'path') continue;
      for (const v of validPlacements(st.board, c.t)) {
        const near = frontScore(st, c.t, v, tgt.gold);
        const sc = d.conn ? 50 + -near * 0 + (near > dist(v.x, v.y, tgt.gold) ? -5 : 5) : dist(v.x, v.y, tgt.gold);
        if (!d.conn || near > dist(v.x, v.y, tgt.gold)) { if (!best || sc < best.sc) best = { sc, c, v, dead: !d.conn }; }
      }
    }
    if (best && best.dead) return { a: 'dead', msg: { type: 'play', action: 'path', cardId: best.c.id, ...best.v } };
  }
  // сломать самому полезному (не подозревающему меня) игроку
  for (const c of byKind('break')) {
    const tool = CARDS[c.t].tools[0];
    const cand = others.filter((p) => !p.broken[tool]);
    if (cand.length && (Math.random() > hideChance || danger)) { const p = sorted(cand, (p) => (bot.trust[p.id] || 0))[0]; return { a: 'break', msg: { type: 'play', action: 'tool', cardId: c.id, target: p.id }, target: p.id }; }
  }
  // себя починить
  if (blocked) for (const c of byKind('fix')) { const tool = CARDS[c.t].tools.find((t) => me.broken[t]); if (tool) return { a: 'fix', msg: { type: 'play', action: 'tool', cardId: c.id, target: me.id, tool }, target: me.id }; }
  // маскировка: обычный ход «как гном», но в сторону угля
  if (!blocked && Math.random() < 0.5) {
    const decoy = GOAL_POS.find(([x, y]) => st.peeks[key(x, y)] === 'coal') || rnd(GOAL_POS);
    for (const c of hand) { const d = CARDS[c.t]; if (d.kind !== 'path' || !d.conn) continue; const v = sorted(validPlacements(st.board, c.t), (v) => frontScore(st, c.t, v, decoy))[0]; if (v) return { a: 'hidePath', msg: { type: 'play', action: 'path', cardId: c.id, ...v } }; }
  }
  const junk = hand.find((c) => CARDS[c.t].kind === 'fix') || hand.find((c) => CARDS[c.t].kind === 'path' && CARDS[c.t].conn) || hand[0];
  return { a: 'pass', msg: { type: 'discard', cardId: junk.id } };
}

// ---------- клиенты ----------
const bots = [];
function mkBot(i) {
  return new Promise((res) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/rooms/${r.code}/ws`);
    const b = { ws, i, st: null, susp: {}, trust: {}, recentDead: new Set(), pend: [], lastTurnKey: null };
    ws.on('open', () => { ws.send(JSON.stringify({ type: 'join', token: `stat${N}-${i}`, name: NAMES[i], key: r.invite })); setTimeout(() => res(b), 200); });
    ws.on('message', (d) => { const s = String(d); if (s === 'pong') return; const m = JSON.parse(s);
      if (m.type === 'toast') { if (/Подлог сработал/.test(m.text)) S.deep.forgeOk++; if (/Подлог не сработал/.test(m.text)) S.deep.forgeFail++; if (/украдена/.test(m.text)) S.deep.steals++; }
      if (m.type === 'state') {
        if (m.stealOffer && !b.picking) { b.picking = true; const c = m.stealOffer.cards.find((x) => CARDS[x.t].kind === 'path') || m.stealOffer.cards[0]; ws.send(JSON.stringify({ type: 'stealPick', cardId: c?.id })); setTimeout(() => (b.picking = false), 500); }
        for (const [id, eff] of Object.entries(b.pend || {})) if (!(m.sabHand || []).some((x) => x.id === +id)) { bump(S.deep.sab, eff); delete b.pend[id]; }
        const nSab = (m.sabHand || []).length; if (nSab > (b.lastSab || 0)) S.deep.sabDrawn += nSab - (b.lastSab || 0); b.lastSab = nSab;
        if (b === bots[0]) for (const l of m.log) { for (const f of ['rust', 'draft', 'stall', 'rotfall']) if (l[f] && !seenTrap.has(f + l.ts + l.text)) { seenTrap.add(f + l.ts + l.text); S.deep['ev_' + f] = (S.deep['ev_' + f] || 0) + 1; } if (l.trap && !seenTrap.has(l.ts + l.text)) { seenTrap.add(l.ts + l.text); S.deep.trapHits++; } if (/разогнал тьму/.test(l.text) && !seenTrap.has(l.ts + l.text)) { seenTrap.add(l.ts + l.text); S.deep.darkCleared++; } }
        if (b === bots[0] && m.history?.length) for (const h of m.history) if (h.forged && !seenTrap.has('f' + h.n + ':' + m.round + ':' + S.games)) { seenTrap.add('f' + h.n + ':' + m.round + ':' + S.games); S.deep.forgedPlaced++; }
      }
      if (m.type === 'state') onState(b, m); else if (m.type === 'error') { b.err = m.text; S.errors = (S.errors || 0) + 1; S.errTexts ||= {}; bump(S.errTexts, m.text); b.waiting = 0; if (Date.now() - (b.sabAt || 0) < 400) { bump(S, 'sabErrors'); bump(S, 'E:' + m.text); b.pend = {}; return; } if (b.st?.turn === b.st?.meId && b.st.hand[0]) { roundLog.pop(); b.ws.send(JSON.stringify({ type: 'discard', cardId: b.st.hand[0].id })); } } });
    bots.push(b);
  });
}

let roundLog = []; const seenTrap = new Set(); // события текущего раунда
let turns = 0, roundKey = null, finished = null;
function onState(b, m) {
  if (m.turn !== m.meId || m.phase !== 'playing') b.waiting = 0;
  const prevLogLen = b.st ? b.st.log.length : 0;
  b.st = m;
  // подозрения по журналу (каждый бот анализирует сам)
  for (const l of m.log.slice(-5)) {
    const mm = l.text.match(/^(.+) ломает .+ игроку (.+)\.$/);
    if (mm && l.ts !== b.lastSeenTs) {
      const actor = m.players.find((p) => p.name === mm[1]), tgt = m.players.find((p) => p.name === mm[2]);
      if (actor && tgt && tgt.id === m.meId) bump(b.susp, actor.id, 2);
      else if (actor && tgt && (b.trust[tgt.id] || 0) > 0) bump(b.susp, actor.id, 1);
    }
    const fx = l.text.match(/^(.+) чинит .+ игроку (.+)\.$/);
    if (fx && l.ts !== b.lastSeenTs) { const tgt = m.players.find((p) => p.name === fx[2]); if (tgt && tgt.id === m.meId) { const a = m.players.find((p) => p.name === fx[1]); if (a) bump(b.trust, a.id, 1); } }
  }
  b.lastSeenTs = m.log.at(-1)?.ts;
  if (m.phase === 'playing' && m.turn === m.meId) {
    const tk = m.round + ':' + m.log.length + ':' + m.deck + ':' + m.hand.length;
    if (b.lastTurnKey === tk) return;
    b.lastTurnKey = tk;
    setImmediate(() => act(b));
  }
  if (b === bots[0]) host(m);
}

function sabTurn(b, st, me) {
  // тайные карты вредителя - в начале своего хода
  for (const c of [...(st.sabHand || [])]) {
    const eff = CARDS[c.t].eff;
    const front = Object.keys(st.board).map((k) => k.split(',').map(Number));
    const fd = Math.min(...front.map(([x, y]) => Math.min(...GOAL_POS.map(([gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y)))));
    if (eff === 'dark' && fd <= 4) { b.ws.send(JSON.stringify({ type: 'sab', cardId: c.id })); b.pend = { ...(b.pend || {}), [c.id]: 'dark' }; b.sabAt = Date.now(); }
    else if (eff === 'forge') { b.ws.send(JSON.stringify({ type: 'sab', cardId: c.id })); b.pend = { ...(b.pend || {}), [c.id]: 'forge' }; b.sabAt = Date.now(); }
    else if (eff === 'steal' && st.deck > 0) { const t = rnd(st.players.filter((p) => p.id !== me.id)); b.ws.send(JSON.stringify({ type: 'sab', cardId: c.id, target: t.id })); b.pend = { ...(b.pend || {}), [c.id]: 'steal' }; b.sabAt = Date.now(); }
    else if (['false', 'rust', 'draft', 'stall'].includes(eff)) { b.ws.send(JSON.stringify({ type: 'sab', cardId: c.id })); b.pend = { ...(b.pend || {}), [c.id]: eff }; b.sabAt = Date.now(); }
    else if (eff === 'rot') {
      let best = null;
      for (const [k, cell] of Object.entries(st.board)) { if (cell.hidden || CARDS[cell.t].kind !== 'path') continue; const [x, y] = k.split(',').map(Number); const g = Math.min(...GOAL_POS.map(([gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y))); if (!best || g < best.g) best = { x, y, g }; }
      if (best) { b.ws.send(JSON.stringify({ type: 'sab', cardId: c.id, x: best.x, y: best.y, delay: 1 })); b.pend = { ...(b.pend || {}), [c.id]: eff }; b.sabAt = Date.now(); }
    }
    else if (eff === 'trap') {
      let best = null;
      for (let x = -2; x <= 10; x++) for (let y = -6; y <= 6; y++) {
        let clear = true, near = 99;
        for (const [cx, cy] of front) { const ch = Math.max(Math.abs(cx - x), Math.abs(cy - y)); if (ch <= 2) { clear = false; break; } near = Math.min(near, ch); }
        if (!clear || near > 3) continue;
        const g = Math.min(...GOAL_POS.map(([gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y)));
        if (!best || g < best.g) best = { x, y, g };
      }
      if (best) { b.ws.send(JSON.stringify({ type: 'sab', cardId: c.id, x: best.x, y: best.y })); b.pend = { ...(b.pend || {}), [c.id]: 'trap' }; b.sabAt = Date.now(); }
    }
  }
}

function act(b) {
  const st = b.st;
  if (!st || st.phase !== 'playing' || st.turn !== st.meId) return;
  if (b.waiting && Date.now() - b.waiting < 2500) return;
  b.waiting = Date.now();
  const me = st.players.find((p) => p.id === st.meId);
  if (me.role === 'sab') sabTurn(b, st, me);
  // копия: превратить в полезную карту (ход не тратит)
  for (const c of st.hand) if (CARDS[c.t].kind === 'copy') {
    const pick = (st.recent || []).find((t) => (me.role === 'dig' ? CARDS[t].kind === 'path' && CARDS[t].conn : CARDS[t].kind === 'break' || (CARDS[t].kind === 'path' && !CARDS[t].conn))) || (st.recent || [])[0];
    if (pick) { b.ws.send(JSON.stringify({ type: 'copy', cardId: c.id, pick })); c.t = pick; S.deep.copy++; }
  }
  // искатель: расчистить тупик рядом с путём / бур / обыск
  if (me.role === 'dig') {
    const send = (msg, a) => { S.deep[a] = (S.deep[a] || 0) + 1; S.turnsByRole[me.role]++; turns++; roundLog.push({ role: me.role, a, actor: me.id }); b.ws.send(JSON.stringify(msg)); };
    const pf = st.hand.find((c) => CARDS[c.t].kind === 'fix' && CARDS[c.t].tools.includes('pick') && !me.broken.pick);
    const dead = Object.entries(st.board).filter(([, c]) => !c.hidden && ['dX', 'dTV', 'dTH', 'dIV', 'dIH', 'dLA', 'dLB'].includes(c.t));
    if (false && pf && dead.length) { const [x, y] = dead[0][0].split(',').map(Number); return send({ type: 'play', action: 'unblock', cardId: pf.id, x, y }, 'unblock'); }
    const dr = st.hand.find((c) => c.t === 'DRILL');
    if (dr && dead.length) { const [x, y] = dead[0][0].split(',').map(Number); return send({ type: 'play', action: 'drill', cardId: dr.id, x, y, pick: 'X', rot: 0 }, 'drill'); }
    const se = st.hand.find((c) => c.t === 'SEARCH');
    if (se && Math.random() < 0.5) { const t = rnd(st.players.filter((p) => p.id !== me.id)); return send({ type: 'play', action: 'search', cardId: se.id, target: t.id }, 'search'); }
  }
  // укрепить осыпающийся туннель
  if (me.role === 'dig') {
    const cr = Object.entries(st.board).find(([, c]) => c.t === 'CRUMBLE' && !c.fixed);
    const fx = st.hand.find((c) => CARDS[c.t].kind === 'fix' && CARDS[c.t].tools.includes('cart'));
    if (cr && fx && Math.random() < 0.6) {
      const [x, y] = cr[0].split(',').map(Number);
      S.deep.shore++; S.turnsByRole[me.role]++; turns++;
      roundLog.push({ role: me.role, a: 'shore', actor: me.id });
      return b.ws.send(JSON.stringify({ type: 'play', action: 'shore', cardId: fx.id, x, y }));
    }
  }
  let d;
  try { d = decide(st, b); } catch (e) { console.error(e); d = { a: 'pass', msg: { type: 'discard', cardId: st.hand[0].id } }; }
  const blocked = Object.values(me.broken).some(Boolean);
  S.turnsByRole[me.role]++; if (blocked) S.blockedTurns[me.role]++;
  const ct = st.hand.find((c) => c.id === d.msg.cardId)?.t;
  if (d.msg.action === 'path' && ct === 'PORTAL') S.deep.portal++;
  if (d.msg.action === 'path' && ct === 'CRUMBLE') S.deep.crumble++;
  roundLog.push({ role: me.role, a: d.a, actor: me.id, target: d.target, card: ct });
  turns++;
  b.ws.send(JSON.stringify(d.msg));
}

let resolveAll;
const done = new Promise((r) => (resolveAll = r));
let handledPhase = null;
function host(m) {
  const tag = m.phase + ':' + m.round + ':' + S.games;
  if (handledPhase === tag) return;
  if (m.phase === 'roundEnd' || m.phase === 'gameEnd') {
    handledPhase = tag;
    const res = m.result;
    S.rounds++; S.winsRound[res.winner]++;
    const sabs = Object.values(res.roles).filter((x) => x === 'sab').length;
    bump(S.sabCount, sabs);
    S.roundTurns.push(turns); turns = 0;
    if (res.winner === 'sab') S.deckOut++;
    if (res.finder) S.finderRole[res.roles[res.finder]]++;
    for (const [x, y] of GOAL_POS) { const c = m.board[key(x, y)]; if (c.t === 'GOLD') bump(S.goldPos, String(y)); }
    for (const e of roundLog) {
      S.act[e.role] ||= {}; bump(S.act[e.role], e.a);
      if (e.a === 'break') { const tr = res.roles[e.target]; bump(S.breakTarget, `${e.role}->${tr}`); }
      if (e.a === 'fix') { if (e.target === e.actor) S.fixTarget.self++; else bump(S.fixTarget, `${e.role}->${res.roles[e.target]}`); }
    }
    for (const [pid, g] of Object.entries(res.gains)) S.gold[res.roles[pid]] += g;
    roundLog = [];
    for (const b of bots) { b.susp = {}; b.recentDead = new Set(); }
    if (m.phase === 'roundEnd') setTimeout(() => bots[0].ws.send(JSON.stringify({ type: 'nextRound' })), 5);
    else {
      S.games++;
      const best = Math.max(...m.players.map((p) => p.gold));
      const w = m.players.filter((p) => p.gold === best);
      for (const p of w) bump(S.gameWinner.players, p.name);
      bump(S.gameWinner.byRoleCount, w.length > 1 ? 'ничья' : 'один победитель');
      if (S.games % 10 === 0) console.error(`[${N}] игр: ${S.games}`);
      if (S.games >= GAMES) return resolveAll();
      setTimeout(() => { bots[0].ws.send(JSON.stringify({ type: 'toLobby' })); setTimeout(() => bots[0].ws.send(JSON.stringify({ type: 'start' })), 60); }, 20);
    }
  }
}

for (let i = 0; i < N; i++) await mkBot(i);
bots[0].ws.send(JSON.stringify({ type: 'settings', mode: 'deep', turnTime: 0 }));
await new Promise((r) => setTimeout(r, 200));
bots[0].ws.send(JSON.stringify({ type: 'start' }));
const timer = setInterval(() => { // защита от зависаний
  const st = bots[0].st; if (!st || st.phase !== 'playing') return;
  const b = bots.find((x) => x.st?.meId === st.turn); if (b) { b.lastTurnKey = null; act(b); }
}, 3000);
await done;
clearInterval(timer);
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
S.avgTurnsPerRound = avg(S.roundTurns); delete S.roundTurns;
console.log(JSON.stringify({ players: N, ...S }, null, 1));
process.exit(0);
