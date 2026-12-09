import { DurableObject } from 'cloudflare:workers';
import { accOf, accMap } from './acc.js';
import { botMove, botSab, botStealPick, botLearnSearch } from './bot.js';
import { newGame, nextRound, play, autoPass, viewFor, startTurn, copyCard, playSab, stealPick, removePlayer, MIN_PLAYERS, MAX_PLAYERS, TURN_TIMES } from './game.js';

const rid = () => Math.random().toString(36).slice(2, 10);
// убрать управляющие/невидимые символы и не резать суррогатные пары
const clean = (s, n) => Array.from(String(s || '').replace(new RegExp('[\\u0000-\\u001f\\u200b-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff<>]', 'g'), '').trim()).slice(0, n).join('').trim();
const EMPTY_TTL = 30 * 60 * 1000; // пустая комната хранится 30 минут
const SWEEP = 30 * 1000;           // проверка «зависших» соединений
const DEAD = 150 * 1000;           // нет пинга дольше - игрок вылетел
const OFFLINE_TURN = 25 * 1000;    // ход игрока не в сети пропускается сам
const MAX_FRAME = 4000;
const GRACE = 20 * 1000;           // столько ждём вернувшегося после обновления страницы
export const REACTIONS = ['sus', 'evil', 'lol', 'ok', 'angry', 'think', 'sad', 'clap'];

