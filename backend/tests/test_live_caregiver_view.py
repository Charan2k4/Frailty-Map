"""What a caregiver sees, may change, and never can (real Supabase)."""

import asyncio

import pytest

from tests.conftest import SHARE_ALL, SHARED_TABLES, connect, rows

pytestmark = pytest.mark.integration


async def test_the_caregiver_dashboard(elder, make_person, today):
    carer = await make_person("Meera Iyer", "caregiver")
    await connect(elder, carer, **SHARE_ALL)
    assert (await carer.ok("GET", "/auth/me"))["cares_for"] == 1
    [person] = (await carer.ok("GET", "/care/people"))["people"]
    assert (person["full_name"], person["relationship"]) == ("Asha Rao", "Daughter")
    assert (person["checkin_status"], person["last_checkin"], person["is_recent"]) == ("completed", str(today), True)

    base = f"/care/people/{elder.id}"
    view = await carer.ok("GET", f"{base}/overview")
    assert (view["medication"]["taken"], view["medication"]["total"]) == (1, 2)
    assert (view["message"]["answer_label"], view["message_date"]) == ("I would like to visit the temple.", str(today))
    assert view["exercises"][0]["repetitions"] == 9
    assert [o["title"] for o in view["schedule_today"]] == ["Morning walk"]
    assert [t["status"] for t in view["tests"]] == ["due_soon"]
    assert "1 of 2 medicines marked today" in [p["title"] for p in view["prompts"]]

    day = await carer.ok("GET", f"{base}/days/{today}")
    assert (day["checkin"]["status"], day["checkin"]["editable"]) == ("completed", False)
    assert day["medication"]["editable"] is False
    assert day["exercises"][0]["name"] == "Sit to stand"
    trends = await carer.ok("GET", f"{base}/trends?period=month")
    assert trends["completion"]["completed"] == 1
    assert len(trends["attention"]["checks"]) == 11
    assert (await carer.ok("GET", f"{base}/checkins")) == [{"date": str(today), "status": "completed"}]
    assert (await carer.ok("GET", f"{base}/medical"))["conditions"][0]["name"] == "Arthritis"
    assert (await carer.ok("GET", f"{base}/medications"))[0]["name"] == "Calcium"


async def test_a_caregiver_can_never_change_answers(elder, make_person, today):
    carer = await make_person("Meera Iyer", "caregiver")
    await connect(elder, carer, **SHARE_ALL)
    before = await elder.ok("GET", "/checkins/today")
    assert (
        await carer.call("PATCH", f"/checkins/{today}", json={"answers": {"hydration_glasses": 1}})
    ).status_code == 403
    mine = f"user_id=eq.{elder.id}"
    changes = {
        "checkin_responses": {"answer_label": "Changed"},
        "daily_checkins": {"status": "in_progress", "submitted_at": None},
        "medication_logs": {"status": "skipped"},
        "medications": {"name": "Changed"},
        "exercise_logs": {"repetitions": 99},
        "medical_conditions": {"name": "Changed"},
    }
    for table, change in changes.items():
        assert await rows(carer, elder, table) >= 1  # it can be read...
        assert (await carer.rest("PATCH", f"{table}?{mine}", json=change)).json() == [], table  # ...but not changed
        assert (await carer.rest("DELETE", f"{table}?{mine}")).json() == [], table
    planted = {"user_id": elder.id, "checkin_date": "2026-01-01"}
    assert (await carer.rest("POST", "daily_checkins", json=planted)).status_code == 403
    assert (await carer.rest("PATCH", f"profiles?id=eq.{elder.id}", json={"full_name": "X"})).json() == []
    # save_checkin always writes to the caller's own record, never to the person they care for.
    body = {"p_checkin_date": str(today), "p_answers": [{"key": "hydration_glasses", "value": "1"}]}
    await carer.rest("POST", "rpc/save_checkin", json=body)
    assert await elder.ok("GET", "/checkins/today") == before


