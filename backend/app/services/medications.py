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
    weekdays_for,
)
from app.services.edit_window import is_editable, require_editable


def active_on(medicine: dict[str, Any], day: date) -> bool:
    """Works on database rows, whose dates are ISO strings."""
    end = medicine["end_date"]
    return medicine["start_date"] <= day.isoformat() and (end is None or day.isoformat() <= end)


def is_due(medicine: dict[str, Any], day: date) -> bool:
    """On the list that day, and one of the days it is taken."""
    if not active_on(medicine, day):
        return False
    if medicine["frequency"] == "weekdays":
        return day.isoweekday() in medicine["weekdays"]
    if medicine["frequency"] == "alternate_days":
        first = date.fromisoformat(medicine["cycle_start"] or medicine["start_date"])
        return (day - first).days % 2 == 0
    return True


def to_out(medicine: dict[str, Any], today: date) -> MedicationOut:
    ended = medicine["end_date"] is not None and medicine["end_date"] < today.isoformat()
    status = "stopped" if ended else "upcoming" if medicine["start_date"] > today.isoformat() else "active"
    return MedicationOut(**medicine, status=status)


def build_checklist(
    medicines: Iterable[dict[str, Any]], logs: Iterable[dict[str, Any]], day: date, today: date
) -> ChecklistOut:
    recorded = {(log["medication_id"], log["time_slot"]): log["status"] for log in logs}
    due = [m for m in medicines if is_due(m, day)]
    doses = [
        DoseOut(
            medication_id=m["id"],
            name=m["name"],
            dosage=m["dosage"],
            instructions=m["instructions"],
            time_slot=slot,
            reminder_time=m["reminder_times"].get(slot),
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


async def list_medications(db: Database, user_id: UUID, today: date, stopped: bool = False) -> list[MedicationOut]:
    """Medicines being taken or starting soon, or the ones that were stopped."""
    query = db.table("medications").select("*").eq("user_id", str(user_id))
    if stopped:
        # A row replaced by a newer one is the same medicine with an older timetable.
        query = query.lt("end_date", today.isoformat()).is_("replaced_by", "null").order("end_date", desc=True)
    else:
        query = query.or_(f"end_date.is.null,end_date.gte.{today.isoformat()}").order("created_at")
    return [to_out(m, today) for m in (await query.order("id").execute()).data]


async def _get(db: Database, user_id: UUID, medication_id: UUID) -> dict[str, Any]:
    query = db.table("medications").select("*").eq("id", str(medication_id)).eq("user_id", str(user_id))
    rows = (await query.execute()).data
    if not rows:
        raise NotFound("We could not find that medicine.")
    return rows[0]


async def _get_current(db: Database, user_id: UUID, medication_id: UUID, today: date) -> dict[str, Any]:
    medicine = await _get(db, user_id, medication_id)
    if to_out(medicine, today).status == "stopped":
        raise NotFound("That medicine has been stopped.")
    return medicine


async def add_medication(db: Database, user_id: UUID, item: MedicationIn, today: date) -> MedicationOut:
    start = item.start_date or today
    if start < today:
        raise Invalid("The first day cannot be in the past.")
    _check_end(start, item.end_date)
    values = {
        **item.model_dump(mode="json"),
        "id": str(uuid4()),  # chosen here so that adding is safe to repeat
        "user_id": str(user_id),
        "start_date": start.isoformat(),
    }
    return to_out((await db.table("medications").upsert(values, on_conflict="id").execute()).data[0], today)


def _check_end(first: date, end: date | None) -> None:
    if end and end < first:
        raise Invalid("The last day cannot be before the first day.")


async def update_medication(
    db: Database, user_id: UUID, medication_id: UUID, changes: MedicationUpdate, today: date
) -> MedicationOut:
    values = changes.model_dump(mode="json", exclude_unset=True)
    current = await _get_current(db, user_id, medication_id, today)
    for field in ("name", "times", "reminder_times", "frequency", "weekdays"):
        if field in values and values[field] is None:
            raise Invalid("Some of the details are missing. Please check and try again.")
    if "end_date" in values:
        _check_end(max(today, date.fromisoformat(current["start_date"])), changes.end_date)

    timetable = {field: values.pop(field, current[field]) for field in ("times", "frequency", "weekdays")}
    try:
        timetable["weekdays"] = weekdays_for(timetable["frequency"], timetable["weekdays"])
    except ValueError as exc:
        raise Invalid(f"{exc}.") from exc

    if values:
        await db.table("medications").update(values).eq("id", current["id"]).execute()
    current_id = current["id"]
    if any(timetable[field] != current[field] for field in timetable):
        params = {f"p_{field}": value for field, value in timetable.items()}
        params |= {"p_medication_id": current_id, "p_effective_date": today.isoformat()}
        current_id = (await db.rpc("change_medication_schedule", params).execute()).data
    return to_out(await _get_current(db, user_id, current_id, today), today)


async def stop_medication(db: Database, user_id: UUID, medication_id: UUID, today: date) -> None:
    """Take a medicine off the list from today. Earlier days keep their records."""
    current = await _get_current(db, user_id, medication_id, today)
    if current["start_date"] >= today.isoformat():
        query = db.table("medications").delete()
    else:
        query = db.table("medications").update({"end_date": (today - timedelta(days=1)).isoformat()})
    await query.eq("id", current["id"]).execute()


async def restart_medication(db: Database, user_id: UUID, medication_id: UUID, today: date) -> MedicationOut:
    """Start a stopped medicine again from today. The days in between stay empty."""
    old = await _get(db, user_id, medication_id)
    if to_out(old, today).status != "stopped" or old["replaced_by"]:
        raise Invalid("That medicine is already on your list.")
    copied = ("user_id", "name", "dosage", "instructions", "times", "reminder_times", "frequency", "weekdays")
    values = {**{k: old[k] for k in copied}, "id": str(uuid4()), "start_date": today.isoformat()}
    new = (await db.table("medications").upsert(values, on_conflict="id").execute()).data[0]
    await db.table("medications").update({"replaced_by": new["id"]}).eq("id", old["id"]).execute()
    return to_out(new, today)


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
    medicine = await _get(db, user_id, medication_id)
    if not is_due(medicine, day) or slot not in medicine["times"]:
        raise Invalid("That medicine is not due then.")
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
