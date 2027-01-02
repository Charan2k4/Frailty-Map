from fastapi import APIRouter

from app.api.deps import DbDep
from app.schemas.checkins import QuestionnaireOut
from app.services.questionnaire import load_questionnaire

router = APIRouter(tags=["Daily check-ins"])


@router.get("/questionnaire", response_model=QuestionnaireOut)
async def get_questionnaire(db: DbDep):
    """The questions, the same for everybody. Holds no personal information."""
    return await load_questionnaire(db)
