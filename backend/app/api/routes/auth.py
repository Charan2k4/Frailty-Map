import asyncio

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import DbDep, UserDep
from app.schemas.profile import Preferences, ProfileOut, TextSize
from app.services import caregivers, profiles

router = APIRouter(tags=["Account"])


class SessionOut(BaseModel):
    profile: ProfileOut
    text_size: TextSize | None = Field(description="null until the person has chosen one")
    cares_for: int = Field(description="How many people have given this account access")


@router.get("/auth/me", response_model=SessionOut)
async def who_am_i(user: UserDep, db: DbDep):
    """Checks the access token and returns who it belongs to.

    Registering, signing in and signing out are done with Supabase Auth from the browser.
    """
    profile, text_size, links = await asyncio.gather(
        profiles.get_profile(db, user), profiles.get_text_size(db, user.id), caregivers.links_of(db, user.id)
    )
    return SessionOut(profile=profile, text_size=text_size, cares_for=len(links))


@router.put("/preferences", response_model=Preferences)
async def save_preferences(item: Preferences, user: UserDep, db: DbDep):
    await profiles.set_text_size(db, user.id, item.text_size)
    return item
