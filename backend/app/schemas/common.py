from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

TimeSlot = Literal["morning", "afternoon", "evening", "night"]
TIME_SLOTS: tuple[TimeSlot, ...] = ("morning", "afternoon", "evening", "night")


def text(max_length: int, min_length: int = 0):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length)]


class InputModel(BaseModel):
    """Base for request bodies: unknown fields are rejected rather than ignored."""

    model_config = ConfigDict(extra="forbid")
