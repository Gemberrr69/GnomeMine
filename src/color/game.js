// Colorist: логика партии (чистые функции над состоянием комнаты st).
// Все рисуют загадку, самозванцы её не знают и подстраиваются. Голосование, ночью самозванцы выбивают художника.
// Режимы: classic (классика), canvas (общий холст, по одному штриху по очереди), twins (близнецы), infect (заражение).
import { PACKS, PACK_ORDER, packValid, letterMask, guessMatches } from '../../public/color/prompts.js';

export const W = 1000, H = 680;
export const MODES = ['classic', 'canvas', 'twins', 'infect'];
const NO_KILL = ['canvas', 'twins'];
const ONE_IMP = ['canvas', 'twins', 'infect'];
export const MODE_ROUNDS = 3; // в режимах без ночи
const PROMPT_S = 45, TWINS_PROMPT_S = 60, ROLE_S = 15, REVEAL_S = 5, GUESS_S = 25, GUESSED_S = 4, TURN_S = 10, PEEKS = 3, PEEK_MS = 3000;
export const LIMITS = { strokePts: 600, strokes: 400, points: 12000 };

export const defaultSettings = () => ({
  mode: 'classic', src: 'write', pack: 'life', hint: 'letters', vote: 'most', imp: 0,
  drawTime: 60, voteTime: 45, killTime: 15, laps: 2, lastGuess: false, reveal: false, peek: false, shrink: false, testMode: false,
});
export const minPlayers = (s) => Math.max(s.mode === 'infect' ? 4 : 3, impFor(s, 0) * 2 + 1);
export function impFor(s, n) { if (ONE_IMP.includes(s.mode)) return 1; return s.imp || (n <= 7 ? 1 : 2); }

const now = () => Date.now();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const alive = (p) => p && p.alive !== false && !p.left;
const living = (st) => st.players.filter(alive);
const byId = (st, id) => st.players.find((p) => p.id === id);
function log(st, text, extra = {}) { (st.log ||= []).push({ ts: now(), text, ...extra }); if (st.log.length > 80) st.log.splice(0, st.log.length - 80); }
const setPhase = (st, phase, sec) => { st.phase = phase; st.deadline = sec ? now() + sec * 1000 : null; st.phaseAt = now(); };

export function drawTime(st) { const s = st.settings; return s.shrink ? Math.max(15, s.drawTime - 5 * (st.round || 0)) : s.drawTime; }
export const noKills = (st) => NO_KILL.includes(st.settings.mode);

// ---------- начало партии ----------
export function newGame(st) {
  const s = st.settings;
  st.gameNo = (st.gameNo || 0) + 1;
  Object.assign(st, {
    round: 0, prompts: [], subs: {}, ready: {}, drawings: {}, ballots: {}, picks: {}, history: [], events: [], event: null,
    guesser: null, guessResult: null, winner: null, why: null, report: null, turn: null, shared: [], peeks: {}, infected: {}, zero: null, log: [],
  });
  for (const p of st.players) { p.alive = true; p.role = 'crew'; delete p.left; st.drawings[p.id] = []; }
  if (s.src === 'pack') assignRoles(st);
  else setPhase(st, 'prompt', s.mode === 'twins' ? TWINS_PROMPT_S : PROMPT_S);
}

export function submitPrompt(st, p, m) {
  if (st.phase !== 'prompt') return 'Сейчас не время загадок';
  const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!text) return 'Напиши, что рисовать';
  let twin = '';
  if (st.settings.mode === 'twins') {
    twin = String(m.twin || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!twin || twin.toLowerCase() === text.toLowerCase()) return 'Для близнецов нужна вторая, похожая загадка';
  }
  st.subs[p.id] = { text, twin, cat: String(m.cat || '').slice(0, 20) };
  if (st.players.filter(alive).every((q) => st.subs[q.id])) assignRoles(st);
  return null;
}
export function unseal(st, p) { if (st.phase !== 'prompt') return 'Поздно'; delete st.subs[p.id]; return null; }

