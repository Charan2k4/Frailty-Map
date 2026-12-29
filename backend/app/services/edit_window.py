"""Which days can still be filled in or corrected."""

from datetime import date, timedelta

from app.core.config import get_settings
from app.core.errors import Invalid


def is_editable(day: date, today: date) -> bool:
    return today - timedelta(days=get_settings().checkin_edit_window_days) <= day <= today


def require_editable(day: date, today: date) -> None:
    if day > today:
        raise Invalid("That day has not happened yet.")
    if not is_editable(day, today):
        days = get_settings().checkin_edit_window_days
        raise Invalid(f"Only today and the {days} days before it can be changed.")
