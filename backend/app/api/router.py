from fastapi import APIRouter, Depends

from app.api.deps import require_elder
from app.api.routes import (
    alerts,
    analytics,
    auth,
    care,
    caregivers,
    checkins,
    exercises,
    medical,
    medical_tests,
    medications,
    mobility,
    notifications,
    profile,
    questionnaire,
    schedules,
)

api_router = APIRouter(prefix="/api/v1")

# Any signed-in account.
for module in (auth, profile, questionnaire, care, notifications):
    api_router.include_router(module.router)

# A person's own health records. Caregivers use the /care routes instead.
for module in (
    medical,
    checkins,
    mobility,
    exercises,
    medications,
    schedules,
    medical_tests,
    analytics,
    alerts,
    caregivers,
):
    api_router.include_router(module.router, dependencies=[Depends(require_elder)])