function assignRoles(st) {
  const n = st.players.length, k = Math.min(impFor(st.settings, n), Math.max(1, Math.floor((n - 1) / 2)));
  const forced = (st.traitors || []).filter((id) => byId(st, id)).slice(0, k);
  const chosen = [...forced];
  const pool = st.players.filter((p) => !chosen.includes(p.id));
  while (chosen.length < k && pool.length) { // кто был самозванцем в прошлый раз - реже
    const w = pool.map((p) => ((st.lastImp || []).includes(p.id) ? 1 : 4));
    let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0;
    while (i < pool.length - 1 && (r -= w[i]) > 0) i++;
    chosen.push(pool.splice(i, 1)[0].id);
  }
  for (const p of st.players) p.role = chosen.includes(p.id) ? 'imp' : 'crew';
  st.lastImp = chosen; st.zero = chosen[0];
  // очередь загадок: свои (в «Близнецах» без загадок самозванца), добор из набора
  const s = st.settings, twins = s.mode === 'twins';
  const written = shuffle(st.players.filter((p) => st.subs[p.id] && !(twins && p.role === 'imp')).map((p) => ({ text: st.subs[p.id].text, twin: st.subs[p.id].twin, cat: st.subs[p.id].cat, author: p.id })));
  const used = ((st.packUsed ||= {})[s.pack] ||= []);
  let pack = shuffle((PACKS[s.pack] || PACKS.life).map(([text, twin, cat]) => ({ text, twin, cat, author: null })));
  if (pack.every((e) => used.includes(e.text))) used.length = 0;
  pack = [...pack.filter((e) => !used.includes(e.text)), ...pack.filter((e) => used.includes(e.text))];
  const queue = s.src === 'pack' ? pack : written;
  const want = twins ? MODE_ROUNDS : st.players.length;
  while (queue.length < want && pack.length) queue.push(pack.shift());
  st.prompts = queue.map((e) => ({ ...e, twin: e.twin || e.text }));
  st.ready = {};
  setPhase(st, 'role', ROLE_S);
}

export function markReady(st, p) {
  if (st.phase !== 'role') return null;
  st.ready[p.id] = true;
  if (living(st).every((q) => st.ready[q.id])) startDrawing(st);
  return null;
}

export const prompt = (st) => st.prompts[st.round] || st.prompts[st.round % Math.max(1, st.prompts.length)] || { text: 'Кот', twin: 'Собака', cat: 'Животное' };

function startDrawing(st) {
  const e = prompt(st);
  for (const pk of PACK_ORDER) if (PACKS[pk].some((x) => x[0] === e.text)) { const u = ((st.packUsed ||= {})[pk] ||= []); if (!u.includes(e.text)) u.push(e.text); }
  st.events = []; st.suspects = {}; st.peeks = {}; st.ballots = {}; st.picks = {}; st.report = null; st.event = null;
  for (const p of st.players) st.drawings[p.id] = [];
  st.aliveAt = Object.fromEntries(st.players.map((p) => [p.id, alive(p)]));
  if (st.settings.mode === 'canvas') { planTurns(st); if (st.phase !== 'vote') setPhase(st, 'turns', TURN_S); }
  else setPhase(st, 'draw', drawTime(st));
}

