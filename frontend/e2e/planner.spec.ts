import { test, expect, type Page } from "@playwright/test";

const user = { id: "00000000-0000-4000-8000-000000000001", email: "test@example.com", name: "Test User", emailVerified: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
const session = { session: { id: "test-session", userId: user.id, token: "test-cookie-token", expiresAt: new Date(Date.now() + 3600000).toISOString(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, user };

const SESSION_COOKIE = "__Secure-neon-auth.session_token";
const sessionCookie = `${SESSION_COOKIE}=test-cookie-token; Path=/; Secure; HttpOnly; SameSite=Lax`;

async function mockAuth(page: Page, initiallySignedIn: boolean, initiallyVerified = true) {
  // The server renders the product page unless a session cookie is present, as it would be after Neon Auth signs in.
  if (initiallySignedIn) await page.context().addCookies([{ name: SESSION_COOKIE, value: "test-cookie-token", domain: "127.0.0.1", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
  let signedIn = initiallySignedIn;
  let verified = initiallyVerified;
  await page.route("**/api/auth/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/email-otp/verify-email")) { verified = true; return route.fulfill({ json: { status: true, user: { ...user, emailVerified: true } } }); }
    if (path.endsWith("/sign-in/email")) { signedIn = true; return route.fulfill({ json: { token: "test-cookie-token", user, redirect: false }, headers: { "Set-Cookie": sessionCookie } }); }
    if (path.endsWith("/sign-out")) { signedIn = false; return route.fulfill({ json: { success: true } }); }
    if (path.endsWith("/token")) return route.fulfill({ json: signedIn ? { token: "test-access-token" } : null });
    return route.fulfill({ json: signedIn ? { ...session, user: { ...user, emailVerified: verified } } : null });
  });
}
const thread = "10000000-0000-4000-8000-000000000001";

async function authenticated(page: Page) {
  await mockAuth(page, true);
  await page.route("http://127.0.0.1:8100/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100", "Access-Control-Allow-Headers": "authorization,content-type", "Access-Control-Allow-Methods": "GET,POST,DELETE" } });
    const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" };
    if (path === "/ready") return route.fulfill({ json: { status: "ready" }, headers });
    if (path === "/conversations") return route.fulfill({ json: [], headers });
    return route.fulfill({ json: [], headers });
  });
}

