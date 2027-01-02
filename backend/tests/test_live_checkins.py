"""Saving, resuming, submitting and reading check-ins (real Supabase)."""

import pytest

from tests.conftest import REQUIRED_ANSWERS

pytestmark = pytest.mark.integration


async def test_questionnaire_has_six_areas_and_the_agreed_mobility_wording(person):
    sections = (await person.ok("GET", "/questionnaire"))["sections"]
    assert [s["key"] for s in sections] == ["mobility", "fatigue", "appetite", "sleep", "hydration", "wellbeing"]
    mobility = {q["key"]: q for q in sections[0]["questions"]}
    assert mobility["mobility_walking"]["question_text"] == "How long did you walk today?"
    assert [o["label"] for o in mobility["mobility_balance"]["options"]] == [
        "Needed a walker or stick.",
        "Needed caregiver's help.",
        "Needed help initially but managed later.",
        "Completely independent and steady.",
    ]
    assert all(q["review_status"] == "agreed" for q in mobility.values())
    assert mobility["mobility_balance"]["show_when"]["in"] == ["10_20", "20_40", "over_40"]


async def test_the_changes_asked_for_in_the_first_review(other, today):
    questions = {q["key"]: q for s in (await other.ok("GET", "/questionnaire"))["sections"] for q in s["questions"]}
    assert [o["label"] for o in questions["wellbeing_mood"]["options"]] == ["Lonely", "Dull", "Okay", "Happy"]
    assert all(o["hint"] for o in questions["wellbeing_mood"]["options"])
    assert questions["wellbeing_routine"]["question_text"] == "Did you complete your routine activities?"
    assert not {"wellbeing_memory", "sleep_disturbance"} & set(questions)
    message = questions["wellbeing_message"]
    assert (message["input_type"], message["is_required"], message["show_in_trends"]) == ("text", False, False)
    assert message["question_text"] == (
        "Do you have any activities you would enjoy doing, or anything you want to share with your caregiver?"
    )

    url = f"/checkins/{today}"
    saved = await other.ok("PATCH", url, json={"answers": {"wellbeing_message": "  I would love to visit the park. "}})
    assert saved["answers"]["wellbeing_message"] == "I would love to visit the park."
    cleared = await other.ok("PATCH", url, json={"answers": {"wellbeing_message": ""}})
    assert "wellbeing_message" not in cleared["answers"]
    too_long = await other.call("PATCH", url, json={"answers": {"wellbeing_message": "x" * 501}})
    assert too_long.status_code == 422


async def test_a_checkin_started_before_a_question_was_retired_can_still_be_finished(make_person, today):
    user = await make_person()
    await user.ok("PATCH", f"/checkins/{today}", json={"answers": {"hydration_glasses": 5}})
    [row] = (await user.rest("GET", "daily_checkins")).json()
    old = {"checkin_id": row["id"], "user_id": user.id, "response_date": str(today), "section_key": "sleep"}
    old |= {"question_key": "sleep_disturbance", "question_text": "Was your sleep disturbed last night?"}
    old |= {"answer_value": "none", "answer_label": "No, I slept well"}
    assert (await user.rest("POST", "checkin_responses", json=old)).is_success

    day = await user.ok("GET", f"/checkins/{today}")
    assert day["answers"] == {"hydration_glasses": 5}  # the form only knows today's questions
    assert "sleep_disturbance" in {r["question_key"] for r in day["responses"]}  # the record keeps it
    done = await user.ok("POST", f"/checkins/{today}/submit", json={"answers": {**day["answers"], **REQUIRED_ANSWERS}})
    assert done["status"] == "completed"
    assert "sleep_disturbance" in {r["question_key"] for r in done["responses"]}