// ---------- рисование ----------
const COLOR = /^#[0-9a-f]{6}$/i;
export function cleanStroke(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.p)) return null;
  const pts = s.p.slice(0, LIMITS.strokePts * 2);
  if (pts.length < 2 || pts.length % 2) return null;
  const p = [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = Math.round(+pts[i]), y = Math.round(+pts[i + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    p.push(Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y)));
  }
  return { c: COLOR.test(s.c) ? s.c.toLowerCase() : '#2d2638', w: Math.max(3, Math.min(60, Math.round(+s.w) || 9)), p };
}
// свой рисунок: заменить хвост, начиная со start (так работают и «отменить», и «очистить»)
export function ink(st, p, m) {
  if (st.phase !== 'draw' || !alive(p)) return 'Сейчас рисовать нельзя';
  if (m.round !== st.round || m.game !== st.gameNo) return 'Старый рисунок';
  const d = st.drawings[p.id] ||= [];
  const start = m.start | 0, tail = Array.isArray(m.tail) ? m.tail : [];
  if (start < 0 || start > d.length || start + tail.length > LIMITS.strokes) return 'Слишком много штрихов';
  const clean = tail.map(cleanStroke);
  if (clean.some((x) => !x)) return 'Плохой штрих';
  const total = d.slice(0, start).concat(clean).reduce((a, s) => a + s.p.length / 2, 0);
  if (total > LIMITS.points) return 'Рисунок слишком большой';
  d.length = start; d.push(...clean);
  return null;
}
export function peek(st, p) {
  if (st.phase !== 'draw' || !st.settings.peek || !alive(p)) return 'Подсмотреть нельзя';
  const k = st.peeks[p.id] ||= { used: 0, until: 0 };
  if (k.until > now()) return null;
  if (k.used >= PEEKS) return 'Подсмотры кончились';
  k.used++; k.until = now() + PEEK_MS;
  return null;
}

// общий холст: художники по кругу, самозванец не первый
function planTurns(st) {
  const crew = shuffle(living(st).filter((p) => p.role !== 'imp').map((p) => p.id));
  const rest = shuffle([...living(st).filter((p) => p.role === 'imp').map((p) => p.id), ...crew.slice(1)]);
  const lap = crew.length ? [crew[0], ...rest] : rest;
  st.turn = { order: Array.from({ length: st.settings.laps }, () => lap).flat(), i: 0 };
  st.shared = [];
}
export const drawer = (st) => (st.phase === 'turns' && st.turn ? st.turn.order[st.turn.i] : null);
export function stroke(st, p, m) {
  if (drawer(st) !== p.id) return 'Сейчас рисует другой';
  const s = cleanStroke(m.stroke);
  if (!s) return 'Плохой штрих';
  s.c = inkOf(st, p.id); s.w = 9; s.by = p.id;
  st.shared.push(s); st.drawings[p.id].push(s);
  advanceTurn(st);
  return null;
}
const INKS = ['#2d2638', '#d63b3b', '#2563c9', '#1f9c5b', '#e8741e', '#8b42d6', '#e03c92', '#128c8c', '#8a5528', '#c99a08', '#5b8c18', '#2b3c8f'];
export const inkOf = (st, id) => INKS[Math.max(0, st.players.findIndex((p) => p.id === id)) % INKS.length];
function advanceTurn(st) {
  const t = st.turn;
  t.i++;
  while (t.i < t.order.length && !alive(byId(st, t.order[t.i]))) t.i++;
  setPhase(st, 'turns', TURN_S);
  if (t.i >= t.order.length) startVote(st);
}

// ---------- голосование ----------
function startVote(st) { st.ballots = {}; setPhase(st, 'vote', st.settings.voteTime); }
export function vote(st, p, target) {
  if (st.phase !== 'vote' || !alive(p)) return 'Сейчас не голосуем';
  if (target !== 'skip' && !alive(byId(st, target))) return 'За него голосовать нельзя';
  st.ballots[p.id] = target;
  if (living(st).every((q) => st.ballots[q.id] != null)) resolveVotes(st);
  return null;
}
function resolveVotes(st) {
  const totals = {}; let skips = 0;
  for (const p of living(st)) { const t = st.ballots[p.id]; if (t == null) continue; if (t === 'skip') skips++; else if (alive(byId(st, t))) totals[t] = (totals[t] || 0) + 1; }
  const n = living(st).length;
  let out = null;
  if (st.settings.vote === 'most') {
    let best = null, bc = 0, tie = false;
    for (const [id, c] of Object.entries(totals)) { if (c > bc) { best = id; bc = c; tie = false; } else if (c === bc) tie = true; }
    if (best && !tie && bc > skips && bc >= 2) out = best;
  } else for (const [id, c] of Object.entries(totals)) if (c * 2 > n) out = id;
  const ballots = living(st).map((p) => [p.id, st.ballots[p.id] ?? null]);
  st.report = { totals, skips, missing: living(st).filter((p) => st.ballots[p.id] == null).length, out, rule: st.settings.vote, threshold: Math.floor(n / 2) + 1, ballots };
  if (out && st.settings.reveal) st.report.role = st.settings.mode === 'infect' ? (out === st.zero ? 'zero' : st.infected[out] != null ? 'infected' : 'crew') : byId(st, out).role;
  st.events.push({ kind: 'vote', victim: out, ballots });
  if (out) { log(st, `Голосованием выбывает ${byId(st, out).name}.`); eliminate(st, out, null, 'vote'); }
  else { log(st, st.settings.vote === 'most' ? 'Никто не выбыл: ничья или больше «пропустить».' : 'Никто не выбыл: нет большинства.'); st.event = { victim: null, cause: 'vote' }; setPhase(st, 'reveal', REVEAL_S); }
}

