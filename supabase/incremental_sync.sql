-- Быстрая загрузка: сайт скачивает из облака только то, что изменилось с прошлого раза.
-- Для этого у каждой строки есть время последнего изменения (updated_at), которое база ставит сама.
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Повторный запуск безопасен. Пока скрипт не выполнен, сайт работает как раньше (скачивает всё).

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare p text; t text; n text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    foreach t in array array['rooms','people','assign','book','enc','kv','comments','msgs'] loop
      n := p || t;
      if to_regclass('public.' || n) is null then continue; end if;
      execute format('alter table public.%I add column if not exists updated_at timestamptz not null default now()', n);
      execute format('drop trigger if exists touch_updated_at on public.%I', n);
      execute format('create trigger touch_updated_at before insert or update on public.%I for each row execute function public.touch_updated_at()', n);
      execute format('create index if not exists %I on public.%I (updated_at)', n || '_updated_at_idx', n);
    end loop;
  end loop;
  -- общие таблицы всех городков
  foreach n in array array['rates'] loop
    if to_regclass('public.' || n) is null then continue; end if;
    execute format('alter table public.%I add column if not exists updated_at timestamptz not null default now()', n);
    execute format('drop trigger if exists touch_updated_at on public.%I', n);
    execute format('create trigger touch_updated_at before insert or update on public.%I for each row execute function public.touch_updated_at()', n);
    execute format('create index if not exists %I on public.%I (updated_at)', n || '_updated_at_idx', n);
  end loop;
end $$;
