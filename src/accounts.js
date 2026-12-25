import { DurableObject } from 'cloudflare:workers';
import { adminSql } from './admin.js';

// Общие профили игроков: вход по логину и паролю, ник и аватарка для всех игр.
// Один экземпляр 'main'. Пароли - только PBKDF2-хэш с солью, токены входа - только SHA-256 хэш. IP не храним.
export const NICK_MAX = 18;
export const AV_SIZE = 400, AV_STROKES = 200, AV_POINTS = 3000; // рисованная аватарка - как в Colorist
const IMG_MAX = 120000; // байт картинки аватарки (её уменьшает клиент)
const GIF_MAX = 1000000; // GIF-аватарка идёт как есть
const MEDIA_MAX = 1900000; // фон и картинка витрины (строка SQLite в DO - до 2 МБ)
export const SHOW_MAX = 6; // мест в витрине
const MEDIA_SLOTS = ['bg', 'banner', ...Array.from({ length: SHOW_MAX }, (_, i) => 's' + i)];
const MIMES = ['image/gif', 'image/webp', 'image/jpeg', 'image/png'];
// тип картинки по первым байтам (не верим заголовку)
function sniff(b) {
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  return null;
}
const ITER = 100000;
export const GAMES = ['mine', 'mono', 'otsek', 'color', 'izdatel', 'assoc', 'spy', 'wave', 'krai', 'kosti'];
const LOGIN_RE = /^[\p{L}\p{N}_.-]{3,20}$/u;
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const rand = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return hex(a); };
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function pbkdf2(pass, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: ITER }, key, 256));
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
// версия картинки в адресе (?v=): картинки кэшируются навсегда, поэтому после «убрать» и новой загрузки
// версия не должна повториться, иначе браузер покажет старую. Берём секунды (до 9 цифр, как ждёт Colorist).
let lastVer = 0; // в пределах одного экземпляра версии только растут, даже в одну секунду
const nextVer = (old) => (lastVer = Math.max((old || 0) + 1, Math.floor(Date.now() / 1000) % 1e9, lastVer + 1));
export const cleanNick = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NICK_MAX);

