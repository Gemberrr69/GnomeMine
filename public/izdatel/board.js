// «Издатель»: поле, жанры и колоды карточек (общие для сервера и браузера).
// Названия игр настоящие (решение автора), рисунки клеток свои (icons.js).

export const GROUPS = {
  indie:    { name: 'Инди',      color: '#8a6a4a', up: 500,  cells: [1, 3] },
  rogue:    { name: 'Рогалики',  color: '#5fa8c9', up: 500,  cells: [6, 8, 9] },
  cozy:     { name: 'Уютные',    color: '#c45fa0', up: 1000, cells: [11, 13, 14] },
  horror:   { name: 'Хорроры',   color: '#e08a2e', up: 1000, cells: [16, 18, 19] },
  survival: { name: 'Выживание', color: '#cc3b34', up: 1500, cells: [21, 23, 24] },
  souls:    { name: 'Соулсы',    color: '#d9c23a', up: 1500, cells: [26, 27, 29] },
  shooter:  { name: 'Шутеры',    color: '#3f9a52', up: 2000, cells: [31, 32] },
  valve:    { name: 'Valve',     color: '#2f55b5', up: 2000, cells: [36, 38, 39] },
};

const G = (name, group, price) => {
  const b = 10 * Math.max(2, Math.round(price / 120)); // все деньги x10 (просьба автора)
  return { kind: 'game', name, group, price, up: GROUPS[group].up, rent: [b, 5 * b, 14 * b, 35 * b, 50 * b] };
};
const S = (name) => ({ kind: 'store', name, price: 2000 });
const U = (name) => ({ kind: 'service', name, price: 1500 });

const CELLS = [
  { kind: 'start', name: 'Релиз' },
  G('The Binding of Isaac', 'indie', 600),
  { kind: 'chest', name: 'Раздача' },
  G('Stardew Valley', 'indie', 600),
  { kind: 'tax', name: 'Подписка', tax: 2000 },
  S('Steam'),
  G('Hades', 'rogue', 1000),
  { kind: 'chance', name: 'Патч' },
  G('Slay the Spire', 'rogue', 1000),
  G('Dead Cells', 'rogue', 1200),
  { kind: 'jail', name: 'Бан' },
  G('Slime Rancher 2', 'cozy', 1400),
  U('Discord'),
  G('Terraria', 'cozy', 1400),
  G('Cult of the Lamb', 'cozy', 1600),
  S('Epic Games Store'),
  G('Phasmophobia', 'horror', 1800),
  { kind: 'chest', name: 'Раздача' },
  G('Lethal Company', 'horror', 1800),
  G('Dead by Daylight', 'horror', 2000),
  { kind: 'free', name: 'Распродажа' },
  G('Rust', 'survival', 2200),
  { kind: 'chance', name: 'Патч' },
  G('Valheim', 'survival', 2200),
  G("Don't Starve Together", 'survival', 2400),
  S('GOG'),
  G('Elden Ring', 'souls', 2600),
  G('Dark Souls III', 'souls', 2600),
  U('Twitch'),
  G('Sekiro', 'souls', 2800),
  { kind: 'gotojail', name: 'Получи бан' },
  G('Apex Legends', 'shooter', 3000),
  G('PUBG', 'shooter', 3200),
  { kind: 'chest', name: 'Раздача' },
  { kind: 'chance', name: 'Патч' },
  S('itch.io'),
  G('Counter-Strike 2', 'valve', 3500),
  { kind: 'tax', name: 'Лутбоксы', tax: 1000 },
  G('Dota 2', 'valve', 3800),
  G('Deadlock', 'valve', 4000),
];
export const BOARD = CELLS.map((c, i) => ({ i, ...c }));
export const JAIL = 10;
export const STORE_RENT = [0, 250, 500, 1000, 2000];
export const LEVEL_NAME = ['', 'DLC 1', 'DLC 2', 'DLC 3', 'Ремастер'];

