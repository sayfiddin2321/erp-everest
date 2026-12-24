#!/usr/bin/env bash
# Yangi versiyani joylash:  bash deploy/deploy.sh   (--no-pull: hozirgi kodning o'zi)
set -Eeuo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || { echo ".env yo'q: .env.example dan nusxa oling." >&2; exit 1; }
before=$(git rev-parse --short HEAD)
[ "${1:-}" = --no-pull ] || git pull --ff-only
docker compose build

# Yangi versiya bazani o'zgartirishi mumkin: avval nusxa. Birinchi o'rnatishda baza hali yo'q.
if [ -n "$(docker compose ps --quiet --status running backup)" ]; then
  docker compose exec -T backup bash /scripts/backup.sh once
fi
docker compose up -d --remove-orphans
docker compose up -d --force-recreate --no-deps nginx # sozlama fayli o'zgargan bo'lishi mumkin

for _ in $(seq 60); do
  if [ "$(docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -aq backend)")" = healthy ]; then
    docker image prune --force > /dev/null
    echo "Joylandi: $before -> $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 2
done
docker compose ps -a
docker compose logs --tail 50 migrate backend
echo "Backend ishga tushmadi. Oldingi versiya: git checkout $before && bash deploy/deploy.sh --no-pull" >&2
exit 1
