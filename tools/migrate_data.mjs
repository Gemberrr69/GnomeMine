// Копирует данные игроков (профили, аватарки, фон, витрина, друзья, активность, статистика матчей)
// с одного сервера на другой через /api/admin/sql (src/admin.js).
//   ADMIN_KEY=... node tools/migrate_data.mjs <откуда> <куда> [--dry]
//   пример: node tools/migrate_data.mjs https://gnome-mine.hurch.workers.dev https://51-170-250-0.sslip.io
// Комнаты и лобби не переносятся: они живут несколько часов и сами пропадают.
const [src, dst] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dry = process.argv.includes('--dry');
const KEY = process.env.ADMIN_KEY;
if (!src || !dst || !KEY) { console.log('ADMIN_KEY=... node tools/migrate_data.mjs <откуда> <куда> [--dry]'); process.exit(1); }

async function call(base, q, body) {
  for (let i = 0; ; i++) {
    const r = await fetch(`${base}/api/admin/sql?${q}`, { method: body ? 'POST' : 'GET', headers: { 'X-Admin-Key': KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.ok) return r.json();
    const t = await r.text();
    if (i >= 3) throw new Error(`${base} ${q}: ${r.status} ${t.slice(0, 200)}`);
    await new Promise((s) => setTimeout(s, 1000 * (i + 1)));
  }
}

for (const obj of ['acc', 'stats', 'monostats']) {
  const tables = await call(src, `obj=${obj}&op=tables`);
  const before = Object.fromEntries((await call(dst, `obj=${obj}&op=tables`)).map((t) => [t.name, t.count]));
  for (const { name, count } of tables) {
    process.stdout.write(`${obj}.${name}: ${count} строк (на новом было ${before[name] ?? 'нет таблицы'})`);
    if (dry || !count) { console.log(); continue; }
    if (before[name] === undefined) { console.log(' - пропуск: нет такой таблицы на новом сервере'); continue; }
    // строки с картинками крупные - берём понемногу
    const limit = /avatars|media/.test(name) ? 5 : 200;
    let after = 0, n = 0;
    for (;;) {
      const { rows, last } = await call(src, `obj=${obj}&op=dump&table=${name}&after=${after}&limit=${limit}`);
      if (!rows.length) break;
      await call(dst, `obj=${obj}&op=load&table=${name}`, { rows });
      n += rows.length; after = last;
    }
    const now = (await call(dst, `obj=${obj}&op=tables`)).find((t) => t.name === name).count;
    console.log(` -> перенесено ${n}, на новом теперь ${now}`);
  }
}
