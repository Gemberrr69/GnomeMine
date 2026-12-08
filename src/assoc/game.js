// «Ассоциации»: вся логика партии (чистые функции над state). Ошибка - строка, успех - null.
export const HAND = 6;
export const TARGETS = [20, 30, 40];
export const PHRASE_MAX = 80;
export const REVEAL_S = 8;
export const MIN_PLAYERS = 3, MAX_PLAYERS = 8;

export const defaultSettings = () => ({ target: 30, turnTime: 0 });
const now = () => Date.now();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const byId = (st, id) => st.players.find((p) => p.id === id);

function setPhase(st, ph, secs) { st.phase = ph; st.deadline = secs ? now() + secs * 1000 : null; }
const turnSecs = (st) => st.settings.turnTime || 0;

export function newGame(st, deckSize) {
  st.deckSize = deckSize;
  st.deck = shuffle(Array.from({ length: deckSize }, (_, i) => i + 1));
  st.discard = [];
  for (const p of st.players) { p.hand = st.deck.splice(0, HAND); p.score = 0; }
  st.teller = st.players[Math.floor(Math.random() * st.players.length)].id;
  st.turnNo = 0; st.last = null; st.result = null; st.gameNo = (st.gameNo || 0) + 1;
  startTurn(st);
}

function startTurn(st) {
  st.phrase = null; st.subs = {}; st.table = null; st.votes = {}; st.nexted = {};
  st.turnNo++;
  setPhase(st, 'tell', turnSecs(st));
}

