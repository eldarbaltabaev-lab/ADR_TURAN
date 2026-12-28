#!/usr/bin/env python3
"""Полная копия базы в формате кабинета владельца (owner.js, ownDump): full_json.py <строка подключения> <файл>.
{ kind: 'adr-full', at, by: 'night', tables: { имя: [{id, data, updated_at}] } }. Все таблицы — на один момент времени."""
import datetime, json, subprocess, sys

NAMES = [p + t for p in ('', 'permanent_', 'kerege_') for t in ('rooms', 'people', 'assign', 'book', 'enc', 'kv', 'comments', 'hist', 'keys', 'inv')]
NAMES += ['msgs', 'rates', 'admins', 'sys']


def psql(sql):
    r = subprocess.run(['psql', sys.argv[1], '-XAtq', '-v', 'ON_ERROR_STOP=1', '-f', '-'], input=sql, capture_output=True, text=True)
    if r.returncode:
        sys.exit('JSON-копия: ' + r.stderr.strip()[-300:])
    return r.stdout.split('\n')


have = set(psql("select tablename from pg_tables where schemaname = 'public';"))
tables = {t: [] for t in NAMES if t in have}
sql = 'begin isolation level repeatable read read only;\n' + ''.join(
    f"select '{t}|' || json_build_object('id', id, 'data', data, 'updated_at', updated_at)::text from public.\"{t}\" order by id;\n" for t in tables) + 'commit;\n'
for line in psql(sql):
    if line:
        t, row = line.split('|', 1)
        tables[t].append(json.loads(row))
if not tables.get('people') and not tables.get('rooms'):
    sys.exit('JSON-копия: таблицы пустые')
with open(sys.argv[2], 'w', encoding='utf-8') as f:
    json.dump({'kind': 'adr-full', 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'by': 'night', 'tables': tables}, f, ensure_ascii=False, separators=(',', ':'))
print('JSON-копия: строк', sum(map(len, tables.values())))
