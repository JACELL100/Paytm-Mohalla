from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parents[2]  # backend/
REPO_ROOT = API_DIR.parent
# backend/.env, unless MOHALLA_NO_DOTENV=1 (pytest sets it so the developer's live settings never leak into tests)
ENV_FILE: str | None = None if os.environ.get("MOHALLA_NO_DOTENV") == "1" else str(API_DIR / ".env")

ANVIL_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
ANVIL_MNEMONIC = "test test test test test test test test test test test junk"


class Settings(BaseSettings):
    # only backend/.env is read (real environment variables win). The repo-root .env is deliberately NOT
    # loaded: it holds Supabase settings that would silently switch the zero-config dev mode to Postgres.
    model_config = SettingsConfigDict(env_file=ENV_FILE, env_file_encoding="utf-8", extra="ignore",
                                      populate_by_name=True)

    # database
    database_url: str = "sqlite+aiosqlite:///./mohalla.db"
    db_echo: bool = False
    pg_driver: str = "auto"  # auto | psycopg | asyncpg (auto = psycopg when installed: 1 round trip/statement)

    # auth
    supabase_url: str | None = None
    supabase_anon_key: str | None = Field(default=None, validation_alias=AliasChoices(
        "SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY", "supabase_anon_key"))
    supabase_service_role_key: str | None = Field(default=None, validation_alias=AliasChoices(
        "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "supabase_service_role_key"))
    auth_mode: str | None = None  # dev | supabase (default: supabase if SUPABASE_URL is set)

    # demo
    demo_mode: bool = True
    demo_now: str = "2026-12-26T09:00:00+05:30"
    demo_clock_rate: float = 1.0  # demo seconds per real second (0 freezes the clock)
    demo_pool_deadline_minutes: float = 3.0
    engine_pool_deadline_minutes: float = 120.0
    # live mode (DEMO_MODE=false): real sign-ups only (see docs/API_CONTRACT.md "Live mode & onboarding")
    min_pool_shops: int = 5  # pools need this many shops (stage pilot: 2); also the merchant privacy threshold
    ops_emails: str = ""  # comma separated; these Supabase users become ops automatically
    starter_credit_paise: int = 1_500_000  # Pool Credit limit for shops with no sales history yet (₹15,000)
    nominatim_url: str = "https://nominatim.openstreetmap.org"
    geo_user_agent: str = "Mohalla/1.0 (Paytm hackathon prototype; reverse geocoding for shop onboarding)"
    india_post_url: str = "https://api.postalpincode.in"  # pincode -> post offices (locality names); key-less
    background_jobs: bool = True
    job_interval_seconds: float = 10.0
    relayer_interval_seconds: float = 0.5

    # ai
    groq_api_key: str | None = None
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_model_agent: str = "openai/gpt-oss-120b"
    groq_model_stt: str = "whisper-large-v3"
    groq_model_vision: str = "qwen/qwen3.8-27b"
    llm_timeout_seconds: float = 8.0  # per Groq call (one retry)
    voice_llm_budget_seconds: float = 12.0  # whole voice turn; past this the rule-based parser answers

    # supply risk engine (services/supply_risk.py): watches news + commodity markets + weather for supply shocks
    supply_risk_enabled: bool = True  # background refresh loop (also needs BACKGROUND_JOBS)
    supply_risk_refresh_minutes: float = 30.0  # how often to re-fetch news / market data
    supply_risk_news_days: int = 14  # headlines older than this are ignored
    supply_risk_llm: bool = True  # let the LLM (Groq) weigh headlines and write reasons; rules work without it
    supply_risk_user_agent: str = "Mozilla/5.0 (compatible; MohallaSupplyWatch/1.0)"

    # phone calls (OpenLine SIM gateway on the venue laptop; the API only queues calls)
    openline_url: str = "http://127.0.0.1:8787"
    openline_api_key: str | None = None
    openline_device_id: str | None = None  # empty = first connected phone
    call_agent_host: str = "127.0.0.1"
    call_agent_port: int = 9100
    call_agent_ws_url: str = "ws://127.0.0.1:9100/agent"  # where the gateway connects for call audio
    call_hours_start: int = 9  # IST; system-initiated calls only inside these hours
    call_hours_end: int = 20
    call_max_attempts: int = 2
    call_retry_minutes: int = 2
    call_max_seconds: int = 300
    call_confirm_limit_paise: int = 1_000_000  # spoken "haan" can confirm up to ₹10,000; above that, tap in the app
    call_tts_voice: str = "hi-IN-SwaraNeural"
    call_tts_voice_en: str = "en-IN-NeerjaNeural"
    call_stt_model: str = "whisper-large-v3-turbo"
    call_queue_ttl_minutes: int = 30  # the worker never dials a call queued longer ago than this (stale rows)
    call_require_audio: bool = True  # don't dial while the phone reports its call-audio helper isn't running
    call_clock_sync_url: str | None = None  # hosted API base URL; the worker copies its demo clock (/demo/state)
    # fallback LLMs for the call agent when Groq is slow or rate-limited (OpenAI-compatible, free models)
    openrouter_api_key: str | None = None
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_models: str = "nvidia/nemotron-3-ultra-550b-a55b:free,google/gemma-4-31b-it:free"
    # web calls (browser <-> the same voice agent over a raw-PCM WebSocket; see calling/README.md)
    web_call_secret: str | None = None  # HMAC key shared by the API (issues tokens) and the worker (checks them)
    web_call_ws_url: str = "wss://agent.jacell.tech/web"  # what the browser connects to (the worker's /web)
    web_call_ring_seconds: int = 30  # an in-app call nobody accepts -> no_answer after this
    web_call_token_minutes: int = 10
    # reminder calls (pool closing / delivery today / repayment tomorrow), run by the call worker only
    call_scheduler: bool = False
    call_scheduler_interval_seconds: float = 60.0
    call_scheduler_max_per_tick: int = 5

    # chain
    chain_mode: str = "off"  # off | local | sepolia
    rpc_url: str | None = None
    sepolia_rpc_url: str | None = None
    operator_private_key: str | None = None
    merchant_mnemonic: str | None = None
    tinr_address: str | None = None
    pools_address: str | None = None
    treasury_address: str | None = None
    eas_address: str = "0xC2679fBD37d54388Ce493F1DB75320D236e1815e"
    eas_schema_delivery_uid: str | None = None
    eas_schema_commitment_uid: str | None = None
    fee_bps: int = 100
    sim_tx_delay_seconds: float = 1.5
    gas_limit_multiplier: float = 1.0  # scale every relayer gas limit if a network reprices gas again

    # misc
    qr_hmac_secret: str = "mohalla-dev-qr-secret"
    qr_ttl_minutes: int = 10
    frontend_origin: str | None = None
    frontend_origin_regex: str | None = None  # e.g. https://paytm-mohalla.*\.vercel\.app
    public_api_url: str = "http://localhost:8000"

    # telegram bot
    telegram_bot_token: str | None = None
    telegram_bot_username: str = "PaytmMohallaAlertBot"
    telegram_polling: bool = True

    @property
    def effective_auth_mode(self) -> str:
        if self.auth_mode in ("dev", "supabase"):
            return self.auth_mode
        return "supabase" if self.supabase_url else "dev"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def llm_enabled(self) -> bool:
        return bool(self.groq_api_key)

    @property
    def effective_rpc_url(self) -> str:
        if self.chain_mode == "sepolia":
            return self.rpc_url or self.sepolia_rpc_url or ""
        return self.rpc_url or "http://127.0.0.1:8545"

    @property
    def effective_operator_key(self) -> str:
        return self.operator_private_key or (ANVIL_KEY if self.chain_mode == "local" else "")

    @property
    def effective_mnemonic(self) -> str:
        return self.merchant_mnemonic or ANVIL_MNEMONIC


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
