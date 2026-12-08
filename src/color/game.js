// Colorist: логика партии (чистые функции над состоянием комнаты st). Правила и тайминги - как в оригинале.
// Все рисуют загадку, самозванцы её не знают и подстраиваются. Голосование, ночью самозванцы выбивают художника.
// Режимы: classic (классика), canvas (общий холст, по одной линии по очереди), twins (близнецы), infect (заражение).
import { PACKS, PACK_ORDER, packValid, letterMask, guessMatches, guessTwinMatches, CATEGORIES } from '../../public/color/prompts.js';
import { buildStory, startingSpeed, realLeft, roundStart, replayPos, SPEEDS, DEFAULT_SPEED } from '../../public/color/story.js';

export const W = 1000, H = 680;
export const MODES = ['classic', 'canvas', 'twins', 'infect'];
const NO_KILL = ['canvas', 'twins'];
const ONE_IMP = ['canvas', 'twins', 'infect'];
export const MODE_ROUNDS = 3; // в режимах без ночи
const PROMPT_S = 45, TWINS_PROMPT_S = 60, ROLE_S = 15, REVEAL_S = 5, GUESS_S = 20, GUESSED_S = 4, TURN_S = 8, PEEKS = 3, PEEK_MS = 3000;
const INTRO_S = 2, RECOUNT_S = 5, CELEBRATE_S = 5, AWARDS_S = 10, MOST_FLOOR = 2, INK_LIMIT = 600000;
export const LIMITS = { strokePts: 1500, strokes: 400, points: 12000 };
export const TIMER_LIMITS = { drawTime: [15, 180], voteTime: [15, 180], killTime: [5, 30] };
export const MAX_IMP = 3, MIN_P = 3, MAX_P = 12;

export const defaultSettings = () => ({
  cap: 12, mode: 'classic', src: 'write', pack: 'everyday', hint: 'letters', vote: 'most',
  imp: 1, impAuto: true, drawTime: 60, drawAuto: true, voteTime: 45, killTime: 15, laps: 2, lapsAuto: true,
  lastGuess: false, reveal: false, peek: false, shrink: false, ghost: false, talk: false, voice: true, testMode: false,
});
export const MORE_RULES = ['vote', 'reveal', 'lastGuess', 'hint', 'ghost', 'shrink', 'peek', 'talk', 'laps'];
export const recImp = (n) => (n <= 7 ? 1 : 2);
export const recDraw = (n) => (n <= 9 ? 60 : 75);
export const recLaps = (n) => (n <= 9 ? 2 : 1);
// настройки, которые подстраиваются под размер группы, пока их не тронули
export function followGroup(st) {
  const s = st.settings, n = st.players.filter((p) => !p.left).length;
  if (s.impAuto) s.imp = recImp(n);
  if (ONE_IMP.includes(s.mode)) s.imp = 1;
  if (s.drawAuto) s.drawTime = recDraw(n);
  if (s.lapsAuto) s.laps = recLaps(n);
}
export const impFor = (s) => (ONE_IMP.includes(s.mode) ? 1 : s.imp);
export const minPlayers = (s) => Math.max(s.mode === 'infect' ? 4 : MIN_P, impFor(s) * 2 + 1);

const now = () => Date.now();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const alive = (p) => !!p && p.alive !== false && !p.left;
const living = (st) => st.players.filter(alive);
const byId = (st, id) => st.players.find((p) => p.id === id);
const ENDING = ['celebrate', 'awards', 'replay', 'end'];
export const isEnding = (ph) => ENDING.includes(ph);
function log(st, text, extra = {}) { (st.log ||= []).push({ ts: now(), text, ...extra }); if (st.log.length > 80) st.log.splice(0, st.log.length - 80); }
const setPhase = (st, phase, sec) => { st.phase = phase; st.deadline = sec ? now() + sec * 1000 : null; st.phaseAt = now(); st.next = null; st.recount = false; st.killPicks = []; };
function intro(st, phase, sec, introSec = INTRO_S) { setPhase(st, 'intro', introSec); st.next = { phase, sec }; }

export function drawTime(st) { const s = st.settings; return s.shrink ? Math.max(TIMER_LIMITS.drawTime[0], s.drawTime - 5 * (st.round || 0)) : s.drawTime; }
export const noKills = (st) => NO_KILL.includes(st.settings.mode);
const killThisRound = (st) => st.settings.mode === 'classic' || st.settings.mode === 'infect';

// ---------- начало партии ----------
export function newGame(st) {
  followGroup(st);
  const s = st.settings;
  st.gameNo = (st.gameNo || 0) + 1;
  st.players = st.players.filter((p) => !p.left);
  Object.assign(st, {
    round: 0, prompts: [], subs: {}, ready: {}, drawings: {}, ballots: {}, picks: {}, killPicks: [], history: [], events: [], event: null,
    guesser: null, guessResult: null, winner: null, why: null, report: null, turn: null, shared: [], live: null, peeks: {}, infected: {}, zero: null,
    newInfected: null, suspects: {}, roundInk: [], inkBytes: 0, finalOnly: false, notice: '', result: null, awards: null, replay: null, afterAwards: null, log: [],
  });
  for (const p of st.players) { p.alive = true; p.role = 'crew'; st.drawings[p.id] = []; }
  if (s.src === 'pack') assignRoles(st);
  else setPhase(st, 'prompt', s.mode === 'twins' ? TWINS_PROMPT_S : PROMPT_S);
}

