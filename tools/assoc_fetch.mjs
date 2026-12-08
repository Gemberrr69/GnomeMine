// Колода «Ассоциаций» из открытых коллекций (Wikimedia Commons, только public domain).
//   node tools/assoc_fetch.mjs cand    - скачать кандидатов в tools/assoc_raw/ и собрать листы для просмотра
//   node tools/assoc_fetch.mjs build   - из одобренных (tools/assoc_pick.json) собрать public/assoc/cards/*.webp и cards.json
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import sharp from 'sharp';

const UA = 'GingerGames-assoc-deck/1.0 (friends board game site)';
const RAW = new URL('./assoc_raw/', import.meta.url);
const OUT = new URL('../public/assoc/', import.meta.url);
const P = (u) => decodeURIComponent(u.pathname).replace(/^\/([A-Za-z]:)/, '$1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// запросы к Викискладу: сказочные и странные иллюстрации авторов, умерших 70+ лет назад
const QUERIES = [
  'Bilibin illustration fairy tale', 'Ivan Bilibin', 'Arthur Rackham illustration', 'Arthur Rackham fairy',
  'Harry Clarke illustration', 'Grandville Un autre monde', 'Grandville Metamorphoses du jour', 'Grandville Scenes de la vie privee animaux',
  'Odilon Redon lithograph', 'Odilon Redon', 'Hieronymus Bosch', 'Pieter Bruegel', 'Gustave Dore illustration',
  'John Tenniel Alice', 'William Blake illustration', 'Kuniyoshi', 'Hokusai yokai', 'Ernst Haeckel Kunstformen',
  'Heinrich Kley drawing', 'John Bauer troll', 'Theodor Kittelsen', 'Sidney Sime', 'Viktor Vasnetsov',
  'Louis Wain cat', 'Gustave Moreau', 'Arnold Bocklin', 'Walter Crane illustration', 'Aubrey Beardsley',
  'Jean-Ignace-Isidore Gerard Grandville', 'Hans Christian Andersen illustration 1900', 'Grimm fairy tales illustration 1900',
  'Kawanabe Kyosai', 'Utagawa Kuniyoshi cat', 'Albrecht Durer engraving', 'Jacques Callot', 'Francisco Goya Caprichos',
];
const PER = 40;

async function api(params) {
  const u = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', ...params });
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u, { headers: { 'User-Agent': UA } });
    if (r.ok) return r.json();
    await sleep(1500 * (i + 1));
  }
  throw new Error('api ' + u);
}
const strip = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const isPD = (m) => /public domain|^pd|cc0/i.test(m.LicenseShortName?.value || '') && !/no known copyright/i.test(m.LicenseShortName?.value || '');

async function cand() {
  mkdirSync(RAW, { recursive: true });
  const meta = existsSync(new URL('meta.json', RAW)) ? JSON.parse(readFileSync(new URL('meta.json', RAW), 'utf8')) : {};
  for (const q of QUERIES) {
    const d = await api({ action: 'query', generator: 'search', gsrsearch: q + ' filetype:bitmap', gsrnamespace: '6', gsrlimit: String(PER), prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: '520' });
    const pages = Object.values(d.query?.pages || {});
    let n = 0;
    for (const pg of pages) {
      const ii = pg.imageinfo?.[0]; if (!ii) continue;
      const m = ii.extmetadata || {};
      if (!isPD(m) || ii.width < 500 || ii.height < 500) continue;
      const key = String(pg.pageid);
      if (meta[key]) continue;
      const ar = ii.height / ii.width; if (ar < 0.6 || ar > 2.2) continue; // слишком узкие полосы не режем
      try {
        const r = await fetch(ii.thumburl, { headers: { 'User-Agent': UA } });
        if (!r.ok) continue;
        writeFileSync(new URL(key + '.jpg', RAW), Buffer.from(await r.arrayBuffer()));
      } catch { continue; }
      meta[key] = { title: pg.title.replace(/^File:/, ''), author: strip(m.Artist?.value) || '?', license: m.LicenseShortName?.value, source: ii.descriptionurl, q };
      n++;
      await sleep(120);
    }
    console.log(q, '+', n);
    writeFileSync(new URL('meta.json', RAW), JSON.stringify(meta, null, 1));
  }
  await sheets(meta);
}

// листы просмотра: 30 картинок (обрезка 2:3) с номерами
async function sheets(meta) {
  const ids = Object.keys(meta).filter((k) => existsSync(new URL(k + '.jpg', RAW)));
  const dir = new URL('sheets/', RAW); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
  const W = 160, H = 240, C = 6, R = 5;
  const index = [];
  for (let s = 0; s * C * R < ids.length; s++) {
    const part = ids.slice(s * C * R, (s + 1) * C * R);
    const comps = [];
    for (let i = 0; i < part.length; i++) {
      const buf = await sharp(P(new URL(part[i] + '.jpg', RAW))).resize(W, H, { fit: 'cover', position: 'attention' }).toBuffer().catch(() => null);
      if (!buf) continue;
      const x = (i % C) * (W + 6), y = Math.floor(i / C) * (H + 26);
      comps.push({ input: buf, left: x, top: y + 22 });
      comps.push({ input: Buffer.from(`<svg width="${W}" height="22"><text x="2" y="17" font-size="17" font-family="Arial" font-weight="bold" fill="#000">${s}-${i}</text></svg>`), left: x, top: y });
      index.push([`${s}-${i}`, part[i]]);
    }
    await sharp({ create: { width: C * (W + 6), height: R * (H + 26), channels: 3, background: '#fff' } }).composite(comps).jpeg({ quality: 70 }).toFile(P(new URL(`s${String(s).padStart(2, '0')}.jpg`, dir)));
  }
  writeFileSync(new URL('index.json', dir), JSON.stringify(Object.fromEntries(index)));
  console.log('листов', Math.ceil(ids.length / (C * R)), 'кандидатов', ids.length);
}

async function build() {
  const meta = JSON.parse(readFileSync(new URL('meta.json', RAW), 'utf8'));
  const pick = JSON.parse(readFileSync(new URL('./assoc_pick.json', import.meta.url), 'utf8')); // [pageid, ...]
  rmSync(new URL('cards/', OUT), { recursive: true, force: true }); mkdirSync(new URL('cards/', OUT), { recursive: true });
  const cards = [];
  for (const key of pick) {
    const m = meta[key]; if (!m) throw new Error('нет ' + key);
    const id = cards.length + 1, file = `cards/${String(id).padStart(3, '0')}.webp`;
    let q = 72, w = 500, buf;
    do { buf = await sharp(P(new URL(key + '.jpg', RAW))).resize(w, w * 1.5, { fit: 'cover', position: 'attention' }).webp({ quality: q }).toBuffer(); if (q > 30) q -= 6; else w -= 20; } while (buf.length > 80 * 1024 && w >= 400);
    writeFileSync(new URL(file, OUT), buf);
    cards.push({ id, file, author: m.author, title: m.title.replace(/\.[a-z]+$/i, ''), source: m.source, license: m.license });
  }
  writeFileSync(new URL('cards.json', OUT), JSON.stringify(cards, null, 1));
  writeFileSync(new URL('../src/assoc/deck.js', import.meta.url), `// создаётся tools/assoc_fetch.mjs build
export const DECK_SIZE = ${cards.length};
`);
  console.log('карт', cards.length);
}

const cmd = process.argv[2];
if (cmd === 'cand') await cand(); else if (cmd === 'sheets') await sheets(JSON.parse(readFileSync(new URL('meta.json', RAW), 'utf8'))); else if (cmd === 'build') await build();
else console.log('cand | sheets | build');
