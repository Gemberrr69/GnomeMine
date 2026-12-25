// Выдать или забрать права администратора: ADMIN_KEY=... node tools/set_admin.mjs <адрес сайта> <логин> [off]
const [site, login, off] = process.argv.slice(2);
if (!site || !login || !process.env.ADMIN_KEY) { console.error('ADMIN_KEY=... node tools/set_admin.mjs <адрес> <логин> [off]'); process.exit(1); }
const r = await fetch(`${site}/api/admin/sql?obj=acc&op=admin&login=${encodeURIComponent(login)}&on=${off === 'off' ? 0 : 1}`, { method: 'POST', headers: { 'X-Admin-Key': process.env.ADMIN_KEY } });
console.log(r.status, await r.text());
