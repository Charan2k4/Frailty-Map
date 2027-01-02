-- =============================================================================
-- FrailtyMap 0008: "Needs attention" rules and alerts
--
-- Plain counting rules over a person's own answers. They describe a lasting change;
-- they do not diagnose, score or predict anything.
--
-- EVERY THRESHOLD BELOW IS PENDING PROFESSIONAL VALIDATION. They are ordinary rows
-- in alert_rules, so a professional's changes need no new release. See
-- docs/ALERT_RULES_REVIEW.md.
--
-- How a rule is checked
--   recent = the last recent_days days (today included)
--   usual  = the middle answer (median) of the usual_days days before that
--   Attention when at least min_recent days were recorded recently AND at least
--   min_share of them are
--     "change": all worse than usual (needs min_usual recorded days before), or
--     "level" : at level_value or worse.
--   Fewer recorded days than that is reported as "insufficient", never as fine.
-- =============================================================================

create table if not exists public.alert_rules (
  key            text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  question_key   text not null unique references public.checkin_questions (key),
  direction      text not null check (direction in ('lower', 'higher')),
  compare_usual  boolean not null default true,
  level_value    numeric,
  recent_days    smallint not null default 7 check (recent_days between 1 and 60),
  usual_days     smallint not null default 28 check (usual_days between 7 and 180),
  min_recent     smallint not null default 5 check (min_recent >= 1),
  min_usual      smallint not null default 10 check (min_usual >= 1),
  min_share      numeric not null default 0.8 check (min_share > 0.5 and min_share <= 1),
  change_message text,
  level_message  text,
  suggestion     text not null,
  review_status  text not null default 'pending_validation' check (review_status in ('pending_validation', 'approved')),
  is_active      boolean not null default true,
  sort_order     smallint not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (min_recent <= recent_days and min_usual <= usual_days),
  check (compare_usual or level_value is not null),
  check (not compare_usual or change_message is not null),
  check (level_value is null or level_message is not null)
);
comment on table public.alert_rules is
  'Thresholds for "Needs attention". Starting values only: pending validation by a doctor or physiotherapist.';
comment on column public.alert_rules.direction is 'Which way is worse for this question.';
comment on column public.alert_rules.level_value is
  'Answer order (rank) or number that counts as low/high by itself. Setting recent_days = min_recent = 1 would make a same-day alert; no rule does this today.';

create table if not exists public.health_alerts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  rule_key         text not null references public.alert_rules (key),
  question_key     text not null,
  section_key      text not null,
  title            text not null,
  message          text not null,
  suggestion       text not null,
  reason           text not null check (reason in ('change', 'level')),
  reference_value  numeric not null,
  usual_text       text,
  recent_text      text not null,
  matching_days    smallint not null,
  recorded_days    smallint not null,
  observed_from    date not null,
  observed_to      date not null,
  status           text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  acknowledged_at  timestamptz,
  resolved_at      timestamptz,
  resolution       text check (resolution in ('reviewed', 'back_to_usual')),
  reviewed_by      uuid references public.profiles (id) on delete set null,
  reviewed_by_name text,
  note             text check (char_length(note) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((status = 'resolved') = (resolved_at is not null)),
  check ((resolved_at is null) = (resolution is null))
);
create unique index if not exists health_alerts_one_unresolved
  on public.health_alerts (user_id, rule_key) where status <> 'resolved';
create index if not exists health_alerts_user_idx on public.health_alerts (user_id, created_at desc);
comment on column public.health_alerts.reference_value is
  'What recent answers were compared with when the alert started. It closes by itself only when answers return to that.';

create or replace trigger set_updated_at before update on public.alert_rules
  for each row execute function public.set_updated_at();
create or replace trigger set_updated_at before update on public.health_alerts
  for each row execute function public.set_updated_at();

alter table public.notifications drop constraint if exists notifications_alert_id_fkey;
alter table public.notifications add constraint notifications_alert_id_fkey
  foreign key (alert_id) references public.health_alerts (id) on delete cascade;

-- Read-only for everybody. Alerts are only written by the two functions below.
do $$
declare
  t text;
