from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import InputModel, text
from app.utils.dates import is_valid_timezone

TextSize = Literal["small", "medium", "large"]
Gender = Literal["female", "male", "other", "prefer_not_to_say"]
HistoryType = Literal["surgery", "hospital_stay", "fall", "injury", "allergy", "other"]


class ProfileOut(BaseModel):
    id: UUID
    email: str | None = None
    role: Literal["elderly", "caregiver"]
    full_name: str
    date_of_birth: date | None
    age: int | None = Field(description="Calculated from date of birth")
    gender: Gender | None
    phone: str | None
    timezone: str


class ProfileUpdate(InputModel):
    full_name: text(120, 1) | None = None
    date_of_birth: date | None = None
    gender: Gender | None = None
    phone: text(30) | None = None
    timezone: text(64, 1) | None = None

    @field_validator("full_name", "timezone")
    @classmethod
    def _not_null(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("cannot be empty")
        return value

    @field_validator("timezone")
    @classmethod
    def _known_timezone(cls, value: str) -> str:
        if not is_valid_timezone(value):
            raise ValueError("is not a known time zone")
        return value


class Preferences(InputModel):
    text_size: TextSize


class ContactIn(InputModel):
    name: text(120, 1)
    relationship: text(60) | None = None
    phone: text(30, 3)


class ContactOut(ContactIn):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    created_at: datetime


class ConditionIn(InputModel):
    name: text(160, 1)
    diagnosed_year: int | None = Field(default=None, ge=1900, le=2200)
    notes: text(1000) | None = None


class ConditionOut(ConditionIn):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    created_at: datetime


class HistoryIn(InputModel):
    event_type: HistoryType = "other"
    title: text(160, 1)
    event_date: date | None = None
    notes: text(1000) | None = None


class HistoryOut(HistoryIn):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    created_at: datetime
