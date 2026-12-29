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
