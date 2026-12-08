import { DurableObject } from 'cloudflare:workers';
// Комната Colorist (Durable Object ColorRoom, binding COLOR). Лобби - общий Lobby с именем 'color'.
import { newGame, submitPrompt, unseal, markReady, ink, peek, stroke, vote, pick, suspect, kill, killPick, guess, timeout, viewFor, removePlayer, defaultSettings, minPlayers, drawer, letterStage, MODES, packValid, liveStroke, seesDrawings, replayControl, returnToLobby, followGroup, isEnding, quiet, spectating, TIMER_LIMITS, MAX_IMP, MIN_P, MAX_P } from './game.js';
import { scribble, botPrompt, botVote, botKill, botGuess, botSuspect } from './bot.js';

const rid = () => Math.random().toString(36).slice(2, 10);
const clean = (s, n) => Array.from(String(s || '').replace(new RegExp('[\\u0000-\\u001f\\u200b-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff<>]', 'g'), '').trim()).slice(0, n).join('').trim();
const EMPTY_TTL = 30 * 60 * 1000, SWEEP = 30 * 1000, DEAD = 150 * 1000, GRACE = 20 * 1000, MAX_FRAME = 200000, MAXP = 12, AV_SIZE = 400, AV_POINTS = 3000, AV_STROKES = 200;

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
        st.roundInk = (await ctx.storage.get('ri')) || [];
        this.savedH = st.historyN || 0; this.savedGame = st.gameNo;
      }
      this.st = st;
    });
  }
  async save() {
    const { history = [], roundInk = [], ...rest } = this.st;
    if (this.savedGame !== rest.gameNo) { this.savedH = 0; this.savedGame = rest.gameNo; }
    for (let i = this.savedH || 0; i < history.length; i++) await this.ctx.storage.put('h' + i, history[i]);
    this.savedH = history.length;
    await this.ctx.storage.put('st', { ...rest, historyN: history.length });
    if (roundInk !== this.savedInk || roundInk.length !== this.savedInkN) { await this.ctx.storage.put('ri', roundInk); this.savedInk = roundInk; this.savedInkN = roundInk.length; }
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
      this.st.settings.cap = this.st.maxPlayers;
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

  // история партии (большая) уходит отдельным сообщением один раз
  sendHistory(ws) { const s = this.st; if (!isEnding(s.phase)) return; this.send(ws, { type: 'history', game: s.gameNo, history: s.history }); }
  pushHistory() { const s = this.st; if (!isEnding(s.phase) || this.histSent === s.gameNo) return; this.histSent = s.gameNo; for (const w of this.sockets()) if (w.deserializeAttachment()?.token) this.sendHistory(w); }
  avatars() { return Object.fromEntries(this.st.players.filter((p) => p.av).map((p) => [p.id, p.av])); }
  relayInk(p, start, from) {
    const s = this.st, tail = (s.drawings[p.id] || []).slice(start);
    for (const w of this.sockets()) {
      if (w === from) continue;
      const t = w.deserializeAttachment()?.token; if (!t) continue;
      const v = s.players.find((q) => q.token === t);
      if (v && v.id !== p.id && seesDrawings(s, v)) this.send(w, { type: 'ink', id: p.id, start, tail, round: s.round });
    }
  }
  broadcast(except) {
    this.pushHistory();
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
    followGroup(s);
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
      case 'turns': return b.some((p) => p.id === drawer(s));
      case 'vote': return b.some((p) => s.ballots[p.id] == null) || this.ghostBots().length > 0;
      case 'draw': case 'intro': return this.ghostBots().length > 0 || (s.phase === 'draw' && b.some((p) => !(s.drawings[p.id] || []).length));
      case 'kill': return !s.players.some((p) => !p.virtual && p.alive !== false && !p.left && p.role === 'imp') && b.some((p) => p.role === 'imp');
      case 'guess': return b.some((p) => p.id === s.guesser);
    }
    return false;
  }
  ghostBots() { const s = this.st; return s.players.filter((p) => p.virtual && p.alive === false && !p.left && !(p.id in (s.suspects || {})) && !(s.ghostAsked || {})[p.id + ':' + s.round]); }
  runBots() {
    const s = this.st, ph = s.phase;
    for (const g of this.ghostBots()) { (s.ghostAsked ||= {})[g.id + ':' + s.round] = true; const t = botSuspect(s, g); if (t) suspect(s, g, t); }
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
    const set = (k, ok) => { if (m[k] !== undefined && ok(m[k])) cur[k] = m[k]; };
    const step5 = (k) => (v) => Number.isInteger(v) && v % 5 === 0 && v >= TIMER_LIMITS[k][0] && v <= TIMER_LIMITS[k][1];
    const bool = (v) => typeof v === 'boolean';
    if (lobby) {
      if (m.reset) { const keep = { cap: cur.cap, mode: cur.mode, src: cur.src, pack: cur.pack, testMode: cur.testMode }; s.settings = { ...defaultSettings(), ...keep }; followGroup(s); return null; }
      set('mode', (v) => MODES.includes(v));
      set('src', (v) => ['write', 'pack'].includes(v));
      set('pack', packValid);
      set('hint', (v) => ['none', 'letters', 'category'].includes(v));
      set('vote', (v) => ['most', 'majority'].includes(v));
      if (m.imp !== undefined && [1, 2, 3].includes(m.imp) && m.imp <= MAX_IMP) { cur.imp = m.imp; cur.impAuto = false; }
      if (m.drawTime !== undefined && step5('drawTime')(m.drawTime)) { cur.drawTime = m.drawTime; cur.drawAuto = false; }
      if (m.laps !== undefined && [1, 2, 3].includes(m.laps)) { cur.laps = m.laps; cur.lapsAuto = false; }
      set('voteTime', step5('voteTime'));
      set('killTime', step5('killTime'));
      for (const k of ['impAuto', 'drawAuto', 'lapsAuto', 'lastGuess', 'reveal', 'peek', 'shrink', 'ghost', 'talk', 'voice']) set(k, bool);
      if (m.cap !== undefined) {
        const v = m.cap | 0;
        if (v < MIN_P || v > MAX_P) return `Лимит от ${MIN_P} до ${MAX_P}`;
        if (v < s.players.length) return 'В группе уже больше игроков';
        cur.cap = v; s.maxPlayers = v;
      }
      if (bool(m.open) && m.open !== s.isPublic) { s.isPublic = m.open; if (m.open) cur.voice = false; }
      if (!cur.voice) for (const q of s.players) q.voice = false;
      followGroup(s);
    } else if (Object.keys(m).some((k) => !['type', 'testMode', 'botDelay'].includes(k))) return 'Настройки меняются в лобби';
    if (typeof m.testMode === 'boolean') {
      if (!m.testMode && !lobby) return 'Выключить можно в лобби';
      cur.testMode = m.testMode;
      if (!cur.testMode) { s.players = s.players.filter((q) => !q.virtual); s.traitors = []; followGroup(s); }
    }
    if (typeof m.botDelay === 'number' && cur.testMode) s.botDelay = Math.max(30, Math.min(5000, m.botDelay | 0));
    return null;
  }
  // аватарка: штрихи в квадрате AV_SIZE
  cleanAvatar(a) {
    if (!Array.isArray(a) || a.length > AV_STROKES) return null;
    const out = []; let n = 0;
    for (const st of a) {
      if (!st || !Array.isArray(st.p) || st.p.length < 2 || st.p.length % 2) return null;
      n += st.p.length / 2; if (n > AV_POINTS) return null;
      const p = st.p.map((v) => Math.max(0, Math.min(AV_SIZE, Math.round(+v) || 0)));
      out.push({ c: /^#[0-9a-f]{6}$/i.test(st.c) ? st.c.toLowerCase() : '#3d3547', w: Math.max(2, Math.min(80, Math.round(+st.w) || 20)), p, ...(st.e ? { e: 1 } : {}) });
    }
    return out;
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
        followGroup(s);
        s.chat.push({ ts: Date.now(), sys: true, text: `${name} заходит в мастерскую.` });
      }
      for (const o of this.ctx.getWebSockets()) if (o !== ws && o.deserializeAttachment()?.token === token) { this.send(o, { type: 'fatal', code: 'replaced', text: 'Игра открыта в другой вкладке' }); o.serializeAttachment({ token: null }); try { o.close(4004, 'replaced'); } catch {} }
      ws.serializeAttachment({ token, seen: Date.now() });
      s.emptySince = null;
      if (!s.hostId || !s.players.find((q) => q.id === s.hostId)) s.hostId = p.id;
      this.fixHost(this.conn());
      await this.save(); await this.schedule(); await this.report(); this.broadcast();
      this.send(ws, { type: 'avatars', map: this.avatars() });
      this.sendHistory(ws);
      return;
    }

    const token = att.token;
    const pIdx = s.players.findIndex((q) => q.token === token);
    if (pIdx < 0) return;
    const p = s.players[pIdx];
    const isHost = p.id === s.hostId;
    let err = null; const before = s.phase;

    switch (msg.type) {
      case 'ink': // свой рисунок: сохраняем и сразу показываем остальным (как в оригинале; с «подсмотром» - только подсматривающим и выбывшим)
        if (this.limited(token + ':i', 2000, 30)) return;
        err = ink(s, p, msg);
        if (err) return this.send(ws, { type: 'error', text: err });
        await this.save();
        this.relayInk(p, msg.start | 0, ws);
        return;
      case 'live': { // общий холст: штрих в процессе - остальным сразу, без сохранения
        if (drawer(s) !== p.id || this.limited(token + ':l', 1000, 20)) return;
        const st = liveStroke(s, p, msg.p);
        if (!st) return;
        for (const w of this.sockets(ws)) if (w.deserializeAttachment()?.token) this.send(w, { type: 'live', by: p.id, p: st.p });
        return;
      }
      case 'rtc': { // голосовой чат: пересылка сигналов WebRTC другому игроку, без сохранения
        const t = s.players.find((q) => q.id === msg.to);
        if (!t || !p.voice || !t.voice || !s.settings.voice || s.isPublic || this.limited(token + ':r', 5000, 60)) return;
        const data = JSON.stringify(msg.data ?? null); if (data.length > 20000) return;
        for (const w of this.sockets()) if (w.deserializeAttachment()?.token === t.token) this.send(w, { type: 'rtc', from: p.id, data: msg.data });
        return;
      }
      case 'voice': {
        if (msg.on && (!s.settings.voice || s.isPublic)) { err = 'Голосовой чат выключен в этой комнате'; break; }
        p.voice = !!msg.on;
        break;
      }
      case 'chat': {
        const text = clean(msg.text, 240); if (!text) return;
        const spect = spectating(s, p);
        if (!spect && quiet(s)) return this.send(ws, { type: 'error', text: 'Чат откроется после рисования' });
        if (this.limited(token + ':c', 5000, 4)) return this.send(ws, { type: 'error', text: 'Не так быстро' });
        s.chat.push({ ts: Date.now(), from: p.name, pid: p.id, text, ...(spect ? { spect: true } : {}) }); if (s.chat.length > 60) s.chat.splice(0, s.chat.length - 60);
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
        if (s.players.length > s.maxPlayers) { s.maxPlayers = s.players.length; s.settings.cap = s.maxPlayers; }
        followGroup(s);
        break;
      }
      case 'removeBot': {
        if (!isHost || !s.settings.testMode) break;
        const bi = s.players.findIndex((q) => q.id === msg.id && q.virtual);
        if (bi >= 0) { if (s.phase === 'lobby') { s.players.splice(bi, 1); followGroup(s); } else removePlayer(s, bi); }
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
        followGroup(s);
        const min = minPlayers(s.settings);
        if (s.players.length < min) { err = `Нужно минимум ${min} игроков (самозванцев: ${s.settings.mode === 'classic' ? s.settings.imp : 1})`; break; }
        if (s.players.length > s.settings.cap) { err = 'Игроков больше лимита'; break; }
        newGame(s);
        break;
      }
      case 'toLobby':
        if (!isHost) { err = 'Только создатель комнаты'; break; }
        s.players = s.players.filter((q) => q.virtual || this.conn().has(q.token));
        returnToLobby(s);
        break;
      case 'prompt': err = submitPrompt(s, p, msg); break;
      case 'unseal': err = unseal(s, p); break;
      case 'ready': err = markReady(s, p); break;
      case 'peek': err = peek(s, p); break;
      case 'stroke': err = stroke(s, p, msg); break;
      case 'vote': err = vote(s, p, msg.target); break;
      case 'pick': err = pick(s, p, msg.target ?? null); break;
      case 'suspect': err = suspect(s, p, msg.target ?? null); break;
      case 'replay': if (!isHost) { err = 'Повтором управляет создатель комнаты'; break; } err = replayControl(s, msg.action, msg.value); break;
      case 'history': this.sendHistory(ws); return;
      case 'rename': {
        if (s.phase !== 'lobby') { err = 'Имя меняется в лобби'; break; }
        let name = clean(msg.name, 18); if (!name || name === p.name) break;
        const base = name; let k = 2;
        while (s.players.some((q) => q !== p && q.name.toLowerCase() === name.toLowerCase())) name = `${base.slice(0, 15)} ${k++}`;
        p.name = name;
        break;
      }
      case 'avatar': {
        if (this.limited(token + ':a', 10000, 5)) return this.send(ws, { type: 'error', text: 'Не так быстро' });
        const av = msg.av == null ? null : this.cleanAvatar(msg.av);
        if (msg.av != null && !av) return this.send(ws, { type: 'error', text: 'Слишком подробно. Отмени несколько линий.' });
        p.av = av; p.avv = (p.avv || 0) + 1;
        for (const w of this.sockets()) if (w.deserializeAttachment()?.token) this.send(w, { type: 'avatar', id: p.id, av });
        break;
      }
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
        if (msg.ban) s.banned = [...(s.banned || []), t.token].slice(-50);
        if (s.phase === 'lobby') followGroup(s);
        for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.token === t.token) { this.send(w, { type: 'fatal', code: 'kicked', text: msg.ban ? 'Тебя исключили из этой группы' : 'Создатель убрал тебя из группы. Можно вернуться по коду.' }); w.serializeAttachment({ token: null }); try { w.close(4005, 'kicked'); } catch {} }
        break;
      }
      case 'leave':
        ws.serializeAttachment({ token: null });
        if (s.phase === 'lobby') { s.players.splice(pIdx, 1); followGroup(s); s.chat.push({ ts: Date.now(), sys: true, text: `${p.name} уходит.` }); }
        else removePlayer(s, pIdx);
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
    const gone = g.deserializeAttachment()?.token;
    g.serializeAttachment({ token: null });
    const c = this.conn(g);
    for (const q of this.st.players) if (q.token === gone && !c.has(gone)) q.voice = false;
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
