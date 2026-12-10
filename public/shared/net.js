// Связь с комнатой на телефоне. После ухода в другое приложение, сна или смены режима
// сокет часто «висит» открытым, но мёртвым, а страница бывает выгружена и грузится заново,
// пока сеть ещё не проснулась. Поэтому: при возврате на вкладку подключаемся заново,
// молчащий сокет считаем мёртвым, а первый запрос к комнате повторяем.

// ws() - текущий сокет, active() - надо ли сейчас быть в комнате, reconnect() - подключиться заново
export function keepAlive({ ws, active, reconnect }) {
  const seen = new WeakMap(); // сокет -> время последнего сообщения (pong приходит каждые 20 с)
  const last = (w) => {
    if (!seen.has(w)) { seen.set(w, Date.now()); w.addEventListener('message', () => seen.set(w, Date.now())); }
    return seen.get(w);
  };
  let hiddenAt = 0;
  const check = (back) => {
    if (!active()) return;
    const w = ws();
    if (!w || w.readyState > 1) return reconnect();
    const quiet = Date.now() - last(w);
    if (w.readyState === 0 ? quiet > 10000 : back || quiet > 45000) reconnect();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    const away = hiddenAt && Date.now() - hiddenAt > 3000;
    hiddenAt = 0;
    check(away);
  });
  addEventListener('pageshow', (e) => { if (e.persisted) check(true); });
  addEventListener('online', () => check(true));
  addEventListener('focus', () => check(false));
  setInterval(() => { if (!document.hidden) check(false); }, 5000);
}

// fetch JSON с повторами: после выгрузки вкладки сеть просыпается не сразу
export async function getJSON(url, tries = 5) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return await r.json();
      if (i >= tries - 1) return await r.json();
    } catch (e) { if (i >= tries - 1) throw e; }
    await new Promise((res) => setTimeout(res, 600 * 2 ** i));
  }
}
