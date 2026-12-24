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

/** Someone who has been through the setup questions before on this device. */
const setUp = (page: Page) => page.addInitScript((key) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ done: true, name: "Test" })); }, `trip-planner:${user.id}:profile`);

async function authenticated(page: Page, newUser = false) {
  await mockAuth(page, true);
  if (!newUser) await setUp(page);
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

  // The hero offers the sample trip for the place on screen.
  await expect(page.getByRole("button", { name: /^Plan \d days here$/ })).toBeVisible();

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
  await page.getByRole("button", { name: "Skip for now" }).click({ timeout: 20000 });
  const composer = page.getByRole("textbox", { name: "Message the trip planner" });
  await expect(composer).toHaveValue(/6 days in Rajasthan/, { timeout: 20000 });
  await expect(page.getByRole("button", { name: /3 adults/ })).toBeVisible();
});

test("a forgotten password is reset with a code typed into the app", async ({ page }) => {
  await mockAuth(page, false);
  let sent = 0;
  await page.route("**/api/auth/email-otp/request-password-reset", (route) => { sent += 1; return route.fulfill({ json: { success: true } }); });
  await page.route("**/api/auth/email-otp/reset-password", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ email: "test@example.com", password: "a-new-password-123" });
    return route.request().postDataJSON().otp === "123456" ? route.fulfill({ json: { success: true } })
      : route.fulfill({ status: 400, json: { code: "INVALID_OTP", message: "Invalid OTP" } });
  });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Sign in", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Forgot password?" }).click();
  await dialog.getByLabel("Email", { exact: true }).fill("test@example.com");
  await dialog.getByRole("button", { name: "Send code" }).click();
  await expect(dialog.getByRole("status")).toContainText("a code is on its way");

  await dialog.getByRole("button", { name: "Send a new code" }).click();
  await expect.poll(() => sent).toBe(2);
  await expect(dialog.getByRole("button", { name: "Update password" })).toBeEnabled();

  await dialog.getByLabel("Reset code").fill("000000");
  await dialog.getByLabel("New password").fill("a-new-password-123");
  await dialog.getByRole("button", { name: "Update password" }).click();
  await expect(dialog.getByRole("alert")).toContainText("That code isn't right");

  // The password is kept, so only the code has to be typed again.
  await dialog.getByLabel("Reset code").fill("123456");
  await dialog.getByRole("button", { name: "Update password" }).click();
  await expect(dialog.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(dialog.getByRole("status")).toContainText("Password updated");
  await expect(dialog.getByLabel("Email", { exact: true })).toHaveValue("test@example.com");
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
  await expect(dialog.getByRole("button", { name: "Send code" })).toBeVisible();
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

test("while a plan is made, the steps the planner takes are shown", async ({ page }) => {
  await authenticated(page);
  let finish = () => {};
  const done = new Promise<void>((resolve) => { finish = resolve; });
  let checks = 0;
  const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" };
  await page.route("http://127.0.0.1:8100/query/*/progress", (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    checks += 1;
    expect(route.request().headers().authorization).toBe("Bearer test-access-token");
    return route.fulfill({ json: { steps: ["Reading your request", "Finding stays, sights and food in Munnar", "Checking the weather in Munnar"] }, headers });
  });
  await page.route("http://127.0.0.1:8100/query", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    const body = route.request().postDataJSON();
    await done;
    return route.fulfill({ json: { answer: "Your Munnar plan", thread_id: body.thread_id, request_id: body.request_id }, headers });
  });
  await page.goto("/");
  await page.getByRole("textbox", { name: "Message the trip planner" }).fill("Plan Munnar");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Checking the weather in Munnar…")).toBeVisible();
  await expect(page.getByRole("list", { name: "Done so far" }).getByRole("listitem")).toHaveText(["Reading your request", "Finding stays, sights and food in Munnar"]);

  finish();
  await expect(page.getByText("Your Munnar plan")).toBeVisible();
  await expect(page.getByText("Checking the weather in Munnar…")).toHaveCount(0);
  const after = checks;
  await page.waitForTimeout(2500);
  expect(checks, "checks stop once the answer arrives").toBe(after);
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
  await page.getByRole("button", { name: "Skip for now" }).click({ timeout: 20000 });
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
  await page.getByRole("button", { name: "Skip for now" }).click();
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

const demoMap = {
  version: 2, stops: [{ name: "Munnar, Kerala, India", lat: 10.08, lon: 77.06, days: 2 }, { name: "Varkala, Kerala, India", lat: 8.73, lon: 76.72, days: 1 }],
  places: [
    { name: "Eravikulam National Park", category: "attraction", kind: "", area: "Munnar", lat: 10.22, lon: 77.07, stop: 0 },
    { name: "Clifftop Café", category: "restaurant", kind: "", area: "Varkala", lat: 8.74, lon: 76.7, stop: 1 },
  ],
  legs: [{ mode: "direct", km: 150, minutes: null, path: [] }], weather: null, costs: { total: 30000, currency: "INR" },
};
const cors = { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" };

/** A server that answers with a mapped plan and lists the conversation afterwards, without map data in saved messages. */
async function planner(page: Page) {
  const asked: { question: string; thread_id: string; request_id: string; preferences?: Record<string, unknown> }[] = [];
  const answer = "From the hills to the sea.\n\n## Where to eat\n- **Clifftop Café** does grilled fish at sunset, approx. INR 600 each.";
  const list = () => asked.length ? [{ id: asked[0].thread_id, title: asked[0].question.slice(0, 48), updated_at: new Date().toISOString() }] : [];
  await page.route("http://127.0.0.1:8100/query", (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    const body = route.request().postDataJSON(); asked.push(body);
    return route.fulfill({ json: { answer, trip_map: demoMap, thread_id: body.thread_id, request_id: body.request_id }, headers: cors });
  });
  await page.route("http://127.0.0.1:8100/conversations", (route) => route.request().method() === "OPTIONS" ? route.fallback() : route.fulfill({ json: list(), headers: cors }));
  await page.route("http://127.0.0.1:8100/conversations/*/messages", (route) => route.request().method() === "OPTIONS" ? route.fallback()
    : route.fulfill({ json: asked.slice(0, 1).flatMap((a) => [{ id: "q", role: "user", content: a.question, request_id: a.request_id }, { id: "a", role: "assistant", content: answer, request_id: a.request_id, trip_map: null }]), headers: cors }));
  await page.route("http://127.0.0.1:8100/conversations/*/pending", (route) => route.request().method() === "OPTIONS" ? route.fallback() : route.fulfill({ json: null, headers: cors }));
  await page.route("http://127.0.0.1:8100/places", (route) => route.request().method() === "OPTIONS" ? route.fallback()
    : route.fulfill({ json: { enabled: true, places: route.request().postDataJSON().places.map((p: { name: string }) => p.name.startsWith("Eravikulam")
      ? { title: p.name, summary: "A park known for its wild goats.", link: "https://en.wikipedia.org/wiki/Eravikulam_National_Park", photo: null } : null) }, headers: cors }));
  return asked;
}

test("new users are asked how they travel, and the answers go with the first request", async ({ page }) => {
  await authenticated(page, true);
  const asked = await planner(page);
  await page.goto("/");
  const next = page.getByRole("button", { name: "Next", exact: true });
  await page.getByLabel("What should we call you?").fill("");
  await expect(next).toBeDisabled();
  await page.getByLabel("What should we call you?").fill("Asha");
  await page.getByLabel(/Which city/).fill("Ahmedabad");
  await next.click();
  await expect(page.getByRole("heading", { name: "Your next trip" })).toBeFocused();
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await page.getByLabel("Where would you like to go?").fill("Munnar");
  await page.getByRole("button", { name: "Add place" }).click();
  await page.getByLabel("Where would you like to go?").fill("Varkala");
  await next.click();
  await page.getByRole("button", { name: "Solo" }).click();
  await page.getByRole("button", { name: "Mid-range" }).click();
  await next.click(); await next.click();
  await page.getByRole("button", { name: "Street food" }).click();
  await page.getByRole("button", { name: "Vegetarian" }).click();
  await next.click();
  await page.getByLabel(/In your own words/).fill("No early starts.");
  await next.click();
  await page.getByRole("button", { name: "Plan my trip" }).click();
  await expect(page.getByRole("textbox", { name: "Message the trip planner" })).toHaveValue("Plan a trip to Munnar and Varkala");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("From the hills to the sea.")).toBeVisible();
  expect(asked[0].preferences).toEqual({ adults: 1, children: 0, rooms: 1, budget: "mid-range", interests: [], origin: "Ahmedabad",
    company: "solo", diet: ["vegetarian"], about: "Likes eating at: street food. No early starts." });
  // Asked once only.
  await page.reload();
  await expect(page.getByText("From the hills to the sea.")).toBeVisible();
});

test("a plan answers with place cards that can be saved, and its route survives a reload", async ({ page }) => {
  await authenticated(page);
  const asked = await planner(page);
  await page.goto("/");
  await page.getByRole("textbox", { name: "Message the trip planner" }).fill("Hills and sea");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("A park known for its wild goats.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Varkala" }).getByText(/^Clifftop Café does grilled fish/)).toBeVisible();
  await page.getByRole("button", { name: "Save Eravikulam National Park" }).click();
  await page.getByRole("tab", { name: "Full plan and costs" }).click();
  await expect(page.getByRole("heading", { name: "Where to eat" })).toBeVisible();

  // The saved messages carry no map, as before migration 002; this browser's copy fills it in.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Eravikulam National Park" })).toBeVisible();

  const sections = page.getByRole("navigation", { name: "Sections" });
  await sections.getByRole("button", { name: "Trips" }).click();
  await expect(page.getByRole("button", { name: "Open Hills and sea" }).first()).toContainText("3 days");
  await sections.getByRole("button", { name: "Saved" }).click();
  await page.getByRole("checkbox", { name: "Include Eravikulam National Park" }).check();
  await page.getByRole("button", { name: "Plan a trip with it" }).click();
  await expect(page.getByRole("textbox", { name: "Message the trip planner" })).toHaveValue("Plan a trip that includes Eravikulam National Park (Munnar)");

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Saved" })).toBeVisible();

  // An agent works inside the trip it is given.
  await sections.getByRole("button", { name: "Agents" }).click();
  await page.getByRole("button", { name: "Use Packing list" }).click();
  await page.getByRole("button", { name: "Start Packing list" }).click();
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1].thread_id).toBe(asked[0].thread_id);
  expect(asked[1].question).toContain("Packing list for my trip (Munnar, Varkala)");
});

