"""Loads records and assembles the Home and Trends views."""

import asyncio
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.schemas.analytics import HomeExercise, HomeOut, Period, TrendsOut, WeekDay, WeekProgress
from app.services import alerts, medical_tests
from app.services import analytics as calc
from app.services.edit_window import is_editable
from app.services.exercises import load_exercises
from app.services.medications import build_checklist
from app.services.owned_records import schedules
from app.services.profiles import fetch_profile
from app.services.questionnaire import all_questions, load_questionnaire, progress
from app.services.schedules import fetch_statuses, on_day, upcoming_appointments
from app.utils.dates import days_between, today_in, week_start, zone

# The headline indicator for each area on the Home screen.
GLANCE_KEYS = [
    "mobility_movement",
    "fatigue_level",
    "appetite_level",
    "sleep_wakings",
    "hydration_glasses",
]


async def fetch_records(db: Database, user_id: UUID, start: date, end: date) -> dict[str, Any]:
    params = {"p_from": start.isoformat(), "p_to": end.isoformat(), "p_user_id": str(user_id)}
    return (await db.rpc("get_health_records", params).execute()).data


def joined_on(profile: dict[str, Any]) -> date:
    return datetime.fromisoformat(profile["created_at"]).astimezone(zone(profile["timezone"])).date()


def week_progress(checkins: list[dict[str, Any]], joined: date, today: date) -> WeekProgress:
    """Monday to Sunday of the current week."""
    status = {date.fromisoformat(c["date"]): c["status"] for c in checkins}
    monday = week_start(today)
    days = [
        WeekDay(
            date=d,
            status=status.get(d, "not_started"),
            is_today=d == today,
            is_future=d > today,
            before_joining=d < joined and d not in status,
            editable=is_editable(d, today),
        )
        for d in days_between(monday, monday + timedelta(days=6))
    ]
    return WeekProgress(
        days=days,
        completed=sum(d.status == "completed" for d in days),
        days_so_far=sum(not d.is_future and not d.before_joining for d in days),
    )


async def get_home(db: Database, user_id: UUID) -> HomeOut:
    profile = await fetch_profile(db, user_id)
    today = today_in(profile["timezone"])
    window = calc.make_window("week", today)

    questionnaire, exercises, items, statuses, tests, records = await asyncio.gather(
        load_questionnaire(db),
        load_exercises(db),
        schedules.list(db, user_id),
        fetch_statuses(db, user_id, today, today),
        medical_tests.list_tests(db, user_id, today),
        fetch_records(db, user_id, window.previous_start, today),
    )
    questions = all_questions(questionnaire)
    by_question = calc.group_by_question(records["responses"])

    today_iso = today.isoformat()
    todays_checkin = next((c for c in records["checkins"] if c["date"] == today_iso), None)
    answers = {
        r["key"]: r["value"] if r["number"] is None else int(r["number"])
        for r in records["responses"]
        if r["date"] == today_iso
    }
    exercise_logs = {x["exercise_id"]: x for x in records["exercise_logs"] if x["date"] == today_iso}
    dose_logs = [x for x in records["medication_logs"] if x["date"] == today_iso]

    return HomeOut(
        today=today,
        full_name=profile["full_name"],
        timezone=profile["timezone"],
        checkin_status=todays_checkin["status"] if todays_checkin else "not_started",
        checkin_progress=progress(questions, answers),
        week=week_progress(records["checkins"], joined_on(profile), today),
        medication=build_checklist(records["medications"], dose_logs, today, today),
        exercises=[
            HomeExercise(
                exercise_id=e["id"],
                name=e["name"],
                completed=exercise_logs.get(e["id"], {}).get("completed", False),
                repetitions=exercise_logs.get(e["id"], {}).get("repetitions"),
            )
            for e in exercises
        ],
        schedule_today=on_day(items, today, statuses),
        upcoming_appointments=upcoming_appointments(items, today),
        tests=medical_tests.needing_attention(tests),
        glance=[calc.question_trend(q, by_question.get(q.key, []), window) for q in questions if q.key in GLANCE_KEYS],
        glance_days=window.buckets,
    )


async def get_trends(db: Database, user_id: UUID, period: Period) -> TrendsOut:
    profile = await fetch_profile(db, user_id)
    today = today_in(profile["timezone"])
    window = calc.make_window(period, today)

    questionnaire, exercises, records, attention = await asyncio.gather(
        load_questionnaire(db),
        load_exercises(db),
        fetch_records(db, user_id, window.previous_start, today),
        alerts.get_attention(db, user_id),
    )
    questions = [q for q in all_questions(questionnaire) if q.show_in_trends]
    by_question = calc.group_by_question(records["responses"])

    return TrendsOut(
        period=period,
        bucket_size=window.bucket_size,
        today=today,
        start=window.start,
        end=window.end,
        previous_start=window.previous_start,
        previous_end=window.previous_end,
        minimum_records=calc.MINIMUM_RECORDS[period],
        buckets=window.buckets,
        completion=calc.completion_trend(records["checkins"], window, joined_on(profile), today),
        questions=[calc.question_trend(q, by_question.get(q.key, []), window) for q in questions],
        exercises=calc.exercise_trends(exercises, records["exercise_logs"], window),
        medication=calc.medication_trend(records["medications"], records["medication_logs"], window, today),
        attention=attention,
    )
