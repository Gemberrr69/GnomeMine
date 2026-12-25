import { DurableObject } from 'cloudflare:workers';
import { accOf, accMap } from '../acc.js';
// Комната «Шпиона» (Durable Object SpyRoom, binding SPY). Лобби - общий Lobby с именем 'spy'.
import { newGame, ask, answer, call, vote, guess, timeout, autoAct, pending, viewFor, removePlayer, defaultSettings, MIN_PLAYERS, MAX_PLAYERS, SETS, ASK_MODES, WRONG } from './game.js';
import { botAsk, botAnswer, botCall, botVote, botGuess, botLast } from './bot.js';
import { THEME_ORDER } from '../../public/spy/words.js';
import { SKIN_IDS, fillSkins } from '../../public/spy/skins.js';

const rid = () => Math.random().toString(36).slice(2, 10);
const clean = (s, n) => Array.from(String(s || '').replace(new RegExp('[\\u0000-\\u001f\\u200b-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff<>]', 'g'), '').trim()).slice(0, n).join('').trim();
const EMPTY_TTL = 30 * 60 * 1000, SWEEP = 30 * 1000, DEAD = 150 * 1000, GRACE = 60 * 1000, MAX_FRAME = 4000, MAXP = MAX_PLAYERS, AFK = 25 * 1000;

