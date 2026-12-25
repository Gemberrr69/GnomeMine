// «Шпион»: вся логика партии (чистые функции над state). Ошибка - строка, успех - null.
import { wordList, rolesOf, DEAL } from '../../public/spy/words.js';

export const MIN_PLAYERS = 3, MAX_PLAYERS = 10, EXTRA_MIN = 7;
export const CALL_S = 20, VOTE_S = 60, LAST_S = 40, TEXT_MAX = 160;
export const SETS = ['classic', 'plus'], ASK_MODES = ['voice', 'text'], WRONG = ['spy', 'out'];
export const defaultSettings = () => ({ set: 'classic', themes: ['places', 'food', 'animals'], ask: 'voice', chat: true, wrong: 'spy', extra: false });

const now = () => Date.now();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const LIVE = ['ask', 'answer', 'call', 'vote', 'last'];
const live = (st) => LIVE.includes(st.phase);
const isAlive = (st, id) => st.players.some((p) => p.id === id) && !st.out?.[id];
export const alive = (st) => st.players.filter((p) => !st.out?.[p.id]);
const spiesAlive = (st) => st.spies.filter((id) => isAlive(st, id));
const cleanText = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
function setPhase(st, ph, secs) { st.phase = ph; st.deadline = secs ? now() + secs * 1000 : null; }

export function newGame(st) {
  const ps = st.players;
  // из набора на партию берётся DEAL случайных слов (в порядке набора)
  const pool = wordList(st.settings), keep = new Set(shuffle(pool.slice()).slice(0, DEAL));
  const list = pool.filter((w) => keep.has(w));
  st.list = list;
  st.word = pick(list);
  const nSpies = st.settings.extra && ps.length >= EXTRA_MIN ? 2 : 1;
  st.spies = shuffle(ps.map((p) => p.id)).slice(0, nSpies);
  st.roles = {};
  const roles = st.settings.set === 'plus' ? null : rolesOf(st.word);
  if (roles) { let pool = []; for (const p of ps) if (!st.spies.includes(p.id)) { if (!pool.length) pool = shuffle(roles.slice()); st.roles[p.id] = pool.pop(); } }
  st.out = {}; st.circle = 1; st.asked = 0; st.prevAsker = null; st.target = null; st.q = null;
  st.qa = []; st.calls = {}; st.votes = {}; st.lastVote = null; st.lastMiss = null; st.lastSpy = null; st.result = null;
  st.asker = pick(ps).id;
  st.gameNo = (st.gameNo || 0) + 1;
  setPhase(st, 'ask', 0);
}

// кого может спросить игрок: живые, кроме себя и того, кто только что спросил его (если есть другие)
export function targetsFor(st, id) {
  const all = alive(st).map((p) => p.id).filter((x) => x !== id);
  const no = all.filter((x) => x !== st.prevAsker);
  return no.length ? no : all;
}

export function ask(st, p, { target, text } = {}) {
  if (st.phase !== 'ask') return 'Сейчас не время спрашивать';
  if (!p || p.id !== st.asker) return 'Сейчас спрашивает другой игрок';
  if (!targetsFor(st, p.id).includes(target)) return target === st.prevAsker ? 'Нельзя сразу спросить того, кто спросил тебя' : 'Этого игрока спросить нельзя';
  const q = cleanText(text);
  if (st.settings.ask === 'text' && !q) return 'Напиши вопрос';
  st.target = target; st.q = q || null;
  setPhase(st, 'answer', 0);
  return null;
}

export function answer(st, p, { text } = {}) {
  if (st.phase !== 'answer') return 'Сейчас никто не отвечает';
  if (!p || p.id !== st.target) return 'Спросили не тебя';
  const a = cleanText(text);
  if (st.settings.ask === 'text' && !a) return 'Напиши ответ';
  st.qa.push({ from: st.asker, to: st.target, q: st.q, a: a || null, circle: st.circle });
  if (st.qa.length > 300) st.qa.splice(0, st.qa.length - 300);
  st.asked++;
  st.prevAsker = st.asker; st.asker = st.target; st.target = null; st.q = null;
  afterQuestion(st);
  return null;
}
function afterQuestion(st) {
  if (st.asked >= alive(st).length) { st.calls = {}; setPhase(st, 'call', CALL_S); }
  else setPhase(st, 'ask', 0);
}

