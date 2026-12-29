"""Exercise library and exercise logging."""

import asyncio
import time
from datetime import date
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.core.errors import NotFound
from app.schemas.exercises import ExerciseLibraryOut, ExerciseLogIn, ExerciseLogOut, ExerciseOut
from app.services.edit_window import require_editable
from app.utils.dates import week_start

CACHE_SECONDS = 300
_cache: tuple[float, list[dict[str, Any]]] | None = None


async def load_exercises(db: Database) -> list[dict[str, Any]]:
    global _cache
    if _cache and time.monotonic() - _cache[0] < CACHE_SECONDS:
        return _cache[1]
    rows = (await db.table("exercises").select("*").eq("is_active", True).order("sort_order").execute()).data
    _cache = (time.monotonic(), rows)
    return rows


async def list_logs(db: Database, user_id: UUID, start: date, end: date) -> list[ExerciseLogOut]:
    rows = (
        await db.table("exercise_logs")
        .select("exercise_id,log_date,completed,repetitions")
        .eq("user_id", str(user_id))
        .gte("log_date", start.isoformat())
        .lte("log_date", end.isoformat())
        .order("log_date")
        .execute()
    ).data
    return [ExerciseLogOut(**r) for r in rows]


async def get_library(db: Database, user_id: UUID, today: date) -> ExerciseLibraryOut:
    monday = week_start(today)
    exercises, logs = await asyncio.gather(load_exercises(db), list_logs(db, user_id, monday, today))
    return ExerciseLibraryOut(
        today=today,
        week_start=monday,
        exercises=[
            ExerciseOut(
                **e,
                today=next((x for x in logs if str(x.exercise_id) == e["id"] and x.log_date == today), None),
                days_done_this_week=sum(str(x.exercise_id) == e["id"] and x.completed for x in logs),
            )
            for e in exercises
        ],
    )


async def save_log(
    db: Database, user_id: UUID, exercise_id: UUID, day: date, item: ExerciseLogIn, today: date
) -> ExerciseLogOut:
    require_editable(day, today)
    if str(exercise_id) not in {e["id"] for e in await load_exercises(db)}:
        raise NotFound("We could not find that exercise.")
    rows = (
        await db.table("exercise_logs")
        .upsert(
            {
                "user_id": str(user_id),
                "exercise_id": str(exercise_id),
                "log_date": day.isoformat(),
                **item.model_dump(),
            },
            on_conflict="user_id,exercise_id,log_date",
        )
        .execute()
    ).data
    return ExerciseLogOut(**rows[0])


async def delete_log(db: Database, user_id: UUID, exercise_id: UUID, day: date, today: date) -> None:
    require_editable(day, today)
    await (
        db.table("exercise_logs")
        .delete()
        .eq("user_id", str(user_id))
        .eq("exercise_id", str(exercise_id))
        .eq("log_date", day.isoformat())
        .execute()
    )
