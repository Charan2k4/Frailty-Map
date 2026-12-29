"""Verifies Supabase access tokens against the project's public signing keys."""

import asyncio
import time
from dataclasses import dataclass, field
from uuid import UUID

import httpx
import jwt

from app.core.config import Settings
from app.core.errors import AppError, Unauthorized

ALGORITHMS = ["ES256", "RS256"]


@dataclass(frozen=True)
class CurrentUser:
    id: UUID
    email: str | None
    token: str = field(repr=False)


class TokenVerifier:
    """Keeps the public keys in memory and refetches them when an unknown key appears."""

    MIN_REFRESH_SECONDS = 30

    def __init__(self, settings: Settings, http: httpx.AsyncClient) -> None:
        self._issuer = f"{settings.supabase_url}/auth/v1"
        self._http = http
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched_at = float("-inf")
        self._lock = asyncio.Lock()

    async def _key(self, kid: str) -> jwt.PyJWK:
        if kid not in self._keys:
            async with self._lock:
                stale = time.monotonic() - self._fetched_at > self.MIN_REFRESH_SECONDS
                if kid not in self._keys and stale:
                    try:
                        response = await self._http.get(f"{self._issuer}/.well-known/jwks.json")
                        response.raise_for_status()
                    except httpx.HTTPError as exc:
                        raise AppError(503, "unavailable", "Sign-in is not available right now.") from exc
                    self._keys = {k.key_id: k for k in jwt.PyJWKSet.from_dict(response.json()).keys if k.key_id}
                    self._fetched_at = time.monotonic()
        try:
            return self._keys[kid]
        except KeyError as exc:
            raise Unauthorized() from exc

    async def verify(self, token: str) -> CurrentUser:
        try:
            header = jwt.get_unverified_header(token)
            if header.get("alg") not in ALGORITHMS or not header.get("kid"):
                raise Unauthorized()
            claims = jwt.decode(
                token,
                await self._key(header["kid"]),
                algorithms=ALGORITHMS,
                audience="authenticated",
                issuer=self._issuer,
                leeway=30,
                options={"require": ["exp", "sub", "aud", "iss"]},
            )
            return CurrentUser(id=UUID(claims["sub"]), email=claims.get("email"), token=token)
        except (jwt.InvalidTokenError, ValueError) as exc:
            raise Unauthorized() from exc