export function tell(st, p, { cardId, phrase } = {}) {
  if (st.phase !== 'tell') return 'Сейчас не время загадывать';
  if (p.id !== st.teller) return 'Загадывает ведущий';
  const text = String(phrase ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return 'Напиши фразу';
  if (text.length > PHRASE_MAX) return `Фраза до ${PHRASE_MAX} знаков`;
  const i = p.hand.indexOf(cardId);
  if (i < 0) return 'Такой карты нет в руке';
  p.hand.splice(i, 1);
  st.subs = { [p.id]: cardId };
  st.phrase = text;
  setPhase(st, 'submit', turnSecs(st));
  return null;
}

export function submit(st, p, { cardId } = {}) {
  if (st.phase !== 'submit') return 'Сейчас не время подкладывать';
  if (p.id === st.teller) return 'Ведущий уже выбрал карту';
  if (st.subs[p.id] != null) return 'Ты уже подложил карту';
  const i = p.hand.indexOf(cardId);
  if (i < 0) return 'Такой карты нет в руке';
  p.hand.splice(i, 1);
  st.subs[p.id] = cardId;
  checkSubmitted(st);
  return null;
}
function checkSubmitted(st) {
  if (st.phase !== 'submit') return;
  if (st.players.every((p) => st.subs[p.id] != null)) startVote(st);
}
function startVote(st) {
  st.table = shuffle(Object.entries(st.subs).map(([owner, cardId]) => ({ cardId, owner })));
  st.subs = {};
  st.votes = {}; st.abstain = {};
  setPhase(st, 'vote', turnSecs(st));
}

export function vote(st, p, { slot } = {}) {
  if (st.phase !== 'vote') return 'Сейчас не голосуют';
  if (p.id === st.teller) return 'Ведущий не голосует';
  if (!Number.isInteger(slot) || slot < 0 || slot >= st.table.length) return 'Нет такой карты';
  if (st.table[slot].owner === p.id) return 'За свою карту голосовать нельзя';
  st.votes[p.id] = slot;
  checkVoted(st);
  return null;
}
function checkVoted(st) {
  if (st.phase !== 'vote') return;
  if (st.players.every((p) => p.id === st.teller || st.votes[p.id] != null || st.abstain?.[p.id])) reveal(st);
}

// очки за ход (правило автора: никто не угадал - всем 0, только +1 за голоса за подложенную карту)
export function scoreTurn(table, tellerId, votes) {
  const gains = {};
  for (const c of table) gains[c.owner] = 0;
  const tSlot = table.findIndex((c) => c.owner === tellerId);
  const voters = Object.keys(votes).filter((v) => v !== tellerId);
  for (const v of voters) gains[v] ??= 0;
  if (!voters.length) return gains;
  const right = voters.filter((v) => votes[v] === tSlot);
  if (right.length === voters.length) { for (const v of voters) gains[v] += 2; return gains; }
  if (right.length) { gains[tellerId] += 3; for (const v of right) gains[v] += 3; }
  for (const v of voters) { const o = table[votes[v]].owner; if (o !== tellerId) gains[o] += 1; }
  return gains;
}

function reveal(st) {
  const gains = scoreTurn(st.table, st.teller, st.votes);
  for (const [id, g] of Object.entries(gains)) { const p = byId(st, id); if (p) p.score += g; }
  st.last = { turn: st.turnNo, teller: st.teller, phrase: st.phrase, table: st.table, votes: { ...st.votes }, gains };
  st.discard.push(...st.table.map((c) => c.cardId));
  st.table = null; st.votes = {}; st.nexted = {};
  setPhase(st, 'reveal', REVEAL_S);
}

export function next(st, p) {
  if (st.phase !== 'reveal') return null;
  st.nexted[p.id] = true;
  if (st.players.every((q) => q.virtual || st.nexted[q.id])) endTurn(st);
  return null;
}

function nextTeller(st, fromId) {
  const i = st.players.findIndex((p) => p.id === fromId);
  return st.players[(i + 1) % st.players.length].id;
}

function endTurn(st) {
  if (st.players.some((p) => p.score >= st.settings.target)) return finish(st, 'target');
  const need = st.players.reduce((s, p) => s + Math.max(0, HAND - p.hand.length), 0);
  if (st.deck.length < need) return finish(st, 'deck');
  for (const p of st.players) while (p.hand.length < HAND) p.hand.push(st.deck.shift());
  st.teller = nextTeller(st, st.teller);
  startTurn(st);
}

function finish(st, why) {
  // всё, что лежит на столе, в сброс (колода не теряет карт)
  st.discard.push(...Object.values(st.subs || {}), ...(st.table || []).map((c) => c.cardId));
  st.subs = {}; st.table = null; st.votes = {};
  const best = Math.max(0, ...st.players.map((p) => p.score || 0));
  st.result = { why, winners: st.players.filter((p) => (p.score || 0) === best).map((p) => p.id), scores: Object.fromEntries(st.players.map((p) => [p.id, p.score || 0])) };
  setPhase(st, 'end', 0);
}

// кого ждём в текущей фазе
export function pending(st) {
  const ps = st.players;
  switch (st.phase) {
    case 'tell': return [st.teller];
    case 'submit': return ps.filter((p) => p.id !== st.teller && st.subs[p.id] == null).map((p) => p.id);
    case 'vote': return ps.filter((p) => p.id !== st.teller && st.votes[p.id] == null && !st.abstain?.[p.id]).map((p) => p.id);
    case 'reveal': return ps.filter((p) => !p.virtual && !st.nexted[p.id]).map((p) => p.id);
  }
  return [];
}
// игрок не в сети: ход за него (ведущий пропускается, карта случайная, голос - воздержался)
export function autoAct(st, p) {
  if (!pending(st).includes(p.id)) return;
  if (st.phase === 'tell') return timeout(st);
  if (st.phase === 'submit') return void submit(st, p, { cardId: p.hand[Math.floor(Math.random() * p.hand.length)] });
  if (st.phase === 'vote') { st.abstain[p.id] = true; return checkVoted(st); }
  if (st.phase === 'reveal') return void next(st, p);
}

// время фазы вышло (или игрок офлайн)
export function timeout(st) {
  switch (st.phase) {
    case 'tell': st.teller = nextTeller(st, st.teller); startTurn(st); break;
    case 'submit':
      for (const p of st.players) if (p.id !== st.teller && st.subs[p.id] == null && p.hand.length) st.subs[p.id] = p.hand.splice(Math.floor(Math.random() * p.hand.length), 1)[0];
      startVote(st); break;
    case 'vote': reveal(st); break;
    case 'reveal': endTurn(st); break;
  }
}

// игрок ушёл или кикнут
export function removePlayer(st, idx) {
  const p = st.players[idx]; if (!p) return;
  const live = st.phase && !['lobby', 'end'].includes(st.phase);
  if (!live) { st.players.splice(idx, 1); return; }
  const wasTeller = p.id === st.teller;
  const after = nextTeller(st, p.id);
  st.discard.push(...p.hand); p.hand = [];
  if (st.phase === 'submit') {
    if (wasTeller) { // ход отменяется: подложенные карты возвращаются владельцам, карта ведущего в сброс
      for (const [id, c] of Object.entries(st.subs)) { const q = byId(st, id); if (id === p.id || !q) st.discard.push(c); else q.hand.push(c); }
      st.subs = {};
    } else if (st.subs[p.id] != null) { st.discard.push(st.subs[p.id]); delete st.subs[p.id]; }
  }
  if (st.phase === 'vote') {
    delete st.votes[p.id]; if (st.abstain) delete st.abstain[p.id];
    if (wasTeller) { // ход отменяется
      for (const c of st.table) { const q = byId(st, c.owner); if (c.owner === p.id || !q) st.discard.push(c.cardId); else q.hand.push(c.cardId); }
      st.table = null;
    }
  }
  st.players.splice(idx, 1);
  if (st.players.length < MIN_PLAYERS) return finish(st, 'players');
  if (wasTeller && st.phase !== 'reveal') { st.teller = after; startTurn(st); return; }
  if (wasTeller && st.phase === 'reveal') st.teller = st.players[(st.players.findIndex((q) => q.id === after) - 1 + st.players.length) % st.players.length].id; // следующий после ушедшего
  checkSubmitted(st); checkVoted(st);
  if (st.phase === 'reveal' && st.players.every((q) => q.virtual || st.nexted[q.id])) endTurn(st);
}

// что видит игрок
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const ph = st.phase || 'lobby';
  const done = (p) => ph === 'submit' ? st.subs[p.id] != null || p.id === st.teller
    : ph === 'vote' ? st.votes[p.id] != null || p.id === st.teller
    : ph === 'reveal' ? !!st.nexted?.[p.id] : false;
  return {
    type: 'state', now: now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { ...st.settings }, phase: ph, hostId: st.hostId, meId: me ? me.id : null, deadline: st.deadline || null,
    gameNo: st.gameNo || 0, turnNo: st.turnNo || 0, deck: st.deck ? st.deck.length : 0, deckSize: st.deckSize || 0,
    teller: ['lobby', 'end'].includes(ph) ? null : st.teller,
    phrase: ['submit', 'vote'].includes(ph) ? st.phrase : null,
    hand: me?.hand ? [...me.hand] : [],
    mine: me && ph === 'submit' ? st.subs[me.id] ?? null : me && ph === 'vote' ? st.table.find((c) => c.owner === me.id)?.cardId ?? null : null,
    table: ph === 'vote' ? st.table.map((c) => ({ cardId: c.cardId })) : null,
    votes: ph === 'vote' && me && st.votes[me.id] != null ? { [me.id]: st.votes[me.id] } : {},
    last: st.last || null,
    result: st.result || null,
    players: st.players.map((p) => ({ id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.virtual ? p.ctrl || 'host' : undefined, score: p.score || 0, done: done(p) })),
    chat: (st.chat || []).slice(-40),
    // тестировщик: руки и подложенные карты виртуальных игроков (только создателю)
    puppets: st.settings.testMode && me && me.id === st.hostId
      ? Object.fromEntries(st.players.filter((p) => p.virtual).map((p) => [p.id, { hand: [...(p.hand || [])], mine: ph === 'submit' ? st.subs[p.id] ?? null : ph === 'vote' ? st.table.find((c) => c.owner === p.id)?.cardId ?? null : null }]))
      : undefined,
  };
}
