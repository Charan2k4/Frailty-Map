"""Accounts, tokens and privacy between users (real Supabase)."""

import asyncio

import pytest

from app.core.config import get_settings
from tests.conftest import supabase_client

pytestmark = pytest.mark.integration

PRIVATE_TABLES = [
    "emergency_contacts",
    "medical_conditions",
    "medical_history",
    "medications",
    "medication_logs",
    "daily_checkins",
    "checkin_responses",
    "mobility_assessments",
    "exercise_logs",
    "schedules",
    "schedule_logs",
    "medical_tests",
    "user_preferences",
    "notifications",
]
CARE_TABLES = ["caregiver_invitations", "caregiver_access_requests", "caregiver_links", "health_alerts", "alert_rules"]


@pytest.fixture(scope="module")
async def records(person):
    """One row in every private table, belonging to `person`."""
    ids = {}
    ids["contact"] = (
        await person.ok("POST", "/profile/emergency-contacts", json={"name": "Ravi", "phone": "98765 43210"})
    )["id"]
    ids["condition"] = (await person.ok("POST", "/medical/conditions", json={"name": "Arthritis"}))["id"]
    ids["history"] = (await person.ok("POST", "/medical/history", json={"title": "Hip surgery"}))["id"]
    ids["medicine"] = (await person.ok("POST", "/medications", json={"name": "Vitamin D", "times": ["morning"]}))["id"]
    ids["schedule"] = (
        await person.ok("POST", "/schedules", json={"title": "Walk", "schedule_date": "2026-01-01", "repeats": "daily"})
    )["id"]
    ids["test"] = (await person.ok("POST", "/medical-tests", json={"name": "Blood test"}))["id"]
    await person.ok("PUT", "/preferences", json={"text_size": "large"})
    ids["today"] = (await person.ok("GET", "/checkins/today"))["date"]
    await person.ok("PATCH", f"/checkins/{ids['today']}", json={"answers": {"mobility_walking": "none"}})
    await person.ok("PUT", f"/medications/{ids['medicine']}/doses/{ids['today']}/morning", json={"status": "taken"})
    await person.ok("PUT", f"/schedules/{ids['schedule']}/days/{ids['today']}", json={"status": "skipped"})
    await person.rest(
        "POST",
        "notifications",
        json={"user_id": person.id, "kind": "checkin", "title": "Private", "dedupe_key": "test"},
    )
    ids["exercise"] = (await person.ok("GET", "/exercises"))["exercises"][0]["id"]
    await person.ok("PUT", f"/exercises/{ids['exercise']}/logs/{ids['today']}", json={"repetitions": 5})
    return ids


async def test_registering_creates_a_profile(person):
    profile = (await person.ok("GET", "/auth/me"))["profile"]
    assert (profile["id"], profile["email"]) == (person.id, person.email)
    assert (profile["full_name"], profile["timezone"], profile["role"]) == ("Asha Rao", "Asia/Kolkata", "elderly")


async def test_text_size_is_remembered(person, other, records):
    assert (await person.ok("GET", "/auth/me"))["text_size"] == "large"
    assert (await other.ok("GET", "/auth/me"))["text_size"] is None
    assert (await person.call("PUT", "/preferences", json={"text_size": "huge"})).status_code == 422


async def test_a_changed_token_is_rejected(person):
    head, body, signature = person.token.split(".")
    bad = f"{head}.{body}.{signature[:-4]}{'AAAA' if signature[-4:] != 'AAAA' else 'BBBB'}"
    response = await person.api.get("/profile", headers={"Authorization": f"Bearer {bad}"})
    assert response.status_code == 401


async def test_the_api_never_shows_another_users_records(records, other):
    for path in ("/profile/emergency-contacts", "/medical/conditions", "/medical/history", "/medications"):
        assert await other.ok("GET", path) == []
    assert await other.ok("GET", "/schedules") == []
    assert await other.ok("GET", "/exercises/logs") == []
    assert await other.ok("GET", "/mobility/assessments") == []
    day = await other.ok("GET", f"/checkins/{records['today']}")
    assert (day["status"], day["answers"]) == ("not_started", {})


