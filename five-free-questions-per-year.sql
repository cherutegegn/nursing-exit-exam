-- Five free questions per year (2015–2020), then Premium.
-- Run this migration once in the Supabase SQL Editor.
-- The website calls this SECURITY DEFINER function so free students never receive
-- question rows beyond their five-question allowance.
create or replace function public.get_accessible_nursing_questions()
returns setof public.nursing_questions
language sql
stable
security definer
set search_path = public
as $$
  with access_check as (
    select
      auth.uid() is not null as signed_in,
      public.is_admin() as is_admin,
      public.has_active_premium_access() as has_premium
  ),
  ranked_ids as (
    select q.id,
      row_number() over (
        partition by q.year
        order by q.created_at asc nulls last, q.id asc
      ) as free_rank
    from public.nursing_questions q
    where q.published = true
  )
  select q.*
  from public.nursing_questions q
  join ranked_ids r on r.id = q.id
  cross join access_check a
  where q.published = true
    and (
      a.is_admin
      or (a.signed_in and a.has_premium)
      or (
        a.signed_in
        and q.year between 2015 and 2020
        and r.free_rank <= 5
      )
    )
  order by q.year, q.created_at, q.id;
$$;

revoke all on function public.get_accessible_nursing_questions() from public;
grant execute on function public.get_accessible_nursing_questions() to authenticated;

-- Update the public category catalog so 2015–2020 show as available samples,
-- while years outside this range remain marked as Premium.
create or replace function public.get_question_catalog()
returns table (
  year integer,
  subject text,
  question_count bigint,
  is_locked boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    q.year::integer,
    q.subject::text,
    count(*)::bigint,
    (
      not public.has_active_premium_access()
      and not public.is_admin()
      and q.year::integer not between 2015 and 2020
    ) as is_locked
  from public.nursing_questions q
  where q.published = true
  group by q.year, q.subject
  order by q.year, q.subject;
$$;

revoke all on function public.get_question_catalog() from public;
grant execute on function public.get_question_catalog() to anon, authenticated;


-- Close the direct-table-read bypass: the five-question rule is enforced
-- by get_accessible_nursing_questions(), not by client-side filtering.
do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'nursing_questions'
      and cmd in ('SELECT','ALL')
  loop
    execute format('drop policy if exists %I on public.nursing_questions', p.policyname);
  end loop;
end $$;

create policy "Admins manage nursing questions"
  on public.nursing_questions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.nursing_questions to authenticated;
