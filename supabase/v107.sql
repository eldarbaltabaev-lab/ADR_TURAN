-- Версия 107. Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run. Повторный запуск безопасен.
-- Нужны уже выполненные owner.sql, security.sql, owner_mfa_restore.sql, keys.sql и v104.sql. Почту вписывать не нужно.
-- СНАЧАЛА запустите v107_check.sql: он ничего не меняет и показывает, кто какие городки увидит после этого файла.
--   Часть 1. Доступ по городкам: каждый видит только тот городок, в списке пользователей которого он есть.
--            Все три — владелец, администраторы и те, кому дан «Просмотр всех трёх городков».
--   Часть 2. Работа между городками без доступа к чужой базе: поиск человека и отправка записей Enclosement.
--   Часть 3. Приложение горничных: регистрируются сами по коду, работают, пока живут в одном из городков. Код — внизу, в результате.

-- ═════════ Часть 1. Доступ по городкам ═════════
-- список пользователей городка (kv, id = 'roles'): { почта: { role: 'editor' | 'viewer', all: просмотр всех городков } }
create or replace function public.camp_roles(p_prefix text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if p_prefix is null or p_prefix not in ('', 'permanent_', 'kerege_') then raise exception 'Нет такого городка'; end if;
  execute format('select data->''v'' from public.%I where id = ''roles''', p_prefix || 'kv') into v;
  return case when jsonb_typeof(v) = 'object' then v else '{}'::jsonb end;
end $$;
revoke all on function public.camp_roles(text) from public, anon, authenticated;

-- доступ учётной записи к городку: full — полный, view — просмотр, none — нет.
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
    when o is not null then case when coalesce(o->>'role', 'editor') = 'viewer' then 'view' else 'full' end
    when v = '{}'::jsonb and not seen then 'full'
    else 'none' end;
  if al and r = 'none' then r := 'view'; end if;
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

-- ═════════ Часть 3. Приложение горничных «Готовность комнат» ═════════
-- Учётные записи не нужны: горничная один раз вводит код, имя и фамилию, дальше телефон помнит её ключ (в базе — только его отпечаток).
-- Профиль работает, пока она числится жильцом любого из трёх городков (сотрудники EURASIA SERVICE SOLUTIONS).
-- Выселили — профиль закрыт, заселили снова — открылся сам. Это проверяется при каждом обращении.
drop function if exists public.hk_list(text, text[]);
drop function if exists public.hk_ready(text, text[], boolean);
drop function if exists public.hk_can(text);
drop function if exists public.hk_camps();

create table if not exists public.hk_staff (
  id uuid primary key default gen_random_uuid(),
  name text not null, sur text not null,
  w text[] not null,                       -- имя и фамилия в общем виде (hk_words)
  alias text[] not null default '{}',      -- как она записана в ADR, если написание другое: подтвердила сама или привязал ресепшен
  anyc boolean not null default false,     -- привязал ресепшен: компания может быть любой
  toks text[] not null default '{}',       -- отпечатки ключей её телефонов
  camp text, blocks text[] not null default '{}',   -- где сейчас работает
  lcamp text, din text,                    -- где жила и дата заезда, когда выбирала блок: новая вахта — спросим снова
  pcamp text, pid text,                    -- её запись в «Проживании»
  off boolean not null default false,      -- отключена вручную
  at timestamptz not null default now(), seen timestamptz
);
create table if not exists public.hk_code (id int primary key default 1 check (id = 1), code text not null, at timestamptz not null default now());
create table if not exists public.hk_try (at timestamptz not null default now());      -- неверные коды: защита от подбора
insert into public.hk_code (code) values ((100000 + floor(random() * 900000))::int::text) on conflict (id) do nothing;
do $$
declare t text;
begin
  foreach t in array array['hk_staff', 'hk_code', 'hk_try'] loop      -- напрямую таблицы закрыты всем, только через функции ниже
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- «Айгерим Жанова» и «Zhanova Aygerim» → одни и те же слова {aigerim, janova}
create or replace function public.hk_words(p text) returns text[]
language sql immutable set search_path = public as $$
  with a as (select translate(replace(replace(replace(lower(translate(coalesce(p, ''), 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯӘҒҚҢӨҰҮҺІ', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюяәғқңөұүһі')), 'ч', 'ch'), 'ш', 'sh'), 'щ', 'sh'),
      'абвгдеёжзийклмнопрстуфхцыэюяәғқңөұүһіъь', 'abvgdeejziiklmnoprstufhcieuaagknouuhi') s),
  b as (select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(s, 'shch|sch', 'sh', 'g'), 'dzh|zh|dj', 'j', 'g'), 'kh', 'h', 'g'), 'gh', 'g', 'g'), 'ts|tz', 'c', 'g') s from a),
  c as (select replace(replace(replace(replace(replace(s, 'ph', 'f'), 'x', 'ks'), 'q', 'k'), 'w', 'v'), 'y', 'i') s from b),
  d as (select regexp_replace(regexp_replace(regexp_replace(s, 'i+', 'i', 'g'), 'i([aeou])', '\1', 'g'), '(.)\1+', '\1', 'g') s from c)
  select coalesce(array_agg(distinct x order by x), '{}') from d, regexp_split_to_table(d.s, '[^a-z]+') x where length(x) > 1 $$;

