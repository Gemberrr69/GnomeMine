// Профиль игрока в комнате любой игры: клиент при входе присылает acc = { id, av }
// (id общего профиля и версия аватарки). Гость - acc нет. Сервер только проверяет формат.
export function accOf(a) {
  if (!a || typeof a !== 'object' || typeof a.id !== 'string' || !/^[0-9a-f]{16}$/.test(a.id)) return null;
  const av = Number.isInteger(a.av) && a.av >= 0 && a.av < 1e9 ? a.av : 0;
  return { id: a.id, av };
}
// для рассылки: { id игрока в комнате: { id профиля, av } }
export function accMap(players) {
  const m = {};
  for (const p of players || []) if (p.acc) m[p.id] = p.acc;
  return m;
}
