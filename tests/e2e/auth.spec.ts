import { test, expect } from "@playwright/test";

// End-to-end auth flow: sign up → land on the profile → edit the profile →
// sign out. This is the behavioral verification layer for the user-auth
// capability — it runs against a real server and a real database, so it is
// kept out of `pnpm test:unit` (which must stay DB-free) and runs only under
// `pnpm test:e2e`.
//
// Each test pauses 3s after major actions so a human watching `--headed` can
// see the rendered state.

// A fresh email per run so re-runs do not collide on the unique constraint.
function uniqueEmail() {
  return `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

test("a visitor can sign up, edit their profile, and sign out", async ({
  page,
}) => {
  const email = uniqueEmail();

  // ── Sign up ──
  await page.goto("/signup");
  await page.waitForTimeout(3000);
  await page.getByLabel("Name").fill("E2E Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();

  // ── Lands on the protected profile page ──
  await page.waitForURL("**/profile");
  await expect(
    page.getByRole("heading", { name: "Your profile" }),
  ).toBeVisible();
  // Email is shown read-only.
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.waitForTimeout(3000);

  // ── Edit the profile ──
  await page.getByLabel("Name").fill("E2E Tester Renamed");
  await page.getByLabel("Learning goal").fill("Ship the demo");
  await page.getByLabel("Target date").fill("2026-12-31");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toHaveText("Profile saved.");
  await page.waitForTimeout(3000);

  // ── Sign out ──
  await page.getByRole("button", { name: "Sign out" }).click();
  // Sign-out lands on `/login` (no callbackUrl). Match the pathname with an
  // optional query tail so the assertion is robust either way.
  await page.waitForURL(/\/login(\?|$)/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.waitForTimeout(3000);
});

test("an unauthenticated visitor is redirected away from /profile", async ({
  page,
}) => {
  await page.goto("/profile");
  // The middleware redirects to `/login?callbackUrl=...` — the glob must allow
  // the trailing query string, so match on the pathname with a wildcard tail
  // (`**/login**`). A bare `**/login` fails to match the callbackUrl query.
  await page.waitForURL(/\/login(\?|$)/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.waitForTimeout(3000);
});