test("signed-out visitors get the product page, and its choices carry into the planner", async ({ page }) => {
  await mockAuth(page, false);
  await page.route("http://127.0.0.1:8100/**", (route) => route.fulfill({ json: [], headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Your whole trip, from one message." })).toBeVisible();

  // The hero footage can be paused and stepped through by place.
  await page.getByRole("button", { name: "Pause background video" }).click();
  await expect(page.getByRole("button", { name: "Play background video" })).toBeVisible();
  await page.getByRole("button", { name: "Show Manali, Himachal Pradesh" }).click();
  await expect(page.getByRole("button", { name: "Show Manali, Himachal Pradesh" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: "Plan 5 days here" })).toBeVisible();

  // Personal choices change the example plan and are saved as trip options.
  const personal = page.locator("#personal");
  const before = await personal.getByText(/₹.* to ₹/).first().textContent();
  await personal.getByRole("radio", { name: "Luxury" }).click();
  await personal.getByRole("button", { name: "More adults" }).click();
  await expect(personal.getByText("3 travellers, 2 rooms")).toBeVisible();
  expect(await personal.getByText(/₹.* to ₹/).first().textContent()).not.toBe(before);

  // The tabs work from the keyboard.
  await page.getByRole("tab", { name: "Route" }).focus();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Costs" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("Trip total for two");

  // A trip idea waits in the planner after sign-in, with the options chosen above.
  await page.getByRole("button", { name: /Rajasthan/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await dialog.getByLabel("Email", { exact: true }).fill("test@example.com");
  await dialog.getByLabel("Password", { exact: true }).fill("test-password-123");
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  const composer = page.getByRole("textbox", { name: "Message the trip planner" });
  await expect(composer).toHaveValue(/6 days in Rajasthan/, { timeout: 20000 });
  await expect(page.getByRole("button", { name: /3 adults/ })).toBeVisible();
});

test("sign-in, signup and password recovery forms are accessible", async ({ page }) => {
  await mockAuth(page, false);
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Sign in", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await dialog.getByRole("button", { name: "Create an account" }).click();
  await expect(dialog.getByLabel("Password")).toHaveAttribute("minlength", "12");
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await dialog.getByRole("button", { name: "Forgot password?" }).click();
  await expect(dialog.getByRole("button", { name: "Send reset link" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("authenticated messages carry the token and retry with the same request ID", async ({ page }) => {
  await authenticated(page);
  const requests: { request_id: string; question: string }[] = [];
  await page.route("http://127.0.0.1:8100/query", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    expect(route.request().headers().authorization).toBe("Bearer test-access-token");
    const body = route.request().postDataJSON();
    expect(body.history).toBeUndefined();
    requests.push(body);
    const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" };
    if (requests.length === 1) return route.fulfill({ status: 502, json: { error: "Provider unavailable" }, headers });
    return route.fulfill({ json: { answer: "Your saved itinerary", thread_id: body.thread_id, request_id: body.request_id }, headers });
  });
  await page.goto("/");
  await page.getByRole("textbox", { name: "Message the trip planner" }).fill("Plan Ahmedabad");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Provider unavailable")).toBeVisible();
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByText("Your saved itinerary")).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[0].request_id).toBe(requests[1].request_id);
});

test("the map opens only after a question and trip options reach the API", async ({ page }) => {
  await authenticated(page);
  let body: { preferences?: Record<string, unknown> } = {};
  await page.route("http://127.0.0.1:8100/query", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    body = route.request().postDataJSON();
    const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" };
    return route.fulfill({ json: { answer: "A plan", thread_id: thread, request_id: "20000000-0000-4000-8000-000000000001" }, headers });
  });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Trip map" })).toHaveCount(0);
  await page.getByRole("button", { name: "2 adults · 1 room" }).click();
  await page.getByRole("button", { name: "More children" }).click();
  await page.getByRole("button", { name: "Budget", exact: true }).click();
  await page.getByRole("button", { name: /Luxury/ }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("textbox", { name: "Message the trip planner" }).fill("Plan Ahmedabad");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("region", { name: "Trip map" }).first()).toBeVisible();
  await expect(page.getByText("A plan")).toBeVisible();
  expect(body.preferences).toEqual({ adults: 2, children: 1, rooms: 1, budget: "luxury", interests: [] });
  await page.getByRole("button", { name: "Close map" }).click();
  await expect(page.getByRole("region", { name: "Trip map" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Make it more budget-friendly" })).toBeVisible();
});

test("saved conversations reload from the server and deletion persists", async ({ page }) => {
  await authenticated(page);
  let deleted = false;
  await page.route("http://127.0.0.1:8100/conversations", (route) => route.fulfill({ json: deleted ? [] : [{ id: thread, title: "Saved trip", updated_at: new Date().toISOString() }], headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" } }));
  await page.route(`http://127.0.0.1:8100/conversations/${thread}/messages`, (route) => route.fulfill({ json: [{ id: "message-1", role: "assistant", content: "Persisted itinerary" }], headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" } }));
  await page.route(`http://127.0.0.1:8100/conversations/${thread}/pending`, (route) => route.fulfill({ json: null, headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" } }));
  await page.route(`http://127.0.0.1:8100/conversations/${thread}`, (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    deleted = true;
    return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Saved trip", exact: true }).click();
  await expect(page.getByText("Persisted itinerary")).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: 'Delete Saved trip' }).click();
  await expect(page.getByRole("button", { name: "Saved trip", exact: true })).toHaveCount(0);
  expect(deleted).toBe(true);
});

test("CSP has a fresh script nonce and denies framing", async ({ page }) => {
  await mockAuth(page, false);
  const first = await page.goto("/");
  const policy = first!.headers()["content-security-policy"];
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("'strict-dynamic'");
  const second = await page.reload();
  expect(second!.headers()["content-security-policy"]).not.toBe(policy);
  await expect(page.getByRole("heading", { level: 1, name: "Your whole trip, from one message." })).toBeVisible();
});

test("password sign-in and sign-out clear the authenticated view", async ({ page }) => {
  await mockAuth(page, false);
  await page.route("http://127.0.0.1:8100/**", (route) => route.fulfill({ json: [], headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" } }));
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Sign in", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email", { exact: true }).fill("test@example.com");
  await dialog.getByLabel("Password", { exact: true }).fill("test-password-123");
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  // The app's code loads on demand after sign-in; the dev server may still be compiling it.
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your whole trip, from one message." })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("trip-planner:auth"))).toBeNull();
});

test("email verification refreshes the session before opening the planner", async ({ page }) => {
  await mockAuth(page, true, false);
  await page.route("http://127.0.0.1:8100/**", (route) => route.fulfill({ json: [], headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await page.getByLabel("Verification code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Message the trip planner" })).toBeVisible();
});

test("auth proxy rejects cross-origin mutations", async ({ request }) => {
  const response = await request.post("/api/auth/sign-in/email", { headers: { Origin: "https://attacker.example" }, data: { email: "unused@example.invalid", password: "unused-test" } });
  expect(response.status()).toBe(403);
});

test("auth proxy rejects mutations without a same-origin header", async ({ request }) => {
  const missing = await request.post("/api/auth/sign-in/email", { data: { email: "unused@example.invalid", password: "unused-test" } });
  expect(missing.status()).toBe(403);

  const opaque = await request.post("/api/auth/sign-in/email", { headers: { Origin: "null" }, data: { email: "unused@example.invalid", password: "unused-test" } });
  expect(opaque.status()).toBe(403);
});

test("auth proxy rejects oversized input before contacting Neon", async ({ request }) => {
  const response = await request.post("/api/auth/sign-in/email", { headers: { Origin: "http://127.0.0.1:3100" }, data: { email: "unused@example.invalid", password: "x".repeat(17000) } });
  expect(response.status()).toBe(413);
});
