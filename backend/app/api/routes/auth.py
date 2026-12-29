from fastapi import APIRouter
from pydantic import BaseModel

from app.api.deps import DbDep, UserDep
from app.schemas.profile import ProfileOut
from app.services import profiles

router = APIRouter(prefix="/auth", tags=["Authentication"])


class SessionOut(BaseModel):
    profile: ProfileOut


@router.get("/me", response_model=SessionOut)
async def who_am_i(user: UserDep, db: DbDep):
    """Checks the access token and returns who it belongs to.

    Registering, signing in and signing out are done with Supabase Auth from the browser.
    """
    return SessionOut(profile=await profiles.get_profile(db, user))
