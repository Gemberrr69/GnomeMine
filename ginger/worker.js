// Новый адрес сайта: все запросы (страницы, API, WebSocket) уходят в основной воркер gnome-mine.
export default {
  fetch(req, env) { return env.MAIN.fetch(req); },
};