export function call(st, p, { go } = {}) {
  if (st.phase !== 'call') return 'Сейчас не время';
  if (!p || !isAlive(st, p.id)) return 'Ты выбыл';
  st.calls[p.id] = !!go;
  if (alive(st).every((q) => st.calls[q.id] !== undefined)) resolveCall(st);
  return null;
}
function resolveCall(st) {
  const yes = alive(st).filter((q) => st.calls[q.id] === true).length;
  st.calls = {};
  if (yes * 2 > alive(st).length) { st.votes = {}; setPhase(st, 'vote', VOTE_S); }
  else nextCircle(st);
}
function nextCircle(st) {
  st.circle++; st.asked = 0; st.calls = {}; st.votes = {}; st.target = null; st.q = null;
  if (!isAlive(st, st.asker)) { st.asker = nextAlive(st, st.asker); st.prevAsker = null; }
  if (st.prevAsker && !isAlive(st, st.prevAsker)) st.prevAsker = null;
  setPhase(st, 'ask', 0);
}
// следующий живой после id по кругу
function nextAlive(st, id) {
  const ps = st.players, i = ps.findIndex((p) => p.id === id);
  for (let k = 1; k <= ps.length; k++) { const q = ps[(i + k + ps.length) % ps.length]; if (!st.out[q.id]) return q.id; }
  return null;
}

export function vote(st, p, { target } = {}) {
  if (st.phase !== 'vote') return 'Сейчас не голосуют';
  if (!p || !isAlive(st, p.id)) return 'Ты выбыл';
  const tg = target ?? null;
  if (tg !== null && (tg === p.id || !isAlive(st, tg))) return tg === p.id ? 'За себя голосовать нельзя' : 'Этого игрока выбрать нельзя';
  st.votes[p.id] = tg;
  if (alive(st).every((q) => st.votes[q.id] !== undefined)) resolveVote(st);
  return null;
}
function resolveVote(st) {
  const n = alive(st).length, cnt = {};
  for (const q of alive(st)) { const v = st.votes[q.id]; if (v) cnt[v] = (cnt[v] || 0) + 1; }
  const outId = Object.keys(cnt).find((id) => cnt[id] * 2 > n) || null;
  st.lastVote = { circle: st.circle, votes: Object.fromEntries(alive(st).map((q) => [q.id, st.votes[q.id] ?? null])), out: outId, spy: outId ? st.spies.includes(outId) : null };
  st.votes = {};
  if (!outId) return nextCircle(st);
  // выгнали шпиона: у него последняя попытка угадать слово
  if (st.spies.includes(outId)) { st.out[outId] = 'voted'; st.lastSpy = outId; return setPhase(st, 'last', LAST_S); }
  else {
    if (st.settings.wrong !== 'out') return finish(st, 'spies', 'wrongVote', outId);
    st.out[outId] = 'voted';
  }
  if (parity(st)) return;
  nextCircle(st);
}
function parity(st) {
  const s = spiesAlive(st).length, c = alive(st).length - s;
  if (s && s >= c) { finish(st, 'spies', 'parity'); return true; }
  return false;
}

export function guess(st, p, { word } = {}) {
  if (st.phase === 'last') return lastGuess(st, p, word);
  if (!['ask', 'answer', 'call'].includes(st.phase)) return 'Сейчас угадывать нельзя';
  if (!p || !st.spies.includes(p.id)) return 'Угадывает только шпион';
  if (!isAlive(st, p.id)) return 'Ты выбыл';
  if (!st.list.includes(word)) return 'Нет такого слова';
  if (word === st.word) { finish(st, 'spies', 'guess', p.id, word); return null; }
  st.out[p.id] = 'guess';
  if (!spiesAlive(st).length) { finish(st, 'civ', 'wrongGuess', p.id, word); return null; }
  afterOut(st, p.id);
  return null;
}

// последняя догадка выгнанного шпиона (word null - не успел)
function lastGuess(st, p, word) {
  if (!p || p.id !== st.lastSpy) return 'Сейчас угадывает выгнанный шпион';
  if (word !== null && !st.list.includes(word)) return 'Нет такого слова';
  const id = st.lastSpy; st.lastSpy = null;
  if (word === st.word) { finish(st, 'spies', 'lastGuess', id, word); return null; }
  st.lastMiss = { by: id, word };
  if (!spiesAlive(st).length) { finish(st, 'civ', 'caught', id, word); return null; }
  if (!parity(st)) nextCircle(st);
  return null;
}

// игрок выбыл посреди круга (ошибся с догадкой или ушёл): поправить очередь
function afterOut(st, id) {
  if (parity(st)) return;
  if (st.prevAsker === id) st.prevAsker = null;
  if (st.phase === 'answer' && st.target === id) { st.target = null; st.q = null; setPhase(st, 'ask', 0); }
  else if (st.phase === 'answer' && st.asker === id) { st.asker = st.target; st.target = null; st.q = null; st.prevAsker = null; setPhase(st, 'ask', 0); }
  else if (st.phase === 'ask' && st.asker === id) { st.asker = nextAlive(st, id); st.prevAsker = null; }
  if (st.phase === 'ask' && st.asked >= alive(st).length) return afterQuestion(st);
  if (st.phase === 'call') { delete st.calls[id]; if (alive(st).every((q) => st.calls[q.id] !== undefined)) resolveCall(st); }
  if (st.phase === 'vote') {
    delete st.votes[id];
    for (const k of Object.keys(st.votes)) if (st.votes[k] === id) st.votes[k] = null;
    if (alive(st).every((q) => st.votes[q.id] !== undefined)) resolveVote(st);
  }
}

