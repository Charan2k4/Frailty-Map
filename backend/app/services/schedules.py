"""Works out on which days schedule items fall. Repeats are calculated, not stored."""

import asyncio
from collections.abc import Iterable, Mapping
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.core.errors import Invalid, NotFound
from app.schemas.schedules import DayStatus, Occurrence, PlanOut, ScheduleOut
from app.services import medical_tests
from app.services.medications import get_checklist
from app.services.owned_records import schedules
from app.services.profiles import account_for
from app.utils.dates import today_in, zone

APPOINTMENT_KINDS = ("appointment", "physiotherapy")
# How long an item that was not marked stays on the "missed" list, and can still be marked.
MISSED_DAYS = 7

Statuses = Mapping[tuple[str, str], DayStatus]  # (schedule id, ISO date) -> what was recorded


def _parse(value: str | None) -> date | None:
    return date.fromisoformat(value) if value else None


def next_date(item: dict[str, Any], from_day: date) -> date | None:
    """First day the item falls on, on or after from_day."""
    first, last = date.fromisoformat(item["schedule_date"]), _parse(item["repeat_until"])
    if first >= from_day:
        return first
    if item["repeats"] == "none":
        return None
    step = 1 if item["repeats"] == "daily" else 7
    found = first + timedelta(days=-(-(from_day - first).days // step) * step)
    return None if last and found > last else found


def _occurrence(item: dict[str, Any], day: date, statuses: Statuses) -> Occurrence:
    status = statuses.get((item["id"], day.isoformat()))
    return Occurrence(**{**item, "schedule_id": item["id"], "date": day, "status": status})


def _sort_key(o: Occurrence | ScheduleOut):
    day = o.date if isinstance(o, Occurrence) else o.next_date
    return day, o.start_time is None, o.start_time, o.title


def on_day(items: Iterable[dict[str, Any]], day: date, statuses: Statuses | None = None) -> list[Occurrence]:
    return sorted((_occurrence(i, day, statuses or {}) for i in items if next_date(i, day) == day), key=_sort_key)


def upcoming(items: Iterable[dict[str, Any]], today: date) -> list[Occurrence]:
    """The next time each item comes up after today. Today's are part of today's plan."""
    tomorrow = today + timedelta(days=1)
    return sorted((_occurrence(i, day, {}) for i in items if (day := next_date(i, tomorrow))), key=_sort_key)


def upcoming_appointments(items: Iterable[dict[str, Any]], today: date, limit: int = 3) -> list[Occurrence]:
    return upcoming((i for i in items if i["kind"] in APPOINTMENT_KINDS), today)[:limit]


def missed(items: Iterable[dict[str, Any]], today: date, statuses: Statuses, timezone: str) -> list[Occurrence]:
    """Items of the last few days with nothing recorded, newest first.

    Days before an item was added or last changed are left out: it may not have been
    planned for that day at the time.
    """
    settled = [(i, datetime.fromisoformat(i["updated_at"]).astimezone(zone(timezone)).date()) for i in items]
    found = []
    for n in range(1, MISSED_DAYS + 1):
        day = today - timedelta(days=n)
        found += [o for o in on_day((i for i, since in settled if since <= day), day, statuses) if o.status is None]
    return found


def to_out(item: dict[str, Any], today: date) -> ScheduleOut:
    return ScheduleOut(**item, next_date=next_date(item, today))


async def fetch_statuses(db: Database, user_id: UUID, start: date, end: date) -> dict[tuple[str, str], DayStatus]:
    rows = (
        await db.table("schedule_logs")
        .select("schedule_id,log_date,status")
        .eq("user_id", str(user_id))
        .gte("log_date", start.isoformat())
        .lte("log_date", end.isoformat())
        .execute()
    ).data
    return {(r["schedule_id"], r["log_date"]): r["status"] for r in rows}


async def list_current(db: Database, user_id: UUID, today: date) -> list[ScheduleOut]:
    """Items that still have a date to come, soonest first."""
    items = [to_out(i, today) for i in await schedules.list(db, user_id)]
    return sorted((i for i in items if i.next_date is not None), key=_sort_key)


async def get_plan(db: Database, user_id: UUID) -> PlanOut:
    timezone = (await account_for(db, user_id)).timezone
    today = today_in(timezone)
    items, statuses, medicines, tests = await asyncio.gather(
        schedules.list(db, user_id),
        fetch_statuses(db, user_id, today - timedelta(days=MISSED_DAYS), today),
        get_checklist(db, user_id, today, today),
        medical_tests.list_tests(db, user_id, today),
    )
    return PlanOut(
        date=today,
        today=on_day(items, today, statuses),
        upcoming=upcoming(items, today),
        missed=missed(items, today, statuses, timezone),
        medicines=medicines,
        tests=tests,
    )


async def set_day_status(
    db: Database, user_id: UUID, schedule_id: UUID, day: date, status: DayStatus | None, today: date
) -> None:
    """Mark an item done or skipped for one day. None removes the mark."""
    if not today - timedelta(days=MISSED_DAYS) <= day <= today:
        raise Invalid(f"Only today and the {MISSED_DAYS} days before it can be marked.")
    if status is None:
        query = db.table("schedule_logs").delete().eq("user_id", str(user_id))
        await query.eq("schedule_id", str(schedule_id)).eq("log_date", day.isoformat()).execute()
        return
    query = db.table("schedules").select("*").eq("id", str(schedule_id)).eq("user_id", str(user_id))
    rows = (await query.execute()).data
    if not rows:
        raise NotFound("We could not find that item.")
    if next_date(rows[0], day) != day:
        raise Invalid("That item is not planned for this day.")
    values = {"user_id": str(user_id), "schedule_id": str(schedule_id), "log_date": day.isoformat(), "status": status}
    await db.table("schedule_logs").upsert(values, on_conflict="schedule_id,log_date").execute()
