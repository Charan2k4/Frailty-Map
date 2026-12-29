"""Profile details, and the user's own idea of "today"."""

import time
from datetime import date
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.core.errors import NotFound
from app.core.security import CurrentUser
from app.schemas.profile import ProfileOut, ProfileUpdate
from app.utils.dates import today_in

TIMEZONE_CACHE_SECONDS = 60
_timezones: dict[UUID, tuple[float, str]] = {}


def age_on(day: date, born: date | None) -> int | None:
    if born is None or born > day:
        return None
    return day.year - born.year - ((day.month, day.day) < (born.month, born.day))


async def fetch_profile(db: Database, user_id: UUID) -> dict[str, Any]:
    rows = (await db.table("profiles").select("*").eq("id", str(user_id)).execute()).data
    if not rows:
        raise NotFound("We could not find your profile.")
    _timezones[user_id] = (time.monotonic(), rows[0]["timezone"])
    return rows[0]


async def today_for(db: Database, user_id: UUID) -> date:
    """Today where the user lives. The time zone is cached briefly to save a query."""
    cached = _timezones.get(user_id)
    if cached and time.monotonic() - cached[0] < TIMEZONE_CACHE_SECONDS:
        return today_in(cached[1])
    if len(_timezones) > 10_000:
        _timezones.clear()
    return today_in((await fetch_profile(db, user_id))["timezone"])


def to_profile(row: dict[str, Any], user: CurrentUser) -> ProfileOut:
    born = date.fromisoformat(row["date_of_birth"]) if row["date_of_birth"] else None
    return ProfileOut(**{**row, "email": user.email, "age": age_on(today_in(row["timezone"]), born)})


async def get_profile(db: Database, user: CurrentUser) -> ProfileOut:
    return to_profile(await fetch_profile(db, user.id), user)


async def update_profile(db: Database, user: CurrentUser, changes: ProfileUpdate) -> ProfileOut:
    values = changes.model_dump(mode="json", exclude_unset=True)
    if values:
        rows = (await db.table("profiles").update(values).eq("id", str(user.id)).execute()).data
        if not rows:
            raise NotFound("We could not find your profile.")
        _timezones.pop(user.id, None)
    return await get_profile(db, user)
