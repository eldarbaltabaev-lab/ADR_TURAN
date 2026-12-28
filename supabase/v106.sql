-- Версия 106. Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run. Повторный запуск безопасен.
-- Нужны уже выполненные owner.sql, security.sql, owner_mfa_restore.sql, keys.sql и v104.sql. Почту вписывать не нужно.
-- СНАЧАЛА запустите v106_check.sql: он ничего не меняет и показывает, кто какие городки увидит после этого файла.
--   Часть 1. Доступ по городкам: каждый видит только тот городок, в списке пользователей которого он есть.
--            Все три — владелец, администраторы и те, кому дан «Просмотр всех трёх городков».
--   Часть 2. Работа между городками без доступа к чужой базе: поиск человека и отправка записей Enclosement.
--   Часть 3. Приложение горничных: видит только номера комнат к заезду и меняет только отметку «комната готова».

-- ═════════ Часть 1. Доступ по городкам ═════════
-- список пользователей городка (kv, id = 'roles'): { почта: { role: 'editor' | 'viewer', hk: горничная, all: просмотр всех городков } }
create or replace function public.camp_roles(p_prefix text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if p_prefix is null or p_prefix not in ('', 'permanent_', 'kerege_') then raise exception 'Нет такого городка'; end if;
  execute format('select data->''v'' from public.%I where id = ''roles''', p_prefix || 'kv') into v;
  return case when jsonb_typeof(v) = 'object' then v else '{}'::jsonb end;
end $$;
revoke all on function public.camp_roles(text) from public, anon, authenticated;

-- доступ учётной записи к городку: full — полный, view — просмотр, hk — только приложение горничных, none — нет.
-- Список городка пуст — как раньше, полный доступ, но только тем, кого нет в списках других городков
create or replace function public.camp_access_of(p_email text, p_prefix text, p_admin boolean) returns text
language plpgsql stable security definer set search_path = public as $$
declare e text := lower(coalesce(p_email, '')); v jsonb := public.camp_roles(p_prefix); q text; o jsonb; seen boolean := false; al boolean := false; r text;
begin
  if e = '' then return 'none'; end if;
  if p_admin then return 'full'; end if;
  foreach q in array array['', 'permanent_', 'kerege_'] loop
    o := public.camp_roles(q)->e;
    if o is not null then
      seen := true;
      if coalesce(o->>'all', '') = 'true' then al := true; end if;
    end if;
  end loop;
  o := v->e;
  r := case
    when o is not null then case when coalesce(o->>'hk', '') = 'true' then 'hk' when coalesce(o->>'role', 'editor') = 'viewer' then 'view' else 'full' end
    when v = '{}'::jsonb and not seen then 'full'
    else 'none' end;
  if al and r in ('none', 'hk') then r := 'view'; end if;
  return r;
end $$;
revoke all on function public.camp_access_of(text, text, boolean) from public, anon, authenticated;

-- доступ вошедшего. wait — вход не подтверждён (завершён или нужен код с телефона): сайт ничего не решает
create or replace function public.camp_access(p_prefix text) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.mfa_ok() then return 'wait'; end if;
  return public.camp_access_of(auth.jwt()->>'email', p_prefix, public.is_admin());
end $$;
revoke all on function public.camp_access(text) from public, anon;
grant execute on function public.camp_access(text) to authenticated;

create or replace function public.camp_reader(p_prefix text) returns boolean
language sql stable security definer set search_path = public as $$ select public.camp_access(p_prefix) in ('full', 'view') $$;
create or replace function public.camp_member() returns boolean
language sql stable security definer set search_path = public as $$ select public.camp_reader('') or public.camp_reader('permanent_') or public.camp_reader('kerege_') $$;
revoke all on function public.camp_reader(text) from public, anon;
revoke all on function public.camp_member() from public, anon;
grant execute on function public.camp_reader(text) to authenticated;
grant execute on function public.camp_member() to authenticated;

-- кто может менять данные городка: на этой функции стоят все прежние правила записи
create or replace function public.camp_is_viewer(prefix text) returns boolean
language sql stable security definer set search_path = public as $$ select public.camp_access(prefix) <> 'full' $$;
grant execute on function public.camp_is_viewer(text) to authenticated;

do $$
declare p text; t text; c text; k text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    foreach t in array array['rooms', 'people', 'assign', 'book', 'enc', 'kv', 'comments', 'hist', 'keys'] loop
      if to_regclass('public.' || p || t) is null then continue; end if;
      c := format('(select public.camp_reader(%L))', p);
      foreach k in array array['camp_only', 'camp_only_ins', 'camp_only_upd', 'camp_only_del'] loop
        execute format('drop policy if exists %I on public.%I', k, p || t);
      end loop;
      -- общее для всех городков: список активных сотрудников (~act:…) и списки пользователей (кому написать сообщение)
      execute format('create policy camp_only on public.%I as restrictive for select to authenticated using (%s)', p || t,
        case when t = 'kv' then c || ' or ((id like ''~act:%'' or id = ''roles'') and (select public.camp_member()))' else c end);
      execute format('create policy camp_only_ins on public.%I as restrictive for insert to authenticated with check (%s)', p || t, c);
      execute format('create policy camp_only_upd on public.%I as restrictive for update to authenticated using (%s) with check (%s)', p || t, c, c);
      execute format('create policy camp_only_del on public.%I as restrictive for delete to authenticated using (%s)', p || t, c);
    end loop;
    -- итог инвентаризации (числа) — всем, у кого есть хоть один городок; комнаты и номера замков — как в v104.sql
    if to_regclass('public.' || p || 'inv') is not null then
      execute format('drop policy if exists camp_only on public.%I', p || 'inv');
      execute format('create policy camp_only on public.%I as restrictive for all to authenticated using ((select public.camp_member())) with check ((select public.camp_member()))', p || 'inv');
    end if;
  end loop;
  -- общие на три городка: сообщения и рейтинг
  foreach t in array array['msgs', 'rates', 'permanent_msgs', 'kerege_msgs'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists camp_only on public.%I', t);
    execute format('create policy camp_only on public.%I as restrictive for all to authenticated using ((select public.camp_member())) with check ((select public.camp_member()))', t);
  end loop;
end $$;

-- ═════════ Часть 2. Между городками ═════════
-- кто живёт и закреплён в другом городке: только ФИО, таб. №, компания и комната. Нужно для поиска, заселения и импорта прибытий
create or replace function public.camp_find(p_prefix text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a jsonb; b jsonb; q text := $q$select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id', data->'id', 'name', data->'name', 'sur', data->'sur', 'emp', data->'emp', 'comp', data->'comp', 'key', data->'key', 'shift', data->'shift'))), '[]')
    from public.%I where data->>'gone' is null$q$;
begin
  perform public.camp_roles(p_prefix);
  if not public.any_camp_editor() and not public.camp_reader(p_prefix) then raise exception 'Нет доступа'; end if;
  execute format(q, p_prefix || 'people') into a;
  execute format(q, p_prefix || 'assign') into b;
  return jsonb_build_object('people', a, 'assign', b);
end $$;

-- Enclosement другого городка: записи указанных дней (чтобы не задвоить) и запись прибытий и отправлений туда
create or replace function public.enc_peek(p_prefix text, p_days text[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a jsonb;
begin
  perform public.camp_roles(p_prefix);
  if not public.any_camp_editor() then raise exception 'Нет доступа'; end if;
  if coalesce(array_length(p_days, 1), 0) > 62 then raise exception 'Слишком много дней'; end if;
  execute format('select coalesce(jsonb_agg(data), ''[]'') from public.%I where data->>''date'' = any($1)', p_prefix || 'enc') into a using p_days;
  return a;
end $$;

create or replace function public.enc_put(p_prefix text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform public.camp_roles(p_prefix);
  if not public.any_camp_editor() then raise exception 'Нет доступа'; end if;
  if jsonb_array_length(p_rows) > 3000 then raise exception 'Слишком много записей'; end if;
  execute format('insert into public.%I (id, data, updated_at) select r->>''id'', r, now() from jsonb_array_elements($1) r
      where coalesce(r->>''id'', '''') <> '''' and r->>''type'' in (''in'', ''out'')
    on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at', p_prefix || 'enc') using p_rows;
  get diagnostics n = row_count;
  return n;
end $$;

-- ═════════ Часть 3. Приложение горничных ═════════
create or replace function public.hk_can(p_prefix text) returns boolean
language sql stable security definer set search_path = public as $$ select public.camp_access(p_prefix) in ('full', 'hk') $$;

create or replace function public.hk_camps() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(p), '[]') from unnest(array['', 'permanent_', 'kerege_']) p where public.hk_can(p) $$;

-- комнаты к заезду на указанные дни: без имён, таб. № и компаний
create or replace function public.hk_list(p_prefix text, p_days text[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a jsonb; camp text := case p_prefix when '' then 'turan' else rtrim(p_prefix, '_') end;
begin
  if not public.hk_can(p_prefix) then raise exception 'Нет доступа'; end if;
  if coalesce(array_length(p_days, 1), 0) > 7 then raise exception 'Слишком много дней'; end if;
  execute format($q$
    with e as (
      select id, data->>'date' d, coalesce(data->>'time', '') t, upper(trim(coalesce(data->>'block', ''))) b, trim(coalesce(data->>'room', '')) r,
        coalesce(data->>'ready', '') = 'true' ready, coalesce(data->>'done', '') = 'true' done
      from public.%1$I
      where data->>'type' = 'in' and data->>'date' = any($1) and coalesce(data->>'del', '') not in ('true', '1') and coalesce(data->>'vg', '') in ($2, '')
    ), l as (select data->>'key' k, count(*) n from public.%2$I where data->>'gone' is null group by 1)
    select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'date', e.d, 'time', e.t, 'b', e.b, 'r', e.r, 'ready', e.ready, 'done', e.done, 'live', coalesce(l.n, 0))), '[]')
    from e left join l on l.k = e.b || '|' || e.r where e.b <> '' and e.r <> ''$q$, p_prefix || 'enc', p_prefix || 'people')
    into a using p_days, camp;
  return a;
end $$;

-- отметка «комната готова»: меняет только её, пишет в историю городка, кто и когда. Возвращает, сколько записей изменено
create or replace function public.hk_ready(p_prefix text, p_ids text[], p_on boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0; i text; d jsonb; h text; me text := coalesce(auth.jwt()->>'email', '');
  t text := to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if not public.hk_can(p_prefix) then raise exception 'Нет доступа'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 20 then raise exception 'Слишком много записей'; end if;
  foreach i in array p_ids loop
    execute format('select data from public.%I where id = $1 for update', p_prefix || 'enc') into d using i;
    if d is null or coalesce(d->>'type', '') <> 'in' or coalesce(d->>'done', '') = 'true' or (coalesce(d->>'ready', '') = 'true') = p_on then continue; end if;
    d := case when p_on then d || jsonb_build_object('ready', true, 'rdBy', me, 'rdAt', t) else d - 'ready' - 'rdBy' - 'rdAt' end;
    execute format('update public.%I set data = $2, updated_at = now() where id = $1', p_prefix || 'enc') using i, d;
    h := 'h' || (extract(epoch from clock_timestamp()) * 1000000)::bigint || floor(random() * 1000)::int;
    perform set_config('adr.hk', '1', true);
    execute format('insert into public.%I (id, data) values ($1, $2)', p_prefix || 'hist') using h, jsonb_build_object('id', h, 'at', t, 'u', me,
      'a', case when p_on then 'Комната готова' else 'Комната не готова' end,
      'd', concat_ws(' · ', nullif(trim(concat_ws(' ', d->>'name', d->>'sur')), ''), concat_ws('-', d->>'block', d->>'room'), 'приложение горничных'));
    perform set_config('adr.hk', '', true);
    n := n + 1;
  end loop;
  return n;
end $$;

-- история: «просмотр» пишет только о комментариях и сообщениях; отметку горничной пишет сама база (hk_ready)
create or replace function public.hist_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(auth.jwt()->>'email', '');
begin
  if coalesce(current_setting('adr.hk', true), '') <> '1' and public.camp_is_viewer(tg_argv[0])
    and coalesce(new.data->>'a', '') not ilike 'коммент%' and coalesce(new.data->>'a', '') not ilike 'сообщен%' then
    raise exception 'Только просмотр: в историю городка писать нельзя';
  end if;
  new.data := jsonb_set(new.data, '{u}', to_jsonb(r));
  return new;
end $$;

do $$
declare f text;
begin
  foreach f in array array['camp_find(text)', 'enc_peek(text, text[])', 'enc_put(text, jsonb)', 'hk_can(text)', 'hk_camps()', 'hk_list(text, text[])', 'hk_ready(text, text[], boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
notify pgrst, 'reload schema';

-- Проверка: кто что видит теперь
select lower(u.email) as "Почта",
  case public.camp_access_of(u.email, '', a.x) when 'full' then 'полный' when 'view' then 'просмотр' when 'hk' then 'горничная' else '—' end as "Туран",
  case public.camp_access_of(u.email, 'permanent_', a.x) when 'full' then 'полный' when 'view' then 'просмотр' when 'hk' then 'горничная' else '—' end as "Перманент",
  case public.camp_access_of(u.email, 'kerege_', a.x) when 'full' then 'полный' when 'view' then 'просмотр' when 'hk' then 'горничная' else '—' end as "Кереге"
from auth.users u cross join lateral (select exists (select 1 from public.owner where id = lower(u.email)) or exists (select 1 from public.admins where id = lower(u.email)) as x) a
where u.email is not null order by 1;
