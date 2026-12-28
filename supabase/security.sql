-- Права: закрыть найденные проверкой дыры. Выполнить ОДИН раз (повторный запуск безопасен):
-- Supabase → SQL Editor → New query → вставить весь файл → Run. Нужны уже выполненные
-- roles_comments_messages.sql, camps_permanent_kerege.sql, admin_role.sql, history_rows.sql, backups.sql.
--
-- Что меняется:
--  1. Комментарии (comments / permanent_comments / kerege_comments) и сообщения (msgs):
--     автора ставит сама база по почте входа — написать «от чужого имени» нельзя.
--     Чужой комментарий может отметить «решено» только «полный доступ» городка, удалить — автор или «полный доступ».
--     Чужое сообщение можно только отметить прочитанным (и «выселен» по переселению), удалить — автор или администратор.
--  2. История (hist): автора события ставит база; «просмотр» городка не пишет в его историю ничего, кроме
--     событий о своих комментариях и сообщениях.
--  3. Пустой список пользователей городка больше не даёт полный доступ тому, кто в другом городке — только «просмотр».
--  4. Резервные копии: перезаписать можно только копию последних двух дней (повторное закрытие отчёта), старые — никто.

-- 1. Комментарии
create or replace function public.cm_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(auth.jwt()->>'email', ''); e text := lower(r); p text := tg_argv[0];
begin
  if tg_op = 'INSERT' then
    new.data := jsonb_set(new.data, '{by}', to_jsonb(r));
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if lower(coalesce(old.data->>'by', '')) = e then
      new.data := jsonb_set(new.data, '{by}', old.data->'by');          -- автор правит своё, но автором остаётся он
      return new;
    end if;
    if public.camp_is_viewer(p) then raise exception 'Только просмотр: чужой комментарий менять нельзя'; end if;
    -- «полный доступ»: у чужого комментария меняется только отметка «решено»
    new.data := old.data || jsonb_build_object('done', coalesce(new.data->'done', 'false'::jsonb), 'doneBy', to_jsonb(r));
    return new;
  end if;
  -- DELETE
  if lower(coalesce(old.data->>'by', '')) <> e and public.camp_is_viewer(p) then
    raise exception 'Только просмотр: чужой комментарий удалить нельзя';
  end if;
  return old;
end $$;

do $$
declare p text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    if to_regclass('public.' || p || 'comments') is null then continue; end if;
    execute format('drop trigger if exists cm_guard on public.%I', p || 'comments');
    execute format('create trigger cm_guard before insert or update or delete on public.%I for each row execute function public.cm_guard(%L)', p || 'comments', p);
  end loop;
end $$;

-- сообщения (общие на три городка)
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
drop trigger if exists msg_guard on public.msgs;
create trigger msg_guard before insert or update or delete on public.msgs for each row execute function public.msg_guard();

-- 2. История: автор — по входу; «просмотр» пишет только события о комментариях
create or replace function public.hist_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(auth.jwt()->>'email', '');
begin
  if public.camp_is_viewer(tg_argv[0]) and coalesce(new.data->>'a', '') not ilike 'коммент%' and coalesce(new.data->>'a', '') not ilike 'сообщен%' then
    raise exception 'Только просмотр: в историю городка писать нельзя';
  end if;
  new.data := jsonb_set(new.data, '{u}', to_jsonb(r));
  return new;
end $$;

do $$
declare p text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    if to_regclass('public.' || p || 'hist') is null then continue; end if;
    execute format('drop trigger if exists hist_guard on public.%I', p || 'hist');
    execute format('create trigger hist_guard before insert on public.%I for each row execute function public.hist_guard(%L)', p || 'hist', p);
  end loop;
end $$;

-- 3. Пустой список пользователей городка: полный доступ — всем, кроме тех, кто в другом городке только «просмотр»
create or replace function public.camp_is_viewer(prefix text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; o jsonb; e text := lower(coalesce(auth.jwt()->>'email', '')); q text; ed boolean := false; vw boolean := false;
begin
  if public.is_admin() then return false; end if;
  execute format('select data->''v'' from public.%I where id = ''roles''', prefix || 'kv') into v;
  v := coalesce(v, '{}'::jsonb);
  if v <> '{}'::jsonb then return coalesce(v->e->>'role', 'viewer') = 'viewer'; end if;
  foreach q in array array['', 'permanent_', 'kerege_'] loop
    if q = prefix or to_regclass('public.' || q || 'kv') is null then continue; end if;
    execute format('select data->''v'' from public.%I where id = ''roles''', q || 'kv') into o;
    if o ? e then
      if o->e->>'role' = 'viewer' then vw := true; else ed := true; end if;
    end if;
  end loop;
  return vw and not ed;
end $$;
grant execute on function public.camp_is_viewer(text) to authenticated;

create or replace function public.turan_is_viewer() returns boolean
language sql stable security definer set search_path = public as $$ select public.camp_is_viewer('') $$;
grant execute on function public.turan_is_viewer() to authenticated;

-- 4. Резервные копии: перезаписать — только свежие (повторное закрытие отчёта за сегодня или вчера)
do $$
begin
  if to_regclass('public.backups') is null then return; end if;
  drop policy if exists backups_upd on public.backups;
  create policy backups_upd on public.backups for update to authenticated
    using (day >= current_date - 2 and not public.camp_is_viewer(case camp when 'turan' then '' else camp || '_' end))
    with check (day >= current_date - 2 and not public.camp_is_viewer(case camp when 'turan' then '' else camp || '_' end));
end $$;

notify pgrst, 'reload schema';
