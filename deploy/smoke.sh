#!/usr/bin/env bash
# CI uchun: tizimni bo'sh serverdagidek yig'ib, asosiy yo'llarni tekshiradi.
# Haqiqiy serverda ishlatilmaydi: .env bor joyda to'xtaydi.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
[ ! -e .env ] || { echo ".env bor. Bu skript faqat CI uchun." >&2; exit 1; }

sed -e 's/^DOMAIN=.*/DOMAIN=localhost/' \
  -e "s/^SECRET_KEY=.*/SECRET_KEY=$(openssl rand -hex 40)/" \
  -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" \
  -e 's/^POSTGRES_SHARED_BUFFERS=.*/POSTGRES_SHARED_BUFFERS=128MB/' \
  -e "s#^BACKUP_DIR=.*#BACKUP_DIR=$(mktemp -d)#" .env.example > .env

certs=$(mktemp -d)
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost \
  -keyout "$certs/privkey.pem" -out "$certs/fullchain.pem" 2> /dev/null
docker volume create everest_letsencrypt > /dev/null
docker run --rm -v everest_letsencrypt:/le -v "$certs:/certs:ro" alpine \
  sh -c 'mkdir -p /le/live/localhost && cp /certs/* /le/live/localhost/'

bash deploy/deploy.sh --no-pull
site() { curl --silent --show-error --insecure --retry 50 --retry-delay 2 --retry-all-errors --fail "$@"; }
manage() { docker compose exec -T backend python manage.py "$@"; }
expect() { [ "$2" = "$3" ] || { echo "XATO: $1: kutilgan '$3', kelgan '$2'" >&2; exit 1; }; echo "ok: $1"; }

site https://localhost/ > /dev/null && echo "ok: do'kon"
site https://localhost/erp/login > /dev/null && echo "ok: ERP kirish sahifasi"
site https://localhost/static/admin/css/base.css > /dev/null && echo "ok: statik fayllar"
expect "HTTP yo'naltiriladi" "$(curl -s -o /dev/null -w '%{http_code}' http://localhost/)" 301

password=$(openssl rand -hex 16)
docker compose exec -T -e DJANGO_SUPERUSER_PASSWORD="$password" backend \
  python manage.py createsuperuser --noinput --username direktor
login=$(site -H 'Content-Type: application/json' -d "{\"username\":\"direktor\",\"password\":\"$password\"}" https://localhost/api/v1/auth/login/)
token=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["access"])' <<< "$login")
code=$(curl -sk -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" https://localhost/api/v1/users/)
expect "2FA siz ma'lumot yopiq" "$code" 403

count() { manage shell -v 0 -c 'from apps.accounts.models import User; print(User.objects.count())' | tr -d '\r'; }
docker compose exec -T backup bash /scripts/backup.sh once
site https://localhost/api/health/ready/ > /dev/null && echo "ok: monitoring, zaxira nusxa bilan"
dump=$(docker compose exec -T backup ls /backups/db | tail -1)
manage shell -v 0 -c 'from apps.accounts.models import User; User.objects.create_user("keyin")'
expect "nusxadan keyingi yozuv" "$(count)" 2
bash deploy/restore.sh "$dump" --files --yes
site https://localhost/api/health/ > /dev/null
expect "nusxadan tiklash" "$(count)" 1
