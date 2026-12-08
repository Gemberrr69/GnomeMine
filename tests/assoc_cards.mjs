// Проверка колоды «Ассоциаций»: node tests/assoc_cards.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import sharp from 'sharp';

const dir = new URL('../public/assoc/', import.meta.url);
const cards = JSON.parse(readFileSync(new URL('cards.json', dir), 'utf8'));
assert.ok(cards.length >= 120, `карт ${cards.length}, нужно >= 120`);
cards.forEach((c, i) => assert.equal(c.id, i + 1, `id по порядку: ${c.id}`));
for (const c of cards) {
  const f = new URL(c.file, dir);
  assert.ok(existsSync(f), `нет файла ${c.file}`);
  assert.ok(statSync(f).size <= 80 * 1024, `${c.file} больше 80 КБ`);
  const m = await sharp(f.pathname.slice(process.platform === 'win32' ? 1 : 0)).metadata();
  assert.ok(m.width >= 400 && m.width <= 600, `${c.file} ширина ${m.width}`);
  const r = m.height / m.width;
  assert.ok(r >= 1.45 && r <= 1.55, `${c.file} пропорции ${r}`);
  for (const k of ['author', 'source', 'license']) assert.ok(c[k], `${c.file}: пусто ${k}`);
}
console.log(`ok: ${cards.length} карт`);
