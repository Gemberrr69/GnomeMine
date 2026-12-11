// Скины «Шпиона» для 3D-стола: общий список для сервера и клиента.
// Все - модели со Sketchfab (public/spy/models/*.glb, авторы и лицензии в models/credits.json).
// NC/ND/Standard-модели убрать, если на сайте появятся деньги.
// yaw - разворот лицом к столу, asIs - лицензия ND, позу не меняем, clothes/body - материалы одежды и тела: тело под одеждой прячем (dist - насколько близко, hide - меши спрятать целиком), stand - уже сидит: таз на этой доле роста, ноги не сгибаем.
export const MODELS = {
  pomni: { file: 'pomni', yaw: 0, color: '#c8343a' }, foxgirl: { file: 'foxgirl', yaw: 0, color: '#e8873a' },
  joker: { file: 'joker', yaw: 0, color: '#b02a2a' }, joker2: { file: 'joker2', yaw: 0, color: '#2a2a2e' },
  reimu: { file: 'reimu', yaw: 0, color: '#c8343a' }, matina: { file: 'matina', yaw: Math.PI, color: '#eeeeee' },
  mushroom: { file: 'mushroom', yaw: 0, color: '#3aa58a' }, nuirter: { file: 'nuirter', yaw: 0, color: '#26262a' },
  teto: { file: 'teto', yaw: 0, color: '#3d4a6a' }, reisen: { file: 'reisen', yaw: 0, color: '#2c2c3a' },
  rick: { file: 'rick', yaw: 0, color: '#e8ecee' }, scifigirl: { file: 'scifigirl', yaw: -Math.PI / 2, color: '#333338' },
  kindred: { file: 'kindred', yaw: Math.PI, color: '#7a5fc0' }, oguri: { file: 'oguri', yaw: 0, color: '#f0f0f0' },
  pirate: { file: 'pirate', yaw: Math.PI / 2, color: '#6a4a30', stand: 0.3 }, // сидит на корточках, без костей
  miku: { file: 'miku', yaw: 0, color: '#2a9d9a' },
  kobold: { file: 'kobold', yaw: 0, color: '#5a8a4a' },
  pickle: { file: 'pickle', yaw: 0, color: '#5f9a3a', stand: 0.35 }, // боевая стойка из кадра 7.8 с анимации, только опускаем на стул
  dog: { file: 'dog', yaw: 0, color: '#8a8fb8', clothes: 'Clothes', body: 'Body', hide: ['Object_155'] }, // Object_155 - бельё под топом
};
export const SKINS = [
  ['pomni', 'Помни'], ['foxgirl', 'Лисичка'], ['joker', 'Шут'], ['joker2', 'Джокер'], ['reimu', 'Рейму'],
  ['matina', 'Матина'], ['mushroom', 'Грибница'], ['nuirter', 'Нуиртер'], ['teto', 'Тето'], ['reisen', 'Рейсен'],
  ['rick', 'Рик'], ['scifigirl', 'Сай-фай'], ['kindred', 'Киндред'], ['oguri', 'Огури'], ['pirate', 'Пират'],
  ['miku', 'Мику'], ['kobold', 'Кобольд'], ['dog', 'Собачка'], ['pickle', 'Огурчик Рик'],
];
export const SKIN_IDS = SKINS.map((s) => s[0]);
export const SKIN_NAME = Object.fromEntries(SKINS);
// раздать свободные скины тем, у кого его нет (боты, не выбравшие) или старый, которого уже нет
export function fillSkins(players, rnd = Math.random) {
  for (const p of players) if (p.skin && !SKIN_IDS.includes(p.skin)) p.skin = null;
  const used = new Set(players.map((p) => p.skin).filter(Boolean));
  for (const p of players) {
    if (p.skin) continue;
    const free = SKIN_IDS.filter((k) => !used.has(k));
    p.skin = free.length ? free[Math.floor(rnd() * free.length)] : SKIN_IDS[Math.floor(rnd() * SKIN_IDS.length)];
    used.add(p.skin);
  }
}
