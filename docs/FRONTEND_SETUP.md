# Frontend setup

The website is a Next.js 16 application in [`frontend`](../frontend). It needs Node.js 22.18 or newer.

## Install and start

**macOS**

```bash
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

**Windows PowerShell**

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Fill in `.env.local` before the last command ([Settings](ENVIRONMENT.md)), and start the
[API](BACKEND_SETUP.md) as well. Then open http://localhost:3000.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the website and reloads it when a file changes |
| `npm run build`, then `npm run start` | Builds and starts the finished, faster version |
| `npm test` | Quick tests of the helpers |
| `npm run test:e2e` | Tests in a real browser ([Testing](TESTING.md)) |
| `npm run lint`, `npm run typecheck` | Check the code |

## How it is organised

| Folder in `src/` | Holds |
|---|---|
| `app/` | One folder per page. `(app)` needs sign-in, `(auth)` does not |
| `features/` | The screens |
| `components/ui/` | Buttons, cards, form fields, lists. Use these for anything new |
| `components/layout/` | Menu, top bar, text size control |
| `hooks/` | Loading and saving data, and what to refresh afterwards |
| `services/` | One function per API call |
| `lib/`, `types/` | Helpers, and the shapes of the API's replies |
| `proxy.ts` | Sends signed-out visitors to the login page, and caregivers to their area |

## Pages

| Address | Who | What |
|---|---|---|
| `/login`, `/register` | Everybody | Sign in, create an account for yourself or as a caregiver |
| `/` | Older adult | Home |
| `/check-in`, `/history` | Older adult | Daily check-in, past check-ins |
| `/exercises`, `/trends`, `/schedule`, `/profile` | Older adult | Exercises, trends, schedule and tests, profile and medicines |
| `/caregivers` | Older adult | Codes, requests, and who can see what |
| `/notifications` | Both | Reminders |
| `/caregiver` | Caregiver, or an older adult who also cares for somebody | The people who share with them |
| `/caregiver/[person]` and below | Caregiver with permission | Overview, trends, check-ins, schedule, details |
| `/caregiver/account` | Caregiver | Name, phone, sign out |

Trends, the calendar and the schedule are the same components for both. `hooks/use-person.ts` tells
them whose records to load.

## Text size

The sizes are in `globals.css` (`html[data-text-size]`) and `lib/text-size.ts`. Almost every size in
the app is in `rem`, so it follows by itself. Charts are drawn in pixels and use `useChartText()`.
The choice is kept in the browser and in the account.
