from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.checkins import CheckinProgress, CheckinStatus, Option
from app.schemas.medications import ChecklistOut
from app.schemas.schedules import Occurrence

Period = Literal["week", "month", "six_months", "year"]


class Bucket(BaseModel):
    """One step along the time axis: a day, a week or a month."""

    start: date
    end: date


class BucketValue(BaseModel):
    """What was recorded in one bucket. A bucket with no records is null, never zero."""

    recorded_days: int
    label: str | None = Field(default=None, description="The answer, when the bucket is one day")
    rank: int | None = None
    counts: dict[str, int] | None = Field(default=None, description="Days per answer value")
    average: float | None = None


class AnswerCount(BaseModel):
    label: str
    days: int


class QuestionSummary(BaseModel):
    recorded_days: int
    most_common: list[AnswerCount] = Field(description="More than one entry means a tie")
    average: float | None
    lowest: float | None
    highest: float | None


class QuestionTrend(BaseModel):
    key: str
    section_key: str
    short_title: str
    question_text: str
    input_type: Literal["single_choice", "number"]
    unit: str | None
    min_value: int | None
    max_value: int | None
    options: list[Option]
    values: list[BucketValue | None]
    summary: QuestionSummary
    previous: QuestionSummary
    comparison: str | None = Field(description="null when there are too few records to compare")


class CompletionBucket(BaseModel):
    completed: int
    partial: int
    counted_days: int = Field(description="Days on which a check-in was possible")


class CompletionTrend(BaseModel):
    completed: int
    partial: int
    counted_days: int
    previous_completed: int
    previous_counted_days: int
    values: list[CompletionBucket]


class ExerciseBucket(BaseModel):
    days_done: int
    repetitions: int | None = Field(description="null when no repetitions were entered")


class ExerciseTrend(BaseModel):
    exercise_id: UUID
    name: str
    days_done: int
    total_repetitions: int | None
    previous_days_done: int
    previous_total_repetitions: int | None
    values: list[ExerciseBucket | None]


class DoseCounts(BaseModel):
    taken: int
    skipped: int
    not_recorded: int
    total: int


class MedicineCompletion(BaseModel):
    name: str
    taken: int
    total: int


class MedicationTrend(BaseModel):
    totals: DoseCounts
    previous: DoseCounts
    by_medicine: list[MedicineCompletion]
    values: list[DoseCounts | None]


class NoticedChange(BaseModel):
    key: str
    section_key: str
    short_title: str
    usual: str
    recent: str
    different_days: int
    recorded_days: int


class ChangeCheck(BaseModel):
    changes: list[NoticedChange]
    checked: int = Field(description="Indicators that had enough records to check")
    rule: str


class TrendsOut(BaseModel):
    period: Period
    bucket_size: Literal["day", "week", "month"]
    today: date
    start: date
    end: date
    previous_start: date
    previous_end: date
    minimum_records: int
    buckets: list[Bucket]
    completion: CompletionTrend
    questions: list[QuestionTrend]
    exercises: list[ExerciseTrend]
    medication: MedicationTrend
    noticed: ChangeCheck


class WeekDay(BaseModel):
    date: date
    status: CheckinStatus
    is_today: bool
    is_future: bool
    before_joining: bool
    editable: bool


class WeekProgress(BaseModel):
    days: list[WeekDay]
    completed: int
    days_so_far: int


class HomeExercise(BaseModel):
    exercise_id: UUID
    name: str
    completed: bool
    repetitions: int | None


class HomeOut(BaseModel):
    today: date
    full_name: str
    timezone: str
    checkin_status: CheckinStatus
    checkin_progress: CheckinProgress
    week: WeekProgress
    medication: ChecklistOut
    exercises: list[HomeExercise]
    schedule_today: list[Occurrence]
    upcoming_appointments: list[Occurrence]
    glance: list[QuestionTrend] = Field(description="Headline indicators for the last 7 days")
    glance_days: list[Bucket]
