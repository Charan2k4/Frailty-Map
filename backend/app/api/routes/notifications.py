from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbDep, UserDep
from app.schemas.notifications import NotificationsOut, ReadIn
from app.services import notifications as service

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=NotificationsOut)
async def list_notifications(user: UserDep, db: DbDep):
    return await service.list_notifications(db, user.id)


@router.post("/sync", response_model=NotificationsOut)
async def sync_notifications(user: UserDep, db: DbDep):
    """Work out which reminders apply now, save new ones, close finished ones, and list them."""
    return await service.sync(db, user.id)


@router.post("/read", response_model=NotificationsOut)
async def mark_read(item: ReadIn, user: UserDep, db: DbDep):
    return await service.mark_read(db, user.id, item.ids)


@router.post("/{notification_id}/done", response_model=NotificationsOut)
async def mark_done(notification_id: UUID, user: UserDep, db: DbDep):
    """Records the medicines as taken, the item as done, or the test as completed today."""
    return await service.complete(db, user.id, notification_id)
