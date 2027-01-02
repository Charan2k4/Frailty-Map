import asyncio

import h2.config
import h2.connection
import h2.events
import httpx
import pytest

from app.core import http as module
from app.core.http import RetryTransport

URL = "https://demo.supabase.co/rest/v1"
UPSERT = {"Prefer": "return=representation,resolution=merge-duplicates"}


class Flaky(httpx.AsyncBaseTransport):
    """Drops the connection a set number of times, then answers."""

    def __init__(self, drops: int) -> None:
        self.drops, self.bodies = drops, []

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        self.bodies.append(await request.aread())
        if len(self.bodies) <= self.drops:
            raise httpx.RemoteProtocolError("Server disconnected")
        return httpx.Response(200)


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    monkeypatch.setattr(module, "FIRST_DELAY_SECONDS", 0)


async def send(flaky: Flaky, method: str, path: str, headers=None) -> httpx.Response:
    async with httpx.AsyncClient(transport=RetryTransport(flaky, flaky)) as client:
        return await client.request(method, URL + path, json={"a": 1}, headers=headers)


@pytest.mark.parametrize(
    ("method", "path", "headers"),
    [
        ("GET", "/exercises", None),
        ("PATCH", "/profiles", None),
        ("POST", "/exercise_logs", UPSERT),
        ("POST", "/notifications", {"Prefer": "resolution=ignore-duplicates"}),
        ("POST", "/rpc/save_checkin", None),
        ("POST", "/rpc/evaluate_health_alerts", None),
    ],
)
async def test_repeatable_requests_survive_a_dropped_connection(method, path, headers):
    flaky = Flaky(drops=2)
    assert (await send(flaky, method, path, headers)).status_code == 200
    assert flaky.bodies == [b'{"a":1}'] * 3


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/schedules"),
        ("DELETE", "/schedules"),
        ("POST", "/rpc/change_medication_schedule"),
        ("POST", "/rpc/request_caregiver_access"),
    ],
)
async def test_other_requests_are_sent_only_once(method, path):
    flaky = Flaky(drops=1)
    with pytest.raises(httpx.RemoteProtocolError):
        await send(flaky, method, path)
    assert len(flaky.bodies) == 1


async def test_requests_sent_once_do_not_share_a_connection_with_the_others():
    shared, single = Flaky(drops=0), Flaky(drops=0)
    async with httpx.AsyncClient(transport=RetryTransport(shared, single)) as client:
        await client.get(URL + "/exercises")
        await client.post(URL + "/schedules", json={"a": 1})
    assert (shared.bodies, single.bodies) == ([b""], [b'{"a":1}'])


async def test_it_gives_up_when_the_connection_keeps_dropping():
    flaky = Flaky(drops=9)
    with pytest.raises(httpx.RemoteProtocolError):
        await send(flaky, "GET", "/exercises")
    assert len(flaky.bodies) == len(module.REPLY_SECONDS)


async def test_a_connection_that_goes_silent_is_replaced(monkeypatch):
    """A real HTTP/2 server ignores its first connection and answers on the next one."""
    monkeypatch.setattr(module, "REPLY_SECONDS", (0.3, 3))
    connections = 0

    async def serve(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        nonlocal connections
        connections += 1
        silent = connections == 1
        server = h2.connection.H2Connection(h2.config.H2Configuration(client_side=False))
        server.initiate_connection()
        while data := await reader.read(65536):
            for event in server.receive_data(data):
                if isinstance(event, h2.events.RequestReceived) and not silent:
                    server.send_headers(event.stream_id, [(":status", "200")])
                    server.send_data(event.stream_id, b"[1]", end_stream=True)
            writer.write(server.data_to_send())
        writer.close()

    server = await asyncio.start_server(serve, "127.0.0.1", 0)
    url = f"http://127.0.0.1:{server.sockets[0].getsockname()[1]}"
    transport = RetryTransport(httpx.AsyncHTTPTransport(http1=False, http2=True), Flaky(drops=0))
    async with httpx.AsyncClient(transport=transport, timeout=5) as client:
        replies = await asyncio.gather(client.get(url + "/a"), client.get(url + "/b"))
    server.close()
    assert [r.json() for r in replies] == [[1], [1]]
    assert connections == 2


async def test_a_reply_cut_off_halfway_is_asked_for_again():
    class CutOff(httpx.AsyncBaseTransport):
        calls = 0

        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            self.calls += 1
            return httpx.Response(200, stream=Half() if self.calls == 1 else httpx.ByteStream(b"[1,2]"))

    class Half(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"[1,"
            raise httpx.ReadError("connection lost")

    async with httpx.AsyncClient(transport=RetryTransport(CutOff(), Flaky(drops=0))) as client:
        assert (await client.get(URL + "/exercises")).json() == [1, 2]
