"""Home and Trends built from real database records (real Supabase)."""

import asyncio

import pytest

from tests.conftest import REQUIRED_ANSWERS

pytestmark = pytest.mark.integration


async def test_new_account_shows_nothing_rather_than_zeros(other):
    home = await other.ok("GET", "/analytics/home")
    assert (home["checkin_status"], home["week"]["completed"], home["week"]["days_so_far"]) == ("not_started", 0, 1)
    assert home["medication"]["total"] == 0
    for period in ("week", "month", "six_months", "year"):
        trends = await other.ok("GET", f"/analytics/trends?period={period}")
        assert trends["completion"]["counted_days"] == 0
        assert trends["attention"]["alerts"] == []
        assert {c["status"] for c in trends["attention"]["checks"]} == {"insufficient"}
        for q in trends["questions"]:
            assert set(map(str, q["values"])) == {"None"}
            assert (q["summary"]["average"], q["comparison"]) == (None, None)


async def test_trends_follow_the_recorded_days(person, days_ago):
    """35 days: steady for four weeks, then using a stick and drinking less. Day 2 is missed."""
    usual = {**REQUIRED_ANSWERS, "hydration_glasses": 7}
    lately = {**REQUIRED_ANSWERS, "hydration_glasses": 4, "mobility_balance": "walker_or_stick"}
    days = [n for n in range(1, 35) if n != 2]
    for i in range(0, len(days), 8):
        await asyncio.gather(
            *(person.record_past_day(days_ago(n), lately if n < 7 else usual) for n in days[i : i + 8])
        )

    week = await person.ok("GET", "/analytics/trends?period=week")
    q = {x["key"]: x for x in week["questions"]}
    assert (week["completion"]["completed"], week["completion"]["previous_completed"]) == (5, 7)
    water = [v and v["average"] for v in q["hydration_glasses"]["values"]]
    assert water == [4, 4, 4, 4, None, 4, None]
    assert (q["hydration_glasses"]["summary"]["average"], q["hydration_glasses"]["previous"]["average"]) == (4, 7)
    assert q["hydration_glasses"]["comparison"].startswith("Lower than the period before")
    assert "appetite_reason" not in q

    alerts = {a["rule_key"]: a for a in week["attention"]["alerts"]}
    assert set(alerts) == {"balance", "water"}
    assert (alerts["balance"]["usual_text"], alerts["balance"]["recent_text"]) == (
        "Completely independent and steady.",
        "Needed a walker or stick.",
    )
    assert (alerts["water"]["usual_text"], alerts["water"]["recent_text"]) == ("About 7 glasses", "About 4 glasses")
    assert (alerts["water"]["matching_days"], alerts["water"]["recorded_days"]) == (5, 5)
    checks = {c["key"]: c["status"] for c in week["attention"]["checks"]}
    assert (checks["balance"], checks["walking"], checks["sleep"]) == ("attention", "steady", "steady")
    assert week["attention"]["pending_validation"] is True

    month = await person.ok("GET", "/analytics/trends?period=month")
    assert month["completion"]["completed"] == 28
    half = await person.ok("GET", "/analytics/trends?period=six_months")
    assert sum(b["completed"] for b in half["completion"]["values"]) == 33
    balance = next(x for x in half["questions"] if x["key"] == "mobility_balance")
    assert balance["values"][-1]["counts"] == {"walker_or_stick": 5}
    assert balance["values"][0] is None

    home = await person.ok("GET", "/analytics/home")
    glance = {g["key"]: g for g in home["glance"]}
    assert glance["hydration_glasses"]["summary"]["recorded_days"] == 5


async def test_a_full_year_is_not_cut_short(make_person, days_ago):
    """More answers than the REST row limit (1000) must all be counted."""
    user = await make_person()
    days = list(range(0, 440, 4))
    for i in range(0, len(days), 10):
        await asyncio.gather(*(user.record_past_day(days_ago(n), REQUIRED_ANSWERS) for n in days[i : i + 10]))
    year = await user.ok("GET", "/analytics/trends?period=year")
    in_window = sum(str(days_ago(n)) >= year["start"] for n in days)
    assert year["completion"]["completed"] == in_window
    assert len(REQUIRED_ANSWERS) * len(days) > 1000
    for q in year["questions"]:
        if q["key"] in REQUIRED_ANSWERS:
            assert q["summary"]["recorded_days"] == in_window
