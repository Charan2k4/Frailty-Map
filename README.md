# FrailtyMap

A health check-in website for people aged 65 and over, and for the people who care for them.

An older adult answers a few short questions each day, marks medicines and exercises as done, and
sees how the answers change over time. With permission, a caregiver on another device can follow
along and help with the schedule.

**FrailtyMap records and shows what people enter. It does not diagnose, score or predict any
medical condition.**

| Part | Built with | Local address |
|---|---|---|
| Website | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Recharts | http://localhost:3000 |
| API | Python 3.11, FastAPI, Pydantic | http://127.0.0.1:8000 |
| API docs (Swagger) | Built into FastAPI | http://127.0.0.1:8000/docs |
| Database and sign-in | Supabase (PostgreSQL, Auth, Row Level Security) | Your Supabase project |

## What it does

**For older adults**

- Daily check-in: mobility, tiredness, appetite and food, sleep, water, mind and mood
- Exercises with instructions and a repetition counter
- Medicines, a schedule, medical tests, and reminders inside the app
- Health trends over a week, a month, 6 months or a year, with a **Needs attention** section
- **My caregivers**: decide who can see what, and stop sharing at any time
- Three text sizes, remembered for the account

**For caregivers**

- Link to a person with a code that works once, after that person says yes
- Overview, health trends, daily check-ins, schedule and details of each person
- Friendly suggestions, a warning when records are not recent, and reminders

## Start it on your computer

You need [Node.js](https://nodejs.org) 22.18 or newer, [Python](https://www.python.org/downloads/)
3.11, and a Supabase project with the [database set up](docs/SUPABASE_SETUP.md).

**Already installed, and only starting it again?** Skip to step 3.

### 1. Install

Run these in the project's main folder.

macOS:

```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cd ../frontend
npm ci
cd ..
```

Windows PowerShell:

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
cd ..\frontend
npm ci
cd ..
```

If `py` is not found on Windows, use `python -m venv .venv`, after checking that
`python --version` says 3.11.

### 2. Add your settings

macOS:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

Open both files and replace the placeholder values. [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) says
where to find each one. If the files already exist, keep them.

### 3. Start the API

In a terminal in the main folder. Leave it running.

macOS:

```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload
```

Windows PowerShell:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload
```

It is ready when you see `Uvicorn running on http://127.0.0.1:8000`.

### 4. Start the website

In a **second** terminal in the main folder. The commands are the same on macOS and Windows.

```shell
cd frontend
npm run dev
```

Open http://localhost:3000. To stop either program, press `Ctrl+C` in its terminal.

### 5. Try it with made-up people (optional)

With the Python environment active, in the main folder:

```shell
python database/demo_data.py create
```

This adds two fictional accounts, Kamala (older adult) and Ravi (caregiver), with six weeks of
records. Their sign-in details are in `database/demo-accounts.txt`. To delete both accounts and
their records, use `python database/demo_data.py remove`.

## Updating an older copy

After `git pull`, run `pip install -r requirements-dev.txt` in `backend` (environment active) and
`npm ci` in `frontend`, then start both again. Copies from before Checkpoint 6 cannot read the new
questions, so everybody who shares the database has to update.

## Folders

```text
├── backend/            API: app/ (routes, services, schemas, core) and tests/
├── frontend/           Website: src/ (app, features, components, hooks, services) and e2e/
├── database/           migrations/, the script that applies them, and made-up data
├── docs/               Guides, listed below
└── render.yaml         Settings for hosting the API on Render
```

## Guides

| Guide | For |
|---|---|
| [Supabase setup](docs/SUPABASE_SETUP.md) | Creating the tables, sign-in settings, email |
| [Backend setup](docs/BACKEND_SETUP.md) | Running and changing the API |
| [Frontend setup](docs/FRONTEND_SETUP.md) | Running and changing the website |
| [Settings](docs/ENVIRONMENT.md) | Every environment variable |
| [API](docs/API.md) | Every address, who may call it, and errors |
| [Database](docs/DATABASE_SCHEMA.md) | Tables, relationships and security rules |
| [Testing](docs/TESTING.md) | Running the automated tests |
| [Deployment](docs/DEPLOYMENT.md) | Vercel, Render and Supabase in production |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | When something does not work |
| [Questions and exercises to review](docs/QUESTIONNAIRE_REVIEW.md) | Doctors and physiotherapists |
| [Needs attention rules to review](docs/ALERT_RULES_REVIEW.md) | Doctors and physiotherapists |
| [Implementation status](docs/IMPLEMENTATION_STATUS.md) | What is done and what is left |
| [Final report](docs/FINAL_IMPLEMENTATION_REPORT.md) | Checkpoints 6 to 8 in detail |

## How the numbers are worked out

- **A day with nothing recorded is a gap, never a zero.**
- "Mostly" shows the most common answer. Averages use only the days that were recorded.
- Two periods are compared only when both have enough recorded days: 3 for a week, 7 for a month,
  and 14 for six months or a year. Otherwise the app says there is not enough to compare.
- The order of answers on a chart is only their order in the list. It is not a clinical score.
- **Needs attention** uses simple counting rules that are
  [waiting for a professional's approval](docs/ALERT_RULES_REVIEW.md).

## Privacy and security

- Row Level Security in the database lets people read and change only their own records, and lets
  caregivers read only what somebody has agreed to share with them.
- When a person stops sharing, access ends with the next request.
- The API works with the signed-in person's own token, so the same rules apply to everything it
  does. It never uses the secret key.
- Invitation codes are stored as fingerprints (hashes), work once and expire after 48 hours.
- Passwords are handled by Supabase and are never stored in these tables.
