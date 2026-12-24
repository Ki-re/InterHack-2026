from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

# Placeholders published in this repo; "" is what compose passes when the var is unset.
_WEAK_JWT_SECRETS = {
    "",
    "change-me-in-development",
    "cambia-esto-por-un-secreto-largo-y-aleatorio",
}


def jwt_secret_is_weak(secret: str) -> bool:
    return secret in _WEAK_JWT_SECRETS or len(secret) < 32


class Settings(BaseSettings):
    app_name: str = "InterHack API"
    database_url: str = "sqlite+aiosqlite:///./app.db"
    frontend_origin: str = "http://localhost:5173"
    jwt_secret_key: str = "change-me-in-development"
    access_token_expire_minutes: int = 1440
    gemini_api_key: str = ""
    groq_api_key: str = ""
    eleven_labs_api_key: str = ""
    eleven_labs_voice_id_es: str = "RwzBDEn5f6FIgpAjH9YN"
    eleven_labs_voice_id_ca: str = "RwzBDEn5f6FIgpAjH9YN"
    assemblyai_api_key: str = ""
    # False = AI chat / voice endpoints return canned demo responses, no paid calls.
    external_providers_enabled: bool = False
    # Open registration would hand out tokens that unlock the paid providers.
    registration_enabled: bool = False

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
