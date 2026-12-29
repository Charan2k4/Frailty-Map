from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import DbDep, TodayDep, UserDep
from app.schemas.checkins import CheckinDay, CheckinOut, CheckinSave, QuestionnaireOut
from app.services import checkins as service
from app.services.questionnaire import load_questionnaire

router = APIRouter(tags=["Daily check-ins"])


@router.get("/questionnaire", response_model=QuestionnaireOut)
async def get_questionnaire(db: DbDep):
    return await load_questionnaire(db)


@router.get("/checkins", response_model=list[CheckinDay])
async def list_checkins(
    user: UserDep,
    db: DbDep,
    today: TodayDep,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
):
    """Days that have a check-in (the last 31 days unless dates are given)."""
    end = end or today
    return await service.list_checkins(db, user.id, start or end - timedelta(days=30), end)


@router.get("/checkins/today", response_model=CheckinOut)
async def get_todays_checkin(user: UserDep, db: DbDep, today: TodayDep):
    return await service.get_checkin(db, user.id, today, today)


@router.get("/checkins/{day}", response_model=CheckinOut)
async def get_checkin(day: date, user: UserDep, db: DbDep, today: TodayDep):
    """One day's answers. A day with no check-in returns status "not_started"."""
    return await service.get_checkin(db, user.id, day, today)


@router.patch("/checkins/{day}", response_model=CheckinOut)
async def save_answers(day: date, item: CheckinSave, user: UserDep, db: DbDep, today: TodayDep):
    """Save some answers and carry on later. Saving the same day again updates it."""
    return await service.save_checkin(db, user.id, day, today, item.answers)


@router.post("/checkins/{day}/submit", response_model=CheckinOut)
async def submit_checkin(day: date, item: CheckinSave, user: UserDep, db: DbDep, today: TodayDep):
    """Save any remaining answers and mark the day complete. Safe to send twice."""
    return await service.save_checkin(db, user.id, day, today, item.answers, submit=True)
