"""Settings for real-data features (statement upload, bill reader, test top-up, Paytm). Read from the same
backend/.env as app.core.config (real environment variables win). Kept separate so config.py stays small."""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict

from .config import API_DIR


class DataSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(API_DIR / ".env"), env_file_encoding="utf-8", extra="ignore")

    # statement upload
    sales_upload_max_mb: float = 8.0
    sales_min_days_for_own_forecast: int = 14
    # live weather (Open-Meteo 16-day forecast, no key); cached per ~1 km cell
    weather_live: bool = True
    weather_cache_seconds: int = 3600
    # bill reader (Groq vision)
    invoice_max_mb: float = 8.0
    vision_timeout_seconds: float = 40.0
    # test money top-up (no real payment): per merchant per IST day
    topup_daily_cap_paise: int = 5_000_000  # ₹50,000
    # Paytm payment gateway (staging). Checkout + checksum verification only when MID + key are set.
    paytm_mid: str | None = None
    paytm_merchant_key: str | None = None
    paytm_website: str = "WEBSTAGING"
    paytm_host: str = "https://securestage.paytmpayments.com"
    paytm_callback_url: str | None = None  # where Paytm redirects the browser after checkout (frontend page)
    # without a merchant key, the webhook needs this shared secret in the X-Mohalla-Webhook-Secret header
    paytm_webhook_secret: str | None = None

    @property
    def paytm_configured(self) -> bool:
        return bool(self.paytm_mid and self.paytm_merchant_key)


data_settings = DataSettings()
