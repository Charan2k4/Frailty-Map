"""Workflow 4: history -> a lasting change -> alert -> caregiver review -> closed (real Supabase)."""

import asyncio

import pytest

from tests.conftest import REQUIRED_ANSWERS, connect

pytestmark = pytest.mark.integration

LESS = {**REQUIRED_ANSWERS, "mobility_walking": "none", "wellbeing_mood": "very_low"}
del LESS["mobility_balance"]


async def record(person, days_ago, days, answers):
    days = list(days)
    for i in range(0, len(days), 8):
        await asyncio.gather(*(person.record_past_day(days_ago(n), answers) for n in days[i : i + 8]))


async def test_from_a_lasting_change_to_a_reviewed_alert(make_person, today, days_ago):
    elder, carer = await asyncio.gather(make_person("Asha Rao"), make_person("Meera Iyer", "caregiver"))
    await connect(elder, carer, share_checkins=True)
    usual = {**REQUIRED_ANSWERS, "mobility_walking": "20_40"}
    await record(elder, days_ago, range(7, 21), usual)
    await record(elder, days_ago, (3, 2, 1), LESS)

    base = f"/care/people/{elder.id}"
    trends = await carer.ok("GET", f"{base}/trends")
    checks = {c["key"]: c for c in trends["attention"]["checks"]}
    # Three low days are not enough to say anything.
    assert trends["attention"]["alerts"] == []
    assert (checks["walking"]["status"], checks["walking"]["recorded_days"]) == ("insufficient", 3)

    # Two more, one of them today through the normal route: the alert is made when the check-in is sent.
    await record(elder, days_ago, (4,), LESS)
    await elder.ok("POST", f"/checkins/{today}/submit", json={"answers": LESS})
    alerts = {a["rule_key"]: a for a in await carer.ok("GET", f"{base}/alerts")}
    assert set(alerts) == {"walking", "mood"}
    walking = alerts["walking"]
    assert (walking["status"], walking["reason"]) == ("open", "change")
    assert (walking["usual_text"], walking["recent_text"]) == ("Around 20–40 minutes.", "I didn't take a walk today.")
    assert (walking["matching_days"], walking["recorded_days"]) == (5, 5)
    assert (alerts["mood"]["reason"], alerts["mood"]["recent_text"]) == ("level", "Lonely")

    # Both sides are told once, however often reminders are worked out.
    for person, start in ((carer, "Asha Rao: "), (elder, "")):
        await person.ok("POST", "/notifications/sync")
        items = (await person.ok("POST", "/notifications/sync"))["items"]
        assert [n["title"] for n in items].count(f"{start}Walking has changed") == 1
    assert (await carer.ok("GET", f"{base}/overview"))["person"]["attention_count"] == 2

    # The caregiver reviews it.
    url = f"{base}/alerts/{walking['id']}/review"
    seen = await carer.ok("POST", url, json={"status": "acknowledged", "note": "I will call the doctor."})
    assert (seen["status"], seen["reviewed_by_name"], seen["note"]) == (
        "acknowledged",
        "Meera Iyer",
        "I will call the doctor.",
    )
    assert (await elder.ok("GET", "/alerts"))[0]["status"] in ("acknowledged", "open")
    statuses = {n["title"]: n["status"] for n in (await carer.ok("GET", "/notifications"))["items"]}
    assert statuses["Asha Rao: Walking has changed"] == "done"

    closed = await carer.ok("POST", url, json={"status": "resolved"})
    assert (closed["status"], closed["resolution"], closed["note"]) == (
        "resolved",
        "reviewed",
        "I will call the doctor.",
    )
    after = await elder.ok("GET", "/analytics/trends")
    assert {c["key"]: c["status"] for c in after["attention"]["checks"]}["walking"] == "reviewed"  # not raised again
    history = await elder.ok("GET", "/alerts?include_resolved=true")
    assert {a["rule_key"]: a["status"] for a in history} == {"walking": "resolved", "mood": "open"}

    # Mood returns to normal: that alert closes by itself, and stays in the history.
    for n in (3, 2, 1):
        await elder.ok("PATCH", f"/checkins/{days_ago(n)}", json={"answers": {"wellbeing_mood": "good"}})
    history = {a["rule_key"]: a for a in await elder.ok("GET", "/alerts?include_resolved=true")}
    assert (history["mood"]["status"], history["mood"]["resolution"]) == ("resolved", "back_to_usual")

    assert (await carer.call("POST", url, json={"status": "open"})).status_code == 422
    missing = f"{base}/alerts/00000000-0000-0000-0000-000000000000/review"
    assert (await carer.call("POST", missing, json={"status": "resolved"})).status_code == 404


async def test_one_bad_day_is_not_an_alert_and_alerts_cannot_be_forged(person, other, today, days_ago):
    await record(person, days_ago, range(1, 21), REQUIRED_ANSWERS)
    await person.ok("POST", f"/checkins/{today}/submit", json={"answers": {**LESS, "hydration_glasses": 0}})
    trends = await person.ok("GET", "/analytics/trends")
    assert trends["attention"]["alerts"] == []
    checks = {c["key"]: c["status"] for c in trends["attention"]["checks"]}
    assert checks.pop("time_with_others") == "insufficient"  # an optional question that was never answered
    assert set(checks.values()) == {"steady"}

    forged = {"user_id": person.id, "rule_key": "walking", "question_key": "x", "section_key": "x", "title": "x"}
    forged |= {"message": "x", "suggestion": "x", "reason": "level", "reference_value": 1, "recent_text": "x"}
    forged |= {"matching_days": 1, "recorded_days": 1, "observed_from": str(today), "observed_to": str(today)}
    for who in (person, other):
        assert (await who.rest("POST", "health_alerts", json=forged)).status_code == 403
        assert (await who.rest("PATCH", "alert_rules?key=eq.walking", json={"min_recent": 1})).status_code == 403
    assert (await other.rest("POST", "rpc/evaluate_health_alerts", json={"p_user_id": person.id})).status_code == 403
