import { DurableObject } from 'cloudflare:workers';
import { accOf, accMap } from '../acc.js';
// Комната «Издателя» (Durable Object IzdatelRoom, binding IZDATEL). Лобби - общий Lobby с именем 'izdatel'.
import * as G from './game.js';
import { botMove, botBid, botAnswer, botOffer } from './bot.js';

const rid = () => Math.random().toString(36).slice(2, 10);
const clean = (s, n) => Array.from(String(s || '').replace(new RegExp('[\\u0000-\\u001f\\u200b-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff<>]', 'g'), '').trim()).slice(0, n).join('').trim();
const EMPTY_TTL = 30 * 60 * 1000, SWEEP = 30 * 1000, DEAD = 150 * 1000, GRACE = 20 * 1000, OFFLINE_WAIT = 25 * 1000, MAX_FRAME = 4000;
const MAXP = G.MAX_PLAYERS;
export const REACTIONS = ['lol', 'ok', 'angry', 'think', 'sad', 'clap', 'money', 'evil'];
const GAME_MSGS = ['roll', 'buy', 'decline', 'bid', 'upgrade', 'mortgage', 'payJail', 'useUnjail', 'endTurn', 'bankrupt', 'propose', 'answer', 'cancelOffer', 'pick', 'sellMort'];

