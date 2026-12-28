-- Владелец системы — выше администратора. Отдельный кабинет владельца (owner.html): сервер, база, память,
-- данные всех трёх городков, пользователи, ошибки со всех компьютеров.
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → вписать свою почту в шаге 7 → Run.
-- Повторный запуск безопасен. Нужны уже выполненные admin_role.sql и admin_password.sql.
--
-- Владелец один (или несколько — по строке на почту). Кто владелец — видит только сам владелец:
-- остальные не могут даже прочитать таблицу owner. С сайта её не изменить никому — только здесь, в SQL Editor.

-- 1. Таблица владельца (id — почта маленькими буквами). Читать свою строку может только сам владелец.
create table if not exists public.owner (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.owner enable row level security;
drop policy if exists owner_read on public.owner;
create policy owner_read on public.owner for select to authenticated using (id = lower(coalesce(auth.jwt()->>'email', '')));
-- политик insert / update / delete нет — с сайта запись запрещена

-- 2. Вошедший — владелец?
-- вход подтверждён? true — для всех, кроме владельца с подключённым телефоном, вошедшего только по паролю
create or replace function public.mfa_ok() returns boolean
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if coalesce(auth.jwt()->>'aal', '') = 'aal2' then return true; end if;
  if not exists (select 1 from public.owner where id = lower(coalesce(auth.jwt()->>'email', ''))) then return true; end if;
  return not exists (select 1 from auth.mfa_factors f join auth.users u on u.id = f.user_id
    where lower(u.email) = lower(auth.jwt()->>'email') and f.status::text = 'verified');
end $$;
revoke all on function public.mfa_ok() from public;
grant execute on function public.mfa_ok() to authenticated;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (select 1 from public.owner where id = lower(coalesce(auth.jwt()->>'email', '')))
$$;
grant execute on function public.is_owner() to authenticated;

-- 3. Владелец — выше всех: везде, где нужен администратор, проходит и владелец
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (
    select 1 from public.owner where id = lower(coalesce(auth.jwt()->>'email', ''))
    union all select 1 from public.admins where id = lower(coalesce(auth.jwt()->>'email', '')))
$$;
grant execute on function public.is_admin() to authenticated;

-- Список администраторов меняет владелец (из кабинета); остальные — по-прежнему только читают
drop policy if exists admins_owner_ins on public.admins;
drop policy if exists admins_owner_upd on public.admins;
drop policy if exists admins_owner_del on public.admins;
create policy admins_owner_ins on public.admins for insert to authenticated with check (public.is_owner());
create policy admins_owner_upd on public.admins for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy admins_owner_del on public.admins for delete to authenticated using (public.is_owner());

-- 4. Пароли с сайта меняет только владелец (администратор — нет). Пароль другого владельца — только он сам.
create or replace function public.admin_set_password(p_email text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  me text := lower(coalesce(auth.jwt()->>'email', ''));
  uid uuid;
begin
  if not public.is_owner() then
    raise exception 'Пароли меняет только владелец';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'Пароль — не короче 8 символов';
  end if;
  if e <> me and exists (select 1 from public.owner where id = e) then
    raise exception 'Пароль владельца меняется только им самим';
  end if;
  select id into uid from auth.users where lower(email) = e limit 1;
  if uid is null then
    raise exception 'Нет такого аккаунта: %', e;
  end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = uid;
  if e <> me then
    begin
      delete from auth.sessions where user_id = uid;
    exception when others then null;
    end;
    begin
      delete from auth.refresh_tokens where user_id = uid::text;
    exception when others then null;
    end;
  end if;
  return 'ok';
end $$;
revoke all on function public.admin_set_password(text, text) from public, anon;
grant execute on function public.admin_set_password(text, text) to authenticated;

-- 5. Журнал ошибок со всех компьютеров: пишет любой вошедший (сайт сам), читает и очищает только владелец
create table if not exists public.errlog (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  email       text not null default lower(coalesce(auth.jwt()->>'email', '')),
  camp        text,
  page        text,
  kind        text,
  msg         text check (length(msg) <= 500),
  src         text check (length(src) <= 200),
  n           integer not null default 1,
  ua          text check (length(ua) <= 300)
);
create index if not exists errlog_at on public.errlog (at desc);
alter table public.errlog enable row level security;
drop policy if exists errlog_ins on public.errlog;
drop policy if exists errlog_sel on public.errlog;
drop policy if exists errlog_del on public.errlog;
create policy errlog_ins on public.errlog for insert to authenticated with check (email = lower(coalesce(auth.jwt()->>'email', '')));
create policy errlog_sel on public.errlog for select to authenticated using (public.is_owner());
create policy errlog_del on public.errlog for delete to authenticated using (public.is_owner());
-- старше 30 дней удаляются при каждой новой записи
create or replace function public.errlog_trim() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.errlog where at < now() - interval '30 days';
  return null;
end $$;
drop trigger if exists errlog_trim on public.errlog;
create trigger errlog_trim after insert on public.errlog for each statement execute function public.errlog_trim();

-- 6. Состояние сервера для кабинета: размер базы, таблицы, аккаунты, подключения — только владельцу
create or replace function public.owner_stats() returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare r jsonb;
begin
  if not public.is_owner() then
    raise exception 'Только владелец';
  end if;
  select jsonb_build_object(
    'db_size', pg_database_size(current_database()),
    'pg', split_part(version(), ',', 1),
    'conn', (select count(*) from pg_stat_activity where datname = current_database()),
    'conn_max', current_setting('max_connections')::int,
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('t', c.relname, 'size', pg_total_relation_size(c.oid), 'rows', greatest(c.reltuples, 0)::bigint) order by pg_total_relation_size(c.oid) desc), '[]'::jsonb)
               from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'),
    'users', (select coalesce(jsonb_agg(jsonb_build_object('e', lower(u.email), 'created', u.created_at, 'last', u.last_sign_in_at) order by u.last_sign_in_at desc nulls last), '[]'::jsonb)
              from auth.users u where u.email is not null),
    'at', now()
  ) into r;
  return r;