function eliminate(st, id, actor, cause) {
  const p = byId(st, id);
  p.alive = false;
  if (cause === 'kill') st.events.push({ kind: 'kill', victim: id, actor });
  st.winner = winner(st);
  if (st.winner) st.why = cause;
  const s = st.settings;
  if (cause === 'vote' && (s.lastGuess || s.mode === 'canvas') && p.role === 'imp' && (s.mode !== 'infect' || id === st.zero)) st.guesser = id;
  st.event = { victim: id, actor, cause };
  setPhase(st, 'reveal', REVEAL_S);
}
export function winner(st) {
  let crew = 0, imp = 0;
  for (const p of living(st)) (p.role === 'imp' ? imp++ : crew++);
  if (!imp) return 'crew';
  if (st.settings.mode === 'infect') return !alive(byId(st, st.zero)) ? 'crew' : imp > crew ? 'imp' : null;
  return imp >= crew ? 'imp' : null;
}

// последняя догадка разоблачённого самозванца
export function guess(st, p, text) {
  if (st.phase !== 'guess' || st.guesser !== p.id) return 'Сейчас угадываешь не ты';
  resolveGuess(st, String(text || '').slice(0, 80));
  return null;
}
function resolveGuess(st, text) {
  const e = prompt(st);
  const ok = !!text.trim() && guessMatches(text, e.text);
  st.events.push({ kind: 'guess', victim: st.guesser, guess: text, correct: ok });
  st.guessResult = { id: st.guesser, guess: text, correct: ok, prompt: e.text };
  log(st, `${byId(st, st.guesser)?.name || '?'} пытается угадать: «${text || '...'}» - ${ok ? 'верно!' : 'мимо'}.`);
  st.guesser = null;
  if (ok) { st.winner = 'imp'; st.why = 'guess'; }
  setPhase(st, 'guessed', GUESSED_S);
}

// ---------- ночь ----------
export function kill(st, p, target) {
  if (st.phase !== 'kill' || !alive(p) || p.role !== 'imp') return 'Сейчас нельзя';
  const t = byId(st, target);
  if (!alive(t) || t.role === 'imp') return 'Эту цель выбрать нельзя';
  if (st.settings.mode === 'infect') { infect(st, t, p); return null; }
  log(st, `Ночью выбывает ${t.name}.`);
  eliminate(st, t.id, p.id, 'kill');
  return null;
}
function infect(st, t, actor) {
  t.role = 'imp'; st.infected[t.id] = st.round;
  st.events.push({ kind: 'infect', victim: t.id, actor: actor.id });
  st.newInfected = t.id;
  log(st, `Ночью кого-то заразили. Заражённых: ${Object.keys(st.infected).length}.`);
  st.winner = winner(st);
  if (st.winner) { st.why = 'infected'; return finish(st); }
  nextRound(st);
}
const killThisRound = (st) => !noKills(st);

