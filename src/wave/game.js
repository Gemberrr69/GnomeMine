// «Шкала»: вся логика партии (чистые функции над state). Ошибка - строка, успех - null.
import { SCALES, ZONES } from '../../public/wave/scales.js';
export { ZONES };

export const MIN_PLAYERS = 3, MAX_PLAYERS = 10, TEXT_MAX = 80, SIDE_MAX = 30, REVEAL_S = 15;
export const MODES = ['solo', 'coop'], PICKS = ['random', 'pick2', 'custom'], TURNS = [1, 2, 3], TIMERS = [30, 60, 90, 0];
export const RANKS = [[0.8, 'Телепаты'], [0.55, 'Друзья'], [0.3, 'Знакомые'], [0, 'Чужие люди']];
export const defaultSettings = () => ({ mode: 'solo', pick: 'pick2', turns: 2, timer: 60, chat: true });

const now = () => Date.now();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const LIVE = ['pick', 'clue', 'guess', 'reveal'];
const live = (st) => LIVE.includes(st.phase);
const cleanText = (s, n = TEXT_MAX) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const clamp = (v) => Math.max(0, Math.min(100, Math.round(Number(v) * 10) / 10));
function setPhase(st, ph, secs) { st.phase = ph; st.deadline = secs ? now() + secs * 1000 : null; }

export const pointsFor = (d) => (d <= ZONES[0] ? 4 : d <= ZONES[1] ? 3 : d <= ZONES[2] ? 2 : 0);
export const rankFor = (team, max) => RANKS.find(([k]) => (max ? team / max : 0) >= k)[1];
export const active = (st) => st.players.filter((p) => !st.out?.[p.id]);
export const guessers = (st) => active(st).filter((p) => p.id !== st.leader);
const isActive = (st, id) => st.players.some((p) => p.id === id) && !st.out?.[id];

export function newGame(st) {
  const ids = st.players.map((p) => p.id), start = Math.floor(Math.random() * ids.length);
  const lap = ids.slice(start).concat(ids.slice(0, start)); // по кругу от случайного
  st.queue = []; for (let t = 0; t < st.settings.turns; t++) st.queue.push(...lap);
  st.round = -1; st.out = {}; st.scores = Object.fromEntries(ids.map((id) => [id, 0])); st.team = 0; st.history = [];
  st.used = []; st.result = null; st.gameNo = (st.gameNo || 0) + 1;
  nextRound(st);
}

function freshScales(st, n) {
  let pool = SCALES.map((_, i) => i).filter((i) => !st.used.includes(i));
  if (pool.length < n) { st.used = []; pool = SCALES.map((_, i) => i); }
  return shuffle(pool).slice(0, n);
}

function nextRound(st) {
  st.scale = null; st.target = null; st.clue = null; st.guesses = {}; st.ready = {}; st.shared = null; st.last = null;
  do st.round++; while (st.round < st.queue.length && !isActive(st, st.queue[st.round]));
  if (st.round >= st.queue.length || active(st).length < 2) return finish(st);
  st.leader = st.queue[st.round];
  st.offers = freshScales(st, st.settings.pick === 'random' ? 1 : 2);
  st.used.push(...st.offers); // предложенные больше не выпадут
  if (st.settings.pick === 'random') return choose(st, st.offers[0], null);
  setPhase(st, 'pick', 0);
}

function choose(st, idx, custom) {
  if (idx != null) { st.scale = [...SCALES[idx]]; } else st.scale = custom;
  st.target = 2 + Math.floor(Math.random() * 97); // 2..98
  st.offers = null;
  setPhase(st, 'clue', 0);
}

export function pick(st, p, { idx, left, right } = {}) {
  if (st.phase !== 'pick') return 'Сейчас шкалу не выбирают';
  if (!p || p.id !== st.leader) return 'Шкалу выбирает ведущий';
  if (left != null || right != null) {
    if (st.settings.pick !== 'custom') return 'Свои шкалы выключены';
    const l = cleanText(left, SIDE_MAX), r = cleanText(right, SIDE_MAX);
    if (!l || !r) return 'Впиши оба края';
    if (l.toLowerCase() === r.toLowerCase()) return 'Края должны отличаться';
    choose(st, null, [l, r]); return null;
  }
  if (!st.offers.includes(idx)) return 'Нет такой шкалы';
  choose(st, idx, null); return null;
}

export function clue(st, p, { text } = {}) {
  if (st.phase !== 'clue') return 'Сейчас не время подсказки';
  if (!p || p.id !== st.leader) return 'Подсказку даёт ведущий';
  st.clue = cleanText(text) || null;
  st.guesses = {}; st.ready = {};
  if (st.settings.mode === 'coop') st.shared = { v: 50, by: null };
  else for (const q of guessers(st)) st.guesses[q.id] = 50;
  setPhase(st, 'guess', st.settings.timer);
  return null;
}

// сдвинуть стрелку (свою в solo, общую в coop)
export function move(st, p, { v } = {}) {
  if (st.phase !== 'guess') return 'Сейчас не угадывают';
  if (!p || !isActive(st, p.id) || p.id === st.leader) return 'Ведущий не угадывает';
  if (!Number.isFinite(Number(v))) return 'Неверное значение';
  if (st.settings.mode === 'coop') { st.shared = { v: clamp(v), by: p.id }; st.ready = {}; }
  else { st.guesses[p.id] = clamp(v); delete st.ready[p.id]; }
  return null;
}

