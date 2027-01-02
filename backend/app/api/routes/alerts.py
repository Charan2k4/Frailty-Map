from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbDep, UserDep
from app.schemas.alerts import AlertReview, HealthAlertOut
from app.services import alerts as service

router = APIRouter(prefix="/alerts", tags=["Needs attention"])


@router.get("", response_model=list[HealthAlertOut])
async def list_alerts(user: UserDep, db: DbDep, include_resolved: bool = False):
    """Open and acknowledged items, or the whole history. GET /analytics/trends checks for new ones."""
    return await service.list_alerts(db, user.id, include_resolved)


@router.post("/{alert_id}/review", response_model=HealthAlertOut)
async def review_alert(alert_id: UUID, item: AlertReview, user: UserDep, db: DbDep):
    return await service.review(db, user.id, alert_id, item)
