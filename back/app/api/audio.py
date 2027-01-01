import asyncio
import io
import logging
import wave
from typing import Annotated

import assemblyai as aai
from elevenlabs.client import ElevenLabs
from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.services.auth import providers_allowed

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/audio", tags=["audio"])

ELEVENLABS_MODEL = "eleven_multilingual_v2"
MAX_AUDIO_BYTES = 10 * 1024 * 1024


DEMO_TRANSCRIPT = "Transcripción de demostración: el audio no se ha procesado."


def _silent_wav() -> bytes:
    """Half a second of silence: a playable stand-in for TTS in demo mode."""
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(8000)
        wav.writeframes(bytes(8000))
    return buffer.getvalue()


class SynthesizeRequest(BaseModel):
    text: str = Field(max_length=5000)
    lang: str = Field(default="es", max_length=32)


@router.post("/transcribe", dependencies=[Depends(rate_limit)])
async def transcribe(
    file: UploadFile,
    allowed: Annotated[bool, Depends(providers_allowed)],
) -> dict[str, str]:
    audio_bytes = await file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds the 10 MB limit.")

    settings = get_settings()
    if not allowed:
        return {"text": DEMO_TRANSCRIPT}
    if not settings.assemblyai_api_key:
        raise HTTPException(status_code=503, detail="STT not configured")

    def _transcribe() -> str:
        aai.settings.api_key = settings.assemblyai_api_key
        config = aai.TranscriptionConfig(
            speech_models=["universal-3-pro", "universal-2"],
            language_detection=True,
        )
        transcript = aai.Transcriber(config=config).transcribe(io.BytesIO(audio_bytes))
        if transcript.status == aai.TranscriptStatus.error:
            raise RuntimeError(transcript.error)
        return transcript.text or ""

    try:
        text = await asyncio.to_thread(_transcribe)
    except Exception as exc:
        logger.exception("STT provider request failed")
        raise HTTPException(status_code=502, detail="Speech transcription provider failed.") from exc
    return {"text": text}


@router.post("/synthesize", dependencies=[Depends(rate_limit)])
async def synthesize(
    body: SynthesizeRequest,
    allowed: Annotated[bool, Depends(providers_allowed)],
) -> StreamingResponse:
    settings = get_settings()
    if not allowed:
        audio_bytes = _silent_wav()
        return StreamingResponse(
            iter([audio_bytes]),
            media_type="audio/wav",
            headers={"Content-Length": str(len(audio_bytes))},
        )
    if not settings.eleven_labs_api_key:
        raise HTTPException(status_code=503, detail="TTS not configured")

    def _synthesize() -> bytes:
        voice_id = settings.eleven_labs_voice_id_ca if body.lang == "ca" else settings.eleven_labs_voice_id_es
        client = ElevenLabs(api_key=settings.eleven_labs_api_key)
        chunks = client.text_to_speech.convert(
            voice_id=voice_id,
            text=body.text,
            model_id=ELEVENLABS_MODEL,
        )
        return b"".join(chunks)

    try:
        audio_bytes = await asyncio.to_thread(_synthesize)
    except Exception as exc:
        logger.exception("TTS provider request failed")
        raise HTTPException(status_code=502, detail="Speech synthesis provider failed.") from exc

    return StreamingResponse(
        iter([audio_bytes]),
        media_type="audio/mpeg",
        headers={"Content-Length": str(len(audio_bytes))},
    )
