-- =============================================================================
-- FrailtyMap 0001: tables, constraints and indexes
--
-- Conventions
--   * Every private table carries user_id, so Row Level Security (0002) and the
--     Checkpoint 6 caregiver policies can be expressed the same way everywhere.
--   * Calendar dates (checkin_date, log_date ...) are the user's LOCAL date.
--     Timestamps are UTC (timestamptz).
--   * Safe to re-run: objects are created only when they do not exist.
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  role          text not null default 'elderly' check (role in ('elderly', 'caregiver')),
  full_name     text not null default '' check (char_length(full_name) <= 120),
  date_of_birth date check (date_of_birth >= date '1900-01-01'),
  gender        text check (gender in ('female', 'male', 'other', 'prefer_not_to_say')),
  phone         text check (char_length(phone) <= 30),
  timezone      text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.profiles is 'One row per auth user. Age is calculated from date_of_birth, never stored.';
comment on column public.profiles.timezone is 'IANA name, e.g. Asia/Kolkata. Decides which calendar day "today" is.';

create table if not exists public.emergency_contacts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 120),
  relationship text check (char_length(relationship) <= 60),
  phone        text not null check (char_length(phone) between 3 and 30),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists emergency_contacts_user_idx on public.emergency_contacts (user_id);

create table if not exists public.medical_conditions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 160),
  diagnosed_year smallint check (diagnosed_year between 1900 and 2200),
  notes          text check (char_length(notes) <= 1000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index if not exists medical_conditions_user_name_key
  on public.medical_conditions (user_id, lower(name));

create table if not exists public.medical_history (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  event_type text not null default 'other'
             check (event_type in ('surgery', 'hospital_stay', 'fall', 'injury', 'allergy', 'other')),
  title      text not null check (char_length(title) between 1 and 160),
  event_date date,
  notes      text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists medical_history_user_date_idx
  on public.medical_history (user_id, event_date desc);

-- ---------------------------------------------------------------------------
-- Medicines
-- ---------------------------------------------------------------------------
create table if not exists public.medications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 160),
  dosage       text check (char_length(dosage) <= 80),
  instructions text check (char_length(instructions) <= 300),
  times        text[] not null default '{}'
               check (times <@ array['morning', 'afternoon', 'evening', 'night']::text[]),
  start_date   date not null default current_date,
  end_date     date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  unique (id, user_id)
);
create index if not exists medications_user_idx on public.medications (user_id, start_date, end_date);
comment on column public.medications.times is
  'Times of day the medicine appears on the checklist. Empty = only when needed (not on the checklist).';
comment on column public.medications.end_date is
  'Last day taken. Changing the times closes this row and starts a new one, so past completion stays correct.';

create table if not exists public.medication_logs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  medication_id uuid not null,
  log_date      date not null,
  time_slot     text not null check (time_slot in ('morning', 'afternoon', 'evening', 'night')),
  status        text not null check (status in ('taken', 'skipped')),
  recorded_at   timestamptz not null default now(),
  -- The composite key makes it impossible to log against another person's medicine.
  foreign key (medication_id, user_id) references public.medications (id, user_id) on delete cascade,
  unique (medication_id, log_date, time_slot)
);
create index if not exists medication_logs_user_date_idx on public.medication_logs (user_id, log_date);

-- ---------------------------------------------------------------------------
-- Configurable questionnaire
-- ---------------------------------------------------------------------------
create table if not exists public.checkin_sections (
  key         text primary key check (key ~ '^[a-z_]+$'),
  title       text not null,
  description text,
  sort_order  smallint not null default 0
);

create table if not exists public.checkin_questions (
  id            uuid primary key default gen_random_uuid(),
  key           text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  section_key   text not null references public.checkin_sections (key),
  question_text text not null,
  short_title   text not null,
  help_text     text,
  input_type    text not null check (input_type in ('single_choice', 'number')),
  options       jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  min_value     smallint,
  max_value     smallint,
  unit          text,
  is_required   boolean not null default true,
  show_when     jsonb,
  show_in_trends boolean not null default true,
  review_status text not null default 'needs_review' check (review_status in ('agreed', 'needs_review', 'approved')),
  sort_order    smallint not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (input_type <> 'single_choice' or jsonb_array_length(options) >= 2),
  check (input_type <> 'number' or (min_value is not null and max_value is not null and min_value < max_value))
);
create index if not exists checkin_questions_section_idx on public.checkin_questions (section_key, sort_order);
comment on column public.checkin_questions.options is
  '[{"value","label","short_label","rank"}]. rank is only the ORDER of the answers on a chart; it is not a clinical score. Leave rank out when the answers have no order.';
