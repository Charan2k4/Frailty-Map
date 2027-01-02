# Troubleshooting

Look at the terminal where the API runs first. It usually names the cause.

## Installing and starting

| What you see | What to do |
|---|---|
| `Activate.ps1 cannot be loaded because running scripts is disabled` (Windows) | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then try again |
| `python` opens the Microsoft Store, or is not version 3.11 | Install Python 3.11, open a new terminal, and use `py -3.11` or `python3.11` |
| `python3.11: command not found` (macOS) | Run `brew install python@3.11`, or install it from https://www.python.org/downloads/ |
| `uvicorn`, `pytest` or `ruff` is not recognised | The Python environment is not active. Repeat the activation command. The prompt then starts with `(.venv)` |
| `Field required` for `supabase_url` | `backend/.env` is missing or incomplete. See [Settings](ENVIRONMENT.md) |
| `NEXT_PUBLIC_… is not set` | `frontend/.env.local` is missing or incomplete. Fix it and restart the website |
| A changed setting has no effect | Restart the program. After changing `.env.local`, also run `npm run build` again if you use `npm run start` |
| Port 3000 or 8000 is already in use | Close the other program, or use `npm run dev -- --port 3001` or `uvicorn app.main:app --reload --port 8001`. Then update `CORS_ORIGINS` or `NEXT_PUBLIC_API_URL` |
| `EBADENGINE` during `npm ci` | Node.js is older than 22.18. Update it |
| `MemoryError`, or the build stops partway | The computer is out of memory or disk space. Free some space and close other programs |

## Using the app

| What you see | What to do |
|---|---|
| "We could not connect" | Check that http://127.0.0.1:8000/health answers, and that the website's exact address is in `CORS_ORIGINS`. `http://localhost:3000` and `http://127.0.0.1:3000` are different addresses |
| "We could not reach your records" | `Supabase request failed` in the API's terminal means the internet connection or `SUPABASE_URL` is at fault. Free projects also pause when they are not used: open the Supabase dashboard and restore the project |
| Home or the check-in does not load after `git pull`, or in an older copy | The questions in the database are newer than the code. [Update the copy](../README.md#updating-an-older-copy) and restart both programs |
| The first visit takes a minute (on Render) | The free plan sleeps when nobody uses it |
| "That link no longer works" after opening the email | Links work once and expire. Try signing in: the account may already be confirmed |
| No confirmation email arrives | Supabase's own email service only delivers to your team. See [Set up sign-in](SUPABASE_SETUP.md#2-set-up-sign-in) |
| Reminders appear late | They are worked out every 5 minutes while the app is open, and when it is opened |

## Caregivers

| What you see | What to do |
|---|---|
| The code is not accepted | It works once, for 48 hours, and a new code replaces the old one. Ask for a new one |
| "Too many tries" | Wait an hour. Ten wrong codes are allowed per hour |
| The caregiver sees nothing after entering the code | The person still has to say yes under **My caregivers** |
| A page is missing for the caregiver | That part is not shared. The person can change it under **My caregivers** |
| A caregiver cannot change medicines or answers | This is on purpose. Only the person can |

## Trends and Needs attention

| What you see | What to do |
|---|---|
| "Not enough check-ins to tell yet" | An area needs 5 recorded days in the last 7. A change from usual also needs 10 days in the 4 weeks before |
| A gap in a chart | Nothing was recorded on that day. It does not mean zero |
| An item went away by itself | The answers went back to usual. It is still listed under **Earlier items** |

## Database

| What you see | What to do |
|---|---|
| `Could not find the table … in the schema cache` | Apply the migrations. If they are applied, run `notify pgrst, 'reload schema';` in the SQL Editor |
| `password authentication failed` | Check the password in `DATABASE_URL`. Characters such as `@` and `#` need their URL form (`%40`, `%23`) |
| The migration script cannot reach the database | Use the **Session pooler** address. The direct one needs IPv6, which many networks do not have |

## Tests

| What you see | What to do |
|---|---|
| Live tests are skipped | `SUPABASE_SECRET_KEY` is missing in `backend/.env` |
| `Chromium distribution 'chrome' is not found` | Install Google Chrome, or set `PLAYWRIGHT_CHANNEL` to `msedge` |
| Live or browser tests fail now and then | They need a steady internet connection. Run the failed file again. A test that fails twice is a real fault |
