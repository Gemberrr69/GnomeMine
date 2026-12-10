// Перенос данных между серверами (Cloudflare -> Oracle): выгрузка и загрузка таблиц SQLite объекта.
// Доступ только с ключом env.ADMIN_KEY (заголовок X-Admin-Key), без ключа на сервере адреса нет (404).
// ?op=tables - таблицы и число строк; ?op=dump&table=T&after=ROWID&limit=N - строки по rowid;
// POST ?op=load&table=T {rows} - вставить строки (INSERT OR REPLACE). BLOB идут как {$b: base64}.

const b64 = (buf) => {
  const u8 = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function adminAllowed(req, env) {
  return !!env.ADMIN_KEY && req.headers.get('X-Admin-Key') === env.ADMIN_KEY;
}

export async function adminSql(sql, req) {
  const url = new URL(req.url), op = url.searchParams.get('op');
  const tables = sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE '__miniflare%'").toArray().map((r) => r.name);
  if (op === 'tables') return Response.json(tables.map((name) => ({ name, count: sql.exec(`SELECT COUNT(*) AS n FROM "${name}"`).one().n })));
  const t = url.searchParams.get('table');
  if (!tables.includes(t)) return new Response('no table', { status: 400 });
  if (op === 'dump') {
    const after = Number(url.searchParams.get('after') || 0), limit = Math.min(500, Number(url.searchParams.get('limit') || 100));
    const rows = sql.exec(`SELECT rowid AS _rowid, * FROM "${t}" WHERE rowid > ? ORDER BY rowid LIMIT ?`, after, limit).toArray()
      .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof ArrayBuffer ? { $b: b64(v) } : v])));
    return Response.json({ rows, last: rows.length ? rows[rows.length - 1]._rowid : after });
  }
  if (op === 'load' && req.method === 'POST') {
    const { rows } = await req.json();
    for (const r of rows) {
      const cols = Object.keys(r).filter((k) => k !== '_rowid');
      const vals = cols.map((k) => (r[k] && typeof r[k] === 'object' && r[k].$b !== undefined ? unb64(r[k].$b) : r[k]));
      sql.exec(`INSERT OR REPLACE INTO "${t}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...vals);
    }
    return Response.json({ ok: true, n: rows.length });
  }
  return new Response('bad op', { status: 400 });
}
