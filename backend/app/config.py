from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import field_validator
from pathlib import Path
from typing import Optional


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

    # OAuth (personal Google account - the only option that works without a paid
    # Workspace Shared Drive, since service accounts have no storage quota of their own)
    gdrive_oauth_client_file: Optional[Path] = None
    gdrive_oauth_token_file: Optional[Path] = Path("gdrive-oauth-token.json")
    # Service account (only viable with a Workspace Shared Drive shared to it)
    gdrive_service_account_file: Optional[Path] = None
    gdrive_folder_id: Optional[str] = None
    backup_cron: str = "0 3 * * 0"  # every Sunday at 03:00
    backup_include_images: bool = False
    backup_excel_filename: str = "coaster-vault-backup.xlsx"
    backup_images_filename: str = "coaster-vault-images.zip"
    soft_delete_retention_days: int = 30

    @field_validator(
        "gdrive_oauth_client_file", "gdrive_oauth_token_file", "gdrive_service_account_file", mode="before"
    )
    @classmethod
    def _resolve_gdrive_path(cls, v) -> Optional[Path]:
        # An unset/empty env var (GDRIVE_SERVICE_ACCOUNT_FILE=) must mean "not
        # configured", not Path("") - which pydantic would otherwise coerce into the
        # current directory (and it "exists", which would wrongly enable backups).
        if v is None or v == "":
            return None
        p = Path(v)
        # Relative paths in .env (e.g. "gdrive-oauth-token.json") are meant to sit next
        # to the .env file at the project root, not relative to whatever the server's
        # current working directory happens to be (backend/ during `uvicorn --reload`,
        # /app in Docker, etc.).
        return p if p.is_absolute() else _PROJECT_ROOT / p

    @property
    def backup_enabled(self) -> bool:
        if not self.gdrive_folder_id:
            return False
        has_oauth_token = bool(self.gdrive_oauth_token_file and self.gdrive_oauth_token_file.exists())
        has_service_account = bool(
            self.gdrive_service_account_file and self.gdrive_service_account_file.exists()
        )
        return has_oauth_token or has_service_account

    @property
    def migrations_dir(self) -> Path:
        return Path(__file__).parent / "migrations"


settings = Settings()
