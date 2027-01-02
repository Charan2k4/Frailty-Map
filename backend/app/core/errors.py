"""One error format for the whole API: {"error": {"code", "message", "details"}}."""

import logging
from typing import Any

import httpx
from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError
from starlette.exceptions import HTTPException

logger = logging.getLogger("frailtymap")


class AppError(Exception):
    def __init__(self, status: int, code: str, message: str, details: Any = None) -> None:
        super().__init__(message)
        self.status, self.code, self.message, self.details = status, code, message, details


class NotFound(AppError):
    def __init__(self, message: str = "We could not find that.") -> None:
        super().__init__(404, "not_found", message)


class Forbidden(AppError):
    def __init__(self, message: str = "You do not have access to that.") -> None:
        super().__init__(403, "forbidden", message)


class Unauthorized(AppError):
    def __init__(self, message: str = "Please sign in again.") -> None:
        super().__init__(401, "unauthorized", message)


class Invalid(AppError):
    def __init__(self, message: str, details: Any = None) -> None:
        super().__init__(422, "invalid", message, details)


def _response(status: int, code: str, message: str, details: Any = None) -> JSONResponse:
    headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
    body = {"error": {"code": code, "message": message, "details": jsonable_encoder(details)}}
    return JSONResponse(body, status_code=status, headers=headers)


def _from_database(exc: APIError) -> AppError:
    code = exc.code or ""
    if code.startswith("PGRST30"):  # expired or invalid token
        return Unauthorized()
    if code == "42501":
        return Forbidden()
    if code in ("P0002", "PGRST116"):
        return NotFound()
    if code == "23505":
        return AppError(409, "already_exists", "That is already on your list.")
    if code == "23503":
        return NotFound("The item this refers to no longer exists.")
    if code.startswith(("22", "23")):
        return Invalid("Some of the details are not valid. Please check and try again.")
    logger.error("Database error %s: %s", code, exc.message)
    return AppError(502, "database_error", "We could not reach your records. Please try again.")


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
        return _response(exc.status, exc.code, exc.message, exc.details)

    @app.exception_handler(APIError)
    async def handle_database_error(_: Request, exc: APIError) -> JSONResponse:
        error = _from_database(exc)
        return _response(error.status, error.code, error.message, error.details)

    @app.exception_handler(httpx.HTTPError)
    async def handle_network_error(_: Request, exc: httpx.HTTPError) -> JSONResponse:
        logger.error("Supabase request failed: %s", type(exc).__name__)
        return _response(503, "unavailable", "We could not reach your records. Please try again.")

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # The submitted value is left out: it may be private health information.
        details = [{"field": ".".join(map(str, e["loc"][1:])), "message": e["msg"]} for e in exc.errors()]
        return _response(422, "invalid", "Please check the details and try again.", details)

    @app.exception_handler(HTTPException)
    async def handle_http_error(_: Request, exc: HTTPException) -> JSONResponse:
        return _response(exc.status_code, "http_error", str(exc.detail))
