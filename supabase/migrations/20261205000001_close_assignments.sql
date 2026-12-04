-- Hard-close flag for assignments, and move the CS Fundamentals set to Session 1.

alter table public.assignments
  add column if not exists is_closed boolean not null default false;

-- New submissions are blocked when an assignment is closed, even with an extension.
drop policy if exists "submissions_student_insert_own" on public.submissions;
create policy "submissions_student_insert_own" on public.submissions
  for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and status = 'pending'::public.submission_status
    and ai_score is null
    and final_score is null
    and similarity_flag = false
    and not exists (
      select 1 from public.assignments a
      where a.id = submissions.assignment_id and a.is_closed
    )
    and (
      public.effective_assignment_deadline(assignment_id, student_id) is null
      or public.effective_assignment_deadline(assignment_id, student_id) > now()
    )
  );

-- Attribute the data change to an admin so the staff audit log records it.
do $$
declare
  v_admin uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is not null then
    perform set_config('request.jwt.claim.sub', v_admin::text, false);
  end if;

  update public.assignments a
  set session_id = (select s.id from public.sessions s where s.title = 'Session 1' limit 1),
      is_closed = true
  where a.title like 'CS Fundamentals - %'
    and a.session_id = (select s.id from public.sessions s where s.title like 'Session 3%' limit 1);
end $$;
