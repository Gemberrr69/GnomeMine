import { DurableObject } from 'cloudflare:workers';
import { summarizeMono } from './mono/stats.js';
import { adminSql } from './admin.js';

// Статистика реальных матчей: раунды и партии хранятся в SQLite этого объекта
export class Stats extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rounds (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, data TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS games (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, data TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS mono_games (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, data TEXT)`);
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/admin-sql') return adminSql(this.sql, req); // ключ проверяет worker
    // Monochrome (экземпляр 'mono')
    if (url.pathname === '/mono/record' && req.method === 'POST') {
      const items = await req.json();
      for (const it of Array.isArray(items) ? items : [items]) if (it && it.kind === 'mono') this.sql.exec('INSERT INTO mono_games (ts, data) VALUES (?, ?)', it.ts || Date.now(), JSON.stringify(it));
      return new Response('ok');
    }
    if (url.pathname === '/mono/summary') {
      const withTest = url.searchParams.get('test') === '1';
      const days = +url.searchParams.get('days') || 0;
      const since = days ? Date.now() - days * 864e5 : 0;
      const games = this.sql.exec('SELECT data FROM mono_games WHERE ts >= ? ORDER BY ts', since).toArray().map((r) => JSON.parse(r.data)).filter((g) => withTest || !g.test);
      return Response.json(summarizeMono(games));
    }
    if (url.pathname === '/record' && req.method === 'POST') {
      const items = await req.json();
      for (const it of Array.isArray(items) ? items : [items]) {
        if (it.kind === 'round') this.sql.exec('INSERT INTO rounds (ts, data) VALUES (?, ?)', it.ts || Date.now(), JSON.stringify(it));
        if (it.kind === 'game') this.sql.exec('INSERT INTO games (ts, data) VALUES (?, ?)', it.ts || Date.now(), JSON.stringify(it));
      }
      return new Response('ok');
    }
    // сводка: ?mode=deep|classic|all&test=1 (включить тестовые)&days=N
    const mode = url.searchParams.get('mode') || 'all';
    const withTest = url.searchParams.get('test') === '1';
    const days = +url.searchParams.get('days') || 0;
    const since = days ? Date.now() - days * 864e5 : 0;
    const ok = (d) => (mode === 'all' || d.mode === mode) && (withTest || !d.test);
    const rounds = this.sql.exec('SELECT data FROM rounds WHERE ts >= ?', since).toArray().map((r) => JSON.parse(r.data)).filter(ok);
    const games = this.sql.exec('SELECT data FROM games WHERE ts >= ?', since).toArray().map((r) => JSON.parse(r.data)).filter(ok);
    return Response.json(summarize(rounds, games));
  }
}

function summarize(rounds, games) {
  const byN = {};
  const players = {};
  const cards = { dig: {}, sab: {} };
  const sabCards = {};
  const goldY = {};
  let turns = 0, dur = 0;
  const P = (name) => (players[name.toLowerCase()] ||= {
    name, rounds: 0, digRounds: 0, sabRounds: 0, digWins: 0, sabWins: 0, gold: 0, games: 0, gameWins: 0, gameGold: 0,
    found: 0, acts: {}, sab: {},
  });
  for (const r of rounds) {
    const b = (byN[r.n] ||= { rounds: 0, dig: 0, sab: 0, turns: 0 });
    b.rounds++; b[r.winner]++; b.turns += r.turns;
    turns += r.turns; dur += r.durationMs || 0;
    if (r.goldY != null) goldY[r.goldY] = (goldY[r.goldY] || 0) + 1;
    for (const p of r.players) {
      if (p.virtual) continue;
      const s = P(p.name);
      s.rounds++; s.gold += p.gain || 0;
      if (p.role === 'dig') { s.digRounds++; if (r.winner === 'dig') s.digWins++; }
      if (p.role === 'sab') { s.sabRounds++; if (r.winner === 'sab') s.sabWins++; }
      if (r.finder === p.name) s.found++;
      for (const [k, v] of Object.entries(p.acts || {})) { s.acts[k] = (s.acts[k] || 0) + v; cards[p.role] && (cards[p.role][k] = (cards[p.role][k] || 0) + v); }
      for (const [k, v] of Object.entries(p.sab || {})) { s.sab[k] = (s.sab[k] || 0) + v; sabCards[k] = (sabCards[k] || 0) + v; }
    }
  }
  for (const g of games) for (const p of g.players) {
    if (p.virtual) continue;
    const s = P(p.name);
    s.games++; s.gameGold += p.gold || 0; if (p.win) s.gameWins++;
  }
  const total = rounds.length;
  return {
    rounds: total, games: games.length,
    digWins: rounds.filter((r) => r.winner === 'dig').length,
    sabWins: rounds.filter((r) => r.winner === 'sab').length,
    avgTurns: total ? +(turns / total).toFixed(1) : 0,
    avgMinutes: total ? +(dur / total / 60000).toFixed(1) : 0,
    byPlayers: byN, goldY, cards, sabCards,
    players: Object.values(players).sort((a, b) => b.gameWins - a.gameWins || b.gold - a.gold),
    recentGames: games.slice(-15).reverse().map((g) => ({ ts: g.ts, mode: g.mode, n: g.n, players: g.players.map((p) => ({ name: p.name, gold: p.gold, win: p.win })) })),
  };
}
