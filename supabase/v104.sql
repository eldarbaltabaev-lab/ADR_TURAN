-- Версия 104. Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run. Повторный запуск безопасен.
-- Нужны уже выполненные owner.sql, security.sql и owner_mfa_restore.sql. Почту вписывать не нужно.
--   Часть 1. Таблицы страницы «Инвентаризация ключей».
--   Часть 2. «Завершить входы» действует сразу; объявление владельца появляется у всех без обновления страницы.
--   Часть 3. Прочитанное сообщение больше не становится новым.

-- ═════════ Часть 1. Инвентаризация ключей: inv (Туран), permanent_inv, kerege_inv ═════════
-- Права строже, чем у остальных таблиц: здесь номера замков.
--   · читают и меняют — только те, кто может менять данные этого городка (camp_is_viewer = нет);
--   · итог городка (строка sum — только числа, без номеров) видят все вошедшие, для сводки по городкам;
--   · задания (n:…) создаёт и удаляет администратор, городок только отмечает «прочитано» и «выполнено»;
--   · журнал (g:…) только дополняется, автора записи ставит база.

create or replace function public.inv_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare adm boolean := public.is_admin(); k text := left(coalesce(new.id, old.id), 2); ex boolean;
begin
  if k = 'g:' and not adm then
    if tg_op <> 'INSERT' then raise exception 'Журнал инвентаризации нельзя менять'; end if;
    new.data := jsonb_set(new.data - 'mv', '{u}', to_jsonb(coalesce(auth.jwt()->>'email', '')));
  end if;
  if k = 'n:' and not adm then
    if tg_op = 'INSERT' then
      -- сайт пишет «вставить или обновить»: для уже существующего задания дальше сработает ветка обновления
      execute format('select exists (select 1 from public.%I where id = $1)', tg_table_name) into ex using new.id;
      if ex then return new; end if;
    end if;
    if tg_op <> 'UPDATE' then raise exception 'Задания отправляет и удаляет администратор'; end if;
    -- городок меняет только отметки
    new.data := old.data || jsonb_build_object('seen', coalesce(new.data->'seen', 'false'), 'done', coalesce(new.data->'done', 'false'), 'doneAt', coalesce(new.data->'doneAt', '""'));
  end if;
  return coalesce(new, old);
end $$;

do $$
declare p text; t text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    t := p || 'inv';
    execute format('create table if not exists public.%I (id text primary key, data jsonb not null, updated_at timestamptz not null default now())', t);
    execute format('create index if not exists %I on public.%I (updated_at)', t || '_updated_at_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists inv_sel on public.%I', t);
    execute format('drop policy if exists inv_ins on public.%I', t);
    execute format('drop policy if exists inv_upd on public.%I', t);
    execute format('drop policy if exists inv_del on public.%I', t);
    execute format('create policy inv_sel on public.%I for select to authenticated using (id = ''sum'' or not (select public.camp_is_viewer(%L)))', t, p);
    execute format('create policy inv_ins on public.%I for insert to authenticated with check (not (select public.camp_is_viewer(%L)))', t, p);
    execute format('create policy inv_upd on public.%I for update to authenticated using (not (select public.camp_is_viewer(%L))) with check (not (select public.camp_is_viewer(%L)))', t, p, p);
    execute format('create policy inv_del on public.%I for delete to authenticated using (not (select public.camp_is_viewer(%L)))', t, p);
    -- владелец без кода с телефона не видит ничего (owner_mfa_restore.sql)
    execute format('drop policy if exists mfa_gate on public.%I', t);
    execute format('create policy mfa_gate on public.%I as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', t);
    execute format('drop trigger if exists inv_guard on public.%I', t);
    execute format('create trigger inv_guard before insert or update or delete on public.%I for each row execute function public.inv_guard()', t);
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before insert or update on public.%I for each row execute function public.touch_updated_at()', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- восстановление из полной копии знает и новую таблицу (та же функция, что в owner_mfa_restore.sql)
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


-- ═════════ Часть 2. Завершение входов и объявление — сразу ═════════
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

drop policy if exists mfa_gate on public.sys;   -- в sys нет данных городков; завершённый вход должен получить сигнал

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

-- объявление, заморозка отчётов и «вход завершён» приходят на открытые страницы сразу
do $$ begin
  alter publication supabase_realtime add table public.sys;
exception when duplicate_object then null; end $$;

-- ═════════ Часть 3. Сообщения: отметка «прочитано» не теряется ═════════
create or replace function public.msg_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(auth.jwt()->>'email', ''); e text := lower(r);
begin
  if tg_op = 'INSERT' then
    new.data := jsonb_set(new.data, '{from}', to_jsonb(r));
    return new;
  end if;
  if tg_op = 'UPDATE' then
    -- «прочитано» только добавляется: двое открыли сообщение одновременно — остаются обе отметки, прочитанное не становится новым
    new.data := new.data || jsonb_build_object('read', (select coalesce(jsonb_agg(distinct x), '[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(old.data->'read') = 'array' then old.data->'read' else '[]'::jsonb end
        || case when jsonb_typeof(new.data->'read') = 'array' then new.data->'read' else '[]'::jsonb end) x));
    -- отправитель не меняется никогда: раньше администратор, открыв чужое сообщение, становился его автором
    if old.data ? 'from' then new.data := jsonb_set(new.data, '{from}', old.data->'from'); end if;
    if lower(coalesce(old.data->>'from', '')) = e or public.is_admin() then return new; end if;
    -- получатель: только «прочитано» и отметка о выселении переселённого
    new.data := old.data || jsonb_strip_nulls(jsonb_build_object('read', new.data->'read', 'xmvDone', new.data->'xmvDone'));
    return new;
  end if;
  if lower(coalesce(old.data->>'from', '')) <> e and not public.is_admin() then
    raise exception 'Удалить сообщение может только его автор или администратор';
  end if;
  return old;
end $$;

-- сайт сразу видит новые таблицы и функции
notify pgrst, 'reload schema';
select 'Готово: версия 104 подключена' as итог;
