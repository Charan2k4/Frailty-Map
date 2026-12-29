"""Shared fixtures.

Offline tests need nothing. Integration tests (marked "integration") use the real
Supabase project from backend/.env: each module creates temporary accounts with
addresses ending in @frailtymap-tests.example.com and deletes them, with all their
data, at the end. Without SUPABASE_SECRET_KEY they are skipped.
"""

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
from app.core.http import RetryTransport  # noqa: E402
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
    "sleep_disturbance": "a_little",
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
    transport = RetryTransport(httpx.AsyncHTTPTransport(http2=True, retries=2))
    return httpx.AsyncClient(base_url=get_settings().supabase_url, transport=transport, timeout=60)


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

        async def make(name: str = "Test Person") -> Person:
            email = f"{secrets.token_hex(8)}@{EMAIL_DOMAIN}"
            password = secrets.token_urlsafe(16)
            response = await supabase.post(
                "/auth/v1/admin/users",
                headers={"apikey": SECRET_KEY},
                json={
                    "email": email,
                    "password": password,
                    "email_confirm": True,
                    "user_metadata": {"full_name": name, "timezone": TIMEZONE},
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
            for user_id in created:
                response = await supabase.delete(f"/auth/v1/admin/users/{user_id}", headers={"apikey": SECRET_KEY})
                assert response.is_success, f"Could not delete temporary account {user_id}"


@pytest_asyncio.fixture(scope="module")
async def person(make_person) -> Person:
    return await make_person("Asha Rao")


@pytest_asyncio.fixture(scope="module")
async def other(make_person) -> Person:
    return await make_person("Someone Else")


@pytest.fixture
def today() -> date:
    return today_in(TIMEZONE)


@pytest.fixture
def days_ago(today: date):
    return lambda n: today - timedelta(days=n)