test("explore puts a route in the message box and own agents can be made and run", async ({ page }) => {
  await authenticated(page);
  const asked = await planner(page);
  await page.goto("/?view=explore");
  await page.getByRole("button", { name: "Mountains" }).click();
  await expect(page.getByRole("button", { name: "Plan 5 days in Goa" })).toHaveCount(0);
  await page.getByRole("button", { name: "Plan 7 days in Ladakh" }).click();
  await expect(page.getByRole("textbox", { name: "Message the trip planner" })).toHaveValue(/7-day trip to Ladakh, India, through Leh, Nubra Valley and Pangong Lake/);
  expect(asked).toHaveLength(0);

  await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Agents" }).click();
  await page.getByRole("button", { name: "Make an agent" }).click();
  await page.getByLabel("Name").fill("Bookshop finder");
  await page.getByLabel("What should it do?").fill("Find three good bookshops.");
  await page.getByRole("button", { name: "Save agent" }).click();
  await page.getByRole("button", { name: "Use Bookshop finder" }).click();
  await page.getByLabel("Place").fill("Jaipur");
  await page.getByRole("button", { name: "Start Bookshop finder" }).click();
  await expect.poll(() => asked[0]?.question).toBe("Bookshop finder for Jaipur: Find three good bookshops.");
});