async function hashPw(code, pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + ':' + pw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class SpyRoom extends DurableObject {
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
        code: b.code, name: clean(b.name, 30) || 'Шпион', isPublic: !!b.isPublic, d3: !!b.d3,
        pwHash: b.password ? await hashPw(b.code, b.password) : null, inviteKey: rid() + rid(),
        maxPlayers: Math.min(MAXP, Math.max(3, b.maxPlayers | 0 || MAXP)), hostId: null, phase: 'lobby', players: [],
        log: [], chat: [], emptySince: Date.now(), settings: defaultSettings(), banned: [],
      };
      await this.save(); await this.schedule(); await this.report();
      return Response.json({ code: this.st.code, invite: this.st.inviteKey });
    }
    if (url.pathname === '/info') {
      if (!this.st) return Response.json({ exists: false });
      const s = this.st, humans = this.humans().size;
      if (!humans && !s.emptySince) { s.emptySince = Date.now(); await this.save(); await this.schedule(); }
      return Response.json({ exists: true, game: 'spy', name: s.name, isPublic: s.isPublic, locked: !!s.pwHash, phase: s.phase, players: s.players.length, max: s.maxPlayers, humans });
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
    const body = remove || !s.isPublic || online === 0 ? { remove: s.code } : { room: { game: 'spy', code: s.code, name: s.name, locked: !!s.pwHash, players: s.players.length, online, max: s.maxPlayers, phase: s.phase === 'lobby' ? 'lobby' : 'playing' } };
    const sig = JSON.stringify(body);
    if (sig === this.lastReport) return;
    this.lastReport = sig;
    try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('spy')).fetch('https://lobby/update', { method: 'POST', body: sig }); } catch {}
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
  botPending() { const pend = pending(this.st); return this.bots().some((p) => p.ctrl !== 'host' && pend.includes(p.id)); }
  runBots() {
    const s = this.st, ph = s.phase;
    for (const p of this.bots()) {
      if (s.phase !== ph || p.ctrl === 'host' || !pending(s).includes(p.id)) continue;
      const g = botGuess(s, p); if (g && ['ask', 'answer', 'call'].includes(ph)) { guess(s, p, g); break; }
      if (ph === 'ask') { ask(s, p, botAsk(s, p)); break; }
      if (ph === 'answer') { answer(s, p, botAnswer(s, p)); break; }
      if (ph === 'last') { guess(s, p, botLast(s)); break; }
      if (ph === 'call') call(s, p, botCall(s, p));
      else if (ph === 'vote') vote(s, p, botVote(s, p));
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
    const pick = (k, ok) => { if (m[k] !== undefined && ok(m[k])) cur[k] = m[k]; };
    if (lobby) {
      pick('set', (v) => SETS.includes(v));
      pick('ask', (v) => ASK_MODES.includes(v));
      pick('wrong', (v) => WRONG.includes(v));
      pick('chat', (v) => typeof v === 'boolean');
      pick('extra', (v) => typeof v === 'boolean');
      if (m.themes !== undefined) {
        if (!Array.isArray(m.themes) || !m.themes.every((k) => THEME_ORDER.includes(k))) return 'Нет такой темы';
        if (!m.themes.length) return 'Нужна хотя бы одна тема';
        cur.themes = THEME_ORDER.filter((k) => m.themes.includes(k));
      }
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
        let name = clean(msg.name, 18) || 'Агент'; const base = name; let k = 2;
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
    if (msg.type === 'look') { // куда смотрит камера игрока за 3D-столом: только разослать другим, без сохранения
      if (s.phase === 'lobby') return;
      const y = Number(msg.y), pt = Number(msg.p), now = Date.now();
      if (!Number.isFinite(y) || !Number.isFinite(pt)) return;
      this.lookAt ||= {}; if (now - (this.lookAt[p.id] || 0) < 150) return; this.lookAt[p.id] = now;
      const out = JSON.stringify({ type: 'look', id: p.id, y: Math.max(-3.2, Math.min(3.2, y)), p: Math.max(-1.2, Math.min(1.2, pt)) });
      for (const w of this.sockets(ws)) { try { w.send(out); } catch {} }
      return;
    }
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
        s.players.push({ id: rid(), token: 'bot-' + rid() + rid(), name: `Бот${n}`, virtual: true, ctrl: 'bot' });
        fillSkins(s.players);
        if (s.players.length > s.maxPlayers) s.maxPlayers = s.players.length;
        break;
      }
      case 'skin': { // выбор скина для 3D-стола, только в лобби, у всех разные
        if (!s.d3) break;
        if (s.phase !== 'lobby') { err = 'Скин выбирают в лобби'; break; }
        const k = String(msg.skin || '');
        if (!SKIN_IDS.includes(k)) { err = 'Нет такого скина'; break; }
        const own = s.players.find((q) => q.skin === k && q.id !== p.id);
        if (own && !own.virtual) { err = 'Этот скин уже занят'; break; }
        if (own) own.skin = null;
        p.skin = k; fillSkins(s.players);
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
        fillSkins(s.players);
        newGame(s);
        break;
      }
      case 'toLobby':
        if (!isHost) { err = 'Только создатель комнаты'; break; }
        s.phase = 'lobby'; s.deadline = null; s.result = null; s.lastVote = null; s.lastMiss = null; s.lastSpy = null; s.out = {}; s.qa = [];
        s.players = s.players.filter((q) => q.virtual || this.conn().has(q.token));
        break;
      case 'ask': err = ask(s, p, { target: msg.target, text: clean(msg.text, 160) }); break;
      case 'answer': err = answer(s, p, { text: clean(msg.text, 160) }); break;
      case 'call': err = call(s, p, { go: !!msg.go }); break;
      case 'vote': err = vote(s, p, { target: typeof msg.target === 'string' ? msg.target : null }); break;
      case 'guess': err = guess(s, p, { word: String(msg.word || '') }); break;
      case 'botCtrl': { // тестировщик: бот ходит сам или создатель за него
        if (!isHost || !s.settings.testMode) break;
        for (const q of s.players) if (q.virtual && (msg.id === 'all' || q.id === msg.id)) q.ctrl = msg.ctrl === 'host' ? 'host' : 'bot';
        break;
      }
      case 'as': { // тестировщик: ход за виртуального игрока
        if (!isHost || !s.settings.testMode) break;
        const q = s.players.find((x) => x.id === msg.id && x.virtual); if (!q) break;
        const a = msg.act || {};
        if (a.type === 'ask') err = ask(s, q, { target: a.target, text: clean(a.text, 160) });
        else if (a.type === 'answer') err = answer(s, q, { text: clean(a.text, 160) });
        else if (a.type === 'call') err = call(s, q, { go: !!a.go });
        else if (a.type === 'vote') err = vote(s, q, { target: typeof a.target === 'string' ? a.target : null });
        else if (a.type === 'guess') err = guess(s, q, { word: String(a.word || '') });
        break;
      }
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
