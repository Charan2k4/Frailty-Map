"""Create, read, update and delete for simple per-user tables.

Row Level Security already limits every query to what the signed-in user may reach.
The explicit user_id is a second safeguard, and says WHOSE records are meant when a
caregiver looks at someone else's.
"""

from typing import Any
from uuid import UUID, uuid4

from pydantic import BaseModel

from app.core.database import Database
from app.core.errors import NotFound


class OwnedRecords:
    def __init__(self, table: str, order_by: str = "created_at", descending: bool = False) -> None:
        self.table, self.order_by, self.descending = table, order_by, descending

    async def list(self, db: Database, user_id: UUID) -> list[dict[str, Any]]:
        query = db.table(self.table).select("*").eq("user_id", str(user_id))
        query = query.order(self.order_by, desc=self.descending, nullsfirst=False).order("id")
        return (await query.execute()).data

    async def create(self, db: Database, user_id: UUID, item: BaseModel) -> dict[str, Any]:
        # Choosing the id here makes adding safe to repeat after a dropped connection.
        values = {**item.model_dump(mode="json"), "id": str(uuid4()), "user_id": str(user_id)}
        return (await db.table(self.table).upsert(values, on_conflict="id").execute()).data[0]

    async def replace(self, db: Database, user_id: UUID, item_id: UUID, item: BaseModel) -> dict[str, Any]:
        return await self.change(db, user_id, item_id, item.model_dump(mode="json"))

    async def change(self, db: Database, user_id: UUID, item_id: UUID, values: dict[str, Any]) -> dict[str, Any]:
        query = db.table(self.table).update(values)
        rows = (await query.eq("id", str(item_id)).eq("user_id", str(user_id)).execute()).data
        if not rows:
            raise NotFound()
        return rows[0]

    async def delete(self, db: Database, user_id: UUID, item_id: UUID) -> None:
        query = db.table(self.table).delete().eq("id", str(item_id)).eq("user_id", str(user_id))
        if not (await query.execute()).data:
            raise NotFound()


emergency_contacts = OwnedRecords("emergency_contacts")
medical_conditions = OwnedRecords("medical_conditions")
medical_history = OwnedRecords("medical_history", order_by="event_date", descending=True)
schedules = OwnedRecords("schedules", order_by="schedule_date")
medical_tests = OwnedRecords("medical_tests", order_by="next_due_on")
