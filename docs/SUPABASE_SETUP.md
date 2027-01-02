# Supabase setup

You need a project on https://supabase.com/dashboard. The free plan is enough.

## 1. Create the tables

There are nine migration files in [`database/migrations`](../database/migrations). They run in
number order, add or update things only, and never remove tables or records. Running one twice is
safe.

### With the script

This needs `DATABASE_URL` in `backend/.env` and the Python environment
([Backend setup](BACKEND_SETUP.md)). In the main folder:

```shell
python database/apply_migrations.py --status
python database/apply_migrations.py
```

The first command lists what is waiting. The second applies it. Each file applies completely or not
at all, and is remembered in `app_internal.schema_migrations`.

### By hand

1. In the dashboard, open **SQL Editor**.
2. Open `0001_schema.sql`, copy all of it, paste it in and press **Run**.
3. Repeat with `0002` to `0009`, in order. Wait for each one to finish.
4. Run `notify pgrst, 'reload schema';` so that the API sees the new tables.

### Check the result

In the SQL Editor:

```sql
select count(*) from pg_tables where schemaname = 'public';            -- 23 with an otherwise empty project
select count(*) from public.checkin_questions where is_active;         -- 17
select count(*) from public.exercises;                                 -- 3
select count(*) from public.alert_rules;                               -- 11
select tablename from pg_tables where schemaname = 'public' and not rowsecurity;  -- no rows
```

## 2. Set up sign-in

In the dashboard, open **Authentication**.

**URL Configuration**

| Setting | On your computer | In production |
|---|---|---|
| Site URL | `http://localhost:3000` | `https://YOUR-SITE` |
| Redirect URLs | `http://localhost:3000/auth/callback` | `https://YOUR-SITE/auth/callback`, exactly, without `*` |

Keep the localhost redirect as well if the same project is used for development.

**Confirming new accounts**

Supabase's built-in email service
[delivers only to members of your Supabase team](https://supabase.com/docs/guides/auth/auth-smtp).
Nobody else can finish creating an account until you do one of these:

- **For development:** in the settings of the **Email** sign-in provider, turn off **Confirm email**.
  New accounts then work straight away.
- **For real users:** keep it on, and connect your own email service under custom SMTP.

## 3. Things to look at from time to time

- **Row Level Security** must stay on for every table in `public`. **Advisors > Security** in the
  dashboard warns when it is not.
- **Reviewing questions, exercises and rules:** see
  [Changing content](../database/README.md#changing-content).
- **Removing a person:** delete the account under Authentication > Users. Everything they recorded,
  their caregiver links and their reminders are deleted with it. This cannot be undone.
- **Backups:** the free plan has no automatic backups you can restore yourself. Export the data
  before large changes.
