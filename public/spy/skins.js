// Скины «Шпиона» для 3D-стола: общий список для сервера и клиента. Модели свои, из простых форм (table3d.js).
export const SKINS = [
  ['knight', 'Рыцарь'], ['cyborg', 'Киборг'], ['cat', 'Кот'], ['wizard', 'Маг'], ['pirate', 'Пират'],
  ['astronaut', 'Космонавт'], ['frog', 'Лягух'], ['detective', 'Сыщик'], ['bear', 'Медведь'], ['viking', 'Викинг'],
  ['ghost', 'Призрак'], ['chef', 'Повар'], ['ninja', 'Ниндзя'], ['alien', 'Пришелец'], ['penguin', 'Пингвин'],
  ['fox', 'Лис'], ['mummy', 'Мумия'], ['king', 'Король'], ['panda', 'Панда'], ['pumpkin', 'Тыква'],
];
export const SKIN_IDS = SKINS.map((s) => s[0]);
export const SKIN_NAME = Object.fromEntries(SKINS);
// раздать свободные скины тем, у кого его нет (боты, не выбравшие)
export function fillSkins(players, rnd = Math.random) {
  const used = new Set(players.map((p) => p.skin).filter(Boolean));
  for (const p of players) {
    if (p.skin && SKIN_IDS.includes(p.skin)) continue;
    const free = SKIN_IDS.filter((k) => !used.has(k));
    p.skin = free.length ? free[Math.floor(rnd() * free.length)] : SKIN_IDS[Math.floor(rnd() * SKIN_IDS.length)];
    used.add(p.skin);
  }
}
