-- =============================================================================
-- FrailtyMap 0006: caregiver accounts, invitation codes and shared access
--
-- How a caregiver is linked
--   1. The older adult creates a code: random, works once, lasts 48 hours. Only a
--      hash of it is stored.
--   2. The caregiver signs in to their own account and enters the code. This makes
--      a REQUEST. It does not give access.
--   3. The older adult sees who is asking, chooses what to share, and approves.
--   4. Either side can end the access at any time, with immediate effect.
--
-- A caregiver can only READ what is shared, except for schedules and medical tests
-- when "can_manage_schedule" is allowed. Nobody can change another person's answers.
-- =============================================================================

-- Helpers for the rules below. This schema is not reachable through the REST API.
create schema if not exists app_internal;
grant usage on schema app_internal to authenticated;

-- ---------------------------------------------------------------------------
-- Accounts: caregivers choose their account type when they register
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The role only decides which screens a person starts on. Access to somebody
  -- else's records always needs an approved link in caregiver_links.
  insert into public.profiles (id, full_name, timezone, role)
  values (
    new.id,
    left(coalesce(trim(new.raw_user_meta_data ->> 'full_name'), ''), 120),
    coalesce(nullif(left(new.raw_user_meta_data ->> 'timezone', 64), ''), 'UTC'),
    case when new.raw_user_meta_data ->> 'role' = 'caregiver' then 'caregiver' else 'elderly' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.caregiver_invitations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  code_hash  text not null unique,
  expires_at timestamptz not null,
  used_at    timestamptz,
  used_by    uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists caregiver_invitations_user_idx on public.caregiver_invitations (user_id, created_at desc);
comment on column public.caregiver_invitations.code_hash is
  'SHA-256 of the code. The code itself is shown once and never stored.';

create table if not exists public.caregiver_access_requests (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  caregiver_id    uuid not null references public.profiles (id) on delete cascade,
  invitation_id   uuid references public.caregiver_invitations (id) on delete set null,
  caregiver_name  text not null,
  caregiver_email text,
  relationship    text check (char_length(relationship) <= 60),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  created_at      timestamptz not null default now(),
  decided_at      timestamptz,
  check (user_id <> caregiver_id),
  check ((status = 'pending') = (decided_at is null))
);
create unique index if not exists caregiver_access_requests_one_pending
  on public.caregiver_access_requests (user_id, caregiver_id) where status = 'pending';
create index if not exists caregiver_access_requests_caregiver_idx on public.caregiver_access_requests (caregiver_id);

create table if not exists public.caregiver_links (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete cascade,
  caregiver_id        uuid not null references public.profiles (id) on delete cascade,
  request_id          uuid references public.caregiver_access_requests (id) on delete set null,
  caregiver_name      text not null,
  caregiver_email     text,
  relationship        text check (char_length(relationship) <= 60),
  share_checkins      boolean not null default true,
  share_medicines     boolean not null default true,
  share_schedule      boolean not null default true,
  share_medical       boolean not null default false,
  can_manage_schedule boolean not null default false,
  approved_at         timestamptz not null default now(),
  revoked_at          timestamptz,
  revoked_by          uuid references public.profiles (id) on delete set null,
  updated_at          timestamptz not null default now(),
  check (user_id <> caregiver_id),
  check (share_schedule or not can_manage_schedule)
);
create unique index if not exists caregiver_links_one_active
  on public.caregiver_links (user_id, caregiver_id) where revoked_at is null;
create index if not exists caregiver_links_caregiver_idx
  on public.caregiver_links (caregiver_id) where revoked_at is null;
comment on column public.caregiver_links.share_checkins is
  'Check-ins, answers, mobility records, exercises, trends and items needing attention.';
comment on column public.caregiver_links.share_medical is 'Medical conditions, medical history and emergency contacts.';

create or replace trigger set_updated_at before update on public.caregiver_links
  for each row execute function public.set_updated_at();

-- Wrong codes, so that guessing can be stopped.
create table if not exists app_internal.invitation_attempts (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists invitation_attempts_idx on app_internal.invitation_attempts (user_id, attempted_at);
revoke all on app_internal.invitation_attempts from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Who shares what with the signed-in person. Read live on every request, so
-- ending access takes effect at once.
-- ---------------------------------------------------------------------------
create or replace function app_internal.people_sharing(p_what text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select user_id
  from public.caregiver_links
  where caregiver_id = auth.uid() and revoked_at is null
    and case p_what
      when 'any'       then true
      when 'checkins'  then share_checkins
      when 'medicines' then share_medicines
      when 'schedule'  then share_schedule
      when 'medical'   then share_medical
      when 'manage'    then can_manage_schedule
      else false
    end;
$$;
revoke execute on function app_internal.people_sharing(text) from public, anon;
grant execute on function app_internal.people_sharing(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['caregiver_invitations', 'caregiver_access_requests', 'caregiver_links'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end;
$$;

-- Rows are only ever created by the functions below. The hash is never readable.
grant select (id, user_id, expires_at, used_at, revoked_at, created_at) on public.caregiver_invitations to authenticated;
grant select on public.caregiver_access_requests, public.caregiver_links to authenticated;
grant update (share_checkins, share_medicines, share_schedule, share_medical, can_manage_schedule)
  on public.caregiver_links to authenticated;

drop policy if exists "Owner can read" on public.caregiver_invitations;
create policy "Owner can read" on public.caregiver_invitations
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Both sides can read" on public.caregiver_access_requests;
create policy "Both sides can read" on public.caregiver_access_requests
  for select to authenticated using ((select auth.uid()) in (user_id, caregiver_id));

drop policy if exists "Both sides can read" on public.caregiver_links;
create policy "Both sides can read" on public.caregiver_links
  for select to authenticated using ((select auth.uid()) in (user_id, caregiver_id));
drop policy if exists "Owner can change what is shared" on public.caregiver_links;
create policy "Owner can change what is shared" on public.caregiver_links
  for update to authenticated using (user_id = (select auth.uid()) and revoked_at is null)
  with check (user_id = (select auth.uid()));

-- Read-only access for approved caregivers, added alongside the owner policies.
do $$
declare
  shared record;
begin
  for shared in
    select * from (values
      ('daily_checkins', 'checkins'), ('checkin_responses', 'checkins'), ('mobility_assessments', 'checkins'),
      ('exercise_logs', 'checkins'), ('medications', 'medicines'), ('medication_logs', 'medicines'),
      ('schedules', 'schedule'), ('medical_conditions', 'medical'), ('medical_history', 'medical'),
      ('emergency_contacts', 'medical')
    ) as v (table_name, what)
  loop
    execute format('drop policy if exists "Caregiver can read" on public.%I', shared.table_name);
    execute format('create policy "Caregiver can read" on public.%I for select to authenticated
                    using (user_id in (select app_internal.people_sharing(%L)))', shared.table_name, shared.what);
  end loop;
end;
$$;
drop policy if exists "Caregiver can read" on public.profiles;
create policy "Caregiver can read" on public.profiles
  for select to authenticated using (id in (select app_internal.people_sharing('any')));

-- Caregivers who are allowed to may also add, change and remove schedule items.
drop policy if exists "Caregiver can add" on public.schedules;
create policy "Caregiver can add" on public.schedules
  for insert to authenticated with check (user_id in (select app_internal.people_sharing('manage')));
drop policy if exists "Caregiver can change" on public.schedules;
create policy "Caregiver can change" on public.schedules
  for update to authenticated using (user_id in (select app_internal.people_sharing('manage')))
  with check (user_id in (select app_internal.people_sharing('manage')));
drop policy if exists "Caregiver can remove" on public.schedules;
create policy "Caregiver can remove" on public.schedules
  for delete to authenticated using (user_id in (select app_internal.people_sharing('manage')));

-- ---------------------------------------------------------------------------
-- In-app notifications (also used by the reminders in 0007)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  subject_user_id uuid references public.profiles (id) on delete cascade,
  kind            text not null check (kind in
                    ('medicine', 'schedule', 'medical_test', 'checkin', 'health_alert', 'access')),
  title           text not null check (char_length(title) between 1 and 200),
  body            text check (char_length(body) <= 600),
  link            text check (link like '/%' and link not like '//%' and char_length(link) <= 300),
  dedupe_key      text not null check (char_length(dedupe_key) <= 200),
  status          text not null default 'active' check (status in ('active', 'done', 'expired', 'info')),
  due_on          date,
  time_slot       text check (time_slot in ('morning', 'afternoon', 'evening', 'night')),
  schedule_id     uuid references public.schedules (id) on delete cascade,
  medical_test_id uuid,
  alert_id        uuid,
  expires_on      date,
  read_at         timestamptz,
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  unique (user_id, dedupe_key),
  check ((status in ('active', 'info')) = (completed_at is null))
);
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_active_idx on public.notifications (user_id) where status = 'active';
comment on column public.notifications.status is
  'active = something to do; done; expired = the day passed; info = only tells the person something.';
comment on column public.notifications.dedupe_key is 'One reminder per event, however often reminders are worked out.';
comment on column public.notifications.subject_user_id is 'For a caregiver: the person the message is about.';
comment on column public.notifications.expires_on is 'After this day an unfinished reminder is closed as expired.';

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, insert on public.notifications to authenticated;
grant update (read_at, status, completed_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- A message about somebody else disappears as soon as access ends.
drop policy if exists "Owner can read" on public.notifications;
create policy "Owner can read" on public.notifications for select to authenticated using (
  user_id = (select auth.uid())
  and (subject_user_id is null or subject_user_id in (select app_internal.people_sharing('any'))));
drop policy if exists "Owner can add" on public.notifications;
create policy "Owner can add" on public.notifications for insert to authenticated with check (
  user_id = (select auth.uid())
  and (subject_user_id is null or subject_user_id in (select app_internal.people_sharing('any'))));
drop policy if exists "Owner can change" on public.notifications;
create policy "Owner can change" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Linking. These run with full rights, so each one checks the caller itself.
-- ---------------------------------------------------------------------------
create or replace function app_internal.code_hash(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g'), 'UTF8')), 'hex');
$$;

-- Returns the code once. Earlier unused codes stop working.
create or replace function public.create_caregiver_invitation()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user     uuid := auth.uid();
  v_letters  constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- no 0/O, 1/I/L
  v_code     text := '';
  v_byte     integer;
  v_expires  timestamptz := now() + interval '48 hours';
begin
  if not exists (select 1 from public.profiles where id = v_user and role = 'elderly') then
    raise exception 'Only the person being cared for can invite caregivers' using errcode = '42501';
  end if;
  while char_length(v_code) < 8 loop
    v_byte := get_byte(extensions.gen_random_bytes(1), 0);
    if v_byte < 248 then  -- 8 * 31, so every letter is equally likely
      v_code := v_code || substr(v_letters, v_byte % 31 + 1, 1);
    end if;
  end loop;

  update public.caregiver_invitations set revoked_at = now()
  where user_id = v_user and used_at is null and revoked_at is null;
  insert into public.caregiver_invitations (user_id, code_hash, expires_at)
  values (v_user, app_internal.code_hash(v_code), v_expires);
  return jsonb_build_object('code', substr(v_code, 1, 4) || '-' || substr(v_code, 5), 'expires_at', v_expires);
end;
$$;

create or replace function public.cancel_caregiver_invitations()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.caregiver_invitations set revoked_at = now()
  where user_id = auth.uid() and used_at is null and revoked_at is null;
$$;

-- Returns a status instead of raising an error, so that wrong tries are remembered.
create or replace function public.request_caregiver_access(p_code text, p_relationship text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := auth.uid();
  v_invitation public.caregiver_invitations;
  v_name       text;
  v_request    uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- One try at a time per person, so the limit below cannot be raced.
  perform 1 from public.profiles where id = v_user for update;
  if (select count(*) from app_internal.invitation_attempts
      where user_id = v_user and attempted_at > now() - interval '1 hour') >= 10 then
    return 'too_many_tries';
  end if;

  select * into v_invitation from public.caregiver_invitations
  where code_hash = app_internal.code_hash(p_code) for update;
  if found and v_invitation.used_by = v_user then
    return 'already_requested';  -- the same request sent twice
  end if;
  if not found or v_invitation.used_at is not null or v_invitation.revoked_at is not null
     or v_invitation.expires_at <= now() then
    insert into app_internal.invitation_attempts (user_id) values (v_user);
    return 'invalid_code';
  end if;
  if v_invitation.user_id = v_user then
    return 'own_code';
  end if;
  if exists (select 1 from public.caregiver_links
             where user_id = v_invitation.user_id and caregiver_id = v_user and revoked_at is null) then
    return 'already_linked';
  end if;
  if exists (select 1 from public.caregiver_access_requests
             where user_id = v_invitation.user_id and caregiver_id = v_user and status = 'pending') then
    return 'already_requested';
  end if;

  select coalesce(nullif(full_name, ''), 'Someone') into v_name from public.profiles where id = v_user;
  update public.caregiver_invitations set used_at = now(), used_by = v_user where id = v_invitation.id;
  insert into public.caregiver_access_requests
    (user_id, caregiver_id, invitation_id, caregiver_name, caregiver_email, relationship)
  values (v_invitation.user_id, v_user, v_invitation.id, v_name,
          (select email from auth.users where id = v_user), nullif(trim(p_relationship), ''))
  returning id into v_request;
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  values (v_invitation.user_id, 'access', v_name || ' is asking to see your records',
          'You decide what they can see. Nothing is shared until you say yes.', '/caregivers',
          'access-request:' || v_request);
  return 'requested';
end;
$$;

-- p_sharing: {"share_checkins": true, ...}. Anything left out is not shared.
create or replace function public.decide_caregiver_request(p_request_id uuid, p_approve boolean, p_sharing jsonb default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.caregiver_access_requests;
  v_name    text;
  v_wants   constant jsonb := coalesce(p_sharing, '{}');
begin
  select * into v_request from public.caregiver_access_requests
  where id = p_request_id and user_id = auth.uid() and status = 'pending' for update;
  if not found then
    raise exception 'That request is no longer waiting' using errcode = 'P0002';
  end if;

  update public.caregiver_access_requests
  set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
  where id = v_request.id;
  update public.notifications set status = 'done', completed_at = now(), read_at = coalesce(read_at, now())
  where user_id = v_request.user_id and dedupe_key = 'access-request:' || v_request.id and status = 'active';

  if p_approve then
    insert into public.caregiver_links (
      user_id, caregiver_id, request_id, caregiver_name, caregiver_email, relationship,
      share_checkins, share_medicines, share_schedule, share_medical, can_manage_schedule)
    values (
      v_request.user_id, v_request.caregiver_id, v_request.id, v_request.caregiver_name, v_request.caregiver_email,
      v_request.relationship,
      coalesce((v_wants ->> 'share_checkins')::boolean, false),
      coalesce((v_wants ->> 'share_medicines')::boolean, false),
      coalesce((v_wants ->> 'share_schedule')::boolean, false),
      coalesce((v_wants ->> 'share_medical')::boolean, false),
      coalesce((v_wants ->> 'can_manage_schedule')::boolean, false));
    select coalesce(nullif(full_name, ''), 'The person you care for') into v_name
    from public.profiles where id = v_request.user_id;
    insert into public.notifications (user_id, subject_user_id, kind, status, title, body, link, dedupe_key)
    values (v_request.caregiver_id, v_request.user_id, 'access', 'info', v_name || ' said yes',
            'You can now see what they chose to share.', '/caregiver/' || v_request.user_id,
            'access-approved:' || v_request.id);
  end if;
end;
$$;

create or replace function public.withdraw_caregiver_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.caregiver_access_requests set status = 'withdrawn', decided_at = now()
  where id = p_request_id and caregiver_id = auth.uid() and status = 'pending';
  if not found then
    raise exception 'That request is no longer waiting' using errcode = 'P0002';
  end if;
  update public.notifications set status = 'expired', completed_at = now()
  where dedupe_key = 'access-request:' || p_request_id and status = 'active';
end;
$$;

-- Either side can end access. What the caregiver was told about the person goes too.
create or replace function public.end_caregiver_access(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.caregiver_links;
begin
  update public.caregiver_links set revoked_at = now(), revoked_by = auth.uid()
  where id = p_link_id and auth.uid() in (user_id, caregiver_id) and revoked_at is null
  returning * into v_link;
  if not found then
    raise exception 'That access has already ended' using errcode = 'P0002';
  end if;
  delete from public.notifications
  where user_id = v_link.caregiver_id and subject_user_id = v_link.user_id;
end;
$$;

do $$
declare
  f text;
begin
  revoke execute on function app_internal.code_hash(text) from public, anon, authenticated;
  foreach f in array array[
    'create_caregiver_invitation()', 'cancel_caregiver_invitations()', 'request_caregiver_access(text, text)',
    'decide_caregiver_request(uuid, boolean, jsonb)', 'withdraw_caregiver_request(uuid)', 'end_caregiver_access(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
