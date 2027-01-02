-- =============================================================================
-- FrailtyMap 0007: schedules, medicine timing, medical tests and preferences
--
--   * Schedule items can be marked done or skipped for each day they fall on.
--   * Medicines get clock times, a frequency, and a link to the row that replaced them.
--   * Medical tests hold only dates a person entered. Nothing suggests a frequency.
--   * If a caregiver changes a schedule item or test, the owner is always told.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Schedules
-- ---------------------------------------------------------------------------
alter table public.schedules drop constraint if exists schedules_kind_check;
alter table public.schedules add constraint schedules_kind_check
  check (kind in ('appointment', 'physiotherapy', 'exercise', 'activity', 'other'));
create unique index if not exists schedules_id_user_key on public.schedules (id, user_id);

create table if not exists public.schedule_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  schedule_id uuid not null,
  log_date    date not null,
  status      text not null check (status in ('done', 'skipped')),
  recorded_at timestamptz not null default now(),
  foreign key (schedule_id, user_id) references public.schedules (id, user_id) on delete cascade,
  unique (schedule_id, log_date)
);
create index if not exists schedule_logs_user_date_idx on public.schedule_logs (user_id, log_date);

-- ---------------------------------------------------------------------------
-- Medicines: clock times and frequency
-- ---------------------------------------------------------------------------
alter table public.medications
  add column if not exists reminder_times jsonb not null default '{}'::jsonb,
  add column if not exists frequency text not null default 'daily',
  add column if not exists weekdays smallint[] not null default '{}',
  add column if not exists cycle_start date,
  add column if not exists replaced_by uuid references public.medications (id) on delete set null;

alter table public.medications drop constraint if exists medications_frequency_check;
alter table public.medications add constraint medications_frequency_check check (
  frequency in ('daily', 'alternate_days', 'weekdays')
  and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
  and (frequency = 'weekdays') = (cardinality(weekdays) > 0));
alter table public.medications drop constraint if exists medications_reminder_times_check;
alter table public.medications add constraint medications_reminder_times_check
  check (jsonb_typeof(reminder_times) = 'object');
create index if not exists medications_replaced_by_idx on public.medications (replaced_by);

comment on column public.medications.reminder_times is 'Clock time for each time of day, e.g. {"morning": "08:00"}.';
comment on column public.medications.weekdays is 'For frequency "weekdays": 1 = Monday ... 7 = Sunday.';
comment on column public.medications.cycle_start is
  'For "alternate_days": a day the medicine is taken. Kept when the times change, so the pattern does not shift.';
comment on column public.medications.replaced_by is
  'Set when a change of schedule, or a restart, continued this medicine in a new row.';

