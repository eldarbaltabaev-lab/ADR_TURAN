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
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.owner where id = lower(coalesce(auth.jwt()->>'email', '')))
$$;
grant execute on function public.is_owner() to authenticated;

-- 3. Владелец — выше всех: везде, где нужен администратор, проходит и владелец
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_owner() or exists (select 1 from public.admins where id = lower(coalesce(auth.jwt()->>'email', '')))
$$;
grant execute on function public.is_admin() to authenticated;

-- Список администраторов меняет владелец (из кабинета); остальные — по-прежнему только читают
drop policy if exists admins_owner_ins on public.admins;
drop policy if exists admins_owner_upd on public.admins;
drop policy if exists admins_owner_del on public.admins;
create policy admins_owner_ins on public.admins for insert to authenticated with check (public.is_owner());
create policy admins_owner_upd on public.admins for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy admins_owner_del on public.admins for delete to authenticated using (public.is_owner());

-- 4. Пароль владельца с сайта не меняет никто, кроме него самого (администратор — тоже нет)
create or replace function public.admin_set_password(p_email text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  me text := lower(coalesce(auth.jwt()->>'email', ''));
  uid uuid;
begin
  if not public.is_admin() then
    raise exception 'Менять пароли может только администратор';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'Пароль — не короче 8 символов';
  end if;
  if e <> me and exists (select 1 from public.owner where id = e) then
    raise exception 'Пароль владельца меняется только им самим';
  end if;
  if e <> me and not public.is_owner() and exists (select 1 from public.admins where id = e) then
    raise exception 'Пароль другого администратора меняется только в Supabase';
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

-- 7. Назначить владельца: впишите почту, с которой входите на сайт (маленькими буквами), и имя
insert into public.owner (id, data) values ('ВАША_ПОЧТА@example.com', '{"name": "Владелец"}')
on conflict (id) do update set data = excluded.data;
