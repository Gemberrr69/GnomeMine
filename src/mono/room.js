// Комната Monochrome (Durable Object). Вход, реконнект, корона, кик, чат, таймер хода, боты -
// так же, как в шахте (src/room.js), но со своей логикой партии.
import { accOf, accMap } from '../acc.js';
import { SKIN_IDS } from '../../public/mono/skins.js';
import { DurableObject } from 'cloudflare:workers';
import { hashPw } from '../room.js';
import { newGame, act, autoPass, viewFor, removePlayer, resetToLobby, MIN_PLAYERS, MAX_PLAYERS, TURN_TIMES, KILLS_OPTIONS, ASK_MODES } from './game.js';
import { botMove } from './bot.js';

const rid = () => Math.random().toString(36).slice(2, 10);
const clean = (s, n) => Array.from(String(s || '').replace(new RegExp('[\\u0000-\\u001f\\u200b-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff<>]', 'g'), '').trim()).slice(0, n).join('').trim();
const EMPTY_TTL = 30 * 60 * 1000;
const SWEEP = 30 * 1000;
const DEAD = 150 * 1000;
const OFFLINE_TURN = 25 * 1000;
const MAX_FRAME = 4000;
const GRACE = 20 * 1000;

// ключ игрока для статистики: хэш IP (сам IP нигде не хранится) и хэш токена устройства
async function shortHash(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class MonoRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    this.rate = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.st = (await ctx.storage.get('st')) || null; });
  }
  async save() {
    // готовые записи статистики партий -> общий объект Stats (экземпляр 'mono')
    if (this.st?.statsQueue?.length) {
      const items = this.st.statsQueue;
      this.st.statsQueue = [];
      try {
        const stub = this.env.STATS.get(this.env.STATS.idFromName('mono'));
        const r = await stub.fetch('https://stats/mono/record', { method: 'POST', body: JSON.stringify(items) });
        if (!r.ok) throw new Error('stats ' + r.status);
      } catch { this.st.statsQueue = items.concat(this.st.statsQueue).slice(-20); }
    }
    await this.ctx.storage.put('st', this.st);
  }

  sockets(except) {
    const ex = except instanceof Set ? except : new Set(except ? [except] : []);
    return this.ctx.getWebSockets().filter((ws) => !ex.has(ws));
  }
  humanTokens(except) {
    const set = new Set();
    for (const ws of this.sockets(except)) { const a = ws.deserializeAttachment(); if (a && a.token) set.add(a.token); }
    return set;
  }
  connectedTokens(except) {
    const set = this.humanTokens(except);
    for (const p of this.st?.players || []) if (p.virtual) set.add(p.token);
    return set;
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/init' && req.method === 'POST') {
      if (this.st) return new Response('exists', { status: 409 });
      const b = await req.json();
      this.st = {
        code: b.code, name: clean(b.name, 30) || 'Дело', isPublic: !!b.isPublic,
        pwHash: b.password ? await hashPw(b.code, b.password) : null,
        inviteKey: rid() + rid(), maxPlayers: Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, b.maxPlayers | 0 || MAX_PLAYERS)),
        hostId: null, phase: 'lobby', players: [], log: [], chat: [], createdAt: Date.now(), emptySince: Date.now(),
        turnTime: 60, killsToWin: 3, askMode: 'near', skin: 'ink', banned: [],
      };
      await this.save(); await this.schedule(); await this.reportLobby();
      return Response.json({ code: this.st.code, invite: this.st.inviteKey });
    }
    if (url.pathname === '/info') {
      if (!this.st) return Response.json({ exists: false });
      const s = this.st;
      const humans = this.humanTokens().size;
      return Response.json({ exists: true, game: 'mono', name: s.name, isPublic: s.isPublic, locked: !!s.pwHash, phase: s.phase, players: s.players.length, max: s.maxPlayers, humans });
    }
    if (req.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      const ip = req.headers.get('CF-Connecting-IP') || '';
      pair[1].serializeAttachment({ token: null, ipk: ip ? await shortHash('mono-ip:' + ip) : null });
      if (!this.st) { this.send(pair[1], { type: 'fatal', code: 'gone', text: 'Комната закрыта' }); try { pair[1].close(4404, 'gone'); } catch {} }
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
      if (this.st.testMode && v.meId === this.st.hostId) { // тестировщик видит личности ботов
        v.puppets = {};
        for (const p of this.st.players) if (p.virtual) v.puppets[p.id] = p.identity;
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
    const online = s.players.filter((p) => conn.has(p.token)).length;
    const body = remove || !s.isPublic || online === 0
      ? { remove: s.code }
      : { room: { code: s.code, game: 'mono', name: s.name, locked: !!s.pwHash, players: s.players.length, online, max: s.maxPlayers, phase: s.phase } };
    const sig = JSON.stringify(body);
    if (sig === this.lastReport) return;
    this.lastReport = sig;
    try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('mono')).fetch('https://lobby/update', { method: 'POST', body: sig }); } catch {}
  }

  markOffline(conn) { const now = Date.now(); for (const p of this.st.players) { if (conn.has(p.token)) p.off = null; else if (!p.off) p.off = now; } }
  gone(p, force) { return !p || (p.off && (force || Date.now() - p.off >= GRACE)); }
  fixHost(conn, force = false) {
    const s = this.st;
    this.markOffline(conn);
    const host = s.players.find((p) => p.id === s.hostId);
    if (host && !this.gone(host, force)) return false;
    const next = s.players.find((p) => conn.has(p.token) && !p.virtual);
    if (!next || next.id === s.hostId) { if (!host) s.hostId = (s.players.find((q) => !q.virtual) || s.players[0])?.id || null; return false; }
    s.hostId = next.id;
    s.chat.push({ ts: Date.now(), sys: true, text: `${next.name} теперь главный в комнате.` });
    return true;
  }
  dropOffline(conn, force = false) {
    const s = this.st;
    if (s.phase !== 'lobby') return;
    this.markOffline(conn);
    const gone = s.players.filter((p) => this.gone(p, force));
    if (!gone.length) return;
    s.players = s.players.filter((p) => !gone.includes(p));
    for (const p of gone) s.chat.push({ ts: Date.now(), sys: true, text: `${p.name} ушёл.` });
  }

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
    }
    if (s.emptySince) t.push(s.emptySince + EMPTY_TTL);
    for (const p of s.players) if (p.off && (s.phase === 'lobby' || p.id === s.hostId)) t.push(p.off + GRACE + 300);
    if (t.length) await this.ctx.storage.setAlarm(Math.max(now + 300, Math.min(...t)));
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
      if (att.token && att.token !== token) return;
      if (s.banned?.includes(token)) { this.send(ws, { type: 'fatal', code: 'kicked', text: 'Тебя исключили из этой комнаты' }); return ws.close(4005, 'kicked'); }
      let p = s.players.find((q) => q.token === token);
      if (!p) {
        const byKey = msg.key && msg.key === s.inviteKey;
        if (s.pwHash && !byKey && (!msg.password || (await hashPw(s.code, String(msg.password))) !== s.pwHash)) {
          this.send(ws, { type: 'fatal', code: 'password', text: 'Неверный пароль' }); return ws.close(4001, 'password');
        }
        if (s.phase !== 'lobby') { this.send(ws, { type: 'fatal', code: 'started', text: 'Партия уже идёт' }); return ws.close(4002, 'started'); }
        if (s.players.length >= s.maxPlayers) { this.send(ws, { type: 'fatal', code: 'full', text: 'Комната заполнена' }); return ws.close(4003, 'full'); }
        let name = clean(msg.name, 20) || 'Агент';
        const base = name; let k = 2;
        while (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${base} ${k++}`;
        p = { id: rid(), token, name, kills: 0, identity: null };
        s.players.push(p);
        s.chat.push({ ts: Date.now(), sys: true, text: `${name} заходит.` });
      } else if (msg.name && s.phase === 'lobby') {
        const nm = clean(msg.name, 20);
        if (nm && !s.players.some((q) => q !== p && q.name.toLowerCase() === nm.toLowerCase())) p.name = nm;
      }
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && other.deserializeAttachment()?.token === token) {
          this.send(other, { type: 'fatal', code: 'replaced', text: 'Игра открыта в другой вкладке' });
          other.serializeAttachment({ token: null });
          try { other.close(4004, 'replaced'); } catch {}
        }
      }
      p.acc = accOf(msg.acc); // профиль сайта: аватарка и меню игрока
      ws.serializeAttachment({ token, seen: Date.now(), ipk: att.ipk || null });
      p.ipk = att.ipk || p.ipk || null;
      p.tk ||= await shortHash('mono-tk:' + token);
      s.emptySince = null;
      if (!s.hostId || !s.players.find((q) => q.id === s.hostId)) s.hostId = p.id;
      this.fixHost(this.connectedTokens());
      await this.save(); await this.schedule(); await this.reportLobby();
      this.broadcast();
      return;
    }

    const token = att.token;
    let pIdx = s.players.findIndex((q) => q.token === token);
    if (pIdx < 0) return;
    const isHost = s.players[pIdx].id === s.hostId;
    if (msg.as && isHost && s.testMode && ['shift', 'ask', 'kill'].includes(msg.type)) {
      const vi = s.players.findIndex((q) => q.id === msg.as && q.virtual);
      if (vi < 0) return this.send(ws, { type: 'error', text: 'Нет такого бота' });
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
      case 'settings': {
        if (!isHost) { err = 'Настройки меняет главный'; break; }
        if (TURN_TIMES.includes(msg.turnTime)) s.turnTime = msg.turnTime;
        if (KILLS_OPTIONS.includes(msg.killsToWin)) { if (s.phase !== 'lobby') { err = 'Только в лобби'; break; } s.killsToWin = msg.killsToWin; }
        if (SKIN_IDS.includes(msg.skin)) { if (s.phase !== 'lobby') { err = 'Только в лобби'; break; } s.skin = msg.skin; }
        if (ASK_MODES.includes(msg.askMode)) { if (s.phase !== 'lobby') { err = 'Только в лобби'; break; } s.askMode = msg.askMode; }
        if (typeof msg.testMode === 'boolean') {
          if (s.phase !== 'lobby') { err = 'Только в лобби'; break; }
          s.testMode = msg.testMode;
          if (!s.testMode) s.players = s.players.filter((q) => !q.virtual);
        }
        break;
      }
      case 'addBot': {
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        if (s.phase !== 'lobby') { err = 'Только в лобби'; break; }
        if (s.players.length >= MAX_PLAYERS) { err = 'Максимум 10 игроков'; break; }
        let n = 1; while (s.players.some((q) => q.name === `Бот${n}`)) n++;
        s.players.push({ id: rid(), token: 'bot-' + rid() + rid(), name: `Бот${n}`, kills: 0, identity: null, virtual: true, ctrl: 'bot' });
        if (s.players.length > s.maxPlayers) s.maxPlayers = s.players.length;
        break;
      }
      case 'removeBot': {
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        const bi = s.players.findIndex((q) => q.id === msg.id && q.virtual);
        if (bi < 0) break;
        if (s.phase === 'lobby') s.players.splice(bi, 1); else removePlayer(s, bi);
        break;
      }
      case 'start':
      case 'restart': {
        if (!isHost) { err = 'Начинает главный'; break; }
        if (msg.type === 'start' && s.phase !== 'lobby') { err = 'Партия уже идёт'; break; }
        const conn = this.connectedTokens();
        if (msg.type === 'restart') s.players = s.players.filter((q) => conn.has(q.token));
        else this.dropOffline(conn, true);
        if (s.players.length < MIN_PLAYERS) { err = `Нужно минимум ${MIN_PLAYERS} игрока`; break; }
        newGame(s);
        break;
      }
      case 'toLobby':
        if (!isHost) { err = 'Только главный'; break; }
        resetToLobby(s);
        this.dropOffline(this.connectedTokens(), true);
        this.fixHost(this.connectedTokens());
        break;
      case 'kick': {
        if (!isHost) { err = 'Выгонять может главный'; break; }
        const t = s.players.find((q) => q.id === msg.id);
        if (!t || t.id === p.id) break;
        if (s.phase !== 'lobby') {
          if (this.connectedTokens().has(t.token)) { err = 'Во время партии можно исключить только того, кто не в сети'; break; }
          removePlayer(s, s.players.indexOf(t));
        } else s.players = s.players.filter((q) => q !== t);
        s.banned = [...(s.banned || []), t.token].slice(-50);
        s.chat.push({ ts: Date.now(), sys: true, text: `${t.name} исключён.` });
        for (const w of this.ctx.getWebSockets()) {
          if (w.deserializeAttachment()?.token === t.token) {
            this.send(w, { type: 'fatal', code: 'kicked', text: 'Тебя исключили из комнаты' });
            w.serializeAttachment({ token: null });
            try { w.close(4005, 'kicked'); } catch {}
          }
        }
        break;
      }
      case 'leave': {
        ws.serializeAttachment({ token: null });
        if (s.phase === 'lobby') { s.players.splice(pIdx, 1); s.chat.push({ ts: Date.now(), sys: true, text: `${p.name} ушёл.` }); }
        this.fixHost(this.connectedTokens(ws), p.id === s.hostId);
        try { ws.close(1000, 'leave'); } catch {}
        break;
      }
      case 'skip': {
        if (s.phase !== 'playing') break;
        if (!isHost) { err = 'Пропустить ход может главный'; break; }
        if (this.connectedTokens().has(s.players[s.turn].token)) { err = 'Игрок в сети, ждём'; break; }
        autoPass(s);
        break;
      }
      case 'shift': case 'ask': case 'kill':
        err = act(s, pIdx, msg, extra);
        break;
      default: return;
    }
    if (err) return this.send(ws, { type: 'error', text: err });
    await this.afterChange(extra);
    if (s.phase !== phaseBefore || ['kick', 'leave', 'toLobby', 'start', 'restart'].includes(msg.type)) await this.reportLobby(false, msg.type === 'leave' ? ws : undefined);
  }

  async afterChange(extra = {}) {
    await this.save();
    await this.schedule();
    this.broadcast();
    if (extra.victim) {
      const v = this.st.players.find((q) => q.id === extra.victim);
      for (const w of this.ctx.getWebSockets()) if (v && w.deserializeAttachment()?.token === v.token) this.send(w, { type: 'newIdentity', identity: v.identity });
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
    await this.save(); await this.schedule(); await this.reportLobby(false, gone);
    this.broadcast(gone);
  }
  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'closed'); } catch {} await this.onDisconnect(ws); }
  async webSocketError(ws) { await this.onDisconnect(ws); }

  async alarm() {
    const s = this.st;
    if (!s) return;
    const now = Date.now();
    let changed = false;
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
    const humans = this.humanTokens(dead).size > 0;
    const extra = {};
    if (s.phase === 'playing' && humans) {
      const cur = s.players[s.turn];
      if (cur && cur.ctrl === 'bot' && s.testMode) {
        const ti = s.turn;
        if (act(s, ti, botMove(s, ti), extra)) autoPass(s);
        changed = true;
      } else if ((s.turnDeadline && now >= s.turnDeadline - 200) || (cur && !conn.has(cur.token) && now >= (s.turnStartedAt || 0) + OFFLINE_TURN - 200)) {
        autoPass(s); changed = true;
      }
    }
    if (!humans) {
      if (!s.emptySince) { s.emptySince = now; changed = true; }
      if (now - s.emptySince >= EMPTY_TTL) {
        await this.reportLobby(true);
        for (const ws of this.ctx.getWebSockets()) { try { ws.close(1001, 'room closed'); } catch {} }
        await this.ctx.storage.deleteAll();
        this.st = null;
        return;
      }
    }
    if (changed) { await this.afterChange(extra); await this.reportLobby(false, dead); }
    else await this.schedule();
  }
}
