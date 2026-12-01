-- ============================================================================
-- Assignments belong to sessions — part 1 (add, backfill, index, RLS).
--
-- Run in the Supabase SQL Editor. Safe to re-run.
--
-- Session numbers are parsed from the session title ("Session 2"), because
-- public.sessions has no numeric/order column. Sessions whose title has no
-- number fall back to chronological order (earliest session = 1).
--
-- Assignment numbers are parsed case-insensitively from titles like
-- "Assignment 2 - Q1" or "assignment 2 -Bonus- Q3" with ^\s*assignment\s*(\d+).
-- ============================================================================

-- 1. Add the column (nullable at first) + index + FK.
alter table public.assignments
  add column if not exists session_id uuid
  references public.sessions (id) on delete restrict;

create index if not exists assignments_session_id_idx
  on public.assignments (session_id);

-- 2. Backfill from the number in each assignment title.
with sessions_ranked as (
  select
    id,
    session_date,
    created_at,
    coalesce(
      substring(lower(title) from '^[[:space:]]*session[[:space:]]*([0-9]+)')::int,
      row_number() over (order by session_date asc, created_at asc)::int
    ) as session_no
  from public.sessions
),
numbered_sessions as (
  select
    id,
    session_no,
    row_number() over (
      partition by session_no
      order by session_date asc, created_at asc
    ) as rn
  from sessions_ranked
),
parsed_assignments as (
  select
    id,
    substring(lower(title) from '^[[:space:]]*assignment[[:space:]]*([0-9]+)')::int as session_no
  from public.assignments
  where session_id is null
)
update public.assignments a
   set session_id = ns.id
  from parsed_assignments pa
  join numbered_sessions ns
    on ns.session_no = pa.session_no
   and ns.rn = 1
 where a.id = pa.id
   and pa.session_no is not null;

-- 3. Students only see assignments whose session they can see. Staff keep
--    full visibility; the sessions subquery itself respects sessions RLS.
drop policy if exists "assignments_select_authenticated" on public.assignments;
create policy "assignments_select_authenticated" on public.assignments
  for select to authenticated
  using (
    public.is_teacher_or_admin()
    or exists (
      select 1
      from public.sessions s
      where s.id = assignments.session_id
    )
  );

-- 4. Only enforce NOT NULL if every assignment was matched. Otherwise the
--    rows listed below must be fixed by hand, then part 2 applied.
do $$
begin
  if not exists (select 1 from public.assignments where session_id is null) then
    alter table public.assignments alter column session_id set not null;
  end if;
end $$;

notify pgrst, 'reload schema';

-- 5. UNMATCHED ROWS — manual fixes required if this returns anything.
select id, title
from public.assignments
where session_id is null
order by title;
