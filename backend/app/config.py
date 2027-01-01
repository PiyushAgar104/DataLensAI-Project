from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "DataLensAI API"
    allowed_origins: str = "http://localhost:5173,http://localhost:5174,http://localhost:5175,http://127.0.0.1:5173,http://127.0.0.1:5174,http://127.0.0.1:5175"
    max_upload_bytes: int = 50 * 1024 * 1024
    dataset_ttl_seconds: int = 3600
    supabase_url: str = "https://dxchszmsokqrsqydxwkk.supabase.co"
    supabase_anon_key: str = "sb_publishable_fQWRy_euZUjJXzp90C7q9Q_cdN8LJra"
    supabase_service_role_key: str = ""
    upi_id: str = ""
    upi_payee_name: str = ""
    upi_qr_image_url: str = ""
    admin_user_ids: str = ""
    invoice_seller_name: str = ""
    invoice_seller_address: str = ""
    invoice_seller_email: str = ""
    invoice_gstin: str = ""
    invoice_sac_code: str = ""

    model_config = SettingsConfigDict(env_file=("backend/.env", ".env"), env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def upi_checkout_configured(self) -> bool:
        return bool(
            self.upi_id.strip()
            and self.upi_payee_name.strip()
            and self.supabase_url.strip()
            and self.supabase_service_role_key.strip()
        )


settings = Settings()
