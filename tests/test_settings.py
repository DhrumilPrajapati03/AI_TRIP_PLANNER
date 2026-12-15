import unittest
from unittest.mock import patch

from backend.settings import Settings


class SettingsTests(unittest.TestCase):
    def configured(self, **overrides):
        return {
            "DATABASE_URL": "postgresql://trip_runtime:fake@localhost/test?sslmode=require",
            "NEON_AUTH_BASE_URL": "https://test.neonauth.test/neondb/auth",
            "TRIP_BACKEND_KEY": "test-backend-capability-12345678901234567890",
            "GROQ_API_KEY": "test-groq", "TAVILY_API_KEY": "test-tavily",
            "OPENWEATHERMAP_API_KEY": "test-weather", "EXCHANGE_RATE_API_KEY": "test-currency",
            "APP_ENV": "production", "ALLOWED_ORIGINS": "https://trips.example.com",
            **overrides,
        }

    def load(self, values):
        with patch("backend.settings.load_dotenv"), patch.dict("os.environ", values, clear=True):
            return Settings.from_env()

    def test_production_settings(self):
        settings = self.load(self.configured())
        self.assertEqual(settings.origins, ("https://trips.example.com",))
        self.assertEqual(settings.agent_timeout, 120)

    def test_missing_settings_fail_closed_without_secret_values(self):
        values = self.configured()
        del values["NEON_AUTH_BASE_URL"]
        with self.assertRaises(RuntimeError) as caught:
            self.load(values)
        self.assertIn("NEON_AUTH_BASE_URL", str(caught.exception))
        self.assertNotIn(values["TRIP_BACKEND_KEY"], str(caught.exception))

    def test_wildcard_and_insecure_origins_rejected(self):
        for origin in ("*", "http://trips.example.com", ""):
            with self.subTest(origin=origin), self.assertRaises(RuntimeError):
                self.load(self.configured(ALLOWED_ORIGINS=origin))

    def test_database_requires_tls(self):
        with self.assertRaises(RuntimeError):
            self.load(self.configured(DATABASE_URL="postgresql://trip_runtime:fake@localhost/test"))

    def test_insecure_database_url_and_short_capability_rejected(self):
        for override in ({"NEON_AUTH_BASE_URL": "http://test.neonauth.test"}, {"TRIP_BACKEND_KEY": "short"}):
            with self.subTest(override=override), self.assertRaises(RuntimeError):
                self.load(self.configured(**override))
