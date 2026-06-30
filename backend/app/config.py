from pydantic_settings import BaseSettings, SettingsConfigDict
from pathlib import Path


_PROJECT_ROOT = Path(__file__).parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[str(_PROJECT_ROOT / ".env"), ".env"],
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "sqlite+aiosqlite:///./data/db/coasters.db"
    image_dir: Path = Path("./data/images")
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 30  # 30 days

    shared_username: str = "admin"
    shared_password_hash: str = ""  # bcrypt hash, set via env

    duplicate_threshold: float = 0.92
    partial_threshold: float = 0.80
    brewery_match_threshold: float = 0.85

    clip_model: str = "ViT-B-32"
    clip_pretrained: str = "laion2b_s34b_b79k"
    ocr_languages: list[str] = ["en", "de"]

    @property
    def migrations_dir(self) -> Path:
        return Path(__file__).parent / "migrations"


settings = Settings()
