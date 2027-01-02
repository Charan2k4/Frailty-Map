# Settings (environment variables)

Secrets live in two files that Git ignores: `backend/.env` and `frontend/.env.local`. The matching
`.env.example` files list the names with placeholder values.

## `backend/.env`

| Name | Needed for | Where to find it |
|---|---|---|
| `SUPABASE_URL` | Running the API | Supabase: **Connect** button at the top of the project |
| `SUPABASE_PUBLISHABLE_KEY` | Running the API | Supabase: Settings > API Keys (starts with `sb_publishable_`) |
| `CORS_ORIGINS` | Running the API | The website addresses allowed to call the API, separated by commas. Default: `http://localhost:3000` |
| `CHECKIN_EDIT_WINDOW_DAYS` | Optional, 3 if left out | How many past days a person can still correct |
| `DATABASE_URL` | `database/apply_migrations.py` only | Supabase: Connect > Session pooler |
| `SUPABASE_SECRET_KEY` | Automated tests and `database/demo_data.py` only | Supabase: Settings > API Keys (starts with `sb_secret_`) |

The running API never uses `DATABASE_URL` or `SUPABASE_SECRET_KEY`. **Do not add them to Render.**

If the database password contains characters such as `@`, `#` or `/`, write them in URL form (`%40`,
`%23`, `%2F`) inside `DATABASE_URL`.

## `frontend/.env.local`

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Same as `SUPABASE_URL` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Same as `SUPABASE_PUBLISHABLE_KEY` |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000` locally, the Render address in production |

**Every visitor can read values that start with `NEXT_PUBLIC_`.** Never put a secret key, service-role
key or database password in this file. The publishable key is meant to be public: Row Level Security
protects the data.

These values are copied into the website when it is built. After a change, restart `npm run dev`, or
run `npm run build` again.

## Browser tests

| Name | Needed for |
|---|---|
| `PLAYWRIGHT_CHANNEL` | Optional. The browser to test with, `chrome` if left out. For example `msedge` |

## If a secret was shared by mistake

- **Secret key:** in Supabase, open Settings > API Keys, create a new secret key, put it in
  `backend/.env`, and delete the old one.
- **Database password:** reset it in the project's database settings, then update `DATABASE_URL`.

Removing a secret from the latest commit is not enough. It stays readable in the Git history.