begin
  foreach t in array array['alert_rules', 'health_alerts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end;
$$;
drop policy if exists "Signed-in users can read" on public.alert_rules;
create policy "Signed-in users can read" on public.alert_rules for select to authenticated using (true);
drop policy if exists "Owner can read" on public.health_alerts;
create policy "Owner can read" on public.health_alerts
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Caregiver can read" on public.health_alerts;
create policy "Caregiver can read" on public.health_alerts
  for select to authenticated using (user_id in (select app_internal.people_sharing('checkins')));

create or replace function app_internal.may_see_checkins(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_user_id = auth.uid() or p_user_id in (select app_internal.people_sharing('checkins')), false);
$$;
revoke execute on function app_internal.may_see_checkins(uuid) from public, anon, authenticated;

create or replace function app_internal.local_today(p_user_id uuid)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return (select (now() at time zone timezone)::date from public.profiles where id = p_user_id);
exception when invalid_parameter_value then
  return (now() at time zone 'UTC')::date;
end;
$$;
revoke execute on function app_internal.local_today(uuid) from public, anon, authenticated;

-- Checks every rule for one person and keeps their alerts up to date. Running it
-- again changes nothing unless the answers did. Returns one entry per rule.
create or replace function public.evaluate_health_alerts(p_user_id uuid default auth.uid())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today     date;
  v_result    jsonb := '[]'::jsonb;
  v_rule      record;
  v_alert     public.health_alerts;
  v_sign      integer;
  v_from      date;
  v_values    numeric[];
  v_matching  numeric[];
  v_recent    integer;
  v_usual     integer;
  v_middle    numeric;
  v_reason    text;
  v_reference numeric;
  v_status    text;
  v_recent_text text;
begin
  if not app_internal.may_see_checkins(p_user_id) then
    raise exception 'No access to these check-ins' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 8));  -- one check at a time per person
  v_today := app_internal.local_today(p_user_id);

  for v_rule in
    select r.*, q.short_title, q.section_key, q.input_type, q.unit, q.options
    from public.alert_rules r join public.checkin_questions q on q.key = r.question_key
    where r.is_active and q.is_active
    order by r.sort_order, r.key
  loop
    v_sign := case v_rule.direction when 'lower' then -1 else 1 end;
    v_from := v_today - (v_rule.recent_days - 1);
    v_reason := null;

    select coalesce(array_agg(value) filter (where day >= v_from), '{}'),
           count(*) filter (where day < v_from),
           percentile_disc(0.5) within group (order by value) filter (where day < v_from)
    into v_values, v_usual, v_middle
    from (select response_date as day, coalesce(numeric_value, answer_rank) as value
          from public.checkin_responses
          where user_id = p_user_id and question_key = v_rule.question_key
            and response_date between v_from - v_rule.usual_days and v_today) as answers
    where value is not null;
    v_recent := cardinality(v_values);

    select * into v_alert from public.health_alerts
    where user_id = p_user_id and rule_key = v_rule.key and status <> 'resolved';

    if v_recent < v_rule.min_recent then
      v_status := 'insufficient';  -- an alert that is already open stays open

    elsif v_alert.id is not null then
      v_matching := array(select v from unnest(v_values) v where
        case v_alert.reason when 'change' then v_sign * v > v_sign * v_alert.reference_value
                            else v_sign * v >= v_sign * v_alert.reference_value end);
      if cardinality(v_matching) < 0.5 * v_recent then
        update public.health_alerts
        set status = 'resolved', resolved_at = now(), resolution = 'back_to_usual' where id = v_alert.id;
        update public.notifications set status = 'done', completed_at = now()
        where alert_id = v_alert.id and status = 'active';
        v_status := 'steady';
      else
        v_status := 'attention';
        v_reason := v_alert.reason;
        v_reference := v_alert.reference_value;
      end if;

    else
      if v_rule.compare_usual and v_usual >= v_rule.min_usual then
        v_matching := array(select v from unnest(v_values) v where v_sign * v > v_sign * v_middle);
        if cardinality(v_matching) >= v_rule.min_share * v_recent then
          v_reason := 'change';
          v_reference := v_middle;
        end if;
      end if;
      if v_reason is null and v_rule.level_value is not null then
        v_matching := array(select v from unnest(v_values) v where v_sign * v >= v_sign * v_rule.level_value);
        if cardinality(v_matching) >= v_rule.min_share * v_recent then
          v_reason := 'level';
          v_reference := v_rule.level_value;
        end if;
      end if;

      if v_reason is null then
        v_status := case when v_rule.compare_usual and v_usual < v_rule.min_usual
                         then 'insufficient' else 'steady' end;
      elsif exists (select 1 from public.health_alerts
                    where user_id = p_user_id and rule_key = v_rule.key and resolution = 'reviewed'
                      and resolved_at >= v_from) then
        v_status := 'reviewed';  -- somebody has just dealt with this; look again in a few days
        v_reason := null;
      else
        v_status := 'attention';
      end if;
    end if;

    if v_reason is not null then
      -- Numbers show the middle value, choices the most common answer, in today's wording.
      select case when v_rule.input_type = 'number'
                  then concat_ws(' ', 'About', trim_scale(percentile_disc(0.5) within group (order by v)), v_rule.unit)
                  else (select o ->> 'label' from jsonb_array_elements(v_rule.options) o
                        where (o ->> 'rank')::numeric = mode() within group (order by v)) end
      into v_recent_text from unnest(v_matching) v;

      insert into public.health_alerts as a (
        user_id, rule_key, question_key, section_key, title, message, suggestion, reason, reference_value,
        usual_text, recent_text, matching_days, recorded_days, observed_from, observed_to)
      values (
        p_user_id, v_rule.key, v_rule.question_key, v_rule.section_key, v_rule.short_title,
        case v_reason when 'change' then v_rule.change_message else v_rule.level_message end,
        v_rule.suggestion, v_reason, v_reference,
        case when v_reason = 'level' then null
             when v_rule.input_type = 'number' then concat_ws(' ', 'About', trim_scale(v_reference), v_rule.unit)
             else (select o ->> 'label' from jsonb_array_elements(v_rule.options) o
                   where (o ->> 'rank')::numeric = v_reference) end,
        coalesce(v_recent_text, 'Different from usual'), cardinality(v_matching), v_recent, v_from, v_today)
      on conflict (user_id, rule_key) where status <> 'resolved' do update set
        recent_text = excluded.recent_text, matching_days = excluded.matching_days,
        recorded_days = excluded.recorded_days, observed_to = excluded.observed_to;
    end if;

    v_result := v_result || jsonb_build_object(
      'key', v_rule.key, 'question_key', v_rule.question_key, 'section_key', v_rule.section_key,
      'title', v_rule.short_title, 'status', v_status,
      'recorded_days', v_recent, 'needed_days', v_rule.min_recent, 'recent_days', v_rule.recent_days,
      'usual_recorded_days', case when v_rule.compare_usual then v_usual end,
      'usual_needed_days', case when v_rule.compare_usual then v_rule.min_usual end,
      'usual_days', case when v_rule.compare_usual then v_rule.usual_days end,
      'review_status', v_rule.review_status);
  end loop;
  return v_result;
