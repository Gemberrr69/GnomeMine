import { DurableObject } from 'cloudflare:workers';
import { accOf, accMap } from '../acc.js';
// Комната «Шлюза» (Durable Object OtsekRoom, binding OTSEK). Лобби - общий Lobby с именем 'otsek'.
import { newGame, program, act, vision, timeout, viewFor, removePlayer } from './game.js';
import { botProgram, botAct, botVision } from './bot.js';

const rid = () => Math.random().toString(36).slice(2, 10);
const clean = (s, n) => Array.from(String(s || '').replace(new RegExp('[\\u0000-\\u001f\\u200b-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff<>]', 'g'), '').trim()).slice(0, n).join('').trim();
const EMPTY_TTL = 30 * 60 * 1000, SWEEP = 30 * 1000, DEAD = 150 * 1000, GRACE = 20 * 1000, MAX_FRAME = 4000;
const MIN = { suspicion: 4, coop: 2 }, MAXP = 8;
export const REACTIONS = ['sus', 'evil', 'lol', 'ok', 'angry', 'think', 'sad', 'clap'];

async function hashPw(code, pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + ':' + pw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class OtsekRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    this.rate = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.st = (await ctx.storage.get('st')) || null; });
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
        code: b.code, name: clean(b.name, 30) || 'Комплекс', isPublic: !!b.isPublic,
        pwHash: b.password ? await hashPw(b.code, b.password) : null, inviteKey: rid() + rid(),
        maxPlayers: Math.min(MAXP, Math.max(2, b.maxPlayers | 0 || MAXP)), hostId: null, phase: 'lobby', players: [],
        log: [], chat: [], emptySince: Date.now(), mode: 'suspicion', actTime: 45, progTime: 60, banned: [],
      };
      await this.save(); await this.schedule(); await this.report();
      return Response.json({ code: this.st.code, invite: this.st.inviteKey });
    }
    if (url.pathname === '/info') {
      if (!this.st) return Response.json({ exists: false });
      const s = this.st, humans = this.humans().size;
      if (!humans && !s.emptySince) { s.emptySince = Date.now(); await this.save(); await this.schedule(); }
      return Response.json({ exists: true, game: 'otsek', name: s.name, isPublic: s.isPublic, locked: !!s.pwHash, phase: s.phase, players: s.players.length, max: s.maxPlayers, humans });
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
      if (!a?.token) continue;
      const v = viewFor(this.st, a.token, c);
      if (this.st.testMode && v.meId === this.st.hostId) {
        v.puppets = {};
        for (const p of this.st.players) if (p.virtual) { const pv = viewFor(this.st, p.token, c); v.puppets[p.id] = { me: pv.me, grid: pv.grid, role: pv.players.find((q) => q.id === p.id)?.role, prog: pv.players.find((q) => q.id === p.id)?.prog }; }
      }
      v.acc = acc;
      this.send(ws, v);
    }
  }
  sendTo(pid, o) { const p = this.st.players.find((q) => q.id === pid); if (!p) return; for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.token === p.token) this.send(w, o); }

  async report(remove = false, except) {
    if (!this.st) return;
    const s = this.st, h = this.humans(except);
    const online = s.players.filter((p) => h.has(p.token)).length;
    const body = remove || !s.isPublic || online === 0 ? { remove: s.code } : { room: { game: 'otsek', code: s.code, name: s.name, locked: !!s.pwHash, players: s.players.length, online, max: s.maxPlayers, phase: s.phase === 'lobby' ? 'lobby' : 'playing' } };
    const sig = JSON.stringify(body);
    if (sig === this.lastReport) return;
    this.lastReport = sig;
    try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('otsek')).fetch('https://lobby/update', { method: 'POST', body: sig }); } catch {}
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
    if (hum && (s.phase === 'program' || s.phase === 'exec')) {
      if (s.deadline) t.push(s.deadline);
      if (s.testMode && this.botTurnPending()) t.push(now + (s.botDelay || 700));
      // игрок не в сети - не ждём его долго
      const off = s.players.filter((p) => !p.virtual && p.alive && !this.humans().has(p.token));
      if (off.length) t.push(now + 25000);
    }
    if (s.emptySince) t.push(s.emptySince + EMPTY_TTL);
    for (const p of s.players) if (p.off && (s.phase === 'lobby' || p.id === s.hostId)) t.push(p.off + GRACE + 300);
    if (t.length) await this.ctx.storage.setAlarm(Math.max(now + 200, Math.min(...t)));
  }
  botTurnPending() {
    const s = this.st;
    if (s.phase === 'program') return s.players.some((p) => p.virtual && p.ctrl === 'bot' && p.alive && !p.prog);
    if (s.phase === 'exec' && s.step) { const p = s.players.find((q) => q.id === s.step.pid); return p?.virtual && p.ctrl === 'bot'; }
    return false;
  }
  runBots() {
    const s = this.st;
    if (s.phase === 'program') {
      for (const p of s.players) if (p.virtual && p.ctrl === 'bot' && p.alive && !p.prog) program(s, s.players.indexOf(p), botProgram(s, p));
      return true;
    }
    if (s.phase === 'exec' && s.step) {
      const i = s.players.findIndex((q) => q.id === s.step.pid);
      const p = s.players[i];
      if (p?.virtual && p.ctrl === 'bot') {
        const ex = {};
        const e = act(s, i, botAct(s, p), ex);
        if (e) act(s, i, { skip: true });
        if (p.vision) { const v = botVision(s, p); if (v) vision(s, i, v, {}); }
        return true;
      }
    }
    return false;
  }
  limited(k, ms, n) { const now = Date.now(); const a = (this.rate.get(k) || []).filter((x) => now - x < ms); if (a.length >= n) return true; a.push(now); this.rate.set(k, a); return false; }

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
        let name = clean(msg.name, 20) || 'Узник'; const base = name; let k = 2;
        while (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${base} ${k++}`;
        p = { id: rid(), token, name };
        s.players.push(p);
        s.chat.push({ ts: Date.now(), sys: true, text: `${name} заходит в комплекс.` });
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
    let pIdx = s.players.findIndex((q) => q.token === token);
    if (pIdx < 0) return;
    const isHost = s.players[pIdx].id === s.hostId;
    if (msg.as && isHost && s.testMode && ['program', 'act', 'vision'].includes(msg.type)) {
      const vi = s.players.findIndex((q) => q.id === msg.as && q.virtual);
      if (vi < 0) return this.send(ws, { type: 'error', text: 'Нет такого виртуального игрока' });
      pIdx = vi;
    }
    const p = s.players[pIdx];
    let err = null; const extra = {}; const before = s.phase;

    switch (msg.type) {
      case 'chat': {
        const text = clean(msg.text, 200); if (!text) return;
        if (this.limited(token + ':c', 5000, 4)) return this.send(ws, { type: 'error', text: 'Не так быстро' });
        s.chat.push({ ts: Date.now(), from: p.name, pid: p.id, text }); if (s.chat.length > 60) s.chat.splice(0, s.chat.length - 60);
        break;
      }
      case 'react': {
        if (!REACTIONS.includes(msg.r) || this.limited(token + ':r', 3000, 3)) return;
        for (const w of this.sockets()) if (w.deserializeAttachment()?.token) this.send(w, { type: 'react', from: p.id, to: s.players.find((q) => q.id === msg.to) ? msg.to : null, r: msg.r });
        return;
      }
      case 'settings':
        if (!isHost) { err = 'Настройки меняет создатель комнаты'; break; }
        if (msg.mode === 'suspicion' || msg.mode === 'coop') { if (s.phase !== 'lobby') { err = 'Режим меняется в лобби'; break; } s.mode = msg.mode; }
        if ([0, 30, 45, 60, 90].includes(msg.actTime)) s.actTime = msg.actTime;
        if ([0, 30, 60, 90, 120].includes(msg.progTime)) s.progTime = msg.progTime;
        if (typeof msg.testMode === 'boolean') { if (!msg.testMode && s.phase !== 'lobby') { err = 'Выключить можно в лобби'; break; } s.testMode = msg.testMode; if (!s.testMode) { s.players = s.players.filter((q) => !q.virtual); s.traitors = []; } }
        if (typeof msg.botDelay === 'number' && s.testMode) s.botDelay = Math.max(30, Math.min(5000, msg.botDelay | 0));
        break;
      case 'addBot': {
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        if (s.phase !== 'lobby') { err = 'Добавлять можно в лобби'; break; }
        if (s.players.length >= MAXP) { err = 'Максимум 8 игроков'; break; }
        let n = 1; while (s.players.some((q) => q.name === `Узник${n}`)) n++;
        let name = clean(msg.name, 20) || `Узник${n}`;
        if (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${name} ${n}`;
        s.players.push({ id: rid(), token: 'bot-' + rid() + rid(), name, virtual: true, ctrl: 'bot' });
        if (s.players.length > s.maxPlayers) s.maxPlayers = s.players.length;
        break;
      }
      case 'setTraitor': { // тестировщик: кто будет охранником в следующей партии
        if (!isHost || !s.testMode) { err = 'Только в режиме тестировщика'; break; }
        if (!s.players.some((q) => q.id === msg.id)) break;
        const t = new Set(s.traitors || []);
        if (msg.on) t.add(msg.id); else t.delete(msg.id);
        s.traitors = [...t].filter((id) => s.players.some((q) => q.id === id));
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
        if (bi >= 0) { if (s.phase === 'lobby') s.players.splice(bi, 1); else removePlayer(s, bi); }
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
        const min = s.testMode ? 1 : MIN[s.mode] || 4;
        if (s.players.length < min) { err = `Нужно минимум ${min} игрока`; break; }
        newGame(s);
        break;
      }
      case 'toLobby':
        if (!isHost) { err = 'Только создатель комнаты'; break; }
        s.phase = 'lobby'; s.grid = null; s.tiles = null; s.result = null; s.step = null; s.deadline = null; s.log = [];
        this.dropOffline(this.conn(), true);
        break;
      case 'program': err = program(s, pIdx, msg.acts); break;
      case 'act': err = act(s, pIdx, msg, extra); break;
      case 'vision': err = vision(s, pIdx, msg, extra); break;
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
        this.fixHost(this.conn(ws), p.id === s.hostId);
        try { ws.close(1000, 'leave'); } catch {}
        break;
      default: return;
    }
    if (err) return this.send(ws, { type: 'error', text: err });
    await this.save(); await this.schedule();
    if (s.phase !== before || ['kick', 'leave', 'toLobby', 'start', 'restart'].includes(msg.type)) await this.report(false, msg.type === 'leave' ? ws : undefined);
    this.broadcast();
    if (extra.private) this.sendTo(p.id, { type: 'private', ...extra.private, as: p.virtual ? p.id : undefined });
    if (extra.private && p.virtual) { const host = s.players.find((q) => q.id === s.hostId); if (host) this.sendTo(host.id, { type: 'private', ...extra.private, as: p.id }); }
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
    if (hum && (s.phase === 'program' || s.phase === 'exec')) {
      if (s.testMode && this.botTurnPending()) { this.runBots(); changed = true; }
      else if (s.deadline && now >= s.deadline - 200) { timeout(s); changed = true; }
      else {
        // ждём игрока не в сети: через 25 с его действие пропускается
        const off = (p) => !p.virtual && !this.humans(dead).has(p.token) && p.off && now - p.off > 25000;
        if (s.phase === 'program' && s.players.some((p) => p.alive && !p.prog && off(p))) { timeout(s); changed = true; }
        if (s.phase === 'exec' && s.step) { const p = s.players.find((q) => q.id === s.step.pid); if (p && off(p)) { timeout(s); changed = true; } }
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
