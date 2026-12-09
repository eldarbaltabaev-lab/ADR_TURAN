-- Turan Camp: рейтинг жильцов — каждая оценка отдельной строкой (вместо одной большой записи в kv).
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Повторный запуск безопасен. Существующие оценки сайт перенесёт сам при первом входе с полным доступом.

create table if not exists public.rates (id text primary key, data jsonb not null, updated_at timestamptz default now());

alter table public.rates enable row level security;
drop policy if exists turan_auth_all on public.rates;
create policy turan_auth_all on public.rates for all to authenticated using (true) with check (true);
-- «только просмотр» не может ставить и менять оценки
drop policy if exists turan_viewer_no_insert on public.rates;
drop policy if exists turan_viewer_no_update on public.rates;
drop policy if exists turan_viewer_no_delete on public.rates;
create policy turan_viewer_no_insert on public.rates as restrictive for insert to authenticated with check (not public.turan_is_viewer());
create policy turan_viewer_no_update on public.rates as restrictive for update to authenticated using (not public.turan_is_viewer()) with check (not public.turan_is_viewer());
create policy turan_viewer_no_delete on public.rates as restrictive for delete to authenticated using (not public.turan_is_viewer());

do $$
begin
  begin alter publication supabase_realtime add table public.rates; exception when duplicate_object then null; end;
end $$;