end $$;
revoke all on function public.owner_stats() from public, anon;
grant execute on function public.owner_stats() to authenticated;

-- 6а. Сервер изнутри (вкладка «Сервер» кабинета): база, таблицы, индексы, запросы, подключения, настройки,
-- безопасность (RLS), realtime, хранилище файлов, медленные запросы. Каждый раздел отдельно: если какой-то
-- недоступен на тарифе — остальные всё равно приходят. Только владельцу.
create or replace function public.owner_server() returns jsonb
language plpgsql security definer set search_path = public, auth, storage, extensions as $$
declare r jsonb := '{}'::jsonb; x jsonb;
begin
  if not public.is_owner() then raise exception 'Только владелец'; end if;
  begin
    select jsonb_build_object('db', current_database(), 'size', pg_database_size(current_database()), 'ver', version(),
      'start', pg_postmaster_start_time(), 'now', now(), 'tz', current_setting('TimeZone'),
      'xid_age', (select age(datfrozenxid) from pg_database where datname = current_database())) into x;
    r := r || jsonb_build_object('db', x);
  exception when others then r := r || jsonb_build_object('db_err', sqlerrm); end;
  begin
    select to_jsonb(d) - 'datid' - 'datname' into x from pg_stat_database d where datname = current_database();
    r := r || jsonb_build_object('dbstat', x);
  exception when others then r := r || jsonb_build_object('dbstat_err', sqlerrm); end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('t', c.relname, 'total', pg_total_relation_size(c.oid), 'table', pg_relation_size(c.oid),
        'idx', pg_indexes_size(c.oid), 'live', s.n_live_tup, 'dead', s.n_dead_tup, 'seq', s.seq_scan, 'iscan', s.idx_scan,
        'ins', s.n_tup_ins, 'upd', s.n_tup_upd, 'del', s.n_tup_del, 'vac', greatest(s.last_vacuum, s.last_autovacuum),
        'an', greatest(s.last_analyze, s.last_autoanalyze), 'rls', c.relrowsecurity,
        'pol', (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname),
        'rt', exists (select 1 from pg_publication_tables pt where pt.pubname = 'supabase_realtime' and pt.schemaname = 'public' and pt.tablename = c.relname))
        order by pg_total_relation_size(c.oid) desc), '[]'::jsonb)
      into x from pg_class c join pg_namespace n on n.oid = c.relnamespace left join pg_stat_user_tables s on s.relid = c.oid
      where n.nspname = 'public' and c.relkind = 'r';
    r := r || jsonb_build_object('tables', x);
  exception when others then r := r || jsonb_build_object('tables_err', sqlerrm); end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('i', s.indexrelname, 't', s.relname, 'size', pg_relation_size(s.indexrelid), 'scans', s.idx_scan) order by pg_relation_size(s.indexrelid) desc), '[]'::jsonb)
      into x from pg_stat_user_indexes s where s.schemaname = 'public';
    r := r || jsonb_build_object('indexes', x);
  exception when others then r := r || jsonb_build_object('indexes_err', sqlerrm); end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('pid', a.pid, 'user', a.usename, 'app', a.application_name, 'state', a.state,
        'since', coalesce(a.query_start, a.backend_start), 'wait', a.wait_event_type, 'q', left(a.query, 300), 'backend', a.backend_type) order by a.query_start nulls last), '[]'::jsonb)
      into x from pg_stat_activity a where a.datname = current_database() and a.pid <> pg_backend_pid();
    r := r || jsonb_build_object('activity', x, 'locks_wait', (select count(*) from pg_locks where not granted),
      'conn_max', current_setting('max_connections')::int);
  exception when others then r := r || jsonb_build_object('activity_err', sqlerrm); end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('n', name, 'v', setting, 'u', unit)), '[]'::jsonb) into x from pg_settings
      where name in ('max_connections', 'shared_buffers', 'work_mem', 'maintenance_work_mem', 'effective_cache_size', 'statement_timeout',
        'idle_in_transaction_session_timeout', 'max_wal_size', 'autovacuum', 'TimeZone', 'server_version', 'ssl');
    r := r || jsonb_build_object('settings', x);
  exception when others then r := r || jsonb_build_object('settings_err', sqlerrm); end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('n', extname, 'v', extversion) order by extname), '[]'::jsonb) into x from pg_extension;
    r := r || jsonb_build_object('ext', x);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('n', p.proname, 'def', p.prosecdef) order by p.proname), '[]'::jsonb) into x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public';
    r := r || jsonb_build_object('funcs', x);
    select coalesce(jsonb_agg(jsonb_build_object('n', t.tgname, 't', c.relname) order by c.relname), '[]'::jsonb) into x
      from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal;
    r := r || jsonb_build_object('triggers', x);
  exception when others then null; end;
  begin
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('b', bucket_id, 'n', n, 'size', sz)), '[]'::jsonb) from
      (select bucket_id, count(*) n, sum(coalesce((metadata->>'size')::bigint, 0)) sz from storage.objects group by bucket_id) s$q$ into x;
    r := r || jsonb_build_object('storage', x);
  exception when others then r := r || jsonb_build_object('storage', '[]'::jsonb); end;
  begin
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('q', left(query, 300), 'calls', calls, 'ms', round(total_exec_time::numeric, 1),
        'mean', round(mean_exec_time::numeric, 2), 'rows', rows) order by total_exec_time desc), '[]'::jsonb)
      from (select * from extensions.pg_stat_statements where dbid = (select oid from pg_database where datname = current_database())
        order by total_exec_time desc limit 15) s$q$ into x;
    r := r || jsonb_build_object('slow', x);
  exception when others then r := r || jsonb_build_object('slow_err', sqlerrm); end;
  begin
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('e', lower(u.email), 'created', s.created_at, 'upd', coalesce(to_jsonb(s)->>'refreshed_at', s.updated_at::text),
        'ua', to_jsonb(s)->>'user_agent', 'ip', to_jsonb(s)->>'ip') order by coalesce(to_jsonb(s)->>'refreshed_at', s.updated_at::text) desc), '[]'::jsonb)
      from auth.sessions s join auth.users u on u.id = s.user_id$q$ into x;
    r := r || jsonb_build_object('sessions', x);
  exception when others then r := r || jsonb_build_object('sessions_err', sqlerrm); end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('e', lower(email), 'until', banned_until)), '[]'::jsonb) into x from auth.users where banned_until > now();
    r := r || jsonb_build_object('banned', x);
  exception when others then null; end;
  return r;
