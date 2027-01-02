from datetime import date

import pytest

from app.services.dashboard import week_progress
from app.services.profiles import age_on
from app.services.schedules import missed, next_date, on_day, upcoming, upcoming_appointments
from app.utils.dates import is_valid_timezone, month_end, month_start, today_in

ID = "00000000-0000-0000-0000-000000000001"


def item(day, repeats="none", until=None, **extra):
    base = {"id": ID, "kind": "appointment", "title": "Check-up", "start_time": None, "location": None, "notes": None}
    base["updated_at"] = "2026-01-01T00:00:00+00:00"
    return {**base, "schedule_date": day, "repeats": repeats, "repeat_until": until, **extra}


@pytest.mark.parametrize(
    ("entry", "expected"),
    [
        (item("2026-03-20"), date(2026, 3, 20)),
        (item("2026-03-18"), date(2026, 3, 18)),
        (item("2026-03-17"), None),
        (item("2026-01-01", "daily"), date(2026, 3, 18)),
        (item("2026-03-04", "weekly"), date(2026, 3, 18)),
        (item("2026-03-05", "weekly"), date(2026, 3, 19)),
        (item("2026-03-05", "weekly", "2026-03-18"), None),
        (item("2026-01-01", "daily", "2026-03-18"), date(2026, 3, 18)),
    ],
)
def test_next_date(entry, expected):
    assert next_date(entry, date(2026, 3, 18)) == expected


def test_day_is_sorted_by_time_with_untimed_items_last():
    items = [
        item("2026-03-18", title="No time"),
        item("2026-03-18", title="Late", start_time="15:00:00"),
        item("2026-03-18", title="Early", start_time="09:30:00"),
        item("2026-03-19", title="Tomorrow"),
    ]
    assert [o.title for o in on_day(items, date(2026, 3, 18))] == ["Early", "Late", "No time"]


def test_upcoming_excludes_today_and_other_kinds():
    items = [
        item("2026-03-18", title="Today"),
        item("2026-03-25", title="Later"),
        item("2026-03-19", title="Walk club", kind="activity"),
        item("2026-03-12", "weekly", title="Physio", kind="physiotherapy"),
    ]
    found = upcoming_appointments(items, date(2026, 3, 18))
    assert [(o.title, o.date) for o in found] == [("Physio", date(2026, 3, 19)), ("Later", date(2026, 3, 25))]


def test_upcoming_shows_each_repeating_item_once():
    items = [item("2026-03-01", "daily", title="Walk", kind="exercise"), item("2026-03-18", title="Only today")]
    assert [(o.title, o.date) for o in upcoming(items, date(2026, 3, 18))] == [("Walk", date(2026, 3, 19))]


def test_missed_items():
    today = date(2026, 3, 18)
    statuses = {(ID, "2026-03-16"): "done", (ID, "2026-03-15"): "skipped"}
    daily = item("2026-01-01", "daily")
    days = [o.date.day for o in missed([daily], today, statuses, "UTC")]
    assert days == [17, 14, 13, 12, 11]  # not today, not the marked days, and only the last week
    # Changed on the 16th: what was planned before then is not known.
    changed = {**daily, "updated_at": "2026-03-16T09:00:00+00:00"}
    assert [o.date.day for o in missed([changed], today, {}, "UTC")] == [17, 16]


def test_age_changes_on_the_birthday():
    born = date(1950, 6, 15)
    assert age_on(date(2026, 6, 14), born) == 75
    assert age_on(date(2026, 6, 15), born) == 76
    assert age_on(date(2026, 6, 15), None) is None


def test_month_arithmetic_crosses_years():
    assert month_start(date(2026, 1, 31), 1) == date(2025, 12, 1)
    assert month_start(date(2026, 3, 18), 12) == date(2025, 3, 1)
    assert month_end(date(2028, 2, 1)) == date(2028, 2, 29)


def test_unknown_timezones_fall_back_to_utc():
    assert not is_valid_timezone("Mars/Olympus")
    assert not is_valid_timezone("../etc/passwd")
    assert today_in("Mars/Olympus") == today_in("UTC")


def test_week_progress_ignores_future_days_and_days_before_joining():
    today = date(2026, 3, 18)  # Wednesday
    week = week_progress([{"date": "2026-03-17", "status": "completed"}], date(2026, 3, 17), today)
    assert week.days[0].before_joining and not week.days[1].before_joining
    assert [d.is_future for d in week.days] == [False] * 3 + [True] * 4
    assert (week.completed, week.days_so_far) == (1, 2)
