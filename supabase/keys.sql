-- Журнал выдачи ключей (страница «Ключи» в ADR): каждая выдача — отдельная строка.
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run. Повторный запуск безопасен.
-- Таблицы для всех трёх городков: keys (Туран), permanent_keys, kerege_keys.
-- Пока файл не выполнен, журнал хранится только на компьютере, где его ведут (страница «Ключи» об этом предупреждает).
-- Права — как у остальных данных городка: читают все вошедшие, менять может только не «просмотр» (camp_is_viewer).

do $$
declare p text; t text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    t := p || 'keys';
    execute format('create table if not exists public.%I (id text primary key, data jsonb not null, updated_at timestamptz not null default now())', t);
    execute format('create index if not exists %I on public.%I (updated_at)', t || '_updated_at_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists turan_auth_all on public.%I', t);
    execute format('create policy turan_auth_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('drop policy if exists turan_viewer_no_insert on public.%I', t);
    execute format('drop policy if exists turan_viewer_no_update on public.%I', t);
    execute format('drop policy if exists turan_viewer_no_delete on public.%I', t);
    execute format('create policy turan_viewer_no_insert on public.%I as restrictive for insert to authenticated with check (not public.camp_is_viewer(%L))', t, p);
    execute format('create policy turan_viewer_no_update on public.%I as restrictive for update to authenticated using (not public.camp_is_viewer(%L)) with check (not public.camp_is_viewer(%L))', t, p, p);
    execute format('create policy turan_viewer_no_delete on public.%I as restrictive for delete to authenticated using (not public.camp_is_viewer(%L))', t, p);
    -- время изменения ставит база (быстрый вход скачивает только новое, supabase/incremental_sync.sql)
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before insert or update on public.%I for each row execute function public.touch_updated_at()', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- сайт сразу видит новые таблицы (иначе Supabase может отвечать «таблица не найдена» до обновления кэша схемы)
notify pgrst, 'reload schema';
