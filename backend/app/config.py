from pydantic import Field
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
    ai_chat_completions_url: str = ""
    ai_api_key: str = ""
    ai_model: str = ""
    ai_chat_monthly_cap_pro: int = Field(default=0, ge=0, le=1000)
    ai_chat_monthly_cap_business: int = Field(default=0, ge=0, le=1000)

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

    @property
    def ai_provider_configured(self) -> bool:
        return bool(
            self.ai_chat_completions_url.strip()
            and self.ai_api_key.strip()
            and self.ai_model.strip()
        )


settings = Settings()
