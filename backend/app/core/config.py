import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_ROOT / ".env")

LOCAL_FRONTEND_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)


class SupabaseConfigurationError(RuntimeError):
    pass


class GeminiConfigurationError(RuntimeError):
    pass


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str
    cors_origins: tuple[str, ...]
    gemini_api_key: str
    gemini_model: str

    @classmethod
    def from_environment(cls) -> "Settings":
        configured_origins = tuple(
            origin.strip()
            for origin in os.getenv("CORS_ORIGINS", "").split(",")
            if origin.strip()
        )
        if "*" in configured_origins:
            raise ValueError("CORS_ORIGINS must contain explicit origins, not '*'.")

        return cls(
            supabase_url=os.getenv("SUPABASE_URL", "").strip(),
            supabase_anon_key=os.getenv("SUPABASE_ANON_KEY", "").strip(),
            supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
            cors_origins=tuple(dict.fromkeys((*LOCAL_FRONTEND_ORIGINS, *configured_origins))),
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_model=(
                os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
                or "gemini-3.5-flash-lite"
            ),
        )

    def require_auth(self) -> None:
        if not self.supabase_url or not self.supabase_anon_key:
            raise SupabaseConfigurationError(
                "Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env."
            )

    def require_service_role(self) -> None:
        self.require_auth()
        if not self.supabase_service_role_key:
            raise SupabaseConfigurationError(
                "Set SUPABASE_SERVICE_ROLE_KEY in backend/.env."
            )

    def require_gemini(self) -> None:
        if not self.gemini_api_key:
            raise GeminiConfigurationError(
                "Set GEMINI_API_KEY in backend/.env."
            )
        if not self.gemini_model:
            raise GeminiConfigurationError(
                "Set GEMINI_MODEL in backend/.env."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings.from_environment()