export function submitPrompt(st, p, m) {
  if (st.phase !== 'prompt' || !alive(p)) return 'Сейчас не время загадок';
  if (st.subs[p.id]) return 'Загадка уже запечатана';
  const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!text) return 'Напиши, что рисовать';
  let twin = '';
  if (st.settings.mode === 'twins') {
    twin = String(m.twin || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!twin || twin.toLowerCase() === text.toLowerCase()) return 'Для близнецов нужна вторая, похожая загадка';
  }
  st.subs[p.id] = { text, twin, cat: CATEGORIES.includes(m.cat) ? m.cat : '' };
  if (st.players.filter(alive).every((q) => st.subs[q.id])) assignRoles(st);
  return null;
}
export function unseal(st, p) { if (st.phase !== 'prompt' || !st.subs[p.id]) return 'Поздно'; delete st.subs[p.id]; return null; }

function assignRoles(st) {
  const k = impFor(st.settings);
  const forced = (st.traitors || []).filter((id) => byId(st, id)).slice(0, k);
  const chosen = [...forced];
  const pool = st.players.filter((p) => !chosen.includes(p.id));
  while (chosen.length < k && pool.length) { // кто был самозванцем в прошлый раз - реже (вес 1 против 4)
    const w = pool.map((p) => ((st.lastImp || []).includes(p.id) ? 1 : 4));
    let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0;
    while (i < pool.length - 1 && (r -= w[i]) > 0) i++;
    chosen.push(pool.splice(i, 1)[0].id);
  }
  for (const p of st.players) p.role = chosen.includes(p.id) ? 'imp' : 'crew';
  st.lastImp = chosen; st.zero = chosen[chosen.length - 1];
  // очередь загадок: свои (в «Близнецах» без загадки близнеца), добор из набора
  const s = st.settings, twins = s.mode === 'twins';
  const written = shuffle(st.players.filter((p) => st.subs[p.id] && !(twins && p.role === 'imp')).map((p) => ({ text: st.subs[p.id].text, twin: st.subs[p.id].twin, cat: st.subs[p.id].cat, author: p.id })));
  const used = ((st.packUsed ||= {})[s.pack] ||= []);
  let pack = shuffle((PACKS[s.pack] || PACKS.everyday).map(([text, twin, cat]) => ({ text, twin, cat, author: null })));
  if (pack.every((e) => used.includes(e.text))) used.length = 0;
  pack = [...pack.filter((e) => !used.includes(e.text)), ...pack.filter((e) => used.includes(e.text))];
  const queue = s.src === 'pack' ? pack : written;
  const want = twins ? MODE_ROUNDS : st.players.length;
  while (queue.length < want && pack.length) queue.push(pack.shift());
  st.prompts = queue.slice(0, Math.max(want, 12)).map((e) => ({ ...e, twin: e.twin || e.text }));
  st.ready = {};
  setPhase(st, 'role', ROLE_S);
}

export function markReady(st, p) {
  if (st.phase !== 'role' || !alive(p)) return null;
  st.ready[p.id] = true;
  if (living(st).every((q) => st.ready[q.id])) introduceDrawing(st);
  return null;
}

export const prompt = (st) => st.prompts[st.round] || st.prompts[st.round % Math.max(1, st.prompts.length)] || { text: 'Кот', twin: 'Собака', cat: 'Животное' };

function introduceDrawing(st) {
  const e = prompt(st);
  for (const pk of PACK_ORDER) if (PACKS[pk].some((x) => x[0] === e.text)) { const u = ((st.packUsed ||= {})[pk] ||= []); if (!u.includes(e.text)) u.push(e.text); break; }
  st.events = []; st.suspects = {}; st.peeks = {}; st.roundInk = []; st.inkBytes = 0; st.finalOnly = false;
  st.aliveAt = Object.fromEntries(st.players.map((p) => [p.id, alive(p)]));
  if (st.settings.mode === 'canvas') { planTurns(st); intro(st, 'turns', TURN_S); }
  else intro(st, 'draw', drawTime(st));
}

