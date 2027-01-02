from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DbDep, TodayDep, UserDep
from app.schemas.schedules import MedicalTestDone, MedicalTestIn, MedicalTestOut
from app.services import medical_tests as service
from app.services.owned_records import medical_tests

router = APIRouter(prefix="/medical-tests", tags=["Medical tests"])


@router.get("", response_model=list[MedicalTestOut])
async def list_tests(user: UserDep, db: DbDep, today: TodayDep):
    """Overdue first, then due soon, upcoming, without a date, and completed."""
    return await service.list_tests(db, user.id, today)


@router.post("", response_model=MedicalTestOut, status_code=201)
async def add_test(item: MedicalTestIn, user: UserDep, db: DbDep, today: TodayDep):
    return await service.add(db, user.id, item, today)


@router.put("/{test_id}", response_model=MedicalTestOut)
async def update_test(test_id: UUID, item: MedicalTestIn, user: UserDep, db: DbDep, today: TodayDep):
    return await service.replace(db, user.id, test_id, item, today)


@router.post("/{test_id}/complete", response_model=MedicalTestOut)
async def complete_test(test_id: UUID, item: MedicalTestDone, user: UserDep, db: DbDep, today: TodayDep):
    """Record that it was done, and the next date if the doctor gave one."""
    return await service.complete(db, user.id, test_id, item, today)


@router.delete("/{test_id}", status_code=204)
async def delete_test(test_id: UUID, user: UserDep, db: DbDep):
    await medical_tests.delete(db, user.id, test_id)
