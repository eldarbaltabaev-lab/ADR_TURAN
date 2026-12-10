-- История изменений: каждое событие — отдельная строка (вместо одной записи в kv на 100 последних событий).
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Повторный запуск безопасен. Таблицы для всех трёх городков: hist (Туран), permanent_hist, kerege_hist.
-- Пока файл не выполнен, сайт работает по-старому (история — в kv). После выполнения прежние записи
-- сайт перенесёт сам при первом входе.
--
-- Записи можно только добавлять: изменить или удалить событие нельзя никому (ни через сайт, ни через API).
-- «Кто» (data.u) база проставляет сама по аккаунту, который отправил запись, — подделать автора нельзя.

do $$
declare p text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    execute format('create table if not exists public.%I (id text primary key, data jsonb not null, updated_at timestamptz default now())', p || 'hist');
    execute format('create index if not exists %I on public.%I (updated_at desc)', p || 'hist_updated_at', p || 'hist');
    execute format('alter table public.%I enable row level security', p || 'hist');
    -- читать и добавлять — все вошедшие (и «только просмотр»: их комментарии тоже попадают в историю)
    execute format('drop policy if exists hist_select on public.%I', p || 'hist');
    execute format('drop policy if exists hist_insert on public.%I', p || 'hist');
    execute format('create policy hist_select on public.%I for select to authenticated using (true)', p || 'hist');
    execute format('create policy hist_insert on public.%I for insert to authenticated with check (true)', p || 'hist');
    -- политик на update и delete нет — значит, менять и удалять события нельзя
  end loop;
end $$;

-- автор события — по аккаунту, который его отправил (старые записи без автора остаются без автора)
create or replace function public.hist_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.data->>'u', '') <> '' then
    new.data := jsonb_set(new.data, '{u}', to_jsonb(lower(coalesce(auth.jwt()->>'email', new.data->>'u'))));
  end if;
  new.updated_at := now();
  return new;
end $$;

do $$
declare p text;
begin
  foreach p in array array['', 'permanent_', 'kerege_'] loop
    execute format('drop trigger if exists hist_stamp on public.%I', p || 'hist');
    execute format('create trigger hist_stamp before insert on public.%I for each row execute function public.hist_stamp()', p || 'hist');
    begin
      execute format('alter publication supabase_realtime add table public.%I', p || 'hist');
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