comment on column public.checkin_questions.show_when is
  'Show only when an earlier answer matches: {"question":"key","in":["value"]} or {"question":"key","min":1}.';
comment on column public.checkin_questions.review_status is
  'agreed = wording supplied in the project brief; needs_review = draft wording; approved = signed off by a professional.';

-- ---------------------------------------------------------------------------
-- Daily check-ins
-- ---------------------------------------------------------------------------
create table if not exists public.daily_checkins (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  checkin_date date not null,
  status       text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  updated_at   timestamptz not null default now(),
  check ((status = 'completed') = (submitted_at is not null)),
  unique (user_id, checkin_date),             -- one check-in per person per day
  unique (id, user_id, checkin_date)          -- target for the composite keys below
);

create table if not exists public.checkin_responses (
  id            uuid primary key default gen_random_uuid(),
  checkin_id    uuid not null,
  user_id       uuid not null,
  response_date date not null,
  question_id   uuid references public.checkin_questions (id) on delete set null,
  section_key   text not null,
  question_key  text not null,
  question_text text not null,
  answer_value  text not null,
  answer_label  text not null,
  answer_rank   smallint,
  numeric_value numeric,
  answered_at   timestamptz not null default now(),
  foreign key (checkin_id, user_id, response_date)
    references public.daily_checkins (id, user_id, checkin_date) on delete cascade,
  unique (checkin_id, question_key)
);
create index if not exists checkin_responses_user_date_idx on public.checkin_responses (user_id, response_date);
create index if not exists checkin_responses_question_idx on public.checkin_responses (question_id);
comment on table public.checkin_responses is
  'Question and answer wording is copied in at save time, so history stays accurate when the questionnaire changes.';

create table if not exists public.mobility_assessments (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null,
  assessment_date       date not null,
  checkin_id            uuid not null unique,
  walking_duration      text,
  walking_rank          smallint,
  balance               text,
  balance_rank          smallint,
  daily_movement        text,
  movement_rank         smallint,
  physical_independence text,
  independence_rank     smallint,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (checkin_id, user_id, assessment_date)
    references public.daily_checkins (id, user_id, checkin_date) on delete cascade,
  unique (user_id, assessment_date)
);
comment on table public.mobility_assessments is
  'One dated mobility record per day, written by save_checkin() from the Mobility section.';

-- ---------------------------------------------------------------------------
-- Exercises
-- ---------------------------------------------------------------------------
create table if not exists public.exercises (
  id                    uuid primary key default gen_random_uuid(),
  slug                  text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name                  text not null,
  description           text not null,
  instructions          text[] not null default '{}',
  safety_note           text,
  media_type            text not null default 'illustration' check (media_type in ('illustration', 'image', 'video')),
  media_url             text,
  recommended_frequency text,
  review_status         text not null default 'needs_review' check (review_status in ('needs_review', 'approved')),
  sort_order            smallint not null default 0,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (media_type = 'illustration' or media_url is not null)
);
comment on column public.exercises.recommended_frequency is
  'Leave NULL until a physiotherapist supplies it. The app then says "Ask your physiotherapist".';

create table if not exists public.exercise_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id),
  log_date    date not null,
  repetitions smallint check (repetitions between 1 and 1000),
  completed   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (completed or repetitions is not null),
  unique (user_id, exercise_id, log_date)
);
create index if not exists exercise_logs_user_date_idx on public.exercise_logs (user_id, log_date);
create index if not exists exercise_logs_exercise_idx on public.exercise_logs (exercise_id);

-- ---------------------------------------------------------------------------
-- Schedule and appointments
-- ---------------------------------------------------------------------------
create table if not exists public.schedules (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  kind          text not null default 'activity' check (kind in ('appointment', 'exercise', 'activity', 'other')),
  title         text not null check (char_length(title) between 1 and 160),
  schedule_date date not null,
  start_time    time,
  location      text check (char_length(location) <= 160),
  notes         text check (char_length(notes) <= 500),
  repeats       text not null default 'none' check (repeats in ('none', 'daily', 'weekly')),
  repeat_until  date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (repeat_until is null or repeat_until >= schedule_date)
);
create index if not exists schedules_user_date_idx on public.schedules (user_id, schedule_date);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'emergency_contacts', 'medical_conditions', 'medical_history', 'medications',
    'checkin_questions', 'daily_checkins', 'mobility_assessments', 'exercises', 'exercise_logs', 'schedules'
  ] loop
    execute format('create or replace trigger set_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;
