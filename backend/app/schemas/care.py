from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.schemas.alerts import HealthAlertOut
from app.schemas.analytics import HomeExercise, WeekProgress
from app.schemas.checkins import CheckinOut, CheckinProgress, CheckinStatus, RecordedAnswer
from app.schemas.common import InputModel, text
from app.schemas.exercises import ExerciseLogOut
from app.schemas.medications import ChecklistOut
from app.schemas.profile import ConditionOut, ContactOut, HistoryOut
from app.schemas.schedules import MedicalTestOut, Occurrence


class Sharing(InputModel):
    """What a caregiver may see. Reading only, except can_manage_schedule."""

    share_checkins: bool = Field(default=False, description="Check-ins, exercises, trends and needs attention")
    share_medicines: bool = False
    share_schedule: bool = Field(default=False, description="Schedule, appointments and medical tests")
    share_medical: bool = Field(default=False, description="Conditions, medical history and emergency contacts")
    can_manage_schedule: bool = Field(default=False, description="May add and change schedule items and tests")

    @model_validator(mode="after")
    def _managing_needs_seeing(self) -> "Sharing":
        if self.can_manage_schedule and not self.share_schedule:
            raise ValueError("Changing the schedule is only possible when the schedule is shared")
        return self


class SharingOut(Sharing):
    model_config = {"extra": "ignore"}


# --- The older adult's side -------------------------------------------------


class InvitationOut(BaseModel):
    expires_at: datetime


class NewInvitationOut(InvitationOut):
    code: str = Field(description="Shown once. Only a hash is stored.")


class AccessRequestOut(BaseModel):
    id: UUID
    caregiver_name: str
    caregiver_email: str | None
    relationship: str | None
    created_at: datetime


class CaregiverOut(BaseModel):
    id: UUID = Field(description="Id of the link, not of the person")
    caregiver_name: str
    caregiver_email: str | None
    relationship: str | None
    approved_at: datetime
    sharing: SharingOut


class CaregiversOut(BaseModel):
    invitation: InvitationOut | None = Field(description="A code that is still waiting to be used")
    requests: list[AccessRequestOut]
    caregivers: list[CaregiverOut]


# --- The caregiver's side ---------------------------------------------------


class AccessRequestIn(InputModel):
    code: text(40, 1)
    relationship: text(60) | None = None


class MyRequestOut(BaseModel):
    """Deliberately does not say who the code belongs to until they approve."""

    id: UUID
    status: Literal["pending", "approved", "rejected", "withdrawn"]
    created_at: datetime
    decided_at: datetime | None


class PersonOut(BaseModel):
    id: UUID
    full_name: str
    relationship: str | None
    phone: str | None
    age: int | None
    approved_at: datetime
    sharing: SharingOut
    today: date = Field(description="Today where the person lives")
    checkin_status: CheckinStatus | None = Field(description="Today's check-in. null when not shared")
    last_checkin: date | None
    days_since_checkin: int | None
    is_recent: bool = Field(description="False when the last check-in is too old to describe how they are now")
    attention_count: int


class CarePeopleOut(BaseModel):
    people: list[PersonOut]
    requests: list[MyRequestOut] = Field(description="Requests that are waiting or were refused recently")


PromptKind = Literal["checkin", "medicine", "help", "health", "company", "appointment", "test"]


class Prompt(BaseModel):
    """A supportive suggestion for the caregiver, taken from recorded entries only."""

    kind: PromptKind
    title: str
    detail: str


class CareOverviewOut(BaseModel):
    """null means "not shared with you", which is different from an empty list."""

    person: PersonOut
    prompts: list[Prompt]
    message: RecordedAnswer | None = Field(description="Latest message for the caregiver")
    message_date: date | None
    checkin_progress: CheckinProgress | None
    week: WeekProgress | None
    exercises: list[HomeExercise] | None
    medication: ChecklistOut | None
    schedule_today: list[Occurrence] | None
    upcoming_appointments: list[Occurrence] | None
    tests: list[MedicalTestOut] | None
    alerts: list[HealthAlertOut] | None


class DayExercise(ExerciseLogOut):
    name: str


class CareDayOut(BaseModel):
    """One day in detail, for reading only."""

    checkin: CheckinOut
    exercises: list[DayExercise]
    medication: ChecklistOut | None


class MedicalDetailsOut(BaseModel):
    conditions: list[ConditionOut]
    history: list[HistoryOut]
    emergency_contacts: list[ContactOut]
