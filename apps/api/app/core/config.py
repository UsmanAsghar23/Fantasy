from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    api_host: str = "0.0.0.0"
    api_port: int = 8000
    database_url: str = "postgresql://fantasy:fantasy@localhost:5432/fantasy"

    jwt_secret: str = "dev-change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7  # 7 days

    google_client_id: str = ""
    google_client_secret: str = ""

    cors_origins: str = "http://localhost:3000"

    sync_cache_dir: str = ".cache"

    # Fernet key (url-safe base64) for encrypting ESPN cookies. Required for ESPN connections.
    connection_encryption_key: str = ""

    # Gemini API key for AI start/sit chat (optional server fallback; users can save their own key)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
