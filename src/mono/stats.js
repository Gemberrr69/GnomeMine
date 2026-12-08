// Сводка статистики Monochrome по записям партий (см. gsFinish в game.js).
// Игрок узнаётся по хэшу IP: сменил ник - в статистике показывается последний ник.
// Если в одной партии двое с одного IP (одна сеть Wi-Fi), их различаем ещё и по устройству.
import { cardName } from '../../public/mono/skins.js';

const rate = (a, b) => (b ? +(a / b * 100).toFixed(1) : null);
const avg = (a, b) => (b ? +(a / b).toFixed(1) : 0);

export function summarizeMono(games) {
  const totals = { games: games.length, turns: 0, minutes: 0, asks: 0, shifts: 0, hits: 0, misses: 0, passes: 0 };
  const byN = {};
  const people = {};
  const cards = {};
  const whys = {};
  for (const g of games) {
    totals.turns += g.turns; totals.minutes += (g.durationMs || 0) / 60000;
    whys[g.why] = (whys[g.why] || 0) + 1;
    const b = (byN[g.n] ||= { n: g.n, games: 0, turns: 0, minutes: 0, asks: 0, shifts: 0, hits: 0, misses: 0, passes: 0 });
    b.games++; b.turns += g.turns; b.minutes += (g.durationMs || 0) / 60000;
    const ipCount = {};
    for (const p of g.players) if (p.ipk) ipCount[p.ipk] = (ipCount[p.ipk] || 0) + 1;
    for (const p of g.players) {
      for (const k of ['asks', 'shifts', 'hits', 'misses', 'passes']) { b[k] += p[k] || 0; totals[k] += p[k] || 0; }
      if (p.virtual) continue;
      const key = p.ipk ? (ipCount[p.ipk] > 1 ? `${p.ipk}:${p.tk}` : p.ipk) : `t:${p.tk || p.name.toLowerCase()}`;
      const s = (people[key] ||= { name: p.name, lastTs: 0, names: [], games: 0, wins: 0, kills: 0, hits: 0, misses: 0, deaths: 0, asks: 0, shifts: 0, passes: 0, left: 0 });
      if (g.ts >= s.lastTs) { s.lastTs = g.ts; s.name = p.name; }
      if (!s.names.includes(p.name)) s.names.push(p.name);
      s.games++; if (p.win) s.wins++; if (p.left) s.left++;
      for (const k of ['kills', 'hits', 'misses', 'deaths', 'asks', 'shifts', 'passes']) s[k] += p[k] || 0;
    }
    const skin = g.skin || 'ink';
    for (const [id, c] of Object.entries(g.cards || {})) {
      const x = (cards[skin + ':' + id] ||= { id: +id, skin, name: cardName(skin, id), asked: 0, hit: 0, miss: 0, ident: 0 });
      x.asked += c.asked || 0; x.hit += c.hit || 0; x.miss += c.miss || 0; x.ident += c.ident || 0;
    }
  }
  const players = Object.values(people).map((s) => ({
    name: s.name, otherNames: s.names.filter((n) => n !== s.name), games: s.games, wins: s.wins, winrate: rate(s.wins, s.games),
    kills: s.kills, misses: s.misses, accuracy: rate(s.hits, s.hits + s.misses), deaths: s.deaths,
    asks: s.asks, shifts: s.shifts, passes: s.passes, left: s.left,
    killsPerGame: avg(s.kills, s.games), deathsPerGame: avg(s.deaths, s.games),
  })).sort((a, b) => b.wins - a.wins || (b.winrate || 0) - (a.winrate || 0) || b.kills - a.kills);

  const cardList = Object.values(cards).map((c) => ({ ...c, attacks: c.hit + c.miss, missRate: rate(c.miss, c.hit + c.miss) }));
  const top = (arr, key, dir = -1, min = 0) => arr.filter((c) => (c.attacks >= min)).sort((a, b) => dir * (a[key] - b[key]) || b.attacks - a.attacks).slice(0, 10);
  const MIN = 3; // для процентов - карточки, по которым били хотя бы 3 раза
  return {
    games: totals.games,
    avgTurns: avg(totals.turns, totals.games), avgMinutes: avg(totals.minutes, totals.games),
    totals: { asks: totals.asks, shifts: totals.shifts, hits: totals.hits, misses: totals.misses, passes: totals.passes, accuracy: rate(totals.hits, totals.hits + totals.misses) },
    endings: whys,
    byPlayers: Object.values(byN).sort((a, b) => a.n - b.n).map((b) => ({
      n: b.n, games: b.games, avgTurns: avg(b.turns, b.games), avgMinutes: avg(b.minutes, b.games),
      asks: avg(b.asks, b.games), shifts: avg(b.shifts, b.games), hits: avg(b.hits, b.games), misses: avg(b.misses, b.games),
      accuracy: rate(b.hits, b.hits + b.misses),
    })),
    players,
    cards: {
      mostMissed: top(cardList.filter((c) => c.miss), 'miss'),
      mostMissRate: top(cardList, 'missRate', -1, MIN),
      leastMissRate: top(cardList, 'missRate', 1, MIN),
      mostAsked: [...cardList].filter((c) => c.asked).sort((a, b) => b.asked - a.asked).slice(0, 10),
      mostKilled: [...cardList].filter((c) => c.hit).sort((a, b) => b.hit - a.hit).slice(0, 10),
      mostIdentity: [...cardList].filter((c) => c.ident).sort((a, b) => b.ident - a.ident).slice(0, 10),
      all: cardList.sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    },
    recent: games.slice(-15).reverse().map((g) => ({
      ts: g.ts, n: g.n, turns: g.turns, minutes: avg((g.durationMs || 0) / 60000, 1), why: g.why, test: !!g.test,
      players: g.players.filter((p) => !p.virtual || g.test).map((p) => ({ name: p.name, kills: p.kills, win: p.win })),
    })),
  };
}
