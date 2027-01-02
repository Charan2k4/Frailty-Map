"""Shared request dependencies."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings
from app.core.database import Database, database_for
from app.core.errors import Forbidden, Unauthorized
from app.core.security import CurrentUser
from app.services.caregivers import links_of
from app.services.profiles import account_for, today_for

_bearer = HTTPBearer(auto_error=False, description="Supabase access token")


async def current_user(
    request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> CurrentUser:
    if credentials is None:
        raise Unauthorized("Please sign in.")
    return await request.app.state.verifier.verify(credentials.credentials)


UserDep = Annotated[CurrentUser, Depends(current_user)]


def get_database(request: Request, user: UserDep) -> Database:
    return database_for(user, get_settings(), request.app.state.http)


DbDep = Annotated[Database, Depends(get_database)]


async def get_today(user: UserDep, db: DbDep) -> date:
    return await today_for(db, user.id)


TodayDep = Annotated[date, Depends(get_today)]


async def require_elder(user: UserDep, db: DbDep) -> None:
    """Caregiver accounts have no health records of their own."""
    if (await account_for(db, user.id)).role != "elderly":
        raise Forbidden("This page is for the person being cared for.")


Permission = Literal["share_checkins", "share_medicines", "share_schedule", "share_medical", "can_manage_schedule"]


@dataclass(frozen=True)
class CaredFor:
    """The person a caregiver is looking at. Exists only if access was approved and not ended."""

    id: UUID
    today: date
    link: dict[str, Any]


def cared_for(permission: Permission | None = None) -> Callable[..., Awaitable[CaredFor]]:
    """Checked on every request, so ending access takes effect at once."""

    async def dependency(person_id: UUID, user: UserDep, db: DbDep) -> CaredFor:
        links = await links_of(db, user.id, person_id)
        if not links:
            raise Forbidden("You do not have access to this person.")
        if permission and not links[0][permission]:
            raise Forbidden("This has not been shared with you.")
        return CaredFor(person_id, await today_for(db, person_id), links[0])

    return dependency
