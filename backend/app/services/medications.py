"""Medicines and the daily checklist."""

import asyncio
from collections.abc import Iterable
from datetime import date, timedelta
from typing import Any
from uuid import UUID, uuid4

from app.core.database import Database
from app.core.errors import Invalid, NotFound
from app.schemas.common import TIME_SLOTS, TimeSlot
from app.schemas.medications import (
    ChecklistOut,
    DoseOut,
    DoseStatus,
    MedicationIn,
    MedicationOut,
    MedicationUpdate,
)
from app.services.edit_window import is_editable, require_editable


def active_on(medicine: dict[str, Any], day: date) -> bool:
    """Works on database rows, whose dates are ISO strings."""
    end = medicine["end_date"]
    return medicine["start_date"] <= day.isoformat() and (end is None or day.isoformat() <= end)


def build_checklist(
    medicines: Iterable[dict[str, Any]], logs: Iterable[dict[str, Any]], day: date, today: date
) -> ChecklistOut:
    recorded = {(log["medication_id"], log["time_slot"]): log["status"] for log in logs}
    due = [m for m in medicines if active_on(m, day)]
    doses = [
        DoseOut(
            medication_id=m["id"],
            name=m["name"],
            dosage=m["dosage"],
            instructions=m["instructions"],
            time_slot=slot,
            status=recorded.get((m["id"], slot)),
        )
        for slot in TIME_SLOTS
        for m in due
        if slot in m["times"]
    ]
    return ChecklistOut(
        date=day,
        editable=is_editable(day, today),
        doses=doses,
        taken=sum(d.status == "taken" for d in doses),
        total=len(doses),
    )


async def _medicines_on(db: Database, user_id: UUID, day: date) -> list[dict[str, Any]]:
    return (
        await db.table("medications")
        .select("*")
        .eq("user_id", str(user_id))
        .lte("start_date", day.isoformat())
        .or_(f"end_date.is.null,end_date.gte.{day.isoformat()}")
        .order("created_at")
        .order("id")
        .execute()
    ).data


async def get_checklist(db: Database, user_id: UUID, day: date, today: date) -> ChecklistOut:
    logs = (
        db.table("medication_logs")
        .select("medication_id,time_slot,status")
        .eq("user_id", str(user_id))
        .eq("log_date", day.isoformat())
        .execute()
    )
    medicines, recorded = await asyncio.gather(_medicines_on(db, user_id, day), logs)
    return build_checklist(medicines, recorded.data, day, today)


async def list_medications(db: Database, user_id: UUID, today: date) -> list[MedicationOut]:
    return [MedicationOut(**m) for m in await _medicines_on(db, user_id, today)]


async def _get_active(db: Database, user_id: UUID, medication_id: UUID, day: date) -> dict[str, Any]:
    rows = (
        await db.table("medications").select("*").eq("id", str(medication_id)).eq("user_id", str(user_id)).execute()
    ).data
    if not rows or not active_on(rows[0], day):
        raise NotFound("That medicine is not on your list for this day.")
    return rows[0]


async def add_medication(db: Database, user_id: UUID, item: MedicationIn, today: date) -> MedicationOut:
    values = {
        **item.model_dump(mode="json"),
        "id": str(uuid4()),  # chosen here so that adding is safe to repeat
        "user_id": str(user_id),
        "start_date": today.isoformat(),
    }
    return MedicationOut(**(await db.table("medications").upsert(values, on_conflict="id").execute()).data[0])


async def update_medication(
    db: Database, user_id: UUID, medication_id: UUID, changes: MedicationUpdate, today: date
) -> MedicationOut:
    values = changes.model_dump(mode="json", exclude_unset=True)
    current = await _get_active(db, user_id, medication_id, today)
    times = values.pop("times", None)
    if values.get("name", current["name"]) is None:
        raise Invalid("Please enter the name of the medicine.")

    if values:
        await db.table("medications").update(values).eq("id", current["id"]).execute()
    current_id = current["id"]
    if times is not None and times != current["times"]:
        current_id = (
            await db.rpc(
                "change_medication_times",
                {"p_medication_id": current_id, "p_times": times, "p_effective_date": today.isoformat()},
            ).execute()
        ).data
    return MedicationOut(**await _get_active(db, user_id, current_id, today))


async def stop_medication(db: Database, user_id: UUID, medication_id: UUID, today: date) -> None:
    """Take a medicine off the list from today. Earlier days keep their records."""
    current = await _get_active(db, user_id, medication_id, today)
    if current["start_date"] >= today.isoformat():
        query = db.table("medications").delete()
    else:
        query = db.table("medications").update({"end_date": (today - timedelta(days=1)).isoformat()})
    await query.eq("id", current["id"]).execute()


async def record_dose(
    db: Database,
    user_id: UUID,
    medication_id: UUID,
    day: date,
    slot: TimeSlot,
    status: DoseStatus,
    today: date,
) -> ChecklistOut:
    require_editable(day, today)
    medicine = await _get_active(db, user_id, medication_id, day)
    if slot not in medicine["times"]:
        raise Invalid("That medicine is not due at this time of day.")
    await (
        db.table("medication_logs")
        .upsert(
            {
                "user_id": str(user_id),
                "medication_id": str(medication_id),
                "log_date": day.isoformat(),
                "time_slot": slot,
                "status": status,
            },
            on_conflict="medication_id,log_date,time_slot",
        )
        .execute()
    )
    return await get_checklist(db, user_id, day, today)


async def clear_dose(
    db: Database, user_id: UUID, medication_id: UUID, day: date, slot: TimeSlot, today: date
) -> ChecklistOut:
    require_editable(day, today)
    await (
        db.table("medication_logs")
        .delete()
        .eq("user_id", str(user_id))
        .eq("medication_id", str(medication_id))
        .eq("log_date", day.isoformat())
        .eq("time_slot", slot)
        .execute()
    )
    return await get_checklist(db, user_id, day, today)
