"""Access to Supabase PostgreSQL.

Every request uses the signed-in user's own token, so Row Level Security applies
to everything the API does. The service-role key is never used here.
"""

import httpx
from postgrest import AsyncPostgrestClient

from app.core.config import Settings
from app.core.security import CurrentUser

Database = AsyncPostgrestClient


def database_for(user: CurrentUser, settings: Settings, http: httpx.AsyncClient) -> Database:
    return AsyncPostgrestClient(
        f"{settings.supabase_url}/rest/v1",
        headers={
            "apikey": settings.supabase_publishable_key,
            "Authorization": f"Bearer {user.token}",
        },
        http_client=http,  # shared connection pool; headers above are sent per request
        retry_enabled=False,  # app/core/http.py already retries, and covers saves as well
    )
