from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbDep, UserDep
from app.schemas.care import CaregiversOut, NewInvitationOut, Sharing
from app.services import caregivers as service

router = APIRouter(prefix="/caregivers", tags=["My caregivers"])


@router.get("", response_model=CaregiversOut)
async def list_caregivers(user: UserDep, db: DbDep):
    """Who can see your records, who is asking to, and whether a code is waiting to be used."""
    return await service.list_caregivers(db, user.id)


@router.post("/invitations", response_model=NewInvitationOut, status_code=201)
async def create_invitation(db: DbDep):
    """A new code: works once, for 48 hours. Any earlier unused code stops working."""
    return await service.create_invitation(db)


@router.delete("/invitations", status_code=204)
async def cancel_invitation(db: DbDep):
    await service.cancel_invitation(db)


@router.post("/requests/{request_id}/approve", response_model=CaregiversOut)
async def approve_request(request_id: UUID, sharing: Sharing, user: UserDep, db: DbDep):
    await service.decide(db, request_id, sharing)
    return await service.list_caregivers(db, user.id)


@router.post("/requests/{request_id}/reject", response_model=CaregiversOut)
async def reject_request(request_id: UUID, user: UserDep, db: DbDep):
    await service.decide(db, request_id, None)
    return await service.list_caregivers(db, user.id)


@router.put("/{link_id}/sharing", response_model=CaregiversOut)
async def change_sharing(link_id: UUID, sharing: Sharing, user: UserDep, db: DbDep):
    await service.change_sharing(db, user.id, link_id, sharing)
    return await service.list_caregivers(db, user.id)


@router.delete("/{link_id}", status_code=204)
async def end_access(link_id: UUID, db: DbDep):
    """Takes effect immediately."""
    await service.end_access(db, link_id)
