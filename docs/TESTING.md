# Testing

| Tests | Folder | Need |
|---|---|---|
| API, offline | `backend/tests/test_*.py` | Nothing |
| API and database, live | `backend/tests/test_live_*.py` | Supabase settings in `backend/.env`, with `SUPABASE_SECRET_KEY` |
| Website helpers | `frontend/src/**/*.test.ts` | Nothing |
| Browser, whole app | `frontend/e2e` | Same as the live tests, and Google Chrome |

**The live and browser tests use your real Supabase project.** They make temporary accounts that end
in `@frailtymap-tests.example.com`, and delete them with all their records afterwards. They never
touch other accounts. If a run is stopped halfway, delete leftover accounts with that ending under
Authentication > Users.

## Run them

In `backend`, with the environment active:

```shell
pytest -m "not integration"
pytest -m integration
ruff check .
```

The first takes a few seconds, the second about 6 minutes. If they are skipped,
`SUPABASE_SECRET_KEY` is missing.

In `frontend`:

```shell
npm test
npm run lint
npm run typecheck
npm run test:e2e
```

The browser tests start the API and the website if they are not running yet. They run at three
screen sizes: phone (360 × 740), tablet (820 × 1180) and desktop (1366 × 800). All three take about
10 minutes. For less:

```shell
npm run test:e2e -- --project=phone
npm run test:e2e -- workflow-caregiver --project=desktop
```

They use the Chrome on the computer. For another browser, set `PLAYWRIGHT_CHANNEL`, for example to
`msedge`. To save a picture of every page, set `SCREENSHOTS` to a folder.

## What the browser tests cover

| File | Covers |
|---|---|
| `sign-in.spec.ts` | Sign-in, registration for both kinds of account, page protection, text size that stays |
| `workflow-elderly.spec.ts` | Check-in, exercises, medicines, trends, text size, profile |
| `workflow-caregiver.spec.ts` | Code, request, approval, dashboard, trends, check-in, schedule, access taken away |
| `workflow-reminders.spec.ts` | Medicine, exercise, appointment and test schedules, reminders, marking as done |
| `workflow-alerts.spec.ts` | A lasting change becomes an alert, the caregiver reviews it, too little data stays "not enough" |
| `layout.spec.ts` | Every page at every text size: nothing runs off the side, buttons are large enough, automated accessibility checks (WCAG 2.2 AA), no errors in the browser |

## What the live tests cover

- One person cannot read, change or guess their way to another person's records, through the API or
  directly in the database.
- A caregiver sees only what is shared, cannot change answers, and loses access at once.
- Codes work once, expire, and are limited to 10 wrong tries an hour.
- Saving, editing and deleting in every area, and that saving twice does not make duplicates.
- Reminders appear once, and close when the thing is done.
- Alerts follow the rules in the database, and stay closed after a review.

## Check by hand

Automated tests cannot judge these. Do them before real people use the app:

1. **The confirmation email.** Create an account with a real address and open the link. See
   [Set up sign-in](SUPABASE_SETUP.md#2-set-up-sign-in).
2. **Two real devices.** Sign in as Kamala on a phone and as Ravi on a laptop
   ([made-up people](../README.md#5-try-it-with-made-up-people-optional)). Finish a check-in on the
   phone. The laptop shows it within a minute, or straight away after a refresh.
3. **A screen reader.** Do a check-in with VoiceOver (macOS, iPhone), TalkBack (Android) or Narrator
   (Windows).
4. **Real users.** Watch two or three people over 65 do a check-in without help. Note where they stop.
