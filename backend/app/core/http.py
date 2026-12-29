"""The pooled HTTP client used for every Supabase call."""

import asyncio

import httpx

ATTEMPTS = 3
FIRST_DELAY_SECONDS = 0.2
# Normal replies take well under a second. A longer silence usually means a dead connection.
REPLY_SECONDS = 6

# Database functions that give the same result when run twice with the same input.
REPEATABLE_FUNCTIONS = ("/rpc/save_checkin", "/rpc/get_health_records")


def is_repeatable(request: httpx.Request) -> bool:
    """True when sending the request a second time cannot create or change anything extra."""
    if request.method != "POST":
        return True
    is_upsert = "resolution=merge-duplicates" in request.headers.get("Prefer", "")
    return is_upsert or request.url.path.endswith(REPEATABLE_FUNCTIONS)


class RetryTransport(httpx.AsyncBaseTransport):
    """Hides brief network drops.

    All requests share a few connections, so when one is closed or goes silent, everything
    in flight on it fails. Repeatable requests are sent again on a new connection. For
    anything else the caller gets the error, because the first attempt may already have
    been saved.
    """

    def __init__(self, inner: httpx.AsyncBaseTransport) -> None:
        self._inner = inner

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if not is_repeatable(request):
            return await self._inner.handle_async_request(request)
        timeout = {**request.extensions.get("timeout", {}), "read": REPLY_SECONDS}
        request.extensions = {**request.extensions, "timeout": timeout}
        for attempt in range(1, ATTEMPTS + 1):
            try:
                response = await self._inner.handle_async_request(request)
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
                if attempt == ATTEMPTS:
                    raise
                await asyncio.sleep(FIRST_DELAY_SECONDS * 2 ** (attempt - 1))
        raise AssertionError("unreachable")

    async def aclose(self) -> None:
        await self._inner.aclose()


def create_http_client() -> httpx.AsyncClient:
    # The inner "retries" only repeats attempts to connect, before anything has been sent.
    transport = RetryTransport(httpx.AsyncHTTPTransport(http2=True, retries=2))
    return httpx.AsyncClient(transport=transport, timeout=httpx.Timeout(20, connect=10))
