"""Small builders for the offline tests."""

from app.schemas.checkins import Question


def choice(key: str, values: list[str], *, ranked: bool = True, required: bool = True, show_when=None) -> Question:
    return Question(
        key=key,
        section_key="mobility",
        question_text=f"{key}?",
        short_title=key,
        help_text=None,
        input_type="single_choice",
        options=[{"value": v, "label": v.title(), "rank": i if ranked else None} for i, v in enumerate(values, 1)],
        min_value=None,
        max_value=None,
        unit=None,
        is_required=required,
        show_when=show_when,
        show_in_trends=True,
        review_status="agreed",
    )


def number(key: str, low: int = 0, high: int = 20, *, unit: str = "glasses", required: bool = True) -> Question:
    return choice(key, ["x", "y"], required=required).model_copy(
        update={"input_type": "number", "options": [], "min_value": low, "max_value": high, "unit": unit}
    )


def answer(question: Question, day, value) -> dict:
    if question.input_type == "number":
        label = f"{value} {question.unit}"
        return {
            "date": day.isoformat(),
            "key": question.key,
            "value": str(value),
            "label": label,
            "rank": None,
            "number": value,
        }
    option = next(o for o in question.options if o.value == value)
    return {
        "date": day.isoformat(),
        "key": question.key,
        "value": value,
        "label": option.label,
        "rank": option.rank,
        "number": None,
    }
