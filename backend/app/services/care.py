"""What a caregiver sees. Reading only: every record stays the property of the person it is about."""

import asyncio
from collections.abc import Iterable
from datetime import date, timedelta
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.schemas.alerts import HealthAlertOut
from app.schemas.analytics import HomeOut
from app.schemas.care import (
    CareDayOut,
    CareOverviewOut,
    CarePeopleOut,
    DayExercise,
    MedicalDetailsOut,
    PersonOut,
    Prompt,
    SharingOut,
)
from app.schemas.checkins import CheckinOut, RecordedAnswer
from app.schemas.schedules import MedicalTestOut
from app.services import alerts, caregivers, checkins, dashboard, medications
from app.services.exercises import list_logs, load_exercises
from app.services.owned_records import emergency_contacts, medical_conditions, medical_history
from app.services.profiles import age_on, fetch_profile
from app.utils.dates import clock, today_in

MESSAGE_KEY = "wellbeing_message"
MESSAGE_DAYS = 14
# After this many days a check-in no longer says how the person is now.
RECENT_DAYS = 2

# Answers that suggest a hand or some company would be welcome. They are simply repeated
# back to the caregiver, never interpreted.
HELP_ANSWERS = {
    "wellbeing_routine": {"could_not", "some", "with_help"},
    "mobility_independence": {"complete_assistance", "most_tasks"},
}
COMPANY_ANSWERS = {"wellbeing_mood": {"very_low", "low"}, "wellbeing_social": {"not_at_all"}}


async def list_people(db: Database, user_id: UUID) -> CarePeopleOut:
    links, requests = await asyncio.gather(caregivers.links_of(db, user_id), caregivers.list_my_requests(db, user_id))
    people = await asyncio.gather(*(describe_person(db, link) for link in links))
    return CarePeopleOut(people=people, requests=requests)


async def describe_person(db: Database, link: dict[str, Any]) -> PersonOut:
    person_id = UUID(link["user_id"])
    profile = await fetch_profile(db, person_id)
    today = today_in(profile["timezone"])
    status, last, attention = None, None, 0
    if link["share_checkins"]:
        latest, open_alerts = await asyncio.gather(
            db.table("daily_checkins")
            .select("checkin_date,status")
            .eq("user_id", str(person_id))
            .or_(f"status.eq.completed,checkin_date.eq.{today.isoformat()}")
            .order("checkin_date", desc=True)
            .limit(2)
            .execute(),
            alerts.list_alerts(db, person_id),
        )
        by_day = {date.fromisoformat(r["checkin_date"]): r["status"] for r in latest.data}
        status = by_day.get(today, "not_started")
        last = max((day for day, s in by_day.items() if s == "completed"), default=None)
        attention = len(open_alerts)
    born = date.fromisoformat(profile["date_of_birth"]) if profile["date_of_birth"] else None
    days_since = (today - last).days if last else None
    return PersonOut(
        id=person_id,
        full_name=profile["full_name"],
        relationship=link["relationship"],
        phone=profile["phone"],
        age=age_on(today, born),
        approved_at=link["approved_at"],
        sharing=SharingOut(**link),
        today=today,
        checkin_status=status,
        last_checkin=last,
        days_since_checkin=days_since,
        is_recent=days_since is not None and days_since <= RECENT_DAYS,
        attention_count=attention,
    )


async def _latest_message(db: Database, person_id: UUID, today: date) -> dict[str, Any] | None:
    rows = (
        await db.table("checkin_responses")
        .select("*")
        .eq("user_id", str(person_id))
        .eq("question_key", MESSAGE_KEY)
        .gt("response_date", (today - timedelta(days=MESSAGE_DAYS)).isoformat())
        .order("response_date", desc=True)
        .limit(1)
        .execute()
    ).data
    return rows[0] if rows else None


async def get_overview(db: Database, link: dict[str, Any]) -> CareOverviewOut:
    person_id = UUID(link["user_id"])
    if link["share_checkins"]:
        await alerts.refresh_quietly(db, person_id)
    # Row Level Security leaves out whatever is not shared, so one call covers every case.
    person, home = await asyncio.gather(describe_person(db, link), dashboard.get_home(db, person_id))
    message, open_alerts, last_checkin = None, [], None
    if link["share_checkins"]:
        message, open_alerts, last_checkin = await asyncio.gather(
            _latest_message(db, person_id, person.today),
            alerts.list_alerts(db, person_id),
            checkins.get_checkin(db, person_id, person.last_checkin or person.today, person.today),
        )
    sharing = person.sharing
    return CareOverviewOut(
        person=person,
        prompts=build_prompts(person, home, last_checkin, open_alerts),
        message=RecordedAnswer(**message) if message else None,
        message_date=message["response_date"] if message else None,
        checkin_progress=home.checkin_progress if sharing.share_checkins else None,
        week=home.week if sharing.share_checkins else None,
        exercises=home.exercises if sharing.share_checkins else None,
        medication=home.medication if sharing.share_medicines else None,
        schedule_today=home.schedule_today if sharing.share_schedule else None,
        upcoming_appointments=home.upcoming_appointments if sharing.share_schedule else None,
        tests=home.tests if sharing.share_schedule else None,
        alerts=open_alerts if sharing.share_checkins else None,
    )


