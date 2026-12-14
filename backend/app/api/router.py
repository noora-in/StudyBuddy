from fastapi import APIRouter

from app.api.routes.documents import router as documents_router
from app.api.routes.flashcards import router as flashcards_router
from app.api.routes.profile import router as profile_router
from app.api.routes.quizzes import router as quizzes_router
from app.api.routes.smart_notes import router as smart_notes_router
from app.api.routes.study_room import router as study_room_router

api_router = APIRouter()
api_router.include_router(profile_router)
api_router.include_router(documents_router)
api_router.include_router(study_room_router)
api_router.include_router(smart_notes_router)
api_router.include_router(quizzes_router)
api_router.include_router(flashcards_router)
