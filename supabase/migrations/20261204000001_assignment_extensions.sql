-- Per-student deadline extensions (a grace window for one assignment).

create table if not exists public.assignment_extensions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignment_extensions_unique unique (assignment_id, student_id)
);

create index if not exists assignment_extensions_assignment_idx
  on public.assignment_extensions (assignment_id, student_id);
create index if not exists assignment_extensions_student_idx
  on public.assignment_extensions (student_id, expires_at);

alter table public.assignment_extensions enable row level security;

drop policy if exists "assignment_extensions_select" on public.assignment_extensions;
create policy "assignment_extensions_select" on public.assignment_extensions
  for select to authenticated
  using (public.is_teacher_or_admin() or student_id = (select auth.uid()));

drop policy if exists "assignment_extensions_staff_write" on public.assignment_extensions;
create policy "assignment_extensions_staff_write" on public.assignment_extensions
  for all to authenticated
  using (public.is_teacher_or_admin())
  with check (public.is_teacher_or_admin());

grant select, insert, update, delete on public.assignment_extensions to authenticated;

-- Effective deadline for one student on one assignment.
create or replace function public.effective_assignment_deadline(
  p_assignment_id uuid,
  p_student_id uuid
)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select e.expires_at
     from public.assignment_extensions e
     where e.assignment_id = p_assignment_id
       and e.student_id = p_student_id),
    (select a.deadline from public.assignments a where a.id = p_assignment_id)
  );
$$;

revoke all on function public.effective_assignment_deadline(uuid, uuid) from public;
grant execute on function public.effective_assignment_deadline(uuid, uuid) to authenticated;

-- Students may insert a submission before the effective deadline (original or extension).
drop policy if exists "submissions_student_insert_own" on public.submissions;
create policy "submissions_student_insert_own" on public.submissions
  for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and status = 'pending'::public.submission_status
    and ai_score is null
    and final_score is null
    and similarity_flag = false
    and (
      public.effective_assignment_deadline(assignment_id, student_id) is null
      or public.effective_assignment_deadline(assignment_id, student_id) > now()
    )
  );

-- Patch on-time / late calculations to use the effective deadline.
do $$
declare
  v_def text;
  v_oid oid;
begin
  -- student_points
  select oid into v_oid from pg_proc
  where proname = 'student_points' and pronamespace = 'public'::regnamespace;
  select pg_get_functiondef(v_oid) into v_def;
  v_def := replace(
    v_def,
    'where a.deadline is not null',
    'where public.effective_assignment_deadline(a.id, b.student_id) is not null'
  );
  v_def := replace(
    v_def,
    'and s2.created_at <= a.deadline',
    'and s2.created_at <= public.effective_assignment_deadline(a.id, b.student_id)'
  );
  execute v_def;

  -- admin_points_overview
  select oid into v_oid from pg_proc
  where proname = 'admin_points_overview' and pronamespace = 'public'::regnamespace;
  select pg_get_functiondef(v_oid) into v_def;
  v_def := replace(
    v_def,
    'where a.deadline is not null',
    'where public.effective_assignment_deadline(a.id, b.student_id) is not null'
  );
  v_def := replace(
    v_def,
    'and s2.created_at <= a.deadline',
    'and s2.created_at <= public.effective_assignment_deadline(a.id, b.student_id)'
  );
  execute v_def;

  -- my_breakdown
  select oid into v_oid from pg_proc
  where proname = 'my_breakdown' and pronamespace = 'public'::regnamespace;
  select pg_get_functiondef(v_oid) into v_def;
  v_def := replace(
    v_def,
    'where a.deadline is not null',
    'where public.effective_assignment_deadline(a.id, v_uid) is not null'
  );
  v_def := replace(
    v_def,
    'and s2.created_at <= a.deadline',
    'and s2.created_at <= public.effective_assignment_deadline(a.id, v_uid)'
  );
  execute v_def;

  -- hr_student_detail
  select oid into v_oid from pg_proc
  where proname = 'hr_student_detail' and pronamespace = 'public'::regnamespace;
  select pg_get_functiondef(v_oid) into v_def;
  v_def := replace(v_def, '''deadline'', a.deadline,', '''deadline'', public.effective_assignment_deadline(a.id, p.id),');
  v_def := replace(
    v_def,
    'when sub.id is null and a.deadline < now() then ''missing''',
    'when sub.id is null and public.effective_assignment_deadline(a.id, p.id) < now() then ''missing'''
  );
  v_def := replace(
    v_def,
    'when sub.id is not null and a.deadline is not null and sub.created_at > a.deadline then ''late''',
    'when sub.id is not null and public.effective_assignment_deadline(a.id, p.id) is not null and sub.created_at > public.effective_assignment_deadline(a.id, p.id) then ''late'''
  );
  execute v_def;

  -- hr_students_overview
  select oid into v_oid from pg_proc
  where proname = 'hr_students_overview' and pronamespace = 'public'::regnamespace;
  select pg_get_functiondef(v_oid) into v_def;
  v_def := replace(
    v_def,
    'where a.deadline is not null
      and s.created_at > a.deadline',
    'where public.effective_assignment_deadline(a.id, s.student_id) is not null
      and s.created_at > public.effective_assignment_deadline(a.id, s.student_id)'
  );
  v_def := replace(
    v_def,
    'where a.deadline is not null
      and a.deadline < now()',
    'where public.effective_assignment_deadline(a.id, st.id) is not null
      and public.effective_assignment_deadline(a.id, st.id) < now()'
  );
  execute v_def;
end $$;

-- Audit: extensions are safe to revert.
create or replace function public.staff_action_is_revertible(
  p_entity_type text,
  p_action text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_entity_type = 'attendance' then true
    when p_entity_type in ('announcements', 'session_materials', 'student_warnings', 'app_settings', 'assignment_extensions') then true
    when p_entity_type in ('profiles', 'submissions', 'submission_similarity', 'grading_settings', 'points_config')
      then p_action = 'update'
    else false
  end;
$$;

do $$
begin
  drop trigger if exists staff_action_assignment_extensions on public.assignment_extensions;
  create trigger staff_action_assignment_extensions
    after insert or update or delete on public.assignment_extensions
    for each row execute function public.log_staff_action();
end $$;