// ---------- рисование ----------
const COLOR = /^#[0-9a-f]{6}$/i;
export function cleanStroke(s) {
  if (!s || typeof s !== 'object') return null;
  if (s.k === 'f') { // заливка: точка и цвет, картинку каждый считает сам
    const x = Math.round(+s.x), y = Math.round(+s.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > W || y > H) return null;
    return { k: 'f', x, y, c: COLOR.test(s.c) ? s.c.toLowerCase() : '#3d3547' };
  }
  if (!Array.isArray(s.p)) return null;
  const pts = s.p.slice(0, LIMITS.strokePts * 2);
  if (pts.length < 2 || pts.length % 2) return null;
  const p = [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = Math.round(+pts[i]), y = Math.round(+pts[i + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    p.push(Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y)));
  }
  const out = { c: COLOR.test(s.c) ? s.c.toLowerCase() : '#3d3547', w: Math.max(2, Math.min(60, Math.round(+s.w) || 9)), p };
  if (s.e) out.e = 1; // ластик
  return out;
}
const pointsOf = (d) => d.reduce((a, s) => a + (s.p ? s.p.length / 2 : 50), 0);
function recordInk(st, at, id, start, tail) {
  if (st.finalOnly) return;
  const size = JSON.stringify(tail).length + 30;
  if (st.inkBytes + size > INK_LIMIT) { st.finalOnly = true; st.roundInk = []; st.inkBytes = 0; return; }
  st.roundInk.push([Math.round(at * 100) / 100, id, start, tail]); st.inkBytes += size;
}
// свой рисунок: заменить хвост, начиная со start (так работают и «отменить», и «очистить»)
export function ink(st, p, m) {
  const grace = st.phase === 'intro' && st.next?.phase === 'vote' && now() - st.phaseAt < 1000;
  if ((st.phase !== 'draw' && !grace) || !alive(p)) return 'Сейчас рисовать нельзя';
  if (m.round !== st.round || m.game !== st.gameNo) return 'Старый рисунок';
  const d = st.drawings[p.id] ||= [];
  const start = m.start | 0, tail = Array.isArray(m.tail) ? m.tail : [];
  if (start < 0 || start > d.length || start + tail.length > LIMITS.strokes) return 'Слишком много штрихов';
  const clean = tail.map(cleanStroke);
  if (clean.some((x) => !x)) return 'Плохой штрих';
  if (pointsOf(d.slice(0, start).concat(clean)) > LIMITS.points) return 'Рисунок слишком большой';
  d.length = start; d.push(...clean);
  recordInk(st, st.phase === 'draw' ? (now() - st.phaseAt) / 1000 : drawTime(st), p.id, start, clean);
  return null;
}
// видит ли игрок чужие рисунки во время рисования
export function seesDrawings(st, p) {
  if (!p || !st.settings.peek || !alive(p)) return true;
  return (st.peeks[p.id]?.until || 0) > now();
}
export function peek(st, p) {
  if (st.phase !== 'draw' || !st.settings.peek || !alive(p)) return 'Подсмотреть нельзя';
  const k = st.peeks[p.id] ||= { used: 0, until: 0 };
  if (k.until > now()) return null;
  if (k.used >= PEEKS) return 'Подсмотры кончились';
  k.used++; k.until = now() + PEEK_MS;
  return null;
}
// выбывший тайно отмечает, кого подозревает (видно в повторе, с «подсказками призраков» - в голосовании)
export function suspect(st, p, target) {
  if (!['intro', 'draw', 'turns', 'vote', 'kill'].includes(st.phase) || alive(p) || p.left) return 'Отмечать могут только выбывшие';
  if (target == null) { delete st.suspects[p.id]; return null; }
  if (!alive(byId(st, target))) return 'Этот игрок уже выбыл';
  st.suspects[p.id] = target;
  return null;
}

// общий холст: художники по кругу, самозванец не первый
function planTurns(st) {
  const crew = shuffle(living(st).filter((p) => p.role !== 'imp').map((p) => p.id));
  if (!crew.length) { st.turn = { order: [], i: 0 }; st.shared = []; st.live = null; return; }
  const rest = shuffle([...living(st).filter((p) => p.role === 'imp').map((p) => p.id), ...crew.slice(1)]);
  const lap = [crew[0], ...rest];
  st.turn = { order: Array.from({ length: st.settings.laps }, () => lap).flat(), i: 0 };
  st.shared = []; st.live = null;
}
export const drawer = (st) => (st.phase === 'turns' && st.turn && st.turn.i < st.turn.order.length ? st.turn.order[st.turn.i] : null);
export function stroke(st, p, m) {
  if (drawer(st) !== p.id) return 'Сейчас рисует другой';
  const s = cleanStroke(m.stroke);
  if (!s || s.k) return 'Плохой штрих';
  s.c = inkOf(st, p.id); s.w = 9; s.by = p.id; delete s.e;
  st.shared.push(s); st.drawings[p.id].push(s);
  recordInk(st, st.turn.i * TURN_S + Math.min(TURN_S, (now() - st.phaseAt) / 1000), p.id, st.drawings[p.id].length - 1, [s]);
  advanceTurn(st);
  return null;
}
// линия в процессе: сервер помнит её, чтобы засчитать, если время хода выйдет
export function liveStroke(st, p, pts) {
  if (drawer(st) !== p.id) return null;
  const s = cleanStroke({ p: pts });
  if (!s) return null;
  st.live = { by: p.id, p: s.p };
  return s;
}
const INKS = ['#2d2638', '#d63b3b', '#2563c9', '#1f9c5b', '#e8741e', '#8b42d6', '#e03c92', '#128c8c', '#8a5528', '#c99a08', '#5b8c18', '#2b3c8f'];
export const inkOf = (st, id) => INKS[Math.max(0, st.players.findIndex((p) => p.id === id)) % INKS.length];
function turnTimedOut(st) {
  const d = drawer(st), live = st.live;
  if (d && live && live.by === d && live.p.length >= 4) { stroke(st, byId(st, d), { stroke: { p: live.p } }); return; }
  advanceTurn(st);
}
function advanceTurn(st) {
  const t = st.turn;
  st.live = null;
  t.i++;
  while (t.i < t.order.length && !alive(byId(st, t.order[t.i]))) t.i++;
  // пока холст пуст, первым не рисует самозванец
  if (!st.shared.length && t.i < t.order.length && byId(st, t.order[t.i]).role === 'imp') {
    for (let k = t.i + 1; k < t.order.length; k++) {
      const q = byId(st, t.order[k]);
      if (alive(q) && q.role !== 'imp') { [t.order[t.i], t.order[k]] = [t.order[k], t.order[t.i]]; break; }
    }
  }
  if (t.i >= t.order.length) { st.ballots = {}; st.picks = {}; intro(st, 'vote', st.settings.voteTime); }
  else setPhase(st, 'turns', TURN_S);
}

