import { test, expect, devices } from "@playwright/test";

// Mobile-first responsiveness checks (defect M-6 / project-spec §2).
//
// Runs against a real server + database on a small phone viewport. Verifies
// the public landing page and the authenticated app shell (the shared nav
// bar) are fully usable on a phone: every target is visible and reachable,
// and nothing overflows the viewport horizontally. Kept out of
// `pnpm test:unit` (DB-bound), runs under `pnpm test:e2e`.
//
// `test.use` is at FILE level — Playwright forbids changing the device
// (which carries a browser type) inside a `describe` block, so all mobile
// tests live in this dedicated file.
//
// Each test pauses 3s after major actions so a human watching `--headed` can
// see the rendered state.

test.use({ ...devices["Pixel 7"] });

function uniqueEmail() {
  return `e2e-resp-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

const PASSWORD = "correct-horse-battery";

/** Pixels by which the document overflows the viewport horizontally. */
async function horizontalOverflow(
  page: import("@playwright/test").Page,
): Promise<number> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

test("landing page is usable on a small screen with no horizontal scroll", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Ilm AI — Session Demo Edition" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign up" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();

  // Mobile-first: the page content must not overflow the viewport width.
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  await page.waitForTimeout(3000);
});

test("the authenticated nav bar and pages are usable on a small screen", async ({
  page,
}) => {
  // Sign up to reach the authenticated (app) route group.
  await page.goto("/signup");
  await page.getByLabel("Name").fill("E2E Responsive");
  await page.getByLabel("Email").fill(uniqueEmail());
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/profile(\?|$)/);
  await page.waitForTimeout(3000);

  // The shared nav bar exposes every section on a phone-width screen.
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Library" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Profile" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Billing" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Sign out" })).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  await page.waitForTimeout(3000);

  // Navigating to the library by clicking the nav works on mobile, and the
  // library renders its empty state with no horizontal overflow.
  await nav.getByRole("link", { name: "Library" }).click();
  await page.waitForURL(/\/library(\?|$)/);
  await expect(
    page.getByRole("heading", { name: "Your library", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your library is empty" }),
  ).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  await page.waitForTimeout(3000);
});
