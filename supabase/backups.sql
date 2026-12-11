-- Резервные копии при закрытии отчёта дня (все три городка, одна таблица).
-- Выполнить один раз: Supabase → SQL Editor → New query → вставить → Run. Нужен admin_role.sql (функции is_admin, camp_is_viewer).
--
-- Кнопка «Закрыть отчёт за …» сама сохраняет сюда копию базы городка (без истории — она хранится отдельно).
-- Одна копия на городок и день (повторное закрытие того же дня — заменяет её). Хранятся последние 45 дней.
-- Записать копию может только «полный доступ» своего городка; скачать — только администратор
-- (вкладка «Администратор» → «Резервные копии»); удалить или изменить вручную с сайта — никто.

create table if not exists public.backups (
  id          text primary key,                  -- <городок>_<день>, например turan_2026-12-11
  camp        text not null check (camp in ('turan', 'permanent', 'kerege')),
  day         date not null,
  data        jsonb not null,
  size        integer,
  created_by  text not null default lower(coalesce(auth.jwt()->>'email', '')),
  updated_at  timestamptz not null default now()
);
create index if not exists backups_camp_day on public.backups (camp, day desc);

alter table public.backups enable row level security;
drop policy if exists backups_sel on public.backups;
drop policy if exists backups_ins on public.backups;
drop policy if exists backups_upd on public.backups;
create policy backups_sel on public.backups for select to authenticated using (public.is_admin());
create policy backups_ins on public.backups for insert to authenticated
  with check (not public.camp_is_viewer(case camp when 'turan' then '' else camp || '_' end));
create policy backups_upd on public.backups for update to authenticated
  using (not public.camp_is_viewer(case camp when 'turan' then '' else camp || '_' end))
  with check (not public.camp_is_viewer(case camp when 'turan' then '' else camp || '_' end));
-- политики на удаление нет: удалить копию с сайта нельзя

-- автор и время ставит сама база; старые копии (больше 45 дней) удаляются
create or replace function public.backups_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_by := lower(coalesce(auth.jwt()->>'email', new.created_by, ''));
  new.updated_at := now();
  new.size := octet_length(new.data::text);
  return new;
end $$;
drop trigger if exists backups_stamp on public.backups;
create trigger backups_stamp before insert or update on public.backups for each row execute function public.backups_stamp();

create or replace function public.backups_trim() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.backups where camp = new.camp and day < new.day - 45;
  return null;
end $$;
drop trigger if exists backups_trim on public.backups;
create trigger backups_trim after insert on public.backups for each row execute function public.backups_trim();

revoke all on public.backups from anon;
grant select, insert, update on public.backups to authenticated;