async def test_save_resume_and_submit(person, today):
    url = f"/checkins/{today}"
    empty = await person.ok("GET", url)
    assert (empty["status"], empty["editable"], empty["answers"]) == ("not_started", True, {})

    # Save two answers, come back later, and they are still there.
    await person.ok("PATCH", url, json={"answers": {"mobility_walking": "10_20", "mobility_balance": "independent"}})
    saved = await person.ok("GET", "/checkins/today")
    assert saved["status"] == "in_progress"
    assert saved["answers"] == {"mobility_walking": "10_20", "mobility_balance": "independent"}

    # Submitting too early says what is missing and does not complete the day.
    early = await person.call("POST", f"{url}/submit", json={})
    assert early.status_code == 422
    assert "hydration_glasses" in early.json()["error"]["details"]["missing_required"]
    assert (await person.ok("GET", url))["status"] == "in_progress"

    done = await person.ok("POST", f"{url}/submit", json={"answers": REQUIRED_ANSWERS})
    assert done["status"] == "completed"
    assert done["progress"]["missing_required"] == []
    water = next(r for r in done["responses"] if r["question_key"] == "hydration_glasses")
    assert (water["section_key"], water["answer_label"], water["numeric_value"]) == ("hydration", "6 glasses", 6)
    assert water["question_text"].startswith("How many glasses")
    assert water["answered_at"]


async def test_submitting_twice_keeps_one_record(person, today):
    first = await person.ok("POST", f"/checkins/{today}/submit", json={"answers": REQUIRED_ANSWERS})
    second = await person.ok("POST", f"/checkins/{today}/submit", json={"answers": REQUIRED_ANSWERS})
    assert second["submitted_at"] == first["submitted_at"]
    rows = (await person.rest("GET", f"daily_checkins?checkin_date=eq.{today}")).json()
    assert len(rows) == 1
    duplicate = await person.rest("POST", "daily_checkins", json={"user_id": person.id, "checkin_date": str(today)})
    assert duplicate.status_code == 409


async def test_a_completed_checkin_can_be_corrected_but_not_emptied(person, today):
    url = f"/checkins/{today}"
    await person.ok("POST", f"{url}/submit", json={"answers": REQUIRED_ANSWERS})
    changed = await person.ok("PATCH", url, json={"answers": {"hydration_glasses": 0}})
    assert (changed["status"], changed["answers"]["hydration_glasses"]) == ("completed", 0)
    cleared = await person.call("PATCH", url, json={"answers": {"hydration_glasses": None}})
    assert cleared.status_code == 422


async def test_changing_an_answer_removes_its_follow_up_and_updates_mobility(person, today):
    url = f"/checkins/{today}"
    await person.ok("POST", f"{url}/submit", json={"answers": REQUIRED_ANSWERS})
    [record] = await person.ok("GET", "/mobility/assessments")
    assert (record["walking_rank"], record["balance_rank"]) == (2, 4)

    after = await person.ok("PATCH", url, json={"answers": {"mobility_walking": "none"}})
    assert "mobility_balance" not in after["answers"]
    [record] = await person.ok("GET", "/mobility/assessments")
    assert (record["walking_duration"], record["balance"]) == ("I didn't take a walk today.", None)


async def test_only_recent_days_can_be_filled_in(person, days_ago):
    body = {"answers": {"hydration_glasses": 4}}
    late = await person.ok("PATCH", f"/checkins/{days_ago(3)}", json=body)
    assert late["status"] == "in_progress"
    for day in (days_ago(4), days_ago(-1)):
        response = await person.call("PATCH", f"/checkins/{day}", json=body)
        assert response.status_code == 422, day
    assert (await person.ok("GET", f"/checkins/{days_ago(4)}"))["editable"] is False


@pytest.mark.parametrize(
    "answers", [{"mobility_walking": "ran"}, {"hydration_glasses": 99}, {"made_up": "x"}, {"hydration_glasses": 1.5}]
)
async def test_invalid_answers_are_refused(person, today, answers):
    assert (await person.call("PATCH", f"/checkins/{today}", json={"answers": answers})).status_code == 422


async def test_history_lists_dated_records(person, days_ago):
    for n in (40, 41, 43):
        await person.record_past_day(days_ago(n), REQUIRED_ANSWERS)
    days = await person.ok("GET", f"/checkins?from={days_ago(45)}&to={days_ago(39)}")
    assert [d["date"] for d in days] == [str(days_ago(n)) for n in (43, 41, 40)]
    old = await person.ok("GET", f"/checkins/{days_ago(41)}")
    assert (old["status"], old["editable"]) == ("completed", False)
    assert len(old["responses"]) == len(REQUIRED_ANSWERS)
