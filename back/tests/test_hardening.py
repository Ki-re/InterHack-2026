import pytest
from fastapi.testclient import TestClient

from app.api import audio
from app.core import rate_limit
from app.core.config import get_settings
from app.llm import router as llm_router
from app.main import app

client = TestClient(app)  # no context manager: skips lifespan, so no DB needed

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


def _no_outbound(*args, **kwargs):
    raise AssertionError("paid provider called while disabled")


@pytest.fixture(autouse=True)
def flag_off(monkeypatch):
    monkeypatch.setenv("EXTERNAL_PROVIDERS_ENABLED", "false")
    for key in ("GEMINI_API_KEY", "ELEVEN_LABS_API_KEY", "ASSEMBLYAI_API_KEY"):
        monkeypatch.setenv(key, "fake")
    monkeypatch.setattr(llm_router, "get_ai_response", _no_outbound)
    monkeypatch.setattr(audio, "ElevenLabs", _no_outbound)
    monkeypatch.setattr(audio.aai, "Transcriber", _no_outbound)
    get_settings.cache_clear()
    rate_limit._hits.clear()
    yield
    get_settings.cache_clear()


def test_flag_off_returns_canned_responses():
    chat = client.post("/ai/chat", json=CHAT)
    assert chat.status_code == 200
    assert "demostración" in chat.json()["response"]

    speech = client.post("/audio/synthesize", json={"text": "hola"})
    assert speech.status_code == 200
    assert speech.headers["content-type"] == "audio/wav"
    assert speech.content.startswith(b"RIFF")

    transcript = client.post("/audio/transcribe", files={"file": ("a.webm", b"x")})
    assert transcript.status_code == 200
    assert transcript.json() == {"text": audio.DEMO_TRANSCRIPT}


def test_rate_limit_is_per_real_ip():
    def post(forwarded_for):
        return client.post("/ai/chat", json=CHAT, headers={"X-Forwarded-For": forwarded_for})

    for i in range(rate_limit.MAX_REQUESTS):
        assert post(f"10.0.0.{i}, 203.0.113.7").status_code == 200

    # A new spoofed first hop does not buy a new bucket.
    blocked = post("10.9.9.9, 203.0.113.7")
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == str(rate_limit.WINDOW_SECONDS)
    # The bucket is shared by the three endpoints, not by other visitors.
    assert client.post(
        "/audio/synthesize", json={"text": "a"}, headers={"X-Forwarded-For": "203.0.113.7"}
    ).status_code == 429
    assert post("203.0.113.8").status_code == 200
