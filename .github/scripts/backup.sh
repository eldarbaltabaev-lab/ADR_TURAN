#!/usr/bin/env bash
# Ночная копия базы ADR (вызывается из .github/workflows/backup.yml).
# Вход: SUPABASE_DB_URL — строка подключения (Supabase → Connect → Session pooler), BACKUP_PASS — пароль шифрования.
# Выход: файл adr_<дата>.tar.gz.gpg — зашифрованный архив: public.sql (все таблицы трёх городков, структура и данные),
#        auth.sql (учётные записи входа), rows.txt (сколько строк в каждой таблице — для проверки),
#        ADR_full_backup_<дата>.json — те же данные для кнопки «Восстановить» в кабинете владельца.
set -euo pipefail
: "${SUPABASE_DB_URL:?Нет секрета SUPABASE_DB_URL — добавьте в GitHub: Settings → Secrets and variables → Actions}"
: "${BACKUP_PASS:?Нет секрета BACKUP_PASS — добавьте в GitHub: Settings → Secrets and variables → Actions}"
D=$(TZ=Asia/Almaty date +%F)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
OUT=${OUT_DIR:-.}/adr_$D.tar.gz.gpg
# все таблицы схемы public: структура, данные, правила доступа (RLS), функции и триггеры
pg_dump "$SUPABASE_DB_URL" --schema=public --no-owner --no-privileges --quote-all-identifiers -f "$W/public.sql"
# схема public в новой базе уже есть — чтобы копия разворачивалась без ошибки
sed -i 's/^CREATE SCHEMA "public";/CREATE SCHEMA IF NOT EXISTS "public";/' "$W/public.sql"
# учётные записи входа (почта, хэш пароля) — чтобы при переезде не заводить всех заново
pg_dump "$SUPABASE_DB_URL" --data-only --table=auth.users --table=auth.identities --no-owner --no-privileges -f "$W/auth.sql" \
  || echo "-- учётные записи выгрузить не удалось (нет прав на схему auth)" > "$W/auth.sql"
# число строк по таблицам — для проверки, что копия полная
psql "$SUPABASE_DB_URL" -At -F ' ' -c "select relname, n_live_tup from pg_stat_user_tables where schemaname = 'public' order by relname" > "$W/rows.txt"
# та же копия в формате кабинета владельца — её можно вернуть кнопкой («Управление» → «Восстановление из копии»).
# Не получилось — архив всё равно сохраняется, но запуск помечается предупреждением
J="ADR_full_backup_$D.json"
if ! python3 "$(dirname "$0")/full_json.py" "$SUPABASE_DB_URL" "$W/$J"; then
  rm -f "$W/$J"; J=""
  echo "::warning::Файл для восстановления кнопкой (JSON) не создан; public.sql и auth.sql в копии есть"
fi
# копия не пустая: в ней должны быть данные жильцов
grep -q 'COPY "public"."people"' "$W/public.sql" || { echo "В копии нет таблицы people — что-то не так"; exit 1; }
tar -C "$W" -czf "$W/adr.tar.gz" public.sql auth.sql rows.txt ${J:+"$J"}
gpg --batch --yes --pinentry-mode loopback --symmetric --cipher-algo AES256 --passphrase "$BACKUP_PASS" -o "$OUT" "$W/adr.tar.gz"
echo "file=$OUT" >> "${GITHUB_OUTPUT:-/dev/null}"
{
  echo "### Копия базы за $D"
  echo "Файл: \`$(basename "$OUT")\`, $(du -h "$OUT" | cut -f1) (зашифрован)"
  echo
  echo "| Таблица | Строк |"; echo "|---|---|"
  awk '{print "| " $1 " | " $2 " |"}' "$W/rows.txt"
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "Готово: $OUT"
