// Набор «Жуки» для Monochrome: фото насекомых на белом фоне с Викисклада (свободные лицензии, с указанием автора).
//   node tools/bugs_fetch.mjs cand   - скачать кандидатов в tools/bugs_raw/ и листы для просмотра
//   node tools/bugs_fetch.mjs build  - из tools/bugs_pick.json собрать public/mono/bugs/NN.webp и public/mono/bugs.json
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import sharp from 'sharp';

const UA = 'GingerGames-bugs-deck/1.0 (friends board game site)';
const RAW = new URL('./bugs_raw/', import.meta.url);
const OUT = new URL('../public/mono/', import.meta.url);
const P = (u) => decodeURIComponent(u.pathname).replace(/^\/([A-Za-z]:)/, '$1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// категория -> сколько взять кандидатов
const CATS = {
  'Coccinellidae on white background': 25, 'Harmonia axyridis on white background': 10, 'Heteroptera on white background': 45,
  'Orthoptera on white background': 40, 'Blattodea on white background': 22, 'Mantodea on white background': 19,
  'Coleoptera on white background': 90, 'Hymenoptera on white background': 40, 'Hemiptera on white background': 30,
};
const SEARCH = ['Armadillidium white background', 'woodlouse white background', 'Oniscidea white background', 'flea white background', 'Cimex lectularius white background', 'Pulex irritans'];

async function api(params) {
  const u = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', ...params });
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u, { headers: { 'User-Agent': UA } });
    if (r.ok) return r.json();
    await sleep(5000 * (i + 1));
  }
  throw new Error('api ' + u);
}
const strip = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
// свободные лицензии без запрета на изменение и без «только некоммерческое»
const okLicense = (m) => { const l = m.LicenseShortName?.value || ''; return /public domain|^pd|cc0|cc[ -]by/i.test(l) && !/nc|nd/i.test(l.replace(/^cc[ -]by(-sa)?/i, '')) && !/no known copyright/i.test(l); };

async function take(pages, meta, q, limit) {
  let n = 0;
  for (const pg of pages) {
    if (n >= limit) break;
    const ii = pg.imageinfo?.[0]; if (!ii) continue;
    const m = ii.extmetadata || {};
    if (!okLicense(m) || ii.width < 400 || ii.height < 300) continue;
    const key = String(pg.pageid);
    if (meta[key]) continue;
    try {
      const r = await fetch(ii.thumburl, { headers: { 'User-Agent': UA } });
      if (!r.ok) continue;
      writeFileSync(new URL(key + '.jpg', RAW), Buffer.from(await r.arrayBuffer()));
    } catch { continue; }
    meta[key] = { title: pg.title.replace(/^File:/, ''), author: strip(m.Artist?.value) || '?', license: m.LicenseShortName?.value, source: ii.descriptionurl, q };
    n++;
    await sleep(100);
  }
  return n;
}

