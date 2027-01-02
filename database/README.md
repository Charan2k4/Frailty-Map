# FrailtyMap database

| Here | What it is |
|---|---|
| [`migrations/`](migrations) | SQL files that create and update the database, in number order |
| `apply_migrations.py` | Applies the files that have not run yet |
| `demo_data.py` | Adds or removes two made-up accounts for local testing |

- Setting up a project: [docs/SUPABASE_SETUP.md](../docs/SUPABASE_SETUP.md)
- Tables and security: [docs/DATABASE_SCHEMA.md](../docs/DATABASE_SCHEMA.md)

## Changing content

Questions, exercises and rules are rows in the database. Change them in Supabase's **Table Editor**.
The app picks up changes within five minutes, without a new release.

### A question (`checkin_questions`)

Answers already saved keep the wording they were given under.

- **Safe to change:** `question_text`, `help_text`, `short_title`, `sort_order`, `is_required`, and
  the `label`, `short_label` and `hint` of an option.
- **Do not change:** `key`, or the `value` of an existing option. Past answers are matched by these.
- **To remove a question:** set `is_active` to `false`. Do not delete the row.
- **To add an option:** give it a new `value`. `rank` sets its order on charts only. Leave it out if
  the answers have no natural order.
- **After a professional has checked it:** set `review_status` to `approved`.

`show_when` shows a question only after a certain earlier answer, for example
`{"question": "appetite_level", "in": ["none", "less"]}` or `{"question": "sleep_wakings", "min": 1}`.

For a text question, `max_value` is the most characters allowed.

### An exercise (`exercises`)

- **How often to do it:** fill in `recommended_frequency` once a physiotherapist has given it. Until
  then the app says "How often: ask your physiotherapist."
- **A photo or video:** set `media_type` to `image` or `video`, and `media_url` to its web address.
- **After a physiotherapist has checked it:** set `review_status` to `approved`.

### A Needs attention rule (`alert_rules`)

See [docs/ALERT_RULES_REVIEW.md](../docs/ALERT_RULES_REVIEW.md).
