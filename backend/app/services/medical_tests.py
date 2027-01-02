"""Medical tests: only dates a person entered. Nothing here suggests when to test."""

from datetime import date, timedelta
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.core.errors import Invalid
from app.schemas.schedules import MedicalTestDone, MedicalTestIn, MedicalTestOut, TestStatus
from app.services.owned_records import medical_tests

# How many days ahead a test is described as "due soon".
DUE_SOON_DAYS = 14
_ORDER: list[TestStatus] = ["overdue", "due_soon", "upcoming", "no_date", "completed"]


def status_of(test: dict[str, Any], today: date) -> TestStatus:
    last, due = test["last_completed_on"], test["next_due_on"]
    if due is None or (last and last >= due):
        return "completed" if last else "no_date"
    if due < today.isoformat():
        return "overdue"
    return "due_soon" if due <= (today + timedelta(days=DUE_SOON_DAYS)).isoformat() else "upcoming"


def to_out(test: dict[str, Any], today: date) -> MedicalTestOut:
    return MedicalTestOut(**test, status=status_of(test, today))


def needing_attention(tests: list[MedicalTestOut]) -> list[MedicalTestOut]:
    return [t for t in tests if t.status in ("overdue", "due_soon")]


async def list_tests(db: Database, user_id: UUID, today: date) -> list[MedicalTestOut]:
    tests = [to_out(t, today) for t in await medical_tests.list(db, user_id)]
    return sorted(tests, key=lambda t: _ORDER.index(t.status))  # stays in date order within each group


def _check(item: MedicalTestIn, today: date) -> None:
    if item.last_completed_on and item.last_completed_on > today:
        raise Invalid("The date it was last done cannot be in the future.")


async def add(db: Database, user_id: UUID, item: MedicalTestIn, today: date) -> MedicalTestOut:
    _check(item, today)
    return to_out(await medical_tests.create(db, user_id, item), today)


async def replace(db: Database, user_id: UUID, test_id: UUID, item: MedicalTestIn, today: date) -> MedicalTestOut:
    _check(item, today)
    return to_out(await medical_tests.replace(db, user_id, test_id, item), today)


async def complete(db: Database, user_id: UUID, test_id: UUID, done: MedicalTestDone, today: date) -> MedicalTestOut:
    if done.completed_on > today:
        raise Invalid("The date it was done cannot be in the future.")
    return to_out(
        await medical_tests.change(
            db,
            user_id,
            test_id,
            {
                "last_completed_on": done.completed_on.isoformat(),
                "next_due_on": done.next_due_on.isoformat() if done.next_due_on else None,
            },
        ),
        today,
    )