-- отличие в 1 букву (в длинных словах — в 2)
create or replace function public.hk_near(a text, b text) returns boolean
language plpgsql immutable set search_path = public as $$
declare m int := case when length(a) >= 6 then 2 else 1 end; p int[]; c int[]; i int; j int;
begin
  if a = b then return true; end if;
  if abs(length(a) - length(b)) > m then return false; end if;
  p := array(select generate_series(0, length(b)));
  for i in 1..length(a) loop
    c := array[i];
    for j in 1..length(b) loop
      c := c || least(p[j + 1] + 1, c[j] + 1, p[j] + case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end);
    end loop;
    p := c;
  end loop;
  return p[length(b) + 1] <= m;
end $$;

-- кто сейчас живёт в трёх городках: own — сотрудник EURASIA SERVICE SOLUTIONS; p_all — все компании
create or replace function public.hk_people(p_all boolean) returns table (p text, id text, n text, w text[], k text, d text, own boolean)
language sql stable security definer set search_path = public as $$
  select x.p, x.id, trim(concat_ws(' ', x.data->>'name', x.data->>'sur')), public.hk_words(concat_ws(' ', x.data->>'name', x.data->>'sur')), x.data->>'key', coalesce(x.data->>'in', ''), x.own
  from (select y.*, replace(coalesce(y.data->>'comp', ''), ' ', '') ~* 'eurasiaserv|euss|евразиясерв' own from (
      select '' p, id, data from public.people union all select 'permanent_', id, data from public.permanent_people union all select 'kerege_', id, data from public.kerege_people) y
    where y.data->>'gone' is null and coalesce(y.data->>'key', '') <> '') x
  where x.own or p_all $$;
-- это один и тот же человек: все слова совпали (лишнее отчество не мешает) или написание из ADR подтверждено раньше
create or replace function public.hk_same(s public.hk_staff, w text[], own boolean) returns boolean
language sql immutable set search_path = public as $$
  select (own or s.anyc) and cardinality(w) >= 2 and ((not s.anyc and (w @> s.w or s.w @> w)) or array_to_string(w, ' ') = any(s.alias)) $$;
