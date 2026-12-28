-- Версия 112. Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run. Повторный запуск безопасен.
-- Нужен уже выполненный v108.sql (после этого файла v108.sql заново не запускайте). Почту вписывать не нужно.
-- Код горничной можно выдать заранее, до приезда: по имени и фамилии (и таб. №, если он известен). Уже выданные коды не меняются.
--   До заселения такой код на телефоне не принимается. Заселили в любом из трёх городков — код заработал сам, неделю его можно ввести.
do $$ begin
  if to_regclass('public.hk_staff') is null then raise exception 'Сначала выполните supabase/v108.sql'; end if;
end $$;
alter table public.hk_staff add column if not exists pre boolean not null default false;      -- выдан заранее, ещё ни разу не введён: ждёт заселения
alter table public.hk_staff add column if not exists emp text;                                -- таб. № (только у выданных заранее): по нему узнаём, даже если имя записали иначе

create or replace function public.hk_emp(p text) returns text
language sql immutable set search_path = public as $$ select nullif(ltrim(translate(lower(coalesce(p, '')), E' \t\r\n' || chr(160), ''), '0'), '') $$;
create or replace function public.hk_day(p text) returns date
language plpgsql immutable set search_path = public as $$ begin return left(p, 10)::date; exception when others then return null; end $$;

-- кто сейчас живёт в трёх городках: own — сотрудник EURASIA SERVICE SOLUTIONS, e — таб. №. Свои — всегда, все компании — p_all, и ещё те, чей таб. № в p_emp
create or replace function public.hk_live(p_all boolean, p_emp text[]) returns table (p text, id text, n text, w text[], k text, d text, own boolean, e text)
language sql stable security definer set search_path = public as $$
  select x.p, x.id, trim(concat_ws(' ', x.data->>'name', x.data->>'sur')), public.hk_words(concat_ws(' ', x.data->>'name', x.data->>'sur')), x.data->>'key', coalesce(x.data->>'in', ''), x.own, x.e
  from (select y.*, replace(coalesce(y.data->>'comp', ''), ' ', '') ~* 'eurasiaserv|euss|евразиясерв' own,
      nullif(ltrim(translate(lower(coalesce(y.data->>'emp', '')), E' \t\r\n' || chr(160), ''), '0'), '') e from (      -- то же, что hk_emp, но без вызова на каждую строку
      select '' p, id, data from public.people union all select 'permanent_', id, data from public.permanent_people union all select 'kerege_', id, data from public.kerege_people) y
    where y.data->>'gone' is null and coalesce(y.data->>'key', '') <> '') x
  where x.own or p_all or x.e = any(p_emp) $$;
-- это она: таб. № известен у обоих — решает он; иначе — имя (hk_same)
create or replace function public.hk_is(s public.hk_staff, w text[], own boolean, e text) returns boolean
language sql immutable set search_path = public as $$ select case when s.emp is not null and e is not null then s.emp = e else public.hk_same(s, w, own) end $$;
-- где она сейчас живёт (пусто — нигде). Сначала смотрим её прежнюю запись: телефоны спрашивают часто, а жильцов тысячи
create or replace function public.hk_find(s public.hk_staff) returns table (p text, id text, n text, w text[], k text, d text, own boolean)
language plpgsql stable security definer set search_path = public as $$
declare q jsonb; v text[];
begin
  if s.pid is not null and s.pcamp in ('', 'permanent_', 'kerege_') then
    execute format('select data from public.%I t where t.id = $1 and data->>''gone'' is null and coalesce(data->>''key'', '''') <> ''''', s.pcamp || 'people') into q using s.pid;
    v := public.hk_words(concat_ws(' ', q->>'name', q->>'sur'));
    if q is not null and public.hk_is(s, v, true, public.hk_emp(q->>'emp')) then
      return query select s.pcamp, s.pid, trim(concat_ws(' ', q->>'name', q->>'sur')), v, q->>'key', coalesce(q->>'in', ''), true;
      return;
    end if;
  end if;
  return query select r.p, r.id, r.n, r.w, r.k, r.d, r.own from public.hk_live(not s.own, case when s.emp is null then '{}'::text[] else array[s.emp] end) r
    where public.hk_is(s, r.w, r.own, r.e) order by r.d desc limit 1;
end $$;
-- до какого времени код принимает новый телефон. d — дата заезда, если она сейчас живёт: выданный заранее открыт неделю после заезда
create or replace function public.hk_until(s public.hk_staff, d text) returns timestamptz
language sql stable set search_path = public as $$
  select case when s.pre and d is not null then greatest(s.open, coalesce((public.hk_day(d) + 8)::timestamptz, now() + interval '7 days')) else s.open end $$;

