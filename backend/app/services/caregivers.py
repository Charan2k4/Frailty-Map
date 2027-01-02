"""Linking caregivers: invitation codes, requests, approval and ending access.

The steps themselves are database functions (migration 0006), because each one has to
check and change several records together, whoever is calling.
"""

import asyncio
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from app.core.database import Database
from app.core.errors import AppError, NotFound
from app.schemas.care import (
    AccessRequestIn,
    AccessRequestOut,
    CaregiverOut,
    CaregiversOut,
    InvitationOut,
    MyRequestOut,
    NewInvitationOut,
    Sharing,
    SharingOut,
)

# What the database answered -> (HTTP status, message)
REFUSALS: dict[str, tuple[int, str]] = {
    "invalid_code": (422, "That code is not right, or it has expired. Please ask for a new one."),
    "own_code": (422, "This is your own code. Give it to the person who will help you."),
    "already_linked": (409, "You already have access to this person."),
    "already_requested": (409, "You have already asked. Please wait for them to say yes."),
    "too_many_tries": (429, "Too many tries. Please wait an hour and try again."),
}


def _sharing(link: dict[str, Any]) -> SharingOut:
    return SharingOut(**link)


# --- The older adult's side -------------------------------------------------


async def list_caregivers(db: Database, user_id: UUID) -> CaregiversOut:
    own = str(user_id)
    invitations, requests, links = await asyncio.gather(
        db.table("caregiver_invitations")
        .select("expires_at")
        .eq("user_id", own)
        .is_("used_at", "null")
        .is_("revoked_at", "null")
        .gt("expires_at", datetime.now(UTC).isoformat())
        .order("created_at", desc=True)
        .limit(1)
        .execute(),
        db.table("caregiver_access_requests")
        .select("*")
        .eq("user_id", own)
        .eq("status", "pending")
        .order("created_at")
        .execute(),
        db.table("caregiver_links")
        .select("*")
        .eq("user_id", own)
        .is_("revoked_at", "null")
        .order("approved_at")
        .execute(),
    )
    return CaregiversOut(
        invitation=InvitationOut(**invitations.data[0]) if invitations.data else None,
        requests=[AccessRequestOut(**r) for r in requests.data],
        caregivers=[CaregiverOut(**link, sharing=_sharing(link)) for link in links.data],
    )


async def create_invitation(db: Database) -> NewInvitationOut:
    return NewInvitationOut(**(await db.rpc("create_caregiver_invitation", {}).execute()).data)


async def cancel_invitation(db: Database) -> None:
    await db.rpc("cancel_caregiver_invitations", {}).execute()


async def decide(db: Database, request_id: UUID, sharing: Sharing | None) -> None:
    """Approve with the chosen sharing, or refuse when sharing is None."""
    params = {
        "p_request_id": str(request_id),
        "p_approve": sharing is not None,
        "p_sharing": sharing.model_dump() if sharing else {},
    }
    await db.rpc("decide_caregiver_request", params).execute()


async def change_sharing(db: Database, user_id: UUID, link_id: UUID, sharing: Sharing) -> None:
    query = db.table("caregiver_links").update(sharing.model_dump()).eq("id", str(link_id)).eq("user_id", str(user_id))
    if not (await query.is_("revoked_at", "null").execute()).data:
        raise NotFound("That access has already ended.")


async def end_access(db: Database, link_id: UUID) -> None:
    await db.rpc("end_caregiver_access", {"p_link_id": str(link_id)}).execute()


# --- The caregiver's side ---------------------------------------------------


async def request_access(db: Database, item: AccessRequestIn) -> None:
    params = {"p_code": item.code, "p_relationship": item.relationship}
    result = (await db.rpc("request_caregiver_access", params).execute()).data
    if result != "requested":
        status, message = REFUSALS[result]
        raise AppError(status, result, message)


async def list_my_requests(db: Database, user_id: UUID) -> list[MyRequestOut]:
    """Waiting requests, and the outcome of the latest refused one."""
    rows = (
        await db.table("caregiver_access_requests")
        .select("id,status,created_at,decided_at")
        .eq("caregiver_id", str(user_id))
        .in_("status", ["pending", "rejected"])
        .order("created_at", desc=True)
        .limit(5)
        .execute()
    ).data
    return [MyRequestOut(**r) for r in rows]


async def withdraw_request(db: Database, request_id: UUID) -> None:
    await db.rpc("withdraw_caregiver_request", {"p_request_id": str(request_id)}).execute()


async def links_of(db: Database, caregiver_id: UUID, person_id: UUID | None = None) -> list[dict[str, Any]]:
    """Active links that let this account see other people's records."""
    query = db.table("caregiver_links").select("*").eq("caregiver_id", str(caregiver_id)).is_("revoked_at", "null")
    if person_id:
        query = query.eq("user_id", str(person_id))
    return (await query.order("approved_at").execute()).data
