-- Student accounts and CBE Birr premium access.
-- Run once in the Supabase SQL Editor. This uses the existing public.is_admin() helper.
create extension if not exists pgcrypto;

create table if not exists public.student_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone_number text not null default '',
  premium_expires_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.student_profiles enable row level security;

drop policy if exists "Students read own profile" on public.student_profiles;
create policy "Students read own profile" on public.student_profiles
  for select to authenticated using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Admins update student profiles" on public.student_profiles;
create policy "Admins update student profiles" on public.student_profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.create_student_profile()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.student_profiles(user_id, full_name, phone_number)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name',''),
    coalesce(new.raw_user_meta_data->>'phone_number','')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_student_profile on auth.users;
create trigger on_auth_user_created_student_profile
  after insert on auth.users
  for each row execute procedure public.create_student_profile();

create or replace function public.has_active_premium_access()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.student_profiles
    where user_id = auth.uid()
      and premium_expires_at > now()
  );
$$;

alter table public.nursing_questions
  add column if not exists is_premium boolean not null default false;

-- Replace the old public-read policy so premium question content is never sent
-- to a free or signed-out browser.
drop policy if exists "Public can read published nursing questions" on public.nursing_questions;
drop policy if exists "Students can read free and purchased questions" on public.nursing_questions;
create policy "Students can read free and purchased questions"
  on public.nursing_questions for select to anon, authenticated
  using (
    (published = true and is_premium = false)
    or (published = true and public.has_active_premium_access())
    or public.is_admin()
  );

create table if not exists public.cbe_payment_settings (
  id boolean primary key default true check (id = true),
  account_name text not null default '',
  phone_number text not null default '',
  instructions text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.cbe_payment_settings(id) values (true) on conflict (id) do nothing;
alter table public.cbe_payment_settings enable row level security;

drop policy if exists "Authenticated users can view CBE payment details" on public.cbe_payment_settings;
create policy "Authenticated users can view CBE payment details"
  on public.cbe_payment_settings for select to authenticated using (true);

drop policy if exists "Admins manage CBE payment details" on public.cbe_payment_settings;
create policy "Admins manage CBE payment details"
  on public.cbe_payment_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.premium_payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_days integer not null check (plan_days in (7,30,90)),
  amount_etb numeric(10,2) not null check (amount_etb > 0),
  transaction_reference text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.premium_payment_requests enable row level security;

drop policy if exists "Students submit own payment requests" on public.premium_payment_requests;
create policy "Students submit own payment requests"
  on public.premium_payment_requests for insert to authenticated
  with check (
    auth.uid() = user_id
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
  );

drop policy if exists "Students view own payment requests" on public.premium_payment_requests;
create policy "Students view own payment requests"
  on public.premium_payment_requests for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Admins update payment requests" on public.premium_payment_requests;
create policy "Admins update payment requests"
  on public.premium_payment_requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.student_profiles to authenticated;
grant update on public.student_profiles to authenticated;
grant select on public.cbe_payment_settings to authenticated;
grant insert, select on public.premium_payment_requests to authenticated;
grant update on public.premium_payment_requests to authenticated;

create or replace function public.admin_review_payment(
  p_payment_id uuid,
  p_approve boolean,
  p_note text default null
)
returns void language plpgsql security definer set search_path = public
as $$
declare
  payment_row public.premium_payment_requests%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can review payments.';
  end if;

  select * into payment_row
  from public.premium_payment_requests
  where id = p_payment_id
  for update;

  if not found then raise exception 'Payment request not found.'; end if;
  if payment_row.status <> 'pending' then raise exception 'This payment has already been reviewed.'; end if;

  update public.premium_payment_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      admin_note = p_note,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = p_payment_id;

  if p_approve then
    update public.student_profiles
    set premium_expires_at = greatest(coalesce(premium_expires_at, now()), now())
      + make_interval(days => payment_row.plan_days)
    where user_id = payment_row.user_id;
  end if;
end;
$$;

revoke all on function public.admin_review_payment(uuid, boolean, text) from public;
grant execute on function public.admin_review_payment(uuid, boolean, text) to authenticated;


-- Private storage for student CBE Birr payment proof screenshots.
alter table public.premium_payment_requests
  add column if not exists screenshot_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Students upload own payment proof" on storage.objects;
create policy "Students upload own payment proof"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'payment-proofs'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Admins view payment proof" on storage.objects;
create policy "Admins view payment proof"
on storage.objects for select to authenticated
using (bucket_id = 'payment-proofs' and public.is_admin());


-- Premium access enforcement for the shared question bank and uploaded mock exams.
-- Free students may read only free questions from 2015 and 2017.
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

create policy "Students read only entitled nursing questions"
  on public.nursing_questions for select to authenticated
  using (
    public.is_admin()
    or (published = true and public.has_active_premium_access())
    or (published = true and coalesce(is_premium, false) = false and year::text in ('2015','2017'))
  );

revoke all on public.nursing_questions from anon;
grant select on public.nursing_questions to authenticated;

-- Preserve admin question-bank management after replacing broad read policies.
create policy "Admins manage nursing questions"
  on public.nursing_questions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant insert, update, delete on public.nursing_questions to authenticated;

-- Uploaded exams are premium by default. Admins can mark selected exams free.
alter table public.nursing_mock_exams
  add column if not exists is_premium boolean not null default true;
alter table public.nursing_mock_exams enable row level security;

-- Remove older SELECT policies so they cannot accidentally expose premium exam JSON.
do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'nursing_mock_exams'
      and cmd in ('SELECT','ALL')
  loop
    execute format('drop policy if exists %I on public.nursing_mock_exams', p.policyname);
  end loop;
end $$;

create policy "Students read only entitled published mock exams"
  on public.nursing_mock_exams for select to authenticated
  using (
    public.is_admin()
    or (published = true and is_premium = false)
    or (published = true and public.has_active_premium_access())
  );

revoke all on public.nursing_mock_exams from anon;
grant select on public.nursing_mock_exams to authenticated;

-- Preserve admin upload, publish, and delete access to mock exams.
create policy "Admins manage nursing mock exams"
  on public.nursing_mock_exams for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant insert, update, delete on public.nursing_mock_exams to authenticated;


-- Safe public catalogs: expose titles, categories and counts without revealing
-- premium question text, answer choices, explanations or mock exam question JSON.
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
      and bool_or(
        coalesce(q.is_premium, false)
        or q.year::text not in ('2015','2017')
      )
    ) as is_locked
  from public.nursing_questions q
  where q.published = true
  group by q.year, q.subject
  order by q.year, q.subject;
$$;

create or replace function public.get_mock_exam_catalog()
returns table (
  id bigint,
  title text,
  description text,
  duration_minutes integer,
  is_premium boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.title, e.description, e.duration_minutes, e.is_premium
  from public.nursing_mock_exams e
  where e.published = true
    and e.is_premium = true
    and not public.has_active_premium_access()
  order by e.created_at desc;
$$;

revoke all on function public.get_question_catalog() from public;
revoke all on function public.get_mock_exam_catalog() from public;
grant execute on function public.get_question_catalog() to anon, authenticated;
grant execute on function public.get_mock_exam_catalog() to anon, authenticated;
