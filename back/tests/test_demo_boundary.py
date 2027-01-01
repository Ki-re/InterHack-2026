"""No valid token means demo: nobody anonymous spends provider money or changes stored data."""

import pytest

from app.api import audio
from app.core import rate_limit
from app.core.config import _WEAK_JWT_SECRETS, get_settings
from app.llm import router as llm_router
from app.services.auth import (
    _sign,
    create_access_token,
    decode_access_token,
    get_user_by_email,
)

SECRET = "s" * 32
ACCOUNT = {"email": "new@example.test", "password": "invented-password"}
STAFF = "one@example.test"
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


@pytest.fixture
def token(sign_in):
    """A good token of a staff account; made under whatever secret is set when called."""
    return lambda: sign_in(STAFF)["Authorization"].removeprefix("Bearer ")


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
def test_no_valid_token_is_demo(db_client, env, calls, run_db, token, kind):
    value = token()
    user = run_db(lambda session: get_user_by_email(session, STAFF))
    if kind == "expired":
        env(ACCESS_TOKEN_EXPIRE_MINUTES="-1")
        value = create_access_token(user)
    if kind == "forged":
        env(JWT_SECRET_KEY="f" * 32)
        # Everything in it is right for this account except the key of the signature.
        signing_input = value.rsplit(".", 1)[0]
        value = f"{signing_input}.{_sign(signing_input)}"
        env(JWT_SECRET_KEY=SECRET)
    headers = {"none": {}, "malformed": bearer("not-a-token")}.get(kind, bearer(value))
    assert_demo(db_client, headers, calls)


def test_valid_token_reaches_the_providers(db_client, env, calls, token):
    chat, _, _ = use_providers(db_client, bearer(token()))
    assert chat.status_code == 502
    assert calls == ["chat", "synthesize", "transcribe"]


def test_flag_off_beats_a_valid_token(db_client, env, calls, token):
    value = token()
    env(EXTERNAL_PROVIDERS_ENABLED="false")
    assert_demo(db_client, bearer(value), calls)


@pytest.mark.parametrize("secret", [*sorted(_WEAK_JWT_SECRETS), "s" * 31])
def test_weak_secret_keeps_providers_off(db_client, env, calls, token, secret):
    env(JWT_SECRET_KEY=secret)
    value = token()
    # The token itself is good: only the secret keeps everything closed.
    assert decode_access_token(value)["email"] == STAFF
    assert db_client.get("/auth/me", headers=bearer(value)).status_code == 401
    assert_demo(db_client, bearer(value), calls)


@pytest.mark.parametrize("url", ["/notifications/1/read", "/notifications/read-all"])
def test_patch_needs_a_token(db_client, env, token, url):
    headers = bearer(token())

    def read_at():
        return db_client.get("/notifications?agent_id=1", headers=headers).json()[0]["read_at"]

    assert db_client.patch(f"{url}?agent_id=1").status_code == 401
    assert read_at() is None
    assert db_client.patch(f"{url}?agent_id=1", headers=headers).status_code == 200
    assert read_at() is not None


def test_registration_is_closed_by_default(db_client, env, monkeypatch):
    monkeypatch.delenv("REGISTRATION_ENABLED")
    get_settings.cache_clear()
    assert db_client.post("/auth/register", json=ACCOUNT).status_code == 403
    env(REGISTRATION_ENABLED="true")
    assert db_client.post("/auth/register", json=ACCOUNT).status_code == 201


def test_english_chat_answer(db_client, env):
    answer = db_client.post("/ai/chat", json={**CHAT, "lang": "en"}).json()["response"]
    assert answer == llm_router._DEMO_ANSWERS["en"].format(client="Clinica Demo")
    assert answer.startswith("This is a demo answer")


def test_login_is_rate_limited(db_client, env):
    for _ in range(rate_limit.MAX_REQUESTS):
        assert db_client.post("/auth/login", json=ACCOUNT).status_code == 401
    assert db_client.post("/auth/login", json=ACCOUNT).status_code == 429


def test_provider_failures_return_fixed_502_without_exception_text(
    db_client, env, calls, caplog, token
):
    headers = bearer(token())
    chat = db_client.post("/ai/chat", json=CHAT, headers=headers)
    speech = db_client.post("/audio/synthesize", json={"text": "hola"}, headers=headers)
    transcript = db_client.post(
        "/audio/transcribe",
        files={"file": ("a.webm", b"x")},
        headers=headers,
    )
    assert calls == ["chat", "synthesize", "transcribe"]
    for res, secret_text in (
        (chat, "chat reached"),
        (speech, "synthesize reached"),
        (transcript, "transcribe reached"),
    ):
        assert res.status_code == 502
        assert secret_text not in res.text
    assert "chat reached" in caplog.text
    assert "synthesize reached" in caplog.text
    assert "transcribe reached" in caplog.text


