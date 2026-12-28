-- Владелец: подтверждение входа по телефону и восстановление данных из полной копии.
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run. Повторный запуск безопасен.
-- Нужны уже выполненные owner.sql и security.sql. Почту вписывать не нужно.
--
-- 1. Пока телефон не подключён (кабинет владельца → «Управление»), ничего не меняется.
--    Подключён — одного пароля владельца мало: без кода с телефона база не считает вошедшего владельцем
--    и администратором и не отдаёт ему данные. Остальных пользователей это не касается.
-- 2. Функция owner_restore — вернуть строки таблиц из копии. Только владелец.
--
-- ПОТЕРЯН ТЕЛЕФОН: выполните здесь же, в SQL Editor (вписав свою почту), и подключите новый:
--   delete from auth.mfa_factors where user_id = (select id from auth.users where lower(email) = 'ВАША_ПОЧТА');

-- сеанс ещё открыт? Завершили входы (кабинет владельца), сменили пароль, заблокировали — строки сеанса больше нет, и база
-- перестаёт пускать сразу, а не через час, когда у браузера закончится выданный пропуск
create or replace function public.session_ok() returns boolean
language plpgsql stable security definer set search_path = public, auth as $$
declare s text := auth.jwt()->>'session_id';
begin
  if coalesce(s, '') = '' then return true; end if;
  return exists (select 1 from auth.sessions where id = s::uuid);
exception when others then return true;            -- таблицу сеансов прочитать не удалось — не запирать весь сайт
end $$;
revoke all on function public.session_ok() from public;
grant execute on function public.session_ok() to authenticated;

-- вход подтверждён? true — для всех, кроме владельца с подключённым телефоном, вошедшего только по паролю
create or replace function public.mfa_ok() returns boolean
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.session_ok() then return false; end if;      -- вход завершён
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
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (
    select 1 from public.owner where id = lower(coalesce(auth.jwt()->>'email', ''))
    union all select 1 from public.admins where id = lower(coalesce(auth.jwt()->>'email', '')))
$$;

-- все таблицы сайта, кроме owner (по ней сайт узнаёт, что вошёл владелец) и sys (объявление и сигнал «вход завершён»):
-- без кода владельцу закрыты
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and c.relname not in ('owner', 'sys') loop
    execute format('drop policy if exists mfa_gate on public.%I', t);
    execute format('create policy mfa_gate on public.%I as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', t);
  end loop;
end $$;

-- Восстановление: p_rows — строки [{id, data, updated_at}], p_del — номера строк, которых в копии нет.
-- Обычные триггеры на это время выключены: иначе база поставила бы автором комментариев, сообщений и истории
-- того, кто восстанавливает. Всё в одной транзакции: ошибка — таблица и триггеры остаются как были.
-- История только дополняется. Пользователи и права (roles, admins, owner, sys) не восстанавливаются.
create or replace function public.owner_restore(p_table text, p_rows jsonb, p_del text[] default '{}') returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0; d integer := 0; base text := regexp_replace(coalesce(p_table, ''), '^(permanent|kerege)_', '');
begin
  if not public.is_owner() then raise exception 'Восстанавливать данные может только владелец'; end if;
  if not (base in ('rooms', 'people', 'assign', 'book', 'enc', 'kv', 'comments', 'hist', 'keys', 'inv') or coalesce(p_table, '') in ('msgs', 'rates')) then
    raise exception 'Эту таблицу восстанавливать нельзя: %', p_table;
  end if;
  execute format('alter table public.%I disable trigger user', p_table);
  if base = 'hist' then
    execute format('insert into public.%I (id, data, updated_at) select r->>''id'', r->''data'', coalesce((r->>''updated_at'')::timestamptz, now())
      from jsonb_array_elements($1) r on conflict (id) do nothing', p_table) using coalesce(p_rows, '[]'::jsonb);
    get diagnostics n = row_count;
  else
    execute format('insert into public.%I (id, data, updated_at) select r->>''id'', r->''data'', now()
      from jsonb_array_elements($1) r where not ($2 and r->>''id'' = ''roles'')
      on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at', p_table) using coalesce(p_rows, '[]'::jsonb), base = 'kv';
    get diagnostics n = row_count;
    execute format('delete from public.%I where id = any($1) and not ($2 and id = ''roles'')', p_table) using coalesce(p_del, '{}'), base = 'kv';
    get diagnostics d = row_count;
  end if;
  execute format('alter table public.%I enable trigger user', p_table);
  return n + d;
end $$;
revoke all on function public.owner_restore(text, jsonb, text[]) from public, anon;
grant execute on function public.owner_restore(text, jsonb, text[]) to authenticated;

select public.mfa_ok();   -- проверка, что функция работает
notify pgrst, 'reload schema';
