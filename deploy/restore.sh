#!/usr/bin/env bash
# Bazani nusxadan tiklash:  bash deploy/restore.sh everest-20270115-023000.dump
# Hozirgi bazaning nusxasi avval olinadi. --files: yuklangan fayllar ham tiklanadi. --yes: so'ramaydi.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

name='' files='' yes=''
for argument in "$@"; do
  case "$argument" in
    --files) files=1 ;;
    --yes) yes=1 ;;
    *) name=${argument##*/} ;;
  esac
done
tool() { docker compose exec -T backup "$@"; }

if [ -z "$name" ]; then
  echo "Mavjud nusxalar:"
  tool ls -1 /backups/db
  exit 2
fi
tool test -f "/backups/db/$name" || { echo "Bunday nusxa yo'q: $name" >&2; exit 1; }
if [ -z "$yes" ]; then
  echo "Hozirgi baza $name bilan ALMASHTIRILADI. Undan keyingi savdo va hujjatlar yo'qoladi."
  read -rp "Davom etish uchun TIKLA deb yozing: " answer
  [ "$answer" = TIKLA ] || { echo "Bekor qilindi."; exit 1; }
fi

docker compose stop backend celery-worker celery-beat
trap 'echo "Tiklash tugamadi. Sayt to'\''xtatilgan. Oxirgi nusxalar: docker compose exec backup ls /backups/db" >&2' ERR
# Avvalgi baza buzilgan bo'lsa ham tiklash davom etishi kerak.
tool bash /scripts/backup.sh once || echo "Ogohlantirish: hozirgi bazadan nusxa olinmadi." >&2
tool bash -c 'dropdb --force "$PGDATABASE" && createdb --template template0 "$PGDATABASE"' 
tool bash -c 'pg_restore --exit-on-error --no-owner --dbname "$PGDATABASE" "$1"' _ "/backups/db/$name"
if [ -n "$files" ]; then
  docker compose run --rm --no-deps -T --volume everest_media:/restore/media \
    --volume everest_private_media:/restore/private_media backup cp -a --update /backups/files/. /restore/
fi
docker compose up -d
echo "Tiklandi: $name"
