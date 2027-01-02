# Backend setup

The API is a Python 3.11 FastAPI application in [`backend`](../backend).

## Install and start

**macOS**

```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
uvicorn app.main:app --reload
```

**Windows PowerShell**

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload
```

Fill in `.env` before the last command ([Settings](ENVIRONMENT.md)). If Python 3.11 is missing on a
Mac, install it with `brew install python@3.11` or from https://www.python.org/downloads/.

- API: http://127.0.0.1:8000
- Interactive docs: http://127.0.0.1:8000/docs
- Health check, no sign-in needed: http://127.0.0.1:8000/health

Activate the environment again in every new terminal. The prompt then starts with `(.venv)`.

## How it is organised

| Folder in `app/` | Holds |
|---|---|
| `api/routes/` | One file per area. Reads the request and calls a service |
| `api/deps.py` | Who is calling: the signed-in person, and which people they care for |
| `schemas/` | What each request and reply contains, checked by Pydantic |
| `services/` | The rules: questionnaire, trends, schedules, reminders, alerts, caregiver view |
| `core/` | Settings, token checks, database access, errors |
| `utils/` | Date helpers |

A few rules keep it safe:

- **Every database call uses the caller's own token.** Row Level Security in PostgreSQL therefore
  applies even if a route forgets a check.
- **"Today" is the person's own day**, worked out from the time zone in their profile.
- **Missing data is `null`, never 0.**
- **Reminders are worked out when the app asks** (`POST /notifications/sync`). There is no
  background job. The rules are in `services/reminders.py`.

## Add a route

1. Add the request and reply shapes to `schemas/`.
2. Put the logic in `services/`.
3. Add the route in `api/routes/`, and list a new file in `api/router.py`. Routes in the second list
   there are refused for caregiver accounts.
4. Add tests ([Testing](TESTING.md)), then run `ruff check .` and `ruff format .`.
