# Implementation status

For whoever continues the work. Last updated 30 December 2026.

| Checkpoint | Status |
|---|---|
| 1 to 5: accounts, profile, daily check-in, exercises, medicines, history, trends | Done |
| Changes asked for in the student review | Done |
| 6: caregiver accounts, linking and dashboard | Done |
| 7: schedules, medical tests, reminders, Needs attention | Done. Reminders appear inside the app only |
| 8: tests, fixes, documentation | Done. Some [checks by hand](TESTING.md#check-by-hand) remain |
| Deployment | Prepared, not done. See [Deployment](DEPLOYMENT.md) |

Test results are in the [final report](FINAL_IMPLEMENTATION_REPORT.md#10-tests).

## Open points

**Needs a professional**

- [Questions, answers and exercises](QUESTIONNAIRE_REVIEW.md): most wording is still a draft.
- [Needs attention rules](ALERT_RULES_REVIEW.md): all 11 are waiting for approval.
- Exercise pictures are simple drawings. Approved photos or videos can replace them.

**Needs the project owner**

- Email for confirming new accounts ([Supabase setup](SUPABASE_SETUP.md#2-set-up-sign-in)).
- What to tell users about their health data, and which privacy law applies.

**Not built**

- Push, email or SMS reminders. What they would need is in
  [Deployment](DEPLOYMENT.md#reminders-outside-the-app-not-built).
- "Forgot password". It needs working email first.
- Deleting your own account in the app. For now, the owner deletes it in Supabase.
- Other languages than English.

## Decisions worth knowing

| Decision | Reason |
|---|---|
| Caregivers read medicines but cannot change them | Only the person, or somebody using their account, should change what they take |
| Caregivers can change the schedule and tests if allowed, and the person is told each time | Nothing changes silently |
| A code only asks for access. The person must say yes | A code that gets into the wrong hands shows nothing |
| An older adult can also be somebody's caregiver | Couples often look after each other |
| Reminders are worked out when the app is open | No extra service or cost. A background job is needed only for push or email |
| Rules, questions and exercises are rows in the database | Professionals can correct them without a new release |
| Removed questions are switched off, not deleted | Old answers stay readable |

## Continue from here

1. Read the [README](../README.md) and start the app.
2. New tables or columns go in `database/migrations/0010_….sql`. See
   [Making a change](DATABASE_SCHEMA.md#making-a-change).
3. Run the [tests](TESTING.md) before and after.
