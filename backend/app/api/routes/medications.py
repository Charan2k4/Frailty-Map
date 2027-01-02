from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.deps import DbDep, TodayDep, UserDep
from app.schemas.common import TimeSlot
from app.schemas.medications import ChecklistOut, DoseIn, MedicationIn, MedicationOut, MedicationUpdate
from app.services import medications as service

router = APIRouter(prefix="/medications", tags=["Medicines"])


@router.get("", response_model=list[MedicationOut])
async def list_medications(user: UserDep, db: DbDep, today: TodayDep, stopped: bool = False):
    """Medicines being taken or starting soon. With stopped=true, the ones that were stopped."""
    return await service.list_medications(db, user.id, today, stopped)


@router.post("", response_model=MedicationOut, status_code=201)
async def add_medication(item: MedicationIn, user: UserDep, db: DbDep, today: TodayDep):
    return await service.add_medication(db, user.id, item, today)


@router.get("/checklist", response_model=ChecklistOut)
async def get_checklist(
    user: UserDep, db: DbDep, today: TodayDep, day: Annotated[date | None, Query(alias="date")] = None
):
    """Doses due on a day (today unless a date is given) and what was recorded for each."""
    return await service.get_checklist(db, user.id, day or today, today)


@router.patch("/{medication_id}", response_model=MedicationOut)
async def update_medication(medication_id: UUID, changes: MedicationUpdate, user: UserDep, db: DbDep, today: TodayDep):
    """New times or days apply from today. Earlier days keep what they had."""
    return await service.update_medication(db, user.id, medication_id, changes, today)


@router.delete("/{medication_id}", status_code=204)
async def stop_medication(medication_id: UUID, user: UserDep, db: DbDep, today: TodayDep):
    """Take a medicine off the list from today. Past records are kept."""
    await service.stop_medication(db, user.id, medication_id, today)


@router.post("/{medication_id}/restart", response_model=MedicationOut, status_code=201)
async def restart_medication(medication_id: UUID, user: UserDep, db: DbDep, today: TodayDep):
    """Put a stopped medicine back on the list from today."""
    return await service.restart_medication(db, user.id, medication_id, today)


@router.put("/{medication_id}/doses/{day}/{time_slot}", response_model=ChecklistOut)
async def record_dose(
    medication_id: UUID,
    day: date,
    time_slot: TimeSlot,
    item: DoseIn,
    user: UserDep,
    db: DbDep,
    today: TodayDep,
):
    return await service.record_dose(db, user.id, medication_id, day, time_slot, item.status, today)


@router.delete("/{medication_id}/doses/{day}/{time_slot}", response_model=ChecklistOut)
async def clear_dose(medication_id: UUID, day: date, time_slot: TimeSlot, user: UserDep, db: DbDep, today: TodayDep):
    """Undo: remove what was recorded for one dose."""
    return await service.clear_dose(db, user.id, medication_id, day, time_slot, today)
