import { Room } from './room.js';
import { Lobby } from './lobby.js';
import { Stats } from './stats.js';
import { MonoRoom } from './mono/room.js';
import { OtsekRoom } from './otsek/room.js';
import { ColorRoom } from './color/room.js';
import { IzdatelRoom } from './izdatel/room.js';
import { AssocRoom } from './assoc/room.js';
import { Accounts } from './accounts.js';
export { Room, Lobby, Stats, MonoRoom, OtsekRoom, ColorRoom, IzdatelRoom, AssocRoom, Accounts };

const OLD_HOST = 'gnome-mine.hurch.workers.dev';
const NEW_HOST = 'ginger-games.hurch.workers.dev';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from({ length: 5 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    // старый адрес: страницы перекидываем на новый, API и WebSocket работают как раньше (идущие партии не рвутся)
    if (url.hostname === OLD_HOST && !p.startsWith('/api/') && req.method === 'GET') {
      url.hostname = NEW_HOST;
      return Response.redirect(url.toString(), 302);
    }

    // общий профиль игрока: /api/auth/register|login|logout, /api/me (GET/POST), /api/me/password, /api/avatar/ID
    // /api/me/media (фон и витрина, тело - байты), /api/media/ID/SLOT, /api/user/ID (чужой профиль)
    const acc = p.match(/^\/api\/(?:auth\/(register|login|logout)|me(\/(?:password|act|stats|media))?|avatar\/([0-9a-f]{16})|(media\/[0-9a-f]{16}\/(?:bg|s[0-5])|user\/[0-9a-f]{16}))$/);
    if (acc) {
      const dp = acc[1] ? (acc[1] === 'logout' ? '/logout' : '/' + acc[1]) : acc[3] ? '/avatar/' + acc[3] : acc[4] ? '/' + acc[4] : acc[2] ? acc[2] : '/me';
      if ((acc[3] || acc[4]) && req.method !== 'GET') return new Response('method', { status: 405 });
      if (!env.ACCOUNTS) return Response.json({ error: 'Профили не подключены на сервере (нет привязки ACCOUNTS)' }, { status: 503 });
      try {
        const stub = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('main'));
        return await stub.fetch('https://acc' + dp + url.search, { method: req.method, headers: { Authorization: req.headers.get('Authorization') || '' }, body: req.method === 'POST' ? (acc[2] === '/media' ? await req.arrayBuffer() : await req.text()) : undefined });
      } catch (e) { return Response.json({ error: 'Ошибка сервера профилей: ' + (e?.message || e) }, { status: 500 }); }
    }

    // другие игры: те же адреса под /api/<игра>/ (Monochrome - /api/mono/, Шлюз - /api/otsek/, Colorist - /api/color/, Издатель - /api/izdatel/, Ассоциации - /api/assoc/)
    const sub = p.match(/^\/api\/(mono|otsek|color|izdatel|assoc)\//)?.[1] || null;
    const ns = sub === 'mono' ? env.MONO : sub === 'otsek' ? env.OTSEK : sub === 'color' ? env.COLOR : sub === 'izdatel' ? env.IZDATEL : sub === 'assoc' ? env.ASSOC : env.ROOM;
    const rp = sub ? '/api' + p.slice(('/api/' + sub).length) : p; // путь без /<игра>
    if (sub && rp === '/api/rooms' && req.method === 'GET') {
      return env.LOBBY.get(env.LOBBY.idFromName(sub)).fetch('https://lobby/list');
    }
    if (p === '/api/rooms' && req.method === 'GET') {
      return env.LOBBY.get(env.LOBBY.idFromName('main')).fetch('https://lobby/list');
    }
    if (p === '/api/mono/stats') {
      return env.STATS.get(env.STATS.idFromName('mono')).fetch('https://stats/mono/summary' + url.search);
    }
    if (p === '/api/stats') {
      return env.STATS.get(env.STATS.idFromName('main')).fetch('https://stats/summary' + url.search);
    }
    if (rp === '/api/rooms' && req.method === 'POST') {
      let b;
      try { b = await req.json(); } catch { return new Response('bad json', { status: 400 }); }
      for (let i = 0; i < 8; i++) {
        const code = genCode();
        const stub = ns.get(ns.idFromName(code));
        const res = await stub.fetch('https://room/init', {
          method: 'POST',
          body: JSON.stringify({ code, name: b.name, isPublic: !!b.isPublic, password: String(b.password || '').slice(0, 64), maxPlayers: b.maxPlayers }),
        });
        if (res.status === 409) continue;
        return res;
      }
      return new Response('try again', { status: 503 });
    }
    const m = rp.match(/^\/api\/rooms\/([A-Za-z0-9]{5})(\/ws)?$/);
    if (m) {
      const code = m[1].toUpperCase();
      const stub = ns.get(ns.idFromName(code));
      if (m[2]) {
        if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
        return stub.fetch(req);
      }
      return stub.fetch('https://room/info');
    }
    return env.ASSETS.fetch(req);
  },
};
