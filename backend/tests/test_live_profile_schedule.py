"""Profile, medical details and schedule (real Supabase)."""

import pytest

pytestmark = pytest.mark.integration


async def test_update_profile(person):
    changed = await person.ok(
        "PATCH", "/profile", json={"full_name": "  Asha R. Rao ", "date_of_birth": "1950-02-03", "gender": "female"}
    )
    assert (changed["full_name"], changed["date_of_birth"]) == ("Asha R. Rao", "1950-02-03")
    assert changed["age"] >= 75
    assert (await person.ok("PATCH", "/profile", json={"phone": "040 123"}))["gender"] == "female"
    for bad in ({"timezone": "Mars/Olympus"}, {"full_name": ""}, {"full_name": None}, {"role": "caregiver"}):
        assert (await person.call("PATCH", "/profile", json=bad)).status_code == 422, bad


@pytest.mark.parametrize(
    ("path", "item", "change"),
    [
        ("/profile/emergency-contacts", {"name": "Ravi", "phone": "98765"}, {"name": "Ravi", "phone": "12345"}),
        ("/medical/conditions", {"name": "Arthritis"}, {"name": "Arthritis", "diagnosed_year": 2015}),
        (
            "/medical/history",
            {"title": "Knee surgery", "event_type": "surgery"},
            {"title": "Knee surgery", "event_type": "surgery", "event_date": "2019-05-01"},
        ),
    ],
)
async def test_profile_lists(person, path, item, change):
    created = await person.ok("POST", path, json=item)
    updated = await person.ok("PUT", f"{path}/{created['id']}", json=change)
    assert change.items() <= updated.items()
    assert [x["id"] for x in await person.ok("GET", path)] == [created["id"]]
    await person.ok("DELETE", f"{path}/{created['id']}")
    assert await person.ok("GET", path) == []
    assert (await person.call("DELETE", f"{path}/{created['id']}")).status_code == 404


async def test_the_same_condition_is_not_added_twice(person):
    await person.ok("POST", "/medical/conditions", json={"name": "Diabetes"})
    response = await person.call("POST", "/medical/conditions", json={"name": "diabetes"})
    assert (response.status_code, response.json()["error"]["code"]) == (409, "already_exists")


async def test_schedule_appears_on_the_home_screen(person, today, days_ago):
    async def add(**item):
        return await person.ok("POST", "/schedules", json=item)

    await add(title="Doctor", kind="appointment", schedule_date=str(days_ago(-5)), start_time="10:30")
    walk = await add(title="Morning walk", schedule_date=str(days_ago(30)), repeats="daily", start_time="07:00")
    await add(title="Old visit", kind="appointment", schedule_date=str(days_ago(3)))
    assert walk["next_date"] == str(today)

    assert [i["title"] for i in await person.ok("GET", "/schedules")] == ["Morning walk", "Doctor"]
    home = await person.ok("GET", "/analytics/home")
    assert [o["title"] for o in home["schedule_today"]] == ["Morning walk"]
    assert [(o["title"], o["date"]) for o in home["upcoming_appointments"]] == [("Doctor", str(days_ago(-5)))]

    bad = {"title": "X", "schedule_date": str(today), "repeats": "daily", "repeat_until": str(days_ago(1))}
    assert (await person.call("POST", "/schedules", json=bad)).status_code == 422