export async function hashPw(code, pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + ':' + pw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    this.rate = new Map(); // token -> [ts...]
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.st = (await ctx.storage.get('st')) || null;
      // миграция: раньше в классике поворот 180° хранился как rot=1
      if (this.st && !this.st.rotV2) {
        for (const c of Object.values(this.st.board || {})) if (c.rot === 1) c.rot = 2;
        for (const m of this.st.history || []) if (m.rot === 1) m.rot = 2;
        this.st.rotV2 = true;
      }
    });
  }

  async save() {
    // отправить накопленные записи статистики реальных матчей
    if (this.st?.statsQueue?.length) {
      const items = this.st.statsQueue;
      this.st.statsQueue = [];
      try {
        const stub = this.env.STATS.get(this.env.STATS.idFromName('main'));
        await stub.fetch('https://stats/record', { method: 'POST', body: JSON.stringify(items) });
      } catch { this.st.statsQueue = items.concat(this.st.statsQueue); }
    }
    await this.ctx.storage.put('st', this.st);
  }

  sockets(except) {
    const ex = except instanceof Set ? except : new Set(except ? [except] : []);
    return this.ctx.getWebSockets().filter((ws) => !ex.has(ws));
  }
  // только живые люди (без виртуальных игроков тестировщика)
  humanTokens(except) {
    const set = new Set();
    for (const ws of this.sockets(except)) { const a = ws.deserializeAttachment(); if (a && a.token) set.add(a.token); }
    return set;
  }
  connectedTokens(except) {
    const set = new Set();
    for (const ws of this.sockets(except)) { const a = ws.deserializeAttachment(); if (a && a.token) set.add(a.token); }
    for (const p of this.st?.players || []) if (p.virtual) set.add(p.token); // виртуальные игроки тестировщика всегда «в сети»
    return set;
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/init' && req.method === 'POST') {
      if (this.st) return new Response('exists', { status: 409 });
      const b = await req.json();
      this.st = {
        code: b.code, name: clean(b.name, 30) || 'Шахта', isPublic: !!b.isPublic,
        pwHash: b.password ? await hashPw(b.code, b.password) : null,
        inviteKey: rid() + rid(), maxPlayers: Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, b.maxPlayers | 0 || MAX_PLAYERS)),
        hostId: null, phase: 'lobby', players: [], log: [], chat: [], createdAt: Date.now(), emptySince: Date.now(),
        turnTime: 60, banned: [], mode: 'classic', rotV2: true,
      };
      await this.save();
      await this.schedule();
      await this.reportLobby();
      return Response.json({ code: this.st.code, invite: this.st.inviteKey });
    }
    if (url.pathname === '/info') {
      if (!this.st) return Response.json({ exists: false });
      const s = this.st;
      const humans = this.humanTokens().size;
      if (!humans && !s.emptySince) { s.emptySince = Date.now(); await this.save(); await this.schedule(); } // самолечение старых «зависших» комнат
      return Response.json({ exists: true, name: s.name, isPublic: s.isPublic, locked: !!s.pwHash, phase: s.phase, players: s.players.length, max: s.maxPlayers, humans });
    }
    if (req.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ token: null });
      if (!this.st) { // комнаты нет - сказать клиенту явно
        this.send(pair[1], { type: 'fatal', code: 'gone', text: 'Комната закрыта' });
        try { pair[1].close(4404, 'gone'); } catch {}
      }
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return new Response('not found', { status: 404 });
  }

  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch {} }

  broadcast(except) {
    const acc = accMap(this.st.players);
    const conn = this.connectedTokens(except);
    for (const ws of this.sockets(except)) {
      const a = ws.deserializeAttachment();
      if (!a || !a.token) continue;
      const v = viewFor(this.st, a.token, conn);
      // создатель в режиме тестировщика видит руки своих виртуальных игроков
      if (this.st.testMode && v.meId === this.st.hostId) {
        v.puppets = {};
        for (const p of this.st.players) if (p.virtual) {
          const pv = viewFor(this.st, p.token, conn);
          v.puppets[p.id] = { hand: pv.hand, role: pv.players.find((q) => q.id === p.id)?.role, sabHand: pv.sabHand, peeks: pv.peeks, stealOffer: pv.stealOffer, board: pv.board, traps: pv.traps, rots: pv.rots, gold: pv.players.find((q) => q.id === p.id)?.gold };
        }
      }
      v.acc = acc;
      this.send(ws, v);
    }
  }
  broadcastRaw(obj, except) { for (const ws of this.sockets(except)) if (ws.deserializeAttachment()?.token) this.send(ws, obj); }

  async reportLobby(remove = false, except) {
    if (!this.st) return;
    const s = this.st;
    const conn = this.humanTokens(except);
    const online = s.players.filter((p) => conn.has(p.token)).length; // боты не считаются
    const body = remove || !s.isPublic || online === 0
      ? { remove: s.code }
      : { room: { code: s.code, name: s.name, locked: !!s.pwHash, players: s.players.length, online, max: s.maxPlayers, phase: s.phase } };
    const sig = JSON.stringify(body);
    if (sig === this.lastReport) return;
    this.lastReport = sig;
    const stub = this.env.LOBBY.get(this.env.LOBBY.idFromName('main'));
    try { await stub.fetch('https://lobby/update', { method: 'POST', body: sig }); } catch {}
  }

  // передать корону, если создатель не в сети / ушёл
  markOffline(conn) {
    const now = Date.now();
    for (const p of this.st.players) { if (conn.has(p.token)) p.off = null; else if (!p.off) p.off = now; }
  }
  gone(p, force) { return !p || (p.off && (force || Date.now() - p.off >= GRACE)); }

  fixHost(conn, force = false) {
    const s = this.st;
    this.markOffline(conn);
    const host = s.players.find((p) => p.id === s.hostId);
    if (host && !this.gone(host, force)) return false;
    const next = s.players.find((p) => conn.has(p.token) && !p.virtual); // корону - только живому человеку
    if (!next || next.id === s.hostId) { if (!host) s.hostId = (s.players.find((q) => !q.virtual) || s.players[0])?.id || null; return false; }
    s.hostId = next.id;
    s.chat.push({ ts: Date.now(), sys: true, text: `${next.name} теперь создатель комнаты.` });
    return true;
  }

  // в лобби игроки не в сети не занимают место
  dropOffline(conn, force = false) {
    const s = this.st;
    if (s.phase !== 'lobby') return;
    this.markOffline(conn);
    const gone = s.players.filter((p) => this.gone(p, force));
    if (!gone.length) return;
    s.players = s.players.filter((p) => !gone.includes(p)); // кто ещё в пределах GRACE (обновляет страницу) - остаётся
    for (const p of gone) s.chat.push({ ts: Date.now(), sys: true, text: `${p.name} уходит.` });
  }

  // единый будильник: проверка соединений, таймер хода, авто-раунд, удаление пустой комнаты
  async schedule() {
    const s = this.st;
    if (!s) return;
    const now = Date.now();
    const t = [];
    if (this.ctx.getWebSockets().length) t.push(now + SWEEP);
    if (s.phase === 'playing') {
      const humans = this.humanTokens().size > 0;
      if (s.turnDeadline && humans) t.push(s.turnDeadline);
      const cur = s.players[s.turn];
      if (cur && humans && !this.connectedTokens().has(cur.token)) t.push(Math.max(now + 1000, (s.turnStartedAt || now) + OFFLINE_TURN));
      if (cur && cur.ctrl === 'bot' && s.testMode && humans) t.push(now + (s.botDelay || 900));
      if (s.steal && s.players.find((q) => q.id === s.steal.thief)?.ctrl === 'bot') t.push(now + (s.botDelay || 900));
    }
    if (s.phase === 'roundEnd' && s.nextRoundAt) t.push(s.nextRoundAt);
    if (s.steal) t.push(s.steal.at + 30000);
    if (s.emptySince) t.push(s.emptySince + EMPTY_TTL);
    for (const p of s.players) if (p.off && (s.phase === 'lobby' || p.id === s.hostId)) t.push(p.off + GRACE + 300);
    if (t.length) await this.ctx.storage.setAlarm(Math.max(now + Math.min(500, s.botDelay || 500), Math.min(...t)));
  }

  limited(token, ms, n) {
    const now = Date.now();
    const arr = (this.rate.get(token) || []).filter((x) => now - x < ms);
    if (arr.length >= n) return true;
    arr.push(now); this.rate.set(token, arr);
    return false;
  }

  async webSocketMessage(ws, raw) {
    if (!this.st) return;
    if (raw === 'ping') { try { ws.send('pong'); } catch {} return; }
    if (typeof raw !== 'string' || raw.length > MAX_FRAME) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const s = this.st;
    const att = ws.deserializeAttachment() || {};
    if (att.token) ws.serializeAttachment({ ...att, seen: Date.now() });

    if (msg.type === 'join') {
      const token = clean(msg.token, 64);
      if (!token) return this.send(ws, { type: 'fatal', text: 'Нет идентификатора игрока' });
      if (att.token && att.token !== token) return; // один сокет - один игрок
      if (s.banned?.includes(token)) { this.send(ws, { type: 'fatal', code: 'kicked', text: 'Вас исключили из этой комнаты' }); return ws.close(4005, 'kicked'); }
      let p = s.players.find((q) => q.token === token);
      if (!p) {
        const byKey = msg.key && msg.key === s.inviteKey;
        if (s.pwHash && !byKey) {
          if (!msg.password || (await hashPw(s.code, String(msg.password))) !== s.pwHash) {
            this.send(ws, { type: 'fatal', code: 'password', text: 'Неверный пароль' });
            return ws.close(4001, 'password');
          }
        }
        if (s.phase !== 'lobby') { this.send(ws, { type: 'fatal', code: 'started', text: 'Игра уже идёт, войти нельзя' }); return ws.close(4002, 'started'); }
        if (s.players.length >= s.maxPlayers) { this.send(ws, { type: 'fatal', code: 'full', text: 'Комната заполнена' }); return ws.close(4003, 'full'); }
        let name = clean(msg.name, 20) || 'Гном';
        const base = name; let k = 2;
        while (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${base} ${k++}`;
        p = { id: rid(), token, name, gold: 0 };
        s.players.push(p);
        s.chat.push({ ts: Date.now(), sys: true, text: `${name} заходит в шахту.` });
      } else if (msg.name && s.phase === 'lobby') {
        const nm = clean(msg.name, 20);
        if (nm && !s.players.some((q) => q !== p && q.name.toLowerCase() === nm.toLowerCase())) p.name = nm;
      }
      // старые вкладки этого игрока - закрыть с понятной причиной
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && other.deserializeAttachment()?.token === token) {
          this.send(other, { type: 'fatal', code: 'replaced', text: 'Игра открыта в другой вкладке' });
          other.serializeAttachment({ token: null });
          try { other.close(4004, 'replaced'); } catch {}
        }
      }
      p.acc = accOf(msg.acc); // профиль сайта: аватарка и меню игрока
      ws.serializeAttachment({ token, seen: Date.now() });
      s.emptySince = null;
      const conn = this.connectedTokens();
      if (!s.hostId || !s.players.find((q) => q.id === s.hostId)) s.hostId = p.id;
      this.fixHost(conn);
      await this.save();
      await this.schedule();
      await this.reportLobby();
      this.broadcast();
      return;
    }

    const token = att.token;
    let pIdx = s.players.findIndex((q) => q.token === token);
    if (pIdx < 0) return;
    const isHost = s.players[pIdx].id === s.hostId;
    // режим тестировщика: создатель ходит за виртуального игрока
    if (msg.as && isHost && s.testMode && ['play', 'discard', 'copy', 'sab', 'stealPick', 'suspect'].includes(msg.type)) {
      const vi = s.players.findIndex((q) => q.id === msg.as && q.virtual);
      if (vi < 0) return this.send(ws, { type: 'error', text: 'Нет такого виртуального игрока' });
      pIdx = vi;
    }
    const p = s.players[pIdx];
    let err = null;
    const extra = {};
    const phaseBefore = s.phase;

    switch (msg.type) {
      case 'chat': {
        const text = clean(msg.text, 200);
        if (!text) return;
        if (this.limited(token + ':c', 5000, 4)) return this.send(ws, { type: 'error', text: 'Не так быстро' });
        s.chat.push({ ts: Date.now(), from: p.name, pid: p.id, text });
        if (s.chat.length > 60) s.chat.splice(0, s.chat.length - 60);
        break;
      }
      case 'react': { // быстрая реакция, не хранится
        if (!REACTIONS.includes(msg.r)) return;
        if (this.limited(token + ':r', 3000, 3)) return;
        const to = s.players.find((q) => q.id === msg.to) ? msg.to : null;
        this.broadcastRaw({ type: 'react', from: p.id, to, r: msg.r });
        return;
      }
      case 'suspect': { // метка «подозреваю» (видна всем), null - снять
        if (s.phase !== 'playing') return;
        if (msg.target == null || msg.target === s.suspects[p.id]) delete s.suspects[p.id];
        else if (s.players.find((q) => q.id === msg.target) && msg.target !== p.id) s.suspects[p.id] = msg.target;
        else return;
        break;
      }
      case 'settings': {
        if (!isHost) { err = 'Настройки меняет создатель комнаты'; break; }
        if (TURN_TIMES.includes(msg.turnTime)) s.turnTime = msg.turnTime;
        if (typeof msg.botDelay === 'number' && s.testMode) s.botDelay = Math.max(30, Math.min(5000, msg.botDelay | 0));
        if (typeof msg.testMode === 'boolean') {
          if (s.phase !== 'lobby' && !msg.testMode) { err = 'Выключить режим тестировщика можно в лобби'; break; }
          s.testMode = msg.testMode;
          if (!s.testMode) { s.players = s.players.filter((q) => !q.virtual); s.traitors = []; }
        }
        if (msg.mode === 'classic' || msg.mode === 'deep') {
          if (s.phase !== 'lobby') { err = 'Режим меняется только в лобби'; break; }
          s.mode = msg.mode;
        }
        break;
      }
      case 'addBot': {
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        if (s.phase !== 'lobby') { err = 'Добавлять игроков можно в лобби'; break; }
        if (s.players.length >= MAX_PLAYERS) { err = 'Максимум 10 игроков'; break; }
        let n = 1; while (s.players.some((q) => q.name === `Гном${n}`)) n++;
        let name = clean(msg.name, 20) || `Гном${n}`;
        if (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${name} ${n}`;
        s.players.push({ id: rid(), token: 'bot-' + rid() + rid(), name, gold: 0, virtual: true, ctrl: 'host' });
        if (s.players.length > s.maxPlayers) s.maxPlayers = s.players.length;
        break;
      }
      case 'setTraitor': { // тестировщик: кто будет вредителем со следующего раунда
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        if (!s.players.some((q) => q.id === msg.id)) break;
        const t = new Set(s.traitors || []);
        if (msg.on) t.add(msg.id); else t.delete(msg.id);
        s.traitors = [...t].filter((id) => s.players.some((q) => q.id === id));
        break;
      }
      case 'botName': {
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        const b = s.players.find((q) => q.id === msg.id && q.virtual);
        const name = clean(msg.name, 20);
        if (!b || !name) break;
        if (s.players.some((q) => q !== b && q.name.toLowerCase() === name.toLowerCase())) { err = 'Такое имя уже есть'; break; }
        b.name = name;
        break;
      }
      case 'removeBot': {
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        const bi = s.players.findIndex((q) => q.id === msg.id && q.virtual);
        if (bi < 0) break;
        if (s.phase === 'lobby') s.players.splice(bi, 1); else removePlayer(s, bi);
        break;
      }
      case 'botCtrl': { // 'host' - ходит создатель, 'bot' - ходит бот; можно менять во время игры
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        const ids = msg.id === 'all' ? s.players.filter((q) => q.virtual).map((q) => q.id) : [msg.id];
        for (const id of ids) { const b = s.players.find((q) => q.id === id && (q.virtual || q.id === s.hostId)); if (b && (msg.ctrl === 'host' || msg.ctrl === 'bot')) b.ctrl = msg.ctrl; }
        break;
      }
      case 'start':
        if (!isHost) err = 'Начать может только создатель комнаты';
        else if (s.phase !== 'lobby') err = 'Игра уже идёт';
        else {
          this.dropOffline(this.connectedTokens(), true);
          if (s.players.length < MIN_PLAYERS) err = `Нужно минимум ${MIN_PLAYERS} игрока`;
          else newGame(s);
        }
        break;
      case 'ready': // «дальше» на итогах раунда; когда готовы все в сети - новый раунд
        if (s.phase !== 'roundEnd') return;
        if (!s.ready.includes(p.id)) s.ready.push(p.id);
        {
          const conn = this.connectedTokens();
          if (s.players.filter((q) => conn.has(q.token) && !q.virtual).every((q) => s.ready.includes(q.id))) nextRound(s);
        }
        break;
      case 'nextRound': // создатель: пропустить повтор и начать сразу
        if (!isHost) err = 'Следующий раунд запускает создатель комнаты';
        else err = nextRound(s);
        break;
      case 'restart': // создатель: новая игра тем же составом (с любого момента партии)
        if (!isHost) err = 'Только создатель комнаты';
        else if (s.phase === 'lobby') err = 'Игра ещё не начата';
        else {
          const conn = this.connectedTokens();
          const off = s.players.filter((q) => !conn.has(q.token));
          if (s.players.length - off.length < MIN_PLAYERS) err = `В сети меньше ${MIN_PLAYERS} игроков`;
          else { s.players = s.players.filter((q) => conn.has(q.token)); newGame(s); }
        }
        break;
      case 'toLobby':
        if (!isHost) err = 'Только создатель комнаты';
        else if (s.phase === 'lobby') err = 'Вы уже в лобби';
        else {
          s.phase = 'lobby'; s.board = {}; s.result = null; s.deck = []; s.round = 0; s.history = []; s.log = [];
          s.turnDeadline = null; s.nextRoundAt = null; s.suspects = {}; s.steal = null; s.dark = null;
          this.dropOffline(this.connectedTokens(), true);
          for (const q of s.players) { q.hand = []; q.role = null; q.gold = 0; q.broken = null; }
          this.fixHost(this.connectedTokens());
        }
        break;
      case 'kick': {
        if (!isHost) { err = 'Выгонять может создатель комнаты'; break; }
        const t = s.players.find((q) => q.id === msg.id);
        if (!t || t.id === p.id) break;
        if (s.phase !== 'lobby') {
          if (this.connectedTokens().has(t.token)) { err = 'Во время игры можно исключить только того, кто не в сети'; break; }
          removePlayer(s, s.players.indexOf(t));
        } else s.players = s.players.filter((q) => q !== t);
        s.banned = [...(s.banned || []), t.token].slice(-50);
        s.chat.push({ ts: Date.now(), sys: true, text: `${t.name} исключён.` });
        for (const w of this.ctx.getWebSockets()) {
          if (w.deserializeAttachment()?.token === t.token) {
            this.send(w, { type: 'fatal', code: 'kicked', text: 'Вас исключили из комнаты' });
            w.serializeAttachment({ token: null });
            try { w.close(4005, 'kicked'); } catch {}
          }
        }
        break;
      }
      case 'leave': {
        ws.serializeAttachment({ token: null });
        if (s.phase === 'lobby') {
          s.players.splice(pIdx, 1);
          s.chat.push({ ts: Date.now(), sys: true, text: `${p.name} уходит.` });
        }
        this.fixHost(this.connectedTokens(ws), p.id === s.hostId);
        try { ws.close(1000, 'leave'); } catch {}
        break;
      }
      case 'skip': { // создатель пропускает ход игрока не в сети
        if (s.phase !== 'playing') break;
        if (!isHost) { err = 'Пропустить ход может создатель комнаты'; break; }
        const cur = s.players[s.turn];
        if (this.connectedTokens().has(cur.token)) { err = 'Игрок в сети - ждём его хода'; break; }
        autoPass(s);
        break;
      }
      case 'play':
      case 'discard':
        err = play(s, pIdx, msg, extra);
        break;
      case 'copy':
        err = copyCard(s, pIdx, msg);
        break;
      case 'sab':
        err = playSab(s, pIdx, msg, extra);
        break;
      case 'stealPick':
        err = stealPick(s, pIdx, msg, extra);
        break;
      default:
        return;
    }
    if (err) return this.send(ws, { type: 'error', text: err });
    await this.save();
    await this.schedule();
    if (s.phase !== phaseBefore || ['kick', 'leave', 'toLobby', 'start', 'restart'].includes(msg.type)) await this.reportLobby(false, msg.type === 'leave' ? ws : undefined);
    this.broadcast();
    if (extra.private) this.send(ws, { type: 'toast', text: extra.private, peek: extra.peek });
    if (extra.reveal) this.send(ws, { type: 'reveal', ...extra.reveal });
    if (extra.victim) {
      const v = s.players.find((q) => q.id === extra.victim.pid);
      for (const w of this.ctx.getWebSockets()) if (v && w.deserializeAttachment()?.token === v.token) this.send(w, { type: 'toast', text: extra.victim.text });
    }
  }

  async onDisconnect(gone) {
    if (!this.st) return;
    gone.serializeAttachment({ token: null });
    const s = this.st;
    const conn = this.connectedTokens(gone);
    this.dropOffline(conn);
    this.fixHost(conn);
    if (this.humanTokens(gone).size === 0) s.emptySince = Date.now();
    await this.save();
    await this.schedule();
    await this.reportLobby(false, gone);
    this.broadcast(gone);
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'closed'); } catch {}
    await this.onDisconnect(ws);
  }

  async webSocketError(ws) { await this.onDisconnect(ws); }

  async alarm() {
    const s = this.st;
    if (!s) return;
    const now = Date.now();
    let changed = false;
    // 1) соединения без пинга
    const dead = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() || {};
      if (!a.token) continue;
      const pingAt = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0;
      if (now - Math.max(a.seen || 0, pingAt) > DEAD) dead.add(ws);
    }
    for (const ws of dead) { ws.serializeAttachment({ token: null }); try { ws.close(4006, 'timeout'); } catch {} }
    const conn = this.connectedTokens(dead);
    const before = s.players.length;
    this.dropOffline(conn);
    if (dead.size || s.players.length !== before) changed = true;
    if (this.fixHost(conn)) changed = true;
    // 2) таймер хода / игрок не в сети
    if (s.phase === 'playing' && this.humanTokens(dead).size > 0) {
      const cur = s.players[s.turn];
      const offline = cur && !conn.has(cur.token);
      if ((s.turnDeadline && now >= s.turnDeadline - 200) || (offline && now >= (s.turnStartedAt || 0) + OFFLINE_TURN - 200)) {
        autoPass(s); changed = true;
      }
    }
    // ход бота (режим тестировщика)
    if (s.phase === 'playing') {
      const cur = s.players[s.turn];
      if (cur && cur.ctrl === 'bot' && s.testMode && this.humanTokens(dead).size > 0) {
        const ti = s.turn;
        for (const sm of botSab(s, ti)) playSab(s, ti, sm, {});
        let m = botMove(s, ti);
        let e = null;
        if (m && m.type === 'copy') { e = copyCard(s, ti, m); if (!e) m = botMove(s, ti); }
        if (m && m.type !== 'copy') { const ex = {}; e = play(s, ti, m, ex); if (!e && ex.reveal) botLearnSearch(s, ti, ex.reveal); }
        else if (!m) e = 'no move';
        if (e && s.phase === 'playing' && s.players[s.turn] === cur) autoPass(s);
        changed = true;
      }
    }
    // кража: вор не выбрал за 30 с - случайная карта (бот - сразу)
    if (s.steal && (now >= s.steal.at + 30000 - 200 || s.players.find((q) => q.id === s.steal.thief)?.ctrl === 'bot')) {
      const ti = s.players.findIndex((q) => q.id === s.steal.thief);
      if (ti >= 0) stealPick(s, ti, s.players[ti].ctrl === 'bot' ? botStealPick(s, ti) : {}, {}); else s.steal = null;
      changed = true;
    }
    // 3) авто-переход к следующему раунду
    if (s.phase === 'roundEnd' && s.nextRoundAt && now >= s.nextRoundAt - 200) {
      if (this.humanTokens(dead).size) nextRound(s); else s.nextRoundAt = null;
      changed = true;
    }
    // 4) пустая комната (живых людей нет - боты не держат комнату)
    if (this.humanTokens(dead).size === 0) {
      if (!s.emptySince) { s.emptySince = now; changed = true; }
      if (now - s.emptySince >= EMPTY_TTL) {
        await this.reportLobby(true);
        for (const ws of this.ctx.getWebSockets()) { try { ws.close(1001, 'room closed'); } catch {} }
        await this.ctx.storage.deleteAll();
        this.st = null;
        return;
      }
    }
    if (changed) { await this.save(); await this.reportLobby(false, dead); this.broadcast(dead); }
    await this.schedule();
  }
}
