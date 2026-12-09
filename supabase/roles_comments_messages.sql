-- Turan Camp: аккаунт «только просмотр», комментарии к комнатам и сообщения.
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Повторный запуск безопасен.

-- 1. Новые таблицы (того же вида, что остальные: id + data)
create table if not exists public.comments (id text primary key, data jsonb not null, updated_at timestamptz default now());
create table if not exists public.msgs     (id text primary key, data jsonb not null, updated_at timestamptz default now());

-- 2. Кто «только просмотр». Роли хранятся в kv (id = 'roles'): {"v": {"почта": {"role": "editor"|"viewer", "name": "..."}}}
--    Список пуст → у всех полный доступ. Список заполнен → кого в нём нет, тот только смотрит.
create or replace function public.turan_is_viewer() returns boolean
language sql stable security definer set search_path = public as $$
  with r as (select coalesce((select data->'v' from public.kv where id = 'roles'), '{}'::jsonb) as v),
       me as (select lower(coalesce(auth.jwt()->>'email', '')) as e)
  select case
    when (select v from r) = '{}'::jsonb then false
    else coalesce((select v from r)->(select e from me)->>'role', 'viewer') = 'viewer'
  end
$$;
grant execute on function public.turan_is_viewer() to authenticated;

-- 3. Доступ. Все таблицы — только для вошедших; данные лагеря просмотр менять не может,
--    комментарии и сообщения — могут все.
do $$
declare t text;
begin
  foreach t in array array['rooms','people','assign','book','enc','kv','comments','msgs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists turan_auth_all on public.%I', t);
    execute format('create policy turan_auth_all on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
  foreach t in array array['rooms','people','assign','book','enc','kv'] loop
    execute format('drop policy if exists turan_viewer_no_insert on public.%I', t);
    execute format('drop policy if exists turan_viewer_no_update on public.%I', t);
    execute format('drop policy if exists turan_viewer_no_delete on public.%I', t);
    execute format('create policy turan_viewer_no_insert on public.%I as restrictive for insert to authenticated with check (not public.turan_is_viewer())', t);
    execute format('create policy turan_viewer_no_update on public.%I as restrictive for update to authenticated using (not public.turan_is_viewer()) with check (not public.turan_is_viewer())', t);
    execute format('create policy turan_viewer_no_delete on public.%I as restrictive for delete to authenticated using (not public.turan_is_viewer())', t);
  end loop;
end $$;

-- 4. Обновления в реальном времени для новых таблиц
do $$
begin
  begin alter publication supabase_realtime add table public.comments; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.msgs;     exception when duplicate_object then null; end;
end $$;
