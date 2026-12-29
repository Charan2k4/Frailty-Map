"""FrailtyMap API. Run locally with: uvicorn app.main:app --reload"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.api.router import api_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.core.http import create_http_client
from app.core.security import TokenVerifier


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with create_http_client() as http:
        app.state.http = http
        app.state.verifier = TokenVerifier(get_settings(), http)
        yield


def create_app() -> FastAPI:
    app = FastAPI(
        title="FrailtyMap API",
        version="0.5.0",
        description=(
            "Daily health records for older adults. Describes recorded answers only: "
            "it does not diagnose, score or predict medical conditions."
        ),
        lifespan=lifespan,
    )
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_settings().cors_origin_list,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        max_age=3600,
    )
    register_error_handlers(app)
    app.include_router(api_router)

    @app.get("/health", tags=["Health"])
    async def health() -> dict[str, str]:
        """For uptime checks. Does not touch the database."""
        return {"status": "ok"}

    return app


app = create_app()
