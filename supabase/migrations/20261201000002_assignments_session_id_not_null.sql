-- ============================================================================
-- Assignments belong to sessions — part 2 (enforce NOT NULL).
--
-- Apply only AFTER 20261201000001_assignments_session_id.sql and after fixing
-- every unmatched assignment listed by that migration. Safe to re-run.
-- ============================================================================

do $$
declare
  v_missing int;
begin
  select count(*) into v_missing
  from public.assignments
  where session_id is null;

  if v_missing > 0 then
    raise exception
      'Cannot set assignments.session_id NOT NULL: % assignment(s) still have no session',
      v_missing;
  end if;
end $$;

alter table public.assignments alter column session_id set not null;

notify pgrst, 'reload schema';
