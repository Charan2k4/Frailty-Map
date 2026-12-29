import time
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.core.config import Settings
from app.core.errors import AppError, Unauthorized
from app.core.security import TokenVerifier

SETTINGS = Settings(supabase_url="https://demo.supabase.co/", supabase_publishable_key="x", _env_file=None)
ISSUER = "https://demo.supabase.co/auth/v1"
KEY, OTHER_KEY = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1())


def jwks() -> dict:
    public = jwt.algorithms.ECAlgorithm.to_jwk(KEY.public_key(), as_dict=True)
    return {"keys": [{**public, "kid": "k1", "alg": "ES256", "use": "sig"}]}


@pytest.fixture
async def verifier():
    calls = []

    def respond(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return httpx.Response(200, json=jwks())

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        v = TokenVerifier(SETTINGS, http)
        v.calls = calls
        yield v


def token(key=KEY, kid="k1", alg="ES256", **claims) -> str:
    body = {"sub": str(uuid4()), "aud": "authenticated", "iss": ISSUER, "exp": time.time() + 600, "email": "a@b.c"}
    return jwt.encode({**body, **claims}, key, algorithm=alg, headers={"kid": kid})


async def test_a_valid_token_is_accepted_and_keys_are_cached(verifier):
    user_id = str(uuid4())
    user = await verifier.verify(token(sub=user_id))
    await verifier.verify(token())
    assert (str(user.id), user.email) == (user_id, "a@b.c")
    assert len(verifier.calls) == 1
    assert user.token not in repr(user)


@pytest.mark.parametrize(
    "bad",
    [
        lambda: "not-a-token",
        lambda: token(key=OTHER_KEY),
        lambda: token(kid="unknown"),
        lambda: token(exp=time.time() - 120),
        lambda: token(aud="anon"),
        lambda: token(iss="https://evil.example.com/auth/v1"),
        lambda: token(sub="not-a-uuid"),
        lambda: token(key="x" * 32, alg="HS256"),
        lambda: token(key=None, alg="none"),
    ],
)
async def test_bad_tokens_are_rejected(verifier, bad):
    with pytest.raises(Unauthorized):
        await verifier.verify(bad())


async def test_unknown_keys_do_not_cause_repeated_fetches(verifier):
    for _ in range(5):
        with pytest.raises(Unauthorized):
            await verifier.verify(token(kid="unknown"))
    assert len(verifier.calls) == 1


async def test_key_server_failure_is_not_reported_as_a_bad_token():
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(500))) as http:
        with pytest.raises(AppError) as error:
            await TokenVerifier(SETTINGS, http).verify(token())
    assert error.value.status == 503


async def test_every_data_endpoint_requires_a_token(api):
    paths = (await api.get("http://api/openapi.json")).json()["paths"]
    fake = {"{item_id}": str(uuid4()), "{medication_id}": str(uuid4()), "{exercise_id}": str(uuid4())}
    fake |= {"{day}": "2026-01-01", "{time_slot}": "morning"}
    checked = 0
    for path, methods in paths.items():
        if not path.startswith("/api/v1"):
            continue
        for name, value in fake.items():
            path = path.replace(name, value)
        for method in methods:
            response = await api.request(method.upper(), f"http://api{path}")
            assert response.status_code == 401, f"{method} {path} -> {response.status_code}"
            assert response.json()["error"]["code"] == "unauthorized"
            checked += 1
    assert checked >= 35
