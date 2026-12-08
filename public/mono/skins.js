// Наборы карточек Monochrome: «Тушь» (рисованные портреты) и «Жуки» (фото с Викисклада с именами).
import { SUSPECTS } from './suspects.js';
import { BUGS } from './bugnames.js';
import { portraitSvg } from './portrait.js';

export const SKINS = [['ink', 'Тушь'], ['bugs', 'Жуки']];
export const SKIN_IDS = SKINS.map(([k]) => k);
export const cardName = (skin, id) => (skin === 'bugs' ? BUGS : SUSPECTS)[id] ?? '?';
// картинка карточки (crop - крупнее, для поля)
export function face(skin, id, cls = '', crop = false) {
  if (skin === 'bugs' && id != null) return `<img class="pt bug ${cls}${crop ? ' crop' : ''}" src="/mono/bugs/${String(id).padStart(2, '0')}.webp" alt="" draggable="false">`;
  return portraitSvg(id, cls, crop);
}
