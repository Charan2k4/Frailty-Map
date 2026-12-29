from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbDep, TodayDep, UserDep
from app.schemas.schedules import ScheduleIn, ScheduleOut
from app.services.owned_records import schedules
from app.services.schedules import list_upcoming, to_out

router = APIRouter(prefix="/schedules", tags=["Schedule"])


@router.get("", response_model=list[ScheduleOut])
async def list_schedules(user: UserDep, db: DbDep, today: TodayDep):
    """Items that still have a date to come, soonest first."""
    return await list_upcoming(db, user.id, today)


@router.post("", response_model=ScheduleOut, status_code=201)
async def add_schedule(item: ScheduleIn, user: UserDep, db: DbDep, today: TodayDep):
    return to_out(await schedules.create(db, user.id, item), today)


@router.put("/{item_id}", response_model=ScheduleOut)
async def update_schedule(item_id: UUID, item: ScheduleIn, user: UserDep, db: DbDep, today: TodayDep):
    return to_out(await schedules.replace(db, user.id, item_id, item), today)


@router.delete("/{item_id}", status_code=204)
async def delete_schedule(item_id: UUID, user: UserDep, db: DbDep):
    await schedules.delete(db, user.id, item_id)
