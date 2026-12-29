from fastapi import APIRouter

from app.api.routes import (
    analytics,
    auth,
    checkins,
    exercises,
    medical,
    medications,
    mobility,
    profile,
    schedules,
)

api_router = APIRouter(prefix="/api/v1")
for module in (auth, profile, medical, checkins, mobility, exercises, medications, schedules, analytics):
    api_router.include_router(module.router)
