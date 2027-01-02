"""Shared fixtures.

Offline tests need nothing. Integration tests (marked "integration") use the real
Supabase project from backend/.env: each module creates temporary accounts with
addresses ending in @frailtymap-tests.example.com and deletes them, with all their
data, at the end. Without SUPABASE_SECRET_KEY they are skipped.
"""

import asyncio
import os
import secrets
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import date, timedelta

import httpx
import pytest
import pytest_asyncio
from dotenv import dotenv_values

from app.core.config import BACKEND_DIR

_env = {**dotenv_values(BACKEND_DIR / ".env"), **os.environ}
SECRET_KEY = _env.get("SUPABASE_SECRET_KEY")
os.environ.setdefault("SUPABASE_URL", _env.get("SUPABASE_URL") or "https://offline.supabase.co")
os.environ.setdefault("SUPABASE_PUBLISHABLE_KEY", _env.get("SUPABASE_PUBLISHABLE_KEY") or "offline")

from app.core.config import get_settings  # noqa: E402
from app.core.http import create_http_client  # noqa: E402
from app.main import create_app  # noqa: E402
from app.utils.dates import today_in  # noqa: E402

TIMEZONE = "Asia/Kolkata"
EMAIL_DOMAIN = "frailtymap-tests.example.com"

REQUIRED_ANSWERS = {
    "mobility_walking": "10_20",
    "mobility_balance": "independent",
    "mobility_movement": "some",
    "mobility_independence": "few_tasks",
    "fatigue_level": "not_tired",
    "appetite_level": "usual",
    "appetite_meals": 3,
    "sleep_wakings": 2,
    "hydration_glasses": 6,
    "wellbeing_mood": "good",
}


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    if SECRET_KEY:
        return
    skip = pytest.mark.skip(reason="SUPABASE_SECRET_KEY is not set in backend/.env")
    for item in items:
        if item.get_closest_marker("integration"):
            item.add_marker(skip)


def supabase_client() -> httpx.AsyncClient:
    client = create_http_client()
    client.base_url, client.timeout = get_settings().supabase_url, 60
    return client


@pytest_asyncio.fixture(scope="session")
async def api() -> AsyncIterator[httpx.AsyncClient]:
    """The real application, called in-process."""
    app = create_app()
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://api/api/v1", timeout=60) as client:
            yield client


@dataclass
class Person:
    """A temporary account: call the API, or the database directly, as this user."""

    id: str
    email: str
    token: str
    api: httpx.AsyncClient
    supabase: httpx.AsyncClient

    async def call(self, method: str, path: str, **kwargs) -> httpx.Response:
        return await self.api.request(method, path, headers={"Authorization": f"Bearer {self.token}"}, **kwargs)

    async def ok(self, method: str, path: str, **kwargs):
        response = await self.call(method, path, **kwargs)
        assert response.is_success, f"{method} {path} -> {response.status_code}: {response.text}"
        return response.json() if response.content else None

    async def rest(self, method: str, path: str, **kwargs) -> httpx.Response:
        """Straight to Supabase, going around the backend, to test Row Level Security."""
        headers = {
            "apikey": get_settings().supabase_publishable_key,
            "Authorization": f"Bearer {self.token}",
            "Prefer": "return=representation",
        }
        return await self.supabase.request(method, f"/rest/v1/{path}", headers=headers, **kwargs)

    async def record_past_day(self, day: date, answers: dict, submit: bool = True) -> None:
        """Older days cannot be edited through the API, so history is written with the database function."""
        response = await self.rest(
            "POST",
            "rpc/save_checkin",
            json={
                "p_checkin_date": day.isoformat(),
                "p_answers": [{"key": k, "value": str(v)} for k, v in answers.items()],
                "p_submit": submit,
            },
        )
        assert response.is_success, response.text


