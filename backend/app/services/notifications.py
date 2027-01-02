"""In-app notifications: saving the reminders that apply, and marking them read or done."""

import asyncio
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.core.errors import Invalid, NotFound
from app.schemas.notifications import NotificationOut, NotificationsOut
from app.schemas.schedules import MedicalTestDone
from app.services import alerts, caregivers, medical_tests, medications, schedules
from app.services.dashboard import joined_on
from app.services.owned_records import schedules as schedule_items
from app.services.profiles import fetch_profile, today_for
from app.services.reminders import Facts, Reminder, caregiver_reminders, own_reminders
from app.utils.dates import now_in

LIST_LIMIT = 60
COMPLETABLE = ("medicine", "schedule", "medical_test")
# Written by the database when somebody asks for access or changes a schedule. Not worked out here.
WRITTEN_ELSEWHERE = ("access", "care-change")
ALL_SHARED = {"share_checkins": True, "share_medicines": True, "share_schedule": True}


async def gather_facts(db: Database, person_id: UUID, sharing: dict[str, Any] = ALL_SHARED) -> Facts:
    profile = await fetch_profile(db, person_id)
    now = now_in(profile["timezone"])
    today, yesterday, tomorrow = (now.date() + timedelta(days=n) for n in (0, -1, 1))

    async def checkin_part() -> dict[str, Any]:
        rows, open_alerts = await asyncio.gather(
            db.table("daily_checkins")
            .select("checkin_date,status")
            .eq("user_id", str(person_id))
            .gte("checkin_date", yesterday.isoformat())
            .execute(),
            alerts.list_alerts(db, person_id),
        )
        days = {date.fromisoformat(r["checkin_date"]): r["status"] for r in rows.data}
        return {"checkins": days, "alerts": open_alerts}

    async def medicine_part() -> dict[str, Any]:
        first, second = await asyncio.gather(
            medications.get_checklist(db, person_id, today, today),
            medications.get_checklist(db, person_id, yesterday, today),
        )
        return {"medicines_today": first, "medicines_yesterday": second}

    async def schedule_part() -> dict[str, Any]:
        items, statuses, tests = await asyncio.gather(
            schedule_items.list(db, person_id),
            schedules.fetch_statuses(db, person_id, today, today),
            medical_tests.list_tests(db, person_id, today),
        )
        return {
            "today_items": schedules.on_day(items, today, statuses),
            "tomorrow_items": schedules.on_day(items, tomorrow),
            "tests": tests,
        }

    parts = await asyncio.gather(
        *(
            part()
            for shared, part in (
                ("share_checkins", checkin_part),
                ("share_medicines", medicine_part),
                ("share_schedule", schedule_part),
            )
            if sharing[shared]
        )
    )
    known = {key: value for part in parts for key, value in part.items()}
    return Facts(person_id=person_id, name=profile["full_name"], now=now, joined=joined_on(profile), **known)


async def sync(db: Database, user_id: UUID) -> NotificationsOut:
    """Bring this account's reminders up to date, then list them. Safe to call as often as needed."""
    profile, links = await asyncio.gather(fetch_profile(db, user_id), caregivers.links_of(db, user_id))

    async def for_self() -> list[dict[str, Any]]:
        if profile["role"] == "caregiver":
            return []
        return [_row(r, user_id) for r in own_reminders(await gather_facts(db, user_id))]

    async def for_person(link: dict[str, Any]) -> list[dict[str, Any]]:
        person_id = UUID(link["user_id"])
        facts = await gather_facts(db, person_id, link)
        return [_row(r, user_id, person_id) for r in caregiver_reminders(facts)]

    found = await asyncio.gather(for_self(), *(for_person(link) for link in links))
    wanted = {row["dedupe_key"]: row for rows in found for row in rows}
    await _save(db, user_id, wanted, now_in(profile["timezone"]).date())
    return await list_notifications(db, user_id)


def _row(r: Reminder, user_id: UUID, person_id: UUID | None = None) -> dict[str, Any]:
    ids = {name: str(getattr(r, name)) if getattr(r, name) else None for name in RELATED}
    return {
        "user_id": str(user_id),
        "subject_user_id": str(person_id) if person_id else None,
        "dedupe_key": r.key,
        "kind": r.kind,
        "title": r.title,
        "body": r.body,
        "link": r.link,
        "status": r.status,
        "due_on": r.due_on.isoformat() if r.due_on else None,
        "expires_on": r.expires_on.isoformat() if r.expires_on else None,
        "time_slot": r.time_slot,
        **ids,
    }


