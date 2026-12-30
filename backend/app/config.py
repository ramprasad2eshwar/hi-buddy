import os
from functools import lru_cache
from typing import List


class Settings:
    """Application configuration loaded from environment variables."""

    app_name: str = os.getenv("APP_NAME", "SSD Performance Intelligence Dashboard")
    app_version: str = "1.0.0"
    environment: str = os.getenv("ENVIRONMENT", "development")

    # PostgreSQL primary database (SQLite supported for local offline smoke tests)
    database_url: str = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg2://ssd_admin:ssd_secure_pass@localhost:5432/ssd_perf_db",
    )

    # Security & SSO (Company OIDC / SAML reverse-proxy compatible)
    jwt_secret: str = os.getenv("JWT_SECRET", "change-me-in-production-use-vault-secret")
    jwt_algorithm: str = os.getenv("JWT_ALGORITHM", "HS256")
    jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "480"))

    auth_mode: str = os.getenv("AUTH_MODE", "local")  # local | oidc | saml_proxy
    sso_issuer_url: str = os.getenv("SSO_ISSUER_URL", "")
    sso_client_id: str = os.getenv("SSO_CLIENT_ID", "")
    sso_audience: str = os.getenv("SSO_AUDIENCE", "")
    sso_proxy_user_header: str = os.getenv("SSO_PROXY_USER_HEADER", "X-Forwarded-Email")
    sso_proxy_name_header: str = os.getenv("SSO_PROXY_NAME_HEADER", "X-Forwarded-User")
    sso_proxy_role_header: str = os.getenv("SSO_PROXY_ROLE_HEADER", "X-Forwarded-Role")

    # Strict private-cloud policy: zero outbound telemetry or public AI calls
    external_ai_enabled: bool = False
    allow_outbound_telemetry: bool = False

    # Upload limits
    max_upload_mb: int = int(os.getenv("MAX_UPLOAD_MB", "50"))

    @property
    def cors_origins(self) -> List[str]:
        raw = os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173",
        )
        return [o.strip() for o in raw.split(",") if o.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
