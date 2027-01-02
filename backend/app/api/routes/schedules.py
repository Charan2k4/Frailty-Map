from datetime import date
from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbDep, TodayDep, UserDep
from app.schemas.schedules import DayStatusIn, PlanOut, ScheduleIn, ScheduleOut
from app.services import schedules as service
from app.services.owned_records import schedules

router = APIRouter(prefix="/schedules", tags=["Schedule"])


@router.get("", response_model=list[ScheduleOut])
async def list_schedules(user: UserDep, db: DbDep, today: TodayDep):
    """Items that still have a date to come, soonest first."""
    return await service.list_current(db, user.id, today)


@router.get("/plan", response_model=PlanOut)
async def get_plan(user: UserDep, db: DbDep):
    """Today's items and medicines, what is coming up, what was missed, and medical tests."""
    return await service.get_plan(db, user.id)


@router.post("", response_model=ScheduleOut, status_code=201)
async def add_schedule(item: ScheduleIn, user: UserDep, db: DbDep, today: TodayDep):
    return service.to_out(await schedules.create(db, user.id, item), today)


@router.put("/{item_id}", response_model=ScheduleOut)
async def update_schedule(item_id: UUID, item: ScheduleIn, user: UserDep, db: DbDep, today: TodayDep):
    return service.to_out(await schedules.replace(db, user.id, item_id, item), today)


@router.delete("/{item_id}", status_code=204)
async def delete_schedule(item_id: UUID, user: UserDep, db: DbDep):
    await schedules.delete(db, user.id, item_id)


@router.put("/{item_id}/days/{day}", response_model=PlanOut)
async def mark_day(item_id: UUID, day: date, item: DayStatusIn, user: UserDep, db: DbDep, today: TodayDep):
    """Mark an item done or skipped on one of the days it falls on."""
    await service.set_day_status(db, user.id, item_id, day, item.status, today)
    return await service.get_plan(db, user.id)


@router.delete("/{item_id}/days/{day}", response_model=PlanOut)
async def clear_day(item_id: UUID, day: date, user: UserDep, db: DbDep, today: TodayDep):
    """Undo: remove what was recorded for one day."""
    await service.set_day_status(db, user.id, item_id, day, None, today)
    return await service.get_plan(db, user.id)