export function cleanStrokes(a) {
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
function parseImg(url) {
  const m = /^data:(image\/(?:webp|jpeg|png|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(url || ''));
  if (!m) return null;
  let bin; try { bin = atob(m[2]); } catch { return null; }
  if (bin.length > (m[1] === 'image/gif' ? GIF_MAX : IMG_MAX) || bin.length < 50) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime: m[1], bytes };
}

const json = (d, status = 200) => Response.json(d, { status });
const fail = (text, status = 400) => json({ error: text }, status);

export class Accounts extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, login TEXT UNIQUE, nick TEXT, salt TEXT, hash TEXT, created INTEGER, av INTEGER DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS avatars (uid TEXT PRIMARY KEY, mime TEXT, data BLOB, strokes TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (th TEXT PRIMARY KEY, uid TEXT, created INTEGER, seen INTEGER)`);
    // активность по дням (день - местная дата игрока): заходы в комнаты, сыгранные партии, победы
    this.sql.exec(`CREATE TABLE IF NOT EXISTS acts (uid TEXT, day TEXT, game TEXT, rooms INTEGER DEFAULT 0, games INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, PRIMARY KEY (uid, day, game))`);
    // время в игре, минут (добавлено в декабре 2026)
    if (!this.sql.exec(`PRAGMA table_info(acts)`).toArray().some((c) => c.name === 'mins')) this.sql.exec(`ALTER TABLE acts ADD COLUMN mins INTEGER DEFAULT 0`);
    // фон профиля (slot 'bg') и витрина ('s0'..'s5'): картинки и GIF
    this.sql.exec(`CREATE TABLE IF NOT EXISTS media (uid TEXT, slot TEXT, mime TEXT, data BLOB, v INTEGER, PRIMARY KEY (uid, slot))`);
    // друзья: строка a -> b, ok = 0 - заявка от a, ok = 1 - дружат (тогда есть и b -> a)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS friends (a TEXT, b TEXT, ok INTEGER, at INTEGER, PRIMARY KEY (a, b))`);
    // комнаты «только для друзей»: друзья видят их в списке вместе с ключом приглашения
    this.sql.exec(`CREATE TABLE IF NOT EXISTS frooms (uid TEXT, game TEXT, code TEXT, invite TEXT, name TEXT, at INTEGER, PRIMARY KEY (uid, game, code))`);
    // права администратора (выдаёт tools/set_admin.mjs, с сайта получить нельзя)
    if (!this.sql.exec(`PRAGMA table_info(users)`).toArray().some((c) => c.name === 'admin')) this.sql.exec(`ALTER TABLE users ADD COLUMN admin INTEGER DEFAULT 0`);
    this.fails = new Map(); // логин -> {n, until}
    this.regs = [];
  }

  pub(u) {
    const media = this.sql.exec('SELECT slot, v FROM media WHERE uid = ?', u.id).toArray();
    const bg = media.find((m) => m.slot === 'bg'), banner = media.find((m) => m.slot === 'banner');
    const show = media.filter((m) => m.slot[0] === 's').sort((a, b) => a.slot.localeCompare(b.slot)).map((m) => [m.slot, m.v]);
    return { id: u.id, login: u.login, nick: u.nick, av: u.av || 0, since: u.created || 0, bg: bg ? bg.v : 0, banner: banner ? banner.v : 0, show, ...(u.admin ? { admin: true } : {}) };
  }
  stats(uid) {
    // за последние 400 дней: [день, игра, комнат, партий, побед, минут]
    const from = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
    const rows = this.sql.exec('SELECT day, game, rooms, games, wins, mins FROM acts WHERE uid = ? AND day >= ? ORDER BY day', uid, from).toArray().map((r) => [r.day, r.game, r.rooms, r.games, r.wins, r.mins || 0]);
    const tot = this.sql.exec('SELECT game, SUM(rooms) AS rooms, SUM(games) AS games, SUM(wins) AS wins, SUM(mins) AS mins, COUNT(DISTINCT day) AS days FROM acts WHERE uid = ? GROUP BY game', uid).toArray();
    return { rows, total: Object.fromEntries(tot.map((r) => [r.game, { rooms: r.rooms, games: r.games, wins: r.wins, mins: r.mins || 0, days: r.days }])) };
  }
  mini(u) { return { id: u.id, nick: u.nick, av: u.av || 0 }; }
  friendsOf(uid) {
    return this.sql.exec('SELECT u.id, u.nick, u.av FROM friends f JOIN users u ON u.id = f.b WHERE f.a = ? AND f.ok = 1 ORDER BY u.nick', uid).toArray().map((u) => this.mini(u));
  }
  relation(me, id) {
    if (me === id) return 'me';
    const r = this.sql.exec('SELECT a, ok FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', me, id, id, me).toArray();
    if (r.some((x) => x.ok)) return 'friend';
    if (r.some((x) => x.a === me)) return 'out';
    if (r.length) return 'in';
    return 'none';
  }
  user(id) { return this.sql.exec('SELECT * FROM users WHERE id = ?', id).toArray()[0] || null; }
  async session(req) {
    const t = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!/^[0-9a-f]{64}$/.test(t)) return null;
    const th = await sha(t);
    const s = this.sql.exec('SELECT * FROM sessions WHERE th = ?', th).toArray()[0];
    if (!s) return null;
    const u = this.user(s.uid);
    if (!u) return null;
    const now = Date.now();
    if (now - s.seen > 864e5) this.sql.exec('UPDATE sessions SET seen = ? WHERE th = ?', now, th);
    return { u, th };
  }
  async newSession(uid) {
    const token = rand(32), now = Date.now();
    this.sql.exec('INSERT INTO sessions (th, uid, created, seen) VALUES (?, ?, ?, ?)', await sha(token), uid, now, now);
    // старые сессии (полгода без входа) убираем
    this.sql.exec('DELETE FROM sessions WHERE seen < ?', now - 180 * 864e5);
    return token;
  }
  blocked(login) {
    const f = this.fails.get(login);
    return f && f.until > Date.now();
  }
  failed(login) {
    const f = this.fails.get(login) || { n: 0, until: 0 };
    f.n++; if (f.n >= 8) { f.until = Date.now() + 5 * 60e3; f.n = 0; }
    this.fails.set(login, f);
  }

  async fetch(req) {
    const url = new URL(req.url), p = url.pathname, method = req.method;
    if (p === '/admin-sql') { // ключ проверяет worker
      if (url.searchParams.get('op') !== 'admin') return adminSql(this.sql, req);
      if (method !== 'POST') return fail('method', 405);
      // ?op=admin&login=...&on=1|0 - выдать или забрать права администратора
      const key = String(url.searchParams.get('login') || '').toLowerCase();
      if (!this.sql.exec('SELECT id FROM users WHERE login = ?', key).toArray().length) return fail('Нет такого логина', 404);
      this.sql.exec('UPDATE users SET admin = ? WHERE login = ?', url.searchParams.get('on') === '0' ? 0 : 1, key);
      return json({ ok: true, admins: this.sql.exec('SELECT login FROM users WHERE admin = 1').toArray().map((r) => r.login) });
    }
    // картинка фона или витрины: тело - сами байты, ?slot=bg|s0..s5, ?del=1 - убрать
    if (p === '/media' && method === 'POST') {
      const s = await this.session(req);
      if (!s) return fail('Нужно войти', 401);
      const slot = url.searchParams.get('slot');
      if (!MEDIA_SLOTS.includes(slot)) return fail('Нет такого места');
      if (url.searchParams.get('del') === '1') { this.sql.exec('DELETE FROM media WHERE uid = ? AND slot = ?', s.u.id, slot); return json(this.pub(s.u)); }
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length > MEDIA_MAX) return fail('Файл больше 1,9 МБ');
      const mime = sniff(bytes);
      if (!mime || !MIMES.includes(mime)) return fail('Нужна картинка: gif, webp, jpeg или png');
      const old = this.sql.exec('SELECT v FROM media WHERE uid = ? AND slot = ?', s.u.id, slot).toArray()[0];
      this.sql.exec('INSERT OR REPLACE INTO media (uid, slot, mime, data, v) VALUES (?, ?, ?, ?, ?)', s.u.id, slot, mime, bytes, nextVer(old?.v));
      return json(this.pub(s.u));
    }
    if (p.startsWith('/media/') && method === 'GET') {
      const [, , id, slot] = p.split('/');
      const m = this.sql.exec('SELECT mime, data FROM media WHERE uid = ? AND slot = ?', id, slot).toArray()[0];
      if (!m) return new Response('no media', { status: 404, headers: { 'Cache-Control': 'no-store' } });
      return new Response(m.data, { headers: { 'Content-Type': m.mime, 'Cache-Control': 'public, max-age=31536000, immutable' } });
    }
    // чужой профиль по ссылке: ник, аватарка, фон, витрина, статистика (без логина)
    if (p.startsWith('/user/') && method === 'GET') {
      const u = this.user(p.slice(6));
      if (!u) return fail('Такого игрока нет', 404);
      const { login, admin, ...pubInfo } = this.pub(u);
      const me = await this.session(req);
      // ?mini=1 - для меню игрока в играх: только ник, аватарка и отношение
      if (url.searchParams.get('mini') === '1') return json({ profile: this.mini(u), rel: me ? this.relation(me.u.id, u.id) : null });
      return json({ profile: pubInfo, stats: this.stats(u.id), friends: this.friendsOf(u.id), rel: me ? this.relation(me.u.id, u.id) : null });
    }

    let b = {};
    if (method === 'POST') { try { b = await req.json(); } catch { return fail('bad json'); } if (!b || typeof b !== 'object') b = {}; }

    if (p === '/register' && method === 'POST') {
      const login = String(b.login || '').trim(), key = login.toLowerCase(), pass = String(b.password || '');
      if (!LOGIN_RE.test(login)) return fail('Логин: 3-20 букв или цифр, без пробелов');
      if (pass.length < 4 || pass.length > 100) return fail('Пароль: от 4 символов');
      const now = Date.now();
      this.regs = this.regs.filter((t) => t > now - 3600e3);
      if (this.regs.length >= 60) return fail('Слишком много регистраций, попробуй позже', 429);
      if (this.sql.exec('SELECT id FROM users WHERE login = ?', key).toArray().length) return fail('Такой логин уже занят', 409);
      const nick = cleanNick(b.nick) || cleanNick(login);
      const id = rand(8), salt = rand(16), hash = await pbkdf2(pass, salt);
      this.sql.exec('INSERT INTO users (id, login, nick, salt, hash, created, av) VALUES (?, ?, ?, ?, ?, ?, 0)', id, key, nick, salt, hash, now);
      this.regs.push(now);
      return json({ token: await this.newSession(id), profile: this.pub(this.user(id)) });
    }
    if (p === '/login' && method === 'POST') {
      const key = String(b.login || '').trim().toLowerCase(), pass = String(b.password || '');
      if (this.blocked(key)) return fail('Много неверных попыток, подожди 5 минут', 429);
      const u = this.sql.exec('SELECT * FROM users WHERE login = ?', key).toArray()[0];
      const hash = await pbkdf2(pass, u ? u.salt : 'nope');
      if (!u || !same(hash, u.hash)) { this.failed(key); return fail('Неверный логин или пароль', 401); }
      this.fails.delete(key);
      return json({ token: await this.newSession(u.id), profile: this.pub(u) });
    }
    if (p.startsWith('/avatar/') && method === 'GET') {
      const id = p.slice(8);
      const a = this.sql.exec('SELECT mime, data FROM avatars WHERE uid = ?', id).toArray()[0];
      if (!a || !a.data) return new Response('no avatar', { status: 404, headers: { 'Cache-Control': 'no-store' } });
      return new Response(a.data, { headers: { 'Content-Type': a.mime, 'Cache-Control': 'public, max-age=31536000, immutable' } });
    }

    const s = await this.session(req);
    if (!s) return fail('Нужно войти', 401);
    const u = s.u;
    if (p === '/me' && method === 'GET') {
      const out = this.pub(u);
      if (url.searchParams.get('strokes') === '1') {
        const a = this.sql.exec('SELECT strokes FROM avatars WHERE uid = ?', u.id).toArray()[0];
        out.strokes = a?.strokes ? JSON.parse(a.strokes) : null;
      }
      return json(out);
    }
    if (p === '/me' && method === 'POST') {
      if ('nick' in b) {
        const nick = cleanNick(b.nick);
        if (!nick) return fail('Ник не может быть пустым');
        this.sql.exec('UPDATE users SET nick = ? WHERE id = ?', nick, u.id);
      }
      if ('avatar' in b) {
        if (b.avatar == null) {
          this.sql.exec('DELETE FROM avatars WHERE uid = ?', u.id);
          this.sql.exec('UPDATE users SET av = 0 WHERE id = ?', u.id);
        } else {
          const img = parseImg(b.avatar);
          if (!img) return fail('Картинка не подходит (webp/jpeg/png до 120 КБ или GIF до 1 МБ)');
          let strokes = null;
          if (b.strokes != null) { strokes = cleanStrokes(b.strokes); if (!strokes) return fail('Рисунок слишком подробный'); }
          this.sql.exec('INSERT OR REPLACE INTO avatars (uid, mime, data, strokes) VALUES (?, ?, ?, ?)', u.id, img.mime, img.bytes, strokes ? JSON.stringify(strokes) : null);
          this.sql.exec('UPDATE users SET av = ? WHERE id = ?', nextVer(u.av), u.id);
        }
      }
      return json(this.pub(this.user(u.id)));
    }
    if (p === '/act' && method === 'POST') {
      const game = String(b.game || ''), kind = ['game', 'time'].includes(b.kind) ? b.kind : 'room', day = String(b.day || '');
      if (!GAMES.includes(game)) return fail('Нет такой игры');
      // местная дата игрока, но не дальше суток от UTC
      const t = Date.parse(day + 'T12:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(Math.abs(t - Date.now()) < 1.6 * 864e5)) return fail('Странная дата');
      const won = kind === 'game' && b.won ? 1 : 0;
      // время в игре: клиент шлёт накопленные минуты, не больше 30 за раз
      const mins = kind === 'time' ? Math.min(30, Math.max(0, Math.floor(+b.mins || 0))) : 0;
      if (kind === 'time' && !mins) return fail('Нет минут');
      this.sql.exec(`INSERT INTO acts (uid, day, game, rooms, games, wins, mins) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (uid, day, game) DO UPDATE SET rooms = rooms + excluded.rooms, games = games + excluded.games, wins = wins + excluded.wins, mins = mins + excluded.mins`,
      u.id, day, game, kind === 'room' ? 1 : 0, kind === 'game' ? 1 : 0, won, mins);
      return json({ ok: true });
    }
    // друзья: список, заявки, комнаты друзей (живы ли комнаты, проверяет worker)
    if (p === '/friends' && method === 'GET') {
      const now = Date.now();
      this.sql.exec('DELETE FROM frooms WHERE at < ?', now - 6 * 3600e3);
      const friends = this.friendsOf(u.id);
      const incoming = this.sql.exec('SELECT u.id, u.nick, u.av FROM friends f JOIN users u ON u.id = f.a WHERE f.b = ? AND f.ok = 0 ORDER BY f.at DESC', u.id).toArray().map((x) => this.mini(x));
      const outgoing = this.sql.exec('SELECT u.id, u.nick, u.av FROM friends f JOIN users u ON u.id = f.b WHERE f.a = ? AND f.ok = 0 ORDER BY f.at DESC', u.id).toArray().map((x) => this.mini(x));
      const rooms = this.sql.exec(`SELECT r.uid, u.nick, u.av, r.game, r.code, r.invite, r.name, r.at FROM frooms r JOIN users u ON u.id = r.uid
        WHERE r.uid = ? OR r.uid IN (SELECT b FROM friends WHERE a = ? AND ok = 1) ORDER BY r.at DESC LIMIT 40`, u.id, u.id).toArray();
      return json({ friends, incoming, outgoing, rooms });
    }
    if (p === '/friends' && method === 'POST') {
      const id = String(b.id || ''), other = this.user(id);
      if (!other || id === u.id) return fail('Такого игрока нет', 404);
      if (b.op === 'remove') {
        this.sql.exec('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', u.id, id, id, u.id);
      } else {
        const rel = this.relation(u.id, id), now = Date.now();
        if (rel === 'in') { // встречная заявка - дружим
          this.sql.exec('UPDATE friends SET ok = 1 WHERE a = ? AND b = ?', id, u.id);
          this.sql.exec('INSERT OR REPLACE INTO friends (a, b, ok, at) VALUES (?, ?, 1, ?)', u.id, id, now);
        } else if (rel === 'none') {
          const n = this.sql.exec('SELECT COUNT(*) AS n FROM friends WHERE a = ? AND ok = 0', u.id).one().n;
          if (n >= 50) return fail('Слишком много заявок, подожди ответа');
          this.sql.exec('INSERT INTO friends (a, b, ok, at) VALUES (?, ?, 0, ?)', u.id, id, now);
        }
      }
      return json({ rel: this.relation(u.id, id) });
    }
    if (p === '/find' && method === 'GET') {
      const q = cleanNick(url.searchParams.get('q') || '');
      if (!q) return json([]);
      const like = q.replace(/[!%_]/g, '!$&') + '%';
      const list = this.sql.exec(`SELECT id, nick, av FROM users WHERE id != ? AND (nick LIKE ? ESCAPE '!' OR login = ?) ORDER BY nick LIMIT 12`, u.id, like, q.toLowerCase()).toArray();
      return json(list.map((x) => ({ ...this.mini(x), rel: this.relation(u.id, x.id) })));
    }
    if (p === '/froom' && method === 'POST') {
      const game = String(b.game || ''), code = String(b.code || ''), invite = String(b.invite || '').slice(0, 64);
      if (!GAMES.includes(game) || !/^[A-Z0-9]{5}$/.test(code)) return fail('bad room');
      this.sql.exec('INSERT OR REPLACE INTO frooms (uid, game, code, invite, name, at) VALUES (?, ?, ?, ?, ?, ?)', u.id, game, code, invite, String(b.name || '').slice(0, 40), Date.now());
      return json({ ok: true });
    }
    if (p === '/stats' && method === 'GET') return json({ since: u.created || 0, ...this.stats(u.id) });
    if (p === '/password' && method === 'POST') {
      const old = String(b.old || ''), pass = String(b.password || '');
      if (!same(await pbkdf2(old, u.salt), u.hash)) return fail('Старый пароль не тот', 401);
      if (pass.length < 4 || pass.length > 100) return fail('Пароль: от 4 символов');
      const salt = rand(16);
      this.sql.exec('UPDATE users SET salt = ?, hash = ? WHERE id = ?', salt, await pbkdf2(pass, salt), u.id);
      this.sql.exec('DELETE FROM sessions WHERE uid = ? AND th != ?', u.id, s.th); // другие устройства выходят
      return json({ ok: true });
    }
    if (p === '/logout' && method === 'POST') {
      this.sql.exec('DELETE FROM sessions WHERE th = ?', s.th);
      return json({ ok: true });
    }
    return fail('not found', 404);
  }
}