async function hashPw(code, pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + ':' + pw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// одно игровое действие (общий вход для людей, тестировщика и ботов)
export function apply(s, i, m) {
  switch (m?.type) {
    case 'roll': return G.roll(s, i);
    case 'buy': return G.buy(s, i);
    case 'decline': return G.decline(s, i);
    case 'bid': return G.bid(s, i, m.amount);
    case 'upgrade': return G.upgrade(s, i, m.cell | 0, m.dir === -1 ? -1 : 1);
    case 'mortgage': return G.mortgage(s, i, m.cell | 0, !!m.on);
    case 'payJail': return G.payJail(s, i);
    case 'useUnjail': return G.useUnjail(s, i);
    case 'endTurn': return G.endTurn(s, i);
    case 'bankrupt': return G.bankrupt(s, i);
    case 'propose': return G.propose(s, i, m.offer);
    case 'answer': return G.answer(s, i, String(m.from || ''), !!m.accept);
    case 'cancelOffer': return G.cancelOffer(s, i);
    case 'pick': return G.pick(s, i, m.cell);
    case 'sellMort': return G.sellMort(s, i, m.cell | 0);
  }
  return 'Непонятное действие';
}

export class IzdatelRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    this.rate = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.st = (await ctx.storage.get('st')) || null; });
  }
  async save() { if (this.st) G.autoEnd(this.st); await this.ctx.storage.put('st', this.st); }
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
        code: b.code, name: clean(b.name, 30) || 'Студия', isPublic: !!b.isPublic,
        pwHash: b.password ? await hashPw(b.code, b.password) : null, inviteKey: rid() + rid(),
        maxPlayers: Math.min(MAXP, Math.max(2, b.maxPlayers | 0 || MAXP)), hostId: null, phase: 'lobby', players: [],
        log: [], chat: [], emptySince: Date.now(), turnTime: 90, startMoney: 1500, banned: [],
      };
      await this.save(); await this.schedule(); await this.report();
      return Response.json({ code: this.st.code, invite: this.st.inviteKey });
    }
    if (url.pathname === '/info') {
      if (!this.st) return Response.json({ exists: false });
      const s = this.st, humans = this.humans().size;
      if (!humans && !s.emptySince) { s.emptySince = Date.now(); await this.save(); await this.schedule(); }
      return Response.json({ exists: true, game: 'izdatel', name: s.name, isPublic: s.isPublic, locked: !!s.pwHash, phase: s.phase, players: s.players.length, max: s.maxPlayers, humans });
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
    const s = this.st;
    for (const ws of this.sockets(except)) {
      const a = ws.deserializeAttachment();
      if (!a?.token) continue;
      const v = G.viewFor(s, a.token, c);
      // тестировщик видит сделки своих виртуальных игроков
      if (s.testMode && v.meId === s.hostId) {
        const virt = new Set(s.players.filter((p) => p.virtual).map((p) => p.id));
        for (const [from, o] of Object.entries(s.offers || {})) if (virt.has(from) || virt.has(o.to)) v.offers[from] = o;
      }
      v.acc = acc;
      this.send(ws, v);
    }
  }

  async report(remove = false, except) {
    if (!this.st) return;
    const s = this.st, h = this.humans(except);
    const online = s.players.filter((p) => h.has(p.token)).length;
    const body = remove || !s.isPublic || online === 0 ? { remove: s.code } : { room: { game: 'izdatel', code: s.code, name: s.name, locked: !!s.pwHash, players: s.players.length, online, max: s.maxPlayers, phase: s.phase === 'lobby' ? 'lobby' : 'playing' } };
    const sig = JSON.stringify(body);
    if (sig === this.lastReport) return;
    this.lastReport = sig;
    try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('izdatel')).fetch('https://lobby/update', { method: 'POST', body: sig }); } catch {}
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

  // кто сейчас должен действовать (debt - должник, иначе тот, чей ход)
  actor() {
    const s = this.st;
    if (s.debt) return s.players.findIndex((p) => p.id === s.debt.pid);
    return s.turn;
  }
  botPending() {
    const s = this.st;
    if (s.phase !== 'playing') return false;
    const bot = (p) => p?.virtual && p.ctrl === 'bot' && !p.out;
    if (s.auction) return s.players.some((p, i) => bot(p) && botBid(s, i));
    if (Object.values(s.offers || {}).some((o) => bot(s.players.find((p) => p.id === o.to)))) return true;
    return bot(s.players[this.actor()]);
  }
  runBots() {
    const s = this.st;
    const bot = (p) => p?.virtual && p.ctrl === 'bot' && !p.out;
    for (const [from, o] of Object.entries(s.offers || {})) {
      const i = s.players.findIndex((p) => p.id === o.to);
      if (bot(s.players[i])) { G.answer(s, i, from, botAnswer(s, i, o)); return; }
    }
    if (s.auction) {
      for (const [i, p] of s.players.entries()) { if (!bot(p)) continue; const m = botBid(s, i); if (m) { apply(s, i, m); return; } }
      return;
    }
    const i = this.actor(), p = s.players[i];
    if (!bot(p)) return;
    if (s.step === 'done' && Math.random() < 0.3) { const o = botOffer(s, i); if (o && !G.propose(s, i, o)) return; }
    const m = botMove(s, i);
    if (!m || apply(s, i, m)) G.timeout(s);
  }
  limited(k, ms, n) { const now = Date.now(); const a = (this.rate.get(k) || []).filter((x) => now - x < ms); if (a.length >= n) return true; a.push(now); this.rate.set(k, a); return false; }

  async schedule() {
    const s = this.st; if (!s) return;
    const now = Date.now(), t = [];
    const hum = this.humans().size > 0;
    if (this.ctx.getWebSockets().length) t.push(now + SWEEP);
    if (hum && s.phase === 'playing') {
      if (s.auction) t.push(s.auction.endsAt);
      else if (s.turnDeadline) t.push(s.turnDeadline);
      if (s.testMode && this.botPending()) t.push(now + (s.botDelay || 700));
      const a = s.players[this.actor()];
      if (a && !a.virtual && !this.humans().has(a.token)) t.push(now + OFFLINE_WAIT);
    }
    if (s.emptySince) t.push(s.emptySince + EMPTY_TTL);
    for (const p of s.players) if (p.off && (s.phase === 'lobby' || p.id === s.hostId)) t.push(p.off + GRACE + 300);
    if (t.length) await this.ctx.storage.setAlarm(Math.max(now + 200, Math.min(...t)));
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
        let name = clean(msg.name, 20) || 'Издатель'; const base = name; let k = 2;
        while (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${base} ${k++}`;
        p = { id: rid(), token, name };
        s.players.push(p);
        s.chat.push({ ts: Date.now(), sys: true, text: `${name} заходит в студию.` });
        this.autoStart();
      }
      p.av = typeof msg.av === 'string' && /^\/api\/avatar\/[0-9a-f]{16}\?v=\d{1,9}$/.test(msg.av) ? msg.av : null; // аватарка общего профиля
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
    let pIdx = s.players.findIndex((q) => q.token === token);
    if (pIdx < 0) return;
    const isHost = s.players[pIdx].id === s.hostId;
    if (msg.as && isHost && s.testMode && GAME_MSGS.includes(msg.type)) {
      const vi = s.players.findIndex((q) => q.id === msg.as && q.virtual);
      if (vi < 0) return this.send(ws, { type: 'error', text: 'Нет такого виртуального игрока' });
      pIdx = vi;
    }
    const p = s.players[pIdx];
    let err = null; const before = s.phase;

    if (GAME_MSGS.includes(msg.type)) {
      if (s.phase !== 'playing') return this.send(ws, { type: 'error', text: 'Игра не идёт' });
      if (this.limited(token + ':g', 2000, 20)) return this.send(ws, { type: 'error', text: 'Не так быстро' });
      err = apply(s, pIdx, msg);
    } else switch (msg.type) {
      case 'chat': {
        const text = clean(msg.text, 200); if (!text) return;
        if (this.limited(token + ':c', 5000, 4)) return this.send(ws, { type: 'error', text: 'Не так быстро' });
        s.chat.push({ ts: Date.now(), from: p.name, pid: p.id, text }); if (s.chat.length > 60) s.chat.splice(0, s.chat.length - 60);
        break;
      }
      case 'react': {
        if (!REACTIONS.includes(msg.r) || this.limited(token + ':r', 3000, 3)) return;
        for (const w of this.sockets()) if (w.deserializeAttachment()?.token) this.send(w, { type: 'react', from: p.id, r: msg.r });
        return;
      }
      case 'settings':
        if (!isHost) { err = 'Настройки меняет создатель комнаты'; break; }
        if (G.TURN_TIMES.includes(msg.turnTime)) s.turnTime = msg.turnTime;
        if (G.START_MONEY.includes(msg.startMoney)) { if (s.phase !== 'lobby') { err = 'Деньги меняются в лобби'; break; } s.startMoney = msg.startMoney; }
        if (typeof msg.testMode === 'boolean') { if (!msg.testMode && s.phase !== 'lobby') { err = 'Выключить можно в лобби'; break; } s.testMode = msg.testMode; if (!s.testMode) s.players = s.players.filter((q) => !q.virtual); }
        if (typeof msg.botDelay === 'number' && s.testMode) s.botDelay = Math.max(30, Math.min(5000, msg.botDelay | 0));
        if (G.MODES.includes(msg.mode) || typeof msg.teams === 'boolean') {
          if (s.phase !== 'lobby') { err = 'Режим меняется в лобби'; break; }
          if (G.MODES.includes(msg.mode)) s.mode = msg.mode;
          if (typeof msg.teams === 'boolean') { s.teams = msg.teams; if (s.teams) s.maxPlayers = 4; }
        }
        if (typeof msg.autostart === 'boolean') s.autostart = msg.autostart;
        if (typeof msg.maxPlayers === 'number' && s.phase === 'lobby') s.maxPlayers = Math.min(MAXP, Math.max(2, msg.maxPlayers | 0, s.players.length));
        this.autoStart();
        break;
      case 'addBot': {
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        if (s.phase !== 'lobby') { err = 'Добавлять можно в лобби'; break; }
        if (s.players.length >= MAXP) { err = `Максимум ${MAXP} игроков`; break; }
        let n = 1; while (s.players.some((q) => q.name === `Бот${n}`)) n++;
        let name = clean(msg.name, 20) || `Бот${n}`;
        if (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${name} ${n}`;
        s.players.push({ id: rid(), token: 'bot-' + rid() + rid(), name, virtual: true, ctrl: 'bot' });
        if (s.players.length > s.maxPlayers) s.maxPlayers = s.players.length;
        this.autoStart();
        break;
      }
      case 'botName': {
        if (!isHost || !s.testMode) break;
        const b = s.players.find((q) => q.id === msg.id && q.virtual); const name = clean(msg.name, 20);
        if (b && name && !s.players.some((q) => q !== b && q.name.toLowerCase() === name.toLowerCase())) b.name = name;
        break;
      }
      case 'removeBot': {
        if (!isHost || !s.testMode) break;
        const bi = s.players.findIndex((q) => q.id === msg.id && q.virtual);
        if (bi >= 0) { if (s.phase === 'lobby') s.players.splice(bi, 1); else G.removePlayer(s, bi); }
        break;
      }
      case 'botCtrl': {
        if (!isHost || !s.testMode) break;
        const ids = msg.id === 'all' ? s.players.filter((q) => q.virtual).map((q) => q.id) : [msg.id];
        for (const id of ids) { const b = s.players.find((q) => q.id === id && q.virtual); if (b && ['host', 'bot'].includes(msg.ctrl)) b.ctrl = msg.ctrl; }
        break;
      }
      case 'start':
      case 'restart': {
        if (!isHost) { err = 'Начинает создатель комнаты'; break; }
        if (msg.type === 'start' && s.phase !== 'lobby') { err = 'Игра уже идёт'; break; }
        this.dropOffline(this.conn(), true);
        const c = this.conn();
        if (msg.type === 'restart') s.players = s.players.filter((q) => c.has(q.token));
        if (s.players.length < G.MIN_PLAYERS) { err = `Нужно минимум ${G.MIN_PLAYERS} игрока`; break; }
        if (s.players.length > MAXP) { err = `Максимум ${MAXP} игроков`; break; }
        if (s.teams && s.players.length !== 4) { err = 'Для 2x2 нужно ровно 4 игрока'; break; }
        G.newGame(s);
        break;
      }
      case 'toLobby':
        if (!isHost) { err = 'Только создатель комнаты'; break; }
        s.phase = 'lobby'; s.own = {}; s.layout = null; s.pick = null; s.offers = {}; s.auction = null; s.debt = null; s.step = null; s.turnDeadline = null; s.winner = null; s.log = [];
        this.dropOffline(this.conn(), true);
        break;
      case 'kick': {
        if (!isHost) { err = 'Выгонять может создатель'; break; }
        const t = s.players.find((q) => q.id === msg.id);
        if (!t || t.id === p.id) break;
        if (s.phase === 'playing') {
          if (this.humans().has(t.token)) { err = 'Во время игры можно исключить только того, кто не в сети'; break; }
          G.removePlayer(s, s.players.indexOf(t));
        } else s.players = s.players.filter((q) => q !== t);
        s.banned = [...(s.banned || []), t.token].slice(-50);
        for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.token === t.token) { this.send(w, { type: 'fatal', code: 'kicked', text: 'Тебя исключили из комнаты' }); w.serializeAttachment({ token: null }); try { w.close(4005, 'kicked'); } catch {} }
        break;
      }
      case 'leave':
        ws.serializeAttachment({ token: null });
        if (s.phase === 'lobby') { s.players.splice(pIdx, 1); s.chat.push({ ts: Date.now(), sys: true, text: `${p.name} уходит.` }); }
        else if (s.phase === 'playing' && !p.out) G.removePlayer(s, pIdx);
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

  // автостарт: комната заполнилась - партия начинается сама
  autoStart() {
    const s = this.st;
    if (!s.autostart || s.phase !== 'lobby' || s.players.length < Math.max(G.MIN_PLAYERS, s.maxPlayers)) return;
    if (s.teams && s.players.length !== 4) return;
    s.chat.push({ ts: Date.now(), sys: true, text: 'Все в сборе - автостарт.' });
    G.newGame(s);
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
    if (hum && s.phase === 'playing') {
      if (s.auction && now >= s.auction.endsAt - 100) { G.auctionTick(s, now + 100); changed = true; }
      else if (s.testMode && this.botPending()) { this.runBots(); changed = true; }
      else if (!s.auction && s.turnDeadline && now >= s.turnDeadline - 200) { G.timeout(s); changed = true; }
      else if (!s.auction) {
        // тот, кто должен ходить, не в сети: через 25 с ходим за него
        const a = s.players[this.actor()];
        if (a && !a.virtual && !this.humans(dead).has(a.token) && a.off && now - a.off > OFFLINE_WAIT) { G.timeout(s); changed = true; }
      }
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
