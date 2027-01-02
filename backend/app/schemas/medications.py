from datetime import date, time
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, Field, model_validator

from app.schemas.common import TIME_SLOTS, InputModel, TimeSlot, text

DoseStatus = Literal["taken", "skipped"]
Frequency = Literal["daily", "alternate_days", "weekdays"]
MedicineStatus = Literal["active", "upcoming", "stopped"]

Times = Annotated[list[TimeSlot], AfterValidator(lambda times: [slot for slot in TIME_SLOTS if slot in times])]
Weekdays = Annotated[
    list[Annotated[int, Field(ge=1, le=7)]],
    AfterValidator(lambda days: sorted(set(days))),
    Field(description='1 = Monday ... 7 = Sunday. Only for frequency "weekdays"'),
]


class MedicationIn(InputModel):
    name: text(160, 1)
    dosage: text(80) | None = None
    instructions: text(300) | None = None
    times: Times = Field(default=[], description="Empty means only when needed")
    reminder_times: dict[TimeSlot, time] = Field(default={}, description="Clock time for each time of day")
    frequency: Frequency = "daily"
    weekdays: Weekdays = []
    start_date: date | None = Field(default=None, description="Today when left out. Cannot be in the past.")
    end_date: date | None = Field(default=None, description="Last day to take it")

    @model_validator(mode="after")
    def _check(self) -> "MedicationIn":
        self.weekdays = weekdays_for(self.frequency, self.weekdays)
        return self


class MedicationUpdate(InputModel):
    """Only what changed. New times or days apply from today; earlier days keep what they had."""

    name: text(160, 1) | None = None
    dosage: text(80) | None = None
    instructions: text(300) | None = None
    times: Times | None = None
    reminder_times: dict[TimeSlot, time] | None = None
    frequency: Frequency | None = None
    weekdays: Weekdays | None = None
    end_date: date | None = None


def weekdays_for(frequency: Frequency, weekdays: list[int]) -> list[int]:
    if frequency != "weekdays":
        return []
    if not weekdays:
        raise ValueError("Choose at least one day of the week")
    return weekdays


class MedicationOut(BaseModel):
    id: UUID
    name: str
    dosage: str | None
    instructions: str | None
    times: list[TimeSlot]
    reminder_times: dict[TimeSlot, time]
    frequency: Frequency
    weekdays: list[int]
    start_date: date
    end_date: date | None
    status: MedicineStatus


class DoseIn(InputModel):
    status: DoseStatus


class DoseOut(BaseModel):
    medication_id: UUID
    name: str
    dosage: str | None
    instructions: str | None
    time_slot: TimeSlot
    reminder_time: time | None
    status: DoseStatus | None = Field(description="null means nothing was recorded")


class ChecklistOut(BaseModel):
    date: date
    editable: bool
    doses: list[DoseOut]
    taken: int
    total: int
