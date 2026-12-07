// Общие определения «Шлюза» (сервер и браузер)
export const SIZE = 5, C = 2; // центр (2,2)
export const ACTIONS = ['look', 'move', 'push', 'control'];
export const ACT_NAME = { look: 'Подглядеть', move: 'Шаг', push: 'Толкнуть', control: 'Сдвиг' };
export const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
export const DIR_NAME = { N: 'вверх', E: 'вправо', S: 'вниз', W: 'влево' };

// типы отсеков: цвет - green безопасные, yellow мешают, red смертельные, blue особые
export const TILES = {
  CENTER:  { name: 'Пост', color: 'blue', text: 'Отсюда все начинают. Здесь толкаться нельзя.' },
  EXIT:    { name: 'Шлюз', color: 'blue', text: 'Выход. Зайдите все и сдвиньте его за край комплекса.' },
  EMPTY:   { name: 'Коридор', color: 'green', text: 'Ничего не происходит.', count: 6 },
  VISION:  { name: 'Перископ', color: 'green', text: 'Войдя, можно тайно посмотреть любой закрытый отсек.', count: 2 },
  TWIN:    { name: 'Лифт', color: 'green', text: 'Если второй лифт открыт - сразу увозит в него.', count: 2 },
  DARK:    { name: 'Без света', color: 'yellow', text: 'Отсюда нельзя подглядывать.', count: 2 },
  COLD:    { name: 'Морозилка', color: 'yellow', text: 'Кто здесь при планировании - выбирает только 1 действие.', count: 2 },
  FLOOD:   { name: 'Затоплен', color: 'yellow', text: 'Войти нельзя: кто пытается - остаётся на месте.', count: 2 },
  PRISON:  { name: 'Клетка', color: 'yellow', text: 'Чтобы выйти, нужно потратить один шаг.', count: 2 },
  ILLUSION:{ name: 'Мираж', color: 'yellow', text: 'Меняется местами со случайным закрытым отсеком - ты оказываешься в нём.', count: 1 },
  KEY:     { name: 'Пульт', color: 'blue', text: 'Кооператив: пока сюда никто не зашёл, шлюз заперт.', count: 0 },
  ACID:    { name: 'Газ', color: 'red', text: 'Смерть сразу.', count: 2 },
  SPIKES:  { name: 'Пресс', color: 'red', text: 'Смерть, если не выйти до конца следующего раунда.', count: 2 },
};
export const DEADLY = ['ACID', 'SPIKES'];