RELATED = ("schedule_id", "medical_test_id", "alert_id")


def plan_changes(
    saved: list[dict[str, Any]], wanted: dict[str, dict[str, Any]], today: date
) -> tuple[list[dict[str, Any]], dict[str, list[str]]]:
    """Compare what is saved with what applies now: (rows to add, ids to move to each status)."""
    known = {row["dedupe_key"]: row for row in saved}
    moves: dict[str, list[str]] = {"active": [], "done": [], "expired": []}
    for key, row in known.items():
        if key in wanted:
            # For example a medicine that was marked by mistake and then undone.
            if row["status"] == "done" and wanted[key]["status"] == "active":
                moves["active"].append(row["id"])
        elif row["status"] in ("active", "info") and not key.startswith(WRITTEN_ELSEWHERE):
            over = row["expires_on"] is not None and row["expires_on"] < today.isoformat()
            moves["done" if row["status"] == "active" and not over else "expired"].append(row["id"])
    return [row for key, row in wanted.items() if key not in known], moves


async def _save(db: Database, user_id: UUID, wanted: dict[str, dict[str, Any]], today: date) -> None:
    query = db.table("notifications").select("id,dedupe_key,status,expires_on").eq("user_id", str(user_id))
    still_open = query.in_("status", ["active", "info"]).execute()
    if wanted:
        again = db.table("notifications").select("id,dedupe_key,status,expires_on").eq("user_id", str(user_id))
        open_rows, same_key = await asyncio.gather(still_open, again.in_("dedupe_key", list(wanted)).execute())
        saved = list({r["id"]: r for r in open_rows.data + same_key.data}.values())
    else:
        saved = (await still_open).data

    new, moves = plan_changes(saved, wanted, today)
    if new:
        table = db.table("notifications")
        await table.upsert(new, on_conflict="user_id,dedupe_key", ignore_duplicates=True).execute()
    now = datetime.now(UTC).isoformat()
    for status, ids in moves.items():
        if ids:
            values = {"status": status, "completed_at": None if status == "active" else now}
            await db.table("notifications").update(values).eq("user_id", str(user_id)).in_("id", ids).execute()


def to_out(row: dict[str, Any]) -> NotificationOut:
    own = row["subject_user_id"] is None
    return NotificationOut(**row, can_complete=own and row["status"] == "active" and row["kind"] in COMPLETABLE)


async def list_notifications(db: Database, user_id: UUID) -> NotificationsOut:
    rows = (
        await db.table("notifications")
        .select("*")
        .eq("user_id", str(user_id))
        .order("created_at", desc=True)
        .order("id")
        .limit(LIST_LIMIT)
        .execute()
    ).data
    items = [to_out(r) for r in rows]
    unread = sum(i.read_at is None and i.status in ("active", "info") for i in items)
    return NotificationsOut(unread=unread, items=items)


async def mark_read(db: Database, user_id: UUID, ids: list[UUID] | None) -> NotificationsOut:
    query = db.table("notifications").update({"read_at": datetime.now(UTC).isoformat()}).eq("user_id", str(user_id))
    query = query.is_("read_at", "null")
    if ids is not None:
        query = query.in_("id", [str(i) for i in ids])
    await query.execute()
    return await list_notifications(db, user_id)


async def complete(db: Database, user_id: UUID, notification_id: UUID) -> NotificationsOut:
    """Record the thing the reminder is about, exactly as if it had been marked on its own page."""
    query = db.table("notifications").select("*").eq("id", str(notification_id)).eq("user_id", str(user_id))
    rows = (await query.execute()).data
    if not rows:
        raise NotFound("We could not find that reminder.")
    item, today = to_out(rows[0]), await today_for(db, user_id)
    if not item.can_complete:
        raise Invalid("This reminder cannot be marked as done here.")

    if item.kind == "medicine":
        checklist = await medications.get_checklist(db, user_id, item.due_on, today)
        for dose in checklist.doses:
            if dose.time_slot == item.time_slot and dose.status is None:
                await medications.record_dose(
                    db, user_id, dose.medication_id, item.due_on, item.time_slot, "taken", today
                )
    elif item.kind == "schedule":
        await schedules.set_day_status(db, user_id, item.schedule_id, item.due_on, "done", today)
    else:
        await medical_tests.complete(db, user_id, item.medical_test_id, MedicalTestDone(completed_on=today), today)

    now = datetime.now(UTC).isoformat()
    values = {"status": "done", "completed_at": now, "read_at": now}
    await db.table("notifications").update(values).eq("id", str(notification_id)).execute()
    return await list_notifications(db, user_id)
