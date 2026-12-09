import { DurableObject } from 'cloudflare:workers';

const STALE = 6 * 60 * 60 * 1000;

// Список открытых комнат
export class Lobby extends DurableObject {
  async fetch(req) {
    const url = new URL(req.url);
    let rooms = (await this.ctx.storage.get('rooms')) || {};
    if (url.pathname === '/update' && req.method === 'POST') {
      const b = await req.json();
      if (b.remove) delete rooms[b.remove];
      if (b.room) rooms[b.room.code] = { ...b.room, updatedAt: Date.now() };
      await this.ctx.storage.put('rooms', rooms);
      return new Response('ok');
    }
    const now = Date.now();
    let changed = false;
    // проверить комнаты, о которых давно не было вестей: если там нет живых людей - убрать
    for (const [k, r] of Object.entries(rooms)) {
      if (now - r.updatedAt < 60000) continue;
      try {
        const ns = { mono: this.env.MONO, otsek: this.env.OTSEK, color: this.env.COLOR, izdatel: this.env.IZDATEL, assoc: this.env.ASSOC }[r.game] || this.env.ROOM;
        const info = await (await ns.get(ns.idFromName(k)).fetch('https://room/info')).json();
        if (!info.exists || !info.humans) { delete rooms[k]; changed = true; }
        else { r.updatedAt = now; r.online = info.humans; changed = true; }
      } catch {}
    }
    for (const [k, r] of Object.entries(rooms)) if (now - r.updatedAt > STALE) { delete rooms[k]; changed = true; }
    if (changed) await this.ctx.storage.put('rooms', rooms);
    const list = Object.values(rooms)
      .filter((r) => (r.online || 0) > 0)
      .sort((a, b) => (a.phase === 'lobby' ? 0 : 1) - (b.phase === 'lobby' ? 0 : 1) || b.updatedAt - a.updatedAt)
      .slice(0, 100);
    return Response.json(list);
  }
}