async def test_only_what_is_shared_can_be_seen(elder, make_person):
    carer = await make_person("Meera Iyer", "caregiver")
    link = await connect(elder, carer, share_medicines=True)
    base = f"/care/people/{elder.id}"

    async def statuses():
        paths = {
            "share_checkins": "trends",
            "share_schedule": "plan",
            "share_medicines": "medications",
            "share_medical": "medical",
        }
        answers = await asyncio.gather(*(carer.call("GET", f"{base}/{p}") for p in paths.values()))
        return {k: r.status_code for k, r in zip(paths, answers, strict=True)}

    async def visible():
        found = {}
        for permission, tables in SHARED_TABLES.items():
            found[permission] = min(await asyncio.gather(*(rows(carer, elder, t) for t in tables))) > 0
        return found

    assert await statuses() == {**dict.fromkeys(SHARED_TABLES, 403), "share_medicines": 200}
    assert await visible() == {**dict.fromkeys(SHARED_TABLES, False), "share_medicines": True}
    view = await carer.ok("GET", f"{base}/overview")
    assert view["medication"]["total"] == 2
    assert [view[k] for k in ("week", "exercises", "schedule_today", "tests", "alerts", "message")] == [None] * 6
    assert (view["person"]["checkin_status"], view["person"]["last_checkin"]) == (None, None)

    # The person can change their mind at any time.
    await elder.ok("PUT", f"/caregivers/{link}/sharing", json={"share_checkins": True})
    assert await statuses() == {**dict.fromkeys(SHARED_TABLES, 403), "share_checkins": 200}
    assert await visible() == {**dict.fromkeys(SHARED_TABLES, False), "share_checkins": True}
    bad = await elder.call("PUT", f"/caregivers/{link}/sharing", json={"can_manage_schedule": True})
    assert bad.status_code == 422
    # A caregiver cannot give themselves more.
    assert (await carer.rest("PATCH", f"caregiver_links?id=eq.{link}", json={"share_medical": True})).json() == []
    assert (await carer.call("PUT", f"/caregivers/{link}/sharing", json=SHARE_ALL)).status_code == 403


async def test_managing_the_schedule_needs_permission_and_is_never_silent(elder, make_person, today):
    carer = await make_person("Meera Iyer", "caregiver")
    link = await connect(elder, carer, share_schedule=True)
    base = f"/care/people/{elder.id}"
    visit = {"title": "Eye doctor", "kind": "appointment", "schedule_date": str(today)}
    assert (await carer.call("POST", f"{base}/schedules", json=visit)).status_code == 403
    assert (await carer.call("POST", f"{base}/medical-tests", json={"name": "X-ray"})).status_code == 403

    await elder.ok("PUT", f"/caregivers/{link}/sharing", json={"share_schedule": True, "can_manage_schedule": True})
    added = await carer.ok("POST", f"{base}/schedules", json=visit)
    await carer.ok("PUT", f"{base}/schedules/{added['id']}", json={**visit, "title": "Eye clinic"})
    test = await carer.ok("POST", f"{base}/medical-tests", json={"name": "X-ray", "next_due_on": str(today)})
    done = await carer.ok("POST", f"{base}/medical-tests/{test['id']}/complete", json={"completed_on": str(today)})
    assert (done["status"], done["last_completed_on"]) == ("completed", str(today))
    assert "Eye clinic" in [o["title"] for o in (await elder.ok("GET", "/schedules/plan"))["today"]]
    await carer.ok("DELETE", f"{base}/schedules/{added['id']}")
    await carer.ok("DELETE", f"{base}/medical-tests/{test['id']}")

    told = {n["title"] for n in (await elder.ok("POST", "/notifications/sync"))["items"]}
    assert {
        "Meera Iyer added: Eye doctor",
        "Meera Iyer changed: Eye clinic",
        "Meera Iyer removed: Eye clinic",
        "Meera Iyer added: X-ray",
        "Meera Iyer changed: X-ray",
        "Meera Iyer removed: X-ray",
    } <= told