function afterReveal(st) {
  if (st.guesser) { setPhase(st, 'guess', GUESS_S); return; }
  if (st.winner) return finish(st);
  if (killThisRound(st) && st.event?.cause === 'vote') { st.picks = {}; setPhase(st, 'kill', st.settings.killTime); return; }
  nextRound(st);
}
function archive(st) {
  if (st.history.length > st.round) return;
  const e = prompt(st);
  st.history.push({
    round: st.round, prompt: e.text, twin: st.settings.mode === 'twins' ? e.twin : '', cat: e.cat || '', author: e.author,
    mode: st.settings.mode, drawings: JSON.parse(JSON.stringify(st.drawings)), alive: st.aliveAt || {}, events: st.events.slice(),
  });
}
function nextRound(st) {
  archive(st);
  if (noKills(st) && st.round + 1 >= MODE_ROUNDS) { st.winner = 'imp'; st.why = 'survived'; return finish(st); }
  st.round++;
  startDrawing(st);
}
function finish(st) {
  archive(st);
  st.deadline = null; st.phase = 'end'; st.turn = null;
  st.result = { winner: st.winner, why: st.why, roles: Object.fromEntries(st.players.map((p) => [p.id, p.role])), zero: st.zero, infected: { ...st.infected } };
  log(st, st.winner === 'crew' ? 'Художники победили.' : 'Самозванцы победили.', { sys: true });
}

// ---------- таймер ----------
export function timeout(st) {
  switch (st.phase) {
    case 'prompt': return assignRoles(st);
    case 'role': return startDrawing(st);
    case 'draw': return startVote(st);
    case 'turns': { st.turn.i < st.turn.order.length ? advanceTurn(st) : startVote(st); return; }
    case 'vote': return resolveVotes(st);
    case 'reveal': return afterReveal(st);
    case 'guess': return resolveGuess(st, '');
    case 'guessed': st.guesser = null; if (st.winner) return finish(st); return afterReveal(st);
    case 'kill': {
      const imps = living(st).filter((p) => p.role === 'imp'), crew = living(st).filter((p) => p.role !== 'imp');
      if (!imps.length || !crew.length) return nextRound(st);
      const pick = Object.entries(st.picks || {}).find(([a, t]) => imps.some((p) => p.id === a) && crew.some((p) => p.id === t));
      return kill(st, pick ? byId(st, pick[0]) : imps[0], pick ? pick[1] : crew[Math.floor(Math.random() * crew.length)].id);
    }
  }
}
// метка самозванца в ночи (видна напарникам), окончательный выбор - kill
export function killPick(st, p, target) { if (st.phase !== 'kill' || p.role !== 'imp' || !alive(p)) return 'Сейчас нельзя'; st.picks[p.id] = target; return null; }

// игрок ушёл посреди партии
export function removePlayer(st, idx) {
  const p = st.players[idx]; if (!p) return;
  if (st.phase === 'prompt') { st.players.splice(idx, 1); delete st.subs[p.id]; if (st.players.length && st.players.every((q) => st.subs[q.id])) assignRoles(st); return; }
  if (st.phase === 'end') { st.players.splice(idx, 1); return; }
  if (alive(p)) st.events.push({ kind: 'left', victim: p.id });
  p.alive = false; p.left = true;
  delete st.ballots[p.id];
  if (living(st).length < 3 && st.phase !== 'end') { st.winner = winner(st) || 'imp'; st.why = 'left'; return finish(st); }
  const w = winner(st);
  if (w && !['reveal', 'guess', 'guessed'].includes(st.phase)) { st.winner = w; st.why = 'left'; return finish(st); }
  if (st.phase === 'vote' && living(st).every((q) => st.ballots[q.id] != null)) resolveVotes(st);
  if (st.phase === 'turns' && drawer(st) === p.id) advanceTurn(st);
  if (st.phase === 'role' && living(st).every((q) => st.ready[q.id])) startDrawing(st);
}

