# FrailtyMap database

The SQL files in [migrations](migrations) create everything the app needs in Supabase.

| File | What it does |
|---|---|
| `0001_schema.sql` | Creates the 14 tables, their checks and indexes |
| `0002_security.sql` | Turns on Row Level Security, sets permissions, and creates a profile for each new account |
| `0003_functions.sql` | Adds the functions that save a check-in, change medicine times and read health records |
| `0004_seed_catalogue.sql` | Adds the 17 questions and 3 exercises |

## Apply them by hand

1. In the Supabase dashboard, open **SQL Editor**.
2. Paste in the whole of `0001_schema.sql` and press **Run**.
3. Repeat for `0002`, `0003` and `0004`, in that order.

The files create and update things but never remove tables or records, so running one twice is safe.

## Or use the script

Set `DATABASE_URL` in `backend/.env` (**Connect > Session pooler** in the dashboard) and activate
the backend's Python environment. Then, from the project's main folder:

```shell
python database/apply_migrations.py --status
python database/apply_migrations.py
```

Each file either applies completely or not at all. The script notes finished files in
`app_internal.schema_migrations`, which the app cannot read, and skips them next time. If you
applied the files by hand first, the script will run them once more, which is harmless.

## Tables

| Table | Holds |
|---|---|
| `profiles` | One row per account: name, date of birth, gender, phone, time zone, role |
| `emergency_contacts` | People to contact |
| `medical_conditions`, `medical_history` | Conditions, and past events such as operations or falls |
| `medications`, `medication_logs` | Medicines, and each dose marked as taken or skipped |
| `checkin_sections`, `checkin_questions` | The questionnaire, shared by everyone |
| `daily_checkins` | One row per person per day, either in progress or completed |
| `checkin_responses` | Each answer, with the question's wording at that time |
| `mobility_assessments` | The four mobility answers for each day, filled in when a check-in is saved |
| `exercises`, `exercise_logs` | The exercise library, and what each person did each day |
| `schedules` | Appointments and activities, once or repeating |

A day with nothing recorded has no row. Nothing is filled in with zero.

## Change a question

Open `checkin_questions` in the **Table Editor**. The app picks up changes within five minutes.
Answers already saved keep the wording they were given under.

- **Safe to change:** `question_text`, `help_text`, `short_title`, `sort_order`, `is_required`, and
  the `label` and `short_label` of an option.
- **Do not change:** `key`, or the `value` of an existing option. Past answers are matched by these.
- **To remove a question:** set `is_active` to `false`. Do not delete the row.
- **To add an option:** give it a new `value`. `rank` sets its order on charts only; leave it out if
  the answers have no natural order.
- **After a professional has checked it:** set `review_status` to `approved`.

`show_when` shows a question only after a certain earlier answer, for example
`{"question": "appetite_level", "in": ["none", "less"]}` or `{"question": "sleep_wakings", "min": 1}`.

## Change an exercise

Open `exercises` in the **Table Editor**.

- **How often to do it:** fill in `recommended_frequency` once a physiotherapist has given it. Until
  then the app says "How often: ask your physiotherapist."
- **A photo or video:** set `media_type` to `image` or `video`, and `media_url` to its web address.
- **After a physiotherapist has checked it:** set `review_status` to `approved`. This removes the
  notice that it is waiting for review.

## Adding to the database later

Never edit a file that has already been applied. Add a new one with the next number, such as
`0005_caregivers.sql`.

For the caregiver checkpoint, `profiles.role` already accepts `caregiver`, and people cannot change
their own role. `get_health_records` already takes the ID of the person being viewed. What remains
is a table linking caregivers to people, and Row Level Security policies that let a linked caregiver
read those records.
