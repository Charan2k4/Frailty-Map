"""Works out on which days schedule items fall. Repeats are calculated, not stored."""

from collections.abc import Iterable
from datetime import date, timedelta
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.schemas.schedules import Occurrence, ScheduleOut
from app.services.owned_records import schedules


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


def _occurrence(item: dict[str, Any], day: date) -> Occurrence:
    return Occurrence(**{**item, "schedule_id": item["id"], "date": day})


def _sort_key(o: Occurrence):
    return o.date, o.start_time is None, o.start_time, o.title


def on_day(items: Iterable[dict[str, Any]], day: date) -> list[Occurrence]:
    return sorted((_occurrence(i, day) for i in items if next_date(i, day) == day), key=_sort_key)


def upcoming_appointments(items: Iterable[dict[str, Any]], today: date, limit: int = 3) -> list[Occurrence]:
    """The next appointments after today. Today's are part of today's schedule."""
    tomorrow = today + timedelta(days=1)
    found = [
        _occurrence(item, day) for item in items if item["kind"] == "appointment" and (day := next_date(item, tomorrow))
    ]
    return sorted(found, key=_sort_key)[:limit]


def to_out(item: dict[str, Any], today: date) -> ScheduleOut:
    return ScheduleOut(**item, next_date=next_date(item, today))


async def list_upcoming(db: Database, user_id: UUID, today: date) -> list[ScheduleOut]:
    items = [to_out(i, today) for i in await schedules.list(db, user_id)]
    current = [i for i in items if i.next_date is not None]
    return sorted(current, key=lambda i: (i.next_date, i.start_time is None, i.start_time, i.title))