test("a booking and a link can be added to the message", async ({ page }) => {
  await authenticated(page);
  const asked = await planner(page);
  const uploads: { url: string; type: string; size: number }[] = [];
  await page.route("http://127.0.0.1:8100/attachments/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.url().endsWith("/link")) {
      return request.postDataJSON().url.includes("private") ? route.fulfill({ status: 422, json: { error: "We couldn't find trip details on that page." }, headers: cors })
        : route.fulfill({ json: { title: "Munnar guide", details: ["Visit October to March"] }, headers: cors });
    }
    uploads.push({ url: request.url(), type: request.headers()["content-type"], size: request.postDataBuffer()?.length ?? 0 });
    return route.fulfill({ json: { title: "Hotel in Munnar", details: ["Check-in 14 Jan 2027", "2 adults"] }, headers: cors });
  });
  await page.goto("/");
  const plus = page.getByRole("button", { name: "Add a file, link or receipt" });
  const send = page.getByRole("button", { name: "Send", exact: true });

  await plus.click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /^Add a receipt/ }).click();
  await (await chooser).setFiles("public/hero/kerala.jpg");
  await expect(page.getByText("Hotel in Munnar")).toBeVisible();
  expect(uploads[0].url).toContain("kind=receipt");
  expect(uploads[0].type).toBe("image/jpeg");
  expect(uploads[0].size).toBeGreaterThan(1000);

  // A failed link explains itself, sends nothing, and makes way for the next one.
  await plus.click();
  await page.getByRole("button", { name: /^Add a link/ }).click();
  await page.getByLabel("Web address").fill("https://example.com/private");
  await page.keyboard.press("Enter");
  await expect(page.getByText("We couldn't find trip details on that page.")).toBeVisible();
  expect(asked).toHaveLength(0);
  await plus.click();
  await page.getByRole("button", { name: /^Add a link/ }).click();
  await page.getByLabel("Web address").fill("https://example.com/munnar");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Munnar guide")).toBeVisible();
  await expect(page.getByText("We couldn't find trip details on that page.")).toHaveCount(0);
  await expect(plus).toBeDisabled();

  await send.click();
  await expect.poll(() => asked[0]?.question).toBe("Plan a trip around Hotel in Munnar and Munnar guide\n\nAttached: Hotel in Munnar\n- Check-in 14 Jan 2027\n- 2 adults\n\nAttached: Munnar guide\n- Visit October to March");
  await expect(page.getByText("Plan a trip around Hotel in Munnar and Munnar guide", { exact: true }).last()).toBeVisible();
  await page.locator("summary", { hasText: "Hotel in Munnar" }).click();
  await expect(page.getByText("Check-in 14 Jan 2027")).toBeVisible();
});
