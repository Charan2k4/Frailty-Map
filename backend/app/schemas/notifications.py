from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.common import InputModel, TimeSlot

NotificationKind = Literal["medicine", "schedule", "medical_test", "checkin", "health_alert", "access"]


class NotificationOut(BaseModel):
    id: UUID
    kind: NotificationKind
    title: str
    body: str | None
    link: str | None
    status: Literal["active", "done", "expired", "info"] = Field(description="info = nothing to do, only news")
    subject_user_id: UUID | None = Field(description="Set when a caregiver is being told about somebody else")
    due_on: date | None
    time_slot: TimeSlot | None
    schedule_id: UUID | None
    medical_test_id: UUID | None
    alert_id: UUID | None
    created_at: datetime
    read_at: datetime | None
    completed_at: datetime | None
    can_complete: bool = Field(description="Whether POST /notifications/{id}/done will record it as done")


class NotificationsOut(BaseModel):
    unread: int
    items: list[NotificationOut]


class ReadIn(InputModel):
    ids: list[UUID] | None = Field(default=None, max_length=200, description="Leave out to mark everything as read")
