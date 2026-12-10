// Бот «Шпиона» (режим тестировщика и симуляция): видит только то, что видит игрок, слов не понимает.
import { targetsFor, alive } from './game.js';

const Q = ['Ты здесь часто бываешь?', 'Тут шумно?', 'Сколько это стоит?', 'Тебе тут нравится?', 'Это можно потрогать?', 'Тут есть люди?', 'Это большое?', 'Это опасно?', 'Где это встречается?', 'Что ты здесь делаешь?'];
const A = ['Бывает по-разному', 'Да, конечно', 'Ну, не очень', 'Иногда', 'Смотря когда', 'Скорее да', 'Не скажу', 'Думаю, да', 'Вообще нет', 'Это сложно'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export const botAsk = (st, p) => ({ target: pick(targetsFor(st, p.id)), text: pick(Q) });
export const botAnswer = () => ({ text: pick(A) });
export const botCall = (st) => ({ go: st.circle >= 2 && Math.random() < 0.5 });
// голосует за случайного или пропускает; шпион чаще за мирного
export function botVote(st, p) {
  if (Math.random() < 0.35) return { target: null };
  return { target: pick(alive(st).map((q) => q.id).filter((id) => id !== p.id)) };
}
// шпион иногда пробует угадать (раз в несколько ходов)
export function botGuess(st, p) {
  if (!st.spies.includes(p.id) || st.out[p.id] || Math.random() > 0.012) return null;
  return { word: Math.random() < 0.3 ? st.word : pick(st.list) };
}
// выгнанный шпион называет слово: иногда угадывает
export const botLast = (st) => ({ word: Math.random() < 0.3 ? st.word : pick(st.list) });