function finish(st, win, why, by, word) {
  st.result = { win, why, spies: [...st.spies], word: st.word, by: by || null, guessWord: word || null };
  st.target = null; st.q = null; st.calls = {}; st.votes = {}; st.lastSpy = null;
  setPhase(st, 'end', 0);
}

// кого ждём
export function pending(st) {
  switch (st.phase) {
    case 'ask': return st.asker ? [st.asker] : [];
    case 'answer': return st.target ? [st.target] : [];
    case 'call': return alive(st).filter((q) => st.calls[q.id] === undefined).map((q) => q.id);
    case 'vote': return alive(st).filter((q) => st.votes[q.id] === undefined).map((q) => q.id);
    case 'last': return st.lastSpy ? [st.lastSpy] : [];
  }
  return [];
}
// игрок не в сети: ход за него
export function autoAct(st, p) {
  if (!pending(st).includes(p.id)) return;
  if (st.phase === 'ask') return void ask(st, p, { target: pick(targetsFor(st, p.id)), text: '(не в сети)' });
  if (st.phase === 'answer') return void answer(st, p, { text: '(не в сети)' });
  if (st.phase === 'call') return void call(st, p, { go: false });
  if (st.phase === 'vote') return void vote(st, p, { target: null });
  if (st.phase === 'last') return void guess(st, p, { word: null });
}
export function timeout(st) {
  if (st.phase === 'call') { for (const q of alive(st)) if (st.calls[q.id] === undefined) st.calls[q.id] = false; resolveCall(st); }
  else if (st.phase === 'last') { const p = st.players.find((q) => q.id === st.lastSpy); if (p) guess(st, p, { word: null }); }
  else if (st.phase === 'vote') { for (const q of alive(st)) if (st.votes[q.id] === undefined) st.votes[q.id] = null; resolveVote(st); }
}

// игрок ушёл или исключён
export function removePlayer(st, idx) {
  const p = st.players[idx]; if (!p) return;
  if (!live(st)) { st.players.splice(idx, 1); return; }
  if (st.phase === 'last' && st.lastSpy === p.id) return void guess(st, p, { word: null });
  if (st.out[p.id]) return;
  st.out[p.id] = 'left';
  if (st.spies.includes(p.id) && !spiesAlive(st).length) return finish(st, 'civ', 'left', p.id);
  afterOut(st, p.id);
}

// что видит игрок
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const ph = st.phase || 'lobby', ended = ph === 'end', inGame = live(st) || ended;
  const amSpy = !!(me && inGame && st.spies?.includes(me.id));
  const done = (p) => ph === 'call' ? st.calls[p.id] !== undefined : ph === 'vote' ? st.votes[p.id] !== undefined : false;
  const host = me && me.id === st.hostId;
  return {
    type: 'state', now: now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, d3: st.d3 ? true : undefined, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { ...st.settings, themes: [...(st.settings.themes || [])] }, phase: ph, hostId: st.hostId, meId: me ? me.id : null, deadline: st.deadline || null,
    gameNo: st.gameNo || 0,
    spy: amSpy,
    word: inGame && me && (ended || !amSpy) ? st.word : null,
    role: inGame && me && !amSpy ? st.roles?.[me.id] || null : null,
    list: inGame ? st.list : null,
    nSpies: inGame ? st.spies.length : 0,
    spies: ended ? [...st.spies] : null,
    roles: ended ? { ...st.roles } : null,
    out: inGame ? { ...st.out } : {},
    circle: st.circle || 0, asked: st.asked || 0,
    lastSpy: ph === 'last' ? st.lastSpy : null,
    asker: live(st) ? st.asker : null, target: live(st) ? st.target : null, prevAsker: live(st) ? st.prevAsker : null,
    q: ph === 'answer' ? st.q : null,
    qa: inGame ? st.qa : [],
    myCall: me && ph === 'call' ? st.calls[me.id] : undefined,
    myVote: me && ph === 'vote' ? st.votes[me.id] : undefined,
    lastVote: st.lastVote || null, lastMiss: st.lastMiss || null,
    result: st.result || null,
    players: st.players.map((p) => ({ id: p.id, name: p.name, skin: st.d3 ? p.skin || null : undefined, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.virtual ? p.ctrl || 'host' : undefined, done: done(p) })),
    chat: st.settings.chat === false ? [] : (st.chat || []).slice(-40),
    // тестировщик: тайны ботов (только создателю)
    puppets: st.settings.testMode && host && inGame
      ? Object.fromEntries(st.players.filter((p) => p.virtual).map((p) => [p.id, { spy: st.spies.includes(p.id), role: st.roles?.[p.id] || null }]))
      : undefined,
  };
}
