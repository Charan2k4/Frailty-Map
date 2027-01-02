"""The caregiver's view. Every route checks the link to the person again, on every request."""

from datetime import date, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.api.deps import CaredFor, DbDep, UserDep, cared_for
from app.schemas.alerts import AlertReview, HealthAlertOut
from app.schemas.analytics import Period, TrendsOut
from app.schemas.care import (
    AccessRequestIn,
    CareDayOut,
    CareOverviewOut,
    CarePeopleOut,
    MedicalDetailsOut,
)
from app.schemas.checkins import CheckinDay
from app.schemas.medications import MedicationOut
from app.schemas.schedules import (
    MedicalTestDone,
    MedicalTestIn,
    MedicalTestOut,
    PlanOut,
    ScheduleIn,
    ScheduleOut,
)
from app.services import alerts, care, caregivers, checkins, dashboard, medical_tests, medications, schedules
from app.services import owned_records as records

router = APIRouter(prefix="/care", tags=["Caregiver view"])

Anyone = Annotated[CaredFor, Depends(cared_for())]
Checkins = Annotated[CaredFor, Depends(cared_for("share_checkins"))]
Medicines = Annotated[CaredFor, Depends(cared_for("share_medicines"))]
Schedule = Annotated[CaredFor, Depends(cared_for("share_schedule"))]
Manage = Annotated[CaredFor, Depends(cared_for("can_manage_schedule"))]
Medical = Annotated[CaredFor, Depends(cared_for("share_medical"))]


@router.get("/people", response_model=CarePeopleOut)
async def list_people(user: UserDep, db: DbDep):
    return await care.list_people(db, user.id)


@router.post("/requests", response_model=CarePeopleOut, status_code=201)
async def ask_for_access(item: AccessRequestIn, user: UserDep, db: DbDep):
    """Enter an invitation code. This only asks: nothing is visible until the person approves."""
    await caregivers.request_access(db, item)
    return await care.list_people(db, user.id)


@router.delete("/requests/{request_id}", status_code=204)
async def withdraw_request(request_id: UUID, db: DbDep):
    await caregivers.withdraw_request(db, request_id)


@router.delete("/people/{person_id}", status_code=204)
async def stop_caring(person: Anyone, db: DbDep):
    """Give up access to this person."""
    await caregivers.end_access(db, person.link["id"])


@router.get("/people/{person_id}/overview", response_model=CareOverviewOut)
async def get_overview(person: Anyone, db: DbDep):
    return await care.get_overview(db, person.link)


@router.get("/people/{person_id}/trends", response_model=TrendsOut)
async def get_trends(person: Checkins, db: DbDep, period: Period = "week"):
    return await dashboard.get_trends(db, person.id, period)


@router.get("/people/{person_id}/checkins", response_model=list[CheckinDay])
async def list_checkins(
    person: Checkins,
    db: DbDep,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
):
    end = end or person.today
    return await checkins.list_checkins(db, person.id, start or end - timedelta(days=30), end)


@router.get("/people/{person_id}/days/{day}", response_model=CareDayOut)
async def get_day(day: date, person: Checkins, db: DbDep):
    """Answers, exercises and medicines recorded on one day. There is no way to change them here."""
    return await care.get_day(db, person.link, day, person.today)


@router.get("/people/{person_id}/medications", response_model=list[MedicationOut])
async def list_medications(person: Medicines, db: DbDep):
    return await medications.list_medications(db, person.id, person.today)


@router.get("/people/{person_id}/medical", response_model=MedicalDetailsOut)
async def get_medical_details(person: Medical, db: DbDep):
    return await care.get_medical_details(db, person.id)


@router.get("/people/{person_id}/alerts", response_model=list[HealthAlertOut])
async def list_alerts(person: Checkins, db: DbDep, include_resolved: bool = False):
    return await alerts.list_alerts(db, person.id, include_resolved)


@router.post("/people/{person_id}/alerts/{alert_id}/review", response_model=HealthAlertOut)
async def review_alert(alert_id: UUID, item: AlertReview, person: Checkins, db: DbDep):
    return await alerts.review(db, person.id, alert_id, item)


@router.get("/people/{person_id}/plan", response_model=PlanOut)
async def get_plan(person: Schedule, db: DbDep):
    plan = await schedules.get_plan(db, person.id)
    return plan if person.link["share_medicines"] else plan.model_copy(update={"medicines": None})


@router.get("/people/{person_id}/schedules", response_model=list[ScheduleOut])
async def list_schedules(person: Schedule, db: DbDep):
    return await schedules.list_current(db, person.id, person.today)


@router.post("/people/{person_id}/schedules", response_model=ScheduleOut, status_code=201)
async def add_schedule(item: ScheduleIn, person: Manage, db: DbDep):
    """The person is always told when a caregiver adds, changes or removes something."""
    return schedules.to_out(await records.schedules.create(db, person.id, item), person.today)


@router.put("/people/{person_id}/schedules/{item_id}", response_model=ScheduleOut)
async def update_schedule(item_id: UUID, item: ScheduleIn, person: Manage, db: DbDep):
    return schedules.to_out(await records.schedules.replace(db, person.id, item_id, item), person.today)


@router.delete("/people/{person_id}/schedules/{item_id}", status_code=204)
async def delete_schedule(item_id: UUID, person: Manage, db: DbDep):
    await records.schedules.delete(db, person.id, item_id)


@router.get("/people/{person_id}/medical-tests", response_model=list[MedicalTestOut])
async def list_tests(person: Schedule, db: DbDep):
    return await medical_tests.list_tests(db, person.id, person.today)


@router.post("/people/{person_id}/medical-tests", response_model=MedicalTestOut, status_code=201)
async def add_test(item: MedicalTestIn, person: Manage, db: DbDep):
    return await medical_tests.add(db, person.id, item, person.today)


@router.put("/people/{person_id}/medical-tests/{test_id}", response_model=MedicalTestOut)
async def update_test(test_id: UUID, item: MedicalTestIn, person: Manage, db: DbDep):
    return await medical_tests.replace(db, person.id, test_id, item, person.today)


@router.post("/people/{person_id}/medical-tests/{test_id}/complete", response_model=MedicalTestOut)
async def complete_test(test_id: UUID, item: MedicalTestDone, person: Manage, db: DbDep):
    return await medical_tests.complete(db, person.id, test_id, item, person.today)


@router.delete("/people/{person_id}/medical-tests/{test_id}", status_code=204)
async def delete_test(test_id: UUID, person: Manage, db: DbDep):
    await records.medical_tests.delete(db, person.id, test_id)
