"""No valid token means demo: nobody anonymous spends provider money or changes stored data."""

import pytest

from app.api import audio
from app.core import rate_limit
from app.core.config import _WEAK_JWT_SECRETS, get_settings
from app.llm import router as llm_router
from app.models.user import User
from app.services.auth import create_access_token

SECRET = "s" * 32
ACCOUNT = {"email": "new@example.test", "password": "invented-password"}
CHAT = {
    "alert": {
        "clientName": "Clinica Demo",
        "riskLevel": "high",
        "churnProbability": 80,
        "purchasePropensity": 20,
        "customerValue": "high",
        "churnType": "total",
        "explanation": "x",
    },
    "question": "why?",
}


@pytest.fixture
def env(monkeypatch):
    """Sets variables and drops the cached settings."""

    def set_env(**values):
        for key, value in values.items():
            monkeypatch.setenv(key, value)
        get_settings.cache_clear()

    set_env(
        EXTERNAL_PROVIDERS_ENABLED="true",
        REGISTRATION_ENABLED="false",
        JWT_SECRET_KEY=SECRET,
        ACCESS_TOKEN_EXPIRE_MINUTES="60",
        GEMINI_API_KEY="fake",
        ELEVEN_LABS_API_KEY="fake",
        ASSEMBLYAI_API_KEY="fake",
    )
    rate_limit._hits.clear()
    yield set_env
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def calls(monkeypatch):
    """Every provider records the call and raises: nothing leaves this process."""
    made = []

    def provider(name):
        def fail(*args, **kwargs):
            made.append(name)
            raise RuntimeError(f"{name} reached")

        return fail

    monkeypatch.setattr(llm_router, "get_ai_response", provider("chat"))
    monkeypatch.setattr(audio, "ElevenLabs", provider("synthesize"))
    monkeypatch.setattr(audio.aai, "Transcriber", provider("transcribe"))
    return made


def token_for(client, env):
    env(REGISTRATION_ENABLED="true")
    response = client.post("/auth/register", json=ACCOUNT)
    assert response.status_code == 201
    return response.json()["access_token"]


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def use_providers(client, headers):
    """Calls the three routes; an audio provider error propagates out of the test client."""
    responses = [client.post("/ai/chat", json=CHAT, headers=headers)]
    for url, body in (
        ("/audio/synthesize", {"json": {"text": "hola"}}),
        ("/audio/transcribe", {"files": {"file": ("a.webm", b"x")}}),
    ):
        try:
            responses.append(client.post(url, headers=headers, **body))
        except RuntimeError:
            responses.append(None)
    return responses


def assert_demo(client, headers, calls):
    chat, speech, transcript = use_providers(client, headers)
    assert calls == []
    assert chat.status_code == 200
    assert "demostración" in chat.json()["response"]
    assert speech.status_code == 200
    assert speech.headers["content-type"] == "audio/wav"
    assert transcript.status_code == 200
    assert transcript.json() == {"text": audio.DEMO_TRANSCRIPT}


@pytest.mark.parametrize("kind", ["none", "malformed", "expired", "forged"])
def test_no_valid_token_is_demo(db_client, env, calls, kind):
    token = token_for(db_client, env)
    user = User(id=1, email=ACCOUNT["email"])
    if kind == "expired":
        env(ACCESS_TOKEN_EXPIRE_MINUTES="-1")
        token = create_access_token(user)
    if kind == "forged":
        env(JWT_SECRET_KEY="f" * 32)
        token = create_access_token(user)
        env(JWT_SECRET_KEY=SECRET)
    headers = {"none": {}, "malformed": bearer("not-a-token")}.get(kind, bearer(token))
    assert_demo(db_client, headers, calls)


def test_valid_token_reaches_the_providers(db_client, env, calls):
    chat, _, _ = use_providers(db_client, bearer(token_for(db_client, env)))
    assert chat.status_code == 502
    assert calls == ["chat", "synthesize", "transcribe"]


def test_flag_off_beats_a_valid_token(db_client, env, calls):
    token = token_for(db_client, env)
    env(EXTERNAL_PROVIDERS_ENABLED="false")
    assert_demo(db_client, bearer(token), calls)


@pytest.mark.parametrize("secret", [*sorted(_WEAK_JWT_SECRETS), "s" * 31])
def test_weak_secret_keeps_providers_off(db_client, env, calls, secret):
    env(JWT_SECRET_KEY=secret)
    token = token_for(db_client, env)
    # The token itself is good: only the secret keeps the providers closed.
    assert db_client.get("/auth/me", headers=bearer(token)).status_code == 200
    assert_demo(db_client, bearer(token), calls)


@pytest.mark.parametrize("url", ["/notifications/1/read", "/notifications/read-all"])
def test_patch_needs_a_token(db_client, env, url):
    def read_at():
        return db_client.get("/notifications?agent_id=1").json()[0]["read_at"]

    assert db_client.patch(f"{url}?agent_id=1").status_code == 401
    assert read_at() is None
    headers = bearer(token_for(db_client, env))
    assert db_client.patch(f"{url}?agent_id=1", headers=headers).status_code == 200
    assert read_at() is not None


def test_registration_is_closed_by_default(db_client, env, monkeypatch):
    monkeypatch.delenv("REGISTRATION_ENABLED")
    get_settings.cache_clear()
    assert db_client.post("/auth/register", json=ACCOUNT).status_code == 403
    token_for(db_client, env)


def test_english_chat_answer(db_client, env):
    answer = db_client.post("/ai/chat", json={**CHAT, "lang": "en"}).json()["response"]
    assert answer == llm_router._DEMO_ANSWERS["en"].format(client="Clinica Demo")
    assert answer.startswith("This is a demo answer")


def test_login_is_rate_limited(db_client, env):
    for _ in range(rate_limit.MAX_REQUESTS):
        assert db_client.post("/auth/login", json=ACCOUNT).status_code == 401
    assert db_client.post("/auth/login", json=ACCOUNT).status_code == 429