end;
$$;

-- The person or an allowed caregiver records that they have looked at an alert.
create or replace function public.review_health_alert(p_alert_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alert public.health_alerts;
begin
  if p_status not in ('acknowledged', 'resolved') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  select * into v_alert from public.health_alerts where id = p_alert_id for update;
  if not found or not app_internal.may_see_checkins(v_alert.user_id) then
    raise exception 'Alert not found' using errcode = 'P0002';
  end if;
  if v_alert.status = 'resolved' then
    return;
  end if;
  update public.health_alerts set
    status = p_status,
    acknowledged_at = coalesce(acknowledged_at, now()),
    resolved_at = case when p_status = 'resolved' then now() end,
    resolution = case when p_status = 'resolved' then 'reviewed' end,
    reviewed_by = auth.uid(),
    reviewed_by_name = (select nullif(full_name, '') from public.profiles where id = auth.uid()),
    note = coalesce(nullif(trim(p_note), ''), note)
  where id = p_alert_id;
  update public.notifications set status = 'done', completed_at = now()
  where alert_id = p_alert_id and status = 'active';
end;
$$;

revoke execute on function public.evaluate_health_alerts(uuid) from public, anon;
revoke execute on function public.review_health_alert(uuid, text, text) from public, anon;
grant execute on function public.evaluate_health_alerts(uuid) to authenticated, service_role;
grant execute on function public.review_health_alert(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Starting rules: ALL PENDING PROFESSIONAL VALIDATION
-- ---------------------------------------------------------------------------
insert into public.alert_rules
  (key, question_key, direction, compare_usual, level_value, sort_order, change_message, level_message, suggestion)
values
('walking', 'mobility_walking', 'lower', true, null, 1,
 'Walking has been shorter than usual for several days.', null,
 'Ask how walking feels at the moment. If this carries on, mention it to a doctor or physiotherapist.'),
('balance', 'mobility_balance', 'lower', true, null, 2,
 'Feeling less steady than usual while walking for several days.', null,
 'Check that paths at home are clear and well lit, and mention it to a doctor or physiotherapist.'),
('movement', 'mobility_movement', 'lower', true, null, 3,
 'Less time spent moving around than usual for several days.', null,
 'Ask if something is making it harder to move about, and look for a small activity to do together.'),
('everyday_tasks', 'mobility_independence', 'lower', true, null, 4,
 'Everyday tasks have been harder than usual for several days.', null,
 'Ask which tasks need help. If this carries on, mention it to a doctor or physiotherapist.'),
('tiredness', 'fatigue_level', 'higher', true, 4, 5,
 'More tired than usual for several days.', 'Very tired on most days this week.',
 'Ask about rest and how the days have been. If this carries on, mention it to a doctor.'),
('appetite', 'appetite_level', 'lower', false, 2, 6,
 null, 'Appetite has been less than usual on most days this week.',
 'Ask which foods sound good and try eating together. If this carries on, mention it to a doctor.'),
('meals', 'appetite_meals', 'lower', true, null, 7,
 'Fewer proper meals than usual for several days.', null,
 'Ask if cooking or shopping has been difficult. If this carries on, mention it to a doctor.'),
('sleep', 'sleep_wakings', 'higher', true, null, 8,
 'Waking up more often at night than usual for several days.', null,
 'Look at the reasons given for waking. If this carries on, mention it to a doctor.'),
('water', 'hydration_glasses', 'lower', true, null, 9,
 'Drinking less water than usual for several days.', null,
 'Keep water within reach and offer a drink with meals, unless a doctor has asked to limit fluids.'),
('mood', 'wellbeing_mood', 'lower', false, 2, 10,
 null, 'Feeling lonely or dull on most days this week.',
 'A phone call, a visit or a shared activity may help. If this carries on, mention it to a doctor.'),
('time_with_others', 'wellbeing_social', 'lower', false, 1, 11,
 null, 'No time with other people on most days this week.',
 'Plan a call or a visit, or ask a neighbour or friend to drop in.')
on conflict (key) do nothing;