async def test_the_api_cannot_change_another_users_records(records, other, person):
    calls = [
        ("PUT", f"/profile/emergency-contacts/{records['contact']}", {"name": "X", "phone": "12345"}),
        ("DELETE", f"/profile/emergency-contacts/{records['contact']}", None),
        ("PUT", f"/medical/conditions/{records['condition']}", {"name": "X"}),
        ("DELETE", f"/medical/conditions/{records['condition']}", None),
        ("DELETE", f"/medical/history/{records['history']}", None),
        ("POST", f"/medications/{records['medicine']}/restart", None),
        ("PATCH", f"/medications/{records['medicine']}", {"name": "X"}),
        ("PATCH", f"/medications/{records['medicine']}", {"times": ["night"]}),
        ("DELETE", f"/medications/{records['medicine']}", None),
        ("PUT", f"/medications/{records['medicine']}/doses/{records['today']}/morning", {"status": "skipped"}),
        ("DELETE", f"/schedules/{records['schedule']}", None),
        ("PUT", f"/schedules/{records['schedule']}/days/{records['today']}", {"status": "done"}),
        ("PUT", f"/medical-tests/{records['test']}", {"name": "X"}),
        ("POST", f"/medical-tests/{records['test']}/complete", {"completed_on": records["today"]}),
        ("DELETE", f"/medical-tests/{records['test']}", None),
    ]
    for method, path, body in calls:
        response = await other.call(method, path, json=body)
        assert response.status_code == 404, f"{method} {path} -> {response.status_code}"
    assert (await person.ok("GET", "/medications"))[0]["name"] == "Vitamin D"
    assert (await person.ok("GET", "/medications/checklist"))["taken"] == 1


async def test_database_rules_hide_other_users_even_without_the_backend(records, person, other):
    async def check(table: str) -> None:
        assert len((await person.rest("GET", table)).json()) >= 1, f"{table} should have a row to protect"
        assert (await other.rest("GET", f"{table}?user_id=eq.{person.id}")).json() == [], table
        deleted = await other.rest("DELETE", f"{table}?user_id=eq.{person.id}")
        assert deleted.status_code == 403 or deleted.json() == [], table
        assert len((await person.rest("GET", table)).json()) >= 1, f"{table} row was deleted by another user"

    await asyncio.gather(*(check(table) for table in PRIVATE_TABLES))
    assert (await other.rest("GET", f"profiles?id=eq.{person.id}")).json() == []


async def test_database_rules_stop_writing_as_someone_else(records, person, other):
    row = {"user_id": person.id, "name": "Planted"}
    assert (await other.rest("POST", "medical_conditions", json=row)).status_code == 403
    # Own user_id, but someone else's medicine: blocked by the composite key.
    dose = {
        "user_id": other.id,
        "medication_id": records["medicine"],
        "log_date": "2026-01-01",
        "time_slot": "morning",
        "status": "taken",
    }
    assert (await other.rest("POST", "medication_logs", json=dose)).status_code == 409


async def test_health_records_function_respects_ownership(records, person, other):
    body = {"p_from": records["today"], "p_to": records["today"], "p_user_id": person.id}
    assert (await person.rest("POST", "rpc/get_health_records", json=body)).json()["checkins"]
    theirs = (await other.rest("POST", "rpc/get_health_records", json=body)).json()
    assert all(value == [] for value in theirs.values())


async def test_users_cannot_change_their_role_or_the_questionnaire(person):
    assert (await person.rest("PATCH", f"profiles?id=eq.{person.id}", json={"role": "caregiver"})).status_code == 403
    for table in ("checkin_questions", "exercises"):
        response = await person.rest("PATCH", f"{table}?is_active=eq.true", json={"is_active": False})
        assert response.status_code == 403


async def test_signed_out_visitors_can_read_nothing():
    tables = ["profiles", "checkin_questions", *PRIVATE_TABLES, *CARE_TABLES]
    headers = {"apikey": get_settings().supabase_publishable_key}
    async with supabase_client() as http:
        responses = await asyncio.gather(*(http.get(f"/rest/v1/{table}", headers=headers) for table in tables))
    assert {t: r.status_code for t, r in zip(tables, responses, strict=True)} == dict.fromkeys(tables, 401)