// группы: каждая карточка - своё семейство/вид, чтобы жуки не повторялись; ищем сначала вид сбоку
const GROUPS = {
  mantis: 'Mantodea', stick: 'Phasmatodea', leaf: 'Phyllium', rhino: 'Dynastinae', stag: 'Lucanus cervus', ladybird: 'Coccinella septempunctata',
  woodlouse: 'Armadillidium', grasshopper: 'Caelifera', roach: 'Blattodea', shield: 'Pentatomidae', bedbug: 'Cimex lectularius', ant: 'Formicidae',
  wasp: 'Vespula', bumblebee: 'Bombus', honeybee: 'Apis mellifera', fly: 'Musca domestica', mosquito: 'Culicidae', dragonfly: 'Anisoptera',
  damselfly: 'Zygoptera', butterfly: 'Papilionoidea', moth: 'Sphingidae', caterpillar: 'caterpillar', cicada: 'Cicadidae', earwig: 'Forficula',
  weevil: 'Curculionidae', longhorn: 'Cerambycidae', firefly: 'Lampyridae', carabus: 'Carabus', dung: 'Geotrupes', jewel: 'Buprestidae',
  strider: 'Gerridae', termite: 'Termite', flea: 'Siphonaptera', silverfish: 'Lepisma', centipede: 'Chilopoda', millipede: 'Diplopoda',
  spider: 'Araneae', scorpion: 'Scorpiones', tick: 'Ixodes', harvestman: 'Opiliones', lacewing: 'Chrysopidae', mayfly: 'Ephemeroptera',
  antlion: 'Myrmeleontidae', cranefly: 'Tipulidae', hoverfly: 'Syrphidae', cockchafer: 'Melolontha', goliath: 'Goliathus', treehopper: 'Membracidae',
  molecricket: 'Gryllotalpa', assassin: 'Reduviidae', scorpionfly: 'Panorpa', velvetant: 'Mutillidae', tiger: 'Cicindela', oilbeetle: 'Meloe',
  hercules: 'Dynastes hercules', giraffe: 'Trachelophorus giraffa', lanternfly: 'Fulgoridae', springtail: 'Collembola', aphid: 'Aphididae',
  louse: 'Pediculus', horsefly: 'Tabanidae', sawfly: 'Tenthredinidae', snakefly: 'Raphidioptera', caddisfly: 'Trichoptera', thrips: 'Thysanoptera',
  froghopper: 'Cercopidae', stick2: 'Carausius morosus', stick3: 'Extatosoma tiaratum', ant2: 'Camponotus', ant3: 'Formica rufa', fly2: 'Calliphora', fly3: 'Lucilia', butterfly2: 'Vanessa atalanta', butterfly3: 'Papilio machaon', waterbeetle: 'Dytiscus', rovebeetle: 'Staphylinidae', cricket: 'Gryllus', katydid: 'Tettigoniidae',
};
async function cand2() {
  mkdirSync(RAW, { recursive: true });
  const metaF = new URL('meta.json', RAW);
  const meta = process.argv[3] === 'fresh' || !existsSync(metaF) ? {} : JSON.parse(readFileSync(metaF, 'utf8'));
  const done = new Set(Object.values(meta).map((m) => m.q));
  const ii = { prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: '360' };
  for (const [g, taxon] of Object.entries(GROUPS)) {
    if (done.has(g)) continue;
    let n = 0;
    for (const q of [taxon + ' lateral white background', taxon + ' side white background', taxon + ' white background']) {
      if (n >= 6) break;
      const d = await api({ action: 'query', generator: 'search', gsrsearch: q + ' filetype:bitmap', gsrnamespace: '6', gsrlimit: '12', ...ii });
      const pages = Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index);
      n += await take(pages, meta, g, 6 - n);
      await sleep(1500);
    }
    console.log(g, n);
    writeFileSync(new URL('meta.json', RAW), JSON.stringify(meta, null, 1));
  }
  await sheets(meta);
}

async function cand() {
  mkdirSync(RAW, { recursive: true });
  const metaF = new URL('meta.json', RAW);
  const meta = existsSync(metaF) ? JSON.parse(readFileSync(metaF, 'utf8')) : {};
  const ii = { prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: '360' };
  for (const [c, lim] of Object.entries(CATS)) {
    const d = await api({ action: 'query', generator: 'categorymembers', gcmtitle: 'Category:' + c, gcmtype: 'file', gcmlimit: '200', ...ii });
    const pages = Object.values(d.query?.pages || {}).sort(() => Math.random() - 0.5);
    console.log(c, '+', await take(pages, meta, c, lim));
    writeFileSync(metaF, JSON.stringify(meta, null, 1));
  }
  for (const q of SEARCH) {
    const d = await api({ action: 'query', generator: 'search', gsrsearch: q + ' filetype:bitmap', gsrnamespace: '6', gsrlimit: '20', ...ii });
    console.log(q, '+', await take(Object.values(d.query?.pages || {}), meta, q, 8));
    writeFileSync(metaF, JSON.stringify(meta, null, 1));
  }
  await sheets(meta);
}

