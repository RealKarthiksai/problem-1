from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- OpenRouter (chat provider when configured) ---
    openrouter_api_key: str = ""
    openrouter_chat_model: str = "openai/gpt-4o-mini"

    # --- Gemini (embeddings + fallback chat) ---
    gemini_api_key: str = ""
    gemini_chat_model: str = "gemini-3.8-flash"
    gemini_embedding_model: str = "gemini-embedding-2"
    embedding_dim: int = 768

    # --- Database ---
    database_url: str = "postgresql+asyncpg://klh:klh@localhost:5433/klh"

    # --- Paths ---
    data_dir: Path = ROOT_DIR / "data"

    # --- Server ---
    api_port: int = 8001
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # --- RAG tuning ---
    chunk_max_chars: int = 950
    chunk_overlap_chars: int = 130
    vector_candidates: int = 20
    keyword_candidates: int = 20
    top_k: int = 8
    history_max_messages: int = 8

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def upload_dir(self) -> Path:
        return self.data_dir / "uploads"


@lru_cache
def get_settings() -> Settings:
    return Settings()