// ---------- голосование: выбор (засчитается по таймеру) и окончательный голос ----------
const okTarget = (st, t) => t === 'skip' || alive(byId(st, t));
export function vote(st, p, target) {
  if (st.phase !== 'vote' || !alive(p)) return 'Сейчас не голосуем';
  if (!okTarget(st, target)) return 'За него голосовать нельзя';
  if (st.ballots[p.id] === target) return null;
  st.ballots[p.id] = target; delete st.picks[p.id];
  if (living(st).every((q) => st.ballots[q.id] != null)) resolveVotes(st);
  return null;
}
export function pick(st, p, target) {
  if (st.phase !== 'vote' || !alive(p)) return 'Сейчас не голосуем';
  if (target != null && !okTarget(st, target)) return 'За него голосовать нельзя';
  if (st.ballots[p.id] != null) { if (st.ballots[p.id] === target) return null; delete st.ballots[p.id]; }
  if (target == null) delete st.picks[p.id]; else st.picks[p.id] = target;
  return null;
}
export function votesStanding(st) {
  let n = 0;
  for (const p of living(st)) { if (st.ballots[p.id] != null) n++; else if (st.picks[p.id] != null && okTarget(st, st.picks[p.id])) n++; }
  return n;
}
function resolveVotes(st) {
  st.newInfected = null;
  for (const p of living(st)) if (st.ballots[p.id] == null && st.picks[p.id] != null && okTarget(st, st.picks[p.id])) st.ballots[p.id] = st.picks[p.id];
  st.picks = {};
  const totals = {}; let skips = 0, got = 0;
  for (const p of living(st)) { const t = st.ballots[p.id]; if (t == null) continue; if (t === 'skip') { skips++; got++; } else if (alive(byId(st, t))) { totals[t] = (totals[t] || 0) + 1; got++; } }
  const n = living(st).length;
  let out = null;
  if (st.settings.vote === 'most') {
    let best = null, bc = 0, tie = false;
    for (const [id, c] of Object.entries(totals)) { if (c > bc) { best = id; bc = c; tie = false; } else if (c === bc) tie = true; }
    if (best && !tie && bc > skips && bc >= MOST_FLOOR) out = best;
  } else for (const [id, c] of Object.entries(totals)) if (c * 2 > n) out = id;
  const ballots = living(st).filter((p) => st.ballots[p.id] != null).map((p) => [p.id, st.ballots[p.id]]);
  st.report = { totals, skips, missing: n - got, out, rule: st.settings.vote, threshold: Math.floor(n / 2) + 1, floor: MOST_FLOOR, ballots, mode: st.settings.mode };
  if (out && st.settings.reveal) st.report.role = st.settings.mode === 'infect' ? infectRole(st, out) : byId(st, out).role;
  st.events.push({ kind: 'vote', victim: out, report: { ...st.report }, ballots });
  if (out) { log(st, `Голосованием выбывает ${byId(st, out).name}.`); return eliminate(st, out, null, 'vote'); }
  st.notice = st.settings.vote === 'most' ? 'Никто не выбыл: ничья или больше «пропустить».' : 'Никто не выбыл: нет строгого большинства.';
  log(st, st.notice);
  if (!killThisRound(st)) { st.event = { victim: null, actor: null, cause: 'vote' }; setPhase(st, 'reveal', REVEAL_S); return; }
  intro(st, 'kill', st.settings.killTime, RECOUNT_S); st.recount = true;
}
const infectRole = (st, id) => (id === st.zero ? 'zero' : st.infected[id] != null ? 'infected' : 'crew');

