import { DurableObject } from 'cloudflare:workers';

// Общие профили игроков: вход по логину и паролю, ник и аватарка для всех игр.
// Один экземпляр 'main'. Пароли - только PBKDF2-хэш с солью, токены входа - только SHA-256 хэш. IP не храним.
export const NICK_MAX = 18;
export const AV_SIZE = 400, AV_STROKES = 200, AV_POINTS = 3000; // рисованная аватарка - как в Colorist
const IMG_MAX = 120000; // байт картинки
const ITER = 100000;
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
  const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(url || ''));
  if (!m) return null;
  let bin; try { bin = atob(m[2]); } catch { return null; }
  if (bin.length > IMG_MAX || bin.length < 50) return null;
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
    this.fails = new Map(); // логин -> {n, until}
    this.regs = [];
  }

  pub(u) { return { id: u.id, login: u.login, nick: u.nick, av: u.av || 0 }; }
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
          if (!img) return fail('Картинка не подходит (нужна webp/jpeg/png до 120 КБ)');
          let strokes = null;
          if (b.strokes != null) { strokes = cleanStrokes(b.strokes); if (!strokes) return fail('Рисунок слишком подробный'); }
          this.sql.exec('INSERT OR REPLACE INTO avatars (uid, mime, data, strokes) VALUES (?, ?, ?, ?)', u.id, img.mime, img.bytes, strokes ? JSON.stringify(strokes) : null);
          this.sql.exec('UPDATE users SET av = ? WHERE id = ?', Math.max(1, (u.av || 0) + 1), u.id);
        }
      }
      return json(this.pub(this.user(u.id)));
    }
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