def test_input_length_and_transcribe_10mb_limits(db_client, env):
    env(EXTERNAL_PROVIDERS_ENABLED="false")
    too_long_chat = {**CHAT, "question": "q" * 2001}
    assert db_client.post("/ai/chat", json=too_long_chat).status_code == 422

    too_many_history = {
        **CHAT,
        "history": [{"role": "user", "content": "ok"} for _ in range(41)],
    }
    assert db_client.post("/ai/chat", json=too_many_history).status_code == 422

    too_long_msg = {**CHAT, "history": [{"role": "user", "content": "m" * 8001}]}
    assert db_client.post("/ai/chat", json=too_long_msg).status_code == 422

    too_long_ctx = {**CHAT, "alert": {**CHAT["alert"], "alertContextJson": "c" * 8001}}
    assert db_client.post("/ai/chat", json=too_long_ctx).status_code == 422

    too_long_expl = {**CHAT, "alert": {**CHAT["alert"], "explanation": "e" * 8001}}
    assert db_client.post("/ai/chat", json=too_long_expl).status_code == 422

    valid_max_chat = {
        "alert": {**CHAT["alert"], "alertContextJson": "c" * 8000, "explanation": "e" * 8000},
        "history": [{"role": "user", "content": "m" * 8000} for _ in range(40)],
        "question": "q" * 2000,
    }
    assert db_client.post("/ai/chat", json=valid_max_chat).status_code == 200

    assert db_client.post("/audio/synthesize", json={"text": "t" * 5001}).status_code == 422
    assert db_client.post("/audio/synthesize", json={"text": "t" * 5000}).status_code == 200

    oversized = b"x" * (10 * 1024 * 1024 + 1)
    assert (
        db_client.post("/audio/transcribe", files={"file": ("big.webm", oversized)}).status_code == 413
    )
    exact_10mb = b"x" * (10 * 1024 * 1024)
    assert (
        db_client.post("/audio/transcribe", files={"file": ("ok.webm", exact_10mb)}).status_code == 200
    )


def test_rate_limit_groups_ipv6_by_slash_64_and_keeps_unparseable(db_client, env):
    env(EXTERNAL_PROVIDERS_ENABLED="false")

    def post(ip):
        return db_client.post("/ai/chat", json=CHAT, headers={"X-Forwarded-For": ip})

    for i in range(rate_limit.MAX_REQUESTS):
        assert post(f"2001:db8:abcd:12::{i + 1}").status_code == 200
    assert post("2001:db8:abcd:12:ffff::99").status_code == 429
    assert post("2001:db8:abcd:13::1").status_code == 200

    # IPv4 clients written as IPv6 are not one /64: each keeps its own count.
    for _ in range(rate_limit.MAX_REQUESTS):
        assert post("::ffff:192.0.2.1").status_code == 200
    assert post("::ffff:192.0.2.1").status_code == 429
    assert post("::ffff:192.0.2.2").status_code == 200

    for _ in range(rate_limit.MAX_REQUESTS):
        assert post("not-an-ip").status_code == 200
    assert post("not-an-ip").status_code == 429


def test_cors_preflight_allows_only_configured_origin_methods_and_headers(db_client, env):
    allowed_origin = get_settings().frontend_origin

    ok = db_client.options(
        "/alerts",
        headers={
            "Origin": allowed_origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
    )
    assert ok.status_code == 200
    assert ok.headers["access-control-allow-origin"] == allowed_origin
    assert ok.headers["access-control-allow-credentials"] == "true"
    assert ok.headers["access-control-allow-methods"] == "GET, POST, PATCH"
    assert (
        ok.headers["access-control-allow-headers"]
        == "Accept, Accept-Language, Authorization, Content-Language, Content-Type"
    )

    bad_origin = db_client.options(
        "/alerts",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert bad_origin.status_code == 400
    assert "access-control-allow-origin" not in bad_origin.headers

    bad_method = db_client.options(
        "/alerts",
        headers={
            "Origin": allowed_origin,
            "Access-Control-Request-Method": "DELETE",
        },
    )
    assert bad_method.status_code == 400

    bad_header = db_client.options(
        "/alerts",
        headers={
            "Origin": allowed_origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "X-Unexpected",
        },
    )
    assert bad_header.status_code == 400
