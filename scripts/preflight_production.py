"""Check local production environment files without printing their values."""

from email.utils import parseaddr
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import dotenv_values


ROOT = Path(__file__).resolve().parents[1]
PLACEHOLDER_MARKERS = ("your_", "example.com", "example.invalid", "changeme")


def read_env(path: Path) -> dict[str, str]:
    if not path.is_file():
        return {}
    return {key: str(value or "").strip() for key, value in dotenv_values(path).items() if key}


def is_https_origin(value: str) -> bool:
    try:
        parsed = urlsplit(value)
        return (
            parsed.scheme == "https"
            and bool(parsed.hostname)
            and not parsed.username
            and not parsed.password
            and parsed.path in ("", "/")
            and not parsed.query
            and not parsed.fragment
        )
    except ValueError:
        return False


def is_https_url(value: str) -> bool:
    try:
        parsed = urlsplit(value)
        return (
            parsed.scheme == "https"
            and bool(parsed.hostname)
            and not parsed.username
            and not parsed.password
            and not parsed.query
            and not parsed.fragment
        )
    except ValueError:
        return False


def main() -> int:
    issues: list[str] = []
    backend = read_env(ROOT / ".env.production")
    frontend = read_env(ROOT / "frontend" / ".env.production.local")

    required_backend = (
        "DATABASE_URL",
        "NEON_AUTH_BASE_URL",
        "TRIP_BACKEND_KEY",
        "GROQ_API_KEY",
        "TAVILY_API_KEY",
        "OPENWEATHERMAP_API_KEY",
        "EXCHANGE_RATE_API_KEY",
        "ALLOWED_ORIGINS",
    )
    required_frontend = ("NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET", "APP_ORIGIN")
    for name in required_backend:
        if not backend.get(name):
            issues.append(f".env.production is missing {name}")
        elif any(marker in backend[name].lower() for marker in PLACEHOLDER_MARKERS):
            issues.append(f".env.production still has a placeholder for {name}")
    for name in required_frontend:
        if not frontend.get(name):
            issues.append(f"frontend/.env.production.local is missing {name}")
        elif any(marker in frontend[name].lower() for marker in PLACEHOLDER_MARKERS):
            issues.append(f"frontend/.env.production.local still has a placeholder for {name}")

    domain = backend.get("APP_DOMAIN", "")
    acme_email = backend.get("ACME_EMAIL", "")
    if not domain:
        issues.append(".env.production is missing APP_DOMAIN")
    elif "://" in domain or "/" in domain or any(marker in domain.lower() for marker in PLACEHOLDER_MARKERS):
        issues.append("APP_DOMAIN must be the real hostname without a scheme or path")
    if not acme_email or "@" not in parseaddr(acme_email)[1] or any(
        marker in acme_email.lower() for marker in PLACEHOLDER_MARKERS
    ):
        issues.append("ACME_EMAIL must be a real email address for TLS certificate notices")

    expected_origin = f"https://{domain}" if domain and "://" not in domain else ""
    if expected_origin and not is_https_origin(expected_origin):
        issues.append("APP_DOMAIN must form a valid public HTTPS origin")
    if backend.get("APP_ENV") != "production":
        issues.append(".env.production must set APP_ENV=production")
    if backend.get("RUNTIME_ENV_FILE") != ".env.production":
        issues.append(".env.production must set RUNTIME_ENV_FILE=.env.production")
    if backend.get("FRONTEND_ENV_FILE") != "frontend/.env.production.local":
        issues.append(".env.production must set FRONTEND_ENV_FILE=frontend/.env.production.local")
    if expected_origin and backend.get("ALLOWED_ORIGINS", "").rstrip("/") != expected_origin:
        issues.append("ALLOWED_ORIGINS must exactly match https://APP_DOMAIN")
    if not is_https_url(backend.get("NEON_AUTH_BASE_URL", "")):
        issues.append("NEON_AUTH_BASE_URL must be an HTTPS endpoint")
    if backend.get("DATABASE_URL"):
        database_url = urlsplit(backend["DATABASE_URL"])
        sslmode = dict(pair.split("=", 1) for pair in database_url.query.split("&") if "=" in pair).get("sslmode")
        if database_url.scheme not in ("postgres", "postgresql") or sslmode not in ("require", "verify-full"):
            issues.append("DATABASE_URL must be PostgreSQL with sslmode=require or verify-full")
        if "-pooler." not in (database_url.hostname or ""):
            issues.append("DATABASE_URL must use Neon's pooled endpoint for runtime traffic")
    if backend.get("TRIP_BACKEND_KEY") and len(backend["TRIP_BACKEND_KEY"]) < 32:
        issues.append("TRIP_BACKEND_KEY must be at least 32 characters")

    if frontend.get("APP_ENV") != "production":
        issues.append("frontend/.env.production.local must set APP_ENV=production")
    if frontend.get("NEON_AUTH_BASE_URL", "").rstrip("/") != backend.get("NEON_AUTH_BASE_URL", "").rstrip("/"):
        issues.append("Frontend and backend must use the same production Neon Auth endpoint")
    if frontend.get("NEON_AUTH_COOKIE_SECRET") and len(frontend["NEON_AUTH_COOKIE_SECRET"]) < 32:
        issues.append("NEON_AUTH_COOKIE_SECRET must be at least 32 characters")
    if expected_origin and frontend.get("APP_ORIGIN", "").rstrip("/") != expected_origin:
        issues.append("APP_ORIGIN must exactly match https://APP_DOMAIN")
    if frontend.get("APP_ORIGIN") and not is_https_origin(frontend["APP_ORIGIN"].rstrip("/")):
        issues.append("APP_ORIGIN must be an HTTPS origin without a path")

    if issues:
        print("Production preflight failed:")
        for issue in issues:
            print(f"- {issue}")
        return 1
    print("Production environment files passed local preflight. Verify Neon Auth settings and run the staging checklist before launch.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
