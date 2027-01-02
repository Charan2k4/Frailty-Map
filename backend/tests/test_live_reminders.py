"""Workflow 3: schedules, medical tests, reminders, and marking them done (real Supabase)."""

import asyncio

import pytest

from tests.conftest import connect

pytestmark = pytest.mark.integration


async def sync(person) -> dict:
    items = (await person.ok("POST", "/notifications/sync"))["items"]
    return {n["title"]: n for n in items}


async def test_from_a_schedule_to_a_finished_reminder(make_person, today, days_ago):
    user = await make_person("Asha Rao")
    medicine = {"name": "Calcium", "dosage": "500 mg", "times": ["morning"], "reminder_times": {"morning": "00:00"}}
    exercise = {"title": "Chair exercises", "kind": "exercise", "schedule_date": str(today), "start_time": "09:00"}
    visit = {"title": "Physio", "kind": "physiotherapy", "schedule_date": str(days_ago(-1)), "location": "City Clinic"}
    await asyncio.gather(
        user.ok("POST", "/medications", json=medicine),
        user.ok("POST", "/schedules", json=exercise),
        user.ok("POST", "/schedules", json=visit),
        user.ok("POST", "/medical-tests", json={"name": "Blood test", "next_due_on": str(days_ago(-3))}),
    )
    plan = await user.ok("GET", "/schedules/plan")
    assert [(o["title"], o["status"]) for o in plan["today"]] == [("Chair exercises", None)]
    assert [(o["title"], o["date"]) for o in plan["upcoming"]] == [("Physio", str(days_ago(-1)))]
    assert (plan["medicines"]["total"], plan["tests"][0]["status"], plan["missed"]) == (1, "due_soon", [])

    first = await sync(user)
    titles = {"Morning medicines", "Today: Chair exercises", "Tomorrow: Physio", "Blood test is coming up"}
    assert titles <= set(first)
    assert first["Morning medicines"]["body"] == "Calcium 500 mg at 12:00 am"
    assert {first[t]["can_complete"] for t in titles - {"Tomorrow: Physio"}} == {True}
    again = await sync(user)
    assert {n["id"] for n in again.values()} == {n["id"] for n in first.values()}  # nothing is added twice

    # Marking a reminder done records the real thing.
    for title in ("Morning medicines", "Today: Chair exercises", "Blood test is coming up"):
        await user.ok("POST", f"/notifications/{first[title]['id']}/done")
    plan = await user.ok("GET", "/schedules/plan")
    assert (plan["medicines"]["taken"], plan["today"][0]["status"]) == (1, "done")
    assert (plan["tests"][0]["status"], plan["tests"][0]["last_completed_on"]) == ("completed", str(today))
    after = await sync(user)
    assert {after[t]["status"] for t in titles - {"Tomorrow: Physio"}} == {"done"}
    twice = await user.call("POST", f"/notifications/{first['Morning medicines']['id']}/done")
    assert twice.status_code == 422

    # Undoing on the page itself brings the reminder back.
    item = plan["today"][0]["schedule_id"]
    await user.ok("DELETE", f"/schedules/{item}/days/{today}")
    assert (await sync(user))["Today: Chair exercises"]["status"] == "active"
    await user.ok("PUT", f"/schedules/{item}/days/{today}", json={"status": "skipped"})
    assert (await sync(user))["Today: Chair exercises"]["status"] == "done"

    # Reading.
    unread = (await user.ok("GET", "/notifications"))["unread"]
    assert unread >= 1
    one = (await sync(user))["Tomorrow: Physio"]["id"]
    assert (await user.ok("POST", "/notifications/read", json={"ids": [one]}))["unread"] == unread - 1
    assert (await user.ok("POST", "/notifications/read", json={}))["unread"] == 0


