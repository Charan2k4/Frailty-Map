"""The configurable questionnaire: loading it and checking answers against it.

Questions live in the checkin_questions table, so wording and answers can be changed
in the Supabase dashboard without a new release. See docs/QUESTIONNAIRE_REVIEW.md.
"""

import time
from collections.abc import Mapping

from app.core.database import Database
from app.core.errors import Invalid
from app.schemas.checkins import (
    AnswerValue,
    CheckinProgress,
    Question,
    QuestionnaireOut,
    Section,
    ShowWhen,
)

CACHE_SECONDS = 300
_cache: tuple[float, QuestionnaireOut] | None = None


async def load_questionnaire(db: Database) -> QuestionnaireOut:
    global _cache
    if _cache and time.monotonic() - _cache[0] < CACHE_SECONDS:
        return _cache[1]
    rows = (
        await db.table("checkin_sections")
        .select("key,title,description,sort_order,questions:checkin_questions(*)")
        .eq("questions.is_active", True)
        .order("sort_order")
        .order("sort_order", foreign_table="questions")
        .execute()
    ).data
    questionnaire = QuestionnaireOut(sections=[Section(**row) for row in rows if row["questions"]])
    _cache = (time.monotonic(), questionnaire)
    return questionnaire


def all_questions(questionnaire: QuestionnaireOut) -> list[Question]:
    return [q for section in questionnaire.sections for q in section.questions]


def _matches(rule: ShowWhen, answer: AnswerValue | None) -> bool:
    if answer is None:
        return False
    if rule.any_of is not None:
        return str(answer) in rule.any_of
    return rule.min is not None and isinstance(answer, int) and answer >= rule.min


def visible_questions(questions: list[Question], answers: Mapping[str, AnswerValue]) -> list[Question]:
    """Questions that apply, given the answers so far. A hidden question cannot reveal another."""
    shown: dict[str, Question] = {}
    for question in questions:
        rule = question.show_when
        if rule is None or (rule.question in shown and _matches(rule, answers.get(rule.question))):
            shown[question.key] = question
    return list(shown.values())


def check_answer(question: Question, value: AnswerValue) -> AnswerValue:
    if question.input_type == "single_choice":
        if value not in {option.value for option in question.options}:
            raise Invalid(f"Please choose one of the answers for “{question.short_title}”.")
        return value
    if question.input_type == "text":
        message = str(value).strip()
        if len(message) > question.max_value:
            raise Invalid(f"“{question.short_title}” can be up to {question.max_value} letters long.")
        return message
    if not isinstance(value, int) or not question.min_value <= value <= question.max_value:
        raise Invalid(f"“{question.short_title}” must be a number from {question.min_value} to {question.max_value}.")
    return value


def merge_answers(
    questions: list[Question],
    saved: Mapping[str, AnswerValue],
    changes: Mapping[str, AnswerValue | None],
) -> tuple[dict[str, AnswerValue], list[str]]:
    """Apply changes to the saved answers.

    Returns the answers to keep for current questions, and the keys to delete: answers that
    were cleared, plus answers to questions that no longer apply.
    """
    by_key = {q.key: q for q in questions}
    if unknown := sorted(set(changes) - set(by_key)):
        raise Invalid("Some questions are not part of the check-in.", {"unknown_questions": unknown})

    merged = {k: v for k, v in saved.items() if k in by_key}
    for key, value in changes.items():
        checked = None if value is None else check_answer(by_key[key], value)
        if checked is None or checked == "":
            merged.pop(key, None)
        else:
            merged[key] = checked

    applicable = {q.key for q in visible_questions(questions, merged)}
    kept = {k: v for k, v in merged.items() if k in applicable}
    # Answers to retired questions are left untouched: they are part of the person's history.
    removed = sorted(k for k in saved if k in by_key and k not in kept)
    return kept, removed


def progress(questions: list[Question], answers: Mapping[str, AnswerValue]) -> CheckinProgress:
    shown = visible_questions(questions, answers)
    required = [q for q in shown if q.is_required]
    missing = [q.key for q in required if q.key not in answers]
    return CheckinProgress(
        answered=sum(q.key in answers for q in shown),
        total=len(shown),
        required_answered=len(required) - len(missing),
        required_total=len(required),
        missing_required=missing,
    )