// ---------- что видит игрок ----------
export function letterStage(st) {
  if (st.phase === 'draw') { const total = drawTime(st) * 1000; return Math.max(0, Math.min(2, Math.floor((1 - Math.max(0, st.deadline - now()) / total) * 3))); }
  if (st.phase === 'turns') return Math.min(2, Math.floor(st.turn.i * 3 / Math.max(1, st.turn.order.length)));
  return 2;
}
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const s = st.settings, ph = st.phase, end = ph === 'end', twins = s.mode === 'twins';
  const spect = me && !alive(me) && ph !== 'lobby';
  const e = st.prompts?.length ? prompt(st) : null;
  const v = {
    type: 'state', now: now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { ...s }, traitors: s.testMode && me && me.id === st.hostId ? st.traitors || [] : undefined,
    phase: ph, round: st.round || 0, game: st.gameNo || 0, rounds: noKills(st) ? MODE_ROUNDS : null, hostId: st.hostId, meId: me ? me.id : null,
    deadline: st.deadline || null, drawTime: drawTime(st),
    players: st.players.map((p) => {
      let role = null;
      if (end) role = p.role;
      else if (!['lobby', 'prompt'].includes(ph) && me) {
        if (p === me) role = twins ? null : p.role; // близнец не знает, что он близнец
        else if (me.role === 'imp' && p.role === 'imp' && !twins && alive(me)) role = 'imp';
      }
      return { id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.virtual ? p.ctrl || 'host' : undefined, alive: alive(p), left: !!p.left, role,
        sent: ph === 'prompt' ? !!st.subs?.[p.id] : undefined, ready: ph === 'role' ? !!st.ready?.[p.id] : undefined, voted: ph === 'vote' ? st.ballots?.[p.id] != null : undefined };
    }),
    chat: (st.chat || []).slice(-40), log: (st.log || []).slice(-40),
  };
  if (!me) return v;
  if (ph === 'prompt') v.mySub = st.subs[me.id] || null;
  if (ph === 'lobby') return v;
  // загадка
  if (e && ph !== 'prompt') {
    const imp = me.role === 'imp' && !spect;
    if (end || spect) { v.prompt = e.text; if (twins) v.twin = e.twin; }
    else if (twins) v.prompt = imp ? e.twin : e.text;
    else if (!imp) v.prompt = e.text;
    if (!twins && s.hint === 'letters') v.letters = letterMask(e.text, letterStage(st));
    if (!twins && s.hint === 'category') v.category = e.cat || 'Что угодно';
    v.blend = !twins && imp && !end; // самозванец: загадки нет, подстраивайся
    if (st.guesser === me.id) v.guessing = true;
  }
  if (ph === 'role') v.ready = !!st.ready[me.id];
  if (ph === 'vote') v.myVote = st.ballots[me.id] ?? null;
  if (ph === 'kill' && me.role === 'imp' && alive(me)) v.picks = st.picks;
  if (['reveal', 'guess', 'guessed', 'kill'].includes(ph)) { v.report = st.report; v.event = st.event; }
  if (st.guesser && ['reveal', 'guess'].includes(ph)) v.guesser = st.guesser;
  if (ph === 'guessed') v.guessResult = st.guessResult;
  if (s.mode === 'infect') { v.infected = Object.keys(st.infected || {}).length; if (st.newInfected === me.id && ph === 'draw' && st.infected[me.id] === st.round - 1) v.infectedNow = true; }
  // рисунки: во время рисования - только свой (и чужие, пока подсматриваешь), потом - все
  if (ph === 'draw') {
    v.peek = s.peek ? { left: PEEKS - (st.peeks[me.id]?.used || 0), until: st.peeks[me.id]?.until || 0 } : null;
    const peeking = (st.peeks[me.id]?.until || 0) > now();
    v.drawings = spect || peeking ? st.drawings : { [me.id]: st.drawings[me.id] || [] };
  } else if (ph !== 'role' && ph !== 'turns') v.drawings = st.drawings;
  if (s.mode === 'canvas' && st.turn && ['turns', 'vote', 'reveal', 'guess', 'guessed'].includes(ph)) { v.shared = st.shared; v.turn = { i: st.turn.i, order: st.turn.order, drawer: drawer(st) }; v.inks = Object.fromEntries(st.players.map((p) => [p.id, inkOf(st, p.id)])); }
  if (end) { v.result = st.result; v.history = st.history; }
  return v;
}

export { PACKS, packValid };
