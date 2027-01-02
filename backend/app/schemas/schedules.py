from datetime import date, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.common import InputModel, text
from app.schemas.medications import ChecklistOut

ScheduleKind = Literal["appointment", "physiotherapy", "exercise", "activity", "other"]
Repeats = Literal["none", "daily", "weekly"]
DayStatus = Literal["done", "skipped"]
TestStatus = Literal["overdue", "due_soon", "upcoming", "completed", "no_date"]


class ScheduleIn(InputModel):
    kind: ScheduleKind = "activity"
    title: text(160, 1)
    schedule_date: date
    start_time: time | None = None
    location: text(160) | None = None
    notes: text(500) | None = None
    repeats: Repeats = "none"
    repeat_until: date | None = None

    @model_validator(mode="after")
    def _check_end(self) -> "ScheduleIn":
        if self.repeats == "none":
            self.repeat_until = None
        elif self.repeat_until and self.repeat_until < self.schedule_date:
            raise ValueError("The last date must be after the first date")
        return self


class ScheduleOut(ScheduleIn):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    next_date: date | None


class Occurrence(BaseModel):
    schedule_id: UUID
    date: date
    start_time: time | None
    kind: ScheduleKind
    title: str
    location: str | None
    notes: str | None
    status: DayStatus | None = Field(default=None, description="null means nothing was recorded")


class DayStatusIn(InputModel):
    status: DayStatus


class MedicalTestIn(InputModel):
    """Dates come from the person or their doctor. The app never suggests them."""

    name: text(160, 1)
    last_completed_on: date | None = None
    next_due_on: date | None = None
    instructions: text(500) | None = None


class MedicalTestOut(MedicalTestIn):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    status: TestStatus


class MedicalTestDone(InputModel):
    completed_on: date
    next_due_on: date | None = Field(default=None, description="The next date, if the doctor gave one")

    @model_validator(mode="after")
    def _check_order(self) -> "MedicalTestDone":
        if self.next_due_on and self.next_due_on <= self.completed_on:
            raise ValueError("The next date must be after the date it was done")
        return self


class PlanOut(BaseModel):
    """Everything planned, seen from one day."""

    date: date
    today: list[Occurrence]
    upcoming: list[Occurrence] = Field(description="The next time each item comes up, soonest first")
    missed: list[Occurrence] = Field(description="Not marked done or skipped in the last few days")
    medicines: ChecklistOut | None
    tests: list[MedicalTestOut]
