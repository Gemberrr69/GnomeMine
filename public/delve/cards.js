// «Подземелья»: колода (общая для сервера и клиента).
export const GEMS = [1, 2, 3, 4, 5, 5, 7, 7, 9, 11, 11, 13, 14, 15, 17];
export const HAZARDS = ['spikes', 'rocks', 'snakes', 'ghost', 'fire'];
export const HAZ_COPIES = 3;
export const DIVES = 5;
export const HAZ_NAME = { spikes: 'Шипы', rocks: 'Обвал', snakes: 'Змеи', ghost: 'Призрак', fire: 'Огонь' };
export const ARTS = ['Кубок', 'Маска', 'Корона', 'Идол', 'Амулет'];
// первые 3 унесённых артефакта - по 5 монет, следующие - по 10
export const artValue = (claimedBefore) => (claimedBefore < 3 ? 5 : 10);