end $$;
revoke all on function public.owner_server() from public, anon;
grant execute on function public.owner_server() to authenticated;

-- 6б. Управление аккаунтами: завершить все входы, заблокировать / разблокировать. Владельца — нельзя.
-- сигнал открытым страницам: «проверьте, жив ли ваш вход» (без имён; сайт получает его сразу, sync.js → sysLive)
create or replace function public.kick_signal() returns void
language sql security definer set search_path = public as $$
  insert into public.sys (id, data, updated_at) values ('kick', jsonb_build_object('at', clock_timestamp()), now())
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at
$$;
revoke all on function public.kick_signal() from public, anon, authenticated;
create or replace function public.owner_kick(p_email text) returns integer
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid; n integer := 0; e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_owner() then raise exception 'Только владелец'; end if;
  if exists (select 1 from public.owner where id = e) then raise exception 'Входы владельца так не завершаются'; end if;
  select id into uid from auth.users where lower(email) = e limit 1;
  if uid is null then raise exception 'Нет такого аккаунта: %', e; end if;
  delete from auth.sessions where user_id = uid; get diagnostics n = row_count;
  begin delete from auth.refresh_tokens where user_id = uid::text; exception when others then null; end;
  perform public.kick_signal();
  return n;
end $$;
create or replace function public.owner_ban(p_email text, p_days integer) returns text
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid; e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_owner() then raise exception 'Только владелец'; end if;
  if exists (select 1 from public.owner where id = e) then raise exception 'Владельца заблокировать нельзя'; end if;
  select id into uid from auth.users where lower(email) = e limit 1;
  if uid is null then raise exception 'Нет такого аккаунта: %', e; end if;
  if coalesce(p_days, 0) <= 0 then
    update auth.users set banned_until = null where id = uid;
    return 'unbanned';
  end if;
  update auth.users set banned_until = now() + make_interval(days => p_days) where id = uid;
  delete from auth.sessions where user_id = uid;
  begin delete from auth.refresh_tokens where user_id = uid::text; exception when others then null; end;
  perform public.kick_signal();
  return 'banned';
