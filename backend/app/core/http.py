"""The pooled HTTP client used for every Supabase call."""

import asyncio

import httpx

FIRST_DELAY_SECONDS = 0.2
# How long each attempt waits for a reply. Normal replies take well under a second, so a longer
# silence usually means a dead connection. The last attempt also gives a slow database its time.
REPLY_SECONDS = (2.5, 5, 12)

# Database functions that give the same result when run twice with the same input.
REPEATABLE_FUNCTIONS = (
    "/rpc/save_checkin",
    "/rpc/get_health_records",
    "/rpc/evaluate_health_alerts",
    "/rpc/review_health_alert",
    "/rpc/cancel_caregiver_invitations",
)


def is_repeatable(request: httpx.Request) -> bool:
    """True when sending the request a second time changes nothing extra and gets the same reply."""
    if request.method == "DELETE":
        return False  # the second reply would be "nothing found"
    if request.method != "POST":
        return True
    # Both kinds of upsert: "merge-duplicates" and "ignore-duplicates".
    is_upsert = "-duplicates" in request.headers.get("Prefer", "")
    return is_upsert or request.url.path.endswith(REPEATABLE_FUNCTIONS)


class RetryTransport(httpx.AsyncBaseTransport):
    """Hides brief network drops.

    Repeatable requests share a few connections. When one of those is closed or goes silent,
    everything in flight on it fails, and is sent again on a new connection.

    Anything else is sent only once, because a first attempt without a reply may already have
    been saved. It goes through "single", so that it never shares a connection with a request
    that gives up early.
    """

    def __init__(self, shared: httpx.AsyncBaseTransport, single: httpx.AsyncBaseTransport) -> None:
        self._shared, self._single = shared, single

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if not is_repeatable(request):
            return await self._single.handle_async_request(request)
        for attempt, seconds in enumerate(REPLY_SECONDS, start=1):
            timeout = {**request.extensions.get("timeout", {}), "read": seconds}
            request.extensions = {**request.extensions, "timeout": timeout}
            try:
                response = await self._shared.handle_async_request(request)
                # Read it all here, so that a drop halfway through is covered too.
                body = b"".join([part async for part in response.stream])
                await response.aclose()
                return httpx.Response(
                    response.status_code,
                    headers=response.headers,
                    stream=httpx.ByteStream(body),
                    extensions=response.extensions,
                )
            except (httpx.NetworkError, httpx.RemoteProtocolError, httpx.TimeoutException):
                if attempt == len(REPLY_SECONDS):
                    raise
                await asyncio.sleep(FIRST_DELAY_SECONDS * 2 ** (attempt - 1))
        raise AssertionError("unreachable")

    async def aclose(self) -> None:
        await self._shared.aclose()
        await self._single.aclose()


def create_http_client() -> httpx.AsyncClient:
    # These "retries" only repeat attempts to connect, before anything has been sent.
    shared = httpx.AsyncHTTPTransport(http2=True, retries=2)
    # A new connection each time: one that was left open may have died without a sign.
    single = httpx.AsyncHTTPTransport(limits=httpx.Limits(max_keepalive_connections=0), retries=2)
    return httpx.AsyncClient(transport=RetryTransport(shared, single), timeout=httpx.Timeout(20, connect=10))
