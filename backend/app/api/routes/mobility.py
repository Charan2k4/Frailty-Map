from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import DbDep, TodayDep, UserDep
from app.schemas.checkins import MobilityRecord
from app.services import checkins as service

router = APIRouter(prefix="/mobility", tags=["Mobility"])


@router.get("/assessments", response_model=list[MobilityRecord])
async def list_assessments(
    user: UserDep,
    db: DbDep,
    today: TodayDep,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
):
    """Dated mobility records, one per day (the last 31 days unless dates are given)."""
    end = end or today
    return await service.list_mobility(db, user.id, start or end - timedelta(days=30), end)
