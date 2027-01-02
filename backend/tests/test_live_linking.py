"""Caregiver accounts, invitation codes, approval and ending access (real Supabase)."""

import asyncio
import hashlib

import pytest

from tests.conftest import SECRET_KEY, SHARE_ALL, SHARED_TABLES, connect, rows

pytestmark = pytest.mark.integration

ELDER_ROUTES = [
    ("GET", "/analytics/home"),
    ("GET", "/analytics/trends"),
    ("GET", "/checkins/today"),
    ("GET", "/medications"),
    ("GET", "/schedules/plan"),
    ("GET", "/medical-tests"),
    ("GET", "/medical/conditions"),
    ("GET", "/exercises"),
    ("GET", "/alerts"),
    ("GET", "/caregivers"),
    ("POST", "/caregivers/invitations"),
]


async def test_caregiver_accounts_are_separate(make_person):
    carer = await make_person("Meera Iyer", "caregiver")
    session = await carer.ok("GET", "/auth/me")
    assert (session["profile"]["role"], session["cares_for"]) == ("caregiver", 0)
    assert await carer.ok("GET", "/care/people") == {"people": [], "requests": []}
    responses = await asyncio.gather(*(carer.call(method, path) for method, path in ELDER_ROUTES))
    assert [r.status_code for r in responses] == [403] * len(ELDER_ROUTES)


async def test_a_code_only_asks_and_the_person_decides(elder, make_person):
    carer = await make_person("Meera Iyer", "caregiver")
    made = await elder.ok("POST", "/caregivers/invitations")
    code = made["code"]
    assert len(code) == 9 and code[4] == "-"
    assert (await elder.ok("GET", "/caregivers"))["invitation"] == {"expires_at": made["expires_at"]}

    # Only a hash is stored, and nobody can read even that.
    stored = await elder.supabase.get(
        f"/rest/v1/caregiver_invitations?user_id=eq.{elder.id}&revoked_at=is.null", headers={"apikey": SECRET_KEY}
    )
    assert stored.json()[-1]["code_hash"] == hashlib.sha256(code.replace("-", "").encode()).hexdigest()
    assert (await elder.rest("GET", "caregiver_invitations?select=code_hash")).status_code == 403

    asked = await carer.ok("POST", "/care/requests", json={"code": code.lower(), "relationship": "Daughter"})
    assert asked["people"] == []
    assert "Asha" not in str(asked)  # the name stays private until they approve
    for path in ("overview", "trends", "checkins", "plan", "medical"):
        assert (await carer.call("GET", f"/care/people/{elder.id}/{path}")).status_code == 403
    counts = await asyncio.gather(*(rows(carer, elder, t) for ts in SHARED_TABLES.values() for t in ts))
    assert sum(counts) == 0

    waiting = await elder.ok("GET", "/caregivers")
    [request] = waiting["requests"]
    assert waiting["invitation"] is None  # used up
    assert (request["caregiver_name"], request["caregiver_email"]) == ("Meera Iyer", carer.email)
    assert request["relationship"] == "Daughter"
    told = await elder.ok("GET", "/notifications")
    assert "Meera Iyer is asking to see your records" in [n["title"] for n in told["items"]]

    # The caregiver cannot say yes to their own request, through the API or directly.
    body = {"p_request_id": request["id"], "p_approve": True, "p_sharing": SHARE_ALL}
    assert (await carer.rest("POST", "rpc/decide_caregiver_request", json=body)).is_error
    link = {"user_id": elder.id, "caregiver_id": carer.id, "caregiver_name": "Me", **SHARE_ALL}
    assert (await carer.rest("POST", "caregiver_links", json=link)).status_code == 403

    # Refused: still no access, and the code cannot be used again.
    await elder.ok("POST", f"/caregivers/requests/{request['id']}/reject")
    assert (await carer.ok("GET", "/care/people"))["requests"][0]["status"] == "rejected"
    assert (await carer.call("GET", f"/care/people/{elder.id}/overview")).status_code == 403
    again = await elder.call("POST", f"/caregivers/requests/{request['id']}/approve", json=SHARE_ALL)
    assert again.status_code == 404


