-- Администратор: полный доступ во всех трёх городках, вкладка «Администратор», управление пользователями.
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → вписать свою почту в шаге 5 → Run.
-- Повторный запуск безопасен. Нужны уже выполненные roles_comments_messages.sql и camps_permanent_kerege.sql.
--
-- Список администраторов — таблица admins. С сайта её можно только читать: правил на запись нет,
-- поэтому ни редактор, ни сам администратор не может добавить, изменить или снять администратора через сайт.
-- Изменить список можно только здесь, в SQL Editor (владелец проекта Supabase).

-- 1. Таблица администраторов (id — почта маленькими буквами)
create table if not exists public.admins (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.admins enable row level security;
drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins for select to authenticated using (true);
-- политик insert / update / delete нет — с сайта запись запрещена

-- 2. Вошедший — администратор?
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where id = lower(coalesce(auth.jwt()->>'email', '')))
$$;
grant execute on function public.is_admin() to authenticated;

-- 3. Администратор никогда не «только просмотр» — ни в Туране, ни в Перманенте, ни в Кереге
create or replace function public.turan_is_viewer() returns boolean
language sql stable security definer set search_path = public as $$
  with r as (select coalesce((select data->'v' from public.kv where id = 'roles'), '{}'::jsonb) as v),
       me as (select lower(coalesce(auth.jwt()->>'email', '')) as e)
  select case
    when public.is_admin() then false
    when (select v from r) = '{}'::jsonb then false
    else coalesce((select v from r)->(select e from me)->>'role', 'viewer') = 'viewer'
  end
$$;
create or replace function public.camp_is_viewer(prefix text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; e text := lower(coalesce(auth.jwt()->>'email', ''));
begin
  if public.is_admin() then return false; end if;
  execute format('select data->''v'' from public.%I where id = ''roles''', prefix || 'kv') into v;
  v := coalesce(v, '{}'::jsonb);
  if v = '{}'::jsonb then return false; end if;
  return coalesce(v->e->>'role', 'viewer') = 'viewer';
end $$;

-- 4. Список пользователей и ролей (kv, id = 'roles') меняет только администратор — когда он назначен
create or replace function public.roles_admin_only() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.id, old.id) = 'roles' and exists (select 1 from public.admins) and not public.is_admin() then
    raise exception 'Пользователей и роли меняет только администратор';
  end if;
  return coalesce(new, old);
end $$;
do $$
declare p text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    execute format('drop trigger if exists roles_admin_only on public.%I', p || 'kv');
    execute format('create trigger roles_admin_only before insert or update or delete on public.%I for each row execute function public.roles_admin_only()', p || 'kv');
  end loop;
end $$;

-- 5. Назначить администратора: впишите почту, с которой входите на сайт (маленькими буквами), и имя
insert into public.admins (id, data) values ('ВАША_ПОЧТА@example.com', '{"name": "Администратор"}')
on conflict (id) do update set data = excluded.data;
