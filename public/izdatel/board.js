// «Издатель»: поле, жанры и колоды карточек (общие для сервера и браузера).
// Названия игр настоящие (решение автора), рисунки клеток свои (icons.js).

export const GROUPS = {
  indie:    { name: 'Инди',      color: '#8a6a4a', up: 50,  cells: [1, 3] },
  rogue:    { name: 'Рогалики',  color: '#5fa8c9', up: 50,  cells: [6, 8, 9] },
  cozy:     { name: 'Уютные',    color: '#c45fa0', up: 100, cells: [11, 13, 14] },
  horror:   { name: 'Хорроры',   color: '#e08a2e', up: 100, cells: [16, 18, 19] },
  survival: { name: 'Выживание', color: '#cc3b34', up: 150, cells: [21, 23, 24] },
  souls:    { name: 'Соулсы',    color: '#d9c23a', up: 150, cells: [26, 27, 29] },
  shooter:  { name: 'Шутеры',    color: '#3f9a52', up: 200, cells: [31, 32] },
  valve:    { name: 'Valve',     color: '#2f55b5', up: 200, cells: [36, 38, 39] },
};

const G = (name, group, price) => {
  const b = Math.max(2, Math.round(price / 12));
  return { kind: 'game', name, group, price, up: GROUPS[group].up, rent: [b, 5 * b, 14 * b, 35 * b, 50 * b] };
};
const S = (name) => ({ kind: 'store', name, price: 200 });
const U = (name) => ({ kind: 'service', name, price: 150 });

const CELLS = [
  { kind: 'start', name: 'Релиз' },
  G('The Binding of Isaac', 'indie', 60),
  { kind: 'chest', name: 'Раздача' },
  G('Stardew Valley', 'indie', 60),
  { kind: 'tax', name: 'Подписка', tax: 200 },
  S('Steam'),
  G('Hades', 'rogue', 100),
  { kind: 'chance', name: 'Патч' },
  G('Slay the Spire', 'rogue', 100),
  G('Dead Cells', 'rogue', 120),
  { kind: 'jail', name: 'Бан' },
  G('Slime Rancher 2', 'cozy', 140),
  U('Discord'),
  G('Terraria', 'cozy', 140),
  G('Cult of the Lamb', 'cozy', 160),
  S('Epic Games Store'),
  G('Phasmophobia', 'horror', 180),
  { kind: 'chest', name: 'Раздача' },
  G('Lethal Company', 'horror', 180),
  G('Dead by Daylight', 'horror', 200),
  { kind: 'free', name: 'Распродажа' },
  G('Rust', 'survival', 220),
  { kind: 'chance', name: 'Патч' },
  G('Valheim', 'survival', 220),
  G("Don't Starve Together", 'survival', 240),
  S('GOG'),
  G('Elden Ring', 'souls', 260),
  G('Dark Souls III', 'souls', 260),
  U('Twitch'),
  G('Sekiro', 'souls', 280),
  { kind: 'gotojail', name: 'Получи бан' },
  G('Apex Legends', 'shooter', 300),
  G('PUBG', 'shooter', 320),
  { kind: 'chest', name: 'Раздача' },
  { kind: 'chance', name: 'Патч' },
  S('itch.io'),
  G('Counter-Strike 2', 'valve', 350),
  { kind: 'tax', name: 'Лутбоксы', tax: 100 },
  G('Dota 2', 'valve', 380),
  G('Deadlock', 'valve', 400),
];
export const BOARD = CELLS.map((c, i) => ({ i, ...c }));
export const JAIL = 10;
export const STORE_RENT = [0, 25, 50, 100, 200];
export const LEVEL_NAME = ['', 'DLC 1', 'DLC 2', 'DLC 3', 'Ремастер'];

// «Патч» (шанс). Первая карточка - деньги (на неё опираются тесты).
export const CHANCE = [
  { text: 'Хотфикс вышел вовремя. Игроки довольны: +50', do: { type: 'money', amount: 50 } },
  { text: 'Срочный релиз: иди на «Релиз»', do: { type: 'move', to: 0 } },
  { text: 'Едешь на выставку к Valve: иди на Deadlock', do: { type: 'move', to: 39 } },
  { text: 'Обзор от стримера: иди на Twitch', do: { type: 'move', to: 28 } },
  { text: 'Подписал эксклюзив: иди в Epic Games Store', do: { type: 'move', to: 15 } },
  { text: 'Переезд на новый движок: иди на Elden Ring', do: { type: 'move', to: 26 } },
  { text: 'Откатили патч: вернись на 3 клетки', do: { type: 'moveBy', n: -3 } },
  { text: 'Нашли читы в твоей игре: получи бан', do: { type: 'jail' } },
  { text: 'Модератор простил: карточка «Разбан»', do: { type: 'unjail' } },
  { text: 'Сломался сервер: заплати 15 за каждое DLC и 60 за каждый ремастер', do: { type: 'repair', per: 15, max: 60 } },
  { text: 'Рефанды после кривого запуска: -150', do: { type: 'money', amount: -150 } },
  { text: 'Игра попала в рекомендации: +150', do: { type: 'money', amount: 150 } },
  { text: 'Оплатил локализацию: -50', do: { type: 'money', amount: -50 } },
  { text: 'Выиграл геймджем: +100', do: { type: 'money', amount: 100 } },
  { text: 'Штраф за лутбоксы: -20', do: { type: 'money', amount: -20 } },
  { text: 'Взял инди-грант: иди на The Binding of Isaac', do: { type: 'move', to: 1 } },
].map((c, i) => ({ id: 'c' + i, ...c }));

// «Раздача» (казна). Первая карточка - деньги.
export const CHEST = [
  { text: 'Бесплатные выходные принесли новых игроков: +100', do: { type: 'money', amount: 100 } },
  { text: 'Сезонная распродажа: +200', do: { type: 'money', amount: 200 } },
  { text: 'Донаты на стриме: каждый игрок даёт тебе по 20', do: { type: 'each', amount: 20 } },
  { text: 'Оплатил антивирус для сервера: -50', do: { type: 'money', amount: -50 } },
  { text: 'Возврат налога за инди-студию: +20', do: { type: 'money', amount: 20 } },
  { text: 'Купил новую видеокарту: -100', do: { type: 'money', amount: -100 } },
  { text: 'Карточки Steam продались: +45', do: { type: 'money', amount: 45 } },
  { text: 'Нашёл в столе старый ключ: карточка «Разбан»', do: { type: 'unjail' } },
  { text: 'Игру раздали бесплатно, но аудитория выросла: +10', do: { type: 'money', amount: 10 } },
  { text: 'Проспал дедлайн: получи бан', do: { type: 'jail' } },
  { text: 'Пора на «Релиз»: иди на старт', do: { type: 'move', to: 0 } },
  { text: 'Обновил серверы: заплати 25 за каждое DLC и 100 за каждый ремастер', do: { type: 'repair', per: 25, max: 100 } },
  { text: 'Подписчики на Patreon: +100', do: { type: 'money', amount: 100 } },
  { text: 'Заплатил композитору: -50', do: { type: 'money', amount: -50 } },
  { text: 'Получил премию «Игра года» от друзей: +25', do: { type: 'money', amount: 25 } },
  { text: 'Нашёл баг до релиза, сэкономил на патче: +50', do: { type: 'money', amount: 50 } },
].map((c, i) => ({ id: 'h' + i, ...c }));