@pytest.mark.parametrize("who", ["elder", "caregiver"])
async def test_ending_access_works_at_once_from_either_side(elder, make_person, who):
    carer = await make_person("Meera Iyer", "caregiver")
    link = await connect(elder, carer, **SHARE_ALL)
    await carer.ok("POST", "/notifications/sync")
    about = f"notifications?subject_user_id=eq.{elder.id}"
    assert len((await carer.rest("GET", about)).json()) >= 1

    if who == "elder":
        await elder.ok("DELETE", f"/caregivers/{link}")
        assert link not in [c["id"] for c in (await elder.ok("GET", "/caregivers"))["caregivers"]]
    else:
        await carer.ok("DELETE", f"/care/people/{elder.id}")

    base = f"/care/people/{elder.id}"
    paths = ["overview", "trends", "checkins", "plan", "medications", "medical", "alerts", "medical-tests"]
    responses = await asyncio.gather(*(carer.call("GET", f"{base}/{p}") for p in paths))
    assert [r.status_code for r in responses] == [403] * len(paths)
    tables = [t for ts in SHARED_TABLES.values() for t in ts]
    assert sum(await asyncio.gather(*(rows(carer, elder, t) for t in tables))) == 0
    assert (await carer.rest("GET", f"profiles?id=eq.{elder.id}")).json() == []
    assert (await carer.rest("GET", about)).json() == []
    assert (await carer.ok("GET", "/care/people"))["people"] == []
    assert (await carer.rest("POST", "rpc/evaluate_health_alerts", json={"p_user_id": elder.id})).status_code == 403
    assert (await elder.call("DELETE", f"/caregivers/{link}")).status_code == 404


async def test_code_rules(elder, make_person):
    carer, second = await make_person("Meera Iyer", "caregiver"), await make_person("Dev", "caregiver")

    async def ask(who, code):
        response = await who.call("POST", "/care/requests", json={"code": code})
        return response.status_code, response.json().get("error", {}).get("code")

    replaced = (await elder.ok("POST", "/caregivers/invitations"))["code"]
    code = (await elder.ok("POST", "/caregivers/invitations"))["code"]
    assert await ask(carer, replaced) == (422, "invalid_code")
    assert await ask(elder, code) == (422, "own_code")
    assert (await ask(carer, code))[0] == 201
    assert await ask(second, code) == (422, "invalid_code")  # works once
    third = (await elder.ok("POST", "/caregivers/invitations"))["code"]
    assert await ask(carer, third) == (409, "already_requested")

    expired = (await elder.ok("POST", "/caregivers/invitations"))["code"]
    update = await elder.supabase.patch(
        f"/rest/v1/caregiver_invitations?user_id=eq.{elder.id}&used_at=is.null&revoked_at=is.null",
        headers={"apikey": SECRET_KEY},
        json={"expires_at": "2026-01-01T00:00:00Z"},
    )
    assert update.is_success
    assert await ask(second, expired) == (422, "invalid_code")
    assert (await elder.ok("GET", "/caregivers"))["invitation"] is None

    cancelled = (await elder.ok("POST", "/caregivers/invitations"))["code"]
    await elder.ok("DELETE", "/caregivers/invitations")
    assert await ask(second, cancelled) == (422, "invalid_code")

    # The caregiver can take a request back.
    [mine] = (await carer.ok("GET", "/care/people"))["requests"]
    await carer.ok("DELETE", f"/care/requests/{mine['id']}")
    assert mine["id"] not in [r["id"] for r in (await elder.ok("GET", "/caregivers"))["requests"]]

    # Guessing is stopped after ten wrong codes in an hour (three were used above).
    guesses = [await ask(second, f"AAAA-{n}AAA") for n in range(2, 9)]
    assert {g[1] for g in guesses} == {"invalid_code"}
    valid = (await elder.ok("POST", "/caregivers/invitations"))["code"]
    assert await ask(second, valid) == (429, "too_many_tries")


async def test_an_older_adult_can_also_care_for_someone(elder, make_person):
    """The Caregiver view button in the older adult's own screens."""
    partner = await make_person("Mohan Rao")
    assert (await partner.ok("GET", "/auth/me"))["cares_for"] == 0
    await connect(elder, partner, share_checkins=True)
    session = await partner.ok("GET", "/auth/me")
    assert (session["profile"]["role"], session["cares_for"]) == ("elderly", 1)
    assert (await partner.ok("GET", "/care/people"))["people"][0]["full_name"] == "Asha Rao"
    assert (await partner.ok("GET", "/analytics/home"))["full_name"] == "Mohan Rao"  # their own page is unchanged
    assert (await partner.ok("GET", "/schedules")) == []


async def test_caregivers_cannot_see_each_others_people(elder, make_person):
    first, stranger = await make_person("Meera Iyer", "caregiver"), await make_person("Stranger", "caregiver")
    await connect(elder, first, **SHARE_ALL)
    assert (await stranger.call("GET", f"/care/people/{elder.id}/overview")).status_code == 403
    for table in ("caregiver_links", "caregiver_access_requests", "caregiver_invitations", "health_alerts"):
        assert (await stranger.rest("GET", f"{table}?select=id")).json() == [], table
    assert (await stranger.call("GET", "/care/people/not-an-id/overview")).status_code == 422
