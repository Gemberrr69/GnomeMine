// «Подземелья»: вся логика партии (чистые функции над state). Ошибка - строка, успех - null.
import { GEMS, HAZARDS, HAZ_COPIES, ARTS, DIVES, artValue } from '../../public/delve/cards.js';

export const MIN_PLAYERS = 3, MAX_PLAYERS = 8, SHOW_S = 4, DIVE_S = 10;
export const TIMERS = [10, 20, 30];
export const defaultSettings = () => ({ timer: 20, chat: true });

const now = () => Date.now();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const LIVE = ['decide', 'show', 'dive'];
const live = (st) => LIVE.includes(st.phase);
function setPhase(st, ph, secs) { st.phase = ph; st.deadline = secs ? now() + secs * 1000 : null; }

export const active = (st) => st.players.filter((p) => !st.out?.[p.id]);
export const insiders = (st) => active(st).filter((p) => st.inside[p.id]);
const isActive = (st, id) => st.players.some((p) => p.id === id) && !st.out?.[id];

export function newGame(st) {
  const ids = st.players.map((p) => p.id);
  st.dive = -1; st.out = {}; st.result = null; st.gameNo = (st.gameNo || 0) + 1;
  st.chest = Object.fromEntries(ids.map((id) => [id, 0]));
  st.arts = Object.fromEntries(ids.map((id) => [id, []])); // номера артефактов у игрока
  st.artsClaimed = 0;           // сколько артефактов уже унесли (первые 3 - по 5, дальше по 10)
  st.artDeck = [];              // артефакты, ещё лежащие в колоде
  st.removed = {};              // убранные насовсем опасности: вид -> сколько
  st.history = [];
  nextDive(st);
}

function buildDeck(st) {
  const d = GEMS.map((v) => ({ k: 'gem', v }));
  for (const h of HAZARDS) for (let i = 0; i < HAZ_COPIES - (st.removed[h] || 0); i++) d.push({ k: 'haz', t: h });
  for (const a of st.artDeck) d.push({ k: 'art', a });
  return shuffle(d);
}

function nextDive(st) {
  st.dive++;
  if (st.dive >= DIVES || active(st).length < 2) return finish(st);
  st.artDeck.push(st.dive); // каждый спуск в колоду добавляется новый артефакт
  st.deck = buildDeck(st);
  st.path = []; st.inside = {}; st.loot = {}; st.choice = {}; st.last = null; st.bust = null; st.diveLog = { left: [] };
  for (const p of active(st)) { st.inside[p.id] = true; st.loot[p.id] = 0; }
  draw(st);
}

// открыть следующую карту
function draw(st) {
  st.choice = {};
  const c = st.deck.pop();
  if (!c) return endDive(st, 'deck'); // колода кончилась: все выходят с добычей
  const ins = insiders(st);
  if (c.k === 'gem') {
    const share = Math.floor(c.v / ins.length);
    for (const p of ins) st.loot[p.id] += share;
    c.left = c.v - share * ins.length; c.share = share;
  }
  if (c.k === 'art') { st.artDeck = st.artDeck.filter((a) => a !== c.a); c.taken = null; }
  st.path.push(c);
  if (c.k === 'haz' && st.path.filter((x) => x.k === 'haz' && x.t === c.t).length >= 2) {
    st.removed[c.t] = (st.removed[c.t] || 0) + 1; // одна карта этой опасности уходит насовсем
    st.bust = { t: c.t, who: ins.map((p) => p.id), lost: Object.fromEntries(ins.map((p) => [p.id, st.loot[p.id]])) };
    for (const p of ins) st.loot[p.id] = 0;
    return endDive(st, 'bust');
  }
  setPhase(st, 'decide', st.settings.timer);
}

// выбор: go - дальше, back - назад
export function choose(st, p, { go } = {}) {
  if (st.phase !== 'decide') return 'Сейчас не выбирают';
  if (!p || !isActive(st, p.id) || !st.inside[p.id]) return 'Ты уже не в подземелье';
  st.choice[p.id] = go ? 'go' : 'back';
  if (insiders(st).every((q) => st.choice[q.id])) resolve(st);
  return null;
}

function resolve(st) {
  const ins = insiders(st);
  for (const q of ins) if (!st.choice[q.id]) st.choice[q.id] = 'go'; // не успел - идёт дальше
  const leave = ins.filter((q) => st.choice[q.id] === 'back');
  const got = Object.fromEntries(leave.map((q) => [q.id, 0])), arts = {};
  if (leave.length) {
    for (const c of st.path) {
      if (c.k === 'gem' && c.left >= leave.length) {
        const sh = Math.floor(c.left / leave.length);
        for (const q of leave) got[q.id] += sh;
        c.left -= sh * leave.length;
      }
    }
    if (leave.length === 1) {
      const q = leave[0];
      for (const c of st.path) if (c.k === 'art' && !c.taken) {
        c.taken = q.id; c.worth = artValue(st.artsClaimed++);
        st.arts[q.id].push(c.a); got[q.id] += c.worth; (arts[q.id] ||= []).push(c.a);
      }
    }
    for (const q of leave) {
      const total = st.loot[q.id] + got[q.id];
      st.chest[q.id] += total; st.diveLog.left.push({ id: q.id, at: st.path.length, coins: total });
      st.inside[q.id] = false;
    }
  }
  st.last = { choice: { ...st.choice }, got, arts, at: st.path.length };
  setPhase(st, 'show', SHOW_S);
}

