-- Enclosement между городками: при импорте листа прибытия/отправления люди, которые живут или закреплены
-- в другом ВГ, сразу записываются в Enclosement того городка. Для этого писать в enc любого городка
-- может тот, у кого полный доступ хотя бы в одном городке.
-- Выполнить ОДИН раз: Supabase → SQL Editor → New query → вставить весь файл → Run. Повторный запуск безопасен.
-- Нужны уже выполненные roles_comments_messages.sql, rating_rows.sql и camps_permanent_kerege.sql.
do $$
declare t text;
begin
  foreach t in array array['enc', 'permanent_enc', 'kerege_enc'] loop
    execute format('drop policy if exists turan_viewer_no_insert on public.%I', t);
    execute format('drop policy if exists turan_viewer_no_update on public.%I', t);
    execute format('drop policy if exists turan_viewer_no_delete on public.%I', t);
    execute format('create policy turan_viewer_no_insert on public.%I as restrictive for insert to authenticated with check (public.any_camp_editor())', t);
    execute format('create policy turan_viewer_no_update on public.%I as restrictive for update to authenticated using (public.any_camp_editor()) with check (public.any_camp_editor())', t);
    execute format('create policy turan_viewer_no_delete on public.%I as restrictive for delete to authenticated using (public.any_camp_editor())', t);
  end loop;
end $$;