-- вход по личному коду. Ответ: { tok } или { err: 'code' | 'used' | 'wait' }.
-- Выдан заранее, а её ещё не заселили — ответ тот же, что на неверный код: иначе заранее выданные коды можно вычислить перебором
create or replace function public.hk_login(p_code text, p_was text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); s public.hk_staff; a text;
begin
  perform pg_advisory_xact_lock(hashtext('adr.hk_login'));
  delete from public.hk_try where at < now() - interval '1 day';
  if public.hk_wait() then return jsonb_build_object('err', 'wait'); end if;
  select * into s from public.hk_staff where code = regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
  if s.pre then select f.d into a from public.hk_find(s) f; end if;                                       -- a — дата заезда; null — не живёт
  if s.id is null or not (coalesce(public.hk_until(s, a) > now(), false) or s.toks @> array[public.hk_hash(p_was)]) then
    insert into public.hk_try default values;
    return jsonb_build_object('err', case when s.id is null or (s.pre and a is null) then 'code' else 'used' end);
  end if;
  update public.hk_staff set toks = (toks || public.hk_hash(t))[greatest(1, cardinality(toks) - 3):],      -- не больше пяти телефонов
    open = case when s.pre then now() + interval '1 hour' else least(open, now() + interval '1 hour') end,  -- час в запас: оборвалась связь, iPhone открыл вторую копию
    pre = false where id = s.id;
  return jsonb_build_object('tok', t);
end $$;

-- ── для сайта: «Данные» → «Пользователи» → «Горничные» ──
create or replace function public.hk_admin() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a jsonb;
begin
  if not public.any_camp_editor() then raise exception 'Нет доступа'; end if;
  with r as materialized (select * from public.hk_live(exists (select 1 from public.hk_staff where not own), (select coalesce(array_agg(emp), '{}') from public.hk_staff where emp is not null)))
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'code', h.code, 'open', case when public.hk_until(h, l.d) > now() then public.hk_until(h, l.d) end, 'name', h.name, 'off', h.off, 'camp', h.camp, 'blocks', to_jsonb(h.blocks), 'at', h.at, 'seen', h.seen,
      'pre', h.pre, 'emp', h.emp, 'on', l.id is not null and not h.off, 'live', l.p, 'pid', l.id, 'k', l.k) order by (l.id is not null and not h.off) desc, h.name), '[]') into a
  from public.hk_staff h left join lateral (select * from r where (r.w && string_to_array(array_to_string(h.alias, ' '), ' ') or r.e = h.emp) and public.hk_is(h, r.w, r.own, r.e)   -- && — быстрый отсев
    order by (r.p is not distinct from h.pcamp and r.id is not distinct from h.pid) desc, r.d desc limit 1) l on true;
  return jsonb_build_object('v', 112, 'rows', a, 'wait', public.hk_wait(), 'bad', (select count(*) from public.hk_try where at > now() - interval '1 day'));
end $$;
-- чей это уже код: профиль, который сейчас открыт у этого жильца (пусто — кода нет)
create or replace function public.hk_owner(p_prefix text, p_person text) returns uuid
language sql stable security definer set search_path = public as $$
  select h.id from public.hk_live(true, '{}') x join public.hk_staff h on public.hk_is(h, x.w, x.own, x.e), lateral public.hk_find(h) f
  where x.p = p_prefix and x.id = p_person and f.p = x.p and f.id = x.id order by h.at limit 1 $$;
-- свободный код из 4 цифр
create or replace function public.hk_new_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text; n int := 0;
begin
  loop
    n := n + 1;
    if n > 5000 then raise exception 'Свободные коды закончились: удалите тех, кто больше не работает'; end if;
    c := (1000 + (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 9000))::text;
    continue when c ~ '^(\d)\1+$' or c in ('1234', '2345', '3456', '4567', '5678', '6789', '4321', '9876');      -- угадывают первыми
    -- через 500 неудач (выданы уже сотни кодов) похожие разрешаем, одинаковые — никогда
    exit when not exists (select 1 from public.hk_staff where code = c or (n <= 500 and public.hk_clash(code, c)));
  end loop;
  return c;
