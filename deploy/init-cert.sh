#!/bin/sh
# Gets the first HTTPS certificate. Run once, after the domain points at this server.
#   cd deploy && sh init-cert.sh
set -eu
cd "$(dirname "$0")"
value() { sed -n "s/^$1=//p" .env | tail -n 1 | tr -d "\r\"'"; }
DOMAIN=$(value DOMAIN); EMAIL=$(value CERT_EMAIL)
[ -n "$DOMAIN" ] && [ -n "$EMAIL" ] || { echo "Set DOMAIN and CERT_EMAIL in deploy/.env first."; exit 1; }
live=/etc/letsencrypt/live/$DOMAIN

if docker compose run --rm --entrypoint "test -f /etc/letsencrypt/renewal/$DOMAIN.conf" certbot; then
  echo "A certificate for $DOMAIN is already set up."; exit 0
fi

echo "1/3 Temporary certificate, so Nginx can start"
docker compose run --rm --entrypoint "sh -c 'mkdir -p $live && openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=$DOMAIN -keyout $live/privkey.pem -out $live/fullchain.pem'" certbot
docker compose up -d --build nginx

echo "2/3 Certificate from Let's Encrypt"
docker compose run --rm --entrypoint "rm -rf $live" certbot
docker compose run --rm --entrypoint "certbot certonly --webroot -w /var/www/acme -d $DOMAIN --email $EMAIL --agree-tos --no-eff-email --non-interactive" certbot

echo "3/3 Starting everything"
docker compose up -d
docker compose exec nginx nginx -s reload
echo "Ready: https://$DOMAIN"
