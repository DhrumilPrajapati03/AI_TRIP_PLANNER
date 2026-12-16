import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e", fullyParallel: true,
  // CI has no graphics card, so the live map on the landing page makes every step there take seconds.
  timeout: 90_000, expect: { timeout: 15_000 },
  use: { baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev -- --port 3100 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3100", reuseExistingServer: false, timeout: 120000,
    env: { NEON_AUTH_BASE_URL: "https://test.neonauth.test/neondb/auth", NEON_AUTH_COOKIE_SECRET: "test-cookie-secret-at-least-32-characters", NEXT_PUBLIC_API_URL: "http://127.0.0.1:8100", APP_ORIGIN: "http://127.0.0.1:3100" },
  },
});
