-- Проверка ПЕРЕД v106.sql. Ничего не меняет: только показывает, кто какие городки увидит после ограничения доступа.
-- Supabase → SQL Editor → New query → вставить → Run.
-- У кого «—» там, где он работает, добавьте его на сайте этого городка: «Данные» → «Пользователи и доступ».
with c(p, v) as (
  select '', coalesce((select data->'v' from public.kv where id = 'roles'), '{}'::jsonb)
  union all select 'permanent_', coalesce((select data->'v' from public.permanent_kv where id = 'roles'), '{}'::jsonb)
  union all select 'kerege_', coalesce((select data->'v' from public.kerege_kv where id = 'roles'), '{}'::jsonb)
), u as (
  select lower(email) e,
    exists (select 1 from public.owner where id = lower(email)) or exists (select 1 from public.admins where id = lower(email)) adm,
    exists (select 1 from c where v ? lower(email)) seen,
    exists (select 1 from c where v->lower(email)->>'all' = 'true') al
  from auth.users where email is not null
), r as (
  select u.e, c.p, case
    when u.adm then 'полный'
    when c.v ? u.e and v->u.e->>'hk' = 'true' then case when u.al then 'просмотр' else 'горничная' end
    when c.v ? u.e then case when coalesce(v->u.e->>'role', 'editor') = 'viewer' then 'просмотр' else 'полный' end
    when c.v = '{}'::jsonb and not u.seen then 'полный'
    when u.al then 'просмотр' else '—' end x
  from u cross join c
)
select e as "Почта", max(x) filter (where p = '') as "Туран", max(x) filter (where p = 'permanent_') as "Перманент", max(x) filter (where p = 'kerege_') as "Кереге"
from r group by e order by 1;
