"""Saving, submitting and reading daily check-ins."""

import asyncio
from datetime import date
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.core.errors import Invalid
from app.schemas.checkins import AnswerValue, CheckinDay, CheckinOut, MobilityRecord, RecordedAnswer
from app.services import alerts
from app.services.edit_window import is_editable, require_editable
from app.services.questionnaire import all_questions, load_questionnaire, merge_answers, progress

RESPONSE_COLUMNS = "section_key,question_key,question_text,answer_value,answer_label,numeric_value,answered_at"


async def _fetch(db: Database, user_id: UUID, day: date) -> dict[str, Any] | None:
    rows = (
        await db.table("daily_checkins")
        .select(f"status,submitted_at,updated_at,responses:checkin_responses({RESPONSE_COLUMNS})")
        .eq("user_id", str(user_id))
        .eq("checkin_date", day.isoformat())
        .execute()
    ).data
    return rows[0] if rows else None


def _answers(row: dict[str, Any] | None) -> dict[str, AnswerValue]:
    """Every saved answer, including answers to questions that are no longer asked."""
    responses = row["responses"] if row else []
    return {
        r["question_key"]: r["answer_value"] if r["numeric_value"] is None else int(r["numeric_value"])
        for r in responses
    }


async def get_checkin(db: Database, user_id: UUID, day: date, today: date) -> CheckinOut:
    questionnaire, row = await asyncio.gather(load_questionnaire(db), _fetch(db, user_id, day))
    questions = all_questions(questionnaire)
    order = {q.key: i for i, q in enumerate(questions)}
    # Retired questions stay in `responses` (the record) but not in `answers` (the form).
    answers = {k: v for k, v in _answers(row).items() if k in order}
    responses = sorted(
        row["responses"] if row else [],
        key=lambda r: (order.get(r["question_key"], len(order)), r["question_key"]),
    )
    return CheckinOut(
        date=day,
        status=row["status"] if row else "not_started",
        editable=is_editable(day, today),
        submitted_at=row["submitted_at"] if row else None,
        updated_at=row["updated_at"] if row else None,
        answers=answers,
        responses=[RecordedAnswer(**r) for r in responses],
        progress=progress(questions, answers),
    )


async def save_checkin(
    db: Database,
    user_id: UUID,
    day: date,
    today: date,
    changes: dict[str, AnswerValue | None],
    submit: bool = False,
) -> CheckinOut:
    require_editable(day, today)
    questionnaire, row = await asyncio.gather(load_questionnaire(db), _fetch(db, user_id, day))
    questions = all_questions(questionnaire)
    answers, removed = merge_answers(questions, _answers(row), changes)

    completed = row is not None and row["status"] == "completed"
    if submit or completed:
        missing = progress(questions, answers).missing_required
        if missing:
            raise Invalid("Please answer all the must-answer questions first.", {"missing_required": missing})
    if not submit and not changes:
        return await get_checkin(db, user_id, day, today)

    # Only send what changed, so two devices saving different answers do not undo each other.
    # Submitting sends everything, which also refreshes any stored wording.
    to_save = answers if submit else {k: v for k, v in answers.items() if k in changes}
    await db.rpc(
        "save_checkin",
        {
            "p_checkin_date": day.isoformat(),
            "p_answers": [{"key": k, "value": str(v)} for k, v in to_save.items()],
            "p_removed_keys": removed,
            "p_submit": submit,
        },
    ).execute()
    if submit or completed:
        await alerts.refresh_quietly(db, user_id)
    return await get_checkin(db, user_id, day, today)


async def list_checkins(db: Database, user_id: UUID, start: date, end: date) -> list[CheckinDay]:
    rows = (
        await db.table("daily_checkins")
        .select("date:checkin_date,status")
        .eq("user_id", str(user_id))
        .gte("checkin_date", start.isoformat())
        .lte("checkin_date", end.isoformat())
        .order("checkin_date")
        .execute()
    ).data
    return [CheckinDay(**r) for r in rows]


async def list_mobility(db: Database, user_id: UUID, start: date, end: date) -> list[MobilityRecord]:
    rows = (
        await db.table("mobility_assessments")
        .select("*")
        .eq("user_id", str(user_id))
        .gte("assessment_date", start.isoformat())
        .lte("assessment_date", end.isoformat())
        .order("assessment_date")
        .execute()
    ).data
    return [MobilityRecord(**r) for r in rows]
