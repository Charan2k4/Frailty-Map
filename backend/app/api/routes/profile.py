from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbDep, UserDep
from app.schemas.profile import ContactIn, ContactOut, ProfileOut, ProfileUpdate
from app.services import profiles
from app.services.owned_records import emergency_contacts

router = APIRouter(prefix="/profile", tags=["Profile"])


@router.get("", response_model=ProfileOut)
async def get_profile(user: UserDep, db: DbDep):
    return await profiles.get_profile(db, user)


@router.patch("", response_model=ProfileOut)
async def update_profile(changes: ProfileUpdate, user: UserDep, db: DbDep):
    return await profiles.update_profile(db, user, changes)


@router.get("/emergency-contacts", response_model=list[ContactOut])
async def list_contacts(user: UserDep, db: DbDep):
    return await emergency_contacts.list(db, user.id)


@router.post("/emergency-contacts", response_model=ContactOut, status_code=201)
async def add_contact(item: ContactIn, user: UserDep, db: DbDep):
    return await emergency_contacts.create(db, user.id, item)


@router.put("/emergency-contacts/{item_id}", response_model=ContactOut)
async def update_contact(item_id: UUID, item: ContactIn, user: UserDep, db: DbDep):
    return await emergency_contacts.replace(db, user.id, item_id, item)


@router.delete("/emergency-contacts/{item_id}", status_code=204)
async def delete_contact(item_id: UUID, user: UserDep, db: DbDep):
    await emergency_contacts.delete(db, user.id, item_id)