end $$;
revoke all on function public.owner_kick(text) from public, anon;
revoke all on function public.owner_ban(text, integer) from public, anon;
grant execute on function public.owner_kick(text) to authenticated;
grant execute on function public.owner_ban(text, integer) to authenticated;

-- 6в. Объявление для всех пользователей (полоса вверху сайта во всех городках). Читают все, меняет только владелец.
create table if not exists public.sys (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.sys enable row level security;
drop policy if exists sys_read on public.sys;
drop policy if exists sys_ins on public.sys;
drop policy if exists sys_upd on public.sys;
drop policy if exists sys_del on public.sys;
create policy sys_read on public.sys for select to authenticated using (true);
create policy sys_ins on public.sys for insert to authenticated with check (public.is_owner());
create policy sys_upd on public.sys for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy sys_del on public.sys for delete to authenticated using (public.is_owner());

-- объявление, заморозка отчётов и «вход завершён» приходят на открытые страницы сразу
do $$ begin
  alter publication supabase_realtime add table public.sys;
exception when duplicate_object then null; end $$;

-- 7. Назначить владельца: впишите почту, с которой входите на сайт (маленькими буквами), и имя
insert into public.owner (id, data) values ('ВАША_ПОЧТА@example.com', '{"name": "Владелец"}')
on conflict (id) do update set data = excluded.data;