function endDive(st, why) {
  // все, кто остался внутри при пустой колоде, выходят с добычей
  if (why === 'deck') for (const p of insiders(st)) { st.chest[p.id] += st.loot[p.id]; st.diveLog.left.push({ id: p.id, at: st.path.length, coins: st.loot[p.id] }); st.inside[p.id] = false; }
  // не унесённые артефакты пропадают
  const lostArts = st.path.filter((c) => c.k === 'art' && !c.taken).map((c) => c.a);
  st.history.push({ dive: st.dive, why, path: st.path.map((c) => ({ ...c })), left: st.diveLog.left, bust: st.bust, lostArts });
  setPhase(st, 'dive', DIVE_S);
}

// дальше после итога спуска (создатель) - или само по таймеру
export function next(st, p, isHost) {
  if (st.phase === 'dive') { if (!isHost) return 'Дальше жмёт создатель'; nextDive(st); return null; }
  return 'Сейчас нельзя';
}

function finish(st) {
  const act = active(st);
  const score = (id) => (st.chest[id] || 0) * 100 + (st.arts[id]?.length || 0);
  const best = Math.max(0, ...act.map((p) => score(p.id)));
  st.result = { chest: { ...st.chest }, arts: Object.fromEntries(Object.entries(st.arts).map(([k, v]) => [k, v.length])), win: act.filter((p) => score(p.id) === best).map((p) => p.id) };
  st.inside = {}; st.choice = {}; st.deck = [];
  setPhase(st, 'end', 0);
}

// кого ждём
export function pending(st) {
  if (st.phase === 'decide') return insiders(st).filter((q) => !st.choice[q.id]).map((q) => q.id);
  return [];
}
// игрок не в сети: он выходит с добычей
export function autoAct(st, p) {
  if (pending(st).includes(p.id)) choose(st, p, { go: false });
}
export function timeout(st) {
  if (st.phase === 'decide') resolve(st);
  else if (st.phase === 'show') { if (!insiders(st).length) endDive(st, 'empty'); else draw(st); }
  else if (st.phase === 'dive') nextDive(st);
}

// игрок ушёл или исключён
export function removePlayer(st, idx) {
  const p = st.players[idx]; if (!p) return;
  if (!live(st)) { st.players.splice(idx, 1); return; }
  if (st.out[p.id]) return;
  st.out[p.id] = 'left'; delete st.inside[p.id]; delete st.choice[p.id];
  if (active(st).length < 2) return finish(st);
  if (st.phase === 'decide') {
    if (!insiders(st).length) return endDive(st, 'empty');
    if (insiders(st).every((q) => st.choice[q.id])) resolve(st);
  }
}

// что видит игрок
export function viewFor(st, token, connected) {
  const me = st.players.find((p) => p.token === token);
  const ph = st.phase || 'lobby', inGame = live(st) || ph === 'end';
  const end = ph === 'end';
  const deckHaz = {}; if (inGame && !end) for (const c of st.deck) if (c.k === 'haz') deckHaz[c.t] = (deckHaz[c.t] || 0) + 1;
  return {
    type: 'state', now: now(),
    room: { code: st.code, name: st.name, isPublic: st.isPublic, locked: !!st.pwHash, max: st.maxPlayers, invite: me ? st.inviteKey : null },
    settings: { ...st.settings }, phase: ph, hostId: st.hostId, meId: me ? me.id : null, deadline: st.deadline || null,
    gameNo: st.gameNo || 0,
    dive: inGame ? st.dive : -1, dives: DIVES,
    path: inGame && !end ? st.path : [],
    deckLeft: inGame && !end ? st.deck.length : 0, deckHaz, deckArts: inGame && !end ? st.artDeck.length : 0,
    removed: inGame ? { ...st.removed } : {},
    artsClaimed: inGame ? st.artsClaimed : 0,
    inside: inGame && !end ? { ...st.inside } : {},
    loot: inGame && !end ? { ...st.loot } : {},
    myChoice: me && ph === 'decide' ? st.choice[me.id] || null : null, // чужие решения скрыты до вскрытия
    last: ph === 'show' ? st.last : null,
    bust: ph === 'dive' ? st.bust : null,
    diveEnd: ph === 'dive' ? st.history[st.history.length - 1] : null,
    myChest: me && inGame ? st.chest[me.id] || 0 : 0, // чужой сундук скрыт до конца
    arts: inGame ? Object.fromEntries(Object.entries(st.arts).map(([k, v]) => [k, v.length])) : {},
    history: inGame ? st.history.map((h) => ({ dive: h.dive, why: h.why, n: h.path.length, bust: h.bust ? h.bust.t : null, left: h.left.map((l) => ({ id: l.id, at: l.at })) })) : [],
    out: inGame ? { ...st.out } : {},
    result: st.result || null,
    players: st.players.map((p) => ({ id: p.id, name: p.name, online: connected.has(p.token), virtual: !!p.virtual, ctrl: p.virtual ? p.ctrl || 'host' : undefined, done: ph === 'decide' && !!st.choice?.[p.id] })),
    chat: st.settings.chat === false ? [] : (st.chat || []).slice(-40),
  };
}
export { ARTS };