-- Changing WHEN a medicine is taken must not rewrite past completion. The old
-- row is closed the day before and a new one starts on the effective date.
create or replace function public.change_medication_schedule(
  p_medication_id  uuid,
  p_times          text[],
  p_frequency      text,
  p_weekdays       smallint[],
  p_effective_date date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old   public.medications;
  v_id    uuid;
  v_cycle date;
begin
  select * into v_old from public.medications where id = p_medication_id for update;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
  if p_frequency = 'alternate_days' then
    v_cycle := case when v_old.frequency = 'alternate_days' then coalesce(v_old.cycle_start, v_old.start_date)
                    else greatest(p_effective_date, v_old.start_date) end;
  end if;

  if v_old.start_date >= p_effective_date then
    update public.medications
    set times = p_times, frequency = p_frequency, weekdays = p_weekdays, cycle_start = v_cycle
    where id = v_old.id;
    v_id := v_old.id;
  else
    insert into public.medications (user_id, name, dosage, instructions, times, reminder_times, frequency,
                                    weekdays, cycle_start, start_date, end_date)
    values (v_old.user_id, v_old.name, v_old.dosage, v_old.instructions, p_times, v_old.reminder_times,
            p_frequency, p_weekdays, v_cycle, p_effective_date, v_old.end_date)
    returning id into v_id;
    update public.medications set end_date = p_effective_date - 1, replaced_by = v_id where id = v_old.id;
    update public.medication_logs set medication_id = v_id
    where medication_id = v_old.id and log_date >= p_effective_date;
  end if;

  delete from public.medication_logs
  where medication_id = v_id and log_date >= p_effective_date and not (time_slot = any (p_times));
  return v_id;
end;
$$;

-- Kept for copies of the app from before this change.
create or replace function public.change_medication_times(
  p_medication_id  uuid,
  p_times          text[],
  p_effective_date date
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select public.change_medication_schedule(id, p_times, frequency, weekdays, p_effective_date)
  from public.medications where id = p_medication_id;
$$;

-- ---------------------------------------------------------------------------
-- Medical tests
-- ---------------------------------------------------------------------------
create table if not exists public.medical_tests (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 160),
  last_completed_on date,
  next_due_on       date,
  instructions      text check (char_length(instructions) <= 500),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists medical_tests_user_idx on public.medical_tests (user_id, next_due_on);
comment on column public.medical_tests.next_due_on is
  'Entered from the doctor''s advice. The app never suggests a date or how often to test.';
create or replace trigger set_updated_at before update on public.medical_tests
  for each row execute function public.set_updated_at();

alter table public.notifications drop constraint if exists notifications_medical_test_id_fkey;
alter table public.notifications add constraint notifications_medical_test_id_fkey
  foreign key (medical_test_id) references public.medical_tests (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Preferences
-- ---------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  text_size  text not null default 'medium' check (text_size in ('small', 'medium', 'large')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create or replace trigger set_updated_at before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['schedule_logs', 'medical_tests', 'user_preferences'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists "Owner has full access" on public.%I', t);
    execute format('create policy "Owner has full access" on public.%I for all to authenticated
                    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
  foreach t in array array['schedule_logs', 'medical_tests'] loop
    execute format('drop policy if exists "Caregiver can read" on public.%I', t);
    execute format('create policy "Caregiver can read" on public.%I for select to authenticated
                    using (user_id in (select app_internal.people_sharing(''schedule'')))', t);
  end loop;
end;
$$;
drop policy if exists "Caregiver can manage" on public.medical_tests;
create policy "Caregiver can manage" on public.medical_tests for all to authenticated
  using (user_id in (select app_internal.people_sharing('manage')))
  with check (user_id in (select app_internal.people_sharing('manage')));

-- ---------------------------------------------------------------------------
-- A caregiver's change is never silent
-- ---------------------------------------------------------------------------
create or replace function app_internal.tell_owner_about_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row  jsonb := to_jsonb(coalesce(new, old));
  v_who  text;
  v_what text := coalesce(v_row ->> 'title', v_row ->> 'name');
  v_test boolean := tg_table_name = 'medical_tests';
begin
  if auth.uid() is null or auth.uid() = (v_row ->> 'user_id')::uuid
     or not exists (select 1 from public.profiles where id = (v_row ->> 'user_id')::uuid) then  -- account being deleted
    return null;
  end if;
  select caregiver_name into v_who from public.caregiver_links
  where user_id = (v_row ->> 'user_id')::uuid and caregiver_id = auth.uid() and revoked_at is null;

  insert into public.notifications (user_id, kind, status, title, body, link, dedupe_key)
  values (
    (v_row ->> 'user_id')::uuid,
    case when v_test then 'medical_test' else 'schedule' end,
    'info',
    left(coalesce(v_who, 'Your caregiver') || case tg_op when 'INSERT' then ' added: ' when 'UPDATE' then ' changed: '
                                              else ' removed: ' end || v_what, 200),
    'This is in your schedule. If something looks wrong, talk to them or change it yourself.',
    '/schedule',
    'care-change:' || lower(tg_op) || ':' || (v_row ->> 'id') || ':' || current_date)
  on conflict (user_id, dedupe_key) do update
    set title = excluded.title, created_at = now(), read_at = null;
  return null;
end;
$$;
revoke execute on function app_internal.tell_owner_about_change() from public, anon, authenticated;
create or replace trigger tell_owner after insert or update or delete on public.schedules
  for each row execute function app_internal.tell_owner_about_change();
create or replace trigger tell_owner after insert or update or delete on public.medical_tests
  for each row execute function app_internal.tell_owner_about_change();

-- Same function as in 0003, with the new medicine columns.
create or replace function public.get_health_records(
  p_from    date,
  p_to      date,
  p_user_id uuid default auth.uid()
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'checkins', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', checkin_date, 'status', status, 'submitted_at', submitted_at) order by checkin_date), '[]'::jsonb)
      from public.daily_checkins where user_id = p_user_id and checkin_date between p_from and p_to),
    'responses', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', response_date, 'key', question_key, 'value', answer_value, 'label', answer_label,
        'rank', answer_rank, 'number', numeric_value) order by response_date), '[]'::jsonb)
      from public.checkin_responses where user_id = p_user_id and response_date between p_from and p_to),
    'exercise_logs', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', log_date, 'exercise_id', exercise_id, 'repetitions', repetitions, 'completed', completed)
        order by log_date), '[]'::jsonb)
      from public.exercise_logs where user_id = p_user_id and log_date between p_from and p_to),
    'medications', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'dosage', dosage, 'instructions', instructions, 'times', times,
        'reminder_times', reminder_times, 'frequency', frequency, 'weekdays', weekdays, 'cycle_start', cycle_start,
        'start_date', start_date, 'end_date', end_date) order by created_at), '[]'::jsonb)
      from public.medications
      where user_id = p_user_id and start_date <= p_to and (end_date is null or end_date >= p_from)),
    'medication_logs', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', log_date, 'medication_id', medication_id, 'time_slot', time_slot, 'status', status)
        order by log_date), '[]'::jsonb)
      from public.medication_logs where user_id = p_user_id and log_date between p_from and p_to)
  );
$$;

revoke execute on function public.change_medication_schedule(uuid, text[], text, smallint[], date) from public, anon;
grant execute on function public.change_medication_schedule(uuid, text[], text, smallint[], date)
  to authenticated, service_role;
