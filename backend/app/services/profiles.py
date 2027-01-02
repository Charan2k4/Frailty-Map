"""Profile details, preferences, and each person's own idea of "today"."""

import time
from datetime import date
from typing import Any, NamedTuple
from uuid import UUID

from app.core.database import Database
from app.core.errors import NotFound
from app.core.security import CurrentUser
from app.schemas.profile import ProfileOut, ProfileUpdate, TextSize
from app.utils.dates import today_in

ACCOUNT_CACHE_SECONDS = 60


class Account(NamedTuple):
    """The two facts nearly every request needs. Kept briefly in memory to save a query."""

    read_at: float
    timezone: str
    role: str


_accounts: dict[UUID, Account] = {}


def age_on(day: date, born: date | None) -> int | None:
    if born is None or born > day:
        return None
    return day.year - born.year - ((day.month, day.day) < (born.month, born.day))


async def fetch_profile(db: Database, user_id: UUID) -> dict[str, Any]:
    rows = (await db.table("profiles").select("*").eq("id", str(user_id)).execute()).data
    if not rows:
        raise NotFound("We could not find your profile.")
    if len(_accounts) > 10_000:
        _accounts.clear()
    _accounts[user_id] = Account(time.monotonic(), rows[0]["timezone"], rows[0]["role"])
    return rows[0]


async def account_for(db: Database, user_id: UUID) -> Account:
    cached = _accounts.get(user_id)
    if not cached or time.monotonic() - cached.read_at > ACCOUNT_CACHE_SECONDS:
        await fetch_profile(db, user_id)
    return _accounts[user_id]


async def today_for(db: Database, user_id: UUID) -> date:
    """Today where that person lives."""
    return today_in((await account_for(db, user_id)).timezone)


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
        _accounts.pop(user.id, None)
    return await get_profile(db, user)


async def get_text_size(db: Database, user_id: UUID) -> TextSize | None:
    rows = (await db.table("user_preferences").select("text_size").eq("user_id", str(user_id)).execute()).data
    return rows[0]["text_size"] if rows else None


async def set_text_size(db: Database, user_id: UUID, text_size: TextSize) -> None:
    values = {"user_id": str(user_id), "text_size": text_size}
    await db.table("user_preferences").upsert(values, on_conflict="user_id").execute()
