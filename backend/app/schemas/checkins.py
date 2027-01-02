from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import InputModel

CheckinStatus = Literal["not_started", "in_progress", "completed"]
AnswerValue = int | str


class Option(BaseModel):
    value: str
    label: str
    short_label: str | None = None
    hint: str | None = Field(default=None, description="Short explanation shown under the answer")
    rank: int | None = Field(default=None, description="Order on a chart. Not a clinical score.")


class ShowWhen(BaseModel):
    """Show a question only when an earlier answer matches."""

    question: str
    any_of: list[str] | None = Field(default=None, validation_alias="in", serialization_alias="in")
    min: int | None = None


class Question(BaseModel):
    key: str
    section_key: str
    question_text: str
    short_title: str
    help_text: str | None
    input_type: Literal["single_choice", "number", "text"]
    options: list[Option]
    min_value: int | None
    max_value: int | None = Field(description="For a text question, the most characters allowed")
    unit: str | None
    is_required: bool
    show_when: ShowWhen | None
    show_in_trends: bool
    review_status: Literal["agreed", "needs_review", "approved"]


class Section(BaseModel):
    key: str
    title: str
    description: str | None
    questions: list[Question]


class QuestionnaireOut(BaseModel):
    sections: list[Section]


class CheckinSave(InputModel):
    """Only the answers that changed. Send null to clear an answer."""

    answers: dict[str, AnswerValue | None] = Field(default={}, max_length=100)


class RecordedAnswer(BaseModel):
    section_key: str
    question_key: str
    question_text: str
    answer_value: str
    answer_label: str
    numeric_value: float | None
    answered_at: datetime


class CheckinProgress(BaseModel):
    answered: int
    total: int
    required_answered: int
    required_total: int
    missing_required: list[str] = Field(description="Keys of mandatory questions still to answer")


class CheckinOut(BaseModel):
    date: date
    status: CheckinStatus
    editable: bool
    submitted_at: datetime | None = None
    updated_at: datetime | None = None
    answers: dict[str, AnswerValue]
    responses: list[RecordedAnswer]
    progress: CheckinProgress


class CheckinDay(BaseModel):
    date: date
    status: CheckinStatus


class MobilityRecord(BaseModel):
    assessment_date: date
    walking_duration: str | None
    walking_rank: int | None
    balance: str | None
    balance_rank: int | None
    daily_movement: str | None
    movement_rank: int | None
    physical_independence: str | None
    independence_rank: int | None
