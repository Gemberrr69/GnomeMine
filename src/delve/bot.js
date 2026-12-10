// «Подземелья»: бот. Видит только то, что видит игрок: открытые карты, свою добычу, что осталось в колоде.
// Уходит, если добыча большая, повтор открытой опасности вероятен или артефакт можно забрать одному.
export function botChoice(st, p) {
  const loot = st.loot[p.id] || 0;
  const seen = new Set(st.path.filter((c) => c.k === 'haz').map((c) => c.t));
  const deck = st.deck.length || 1;
  const danger = st.deck.filter((c) => c.k === 'haz' && seen.has(c.t)).length / deck; // шанс провала следующей картой
  const ins = Object.values(st.inside).filter(Boolean).length || 1;
  const gems = st.deck.filter((c) => c.k === 'gem');
  const gain = (gems.reduce((s, c) => s + c.v, 0) / deck) / ins; // сколько в среднем принесёт следующая карта
  const art = st.path.some((c) => c.k === 'art' && !c.taken);
  const rest = st.path.reduce((s, c) => s + (c.k === 'gem' ? c.left : 0), 0);
  let back = danger * (loot + rest / 2) > (1 - danger) * gain * 1.3;
  if (loot >= 14 + Math.random() * 12) back = true;
  if (art && Math.random() < 0.35) back = true;
  if (Math.random() < 0.08) back = !back; // немного случайности
  if (st.path.length === 1 && loot < 4) back = false;
  return { go: !back };
}
