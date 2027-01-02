"""The "Needs attention" section. Describes recorded answers; it never diagnoses."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.common import InputModel, text

AlertStatus = Literal["open", "acknowledged", "resolved"]


class HealthAlertOut(BaseModel):
    id: UUID
    rule_key: str
    question_key: str
    section_key: str
    title: str = Field(description="The indicator, e.g. Walking")
    message: str
    suggestion: str = Field(description="Worded for a caregiver")
    own_suggestion: str = Field(description="The same, worded for the person themselves")
    reason: Literal["change", "level"]
    usual_text: str | None
    recent_text: str
    matching_days: int
    recorded_days: int
    observed_from: date
    observed_to: date
    status: AlertStatus
    created_at: datetime
    acknowledged_at: datetime | None
    resolved_at: datetime | None
    resolution: Literal["reviewed", "back_to_usual"] | None
    reviewed_by_name: str | None
    note: str | None


class IndicatorCheck(BaseModel):
    """What came of checking one indicator. "insufficient" is never the same as "steady"."""

    key: str
    question_key: str
    section_key: str
    title: str
    status: Literal["insufficient", "steady", "attention", "reviewed"]
    recorded_days: int
    needed_days: int
    recent_days: int
    usual_recorded_days: int | None = Field(description="null when the rule does not use earlier days")
    usual_needed_days: int | None
    usual_days: int | None


class AttentionOut(BaseModel):
    alerts: list[HealthAlertOut] = Field(description="Open and acknowledged alerts, newest first")
    checks: list[IndicatorCheck]
    pending_validation: bool = Field(description="True until a professional has approved every rule")


class AlertReview(InputModel):
    status: Literal["acknowledged", "resolved"]
    note: text(500) | None = None
