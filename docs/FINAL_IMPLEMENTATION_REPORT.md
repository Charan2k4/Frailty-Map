# Final report: Checkpoints 6, 7 and 8

30 December 2026. Everything runs locally. Nothing has been deployed.

**Still needed before real people use it:** a professional has to check the questions, exercises and
Needs attention rules, and the project owner has to set up email for new accounts. See
[section 14](#14-incomplete-features-and-reasons) and [section 15](#15-steps-in-supabase).

## 1. Checkpoint 6: caregivers

Done. Registering as a caregiver, linking with a code, approving and ending access, and the caregiver
dashboard all work and are tested.

## 2. Checkpoint 7: schedules, reminders and Needs attention

Done. Schedules, medicine details, medical tests, reminders inside the app, and Needs attention all work
and are tested. Push and email reminders are not built. What they need is in
[Deployment](DEPLOYMENT.md#reminders-outside-the-app-not-built).

## 3. Checkpoint 8: testing and documentation

Done, except for checks that need people or real devices. They are listed under
[Check by hand](TESTING.md#check-by-hand).

## 4. Changes from the student review

| Request | What changed |
|---|---|
| Mood | Answers are Lonely, Dull, Okay and Happy, each with a short explanation. Time with other people stays a separate question, so feeling low and being alone are not mixed up |
| Caregiver message | New optional question about activities or anything to share, answered in the person's own words. Caregivers with permission see it on their overview |
| Routine activities | "Did you complete your routine activities?" replaces the memory question |
| Sleep | "Was your sleep disturbed last night?" is gone. The number of times awake and the reason stay |
| Needs attention | Each item shows what changed, over which days, how often, and a suggested next step. Caregivers can mark it as seen or dealt with. Too little data is shown separately |
| Trends page | "Show as table" and the Check-ins tab are gone. One link leads to the day by day answers |
| Caregiver view | A button at the top of every page. It shows nothing about anybody without their permission |
| Text size | Small, medium and large, on every page including sign-in. Kept on the device and in the account |

## 5. New screens

| Screen | Address |
|---|---|
| My caregivers | `/caregivers` |
| Reminders | `/notifications` |
| People I care for | `/caregiver` |
| Overview, health trends, check-ins, schedule and details of one person | `/caregiver/[person]` and below |
| Caregiver's account | `/caregiver/account` |

Changed a lot: registration (choice of role), Home, check-in, Health trends, My schedule (now with
medical tests), medicines (frequency, times, stop and restart).

## 6. API

New groups: `/questionnaire`, `/preferences`, `/caregivers`, `/care`, `/medical-tests`, `/alerts`,
`/notifications`, `/schedules/plan` and `/schedules/{id}/days/{day}`.

Changed: `/auth/me` (text size, people cared for), `/medications` (frequency, clock times, restart),
`/schedules` (physiotherapy), `/analytics/trends` (Needs attention). The questionnaire moved
from `/checkins/questionnaire` to `/questionnaire`, because caregivers need it too.

The full list is in [API](API.md).

## 7. Database

Five new migrations, 0005 to 0009, are applied to the Supabase project. They only add or update. No
table, column or record was removed. The new tables are `user_preferences`,
`caregiver_invitations`, `caregiver_access_requests`, `caregiver_links`, `medical_tests`,
`schedule_logs`, `alert_rules`, `health_alerts` and `notifications`. Details are in
[Database](DATABASE_SCHEMA.md).

## 8. Sign-in and security

- Two roles, older adult and caregiver, chosen when registering. Nobody can change their own role.
- Row Level Security is on for all 23 tables. Caregivers read only what is shared, checked on every
  request by both the API and the database.
- Caregivers cannot change answers, doses or exercise records. No rule in the database allows it.
- The running API uses the signed-in person's own token, and never the secret key.
- No secret is in the website or in any file that Git would commit.

## 9. Linking a caregiver

1. The older adult makes a code. It is random, works once, and lasts 48 hours. Only a hash is stored.
2. The caregiver enters it. This only asks, and does not reveal whose code it is.
3. The older adult sees the name and email address, says yes or no, and chooses what to share.
4. Either of them can end access at any time. It stops with the next request.

Ten wrong codes are allowed per hour.

## 10. Tests

All results are from 30 December 2026, on Windows 11, against the real Supabase project with temporary
accounts.

| Tests | Result |
|---|---|
| API, offline | 106 passed |
| API and database, live | 54 passed |
| Website helpers | 16 passed |
| Browser: 17 tests at 3 screen sizes | 51 passed |
| Code checks (Ruff, ESLint, TypeScript) and production build | No errors |

The browser tests include the four workflows from the brief: older adult, caregiver, reminders and
alerts. They also check every page at every text size for layout faults and automated accessibility
rules (WCAG 2.2 AA).

Not tested: macOS, Safari and Firefox, real phones, screen readers, and the arrival of confirmation
emails.

## 11. Problems found and fixed

| Problem | Fix |
|---|---|
| A short network pause left a page loading for more than 12 seconds | The API now tries again after 2.5 seconds |
| When one request timed out, others on the same connection failed too, including saves | Saves that cannot be repeated have their own connection |
| A delete could succeed and still say "We could not find that" | Deletes are sent only once |
| Suggested next steps spoke to a caregiver, even on the older adult's own page | Each rule has wording for both |
| At the largest text size, some buttons, labels and email addresses ran off the side of a phone | Layouts adjusted and tested at every size |
| Some links and buttons were too small to press easily | Made larger. The tests check that each is at least 40 pixels high |
| Screen readers heard names that did not match the text on the buttons | Names corrected |
| Caregiver accounts could not load the questions, so charts had no titles | The questions have their own address, open to both roles |

## 12. Reminders

Reminders are worked out when the app is opened, and every 5 minutes while it is open.

| Reminder | When |
|---|---|
| Check-in | From 5 pm, if it is not finished. Yesterday's, if it was missed |
| Medicines | From one hour before each time until marked |
| Exercises, activities, appointments, physiotherapy | On the day. Appointments and physiotherapy also the day before |
| Medical tests | From 7 days before, and when past the date |
| Needs attention | When an item is new |

"Mark as done" on a reminder also marks the medicine, item or test. Each reminder is saved only once.

## 13. Trends and Needs attention

- An area is compared with the person's own usual answer over the 28 days before.
- It is listed when at least 5 of the last 7 days were recorded, and at least 80% of them differ in the
  same direction or are at a low level.
- With fewer days, the app says "Not enough check-ins to tell yet".
- There is no diagnosis, score or artificial intelligence.
- All 11 rules are marked as waiting for approval, in the database and in the app. See
  [the rules](ALERT_RULES_REVIEW.md).

## 14. Incomplete features and reasons

| What | Reason |
|---|---|
| Approval of questions, exercises and rules | Needs a doctor and a physiotherapist |
| Real photos or videos of the exercises | None were supplied. Simple drawings are shown |
| Push, email and SMS reminders | Need outside services and a job that runs in the background |
| "Forgot password" | Needs working email first |
| Deleting your own account in the app | Not asked for. The owner can delete it in Supabase |

## 15. Steps in Supabase

1. **Migrations:** none are waiting. For a new project, follow [Supabase setup](SUPABASE_SETUP.md).
2. **Email:** Supabase's own email service only delivers to members of your Supabase team. Turn off
   **Confirm email** for development, or connect an email service.
3. **Redirect URLs:** `http://localhost:3000/auth/callback` must be on the list.

## 16. Commands to run it

After [installing](../README.md#1-install), in two terminals in the main folder.

**macOS**

```bash
cd backend && source .venv/bin/activate && uvicorn app.main:app --reload
```

```bash
cd frontend && npm run dev
```

**Windows PowerShell**

```powershell
cd backend; .\.venv\Scripts\Activate.ps1; uvicorn app.main:app --reload
```

```powershell
cd frontend; npm run dev
```

**Everybody who already has a copy has to update it.** Older copies cannot read the new questions. See
[Updating an older copy](../README.md#updating-an-older-copy).

## 17. Addresses

| What | Address |
|---|---|
| Website | http://localhost:3000 |
| API | http://127.0.0.1:8000 |
| API docs | http://127.0.0.1:8000/docs |
| Health check | http://127.0.0.1:8000/health |

## 18. Deployment

Prepared, not done. `render.yaml` holds the API settings, and [Deployment](DEPLOYMENT.md) has the steps
for Supabase, Render and Vercel. These settings have not been tried on Render or Vercel.
