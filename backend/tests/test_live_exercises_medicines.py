"""Exercise logging and the medicine checklist (real Supabase)."""

import pytest

pytestmark = pytest.mark.integration


async def test_exercises_have_no_invented_recommendations(person):
    exercises = (await person.ok("GET", "/exercises"))["exercises"]
    assert [e["slug"] for e in exercises] == ["sit-to-stand", "seated-knee-extension", "seated-marching"]
    for e in exercises:
        assert e["instructions"]
        assert (e["recommended_frequency"], e["review_status"]) == (None, "needs_review")


async def test_logging_an_exercise(person, today, days_ago):
    exercise = (await person.ok("GET", "/exercises"))["exercises"][0]
    url = f"/exercises/{exercise['id']}/logs"

    await person.ok("PUT", f"{url}/{today}", json={"repetitions": 8, "completed": False})
    await person.ok("PUT", f"{url}/{today}", json={"repetitions": 12, "completed": True})
    logs = await person.ok("GET", f"/exercises/logs?from={today}&to={today}")
    assert [(x["repetitions"], x["completed"]) for x in logs] == [(12, True)]

    library = await person.ok("GET", "/exercises")
    assert library["exercises"][0]["today"]["repetitions"] == 12
    assert library["exercises"][0]["days_done_this_week"] == 1

    await person.ok("DELETE", f"{url}/{today}")
    assert (await person.ok("GET", "/exercises"))["exercises"][0]["today"] is None

    assert (await person.call("PUT", f"{url}/{days_ago(10)}", json={})).status_code == 422
    assert (await person.call("PUT", f"{url}/{today}", json={"repetitions": 0})).status_code == 422
    assert (await person.call("PUT", f"{url}/{today}", json={"completed": False})).status_code == 422
    unknown = f"/exercises/00000000-0000-0000-0000-000000000000/logs/{today}"
    assert (await person.call("PUT", unknown, json={})).status_code == 404


async def test_medicine_checklist(person, today, days_ago):
    medicine = await person.ok(
        "POST", "/medications", json={"name": "Calcium", "dosage": "500 mg", "times": ["night", "morning"]}
    )
    assert medicine["times"] == ["morning", "night"]
    await person.ok("POST", "/medications", json={"name": "Pain relief", "times": []})
    doses = f"/medications/{medicine['id']}/doses/{today}"

    checklist = await person.ok("GET", "/medications/checklist")
    assert [(d["name"], d["time_slot"], d["status"]) for d in checklist["doses"]] == [
        ("Calcium", "morning", None),
        ("Calcium", "night", None),
    ]
    assert (await person.ok("PUT", f"{doses}/morning", json={"status": "taken"}))["taken"] == 1
    assert (await person.ok("PUT", f"{doses}/morning", json={"status": "taken"}))["taken"] == 1
    assert (await person.ok("PUT", f"{doses}/night", json={"status": "skipped"}))["taken"] == 1
    assert (await person.ok("DELETE", f"{doses}/morning"))["taken"] == 0

    assert (await person.call("PUT", f"{doses}/evening", json={"status": "taken"})).status_code == 422
    yesterday = f"/medications/{medicine['id']}/doses/{days_ago(1)}/morning"
    assert (await person.call("PUT", yesterday, json={"status": "taken"})).status_code == 422


async def test_changing_times_keeps_past_records(make_person, today, days_ago):
    user = await make_person()
    # A medicine that started five days ago, taken every morning.
    row = {"user_id": user.id, "name": "Iron", "times": ["morning"], "start_date": str(days_ago(5))}
    old = (await user.rest("POST", "medications", json=row)).json()[0]
    logs = [
        {"user_id": user.id, "medication_id": old["id"], "log_date": str(days_ago(n)), "time_slot": "morning",
         "status": "taken"}
        for n in range(6)
    ]  # fmt: skip
    assert (await user.rest("POST", "medication_logs", json=logs)).is_success

    new = await user.ok("PATCH", f"/medications/{old['id']}", json={"times": ["morning", "evening"], "dosage": "1"})
    assert new["id"] != old["id"]
    assert (new["times"], new["start_date"], new["dosage"]) == (["morning", "evening"], str(today), "1")

    now = await user.ok("GET", "/medications/checklist")
    assert (now["taken"], now["total"]) == (1, 2)  # this morning's dose moved across
    before = await user.ok("GET", f"/medications/checklist?date={days_ago(1)}")
    assert (before["taken"], before["total"]) == (1, 1)
    assert len(await user.ok("GET", "/medications")) == 1

    totals = (await user.ok("GET", "/analytics/trends?period=week"))["medication"]["totals"]
    assert totals == {"taken": 6, "skipped": 0, "not_recorded": 0, "total": 6}

    await user.ok("DELETE", f"/medications/{new['id']}")
    assert await user.ok("GET", "/medications") == []
    assert (await user.ok("GET", f"/medications/checklist?date={days_ago(1)}"))["taken"] == 1


async def test_medicine_timetable_stop_and_restart(make_person, today, days_ago):
    user = await make_person()
    tomorrow, weekday = str(days_ago(-1)), today.isoweekday()
    item = {"name": "Iron", "times": ["morning"], "reminder_times": {"morning": "08:30"}}

    # A medicine that starts tomorrow is on the list, but not on today's checklist.
    later = await user.ok("POST", "/medications", json={**item, "start_date": tomorrow, "end_date": str(days_ago(-9))})
    assert (later["status"], later["frequency"]) == ("upcoming", "daily")
    assert (await user.ok("GET", "/medications/checklist"))["total"] == 0
    assert (await user.ok("GET", f"/medications/checklist?date={tomorrow}"))["doses"][0]["reminder_time"] == "08:30:00"

    # Only on some days of the week.
    chosen = await user.ok(
        "POST", "/medications", json={**item, "name": "D3", "frequency": "weekdays", "weekdays": [weekday]}
    )
    assert [d["name"] for d in (await user.ok("GET", "/medications/checklist"))["doses"]] == ["D3"]
    other_day = weekday % 7 + 1
    moved = await user.ok("PATCH", f"/medications/{chosen['id']}", json={"weekdays": [other_day]})
    assert moved["weekdays"] == [other_day]
    assert (await user.ok("GET", "/medications/checklist"))["total"] == 0

    # Stopping keeps it in the list of stopped medicines, and it can be started again.
    row = {"user_id": user.id, "name": "Folic acid", "times": ["night"], "start_date": str(days_ago(5))}
    old = (await user.rest("POST", "medications", json=row)).json()[0]["id"]
    await user.ok("DELETE", f"/medications/{old}")
    assert [m["name"] for m in await user.ok("GET", "/medications?stopped=true")] == ["Folic acid"]
    again = await user.ok("POST", f"/medications/{old}/restart")
    assert (again["status"], again["start_date"], again["times"]) == ("active", str(today), ["night"])
    assert await user.ok("GET", "/medications?stopped=true") == []
    assert (await user.call("POST", f"/medications/{old}/restart")).status_code == 422

    for bad in (
        {"start_date": str(days_ago(1))},
        {"end_date": str(days_ago(1))},
        {"frequency": "weekdays"},
        {"frequency": "weekdays", "weekdays": [8]},
        {"frequency": "hourly"},
        {"reminder_times": {"morning": "25:00"}},
        {"name": ""},
    ):
        assert (await user.call("POST", "/medications", json={**item, **bad})).status_code == 422, bad
    assert (await user.call("PATCH", f"/medications/{again['id']}", json={"times": None})).status_code == 422
