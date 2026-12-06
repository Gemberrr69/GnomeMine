# Гномья шахта - браузерная версия

Онлайн-игра по механике настольной игры про гномов-золотоискателей и вредителей.
Cloudflare Workers + Durable Objects (комнаты на WebSocket), статика в `public/`.

## Запуск локально
    npm install
    npx wrangler dev        # http://localhost:8787

## Выложить на Cloudflare (бесплатный план подходит)
    npm install
    npx wrangler login      # откроется браузер, разрешить доступ
    npx wrangler deploy     # выдаст адрес https://gnome-mine.<ваш-поддомен>.workers.dev

## Структура
- public/shared/rules.js - правила: карты, проверка размещения, открытие целей
- src/game.js - ходы, раунды, раздача золота
- src/room.js - комната (Durable Object): вход по паролю / коду / ссылке, чат
- src/lobby.js - список открытых комнат
- public/app.js, cards.js, style.css - интерфейс и отрисовка карт