// готово (solo) / согласен (coop)
export function ready(st, p) {
  if (st.phase !== 'guess') return 'Сейчас не угадывают';
  if (!p || !isActive(st, p.id) || p.id === st.leader) return 'Ведущий не угадывает';
  st.ready[p.id] = true;
  if (guessers(st).every((q) => st.ready[q.id])) reveal(st);
  return null;
}

function reveal(st) {
  const coop = st.settings.mode === 'coop', pts = {};
  let teamPts = 0;
  if (coop) { teamPts = pointsFor(Math.abs(st.shared.v - st.target)); st.team += teamPts; }
  else {
    for (const q of guessers(st)) { pts[q.id] = pointsFor(Math.abs((st.guesses[q.id] ?? 50) - st.target)); st.scores[q.id] += pts[q.id]; }
    pts[st.leader] = Math.max(0, ...Object.values(pts)); st.scores[st.leader] += pts[st.leader];
  }
  st.last = { round: st.round, leader: st.leader, scale: st.scale, clue: st.clue, target: st.target,
    guesses: coop ? null : { ...st.guesses }, shared: coop ? st.shared.v : null, pts: coop ? null : pts, teamPts: coop ? teamPts : null };
  st.history.push(st.last);
  st.ready = {};
  setPhase(st, 'reveal', REVEAL_S);
}

// дальше после вскрытия (ведущий раунда или создатель комнаты)
export function next(st, p, isHost) {
  if (st.phase !== 'reveal') return 'Сейчас нельзя';
  if (!isHost && p?.id !== st.leader) return 'Дальше жмёт ведущий или создатель';
  nextRound(st); return null;
}

function finish(st) {
  const coop = st.settings.mode === 'coop';
  const max = st.history.length * 4;
  let win = [];
  if (!coop) { const best = Math.max(0, ...active(st).map((p) => st.scores[p.id] || 0)); win = active(st).filter((p) => (st.scores[p.id] || 0) === best).map((p) => p.id); }
  st.result = coop ? { coop: true, team: st.team, max, rank: rankFor(st.team, max) } : { coop: false, scores: { ...st.scores }, win };
  st.leader = null; st.offers = null; st.guesses = {}; st.ready = {}; st.shared = null;
  setPhase(st, 'end', 0);
}

// кого ждём
export function pending(st) {
  switch (st.phase) {
    case 'pick': case 'clue': return st.leader ? [st.leader] : [];
    case 'guess': return guessers(st).filter((q) => !st.ready[q.id]).map((q) => q.id);
  }
  return [];
}
// игрок не в сети: ход за него
export function autoAct(st, p) {
  if (!pending(st).includes(p.id)) return;
  if (st.phase === 'pick') return void pick(st, p, { idx: st.offers[0] });
  if (st.phase === 'clue') return void clue(st, p, { text: '' });
  if (st.phase === 'guess') return void ready(st, p);
}
export function timeout(st) {
  if (st.phase === 'guess') reveal(st);
  else if (st.phase === 'reveal') nextRound(st);
}

// игрок ушёл или исключён
export function removePlayer(st, idx) {
  const p = st.players[idx]; if (!p) return;
  if (!live(st)) { st.players.splice(idx, 1); return; }
  if (st.out[p.id]) return;
  st.out[p.id] = 'left';
  if (active(st).length < 2) return finish(st);
  if (p.id === st.leader && st.phase !== 'reveal') return nextRound(st); // раунд ушедшего ведущего пропускаем
  if (st.phase === 'guess') {
    delete st.guesses[p.id]; delete st.ready[p.id];
    if (!guessers(st).length) return nextRound(st);
    if (guessers(st).every((q) => st.ready[q.id])) reveal(st);
  }
}

// что видит игрок
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const ph = st.phase || 'lobby', inGame = live(st) || ph === 'end';
  const amLeader = !!(me && st.leader === me.id && live(st));
  const coop = st.settings.mode === 'coop';
  const host = me && me.id === st.hostId;
  const done = (p) => (ph === 'guess' ? !!st.ready?.[p.id] : false);
  return {
    type: 'state', now: now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { ...st.settings }, phase: ph, hostId: st.hostId, meId: me ? me.id : null, deadline: st.deadline || null,
    gameNo: st.gameNo || 0,
    round: inGame ? st.round : -1, rounds: inGame ? st.queue.length : 0,
    leader: live(st) ? st.leader : null,
    offers: amLeader && ph === 'pick' ? st.offers.map((i) => ({ idx: i, scale: SCALES[i] })) : null,
    scale: live(st) && ph !== 'pick' ? st.scale : null,
    target: amLeader && (ph === 'clue' || ph === 'guess') ? st.target : null, // точку видит только ведущий
    clue: ph === 'guess' || ph === 'reveal' ? st.clue : null,
    myGuess: me && ph === 'guess' && !coop ? st.guesses[me.id] ?? null : null, // чужие стрелки не видны до вскрытия
    shared: coop && ph === 'guess' ? st.shared : null,
    myReady: me && ph === 'guess' ? !!st.ready[me.id] : false,
    last: ph === 'reveal' ? st.last : null,
    history: inGame ? st.history : [],
    scores: inGame ? { ...st.scores } : {}, team: inGame ? st.team : 0,
    out: inGame ? { ...st.out } : {},
    result: st.result || null,
    players: st.players.map((p) => ({ id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.virtual ? p.ctrl || 'host' : undefined, done: done(p) })),
    chat: st.settings.chat === false ? [] : (st.chat || []).slice(-40),
    // тестировщик: точка видна создателю, если ведущий - бот
    puppetTarget: st.settings.testMode && host && live(st) && st.players.find((q) => q.id === st.leader)?.virtual ? st.target : undefined,
  };
}
