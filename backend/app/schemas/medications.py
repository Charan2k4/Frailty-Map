from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import TIME_SLOTS, InputModel, TimeSlot, text

DoseStatus = Literal["taken", "skipped"]


def _ordered_unique(times: list[TimeSlot] | None) -> list[TimeSlot] | None:
    return None if times is None else [slot for slot in TIME_SLOTS if slot in times]


class MedicationIn(InputModel):
    name: text(160, 1)
    dosage: text(80) | None = None
    instructions: text(300) | None = None
    times: list[TimeSlot] = Field(default=[], description="Empty means only when needed")

    _order = field_validator("times")(_ordered_unique)


class MedicationUpdate(InputModel):
    name: text(160, 1) | None = None
    dosage: text(80) | None = None
    instructions: text(300) | None = None
    times: list[TimeSlot] | None = None

    _order = field_validator("times")(_ordered_unique)


class MedicationOut(BaseModel):
    id: UUID
    name: str
    dosage: str | None
    instructions: str | None
    times: list[TimeSlot]
    start_date: date
    end_date: date | None


class DoseIn(InputModel):
    status: DoseStatus


class DoseOut(BaseModel):
    medication_id: UUID
    name: str
    dosage: str | None
    instructions: str | None
    time_slot: TimeSlot
    status: DoseStatus | None = Field(description="null means nothing was recorded")


class ChecklistOut(BaseModel):
    date: date
    editable: bool
    doses: list[DoseOut]
    taken: int
    total: int