@pytest_asyncio.fixture(scope="module")
async def make_person(api: httpx.AsyncClient):
    settings = get_settings()
    created: list[str] = []
    async with supabase_client() as supabase:

        async def make(name: str = "Test Person", role: str = "elderly") -> Person:
            email = f"{secrets.token_hex(8)}@{EMAIL_DOMAIN}"
            password = secrets.token_urlsafe(16)
            response = await supabase.post(
                "/auth/v1/admin/users",
                headers={"apikey": SECRET_KEY},
                json={
                    "email": email,
                    "password": password,
                    "email_confirm": True,
                    "user_metadata": {"full_name": name, "timezone": TIMEZONE, "role": role},
                },
            )
            assert response.is_success, response.text
            created.append(response.json()["id"])
            response = await supabase.post(
                "/auth/v1/token?grant_type=password",
                headers={"apikey": settings.supabase_publishable_key},
                json={"email": email, "password": password},
            )
            assert response.is_success, response.text
            session = response.json()
            return Person(session["user"]["id"], email, session["access_token"], api, supabase)

        try:
            yield make
        finally:
            removed = await asyncio.gather(
                *(supabase.delete(f"/auth/v1/admin/users/{i}", headers={"apikey": SECRET_KEY}) for i in created)
            )
            failed = [i for i, response in zip(created, removed, strict=True) if not response.is_success]
            assert not failed, f"Could not delete temporary accounts {failed}"


@pytest_asyncio.fixture(scope="module")
async def person(make_person) -> Person:
    return await make_person("Asha Rao")


@pytest_asyncio.fixture(scope="module")
async def other(make_person) -> Person:
    return await make_person("Someone Else")


SHARE_ALL = {
    "share_checkins": True,
    "share_medicines": True,
    "share_schedule": True,
    "share_medical": True,
    "can_manage_schedule": True,
}


async def connect(elder: Person, caregiver: Person, **sharing: bool) -> str:
    """Link two accounts the way people do it: code, request, approval. Returns the link id."""
    code = (await elder.ok("POST", "/caregivers/invitations"))["code"]
    await caregiver.ok("POST", "/care/requests", json={"code": code, "relationship": "Daughter"})
    [request] = (await elder.ok("GET", "/caregivers"))["requests"]
    linked = await elder.ok("POST", f"/caregivers/requests/{request['id']}/approve", json=sharing)
    return linked["caregivers"][-1]["id"]


@pytest_asyncio.fixture(scope="module")
async def elder(make_person):
    """An older adult with something in every kind of record."""
    user = await make_person("Asha Rao")
    today = (await user.ok("GET", "/checkins/today"))["date"]
    exercise = (await user.ok("GET", "/exercises"))["exercises"][0]["id"]
    answers = {**REQUIRED_ANSWERS, "wellbeing_message": "I would like to visit the temple."}

    async def medicine():
        added = await user.ok("POST", "/medications", json={"name": "Calcium", "times": ["morning", "night"]})
        await user.ok("PUT", f"/medications/{added['id']}/doses/{today}/morning", json={"status": "taken"})

    await asyncio.gather(
        user.ok("POST", f"/checkins/{today}/submit", json={"answers": answers}),
        medicine(),
        user.ok("PUT", f"/exercises/{exercise}/logs/{today}", json={"repetitions": 9}),
        user.ok("POST", "/schedules", json={"title": "Morning walk", "schedule_date": today}),
        user.ok("POST", "/medical-tests", json={"name": "Blood test", "next_due_on": today}),
        user.ok("POST", "/medical/conditions", json={"name": "Arthritis"}),
        user.ok("POST", "/medical/history", json={"title": "Hip surgery"}),
        user.ok("POST", "/profile/emergency-contacts", json={"name": "Ravi", "phone": "98765 43210"}),
    )
    return user


SHARED_TABLES = {
    "share_checkins": ["daily_checkins", "checkin_responses", "mobility_assessments", "exercise_logs"],
    "share_medicines": ["medications", "medication_logs"],
    "share_schedule": ["schedules", "medical_tests"],
    "share_medical": ["medical_conditions", "medical_history", "emergency_contacts"],
}


async def rows(viewer: Person, owner: Person, table: str) -> int:
    """How many of the owner's rows the viewer can read straight from the database."""
    return len((await viewer.rest("GET", f"{table}?user_id=eq.{owner.id}&select=id")).json())


@pytest.fixture
def today() -> date:
    return today_in(TIMEZONE)


@pytest.fixture
def days_ago(today: date):
    return lambda n: today - timedelta(days=n)
