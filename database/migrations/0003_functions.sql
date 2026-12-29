-- =============================================================================
-- FrailtyMap 0003: database functions called by the backend
--
-- All are SECURITY INVOKER: they run with the caller's rights, so Row Level
-- Security applies inside them.
-- =============================================================================

-- Saves answers for one day in a single transaction. Used for autosave, editing
-- and submitting. Wording, order and numbers are copied from the questionnaire
-- here rather than trusted from the caller.
create or replace function public.save_checkin(
  p_checkin_date date,
  p_answers      jsonb,                       -- [{"key": "...", "value": "..."}]
  p_removed_keys text[] default '{}',
  p_submit       boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_checkin uuid;
  v_saved   integer;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  -- Creates the day's check-in, or locks the existing one so that two devices
  -- saving at the same moment are applied one after the other.
  insert into public.daily_checkins as c (user_id, checkin_date)
  values (v_user, p_checkin_date)
  on conflict (user_id, checkin_date) do update set updated_at = now()
  returning c.id into v_checkin;

  delete from public.checkin_responses
  where checkin_id = v_checkin and question_key = any (p_removed_keys);

  with incoming as (
    select q.*, a.value as answer, o.item as choice
    from jsonb_to_recordset(p_answers) as a (key text, value text)
    join public.checkin_questions q on q.key = a.key and q.is_active
    left join lateral (
      select item from jsonb_array_elements(q.options) as item where item ->> 'value' = a.value
    ) o on true
    where q.input_type = 'number' or o.item is not null
  ), saved as (
    insert into public.checkin_responses as r (
      checkin_id, user_id, response_date, question_id, section_key, question_key,
      question_text, answer_value, answer_label, answer_rank, numeric_value
    )
    select v_checkin, v_user, p_checkin_date, id, section_key, key, question_text, answer,
           coalesce(choice ->> 'label', concat_ws(' ', answer, unit)),
           (choice ->> 'rank')::smallint,
           case when input_type = 'number' then answer::numeric end
    from incoming
    on conflict (checkin_id, question_key) do update set
      question_id   = excluded.question_id,
      section_key   = excluded.section_key,
      question_text = excluded.question_text,
      answer_label  = excluded.answer_label,
      answer_rank   = excluded.answer_rank,
      numeric_value = excluded.numeric_value,
      -- Keep the original time when the answer itself did not change.
      answered_at   = case when r.answer_value = excluded.answer_value then r.answered_at else now() end,
      answer_value  = excluded.answer_value
    returning 1
  )
  select count(*) into v_saved from saved;

  if v_saved <> jsonb_array_length(p_answers) then
    raise exception 'An answer does not match the questionnaire' using errcode = '22023';
  end if;

  -- Keep the dated mobility record in step with the Mobility section.
  insert into public.mobility_assessments (
    user_id, assessment_date, checkin_id,
    walking_duration, walking_rank, balance, balance_rank,
    daily_movement, movement_rank, physical_independence, independence_rank
  )
  select v_user, p_checkin_date, v_checkin,
    max(answer_label) filter (where question_key = 'mobility_walking'),
    max(answer_rank)  filter (where question_key = 'mobility_walking'),
    max(answer_label) filter (where question_key = 'mobility_balance'),
    max(answer_rank)  filter (where question_key = 'mobility_balance'),
    max(answer_label) filter (where question_key = 'mobility_movement'),
    max(answer_rank)  filter (where question_key = 'mobility_movement'),
    max(answer_label) filter (where question_key = 'mobility_independence'),
    max(answer_rank)  filter (where question_key = 'mobility_independence')
  from public.checkin_responses
  where checkin_id = v_checkin and section_key = 'mobility'
  having count(*) > 0
  on conflict (user_id, assessment_date) do update set
    walking_duration = excluded.walking_duration, walking_rank = excluded.walking_rank,
    balance = excluded.balance, balance_rank = excluded.balance_rank,
    daily_movement = excluded.daily_movement, movement_rank = excluded.movement_rank,
    physical_independence = excluded.physical_independence, independence_rank = excluded.independence_rank;

  if not found then
    delete from public.mobility_assessments where checkin_id = v_checkin;
  end if;

  if p_submit then
    update public.daily_checkins
    set status = 'completed', submitted_at = coalesce(submitted_at, now())
    where id = v_checkin;
  end if;

  return v_checkin;
end;
$$;

-- Changing WHEN a medicine is taken must not rewrite past completion. The old
-- row is closed the day before and a new one starts on the effective date.
create or replace function public.change_medication_times(
  p_medication_id  uuid,
  p_times          text[],
  p_effective_date date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.medications;
  v_id  uuid;
begin
  select * into v_old from public.medications where id = p_medication_id for update;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;

  if v_old.start_date >= p_effective_date then
    update public.medications set times = p_times where id = v_old.id;
    v_id := v_old.id;
  else
    update public.medications set end_date = p_effective_date - 1 where id = v_old.id;
    insert into public.medications (user_id, name, dosage, instructions, times, start_date, end_date)
    values (v_old.user_id, v_old.name, v_old.dosage, v_old.instructions, p_times, p_effective_date, v_old.end_date)
    returning id into v_id;
    update public.medication_logs set medication_id = v_id
    where medication_id = v_old.id and log_date >= p_effective_date;
  end if;

  delete from public.medication_logs
  where medication_id = v_id and log_date >= p_effective_date and not (time_slot = any (p_times));
  return v_id;
end;
$$;

-- Everything recorded between two dates, in one round trip. Returned as a single
-- JSON value so a year of answers is not cut off by the API's row limit.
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

revoke execute on function public.save_checkin(date, jsonb, text[], boolean) from public, anon;
revoke execute on function public.change_medication_times(uuid, text[], date) from public, anon;
revoke execute on function public.get_health_records(date, date, uuid) from public, anon;
grant execute on function public.save_checkin(date, jsonb, text[], boolean) to authenticated, service_role;
grant execute on function public.change_medication_times(uuid, text[], date) to authenticated, service_role;
grant execute on function public.get_health_records(date, date, uuid) to authenticated, service_role;
