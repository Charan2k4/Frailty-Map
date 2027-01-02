import pytest

from app.core.errors import Invalid
from app.services.questionnaire import merge_answers, progress, visible_questions
from tests.factories import choice, number

WALK = choice("walk", ["none", "short", "long"])
BALANCE = choice("balance", ["stick", "steady"], show_when={"question": "walk", "in": ["short", "long"]})
STICK = choice("stick_type", ["cane", "frame"], required=False, show_when={"question": "balance", "in": ["stick"]})
WAKINGS = number("wakings", 0, 15)
REASON = choice("reason", ["noise", "pain"], required=False, show_when={"question": "wakings", "min": 1})
NOTE = number("note", 0, 20, required=False).model_copy(update={"input_type": "text", "min_value": None})
QUESTIONS = [WALK, BALANCE, STICK, WAKINGS, REASON]


def keys(answers):
    return [q.key for q in visible_questions(QUESTIONS, answers)]


def test_conditional_questions_appear_only_when_they_apply():
    assert keys({}) == ["walk", "wakings"]
    assert keys({"walk": "none"}) == ["walk", "wakings"]
    assert keys({"walk": "short"}) == ["walk", "balance", "wakings"]
    assert keys({"wakings": 0}) == ["walk", "wakings"]
    assert keys({"wakings": 1}) == ["walk", "wakings", "reason"]


def test_a_hidden_question_cannot_reveal_another():
    assert "stick_type" not in keys({"walk": "none", "balance": "stick"})
    assert "stick_type" in keys({"walk": "short", "balance": "stick"})


def test_changing_an_answer_removes_answers_that_no_longer_apply():
    saved = {"walk": "short", "balance": "stick", "stick_type": "cane", "wakings": 2}
    kept, removed = merge_answers(QUESTIONS, saved, {"walk": "none"})
    assert kept == {"walk": "none", "wakings": 2}
    assert removed == ["balance", "stick_type"]


def test_null_clears_an_answer():
    kept, removed = merge_answers(QUESTIONS, {"wakings": 2}, {"wakings": None})
    assert (kept, removed) == ({}, ["wakings"])


def test_text_answers_are_trimmed_limited_and_cleared_when_empty():
    questions = [*QUESTIONS, NOTE]
    assert merge_answers(questions, {}, {"note": "  Tea with Asha "})[0] == {"note": "Tea with Asha"}
    assert merge_answers(questions, {"note": "Tea"}, {"note": "   "}) == ({}, ["note"])
    with pytest.raises(Invalid):
        merge_answers(questions, {}, {"note": "x" * 21})


def test_answers_to_retired_questions_are_left_alone():
    kept, removed = merge_answers(QUESTIONS, {"old_question": "yes"}, {"walk": "long"})
    assert kept == {"walk": "long"}
    assert removed == []


@pytest.mark.parametrize(
    "changes",
    [
        {"walk": "sprint"},
        {"walk": 2},
        {"wakings": 16},
        {"wakings": -1},
        {"wakings": "2"},
        {"not_a_question": "x"},
    ],
)
def test_invalid_answers_are_rejected(changes):
    with pytest.raises(Invalid):
        merge_answers(QUESTIONS, {}, changes)


def test_progress_counts_only_questions_that_apply():
    p = progress(QUESTIONS, {"walk": "none"})
    assert (p.answered, p.total, p.required_answered, p.required_total) == (1, 2, 1, 2)
    assert p.missing_required == ["wakings"]


def test_zero_is_an_answer():
    p = progress(QUESTIONS, {"walk": "none", "wakings": 0})
    assert p.missing_required == []
    assert p.answered == 2
