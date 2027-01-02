"""The "Needs attention" section.

The counting rules run in the database (evaluate_health_alerts in migration 0008), so an
alert can only come from recorded answers: neither the person nor a caregiver can write
one. Thresholds are rows in alert_rules and are pending professional validation.
"""

import logging
from typing import Any
from uuid import UUID

import httpx
from postgrest.exceptions import APIError

from app.core.database import Database
from app.core.errors import NotFound
from app.schemas.alerts import AlertReview, AttentionOut, HealthAlertOut, IndicatorCheck

logger = logging.getLogger("frailtymap")


async def evaluate(db: Database, user_id: UUID) -> list[dict[str, Any]]:
    """Check every rule and update this person's alerts. Safe to run as often as needed."""
    return (await db.rpc("evaluate_health_alerts", {"p_user_id": str(user_id)}).execute()).data


async def refresh_quietly(db: Database, user_id: UUID) -> None:
    """After a check-in is saved. The answers are already safe, so a problem here must not look like a failed save."""
    try:
        await evaluate(db, user_id)
    except (APIError, httpx.HTTPError) as exc:
        logger.warning("Alerts were not updated after a check-in: %s", type(exc).__name__)


COLUMNS = "*, alert_rules(own_suggestion)"


def _to_out(row: dict[str, Any]) -> HealthAlertOut:
    return HealthAlertOut(**row, own_suggestion=row["alert_rules"]["own_suggestion"] or row["suggestion"])


async def list_alerts(db: Database, user_id: UUID, include_resolved: bool = False) -> list[HealthAlertOut]:
    query = db.table("health_alerts").select(COLUMNS).eq("user_id", str(user_id))
    if not include_resolved:
        query = query.neq("status", "resolved")
    rows = (await query.order("created_at", desc=True).order("title").limit(100).execute()).data
    return [_to_out(r) for r in rows]


async def get_attention(db: Database, user_id: UUID) -> AttentionOut:
    checks = await evaluate(db, user_id)
    return AttentionOut(
        alerts=await list_alerts(db, user_id),
        checks=[IndicatorCheck(**c) for c in checks],
        pending_validation=any(c["review_status"] != "approved" for c in checks),
    )


async def review(db: Database, user_id: UUID, alert_id: UUID, item: AlertReview) -> HealthAlertOut:
    async def fetch() -> HealthAlertOut:
        query = db.table("health_alerts").select(COLUMNS).eq("id", str(alert_id)).eq("user_id", str(user_id))
        rows = (await query.execute()).data
        if not rows:
            raise NotFound("We could not find that item.")
        return _to_out(rows[0])

    await fetch()  # the alert must belong to the person in the address
    params = {"p_alert_id": str(alert_id), "p_status": item.status, "p_note": item.note}
    await db.rpc("review_health_alert", params).execute()
    return await fetch()