// «Патч» (шанс). Первая карточка - деньги (на неё опираются тесты).
export const CHANCE = [
  { text: 'Хотфикс вышел вовремя. Игроки довольны: +500', do: { type: 'money', amount: 500 } },
  { text: 'Алгоритм Steam тебя заметил: выбери одну из трёх клеток и иди туда', do: { type: 'pick3' } },
  { text: 'Едешь на выставку: выбери одну из трёх клеток и иди туда', do: { type: 'pick3' } },
  { text: 'У тебя день рождения: каждый игрок дарит тебе по 500', do: { type: 'each', amount: 500 } },
  { text: 'Купил друзьям мороженое: даёшь каждому игроку по 250', do: { type: 'payEach', amount: 250 } },
  { text: 'Скидка 90% в честь годовщины: +700', do: { type: 'money', amount: 700 } },
  { text: 'Откатили патч: вернись на 3 клетки', do: { type: 'moveBy', n: -3 } },
  { text: 'Нашли читы в твоей игре: получи бан', do: { type: 'jail' } },
  { text: 'Модератор простил: карточка «Разбан»', do: { type: 'unjail' } },
  { text: 'Сломался сервер: заплати 150 за каждое DLC и 600 за каждый ремастер', do: { type: 'repair', per: 150, max: 600 } },
  { text: 'Рефанды после кривого запуска: -1500', do: { type: 'money', amount: -1500 } },
  { text: 'Игра попала в рекомендации: +1500', do: { type: 'money', amount: 1500 } },
  { text: 'Оплатил локализацию: -500', do: { type: 'money', amount: -500 } },
  { text: 'Выиграл геймджем: +1000', do: { type: 'money', amount: 1000 } },
  { text: 'Штраф за лутбоксы: -200', do: { type: 'money', amount: -200 } },
  { text: 'Заказал пиццу всей команде на кранч: -300', do: { type: 'money', amount: -300 } },
].map((c, i) => ({ id: 'c' + i, ...c }));

// «Раздача» (казна). Первая карточка - деньги.
export const CHEST = [
  { text: 'Бесплатные выходные принесли новых игроков: +1000', do: { type: 'money', amount: 1000 } },
  { text: 'Сезонная распродажа: +2000', do: { type: 'money', amount: 2000 } },
  { text: 'Донаты на стриме: каждый игрок даёт тебе по 200', do: { type: 'each', amount: 200 } },
  { text: 'Оплатил антивирус для сервера: -500', do: { type: 'money', amount: -500 } },
  { text: 'Возврат налога за инди-студию: +200', do: { type: 'money', amount: 200 } },
  { text: 'Купил новую видеокарту: -1000', do: { type: 'money', amount: -1000 } },
  { text: 'Карточки Steam продались: +450', do: { type: 'money', amount: 450 } },
  { text: 'Нашёл в столе старый ключ: карточка «Разбан»', do: { type: 'unjail' } },
  { text: 'Игру раздали бесплатно, но аудитория выросла: +100', do: { type: 'money', amount: 100 } },
  { text: 'Проспал дедлайн: получи бан', do: { type: 'jail' } },
  { text: 'Пора на «Релиз»: иди на старт', do: { type: 'move', to: 0 } },
  { text: 'Обновил серверы: заплати 250 за каждое DLC и 1000 за каждый ремастер', do: { type: 'repair', per: 250, max: 1000 } },
  { text: 'Подписчики на Patreon: +1000', do: { type: 'money', amount: 1000 } },
  { text: 'Заплатил композитору: -500', do: { type: 'money', amount: -500 } },
  { text: 'Получил премию «Игра года» от друзей: +250', do: { type: 'money', amount: 250 } },
  { text: 'Нашёл баг до релиза, сэкономил на патче: +500', do: { type: 'money', amount: 500 } },
].map((c, i) => ({ id: 'h' + i, ...c }));
