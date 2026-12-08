import { DurableObject } from 'cloudflare:workers';
// Комната Colorist (Durable Object ColorRoom, binding COLOR). Лобби - общий Lobby с именем 'color'.
import { newGame, submitPrompt, unseal, markReady, ink, peek, stroke, vote, kill, killPick, guess, timeout, viewFor, removePlayer, defaultSettings, minPlayers, drawer, cleanStroke, letterStage, MODES, packValid } from './game.js';
import { scribble, botPrompt, botVote, botKill, botGuess } from './bot.js';

const rid = () => Math.random().toString(36).slice(2, 10);
const clean = (s, n) => Array.from(String(s || '').replace(new RegExp('[\\u0000-\\u001f\\u200b-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff<>]', 'g'), '').trim()).slice(0, n).join('').trim();
const EMPTY_TTL = 30 * 60 * 1000, SWEEP = 30 * 1000, DEAD = 150 * 1000, GRACE = 20 * 1000, MAX_FRAME = 60000, MAXP = 12;

async function hashPw(code, pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + ':' + pw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class ColorRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    this.rate = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const st = (await ctx.storage.get('st')) || null;
      if (st) { // прошлые раунды лежат отдельными записями (рисунки бывают большими)
        st.history = [];
        for (let i = 0; i < (st.historyN || 0); i++) st.history.push(await ctx.storage.get('h' + i));
        this.savedH = st.historyN || 0; this.savedGame = st.gameNo;
      }
      this.st = st;
    });
  }
  async save() {
    const { history = [], ...rest } = this.st;
    if (this.savedGame !== rest.gameNo) { this.savedH = 0; this.savedGame = rest.gameNo; }
    for (let i = this.savedH || 0; i < history.length; i++) await this.ctx.storage.put('h' + i, history[i]);
    this.savedH = history.length;
    await this.ctx.storage.put('st', { ...rest, historyN: history.length });
  }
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
        code: b.code, name: clean(b.name, 30) || 'Мастерская', isPublic: !!b.isPublic,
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
      return Response.json({ exists: true, game: 'color', name: s.name, isPublic: s.isPublic, locked: !!s.pwHash, phase: s.phase, players: s.players.length, max: s.maxPlayers, humans });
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
    const c = this.conn(except);
    for (const ws of this.sockets(except)) {
      const a = ws.deserializeAttachment();
      if (a?.token) this.send(ws, viewFor(this.st, a.token, c));
    }
  }

  async report(remove = false, except) {
    if (!this.st) return;
    const s = this.st, h = this.humans(except);
    const online = s.players.filter((p) => h.has(p.token)).length;
    const body = remove || !s.isPublic || online === 0 ? { remove: s.code } : { room: { game: 'color', code: s.code, name: s.name, locked: !!s.pwHash, players: s.players.length, online, max: s.maxPlayers, phase: s.phase === 'lobby' ? 'lobby' : 'playing' } };
    const sig = JSON.stringify(body);
    if (sig === this.lastReport) return;
    this.lastReport = sig;
    try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('color')).fetch('https://lobby/update', { method: 'POST', body: sig }); } catch {}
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
      // подсказка буквами открывается на 1/3 и 2/3 времени рисования
      if (s.phase === 'draw' && s.deadline) { const T = s.deadline - s.phaseAt; for (const k of [1, 2]) { const at = s.phaseAt + T * k / 3; if (at > now) { t.push(at + 50); break; } } }
    }
    if (s.emptySince) t.push(s.emptySince + EMPTY_TTL);
    for (const p of s.players) if (p.off && (s.phase === 'lobby' || p.id === s.hostId)) t.push(p.off + GRACE + 300);
    if (t.length) await this.ctx.storage.setAlarm(Math.max(now + 200, Math.min(...t)));
  }
  bots() { return this.st.players.filter((p) => p.virtual && p.alive !== false && !p.left); }
  botPending() {
    const s = this.st, b = this.bots();
    switch (s.phase) {
      case 'prompt': return b.some((p) => !s.subs[p.id]);
      case 'role': return b.some((p) => !s.ready[p.id]);
      case 'draw': return b.some((p) => !(s.drawings[p.id] || []).length);
      case 'turns': return b.some((p) => p.id === drawer(s));
      case 'vote': return b.some((p) => s.ballots[p.id] == null);
      case 'kill': return !s.players.some((p) => !p.virtual && p.alive !== false && !p.left && p.role === 'imp') && b.some((p) => p.role === 'imp');
      case 'guess': return b.some((p) => p.id === s.guesser);
    }
    return false;
  }
  runBots() {
    const s = this.st, ph = s.phase;
    for (const p of this.bots()) {
      if (s.phase !== ph) break;
      if (ph === 'prompt' && !s.subs[p.id]) submitPrompt(s, p, botPrompt(s));
      else if (ph === 'role') markReady(s, p);
      else if (ph === 'draw' && !(s.drawings[p.id] || []).length) ink(s, p, { start: 0, tail: scribble(2 + Math.floor(Math.random() * 4)), round: s.round, game: s.gameNo });
      else if (ph === 'turns' && drawer(s) === p.id) { stroke(s, p, { stroke: scribble(1)[0] }); break; }
      else if (ph === 'vote' && s.ballots[p.id] == null) vote(s, p, botVote(s, p));
      else if (ph === 'kill' && p.role === 'imp') { const t = botKill(s); if (t) kill(s, p, t); break; }
      else if (ph === 'guess' && s.guesser === p.id) guess(s, p, botGuess(s));
    }
  }
  limited(k, ms, n) { const now = Date.now(); const a = (this.rate.get(k) || []).filter((x) => now - x < ms); if (a.length >= n) return true; a.push(now); this.rate.set(k, a); return false; }

  setSettings(m) {
    const s = this.st, cur = s.settings, lobby = s.phase === 'lobby';
    const pick = (k, ok) => { if (m[k] !== undefined && ok(m[k])) cur[k] = m[k]; };
    if (lobby) {
      pick('mode', (v) => MODES.includes(v));
      pick('src', (v) => ['write', 'pack'].includes(v));
      pick('pack', packValid);
      pick('hint', (v) => ['none', 'letters', 'category'].includes(v));
      pick('vote', (v) => ['most', 'majority'].includes(v));
      pick('imp', (v) => [0, 1, 2, 3].includes(v));
      pick('drawTime', (v) => [30, 45, 60, 75, 90, 120, 180].includes(v));
      pick('voteTime', (v) => [20, 30, 45, 60, 90].includes(v));
      pick('killTime', (v) => [10, 15, 20, 30].includes(v));
      pick('laps', (v) => [1, 2, 3].includes(v));
      for (const k of ['lastGuess', 'reveal', 'peek', 'shrink']) pick(k, (v) => typeof v === 'boolean');
    } else if (Object.keys(m).some((k) => !['type', 'testMode', 'botDelay'].includes(k))) return 'Настройки меняются в лобби';
    if (typeof m.testMode === 'boolean') {
      if (!m.testMode && !lobby) return 'Выключить можно в лобби';
      cur.testMode = m.testMode;
      if (!cur.testMode) { s.players = s.players.filter((q) => !q.virtual); s.traitors = []; }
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
        let name = clean(msg.name, 18) || 'Художник'; const base = name; let k = 2;
        while (s.players.some((q) => q.name.toLowerCase() === name.toLowerCase())) name = `${base} ${k++}`;
        p = { id: rid(), token, name };
        s.players.push(p);
        s.chat.push({ ts: Date.now(), sys: true, text: `${name} заходит в мастерскую.` });
      }
      for (const o of this.ctx.getWebSockets()) if (o !== ws && o.deserializeAttachment()?.token === token) { this.send(o, { type: 'fatal', code: 'replaced', text: 'Игра открыта в другой вкладке' }); o.serializeAttachment({ token: null }); try { o.close(4004, 'replaced'); } catch {} }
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
      case 'ink': // свой рисунок: сохраняем, остальным не рассылаем (рисунки скрыты до голосования)
        if (this.limited(token + ':i', 2000, 30)) return;
        err = ink(s, p, msg);
        if (err) return this.send(ws, { type: 'error', text: err });
        await this.save();
        return;
      case 'live': { // общий холст: штрих в процессе - остальным сразу, без сохранения
        if (drawer(s) !== p.id || this.limited(token + ':l', 1000, 20)) return;
        const st = cleanStroke({ p: msg.p });
        if (!st) return;
        for (const w of this.sockets(ws)) if (w.deserializeAttachment()?.token) this.send(w, { type: 'live', by: p.id, p: st.p });
        return;
      }
      case 'chat': {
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
        if (s.players.length > s.maxPlayers) s.maxPlayers = s.players.length;
        break;
      }
      case 'removeBot': {
        if (!isHost || !s.settings.testMode) break;
        const bi = s.players.findIndex((q) => q.id === msg.id && q.virtual);
        if (bi >= 0) { if (s.phase === 'lobby') s.players.splice(bi, 1); else removePlayer(s, bi); }
        break;
      }
      case 'setTraitor': { // тестировщик: кто будет самозванцем
        if (!isHost || !s.settings.testMode) { err = 'Только в режиме тестировщика'; break; }
        if (!s.players.some((q) => q.id === msg.id)) break;
        const t = new Set(s.traitors || []);
        if (msg.on) t.add(msg.id); else t.delete(msg.id);
        s.traitors = [...t].filter((id) => s.players.some((q) => q.id === id));
        break;
      }
      case 'start':
      case 'restart': {
        if (!isHost) { err = 'Начинает создатель комнаты'; break; }
        if (msg.type === 'start' && s.phase !== 'lobby') { err = 'Игра уже идёт'; break; }
        this.dropOffline(this.conn(), true);
        const c = this.conn();
        if (msg.type === 'restart') s.players = s.players.filter((q) => c.has(q.token));
        const min = minPlayers(s.settings);
        if (s.players.length < min) { err = `Нужно минимум ${min} игрока`; break; }
        newGame(s);
        break;
      }
      case 'toLobby':
        if (!isHost) { err = 'Только создатель комнаты'; break; }
        s.phase = 'lobby'; s.deadline = null; s.result = null; s.turn = null;
        for (const q of s.players) { q.alive = true; delete q.left; }
        s.players = s.players.filter((q) => q.virtual || this.conn().has(q.token));
        break;
      case 'prompt': err = submitPrompt(s, p, msg); break;
      case 'unseal': err = unseal(s, p); break;
      case 'ready': err = markReady(s, p); break;
      case 'peek': err = peek(s, p); break;
      case 'stroke': err = stroke(s, p, msg); break;
      case 'vote': err = vote(s, p, msg.target); break;
      case 'kill': err = kill(s, p, msg.target); break;
      case 'killPick': err = killPick(s, p, msg.target); break;
      case 'guess': err = guess(s, p, msg.text); break;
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
      const stage = s.phase === 'draw' ? `${s.gameNo}:${s.round}:${letterStage(s)}` : null;
      if (stage && stage !== this.lastStage) { this.lastStage = stage; changed = true; }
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
