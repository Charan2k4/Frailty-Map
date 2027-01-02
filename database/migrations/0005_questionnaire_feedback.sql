-- =============================================================================
-- FrailtyMap 0005: questionnaire changes from the first user review
--
--   * Mood answers are now Lonely, Dull, Okay and Happy, each with a short hint.
--   * "How was your memory today?" is replaced by "Did you complete your routine
--     activities?". It is a new question, because the answers cannot be compared.
--   * "Was your sleep disturbed last night?" is no longer asked.
--   * A new kind of question, "text", holds a short message for the caregiver.
--
-- Retired questions are switched off, not deleted, so past answers stay readable.
-- Safe to re-run: later edits made in the dashboard are not overwritten.
-- =============================================================================

alter table public.checkin_questions drop constraint if exists checkin_questions_input_type_check;
alter table public.checkin_questions add constraint checkin_questions_input_type_check
  check (input_type in ('single_choice', 'number', 'text'));

alter table public.checkin_questions drop constraint if exists checkin_questions_text_length_check;
alter table public.checkin_questions add constraint checkin_questions_text_length_check
  check (input_type <> 'text' or max_value between 1 and 2000);

comment on column public.checkin_questions.options is
  '[{"value","label","short_label","hint","rank"}]. hint is a short explanation shown under the answer. rank is only the ORDER of the answers on a chart; it is not a clinical score. Leave rank out when the answers have no order.';
comment on column public.checkin_questions.max_value is
  'Largest number allowed, or for a text question the most characters allowed.';

update public.checkin_questions
set question_text = 'How was your mood today?',
    help_text = 'Choose the word closest to how you felt. Seeing other people is a separate question below.',
    options = '[
      {"value":"very_low","label":"Lonely","short_label":"Lonely","hint":"I missed having someone with me","rank":1},
      {"value":"low","label":"Dull","short_label":"Dull","hint":"I felt low, or not interested in much","rank":2},
      {"value":"okay","label":"Okay","short_label":"Okay","hint":"Neither good nor bad","rank":3},
      {"value":"good","label":"Happy","short_label":"Happy","hint":"I felt cheerful","rank":4}]'::jsonb
where key = 'wellbeing_mood' and options @> '[{"value":"very_low","label":"Very low"}]'::jsonb;

update public.checkin_questions set is_active = false
where key in ('sleep_disturbance', 'wellbeing_memory')
  and not exists (select 1 from public.checkin_questions where key = 'wellbeing_routine');

insert into public.checkin_questions
  (key, section_key, sort_order, short_title, question_text, help_text, input_type, options,
   min_value, max_value, unit, is_required, show_when, show_in_trends, review_status)
values
('wellbeing_routine', 'wellbeing', 2, 'Routine activities', 'Did you complete your routine activities?',
 'The things you usually do in a day.', 'single_choice',
 '[{"value":"could_not","label":"No, I could not do them","short_label":"Could not","rank":1},
   {"value":"some","label":"Only some of them","short_label":"Only some","rank":2},
   {"value":"with_help","label":"Yes, with some help","short_label":"With help","rank":3},
   {"value":"alone","label":"Yes, all by myself","short_label":"By myself","rank":4}]',
 null, null, null, false, null, true, 'needs_review'),
('wellbeing_message', 'wellbeing', 5, 'Message to caregiver',
 'Do you have any activities you would enjoy doing, or anything you want to share with your caregiver?',
 'Anyone you have allowed to see your check-ins can read this.', 'text',
 '[]', null, 500, null, false, null, false, 'agreed')
on conflict (key) do nothing;

-- Same function as in 0003, with text answers added.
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
    where q.input_type = 'number'
       or o.item is not null
       or (q.input_type = 'text' and char_length(a.value) between 1 and q.max_value)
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
