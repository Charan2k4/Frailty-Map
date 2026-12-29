from fastapi import APIRouter

from app.api.deps import DbDep, UserDep
from app.schemas.analytics import HomeOut, Period, TrendsOut
from app.services import dashboard

router = APIRouter(prefix="/analytics", tags=["Health analytics"])


@router.get("/home", response_model=HomeOut)
async def get_home(user: UserDep, db: DbDep):
    return await dashboard.get_home(db, user.id)


@router.get("/trends", response_model=TrendsOut)
async def get_trends(user: UserDep, db: DbDep, period: Period = "week"):
    """Charts and summaries for a period, compared with the same length of time before it."""
    return await dashboard.get_trends(db, user.id, period)
