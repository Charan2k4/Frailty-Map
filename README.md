# FrailtyMap

A health check-in website for people aged 65 and over. A person signs in, answers a few short
questions each day, marks medicines and exercises as done, and sees how their answers change
over time.

FrailtyMap records and shows what people enter. It does not diagnose, score or predict any
medical condition.

This version covers Checkpoints 1 to 5. Caregiver access is Checkpoint 6 and is not built yet.

| Part | Built with | Local address |
|---|---|---|
| Website | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Recharts | http://localhost:3000 |
| API | Python 3.11, FastAPI, Pydantic | http://127.0.0.1:8000 |
| API docs (Swagger) | Built into FastAPI | http://127.0.0.1:8000/docs |
| Database and sign-in | Supabase (PostgreSQL, Auth, Row Level Security) | Your Supabase project |

**Already set up on this computer?** Go straight to [Start the API](#8-start-the-api).

## 1. Software you need

| Software | Version | Check with |
|---|---|---|
| Node.js | 22.18 or newer (22.14 also works, with install warnings) | `node --version` |
| npm | 10 or newer (comes with Node.js) | `npm --version` |
| Python | 3.11 | `python --version` (macOS/Linux: `python3.11 --version`) |
| A Supabase project | The free plan is enough | https://supabase.com/dashboard |

## 2. Folder structure

```text
├── backend/                 FastAPI application
│   ├── app/
│   │   ├── main.py          Starts the API
│   │   ├── api/routes/      Web addresses, one file per area
│   │   ├── services/        Rules and calculations (check-ins, trends, schedules)
│   │   ├── schemas/         What each request and reply contains
│   │   ├── core/            Settings, sign-in checks, database access, errors
│   │   └── utils/           Date helpers
│   ├── tests/               Offline tests, and test_live_*.py for the real project
│   ├── requirements.txt     Needed to run the API
│   └── requirements-dev.txt The above, plus tests and the migration script
├── frontend/                Next.js application
│   └── src/
│       ├── app/             Pages
│       ├── features/        Screens: home, check-in, exercises, trends, profile…
│       ├── components/      Shared buttons, cards and page layout
│       ├── hooks/           Loading and saving data
│       ├── services/        One function per API call
│       ├── lib/             Helpers for dates, sign-in and text
│       └── types/           Shapes of the API's replies
├── database/
│   ├── migrations/          SQL files that create the database
│   └── apply_migrations.py  Optional script that runs them
└── docs/                    Questionnaire review notes
```

Run every command below from the project's main folder unless a step says otherwise.

## 3. Install the website

Windows PowerShell, macOS and Linux:

```shell
cd frontend
npm ci
cd ..
```

## 4. Create and activate the Python environment

Windows PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

macOS/Linux:

```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
```

Your prompt now starts with `(.venv)`. Activate the environment again in each new terminal.

## 5. Install the API

With the environment active, in the `backend` folder:

```shell
pip install -r requirements-dev.txt
cd ..
```

On a server that only runs the API, use `requirements.txt` instead.

## 6. Add your settings

Copy the two example files.

Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

macOS/Linux:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Then replace the placeholder values. If these files already exist, keep them.

**`backend/.env`**

| Name | Needed for | Where to find it in Supabase |
|---|---|---|
| `SUPABASE_URL` | Running the API | **Connect** button at the top of the project |
| `SUPABASE_PUBLISHABLE_KEY` | Running the API | Settings > API Keys (starts with `sb_publishable_`) |
| `CORS_ORIGINS` | Running the API | Not in Supabase. The website addresses allowed to call the API, separated by commas |
| `DATABASE_URL` | The migration script only | Connect > Session pooler |
| `SUPABASE_SECRET_KEY` | The live tests only | Settings > API Keys (starts with `sb_secret_`). Delete the line if you will not run live tests |
| `CHECKIN_EDIT_WINDOW_DAYS` | Optional, 3 if left out | Not in Supabase. How many past days a person can still correct |

**`frontend/.env.local`**

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Same as `SUPABASE_URL` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Same as `SUPABASE_PUBLISHABLE_KEY` |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000` |

Anything named `NEXT_PUBLIC_` can be read by every visitor. Never put a secret key, service-role
key or database password in `frontend/.env.local`. Both files are listed in `.gitignore`.

If a database password contains characters such as `@`, `#` or `/`, write them in URL form
(`%40`, `%23`, `%2F`) inside `DATABASE_URL`.

## 7. Set up Supabase

### Create the tables by hand

1. Open your project in the Supabase dashboard and choose **SQL Editor**.
2. Open `database/migrations/0001_schema.sql`, copy everything, paste it in and press **Run**.
3. Do the same for `0002_security.sql`, `0003_functions.sql` and `0004_seed_catalogue.sql`, in
   that order.
4. Open **Table Editor**. You should see 14 tables. `checkin_questions` should have 17 rows and
   `exercises` should have 3.

The files can be run again safely: they keep existing tables and rows.

### Or use the script

This needs `DATABASE_URL`, and the Python environment must be active.

```shell
python database/apply_migrations.py --status
python database/apply_migrations.py
```

The first command only lists what is waiting. The second applies it. More detail is in
[database/README.md](database/README.md).

### Set up sign-in

In the dashboard, open **Authentication**:

1. Under **URL Configuration**, set the Site URL to `http://localhost:3000` and add
   `http://localhost:3000/auth/callback` to the Redirect URLs.
2. Decide how new accounts are confirmed. Supabase's built-in email service
   [delivers only to members of your Supabase team](https://supabase.com/docs/guides/auth/auth-smtp),
   so nobody else can finish creating an account until you do one of these:
   - **For development:** in the settings of the **Email** sign-in provider, turn off
     **Confirm email**. New accounts then work straight away.
   - **For real users:** keep it on, and connect your own email service with custom SMTP.

When you publish the website, add its address in both places in step 1 and to `CORS_ORIGINS`.

## 8. Start the API

Open a terminal in the project's main folder and leave it running.

Windows PowerShell:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload
```

macOS/Linux:

```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload
```

It is ready when you see `Uvicorn running on http://127.0.0.1:8000`.

## 9. Start the website

Open a **second** terminal in the project's main folder and leave it running:

```shell
cd frontend
npm run dev
```

To run the faster, finished version instead, use `npm run build` and then `npm run start`.

## 10. Open the app

Go to http://localhost:3000, choose **Create an account** and sign in.

To stop either program, press `Ctrl+C` in its terminal.

## 11. API documentation

With the API running, open http://127.0.0.1:8000/docs.

Every address under `/api/v1` needs a signed-in person's access token. To try one:

1. Sign in to the website, open the browser's developer tools and choose **Network**.
2. Reload the page, click a request to `127.0.0.1:8000`, and copy the text after `Bearer ` in its
   `Authorization` header.
3. In Swagger, press **Authorize**, paste it and press **Authorize** again.

A token lasts about an hour. Treat it like a password.

http://127.0.0.1:8000/health needs no token and answers `{"status":"ok"}`.

## 12. Run the tests

**API**, in `backend` with the environment active:

```shell
pytest -m "not integration"
pytest -m integration
ruff check .
```

- The first command runs offline and takes a few seconds.
- The second uses your real Supabase project and takes a minute or two. It creates temporary
  accounts ending in `@frailtymap-tests.example.com` and deletes them afterwards. It never
  touches other accounts. It needs `SUPABASE_SECRET_KEY`.

**Website**, in `frontend`:

```shell
npm test
npm run typecheck
npm run lint
npm run build
```

## 13. Common problems

| What you see | What to do |
|---|---|
| `Activate.ps1 cannot be loaded because running scripts is disabled` | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then try again. |
| `python` opens the Microsoft Store, or shows a version other than 3.11 | Install Python 3.11, open a new terminal, and use `py -3.11` or `python3.11` in place of `python`. |
| `uvicorn` or `pytest` is not recognised | The Python environment is not active. Repeat the activation command in step 4. |
| `Field required` for `supabase_url` when the API starts | `backend/.env` is missing or incomplete. See step 6. |
| `NEXT_PUBLIC_… is not set` | `frontend/.env.local` is missing or incomplete. Fix it and restart the website. |
| A changed setting has no effect | Restart the program. After changing `.env.local`, also run `npm run build` again if you use `npm run start`. |
| "We could not connect" in the app | Check that the API is running, that http://127.0.0.1:8000/health answers, and that the website's exact address is in `CORS_ORIGINS`. |
| Port 3000 or 8000 is already in use | Close the other program. Or use `npm run dev -- --port 3001` or `uvicorn app.main:app --reload --port 8001`, then update `CORS_ORIGINS` or `NEXT_PUBLIC_API_URL` to match. |
| No confirmation email arrives | See "Set up sign-in" in step 7. |
| "That link no longer works" after opening the email | Links work once and expire. Try signing in: the account may already be confirmed. |
| "We could not reach your records" in the app | Look at the API's terminal for the cause. `Supabase request failed` means the internet connection or `SUPABASE_URL` is at fault. |
| `Could not find the table … in the schema cache` in the API's terminal | The migrations have not been run. If they have, run `notify pgrst, 'reload schema';` in the SQL Editor. |
| `password authentication failed` from the migration script | Check the password in `DATABASE_URL`, including the URL form of special characters. |
| The migration script cannot reach the database | Use the **Session pooler** address. The direct address needs IPv6, which many networks do not have. |
| `EBADENGINE` warnings during `npm ci` | Safe to ignore on Node.js 22.14 to 22.17. Updating Node.js removes them. |
| `MemoryError`, or the website build stops partway | The computer is out of memory or disk space. Free some space, especially on `C:`, and close other programs. |

## How the numbers are worked out

- **A day with nothing recorded is a gap, never a zero.**
- "Mostly" shows the most common answer. Averages use only the days that were recorded.
- Two periods are compared only when both have enough recorded days: 3 for a week, 7 for a month,
  and 14 for six months or a year. Otherwise the app says there is not enough to compare.
- "Changes in the last 7 days" compares the last 7 days with the person's own usual answer over
  the 28 days before. It needs at least 5 recent and 10 earlier days, and at least 80% of the
  recent days must differ in the same direction.
- The order of answers on a chart is only their order in the list. It is not a clinical score.

## Privacy and security

- Row Level Security in the database lets each person read and change only their own records.
- The API works with the signed-in person's own token, so the same rules apply to everything it
  does. It never uses the secret key.
- Passwords are handled by Supabase and are never stored in these tables.

## Before real people use it

[docs/QUESTIONNAIRE_REVIEW.md](docs/QUESTIONNAIRE_REVIEW.md) lists the draft questions and
exercises that a professional still needs to check.