def _day_name(day: date, today: date) -> str:
    """Reads naturally after "on": today, yesterday, or a weekday and date."""
    days = (today - day).days
    if days in (0, 1, -1):
        return {0: "today", 1: "yesterday", -1: "tomorrow"}[days]
    return f"on {day:%A} {day.day} {day:%B}"


def _sentence_start(value: str) -> str:
    return value[:1].upper() + value[1:]


def _quoted(answers: Iterable[RecordedAnswer], wanted: dict[str, set[str]]) -> list[str]:
    return [
        f"{a.question_text} “{a.answer_label.rstrip('.')}”"
        for a in answers
        if a.answer_value in wanted.get(a.question_key, ())
    ]


def build_prompts(
    person: PersonOut, home: HomeOut, last_checkin: CheckinOut | None, open_alerts: list[HealthAlertOut]
) -> list[Prompt]:
    """Friendly suggestions, most useful first. Each one repeats something that was recorded."""
    prompts: list[Prompt] = []
    today, sharing = person.today, person.sharing
    name = person.full_name.split()[0] if person.full_name.strip() else "They"

    if sharing.share_checkins:
        if person.last_checkin is None:
            if person.checkin_status == "not_started":
                prompts.append(
                    Prompt(
                        kind="checkin", title="No check-ins yet", detail="You could offer to do the first one together."
                    )
                )
        elif not person.is_recent:
            detail = f"The last one was {_day_name(person.last_checkin, today)}. A friendly call could be a good idea."
            prompts.append(
                Prompt(kind="checkin", title=f"No check-in for {person.days_since_checkin} days", detail=detail)
            )
        elif person.days_since_checkin and person.checkin_status != "completed":
            detail = "The day is not over yet, so there is no need to worry."
            prompts.append(Prompt(kind="checkin", title="Today’s check-in is not finished yet", detail=detail))

        for alert in open_alerts:
            if alert.status == "open":
                prompts.append(Prompt(kind="health", title=alert.message.rstrip("."), detail=alert.suggestion))

        if last_checkin and person.is_recent:
            when = _sentence_start(_day_name(last_checkin.date, today))
            for said in _quoted(last_checkin.responses, HELP_ANSWERS):
                prompts.append(Prompt(kind="help", title=f"{name} may like some help", detail=f"{when}: {said}"))
            for said in _quoted(last_checkin.responses, COMPANY_ANSWERS)[:1]:
                detail = f"{when}: {said}. A call or a visit might be nice."
                prompts.append(Prompt(kind="company", title=f"{name} may enjoy some company", detail=detail))

    if sharing.share_medicines and home.medication.total:
        taken, total = home.medication.taken, home.medication.total
        title = (
            "All medicines are marked as taken today"
            if taken == total
            else f"{taken} of {total} medicines marked today"
        )
        detail = (
            "Nothing to do here." if taken == total else "The rest have not been marked yet. They may still be due."
        )
        prompts.append(Prompt(kind="medicine", title=title, detail=detail))

    if sharing.share_schedule:
        for a in home.upcoming_appointments[:2]:
            if (a.date - today).days <= 7:
                time = f" at {clock(a.start_time)}" if a.start_time else ""
                where = f" ({a.location})" if a.location else ""
                detail = (
                    f"{_sentence_start(_day_name(a.date, today))}{time}{where}. Do they need a lift or some company?"
                )
                prompts.append(Prompt(kind="appointment", title=f"Coming up: {a.title}", detail=detail))
        prompts += [_test_prompt(t, today) for t in home.tests]
    return prompts


def _test_prompt(test: MedicalTestOut, today: date) -> Prompt:
    late = test.status == "overdue"
    detail = f"{'It was' if late else 'It is'} planned for {test.next_due_on.day} {test.next_due_on:%B}."
    return Prompt(kind="test", title=f"{test.name} is {'past its date' if late else 'due soon'}", detail=detail)


async def get_day(db: Database, link: dict[str, Any], day: date, today: date) -> CareDayOut:
    person_id = UUID(link["user_id"])
    checkin, exercises, logs = await asyncio.gather(
        checkins.get_checkin(db, person_id, day, today), load_exercises(db), list_logs(db, person_id, day, day)
    )
    names = {e["id"]: e["name"] for e in exercises}
    checklist = await medications.get_checklist(db, person_id, day, today) if link["share_medicines"] else None
    return CareDayOut(
        checkin=checkin.model_copy(update={"editable": False}),
        exercises=[DayExercise(**x.model_dump(), name=names.get(str(x.exercise_id), "Exercise")) for x in logs],
        medication=checklist.model_copy(update={"editable": False}) if checklist else None,
    )


async def get_medical_details(db: Database, person_id: UUID) -> MedicalDetailsOut:
    conditions, history, contacts = await asyncio.gather(
        medical_conditions.list(db, person_id),
        medical_history.list(db, person_id),
        emergency_contacts.list(db, person_id),
    )
    return MedicalDetailsOut(conditions=conditions, history=history, emergency_contacts=contacts)
