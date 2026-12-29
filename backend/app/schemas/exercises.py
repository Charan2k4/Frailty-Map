from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import InputModel


class ExerciseLogIn(InputModel):
    completed: bool = True
    repetitions: int | None = Field(default=None, ge=1, le=1000)

    @model_validator(mode="after")
    def _something_recorded(self) -> "ExerciseLogIn":
        if not self.completed and self.repetitions is None:
            raise ValueError("Record repetitions or mark the exercise as done")
        return self


class ExerciseLogOut(BaseModel):
    exercise_id: UUID
    log_date: date
    completed: bool
    repetitions: int | None


class ExerciseOut(BaseModel):
    id: UUID
    slug: str
    name: str
    description: str
    instructions: list[str]
    safety_note: str | None
    media_type: Literal["illustration", "image", "video"]
    media_url: str | None
    recommended_frequency: str | None = Field(description="null until a physiotherapist supplies it")
    review_status: Literal["needs_review", "approved"]
    today: ExerciseLogOut | None
    days_done_this_week: int


class ExerciseLibraryOut(BaseModel):
    today: date
    week_start: date
    exercises: list[ExerciseOut]
