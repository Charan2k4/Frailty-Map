-- =============================================================================
-- FrailtyMap 0002: privileges, Row Level Security and profile creation
--
-- Two layers protect private data:
--   1. The FastAPI backend verifies the access token on every request.
--   2. The backend calls the database AS THAT USER, so these policies apply
--      even if the backend had a bug. No service-role key is involved.
--
-- Checkpoint 6: add caregiver access as extra SELECT policies on these tables
-- (policies are OR-ed together). Nothing here has to be rewritten.
-- =============================================================================

-- Shared catalogue: signed-in users may read it; it is edited in the dashboard.
do $$
declare
  t text;
begin
  foreach t in array array['checkin_sections', 'checkin_questions', 'exercises'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists "Signed-in users can read" on public.%I', t);
    execute format('create policy "Signed-in users can read" on public.%I
                    for select to authenticated using (true)', t);
  end loop;
end;
$$;

-- Private tables: a user can only ever reach rows that carry their own id.
do $$
declare
  t text;
begin
  foreach t in array array[
    'emergency_contacts', 'medical_conditions', 'medical_history', 'medications', 'medication_logs',
    'daily_checkins', 'checkin_responses', 'mobility_assessments', 'exercise_logs', 'schedules'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);

    execute format('drop policy if exists "Owner can read" on public.%I', t);
    execute format('create policy "Owner can read" on public.%I
                    for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists "Owner can add" on public.%I', t);
    execute format('create policy "Owner can add" on public.%I
                    for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists "Owner can change" on public.%I', t);
    execute format('create policy "Owner can change" on public.%I
                    for update to authenticated using (user_id = (select auth.uid()))
                    with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists "Owner can remove" on public.%I', t);
    execute format('create policy "Owner can remove" on public.%I
                    for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

-- Profiles: created by the trigger below. Users may edit their details but not
-- their id or role, which is why UPDATE is granted column by column.
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, date_of_birth, gender, phone, timezone) on public.profiles to authenticated;
grant all on public.profiles to service_role;

drop policy if exists "Owner can read" on public.profiles;
create policy "Owner can read" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
drop policy if exists "Owner can change" on public.profiles;
create policy "Owner can change" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Create a profile whenever someone registers.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, timezone)
  values (
    new.id,
    left(coalesce(trim(new.raw_user_meta_data ->> 'full_name'), ''), 120),
    coalesce(nullif(left(new.raw_user_meta_data ->> 'timezone', 64), ''), 'UTC')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts that already existed before this migration also get a profile.
insert into public.profiles (id, full_name)
select id, left(coalesce(trim(raw_user_meta_data ->> 'full_name'), ''), 120) from auth.users
on conflict (id) do nothing;
