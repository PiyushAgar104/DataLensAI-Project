from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "DataLensAI API"
    allowed_origins: str = "http://localhost:5173,http://localhost:5174,http://localhost:5175,http://127.0.0.1:5173,http://127.0.0.1:5174,http://127.0.0.1:5175"
    max_upload_bytes: int = 50 * 1024 * 1024
    dataset_ttl_seconds: int = 3600
    llm_api_key: str | None = None
    llm_model: str | None = None
    admin_token: str | None = None
    merchant_upi_id: str | None = None
    database_path: str = "backend/data/datalensai.db"
    payment_screenshot_dir: str = "backend/data/payment_screenshots"
    admin_session_ttl_seconds: int = 3600
    database_url: str = "sqlite:///backend/data/datalensai.db"
    mongodb_url: str | None = None
    mongodb_database: str = "datalensai"
    session_cookie_name: str = "datalensai_session"
    session_ttl_seconds: int = 604800
    password_reset_ttl_seconds: int = 3600
    frontend_public_url: str = "http://localhost:5173"
    backend_public_url: str = "http://localhost:8000"
    google_client_id: str | None = None
    google_client_secret: str | None = None
    google_oauth_scopes: str = "openid email profile"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    dataset_storage_dir: str = "backend/data/datasets"

    model_config = SettingsConfigDict(env_file=("backend/.env", ".env"), env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origins(self) -> list[str]:
        origins = [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]
        if self.frontend_public_url and self.frontend_public_url not in origins:
            origins.append(self.frontend_public_url)
        return origins

    @property
    def production_cookie_secure(self) -> bool:
        return self.frontend_public_url.startswith("https://")


settings = Settings()
