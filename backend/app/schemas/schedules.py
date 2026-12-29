from datetime import date, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, model_validator

from app.schemas.common import InputModel, text

ScheduleKind = Literal["appointment", "exercise", "activity", "other"]
Repeats = Literal["none", "daily", "weekly"]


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
