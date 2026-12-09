-- Городки Перманент и Кереге: свои таблицы в том же проекте Supabase (данные Турана не затрагиваются).
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Повторный запуск безопасен. Нужен уже выполненный roles_comments_messages.sql и rating_rows.sql.

-- 1. Таблицы: permanent_rooms, permanent_people, … и kerege_rooms, kerege_people, …
do $$
declare p text; t text;
begin
  foreach p in array array['permanent_', 'kerege_'] loop
    foreach t in array array['rooms','people','assign','book','enc','kv','comments','msgs'] loop
      execute format('create table if not exists public.%I (id text primary key, data jsonb not null, updated_at timestamptz default now())', p || t);
    end loop;
  end loop;
end $$;

-- 2. «Только просмотр» в городке: список ролей — в его kv (id = 'roles').
--    Список пуст → у всех полный доступ. Заполнен → кого в нём нет, тот только смотрит.
create or replace function public.camp_is_viewer(prefix text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; e text := lower(coalesce(auth.jwt()->>'email', ''));
begin
  execute format('select data->''v'' from public.%I where id = ''roles''', prefix || 'kv') into v;
  v := coalesce(v, '{}'::jsonb);
  if v = '{}'::jsonb then return false; end if;
  return coalesce(v->e->>'role', 'viewer') = 'viewer';
end $$;
grant execute on function public.camp_is_viewer(text) to authenticated;

-- 3. Доступ: только для вошедших; данные городка меняет только «полный доступ» этого городка,
--    комментарии и сообщения — все.
do $$
declare p text; t text;
begin
  foreach p in array array['permanent_', 'kerege_'] loop
    foreach t in array array['rooms','people','assign','book','enc','kv','comments','msgs'] loop
      execute format('alter table public.%I enable row level security', p || t);
      execute format('drop policy if exists turan_auth_all on public.%I', p || t);
      execute format('create policy turan_auth_all on public.%I for all to authenticated using (true) with check (true)', p || t);
    end loop;
    foreach t in array array['rooms','people','assign','book','enc','kv'] loop
      execute format('drop policy if exists turan_viewer_no_insert on public.%I', p || t);
      execute format('drop policy if exists turan_viewer_no_update on public.%I', p || t);
      execute format('drop policy if exists turan_viewer_no_delete on public.%I', p || t);
      execute format('create policy turan_viewer_no_insert on public.%I as restrictive for insert to authenticated with check (not public.camp_is_viewer(%L))', p || t, p);
      execute format('create policy turan_viewer_no_update on public.%I as restrictive for update to authenticated using (not public.camp_is_viewer(%L)) with check (not public.camp_is_viewer(%L))', p || t, p, p);
      execute format('create policy turan_viewer_no_delete on public.%I as restrictive for delete to authenticated using (not public.camp_is_viewer(%L))', p || t, p);
    end loop;
  end loop;
end $$;

-- 4. Рейтинг общий на все городки: ставить оценки может тот, у кого полный доступ хотя бы в одном городке
create or replace function public.any_camp_editor() returns boolean
language sql stable security definer set search_path = public as $$
  select not public.turan_is_viewer() or not public.camp_is_viewer('permanent_') or not public.camp_is_viewer('kerege_')
$$;
grant execute on function public.any_camp_editor() to authenticated;
drop policy if exists turan_viewer_no_insert on public.rates;
drop policy if exists turan_viewer_no_update on public.rates;
drop policy if exists turan_viewer_no_delete on public.rates;
create policy turan_viewer_no_insert on public.rates as restrictive for insert to authenticated with check (public.any_camp_editor());
create policy turan_viewer_no_update on public.rates as restrictive for update to authenticated using (public.any_camp_editor()) with check (public.any_camp_editor());
create policy turan_viewer_no_delete on public.rates as restrictive for delete to authenticated using (public.any_camp_editor());

-- 5. Обновления в реальном времени
do $$
declare p text; t text;
begin
  foreach p in array array['permanent_', 'kerege_'] loop
    foreach t in array array['rooms','people','assign','book','enc','kv','comments','msgs'] loop
      begin execute format('alter publication supabase_realtime add table public.%I', p || t); exception when duplicate_object then null; end;
    end loop;
  end loop;
end $$;