-- где она сейчас живёт (пусто — нигде). Сначала смотрим её прежнюю запись: телефоны спрашивают часто, а жильцов тысячи
create or replace function public.hk_find(s public.hk_staff) returns table (p text, id text, n text, w text[], k text, d text, own boolean)
language plpgsql stable security definer set search_path = public as $$
declare q jsonb; v text[];
begin
  if s.pid is not null and s.pcamp in ('', 'permanent_', 'kerege_') then
    execute format('select data from public.%I t where t.id = $1 and data->>''gone'' is null and coalesce(data->>''key'', '''') <> ''''', s.pcamp || 'people') into q using s.pid;
    v := public.hk_words(concat_ws(' ', q->>'name', q->>'sur'));
    if q is not null and (public.hk_same(s, v, true)) then
      return query select s.pcamp, s.pid, trim(concat_ws(' ', q->>'name', q->>'sur')), v, q->>'key', coalesce(q->>'in', ''), true;
      return;
    end if;
  end if;
  return query select r.* from public.hk_people(s.anyc) r where public.hk_same(s, r.w, r.own) order by r.d desc limit 1;
end $$;

create or replace function public.hk_hash(p_tok text) returns text
language sql immutable set search_path = public as $$ select encode(sha256(convert_to(coalesce(p_tok, ''), 'UTF8')), 'hex') $$;
create or replace function public.hk_blocks(p_prefix text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a jsonb;
begin
  perform public.camp_roles(p_prefix);
  execute format('select coalesce(jsonb_agg(distinct upper(trim(data->>''b''))), ''[]'') from public.%I where coalesce(trim(data->>''b''), '''') <> ''''', p_prefix || 'rooms') into a;
  return a;
end $$;

-- два профиля одного жильца (зарегистрировалась на новом телефоне и написала имя иначе) — в один, отключённый остаётся отключённым
create or replace function public.hk_merge(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.hk_staff; o public.hk_staff; r record;
begin
  select * into s from public.hk_staff where id = p_id;
  select * into r from public.hk_find(s);
  if r.id is null then return; end if;
  update public.hk_staff set pcamp = r.p, pid = r.id where id = s.id;
  select * into o from public.hk_staff where id <> s.id and pcamp = r.p and pid = r.id order by at limit 1;
  if o.id is null then return; end if;
  update public.hk_staff set toks = (o.toks || s.toks)[greatest(1, cardinality(o.toks || s.toks) - 4):], alias = o.alias || array_to_string(r.w, ' '), off = o.off or s.off where id = o.id;
  delete from public.hk_staff where id = s.id;
end $$;

-- что показать на телефоне. p_like — подсказать похожих, если среди проживающих её нет
create or replace function public.hk_state(p_tok text, p_like boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.hk_staff; r record; o jsonb; l jsonb := '[]';
begin
  select * into s from public.hk_staff where toks @> array[public.hk_hash(p_tok)];
  if s.id is null then return jsonb_build_object('no', true); end if;
  o := jsonb_build_object('name', s.name, 'sur', s.sur, 'off', s.off, 'on', false);
  if s.seen is null or s.seen < now() - interval '1 minute' then update public.hk_staff set seen = now() where id = s.id; end if;
  if s.off then return o; end if;
  select * into r from public.hk_find(s);
  if r.id is null then
    if p_like then
      select coalesce(jsonb_agg(jsonb_build_object('p', q.p, 'id', q.id, 'n', q.n, 'k', replace(q.k, '|', '-'))), '[]') into l from (
        select x.* from public.hk_people(false) x
        where cardinality(x.w) >= 2 and (select count(*) from unnest(s.w) a where exists (select 1 from unnest(x.w) b where public.hk_near(a, b) or (length(a) >= 4 and left(a, 4) = left(b, 4)))) >= 2
        order by x.n limit 5) q;
    end if;
    return o || jsonb_build_object('like', l);
  end if;
  if s.pid is distinct from r.id or s.pcamp is distinct from r.p then update public.hk_staff set pcamp = r.p, pid = r.id where id = s.id; end if;
  return o || jsonb_build_object('on', true, 'live', r.p, 'camp', case when s.lcamp is distinct from r.p then r.p else coalesce(s.camp, r.p) end,
    'blocks', case when s.lcamp is distinct from r.p then '[]' else to_jsonb(s.blocks) end,      -- другой городок: блоки там свои, выбирает заново
    'ask', cardinality(s.blocks) = 0 or s.lcamp is distinct from r.p or s.din is distinct from r.d);
end $$;

-- регистрация. Ответ: { tok } или { err: 'code' | 'wait' | 'name' }
create or replace function public.hk_join(p_code text, p_name text, p_sur text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 40); f text := left(regexp_replace(trim(coalesce(p_sur, '')), '\s+', ' ', 'g'), 40);
  t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); k text[]; i uuid;
begin
  perform pg_advisory_xact_lock(hashtext('adr.hk_join'));
  delete from public.hk_try where at < now() - interval '1 day';
  if (select count(*) from public.hk_try where at > now() - interval '15 minutes') >= 30 then return jsonb_build_object('err', 'wait'); end if;
  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') is distinct from (select code from public.hk_code) then
    insert into public.hk_try default values;
    return jsonb_build_object('err', 'code');
  end if;
  n := upper(left(n, 1)) || substr(n, 2); f := upper(left(f, 1)) || substr(f, 2);
  k := public.hk_words(n || ' ' || f);
  if cardinality(public.hk_words(n)) = 0 or cardinality(public.hk_words(f)) = 0 or cardinality(k) < 2 then return jsonb_build_object('err', 'name'); end if;
  select id into i from public.hk_staff where w = k order by at limit 1;               -- тот же человек на новом телефоне
  if i is null then
    insert into public.hk_staff (name, sur, w, toks) values (n, f, k, array[public.hk_hash(t)]) returning id into i;
  else
    update public.hk_staff set toks = (toks || public.hk_hash(t))[greatest(1, cardinality(toks) - 3):] where id = i;
  end if;
  perform public.hk_merge(i);
  return jsonb_build_object('tok', t);
end $$;

create or replace function public.hk_me(p_tok text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o jsonb := public.hk_state(p_tok, true);
begin
  if o->>'on' = 'true' then o := o || jsonb_build_object('all', jsonb_build_object('', public.hk_blocks(''), 'permanent_', public.hk_blocks('permanent_'), 'kerege_', public.hk_blocks('kerege_'))); end if;
  return o;
end $$;

-- «Это я»: в ADR имя написано иначе. Принимаются только похожие — те, что сама база и предложила
create or replace function public.hk_iam(p_tok text, p_prefix text, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o jsonb := public.hk_state(p_tok, true); i uuid;
begin
  if not exists (select 1 from jsonb_array_elements(coalesce(o->'like', '[]')) x where x->>'p' = p_prefix and x->>'id' = p_id) then return public.hk_me(p_tok); end if;
  update public.hk_staff s set alias = s.alias || array_to_string(r.w, ' ') from public.hk_people(false) r
    where s.toks @> array[public.hk_hash(p_tok)] and r.p = p_prefix and r.id = p_id returning s.id into i;
  perform public.hk_merge(i);
  return public.hk_me(p_tok);
end $$;

-- где работает сейчас: городок и блоки
create or replace function public.hk_work(p_tok text, p_prefix text, p_blocks text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.hk_staff; r record; b text[]; h text;
begin
  select * into s from public.hk_staff where toks @> array[public.hk_hash(p_tok)] and not off;
  select * into r from public.hk_find(s);
  if s.id is null or r.id is null then return public.hk_me(p_tok); end if;
  select array_agg(x) into b from jsonb_array_elements_text(public.hk_blocks(p_prefix)) x where x = any(p_blocks);
  if b is null then return public.hk_me(p_tok); end if;
  update public.hk_staff set camp = p_prefix, blocks = b, lcamp = r.p, din = r.d where id = s.id;
  if s.camp is distinct from p_prefix or not (s.blocks @> b and b @> s.blocks) then
    h := 'h' || (extract(epoch from clock_timestamp()) * 1000000)::bigint || floor(random() * 1000)::int;
    perform set_config('adr.hk', '1', true);
    execute format('insert into public.%I (id, data) values ($1, $2)', p_prefix || 'hist') using h, jsonb_build_object('id', h,
      'at', to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'u', s.name || ' ' || s.sur, 'a', 'Горничная: блок', 'd', s.name || ' ' || s.sur || ' · ' || array_to_string(b, ', '));
    perform set_config('adr.hk', '', true);
  end if;
  return public.hk_me(p_tok);
end $$;

-- комнаты к заезду в её городке на указанные дни: без имён, таб. № и компаний
create or replace function public.hk_list(p_tok text, p_days text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o jsonb := public.hk_state(p_tok, false); a jsonb; c text := o->>'camp';
begin
  if coalesce(o->>'on', '') <> 'true' then return o; end if;
  if coalesce(array_length(p_days, 1), 0) > 7 then raise exception 'Слишком много дней'; end if;
  execute format($q$
    with e as (
      select id, data->>'date' d, coalesce(data->>'time', '') t, upper(trim(coalesce(data->>'block', ''))) b, trim(coalesce(data->>'room', '')) r,
        coalesce(data->>'ready', '') = 'true' ready, coalesce(data->>'done', '') = 'true' done
      from public.%1$I
      where data->>'type' = 'in' and data->>'date' = any($1) and coalesce(data->>'del', '') not in ('true', '1') and coalesce(data->>'vg', '') in ($2, '')
    ), l as (select data->>'key' k, count(*) n from public.%2$I where data->>'gone' is null group by 1)
    select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'date', e.d, 'time', e.t, 'b', e.b, 'r', e.r, 'ready', e.ready, 'done', e.done, 'live', coalesce(l.n, 0))), '[]')
    from e left join l on l.k = e.b || '|' || e.r where e.b <> '' and e.r <> ''$q$, c || 'enc', c || 'people')
    into a using p_days, case c when '' then 'turan' else rtrim(c, '_') end;
  return o || jsonb_build_object('rooms', a);
end $$;

-- отметка «комната готова»: меняет только её, пишет в историю городка, кто и когда. Возвращает, сколько записей изменено
create or replace function public.hk_ready(p_tok text, p_prefix text, p_ids text[], p_on boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0; i text; d jsonb; h text; o jsonb := public.hk_state(p_tok, false); me text := concat_ws(' ', o->>'name', o->>'sur');
  t text := to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  perform public.camp_roles(p_prefix);
  if coalesce(o->>'on', '') <> 'true' then raise exception 'Профиль закрыт'; end if;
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

-- ── для сайта: «Данные» → «Пользователи» → «Горничные» (те, кто может менять данные хотя бы одного городка) ──
create or replace function public.hk_boss() returns boolean            -- новый код — администратор: он один на три городка
language sql stable security definer set search_path = public as $$ select public.is_admin() or (not exists (select 1 from public.admins) and public.any_camp_editor()) $$;
create or replace function public.hk_admin() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a jsonb;
begin
  if not public.any_camp_editor() then raise exception 'Нет доступа'; end if;
  with r as materialized (select * from public.hk_people(exists (select 1 from public.hk_staff where anyc)))
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'sur', h.sur, 'off', h.off, 'camp', h.camp, 'blocks', to_jsonb(h.blocks), 'at', h.at, 'seen', h.seen,
      'on', l.id is not null and not h.off, 'live', l.p, 'k', l.k, 'n', l.n) order by (l.id is not null and not h.off) desc, h.sur, h.name), '[]') into a
  from public.hk_staff h left join lateral (select * from r where public.hk_same(h, r.w, r.own)
    order by (r.p is not distinct from h.pcamp and r.id is not distinct from h.pid) desc, r.d desc limit 1) l on true;
  return jsonb_build_object('code', (select code from public.hk_code), 'boss', public.hk_boss(), 'rows', a);
end $$;
-- off / on — отключить и включить, del — удалить, link — привязать к жильцу (p_prefix, p_person)
create or replace function public.hk_admin_set(p_id uuid, p_act text, p_prefix text default null, p_person text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.any_camp_editor() then raise exception 'Нет доступа'; end if;
  if p_act in ('off', 'on') then update public.hk_staff set off = (p_act = 'off') where id = p_id;
  elsif p_act = 'del' then delete from public.hk_staff where id = p_id;
  elsif p_act = 'link' then
    select * into r from public.hk_people(true) x where x.p = p_prefix and x.id = p_person;
    if r.id is null then raise exception 'Жилец не найден'; end if;
    update public.hk_staff set alias = array[array_to_string(r.w, ' ')], anyc = not r.own, pcamp = r.p, pid = r.id where id = p_id;
  else raise exception 'Неизвестное действие'; end if;
  return public.hk_admin();
end $$;
create or replace function public.hk_code_new() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.hk_boss() then raise exception 'Новый код создаёт администратор'; end if;
  update public.hk_code set code = (100000 + floor(random() * 900000))::int::text, at = now() where id = 1;
  delete from public.hk_try where at <= now();
  return public.hk_admin();
end $$;

-- история: «просмотр» пишет только о комментариях и сообщениях; действия горничной пишет сама база, с её именем
create or replace function public.hist_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(auth.jwt()->>'email', '');
begin
  if coalesce(current_setting('adr.hk', true), '') = '1' then return new; end if;
  if public.camp_is_viewer(tg_argv[0]) and coalesce(new.data->>'a', '') not ilike 'коммент%' and coalesce(new.data->>'a', '') not ilike 'сообщен%' then
    raise exception 'Только просмотр: в историю городка писать нельзя';
  end if;
  new.data := jsonb_set(new.data, '{u}', to_jsonb(r));
  return new;
end $$;

-- прежнее правило (history_rows.sql) писало автора строчными буквами: почте это не вредит, имени горничной — да
create or replace function public.hist_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.data->>'u', '') <> '' and coalesce(current_setting('adr.hk', true), '') <> '1' then
    new.data := jsonb_set(new.data, '{u}', to_jsonb(lower(coalesce(auth.jwt()->>'email', new.data->>'u'))));
  end if;
  new.updated_at := now();
  return new;
end $$;

do $$
declare f text;
begin
  -- внутренние: снаружи не вызываются
  foreach f in array array['hk_words(text)', 'hk_near(text, text)', 'hk_people(boolean)', 'hk_same(public.hk_staff, text[], boolean)', 'hk_find(public.hk_staff)', 'hk_hash(text)', 'hk_blocks(text)', 'hk_merge(uuid)', 'hk_state(text, boolean)', 'hk_boss()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['camp_find(text)', 'enc_peek(text, text[])', 'enc_put(text, jsonb)', 'hk_admin()', 'hk_admin_set(uuid, text, text, text)', 'hk_code_new()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  -- приложение горничных работает без учётной записи: вместо неё код при регистрации и ключ телефона
  foreach f in array array['hk_join(text, text, text)', 'hk_me(text)', 'hk_iam(text, text, text)', 'hk_work(text, text, text[])', 'hk_list(text, text[])', 'hk_ready(text, text, text[], boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public';
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;
notify pgrst, 'reload schema';

-- Проверка: кто что видит теперь. Первая строка — код для горничных (он же на сайте: «Данные» → «Пользователи» → «Горничные»)
select * from (select 'Код для горничных: ' || code as "Почта", '' as "Туран", '' as "Перманент", '' as "Кереге" from public.hk_code
union all select lower(u.email),
  case public.camp_access_of(u.email, '', a.x) when 'full' then 'полный' when 'view' then 'просмотр' else '—' end as "Туран",
  case public.camp_access_of(u.email, 'permanent_', a.x) when 'full' then 'полный' when 'view' then 'просмотр' else '—' end as "Перманент",
  case public.camp_access_of(u.email, 'kerege_', a.x) when 'full' then 'полный' when 'view' then 'просмотр' else '—' end as "Кереге"
from auth.users u cross join lateral (select exists (select 1 from public.owner where id = lower(u.email)) or exists (select 1 from public.admins where id = lower(u.email)) as x) a
where u.email is not null) t order by "Почта" !~ '^Код', 1;
