#!/usr/bin/env bash
# Caddy: /api/* -> wrangler dev (127.0.0.1:8787), остальное - статика /srv/ginger/public.
# Выкладка сайта на сервер Oracle (см. CLAUDE.md, раздел «Выкладка»).
#   bash tools/oracle_deploy.sh            - выложить закоммиченный HEAD
#   bash tools/oracle_deploy.sh --setup    - первый раз: ещё и служба systemd + Caddy
# Сайт берётся из закоммиченного HEAD (git archive), не из рабочей папки.
# Данные (комнаты, аккаунты, статистика) лежат на сервере в ~/ginger/data и переживают выкладки.
set -euo pipefail

HOST="${ORACLE_HOST:-51.170.250.0}"
KEY="${ORACLE_KEY:-$HOME/.ssh/ginger_oracle}"
DOMAIN="${ORACLE_DOMAIN:-51-170-250-0.sslip.io}"
SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=accept-new "ubuntu@$HOST")

cd "$(dirname "$0")/.."
SHA=$(git rev-parse --short HEAD)
echo "Выкладываю $SHA на $HOST ($DOMAIN)..."

git archive --format=tar.gz HEAD | "${SSH[@]}" "set -e
  mkdir -p ~/ginger/data ~/ginger/new
  rm -rf ~/ginger/new && mkdir -p ~/ginger/new
  tar -xzf - -C ~/ginger/new
  if [ -d ~/ginger/site/node_modules ] && cmp -s ~/ginger/site/package-lock.json ~/ginger/new/package-lock.json; then
    mv ~/ginger/site/node_modules ~/ginger/new/
  else
    (cd ~/ginger/new && npm ci --no-audit --no-fund --loglevel=error)
  fi
  rm -rf ~/ginger/old && { [ -d ~/ginger/site ] && mv ~/ginger/site ~/ginger/old || true; }
  mv ~/ginger/new ~/ginger/site
  [ -f ~/ginger/.dev.vars ] && cp ~/ginger/.dev.vars ~/ginger/site/.dev.vars
  echo $SHA > ~/ginger/site/VERSION
  # статику отдаёт сам Caddy из /srv/ginger/public (быстрее, чем через wrangler dev)
  sudo rm -rf /srv/ginger/public.new && sudo mkdir -p /srv/ginger && sudo cp -r ~/ginger/site/public /srv/ginger/public.new
  sudo rm -rf /srv/ginger/public.old && { [ -d /srv/ginger/public ] && sudo mv /srv/ginger/public /srv/ginger/public.old || true; }
  sudo mv /srv/ginger/public.new /srv/ginger/public && sudo rm -rf /srv/ginger/public.old"

if [[ "${1:-}" == "--setup" ]]; then
  "${SSH[@]}" "set -e
  sudo tee /etc/systemd/system/ginger.service >/dev/null <<'UNIT'
[Unit]
Description=Ginger Games (wrangler dev / workerd)
After=network-online.target

[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/ginger/site
Environment=WRANGLER_SEND_METRICS=false
Environment=NODE_OPTIONS=--max-old-space-size=384
ExecStart=/usr/bin/npx wrangler dev --ip 127.0.0.1 --port 8787 --persist-to /home/ubuntu/ginger/data --local --show-interactive-dev-session=false
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
  sudo tee /etc/caddy/Caddyfile >/dev/null <<CADDY
$DOMAIN {
  encode zstd gzip
  # API и WebSocket - в воркер
  handle /api/* {
    reverse_proxy 127.0.0.1:8787 {
      header_up CF-Connecting-IP {remote_host}
    }
  }
  # остальное - статика из public/ (как assets у Cloudflare: /mono -> mono.html)
  handle {
    root * /srv/ginger/public
    @media path *.webp *.png *.jpg *.gif *.svg *.ogg *.mp3 *.woff2
    header @media Cache-Control \"public, max-age=86400\"
    # код и страницы - всегда проверять (иначе браузер ПК часами держит старую версию игры после выкладки)
    @code not path *.webp *.png *.jpg *.gif *.svg *.ogg *.mp3 *.woff2
    header @code Cache-Control \"no-cache\"
    header -Server
    try_files {path}.html {path} {path}/index.html
    file_server
  }
}
CADDY
  sudo systemctl daemon-reload
  sudo systemctl enable --now ginger
  sudo systemctl reload caddy || sudo systemctl restart caddy"
fi

"${SSH[@]}" "sudo systemctl restart ginger"
echo -n "Жду, пока сайт поднимется"
for i in $(seq 1 40); do
  if "${SSH[@]}" "curl -fsS -o /dev/null http://127.0.0.1:8787/" 2>/dev/null; then echo " - готово."; break; fi
  echo -n "."; sleep 3
done
CODE=$(curl -sS -m 20 -o /dev/null -w '%{http_code}' "https://$DOMAIN/" || true)
if [[ "$CODE" == "200" ]]; then echo "https://$DOMAIN работает ($SHA)"; else echo "https://$DOMAIN отвечает '$CODE' - проверить: ssh ... 'journalctl -u ginger -u caddy -n 50'"; fi
