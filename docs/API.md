# API

Local address: `http://127.0.0.1:8000`. Every path below starts with `/api/v1`, except `/health`.
With the API running, http://127.0.0.1:8000/docs lists every field and lets you try requests.

## Signing in

Registering, signing in and signing out happen in the browser with Supabase Auth. The website then
sends the person's access token with every request:

```text
Authorization: Bearer <access token>
```

To try a request in Swagger:

1. Sign in to the website, open the browser's developer tools and choose **Network**.
2. Reload the page, click a request to `127.0.0.1:8000`, and copy the text after `Bearer ` in its
   `Authorization` header.
3. In Swagger, press **Authorize**, paste it, and press **Authorize** again.

A token lasts about an hour. Treat it like a password.

## Dates and missing records

- Days are written `2026-12-30`. "Today" is today in the person's own time zone.
- A day without a record is `null` or left out. It is never 0.
- Check-ins, exercises and doses can be changed for today and the 3 days before.

## Any signed-in account

| Request | What it does |
|---|---|
| `GET /auth/me` | Who is signed in, their text size, and how many people they care for |
| `PUT /preferences` | Save the text size |
| `GET`, `PATCH /profile` | Read or change the profile. The role cannot be changed |
| `GET`, `POST /profile/emergency-contacts` | List or add contacts |
| `PUT`, `DELETE /profile/emergency-contacts/{id}` | Change or remove one |
| `GET /questionnaire` | The questions, the same for everybody |
| `GET /notifications` | Reminders that are open or were closed recently |
| `POST /notifications/sync` | Work out which reminders apply now, save them, and list them |
| `POST /notifications/read` | Mark as read |
| `POST /notifications/{id}/done` | Mark the medicine, item or test behind a reminder as done |

## Older adults

Caregiver accounts get `403` for everything in this section.

### Check-in and exercises

| Request | What it does |
|---|---|
| `GET /checkins?from=&to=` | Days with a check-in, the last 31 if left out |
| `GET /checkins/today`, `GET /checkins/{day}` | One day's answers |
| `PATCH /checkins/{day}` | Save some answers and carry on later |
| `POST /checkins/{day}/submit` | Finish the day. Safe to send twice |
| `GET /mobility/assessments?from=&to=` | Dated mobility records |
| `GET /exercises` | The library, with today's record |
| `GET /exercises/logs?from=&to=` | Records of exercises |
| `PUT`, `DELETE /exercises/{id}/logs/{day}` | Record or clear one exercise on one day |

### Medicines and medical details

| Request | What it does |
|---|---|
| `GET /medications`, `GET /medications?stopped=true` | Current or stopped medicines |
| `POST /medications` | Add one |
| `PATCH /medications/{id}` | Change one. New times apply from today, and past days stay as they were |
| `DELETE /medications/{id}`, `POST /medications/{id}/restart` | Stop or restart. Records are kept |
| `GET /medications/checklist?date=` | Doses due on a day, and what was recorded |
| `PUT`, `DELETE /medications/{id}/doses/{day}/{time}` | Record or undo a dose |
| `GET`, `POST /medical/conditions` and `/medical/history` | List or add |
| `PUT`, `DELETE /medical/conditions/{id}` and `/medical/history/{id}` | Change or remove |

### Schedule and tests

| Request | What it does |
|---|---|
| `GET /schedules/plan` | Today, coming up, missed, and tests |
| `GET`, `POST /schedules` | List or add items |
| `PUT`, `DELETE /schedules/{id}` | Change or remove one |
| `PUT`, `DELETE /schedules/{id}/days/{day}` | Mark one day done or skipped, or undo |
| `GET`, `POST /medical-tests` | List or add tests |
| `PUT`, `DELETE /medical-tests/{id}` | Change or remove one |
| `POST /medical-tests/{id}/complete` | Record that it was done, and the next date if there is one |

### Trends and needs attention

| Request | What it does |
|---|---|
| `GET /analytics/home` | Everything on the Home page |
| `GET /analytics/trends?period=` | Charts, summaries and Needs attention. `week`, `month`, `six_months` or `year` |
| `GET /alerts?include_resolved=` | Needs attention items, with the earlier ones if asked |
| `POST /alerts/{id}/review` | Mark as seen or dealt with, with a note |

### My caregivers

| Request | What it does |
|---|---|
| `GET /caregivers` | Who has access, who is asking, and whether a code is waiting |
| `POST`, `DELETE /caregivers/invitations` | Make a code (shown once, works once, for 48 hours), or cancel it |
| `POST /caregivers/requests/{id}/approve` | Say yes, and choose what to share |
| `POST /caregivers/requests/{id}/reject` | Say no |
| `PUT /caregivers/{link_id}/sharing` | Change what is shared |
| `DELETE /caregivers/{link_id}` | Stop sharing, at once |

## Caregivers

An older adult who also cares for somebody can use these too. Each request checks that the person
still shares that kind of record. If not, the answer is `403`.

| Request | Needs permission for | What it does |
|---|---|---|
| `POST /care/requests` | | Use a code. This only asks |
| `DELETE /care/requests/{id}` | | Take a request back |
| `GET /care/people` | | People who share, and requests still waiting |
| `DELETE /care/people/{person}` | | Give up access |
| `GET /care/people/{person}/overview` | Any | Today at a glance, with only the shared parts |
| `GET …/trends?period=` | Check-ins | Same as for the person |
| `GET …/checkins?from=&to=`, `GET …/days/{day}` | Check-ins | Past days. Reading only |
| `GET …/alerts`, `POST …/alerts/{id}/review` | Check-ins | Read and review Needs attention items |
| `GET …/medications` | Medicines | Current medicines. Reading only |
| `GET …/medical` | Medical details | Conditions, history and emergency contacts. Reading only |
| `GET …/plan`, `GET …/schedules`, `GET …/medical-tests` | Schedule | Schedule and tests |
| `POST`, `PUT`, `DELETE` on `…/schedules` and `…/medical-tests` | Changing the schedule | The person is told about every change |

`…` stands for `/care/people/{person}`.

## Without signing in

`GET /health` answers `{"status":"ok"}`. It does not touch the database.

## Errors

Every error has the same shape. `message` is written for the person using the app.

```json
{ "error": { "code": "not_found", "message": "We could not find that.", "details": null } }
```

| Status | `code` | Meaning |
|---|---|---|
| 401 | `unauthorized` | No token, or an expired one. Sign in again |
| 403 | `forbidden` | Not allowed, or no longer shared |
| 404 | `not_found` | It does not exist, or belongs to somebody else |
| 409 | `already_exists` | Already on the list |
| 422 | `invalid` | Something in the request is not valid. `details` names the fields |
| 429 | `too_many_tries` | Ten wrong invitation codes within an hour |
| 502, 503 | `database_error`, `unavailable` | Supabase did not answer. The cause is in the API's terminal |
