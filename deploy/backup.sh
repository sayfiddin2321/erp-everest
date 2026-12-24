#!/usr/bin/env bash
# Zaxira nusxa. "loop": har kecha, "once": hozir. compose.yml dagi `backup` konteynerida ishlaydi.
#
#   /backups/db/everest-YYYYMMDD-HHMMSS.dump   14 kun, har oyning birinchisi 12 oy
#   /backups/files/                            yuklangan fayllar, o'chirilganlari ham saqlanadi
#   /backups/last_success                      monitoring shu fayl yoshiga qaraydi
set -Eeuo pipefail
umask 077

ROOT=${BACKUP_ROOT:-/backups}
SOURCE=${FILES_ROOT:-/data}
KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}
KEEP_MONTHS=12
CHECK_DB=everest_restore_check

say() { echo "$(date '+%F %T') $*"; }

check_restore() {
  # Ochilmaydigan nusxa nusxa emas: har safar alohida bazaga tiklab ko'riladi.
  dropdb --if-exists --force "$CHECK_DB"
  createdb --template template0 "$CHECK_DB"
  pg_restore --exit-on-error --no-owner --dbname "$CHECK_DB" "$1"
  local found
  found=$(psql --dbname "$CHECK_DB" -Atc "select count(*) from django_migrations")
  dropdb --force "$CHECK_DB"
  [ "$found" -gt 0 ]
}

prune() {
  local month='' count=0 file day
  # Eng yangisidan eskisiga: har oydan eng birinchi nusxani topish uchun oylar ro'yxati kerak.
  mapfile -t files < <(find "$ROOT/db" -name 'everest-*.dump' | sort)
  local -A first=()
  for file in "${files[@]}"; do
    month=${file##*/everest-}; month=${month:0:6}
    [ -n "${first[$month]:-}" ] || first[$month]=$file
  done
  mapfile -t months < <(printf '%s\n' "${!first[@]}" | sort -r | head -n "$KEEP_MONTHS")
  local limit
  limit=$(date -d "$KEEP_DAYS days ago" +%Y%m%d)
  for file in "${files[@]}"; do
    day=${file##*/everest-}; day=${day:0:8}
    [ "$day" -ge "$limit" ] && continue
    for month in "${months[@]}"; do
      [ "${first[$month]}" = "$file" ] && continue 2
    done
    rm -- "$file"
    count=$((count + 1))
  done
  [ "$count" -eq 0 ] || say "Eski nusxalar o'chirildi: $count"
}

backup() {
  mkdir -p "$ROOT/db" "$ROOT/files"
  chmod 755 "$ROOT"
  rm -f "$ROOT"/db/*.part
  local name="$ROOT/db/everest-$(date +%Y%m%d-%H%M%S).dump"
  pg_dump --format=custom --file "$name.part"
  check_restore "$name.part"
  cp -a --update "$SOURCE/." "$ROOT/files/"
  mv "$name.part" "$name"
  prune
  date +%s > "$ROOT/last_success"
  chmod 644 "$ROOT/last_success"
  say "Tayyor: $name ($(du -h "$name" | cut -f1))"
}

case "${1:-once}" in
  once) backup ;;
  loop)
    while true; do
      next=$(date -d "today ${BACKUP_TIME:-02:30}" +%s)
      [ "$next" -gt "$(date +%s)" ] || next=$(date -d "tomorrow ${BACKUP_TIME:-02:30}" +%s)
      sleep $((next - $(date +%s)))
      # Alohida jarayon: bitta muvaffaqiyatsiz kecha keyingisini to'xtatmaydi, monitoring esa ogohlantiradi.
      bash "$0" once || say "XATO: zaxira nusxa olinmadi"
    done
    ;;
  *) echo "Foydalanish: backup.sh once|loop" >&2; exit 2 ;;
esac