// листы просмотра по 30 картинок с номерами (номер = позиция в index.json)
async function sheets(meta) {
  const ids = Object.keys(meta).filter((k) => existsSync(new URL(k + '.jpg', RAW)));
  const dir = new URL('sheets/', RAW); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
  const W = 180, C = 6, R = 5;
  for (let s = 0; s * C * R < ids.length; s++) {
    const part = ids.slice(s * C * R, (s + 1) * C * R);
    const comps = [];
    for (let i = 0; i < part.length; i++) {
      const buf = await sharp(P(new URL(part[i] + '.jpg', RAW))).resize(W, W, { fit: 'contain', background: '#fff' }).toBuffer().catch(() => null);
      if (!buf) continue;
      const x = (i % C) * (W + 6), y = Math.floor(i / C) * (W + 26);
      comps.push({ input: buf, left: x, top: y + 22 });
      const n = s * C * R + i;
      comps.push({ input: Buffer.from(`<svg width="${W}" height="22"><rect width="${W}" height="22" fill="#000"/><text x="4" y="16" font-size="16" font-family="sans-serif" fill="#ff0">${n} ${meta[part[i]].q}</text></svg>`), left: x, top: y });
    }
    await sharp({ create: { width: C * (W + 6), height: R * (W + 26), channels: 3, background: '#888' } }).composite(comps).jpeg({ quality: 80 }).toFile(P(new URL(`sheet${s}.jpg`, dir)));
  }
  writeFileSync(new URL('index.json', RAW), JSON.stringify(ids));
  console.log('кандидатов', ids.length);
}

// сборка: tools/bugs_pick.json = [[номер кандидата, имя], ...] ровно 49
async function build() {
  const meta = JSON.parse(readFileSync(new URL('meta.json', RAW), 'utf8'));
  const index = JSON.parse(readFileSync(new URL('index.json', RAW), 'utf8'));
  const pick = JSON.parse(readFileSync(new URL('./bugs_pick.json', import.meta.url), 'utf8'));
  const dir = new URL('bugs/', OUT); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
  const list = [];
  for (const [i, [n, name]] of pick.entries()) {
    const key = index[n], m = meta[key];
    // обрезать белые поля, вписать жука в квадрат с небольшим отступом
    const trimmed = await sharp(P(new URL(key + '.jpg', RAW))).flatten({ background: '#fff' }).trim({ threshold: 18 }).toBuffer();
    await sharp(trimmed).resize(200, 200, { fit: 'contain', background: '#fff' }).extend({ top: 14, bottom: 14, left: 14, right: 14, background: '#fff' }).webp({ quality: 78 }).toFile(P(new URL(String(i).padStart(2, '0') + '.webp', dir)));
    list.push({ id: i, name, author: m.author, license: m.license, source: m.source });
  }
  writeFileSync(new URL('bugs.json', OUT), JSON.stringify(list, null, 1));
  writeFileSync(new URL('bugnames.js', OUT), '// создан tools/bugs_fetch.mjs build: имена жуков по номерам карточек' + String.fromCharCode(10) + 'export const BUGS = ' + JSON.stringify(list.map((x) => x.name)) + ';' + String.fromCharCode(10));
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  writeFileSync(new URL('bugs.html', OUT), `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Жуки: авторы фото</title><style>body{font:15px/1.4 sans-serif;max-width:720px;margin:20px auto;padding:0 12px;background:#fff;color:#111}li{margin:6px 0;display:flex;gap:10px;align-items:center}img{width:56px;height:56px}small{color:#666}</style></head><body><h1>Набор «Жуки»: авторы фото</h1><p>Фото с Викисклада (Wikimedia Commons), свободные лицензии. Фото обрезаны и уменьшены, имена придуманы.</p><ul>${list.map((x) => `<li><img src="bugs/${String(x.id).padStart(2, '0')}.webp" alt=""><span><b>${esc(x.name)}</b><br><small>${esc(x.author)} · ${esc(x.license)} · <a href="${esc(x.source)}">источник</a></small></span></li>`).join('')}</ul><p><a href="/mono">← в игру</a></p></body></html>`);
  console.log('собрано', list.length);
}

const cmd = process.argv[2];
if (cmd === 'cand') await cand(); else if (cmd === 'cand2') await cand2(); else if (cmd === 'build') await build(); else console.log('cand | build');