function eliminate(st, id, actor, cause) {
  const p = byId(st, id);
  if (cause === 'kill') st.events.push({ kind: 'kill', victim: id, actor });
  p.alive = false;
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

// последняя догадка разоблачённого самозванца (в «Близнецах» - близнеца)
export function guess(st, p, text) {
  if (st.phase !== 'guess' || st.guesser !== p.id) return 'Сейчас угадываешь не ты';
  resolveGuess(st, String(text || '').slice(0, 80));
  return null;
}
function resolveGuess(st, text) {
  const e = prompt(st), clean = text.trim().slice(0, 80);
  const ok = !!clean && (st.settings.mode === 'twins' ? guessTwinMatches(clean, e.text, e.twin) : guessMatches(clean, e.text));
  st.events.push({ kind: 'guess', victim: st.guesser, guess: clean, correct: ok });
  st.guessResult = { id: st.guesser, guess: clean, correct: ok, prompt: e.text };
  log(st, `${byId(st, st.guesser)?.name || '?'} пытается угадать: «${clean || '...'}» - ${ok ? 'верно!' : 'мимо'}.`);
  st.guesser = null;
  if (ok) { st.winner = 'imp'; st.why = 'guess'; }
  setPhase(st, 'guessed', GUESSED_S);
}

// ---------- ночь ----------
export function kill(st, p, target) {
  if (st.phase !== 'kill' || !alive(p) || p.role !== 'imp') return 'Сейчас нельзя';
  const t = byId(st, target);
  if (!alive(t) || t.role !== 'crew') return 'Эту цель выбрать нельзя';
  if (st.settings.mode === 'infect') { infect(st, t, p); return null; }
  log(st, `Ночью выбывает ${t.name}.`);
  eliminate(st, t.id, p.id, 'kill');
  return null;
}
// метка самозванца в ночи (видна напарникам), окончательный выбор - kill
export function killPick(st, p, target) {
  if (st.phase !== 'kill' || p.role !== 'imp' || !alive(p)) return 'Сейчас нельзя';
  if (target != null && (!alive(byId(st, target)) || byId(st, target).role !== 'crew')) return 'Эту цель выбрать нельзя';
  st.killPicks = (st.killPicks || []).filter(([a]) => a !== p.id);
  if (target != null) st.killPicks.push([p.id, target]);
  return null;
}
function infect(st, t, actor) {
  t.role = 'imp'; st.infected[t.id] = st.round;
  st.events.push({ kind: 'infect', victim: t.id, actor: actor.id });
  st.newInfected = t.id;
  st.winner = winner(st);
  if (st.winner) { st.why = 'infected'; archive(st); return beginEnding(st); }
  nextRound(st);
  st.notice = `Кого-то заразили! Заражённых: ${Object.keys(st.infected).length}`;
  log(st, st.notice);
}
function killTimedOut(st) {
  for (const [a, t] of (st.killPicks || []).slice()) if (!kill(st, byId(st, a), t)) return;
  const imps = living(st).filter((p) => p.role === 'imp'), crew = living(st).filter((p) => p.role === 'crew');
  if (!imps.length || !crew.length) return nextRound(st);
  kill(st, imps[0], crew[Math.floor(Math.random() * crew.length)].id);
}

function afterReveal(st) {
  if (st.winner) { archive(st); return beginEnding(st); }
  if (!killThisRound(st)) return nextRound(st);
  if (st.event?.cause === 'vote') return intro(st, 'kill', st.settings.killTime);
  nextRound(st);
}
function archive(st) {
  if (st.history.length > st.round) return;
  const e = prompt(st), s = st.settings, twins = s.mode === 'twins';
  st.history.push({
    round: st.round, prompt: e.text, twin: twins ? e.twin : '', cat: s.hint === 'category' && !twins ? e.cat || 'Что угодно' : '',
    letters: s.hint === 'letters' && !twins ? letterMask(e.text, 2) : '', author: e.author, mode: s.mode,
    drawSeconds: s.mode === 'canvas' ? TURN_S * (st.turn?.order.length || 1) : drawTime(st),
    drawings: JSON.parse(JSON.stringify(st.drawings)), alive: st.aliveAt || {}, ink: st.finalOnly ? [] : st.roundInk.slice(), finalOnly: !!st.finalOnly,
    events: st.events.slice(), suspects: { ...st.suspects },
  });
}
function nextRound(st) {
  archive(st);
  if (noKills(st) && st.round + 1 >= MODE_ROUNDS) { st.winner = 'imp'; st.why = 'survived'; return beginEnding(st); }
  st.round++;
  st.ballots = {}; st.picks = {}; st.notice = '';
  for (const p of st.players) st.drawings[p.id] = [];
  introduceDrawing(st);
}

// ---------- конец партии: празднование, награды, повтор, итоги ----------
function beginEnding(st) {
  st.turn = null; st.guesser = null;
  st.result = { winner: st.winner, why: st.why, roles: Object.fromEntries(st.players.map((p) => [p.id, p.role])), zero: st.zero, infected: { ...st.infected } };
  st.awards = computeAwards(st.history, st.players.map((p) => ({ id: p.id, name: p.name, role: p.role })));
  const story = buildStory(st.history);
  st.replay = { pos: 0, at: now(), speed: startingSpeed(story), paused: false, seek: 0 };
  log(st, st.winner === 'crew' ? 'Художники победили.' : 'Самозванцы победили.', { sys: true });
  setPhase(st, 'celebrate', CELEBRATE_S);
}
function beginReplay(st) {
  if (!isEnding(st.phase)) return;
  const story = buildStory(st.history);
  st.replay = { ...st.replay, pos: 0, at: now(), paused: false, seek: (st.replay?.seek || 0) + 1 };
  setPhase(st, 'replay', 0);
  st.deadline = now() + realLeft(story, 0, st.replay.speed) * 1000 + 300;
}
function replayDeadline(st) {
  const story = buildStory(st.history), r = st.replay;
  st.deadline = r.paused ? null : r.at + realLeft(story, r.pos, r.speed) * 1000 + 300;
}
// управление повтором (только создатель комнаты): replay, skip, pause, speed, round
export function replayControl(st, action, value) {
  if (!isEnding(st.phase)) return 'Сейчас нет повтора';
  if (st.phase === 'celebrate' && (action === 'replay' || action === 'skip') && st.awards?.length) { st.afterAwards = action; setPhase(st, 'awards', AWARDS_S); return null; }
  const story = buildStory(st.history), r = st.replay, t = now();
  const pos = st.phase === 'replay' ? replayPos(story, r, t) : r.pos;
  switch (action) {
    case 'replay': beginReplay(st); break;
    case 'skip': r.pos = story.duration; r.at = t; setPhase(st, 'end', 0); break;
    case 'pause': if (st.phase !== 'replay') break; r.pos = pos; r.at = t; r.paused = !r.paused; replayDeadline(st); break;
    case 'speed': r.pos = pos; r.at = t; r.speed = SPEEDS.includes(+value) ? +value : DEFAULT_SPEED; if (st.phase === 'replay') replayDeadline(st); break;
    case 'round': {
      const i = Math.max(0, Math.min(st.history.length - 1, value | 0));
      r.seek++; r.pos = roundStart(story, i); r.at = t;
      if (st.phase !== 'replay') { st.phase = 'replay'; st.phaseAt = t; }
      replayDeadline(st);
      break;
    }
    default: return 'Неизвестная команда';
  }
  return null;
}

// ---------- таймер ----------
export function timeout(st) {
  switch (st.phase) {
    case 'prompt': return assignRoles(st);
    case 'role': return introduceDrawing(st);
    case 'intro': { const n = st.next; setPhase(st, n.phase, n.sec); if (n.phase === 'turns' && !drawer(st)) advanceTurn(st); return; }
    case 'draw': st.ballots = {}; st.picks = {}; return intro(st, 'vote', st.settings.voteTime);
    case 'turns': return turnTimedOut(st);
    case 'vote': return resolveVotes(st);
    case 'kill': return killTimedOut(st);
    case 'reveal': if (st.guesser) return setPhase(st, 'guess', GUESS_S); return afterReveal(st);
    case 'guess': return resolveGuess(st, '');
    case 'guessed': return afterReveal(st);
    case 'celebrate': if (st.awards?.length) return setPhase(st, 'awards', AWARDS_S); return beginReplay(st);
    case 'awards': if (st.afterAwards === 'skip') { st.phase = 'end'; st.deadline = null; return; } return beginReplay(st);
    case 'replay': { const story = buildStory(st.history); st.replay.pos = story.duration; st.replay.at = now(); setPhase(st, 'end', 0); return; }
  }
}

// ---------- игрок ушёл ----------
export function returnToLobby(st, notice = '') {
  setPhase(st, 'lobby', 0);
  st.players = st.players.filter((p) => !p.left);
  for (const p of st.players) { p.alive = true; delete p.role; }
  st.winner = null; st.turn = null; st.notice = notice;
  followGroup(st);
}
export function removePlayer(st, idx) {
  const p = st.players[idx]; if (!p) return;
  st.notice = `${p.name} покидает группу.`;
  if (st.phase === 'lobby' || st.phase === 'prompt') {
    const wasPrompt = st.phase === 'prompt';
    st.players.splice(idx, 1); delete st.subs?.[p.id];
    followGroup(st);
    if (wasPrompt) {
      if (st.players.length < minPlayers(st.settings)) returnToLobby(st, 'Партия прервана: игроков стало слишком мало.');
      else if (st.players.every((q) => st.subs[q.id])) assignRoles(st);
    }
    return;
  }
  if (isEnding(st.phase)) { p.left = true; return; }
  if (alive(p)) st.events.push({ kind: 'left', victim: p.id });
  p.alive = false; p.left = true;
  delete st.ballots[p.id]; delete st.picks[p.id];
  if (st.phase === 'role') return returnToLobby(st, 'Игрок ушёл до начала рисования. Начните заново, когда группа будет готова.');
  if (st.players.filter((q) => !q.left).length < 3) return returnToLobby(st, 'Партия закончилась: осталось меньше трёх игроков.');
  if (st.phase === 'guess' && st.guesser === p.id) return resolveGuess(st, '');
  if (['reveal', 'guess', 'guessed'].includes(st.phase)) {
    if (st.phase === 'reveal' && st.guesser === p.id) st.guesser = null;
    if (st.why !== 'guess') { st.winner = winner(st); if (st.winner && !st.why) st.why = 'left'; }
    return;
  }
  const w = winner(st);
  if (w) { st.winner = w; st.why = 'left'; archive(st); return beginEnding(st); }
  if (st.phase === 'vote' && living(st).every((q) => st.ballots[q.id] != null)) return resolveVotes(st);
  if (st.phase === 'intro' && st.next?.phase === 'turns') return planTurns(st);
  if (st.phase === 'turns' && drawer(st) === p.id) return advanceTurn(st);
}

// ---------- награды (как в оригинале) ----------
export function computeAwards(history, roster) {
  const mode = history[0]?.mode || '';
  const role = Object.fromEntries(roster.map((p) => [p.id, p.role]));
  const joined = {};
  for (const id in role) if (role[id] === 'imp') joined[id] = 0;
  if (mode === 'infect') history.forEach((h, i) => { for (const e of h.events || []) if (e.kind === 'infect') joined[e.victim] = i + 1; });
  const side = (id, i) => (!(id in role) ? '' : !(id in joined) ? role[id] : i >= joined[id] ? 'imp' : 'crew');
  const received = {}, suspicion = {}, spotted = {}, firstSpot = {}, ghost = {}, faced = {};
  let any = false, order = 0;
  history.forEach((h, i) => {
    for (const e of h.events || []) {
      if (e.kind !== 'vote') continue;
      for (const id in joined) if (i >= joined[id] && (h.alive || {})[id] !== false) faced[id] = true;
      for (const [voter, target] of e.ballots || []) {
        any = true; order++;
        if (target === 'skip' || target == null) continue;
        const ts = side(target, i);
        if (ts === 'imp') received[target] = (received[target] || 0) + 1;
        else if (ts === 'crew') suspicion[target] = (suspicion[target] || 0) + 1;
        if (ts === 'imp' && side(voter, i) === 'crew') { spotted[voter] = (spotted[voter] || 0) + 1; if (!(voter in firstSpot)) firstSpot[voter] = order; }
      }
    }
    for (const [sp, t] of Object.entries(h.suspects || {})) if (side(t, i) === 'imp' && side(sp, i) !== 'imp') ghost[sp] = (ghost[sp] || 0) + 1;
  });
  const seat = (ids) => ids.slice().sort((a, b) => roster.findIndex((p) => p.id === a) - roster.findIndex((p) => p.id === b));
  const name = (id) => roster.find((p) => p.id === id)?.name || '?';
  const awards = [];
  if (any) {
    const bluffers = Object.keys(role).filter((id) => role[id] === 'imp' && (mode !== 'infect' || faced[id]));
    let bluff = null;
    for (const id of bluffers) if (bluff == null || (received[id] || 0) < (received[bluff] || 0)) bluff = id;
    if (bluff != null && bluffers.filter((id) => (received[id] || 0) === (received[bluff] || 0)).length > 1) bluff = null;
    const crewPeak = Math.max(0, ...Object.values(suspicion));
    if (bluff != null && ((received[bluff] || 0) === 0 || (received[bluff] || 0) < crewPeak)) {
      const votes = received[bluff] || 0;
      let detail = votes > 0 ? `Голосов против: ${votes}` : 'ни одного голоса против';
      if (votes > 0) { // кого выгнали вместо него
        outer: for (let i = joined[bluff] || 0; i < history.length; i++) for (const e of history[i].events || []) {
          if (e.kind !== 'vote') continue;
          if (e.victim === bluff) break outer;
          if (e.victim && side(e.victim, i) === 'crew') { detail = `Вместо него выгнали: ${name(e.victim)}`; break outer; }
        }
      }
      awards.push({ title: 'Лучший блеф', id: bluff, ids: [bluff], detail });
    }
    let eye = null;
    for (const id in spotted) if (eye == null || spotted[id] > spotted[eye] || (spotted[id] === spotted[eye] && firstSpot[id] < firstSpot[eye])) eye = id;
    if (eye != null && Object.keys(spotted).filter((id) => spotted[id] === spotted[eye]).length === 1) {
      const foe = mode === 'twins' ? 'Голосов за близнеца' : mode === 'infect' ? 'Голосов за заражённых' : 'Голосов за самозванца';
      awards.push({ title: 'Самый зоркий', id: eye, ids: [eye], detail: `${foe}: ${spotted[eye]}` });
    }
    const innocents = Object.keys(suspicion);
    let top = null;
    for (const id of innocents) if (top == null || suspicion[id] > suspicion[top]) top = id;
    if (top != null && suspicion[top] >= 2) {
      const tied = seat(innocents.filter((id) => suspicion[id] === suspicion[top]));
      if (tied.length === 1) awards.push({ title: mode === 'twins' ? 'Самый подозрительный художник' : 'Самый подозрительный из своих', id: tied[0], ids: tied, detail: `Голосов против: ${suspicion[top]} · был${mode === 'twins' ? ' художником' : ' своим'}` });
    }
  }
  const best = Math.max(0, ...Object.values(ghost));
  if (best > 0) {
    const det = seat(Object.keys(ghost).filter((id) => ghost[id] === best));
    if (det.length === 1) awards.push({ title: 'Призрак-сыщик', id: det[0], ids: det, detail: `Верных подозрений: ${best}` });
  }
  return awards;
}

// ---------- что видит игрок ----------
export function letterStage(st) {
  if (st.phase === 'draw') { const total = drawTime(st) * 1000; return Math.max(0, Math.min(2, Math.floor((1 - Math.max(0, st.deadline - now()) / total) * 3))); }
  if (st.phase === 'turns') return Math.min(2, Math.floor(st.turn.i * 3 / Math.max(1, st.turn.order.length)));
  if (st.phase === 'prompt' || st.phase === 'role') return 0;
  if (st.phase === 'intro') return ['draw', 'turns'].includes(st.next?.phase) ? 0 : 2;
  return 2;
}
// чат: пока рисуют, живые молчат (если не включено «Болтать во время рисования»); выбывшие пишут только выбывшим
export const OPEN_CHAT = ['lobby', 'prompt', 'celebrate', 'awards', 'replay', 'end'];
export function quiet(st) {
  if (st.settings.talk) return false;
  return ['role', 'draw', 'turns'].includes(st.phase) || (st.phase === 'intro' && ['draw', 'turns'].includes(st.next?.phase));
}
export const spectating = (st, p) => !!p && !alive(p) && !OPEN_CHAT.includes(st.phase);

export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const s = st.settings, ph = st.phase, ending = isEnding(ph), twins = s.mode === 'twins';
  const spect = !!me && !alive(me) && ph !== 'lobby' && !ending;
  const e = st.prompts?.length ? prompt(st) : null;
  const playing = !['lobby', 'prompt', 'role'].includes(ph);
  const v = {
    type: 'state', now: now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { ...s }, traitors: s.testMode && me && me.id === st.hostId ? st.traitors || [] : undefined,
    phase: ph, next: st.next?.phase || null, recount: !!st.recount, round: st.round || 0, game: st.gameNo || 0, rounds: noKills(st) ? MODE_ROUNDS : null,
    hostId: st.hostId, meId: me ? me.id : null, deadline: st.deadline || null, phaseAt: st.phaseAt || null, drawTime: drawTime(st), notice: st.notice || '',
    players: st.players.map((p) => {
      let role = null;
      if (ending) role = p.role;
      else if (!['lobby', 'prompt'].includes(ph) && me) {
        if (p === me) role = twins ? null : p.role; // близнец не знает, что он близнец
        else if (me.role === 'imp' && p.role === 'imp' && !twins && alive(me)) role = 'imp';
      }
      return { id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.virtual ? p.ctrl || 'host' : undefined, alive: alive(p), left: !!p.left, role, avv: p.avv || 0, voice: !!p.voice && !!s.voice && !st.isPublic,
        sent: ph === 'prompt' ? !!st.subs?.[p.id] : undefined, ready: ph === 'role' ? !!st.ready?.[p.id] : undefined, voted: ph === 'vote' ? st.ballots?.[p.id] != null : undefined };
    }),
    log: (st.log || []).slice(-40),
  };
  v.chat = (st.chat || []).filter((m) => !m.spect || (me && (spect || (!alive(me) && !ending)))).slice(-40);
  v.quiet = !!me && !spect && quiet(st);
  if (!me) return v;
  if (ph === 'prompt') { v.mySub = st.subs[me.id] || null; v.subCount = Object.keys(st.subs).length; }
  if (ph === 'lobby') return v;
  // загадка
  if (e && ph !== 'prompt') {
    const imp = me.role === 'imp' && !spect && !ending;
    if (ending || spect) { v.prompt = e.text; if (twins) v.twin = e.twin; }
    else if (twins) v.prompt = imp ? e.twin : e.text;
    else if (!imp && st.guesser !== me.id) v.prompt = e.text;
    if (!twins && s.hint === 'letters' && playing) v.letters = letterMask(e.text, letterStage(st));
    if (!twins && s.hint === 'category' && playing) v.category = e.cat || 'Что угодно';
    v.blend = !twins && imp; // самозванец: загадки нет, подстраивайся
    if (st.guesser === me.id && ['reveal', 'guess'].includes(ph)) v.guessing = true;
  }
  if (ph === 'role') v.ready = !!st.ready[me.id];
  if (ph === 'vote') {
    v.myVote = st.ballots[me.id] ?? null; v.myPick = st.picks[me.id] ?? null; v.standing = votesStanding(st);
    if (s.ghost) { const h = {}; for (const [g, t] of Object.entries(st.suspects || {})) if (alive(byId(st, t)) && !alive(byId(st, g))) h[t] = (h[t] || 0) + 1; v.hunch = h; }
  }
  if (ph === 'kill' && me.role === 'imp' && alive(me)) v.picks = Object.fromEntries(st.killPicks || []);
  if (spect && st.suspects?.[me.id]) v.suspect = st.suspects[me.id];
  if (ph === 'reveal') v.event = { ...st.event, me: st.event?.victim === me.id ? 'victim' : st.event?.actor === me.id ? 'killer' : 'observer' };
  if ((ph === 'reveal' && st.event?.cause === 'vote') || (ph === 'intro' && st.recount)) v.report = st.report;
  if (st.guesser && ['reveal', 'guess'].includes(ph)) v.guesser = st.guesser;
  if (ph === 'guessed') v.guessResult = st.guessResult;
  if (s.mode === 'infect' && playing && !ending) { v.infected = Object.keys(st.infected || {}).length; if (st.newInfected === me.id && (ph === 'draw' || (ph === 'intro' && st.next?.phase === 'draw'))) v.infectedNow = true; }
  // рисунки: как в оригинале, видны все и сразу; с правилом «подсмотр» чужие скрыты, пока не подсматриваешь
  if (ph === 'draw' || (ph === 'intro' && st.next?.phase === 'draw')) {
    const pk = st.peeks[me.id];
    v.peek = s.peek && ph === 'draw' ? { left: PEEKS - (pk?.used || 0), until: pk?.until || 0, counts: Object.fromEntries(Object.entries(st.peeks).map(([id, k]) => [id, k.used])) } : null;
    v.drawings = seesDrawings(st, me) ? st.drawings : { [me.id]: st.drawings[me.id] || [] };
  } else if (playing && !ending) v.drawings = st.drawings;
  if (s.mode === 'canvas' && st.turn && playing && !ending) {
    v.shared = st.shared; v.inks = Object.fromEntries(st.players.map((p) => [p.id, inkOf(st, p.id)]));
    if (ph === 'turns' || (ph === 'intro' && st.next?.phase === 'turns')) v.turn = { i: st.turn.i, order: st.turn.order, drawer: drawer(st), laps: s.laps };
    if (ph === 'turns' && st.live) v.live = st.live;
  }
  if (ending) {
    v.result = st.result; v.awards = st.awards; v.replay = st.replay; v.historyN = st.history.length;
    v.authors = st.history.map((h) => byId(st, h.author)?.name || '');
  }
  return v;
}

export { PACKS, packValid };
