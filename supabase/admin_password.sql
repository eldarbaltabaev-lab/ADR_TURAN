-- Смена пароля аккаунта с сайта (вкладка «Администратор» → «Аккаунты и пароли»), без писем на почту.
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run. Повторный запуск безопасен.
-- Нужен уже выполненный admin_role.sql (таблица admins и функция is_admin).
--
-- Менять пароли может только администратор. Пароль другого администратора с сайта не меняется — только в Supabase.
-- После supabase/owner.sql пароли меняет только владелец (функция заменяется там).
-- Пароль хранится только «отпечатком» (bcrypt), как при обычной смене пароля; в историю сайта он не записывается.

create extension if not exists pgcrypto with schema extensions;

-- 1. Новый пароль аккаунту (по почте-логину). После смены все входы этого аккаунта на других компьютерах завершаются.
create or replace function public.admin_set_password(p_email text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  me text := lower(coalesce(auth.jwt()->>'email', ''));
  uid uuid;
begin
  if not public.is_admin() then
    raise exception 'Менять пароли может только администратор';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'Пароль — не короче 8 символов';
  end if;
  if e <> me and exists (select 1 from public.admins where id = e) then
    raise exception 'Пароль другого администратора меняется только в Supabase';
  end if;
  select id into uid from auth.users where lower(email) = e limit 1;
  if uid is null then
    raise exception 'Нет такого аккаунта: %', e;
  end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = uid;
  -- завершить входы этого аккаунта (кроме себя): старый «пропуск» перестаёт действовать
  if e <> me then
    begin
      delete from auth.sessions where user_id = uid;
    exception when others then null;
    end;
    begin
      delete from auth.refresh_tokens where user_id = uid::text;
    exception when others then null;
    end;
  end if;
  return 'ok';
end $$;
revoke all on function public.admin_set_password(text, text) from public, anon;
grant execute on function public.admin_set_password(text, text) to authenticated;

-- 2. Список аккаунтов (почта, когда создан, последний вход) — только администратору
create or replace function public.admin_users() returns table (email text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then
    raise exception 'Только администратор';
  end if;
  return query select lower(u.email)::text, u.created_at, u.last_sign_in_at from auth.users u where u.email is not null order by 1;
end $$;
revoke all on function public.admin_users() from public, anon;
grant execute on function public.admin_users() to authenticated;
