from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbDep, UserDep
from app.schemas.profile import ConditionIn, ConditionOut, HistoryIn, HistoryOut
from app.services.owned_records import medical_conditions, medical_history

router = APIRouter(prefix="/medical", tags=["Medical history"])


@router.get("/conditions", response_model=list[ConditionOut])
async def list_conditions(user: UserDep, db: DbDep):
    return await medical_conditions.list(db, user.id)


@router.post("/conditions", response_model=ConditionOut, status_code=201)
async def add_condition(item: ConditionIn, user: UserDep, db: DbDep):
    return await medical_conditions.create(db, user.id, item)


@router.put("/conditions/{item_id}", response_model=ConditionOut)
async def update_condition(item_id: UUID, item: ConditionIn, user: UserDep, db: DbDep):
    return await medical_conditions.replace(db, user.id, item_id, item)


@router.delete("/conditions/{item_id}", status_code=204)
async def delete_condition(item_id: UUID, user: UserDep, db: DbDep):
    await medical_conditions.delete(db, user.id, item_id)


@router.get("/history", response_model=list[HistoryOut])
async def list_history(user: UserDep, db: DbDep):
    return await medical_history.list(db, user.id)


@router.post("/history", response_model=HistoryOut, status_code=201)
async def add_history(item: HistoryIn, user: UserDep, db: DbDep):
    return await medical_history.create(db, user.id, item)


@router.put("/history/{item_id}", response_model=HistoryOut)
async def update_history(item_id: UUID, item: HistoryIn, user: UserDep, db: DbDep):
    return await medical_history.replace(db, user.id, item_id, item)


@router.delete("/history/{item_id}", status_code=204)
async def delete_history(item_id: UUID, user: UserDep, db: DbDep):
    await medical_history.delete(db, user.id, item_id)
