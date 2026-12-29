from datetime import date, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.deps import DbDep, TodayDep, UserDep
from app.schemas.exercises import ExerciseLibraryOut, ExerciseLogIn, ExerciseLogOut
from app.services import exercises as service

router = APIRouter(prefix="/exercises", tags=["Exercises"])


@router.get("", response_model=ExerciseLibraryOut)
async def get_library(user: UserDep, db: DbDep, today: TodayDep):
    """The exercise library with today's record and this week's count for each exercise."""
    return await service.get_library(db, user.id, today)


@router.get("/logs", response_model=list[ExerciseLogOut])
async def list_logs(
    user: UserDep,
    db: DbDep,
    today: TodayDep,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
):
    end = end or today
    return await service.list_logs(db, user.id, start or end - timedelta(days=30), end)


@router.put("/{exercise_id}/logs/{day}", response_model=ExerciseLogOut)
async def save_log(exercise_id: UUID, day: date, item: ExerciseLogIn, user: UserDep, db: DbDep, today: TodayDep):
    """One record per exercise per day. Saving again replaces it."""
    return await service.save_log(db, user.id, exercise_id, day, item, today)


@router.delete("/{exercise_id}/logs/{day}", status_code=204)
async def delete_log(exercise_id: UUID, day: date, user: UserDep, db: DbDep, today: TodayDep):
    await service.delete_log(db, user.id, exercise_id, day, today)