end $$;
-- выдать личный код жильцу. Код уже есть — вернёт его же (was) и снова разрешит вход. Ответ: список и id профиля
create or replace function public.hk_admin_add(p_prefix text, p_person text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; i uuid;
begin
  if not public.any_camp_editor() then raise exception 'Нет доступа'; end if;
  perform pg_advisory_xact_lock(hashtext('adr.hk_add'));                    -- два ресепшена нажали одновременно
  select * into r from public.hk_live(true, '{}') x where x.p = p_prefix and x.id = p_person;
  if r.id is null then raise exception 'Жилец не найден в базе. Если вы только что его заселили, дождитесь «синхронизировано» и повторите'; end if;
  if cardinality(r.w) < 2 then raise exception 'В «Проживании» нужны и имя, и фамилия'; end if;
  i := public.hk_owner(p_prefix, p_person);
  if i is not null then
    update public.hk_staff set open = now() + interval '7 days' where id = i;
    return public.hk_admin() || jsonb_build_object('id', i, 'was', true);
  end if;
  insert into public.hk_staff (code, open, name, alias, own, pcamp, pid) values (public.hk_new_code(), now() + interval '7 days', r.n, array[array_to_string(r.w, ' ')], r.own, r.p, r.id) returning id into i;
  return public.hk_admin() || jsonb_build_object('id', i, 'was', false);
end $$;
-- выдать код заранее: её ещё нет среди жильцов. p_own — сотрудник EURASIA SERVICE SOLUTIONS. Уже живёт — обычная выдача; код уже есть — вернёт его же (was)
create or replace function public.hk_admin_pre(p_name text, p_emp text, p_own boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.hk_staff; l record; i uuid;
begin
  if not public.any_camp_editor() then raise exception 'Нет доступа'; end if;
  s.name := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  s.alias := array[array_to_string(public.hk_words(s.name), ' ')]; s.own := coalesce(p_own, true); s.emp := public.hk_emp(p_emp);
  if cardinality(public.hk_words(s.name)) < 2 then raise exception 'Нужны и имя, и фамилия'; end if;
  if length(s.name) > 80 or length(s.emp) > 30 then raise exception 'Слишком длинное имя или табельный номер'; end if;
  select x.p, x.id into l from public.hk_live(true, '{}') x where public.hk_is(s, x.w, x.own, x.e) order by (x.e = s.emp) desc nulls last, x.d desc limit 1;
  if l.id is not null then return public.hk_admin_add(l.p, l.id); end if;
  perform pg_advisory_xact_lock(hashtext('adr.hk_add'));
  select h.id into i from public.hk_staff h where public.hk_is(h, public.hk_words(s.name), s.own, s.emp) order by h.at limit 1;
  if i is not null then
    update public.hk_staff set pre = true where id = i;                      -- телефон мог смениться: после заселения код снова примут
    return public.hk_admin() || jsonb_build_object('id', i, 'was', true);
  end if;
  insert into public.hk_staff (code, open, pre, name, alias, own, emp) values (public.hk_new_code(), now(), true, s.name, s.alias, s.own, s.emp) returning id into i;
  return public.hk_admin() || jsonb_build_object('id', i, 'was', false);
end $$;
-- off / on — отключить и включить, del — удалить, open — разрешить вход с нового телефона, free — снять паузу после неверных кодов, link — имя в новой записи написано иначе: привязать к жильцу (p_prefix, p_person)
create or replace function public.hk_admin_set(p_id uuid, p_act text, p_prefix text default null, p_person text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.any_camp_editor() then raise exception 'Нет доступа'; end if;
  if p_act in ('off', 'on') then update public.hk_staff set off = (p_act = 'off') where id = p_id;
  elsif p_act = 'del' then delete from public.hk_staff where id = p_id;
  elsif p_act = 'open' then update public.hk_staff set open = now() + interval '7 days' where id = p_id;
  elsif p_act = 'free' then delete from public.hk_try where at <= now();
  elsif p_act = 'link' then
    select * into r from public.hk_live(true, '{}') x where x.p = p_prefix and x.id = p_person;
    if r.id is null then raise exception 'Жилец не найден в базе. Если вы только что его заселили, дождитесь «синхронизировано» и повторите'; end if;
    if public.hk_owner(p_prefix, p_person) <> p_id then raise exception 'У этого человека уже есть свой код'; end if;
    update public.hk_staff set alias = alias || array_to_string(r.w, ' '), own = own and r.own, pcamp = r.p, pid = r.id, emp = case when emp is not null then r.e end where id = p_id;
  else raise exception 'Неизвестное действие'; end if;
  return public.hk_admin();
end $$;
drop function if exists public.hk_people(boolean);      -- заменена на hk_live

do $$
declare f text;
begin
  -- внутренние: снаружи не вызываются
  foreach f in array array['hk_emp(text)', 'hk_day(text)', 'hk_live(boolean, text[])', 'hk_is(public.hk_staff, text[], boolean, text)', 'hk_find(public.hk_staff)', 'hk_until(public.hk_staff, text)', 'hk_owner(text, text)', 'hk_new_code()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['hk_admin()', 'hk_admin_add(text, text)', 'hk_admin_pre(text, text, boolean)', 'hk_admin_set(uuid, text, text, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  execute 'revoke all on function public.hk_login(text, text) from public';
  execute 'grant execute on function public.hk_login(text, text) to anon, authenticated';
end $$;
notify pgrst, 'reload schema';

-- Проверка: должно быть «готово».
select case when to_regprocedure('public.hk_admin_pre(text, text, boolean)') is not null and to_regprocedure('public.hk_people(boolean)') is null then 'готово' else 'ошибка' end as "Версия 112",
  (select count(*) from public.hk_staff) as "Кодов выдано";