async def test_schedule_marks_and_missed_items(person, today, days_ago):
    row = {"user_id": person.id, "title": "Walk", "kind": "exercise", "schedule_date": str(days_ago(9))}
    [walk] = (await person.rest("POST", "schedules", json={**row, "repeats": "daily"})).json()
    base = f"/schedules/{walk['id']}/days"
    assert (await person.ok("GET", "/schedules/plan"))["missed"] == []  # it was only added today

    await person.ok("PUT", f"{base}/{days_ago(1)}", json={"status": "done"})
    assert (await person.call("PUT", f"{base}/{days_ago(8)}", json={"status": "done"})).status_code == 422
    assert (await person.call("PUT", f"{base}/{days_ago(-1)}", json={"status": "done"})).status_code == 422
    assert (await person.call("PUT", f"{base}/{today}", json={"status": "maybe"})).status_code == 422
    once = await person.ok("POST", "/schedules", json={"title": "Visit", "schedule_date": str(today)})
    wrong = f"/schedules/{once['id']}/days/{days_ago(1)}"
    assert (await person.call("PUT", wrong, json={"status": "done"})).status_code == 422
    edited = {"title": "Visit Ravi", "kind": "other", "schedule_date": str(days_ago(-2)), "start_time": "16:00"}
    assert (await person.ok("PUT", f"/schedules/{once['id']}", json=edited))["next_date"] == str(days_ago(-2))
    await person.ok("DELETE", f"/schedules/{once['id']}")
    assert (await person.call("DELETE", f"/schedules/{once['id']}")).status_code == 404


async def test_medical_tests_only_hold_what_was_entered(person, today, days_ago):
    async def add(name, last=None, due=None):
        item = {"name": name, "last_completed_on": last and str(last), "next_due_on": due and str(due)}
        return await person.ok("POST", "/medical-tests", json=item)

    plain = await add("Eye check")
    assert (plain["status"], plain["next_due_on"]) == ("no_date", None)  # no date is ever suggested
    await add("Dental", last=days_ago(20))
    late = await add("HbA1c", last=days_ago(100), due=days_ago(10))
    await add("Heart scan", due=days_ago(-60))
    found = [(t["name"], t["status"]) for t in await person.ok("GET", "/medical-tests")]
    assert found == [
        ("HbA1c", "overdue"),
        ("Heart scan", "upcoming"),
        ("Eye check", "no_date"),
        ("Dental", "completed"),
    ]

    url = f"/medical-tests/{late['id']}"
    done = await person.ok(
        "POST", f"{url}/complete", json={"completed_on": str(today), "next_due_on": str(days_ago(-90))}
    )
    assert (done["status"], done["last_completed_on"], done["next_due_on"]) == (
        "upcoming",
        str(today),
        str(days_ago(-90)),
    )
    for bad in ({"completed_on": str(days_ago(-1))}, {"completed_on": str(today), "next_due_on": str(today)}, {}):
        assert (await person.call("POST", f"{url}/complete", json=bad)).status_code == 422
    assert (await person.call("PUT", url, json={"name": "", "next_due_on": None})).status_code == 422
    changed = await person.ok("PUT", url, json={"name": "HbA1c", "instructions": "Do not eat before the test."})
    assert (changed["next_due_on"], changed["instructions"]) == (None, "Do not eat before the test.")
    await person.ok("DELETE", url)
    assert (await person.call("DELETE", url)).status_code == 404


async def test_a_caregiver_is_reminded_only_about_what_is_shared(make_person, days_ago):
    elder, carer = await asyncio.gather(make_person("Asha Rao"), make_person("Meera Iyer", "caregiver"))
    await elder.ok(
        "POST", "/schedules", json={"title": "Eye doctor", "kind": "appointment", "schedule_date": str(days_ago(-1))}
    )
    [row] = (
        await elder.rest(
            "POST",
            "medications",
            json={"user_id": elder.id, "name": "Iron", "times": ["morning"], "start_date": str(days_ago(3))},
        )
    ).json()
    link = await connect(elder, carer, share_schedule=True)
    found = await sync(carer)
    assert set(found) == {"Asha Rao said yes", "Asha Rao: Tomorrow: Eye doctor"}
    assert found["Asha Rao: Tomorrow: Eye doctor"]["link"] == f"/caregiver/{elder.id}/schedule"

    await elder.ok("PUT", f"/caregivers/{link}/sharing", json={"share_medicines": True})
    found = await sync(carer)
    assert found["Asha Rao: 1 medicine not marked yesterday"]["can_complete"] is False
    assert found["Asha Rao: Tomorrow: Eye doctor"]["status"] == "expired"  # no longer shared
    assert row["name"] not in str(found)

    # Nobody can read, finish or invent somebody else's notifications.
    [mine] = [n for n in (await elder.ok("GET", "/notifications"))["items"] if n["kind"] == "access"][:1]
    assert (await carer.call("POST", f"/notifications/{mine['id']}/done")).status_code == 404
    fake = {"user_id": elder.id, "kind": "access", "title": "Call this number", "dedupe_key": "fake"}
    assert (await carer.rest("POST", "notifications", json=fake)).status_code == 403
