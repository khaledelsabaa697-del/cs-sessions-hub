-- General staff audit log + admin-only revert.
-- Captures real INSERT/UPDATE/DELETE actions by admin, HR and teacher profiles.
-- Replaces the attendance-only trigger for future writes; historical attendance
-- rows are migrated into the new log.

create table if not exists public.staff_action_log (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null,
  old_data jsonb,
  new_data jsonb,
  revertible boolean not null default false,
  reverted_at timestamptz,
  reverted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists staff_action_log_created_at_idx
  on public.staff_action_log (created_at desc);
create index if not exists staff_action_log_actor_created_idx
  on public.staff_action_log (actor_id, created_at desc);
create index if not exists staff_action_log_entity_idx
  on public.staff_action_log (entity_type, entity_id);
create index if not exists staff_action_log_unreverted_idx
  on public.staff_action_log (created_at desc)
  where reverted_at is null;

alter table public.staff_action_log enable row level security;

drop policy if exists "staff_action_admin_select" on public.staff_action_log;
create policy "staff_action_admin_select" on public.staff_action_log
  for select to authenticated using (public.is_admin());

revoke insert, update, delete on public.staff_action_log from authenticated;
grant select on public.staff_action_log to authenticated;

-- Only these entity/action pairs can be safely restored. Deletes that cascade
-- to child rows, auth-only actions and profile creation are logged as
-- non-revertible.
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
    when p_entity_type in ('announcements', 'session_materials', 'student_warnings', 'app_settings') then true
    when p_entity_type in ('profiles', 'submissions', 'submission_similarity', 'grading_settings', 'points_config')
      then p_action = 'update'
    else false
  end;
$$;

-- Trigger: log real staff changes made through the user-scoped client.
create or replace function public.log_staff_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
  v_old jsonb := null;
  v_new jsonb := null;
  v_entity_id text;
begin
  if v_actor is null then
    return null;
  end if;

  select p.role::text into v_role from public.profiles p where p.id = v_actor;
  if v_role is null or v_role not in ('admin', 'hr', 'teacher') then
    return null;
  end if;

  if TG_OP = 'UPDATE' then
    -- Ignore no-op bulk updates and trigger-only updated_at bumps.
    if (to_jsonb(OLD) - 'updated_at') = (to_jsonb(NEW) - 'updated_at') then
      return null;
    end if;
    v_old := to_jsonb(OLD) - 'email';
    v_new := to_jsonb(NEW) - 'email';
    v_entity_id := coalesce(to_jsonb(NEW) ->> 'id', to_jsonb(NEW) ->> 'key');
  elsif TG_OP = 'INSERT' then
    v_new := to_jsonb(NEW) - 'email';
    v_entity_id := coalesce(to_jsonb(NEW) ->> 'id', to_jsonb(NEW) ->> 'key');
  else
    v_old := to_jsonb(OLD) - 'email';
    v_entity_id := coalesce(to_jsonb(OLD) ->> 'id', to_jsonb(OLD) ->> 'key');
  end if;

  if v_entity_id is null then
    return null;
  end if;

  insert into public.staff_action_log
    (entity_type, entity_id, action, actor_id, actor_role, old_data, new_data, revertible)
  values
    (TG_TABLE_NAME, v_entity_id, lower(TG_OP), v_actor, v_role,
     v_old, v_new, public.staff_action_is_revertible(TG_TABLE_NAME, lower(TG_OP)));

  return null;
end;
$$;

-- Manual logging for server actions that must use the service-role client
-- (auth user create/delete/password reset, and a few admin-only writes).
create or replace function public.log_staff_action_manual(
  p_entity_type text,
  p_entity_id text,
  p_action text,
  p_old_data jsonb default null,
  p_new_data jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select p.role::text into v_role from public.profiles p where p.id = v_actor;
  if v_role is null or v_role not in ('admin', 'hr', 'teacher') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_entity_type is null or p_entity_id is null
     or p_action not in ('insert', 'update', 'delete') then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;

  insert into public.staff_action_log
    (entity_type, entity_id, action, actor_id, actor_role, old_data, new_data, revertible)
  values
    (p_entity_type, p_entity_id, p_action, v_actor, v_role,
     p_old_data, p_new_data,
     public.staff_action_is_revertible(p_entity_type, p_action));
end;
$$;

revoke all on function public.log_staff_action_manual(text, text, text, jsonb, jsonb) from public;
grant execute on function public.log_staff_action_manual(text, text, text, jsonb, jsonb) to authenticated;

-- Admin-only revert of a logged action.
create or replace function public.admin_revert_staff_action(p_log_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log public.staff_action_log%rowtype;
  v_allowed text[] := array[
    'profiles', 'sessions', 'attendance', 'assignments', 'submissions',
    'submission_similarity', 'announcements', 'session_materials',
    'student_warnings', 'points_config', 'grading_settings', 'app_settings'
  ];
  v_key_col text;
  v_check text;
  v_set text;
  v_cols text;
  v_values text;
  v_exists boolean;
begin
  if not (public.is_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_log
  from public.staff_action_log
  where id = p_log_id
  for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_log.reverted_at is not null then
    raise exception 'already_reverted' using errcode = 'P0001';
  end if;
  if not v_log.revertible or not (v_log.entity_type = any(v_allowed)) then
    raise exception 'not_revertible' using errcode = 'P0001';
  end if;

  v_key_col := case when v_log.entity_type = 'app_settings' then 'key' else 'id' end;

  -- Optimistic check: the row must still be in the state the log recorded.
  if v_log.action = 'delete' then
    execute format(
      'select exists (select 1 from public.%I where %I::text = %L)',
      v_log.entity_type, v_key_col, v_log.entity_id
    ) into v_exists;
    if v_exists then
      raise exception 'state_changed' using errcode = 'P0001';
    end if;
  else
    select string_agg(
             case when value is null then format('%I is null', key)
                  else format('%I = %L', key, value) end,
             ' and '
           )
      into v_check
    from jsonb_each_text(coalesce(v_log.new_data, '{}'::jsonb))
    where key not in ('updated_at');

    execute format(
      'select exists (select 1 from public.%I where %I::text = %L%s)',
      v_log.entity_type, v_key_col, v_log.entity_id,
      case when coalesce(v_check, '') = '' then '' else ' and ' || v_check end
    ) into v_exists;
    if not v_exists then
      raise exception 'state_changed' using errcode = 'P0001';
    end if;
  end if;

  if v_log.action = 'insert' then
    execute format(
      'delete from public.%I where %I::text = %L',
      v_log.entity_type, v_key_col, v_log.entity_id
    );
  elsif v_log.action = 'update' then
    select string_agg(format('%I = %L', key, value), ', ')
      into v_set
    from jsonb_each_text(coalesce(v_log.old_data, '{}'::jsonb))
    where key not in ('id', 'updated_at', 'created_at', 'email');

    if coalesce(v_set, '') = '' then
      raise exception 'no_restore_data' using errcode = 'P0001';
    end if;

    execute format(
      'update public.%I set %s where %I::text = %L',
      v_log.entity_type, v_set, v_key_col, v_log.entity_id
    );
  else
    select
      string_agg(format('%I', key), ', '),
      string_agg(format('%L', value), ', ')
    into v_cols, v_values
    from jsonb_each_text(coalesce(v_log.old_data, '{}'::jsonb))
    where key not in ('updated_at');

    if coalesce(v_cols, '') = '' then
      raise exception 'no_restore_data' using errcode = 'P0001';
    end if;

    execute format(
      'insert into public.%I (%s) values (%s)',
      v_log.entity_type, v_cols, v_values
    );
  end if;

  update public.staff_action_log
  set reverted_at = now(), reverted_by = (select auth.uid())
  where id = p_log_id;
end;
$$;

revoke all on function public.admin_revert_staff_action(uuid) from public;
grant execute on function public.admin_revert_staff_action(uuid) to authenticated;

-- Migrate meaningful historical attendance audit rows.
insert into public.staff_action_log
  (entity_type, entity_id, action, actor_id, actor_role, old_data, new_data, created_at, revertible)
select
  'attendance',
  l.attendance_id::text,
  l.action,
  l.changed_by,
  p.role::text,
  case when l.action = 'insert' then null
       else jsonb_build_object(
         'id', l.attendance_id,
         'status', l.old_status,
         'excused', l.old_excused,
         'excuse_note', l.old_note
       ) end,
  case when l.action = 'delete' then null
       else jsonb_build_object(
         'id', l.attendance_id,
         'status', l.new_status,
         'excused', l.new_excused,
         'excuse_note', l.new_note
       ) end,
  l.created_at,
  true
from public.attendance_audit_log l
left join public.profiles p on p.id = l.changed_by
where l.attendance_id is not null
  and p.role in ('admin', 'hr', 'teacher')
  and (l.action <> 'update' or (
    l.old_status is distinct from l.new_status
    or l.old_excused is distinct from l.new_excused
    or l.old_note is distinct from l.new_note
  ))
  and not exists (
    select 1 from public.staff_action_log s
    where s.entity_type = 'attendance'
      and s.entity_id = l.attendance_id::text
      and s.action = l.action
      and s.created_at = l.created_at
  );

-- Stop the old attendance-only trigger; the generic trigger below replaces it.
drop trigger if exists attendance_audit_trigger on public.attendance;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'sessions', 'attendance', 'assignments', 'submissions',
    'submission_similarity', 'announcements', 'session_materials',
    'student_warnings', 'points_config', 'grading_settings', 'app_settings'
  ] loop
    execute format('drop trigger if exists staff_action_%I on public.%I', t, t);
    execute format(
      'create trigger staff_action_%I after insert or update or delete on public.%I '
      || 'for each row execute function public.log_staff_action()',
      t, t
    );
  end loop;
end $$;
