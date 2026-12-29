"""Shared request dependencies."""

from datetime import date
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings
from app.core.database import Database, database_for
from app.core.errors import Unauthorized
from app.core.security import CurrentUser
from app.services.profiles import today_for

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
