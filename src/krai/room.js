import { DurableObject } from 'cloudflare:workers';
import { accOf, accMap } from '../acc.js';
// Комната «Хлебного края» (Durable Object KraiRoom, binding KRAI). Лобби - общий Lobby с именем 'krai'.
import { newGame, setupPlace, roll, discard, robber, steal, build, buyDev, playDev, endTurn, bank, offer, acceptOffer, declineOffer, timeout, autoAct, pending, viewFor, removePlayer, defaultSettings, MIN_PLAYERS, MAX_PLAYERS, SIZE_KEYS, TARGETS, TIMERS } from './game.js';
import { botSetup, botDiscard, botRobber, botSteal, botMain, botReply } from './bot.js';

const rid = () => Math.random().toString(36).slice(2, 10);
const clean = (s, n) => Array.from(String(s || '').replace(new RegExp('[\\u0000-\\u001f\\u200b-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff<>]', 'g'), '').trim()).slice(0, n).join('').trim();
const EMPTY_TTL = 30 * 60 * 1000, SWEEP = 30 * 1000, DEAD = 150 * 1000, GRACE = 60 * 1000, MAX_FRAME = 4000, MAXP = MAX_PLAYERS, AFK = 25 * 1000;

async function hashPw(code, pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + ':' + pw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class KraiRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    this.rate = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.st = (await ctx.storage.get('st')) || null;
    });
  }
  async save() { await this.ctx.storage.put('st', this.st); }
  sockets(except) { const ex = except instanceof Set ? except : new Set(except ? [except] : []); return this.ctx.getWebSockets().filter((w) => !ex.has(w)); }
  humans(except) { const s = new Set(); for (const w of this.sockets(except)) { const a = w.deserializeAttachment(); if (a?.token) s.add(a.token); } return s; }
  conn(except) { const s = this.humans(except); for (const p of this.st?.players || []) if (p.virtual) s.add(p.token); return s; }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch {} }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/init' && req.method === 'POST') {
      if (this.st) return new Response('exists', { status: 409 });
      const b = await req.json();
      this.st = {
        code: b.code, name: clean(b.name, 30) || 'Хлебный край', isPublic: !!b.isPublic,
        pwHash: b.password ? await hashPw(b.code, b.password) : null, inviteKey: rid() + rid(),
        maxPlayers: Math.min(MAXP, Math.max(3, b.maxPlayers | 0 || 4)), hostId: null, phase: 'lobby', players: [],
        log: [], chat: [], emptySince: Date.now(), settings: defaultSettings(), banned: [],
      };
      await this.save(); await this.schedule(); await this.report();
      return Response.json({ code: this.st.code, invite: this.st.inviteKey });
    }
    if (url.pathname === '/info') {
      if (!this.st) return Response.json({ exists: false });
      const s = this.st, humans = this.humans().size;
      if (!humans && !s.emptySince) { s.emptySince = Date.now(); await this.save(); await this.schedule(); }
      return Response.json({ exists: true, game: 'krai', name: s.name, isPublic: s.isPublic, locked: !!s.pwHash, phase: s.phase, players: s.players.length, max: s.maxPlayers, humans });
    }
    if (req.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ token: null });
      if (!this.st) { this.send(pair[1], { type: 'fatal', code: 'gone', text: 'Комната закрыта' }); try { pair[1].close(4404, 'gone'); } catch {} }
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return new Response('not found', { status: 404 });
  }

  broadcast(except) {
    const acc = accMap(this.st.players);
    const c = this.conn(except);
    for (const ws of this.sockets(except)) {
      const a = ws.deserializeAttachment();
      if (a?.token) { this.send(ws, { ...viewFor(this.st, a.token, c), acc }); }
    }
  }

  async report(remove = false, except) {
    if (!this.st) return;
    const s = this.st, h = this.humans(except);
    const online = s.players.filter((p) => h.has(p.token)).length;
    const body = remove || !s.isPublic || online === 0 ? { remove: s.code } : { room: { game: 'krai', code: s.code, name: s.name, locked: !!s.pwHash, players: s.players.length, online, max: s.maxPlayers, phase: s.phase === 'lobby' ? 'lobby' : 'playing' } };
    const sig = JSON.stringify(body);
    if (sig === this.lastReport) return;
    this.lastReport = sig;
    try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('krai')).fetch('https://lobby/update', { method: 'POST', body: sig }); } catch {}
  }

  markOffline(c) { const now = Date.now(); for (const p of this.st.players) { if (c.has(p.token)) p.off = null; else if (!p.off) p.off = now; } }
  gone(p, force) { return !p || (p.off && (force || Date.now() - p.off >= GRACE)); }
  fixHost(c, force = false) {
    const s = this.st; this.markOffline(c);
    const host = s.players.find((p) => p.id === s.hostId);
    if (host && !host.virtual && !this.gone(host, force)) return false;
    const next = s.players.find((p) => !p.virtual && c.has(p.token));
    if (!next || next.id === s.hostId) return false;
    s.hostId = next.id; s.chat.push({ ts: Date.now(), sys: true, text: `${next.name} теперь создатель комнаты.` });
    return true;
  }
  dropOffline(c, force = false) {
    const s = this.st; if (s.phase !== 'lobby') return;
    this.markOffline(c);
    const g = s.players.filter((p) => !p.virtual && this.gone(p, force));
    if (!g.length) return;
    s.players = s.players.filter((p) => !g.includes(p));
    for (const p of g) s.chat.push({ ts: Date.now(), sys: true, text: `${p.name} уходит.` });
  }

  async schedule() {
    const s = this.st; if (!s) return;
    const now = Date.now(), t = [];
    const hum = this.humans().size > 0;
    if (this.ctx.getWebSockets().length) t.push(now + SWEEP);
    if (hum && s.phase !== 'lobby' && s.phase !== 'end') {
      if (s.deadline) t.push(s.deadline);
      if (s.settings.testMode && this.botPending()) t.push(now + (s.botDelay || 900));
      for (const p of s.players) if (p.off && pending(s).includes(p.id)) t.push(p.off + AFK + 100); // ход за ушедшего в офлайн
    }
    if (s.emptySince) t.push(s.emptySince + EMPTY_TTL);
    for (const p of s.players) if (p.off && (s.phase === 'lobby' || p.id === s.hostId)) t.push(p.off + GRACE + 300);
    if (t.length) await this.ctx.storage.setAlarm(Math.max(now + 200, Math.min(...t)));
  }
  bots() { return this.st.players.filter((p) => p.virtual); }
  // предложения обмена, на которые бот ещё не ответил
  botOffers() {
    const s = this.st; if (s.phase !== 'main') return [];
    const out = [];
    for (const o of s.offers) for (const b of this.bots()) {
      if (b.id === o.from || s.out[b.id] || o.no.includes(b.id)) continue;
      if (o.to ? o.to === b.id : o.from === s.cur) out.push([b, o]);
    }
    return out;
  }
  botPending() { const pend = pending(this.st); return this.bots().some((p) => pend.includes(p.id)) || this.botOffers().length > 0; }
  runBots() {
    const s = this.st, ph = s.phase;
    for (const [b, o] of this.botOffers()) { if (botReply(s, b, o) && !acceptOffer(s, b, { id: o.id })) return; declineOffer(s, b, { id: o.id }); }
    for (const p of this.bots()) {
      if (s.phase !== ph || !pending(s).includes(p.id)) continue;
      let e = null;
      if (ph === 'setup') e = setupPlace(s, p, botSetup(s, p));
      else if (ph === 'roll') e = roll(s, p);
      else if (ph === 'discard') e = discard(s, p, botDiscard(s, p));
      else if (ph === 'robber') e = robber(s, p, botRobber(s, p));
      else if (ph === 'steal') e = steal(s, p, botSteal(s, p));
      else if (ph === 'main') {
        const a = botMain(s, p);
        e = a.type === 'build' ? build(s, p, a) : a.type === 'buyDev' ? buyDev(s, p) : a.type === 'playDev' ? playDev(s, p, a) : a.type === 'bank' ? bank(s, p, a) : endTurn(s, p);
      }
      if (e) autoAct(s, p); // бот ошибся - ход за него как за ушедшего
      if (ph !== 'discard') break;
    }
  }
  // игроки не в сети дольше AFK: ход за них
  afk(c) {
    const s = this.st, now = Date.now(); let ch = false;
    for (const p of [...s.players]) if (!p.virtual && !c.has(p.token) && p.off && now - p.off >= AFK && pending(s).includes(p.id)) { autoAct(s, p); ch = true; }
    return ch;
  }
  limited(k, ms, n) { const now = Date.now(); const a = (this.rate.get(k) || []).filter((x) => now - x < ms); if (a.length >= n) return true; a.push(now); this.rate.set(k, a); return false; }

  setSettings(m) {
    const s = this.st, cur = s.settings, lobby = s.phase === 'lobby';
    const set = (k, ok) => { if (m[k] !== undefined && ok(m[k])) cur[k] = m[k]; };
    if (lobby) {
      set('size', (v) => SIZE_KEYS.includes(v));
      set('target', (v) => TARGETS.includes(v));
      set('timer', (v) => TIMERS.includes(v));
      set('friendly', (v) => typeof v === 'boolean');
      set('chat', (v) => typeof v === 'boolean');
    } else if (Object.keys(m).some((k) => !['type', 'testMode', 'botDelay'].includes(k))) return 'Настройки меняются в лобби';
    if (typeof m.testMode === 'boolean') {
      if (!m.testMode && !lobby) return 'Выключить можно в лобби';
      cur.testMode = m.testMode;
      if (!cur.testMode) s.players = s.players.filter((q) => !q.virtual);
    }
    if (typeof m.botDelay === 'number' && cur.testMode) s.botDelay = Math.max(30, Math.min(5000, m.botDelay | 0));
    return null;
  }

  async webSocketMessage(ws, raw) {
    if (!this.st) return;
    if (raw === 'ping') { try { ws.send('pong'); } catch {} return; }
    if (typeof raw !== 'string' || raw.length > MAX_FRAME) return;
    let msg; try { msg = JSON.parse(raw); } catch { return; }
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
        if (s.pwHash && !byKey && (!msg.password || (await hashPw(s.code, String(msg.password))) !== s.pwHash)) { this.send(ws, { type: 'fatal', code: 'password', text: 'Неверный пароль' }); return ws.close(4001, 'password'); }
        if (s.phase !== 'lobby') { this.send(ws, { type: 'fatal', code: 'started', text: 'Игра уже идёт, войти нельзя' }); return ws.close(4002, 'started'); }
        if (s.players.length >= s.maxPlayers) { this.send(ws, { type: 'fatal', code: 'full', text: 'Комната заполнена' }); return ws.close(4003, 'full'); }
        let name = clean(msg.name, 18) || 'Игрок'; const base = name; let k = 2;
        while (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${base} ${k++}`;
        p = { id: rid(), token, name };
        s.players.push(p);
        s.chat.push({ ts: Date.now(), sys: true, text: `${name} заходит в комнату.` });
      }
      for (const o of this.ctx.getWebSockets()) if (o !== ws && o.deserializeAttachment()?.token === token) { this.send(o, { type: 'fatal', code: 'replaced', text: 'Игра открыта в другой вкладке' }); o.serializeAttachment({ token: null }); try { o.close(4004, 'replaced'); } catch {} }
      p.acc = accOf(msg.acc); // профиль сайта: аватарка и меню игрока
      ws.serializeAttachment({ token, seen: Date.now() });
      s.emptySince = null;
      if (!s.hostId || !s.players.find((q) => q.id === s.hostId)) s.hostId = p.id;
      this.fixHost(this.conn());
      await this.save(); await this.schedule(); await this.report(); this.broadcast();
      return;
    }

    const token = att.token;
    const pIdx = s.players.findIndex((q) => q.token === token);
    if (pIdx < 0) return;
    const p = s.players[pIdx];
    const isHost = p.id === s.hostId;
    let err = null; const before = s.phase;

    switch (msg.type) {
      case 'chat': {
        if (s.settings.chat === false) return this.send(ws, { type: 'error', text: 'Чат выключен' });
        const text = clean(msg.text, 200); if (!text) return;
        if (this.limited(token + ':c', 5000, 4)) return this.send(ws, { type: 'error', text: 'Не так быстро' });
        s.chat.push({ ts: Date.now(), from: p.name, pid: p.id, text }); if (s.chat.length > 60) s.chat.splice(0, s.chat.length - 60);
        break;
      }
      case 'settings':
        if (!isHost) { err = 'Настройки меняет создатель комнаты'; break; }
        err = this.setSettings(msg);
        break;
      case 'addBot': {
        if (!isHost || !s.settings.testMode) { err = 'Только в режиме тестировщика'; break; }
        if (s.phase !== 'lobby') { err = 'Добавлять можно в лобби'; break; }
        if (s.players.length >= MAXP) { err = `Максимум ${MAXP} игроков`; break; }
        let n = 1; while (s.players.some((q) => q.name === `Бот${n}`)) n++;
        s.players.push({ id: rid(), token: 'bot-' + rid() + rid(), name: `Бот${n}`, virtual: true });
        if (s.players.length > s.maxPlayers) s.maxPlayers = s.players.length;
        break;
      }
      case 'removeBot': {
        if (!isHost || !s.settings.testMode) break;
        const bi = s.players.findIndex((q) => q.id === msg.id && q.virtual);
        if (bi >= 0) { if (s.phase === 'lobby') s.players.splice(bi, 1); else removePlayer(s, bi); }
        break;
      }
      case 'start':
      case 'restart': {
        if (!isHost) { err = 'Начинает создатель комнаты'; break; }
        if (msg.type === 'start' && s.phase !== 'lobby') { err = 'Игра уже идёт'; break; }
        this.dropOffline(this.conn(), true);
        const c = this.conn();
        if (msg.type === 'restart') s.players = s.players.filter((q) => c.has(q.token));
        if (s.players.length < MIN_PLAYERS) { err = `Нужно минимум ${MIN_PLAYERS} игрока`; break; }
        if (s.players.length > 4) s.settings.size = 'big'; // 5-6 только на большом поле
        newGame(s);
        break;
      }
      case 'toLobby':
        if (!isHost) { err = 'Только создатель комнаты'; break; }
        s.phase = 'lobby'; s.deadline = null; s.result = null; s.out = {}; s.offers = []; s.log = []; s.cur = null;
        s.players = s.players.filter((q) => q.virtual || this.conn().has(q.token));
        break;
      case 'place': err = setupPlace(s, p, { v: msg.v, e: msg.e }); break;
      case 'roll': err = roll(s, p); break;
      case 'discard': err = discard(s, p, { res: msg.res }); break;
      case 'robber': err = robber(s, p, { hex: msg.hex }); break;
      case 'steal': err = steal(s, p, { target: String(msg.target || '') }); break;
      case 'build': err = build(s, p, { kind: String(msg.kind || ''), at: msg.at }); break;
      case 'buyDev': err = buyDev(s, p); break;
      case 'playDev': err = playDev(s, p, { k: String(msg.k || ''), a: msg.a, b: msg.b, res: msg.res }); break;
      case 'bank': err = bank(s, p, { give: msg.give, want: msg.want }); break;
      case 'offer':
        if (this.limited(token + ':o', 5000, 6)) return this.send(ws, { type: 'error', text: 'Не так быстро' });
        err = offer(s, p, { to: typeof msg.to === 'string' ? msg.to : null, give: msg.give, want: msg.want }); break;
      case 'accept': err = acceptOffer(s, p, { id: msg.id | 0 }); break;
      case 'decline': err = declineOffer(s, p, { id: msg.id | 0 }); break;
      case 'end': err = endTurn(s, p); break;
      case 'kick': {
        if (!isHost) { err = 'Выгонять может создатель'; break; }
        const t = s.players.find((q) => q.id === msg.id);
        if (!t || t.id === p.id) break;
        if (s.phase !== 'lobby' && s.phase !== 'end') {
          if (this.humans().has(t.token)) { err = 'Во время игры можно исключить только того, кто не в сети'; break; }
          removePlayer(s, s.players.indexOf(t));
        } else s.players = s.players.filter((q) => q !== t);
        s.banned = [...(s.banned || []), t.token].slice(-50);
        for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.token === t.token) { this.send(w, { type: 'fatal', code: 'kicked', text: 'Тебя исключили из комнаты' }); w.serializeAttachment({ token: null }); try { w.close(4005, 'kicked'); } catch {} }
        break;
      }
      case 'leave':
        ws.serializeAttachment({ token: null });
        if (s.phase === 'lobby') { s.players.splice(pIdx, 1); s.chat.push({ ts: Date.now(), sys: true, text: `${p.name} уходит.` }); }
        else if (s.phase !== 'end') removePlayer(s, pIdx);
        this.fixHost(this.conn(ws), p.id === s.hostId);
        try { ws.close(1000, 'leave'); } catch {}
        break;
      default: return;
    }
    if (err) return this.send(ws, { type: 'error', text: err });
    await this.save(); await this.schedule();
    if (s.phase !== before || ['kick', 'leave', 'toLobby', 'start', 'restart'].includes(msg.type)) await this.report(false, msg.type === 'leave' ? ws : undefined);
    this.broadcast();
  }

  async onDisconnect(g) {
    if (!this.st) return;
    g.serializeAttachment({ token: null });
    const c = this.conn(g);
    this.dropOffline(c); this.fixHost(c);
    if (this.humans(g).size === 0) this.st.emptySince = Date.now();
    await this.save(); await this.schedule(); await this.report(false, g); this.broadcast(g);
  }
  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'closed'); } catch {} await this.onDisconnect(ws); }
  async webSocketError(ws) { await this.onDisconnect(ws); }

  async alarm() {
    const s = this.st; if (!s) return;
    const now = Date.now(); let changed = false;
    const dead = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() || {}; if (!a.token) continue;
      const pingAt = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0;
      if (now - Math.max(a.seen || 0, pingAt) > DEAD) dead.add(ws);
    }
    for (const ws of dead) { ws.serializeAttachment({ token: null }); try { ws.close(4006, 'timeout'); } catch {} }
    const c = this.conn(dead), hum = this.humans(dead).size > 0;
    const n0 = s.players.length; this.dropOffline(c);
    if (dead.size || s.players.length !== n0) changed = true;
    if (this.fixHost(c)) changed = true;
    if (hum && s.phase !== 'lobby' && s.phase !== 'end') {
      if (this.afk(c)) changed = true;
      if (s.deadline && now >= s.deadline - 200) { timeout(s); changed = true; }
      else if (s.settings.testMode && this.botPending()) { this.runBots(); changed = true; }
    }
    if (!hum) {
      if (!s.emptySince) { s.emptySince = now; changed = true; }
      if (now - s.emptySince >= EMPTY_TTL) {
        await this.report(true);
        for (const ws of this.ctx.getWebSockets()) { try { ws.close(1001, 'room closed'); } catch {} }
        await this.ctx.storage.deleteAll(); this.st = null; return;
      }
    }
    if (changed) { await this.save(); await this.report(false, dead); this.broadcast(dead); }
    await this.schedule();
  }
}
