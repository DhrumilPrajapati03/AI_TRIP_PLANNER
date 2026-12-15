import os
import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlparse

from dotenv import load_dotenv


@dataclass(frozen=True)
class Settings:
    database_url: str
    auth_url: str
    backend_key: str
    origins: tuple[str, ...]
    environment: str = "development"
    agent_timeout: int = 120  # the browser gives up at 135 s, the proxy at 150 s
    wikimedia_contact: str = ""  # a web address or email; empty turns place photos off

    @property
    def auth_origin(self):
        parsed = urlparse(self.auth_url)
        return f"{parsed.scheme}://{parsed.netloc}"

    @classmethod
    def from_env(cls):
        load_dotenv()
        required = ("DATABASE_URL", "NEON_AUTH_BASE_URL", "TRIP_BACKEND_KEY", "GROQ_API_KEY",
                    "TAVILY_API_KEY", "OPENWEATHERMAP_API_KEY", "EXCHANGE_RATE_API_KEY")
        missing = [name for name in required if not os.getenv(name) or os.getenv(name, "").startswith("your_")]
        if missing:
            raise RuntimeError("Missing required configuration: " + ", ".join(missing))
        auth_url = os.environ["NEON_AUTH_BASE_URL"].rstrip("/")
        if urlparse(auth_url).scheme != "https":
            raise RuntimeError("NEON_AUTH_BASE_URL must use HTTPS")
        database_url = os.environ["DATABASE_URL"]
        if urlparse(database_url).scheme not in ("postgres", "postgresql"):
            raise RuntimeError("DATABASE_URL must be a PostgreSQL connection URL")
        if parse_qs(urlparse(database_url).query).get("sslmode", [""])[0] not in ("require", "verify-full"):
            raise RuntimeError("DATABASE_URL must require TLS")
        origins = tuple(x.strip().rstrip("/") for x in os.getenv(
            "ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if x.strip())
        environment = os.getenv("APP_ENV", "development")
        if not origins or "*" in origins:
            raise RuntimeError("ALLOWED_ORIGINS must contain explicit frontend origins")
        if environment == "production" and any(urlparse(origin).scheme != "https" for origin in origins):
            raise RuntimeError("Production frontend origins must use HTTPS")
        if len(os.environ["TRIP_BACKEND_KEY"]) < 32:
            raise RuntimeError("TRIP_BACKEND_KEY must have at least 32 characters")
        contact = os.getenv("WIKIMEDIA_CONTACT", "").strip()
        if contact and not re.fullmatch(r"https://[^\s()]{4,200}|[^\s()@]+@[^\s()@]+\.[^\s()@]+", contact, re.ASCII):
            raise RuntimeError("WIKIMEDIA_CONTACT must be an https:// address or an email address")
        return cls(database_url, auth_url, os.environ["TRIP_BACKEND_KEY"], origins, environment, wikimedia_contact=contact)
