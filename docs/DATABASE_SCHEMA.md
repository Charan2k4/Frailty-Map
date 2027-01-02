# Database

PostgreSQL in Supabase, created by the files in [`database/migrations`](../database/migrations).

| File | Adds |
|---|---|
| `0001_schema.sql` | Profiles, medical details, medicines, check-ins, exercises, schedules |
| `0002_security.sql` | Row Level Security, permissions, a profile for every new account |
| `0003_functions.sql` | Saving a check-in, changing medicine times, reading health records |
| `0004_seed_catalogue.sql` | The questions and exercises |
| `0005_questionnaire_feedback.sql` | Text questions, new mood wording, routine activities, message to the caregiver |
| `0006_care_circle.sql` | Caregiver accounts, invitation codes, requests, links, notifications |
| `0007_schedules_and_tests.sql` | Physiotherapy, marking items done, medicine frequency and times, medical tests, text size |
| `0008_health_alerts.sql` | Needs attention: rules, alerts and reviews |
| `0009_own_suggestions.sql` | Suggested next steps worded for the person themselves |

## How the tables fit together

```mermaid
erDiagram
    profiles ||--o{ daily_checkins : records
    daily_checkins ||--o{ checkin_responses : contains
    daily_checkins ||--o| mobility_assessments : summarises
    checkin_sections ||--o{ checkin_questions : groups
    checkin_questions ||--o{ checkin_responses : "is answered by"
    checkin_questions ||--o| alert_rules : "is watched by"
    alert_rules ||--o{ health_alerts : raises
    profiles ||--o{ health_alerts : "is about"
    profiles ||--o{ medications : takes
    medications ||--o{ medication_logs : "is marked in"
    profiles ||--o{ exercise_logs : does
    exercises ||--o{ exercise_logs : "is done in"
    profiles ||--o{ schedules : plans
    schedules ||--o{ schedule_logs : "is marked in"
    profiles ||--o{ medical_tests : has
    profiles ||--o{ caregiver_invitations : makes
    caregiver_invitations ||--o| caregiver_access_requests : "is used by"
    caregiver_access_requests ||--o| caregiver_links : becomes
    profiles ||--o{ caregiver_links : "shares through"
    profiles ||--o{ notifications : receives
```

Not drawn, to keep it readable: `emergency_contacts`, `medical_conditions`, `medical_history` and
`user_preferences`, which each belong to one profile.

## Tables

Every table has a UUID or natural primary key. Tables that change have `created_at` and `updated_at`.
Deleting an account deletes everything below that belongs to it.

### People

| Table | Holds | Worth knowing |
|---|---|---|
| `profiles` | One row per account: role, name, date of birth, gender, phone, time zone | Age is worked out, never stored. People cannot change their own role |
| `user_preferences` | Text size | |
| `emergency_contacts`, `medical_conditions`, `medical_history` | Details the person adds | |

### Daily records

| Table | Holds | Worth knowing |
|---|---|---|
| `checkin_sections`, `checkin_questions` | The questionnaire, the same for everybody | Read by the app, changed only in the dashboard |
| `daily_checkins` | One row per person per day | Unique per person and day |
| `checkin_responses` | Each answer | Keeps the wording used at that time |
| `mobility_assessments` | The four mobility answers per day | Filled in by `save_checkin` |
| `exercises`, `exercise_logs` | The library, and one row per exercise per day | |

### Medicines, schedule and tests

| Table | Holds | Worth knowing |
|---|---|---|
| `medications` | Name, dose, times, clock times, frequency, first and last day | A changed timetable starts a new row, so past days stay right (`replaced_by`) |
| `medication_logs` | Each dose marked taken or skipped | Unique per medicine, day and time. Nothing marked means no row |
| `schedules` | Appointments, physiotherapy, exercises, activities. Once, daily or weekly | Repeats are calculated, not stored |
| `schedule_logs` | Items marked done or skipped on a day | Unique per item and day |
| `medical_tests` | Name, last done, next date, doctor's instructions | The next date is always entered by a person |

### Caregivers

| Table | Holds | Worth knowing |
|---|---|---|
| `caregiver_invitations` | A fingerprint (hash) of each code, expiry, use | The hash cannot be read through the API. Codes work once, for 48 hours |
| `caregiver_access_requests` | Who asked, and the answer: pending, approved, rejected or withdrawn | |
| `caregiver_links` | Who may see what: check-ins, medicines, schedule, medical details, and whether they may change the schedule | `revoked_at` ends access at once. The row stays as a record |

### Alerts and reminders

| Table | Holds | Worth knowing |
|---|---|---|
| `alert_rules` | The Needs attention thresholds | [Waiting for approval](ALERT_RULES_REVIEW.md) |
| `health_alerts` | Each lasting change, its days, and who reviewed it | At most one unresolved alert per rule and person |
| `notifications` | Reminders and news, read and done times | `dedupe_key` stops the same reminder from being saved twice |

### Not reachable from the app (`app_internal`)

`schema_migrations` lists the applied files. `invitation_attempts` counts wrong codes, at most 10 an
hour.

## Who can read and change what

Row Level Security is on for every table in `public`. Signed-out visitors can read nothing.

| Records | Owner | Caregiver with permission | Everybody else |
|---|---|---|---|
| Check-ins, answers, mobility, exercise logs, alerts | Read, and change except alerts | Read, with `share_checkins` | Nothing |
| Medicines and doses | Read and change | Read, with `share_medicines` | Nothing |
| Schedule, medical tests | Read and change | Read, with `share_schedule`. Change, with `can_manage_schedule` | Nothing |
| Conditions, history, emergency contacts | Read and change | Read, with `share_medical` | Nothing |
| Profile | Read and change, except the role | Read | Nothing |
| Notifications, text size | Read and change | Nothing | Nothing |
| Links | Read, change what is shared | Read their own | Nothing |
| Questions, exercises, alert rules | Read | Read | Read, when signed in |

A caregiver can never change answers, doses or exercise records: no policy allows it.

## Functions

These steps have to happen together or need a check that a policy cannot express.

| Function | What it does |
|---|---|
| `save_checkin` | Saves answers and the mobility record in one step, once per day |
| `change_medication_schedule` | Changes a timetable from today and keeps the past |
| `create_caregiver_invitation`, `cancel_caregiver_invitations` | Make a random code and store its hash, cancel it |
| `request_caregiver_access`, `withdraw_caregiver_request` | Use a code, take a request back |
| `decide_caregiver_request`, `end_caregiver_access` | Say yes or no, stop sharing |
| `evaluate_health_alerts`, `review_health_alert` | Apply the rules, record a review |
| `get_health_records` | Everything one person recorded in a period, for the charts |
| `tell_owner_about_change` (trigger) | Tells a person when a caregiver changes their schedule or tests |

Functions that run with raised rights (`security definer`) check who is calling first, and have a
fixed `search_path`.

## Making a change

Never edit a file that has been applied. Add one with the next number, such as `0010_….sql`. Write it
so that running it twice is harmless, turn on Row Level Security for new tables, and add tests that a
stranger cannot read them.
